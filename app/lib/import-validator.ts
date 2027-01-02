// Validator nhập kho DUY NHẤT cho câu lệnh Robot / Excel / form Kho
// — thay thế toàn bộ theo HTML ROOTFIX-OUTSIDE (preview 9 cột,
// xanh đủ · vàng thiếu Giá khách vẫn nhập · đỏ chặn) + luật live
// anh chốt. Implementation validator tích lũy vòng 1–59 (kể cả
// cổng invalidQuantityValue/whitelist thương hiệu) đã XÓA.
// Chỉ kiểm tra + lập Bản nháp kho; không ghi kho/tiền/nợ/Sổ quỹ —
// anh bấm Xác nhận nhập kho ở Kho tổng mới tăng tồn.
import { formatVnd, PRODUCT_KIND_LABELS, type Product, type ProductKind } from "@/shared/money-engine";

export type ImportCheckStatus = "green" | "yellow" | "red";

export interface ImportRowInput {
  name: string;
  group?: string;
  kind?: ProductKind | null;
  sku?: string;
  imei?: string;
  imeis?: string[];
  existingId?: string | null;
  importQty: number | null;
  cost: number | null;
  price: number | null;
  /** Form Kho/câu lệnh món mới: SKU tự sinh khi lưu, thiếu SKU chỉ vàng. */
  skuAutoGenerate?: boolean;
  /** Excel SKU đã có: xác nhận mặc định giữ giá đang lưu. */
  keepExistingPriceUnlessUpdate?: boolean;
  costUnreadable?: string;
  priceUnreadable?: string;
  qtyUnreadable?: string;
  variantName?: string;
  explicitNewItem?: boolean;
}

export interface ValidatedImportRow {
  name: string;
  group: string;
  kind: ProductKind | null;
  sku: string;
  imei: string;
  imeis: string[];
  existingId: string | null;
  isNew: boolean;
  currentQty: number;
  importQty: number;
  afterQty: number;
  cost: number | null;
  price: number | null;
  checkStatus: ImportCheckStatus;
  errors: string[];
  warnings: string[];
  priceFromExisting: boolean;
  costFromExisting: boolean;
  priceDiff: boolean;
  costDiff: boolean;
  groupMismatch: boolean;
  nameMismatch: boolean;
}

export const IMPORT_PRICE_WARNING = "Thiếu giá khách — vẫn có thể nhập kho";
export const IMPORT_DRAFT_LABEL = "Nhập kho tổng → Bản nháp kho";

const plain = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/\s+/g, " ").trim();

export const normalizeImportCode = (v: string) =>
  String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function findImportExisting(
  products: readonly Product[],
  input: Pick<ImportRowInput, "sku" | "existingId">,
): Product | null {
  if (input.existingId) {
    const byId = products.find((p) => p.id === input.existingId);
    if (byId) return byId;
  }
  const sku = normalizeImportCode(String(input.sku || ""));
  if (!sku) return null;
  return products.find(
    (p) => normalizeImportCode(p.sku || "") === sku
      || normalizeImportCode(p.imei || "") === sku,
  ) ?? null;
}

// Bảng loại linh kiện DUY NHẤT cho phiếu/nhập kho/mẫu phiếu/
// Excel/form Kho: loại cụ thể nhất thắng generic theo độ dài cụm
// khớp (ic wifi ≠ ic nguồn, kính camera sau ≠ camera sau,
// đèn pin ≠ pin, anten wifi ≠ wifi, loa thoại/chuông ≠ loa).
// Thương hiệu KHÔNG liệt kê ở đây — đối chiếu catalog thật bên dưới.
export interface PartTypeDef {
  zone: string;
  label: string;
  keys: string[];
  kind: ProductKind;
}
const LK = "linh_kien" as ProductKind;
export const PART_TYPE_DEFS: PartTypeDef[] = [
  { zone: "Pin", label: "Pin", keys: ["pin"], kind: "pin" as ProductKind },
  { zone: "Linh kiện khác", label: "Đèn pin", keys: ["den pin"], kind: LK },
  { zone: "Linh kiện khác", label: "Cảm biến vân tay", keys: ["cam bien van tay", "van tay sieu am", "van tay"], kind: LK },
  { zone: "Linh kiện khác", label: "Cảm biến ánh sáng", keys: ["cam bien anh sang"], kind: LK },
  { zone: "Linh kiện khác", label: "Cảm biến tiệm cận", keys: ["cam bien tiem can"], kind: LK },
  { zone: "Linh kiện khác", label: "Cảm biến", keys: ["cam bien"], kind: LK },
  { zone: "Keo/Vật tư", label: "Keo dán màn hình", keys: ["keo dan man hinh", "keo dan", "keo"], kind: LK },
  { zone: "Camera", label: "Kính camera sau", keys: ["kinh camera sau"], kind: LK },
  { zone: "Camera", label: "Kính camera trước", keys: ["kinh camera truoc"], kind: LK },
  { zone: "Camera", label: "Kính camera", keys: ["kinh camera"], kind: LK },
  { zone: "Camera", label: "Cụm camera sau", keys: ["cum camera sau"], kind: LK },
  { zone: "Camera", label: "Cụm camera trước", keys: ["cum camera truoc"], kind: LK },
  { zone: "Camera", label: "Cụm camera", keys: ["cum camera"], kind: LK },
  { zone: "Camera", label: "Camera trước", keys: ["camera truoc", "cam truoc"], kind: LK },
  { zone: "Camera", label: "Camera sau", keys: ["camera sau", "cam sau"], kind: LK },
  { zone: "Camera", label: "Camera tele", keys: ["camera tele"], kind: LK },
  { zone: "Camera", label: "Camera góc rộng", keys: ["camera goc rong"], kind: LK },
  { zone: "Camera", label: "Ống kính camera", keys: ["ong kinh camera", "ong kinh"], kind: LK },
  { zone: "Camera", label: "Camera", keys: ["camera", "cam"], kind: LK },
  { zone: "Loa/mic", label: "Loa thoại", keys: ["loa thoai"], kind: LK },
  { zone: "Loa/mic", label: "Loa chuông", keys: ["loa chuong"], kind: LK },
  { zone: "Loa/mic", label: "Cụm loa", keys: ["cum loa"], kind: LK },
  { zone: "Loa/mic", label: "Loa ngoài", keys: ["loa ngoai"], kind: LK },
  { zone: "Loa/mic", label: "Loa trong", keys: ["loa trong"], kind: LK },
  { zone: "Loa/mic", label: "Loa đàm thoại", keys: ["loa dam thoai"], kind: LK },
  { zone: "Loa/mic", label: "Loa", keys: ["loa"], kind: LK },
  { zone: "Loa/mic", label: "Mic đàm thoại", keys: ["mic dam thoai"], kind: LK },
  { zone: "Linh kiện khác", label: "IC wifi", keys: ["ic wifi", "ic wi fi"], kind: LK },
  { zone: "Linh kiện khác", label: "IC âm thanh", keys: ["ic am thanh"], kind: LK },
  { zone: "Linh kiện khác", label: "IC sạc", keys: ["ic sac"], kind: LK },
  { zone: "Linh kiện khác", label: "IC cảm ứng", keys: ["ic cam ung"], kind: LK },
  { zone: "Linh kiện khác", label: "IC nguồn", keys: ["ic nguon", "ic"], kind: LK },
  { zone: "Linh kiện khác", label: "Board sạc", keys: ["board sac"], kind: LK },
  { zone: "Linh kiện khác", label: "Board", keys: ["board"], kind: LK },
  { zone: "Linh kiện khác", label: "Mạch sạc", keys: ["mach sac"], kind: LK },
  { zone: "Linh kiện khác", label: "Mạch", keys: ["mach"], kind: LK },
  { zone: "Linh kiện khác", label: "Socket", keys: ["socket"], kind: LK },
  { zone: "Màn hình", label: "Mặt kính", keys: ["mat kinh"], kind: LK },
  { zone: "Linh kiện khác", label: "Nút home", keys: ["nut home"], kind: LK },
  { zone: "Linh kiện khác", label: "Khay thẻ", keys: ["khay the"], kind: LK },
  { zone: "Linh kiện khác", label: "Đèn nền", keys: ["den nen"], kind: LK },
  { zone: "Linh kiện khác", label: "Cáp nguồn", keys: ["cap nguon"], kind: LK },
  { zone: "Linh kiện khác", label: "Anten wifi", keys: ["anten wifi", "anten wi fi"], kind: LK },
  { zone: "Linh kiện khác", label: "Dây anten", keys: ["day anten"], kind: LK },
  { zone: "Linh kiện khác", label: "Anten", keys: ["anten"], kind: LK },
  { zone: "Linh kiện khác", label: "Đèn flash", keys: ["den flash", "flash"], kind: LK },
  { zone: "Linh kiện khác", label: "Ốc vít", keys: ["oc vit", "oc"], kind: LK },
  { zone: "Màn hình", label: "Màn hình", keys: ["man hinh", "man", "mh"], kind: LK },
  { zone: "Vỏ/lưng máy", label: "Khung máy", keys: ["khung may", "khung"], kind: LK },
  { zone: "Vỏ/lưng máy", label: "Viền máy", keys: ["vien may"], kind: LK },
  { zone: "Vỏ/lưng máy", label: "Kính lưng", keys: ["kinh lung", "nap lung", "lung may", "thay lung", "lung"], kind: LK },
  { zone: "Vỏ/lưng máy", label: "Bộ vỏ máy", keys: ["bo vo", "vo may", "thay vo", "vo"], kind: LK },
  { zone: "Cổng sạc", label: "Cổng sạc", keys: ["chan sac", "cum sac", "cong sac"], kind: LK },
  { zone: "Loa/mic", label: "Mic", keys: ["mic"], kind: LK },
  { zone: "Linh kiện khác", label: "Ron khung", keys: ["ron khung", "ron"], kind: LK },
  { zone: "Linh kiện khác", label: "Face ID", keys: ["face id", "faceid"], kind: LK },
  { zone: "Linh kiện khác", label: "Rung", keys: ["rung"], kind: LK },
  { zone: "Linh kiện khác", label: "Nút nguồn", keys: ["nut nguon"], kind: LK },
  { zone: "Linh kiện khác", label: "Nút âm lượng", keys: ["nut am luong", "nut volume"], kind: LK },
  { zone: "Linh kiện khác", label: "Khay SIM", keys: ["khay sim"], kind: LK },
  { zone: "Linh kiện khác", label: "Wifi", keys: ["wifi", "wi fi"], kind: LK },
  { zone: "Linh kiện khác", label: "Main", keys: ["mainboard", "main"], kind: LK },
];

/** Đầu danh từ ghép loại: cáp/kính/board/mạch/dây/mặt/nút/khay/
 * đèn/socket/chân/cụm/ống + loại = loại RIÊNG giữ nguyên cụm
 * (cáp màn hình ≠ màn hình, board wifi ≠ wifi, socket/chân pin
 * ≠ pin). Cụm đã có trong bảng (kính camera sau, đèn pin, board
 * sạc, chân sạc) khớp dài nhất như cũ, không đổi nhãn. */
const COMPOUND_HEADS: Record<string, string> = {
  cap: "Cáp", day: "Dây", kinh: "Kính", mach: "Mạch", board: "Board",
  mat: "Mặt", nut: "Nút", khay: "Khay", den: "Đèn", socket: "Socket",
  chan: "Chân", cum: "Cụm", ong: "Ống",
};
const lowerHeadLabel = (label: string): string =>
  /^(IC|Wifi|Face ID|Main)/.test(label)
    ? label.replace(/^Wifi/, "wifi").replace(/^Main/, "main")
    : label.charAt(0).toLowerCase() + label.slice(1);

/** Loại cụ thể nhất trong text plain: cụm khớp dài nhất thắng
 * generic chứa trong nó; hòa độ dài thì thứ tự bảng thắng
 * (Pin trước Ron — tên khách Ron không thành Ron khung).
 * Cụm ghép đầu danh từ tính độ dài cả đầu ghép nên thắng loại
 * generic đứng sau nó. */
export function partTypeOf(plainText: string): { def: PartTypeDef; key: string; index: number } | undefined {
  let best: { def: PartTypeDef; key: string; index: number } | undefined;
  for (const def of PART_TYPE_DEFS) {
    for (const key of def.keys) {
      const m = plainText.match(new RegExp(`(^| )(${key.replace(/ /g, "\\s+")})( |$)`));
      if (!m || m.index == null) continue;
      const index = m.index + m[1].length;
      if (!best || key.length > best.key.length) {
        best = { def, key, index };
      }
      // Đầu danh từ ngay trước loại: loại ghép riêng, không gộp
      // vào generic (cáp màn hình, board wifi, chân pin…).
      const before = plainText.slice(0, index).trimEnd().split(" ").pop() || "";
      const headLabel = COMPOUND_HEADS[before];
      if (headLabel && !key.startsWith(before + " ")) {
        const compoundKey = `${before} ${key}`;
        if (!best || compoundKey.length > best.key.length) {
          best = {
            def: {
              zone: def.zone,
              label: `${headLabel} ${lowerHeadLabel(def.label)}`,
              keys: [compoundKey],
              kind: LK,
            },
            key: compoundKey,
            index: index - before.length - 1,
          };
        }
      }
    }
  }
  return best;
}

/** Nhãn generic bao được nhãn cụ thể bắt đầu bằng chính nó
 * (Camera bao Camera sau; Kính camera sau thì không). */
export const partLabelCovers = (statedLabel: string, productLabel: string): boolean =>
  statedLabel === productLabel
  || plain(productLabel).startsWith(plain(statedLabel) + " ");

// Từ thương hiệu/chất lượng ghi kèm quen thuộc: chỉ để nhận biết
// "anh đã ghi thương hiệu" khi kho chưa có SKU mang thương hiệu đó
// (vào SKU trần như Vtech). Có SKU mang thương hiệu nào (Deji, GX,
// DLC…) thì đối chiếu catalog thật, không phụ thuộc danh sách này.
export const BRAND_WORDS = ["vtech", "pisen", "zin", "chinh hang", "boc may", "linh kien", "incell", "oled", "amoled"];
export const statedBrandWord = (plainText: string): string | undefined =>
  BRAND_WORDS.find((b) => new RegExp(`(^| )${b}( |$)`).test(plainText));

const TYPE_TOKENS = new Set(PART_TYPE_DEFS.flatMap((d) => d.keys.flatMap((k) => k.split(" "))));
const GENERIC_TOKENS = new Set([
  ...TYPE_TOKENS,
  "iphone", "samsung", "galaxy", "vivo", "oppo", "xiaomi", "redmi", "realme",
  "huawei", "honor", "oneplus", "asus", "nokia", "tecno", "infinix", "sony",
  "google", "pixel", "linh", "kien", "may", "dien", "thoai", "hang", "chinh",
  "day", "cap", "bo", "cu", "coc", "sac", "tai", "nghe", "op", "cuong", "luc",
  "sim", "ve", "sinh", "type", "usb", "lightning", "magsafe", "nhanh",
  "ip", "ss", "xs", "xr", "xsm", "pro", "max", "plus", "mini", "ultra", "fe", "lite",
  "prm", "pm", "gb", "5g", "den", "trang", "vang", "hong", "xanh", "tim",
  "do", "bac", "xam", "kem", "thay", "trong", "ngoai", "kho",
]);
const isModelToken = (t: string): boolean =>
  /^\d+$/.test(t) || /^[a-z]\d{1,3}[a-z]?$/.test(t) || /^\d+[a-z]$/.test(t);

/** Token phân biệt của một món trong catalog thật (thương hiệu/
 * biến thể): token tên + brand + đoạn SKU, trừ loại/model/từ chung.
 * Món trần (Pin iPhone XS / PIN-IPXS) → rỗng; Pin Deji → {deji}. */
export function distinguishingTokens(
  name: string, model = "", brand = "", sku = "",
): Set<string> {
  const modelToks = new Set(plain(model).split(" ").filter(Boolean));
  // Đoạn ghép được từ token loại/model/chung (PIN-IPXS, CAMSAU,
  // LOANGOAI, IP12) không phải hãng; DEJI, GX, PISEN, 2UUL giữ.
  const vocab = new Set([...GENERIC_TOKENS, ...modelToks]);
  const segmentable = (s: string): boolean => {
    if (!s) return true;
    for (let i = 1; i <= s.length; i++) {
      if (vocab.has(s.slice(0, i)) && segmentable(s.slice(i))) return true;
    }
    return false;
  };
  // Thương hiệu chứa số (2UUL) là token phân biệt thật; token
  // model/mã (A55, X43, 12, 5G, IP12 ghép được) thì không.
  const keep = (t: string) => t.length >= 2 && !GENERIC_TOKENS.has(t)
    && !modelToks.has(t) && !isModelToken(t) && !/^\d+(gb|tb|mah|w)$/.test(t)
    && (!/\d/.test(t) || (/^\d+[a-z]{2,}$/.test(t) || /^[a-z]{3,}\d+$/.test(t)) && !segmentable(t));
  const out = new Set<string>();
  for (const t of plain(`${name} ${brand}`).split(/[^a-z0-9]+/).filter(Boolean)) {
    if (keep(t)) out.add(t);
  }
  for (const seg of plain(sku).split(/[^a-z0-9]+/).filter(Boolean)) {
    if (keep(seg) && !segmentable(seg)) out.add(seg);
  }
  return out;
}

export const productDistinguishingTokens = (p: Product): Set<string> =>
  distinguishingTokens(p.name, p.model, p.brand, p.sku);

/** Câu lệnh ghi rõ thương hiệu/biến thể mà món này mang (đối chiếu
 * brand/tên/SKU trong catalog thật, không whitelist thương hiệu). */
export function productBrandMatched(p: Product, plainTextIn: string): boolean {
  // "màu titan/đen…" là màu máy, không phải thương hiệu linh kiện.
  const plainText = plainTextIn.replace(/\bmau\s+\S+/g, " ");
  const brand = plain(p.brand || "");
  if (brand && new RegExp(`(^| )${brand.replace(/ /g, "\\s+")}( |$)`).test(plainText)) return true;
  const toks = new Set(plainText.split(/[^a-z0-9]+/).filter(Boolean));
  for (const t of productDistinguishingTokens(p)) if (toks.has(t)) return true;
  const word = statedBrandWord(plainText);
  return Boolean(word && (plain(p.name).includes(word) || brand === word));
}

/** Suy nhóm từ chữ ghi trong file/câu lệnh — chỉ nhóm chuẩn của kho. */
export function importKindFromText(group: string, name: string): ProductKind | null {
  const g = plain(group);
  const n = plain(name);
  const t = `${g} ${n}`;
  if (/\bcuong luc\b/.test(t)) return "cuong_luc";
  if (/\bsim\b/.test(g) || /^sim\b/.test(n)) return "sim";
  if (/\bdich vu\b/.test(g) || /\b(ve sinh|sao luu|chuyen du lieu)\b/.test(n)) return "dich_vu";
  if (/\b(phu kien|day sac|cap sac|bo sac|cu sac|coc sac|tai nghe|op lung|op magsafe|sac du phong)\b/.test(t)
    && !/\b(board sac|cap nguon|day anten)\b/.test(n)) return "phu_kien";
  const def = partTypeOf(n) || partTypeOf(t);
  if (def) return def.def.kind;
  if (/\bpin\b/.test(g) || /^pin\b/.test(n)) return "pin";
  if (/\blinh kien\b/.test(t)) return "linh_kien";
  if (/\biphone\b/.test(t) || g === "iphone") return "may_iphone";
  if (/\b(android|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme)\b/.test(t)) return "may_android";
  return null;
}

const NO_STOCK: ProductKind[] = ["cuong_luc", "sim", "dich_vu"];

/** Chữ ký model ghi trong tên hàng/model món để đối chiếu tên
 * file/form với SKU (Pin iPhone 11 ≠ PIN-IPXS, Màn hình 13 ≠
 * MH-IP12). Chỉ trích model ghi rõ; tên không ghi model thì
 * không suy đoán. Nhiều model trong một tên (ốp 12/13) giữ đủ,
 * khớp một model của SKU là đạt. */
interface ModelSig { family: string; code: string; suffix: string }
const normModelSuffix = (s: string | undefined): string =>
  !s ? "" : /pro\s*max|promax|prm|^pm$/.test(s) ? "pro max" : s.trim();
function modelSignatures(text: string): ModelSig[] {
  const p = plain(text);
  const out: ModelSig[] = [];
  const push = (family: string, code: string, suffix?: string) => {
    const sig = { family, code: code.replace(/\s+/g, ""), suffix: normModelSuffix(suffix) };
    if (!out.some((x) => x.family === sig.family && x.code === sig.code && x.suffix === sig.suffix)) out.push(sig);
  };
  for (const m of p.matchAll(/\b(?:iphone|ip)\s*(xs\s*max|xsm|xs|xr|x|1[0-9]|[5-9])\s*(pro\s*max|promax|prm|pro|plus|mini|pm)?\b/g)) {
    const code = m[1].replace(/\s+/g, "");
    push("iphone", code === "xsm" ? "xs" : code, code === "xsm" || /xs\s*max/.test(m[1]) ? "max" : m[2]);
  }
  for (const m of p.matchAll(/\b(?:samsung|galaxy)\s+(?:galaxy\s+)?(a\d{2}|s\d{2}|note\s*\d{1,2}|z\s*(?:fold|flip)\s*\d)\s*(ultra|plus|fe)?\b/g)) {
    push("samsung", m[1], m[2]);
  }
  for (const m of p.matchAll(/\b(vivo|oppo|xiaomi|redmi|realme|huawei|honor|oneplus|asus|nokia|tecno|infinix|sony|pixel)\s+((?:reno|find|note|mate|nova)?\s*[a-z]?\d+[a-z]*)\s*(pro|plus|max|ultra|lite)?\b/g)) {
    push(m[1] === "pixel" ? "google" : m[1], m[2], m[3]);
  }
  if (!out.length) {
    // Model ghi tắt không hãng: Pin XS / Màn hình 13 / Pin A55.
    const xs = p.match(/\b(xs\s*max|xsm|xs|xr)\b/);
    if (xs) push("iphone", /xs/.test(xs[1]) ? "xs" : "xr", /max|xsm/.test(xs[1]) ? "max" : "");
    const code = p.match(/\b(a\d{2}|s\d{2}|x\d{2,3}|c\d{2}[a-z]?)\s*(ultra|plus|fe|pro)?\b/);
    if (code && !xs) push("", code[1], code[2]);
    const bare = p.match(/\b(?:pin|man hinh|man|camera|loa|mic|kinh lung|cuong luc|op lung|mat kinh)\s+(?:[a-z][a-z0-9]*\s+)?(1[0-9]|[6-9])\s*(pro\s*max|pro|plus|mini)?\b/)
      || p.match(/^(1[0-9]|[6-9])\s*(pro\s*max|pro|plus|mini)?$/);
    if (bare && !xs && !code) push("iphone", bare[1], bare[2]);
  }
  return out;
}
const modelSigMatches = (a: ModelSig, b: ModelSig): boolean =>
  a.code === b.code && a.suffix === b.suffix
  && (!a.family || !b.family || a.family === b.family);
const modelSigLabel = (s: ModelSig): string =>
  `${s.family ? s.family + " " : ""}${s.code}${s.suffix ? " " + s.suffix : ""}`.trim();

export function validateImportRow(
  input: ImportRowInput,
  products: readonly Product[],
): ValidatedImportRow {
  const errors: string[] = [];
  const warnings: string[] = [];
  const existing = findImportExisting(products, input);
  const name = String(input.name || "").trim() || (existing && input.existingId ? existing.name : "");
  if (!name) errors.push("Thiếu tên hàng hóa — anh ghi rõ tên món rồi nhập lại.");

  const kind = input.kind ?? existing?.kind ?? importKindFromText(input.group || "", name);
  const groupMismatch = Boolean(existing && input.kind && input.kind !== existing.kind);
  if (groupMismatch) {
    errors.push(`Nhóm ghi lệch nhóm thật của SKU ${existing!.sku} (${PRODUCT_KIND_LABELS[existing!.kind]}) — anh kiểm lại, chưa nhập.`);
  }
  if (!kind && !existing) errors.push("Chưa rõ nhóm hàng hóa — anh chọn đúng nhóm (Pin/Linh kiện/Phụ kiện/…) rồi nhập lại.");

  let sku = String(input.sku || "").trim() || existing?.sku || "";
  if (!sku) {
    if (input.skuAutoGenerate) warnings.push("Chưa có mã SKU — Kho tự sinh mã khi lưu, kiểm lại trước khi lưu.");
    else errors.push("Dòng thiếu IMEI/SKU, không đối chiếu được món trong kho — anh ghi rõ SKU rồi nhập lại.");
  }
  if (existing) sku = existing.sku;

  if ((kind === "may_iphone" || kind === "may_android") && !input.imei && !(input.imeis || []).length && !existing?.imei) {
    errors.push("Điện thoại nhập kho thiếu IMEI — anh ghi IMEI 15 số của máy rồi nhập lại.");
  }
  const imeisRaw = [...(input.imeis || []), ...(input.imei ? [input.imei] : [])]
    .map((x) => String(x).replace(/\D/g, "")).filter(Boolean);
  const imeis = [...new Set(imeisRaw)];
  for (const imei of imeis) {
    if (!/^\d{15}$/.test(imei)) errors.push(`IMEI “${imei}” chưa đủ 15 số — anh kiểm lại, chưa nhập.`);
    const dup = products.find((p) => p.id !== existing?.id && normalizeImportCode(p.imei || "") === imei);
    if (dup) errors.push(`IMEI ${imei} đã có ở máy ${dup.name} (${dup.sku}) — không nhập trùng máy.`);
  }

  if (input.qtyUnreadable) errors.push(`Số lượng nhập “${input.qtyUnreadable}” không đọc được thành số — anh sửa lại.`);
  const importQty = input.importQty;
  if (importQty == null || !Number.isInteger(importQty) || importQty <= 0) {
    if (!input.qtyUnreadable) errors.push(importQty != null && importQty < 0 ? "Số lượng nhập âm — anh kiểm lại, không nhập số âm." : "Số lượng nhập phải là số nguyên lớn hơn 0 — anh kiểm lại.");
  }
  const qty = importQty != null && Number.isInteger(importQty) && importQty > 0 ? importQty : 0;

  if (input.costUnreadable) errors.push(`Giá gốc “${input.costUnreadable}” không đọc được thành số — anh sửa lại, Robot không tự lấy giá cũ thay.`);
  if (input.priceUnreadable) errors.push(`Giá khách “${input.priceUnreadable}” không đọc được thành số — anh sửa lại.`);
  let cost = input.cost;
  let price = input.price;
  let costFromExisting = false;
  let priceFromExisting = false;
  if (cost != null && (!Number.isFinite(cost) || cost < 0)) errors.push("Giá gốc không hợp lệ — anh kiểm lại.");
  if (price != null && (!Number.isFinite(price) || price < 0)) errors.push("Giá khách không hợp lệ — anh kiểm lại.");
  if ((cost == null || cost === 0) && existing && existing.cost > 0 && !input.costUnreadable) {
    cost = existing.cost;
    costFromExisting = true;
  }
  if ((price == null || price === 0) && existing && existing.price > 0 && !input.priceUnreadable) {
    price = existing.price;
    priceFromExisting = true;
  }
  const isService = kind === "dich_vu";
  if (!isService && (cost == null || cost <= 0) && !input.costUnreadable) {
    errors.push("Thiếu giá gốc hợp lệ — anh ghi rõ giá gốc rồi nhập lại.");
  }
  if (isService && cost == null) cost = 0;
  // Thiếu Giá khách: VÀNG vẫn nhập (luật live), cảnh báo đúng một lần.
  if ((price == null || price <= 0) && !input.priceUnreadable) {
    warnings.push(IMPORT_PRICE_WARNING);
    price = price != null && price > 0 ? price : null;
  } else if (priceFromExisting && input.keepExistingPriceUnlessUpdate
    && (input.price == null || input.price === 0)) {
    // File Excel thiếu cột/ô Giá khách: vàng cảnh báo, vẫn nhập
    // và giữ giá khách đang lưu. Câu lệnh/form giữ giá cũ lặng
    // (không cảnh báo lặp khi preview đã hiện giá cũ).
    warnings.push(IMPORT_PRICE_WARNING);
  }

  const costDiff = Boolean(existing && input.cost != null && input.cost > 0 && input.cost !== existing.cost);
  const priceDiff = Boolean(existing && input.price != null && input.price > 0 && input.price !== existing.price);
  if (costDiff) {
    warnings.push(input.keepExistingPriceUnlessUpdate
      ? `Giá gốc trong file ${formatVnd(input.cost!)} khác giá đang lưu ${formatVnd(existing!.cost)} — xác nhận mặc định giữ giá đang lưu, bật Cập nhật giá mới áp giá file.`
      : `Giá gốc mới ${formatVnd(input.cost!)} khác giá đang lưu ${formatVnd(existing!.cost)} — xác nhận nhập kho sẽ áp giá mới.`);
  }
  if (priceDiff) {
    warnings.push(input.keepExistingPriceUnlessUpdate
      ? `Giá khách trong file ${formatVnd(input.price!)} khác giá đang lưu ${formatVnd(existing!.price)} — xác nhận mặc định giữ giá đang lưu, bật Cập nhật giá mới áp giá file.`
      : `Giá khách mới ${formatVnd(input.price!)} khác giá đang lưu ${formatVnd(existing!.price)} — xác nhận nhập kho sẽ áp giá mới.`);
  }

  // Tên hàng lệch loại/thương hiệu so với SKU đã có → ĐỎ chặn plan,
  // không lặng cộng tồn sai món (Pin Deji + PIN-IPXS, Camera trước
  // + CAMSAU, IC wifi + ICNGUON). Tên generic bao loại cụ thể của
  // SKU (Camera + Camera sau) và thương hiệu chưa có SKU riêng
  // (Pin Vtech + PIN-IPXS, luật vào SKU trần) chỉ cảnh báo vàng.
  let nameMismatch = false;
  if (existing && name && !input.explicitNewItem) {
    const statedDef = partTypeOf(plain(name))?.def;
    const existingDef = partTypeOf(plain(existing.name))?.def;
    if (statedDef && existingDef && !partLabelCovers(statedDef.label, existingDef.label)) {
      nameMismatch = true;
      errors.push(`Tên hàng “${name}” là ${statedDef.label} nhưng SKU ${existing.sku} là ${existing.name} (${existingDef.label}) — tên file không khớp tên SKU, anh sửa tên hoặc SKU, chưa nhập.`);
    }
    const accPhrase = (s: string) => {
      const groups: Array<[string, RegExp]> = [
        ["Dây/cáp sạc", /\b(day sac|cap sac)\b/], ["Bộ sạc", /\bbo sac\b/],
        ["Củ/cóc sạc", /\b(cu sac|coc sac)\b/], ["Tai nghe", /\btai nghe\b/],
        ["Ốp lưng", /\bop lung\b/], ["Sạc dự phòng", /\bsac du phong\b/],
      ];
      return groups.find(([, re]) => re.test(plain(s)))?.[0];
    };
    const statedAcc = accPhrase(name);
    const existingAcc = accPhrase(existing.name);
    if (statedAcc && existingAcc && statedAcc !== existingAcc) {
      nameMismatch = true;
      errors.push(`Tên hàng “${name}” là ${statedAcc} nhưng SKU ${existing.sku} là ${existing.name} (${existingAcc}) — tên file không khớp tên SKU, anh sửa tên hoặc SKU, chưa nhập.`);
    }
    // Tên ghi model khác model của SKU → ĐỎ, không cộng tồn SKU
    // model khác (Pin iPhone 11/Samsung A55 + PIN-IPXS, Màn hình
    // 13 + MH-IP12). Tên không ghi model thì không suy đoán.
    const statedModels = modelSignatures(name);
    const existingModels = [
      ...modelSignatures(existing.model || ""),
      ...modelSignatures(existing.name),
    ];
    if (statedModels.length && existingModels.length
      && !statedModels.some((s) => existingModels.some((e) => modelSigMatches(s, e)))) {
      nameMismatch = true;
      errors.push(`Tên hàng “${name}” ghi model ${statedModels.map(modelSigLabel).join("/")} nhưng SKU ${existing.sku} là ${existing.name}${existing.model ? ` (model ${existing.model})` : ""} — tên file không khớp tên SKU, anh sửa tên hoặc SKU, chưa nhập.`);
    }
    // Dung lượng ghi rõ lệch dung lượng SKU (256GB ≠ 128GB) đỏ;
    // tên không ghi dung lượng thì không suy đoán.
    const caps = (s: string) => new Set([...plain(s).matchAll(/\b(\d+)\s*(gb|tb)\b/g)].map((m) => m[1] + m[2]));
    const statedCaps = caps(name);
    const existingCaps = caps(`${existing.name} ${existing.model}`);
    if (statedCaps.size && existingCaps.size && ![...statedCaps].some((c) => existingCaps.has(c))) {
      nameMismatch = true;
      errors.push(`Tên hàng “${name}” ghi dung lượng ${[...statedCaps].join("/").toUpperCase()} nhưng SKU ${existing.sku} là ${existing.name} — tên file không khớp tên SKU, anh sửa tên hoặc SKU, chưa nhập.`);
    }
    const existingDist = productDistinguishingTokens(existing);
    const statedToks = new Set(plain(name).split(/[^a-z0-9]+/).filter(Boolean));
    const extra = [...distinguishingTokens(name, existing.model)]
      .filter((t) => !existingDist.has(t));
    let brandError = false;
    for (const t of extra) {
      const other = products.find((p) => p.id !== existing.id && p.kind === existing.kind
        && productDistinguishingTokens(p).has(t));
      if (other || existingDist.size > 0) {
        nameMismatch = true;
        brandError = true;
        errors.push(`Tên hàng “${name}” ghi thương hiệu/biến thể “${t}” nhưng SKU ${existing.sku} là ${existing.name}${other ? ` — món “${t}” đã có SKU riêng ${other.sku}` : ""} — tên file không khớp tên SKU, anh sửa tên hoặc SKU, chưa nhập.`);
      } else {
        warnings.push(`Tên ghi “${name}” thêm “${t}” chưa có SKU riêng — nhập vào SKU ${existing.sku} (${existing.name}), anh kiểm lại trước khi xác nhận.`);
      }
    }
    // Tên trần + SKU thương hiệu/biến thể riêng → ĐỎ (Pin iPhone
    // XS + PIN-IPXS-2UUL): tên không ghi hãng của SKU thì không
    // lặng cộng tồn SKU hãng riêng. Chỉ hãng ghi trong tên/brand
    // catalog tính — đoạn SKU viết tắt nội bộ (CAP-TC, PIN-IPX)
    // không phải hãng, tên đúng catalog không đỏ oan.
    const namedDist = distinguishingTokens(existing.name, existing.model, existing.brand, "");
    const missingBrand = [...namedDist].filter((t) => !statedToks.has(t));
    if (missingBrand.length && !brandError) {
      nameMismatch = true;
      errors.push(`Tên hàng “${name}” không ghi thương hiệu/biến thể “${missingBrand.join(", ")}” của SKU ${existing.sku} (${existing.name}) — tên file không khớp tên SKU, anh sửa tên hoặc SKU, chưa nhập.`);
    }
    if (!nameMismatch) {
      const a = new Set(plain(name).split(" ").filter((w) => w.length > 1));
      const b = new Set(plain(`${existing.name} ${existing.model}`).split(" ").filter((w) => w.length > 1));
      nameMismatch = a.size > 0 && ![...a].some((w) => b.has(w));
      if (nameMismatch) warnings.push(`Tên ghi “${name}” lệch tên thật của SKU ${existing.sku} (${existing.name}) — anh kiểm lại trước khi xác nhận.`);
    }
  }

  const currentQty = existing && kind && !NO_STOCK.includes(kind) ? Math.max(0, existing.qty || 0) : 0;
  const uniq = (xs: string[]) => [...new Set(xs)];
  const errs = uniq(errors);
  const warns = uniq(warnings);
  return {
    name,
    group: kind ? PRODUCT_KIND_LABELS[kind] : String(input.group || "").trim(),
    kind: kind ?? null,
    sku,
    imei: imeis[0] || existing?.imei || "",
    imeis,
    existingId: existing?.id ?? null,
    isNew: !existing,
    currentQty,
    importQty: qty,
    afterQty: currentQty + qty,
    cost: cost != null && Number.isFinite(cost) ? cost : null,
    price: price != null && Number.isFinite(price) && price > 0 ? price : null,
    checkStatus: errs.length ? "red" : warns.length ? "yellow" : "green",
    errors: errs,
    warnings: warns,
    priceFromExisting,
    costFromExisting,
    priceDiff,
    costDiff,
    groupMismatch,
    nameMismatch,
  };
}

// --- API surface cũ giữ tên, implementation mới tối giản (không
// whitelist thương hiệu tích lũy): chỉ suy từ chính dữ liệu món. ---
export const BRAND_TOKEN_CANON: Record<string, string> = {};
export const BRAND_ANCESTORS: Record<string, string[]> = {};
export const BRAND_PAIR_PARENTS: Record<string, string> = {};
export function isBrandAncestorOrSelf(
  statedCanon: string | null | undefined,
  productBrand: string | null | undefined,
): boolean {
  if (!statedCanon || !productBrand) return false;
  return plain(statedCanon) === plain(productBrand);
}
export function isBrandPairParent(): boolean { return false; }

export interface DerivedBrandModel {
  brand: string | null;
  tokens: Set<string>;
  modelTokens: string[];
}
export function deriveBrandModel(
  p: Pick<Product, "name" | "model" | "brand" | "sku">,
): DerivedBrandModel {
  const modelTokens = plain(p.model || "").split(" ").filter(Boolean);
  return {
    brand: p.brand ? plain(p.brand) : null,
    tokens: new Set(plain(`${p.name} ${p.model} ${p.brand}`).split(" ").filter(Boolean)),
    modelTokens,
  };
}
export function splitGluedNameTokens(text: string): string[] {
  return plain(text).split(/[^a-z0-9]+/).filter(Boolean);
}
/** SL 0/âm ghi rõ trong câu: trả cụm gốc để nơi gọi chặn hỏi rõ. */
export function invalidQuantityPhraseOriginal(text: string): string | null {
  const p = plain(text);
  const m = p.match(/(?:^|\s)(0|-\d+)\s*(cai|con|vien|chiec|bo|tam|mieng|may)\b/);
  return m ? m[0].trim() : null;
}

/**
 * Cổng SL mơ hồ DUY NHẤT cho câu lệnh nhập/phiếu/bán, nhất quán
 * Excel/form (ô SL mơ hồ đỏ, SL 0/thập phân đỏ ở validator trên):
 * xấp xỉ/giới hạn (khoảng/tầm/chừng/cỡ/gần/hơn/trên/dưới/ít nhất/
 * tối đa + số), lựa chọn/phép tính (N hoặc/hay M, N/M, N+M, hai ba),
 * hệ số tá/chục/lố/nửa tá, vài/mấy chục, ~N, khoảng N-M, 0/âm,
 * thập phân, số chữ — ở vị trí số lượng TRƯỚC lẫn SAU tên món
 * → chặn hỏi rõ, không lặng lấy số nguyên gần nhất. Số nguyên rõ,
 * số model/giá ("vốn 35k một dây", "tầm 200k", "pin trên 85%",
 * hẹn trả 2/3) không chặn oan.
 */
export function ambiguousQuantityPhrase(text: string): string | null {
  const p = plain(text);
  const partKeys = [...new Set(PART_TYPE_DEFS.flatMap((d) => d.keys))]
    .sort((a, b) => b.length - a.length).join("|");
  const unit = "(?:cai|chiec|bo|vien|tam|mieng|con|soi|cuc)";
  const noun = `(?:(?:cap|day|kinh|mach|board|mat|nut|khay|den|socket|chan|cum|ong)\\s+)?(?:${partKeys}|day sac|cap sac|bo sac|cu sac|coc sac|cuong luc|tai nghe|op lung|sac du phong|sim|${unit})`;
  const verb = "(?:nhap kho|nhap hang|nhap|them vao kho|them|ban nhanh|ban|thay|lap)";
  const wordNum = "(?:mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)";
  const num = `(?:\\d{1,3}|${wordNum})`;
  // Sau cụm SL phải là tên món/đơn vị/nhãn giá/hết câu — tiền
  // (200k, 2 triệu), % pin, dung lượng (128gb) không khớp.
  const after = `(?:\\s+(?:${noun}|von|goc|khach|gia|trong kho|ngoai kho)\\b|\\s*[,;]|\\s*$)`;
  const hedge = "(?:khoang chung|uoc chung|do chung|khoang|xap xi|tam|chung|co|gan|hon|tren|duoi|it nhat|toi da|toi thieu|nhieu nhat|khong qua|chua qua|do)";
  const pair = "(?:hai ba|ba bon|bon nam|nam sau|sau bay|bay tam|tam chin|chin muoi)";
  const patterns: Array<{ re: RegExp; skipBefore?: RegExp }> = [
    // xấp xỉ/giới hạn + số, trước hoặc sau tên món
    { re: new RegExp(`\\b${hedge}\\s+${num}${after}`) },
    { re: new RegExp(`\\b(?:khoang|xap xi)\\s*${num}\\b`) },
    // khoảng N đến/tới M, từ N đến M — trước + sau tên món
    // (pin 2 đến 3 cái); giá/giờ/ngày/% không khớp nhờ after.
    { re: new RegExp(`\\b(?:tu\\s+)?${num}\\s+(?:den|toi)\\s+${num}${after}`) },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?(?:tu\\s+)?${num}\\s+(?:den|toi)\\s+${num}\\b`) },
    // giới hạn N trở lên/xuống, kể cả sau đơn vị (pin 2 cái trở lên)
    { re: new RegExp(`\\b${num}(?:\\s+${unit})?\\s+tro\\s+(?:len|xuong)${after}`) },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?${num}\\s+tro\\s+(?:len|xuong)\\b`) },
    // lượng từ dăm ba/vài ba/dăm bảy/năm ba
    { re: new RegExp(`\\b(?:dam|vai)\\s+(?:ba|bay)${after}`) },
    { re: new RegExp(`\\bnam\\s+ba${after}`) },
    // hệ số trần gần chục/chục/tá không số đứng trước
    { re: new RegExp(`\\b(?:gan\\s+|hang\\s+|ca\\s+)?(?:chuc|ta)${after}`) },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?(?:gan\\s+)?(?:chuc|ta)\\s+(?:${noun}\\b)`) },
    // lựa chọn N hoặc/hay M, hai ba
    { re: new RegExp(`\\b${num}\\s+(?:hoac|hay)\\s+${num}${after}`) },
    { re: new RegExp(`\\b${pair}${after}`) },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?${pair}\\b`) },
    // phép tính N/M, N+M (trừ ngày hẹn trả)
    {
      re: new RegExp(`\\b\\d{1,3}\\s*[/+]\\s*\\d{1,3}${after}`),
      skipBefore: /\b(hen|ngay|tra may)\b[^,;]{0,12}$/,
    },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?\\d{1,3}\\s*[/+]\\s*\\d{1,3}\\b`) },
    // hệ số tá/chục/lố, nửa tá, tá rưỡi — chưa hỗ trợ → hỏi rõ
    { re: new RegExp(`\\b${num}\\s+(?:ta|chuc|lo)(?:\\s+ruoi)?${after}`) },
    { re: new RegExp(`\\b(?:nua|mot nua)\\s+(?:ta|chuc|lo|doi)${after}`) },
    { re: new RegExp(`\\b(?:ta|chuc|lo)\\s+ruoi${after}`) },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?${num}\\s+(?:ta|chuc|lo|doi)\\b`) },
    // vài/mấy + chục/tá/lố hoặc tên món
    { re: new RegExp(`\\b(?:vai|may|nhieu)\\s+(?:chuc|ta|lo|doi)\\b`) },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?(?:vai|may|nhieu|bao nhieu)\\s+(?:${noun}\\b)`) },
    { re: new RegExp(`\\bvai\\s+${noun}\\b`) },
    // ~N ở vị trí SL
    { re: new RegExp(`(?:^|\\s)~\\s*\\d+\\s*(?:${noun}\\b|$)`) },
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?~\\s*\\d+\\b`) },
    // khoảng số N-M / N–M ở vị trí SL
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?\\d+\\s*[-–—]\\s*\\d+\\b`) },
    { re: new RegExp(`(?:^|\\s)\\d+\\s*[-–—]\\s*\\d+\\s+${noun}\\b`) },
    { re: new RegExp(`\\b${noun}\\s+\\d{1,3}\\s*[-–—]\\s*\\d{1,3}${after}`) },
    // thập phân ở vị trí SL (không phải tiền 1.5tr / dung lượng)
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?\\d+[.,]\\d+\\s+(?:${noun}\\b)`) },
    { re: new RegExp(`(?:^|\\s)\\d+[.,]\\d+\\s+${noun}\\b`) },
    // 0 / âm ở vị trí SL
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?(?:0|-\\d+)\\s+(?:${noun}\\b)`) },
    { re: new RegExp(`(?:^|\\s)(?:0|-\\d+)\\s+(?:cai|chiec|vien|tam|mieng)\\b`) },
    // số chữ ở vị trí SL: trước tên món (sau động từ/đầu đoạn),
    // sau tên món kèm đơn vị (pin ba cái) hoặc cuối câu (thay pin ba)
    { re: new RegExp(`\\b${verb}\\s+(?:them\\s+)?${wordNum}(?:\\s+(?:ta|chuc|lo|doi|${wordNum}))?\\s+(?:${noun}\\b)`) },
    { re: new RegExp(`\\b(?:hai|ba|bon|nam|sau|bay|tam|chin|muoi)\\s+(?:ta|chuc|lo|doi)\\s+${noun}\\b`) },
    { re: new RegExp(`(?:^|[,;]\\s*)${wordNum}(?:\\s+(?:ta|chuc|lo|doi))?\\s+${noun}\\b`) },
    { re: new RegExp(`\\b(?:hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)\\s+${unit}\\b`) },
    // (trừ "sau" = sáu lẫn sau trong camera sau)
    { re: new RegExp(`\\b${noun}\\s+(?:hai|ba|bon|tu|nam|bay|tam|chin|muoi)(?:\\s+(?:von|goc|khach|gia)\\b|\\s*[,;]|\\s*$)`) },
  ];
  for (const { re, skipBefore } of patterns) {
    const m = p.match(re);
    if (!m || m.index == null) continue;
    if (skipBefore && skipBefore.test(p.slice(0, m.index))) continue;
    return m[0].trim();
  }
  return null;
}
