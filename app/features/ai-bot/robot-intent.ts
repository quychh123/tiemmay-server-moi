// Robot AI nội bộ Tiệm Máy — THAY THẾ TOÀN BỘ parser theo lệnh anh:
// “lấy code robot ai cũ xóa đi, thay vào code html này thay thế,
// đừng có sửa đè code cũ + code mới”. Implementation DUY NHẤT ở
// đây chuyển từ HTML ROOTFIX-OUTSIDE (plainVi, cleanRobotCommand,
// parseVndToken, rMoneyAfter, rAllMoney, buildRobotCatalogMemory,
// matchMultiAccessories, lookupRobotProducts,
// lookupRobotStockProducts, matchMultiInventoryRestock,
// detectRobotIntent, runRobotParse, buildRobotQaAnswer + panel
// ROOTFIX unknown/ambiguous/preview 9 cột) sang module app chính,
// giữ API công khai để UI/giỏ/phiếu/Kho không vỡ. Parser cũ
// ~19.865 dòng + whitelist/validator tích lũy vòng 1–59 đã XÓA.
// Luật live anh chốt thắng chữ demo: Bản nháp kho,
// ADMIN/SALES vốn-lời khóa, tiền chỉ thu thật, thiếu Giá khách
// vàng vẫn nhập, bộ nhớ không cap, catalog thật, cột/cụm lạ hỏi
// ánh xạ, không ghi kho/tiền/nợ/Sổ quỹ trước xác nhận.
import {
  buildDebtTaskRows, buildTicketOrderLinks, computeCashbookSummary,
  computeDashboardSummary, formatVnd, isPhoneKind, isProductSellable,
  lowStockItems, summarizeTicketPayment, TICKET_STATUS_LABELS,
  type CashCategory, type PaymentMethod, type PeriodFilter,
  type Product, type ProductKind, type StoreDataset,
} from "@/shared/money-engine";
import {
  plain, stripRobotInvisibles, stripRobotCommandPrefix,
  hasRobotCommandPrefix, parseMoneyToken, clean,
} from "./robot/text";
import {
  isRobotTicketTemplateText, parseTemplateRaw, templateBlockIsEmpty, templateMoney,
} from "./robot/ticket-template";
export {
  RobotTicketTemplatePart, RobotTicketTemplateHeader, emptyRobotTicketTemplatePart,
  buildRobotTicketTemplateText, ROBOT_TICKET_TEMPLATE_TEXT, robotTicketTemplateTotal,
  robotTicketTemplatePricing, RobotResultStateKey, robotResultState,
  isRobotTicketTemplateText, toggleRobotTicketTemplatePart,
  appendRobotTicketTemplatePart, removeEmptyRobotTicketTemplateParts,
} from "./robot/ticket-template";
export { plain, stripRobotInvisibles, stripRobotCommandPrefix, hasRobotCommandPrefix, parseMoneyToken };
import { EXCEL_SAFETY_TEXT, isExcelImportCommand } from "./excel-import";
import { classifySubjectPhrase } from "@/lib/robot-inventory-mapping-core";
import {
  ambiguousQuantityPhrase, IMPORT_DRAFT_LABEL,
  IMPORT_PRICE_WARNING, partLabelCovers, PART_TYPE_DEFS, partTypeOf,
  productBrandMatched, productDistinguishingTokens, statedBrandWord,
  validateImportRow, type PartTypeDef, type ValidatedImportRow,
} from "@/lib/import-validator";

export type RobotIntent =
  | "ticket" | "sale-phone" | "sale-accessory" | "import" | "cash-draft"
  | "query-price" | "query-stock" | "query-low-stock" | "query-debt"
  | "query-revenue" | "query-report" | "query-ticket" | "query-tickets"
  | "query-warranty" | "query-notifications" | "guide" | "help"
  | "navigate" | "excel-import" | "unknown";

export type RobotForceIntent = "AUTO" | "ticket" | "accessory" | "order" | "inventory" | "cash";

export interface RobotPart {
  name: string;
  where: "trong kho" | "ngoài kho" | "chờ khớp mã kho";
  productId: string | null;
  sku: string;
  qty: number;
  cost: number | null;
  sale: number | null;
  stock: number | null;
  request?: string;
  status?: string;
}

export interface RobotTicketDraft {
  customerName: string;
  customerPhone: string;
  model: string;
  imei: string;
  color: string;
  passcode: string;
  condition: string;
  fault: string;
  accessories: string[];
  note: string;
  parts: RobotPart[];
  laborFee: number;
  discount: number;
  paidBefore: number;
  warrantyMonths: number;
  warrantyTest7: boolean;
  expectedReturnDate: string | null;
  robotSourceText: string;
}

export interface RobotSaleItem {
  productId: string;
  sku: string;
  name: string;
  kind: string;
  qty: number;
  price: number;
}

export type RobotDraft =
  | { type: "ticket"; ticket: RobotTicketDraft; total: number; remaining: number }
  | { type: "sale-accessory"; items: RobotSaleItem[]; serviceLines: Array<{ name: string; price: number; cost: number; qty: number }>; total: number; customerName: string; customerPhone: string; discount: number }
  | { type: "sale-phone"; productId: string | null; sku?: string; name: string; model: string; imei: string; customerName: string; customerPhone: string; total: number; paid: number; debt: number; dueDate: string | null; discount: number; items?: RobotSaleItem[]; serviceLines?: Array<{ name: string; price: number; cost: number; qty: number }> }
  | { type: "import"; kind: ProductKind; name: string; sku: string; model: string; imei: string; color: string; brand: string; qty: number; cost: number | null; price: number | null; existingProductId: string | null; preview: ValidatedImportRow }
  | { type: "cash"; kind: "thu" | "chi"; amount: number; note: string; category: CashCategory; method: PaymentMethod | null };

export interface RobotResult {
  intent: RobotIntent;
  ok: boolean;
  answer: string;
  warnings: string[];
  draft: RobotDraft | null;
  navigate: { label: string; route: string } | null;
  robotSourceText: string;
}

export interface RobotContext {
  dataset: StoreDataset;
  isAdmin: boolean;
  period: PeriodFilter;
  showCost?: boolean;
}
const showCostOf = (ctx: RobotContext) => ctx.showCost ?? ctx.isAdmin;

export type RobotSkuDataset = Pick<StoreDataset, "products"> | null | undefined;

const result = (
  intent: RobotIntent, ok: boolean, answer: string,
  warnings: string[] = [], draft: RobotDraft | null = null,
  navigate: RobotResult["navigate"] = null, robotSourceText = "",
): RobotResult => ({ intent, ok, answer, warnings: [...new Set(warnings)], draft, navigate, robotSourceText });

// ---------- Tiền (rMoneyAfter / rAllMoney trong HTML) ----------
const R_MONEY_RE = /(\d+tr\d{1,6}\b|\d+(?:[.,]\d+)?\s*(?:trieu|tr|nghin|k)\b|\d{1,3}(?:[.,]\d{3})+\s*(?:d|vnd)?\b|\d{4,}\s*(?:d|vnd)?\b)/i;

function rMoneyAfter(seg: string, labels: string[], onlyAfter = false): number | null {
  const p = plain(seg);
  for (const lb of labels) {
    const m = p.match(new RegExp("(^|\\b)" + lb.replace(/ /g, "\\s+") + "\\b\\s*[:\\-]?\\s*"));
    if (!m) continue;
    const rest = p.slice(m.index! + m[0].length);
    const mm = rest.match(new RegExp("^" + R_MONEY_RE.source, "i")) || rest.match(/^(\d{1,3})\b/);
    if (mm) {
      let v = parseMoneyToken(mm[1]);
      if (v != null && v > 0 && v < 10000) v *= 1000;
      return v;
    }
  }
  if (onlyAfter) return null;
  for (const lb of labels) {
    const m = p.match(new RegExp("(" + R_MONEY_RE.source + ")\\s*[:\\-]?\\s*" + lb.replace(/ /g, "\\s+") + "\\b", "i"));
    if (!m) continue;
    let v = parseMoneyToken(m[2] || m[1]);
    if (v != null && v > 0 && v < 10000) v *= 1000;
    if (v != null) return v;
  }
  return null;
}

function rAllMoney(seg: string): number[] {
  const p = plain(seg);
  const out: number[] = [];
  const re = new RegExp(R_MONEY_RE.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(p))) {
    if (/^\d{9,}$/.test(m[1].replace(/[.,]/g, ""))) continue;
    const v = parseMoneyToken(m[1]);
    if (v != null) out.push(v);
  }
  return out;
}

const splitSegs = (text: string): string[] =>
  text.replace(/(\d),(\d)/g, "$1\uE000$2")
    .split(/\n|;|,(?!\d{3}\b)|\s*\+\s*|\s+và\s+/i)
    .map((x) => x.replace(/\uE000/g, ",").trim())
    .filter(Boolean);

// ---------- Model máy (runRobotParse trong HTML + viết tắt) ----------
const MODEL_CODES: Record<string, string> = {
  a1920: "iPhone XS", a1921: "iPhone XS Max", a1984: "iPhone XR", a1863: "iPhone X",
};
export function detectModel(text: string): string {
  const raw = stripRobotInvisibles(text);
  const p = plain(raw).replace(/\bipxs\b/g, "iphone xs").replace(/\biphone x s\b/g, "iphone xs").replace(/\b(\d{1,2})\s*\+/g, "$1 plus");
  if (/\bxs\s*max\b/.test(p)) return "iPhone XS Max";
  if (/\bxs\b/.test(p)) return "iPhone XS";
  if (/\bxr\b/.test(p)) return "iPhone XR";
  const code = p.match(/\b(a\d{4})\b/);
  if (code && MODEL_CODES[code[1]]) return MODEL_CODES[code[1]];
  const glued = p.match(/\bip\s*(1[0-9])\s*(prm|pm|pro\s*max|promax|pro|plus|mini)?\b/);
  const ipM = p.match(/\b(?:iphone|ip)\s*(1[0-9]|[5-9])\s*(pro\s*max|promax|prm|pro|plus|mini|pm)?\b/) || glued;
  if (ipM) {
    const suf = ipM[2] ? (/pm|prm|promax|pro\s*max/.test(ipM[2]) ? " Pro Max" : " " + ipM[2][0].toUpperCase() + ipM[2].slice(1)) : "";
    return `iPhone ${ipM[1]}${suf}`;
  }
  const ipX = p.match(/\b(?:iphone|ip)\s*(xs\s*max|xsm|xs|x\s+s|xr|x)\b/)
    || p.match(/\b(xs\s*max|xsm)\b/);
  if (ipX) return "iPhone " + (/max|xsm/.test(ipX[1]) ? "XS Max" : ipX[1].replace(/\s+/g, "").toUpperCase());
  if (/\bpin\s+(?:(?:vtech|pisen|zin|clone|boc may|chinh hang|incell)\s+)?x\b/.test(p)) return "iPhone X";
  const partBare = p.match(/\b(?:pin|man hinh|man|camera|loa|mic|kinh lung|vo may|chan sac|cong sac|cuong luc|op lung)\s+(?:(?:vtech|pisen|zin|clone|boc may|chinh hang|incell|oled|amoled)\s+)?(1[0-9]|[6-9])\s*(pro max|pro|plus|mini)?\b/);
  if (partBare) return `iPhone ${partBare[1]}${partBare[2] ? " " + partBare[2].replace(/\b\w/g, (c) => c.toUpperCase()) : ""}`;
  const bareIp = p.match(/\b(1[0-9])\s*(pro\s*max|prm|promax)\b/);
  if (bareIp) return `iPhone ${bareIp[1]} Pro Max`;
  const ss = p.match(/\b(?:samsung\s+)?(?:galaxy\s+)?(z\s+(?:fold|flip)\s*\d+|s\d{1,2}(?:\s*(?:ultra|plus|fe))?|a\d{2}(?:\s*(?:ultra|plus|fe))?|note\s*\d{1,2}(?:\s*(?:ultra|plus))?)\b/);
  if (ss && (/\b(samsung|galaxy)\b/.test(p) || /^s\d/.test(ss[1]) || /^z\s/.test(ss[1]))) {
    return "Samsung Galaxy " + ss[1].replace(/\s+/g, " ").toUpperCase()
      .replace(/ULTRA/g, "Ultra").replace(/PLUS/g, "Plus").replace(/FOLD/g, "Fold").replace(/FLIP/g, "Flip").replace(/NOTE/g, "Note");
  }
  const brands: Array<[RegExp, string]> = [
    [/\bgoogle\s+pixel\s+([a-z0-9]+(?:\s+(?:pro|plus|max|ultra|a|xl)){0,2})\b/, "Google Pixel"],
    [/\bpixel\s+([a-z0-9]+(?:\s+(?:pro|plus|max|ultra|a|xl)){0,2})\b/, "Google Pixel"],
    [/\b(?:xiaomi\s+)?redmi\s+((?:note\s+)?[a-z0-9]+(?:\s+(?:pro|plus|max|ultra|lite|5g)){0,2})\b/, "Redmi"],
    [/\bxiaomi\s+([a-z0-9]+(?:\s+(?:pro|plus|max|ultra|lite|5g)){0,2})\b/, "Xiaomi"],
    [/\boppo\s+((?:find|reno|a|k|f)?\s*[a-z]?\d+[a-z]?(?:\s+(?:pro|plus|max|ultra|lite|5g)){0,2})\b/, "Oppo"],
    [/\bvivo\s+([a-z]\d+[a-z]?(?:\s+(?:pro|plus|max|ultra|lite|5g|e|s)){0,2})\b/, "Vivo"],
    [/\brealme\s+([a-z0-9]+(?:\s+(?:pro|plus|max|ultra|lite|5g)){0,2})\b/, "Realme"],
    [/\bhuawei\s+((?:mate|p|nova|y)?\s*[a-z0-9]+(?:\s+(?:pro|plus|max|ultra|lite)){0,2})\b/, "Huawei"],
    [/\bhonor\s+([a-z0-9]+(?:\s+(?:pro|plus|max|ultra|lite|5g)){0,2})\b/, "Honor"],
    [/\boneplus\s+([a-z0-9]+(?:\s+(?:pro|plus|max|ultra|lite|5g|t|r)){0,2})\b/, "OnePlus"],
    [/\basus\s+((?:zenfone|rog\s+phone)?\s*[a-z0-9]+(?:\s+(?:pro|plus|max|ultra)){0,2})\b/, "Asus"],
    [/\b(?:nokia|tecno|infinix|sony)\s+([a-z0-9]+(?:\s+(?:pro|plus|max|ultra|lite|5g)){0,2})\b/, ""],
  ];
  for (const [re, label] of brands) {
    const m = p.match(re);
    if (m) {
      const modelPart = m[1].replace(/\s+/g, " ").trim()
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .replace(/\b(Pro|Plus|Max|Ultra|Lite|Find|Reno|Note|Mate|Nova|Zenfone|Rog|Phone)\b/g, (w) => w)
        .replace(/5g/i, "5G");
      const brandName = label || (p.match(/\b(nokia|tecno|infinix|sony)\b/)?.[1] || "")
        .replace(/^\w/, (c) => c.toUpperCase());
      return `${brandName} ${modelPart}`.replace(/\s+/g, " ").trim();
    }
  }
  return "";
}

const modelTokens = (model: string): string[] =>
  plain(model).split(" ").filter((w) => w && !["iphone", "samsung", "galaxy"].includes(w));
const productMatchesModel = (prod: Product, model: string): boolean => {
  if (!model) return false;
  if (plain(prod.model) === plain(model)) return true;
  const detected = detectModel(`${prod.model} ${prod.name} ${prod.sku.replace(/[-_]/g, " ")}`);
  if (detected && plain(detected) === plain(model)) return true;
  const hay = plain(`${prod.name} ${prod.model}`);
  const toks = modelTokens(model);
  if (!toks.length || !toks.every((t) => new RegExp(`(^| )${t}( |$)`).test(hay))) return false;
  // Hậu tố model thừa (XS khớp XS Max, 13 khớp 13 Pro) là máy
  // khác: model món có Pro/Max/Plus/Mini/Ultra/FE mà câu lệnh
  // không có thì không khớp.
  const suffixes = ["pro", "max", "plus", "mini", "ultra", "fe", "lite", "prm", "pm"];
  const prodModelToks = plain(prod.model || prod.name).split(" ");
  if (suffixes.some((s) => prodModelToks.includes(s) && !toks.includes(s))) return false;
  // Model khác hãng không khớp chéo (Vivo X43 không khớp iPhone…):
  // hãng trong model phải có trong tên/model món, trừ iPhone mà món
  // ghi tắt chỉ model (Pin XS, model iPhone XS đã khớp ở trên).
  const brand = plain(model).split(" ")[0];
  const brands = ["vivo", "oppo", "xiaomi", "redmi", "realme", "huawei", "honor", "oneplus", "asus", "samsung", "google"];
  if (brands.includes(brand)) return hay.includes(brand) || (brand === "samsung" && hay.includes("galaxy"));
  return true;
};

export function isRobotSkuLike(raw: string): boolean {
  const t = String(raw || "").trim();
  return /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)+$/.test(t) || /^\d{15}$/.test(t.replace(/\D/g, ""));
}

export function matchDatasetSku(text: string, dataset: RobotSkuDataset): string {
  if (!dataset?.products?.length) return "";
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const hay = norm(text);
  const hit = dataset.products.find((prod) =>
    (prod.sku && hay.includes(norm(prod.sku))) || (prod.imei && hay.includes(norm(prod.imei))));
  return hit?.sku || "";
}

// ---------- Catalog memory (buildRobotCatalogMemory trong HTML) ----------
interface CatalogItem { product: Product; aliases: string[] }
function catalogAliases(prod: Product): string[] {
  const name = plain(prod.name);
  const aliases = new Set<string>([name, plain(prod.sku), plain(`${prod.model} ${prod.name}`)]);
  if (prod.kind === "cuong_luc") {
    aliases.add("cuong luc"); aliases.add("dan cuong luc"); aliases.add("dan man hinh"); aliases.add("kinh cuong luc");
    if (name.includes("chong nhin trom")) aliases.add("chong nhin trom");
  }
  if (/\b(day sac|cap sac|cap lightning|cap type c)\b/.test(name)) {
    aliases.add("day sac"); aliases.add("cap sac"); aliases.add("cap");
  }
  if (/\b(bo sac|cu sac|coc sac|sac nhanh)\b/.test(name)) {
    aliases.add("bo sac"); aliases.add("cu sac"); aliases.add("coc sac"); aliases.add("bo sac nhanh");
  }
  if (name.includes("tai nghe")) aliases.add("tai nghe");
  if (/\bop lung\b/.test(name) || name.startsWith("op ")) { aliases.add("op lung"); aliases.add("op"); }
  if (name.includes("sac du phong")) aliases.add("sac du phong");
  if (prod.kind === "sim") aliases.add("sim");
  if (name.includes("ve sinh")) { aliases.add("ve sinh"); aliases.add("ve sinh may"); }
  if (/\b(sao luu|chuyen du lieu)\b/.test(name)) { aliases.add("sao luu"); aliases.add("chuyen du lieu"); }
  return [...aliases].filter(Boolean);
}
const buildCatalog = (dataset: StoreDataset): CatalogItem[] =>
  dataset.products.map((product) => ({ product, aliases: catalogAliases(product) }));

const ACCESSORY_KINDS: ProductKind[] = ["phu_kien", "cuong_luc", "sim", "dich_vu"];

function qtyInSegment(segPlain: string, alias: string): number {
  const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = segPlain.match(new RegExp(`(\\d{1,3})\\s*(?:cai|chiec|bo|day|cap|cu|tam|mieng|vien|con)?\\s*(?:${esc})\\b`));
  if (before) return Math.max(1, Number(before[1]));
  const after = segPlain.match(new RegExp(`(?:${esc})\\b[^0-9]{0,12}(?:x\\s*(\\d{1,3})|(\\d{1,3})\\s*(?:cai|chiec|bo|tam|mieng))\\b`));
  if (after) return Math.max(1, Number(after[1] || after[2]));
  return 1;
}

/** matchMultiAccessories trong HTML, trên catalog thật. */
function matchMultiAccessories(raw: string, dataset: StoreDataset): Array<{ product: Product; qty: number }> {
  const mem = buildCatalog(dataset).filter((x) => ACCESSORY_KINDS.includes(x.product.kind));
  const preSplit = String(raw || "")
    .replace(/(\d),(\d)/g, "$1\uE000$2")
    .replace(/\s+(?=\d{1,3}\s+(?:cái|cai|chiếc|chiec|bộ|bo|dây|day|cáp|cap|củ|cu|cóc|coc|cường|cuong|dán|dan|ốp|op|sim|tai)(?:\s|$|[,;]))/gi, ", ");
  const segs = splitSegs(preSplit);
  const matched: Array<{ product: Product; qty: number }> = [];
  for (const seg of segs) {
    const sp = plain(seg);
    let found: CatalogItem | null = null;
    let foundAlias = "";
    let bestLen = 0;
    const segModel = detectModel(seg);
    for (const item of mem) {
      // Cường lực/phụ kiện theo model: món ghi model khác không khớp.
      if (segModel && item.product.model && !productMatchesModel(item.product, segModel)) continue;
      for (const al of item.aliases) {
        if (al.length <= bestLen) continue;
        const re = new RegExp("(^|\\b)" + al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\b|$)");
        if (re.test(sp)) { found = item; foundAlias = al; bestLen = al.length; }
      }
    }
    if (found) {
      const qty = qtyInSegment(sp, foundAlias);
      const ex = matched.find((m) => m.product.id === found!.product.id);
      if (ex) ex.qty += qty;
      else matched.push({ product: found.product, qty });
    }
  }
  return matched;
}

/** lookupRobotProducts trong HTML, trên catalog thật. */
function lookupRobotProducts(raw: string, dataset: StoreDataset): Product[] {
  const q = plain(raw)
    .replace(/\b(hoi gia|cho hoi gia|cho hoi|gia khach le|gia khach|gia ban|gia|bao nhieu tien|bao nhieu|nhieu tien|nhieu|co con khong|con hang khong|con khong|kiem tra|tra cuu|tra|tim|xem|hoi|san pham|mon|ton kho|so luong ton|con bao nhieu trong kho|ton bao nhieu|con bao nhieu|ton)\b/g, " ")
    .replace(/[?!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!q) return [];
  const tokens = q.split(" ").filter((w) => w.length >= 2 || /^\d+$/.test(w));
  const categoryKeys = ["pin", "man hinh", "man", "camera", "cam", "cong sac", "chan sac", "loa", "mic", "vo", "nap lung", "lung", "cuong luc", "op lung", "op", "bo sac", "cu sac", "day sac", "cap sac", "tai nghe", "sim", "ve sinh"];
  const askedCat = categoryKeys.find((ck) => new RegExp("(^|\\b)" + ck + "(\\b|$)").test(q)) || "";
  const model = detectModel(raw);
  const scored = buildCatalog(dataset).map((it) => {
    const hay = plain([it.product.sku, it.product.name, it.product.model, it.product.brand, ...it.aliases].join(" "));
    if (askedCat && !new RegExp("(^|\\b)" + askedCat + "(\\b|$)").test(hay)) return { product: it.product, score: 0 };
    if (model && ["pin", "linh_kien", "cuong_luc"].includes(it.product.kind)
      && !productMatchesModel(it.product, model)) return { product: it.product, score: 0 };
    let score = 0;
    if (it.aliases.some((a) => a === q || q.includes(a))) score += 12;
    if (hay.includes(q)) score += 8;
    for (const tk of tokens) if (hay.includes(tk)) score += 2;
    return { product: it.product, score };
  }).filter((x) => x.score >= 4).sort((a, b) => b.score - a.score);
  return scored.slice(0, 4).map((x) => x.product);
}

function lookupRobotStockProducts(raw: string, dataset: StoreDataset): Product[] {
  const chunks = String(raw || "").split(/,|\s+và\s+|;|\s*\+\s*/i).map((x) => x.trim()).filter(Boolean);
  const seen = new Set<string>();
  const out: Product[] = [];
  for (const chunk of chunks) {
    for (const prod of lookupRobotProducts(chunk, dataset)) {
      if (seen.has(prod.id)) continue;
      seen.add(prod.id);
      out.push(prod);
    }
  }
  return out;
}

// ---------- Phiếu (runRobotParse trong HTML) ----------
// Bảng loại linh kiện CHUNG ở lib/import-validator (PART_TYPE_DEFS)
// cho phiếu/nhập kho/mẫu phiếu/Excel/form: loại cụ thể nhất thắng
// generic (ic wifi ≠ ic nguồn, kính camera sau ≠ camera sau,
// đèn pin ≠ pin, anten wifi ≠ wifi). Thương hiệu đối chiếu
// catalog thật (brand/tên/SKU), không whitelist thương hiệu.
type PartDef = PartTypeDef;
const partDefOf = (plainText: string): PartDef | undefined => partTypeOf(plainText)?.def;

const MODIFIER_STOP = new Set([
  "iphone", "samsung", "galaxy", "vivo", "oppo", "xiaomi", "redmi", "realme",
  "huawei", "honor", "pixel", "google", "goc", "khach", "von", "gia", "ban",
  "trong", "ngoai", "kho", "cai", "chiec", "bo", "tam", "mieng", "vien",
  "con", "soi", "cuc", "chai", "phong", "yeu", "be", "vo", "nut", "re",
  "mo", "liet", "hong", "den", "trang", "vang", "hong", "xanh", "tim",
  "do", "bac", "xam", "kem", "vtech", "pisen", "zin", "clone", "incell",
  "oled", "amoled", "chinh", "hang", "boc", "thay", "lap", "sua", "ep",
  "moi", "so", "luong", "sl", "x", "cho", "cua", "anh", "chi", "em", "khach", "may", "nay", "pro", "max", "plus", "mini", "ultra",
  "xs", "xr", "xsm", "fe", "lite",
]);
const TYPE_TOKENS = new Set(PART_TYPE_DEFS.flatMap((d) => d.keys.flatMap((k) => k.split(" "))));
const rawTokens = (raw: string): Array<{ raw: string; plain: string }> =>
  raw.split(/\s+/).map((t) => ({
    raw: t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""),
    plain: plain(t).replace(/[^a-z0-9]/g, ""),
  })).filter((t) => t.plain);
const keyEndIndex = (toks: Array<{ plain: string }>, def: PartDef): number => {
  let best = -1;
  let bestLen = 0;
  for (const key of def.keys) {
    const kt = key.split(" ");
    for (let i = 0; i + kt.length <= toks.length; i++) {
      if (kt.every((k, j) => toks[i + j].plain === k) && kt.length >= bestLen) {
        best = i + kt.length;
        bestLen = kt.length;
      }
    }
  }
  return best;
};

/** Cụm loại cụ thể chưa có trong bảng (ic sóng, camera chính,
 * cảm biến gia tốc): giữ nguyên cụm anh ghi làm loại riêng,
 * không gộp vào generic. Thương hiệu/model/giá không phải modifier. */
function specificPartDef(rawSeg: string, plainSeg: string, model: string, dataset: StoreDataset): PartDef | undefined {
  const found = partTypeOf(plainSeg);
  if (!found) return undefined;
  const genericHead: Record<string, string> = {
    Camera: "Camera", Loa: "Loa", Mic: "Mic", "Cảm biến": "Cảm biến", Anten: "Anten",
  };
  const head = found.def.label === "IC nguồn" && found.key === "ic"
    ? "IC" : genericHead[found.def.label];
  if (!head) return found.def;
  const toks = rawTokens(rawSeg);
  const end = keyEndIndex(toks, found.def);
  if (end < 0) return found.def;
  const modelToks = new Set(plain(model).split(" ").filter(Boolean));
  const catalogToks = new Set(dataset.products
    .filter((x) => x.kind === "pin" || x.kind === "linh_kien")
    .flatMap((x) => [...productDistinguishingTokens(x)]));
  const modifier: string[] = [];
  // Token đứng đầu một cụm loại khác mới cắt modifier; token nối
  // tiếp trong cụm cụ thể (thoại trong đàm thoại, âm trong thu
  // âm) giữ nguyên, không mất nửa cụm.
  const typeHeads = new Set(PART_TYPE_DEFS.flatMap((d) => d.keys.map((k) => k.split(" ")[0])));
  for (let i = end; i < toks.length && modifier.length < 2; i++) {
    const t = toks[i].plain;
    // "gia" trong cảm biến gia tốc là modifier, "giá 100k" là nhãn giá
    const giaModifier = t === "gia" && i + 1 < toks.length
      && /^[a-z]+$/.test(toks[i + 1].plain) && !MODIFIER_STOP.has(toks[i + 1].plain);
    const typeContinuation = modifier.length > 0 && TYPE_TOKENS.has(t) && !typeHeads.has(t);
    if (!giaModifier && !typeContinuation && (MODIFIER_STOP.has(t) || TYPE_TOKENS.has(t) || modelToks.has(t)
      || catalogToks.has(t) || /^\d/.test(t) || /^[a-z]\d{1,3}$/.test(t))) break;
    modifier.push(toks[i].raw);
  }
  if (!modifier.length) return found.def;
  const label = `${head} ${modifier.join(" ")}`;
  return { zone: found.def.zone, label, keys: [plain(label)], kind: "linh_kien" as ProductKind };
}

/** Thương hiệu/biến thể anh ghi ngay sau loại/model (Deji, GX,
 * Vtech…) để giữ trong tên món vắng mặt/món mới; món đã có trong
 * kho thì tên catalog thắng. */
function statedBrandToken(rawSeg: string, def: PartDef, model: string): string {
  const toks = rawTokens(rawSeg);
  let i = keyEndIndex(toks, def);
  if (i < 0) return "";
  const modelToks = new Set(plain(model).split(" ").filter(Boolean));
  while (i < toks.length) {
    const t = toks[i].plain;
    if (modelToks.has(t) || MODIFIER_STOP.has(t) && ["iphone", "samsung", "galaxy", "vivo", "oppo", "xiaomi", "redmi", "realme", "huawei", "honor", "pixel", "google", "pro", "max", "plus", "mini", "ultra", "xs", "xr", "xsm", "fe", "lite"].includes(t)
      || /^\d+$/.test(t) || /^[a-z]\d{1,3}[a-z]?$/.test(t)) { i++; continue; }
    break;
  }
  if (i >= toks.length) return "";
  const pair = i + 1 < toks.length ? `${toks[i].plain} ${toks[i + 1].plain}` : "";
  if (pair && statedBrandWord(pair) === pair) return `${toks[i].raw} ${toks[i + 1].raw}`;
  const t = toks[i].plain;
  if (t.length < 2 || TYPE_TOKENS.has(t)
    || ["goc", "khach", "von", "gia", "ban", "trong", "ngoai", "kho", "cai", "chiec", "bo", "tam", "mieng", "vien", "con", "chai", "phong", "yeu", "be", "vo", "nut", "re", "mo", "liet", "hong", "den", "trang", "vang", "xanh", "tim", "do", "bac", "xam", "kem", "moi", "so", "luong", "sl", "thay", "lap", "cho", "cua", "anh", "chi", "em", "khach", "may", "nay"].includes(t)) return "";
  return toks[i].raw;
}

// Ứng viên chỉ cùng loại cụ thể + model: generic bao biến thể
// bắt đầu bằng chính nó (Camera → Camera sau), loại cụ thể không
// khớp SKU generic/loại khác (IC wifi ≠ IC nguồn, kính camera sau
// ≠ Camera sau, đèn pin ≠ Pin).
const partNameMatchesDef = (name: string, def: PartDef): boolean => {
  const prodDef = partDefOf(plain(name));
  if (prodDef && partLabelCovers(def.label, prodDef.label)) return true;
  // Cụm cụ thể tổng hợp ngoài bảng (ic sóng): khớp nguyên cụm tên.
  return !PART_TYPE_DEFS.includes(def)
    && def.keys.some((k) => new RegExp(`(^| )${k}( |$)`).test(plain(name)));
};
const partCandidates = (dataset: StoreDataset, def: PartDef, model: string): Product[] =>
  dataset.products.filter((prod) => {
    if (!prod.model && /\+/.test(prod.name)) {
      const named = { ...prod, model: prod.name.replace(/(\d)\s*\+/g, "$1 plus") } as Product;
      if (productMatchesModel(named, model)) {
        return def.kind === "pin" ? prod.kind === "pin"
          : prod.kind === "linh_kien" && partNameMatchesDef(prod.name, def);
      }
    }
    if (def.kind === "pin") {
      return prod.kind === "pin" && productMatchesModel(prod, model);
    }
    if (prod.kind !== "linh_kien") return false;
    return partNameMatchesDef(prod.name, def) && productMatchesModel(prod, model);
  });

export interface RobotTemplateResolution {
  product: Product;
  count: number;
  model: string;
  statusText: string;
  inStock: boolean;
}

export function resolveRobotTicketTemplatePart(
  dataset: StoreDataset,
  input: { device?: string; name?: string; request?: string; source?: string; sku?: string },
): RobotTemplateResolution | null {
  if (plain(input.source || "") === "ngoai kho") return null;
  const pool = dataset.products.filter((x) => x.kind === "pin" || x.kind === "linh_kien");
  const skuRaw = clean(input.sku || "");
  if (skuRaw && isRobotSkuLike(skuRaw)) {
    const bySku = pool.find((x) => plain(x.sku) === plain(skuRaw));
    if (bySku) return resolutionOf(bySku, 1, detectModel(`${input.device || ""} ${bySku.model}`) || bySku.model);
    return null; // mã giống SKU mà sai: chờ khớp, không tự sửa
  }
  const text = `${input.device || ""} ${input.name || ""} ${input.request || ""}`;
  const model = detectModel(text);
  const p = plain(text);
  const def = specificPartDef(text, p, model, dataset);
  if (def && model) {
    const wantToks = new Set(p.split(" ").filter((x) => x && !["linh", "kien", "thay", "iphone"].includes(x)));
    let cands = partCandidates(dataset, def, model)
      .map((prod) => { const toks = plain(prod.name).split(" "); return { prod, score: toks.filter((x) => wantToks.has(x)).length * 10 - toks.filter((x) => !wantToks.has(x) && x !== "iphone" && x !== "xs").length }; })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.prod);
    // Thương hiệu ghi rõ khớp SKU mang thương hiệu đó trong
    // catalog thật; chưa có SKU riêng thì SKU trần thắng SKU hãng khác.
    const brandCands = cands.filter((x) => productBrandMatched(x, p));
    const bareCands = cands.filter((x) => productDistinguishingTokens(x).size === 0);
    if (brandCands.length) cands = brandCands;
    else if (statedBrandWord(p) && bareCands.length) cands = bareCands;
    else if (bareCands.length) cands = [...bareCands, ...cands.filter((x) => !bareCands.includes(x))];
    if (cands.length) return resolutionOf(cands[0], cands.length, model);
  }
  // Tên món đầy đủ khớp catalog (không cần model riêng).
  const namePlain = plain(input.name || "");
  if (namePlain.length >= 4) {
    const byName = pool.filter((x) => plain(x.name) === namePlain || plain(x.name).includes(namePlain));
    if (byName.length) return resolutionOf(byName[0], byName.length, model || byName[0].model);
  }
  return null;
}
function resolutionOf(product: Product, count: number, model: string): RobotTemplateResolution {
  const inStock = product.qty > 0;
  return {
    product, count, model, inStock,
    statusText: inStock
      ? `Còn hàng · tồn ${product.qty}${product.price > 0 ? "" : " · chưa có giá bán"}`
      : "Hết hàng · tồn 0",
  };
}

export interface RobotCatalogMatch {
  product: Product;
  score: number;
  exactName: boolean;
  fullQuery: boolean;
}

interface ParsedTicket {
  customerName: string; phone: string; model: string; imei: string;
  passcode: string; issue: string; laborFee: number; discount: number;
  paid: number; parts: RobotPart[]; warnings: string[];
  totalMoney: number; qty: number; color: string; condition: string;
  accessories: string[]; warrantyMonths: number; warrantyTest7: boolean;
  expectedReturnDate: string | null; note: string;
}

function parseTicketText(raw: string, ctx: RobotContext): ParsedTicket {
  const text = stripRobotCommandPrefix(raw);
  const p = plain(text);
  const warnings: string[] = [];
  const segs = splitSegs(text);

  const imeiMatch = text.replace(/[\s.-]/g, "").match(/(?<!\d)\d{15}(?!\d)/);
  const imei = imeiMatch ? imeiMatch[0] : "";
  const badImei = !imei ? text.match(/\bimei\s*[:\-]?\s*([\d\s.-]{5,20})/i) : null;
  if (badImei) warnings.push(`IMEI không đủ 15 số (mới có ${badImei[1].replace(/\D/g, "").length} số) — anh kiểm lại.`);

  const phoneMatch = text.match(/(?:\+84|0)(?:\s*[-.]?\s*\d){9}\b/);
  const phone = phoneMatch ? phoneMatch[0].replace(/[\s.-]/g, "").replace(/^\+84/, "0") : "";
  const badPhone = !phone ? text.match(/\b(?:sdt|sđt|dt)\s*[:\-]?\s*(\+?\d[\d\s.-]{7,13})/i) : null;
  if (badPhone) warnings.push("SĐT chưa bắt đầu bằng 0/+84 hoặc chưa đủ 10 số — anh kiểm lại.");

  const model = detectModel(text);
  let customerName = "";
  const labeled = text.match(/(?:khách hàng|khach hang|khách|khach|tên khách|ten khach)\s*[:\-]\s*([^,;\n]+)/i);
  if (labeled) customerName = clean(labeled[1]);
  if (!customerName) {
    const khachName = text.match(/\bkhách\s+([\wÀ-ỹ]+(?:\s+[\wÀ-ỹ]+)?)/);
    const cand = khachName ? clean(khachName[1]) : "";
    const first = cand.split(" ")[0] || "";
    const capitalized = first && first[0] === first[0].toUpperCase() && first[0] !== first[0].toLowerCase();
    if (capitalized && !/^(iphone|samsung|dua|gui|chuyen|ck)$/i.test(plain(first))) {
      customerName = cand.split(" ").filter((w) => w[0] === w[0].toUpperCase()).join(" ");
    }
  }
  if (!customerName) {
    const honor = text.match(/(?:^|\s)(?:cho\s+)?(anh|chị|chi|em|cô|co|chú|chu|bác|bac)\s+([\wÀ-ỹ]+(?:\s+[\wÀ-ỹ]+){0,2})/) || text.match(/(?:^|\s)cho\s+(a)\s+([\wÀ-ỹ]+(?:\s+[\wÀ-ỹ]+){0,2})/);
    const honorName = honor ? honor[2].split(" ").filter((w) => w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase()).join(" ") : "";
    if (honor && honorName && !/^(iphone|samsung|xiaomi|oppo|vivo|pin|man|dua|gui|tra|chuyen)/i.test(plain(honorName))) {
      honor[2] = honorName;
      customerName = `${honor[1]} ${honor[2]}`.trim();
    }
  }
  if (/^(cho anh|anh|chi|em|khach|khách)$/i.test(plain(customerName))) customerName = "";

  const passcodeMatch = text.match(/(?:passcode|pass|mat khau|mật khẩu)(?:\s*máy|\s*may)?\s*[:\-]?\s*([a-zA-Z0-9]{4,12})/i);
  const passcode = passcodeMatch ? passcodeMatch[1].trim() : "";

  const faultDict: Array<[string, string]> = [
    ["pin chai phong", "Pin chai phồng"], ["pin chai", "Pin chai"], ["pin phong", "Pin phồng"],
    ["loi pin", "Lỗi pin"], ["pin yeu", "Pin yếu"], ["man hinh be", "Màn hình bể"], ["vo man", "Vỡ màn hình"],
    ["thay man hinh", "Yêu cầu thay màn hình"], ["thay mh", "Yêu cầu thay màn hình"], ["thay man", "Yêu cầu thay màn hình"],
    ["thay pin", "Yêu cầu thay pin"], ["thay camera", "Yêu cầu thay camera"],
    ["thay lung", "Yêu cầu thay lưng"], ["thay vo", "Yêu cầu thay bộ vỏ"], ["thay loa", "Yêu cầu thay loa"],
    ["thay chan sac", "Yêu cầu thay chân sạc"], ["kinh lung be", "Kính lưng bể"], ["be kinh lung", "Bể kính lưng"],
    ["lung be", "Lưng bể"], ["lung vo", "Lưng vỡ"], ["vo lung", "Vỡ lưng"],
    ["khong sac", "Không sạc"], ["mat nguon", "Mất nguồn"], ["loa re", "Loa rè"], ["nut kinh", "Nứt kính"],
  ];
  let faults = [...new Set(faultDict.filter(([k]) => p.includes(k)).map(([, v]) => v))];
  faults = faults.filter((x) => !faults.some((y) => y !== x && plain(y).includes(plain(x))));

  let laborFee = 0, paid = 0, discount = 0;
  for (const seg of segs) {
    const sp = plain(seg);
    if (!/cong sac/.test(sp)) {
      const l = rMoneyAfter(seg, ["tien cong", "cong sua", "cong thay", "cong"]);
      if (l != null) laborFee = l;
    }
    const pd = rMoneyAfter(seg, ["tra truoc", "da thu", "dat coc", "coc"]);
    if (pd != null && !/coc sac/.test(sp)) paid = pd;
    const d = rMoneyAfter(seg, ["giam gia", "giam"]);
    if (d != null) discount = d;
  }

  const warrantyMonths = Number(p.match(/\b(?:bh|bao hanh)\s*(\d{1,2})\s*thang\b/)?.[1] || 0);
  const warrantyTest7 = /\bbao test\s*7\s*ngay\b/.test(p);
  const colorM = p.match(/\bmau\s+(trang|den|vang|hong|xanh|tim|do|bac|xam|kem)\b/);
  const color = colorM ? ({ trang: "trắng", den: "đen", vang: "vàng", hong: "hồng", xanh: "xanh", tim: "tím", do: "đỏ", bac: "bạc", xam: "xám", kem: "kem" } as Record<string, string>)[colorM[1]] : "";
  const condition = /\btray\b/.test(p) ? "Trầy nhẹ" : /\bbe\b/.test(p) ? "Bể" : "";
  const accM = text.match(/phụ kiện đi kèm\s*[:\-]?\s*([^,;\n]+)/i);
  const accessories = accM ? [clean(accM[1])] : [];
  const henM = p.match(/\bhen\s*(?:tra\s*)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  const expectedReturnDate = henM
    ? `${henM[3] ? (henM[3].length === 2 ? "20" + henM[3] : henM[3]) : new Date().getFullYear()}-${henM[2].padStart(2, "0")}-${henM[1].padStart(2, "0")}`
    : null;

  const showCost = showCostOf(ctx);
  const parts: RobotPart[] = [];
  const seenDef = new Set<string>();
  for (const seg of segs) {
    const sp = plain(seg);
    const def = specificPartDef(seg, sp, model, ctx.dataset);
    if (!def) continue;
    // Đoạn chỉ mô tả lỗi (pin chai…) không phải dòng linh kiện.
    const hasRepair = /\b(thay|lap|ep|sua|ngoai kho|trong kho)\b/.test(sp);
    const monies = rAllMoney(seg);
    const hasFaultWord = faultDict.some(([k]) => sp.includes(k)) || /\b(chai|phong|be|vo|nut|liet|hong)\b/.test(sp);
    if (hasFaultWord && !hasRepair && !monies.length && !/\bpin\b/.test(sp)) continue;
    if (seenDef.has(def.label) && parts.some((x) => x.name.startsWith(def.label))) {
      // Cùng loại linh kiện ghi hai đoạn: đoạn sau thường là giá —
      // giá đã đọc từ toàn câu ở dưới, không tạo dòng trùng.
      continue;
    }
    seenDef.add(def.label);
    let cost = rMoneyAfter(seg, ["gia goc", "goc", "von"]);
    if (cost == null) cost = rMoneyAfter(text, ["gia goc", "goc", "von"]);
    const segNoCost = seg.replace(/(?:giá gốc|gia goc|gốc|goc|vốn|von)\s*[:\-]?\s*\S+/i, " ");
    let price = rMoneyAfter(segNoCost, ["gia khach", "gia ban", "gia", "khach", "ban"]);
    if (price == null) price = rMoneyAfter(text, ["gia khach", "gia ban", "khach", "ban"]);
    if (price == null) {
      const ms = rAllMoney(segNoCost).filter((v) => v !== cost);
      if (ms.length) price = ms[ms.length - 1];
    }
    const qtyM = sp.match(/(?:^|\s)(\d{1,2})\s*(?:cai|vien|chiec|bo)\s*(?:pin|man|camera|loa|mic|lung|vo)\b/)
      || sp.match(/(?:^|\s)(\d{1,2})\s+(?:pin|man hinh|camera|loa|mic|ic|board|khung|anten|den pin)\b/)
      // SL nguyên sau tên món/model: pin iPhone XS 2 cái, pin x2
      || sp.match(/(?:^|\s)(\d{1,2})\s*(?:cai|vien|chiec|bo|tam|mieng)\b/)
      || sp.match(/\b(?:pin|man hinh|camera|loa|mic|ic|board|khung|anten|den pin|sau|truoc|ngoai|trong|thoai|chuong|wifi|iphone|xs|pro|max|plus|mini|ultra|fe)\s+x\s*(\d{1,2})\b/)
      || sp.match(/(?:^|\s)(\d{1,2})\s*x\b/);
    const qty = qtyM ? Math.max(1, Number(qtyM[1])) : 1;
    const forceOut = /\bngoai kho\b/.test(sp);
    const forceIn = /\btrong kho\b/.test(sp);
    const cands = forceOut ? [] : partCandidates(ctx.dataset, def, model);
    // Thương hiệu ghi rõ khớp SKU mang thương hiệu đó trong catalog
    // thật (Deji/GX/Pisen…), không lặng chọn SKU trần; thương hiệu
    // chưa có SKU riêng (Vtech) vào SKU trần như nhập kho; không ghi
    // thương hiệu thì SKU trần thắng SKU mang hãng.
    const brandCands = cands.filter((x) => productBrandMatched(x, sp) || productBrandMatched(x, p));
    const bareCands = cands.filter((x) => productDistinguishingTokens(x).size === 0);
    const brandWord = statedBrandWord(sp) || statedBrandWord(p);
    const pool = brandCands.length ? brandCands
      : brandWord && bareCands.length ? bareCands
      : [...bareCands, ...cands.filter((x) => !bareCands.includes(x))];
    const matchInv = pool.find((x) => x.qty > 0) || null;
    const outStock = !matchInv ? pool[0] || null : null;
    // Root fix HTML: không khớp kho nhưng đủ Giá gốc + Giá khách
    // → Ngoài kho · Chờ mua linh kiện, không kẹt Chờ khớp mã kho.
    const autoOutside = !matchInv && !outStock && !forceOut && !forceIn;
    const brandToken = statedBrandToken(seg, def, model);
    const partName = `${def.label}${brandToken ? ` ${brandToken}` : ""} ${model}`.trim();
    if (matchInv) {
      const isPin = def.kind === "pin";
      // Chỉ pin tự ra Giá khách từ kho; pin chưa giá bán thì chặn
      // rõ, không lấy Giá gốc thay (luật live).
      const sale = isPin ? matchInv.price : (price ?? (matchInv.price > 0 ? matchInv.price : null));
      if (isPin && matchInv.price <= 0) warnings.push(`Pin ${model} trong kho chưa có giá bán — ADMIN bổ sung giá bán trước khi tạo phiếu.`);
      if (matchInv.qty <= 0) warnings.push(`${matchInv.name} trong kho đã hết hàng (tồn 0) — anh kiểm lại nguồn linh kiện.`);
      if (cands.length > 1 && brandCands.length !== 1) warnings.push(`Kho có ${cands.length} món khớp ${partName} — anh kiểm lại mã/giá trong form phiếu.`);
      parts.push({
        name: matchInv.name, where: "trong kho", productId: matchInv.id, sku: matchInv.sku,
        qty, cost: showCost ? (cost ?? matchInv.cost) : null, sale,
        stock: matchInv.qty, status: "Trong kho · Chờ xác nhận xuất kho",
        request: `Yêu cầu thay ${def.label.toLowerCase()}`,
      });
    } else if (outStock) {
      warnings.push(`${partName}: Hết hàng (${outStock.sku} tồn 0) — Chưa chọn nguồn, anh chọn Ngoài kho chờ mua hoặc món khác.`);
      parts.push({
        name: partName, where: "chờ khớp mã kho", productId: null, sku: outStock.sku,
        qty, cost: showCost ? cost : null, sale: price, stock: 0,
        status: "Hết hàng",
        request: `Yêu cầu thay ${def.label.toLowerCase()}`,
      });
    } else if (forceIn) {
      warnings.push(`${partName}: Chưa chọn nguồn — ghi rõ trong kho nhưng kho không có món này, anh chọn lại nguồn.`);
      parts.push({
        name: partName, where: "chờ khớp mã kho", productId: null, sku: "",
        qty, cost: showCost ? cost : null, sale: price, stock: null,
        status: "Chưa chọn nguồn",
        request: `Yêu cầu thay ${def.label.toLowerCase()}`,
      });
    } else if (forceOut || autoOutside) {
      parts.push({
        name: partName, where: "ngoài kho", productId: null, sku: "",
        qty, cost: showCost ? cost : null, sale: price, stock: null,
        status: "Ngoài kho · Chờ mua linh kiện",
        request: `Yêu cầu thay ${def.label.toLowerCase()}`,
      });
      if (price == null) warnings.push(`${partName} ngoài kho chưa có giá khách — anh ghi giá khách tay trong form phiếu.`);
      if (cost == null && showCost) warnings.push(`${partName} ngoài kho chưa có giá gốc — anh ghi giá gốc tay trong form phiếu.`);
    } else {
      warnings.push(`Chưa khớp mã linh kiện trong kho cho ${partName}. Chưa đủ căn cứ tự nhận Ngoài kho; anh chọn Trong kho/Ngoài kho hoặc ghi rõ Ngoài kho kèm giá gốc và giá khách.`);
      parts.push({
        name: partName, where: "chờ khớp mã kho", productId: null, sku: "",
        qty, cost: showCost ? cost : null, sale: price, stock: null,
        status: "Chờ khớp mã kho",
        request: `Yêu cầu thay ${def.label.toLowerCase()}`,
      });
    }
  }

  const issue = faults.join(", ")
    || (parts.length ? parts.map((x) => x.request).filter(Boolean).join(", ") : "")
    || "Cần kiểm tra theo ghi chú robot";
  const totalMoney = rMoneyAfter(text, ["gia ban", "gia"]) || (rAllMoney(text)[0] || 0);
  const qtyMatch = p.match(/\b(\d+)\s*(?:cai|chiec|bo|pin|man|cuong luc|op)/) || p.match(/(?:nhap kho|ban nhanh)\s+(\d+)\b/);
  return {
    customerName, phone, model, imei, passcode, issue, laborFee, discount,
    paid, parts, warnings, totalMoney,
    qty: qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 1,
    color, condition, accessories, warrantyMonths, warrantyTest7,
    expectedReturnDate, note: "",
  };
}

function parseTicketTemplate(raw: string, ctx: RobotContext): RobotResult {
  const { header, blocks } = parseTemplateRaw(raw);
  const showCost = showCostOf(ctx);
  const warnings: string[] = [];
  if (!showCost && blocks.some((b) => templateMoney(b.fields.cost || "") != null)) {
    warnings.push("Giá gốc chỉ ADMIN — SALES không xem/nhập giá gốc, Robot đã bỏ qua giá gốc trong mẫu.");
  }
  const model = detectModel(header.device || "")
    || detectModel(blocks.map((b) => b.fields.name || "").join(" "))
    || clean(header.device || "");
  const parts: RobotPart[] = [];
  for (const block of blocks) {
    if (!block.enabled || templateBlockIsEmpty(block)) continue;
    const f = block.fields;
    const source = plain(f.source || "").replace(/[[\]]/g, "").trim();
    const sale = templateMoney(f.sale || "");
    const cost = templateMoney(f.cost || "");
    const name = clean(f.name || "") || clean(f.request || "") || `Linh kiện ${block.n}`;
    if (source === "ngoai kho") {
      parts.push({
        name, where: "ngoài kho", productId: null, sku: "", qty: 1,
        cost: showCost ? cost : null, sale, stock: null,
        status: clean(f.status || "") || "Ngoài kho · Chờ mua linh kiện", request: clean(f.request || ""),
      });
      continue;
    }
    const resolved = resolveRobotTicketTemplatePart(ctx.dataset, {
      device: header.device, name: f.name, request: f.request, source: f.source, sku: f.sku,
    });
    if (resolved && resolved.inStock) {
      const prod = resolved.product;
      parts.push({
        name, where: "trong kho", productId: prod.id, sku: prod.sku, qty: 1,
        cost: showCost ? prod.cost : null,
        sale: prod.price,
        stock: prod.qty, status: clean(f.status || "") || resolved.statusText,
        request: clean(f.request || ""),
      });
    } else if (resolved && !resolved.inStock) {
      warnings.push(`${name}: Hết hàng (${resolved.product.sku} tồn 0) — chưa gắn phiếu, anh chọn nguồn khác hoặc ghi ngoài kho.`);
      parts.push({
        name, where: "chờ khớp mã kho", productId: null, sku: resolved.product.sku, qty: 1,
        cost: showCost ? cost : null, sale, stock: 0,
        status: "Hết hàng", request: clean(f.request || ""),
      });
    } else if (source !== "trong kho" && sale != null && sale > 0) {
      warnings.push(`${name}: Chưa chọn nguồn — catalog không có món này, Robot để Ngoài kho · Chờ mua linh kiện với giá tay.`);
      parts.push({
        name, where: "ngoài kho", productId: null, sku: "", qty: 1,
        cost: showCost ? cost : null, sale, stock: null,
        status: clean(f.status || "") || "Ngoài kho · Chờ mua linh kiện", request: clean(f.request || ""),
      });
    } else {
      warnings.push(`Linh kiện ${block.n} (${name}) chưa khớp mã kho và chưa đủ giá gốc/giá khách để nhận Ngoài kho — anh chọn nguồn hoặc điền đủ giá tay.`);
      parts.push({
        name, where: "chờ khớp mã kho", productId: null, sku: clean(f.sku || ""), qty: 1,
        cost: showCost ? cost : null, sale, stock: null,
        status: "Chờ khớp mã kho", request: clean(f.request || ""),
      });
    }
  }
  const laborFee = templateMoney(header.labor || "") ?? 0;
  const discount = templateMoney(header.discount || "") ?? 0;
  const paidBefore = templateMoney(header.paidBefore || "") ?? 0;
  const total = Math.max(0, parts.reduce((s, x) => s + (x.sale ?? 0) * x.qty, 0) + laborFee - discount);
  if (!model) warnings.push("Phiếu chưa rõ model máy — anh điền thiết bị/model trong form phiếu.");
  if (!parts.length) warnings.push("Phiếu chưa có linh kiện nào đang bật — anh kiểm lại mẫu phiếu.");
  if (parts.some((x) => x.sale == null)) warnings.push("Còn linh kiện chưa có giá khách — Robot không tự bịa giá.");
  const ticket: RobotTicketDraft = {
    customerName: clean(header.customer || ""), customerPhone: clean(header.phone || ""),
    model, imei: clean(header.imei || ""), color: "", passcode: "",
    condition: clean(header.condition || ""), fault: clean(header.fault || "") || "Cần kiểm tra theo ghi chú robot",
    accessories: [], note: clean(header.note || ""), parts, laborFee, discount,
    paidBefore, warrantyMonths: 0, warrantyTest7: false,
    expectedReturnDate: null, robotSourceText: raw,
  };
  const remaining = Math.max(0, total - paidBefore);
  const ok = Boolean(model && parts.length && !parts.some((x) => x.where === "chờ khớp mã kho" || x.sale == null));
  return result("ticket", ok,
    `Nháp phiếu ${ticket.customerName || "khách (trống)"} · ${model || "chưa rõ model"} · tổng dự kiến ${formatVnd(total)} · còn lại dự kiến ${formatVnd(remaining)}.\n`
    + parts.map((x) => `• ${x.name} × ${x.qty} — ${x.status || x.where}${showCost && x.cost != null ? ` · giá gốc ${formatVnd(x.cost)}` : ""} · giá khách ${x.sale != null ? formatVnd(x.sale) : "chưa có"}`).join("\n")
    + "\nChưa lưu phiếu chính, chưa ghi sổ / chưa trừ kho — anh kiểm rồi xác nhận trong app chính mới lưu/xuất kho.",
    warnings, { type: "ticket", ticket, total, remaining }, null, raw);
}

// ---------- Nhập kho (matchMultiInventoryRestock trong HTML) ----------
function importCandidates(dataset: StoreDataset, kind: ProductKind, model: string, namePlain: string, def?: PartDef): Product[] {
  // Ứng viên chỉ cùng loại + biến thể + model (camera sau không
  // lẫn camera trước/loa/màn hình cùng model).
  if (def && (kind === "pin" || kind === "linh_kien")) {
    if (model) return partCandidates(dataset, def, model);
    return dataset.products.filter((prod) => prod.kind === kind
      && def.keys.some((k) => new RegExp(`(^| )${k}( |$)`).test(plain(prod.name))));
  }
  return dataset.products.filter((prod) => {
    if (prod.kind !== kind) return false;
    if (kind === "pin" || kind === "linh_kien" || isPhoneKind(kind)) {
      return model ? productMatchesModel(prod, model) : plain(prod.name) === namePlain;
    }
    const hay = plain(prod.name);
    return hay === namePlain || namePlain.includes(hay) || hay.includes(namePlain);
  });
}

function parseImport(raw: string, ctx: RobotContext): RobotResult {
  const text = stripRobotCommandPrefix(raw);
  const p = plain(text);
  if (!ctx.isAdmin) {
    return result("import", false,
      "Nhập kho chỉ ADMIN — SALES không nhập/sửa kho và không xem giá gốc. Chưa tạo nháp, chưa ghi kho/tiền.",
      ["Nhập kho chỉ ADMIN."], null, null, raw);
  }
  const ambQty = ambiguousQuantityPhrase(text);
  if (ambQty) {
    return result("import", false,
      `Số lượng chưa rõ (“${ambQty}”) — anh ghi số lượng nguyên rõ ràng (vd nhập kho 2 …) rồi gửi lại. Chưa tạo nháp, chưa ghi kho/tiền.`,
      [`Số lượng chưa rõ (“${ambQty}”) — ghi số nguyên rõ ràng.`], null, null, raw);
  }
  if (/\b(roi ban|ban cho|ghi chi|ghi thu)\b/.test(p)) {
    return result("import", false,
      "Câu lệnh có hai ý (nhập kho + bán/thu/chi) — anh tách từng lệnh để Robot không ghi nhầm. Chưa tạo nháp, chưa ghi kho/tiền.",
      ["Hai ý trong một câu lệnh — anh tách lệnh."], null, null, raw);
  }
  // Cụm chủ thể / nhãn giá lạ: unknown hỏi ánh xạ (panel ROOTFIX).
  const subjectM = text.match(/(?:lấy từ|lay tu|mua ở|mua o|từ|tu)\s+([^,;\n]+)/i);
  const hasUnknownPriceLabel = /\bdau vao\b/.test(p);
  if (hasUnknownPriceLabel || (subjectM && classifySubjectPhrase(subjectM[0]).state === "unknown"
    && /\b(cho|ven|rach|bai|kho tong|tong kho)\b/.test(plain(subjectM[1])))) {
    const q = hasUnknownPriceLabel
      ? "“Đầu vào” là Giá gốc và “Bán ra” là Giá khách phải không? Robot chưa tự đoán nhãn giá lạ — anh ghi rõ “giá gốc … giá khách …” rồi gửi lại. Chưa tạo nháp, chưa ghi kho/tiền."
      : classifySubjectPhrase(subjectM![1]).question!;
    return result("import", false, q, [q], null, null, raw);
  }
  const explicitNew = /\bmon moi\b/.test(p);
  const model = detectModel(text);
  const segs = splitSegs(text);
  // Đếm món: nhiều đoạn món khác nhau thì tách lệnh/Excel, không
  // lặng bỏ món sau (Bản nháp kho mỗi lần một món ở form Kho).
  const itemSegs = segs.filter((seg) => {
    const sp = plain(seg);
    if (/^(nhap kho|nhap hang|luu vao kho|luu kho|kho tong|them vao kho)$/.test(sp)) return false;
    if (/^(sku|ma kho|ma sku)\b/.test(sp)) return false;
    if (/^(gia|gia von|von|gia goc|goc|gia nhap|gia ban|gia khach|khach|ban|nha cung cap|ncc)\b/.test(sp)
      && !/\b(pin|man hinh|camera|loa|mic|day sac|cap sac|bo sac|cu sac|cuong luc|op lung|tai nghe|sim|iphone|samsung|galaxy|vivo|oppo|xiaomi|redmi|realme)\b/.test(sp)) return false;
    return /\b(pin|man hinh|man|camera|cam|loa|mic|cong sac|chan sac|nap lung|kinh lung|kinh camera|vo may|khung may|vien may|board sac|cap nguon|anten|den pin|cam bien|van tay|keo|ic|flash|oc vit|day sac|cap sac|bo sac|cu sac|coc sac|cuong luc|op lung|tai nghe|sac du phong|sim|ve sinh|iphone|samsung|galaxy|vivo|oppo|xiaomi|redmi|realme|huawei)\b/.test(sp);
  });
  const distinctKinds = new Set(itemSegs.map((seg) => {
    const sp = plain(seg);
    const def = partDefOf(sp);
    if (def) return def.label;
    if (/\b(day sac|cap sac)\b/.test(sp)) return "day sac";
    if (/\b(bo sac|cu sac|coc sac)\b/.test(sp)) return "bo sac";
    if (/\bcuong luc\b/.test(sp)) return "cuong luc";
    if (/\btai nghe\b/.test(sp)) return "tai nghe";
    if (/\bop lung\b/.test(sp)) return "op lung";
    return detectModel(seg) || sp;
  }));
  if (distinctKinds.size > 1) {
    return result("import", false,
      "Câu lệnh có nhiều món khác nhau — Bản nháp kho ở form Kho mỗi lần một món. Anh tách từng lệnh hoặc nhập bằng Excel để preview đủ các dòng. Chưa tạo nháp, chưa ghi kho/tiền.",
      ["Nhiều món trong một lệnh nhập kho."], null, null, raw);
  }

  // Số lượng: tránh nhầm số model/dung lượng/%/tiền (HTML).
  const pForQty = p
    .replace(/\b(?:pin|man hinh|man|camera|loa|mic|kinh lung|vo may|chan sac|cong sac|cuong luc|op lung)\s+(?:(?:vtech|pisen|zin|clone|boc may|chinh hang|incell|oled|amoled)\s+)?(?:1[0-9]|[6-9])(?:\s+(?:pro max|pro|plus|mini))?\b/g, " ")
    .replace(/\b(?:1[0-9]|[6-9])\s+(?:pro max|pro|plus|mini)\b/g, " ")
    .replace(/\b(?:iphone|ip)\s*(?:1[0-9]|[5-9]|xs\s*max|xsm|xs|xr|x)(?:\s+(?:pro\s*max|promax|pro|plus|mini|pm))?\b/g, " ")
    .replace(/\b(?:s|a|note)\d{1,3}(?:u|ultra|plus|fe)?\b/g, " ")
    .replace(/\b[a-wyz]\d{1,3}\b/g, " ")
    .replace(/\b\d{2,4}\s*gb\b/g, " ")
    .replace(/\b\d{1,3}\s*%/g, " ")
    .replace(/\b\d+tr\d{1,6}\b/g, " ").replace(/\b\d+(?:[.,]\d+)?\s*(?:trieu|tr|nghin|k)\b/g, " ")
    .replace(/\b\d{9,}\b/g, " ");
  let qty: number | null = null;
  const qtyUnit = pForQty.match(/(?:^|\s)(-?\d{1,3})\s*(?:cai|chiec|bo|vien|cuc|tam|mieng|may|con|soi|hop)\b/);
  const qtyX = pForQty.match(/\bx\s*(-?\d{1,3})\b/) || pForQty.match(/(?:^|\s)(-?\d{1,3})\s*x\b/);
  const qtyLead = pForQty.match(/(?:so luong|sl)\s*[:\-]?\s*(-?\d{1,3})\b/)
    || pForQty.match(/(?:nhap kho|nhap hang|nhap|them vao kho|dua vao kho|them|mua)\s+(?:them\s+)?(-?\d{1,3})\b/);
  const qtyAny = pForQty.match(/(?:^|\s)(-?\d{1,3})\b/);
  const qtyM = qtyUnit || qtyX || qtyLead || qtyAny;
  if (qtyM) qty = Number(qtyM[1]);
  if (qty == null) qty = 1;

  let cost = rMoneyAfter(text, ["gia von", "von", "gia goc", "goc", "gia nhap"]);
  if (cost == null) { const per = plain(text).match(/(\d+(?:[.,]\d+)?\s*(?:tr|k))\s*\/\s*(?:cai|vien|chiec)/); if (per) cost = parseMoneyToken(per[1]); }
  if (cost == null) cost = rMoneyAfter(text, ["moi cai", "moi vien", "moi chiec"]);
  if (cost == null) { const tot = rMoneyAfter(text, ["tong"]); if (tot != null && qty > 0) cost = Math.round(tot / qty); }
  let price = rMoneyAfter(text, ["gia khach", "gia ban", "ban ra", "khach", "ban"]);
  const skuM = plain(text).match(/\b(?:sku|ma kho|ma)\s*[:\-]?\s*([a-z0-9]+(?:[-_][a-z0-9]+)+)/i);
  const explicitSku = skuM ? skuM[1].toUpperCase() : "";
  const imeiM = text.replace(/[\s.-]/g, "").match(/(?<!\d)\d{15}(?!\d)/);
  const imei = imeiM ? imeiM[0] : "";

  // Loại + tên món: loại cụ thể giữ nguyên cụm (ic wifi, board sạc,
  // khung máy, đèn pin… là linh kiện, không thành điện thoại).
  const def0 = specificPartDef(text, p, model, ctx.dataset);
  const def = def0 && !/\b(day sac|cap sac|bo sac|cu sac|coc sac|cuong luc|op lung|tai nghe|sac du phong)\b/.test(p)
    ? def0 : undefined;
  const accMatch = matchMultiAccessories(text, ctx.dataset)[0];
  let kind: ProductKind | null = null;
  let name = "";
  const genericNoModel = ["Camera", "Loa", "Mic", "Màn hình", "Kính lưng", "Bộ vỏ máy", "Wifi", "Main"];
  if (def && (def.kind === "pin" || model || /\b(linh kien|thay)\b/.test(p)
    || !genericNoModel.includes(def.label))) {
    kind = def.kind;
    const brandToken = statedBrandToken(text, def, model);
    name = `${def.label}${brandToken ? ` ${brandToken}` : ""} ${model}`.trim();
  } else if (accMatch || /\b(day sac|cap sac|bo sac|cu sac|coc sac|cuong luc|cl|op lung|tai nghe|sac du phong|sim|ve sinh)\b/.test(p)) {
    kind = accMatch?.product.kind
      || (/\b(cuong luc|cl)\b/.test(p) ? "cuong_luc" : /\bsim\b/.test(p) ? "sim"
        : /\bve sinh\b/.test(p) ? "dich_vu" : "phu_kien");
    name = accMatch?.product.name
      || (/\bday sac|cap sac\b/.test(p) ? "Dây sạc" : /\bbo sac\b/.test(p) ? "Bộ sạc"
        : /\bcu sac|coc sac\b/.test(p) ? "Củ sạc" : /\b(cuong luc|cl)\b/.test(p) ? `Cường lực ${model}`.trim()
        : /\btai nghe\b/.test(p) ? "Tai nghe" : /\bop lung\b/.test(p) ? `Ốp lưng ${model}`.trim()
        : /\bsac du phong\b/.test(p) ? "Sạc dự phòng" : /\bsim\b/.test(p) ? "SIM" : "Phụ kiện");
  } else if (model) {
    kind = /\biphone\b/i.test(model) ? "may_iphone" : "may_android";
    name = model;
  }
  if (!kind || !name) {
    return result("import", false,
      "Thiếu tên món/máy, số lượng, giá vốn — anh ghi rõ tên món/model, số lượng và giá gốc. Chưa tạo nháp, chưa ghi kho/tiền.",
      ["Thiếu tên món/model, số lượng hoặc giá gốc."], null, null, raw);
  }

  // Đối chiếu catalog thật: thương hiệu ghi kèm (Vtech/Pisen…)
  // không sinh SKU trùng — món cùng loại+model đã có thì nhập
  // thêm vào SKU đó; nhiều ứng viên khác thương hiệu thì hỏi chọn.
  let existing: Product | null = null;
  const warnings: string[] = [];
  if (!explicitNew) {
    if (explicitSku) {
      existing = ctx.dataset.products.find((x) => plain(x.sku) === plain(explicitSku)) || null;
    }
    if (!existing && imei) {
      existing = ctx.dataset.products.find((x) => x.imei === imei) || null;
    }
    if (!existing) {
      const cands = importCandidates(ctx.dataset, kind, model, plain(name), def);
      // Thương hiệu đối chiếu catalog thật (brand/tên/SKU): Deji/GX
      // có SKU riêng thì vào SKU đó; chưa có SKU riêng vào SKU trần.
      const brandCands = cands.filter((x) => productBrandMatched(x, p));
      const exactCands = cands.filter((x) => plain(x.name) === plain(name));
      const bareCands = cands.filter((x) => productDistinguishingTokens(x).size === 0);
      if (brandCands.length >= 1) existing = brandCands[0];
      else if (bareCands.length === 1) existing = bareCands[0];
      else if (exactCands.length === 1) existing = exactCands[0];
      else if (cands.length === 1) existing = cands[0];
      else if (cands.length > 1) {
        const list = cands.map((x) => `${x.name} (${x.sku}, tồn ${x.qty})`).join("; ");
        return result("import", false,
          `Có ${cands.length} ứng viên khớp ${name} — anh chọn đúng SKU rồi gõ lại kèm mã, hoặc ghi “món mới” nếu là món khác thật: ${list}. Chưa tạo nháp nhập kho, chưa tăng tồn.`,
          [`Có ${cands.length} ứng viên khớp — anh chọn đúng SKU.`], null, null, raw);
      }
    }
  }
  if (existing) {
    // Giữ tên anh ghi để validator chung bắt tên lệch loại/thương
    // hiệu so với SKU (mã explicit sai hãng → đỏ); khớp đúng thì
    // preview lấy tên catalog ở dưới.
    kind = existing.kind;
    if (explicitSku && plain(explicitSku) !== plain(existing.sku)) {
      warnings.push(`Món đã có trong kho (${existing.sku}) — nhập thêm vào SKU này, không tạo SKU trùng ${explicitSku}.`);
    } else {
      warnings.push(`Món đã có trong kho (${existing.sku}) — nhập thêm vào món này, không tạo món/SKU trùng.`);
    }
  }
  const preview = validateImportRow({
    name, kind, sku: existing?.sku || explicitSku, imei,
    existingId: existing?.id ?? null,
    importQty: qty, cost, price,
    skuAutoGenerate: true, explicitNewItem: explicitNew,
    variantName: text,
  }, ctx.dataset.products);
  if (existing && preview.checkStatus !== "red") preview.name = existing.name;
  if (cost == null && kind !== "dich_vu" && preview.checkStatus !== "red") {
    preview.checkStatus = "red";
    preview.errors.push("Thiếu giá vốn (Giá gốc) — nhập kho bằng câu lệnh phải ghi vốn, Robot không lặng lấy giá cũ.");
  }
  warnings.push(...preview.warnings, ...preview.errors);
  if (price == null && !warnings.includes(IMPORT_PRICE_WARNING)) warnings.push(IMPORT_PRICE_WARNING);
  if (["cuong_luc", "sim", "dich_vu"].includes(kind)) {
    warnings.push(`${IMPORT_DRAFT_LABEL}: món không quản tồn — xác nhận không cộng tồn kho.`);
  }
  const ok = preview.checkStatus !== "red";
  const draft: RobotDraft = {
    type: "import", kind, name: preview.name, sku: preview.sku,
    model: existing?.model || model, imei: preview.imei, color: "",
    brand: existing?.brand || "", qty: preview.importQty,
    cost: preview.cost, price,
    existingProductId: preview.existingId, preview,
  };
  const answer = `${IMPORT_DRAFT_LABEL}: ${preview.name} · ${preview.sku ? `SKU ${preview.sku}` : "SKU chưa có, Kho tự sinh khi lưu"} · nhập ${preview.importQty} · vốn ${preview.cost != null ? formatVnd(preview.cost) : "chưa có"}/món · tổng tiền nhập ${formatVnd((preview.cost ?? 0) * preview.importQty)} · tồn hiện tại ${preview.currentQty} · tồn sau nhập ${preview.afterQty} · giá khách ${preview.price != null ? formatVnd(preview.price) : "chưa có"} · chưa tăng tồn.`
    + (preview.errors.length ? `\n${preview.errors.join(" ")}` : "")
    + "\nChưa tăng tồn — chờ anh bấm Xác nhận nhập kho ở Kho tổng. Chưa ghi sổ / chưa trừ kho, không đưa vào Giỏ thanh toán.";
  return result("import", ok, answer, warnings, draft, null, raw);
}

export function normalizeImportSentence(
  raw: string,
  force?: RobotForceIntent,
  dataset?: StoreDataset,
): { canonical: string } | { missing: string[] } | null {
  const text = stripRobotCommandPrefix(raw);
  const p = plain(text);
  const isImport = force === "inventory"
    || /\b(nhap kho|nhap hang|luu vao kho|them vao kho)\b/.test(p);
  if (!isImport) return null;
  if (!/\b(pin|man|camera|loa|day sac|cap sac|bo sac|cuong luc|iphone|samsung|galaxy|vivo|oppo)\b/.test(p)) {
    return { missing: ["tên món/model"] };
  }
  void dataset;
  return { canonical: text };
}

// ---------- Nhận diện ý (detectRobotIntent trong HTML) ----------
type HtmlIntent =
  | { type: "multi" }
  | { type: "guide"; route: string; label: string; text: string }
  | { type: "warranty" }
  | { type: "notifications" }
  | { type: "nav"; label: string; route: string }
  | { type: "ticket" | "inventory" | "accessory" | "order" | "unknown" }
  | { type: "cash"; kind: "thu" | "chi" }
  | { type: "qa"; topic: "revenue" | "debt" | "stock" | "tickets" }
  | { type: "price" | "stock_lookup"; items: Product[] };

function detectHtmlIntent(raw: string, dataset: StoreDataset): HtmlIntent {
  const p = plain(stripRobotCommandPrefix(raw));
  if (/^cach\b/.test(p) || /\bhuong dan\b/.test(p)) return { type: "guide", route: "/(tabs)/repairs", label: "Sửa chữa", text: "Anh thao tác trực tiếp ở màn tương ứng — Robot chỉ hướng màn, chưa tạo nháp." };
  if (/\b(dung|khong)\s+(nhap kho|tao phieu|ban|ghi chi|ghi thu)\b/.test(p)) return { type: "guide", route: "/(tabs)", label: "Tổng quan", text: "Đã nghe phủ định — Robot không làm việc đó, chưa tạo nháp." };
  const verbHits = [/(?:^|\b)(?:tao phieu|tiep nhan)\b/, /(?:^|\b)ban\b/, /(?:^|\b)(?:nhap kho|nhap hang|nhap)\b/, /(?:^|\b)(?:chi|ghi chi)\b/, /(?:^|\b)(?:ghi thu|thu khac)\b/]
    .filter((re) => re.test(p)).length;
  if (verbHits >= 2 && /\b(roi|va|kem theo)\b/.test(p) && !/^ban\b/.test(p)) return { type: "multi" };
  if (/\bchi\b/.test(p) && /\bthu\b/.test(p) && /\bva\b/.test(p)) return { type: "multi" };
  if (/\b(thu no|tra no|thu tien phieu|thu them tien don|thu tien don|thu tien hang)\b/.test(p)
    || /^thu\b.*\b(tien sua|sua may|tien phieu)\b/.test(p)) {
    const amt = rAllMoney(raw)[0];
    const who = raw.match(/(?:khách|khach|anh|chị|chi)\s+([A-ZÀ-Ỹ][\wÀ-ỹ]+)/)?.[1] || "";
    return { type: "guide", route: "/(tabs)/orders", label: "Đơn hàng", text: `Thu ${who ? `khách ${who} ` : ""}${amt ? formatVnd(amt) + " " : ""}— thu tiền sửa/nợ xác nhận tại đúng đơn/phiếu ở Đơn hàng/Khách & Công nợ để PaymentEvent ghi một lần, Robot không ghi quỹ tay. Chưa ghi sổ.` };
  }
  const guide: Array<[RegExp, string, string]> = [
    [/\b(huy don|hoan tien|tra hang)\b/, "/(tabs)/orders", "Đơn hàng"],
    [/\b(xoa phieu|huy phieu|tra may phieu)\b/, "/(tabs)/repairs", "Sửa chữa"],
    [/\b(sua gia|cap nhat ton|doi gia)\b/, "/(tabs)/inventory", "Kho hàng"],
    [/\b(sao luu|khoi phuc du lieu)\b/, "/(tabs)/backup", "Sao lưu"],
    [/\b(dang xuat|doi pin)\b/, "/(tabs)/system", "Hệ thống"],
    [/\b(tim phieu)\b/, "/(tabs)/repairs", "Sửa chữa"],
    [/\b(tim khach)\b/, "/(tabs)/customers", "Khách hàng"],
    [/\b(tim don)\b/, "/(tabs)/orders", "Đơn hàng"],
  ];
  for (const [re, route, label] of guide) {
    if (re.test(p)) return { type: "guide", route, label, text: `Robot không tự làm việc này — anh tự thao tác ở màn ${label}, Robot chỉ hướng màn.` };
  }
  if (/\b(bao hanh sap het|sap het bao hanh|tra bao hanh|kiem tra bao hanh|bao hanh con)\b/.test(p)) return { type: "warranty" };
  if (/\b(thong bao|viec can lam|yeu cau khach)\b/.test(p)) return { type: "notifications" };
  if (/\b(hang sap het|sap het hang|ton thap|hang thieu)\b/.test(p)) return { type: "qa", topic: "stock" };
  if (/\b(lai bao nhieu|loi nhuan|so du quy|quy con bao nhieu|hom nay thu bao nhieu|bao cao)\b/.test(p)) return { type: "qa", topic: "revenue" };
  if (/\b(ai dang no|khach nao no|no bao nhieu)\b/.test(p)) return { type: "qa", topic: "debt" };
  if (/\b(phieu nao cho lay|phieu cho lay|cho lay may)\b/.test(p)) return { type: "qa", topic: "tickets" };
  if (/\b(dua|them)\b.*\bvao gio\b/.test(p)) return { type: "accessory" };
  if (/^ban\b/.test(p) && /\b(pin|man hinh|camera|loa|mic|chan sac|kinh lung)\b/.test(p)) return { type: "guide", route: "/(tabs)/inventory", label: "Kho hàng", text: `Bán linh kiện phải chọn đúng SKU trong Kho — ứng viên: ${lookupRobotProducts(raw, dataset).map((x) => `${x.name} (${x.sku})`).join("; ") || "chưa thấy món khớp"}. Robot chưa đưa vào giỏ, anh chọn đúng mã rồi bán ở Kho/Bán nhanh.` };
  if (/^them\b/.test(p) && /\b(von|goc|khach|gia ban|hang)\b/.test(p)) return { type: "inventory" };
  if (/\b(vao kho|cho vao kho|dua vao kho|hang ve|mua ve|bo sung kho|bo sung vao kho|nap kho)\b/.test(p)) return { type: "inventory" };
  if (/^nk\b/.test(p)) return { type: "inventory" };
  if (/\bnhap\b/.test(p) && /\bvon\b/.test(p) && !/^ban\b/.test(p)) return { type: "inventory" };
  if ((/^mua\b/.test(p) && /\bve\b/.test(p)) || /\bve kho\b/.test(p)) return { type: "inventory" };
  if (/\b(nhap hang|nhap kho)\b/.test(p) && /\b(chi|thu)\b/.test(p) && !/\b(von|gia goc|so luong)\b/.test(p)) return { type: "cash", kind: /\bchi\b/.test(p) ? "chi" : "thu" };
  if (/\b(gop von|rut von)\b/.test(p)) return { type: "cash", kind: /rut/.test(p) ? "chi" : "thu" };
  if (/^(mo|xem|chuyen|vao|tim)\s+/.test(p) && rAllMoney(raw).length === 0) {
    if (/tong quan|dashboard/.test(p)) return { type: "nav", label: "Mở Tổng quan", route: "/(tabs)" };
    if (/phieu|sua chua|sua/.test(p)) return { type: "nav", label: "Mở Sửa chữa", route: "/(tabs)/repairs" };
    if (/don hang|don\b/.test(p)) return { type: "nav", label: "Mở Đơn hàng", route: "/(tabs)/orders" };
    if (/ban nhanh|ban hang/.test(p)) return { type: "nav", label: "Mở Bán nhanh", route: "/(tabs)/sales" };
    if (/tai khoan/.test(p)) return { type: "nav", label: "Mở Tài khoản", route: "/(tabs)/accounts" };
    if (/he thong|cai dat/.test(p)) return { type: "nav", label: "Mở Hệ thống", route: "/(tabs)/system" };
    if (/kho/.test(p)) return { type: "nav", label: "Mở Kho hàng", route: "/(tabs)/inventory" };
    if (/khach/.test(p)) return { type: "nav", label: "Mở Khách hàng", route: "/(tabs)/customers" };
    if (/so quy|doi soat/.test(p)) return { type: "nav", label: "Mở Sổ quỹ", route: "/(tabs)/cashbook" };
    if (/sao luu|backup/.test(p)) return { type: "nav", label: "Mở Sao lưu", route: "/(tabs)/backup" };
    if (/tai khoan/.test(p)) return { type: "nav", label: "Mở Tài khoản", route: "/(tabs)/accounts" };
    if (/he thong|cai dat/.test(p)) return { type: "nav", label: "Mở Hệ thống", route: "/(tabs)/system" };
    if (/bao cao|thong ke/.test(p)) return { type: "qa", topic: "revenue" };
  }
  if (/\b(tao phieu|tiep nhan|lap phieu|sua chua|sua may)\b/.test(p)
    && !/\b(tien do|dang sua|cho linh kien|bao nhieu may)\b/.test(p)) return { type: "ticket" };
  if (/\b(nhap kho|nhap hang|nhap may|nhap dien thoai|luu vao kho|luu kho|them vao kho|dua vao kho|bo vao kho|cat vao kho|chuyen vao kho|them ton|cap nhat kho|kiem ke)\b/.test(p)
    || /\bnhap\s+(?:them\s+)?(?:\d+|linh kien|phu kien|dich vu|cuong luc|sim|pin|man|camera|loa|day sac|cap sac|bo sac|tai nghe|op lung|day|cap)\b/.test(p)
    || (/\bkho tong\b/.test(p) && !/\b(tao phieu|tiep nhan|loi pin|passcode|imei)\b/.test(p))) {
    return { type: "inventory" };
  }
  if (/\b(doanh thu|tien thu|so quy|so du|lai lo|loi nhuan|bao cao)\b/.test(p)
    && !/\b(chi tien|ban iphone|ban samsung|ban nhanh|ghi chi|ghi thu)\b/.test(p)) {
    return { type: "qa", topic: "revenue" };
  }
  if (/\b(no tien|cong no|ai no|con no|chua tra|phai thu)\b/.test(p) && !/^ban\b/.test(p)) return { type: "qa", topic: "debt" };
  const isSpecificStockAsk = /\b(ton kho|so luong ton|con bao nhieu trong kho|ton bao nhieu|con bao nhieu|hoi ton|con hang)\b/.test(p);
  if (isSpecificStockAsk) {
    return { type: "stock_lookup", items: lookupRobotStockProducts(raw, dataset) };
  }
  if (/\b(sap het|het hang|can nhap|thieu hang|kiem tra kho)\b/.test(p)) return { type: "qa", topic: "stock" };
  if (/\b(dang sua|cho linh kien|may nao|bao nhieu may|tien do)\b/.test(p)) return { type: "qa", topic: "tickets" };
  const isPriceAsk = /\b(gia|bao nhieu|hoi|tra cuu|kiem tra gia)\b/.test(p) || /\?/.test(raw);
  const hasRepairInfo = /\b(thay pin|thay man|thay lung|thay vo|pin chai|pin phong|loi pin|man hinh be|passcode|imei)\b/.test(p)
    || /(?:\+84|0)\d{9}/.test(raw.replace(/[\s.-]/g, ""));
  if (isPriceAsk && !hasRepairInfo && !/\b(?:ban|chi|thu|nhap kho)\s/.test(p)) {
    return { type: "price", items: lookupRobotProducts(raw, dataset) };
  }
  if (!hasRepairInfo && !/\b(?:ban|chi|thu|nhap kho|nhap hang|luu kho|kho tong)\s/.test(p)) {
    const hits = lookupRobotProducts(raw, dataset);
    if (hits.length > 0 && raw.trim().split(/\s+/).length <= 7) return { type: "price", items: hits };
  }
  if (/\b(chi|chi tien|ghi chi|ghi thu|thu tien|thu khach|khach tra|khach thanh toan|nhan tien|thu coc|thu truoc|dong tien|dien nuoc|ship)\b/.test(p)
    && !/^ban\b/.test(p)
    && !/\b(doanh thu|no tien|ai no|thay|pin phong|man hinh be|ban iphone|ban samsung)\b/.test(p)) {
    const isThu = /\b(thu|khach tra|khach thanh toan|nhan tien)\b/.test(p);
    return { type: "cash", kind: isThu ? "thu" : "chi" };
  }
  const matchedAcc = matchMultiAccessories(raw, dataset);
  const looksAccessory = /\b(ban nhanh|ban|them vao gio|gio hang|phu kien|dich vu)\b/.test(p)
    && /\b(day|cap|sac|cuong luc|dan man|op|ve sinh|chuyen du lieu|phu kien|dich vu|tai nghe|sim)\b/.test(p);
  if ((matchedAcc.length > 0 || looksAccessory) && !/\b(thay pin|thay man|pin chai|pin phong|man hinh be|imei)\b/.test(p)) {
    return { type: "accessory" };
  }
  if (/\b(ban|chot don|dat mua|mua may)\b/.test(p)
    && /\b(iphone|ip\d|samsung|galaxy|xiaomi|oppo|vivo|realme|redmi|huawei)\b/.test(p)
    && !/\b(thay|pin chai|pin phong|vo man|man hinh be)\b/.test(p)) {
    return { type: "order" };
  }
  const looksTicket = /\b(thay pin|thay man|thay lung|thay vo|thay camera|thay loa|thay chan sac|pin chai|pin phong|loi pin|man hinh be|lung vo|passcode|imei)\b/.test(p)
    || /(?:\+84|0)\d{9}/.test(raw.replace(/[\s.-]/g, ""));
  if (looksTicket) return { type: "ticket" };
  return { type: "unknown" };
}

const customerOf = (raw: string): { name: string; phone: string } => {
  const t = parseTicketText(raw, { dataset: EMPTY_DATASET, isAdmin: true, period: { year: 2027, month: 1 } });
  return { name: t.customerName, phone: t.phone };
};
const EMPTY_DATASET: StoreDataset = {
  rev: 0, storeId: "", storeName: "", bank: { bin: "", account: "", name: "" },
  products: [], orders: [], tickets: [], cash: [],
};

const MALFORMED_MONEY = /\d+(?:[.,]\d+)?(?:k[a-z0-9]|tr[a-z]|tr\d{2,}|tr\d[a-z])|\d{7,}[a-z]/;
function parseSaleAccessory(raw: string, ctx: RobotContext): RobotResult {
  const ambQty = ambiguousQuantityPhrase(stripRobotCommandPrefix(raw));
  if (ambQty) {
    return result("sale-accessory", false,
      `Số lượng chưa rõ (“${ambQty}”) — anh ghi số lượng nguyên rõ ràng (vd bán 2 dây sạc) rồi gửi lại. Robot chưa nạp giỏ, chưa ghi sổ / chưa trừ kho.`,
      [`Số lượng chưa rõ (“${ambQty}”) — ghi số nguyên rõ ràng.`], null, null, raw);
  }
  if (MALFORMED_MONEY.test(plain(raw))) {
    return result("sale-accessory", false,
      "Số tiền ghi sai hậu tố — Robot không tự nạp giỏ. Anh ghi lại giá rõ (vd 100k).",
      ["Số tiền ghi sai hậu tố — ghi lại giá rõ."], null, null, raw);
  }
  if (/gia\s*-\s*\d|-\d+\s*(?:k|tr)\b/.test(plain(raw))) {
    return result("sale-accessory", false,
      "Giá bán âm không hợp lệ — Robot không tự nạp giỏ. Anh kiểm lại giá.",
      ["Giá bán âm không hợp lệ — không tự nạp giỏ."], null, null, raw);
  }
  const matched = matchMultiAccessories(raw, ctx.dataset);
  const warnings: string[] = [];
  if (/\b(no|ghi no|tra sau|hen tra)\b/.test(plain(raw))) {
    warnings.push("Phụ kiện/cường lực/SIM/dịch vụ thu đủ 100% — không ghi nợ, không hẹn trả.");
  }
  const bareEnd = plain(raw).match(/\b(\d{2,3})\s*$/);
  const bareMoney = [...rAllMoney(raw).filter((x) => x >= 10000 && x !== (rMoneyAfter(raw, ["giam gia", "giam"]) ?? -1) && x !== (rMoneyAfter(raw, ["khach dua", "dua", "gui", "ck"]) ?? -1)),
    ...(bareEnd && !/(?:iphone|samsung|galaxy|vivo|oppo|xiaomi|redmi|pixel)\s*\d{1,2}\s*$/.test(plain(raw)) ? [Number(bareEnd[1]) * 1000] : [])];
  const statedPrice = rMoneyAfter(raw, ["gia khach", "gia ban", "gia", "khach"])
    ?? (bareMoney.length === 1 ? bareMoney[0] : null);
  const cartTotal0 = matched.reduce((s, x) => s + x.product.price * x.qty, 0);
  if (statedPrice != null && statedPrice >= 10000 && cartTotal0 > 0 && statedPrice !== cartTotal0) {
    warnings.push(`Giá ghi trong lệnh ${formatVnd(statedPrice)} khác giá kho ${formatVnd(cartTotal0)} — giỏ dùng giá kho, anh kiểm lại.`);
  }
  const paidAcc = rMoneyAfter(raw, ["khach dua", "dua truoc", "dua", "khach gui", "gui", "ck", "chuyen khoan"]);
  let accBlocked = false;
  if (paidAcc != null && cartTotal0 > 0 && paidAcc < cartTotal0) {
    accBlocked = true;
    warnings.push(`Phụ kiện thu đủ 100% (${formatVnd(cartTotal0)}) — khách đưa ${formatVnd(paidAcc)} còn thiếu, chưa thanh toán được.`);
  }
  if (!matched.length) {
    return result("sale-accessory", false,
      "Chưa khớp phụ kiện hoặc dịch vụ trong danh mục Bán hàng nhanh. Robot không tự nạp giỏ và không ghi doanh thu — anh ghi rõ tên món/model trong kho.",
      ["Chưa khớp phụ kiện/dịch vụ trong app — không tự nạp giỏ."], null, null, raw);
  }
  const items: RobotSaleItem[] = [];
  const serviceLines: Array<{ name: string; price: number; cost: number; qty: number }> = [];
  for (const { product, qty } of matched) {
    if (product.price <= 0) warnings.push(`${product.name} chưa có giá bán — ADMIN bổ sung giá trước khi bán.`);
    if (product.kind === "phu_kien" && qty > product.qty) {
      warnings.push(`${product.name} tồn còn ${product.qty}, giỏ đang lấy ${qty} — vượt tồn, anh kiểm lại số lượng.`);
    }
    if (product.kind === "dich_vu") {
      serviceLines.push({ name: product.name, price: product.price, cost: showCostOf(ctx) ? product.cost : 0, qty });
    } else {
      items.push({ productId: product.id, sku: product.sku, name: product.name, kind: product.kind, qty, price: product.price });
    }
  }
  if (matched.some(({ product, qty }) => product.kind === "phu_kien" && product.qty <= 0)) {
    const out = matched.find(({ product }) => product.qty <= 0)!.product;
    return result("sale-accessory", false,
      `${out.name} (${out.sku}) hết hàng — chưa khớp mã kho còn tồn, Robot không tự nạp giỏ. Anh chọn món khác hoặc nhập kho trước.`,
      [`${out.name} hết hàng — chưa khớp mã kho còn tồn.`], null, null, raw);
  }
  const discount = rMoneyAfter(raw, ["giam gia", "giam"]) ?? 0;
  const total = Math.max(0,
    items.reduce((s, x) => s + x.price * x.qty, 0)
    + serviceLines.reduce((s, x) => s + x.price * x.qty, 0) - discount);
  const cust = customerOf(raw);
  const names = [...items.map((x) => `${x.name} (${x.sku}) × ${x.qty}`),
    ...serviceLines.map((x) => `${x.name} × ${x.qty}`)].join(" + ");
  return result("sale-accessory", !accBlocked && !warnings.some((w) => /chưa có giá bán|vượt tồn/.test(w)),
    `${names} = ${formatVnd(total)}, thu đủ 100%, không công nợ. Chưa ghi sổ / chưa trừ kho — xác nhận thanh toán tại giỏ mới ghi đơn/doanh thu/trừ kho.`,
    warnings,
    { type: "sale-accessory", items, serviceLines, total, customerName: cust.name, customerPhone: cust.phone, discount },
    null, raw);
}

function parseSalePhone(raw: string, ctx: RobotContext): RobotResult {
  const p = plain(raw);
  const ambQty = ambiguousQuantityPhrase(stripRobotCommandPrefix(raw));
  if (ambQty) {
    return result("sale-phone", false,
      `Số lượng chưa rõ (“${ambQty}”) — anh ghi số lượng nguyên rõ ràng rồi gửi lại. Robot chưa tạo giỏ bán máy, chưa ghi sổ / chưa trừ kho.`,
      [`Số lượng chưa rõ (“${ambQty}”) — ghi số nguyên rõ ràng.`], null, null, raw);
  }
  if (MALFORMED_MONEY.test(p)) {
    return result("sale-phone", false,
      "Số tiền ghi sai hậu tố — Robot không tự tạo giỏ bán máy. Anh ghi lại giá rõ (vd 11tr5).",
      ["Số tiền ghi sai hậu tố — ghi lại giá rõ."], null, null, raw);
  }
  const model = detectModel(raw);
  const imeiM = raw.replace(/[\s.-]/g, "").match(/(?<!\d)\d{15}(?!\d)/);
  const phones = ctx.dataset.products.filter((x) => isPhoneKind(x.kind));
  const product = (imeiM ? phones.find((x) => x.imei === imeiM[0]) : undefined)
    || phones.find((x) => plain(x.sku) === plain(matchDatasetSku(raw, ctx.dataset)) && matchDatasetSku(raw, ctx.dataset))
    || phones.filter((x) => model && productMatchesModel(x, model) && isProductSellable(x))[0]
    || phones.filter((x) => model && productMatchesModel(x, model))[0]
    || null;
  if (!product) {
    return result("sale-phone", false,
      `Chưa tìm thấy máy ${model || ""} còn trong kho để bán — Robot không tự tạo máy/đơn. Anh kiểm lại model/IMEI hoặc nhập kho trước.`.replace(/\s+/g, " "),
      ["Chưa tìm thấy máy trong kho."], null, null, raw);
  }
  if ((/\bphu ni\b/.test(p) && !/\bgiam\b/.test(p)) || /\bneu\b/.test(p)) {
    return result("sale-phone", false,
      "Câu có ý chưa rõ (khung mô tả/điều kiện) — Robot chặn hỏi rõ, chưa tạo giỏ bán máy. Anh ghi rõ giảm bao nhiêu hoặc bỏ ý đó.",
      ["Chưa rõ ý thứ hai — tách/ghi rõ rồi gõ lại."], null, null, raw);
  }
  const warnings: string[] = [];
  if (!isProductSellable(product)) warnings.push(`${product.name} (${product.sku}) không còn bán được (đã bán/hết tồn/chưa giá) — anh kiểm lại kho.`);
  const discount = rMoneyAfter(raw, ["giam gia", "giam"]) ?? 0;
  const total = product.price;
  let paid = /\bchua\s+(?:dua|gui|nhan|tra|ck|chuyen khoan)\s+\d/.test(p) ? 0 : rMoneyAfter(raw, ["tra truoc", "da thu", "khach tra", "thu truoc", "coc",
    "khach dua truoc", "dua truoc", "khach dua tien", "dua tien", "khach dua", "dua", "khach gui truoc", "gui truoc", "khach gui", "gui",
    "khach nhan truoc", "nhan truoc", "khach nhan", "nhan", "chuyen khoan truoc", "ck truoc", "chuyen khoan", "ck", "tra", "thanh toan", "thu"]) ?? 0;
  if (!/\b(chua|khong)\s+(?:tra|thanh toan|thu|dua|gui|nhan|ck|chuyen khoan)\s*:?\s*(?:du|het)\b/.test(p)
    && (/\b(tra du|thanh toan du|da tra du|tra het|khong no|thu du|dua du|gui du|nhan du|chuyen khoan du|ck du|tien mat du|du tien|chuyen khoan het|dua toan bo|tra toan bo|thanh toan toan bo)\b/.test(p)
    || /(?:ck|chuyen khoan|dua|tra|gui|nhan|thanh toan|tien mat|thu)\s*:\s*du\b/.test(p)
    || /\b(dua tien du|gui tien du|nhan tien du|nhan tien mat du|gui tien mat du|tien mat du|khong con no|ck het|dua het|gui het|nhan het|tra het)\b/.test(p)
    || /(?:ck|chuyen khoan|dua|tra|gui|nhan|thanh toan|thu)\s*:\s*(?:het|toan bo)\b/.test(p)) && !(paid > 0 && paid < total - discount)) paid = Math.max(0, total - discount);
  const statedPhonePrice = rMoneyAfter(raw, ["gia khach", "gia ban", "gia", "khach"])
    ?? (() => {
      const m = p.match(/(?:iphone|galaxy|samsung|vivo|oppo|xiaomi|redmi|pixel)\s*\d{0,2}\s*(?:pro max|pro|plus|mini|ultra)?\s*(?:\d+\s*gb\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{7,9}|\d+(?:[.,]\d+)?\s*(?:tr\d?|k))\b/);
      return m ? (parseMoneyToken(m[1]) ?? Number(m[1].replace(/[.,]/g, ""))) : null;
    })();
  if (statedPhonePrice != null && product.price > 0 && statedPhonePrice !== product.price) {
    warnings.push(`Giá ghi trong lệnh ${formatVnd(statedPhonePrice)} khác giá kho ${formatVnd(product.price)} — giỏ dùng giá kho, anh kiểm lại.`);
  }
  let debt = Math.max(0, total - discount - paid);
  const cust = customerOf(raw);
  const henM = p.match(/\bhen\s*(?:tra\s*)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  const dueDate = henM
    ? `${henM[3] ? (henM[3].length === 2 ? "20" + henM[3] : henM[3]) : new Date().getFullYear()}-${henM[2].padStart(2, "0")}-${henM[1].padStart(2, "0")}`
    : null;
  const conflict = /\b(tra du|thanh toan du|thu du|dua du|ck du)\b/.test(p) && /\b(con no|no)\s+\d/.test(p);
  if (conflict) {
    warnings.push("Câu mâu thuẫn: vừa trả đủ vừa còn nợ — anh ghi rõ một ý, Robot chưa chốt tiền.");
    debt = rMoneyAfter(raw, ["con no", "no"]) ?? debt;
  }
  if (debt > 0 && !cust.name && !cust.phone) warnings.push("Ghi nợ bắt buộc tên hoặc SĐT khách.");
  if (paid > total) warnings.push("Số tiền trả trước lớn hơn tổng tiền máy — anh kiểm lại.");
  const acc = matchMultiAccessories(raw, ctx.dataset)
    .filter(({ product: x }) => x.kind !== "dich_vu")
    .map(({ product: x, qty }) => ({ productId: x.id, sku: x.sku, name: x.name, kind: x.kind, qty, price: x.price }));
  return result("sale-phone", !warnings.some((w) => /bắt buộc|không còn bán được|lớn hơn tổng|mâu thuẫn/.test(w)),
    `Nháp bán ${product.name} (${product.sku}) ${formatVnd(total)}${paid ? `, trả trước/đã thu ${formatVnd(paid)}` : ""}${debt > 0 ? `, còn phải thu (còn nợ) ${formatVnd(debt)}` : ""}. Chưa ghi sổ / chưa trừ kho — thanh toán/ghi nợ xác nhận tại giỏ mới ghi quỹ, phần còn nợ chưa trả không ghi Sổ quỹ.`,
    warnings,
    {
      type: "sale-phone", productId: product.id, sku: product.sku, name: product.name,
      model: product.model || model, imei: product.imei,
      customerName: cust.name, customerPhone: cust.phone,
      total, paid, debt, dueDate, discount, items: acc, serviceLines: [],
    },
    null, raw);
}

function parseCash(raw: string, ctx: RobotContext, kind: "thu" | "chi"): RobotResult {
  if (!ctx.isAdmin) {
    return result("cash-draft", false,
      "Ghi thu/chi Sổ quỹ chỉ ADMIN — SALES ghi tiền khách trả thật qua giỏ thanh toán. Chưa ghi Sổ quỹ.",
      ["Ghi thu/chi Sổ quỹ chỉ ADMIN."], null, null, raw);
  }
  const p = plain(raw);
  const amount = rMoneyAfter(raw, ["so tien", "tien"]) || rAllMoney(raw)[0] || 0;
  if (!amount || amount <= 0) {
    return result("cash-draft", false,
      "Chưa nhận diện được số tiền thu/chi — anh ghi rõ số tiền (vd 200k). Chưa ghi Sổ quỹ.",
      ["Chưa nhận diện được số tiền."], null, null, raw);
  }
  const category: CashCategory = /\b(nhap hang|nhap kho|mua hang|mua linh kien|tien hang)\b/.test(p)
    ? "inventory_purchase"
    : /\b(von|gop von|rut von)\b/.test(p) ? "capital"
    : /\b(dien|nuoc|thue|ship|luong|mat bang|internet|phi)\b/.test(p) ? "operating" : "other";
  const method: PaymentMethod | null = /\b(chuyen khoan|ck|bank)\b/.test(p)
    ? "chuyen_khoan" : /\b(tien mat|cash)\b/.test(p) ? "tien_mat" : null;
  void ctx;
  return result("cash-draft", true,
    `Preview ${kind === "thu" ? "Thu" : "Chi"} ${formatVnd(amount)} — Chưa ghi sổ, chưa ghi Sổ quỹ / chưa trừ kho; anh xác nhận lưu trong modal Sổ quỹ mới ghi thật.`,
    method ? [] : ["Chưa rõ phương thức tiền mặt/chuyển khoản — anh chọn trong modal Sổ quỹ."],
    { type: "cash", kind, amount, note: buildRobotCashNote(kind, category, raw, ctx.dataset), category, method },
    null, raw);
}

function productAnswerLine(prod: Product, ctx: RobotContext): string {
  const stock = ["cuong_luc", "sim", "dich_vu"].includes(prod.kind)
    ? "không quản tồn" : `tồn còn ${prod.qty}`;
  const cost = showCostOf(ctx) && prod.cost > 0 ? `, giá gốc ${formatVnd(prod.cost)}` : "";
  return `${prod.name} (${prod.sku}): giá khách ${prod.price > 0 ? formatVnd(prod.price) : "chưa có giá bán"}${cost}, ${stock}.`;
}

function qaAnswer(topic: "revenue" | "debt" | "stock" | "tickets", ctx: RobotContext, raw = ""): RobotResult {
  const { dataset, period } = ctx;
  if (topic === "revenue") {
    if (!ctx.isAdmin) {
      return result("query-revenue", false,
        "Doanh thu/lời/Sổ quỹ chỉ ADMIN — SALES hỏi giá khách/tồn kho được. Robot không hiện số tiền của tiệm cho SALES.",
        ["Doanh thu chỉ ADMIN."], null, null, raw);
    }
    const dash = computeDashboardSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, period);
    const cash = computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, "collect");
    const mm = `${String(period.month).padStart(2, "0")}/${period.year}`;
    const profit = showCostOf(ctx) ? `, lời ròng sau chi ${formatVnd(dash.netProfit)}` : "";
    return result(/bao cao/.test(plain(raw)) ? "query-report" : "query-revenue", true,
      `Tháng này (${mm}): doanh thu theo tháng làm việc ${formatVnd(dash.realizedRevenue)}, đã thu theo tháng làm việc ${formatVnd(dash.cashCollectedNet)}${profit}, công nợ ${formatVnd(dash.debtTotal)}; Sổ quỹ tiền vào két thu ${formatVnd(cash.thu)}, chi ${formatVnd(cash.chiCash)}, số dư cuối kỳ ${formatVnd(cash.openingBalance + cash.thu - cash.chiCash)}. Robot chỉ đọc, không ghi quỹ.`,
      [], null, { label: "Mở Sổ quỹ", route: "/(tabs)/cashbook" });
  }
  if (topic === "debt") {
    const rows = buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash);
    const total = rows.reduce((s, x) => s + x.amount, 0);
    const lines = rows.slice(0, 10).map((x) => `• ${x.customerName || "Khách"}: còn nợ ${formatVnd(x.amount)}${x.dueDate ? ` · hẹn ${x.dueDate}` : ""}`);
    return result("query-debt", true,
      rows.length
        ? `Công nợ điện thoại + phiếu: ${formatVnd(total)}.\n${lines.join("\n")}\nPhụ kiện/cường lực/SIM/dịch vụ không phát sinh công nợ.`
        : "Công nợ điện thoại + phiếu: 0đ. Phụ kiện/cường lực/SIM/dịch vụ không phát sinh công nợ.",
      [], null, { label: "Mở Khách hàng", route: "/(tabs)/customers" });
  }
  if (topic === "stock") {
    const low = lowStockItems(dataset.products);
    const out = dataset.products.filter((x) => !["cuong_luc", "sim", "dich_vu"].includes(x.kind)
      && x.status !== "da_ban" && x.qty <= 0 && !isPhoneKind(x.kind));
    const lines = [
      ...low.map((x) => `• ${x.name} còn ${x.qty}`),
      ...out.slice(0, 10).map((x) => `• ${x.name} (${x.sku}): hết hàng`),
    ];
    return result(/sap het|ton thap/.test(plain(raw)) ? "query-low-stock" : "query-stock", true,
      lines.length ? `Cảnh báo kho:\n${lines.join("\n")}` : "Kho đang đủ hàng, không có món sắp hết/hết hàng.",
      [], null, { label: "Mở Kho hàng", route: "/(tabs)/inventory" });
  }
  const active = dataset.tickets.filter((t) => !["da_tra", "cancelled"].includes(t.status));
  const lines = active.slice(0, 10).map((t) =>
    `• ${t.customerName || "Khách"} · ${t.model} — ${TICKET_STATUS_LABELS[t.status] || t.status}`);
  return result("query-tickets", true,
    active.length ? `Phiếu đang mở ${active.length}/${dataset.tickets.filter((t) => t.status !== "cancelled").length}:\n${lines.join("\n")}` : "Hiện không có phiếu đang sửa.",
    [], null, { label: "Mở Sửa chữa", route: "/(tabs)/repairs" });
}

export function parseRobotCommand(
  input: string,
  ctx: RobotContext,
  opts?: { forceIntent?: RobotForceIntent },
): RobotResult {
  const raw = stripRobotInvisibles(String(input || "")).trim();
  if (!raw || !stripRobotCommandPrefix(raw).trim()) {
    return result("unknown", false,
      "Anh nhập nội dung lệnh sau tiền tố — VD: bán dây sạc, tạo phiếu thay pin iPhone 13, hỏi tồn pin.",
      ["Thiếu nội dung lệnh — anh nhập lệnh rồi gửi lại."], null, null, raw);
  }
  if (isRobotTicketTemplateText(raw)) return parseTicketTemplate(raw, ctx);
  const p = plain(stripRobotCommandPrefix(raw));
  const force = opts?.forceIntent || "AUTO";
  if (force === "ticket") return ticketResult(raw, ctx);
  if (force === "inventory") return parseImport(raw, ctx);
  if (force === "accessory") return parseSaleAccessory(raw, ctx);
  if (force === "order") return parseSalePhone(raw, ctx);
  if (force === "cash") return parseCash(raw, ctx, /\bthu\b/.test(p) ? "thu" : "chi");

  if (/\b(tro giup|help|huong dan|lenh robot|robot lam duoc gi)\b/.test(p)) {
    return result("help", true,
      "Robot nhận: tạo phiếu (thay pin/màn hình…), bán nhanh phụ kiện, bán điện thoại, nhập kho (Bản nháp kho), nhập kho Excel, hỏi giá/tồn, công nợ, doanh thu, tiến độ phiếu, ghi thu/chi nháp, mở màn hình. Robot chỉ điền nháp — anh xác nhận trong app chính mới ghi tiền/trừ kho.",
      [], null, null, raw);
  }
  if (isExcelImportCommand(p)) {
    if (!ctx.isAdmin) {
      return result("excel-import", false,
        "Nhập kho Excel chỉ ADMIN — SALES không nhập/sửa kho và không xem giá gốc. Chưa tạo nháp, chưa ghi kho/tiền.",
        ["Nhập kho Excel chỉ ADMIN."], null, null, raw);
    }
    return result("excel-import", true,
      `Chọn file Excel (.xlsx/.xls/.csv) ở mục Nhập kho Excel ngay dưới ô lệnh. ${EXCEL_SAFETY_TEXT}`,
      [], null, null, raw);
  }
  if (/^thong bao\b/.test(p) || /\bthong bao\b/.test(p) && p.split(" ").length <= 3) {
    const notes = buildRobotNotifications(ctx);
    return result("query-notifications", true,
      notes.length ? notes.map((n) => `• ${n.title} — ${n.sub}`).join("\n") : "Hiện không có thông báo cần xử lý.",
      [], null, null, raw);
  }
  if (/\b(bao hanh)\b/.test(p) && /\b(phieu|khach|may|con|het|tra cuu|kiem tra)\b/.test(p)
    && !/\b(tao phieu|thay)\b/.test(p)) {
    const model = detectModel(raw);
    const rows = ctx.dataset.tickets
      .filter((t) => (!model || plain(t.model) === plain(model)) && (t.warrantyUntil || t.warrantyMonths > 0))
      .slice(0, 10)
      .map((t) => `• ${t.customerName || "Khách"} · ${t.model}: bảo hành ${t.warrantyTest7 ? "bao test 7 ngày" : `${t.warrantyMonths} tháng`}${t.warrantyUntil ? `, đến ${t.warrantyUntil}` : ""}`);
    return result("query-warranty", true,
      rows.length ? rows.join("\n") : "Không tìm thấy phiếu có bảo hành khớp yêu cầu.",
      [], null, { label: "Mở Sửa chữa", route: "/(tabs)/repairs" }, raw);
  }

  const intent = detectHtmlIntent(raw, ctx.dataset);
  switch (intent.type) {
    case "multi":
      return result("unknown", false,
        "Câu có nhiều nghiệp vụ khác nhau — anh tách thành từng lệnh một ý rồi gõ lại. Chưa tạo nháp nào.",
        ["Nhiều ý trong một câu — tách lệnh."], null, null, raw);
    case "guide":
      return result("guide", true, intent.text, [], null,
        { label: intent.label, route: intent.route }, raw);
    case "warranty": {
      const phone = (raw.match(/(?:\+84|0)\d{9}\b/) || [])[0] || "";
      const rows = ctx.dataset.tickets.filter((t) =>
        (!phone || t.customerPhone === phone)
        && (t.warrantyMonths > 0 || t.warrantyTest7));
      return result("query-warranty", true,
        rows.length
          ? `Bảo hành (${rows.length}):\n${rows.map((t) => `• ${t.model} — ${t.customerName || "Khách"} · ${t.warrantyTest7 ? `bao test 7 ngày` : `BH ${t.warrantyMonths} tháng`}`).join("\n")}`
          : "Chưa thấy phiếu bảo hành khớp — anh kiểm ở màn Sửa chữa.",
        [], null, { label: "Sửa chữa", route: "/(tabs)/repairs" }, raw);
    }
    case "notifications": {
      const notes = buildRobotNotifications(ctx);
      return result("query-notifications", true,
        notes.length ? `Việc cần làm:\n${notes.map((n) => `• ${n.title} — ${n.sub}`).join("\n")}` : "Hiện không có việc cần làm.",
        [], null, null, raw);
    }
    case "nav": {
      const adminRoutes = ["/(tabs)/inventory", "/(tabs)/cashbook", "/(tabs)/backup", "/(tabs)/accounts", "/(tabs)/system"];
      if (!ctx.isAdmin && adminRoutes.includes(intent.route)) {
        return result("navigate", false,
          `${intent.label} là màn ADMIN — SALES không vào được. Robot không chuyển màn.`,
          ["Màn ADMIN — SALES không vào được."], null, null, raw);
      }
      return result("navigate", true, `${intent.label}.`, [], null,
        { label: intent.label, route: intent.route }, raw);
    }
    case "ticket": return ticketResult(raw, ctx);
    case "inventory": return parseImport(raw, ctx);
    case "accessory": return parseSaleAccessory(raw, ctx);
    case "order": return parseSalePhone(raw, ctx);
    case "cash": return parseCash(raw, ctx, intent.kind);
    case "qa": return qaAnswer(intent.topic, ctx, raw);
    case "price":
    case "stock_lookup": {
      const hits = intent.items;
      if (!hits.length) {
        return result(intent.type === "price" ? "query-price" : "query-stock", false,
          "Không tìm thấy sản phẩm khớp trong app. Thử gõ: pin iPhone 13 Pro, màn hình S23 Ultra, dây sạc, bộ sạc, cường lực.",
          ["Không tìm thấy sản phẩm khớp trong app."], null, null, raw);
      }
      return result(intent.type === "price" ? "query-price" : "query-stock", true,
        hits.map((prod) => productAnswerLine(prod, ctx)).join("\n")
        + "\nRobot chỉ đọc, chưa tạo giỏ/đơn, chưa ghi sổ / chưa trừ kho.",
        [], null, null, raw);
    }
    default:
      return result("unknown", false,
        "Thiếu thông tin chắc chắn — Robot chưa tạo nháp. Anh ghi rõ một ý (bán/tạo phiếu/nhập kho/thu-chi) kèm món/model/số tiền.",
        ["Robot chưa nhận diện nghiệp vụ chắc chắn — chưa tạo nháp, không tự tạo phiếu/đơn/giao dịch."],
        null, null, raw);
  }
}

function ticketResult(raw: string, ctx: RobotContext): RobotResult {
  const ambQty = ambiguousQuantityPhrase(stripRobotCommandPrefix(raw));
  if (ambQty) {
    return result("ticket", false,
      `Số lượng chưa rõ (“${ambQty}”) — anh ghi số lượng nguyên rõ ràng (vd thay 2 pin) rồi gửi lại. Chưa tạo nháp phiếu, chưa ghi sổ / chưa trừ kho.`,
      [`Số lượng chưa rõ (“${ambQty}”) — ghi số nguyên rõ ràng.`], null, null, raw);
  }
  const r = parseTicketText(raw, ctx);
  const warnings = [...new Set(r.warnings)];
  const total = Math.max(0,
    r.parts.reduce((s, x) => s + (x.sale ?? 0) * x.qty, 0) + r.laborFee - r.discount);
  const remaining = Math.max(0, total - r.paid);
  if (!r.model) warnings.push("Phiếu chưa rõ model máy — anh ghi rõ model (vd iPhone XS, Samsung S21 FE) trong form phiếu.");
  if (!r.parts.length) warnings.push("Phiếu chưa rõ lỗi/linh kiện — anh ghi rõ yêu cầu sửa (vd thay pin, thay màn hình).");
  if (r.parts.some((x) => x.sale == null) && !warnings.some((w) => w.includes("chưa có giá khách"))) warnings.push("Còn linh kiện chưa có giá khách — Robot không tự bịa giá.");
  if (r.paid > total && total > 0) warnings.push("Tiền trả trước lớn hơn tổng dự kiến — anh kiểm lại.");
  const ticket: RobotTicketDraft = {
    customerName: r.customerName, customerPhone: r.phone, model: r.model,
    imei: r.imei, color: r.color, passcode: r.passcode, condition: r.condition,
    fault: r.issue, accessories: r.accessories, note: r.note, parts: r.parts,
    laborFee: r.laborFee, discount: r.discount, paidBefore: r.paid,
    warrantyMonths: r.warrantyMonths, warrantyTest7: r.warrantyTest7,
    expectedReturnDate: r.expectedReturnDate, robotSourceText: raw,
  };
  const ok = Boolean(r.model && r.parts.length
    && !r.parts.some((x) => x.where === "chờ khớp mã kho" || x.sale == null || x.sale <= 0)
    && !(r.paid > total && total > 0));
  return result("ticket", ok,
    `Nháp phiếu ${r.customerName || "khách (trống)"}${r.phone ? ` · SĐT ${r.phone}` : " · SĐT trống"} · ${r.model || "chưa rõ model"}${r.imei ? ` · IMEI ${r.imei}` : ""} · tổng dự kiến ${formatVnd(total)} · còn lại dự kiến ${formatVnd(remaining)}.\n`
    + (r.parts.map((x) => `• ${x.name} × ${x.qty} — ${x.status || x.where}${x.sku ? ` · SKU ${x.sku}` : ""}${x.stock != null ? ` · tồn ${x.stock}` : ""}${showCostOf(ctx) && x.cost != null ? ` · giá gốc ${formatVnd(x.cost)}` : ""} · giá khách ${x.sale != null ? formatVnd(x.sale) : "chưa có"}`).join("\n") || "• Chưa có linh kiện")
    + "\nChưa lưu phiếu chính, chưa ghi sổ / chưa trừ kho — anh kiểm rồi xác nhận trong app chính mới lưu/xuất kho.",
    warnings, { type: "ticket", ticket, total, remaining }, null, raw);
}

// ---------- Bộ nhớ / nhật ký / ghi nhanh (không cap, không lưu
// passcode/SĐT/IMEI/tiền nguyên văn — luật live thắng demo 12 lệnh) ----------
export interface RobotMemoryEntry {
  text: string;
  at: number;
  intent?: RobotIntent | "note";
  entities?: string[];
}

const INTENT_LABEL: Record<RobotIntent, string> = {
  ticket: "tạo phiếu", "sale-phone": "bán điện thoại", "sale-accessory": "bán phụ kiện",
  import: "nhập kho", "cash-draft": "ghi thu/chi", "query-price": "hỏi giá",
  "query-stock": "hỏi tồn", "query-low-stock": "sắp hết hàng", "query-debt": "công nợ",
  "query-revenue": "doanh thu", "query-report": "báo cáo", "query-ticket": "tiến độ phiếu",
  "query-tickets": "tiến độ phiếu", "query-warranty": "bảo hành",
  "query-notifications": "thông báo", guide: "hướng dẫn", help: "trợ giúp",
  navigate: "mở màn hình", "excel-import": "nhập kho Excel", unknown: "chưa rõ",
};

export function sanitizeRobotMemory(text: string, dataset?: RobotSkuDataset): string {
  const p0 = plain(text);
  if (/\b(nhap hang|nhap kho|tien hang)\b/.test(p0) && /\b(chi|thu)\b/.test(p0)) {
    return buildRobotCashNote(/\bthu\b/.test(p0) ? "thu" : "chi", "inventory_purchase", text, dataset);
  }
  let out = stripRobotInvisibles(text)
    .replace(/(?:passcode|pass|mật khẩu|mat khau|pin)\s*[:\-]?\s*[a-zA-Z0-9][a-zA-Z0-9 _'\-]{2,20}/gi,
      (m) => (/pin\s+(iphone|samsung|galaxy|vivo|oppo)/i.test(m) ? m : "passcode •••"))
    .replace(/(?<!\d)\d{15}(?!\d)/g, "IMEI •••")
    .replace(/(?:\+84|0)(?:[\s._'\-]?\d){9,10}\b/g, "SĐT •••")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:trieu|tr|nghin|k|vnd|đ)\b/gi, "•••")
    .replace(/\b\d{1,3}(?:[.,\s]\d{3})+\b/g, "•••")
    .replace(/\b\d{5,}\b/g, "•••");
  void dataset;
  return out.replace(/\s+/g, " ").trim();
}

export function shouldBlockRobotDuplicate(
  last: { fingerprint: string; at: number } | null,
  fingerprint: string,
  now = Date.now(),
  windowMs = 10_000,
): boolean {
  return Boolean(last && last.fingerprint === fingerprint && now - last.at < windowMs);
}

function entitiesOf(resultIn: RobotResult, dataset?: RobotSkuDataset): string[] {
  const out: string[] = [];
  const d = resultIn.draft;
  if (d?.type === "ticket") {
    if (d.ticket.model) out.push(d.ticket.model);
    for (const part of d.ticket.parts) out.push(part.name);
  } else if (d?.type === "import") {
    out.push(d.name);
    if (d.sku) out.push(d.sku);
  } else if (d?.type === "sale-accessory") {
    for (const item of d.items) out.push(item.name);
  } else if (d?.type === "sale-phone") {
    out.push(d.name);
  }
  void dataset;
  return [...new Set(out.filter(Boolean))];
}

export function buildRobotMemoryEntry(
  resultIn: RobotResult,
  rawCommand = "",
  at = Date.now(),
  dataset?: RobotSkuDataset,
): RobotMemoryEntry {
  const entities = entitiesOf(resultIn, dataset);
  const label = INTENT_LABEL[resultIn.intent] || "lệnh";
  const text = entities.length ? `${label}: ${entities.join(", ")}` : label;
  void rawCommand;
  return { text: sanitizeRobotMemory(text, dataset), at, intent: resultIn.intent, entities };
}

export function buildRobotLogLine(
  resultIn: RobotResult,
  rawCommand = "",
  dataset?: RobotSkuDataset,
): string {
  const entry = buildRobotMemoryEntry(resultIn, rawCommand, Date.now(), dataset);
  return `${entry.text} — ${resultIn.ok ? "đã nhận diện" : "cần kiểm tra"}`;
}

export function appendRobotMemoryEntry(
  list: readonly RobotMemoryEntry[],
  entry: RobotMemoryEntry,
  dataset?: RobotSkuDataset,
): RobotMemoryEntry[] {
  // Bộ nhớ không giới hạn (luật live): không cắt 12 lệnh như demo.
  return [{ ...entry, text: sanitizeRobotMemory(entry.text, dataset) }, ...list];
}
export function migrateRobotMemoryEntries(
  list: readonly RobotMemoryEntry[],
  dataset?: RobotSkuDataset,
): RobotMemoryEntry[] {
  // Bộ nhớ cũ nguyên văn: dựng lại cấu trúc, không tin text cũ.
  return (list || []).map((x) => {
    const note = buildRobotStructuredNote(x.text || "", { dataset });
    return { text: note.text, at: x.at, intent: x.intent || note.intent, entities: note.entities };
  });
}
export function appendRobotQuickNote(
  list: readonly RobotMemoryEntry[],
  text: string,
  at = Date.now(),
  dataset?: RobotSkuDataset,
): RobotMemoryEntry[] {
  const note = buildRobotStructuredNote(text, { dataset });
  return [{ text: note.text, at, intent: "note", entities: note.entities }, ...list];
}
export function migrateRobotQuickNotes(
  list: readonly RobotMemoryEntry[],
  dataset?: RobotSkuDataset,
): RobotMemoryEntry[] {
  return migrateRobotMemoryEntries(list, dataset);
}
export function appendRobotMemory(
  list: readonly RobotMemoryEntry[],
  text: string,
  at = Date.now(),
  dataset?: RobotSkuDataset,
): RobotMemoryEntry[] {
  return appendRobotQuickNote(list, text, at, dataset);
}

export interface RobotStructuredNote {
  text: string;
  intent: RobotIntent | "note";
  cashKind: "thu" | "chi" | null;
  category: string;
  model: string;
  sku: string;
  parts: string[];
  appointment: string;
  entities: string[];
}

export function buildRobotStructuredNote(
  raw: string,
  opts?: { cashKind?: "thu" | "chi"; category?: string; dataset?: RobotSkuDataset },
): RobotStructuredNote {
  const p = plain(raw);
  const model = detectModel(raw);
  const sku = opts?.dataset ? matchDatasetSku(raw, opts.dataset) : "";
  const parts = PART_TYPE_DEFS
    .filter((d) => d.keys.some((k) => new RegExp(`(^| )${k}( |$)`).test(p)))
    .map((d) => d.label);
  const cashKind = opts?.cashKind
    ?? (/\b(thu|khach tra|nhan tien)\b/.test(p) ? "thu" : /\b(chi|dien|nuoc|ship|thue)\b/.test(p) ? "chi" : null);
  const category = opts?.category
    || (/\b(dien|nuoc|thue|ship|luong)\b/.test(p) ? "operating"
      : /\b(nhap hang|nhap kho)\b/.test(p) ? "inventory_purchase" : "other");
  const henM = p.match(/\bhen\s*(?:tra\s*)?(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/);
  const appointment = henM ? henM[1] : "";
  const intent: RobotIntent | "note" = cashKind ? "cash-draft"
    : /\b(nhap kho|nhap hang)\b/.test(p) ? "import"
    : parts.length ? "ticket" : "note";
  const entities = [...new Set([model, sku, ...parts].filter(Boolean))];
  const text = [
    intent === "note" ? "ghi nhanh" : INTENT_LABEL[intent as RobotIntent],
    ...entities,
    appointment ? `hẹn ${appointment}` : "",
  ].filter(Boolean).join(" · ");
  return { text: sanitizeRobotMemory(text, opts?.dataset), intent, cashKind, category, model, sku, parts, appointment, entities };
}

export function buildRobotCashNote(
  kind: "thu" | "chi",
  category: string,
  raw: string,
  dataset?: RobotSkuDataset,
): string {
  const note = buildRobotStructuredNote(raw, { cashKind: kind, category, dataset });
  const catLabel: Record<string, string> = {
    operating: "chi phí vận hành", inventory_purchase: "nhập hàng",
    capital: "vốn", other: "khác",
  };
  return `ghi ${kind} · ${catLabel[category] || category}${note.entities.length ? ` · ${note.entities.join(", ")}` : ""}`;
}

// ---------- Thông báo / bảng phiếu / báo cáo nhanh ----------
export interface RobotNotification {
  id: string;
  title: string;
  sub: string;
  route: string;
  kind: "bot-draft" | "ticket-waiting" | "debt" | "low-stock" | "warranty" | "waiting-part";
}

export function buildRobotNotifications(ctx: RobotContext): RobotNotification[] {
  const { dataset } = ctx;
  const out: RobotNotification[] = [];
  const botCount = (dataset.botDrafts?.length || 0) + (dataset.botTicketDrafts?.length || 0);
  if (botCount) {
    out.push({
      id: "bot-draft", kind: "bot-draft", route: "/(tabs)/sales",
      title: `${botCount} yêu cầu Bot chờ xác nhận`,
      sub: "Anh kiểm rồi xác nhận trong app chính mới ghi tiền/trừ kho.",
    });
  }
  for (const t of dataset.tickets.filter((x) => x.status === "sua_xong").slice(0, 5)) {
    out.push({
      id: `pickup-${t.id}`, kind: "ticket-waiting", route: "/(tabs)/repairs",
      title: `Đã sửa xong: ${t.model}`,
      sub: `${t.customerName || "Khách"} · chờ khách lấy máy — chưa phải nợ.`,
    });
  }
  for (const t of dataset.tickets.filter((x) => x.status === "cho_linh_kien").slice(0, 5)) {
    out.push({
      id: `waiting-${t.id}`, kind: "waiting-part", route: "/(tabs)/repairs",
      title: `Phiếu chờ linh kiện: ${t.model}`,
      sub: `${t.customerName || "Khách"} · ${TICKET_STATUS_LABELS[t.status]}`,
    });
  }
  const debts = buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash);
  if (debts.length) {
    out.push({
      id: "debt", kind: "debt", route: "/(tabs)/customers",
      title: `Công nợ ${formatVnd(debts.reduce((s, x) => s + x.amount, 0))}`,
      sub: `${debts.length} khoản điện thoại/phiếu chưa thu đủ.`,
    });
  }
  const low = lowStockItems(dataset.products);
  if (low.length) {
    out.push({
      id: "low-stock", kind: "low-stock", route: "/(tabs)/inventory",
      title: `${low.length} món sắp hết hàng`,
      sub: low.slice(0, 3).map((x) => `${x.name} còn ${x.qty}`).join(" · "),
    });
  }
  return out;
}

export interface RobotTicketRow {
  id: string;
  customerName: string;
  model: string;
  status: string;
  total: number;
  paid: number;
  remaining: number;
  remainingLabel: string;
}

export function buildRobotTicketBoard(ctx: RobotContext): RobotTicketRow[] {
  const { dataset } = ctx;
  const linkMap = buildTicketOrderLinks(dataset.orders, dataset.tickets);
  return dataset.tickets
    .filter((t) => t.status !== "cancelled")
    .map((t) => {
      const pay = summarizeTicketPayment(t, dataset.orders, dataset.cash, linkMap);
      return {
        id: t.id, customerName: t.customerName, model: t.model,
        status: TICKET_STATUS_LABELS[t.status] || t.status,
        total: pay.totalDue, paid: pay.paidTotal, remaining: pay.balanceDue,
        remainingLabel: pay.balanceDue > 0 ? "Còn lại dự kiến" : "Đã thu đủ",
      };
    });
}

export function buildRobotQuickReport(ctx: RobotContext): string {
  const { dataset, period } = ctx;
  const dash = computeDashboardSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, period);
  const active = dataset.tickets.filter((t) => !["da_tra", "cancelled"].includes(t.status)).length;
  const low = lowStockItems(dataset.products).length;
  const mm = `${String(period.month).padStart(2, "0")}/${period.year}`;
  return [
    `Báo cáo nhanh ${mm}: đã thu thật ${formatVnd(dash.cashCollectedNet)}`,
    showCostOf(ctx) ? `lời ròng sau chi ${formatVnd(dash.netProfit)}` : "",
    `công nợ ${formatVnd(dash.debtTotal)}`,
    `${active} phiếu đang xử lý`,
    low ? `${low} món sắp hết` : "kho đủ hàng",
  ].filter(Boolean).join(" · ") + ".";
}
