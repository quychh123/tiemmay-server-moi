// Robot AI nội bộ Tiệm Máy (28/12) — local rules thuần, không AI online,
// không API/phí, không gửi dữ liệu ra ngoài. Robot chỉ phân tích câu lệnh
// trên dataset THẬT của app chính và trả bản nháp/đáp án đọc; app chính
// (form phiếu, giỏ Bán nhanh, form Kho, modal Sổ quỹ) mới xác nhận lưu/
// thanh toán/trừ kho/ghi quỹ theo đúng luật live. Không dữ liệu mẫu nào
// trong file này: mọi giá/tồn/SKU đều tra từ dataset thật truyền vào.
import {
  buildDebtTaskRows,
  buildTicketOrderLinks,
  computeCashbookSummary,
  computeDashboardSummary,
  formatVnd,
  isPhoneKind,
  isProductSellable,
  lowStockItems,
  normalizeText,
  summarizeTicketPayment,
  TICKET_STATUS_LABELS,
  todayYmd,
  type CashCategory,
  type PaymentMethod,
  type PeriodFilter,
  type Product,
  type ProductKind,
  type StoreDataset,
} from "@/shared/money-engine";

export type RobotIntent =
  | "ticket" | "sale-phone" | "sale-accessory" | "import" | "cash-draft"
  | "query-price" | "query-stock" | "query-low-stock" | "query-debt"
  | "query-revenue" | "query-report" | "query-ticket" | "query-tickets"
  | "query-warranty" | "query-notifications" | "guide" | "help"
  | "navigate" | "unknown";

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
  /** Mẫu phiếu tiếp nhận: yêu cầu thay + trạng thái từng linh kiện. */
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
  | { type: "sale-phone"; productId: string | null; name: string; model: string; imei: string; customerName: string; customerPhone: string; total: number; paid: number; debt: number; dueDate: string | null; discount: number }
  | { type: "import"; kind: ProductKind; name: string; sku: string; model: string; imei: string; color: string; brand: string; qty: number; cost: number | null; price: number | null; existingProductId: string | null }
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
}

export const plain = (s: unknown) => normalizeText(s).replace(/\s+/g, " ").trim();
const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/^[-:;,.\s]+|[-:;,.\s]+$/g, "");
const titleName = (s: string) =>
  clean(s).split(" ").filter(Boolean)
    .map((w) => (w === w.toUpperCase() && w.length <= 3 ? w : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");

// --- Tiền: 250.000 / 250000 / 250k / 2tr / 1tr5 / 2 triệu / 2.000.000đ ---
export function parseMoneyToken(token: string): number | null {
  if (!token) return null;
  let t = plain(token).replace(/\s+/g, "");
  const trDec = t.match(/^(\d+)[.,](\d+)tr(\d*)$/);
  if (trDec) return Math.round((Number(`${trDec[1]}.${trDec[2]}`) + (trDec[3] ? Number(`0.${"0".repeat(trDec[2].length)}${trDec[3]}`) : 0)) * 1_000_000);
  const trShort = t.match(/^(\d+)tr(\d{1,6})$/);
  if (trShort) return Number(trShort[1]) * 1_000_000 + Number(trShort[2]) * 10 ** (6 - trShort[2].length);
  let mult = 1;
  if (/(trieu|tr)$/.test(t)) { mult = 1_000_000; t = t.replace(/(trieu|tr)$/, ""); }
  else if (/k$/.test(t)) { mult = 1000; t = t.replace(/k$/, ""); }
  else if (/(vnd|dong|d)$/.test(t)) t = t.replace(/(vnd|dong|d)$/, "");
  // Số nhóm nghìn (1.500 / 550.000) là số thật: 1.500k = 1.500.000,
  // không đọc thành thập phân 1,5k. Thập phân chỉ khi phần lẻ != 3 số.
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, "")) * mult;
  if (mult > 1 && /^\d+[.,]\d+$/.test(t)) return Math.round(parseFloat(t.replace(",", ".")) * mult);
  const digits = t.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits) * mult;
}

// Biên hậu tố tr/k/đ bắt buộc: 60kxyz / 60kk / 1tr5x / 60000d5 không
// phải tiền hợp lệ, không được nuốt phần đầu thành số tiền.
const MONEY_RE = /(\d+\s*tr(?:\s+\d{1,6}|\d{1,6})?(?![a-z0-9])|\d+(?:[.,]\d+)?\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|\d{1,3}(?:[.,]\d{3})+\s*(?:trieu|tr|k|dong|d|vnd)?(?![a-z0-9])|\d{4,}\s*(?:dong|d|vnd)?(?![a-z0-9]))/i;

/** Nhãn "khách" chỉ là giá khách khi số đứng ngay sau; "khách trả
 * sau/nợ/quen/lẻ 550k" là tiền nợ/trả sau, không phải giá. Nhãn "giá"
 * đứng trước "gốc/vốn/nhập" là giá vốn, không phải giá bán. */
function labelMoneyGuard(label: string, rest: string): boolean {
  // "bán cho khách 1 dây sạc": số nhỏ trước tên món là số lượng, không phải giá.
  if (/^\d{1,2}\s+(day sac|cap sac|cuong luc|sim|tai nghe|cu sac|bo sac|sac du phong|pin|iphone|samsung|xiaomi)\b/.test(rest)) return false;
  if (label === "khach" && /^(tra sau|no|quen|le|vang lai|hen|can|muon|lay|mai|tra truoc|dat coc|coc|dua|gui|nhan|chuyen khoan|ck|tra|thu|thanh toan|da|chua|khong|ko)\b/.test(rest)) return false;
  if (label === "gia" && /^(goc|von|nhap)\b/.test(rest)) return false;
  return true;
}

/** Bỏ cụm tiền trả sau/nợ khỏi chuỗi trước khi fallback anyMoney:
 * "khách trả sau 550k" không phải giá khách của linh kiện/dịch vụ. */
function stripPayLaterMoney(p: string): string {
  return p.replace(/\b(?:khach\s+)?(?:tra sau|con no|khach no|no)\s+-?\d[\d.,]*\s*(?:trieu|tr|k|dong|d|vnd)?(?![a-z0-9])/g, " ");
}

/** Cash danh mục nhập hàng: "chi/thu (tiền) nhập hàng/mua hàng/hàng"
 * và chiều ngược "nhập hàng/mua hàng ... chi/thu" đều là nháp Sổ quỹ,
 * không phải nhập kho. Nhập kho thật có món/SKU/số lượng/vốn/IMEI rõ
 * thì vẫn import (không bị cash cướp). */
function isInventoryCashPhrase(p: string): boolean {
  if (/\b(chi|thu)(\s+tien)?\s+(nhap hang|mua hang|nhap kho|hang)\b/.test(p)) return true;
  if (/\b(nhap hang|mua hang|nhap kho)\b[^.;]*\b(chi|thu)\b/.test(p)) {
    if (/\b(ma|sku|so luong|sl|von|gia ban|gia khach|imei)\b/.test(p)) return false;
    return true;
  }
  return false;
}
function isInventoryCashCategory(p: string): boolean {
  return /nhap hang|mua hang|nhap kho/.test(p) || /\b(chi|thu)(\s+tien)?\s+hang\b/.test(p);
}
/** Loại thu/chi từ cụm rõ nhất trong câu (ghi thu/chi, nhập hàng
 * thu/chi, thu/chi tiền hàng...), giữ luật cũ cho câu còn lại. */
function cashKindIn(p: string): "thu" | "chi" {
  const ghiThu = p.search(/\bghi thu\b/);
  const ghiChi = p.search(/\bghi chi\b/);
  if (ghiThu >= 0 || ghiChi >= 0) return ghiChi >= 0 && (ghiThu < 0 || ghiChi < ghiThu) ? "chi" : "thu";
  const thuMark = /\b(nhap hang|mua hang|nhap kho)\b[^.;]*\bthu\b|\bthu(\s+tien)?\s+(nhap hang|mua hang|nhap kho|hang)\b/.test(p);
  const chiMark = /\b(nhap hang|mua hang|nhap kho)\b[^.;]*\bchi\b|\bchi(\s+tien)?\s+(nhap hang|mua hang|nhap kho|hang)\b/.test(p);
  if (thuMark && !chiMark) return "thu";
  if (chiMark && !thuMark) return "chi";
  if (/^thu\b/.test(p)) return "thu";
  if (/^chi\b/.test(p) || /\bchi\b|dien nuoc|tien dien|tien nuoc/.test(p)) return "chi";
  return "thu";
}
/** Cụm bán điện thoại rõ (bán + máy) thắng route cash đứng đầu câu
 * kiểu "thu đủ bán điện thoại iPhone 13". */
function isSalePhonePhrase(p: string): boolean {
  return /\bban\b/.test(p)
    && /dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|huawei|pixel/.test(p)
    && !/phu kien|cuong luc|day sac|cap sac|sim|ve sinh/.test(p);
}
/** Động từ tiền đã thu: trả/thu/thanh toán + đưa/gửi/nhận/chuyển
 * khoản/ck. Chỉ thành paid khi đi với trước/đủ/hết/số tiền rõ —
 * "nhận máy/gửi phiếu/đưa vào giỏ/chuyển khoản" (phương thức) trần
 * không phải tiền đã thu. */
const PAID_VERB = "(?:thanh toan|chuyen khoan|khach tra|tra|thu|dua|gui|nhan|ck)";
const PAID_FILLER = "(?:(?:tien mat|tien|truoc|du|het)\\s+){0,2}";
const PAID_AMOUNT = "(-?\\d+\\s*tr\\d{1,6}(?![a-z0-9])|-?\\d[\\d.,]*\\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|-?\\d{1,3}(?:[.,]\\d{3})+(?![a-z0-9])|-?\\d{4,}(?![a-z0-9])|-?\\d{3}(?![a-z0-9/]))";
/** Phủ định/hẹn tương lai đứng ngay trước động từ tiền: chưa đưa 5tr,
 * hẹn ck 5tr không phải đã thu. */
function paidVerbNegated(p: string, index: number): boolean {
  return /\b(chua|khong|ko|hen|se|sap)\s+(da\s+)?$/.test(p.slice(Math.max(0, index - 20), index));
}
/** Trả đủ/thu đủ/thanh toán đủ/đưa đủ/gửi đủ/nhận đủ/chuyển khoản đủ/
 * ck đủ/trả hết/không nợ (kể cả không dấu): bán máy thu đủ tổng, nợ 0,
 * không bắt tên/SĐT. Phủ định "chưa/không ... đủ" không tính. */
function isFullPayPhrase(p: string): boolean {
  if (new RegExp(`\\b(chua|khong|ko)\\s+(da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)(?:tien mat\\s+|tien\\s+)?(du|het|toan bo)\\b`).test(p)) return false;
  return new RegExp(`\\b(?:da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)(?:tien mat\\s+|tien\\s+)?(du|het|toan bo)\\b`).test(p)
    || /\bkhong\s+(con\s+)?no\b/.test(p);
}
/** Số tiền đã trả ghi rõ: trả trước/đã thu/cọc + mọi động từ tiền
 * (trả/thu/thanh toán/đưa/gửi/nhận/chuyển khoản/ck) + trước/đủ/số
 * tiền. Số trần ngắn chỉ nhận 3 số (đưa 550 = 550.000đ) để "hẹn trả
 * 30/12" / "thứ 2" không thành tiền; "trả sau/hẹn đưa/chưa đưa"
 * không phải đã trả. Cụm tiền xuất hiện đầu tiên thắng. */
function paidMoneyIn(p: string): number | null {
  const patterns = [
    new RegExp(`\\b(?:tra truoc|dat coc|tien coc|coc|da thu)\\s*[:\\-]?\\s*${PAID_AMOUNT}`, "g"),
    new RegExp(`\\b(?:da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)${PAID_FILLER}[:\\-]?\\s*${PAID_AMOUNT}`, "g"),
  ];
  let best: { index: number; value: number } | null = null;
  for (const re of patterns) {
    for (const m of p.matchAll(re)) {
      if (paidVerbNegated(p, m.index)) continue;
      let v = parseMoneyToken(m[1].replace(/\s/g, ""));
      if (v == null) continue;
      if (/^\d{3}$/.test(m[1].trim())) v *= 1000;
      if (!best || m.index < best.index) best = { index: m.index, value: v };
    }
  }
  return best?.value ?? null;
}
/** Tiền trả hậu tố hỏng (đưa 11500k5, ck 5tr5x) chặn, không đoán;
 * ngày hẹn trả 30/12 không phải tiền hỏng. */
function hasMalformedPaidMoney(p: string): boolean {
  const re = new RegExp(`\\b(?:da\\s+)?(?:${PAID_VERB}|dat coc|coc)(?:\\s*[:\\-]\\s*|\\s+)${PAID_FILLER}[:\\-]?\\s*(-?\\d[^\\s,;]*)`, "g");
  for (const m of p.matchAll(re)) {
    const token = m[1].replace(/[,.;)]+$/, "");
    if (/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(token)) continue;
    if (parseMoneyToken(token) == null) return true;
  }
  return false;
}
/** Động từ tiền + trước mà không có số tiền (khách đưa trước, ck
 * trước hẹn 30/12): thiếu số tiền đã thu, chặn thay vì đoán/nợ lặng. */
function hasPaidBeforeWithoutAmount(p: string): boolean {
  const re = new RegExp(`\\b(?:da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)(?:tien\\s+)?truoc\\b\\s*[:\\-]?\\s*(\\S*)`, "g");
  for (const m of p.matchAll(re)) {
    if (paidVerbNegated(p, m.index)) continue;
    const token = (m[1] || "").replace(/[,.;)]+$/, "");
    if (!token || /^\d{1,2}\/\d{1,2}/.test(token) || !/^-?\d/.test(token)) return true;
  }
  return false;
}
/** Bỏ các cụm không phải giá khách (tiền đã đưa/giảm/giá gốc/nợ/công/
 * SĐT/IMEI/model/dung lượng/ngày hẹn/số lượng/SKU) trước khi tìm số
 * trần giá khách, để "đưa 5tr/giảm 500k/128gb/hẹn 30/12" không thành giá. */
function stripMoneyClauses(p: string): string {
  let s = ` ${p} `;
  const model = detectModel(p);
  if (model) s = s.split(plain(model)).join(" ");
  s = s
    .replace(/\+84\d{9}\b|\b0\d{9}\b|\b\d{15}\b/g, " ")
    .replace(/\biphone\d+[a-z]*\b|\bip\d+[a-z]*\b/g, " ")
    .replace(/\b\d+\s*(?:gb|tb|mah|w|g)\b/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*%/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ")
    .replace(/\b(?:bh|bao hanh|bao test)\s*\d+\s*(?:thang|nam|ngay)\b/g, " ")
    .replace(/\b\d+\s*(?:thang|nam|ngay)\b/g, " ")
    .replace(/\bnam\s+20\d{2}\b/g, " ")
    .replace(new RegExp(`\\b(?:giam gia|giam|gia goc|goc|von|gia nhap|con no|khach no|tra truoc|dat coc|tien coc|coc|da thu|tien cong|cong)\\s*[:\\-]?\\s*-?\\d[^\\s,;]*`, "g"), " ")
    .replace(new RegExp(`\\b(?:da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)${PAID_FILLER}[:\\-]?\\s*-?\\d[^\\s,;]*`, "g"), " ")
    .replace(/\b[a-z]{1,5}(?:[-_][a-z0-9]+)+\b/g, " ")
    .replace(/\bx\s*\d+\b/g, " ")
    .replace(/\b(?:so luong|sl)\s*[:\-]?\s*\d+\b/g, " ")
    .replace(/\bban\s+\d{1,3}(?![\d.,])/g, " ")
    .replace(/\b\d{1,2}\s+(?=(?:day sac|cap sac|cuong luc|sim|tai nghe|cu sac|bo sac|sac du phong)\b)/g, " ")
    .replace(/\b\d+\s*(?:cai|chiec|bo)\b/g, " ");
  return s.replace(/\s+/g, " ").trim();
}
/** Số trần giá khách (bán máy 11tr/11000000, bán dây sạc 100k/100):
 * tiền có hậu tố/nhóm nghìn/>=4 số ở bất kỳ đâu sau khi bỏ cụm tiền
 * khác; số trần 3 số chỉ khi đứng cuối câu/segment hoặc ngay trước
 * cụm tiền/hẹn (100 = 100.000đ như shorthand khách 100). Token tiền
 * hậu tố hỏng (11500k5/100kxyz) báo malformed để chặn. */
function bareMoneyIn(p: string): { price: number | null; malformed: boolean } {
  const tokens = stripMoneyClauses(p).split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].replace(/^[,.;:()]+|[,.;:()]+$/g, "");
    if (!/^-?\d/.test(token)) continue;
    const v = parseMoneyToken(token);
    if (v == null) {
      if (/^-?\d+(?:tr|k|dong|vnd|d)[a-z0-9]+$/.test(token) || /^-?\d{4,}[a-z][a-z0-9]*$/.test(token)) return { price: null, malformed: true };
      continue;
    }
    if (/(?:trieu|tr|k|dong|vnd|d)$/.test(token) || /^\d{1,3}(?:[.,]\d{3})+$/.test(token) || /^\d{4,}$/.test(token)) {
      return { price: v, malformed: false };
    }
    if (/^\d{3}$/.test(token)) {
      const next = tokens[i + 1] || "";
      if (!next || /^(tra|thu|dua|gui|nhan|ck|chuyen|khach|hen|giam|thanh)$/.test(next)) {
        return { price: v * 1000, malformed: false };
      }
    }
  }
  return { price: null, malformed: false };
}
/** Giá khách ghi trong lệnh bán: nhãn giá khách/giá bán/khách/giá
 * thắng, không nhãn thì số trần; tiền giá hậu tố hỏng chặn. */
function statedPriceIn(p: string): { price: number | null; malformed: boolean } {
  const labels = ["gia khach", "gia ban", "khach", "gia"];
  const labelled = moneyIn(p, labels);
  const bare = bareMoneyIn(p);
  return {
    price: labelled ?? bare.price,
    malformed: hasMalformedMoney(p, labels) || bare.malformed,
  };
}

function moneyAfter(text: string, labels: string[]): number | null {
  const p = plain(text);
  for (const label of labels) {
    const re = new RegExp(`(^|\\b)${label.replace(/ /g, "\\s+")}\\b\\s*[:\\-]?\\s*`, "g");
    for (const m of p.matchAll(re)) {
      const rest = p.slice(m.index + m[0].length);
      if (!labelMoneyGuard(label, rest)) continue;
      const mm = rest.match(new RegExp(`^${MONEY_RE.source}`, "i")) || rest.match(/^(\d{1,3})(?![a-z0-9])/);
      if (mm) {
        let v = parseMoneyToken(mm[1].replace(/\s/g, ""));
        // Shorthand nhân nghìn CHỈ số trần ngắn (khách 550 = 550.000);
        // số nhóm nghìn (1.500) và số có hậu tố/đ là số thật, không nhân.
        if (v != null && /^\d{1,3}$/.test(mm[1].trim())) v *= 1000;
        return v;
      }
      // Nhãn có số dính hậu tố lạ (60kxyz) là tiền hỏng: không đoán.
      if (/^-?\d/.test(rest)) return null;
    }
  }
  return null;
}

function splitSegments(text: string): string[] {
  const protectedText = String(text || "")
    .replace(/(\d),(\d)/g, "$1\uE000$2")
    .replace(/\+84/g, "\uE00184")
    .replace(/(\d)-(?=\d)/g, "$1\uE002")
    .replace(/(\d)\/(?=\d)/g, "$1\uE003")
    .replace(/\b([A-Z]{2,})-(?=[A-Z0-9]+\b)/g, "$1\uE002");
  return protectedText
    .split(/\n|;|,(?!\d{3}\b)|\s*\+\s*|\s+và\s+|\s*[-/·–—•|&]\s*/i)
    .map((x) => clean(x.replace(/\uE000/g, ",").replace(/\uE001/g, "+").replace(/\uE002/g, "-").replace(/\uE003/g, "/")))
    .filter(Boolean);
}

function labelledMoney(text: string, labels: string[]): number | null {
  for (const seg of splitSegments(text)) {
    if (/^cong sac\b/.test(plain(seg))) continue;
    const v = moneyAfter(seg, labels);
    if (v != null) return v;
  }
  return null;
}

function anyMoney(p: string): number | null {
  const m = p.replace(/\b0\d{9}\b/g, " ").replace(/\b\d{15}\b/g, " ")
    .match(/-?\d+\s*tr\d{1,6}(?![a-z0-9])|-?\d[\d.,]*\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|-?\d{1,3}(?:[.,]\d{3})+(?:\s*(?:trieu|tr|k|dong|d|vnd))?(?![a-z0-9])|-?\d{4,}\s*(?:dong|d|vnd)?(?![a-z0-9])/);
  return m ? parseMoneyToken(m[0].replace(/\s/g, "")) : null;
}

function qtyIn(p: string, rawForModel = ""): number {
  // xN chỉ là số lượng khi không thuộc model (Vivo X43 / Oppo Find X7
  // không dấu phẩy từng bị lấy qty 43/7): gỡ model whitelist + SKU khỏi
  // chuỗi trước khi tìm xN, xN thật đứng sau model vẫn nhận.
  let s = ` ${p} `;
  const model = detectModel(rawForModel || p);
  if (model) s = s.split(plain(model)).join(" ");
  s = s.replace(/\b[a-z]{1,5}(?:-[a-z0-9]+)+\b/g, " ");
  const m = s.match(/\b(?:so luong|sl)\s*[:\-]?\s*(\d+)\b/)
    || s.match(/(?:^|[\s,;(+])x\s*(\d+)\b/)
    || s.match(/[×*]\s*(\d+)\b/)
    || s.match(/\b(?:ban|nhap|them)\s+(\d{1,3})\b/)
    || s.match(/\b(\d{1,3})\s+(?:von|goc|gia ban|gia khach)\b/)
    || s.match(/\b(\d+)\s*(?:cai|chiec|bo)\b/);
  return m ? Math.max(1, Math.min(999, Number(m[1]))) : 1;
}

/** SKU chỉ được LƯU (bộ nhớ/ghi nhanh/ghi chú thu-chi/template) khi
 * khớp đúng SKU thật trong dataset; token hoa lạ (SECRET-1234) không
 * bao giờ thành SKU lưu trữ. Không có dataset = không tin SKU nào. */
export type RobotSkuDataset = Pick<StoreDataset, "products"> | null | undefined;
const skuKey = (v: string) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export function matchDatasetSku(text: string, dataset: RobotSkuDataset): string {
  if (!dataset?.products?.length) return "";
  const byKey = new Map(dataset.products.map((x) => [skuKey(x.sku), x.sku]));
  for (const cand of String(text || "").matchAll(/[A-Za-z0-9]+(?:[^A-Za-z0-9\s]+[A-Za-z0-9]+)*/g)) {
    const segments = cand[0].split(/[^A-Za-z0-9]+/).filter(Boolean);
    for (let i = 0; i < segments.length; i++) {
      for (let j = segments.length; j > i; j--) {
        const hit = byKey.get(skuKey(segments.slice(i, j).join("-")));
        if (hit) return hit;
      }
    }
  }
  return "";
}
function skuIn(text: string, dataset?: RobotSkuDataset): string {
  return matchDatasetSku(text, dataset);
}
/** SKU gõ tay cho form Kho khi nhập món MỚI (chưa có trong dataset):
 * chỉ điền form để anh xác nhận, không đi vào bộ nhớ/ghi nhanh. */
function rawSkuIn(text: string): string {
  const m = String(text || "").toUpperCase().match(/\b[A-Z]{1,5}(?:-[A-Z0-9]+)+\b/);
  return m ? m[0] : "";
}

// --- Model điện thoại WHITELIST hãng+model (checker cuối 28/12) ---
// Chỉ nhận hãng trong danh sách + token model thuộc từ vựng series/suffix
// và chứa số; text tự do sau "model:"/"máy:" không bao giờ thành model
// (trước đây "model: khách Nguyễn passcode abc123" lọt nguyên vào phiếu/
// bộ nhớ). Model lạ ngoài whitelist: Robot báo thiếu model, anh nhập tay
// trong form phiếu như luật live.
const MODEL_BRANDS: Record<string, string> = {
  samsung: "Samsung", xiaomi: "Xiaomi", redmi: "Redmi", oppo: "Oppo",
  vivo: "Vivo", realme: "Realme", huawei: "Huawei", honor: "Honor",
  oneplus: "OnePlus", nokia: "Nokia", tecno: "Tecno", infinix: "Infinix",
  asus: "Asus", sony: "Sony", google: "Google",
};
const MODEL_SERIES = new Set([
  "galaxy", "note", "find", "reno", "mate", "magic", "spark", "hot",
  "rog", "phone", "xperia", "pixel", "redmi", "poco", "narzo", "camon",
  "nova", "pura", "ace", "nord", "edge", "moto", "zenfone", "fold", "flip",
]);
const MODEL_SUFFIX = new Set([
  "pro", "max", "plus", "ultra", "mini", "fe", "lite", "note", "turbo",
  "prime", "neo", "se", "a", "s", "v", "x", "flip", "fold",
]);
const modelTokenTitle = (t: string) =>
  /^\d+$/.test(t) ? t
    : /^[a-z]\d+[a-z]?$/i.test(t) || /^\d+[a-z]$/i.test(t) ? t.toUpperCase()
    : t === "fe" ? "FE" : t === "rog" ? "ROG"
    : t[0].toUpperCase() + t.slice(1).toLowerCase();

// Mã máy Apple (Axxxx) của họ X/XS/XR/11: anh gõ mã máy trong ô
// Thiết bị ("A1920") Robot vẫn ra đúng model để khớp linh kiện kho.
const APPLE_MODEL_CODES: Record<string, string> = {
  a1865: "iPhone X", a1901: "iPhone X", a1902: "iPhone X",
  a1920: "iPhone XS", a2097: "iPhone XS", a2098: "iPhone XS", a2100: "iPhone XS",
  a1921: "iPhone XS Max", a2101: "iPhone XS Max", a2102: "iPhone XS Max", a2104: "iPhone XS Max",
  a1984: "iPhone XR", a2105: "iPhone XR", a2106: "iPhone XR", a2107: "iPhone XR", a2108: "iPhone XR",
  a2111: "iPhone 11", a2221: "iPhone 11", a2223: "iPhone 11",
  a2160: "iPhone 11 Pro", a2215: "iPhone 11 Pro", a2217: "iPhone 11 Pro",
  a2161: "iPhone 11 Pro Max", a2218: "iPhone 11 Pro Max", a2220: "iPhone 11 Pro Max",
};

export function detectModel(text: string): string {
  const p = plain(stripRobotInvisibles(text));
  const codeHit = p.match(/\b(a\d{4})\b/);
  if (codeHit && APPLE_MODEL_CODES[codeHit[1]]) return APPLE_MODEL_CODES[codeHit[1]];
  // Biến thể dính/tách: ipxs, ip xs, iphone x s, xsmax, 13prm, ip13prm.
  const xsVar = p.match(/\biphone\s+x\s+s\s*(max)?\b/)
    || p.match(/\b(?:iphone|ip)\s*(xs\s*max|xsm|xr|xs|x)\b/)
    || p.match(/\bip(xsmax|xsm|xr|xs|x)\b/);
  if (xsVar) {
    const v = xsVar[1] === "max" ? "xs max"
      : xsVar[1] ? xsVar[1].replace(/\s+/g, " ") : "xs";
    return `iPhone ${v.replace("xsm", "xs max").replace("xsmax", "xs max").toUpperCase().replace("XS MAX", "XS Max")}`;
  }
  const prm = p.match(/\b(?:iphone|ip)\s*(1[0-9])\s*(?:prm|pm)\b/) || p.match(/\b(1[0-9])\s*prm\b/);
  if (prm) return `iPhone ${prm[1]} Pro Max`;
  let m = p.match(/\biphone\s*(1[0-9]|[5-9])[\s-]*(pro[-\s]*max|promax|pro|plus|mini|pm|\+)?(?![a-z0-9])/);
  if (m) return `iPhone ${m[1]}${m[2] ? ` ${/pm|promax|pro.max/.test(m[2]) ? "Pro Max" : m[2] === "+" ? "Plus" : titleName(m[2])}` : ""}`;
  m = p.match(/\bip\s*(1[0-9]|[5-9])[\s-]*(pro\s*max|promax|pro|plus|mini|pm|\+)?(?![a-z0-9])/);
  if (m) return `iPhone ${m[1]}${m[2] ? ` ${/pm|promax|pro.max/.test(m[2]) ? "Pro Max" : m[2] === "+" ? "Plus" : titleName(m[2])}` : ""}`;
  if (!Object.keys(MODEL_BRANDS).some((b) => new RegExp(`\\b${b}\\b`).test(p))) {
    // Bắt buộc hậu tố (Plus/Pro/Max/Mini/+) hoặc zin/chuẩn: "pin 12 34"
    // là passcode cặp, tuyệt đối không thành iPhone 12.
    m = p.match(/\bpin\s*(1[0-9]|[5-9])[\s-]*(pro\s*max|promax|pro|plus|mini|\+)(?![a-z0-9])/)
      || p.match(/\bpin\s*(1[0-9]|[5-9])\s+(?:zin|chuan|dung luong|mah)\b/);
    if (m) return `iPhone ${m[1]}${m[2] ? ` ${/promax|pro.max/.test(m[2]) ? "Pro Max" : m[2] === "+" ? "Plus" : titleName(m[2])}` : ""}`;
  }
  m = p.match(/\biphone\s+(xs\s*max|xsm|xr|xs)\b/) || p.match(/\b(xs\s*max|xsm|xr|xs)\b/);
  if (m) return `iPhone ${m[1].replace(/\s+/g, "").toUpperCase().replace("XSMAX", "XS Max")}`;
  m = p.match(/\b(?:google\s+pixel|pixel)\s+(\d+(?:\s*(?:pro|xl|a))?)\b/);
  if (m) return `Google Pixel ${titleName(m[1])}`;
  m = p.match(/\bsamsung\s+(?:galaxy\s+)?z\s+(fold|flip)\s+(\d)\b/);
  if (m) return `Samsung Galaxy Z ${titleName(m[1])} ${m[2]}`;
  m = p.match(/\bsamsung\s+(?:galaxy\s+)?([a-z]\d{1,3})(?:\s+(ultra|plus|fe))?\b/)
    || p.match(/\bgalaxy\s+([a-z]\d{1,3})(?:\s+(ultra|plus|fe))?\b/);
  if (m) return `Samsung Galaxy ${m[1].toUpperCase()}${m[2] ? ` ${m[2] === "fe" ? "FE" : titleName(m[2])}` : ""}`;
  // Hãng còn lại: token model đầu phải chứa số (X43, V30, 13) hoặc là
  // series whitelist đứng trước token chứa số (Find X7, Mate 50, Spark
  // 20); token sau chỉ nhận suffix whitelist / số ngắn. Gặp chữ tự do
  // (khách, Nguyễn, passcode...) là dừng/chặn, không nuốt vào model.
  const brandRe = new RegExp(`\\b(${Object.keys(MODEL_BRANDS).join("|")})\\s+([a-z0-9]+(?:\\s+[a-z0-9]+){0,3})`, "g");
  const hits: RegExpMatchArray[] = [];
  for (let i = 0; i < p.length; i++) {
    brandRe.lastIndex = i;
    const hit = brandRe.exec(p);
    if (!hit) break;
    hits.push(hit);
    i = hit.index;
  }
  for (const hit of hits) {
    const brand = MODEL_BRANDS[hit[1]];
    const tokens = hit[2].split(/\s+/);
    const first = tokens[0];
    const firstHasDigit = /\d/.test(first) && /^[a-z]{0,3}\d{1,3}[a-z]?$/.test(first);
    const firstSeries = MODEL_SERIES.has(first) && tokens.length > 1 && /\d/.test(tokens[1]);
    if (!firstHasDigit && !firstSeries) continue;
    const taken = [first];
    for (const t of tokens.slice(1)) {
      if (taken.length >= 4) break;
      if (/\d/.test(t) && taken.some((x) => /\d/.test(x))) break;
      if (MODEL_SUFFIX.has(t) || MODEL_SERIES.has(t) || /^[a-z]?\d{1,3}[a-z]?$/.test(t)) taken.push(t);
      else break;
    }
    if (!taken.some((t) => /\d/.test(t))) continue;
    // Dung lượng (128/256/512) đứng cuối không phải một phần model.
    while (taken.length > 1 && ["128", "256", "512", "1024"].includes(taken[taken.length - 1])) taken.pop();
    return `${brand} ${taken.map(modelTokenTitle).join(" ")}`;
  }
  return "";
}

const CUSTOMER_BUSINESS_WORDS = new Set((
  "ban mua no tra truoc sau hen lay giao nhan thay sua ep kiem tra gia goc von khach tien coc giam cong bh bao hanh thanh toan du het toan bo dua gui chuyen khoan ck chua khong ko mat sap " +
  "pin man loa mic camera ron vo kinh lung chan sac passcode mat khau sdt imei model may dien thoai iphone samsung xiaomi redmi oppo vivo realme huawei honor oneplus nokia tecno infinix asus sony google pixel galaxy " +
  "quen le vang lai moi cu than can muon se da dang hom nay mai so luong sl ma sku nhap kho hang phu kien cuong luc sim dich vu ve sinh thu chi ghi tong con lai dat chot ok test mau tinh trang loi ghi chu di kem cho anh chi em co chu bac hang"
).split(" "));
function cleanCustomerName(raw: string): string {
  let tokens = clean(raw).split(/\s+/).filter((w) => /^[\p{L}]+$/u.test(w));
  if (tokens.length > 1 && /^(anh|chi|em|co|chu|bac)$/.test(plain(tokens[0]))) tokens = tokens.slice(1);
  const kept: string[] = [];
  for (const w of tokens) {
    const key = plain(w);
    // Tên thật Nhân/Trà (đúng chính tả tên) không bị động từ nhận/trả nuốt.
    if (/^(Nhân|Nhan|Trà)$/.test(w)) { kept.push(w); if (kept.length >= 4) break; continue; }
    if (CUSTOMER_BUSINESS_WORDS.has(key)) break;
    kept.push(w);
    if (kept.length >= 4) break;
  }
  if (!kept.length) return "";
  return titleName(kept.join(" "));
}
function isRealCustomerName(name: string): boolean {
  if (!name) return false;
  const stripped = name.replace(/^(anh|chị|em|cô|chú|bác)\s+/i, "");
  return cleanCustomerName(stripped) === titleName(stripped);
}
function isValidCustomerPhone(phone: string): boolean {
  return /^0(?:2\d|3|5|7|8|9)\d{8}$/.test(phone);
}
function customerIn(text: string): { name: string; phone: string } {
  const phoneMatch = text.match(/(?:\+84|0)(?:\s*[-.]?\s*\d){9}\b/);
  const rawPhone = phoneMatch ? phoneMatch[0].replace(/[\s.-]/g, "").replace(/^\+84/, "0") : "";
  const phone = isValidCustomerPhone(rawPhone) ? rawPhone : "";
  let name = "";
  const labelled = text.match(/(?:khách hàng|khach hang|khách|khach|tên|ten)\s*[:\-]?\s+([^,;\n0-9+]+)/i);
  if (labelled) name = cleanCustomerName(labelled[1]);
  if (!name) {
    const honor = text.match(/\b(?:anh|a|chị|chi|em|cô|co|chú|chu|bác|bac|cho)\s+([A-ZÀ-Ỹ][\wÀ-ỹ]+(?:\s+[A-ZÀ-Ỹ][\wÀ-ỹ]+){0,3})/);
    if (honor) {
      const cleaned = cleanCustomerName(honor[1]);
      if (cleaned) name = (/^(anh|a)\b/i.test(honor[0]) ? "anh " : "") + cleaned;
    }
  }
  return { name, phone };
}

function imeiIn(text: string): string {
  const m = text.replace(/[\s.-]/g, "").match(/(?<!\d)\d{15}(?!\d)/);
  return m ? m[0] : "";
}

function dueDateIn(text: string): string | null {
  const p = plain(text);
  const iso = p.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const m = p.match(/(?:hen|tra may|ngay tra|den ngay)?\s*(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (!m || !/hen|tra/.test(p)) return null;
  const year = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : todayYmd().slice(0, 4);
  return `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

// --- Tra kho thật ---
const productText = (p: Product) => plain(`${p.name} ${p.sku} ${p.model} ${p.brand}`);
/** Khóa so model: "Samsung Galaxy S23 Ultra" ≡ "Samsung S23 Ultra". */
const modelKey = (s: string) => plain(s).replace(/\bgalaxy\b/g, " ").replace(/\s+/g, " ").trim();
const productTextKey = (p: Product) => modelKey(productText(p));

function findBySku(dataset: StoreDataset, sku: string): Product | null {
  if (!sku) return null;
  return dataset.products.find((p) => skuKey(p.sku) === skuKey(sku)) ?? null;
}

function searchProducts(dataset: StoreDataset, words: string[], kinds?: ProductKind[]): Product[] {
  const pool = dataset.products.filter((p) => !kinds || kinds.includes(p.kind));
  const scored = pool.map((p) => {
    const t = productText(p);
    let score = 0;
    for (const w of words) if (w && t.includes(w)) score += w.length;
    return { p, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  return scored.map((x) => x.p);
}

const PART_TYPES: Array<{ re: RegExp; name: string; keywords: string[]; pin?: boolean }> = [
  { re: /\bpin\b/, name: "Pin", keywords: ["pin"], pin: true },
  { re: /\b(man hinh|mh|man)\b/, name: "Màn hình", keywords: ["man hinh", "man"] },
  { re: /\b(face id|faceid)\b/, name: "Face ID", keywords: ["face id", "faceid"] },
  { re: /\bcamera (truoc|selfie)\b/, name: "Camera trước", keywords: ["camera truoc", "camera selfie"] },
  { re: /\bcamera sau\b/, name: "Camera sau", keywords: ["camera sau"] },
  { re: /\bcamera\b/, name: "Camera", keywords: ["camera"] },
  { re: /\bloa trong\b/, name: "Loa trong", keywords: ["loa trong"] },
  { re: /\bloa ngoai\b/, name: "Loa ngoài", keywords: ["loa ngoai"] },
  { re: /\bloa\b/, name: "Loa", keywords: ["loa"] },
  { re: /\bmic\b/, name: "Mic", keywords: ["mic"] },
  { re: /\b(chan sac|cum sac|cong sac|duoi sac)\b/, name: "Chân sạc", keywords: ["chan sac", "cum sac", "cong sac", "duoi sac"] },
  { re: /\bron\b/, name: "Ron khung viền", keywords: ["ron"] },
  { re: /\b(kinh lung|nap lung|lung)\b/, name: "Kính lưng", keywords: ["kinh lung", "nap lung", "lung"] },
  { re: /\b(vo may|vo)\b/, name: "Vỏ máy", keywords: ["vo"] },
  { re: /\brung\b/, name: "Rung", keywords: ["rung"] },
  { re: /\b(nut nguon|phim nguon)\b/, name: "Nút nguồn", keywords: ["nut nguon", "phim nguon"] },
  { re: /\b(nut am luong|phim am luong)\b/, name: "Nút âm lượng", keywords: ["nut am luong", "phim am luong"] },
  { re: /\bkhay sim\b/, name: "Khay SIM", keywords: ["khay sim"] },
  { re: /\b(wifi|wi fi|ang ten|anten)\b/, name: "Wifi/Ăng ten", keywords: ["wifi", "wi fi", "ang ten", "anten"] },
  { re: /\bcam bien\b/, name: "Cảm biến", keywords: ["cam bien"] },
  { re: /\b(main|bo mach|ic nguon|ic sac)\b/, name: "Main/IC", keywords: ["main", "bo mach", "ic nguon", "ic sac"] },
  { re: /\b(cap man|cap man hinh)\b/, name: "Cáp màn hình", keywords: ["cap man"] },
  { re: /\b(cap nguon|cap sac trong)\b/, name: "Cáp nguồn", keywords: ["cap nguon", "cap sac trong"] },
];

const FAULTS: Array<[string, string]> = [
  ["pin phong", "Pin phồng"], ["pin chai", "Pin chai"], ["pin yeu", "Pin yếu"], ["pin tut nhanh", "Pin tụt nhanh"],
  ["khong sac", "Không sạc"], ["sac khong vao", "Sạc không vào"], ["vo man", "Vỡ màn hình"],
  ["liet cam ung", "Liệt cảm ứng"], ["man hinh den", "Màn hình đen"], ["mat nguon", "Mất nguồn"],
  ["loa re", "Loa rè"], ["mat face id", "Mất Face ID"], ["camera mo", "Camera mờ"],
  ["camera hong", "Camera hỏng"], ["nut kinh", "Nứt kính"], ["treo logo", "Treo logo"],
  ["hao pin", "Hao pin"], ["nong may", "Nóng máy"], ["mat song", "Mất sóng"], ["khong len nguon", "Không lên nguồn"],
];
const CONDITIONS: Array<[string, string]> = [
  ["tray nhe", "Trầy nhẹ"], ["tray nhieu", "Trầy nhiều"], ["nut kinh lung", "Nứt kính lưng"],
  ["con face id", "Còn Face ID"], ["may zin", "Máy zin"], ["da thay man", "Đã thay màn"],
  ["da sua", "Đã sửa trước"], ["vo goc", "Vỡ góc"], ["cong vien", "Cong viền"],
];

// --- Khớp model kho mọi biến thể (ca pin iPhone 8 Plus 28/12 tối) ---
// Kho thật đặt tên/mã lệch chuẩn: "Pin 8 Plus zin" model trống,
// "Pin Pro Max iPhone 12" đảo chữ, SKU PIN-IP8P/PIN-12PROMAX,
// "Màn hình 8+", "Pin A54 Samsung". Chuẩn hóa mọi biến thể
// (8 Plus/8plus/8+/Plus, dấu/không dấu, thứ tự chữ, SKU tắt) về
// khóa model rồi so chính xác: 8 ≠ 8 Plus, 13 ≠ 13 Pro ≠ 13 Pro Max.
function normalizeVariantText(text: string): string {
  let t = plain(text).replace(/\+/g, " plus ");
  const code = t.match(/\b(a\d{4})\b/);
  if (code && APPLE_MODEL_CODES[code[1]]) t = `${t} ${plain(APPLE_MODEL_CODES[code[1]])}`;
  t = t.replace(/\bip(xsmax|xsm|xr|xs|x)\b/g, "iphone $1")
    .replace(/\biphone\s+x\s+s\s+max\b/g, "iphone xs max")
    .replace(/\biphone\s+x\s+s\b/g, "iphone xs")
    .replace(/\bxsmax\b/g, "xs max").replace(/\bxsm\b/g, "xs max");
  t = t.replace(/(\d)(?:prm|pm)\b/g, "$1 pro max").replace(/\bprm\b/g, "pro max");
  t = t.replace(/(\d)promax\b/g, "$1 pro max").replace(/\bpromax\b/g, "pro max");
  t = t.replace(/(\d)(plus|pro|max|mini)\b/g, "$1 $2");
  t = t.replace(/\biphone(\d)/g, "iphone $1").replace(/\bip(\d)/g, "iphone $1")
    .replace(/\bip\s+(?=\d|xs|xr|x\b)/g, "iphone ");
  return t.replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function iphoneVariantKeys(text: string): string[] {
  const keys = new Set<string>();
  // Sản phẩm dùng chung nhiều model "Pin iPhone 8/8 Plus": tách từng vế.
  for (const segment of String(text || "").split(/[/,;]|\s+-\s+/)) {
    const t = normalizeVariantText(segment);
    const tokens = t.split(" ").filter(Boolean);
    const suffixOf = (gen: string, skuSuffix: string): string => {
      if (skuSuffix === "pm") return " pro max";
      if (skuSuffix === "p") return Number(gen) <= 8 ? " plus" : " pro";
      if (tokens.includes("plus")) return " plus";
      if (tokens.includes("pro") && tokens.includes("max")) return " pro max";
      if (tokens.includes("pro")) return " pro";
      if (tokens.includes("mini")) return " mini";
      return "";
    };
    const withBrand = t.match(/\biphone\s*(1[0-9]|[5-9])(pm|p)?\b/);
    if (withBrand) {
      keys.add(`iphone ${withBrand[1]}${suffixOf(withBrand[1], withBrand[2] || "")}`);
      continue;
    }
    const xs = t.match(/\biphone\s*(xs\s*max|xsm|xr|xs|x)\b/)
      || t.match(/\b(xs\s*max|xsm|xr|xs)\b/);
    if (xs) {
      keys.add(`iphone ${xs[1].replace(/\s+/g, " ").replace("xsm", "xs max")}`);
      continue;
    }
    // Tên trần không hãng "Pin 8 Plus" / "Pin 13 Pro Max": chỉ nhận khi
    // không có hãng khác, tránh nuốt model Samsung/Xiaomi.
    if (!Object.keys(MODEL_BRANDS).some((b) => tokens.includes(b))) {
      const bare = t.match(/\b(1[0-9]|[5-9])\s+(plus|pro max|pro|mini)\b/)
        || t.match(/\bpin\s+(1[0-9]|[5-9])\b/);
      if (bare) keys.add(`iphone ${bare[1]}${suffixOf(bare[1], "")}`);
    }
  }
  return [...keys];
}

function modelVariantKeys(text: string): string[] {
  const iphone = iphoneVariantKeys(text);
  if (iphone.length) return iphone;
  const model = detectModel(text);
  return model ? [modelKey(model)] : [];
}

const VARIANT_SUFFIX_TOKENS = ["plus", "pro", "max", "mini", "ultra", "fe"];
function productMatchesModel(product: Product, model: string): boolean {
  if (!model) return false;
  const wanted = modelVariantKeys(model);
  if (!wanted.length) return false;
  for (const source of [product.model, product.name, product.sku, `${product.brand} ${product.model}`]) {
    if (!source) continue;
    const keys = modelVariantKeys(source);
    if (keys.some((k) => wanted.includes(k))) return true;
  }
  // Hãng khác đảo thứ tự chữ ("Pin A54 Samsung" ↔ Samsung Galaxy A54):
  // token model phải nằm đủ trong tên/model/hãng món kho và món kho
  // không thừa hậu tố phân biệt (Pro/Plus/Ultra...) ngoài model.
  const modelTokens = normalizeVariantText(model).split(" ").filter((x) => x && x !== "galaxy");
  const productTokens = new Set(
    normalizeVariantText(`${product.name} ${product.model} ${product.brand}`).split(" ").filter(Boolean),
  );
  if (!modelTokens.length || !modelTokens.every((x) => productTokens.has(x))) return false;
  return !VARIANT_SUFFIX_TOKENS.some((x) => productTokens.has(x) && !modelTokens.includes(x));
}

function exactWarehouseParts(
  dataset: StoreDataset,
  type: (typeof PART_TYPES)[number],
  model: string,
): Product[] {
  const pool = dataset.products.filter(
    (p) => (p.kind === "pin" || p.kind === "linh_kien") && p.qty > 0 && p.status !== "da_ban",
  );
  const candidates = pool.filter((p) => {
    const t = productText(p);
    if (type.pin && p.kind !== "pin" && !/\bpin\b/.test(t)) return false;
    return type.keywords.some((k) => t.includes(k));
  });
  return candidates.filter((p) => productMatchesModel(p, model));
}

function matchWarehousePart(dataset: StoreDataset, type: (typeof PART_TYPES)[number], model: string): Product | null {
  const exact = exactWarehouseParts(dataset, type, model);
  if (exact.length) return exact[0];
  if (type.pin) return null;
  // Linh kiện generic thật (không ghi model nào) mới dùng chung;
  // món ghi model khác tuyệt đối không lấy thay.
  const pool = dataset.products.filter(
    (p) => (p.kind === "pin" || p.kind === "linh_kien") && p.qty > 0 && p.status !== "da_ban",
  );
  const generic = pool.find((p) => {
    const t = productText(p);
    return type.keywords.some((k) => t.includes(k))
      && !plain(p.model) && modelVariantKeys(p.name).length === 0;
  });
  return generic ?? null;
}

/** Mã kho gõ tay chỉ tính là SKU khi giống mã (không khoảng trắng,
 * chữ/số/gạch). Gõ chữ mô tả vào ô Mã kho ("linh kiện pin" — ca ảnh
 * Pin iPhone XS BẢN1956) không phải mã: Robot dùng nó làm gợi ý tên
 * linh kiện rồi khớp theo tên/thiết bị, không kẹt Chờ khớp oan. */
export function isRobotSkuLike(raw: string): boolean {
  const t = String(raw || "").trim();
  return /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/.test(t) && /[A-Za-z]/.test(t) && t.length >= 3;
}

export interface RobotTemplateResolution {
  product: Product;
  /** Số món kho cùng khớp ( >1 = anh kiểm lại mã/giá). */
  count: number;
  model: string;
  /** Trạng thái tự nhận diện: Còn hàng · tồn N / Hết hàng / chưa giá. */
  statusText: string;
  inStock: boolean;
}

/** Khớp linh kiện mẫu phiếu với kho thật — MỘT implementation dùng
 * chung cho parser (lúc Thực hiện) và tab Phiếu tiếp nhận (tự điền
 * Mã kho/Giá gốc/Giá khách/Trạng thái ngay khi gõ). Nhận mọi biến
 * thể: SKU gõ ở ô Mã kho hay ô Tên, tên đúng kho, tên chung
 * "linh kiện pin" + thiết bị/mã máy, yêu cầu thay, model trong tên.
 * Nguồn Ngoài kho rõ ràng thì không khớp. Mã giống SKU mà sai thì
 * giữ Chờ khớp (không tự sửa mã anh ghi); chữ mô tả trong ô Mã kho
 * thì khớp theo tên/thiết bị. Hết tồn vẫn trả món kèm trạng thái
 * Hết hàng để hiện rõ, parser không gắn vào phiếu. */
export function resolveRobotTicketTemplatePart(
  dataset: StoreDataset,
  input: { device?: string; name?: string; request?: string; source?: string; sku?: string },
): RobotTemplateResolution | null {
  if (plain(input.source || "") === "ngoai kho") return null;
  const pool = dataset.products.filter((x) => x.kind === "pin" || x.kind === "linh_kien");
  const skuRaw = clean(input.sku || "");
  const nameRaw = clean(input.name || "");
  const requestRaw = clean(input.request || "");
  const deviceRaw = clean(input.device || "");
  const model = detectModel(deviceRaw) || detectModel(nameRaw)
    || detectModel(requestRaw) || detectModel(skuRaw) || deviceRaw;
  const finish = (product: Product, count: number): RobotTemplateResolution => {
    const inStock = product.qty > 0 && product.status !== "da_ban";
    const statusText = !inStock
      ? `Hết hàng · tồn ${Math.max(0, product.qty)}`
      : product.kind === "pin" && product.price <= 0
        ? `Còn hàng · tồn ${product.qty} · chưa có giá bán`
        : `Còn hàng · tồn ${product.qty}`;
    return { product, count, model, statusText, inStock };
  };
  // 1) SKU thật gõ ở ô Mã kho hoặc ô Tên.
  const skuCandidate = isRobotSkuLike(skuRaw) ? skuRaw
    : isRobotSkuLike(nameRaw) ? nameRaw : "";
  if (skuCandidate) {
    const bySku = pool.find((x) => skuKey(x.sku) === skuKey(skuCandidate));
    if (bySku) return finish(bySku, 1);
    if (skuCandidate === skuRaw && skuRaw) return null; // mã sai: chờ khớp, không tự sửa
  }
  const inStockPool = pool.filter((x) => x.qty > 0 && x.status !== "da_ban");
  // 2) Tên đúng món kho (chuẩn hóa biến thể: dấu/thứ tự/dính chữ).
  const nameKey = normalizeVariantText(nameRaw);
  if (nameKey) {
    const byName = inStockPool.filter((x) => normalizeVariantText(x.name) === nameKey);
    if (byName.length) return finish(byName[0], byName.length);
  }
  // 3) Loại linh kiện (tên/yêu cầu/chữ mô tả ở ô Mã kho) + model
  // thiết bị/mã máy/tên. Tên chung "linh kiện pin" vẫn ra pin đúng model.
  const hint = plain(`${nameRaw} ${requestRaw} ${isRobotSkuLike(skuRaw) ? "" : skuRaw}`);
  const type = PART_TYPES.find((t) => t.re.test(hint));
  if (type && model) {
    const exact = exactWarehouseParts(dataset, type, model);
    if (exact.length) {
      // Ưu tiên món có giá bán + tên/model khớp chữ anh gõ nhất.
      const qualifiers = ["truoc", "sau", "trong", "ngoai", "selfie"];
      const score = (x: Product) => {
        const t = normalizeVariantText(x.name);
        let v = Number(x.price > 0) * 4;
        if (nameKey && t.includes(nameKey)) v += 2;
        // "camera" chung không lấy "camera trước"; "loa" không lấy loa trong.
        for (const q of qualifiers) if (t.split(" ").includes(q) && !hint.split(" ").includes(q)) v -= 3;
        return v;
      };
      const ranked = [...exact].sort((a, b) => score(b) - score(a));
      return finish(ranked[0], exact.length);
    }
    // Khớp model nhưng hết tồn: trả để hiện Hết hàng + mã/giá rõ.
    const outPool = pool.filter((x) => !(x.qty > 0 && x.status !== "da_ban"));
    const out = outPool.filter((x) => {
      const t = productText(x);
      if (type.pin && x.kind !== "pin" && !/\bpin\b/.test(t)) return false;
      return type.keywords.some((k) => t.includes(k)) && productMatchesModel(x, model);
    });
    if (out.length) return finish(out[0], out.length);
  }
  // 4) Tên chứa đủ token món kho (gõ tắt/thiếu hãng) + đúng model.
  if (nameKey && model) {
    const nameTokens = nameKey.split(" ").filter((x) => x.length > 1);
    const byTokens = inStockPool.filter((x) => {
      const t = new Set(normalizeVariantText(`${x.name} ${x.model} ${x.sku}`).split(" "));
      return nameTokens.length >= 2 && nameTokens.every((tok) => t.has(tok))
        && productMatchesModel(x, model);
    });
    if (byTokens.length) return finish(byTokens[0], byTokens.length);
  }
  return null;
}

function matchTemplateWarehousePart(
  dataset: StoreDataset,
  filledName: string,
  deviceModel: string,
): { product: Product; count: number } | null {
  const r = resolveRobotTicketTemplatePart(dataset, { device: deviceModel, name: filledName });
  return r && r.inStock ? { product: r.product, count: r.count } : null;
}

function parseTicketDraft(text: string, ctx: RobotContext): { draft: RobotTicketDraft; total: number; remaining: number; warnings: string[] } {
  const p = plain(text);
  const warnings: string[] = [];
  const { name: customerName, phone: customerPhone } = customerIn(text);
  const model = detectModel(text);
  const imei = imeiIn(text);
  const color = clean((text.match(/(?:màu|mau)\s*[:\-]?\s*([A-Za-zÀ-ỹ]+(?:\s+[A-Za-zÀ-ỹ]+){0,2}?)(?=\s+(?:thay|sửa|sua|trầy|tray|pin|màn|man|loa|mic|camera|gốc|goc|khách|khach)\b|[,;]|$)/i) || [])[1] || "");
  const passcode = (text.match(/(?:passcode|mật khẩu|mat khau)\s*[:\-]?\s*(\S+)/i) || [])[1] || "";
  const accRaw = (text.match(/(?:phụ kiện đi kèm|phu kien di kem)\s*[:\-]?\s*([^,;]+?)(?=\s+(?:passcode|mật khẩu|mat khau)\b|[,;]|$)/i) || [])[1] || "";
  const accessories = accRaw ? accRaw.split(/\s*\+\s*|\s+và\s+/i).map(clean).filter(Boolean) : [];
  const noteMatch = text.match(/(?:ghi chú|ghi chu|lưu ý|luu y)\s*[:\-]?\s*([^,;\n]+)/i);
  const faultLabel = text.match(/(?:lỗi|loi)\s*[:\-]\s*([^,;\n]+)/i);
  const faults = FAULTS.filter(([k]) => p.includes(k)).map(([, v]) => v);
  const conditions = CONDITIONS.filter(([k]) => p.includes(k)).map(([, v]) => v);
  const conditionLabel = text.match(/(?:tình trạng máy|tình trạng|ngoại hình)\s*[:\-]\s*([^,;\n]+)/i);

  const laborFee = labelledMoney(text, ["tien cong", "cong sua", "cong thay", "cong"]) ?? 0;
  let discount = labelledMoney(text, ["giam gia", "giam"]) ?? 0;
  const discountPercentM = p.match(/\bgiam(?:\s+gia)?\s*(\d+(?:[.,]\d+)?)\s*%/);
  const paidBefore = paidMoneyIn(p) ?? 0;

  let warrantyMonths = 0;
  let warrantyTest7 = false;
  if (/\b(khong bh|khong bao hanh|ko bh|ko bao hanh)\b/.test(p)) warrantyMonths = 0;
  else {
    const wm = p.match(/(?:bh|bao hanh)(?:\s+\w+){0,3}?\s*(\d+)\s*(thang|nam)/);
    if (wm) warrantyMonths = wm[2] === "nam" ? Number(wm[1]) * 12 : Number(wm[1]);
  }
  const tm = p.match(/bao test\s*(\d+)\s*(ngay|thang)/);
  if (tm) {
    if (Number(tm[1]) === 7 && tm[2] === "ngay") warrantyTest7 = true;
    else warnings.push(`Bao test ${tm[1]} ${tm[2] === "ngay" ? "ngày" : "tháng"}: form phiếu chỉ có Bao test 7 ngày — anh kiểm/chọn lại trong form.`);
  }

  const parts: RobotPart[] = [];
  for (const seg of splitSegments(text)) {
    const sp = plain(seg);
    if (/^(ghi chu|luu y|bh|bao hanh|bao test|khong bh|khong bao hanh)\b/.test(sp)) continue;
    const type = PART_TYPES.find((t) => t.re.test(sp) && /\b(thay|lap|sua|ep|dan)\b/.test(sp) || (t.re.test(sp) && /\b(goc|von|khach|gia|ngoai kho)\b/.test(sp)));
    if (!type) continue;
    // Segment chỉ nói lỗi (pin phồng/vỡ màn) không phải dòng linh kiện.
    if (FAULTS.some(([k]) => sp.includes(k)) && !/\b(thay|lap|ep|sua)\b/.test(sp)) continue;
    const explicitOutside = /\b(ngoai kho|linh kien ngoai|mua ngoai)\b/.test(sp) || /\b(ngoai kho|linh kien ngoai|mua ngoai)\b/.test(p);
    const segCost = moneyAfter(seg, ["gia goc", "goc", "von"]);
    const segNoCost = seg.replace(/(?:giá gốc|gia goc|gốc|goc|vốn|von)\s*[:\-]?\s*\S+/i, " ");
    let segSale = moneyAfter(segNoCost, ["gia khach", "gia ban", "khach", "gia"]);
    if (segSale == null) {
      const monies = [...stripMoneyClauses(stripPayLaterMoney(plain(segNoCost))).matchAll(new RegExp(MONEY_RE.source, "gi"))]
        .map((x) => parseMoneyToken(x[1])).filter((v): v is number => v != null && v !== segCost);
      if (monies.length && !/\b(giam|tra truoc|da thu|dat coc|cong)\b/.test(sp)) segSale = monies[monies.length - 1];
    }
    const qtyMatch = sp.replace(plain(model), " ").match(/\b(?:thay|lap|sua)\s+(\d+)\s+\w+/);
    const qty = qtyMatch ? Math.max(1, Math.min(99, Number(qtyMatch[1]))) : Math.min(99, qtyIn(sp, seg));
    const matched = explicitOutside ? null : matchWarehousePart(ctx.dataset, type, model);
    const partName = matched ? matched.name : `${type.name}${model ? ` ${model}` : ""}`;
    if (parts.some((x) => x.name === partName)) continue;
    if (matched) {
      // Luật pin: Giá khách pin lấy từ kho, không dùng giá ghi tay.
      const sale = type.pin ? matched.price : (segSale ?? matched.price);
      if (type.pin && segSale != null && segSale !== matched.price) {
        warnings.push(`${matched.name}: pin lấy giá khách từ kho ${formatVnd(matched.price)}, không dùng giá ghi ${formatVnd(segSale)}.`);
      }
      if (type.pin && matched.price <= 0) warnings.push(`${matched.name}: pin chưa có giá bán trong kho — không thêm vào phiếu được, nhập giá bán pin ở Kho trước.`);
      parts.push({
        name: matched.name, where: "trong kho", productId: matched.id, sku: matched.sku, qty,
        cost: segCost ?? matched.cost, sale, stock: matched.qty,
      });
      if (qty > matched.qty) warnings.push(`${matched.name}: cần ${qty} nhưng kho còn ${matched.qty}.`);
    } else if (explicitOutside) {
      parts.push({ name: partName, where: "ngoài kho", productId: null, sku: "", qty, cost: segCost, sale: segSale, stock: null });
    } else {
      // Không khớp mã + không nói ngoài kho = Chờ khớp mã kho, tuyệt đối
      // không tự suy thành Ngoài kho (prompt Manus mục 4).
      parts.push({ name: partName, where: "chờ khớp mã kho", productId: null, sku: "", qty, cost: segCost, sale: segSale, stock: null });
      warnings.push(`${partName}: Chờ khớp mã kho — chọn lại mã trong kho hoặc chủ động xác nhận ngoài kho; chưa xuất kho/ghi tiền.`);
    }
  }

  const fault = faultLabel ? clean(faultLabel[1])
    : [...new Set(faults)].join(", ") || (parts.length ? `Yêu cầu thay ${parts.map((x) => x.name.toLowerCase()).join(", ")}` : "");
  const condition = conditionLabel ? clean(conditionLabel[1]) : [...new Set(conditions)].join(", ");
  const subtotal = parts.reduce((s, x) => s + (x.sale ?? 0) * x.qty, 0) + laborFee;
  if (discountPercentM) discount = Math.round(subtotal * parseFloat(discountPercentM[1].replace(",", ".")) / 100);
  discount = Math.max(0, Math.min(discount, subtotal));
  const total = Math.max(0, subtotal - discount);
  const remaining = Math.max(0, total - paidBefore);

  if (!model) warnings.push("Thiếu model — giữ bản nháp, không tạo phiếu hoàn chỉnh.");
  if (!fault) warnings.push("Thiếu lỗi/yêu cầu sửa — giữ bản nháp.");
  if (!parts.length && laborFee <= 0) warnings.push("Chưa nhận diện linh kiện/hạng mục sửa.");
  for (const part of parts) {
    if (part.sale == null || part.sale <= 0) warnings.push(`${part.name}: chưa có giá khách, Robot không tự bịa — anh nhập giá ở dòng này.`);
  }
  const imeiLabel = p.match(/imei\s*[:\-]?\s*(\d+)/);
  if (imeiLabel && imeiLabel[1].length !== 15) warnings.push("IMEI không đủ 15 số — anh kiểm lại.");
  if (paidBefore > total && total > 0) warnings.push("Trả trước lớn hơn tổng dự kiến — Robot chặn xác nhận, anh kiểm lại.");
  if (hasMalformedPaidMoney(p)) warnings.push("Số tiền trả trước ghi sai hậu tố (vd đưa 200k5) — Robot chặn, anh ghi lại số tiền.");
  if (hasPaidBeforeWithoutAmount(p)) warnings.push("Thiếu số tiền trả trước — anh ghi rõ số tiền khách đưa/ck trước.");
  if (paidBefore > 0) warnings.push(`Trả trước ${formatVnd(paidBefore)}: Robot chưa ghi thu — lưu phiếu xong anh thu trả trước ở phiếu/giỏ theo luật live.`);

  return {
    draft: {
      customerName, customerPhone, model, imei, color, passcode, condition, fault, accessories,
      note: noteMatch ? clean(noteMatch[1]) : "", parts, laborFee, discount, paidBefore,
      warrantyMonths, warrantyTest7, expectedReturnDate: dueDateIn(text), robotSourceText: text,
    },
    total, remaining, warnings: [...new Set(warnings)],
  };
}


// --- Mẫu phiếu tiếp nhận (tab Phiếu tiếp nhận riêng, 28/12 tối) ---
// Mẫu nguyên văn anh chốt: THÔNG TIN PHIẾU + Linh kiện 1-4 (bật/tắt
// riêng từng khối, tắt = ẩn/không tính tổng/không gửi phiếu, mở lại
// giữ nguyên nội dung) + [+ Thêm linh kiện] thêm khối 5,6... Parser
// đọc đúng mẫu này (tab Phiếu serialize ra mẫu rồi chạy parser; dán
// mẫu vào ô lệnh cũng nhận). Khối trống bỏ qua; chưa khớp mã kho =
// Chờ khớp mã kho, không tự xuất kho; giá gốc chỉ ADMIN; tổng =
// giá khách + tiền công − giảm giá nếu có. Luật pin/kho giữ nguyên.
export interface RobotTicketTemplatePart {
  enabled: boolean;
  name: string;
  request: string;
  source: "" | "trong kho" | "ngoài kho";
  sku: string;
  cost: string;
  sale: string;
  status: string;
}
export interface RobotTicketTemplateHeader {
  customer: string;
  phone: string;
  imei: string;
  device: string;
}
export const emptyRobotTicketTemplatePart = (): RobotTicketTemplatePart => ({
  enabled: true, name: "", request: "", source: "", sku: "", cost: "", sale: "", status: "",
});

export function buildRobotTicketTemplateText(
  header: RobotTicketTemplateHeader,
  parts: RobotTicketTemplatePart[],
  labor = "",
  discount = "",
): string {
  const lines = [
    "THÔNG TIN PHIẾU",
    `Khách: ${header.customer}`.trimEnd(),
    `SĐT: ${header.phone}`.trimEnd(),
    `IMEI: ${header.imei}`.trimEnd(),
    `Thiết bị: ${header.device}`.trimEnd(),
  ];
  if (labor.trim()) lines.push(`Tiền công: ${labor.trim()}`);
  if (discount.trim()) lines.push(`Giảm giá: ${discount.trim()}`);
  parts.forEach((part, i) => {
    lines.push(
      "",
      `Linh kiện ${i + 1}${part.enabled ? "" : " [TẮT]"}`,
      `Tên linh kiện: ${part.name}`.trimEnd(),
      `Yêu cầu thay: ${part.request}`.trimEnd(),
      `Nguồn: ${part.source === "trong kho" ? "Trong kho" : part.source === "ngoài kho" ? "Ngoài kho" : "[Trong kho / Ngoài kho]"}`,
      `Mã kho: ${part.sku}`.trimEnd(),
      `Giá gốc: ${part.cost}`.trimEnd(),
      `Giá khách: ${part.sale}`.trimEnd(),
      `Trạng thái: ${part.status}`.trimEnd(),
    );
  });
  lines.push("", "[+ Thêm linh kiện]");
  return lines.join("\n");
}

export const ROBOT_TICKET_TEMPLATE_TEXT = buildRobotTicketTemplateText(
  { customer: "", phone: "", imei: "", device: "" },
  [1, 2, 3, 4].map(() => emptyRobotTicketTemplatePart()),
);

/** Tiền trong ô mẫu: 550 = 550.000 (shorthand như nhãn giá), số nhóm
 * nghìn/hậu tố là số thật; trống/hỏng/âm = null. */
function templateMoney(raw: string): number | null {
  const t = String(raw || "").trim().replace(/\s+/g, "");
  if (!t || t.startsWith("-")) return null;
  const v = parseMoneyToken(t);
  if (v == null) return null;
  return /^\d{1,3}$/.test(t) ? v * 1000 : v;
}

/** Tổng mẫu hiển thị ở tab Phiếu: chỉ khối BẬT, giá khách + công − giảm. */
export function robotTicketTemplateTotal(
  parts: RobotTicketTemplatePart[],
  labor = "",
  discount = "",
): number {
  const subtotal = parts
    .filter((x) => x.enabled)
    .reduce((sum, x) => sum + (templateMoney(x.sale) ?? 0), 0)
    + (templateMoney(labor) ?? 0);
  return Math.max(0, subtotal - Math.min(templateMoney(discount) ?? 0, subtotal));
}

export function isRobotTicketTemplateText(text: string): boolean {
  const p = plain(stripRobotInvisibles(text));
  return p.includes("thong tin phieu")
    || (/\blinh kien\s*1\b/.test(p) && p.includes("ten linh kien") && p.includes("yeu cau thay"));
}

interface RawTemplateBlock {
  n: number;
  enabled: boolean;
  fields: Record<string, string>;
}
const TEMPLATE_HEADER_LABELS: Record<string, string> = {
  "khach": "customer", "khach hang": "customer", "ten khach": "customer",
  "sdt": "phone", "so dien thoai": "phone",
  "imei": "imei",
  "thiet bi": "device", "model": "device", "may": "device",
  "tien cong": "labor", "cong sua": "labor", "cong": "labor",
  "giam gia": "discount", "giam": "discount",
  "tra truoc": "paidBefore", "da thu": "paidBefore",
  "ghi chu": "note", "tinh trang": "condition", "loi": "fault",
};
const TEMPLATE_PART_LABELS: Record<string, string> = {
  "ten linh kien": "name", "ten": "name",
  "yeu cau thay": "request", "yeu cau": "request",
  "nguon": "source",
  "ma kho": "sku", "ma sku": "sku", "sku": "sku", "ma": "sku",
  "gia goc": "cost", "goc": "cost", "von": "cost",
  "gia khach": "sale", "gia ban": "sale", "gia thay": "sale", "khach": "sale", "gia": "sale",
  "trang thai": "status",
};

function parseTemplateRaw(text: string): { header: Record<string, string>; blocks: RawTemplateBlock[] } {
  const header: Record<string, string> = {};
  const blocks: RawTemplateBlock[] = [];
  let current: RawTemplateBlock | null = null;
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^\[\+\s*thêm linh kiện\]$/i.test(line) || plain(line) === "[+ them linh kien]") continue;
    const blockHead = plain(line).match(/^linh kien\s*(\d+)\b(.*)$/);
    if (blockHead) {
      current = {
        n: Number(blockHead[1]),
        enabled: !/\b(tat|off)\b/.test(blockHead[2] || ""),
        fields: {},
      };
      blocks.push(current);
      continue;
    }
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const label = plain(line.slice(0, colon));
    const value = line.slice(colon + 1).trim();
    if (current) {
      const key = TEMPLATE_PART_LABELS[label];
      if (key) current.fields[key] = value;
    } else {
      const key = TEMPLATE_HEADER_LABELS[label];
      if (key) header[key] = value;
    }
  }
  return { header, blocks };
}

function templateBlockIsEmpty(block: RawTemplateBlock): boolean {
  const f = block.fields;
  const source = plain(f.source || "").replace(/[\[\]]/g, "").trim();
  return !clean(f.name || "") && !clean(f.request || "") && !clean(f.sku || "")
    && !clean(f.cost || "") && !clean(f.sale || "") && !clean(f.status || "")
    && (!source || source === "trong kho / ngoai kho");
}

/** Bật/tắt một khối trong mẫu text: chỉ đổi dấu [TẮT] ở tiêu đề khối,
 * nội dung đã điền giữ nguyên để mở lại. */
export function toggleRobotTicketTemplatePart(text: string, partNumber: number): string {
  return String(text || "").split(/\r?\n/).map((line) => {
    const m = plain(line).match(/^linh kien\s*(\d+)\b/);
    if (!m || Number(m[1]) !== partNumber) return line;
    return /\[\s*TẮT\s*\]/i.test(line) || /\btắt\b/i.test(line)
      ? line.replace(/\s*\[\s*TẮT\s*\]/i, "").replace(/\s*\(tắt\)/i, "")
      : `${line.trimEnd()} [TẮT]`;
  }).join("\n");
}

/** [+ Thêm linh kiện]: thêm khối trống số tiếp theo trước dòng nút. */
export function appendRobotTicketTemplatePart(text: string): string {
  const { blocks } = parseTemplateRaw(text);
  const next = (blocks.length ? Math.max(...blocks.map((b) => b.n)) : 0) + 1;
  const block = [
    `Linh kiện ${next}`,
    "Tên linh kiện:", "Yêu cầu thay:", "Nguồn: [Trong kho / Ngoài kho]",
    "Mã kho:", "Giá gốc:", "Giá khách:", "Trạng thái:",
  ].join("\n");
  const body = String(text || "").replace(/\n?\[\+\s*Thêm linh kiện\]\s*$/i, "").trimEnd();
  return `${body}\n\n${block}\n\n[+ Thêm linh kiện]`;
}

/** Bớt khối trống/thừa: bỏ khối chưa điền gì (giữ tối thiểu 1 khối),
 * khối đã điền/tắt giữ nguyên nội dung, đánh số lại theo thứ tự. */
export function removeEmptyRobotTicketTemplateParts(text: string): string {
  const { header, blocks } = parseTemplateRaw(text);
  const kept = blocks.filter((b) => !templateBlockIsEmpty(b));
  const use = kept.length ? kept : blocks.slice(0, 1);
  const parts: RobotTicketTemplatePart[] = use.map((b) => ({
    enabled: b.enabled,
    name: b.fields.name || "",
    request: b.fields.request || "",
    source: plain(b.fields.source || "").includes("ngoai kho") && !plain(b.fields.source || "").includes("trong kho")
      ? "ngoài kho"
      : plain(b.fields.source || "").trim() === "trong kho" ? "trong kho" : "",
    sku: b.fields.sku || "",
    cost: b.fields.cost || "",
    sale: b.fields.sale || "",
    status: b.fields.status || "",
  }));
  return buildRobotTicketTemplateText(
    { customer: header.customer || "", phone: header.phone || "", imei: header.imei || "", device: header.device || "" },
    parts.length ? parts : [emptyRobotTicketTemplatePart()],
    header.labor || "",
    header.discount || "",
  );
}

function parseTicketTemplateDraft(
  text: string,
  ctx: RobotContext,
): { draft: RobotTicketDraft; total: number; remaining: number; warnings: string[]; skippedDisabled: number } {
  const warnings: string[] = [];
  const { header, blocks } = parseTemplateRaw(text);
  const customerName = clean(header.customer || "").slice(0, 80);
  const rawPhone = (header.phone || "").replace(/[\s.-]/g, "").replace(/^\+84/, "0");
  const customerPhone = isValidCustomerPhone(rawPhone) ? rawPhone : "";
  if (rawPhone && !customerPhone) warnings.push("SĐT trong mẫu không hợp lệ — anh kiểm lại, Robot chưa điền SĐT này.");
  const imei = (header.imei || "").replace(/[\s.-]/g, "");
  if (imei && !/^\d{15}$/.test(imei)) warnings.push("IMEI trong mẫu không đủ 15 số — anh kiểm lại.");
  const deviceRaw = clean(header.device || "").slice(0, 80);
  // Thiết bị trống mà tên linh kiện ghi model ("Pin iPhone X S"):
  // Robot tự nhận model từ linh kiện, không để phiếu thiếu thiết bị.
  const model = detectModel(deviceRaw)
    || detectModel(blocks.map((b) => `${b.fields.name || ""} ${b.fields.request || ""}`).join(" "))
    || deviceRaw;
  const laborFee = templateMoney(header.labor || "") ?? 0;
  let discount = templateMoney(header.discount || "") ?? 0;
  const paidBefore = templateMoney(header.paidBefore || "") ?? 0;

  const parts: RobotPart[] = [];
  let skippedDisabled = 0;
  let salesCostWarned = false;
  for (const block of blocks) {
    if (!block.enabled) { skippedDisabled += 1; continue; }
    if (templateBlockIsEmpty(block)) continue;
    const f = block.fields;
    const sourcePlain = plain(f.source || "").replace(/[\[\]]/g, "").trim();
    const source: "" | "trong kho" | "ngoài kho" =
      sourcePlain === "trong kho" ? "trong kho"
      : sourcePlain === "ngoai kho" ? "ngoài kho"
      : sourcePlain.includes("ngoai") && !sourcePlain.includes("trong") ? "ngoài kho"
      : sourcePlain.includes("trong") && !sourcePlain.includes("ngoai") ? "trong kho"
      : "";
    const skuRaw = clean(f.sku || "").toUpperCase();
    const filledCost = templateMoney(f.cost || "");
    const filledSale = templateMoney(f.sale || "");
    if (clean(f.cost || "") && filledCost == null) warnings.push(`Linh kiện ${block.n}: giá gốc ghi sai — Robot bỏ qua số này.`);
    if (clean(f.sale || "") && filledSale == null) warnings.push(`Linh kiện ${block.n}: giá khách ghi sai — anh ghi lại số tiền.`);
    if (!ctx.isAdmin && filledCost != null && !salesCostWarned) {
      salesCostWarned = true;
      warnings.push("Giá gốc chỉ ADMIN nhập — Robot bỏ qua giá gốc trong mẫu.");
    }
    const request = clean(f.request || "").slice(0, 120);
    const filledName = clean(f.name || "").slice(0, 80);
    // Resolver dùng chung với tab Phiếu: chữ mô tả ở ô Mã kho
    // ("linh kiện pin") khớp theo tên/thiết bị; mã giống SKU mà sai
    // giữ Chờ khớp; hết tồn báo rõ Hết hàng, không gắn vào phiếu.
    const resolved = source === "ngoài kho" ? null
      : resolveRobotTicketTemplatePart(ctx.dataset, {
        device: model, name: filledName, request, source, sku: clean(f.sku || ""),
      });
    if (resolved && resolved.count > 1 && resolved.inStock) {
      warnings.push(`Linh kiện ${block.n}: kho có ${resolved.count} món đúng model — Robot lấy ${resolved.product.name} (${resolved.product.sku}), anh kiểm lại mã/giá trong form.`);
    }
    if (skuRaw && !isRobotSkuLike(clean(f.sku || "")) && resolved?.inStock) {
      warnings.push(`Linh kiện ${block.n}: ô Mã kho ghi "${clean(f.sku || "")}" không phải mã — Robot đã khớp kho ${resolved.product.sku} theo tên/thiết bị.`);
    }
    const matched = resolved?.inStock ? resolved.product : null;
    if (resolved && !resolved.inStock && source !== "ngoài kho") {
      warnings.push(`${resolved.product.name} (${resolved.product.sku}): Hết hàng · tồn ${Math.max(0, resolved.product.qty)} — chưa gắn vào phiếu/chưa xuất kho, nhập thêm ở Kho hoặc chọn Ngoài kho.`);
    }
    const status = clean(f.status || "").slice(0, 120)
      || (resolved ? resolved.statusText : "");
    if (source === "ngoài kho") {
      if (skuRaw) warnings.push(`Linh kiện ${block.n}: nguồn Ngoài kho nên Robot không gắn mã kho ${skuRaw}, không xuất kho.`);
      parts.push({
        name: filledName || `Linh kiện ${block.n}`, where: "ngoài kho", productId: null, sku: "",
        qty: 1, cost: ctx.isAdmin ? filledCost : null, sale: filledSale, stock: null, request, status,
      });
    } else if (matched) {
      const isPin = matched.kind === "pin";
      if (isPin && filledSale != null && filledSale !== matched.price) {
        warnings.push(`${matched.name}: pin lấy giá khách từ kho ${formatVnd(matched.price)}, không dùng giá ghi ${formatVnd(filledSale)}.`);
      }
      if (isPin && matched.price <= 0) warnings.push(`${matched.name}: pin chưa có giá bán trong kho — không thêm vào phiếu được, nhập giá bán pin ở Kho trước.`);
      parts.push({
        name: matched.name, where: "trong kho", productId: matched.id, sku: matched.sku, qty: 1,
        cost: isPin ? matched.cost : (ctx.isAdmin && filledCost != null ? filledCost : matched.cost),
        sale: isPin ? matched.price : (filledSale ?? matched.price),
        stock: matched.qty, request, status,
      });
    } else {
      // Trong kho mà mã trống/không khớp, hoặc chưa chọn nguồn:
      // Chờ khớp mã kho — không tự xuất kho, không tự thành ngoài kho.
      const label = filledName || `Linh kiện ${block.n}`;
      warnings.push(source === "trong kho"
        ? `${label}: Chờ khớp mã kho — mã kho ${skuRaw || "(trống)"} chưa khớp kho thật, chọn lại mã hoặc xác nhận ngoài kho; chưa xuất kho/ghi tiền.`
        : `${label}: Chờ khớp mã kho — chưa chọn nguồn/mã kho, chọn mã trong kho hoặc xác nhận ngoài kho; chưa xuất kho/ghi tiền.`);
      parts.push({
        name: label, where: "chờ khớp mã kho", productId: null,
        sku: isRobotSkuLike(clean(f.sku || "")) ? skuRaw : "", qty: 1,
        cost: ctx.isAdmin ? filledCost : null, sale: filledSale, stock: null, request, status,
      });
    }
    if (!filledName && !matched) warnings.push(`Linh kiện ${block.n}: thiếu tên linh kiện — anh bổ sung trong form phiếu.`);
  }
  // Tồn kho theo mã: nhiều khối cùng mã vượt tồn thì cảnh báo.
  const byProduct = new Map<string, number>();
  for (const part of parts) {
    if (part.where !== "trong kho" || !part.productId) continue;
    byProduct.set(part.productId, (byProduct.get(part.productId) ?? 0) + 1);
    if ((byProduct.get(part.productId) ?? 0) > (part.stock ?? 0)) {
      warnings.push(`${part.name}: cần ${byProduct.get(part.productId)} nhưng kho còn ${part.stock}.`);
    }
  }
  const pinKho = parts.filter((x) => x.where === "trong kho"
    && ctx.dataset.products.find((p) => p.id === x.productId)?.kind === "pin");
  if (pinKho.length > 1) warnings.push("Mỗi phiếu chỉ gắn tối đa 1 pin trong kho — anh tắt/xóa bớt khối pin thừa.");

  const requests = parts.map((x) => x.request).filter(Boolean) as string[];
  const fault = clean(header.fault || "")
    || requests.join("; ")
    || (parts.length ? `Yêu cầu thay ${parts.map((x) => x.name.toLowerCase()).join(", ")}` : "");
  const subtotal = parts.reduce((sum, x) => sum + (x.sale ?? 0) * x.qty, 0) + laborFee;
  discount = Math.max(0, Math.min(discount, subtotal));
  const total = Math.max(0, subtotal - discount);
  const remaining = Math.max(0, total - paidBefore);

  if (!customerName) warnings.push("Mẫu thiếu tên khách — anh bổ sung trong form phiếu trước khi lưu.");
  if (!model) warnings.push("Mẫu thiếu thiết bị — giữ bản nháp, anh bổ sung trong form phiếu.");
  if (!parts.length && laborFee <= 0) warnings.push("Mẫu chưa có linh kiện nào đang bật đã điền — khối tắt/trống không gửi vào phiếu.");
  for (const part of parts) {
    if (part.sale == null || part.sale <= 0) warnings.push(`${part.name}: chưa có giá khách, Robot không tự bịa — anh nhập giá ở dòng này.`);
    if (part.where === "ngoài kho" && part.cost != null && part.sale != null && part.sale < part.cost) {
      warnings.push(`${part.name}: giá khách thấp hơn giá gốc — form phiếu sẽ chặn lưu, anh kiểm lại.`);
    }
  }
  if (paidBefore > total && total > 0) warnings.push("Trả trước lớn hơn tổng dự kiến — Robot chặn xác nhận, anh kiểm lại.");
  if (paidBefore > 0) warnings.push(`Trả trước ${formatVnd(paidBefore)}: Robot chưa ghi thu — lưu phiếu xong anh thu trả trước ở phiếu/giỏ theo luật live.`);

  return {
    draft: {
      customerName, customerPhone, model, imei: /^\d{15}$/.test(imei) ? imei : "",
      color: "", passcode: "", condition: clean(header.condition || ""), fault,
      accessories: [], note: clean(header.note || ""), parts, laborFee, discount, paidBefore,
      warrantyMonths: 0, warrantyTest7: false, expectedReturnDate: null, robotSourceText: text,
    },
    total, remaining, warnings: [...new Set(warnings)], skippedDisabled,
  };
}

const SALE_RULES: Array<{ re: RegExp; kinds: ProductKind[]; words: string[]; serviceName?: string }> = [
  { re: /cuong luc|kinh cuong luc/, kinds: ["cuong_luc"], words: ["cuong luc"] },
  { re: /day sac|cap sac|cap type|\bcap\b/, kinds: ["phu_kien"], words: ["cap", "day sac"] },
  { re: /sac du phong|pin du phong/, kinds: ["phu_kien"], words: ["sac du phong", "pin du phong"] },
  { re: /cu sac|bo sac|sac nhanh/, kinds: ["phu_kien"], words: ["cu sac", "bo sac", "sac"] },
  { re: /tai nghe/, kinds: ["phu_kien"], words: ["tai nghe"] },
  { re: /\bsim\b/, kinds: ["sim"], words: ["sim"] },
  { re: /ve sinh may|ve sinh loa|ve sinh/, kinds: ["dich_vu"], words: ["ve sinh"], serviceName: "Vệ sinh máy" },
  { re: /ep kinh/, kinds: ["dich_vu"], words: ["ep kinh"], serviceName: "Ép kính" },
  { re: /cai phan mem|backup|chay phan mem/, kinds: ["dich_vu"], words: ["phan mem", "backup"], serviceName: "Cài phần mềm / Backup" },
  { re: /dan cuong luc/, kinds: ["dich_vu", "cuong_luc"], words: ["cuong luc"] },
];

function findSaleProduct(ctx: RobotContext, segmentPlain: string, rawSegment: string): Product | null {
  const bySku = findBySku(ctx.dataset, skuIn(rawSegment, ctx.dataset));
  if (bySku && isProductSellable(bySku) && !isPhoneKind(bySku.kind)) return bySku;
  const model = detectModel(rawSegment);
  for (const rule of SALE_RULES) {
    if (!rule.re.test(segmentPlain)) continue;
    const pool = ctx.dataset.products.filter((x) => rule.kinds.includes(x.kind) && isProductSellable(x));
    if (model) {
      const exact = pool.find((x) => productTextKey(x).includes(modelKey(model)) || modelKey(x.model) === modelKey(model));
      if (exact) return exact;
      if (rule.kinds.includes("cuong_luc")) return null; // cường lực sai model không lấy thay
    }
    const hit = searchProducts(ctx.dataset, rule.words, rule.kinds).find((x) => isProductSellable(x));
    if (hit) return hit;
  }
  return null;
}

const NAV: Array<{ re: RegExp; label: string; route: string; adminOnly?: boolean }> = [
  { re: /tong quan|dashboard/, label: "Tổng quan", route: "/(tabs)", adminOnly: true },
  { re: /phieu|sua chua/, label: "Sửa chữa", route: "/(tabs)/repairs" },
  { re: /don hang|\bdon\b/, label: "Đơn hàng", route: "/(tabs)/orders" },
  { re: /kho tong|\bkho\b/, label: "Kho hàng", route: "/(tabs)/inventory", adminOnly: true },
  { re: /phu kien|ban nhanh|dich vu/, label: "Bán nhanh", route: "/(tabs)/sales" },
  { re: /khach hang|cong no|\bkhach\b/, label: "Khách & Công nợ", route: "/(tabs)/customers" },
  { re: /so quy/, label: "Sổ quỹ", route: "/(tabs)/cashbook", adminOnly: true },
  { re: /giao dich/, label: "Giao dịch", route: "/(tabs)/transactions" },
  { re: /bao cao|doi soat|doi chieu/, label: "Đối chiếu số liệu", route: "/(tabs)/settings", adminOnly: true },
  { re: /sao luu|backup/, label: "Sao lưu", route: "/(tabs)/backup", adminOnly: true },
  { re: /tai khoan|phan quyen|nhan vien/, label: "Tài khoản", route: "/(tabs)/accounts", adminOnly: true },
  { re: /he thong|cai dat/, label: "Hệ thống", route: "/(tabs)/system" },
];

export function parseRobotCommand(input: string, ctx: RobotContext, opts?: { forceIntent?: RobotForceIntent }): RobotResult {
  const rawText = stripRobotInvisibles(String(input || "")).trim();
  let text = rawText;
  const force = opts?.forceIntent;
  if (force && force !== "AUTO") {
    const pre = { ticket: "tao phieu ", accessory: "ban ", order: "ban dien thoai ", cash: /\bthu\b/.test(plain(rawText)) ? "ghi thu " : "ghi chi ", inventory: "nhap " }[force];
    if (pre && !plain(rawText).startsWith(plain(pre).trim())) text = pre + rawText;
  }
  const p = plain(text);
  const base: RobotResult = { intent: "unknown", ok: false, answer: "", warnings: [], draft: null, navigate: null, robotSourceText: rawText };
  if (!text) return { ...base, warnings: ["Câu lệnh trống."] };
  // Mẫu phiếu tiếp nhận (tab Phiếu riêng serialize ra mẫu / dán mẫu):
  // đọc đúng khối bật, khối tắt/trống bỏ qua, không qua route lệnh chung.
  if (isRobotTicketTemplateText(rawText)) {
    const { draft, total, remaining, warnings, skippedDisabled } = parseTicketTemplateDraft(rawText, ctx);
    const pending = draft.parts.filter((x) => x.where === "chờ khớp mã kho");
    const missingPrice = draft.parts.some((x) => x.sale == null || x.sale <= 0);
    const canFill = Boolean(draft.model) && Boolean(draft.fault) && !missingPrice
      && !(draft.paidBefore > total && total > 0);
    const existingCustomer = draft.customerPhone
      ? ctx.dataset.tickets.find((t) => t.customerPhone === draft.customerPhone)
      : undefined;
    if (existingCustomer) warnings.push(`SĐT đã có phiếu của ${existingCustomer.customerName} — Robot không tạo trùng khách, anh kiểm tên.`);
    return {
      ...base, intent: "ticket", ok: canFill, warnings,
      draft: { type: "ticket", ticket: draft, total, remaining },
      answer: `Nháp phiếu ${draft.customerName || "khách"} · ${draft.model || "chưa thiết bị"} · ${draft.parts.length} linh kiện · tổng dự kiến ${formatVnd(total)} · còn lại dự kiến ${formatVnd(remaining)}${pending.length ? " · Chờ khớp mã kho" : ""}${skippedDisabled ? ` · đã bỏ qua ${skippedDisabled} linh kiện tắt` : ""}. Chưa lưu phiếu/trừ kho/ghi quỹ.`,
    };
  }
  const textNoSku = text.replace(/\b[A-Za-z]{1,12}(?:-[A-Za-z0-9]+)+\b/g, " ");
  if (/-\s*\d/.test(textNoSku) && /\b(gia|von|goc|khach|thu|chi)\b/.test(p)) {
    return { ...base, warnings: ["Giá âm không hợp lệ — Robot chặn, không ghi dữ liệu."] };
  }
  const { dataset, isAdmin } = ctx;

  // --- Ma trận lệnh toàn app (28/12 tối): một ý một lệnh, đúng quy
  // trình app chính. Lệnh Robot không tự làm thì hướng đúng màn;
  // thu nợ không bao giờ thành ghi quỹ tay (nhân đôi tiền).
  const guideTo = (label: string, route: string, answer: string, adminOnly = false): RobotResult =>
    adminOnly && !isAdmin
      ? { ...base, intent: "guide", warnings: [`Màn ${label} chỉ ADMIN — SALES không vào được. Robot không tự làm việc này.`] }
      : { ...base, intent: "guide", ok: true, navigate: { label, route }, answer };

  if (/^(tro giup|giup|help|huong dan|lenh|co lenh gi|robot lam duoc gi|hoi)$/.test(p)
    || /robot (lam|biet) (duoc )?gi|co nhung lenh (nao|gi)/.test(p)) {
    return {
      ...base, intent: "help", ok: true,
      answer: "Robot nhận 1 ý/lệnh: tạo phiếu (thay pin/màn hình…), bán phụ kiện/cường lực/SIM/dịch vụ vào giỏ thu đủ, bán điện thoại (được nợ/hẹn), nhập kho, ghi thu/chi tay, hỏi giá/tồn/sắp hết/công nợ/doanh thu/lãi/số dư quỹ/bảo hành/thông báo/tiến độ phiếu, mở màn (mở Kho/Sửa chữa/Bán nhanh…). Robot chỉ điền nháp — anh xác nhận trong app chính mới lưu/thanh toán/trừ kho/ghi quỹ. Thu nợ/hủy/hoàn/xóa/sửa giá/sao lưu Robot không tự làm, sẽ hướng đúng màn.",
    };
  }

  // Đa ý lộn xộn: chặn tách lệnh, không lặng lẽ nuốt một ý.
  const pNoGiaBan = p.replace(/gia ban/g, " ");
  const multiIntent =
    (/(tao|lap)\s+phieu|tiep nhan/.test(p) && /\bban\b/.test(pNoGiaBan))
    || (/\bnhap\b/.test(p) && /\bban\b/.test(pNoGiaBan) && !/nhap hang|mua hang/.test(p))
    || /(?:ghi\s+)?(chi|thu)\b[^.;]*\b(?:va|roi)\s+(?:ghi\s+)?(thu|chi)\b/.test(p)
    || (/\bban\b/.test(pNoGiaBan) && /\bghi (thu|chi)\b/.test(p));
  if (multiIntent) {
    return { ...base, warnings: ["Câu lệnh có nhiều ý nghiệp vụ — anh tách thành từng lệnh riêng (mỗi lệnh một ý) để Robot điền đúng quy trình, Robot chưa tạo nháp nào."] };
  }

  // Thu nợ/trả nợ/thu tiền phiếu-đơn: tiền phải vào qua giỏ/đơn/phiếu
  // (PaymentEvent), ghi quỹ tay sẽ nhân đôi. Chỉ hướng màn đúng.
  if (/\b(thu no|tra no|tra bot no|thu tien phieu|thu them tien|thu tien don)\b/.test(p)
    || /\bkhach tra no\b/.test(p)) {
    const isTicket = /phieu/.test(p);
    return guideTo(isTicket ? "Sửa chữa" : "Khách & Công nợ", isTicket ? "/(tabs)/repairs" : "/(tabs)/customers",
      "Robot không ghi quỹ tay cho tiền nợ — thu nợ phải qua giỏ Bán nhanh/Đơn hàng/Khách & Công nợ để tiền vào đúng đơn/phiếu một lần. Anh mở đúng khách/đơn/phiếu rồi bấm Thu nợ/thu thêm tại đó.");
  }

  // Chức năng app chính Robot không tự làm: hướng đúng màn, không nháp.
  if (/^tra may\b|\btra may phieu\b/.test(p)) {
    return guideTo("Sửa chữa", "/(tabs)/repairs",
      "Robot không tự trả máy — anh mở phiếu rồi bấm Đã trả máy & kết sổ, phiếu vào giỏ Bán nhanh để thanh toán/ghi nợ đúng quy trình.");
  }
  if (/\b(huy don|huy phieu|xoa don|xoa phieu|hoan tien|tra hang|doi tra|in hoa don|gui hoa don|xuat hoa don)\b/.test(p)) {
    const isTicket = /phieu/.test(p);
    return guideTo(isTicket ? "Sửa chữa" : "Đơn hàng", isTicket ? "/(tabs)/repairs" : "/(tabs)/orders",
      "Robot không tự hủy/hoàn/trả hàng/xóa/in hóa đơn — anh tự mở đúng đơn/phiếu trong app chính để kiểm tiền/kho rồi xác nhận tại đó.");
  }
  if (/\b(sua gia|doi gia|cap nhat gia|cap nhat ton|chinh ton|kiem ke)\b/.test(p)) {
    return guideTo("Kho hàng", "/(tabs)/inventory",
      "Robot không tự sửa giá/tồn — anh tự mở đúng món trong Kho hàng để sửa, tránh lệch giá vốn/tồn.", true);
  }
  if (/\b(sao luu du lieu|khoi phuc du lieu|khoi phuc|backup du lieu)\b/.test(p)) {
    return guideTo("Sao lưu", "/(tabs)/backup",
      "Robot không tự sao lưu/khôi phục dữ liệu — anh tự vào Sao lưu cầm file .hqbak rồi xác nhận tại đó.", true);
  }
  if (/\bdang xuat\b|\bdoi mat khau\b/.test(p)
    || (/\bdoi (ma )?pin\b/.test(p) && !detectModel(text) && anyMoney(p) == null)) {
    return guideTo("Hệ thống", "/(tabs)/system",
      "Robot không tự đăng xuất/đổi PIN/mật khẩu — anh tự vào Hệ thống/Tài khoản để xác nhận.");
  }
  if (/\b(them khach|tao khach|them tai khoan|tao tai khoan)\b/.test(p)) {
    const isAccount = /tai khoan/.test(p);
    return guideTo(isAccount ? "Tài khoản" : "Khách & Công nợ", isAccount ? "/(tabs)/accounts" : "/(tabs)/customers",
      "Robot không tự tạo khách/tài khoản riêng — khách sinh từ đơn/phiếu thật, tài khoản anh tự tạo trong màn Tài khoản.", isAccount);
  }

  // Bảo hành: tra/sắp hết đọc phiếu thật, không rơi sang sắp hết hàng
  // hay nháp phiếu (kiểm tra bảo hành từng thành phiếu trống).
  if (/bao hanh/.test(p) && !/(tao|lap)\s+phieu/.test(p)
    && (/sap het|tra|kiem tra|con khong|con bao lau|het han|den khi nao/.test(p) || /^bao hanh\b/.test(p))) {
    const { phone } = customerIn(text);
    const imei = imeiIn(text);
    const model = detectModel(text);
    if (/sap het|het han/.test(p)) {
      const soon = dataset.tickets.filter((t) => t.warrantyUntil
        && Math.round((Date.parse(t.warrantyUntil) - Date.parse(todayYmd())) / 86_400_000) >= 0
        && Math.round((Date.parse(t.warrantyUntil) - Date.parse(todayYmd())) / 86_400_000) <= 30);
      return {
        ...base, intent: "query-warranty", ok: true,
        answer: soon.length
          ? `Bảo hành sắp hết (30 ngày): ${soon.map((t) => `${t.customerName} · ${t.model} đến ${t.warrantyUntil}`).join("; ")}.`
          : "Không có phiếu nào bảo hành sắp hết trong 30 ngày.",
      };
    }
    const ticket = dataset.tickets.find((t) => (phone && t.customerPhone === phone) || (imei && t.imei === imei))
      ?? (model ? [...dataset.tickets].reverse().find((t) => modelKey(t.model) === modelKey(model)) : undefined);
    return {
      ...base, intent: "query-warranty", ok: Boolean(ticket),
      answer: ticket
        ? `Phiếu ${ticket.customerName} · ${ticket.model}: ${ticket.warrantyUntil ? `bảo hành đến ${ticket.warrantyUntil}` : ticket.warrantyTest7 ? "bao test 7 ngày từ ngày trả máy" : "không ghi bảo hành"}.`
        : "",
      warnings: ticket ? [] : ["Không tìm thấy phiếu khớp SĐT/IMEI/model để tra bảo hành — anh ghi rõ SĐT hoặc model."],
    };
  }

  // Thông báo/việc cần làm/yêu cầu khách: đọc trung tâm thông báo thật.
  if (/\b(thong bao|viec can lam|yeu cau khach|don cho xac nhan|phieu nhap khach)\b/.test(p)) {
    const rows = buildRobotNotifications(ctx);
    return {
      ...base, intent: "query-notifications", ok: true,
      answer: rows.length
        ? `Có ${rows.length} việc/thông báo: ${rows.slice(0, 8).map((n) => `${n.title} (${n.sub})`).join("; ")}.`
        : "Không có thông báo/việc cần làm lúc này.",
    };
  }

  // Tìm kiếm: hướng đúng màn + ô tìm mọi kỳ, Robot không tự sửa dữ liệu.
  if (/^(tim|tim kiem|tra cuu)\b/.test(p)) {
    if (/phieu/.test(p)) return guideTo("Sửa chữa", "/(tabs)/repairs", "Anh gõ tên/SĐT/model vào ô tìm ở Sửa chữa — tìm qua mọi kỳ, không bị ẩn theo tháng.");
    if (/khach|cong no/.test(p)) return guideTo("Khách & Công nợ", "/(tabs)/customers", "Anh gõ tên/SĐT vào ô tìm ở Khách & Công nợ để xem đơn/phiếu/nợ của khách.");
    if (/don|giao dich/.test(p)) return guideTo("Đơn hàng", "/(tabs)/orders", "Anh gõ tên/SĐT/mã vào ô tìm ở Đơn hàng — tìm qua mọi kỳ.");
    if (/kho|hang|sku|imei/.test(p)) return guideTo("Kho hàng", "/(tabs)/inventory", "Anh gõ tên/SKU/IMEI vào ô tìm ở Kho hàng.", true);
  }

  // Điều hướng
  if (/\b(mo|di toi|vao|xem|chuyen)\b/.test(p) && !/vao gio|them .*gio|dua .*gio/.test(p) && !/\b(tao|lap|ban|nhap|gia|ton|no|doanh thu|tien do)\b/.test(p.replace(/ban nhanh/g, "pos"))) {
    const hit = NAV.find((n) => n.re.test(p));
    if (hit) {
      if (hit.adminOnly && !isAdmin) return { ...base, intent: "navigate", warnings: [`Màn ${hit.label} chỉ ADMIN — SALES không vào được.`] };
      return { ...base, intent: "navigate", ok: true, navigate: { label: hit.label, route: hit.route }, answer: `Mở ${hit.label}.` };
    }
  }

  // Hỏi giá / tồn
  if (/(\b(hoi|gia|ton|con bao nhieu|bao nhieu)\b|con (may|hang)? ?khong|con khong)/.test(p) && !/\b(ban|tao|lap|nhap|thay)\b/.test(p)
    && /\b(cuong luc|pin|day sac|cap|sim|sac|tai nghe|iphone|samsung|xiaomi)\b|[a-z]\d{1,3}\b/.test(p)) {
    const model = detectModel(text);
    const saleHit = findSaleProduct(ctx, p, text);
    let item: Product | null = saleHit;
    const partType = PART_TYPES.find((t) => t.re.test(p));
    if (!item && partType) item = matchWarehousePart(dataset, partType, model);
    if (!item && model) item = dataset.products.find((x) => isPhoneKind(x.kind) && x.qty > 0 && productMatchesModel(x, model)) ?? null;
    if (!item) {
      // Model trần không hãng trong kho ("S23 Ultra"): token model món
      // kho nằm đủ trong câu hỏi, không thừa hậu tố phân biệt.
      const queryTokens = new Set(normalizeVariantText(text).split(" ").filter(Boolean));
      item = dataset.products.find((x) => {
        if (x.qty <= 0 && x.kind !== "cuong_luc" && x.kind !== "sim" && x.kind !== "dich_vu") return false;
        const modelTokens = normalizeVariantText(x.model).split(" ").filter((t) => t && t !== "galaxy");
        return modelTokens.length >= 2 && modelTokens.every((t) => queryTokens.has(t))
          && !VARIANT_SUFFIX_TOKENS.some((t) => queryTokens.has(t) && !modelTokens.includes(t));
      }) ?? null;
    }
    if (item) {
      const stockText = item.kind === "dich_vu" || item.kind === "cuong_luc" || item.kind === "sim"
        ? "không quản tồn" : `còn ${item.qty}`;
      const costText = isAdmin ? `, giá gốc ${formatVnd(item.cost)}` : "";
      return {
        ...base, intent: /ton|con bao nhieu/.test(p) ? "query-stock" : "query-price", ok: true,
        answer: `${item.name} (${item.sku}): giá khách ${formatVnd(item.price)}${costText}, ${stockText}.`,
      };
    }
    return { ...base, intent: "query-price", warnings: ["Không tìm thấy sản phẩm khớp trong kho thật — Robot không tự đoán giá/tồn."] };
  }
  if (/sap het|het hang|can nhap|ton thap/.test(p)) {
    const low = lowStockItems(dataset.products.filter((x) => isAdmin || x.kind === "phu_kien"));
    return {
      ...base, intent: "query-low-stock", ok: true,
      answer: low.length ? `Sắp hết/hết: ${low.map((x) => `${x.name} còn ${x.qty}`).join("; ")}. Robot chỉ báo, chưa nhập kho.` : "Không có mặt hàng sắp hết trong kho thật.",
    };
  }
  if (/bao nhieu may|may dang sua|phieu dang sua|dang sua|cho linh kien|phieu.*cho lay|cho lay may|cho khach lay/.test(p)) {
    const waitingOnly = /cho lay/.test(p);
    const open = dataset.tickets.filter((t) => waitingOnly ? t.status === "sua_xong" : !["da_tra", "cancelled"].includes(t.status));
    return {
      ...base, intent: "query-tickets", ok: true,
      answer: `${waitingOnly ? "Phiếu sửa xong chờ khách lấy máy (chưa phải nợ)" : "Phiếu đang mở"} ${open.length}/${dataset.tickets.length}${open.length ? `: ${open.slice(0, 10).map((t) => `${t.customerName} · ${t.model} (${TICKET_STATUS_LABELS[t.status]})`).join("; ")}` : ""}.`,
    };
  }
  if (/cong no|con no|khach no|ai (dang )?no|khach nao no|^no bao nhieu/.test(p) && !/\b(ban|tao|lap|nhap|ghi thu|ghi chi|thu tien|chi tien)\b/.test(p)) {
    const rows = buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash);
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return {
      ...base, intent: "query-debt", ok: true,
      answer: `Công nợ điện thoại + phiếu: ${formatVnd(total)}${rows.length ? ` (${rows.map((r) => `${r.customerName} còn nợ ${formatVnd(r.amount)}`).join("; ")})` : ""}. Phụ kiện/cường lực/SIM/dịch vụ không phát sinh công nợ.`,
    };
  }
  if (/doanh thu|tien da thu|da thu that|bao cao|so quy|\blai\b|loi nhuan|so du quy|quy con bao nhieu|tien quy|hom nay thu|thu hom nay/.test(p)
    && !/\b(ban|tao phieu|lap phieu|thay|nhap)\b/.test(p)) {
    if (!isAdmin) return { ...base, intent: "query-report", warnings: ["Doanh thu/Sổ quỹ/báo cáo tiền chỉ ADMIN — SALES không xem vốn/lời/doanh thu."] };
    const dash = computeDashboardSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, ctx.period);
    const cb = computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, ctx.period, "collect");
    const isReport = /bao cao|so quy/.test(p);
    return {
      ...base, intent: isReport ? "query-report" : "query-revenue", ok: true,
      answer: `Kỳ đang chọn: doanh thu thực hiện ${formatVnd(dash.realizedRevenue)}, đã thu thật ${formatVnd(dash.cashCollectedNet)}, lãi ròng ${formatVnd(dash.netProfit)}, công nợ ${formatVnd(dash.debtTotal)}; Sổ quỹ thu thật thu ${formatVnd(cb.thu)}, chi ${formatVnd(cb.chiCash)}, số dư cuối kỳ ${formatVnd(cb.endBalance)}. Robot chỉ đọc, không ghi quỹ.`,
    };
  }
  if (/tien do phieu|phieu.*(xong|den dau|the nao)|trang thai phieu/.test(p)) {
    const { phone } = customerIn(text);
    const model = detectModel(text);
    const imei = imeiIn(text);
    const ticket = dataset.tickets.find((t) => (phone && t.customerPhone === phone) || (imei && t.imei === imei))
      ?? (model ? [...dataset.tickets].reverse().find((t) => modelKey(t.model) === modelKey(model)) : undefined)
      ?? dataset.tickets[dataset.tickets.length - 1];
    if (!ticket) return { ...base, intent: "query-ticket", warnings: ["Chưa có phiếu nào để tra tiến độ."] };
    const sum = summarizeTicketPayment(ticket, dataset.orders, dataset.cash, buildTicketOrderLinks(dataset.orders, dataset.tickets));
    const remainLabel = ticket.status === "da_tra" ? "còn nợ" : "còn lại dự kiến";
    return {
      ...base, intent: "query-ticket", ok: true,
      answer: `Phiếu ${ticket.customerName} · ${ticket.model} · ${TICKET_STATUS_LABELS[ticket.status]} · tổng ${formatVnd(sum.totalDue)} · đã thu ${formatVnd(sum.paidTotal)} · ${remainLabel} ${formatVnd(sum.balanceDue)}.`,
    };
  }

  // Thu/chi — nháp điền modal Sổ quỹ, ADMIN xác nhận mới ghi quỹ.
  // Route cash thắng import: "ghi chi nhập hàng 5tr" là chi Sổ quỹ danh
  // mục nhập hàng, không phải nhập kho. Nhập kho thật (nhập + món/SKU)
  // không có động từ ghi thu/chi rõ thì vẫn đi import ở dưới.
  const explicitCash = !isSalePhonePhrase(p) && (/\b(ghi thu|ghi chi|gop von|rut von)\b/.test(p) || /^(chi|thu)\b/.test(p)
    || isInventoryCashPhrase(p));
  const businessVerb = /\b(ban|tao phieu|lap phieu|thay|sua)\b/.test(p);
  if (explicitCash || (!/\bnhap\b/.test(p) && !businessVerb && (/\b(thu tien|chi tien|chi phi|chi so quy|dien nuoc|tien dien|tien nuoc|khach tra|nhan tien|thu coc|thu truoc)\b/.test(p)))) {
    if (!isAdmin) return { ...base, intent: "cash-draft", warnings: ["Ghi thu/chi Sổ quỹ chỉ ADMIN — SALES không ghi quỹ tay."] };
    const amount = anyMoney(p);
    const kind = /rut von/.test(p) ? "chi" as const : /gop von/.test(p) ? "thu" as const : cashKindIn(p);
    if (amount == null || amount <= 0) return { ...base, intent: "cash-draft", warnings: ["Thiếu số tiền thu/chi hợp lệ."] };
    const category: CashCategory = isInventoryCashCategory(p) ? "inventory_purchase"
      : /\bvon\b|gop von/.test(p) ? "capital"
      : /dien|nuoc|thue|luong|mat bang|internet/.test(p) ? "operating" : "other";
    const method: PaymentMethod | null = /chuyen khoan|ck\b/.test(p) ? "chuyen_khoan" : /tien mat/.test(p) ? "tien_mat" : null;
    return {
      ...base, intent: "cash-draft", ok: true,
      draft: { type: "cash", kind, amount, note: buildRobotCashNote(kind, category, rawText, dataset), category, method },
      warnings: method ? [] : ["Chưa chọn Tiền mặt/Chuyển khoản — anh chọn trong modal Sổ quỹ trước khi lưu."],
      answer: `Nháp ${kind} ${formatVnd(amount)} — chưa ghi Sổ quỹ, anh xác nhận lưu trong modal Sổ quỹ.`,
    };
  }


  // Nhập kho — nháp điền form Kho, ADMIN xác nhận lưu mới tăng tồn.
  // "thêm hàng/cường lực + vốn/gốc/giá" là nhập; "thêm vào giỏ" là bán.
  if (/\bnhap\b/.test(p) || (/^them\b/.test(p) && /\b(von|goc|gia ban|gia khach)\b/.test(p) && !/vao gio/.test(p))) {
    if (!isAdmin) return { ...base, intent: "import", warnings: ["Nhập kho chỉ ADMIN — SALES không nhập/sửa kho."] };
    if (/ve sinh|dich vu/.test(p)) return { ...base, intent: "import", warnings: ["Dịch vụ không đưa vào giỏ nhập kho hữu hình."] };
    const isPhone = /dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|huawei|pixel/.test(p)
      && !/linh kien|phu kien|pin|man hinh|cuong luc|\bsim\b|day sac|cap sac|tai nghe|cu sac|bo sac/.test(p);
    const sku = rawSkuIn(text);
    const existing = findBySku(dataset, sku);
    const malformedImport = hasMalformedMoney(p, ["gia von", "von", "gia goc", "goc", "gia nhap", "gia ban", "gia khach"]);
    const cost = malformedImport ? null : moneyIn(p, ["gia von", "von", "gia goc", "goc", "gia nhap"]) ?? anyMoney(p);
    const price = malformedImport ? null : moneyIn(p, ["gia ban", "gia khach"]);
    const imei = imeiIn(text);
    const model = detectModel(text);
    const kind: ProductKind = isPhone
      ? (/iphone/.test(p) ? "may_iphone" : "may_android")
      : /\bpin\b/.test(p) ? "pin"
      : /cuong luc/.test(p) ? "cuong_luc"
      : /\bsim\b/.test(p) ? "sim"
      : /phu kien|cap|sac|tai nghe/.test(p) ? "phu_kien" : "linh_kien";
    const rawName = clean(text.replace(/^(nhập thêm|nhap them|nhập|nhap|thêm hàng|them hang|thêm|them)\s+(điện thoại|dien thoai|linh kiện|linh kien|phụ kiện|phu kien)?\s*/i, "")
      .split(/[,;]|\s+mã\s+|\s+ma\s+|\s+số lượng\s+|\s+so luong\s+|\s+vốn\s+|\s+von\s+|\s+giá\s+|\s+gia\s+|\s+gốc\s+|\s+goc\s+|\s+khách\s+|\s+khach\s+/i)[0])
      .replace(/\s+\d{1,3}$/, "");
    const name = existing?.name
      || (kind === "cuong_luc" && model ? `Cường lực ${model}` : kind === "sim" ? "SIM" : kind === "pin" && model ? `Pin ${model}` : "")
      || (isPhone ? model : "") || rawName || model;
    const warnings: string[] = [];
    if (!sku && !existing) warnings.push("Chưa ghi mã SKU — form Kho tự sinh mã khi lưu theo luật live, anh kiểm lại trước khi lưu.");
    if (malformedImport) warnings.push("Số tiền vốn/giá bán ghi sai hậu tố (vd 60kxyz) — Robot chặn, anh ghi lại số tiền.");
    if (cost == null || cost <= 0) warnings.push("Thiếu giá vốn hợp lệ — giữ nháp, chưa nhập kho.");
    if (isPhone && imei.length !== 15) warnings.push("Nhập điện thoại thiếu IMEI 15 số.");
    if (!name) warnings.push("Thiếu tên món nhập kho.");
    const draft: RobotDraft = {
      type: "import", kind: existing?.kind ?? kind, name, sku: existing?.sku ?? sku, model,
      imei, color: clean((text.match(/(?:màu|mau)\s*[:\-]?\s*([^,;]+)/i) || [])[1] || ""),
      brand: "", qty: qtyIn(p, text), cost, price, existingProductId: existing?.id ?? null,
    };
    const ok = cost != null && cost > 0 && Boolean(name) && (!isPhone || imei.length === 15);
    return {
      ...base, intent: "import", ok, draft, warnings,
      answer: `Nháp nhập ${isPhone ? "điện thoại" : kind === "cuong_luc" ? "cường lực" : kind === "sim" ? "SIM" : kind === "phu_kien" ? "phụ kiện" : "linh kiện"} ${name || "chưa tên"}${sku ? ` (${sku})` : ""} × ${qtyIn(p, text)}, vốn ${cost == null ? "chưa ghi" : formatVnd(cost)}${existing ? " — nhập thêm vào món đã có" : ""}. Chưa tăng tồn, anh xác nhận lưu ở form Kho.`,
    };
  }

  // Bán điện thoại — đưa máy thật trong kho vào giỏ, được nợ/hẹn trả.
  if (/\bban\b/.test(p) && /dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|huawei|pixel/.test(p)
    && !/phu kien|cuong luc|day sac|cap sac|sim|ve sinh/.test(p)) {
    const { name: customerName, phone: customerPhone } = customerIn(text);
    const model = detectModel(text);
    const imei = imeiIn(text);
    const product = dataset.products.find((x) => isPhoneKind(x.kind) && x.qty > 0 && x.status !== "da_ban"
      && ((imei && x.imei === imei) || (model && productTextKey(x).includes(modelKey(model)))));
    const stated = statedPriceIn(p);
    const missingPaidAmount = hasPaidBeforeWithoutAmount(p);
    const malformedSale = stated.malformed
      || hasMalformedMoney(p, ["tra truoc", "da thu", "coc", "giam gia", "giam"])
      || hasMalformedPaidMoney(p);
    const ghiGia = malformedSale ? null : stated.price;
    const total = ghiGia ?? product?.price ?? null;
    const discount = moneyIn(p, ["giam gia", "giam"]) ?? 0;
    // Giỏ dùng giá kho: tổng hiệu lực = giá kho (hoặc giá ghi khi chưa
    // khớp máy). Trả đủ/thu đủ/không nợ -> paid = số phải thu sau giảm
    // (= total khi không giảm), nợ 0, không bắt tên/SĐT. Số tiền trả
    // ghi rõ thắng chữ "đủ" (trả đủ 5tr trên máy 11tr5 vẫn còn nợ).
    const effectiveTotal = product?.price ?? total ?? 0;
    const due = Math.max(0, effectiveTotal - discount);
    const explicitPaid = malformedSale ? null : paidMoneyIn(p);
    const fullPay = isFullPayPhrase(p);
    const statedDebt = malformedSale ? null : moneyIn(p, ["con no", "khach no"]);
    const payConflict = fullPay && explicitPaid == null && statedDebt != null && statedDebt > 0;
    const paid = explicitPaid ?? (payConflict ? Math.max(0, due - statedDebt) : fullPay ? due : 0);
    const warnings: string[] = [];
    if (!product) warnings.push("Không tìm thấy máy khớp còn trong kho — Robot không tự tạo máy/nạp giỏ.");
    if (malformedSale) warnings.push("Số tiền giá/thu ghi sai hậu tố (vd 11500k5) — Robot chặn, anh ghi lại số tiền.");
    if (missingPaidAmount) warnings.push("Thiếu số tiền khách đưa/ck trước — anh ghi rõ số tiền đã thu.");
    if (total == null || total <= 0) warnings.push("Thiếu giá bán điện thoại.");
    if (ghiGia != null && product && ghiGia !== product.price) warnings.push(`Giá ghi ${formatVnd(ghiGia)} khác giá kho ${formatVnd(product.price)} — giỏ dùng giá kho, anh sửa giá trong giỏ nếu chốt khác.`);
    if (payConflict) warnings.push(`Câu lệnh mâu thuẫn: vừa trả đủ vừa còn nợ ${formatVnd(statedDebt ?? 0)} — Robot chặn, anh ghi lại một ý.`);
    if (effectiveTotal > 0 && paid > effectiveTotal) warnings.push("Thu vượt tổng — Robot chặn.");
    if (paid < 0) warnings.push("Số tiền đã thu âm — Robot chặn.");
    const debt = total == null ? 0 : Math.max(0, due - paid);
    const hasRealCustomer = isRealCustomerName(customerName) || isValidCustomerPhone(customerPhone);
    if (debt > 0 && !hasRealCustomer) warnings.push("Ghi nợ bắt buộc tên hoặc SĐT khách.");
    const ok = Boolean(product) && !malformedSale && !missingPaidAmount && !payConflict && total != null && total > 0 && paid >= 0 && paid <= effectiveTotal && !(debt > 0 && !hasRealCustomer);
    return {
      ...base, intent: "sale-phone", ok, warnings,
      draft: {
        type: "sale-phone", productId: product?.id ?? null, name: product?.name ?? model, model,
        imei: product?.imei ?? imei, customerName, customerPhone,
        total: product?.price ?? total ?? 0, paid, debt, dueDate: dueDateIn(text), discount,
      },
      answer: `Nháp bán ${product?.name ?? model ?? "điện thoại"} ${formatVnd(effectiveTotal)}, ${debt === 0 && paid > 0 ? `đã thu đủ ${formatVnd(paid)}` : `thu trước ${formatVnd(paid)}`}, còn nợ ${formatVnd(debt)}. Chưa trừ kho/ghi quỹ — thanh toán/ghi nợ xác nhận tại giỏ.`,
    };
  }

  // Bán phụ kiện/cường lực/SIM/dịch vụ — nhiều món 1 lệnh vào giỏ, thu đủ.
  if (/\bban\b/.test(p) || (/cuong luc|day sac|cap sac|ve sinh may/.test(p) && /\b(cho|them|lay)\b/.test(p))) {
    const { name: customerName, phone: customerPhone } = customerIn(text);
    const discount = moneyIn(p, ["giam gia", "giam"]) ?? 0;
    const segments = splitSegments(text).flatMap((seg) => {
      // "bán 2 dây sạc 1 sim" không dấu phẩy: cắt trước số lượng+món
      // thứ hai trở đi, không mất món cuối.
      const sp = plain(seg);
      const hits = [...sp.matchAll(/\b(cuong luc|day sac|cap sac|sac du phong|cu sac|bo sac|tai nghe|sim|ve sinh may|ep kinh)\b/g)];
      if (hits.length < 2) return [seg];
      const cuts = hits.slice(1).map((h) => {
        const before = sp.slice(0, h.index);
        const qtyAt = before.search(/\b\d{1,3}\s*$/);
        return qtyAt >= 0 ? qtyAt : h.index;
      }).filter((at) => at > 0);
      if (!cuts.length) return [seg];
      const parts: string[] = [];
      let last = 0;
      for (const at of cuts) { parts.push(sp.slice(last, at).trim()); last = at; }
      parts.push(sp.slice(last).trim());
      return parts.filter(Boolean);
    });
    const items: RobotSaleItem[] = [];
    const serviceLines: Array<{ name: string; price: number; cost: number; qty: number }> = [];
    const warnings: string[] = [];
    const statedWhole = statedPriceIn(p);
    let malformedAccessory = hasMalformedPaidMoney(p) || hasPaidBeforeWithoutAmount(p) || statedWhole.malformed;
    const priceWarnings: Array<{ price: number; lineTotal: number; text: string }> = [];
    for (const seg of segments) {
      const sp = plain(seg);
      if (/^(ban|cho|khach|giam)/.test(sp) && !SALE_RULES.some((r) => r.re.test(sp)) && !skuIn(seg, dataset)) continue;
      const product = findSaleProduct(ctx, sp, seg);
      const statedSeg = statedPriceIn(sp);
      if (statedSeg.malformed) malformedAccessory = true;
      if (product) {
        // Giá khách/số trần ghi khác giá kho: cảnh báo, giỏ dùng giá kho
        // (không lặng lẽ bỏ giá anh ghi, cũng không tự đổi giá kho).
        if (statedSeg.price != null && statedSeg.price !== product.price) {
          priceWarnings.push({
            price: statedSeg.price, lineTotal: product.price * qtyIn(sp, seg),
            text: `${product.name}: giá ghi ${formatVnd(statedSeg.price)} khác giá kho ${formatVnd(product.price)} — giỏ dùng giá kho, anh sửa giá trong giỏ nếu chốt khác.`,
          });
        }
        const qty = qtyIn(sp, seg);
        const existing = items.find((x) => x.productId === product.id);
        if (existing) existing.qty += qty;
        else items.push({ productId: product.id, sku: product.sku, name: product.name, kind: product.kind, qty, price: product.price });
        continue;
      }
      const serviceRule = SALE_RULES.find((r) => r.serviceName && r.re.test(sp));
      const svcPrice = statedSeg.price ?? anyMoney(stripPayLaterMoney(sp));
      if (serviceRule?.serviceName && svcPrice != null && svcPrice > 0) {
        serviceLines.push({ name: serviceRule.serviceName, price: svcPrice, cost: moneyIn(sp, ["goc", "von"]) ?? 0, qty: qtyIn(sp, seg) });
        continue;
      }
      if (SALE_RULES.some((r) => r.re.test(sp)) || skuIn(seg, dataset)) {
        warnings.push(`Không tìm thấy món khớp "${clean(seg)}" trong kho thật — Robot không tự nạp giỏ món này.`);
      }
    }
    if (!items.length && !serviceLines.length) {
      return { ...base, intent: "sale-accessory", warnings: warnings.length ? warnings : ["Không tìm thấy phụ kiện/dịch vụ — Robot không tự nạp giỏ."] };
    }
    const total = items.reduce((s, x) => s + x.price * x.qty, 0) + serviceLines.reduce((s, x) => s + x.price * x.qty, 0);
    // Giá ghi bằng tổng dòng (2 món × giá kho) hoặc tổng giỏ nhiều món
    // là giá tổng, không cảnh báo oan khác giá kho từng món.
    for (const pw of priceWarnings) {
      if (pw.price !== pw.lineTotal && pw.price !== total) warnings.push(pw.text);
    }
    // Segment bị cắt tại dấu nối (type-c) làm mất giá ở segment món:
    // giỏ 1 dòng thì đối chiếu giá ghi toàn câu với giá kho dòng đó.
    if (items.length === 1 && !serviceLines.length && !priceWarnings.length
      && statedWhole.price != null && statedWhole.price !== items[0].price
      && statedWhole.price !== total) {
      warnings.push(`${items[0].name}: giá ghi ${formatVnd(statedWhole.price)} khác giá kho ${formatVnd(items[0].price)} — giỏ dùng giá kho, anh sửa giá trong giỏ nếu chốt khác.`);
    }
    if (/\bno\b|con no|khach no|tra sau/.test(p)) warnings.push("Phụ kiện/cường lực/SIM/dịch vụ thu đủ 100%, không ghi nợ.");
    if (malformedAccessory) warnings.push("Số tiền giá/thu ghi sai hậu tố hoặc thiếu số tiền đưa trước (vd 100kxyz) — Robot chặn, anh ghi lại số tiền.");
    // Động từ tiền đưa/gửi/nhận/ck một phần: phụ kiện thu đủ 100%,
    // còn thiếu thì chặn (không ghi nợ, không thành tên khách).
    const explicitPaidAcc = malformedAccessory ? null : paidMoneyIn(p);
    const paidShort = explicitPaidAcc != null && explicitPaidAcc < total;
    if (paidShort) warnings.push(`Phụ kiện/cường lực/SIM/dịch vụ thu đủ 100%: khách đã đưa ${formatVnd(explicitPaidAcc)}, còn thiếu ${formatVnd(total - explicitPaidAcc)} — không ghi nợ.`);
    const ok = !malformedAccessory && !paidShort
      && warnings.every((w) => w.includes("không ghi nợ") || w.includes("khác giá kho"));
    return {
      ...base, intent: "sale-accessory", ok, warnings,
      draft: { type: "sale-accessory", items, serviceLines, total, customerName, customerPhone, discount },
      answer: `${[...items.map((x) => `${x.name} × ${x.qty}`), ...serviceLines.map((x) => `${x.name} × ${x.qty}`)].join(" + ")} = ${formatVnd(total)}, thu đủ 100%, không công nợ. Chưa thanh toán/trừ kho/ghi quỹ.`,
    };
  }

  // Phiếu sửa chữa
  if (/\b(tao|lap)\s+phieu\b/.test(p) || /^tiep nhan\b/.test(p) || /\b(thay|sua|ep|ve sinh|kiem tra)\b/.test(p)) {
    const { draft, total, remaining, warnings } = parseTicketDraft(text, ctx);
    const pending = draft.parts.filter((x) => x.where === "chờ khớp mã kho");
    const missingPrice = draft.parts.some((x) => x.sale == null || x.sale <= 0);
    const canFill = Boolean(draft.model) && Boolean(draft.fault) && !missingPrice
      && !warnings.some((w) => /hậu tố|Thiếu số tiền trả trước/.test(w))
      && !(draft.paidBefore > total && total > 0);
    const existingCustomer = draft.customerPhone
      ? dataset.tickets.find((t) => t.customerPhone === draft.customerPhone)
      : undefined;
    if (existingCustomer) warnings.push(`SĐT đã có phiếu của ${existingCustomer.customerName} — Robot không tạo trùng khách, anh kiểm tên.`);
    return {
      ...base, intent: "ticket", ok: canFill, warnings,
      draft: { type: "ticket", ticket: draft, total, remaining },
      answer: `Nháp phiếu ${draft.customerName || "khách"} · ${draft.model || "chưa model"} · tổng dự kiến ${formatVnd(total)} · còn lại dự kiến ${formatVnd(remaining)}${pending.length ? " · Chờ khớp mã kho" : ""}. Chưa lưu phiếu/trừ kho/ghi quỹ.`,
    };
  }

  // Tên món trần ngắn -> hỏi giá
  if (rawText.split(/\s+/).length <= 7 && !/\b(ban|thay|nhap|thu|chi|sua)\b/.test(p)) {
    const product = findSaleProduct(ctx, p, text);
    if (product) {
      return {
        ...base, intent: "query-price", ok: true,
        answer: `${product.name} (${product.sku}): giá khách ${formatVnd(product.price)}${product.kind === "dich_vu" || product.kind === "cuong_luc" || product.kind === "sim" ? ", không quản tồn" : `, còn ${product.qty}`}. Gõ "bán ${product.name.toLowerCase()}" để đưa vào giỏ.`,
      };
    }
  }
  return { ...base, warnings: ["Robot chưa nhận diện nghiệp vụ chắc chắn — không tự tạo phiếu/đơn/giao dịch. Gõ \"trợ giúp\" để xem lệnh Robot nhận."] };
}

function moneyIn(p: string, labels: string[]): number | null {
  for (const label of labels) {
    const re = new RegExp(`\\b${label.replace(/ /g, "\\s+")}\\b\\s*[:\\-]?\\s*`, "g");
    for (const m of p.matchAll(re)) {
      const rest = p.slice(m.index + m[0].length);
      if (!labelMoneyGuard(label, rest)) continue;
      const mm = rest.match(/^(-?\d+\s*tr\d{1,6}(?![a-z0-9])|-?\d[\d.,]*\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|-?\d{1,3}(?:[.,]\d{3})+(?![a-z0-9])|-?\d{4,}(?![a-z0-9])|-?\d{1,3}(?![a-z0-9]))/);
      if (mm) {
        let v = parseMoneyToken(mm[1].replace(/\s/g, ""));
        if (v != null && /^\d{1,3}$/.test(mm[1].trim())) v *= 1000;
        return v;
      }
      // Số dính hậu tố lạ sau nhãn tiền (60kxyz/1tr5x): hỏng, không đoán
      // và không rơi xuống nhãn/anyMoney khác để cứu thành số khác.
      if (/^-?\d/.test(rest)) return null;
    }
  }
  return null;
}

/** Nhãn tiền có số dính hậu tố lạ (giá 11500k5, vốn 60kxyz): tiền hỏng,
 * chặn xác nhận thay vì rơi về giá kho/anyMoney cứu thành số khác. */
function hasMalformedMoney(p: string, labels: string[]): boolean {
  for (const label of labels) {
    const re = new RegExp(`\\b${label.replace(/ /g, "\\s+")}\\b\\s*[:\\-]?\\s*`, "g");
    for (const m of p.matchAll(re)) {
      const rest = p.slice(m.index + m[0].length);
      if (!labelMoneyGuard(label, rest)) continue;
      const token = (rest.split(/\s+/)[0] || "").replace(/[,.;)]+$/, "");
      if (/^-?\d/.test(token) && parseMoneyToken(token) == null) return true;
    }
  }
  return false;
}

// --- Bộ nhớ lệnh / nhật ký / ghi nhanh (sửa tận gốc checker vòng 4) ---
// Bộ nhớ lệnh + nhật ký + ghi nhanh + ghi chú thu/chi KHÔNG lưu nguyên
// văn tự do nữa: chỉ lưu intent + thực thể cấu trúc whitelist
// (loại thu-chi/danh mục/model/SKU/linh kiện/ngày hẹn) để mọi biến thể
// chữ chen/token lạ/số viết chữ/script lạ không có đường lọt passcode/
// SĐT/IMEI/tiền/tên khách/ghi chú.
export function stripRobotInvisibles(text: unknown): string {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - (ch.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u180E\u034F\u061C\u115F\u1160\u17B4\u17B5\u2800\uFFA0\uFFF0-\uFFF8\u{E0000}-\u{E0FFF}]/gu, "")
    .replace(/[\uE100\uE101]/g, "");
}

/**
 * Ghi nhanh + ghi chú thu/chi KHÔNG còn lưu nguyên văn tự do (sửa tận
 * gốc cuối 28/12): mọi chữ vào đều bị bỏ, chỉ trích cấu trúc whitelist
 * intent/loại thu-chi/danh mục/model/SKU/linh kiện/ngày hẹn qua
 * buildRobotStructuredNote. Token lạ/số/số viết chữ/script lạ/passcode/
 * SĐT/IMEI/tiền/tên/ghi chú không có đường vào bộ nhớ hay Sổ quỹ.
 * Tên hàm giữ để lớp dựng lại thứ hai ở cashbook vẫn idempotent.
 */
export function sanitizeRobotMemory(text: string, dataset?: RobotSkuDataset): string {
  return buildRobotStructuredNote(text, { dataset }).text;
}

/** Chống gửi trùng cùng lệnh: chỉ chặn trong cửa sổ ngắn (bấm đúp).
 * Mở lại panel/sửa lệnh là phiên mới (UI reset), bán lại cùng lệnh ở
 * phiên mới hoặc sau cửa sổ này thì được gửi nháp tiếp. */
export function shouldBlockRobotDuplicate(
  last: { fingerprint: string; at: number } | null,
  fingerprint: string,
  now = Date.now(),
  windowMs = 10_000,
): boolean {
  return Boolean(last && last.fingerprint === fingerprint && now - last.at < windowMs);
}

export interface RobotMemoryEntry {
  /** Mẫu lệnh cấu trúc để gợi ý/dùng lại — không phải nguyên văn lệnh. */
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
  "query-tickets": "phiếu đang sửa", "query-warranty": "bảo hành",
  "query-notifications": "thông báo", guide: "hướng màn", help: "trợ giúp",
  navigate: "mở màn", unknown: "lệnh chưa nhận diện",
};

/** Thực thể chỉ được lưu khi chắc chắn không nhạy cảm. Cụm số
 * (550 000 / 12 34 / 550:000 / 65|00) và token passcode chữ+số dài
 * (abc123) bị loại; model whitelist + SKU + tên món kho chứa model
 * whitelist vẫn giữ. */
function safeEntity(raw: string, dataset?: RobotSkuDataset): string {
  const s = clean(stripRobotInvisibles(raw));
  if (!s || s.length > 60) return "";
  if (/(passcode|mật khẩu|mat khau|sđt|sdt|imei|khách|khach|ghi chú|ghi chu|bí mật|bi mat)/i.test(s)) return "";
  if (/\d+\s*(?:k|tr|vnđ|vnd|đồng|dong|₫|nghìn|nghin|ngàn|ngan|triệu|trieu)/i.test(s)) return "";
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .+\-/]*$/u.test(s)) return "";
  const model = detectModel(s);
  if (model && plain(s) === plain(model)) return model;
  // Token dạng SKU chỉ giữ khi khớp SKU thật dataset (canonical);
  // SKU giả/token passcode hoa (SECRET-1234, AB-12) loại cả thực thể.
  const skuTokens = s.match(/[A-Za-z0-9]+(?:[-_/.*][A-Za-z0-9]+)+/g) ?? [];
  for (const tok of skuTokens) {
    if (/^type-c$/i.test(tok)) continue;
    if (matchDatasetSku(tok, dataset) && skuKey(matchDatasetSku(tok, dataset)) === skuKey(tok)) continue;
    return "";
  }
  if (/^[A-Z0-9][A-Z0-9-]{2,29}$/.test(s)) {
    const hit = matchDatasetSku(s, dataset);
    return hit && skuKey(hit) === skuKey(s) ? hit : "";
  }
  // Bỏ model whitelist khỏi chuỗi rồi kiểm phần còn lại: còn cụm số /
  // số dài / token passcode thì loại cả thực thể.
  const rest = model ? plain(s).split(plain(model)).join(" ") : plain(s);
  if (/\d{4,}/.test(rest)) return "";
  if (/\d+(?:[\s.:|–—/-]+\d+)+/.test(rest)) return "";
  if (/(?:[a-z]{2,}\d{2,}|\d{2,}[a-z]{2,})/.test(rest.replace(/type-c/g, " "))) return "";
  return s;
}

const ACCESSORY_LABELS: Array<[RegExp, string]> = [
  [/cuong luc/, "cường lực"], [/day sac|cap sac|cap type|\bcap\b/, "dây sạc"],
  [/sac du phong|pin du phong/, "sạc dự phòng"], [/cu sac|bo sac|sac nhanh/, "củ sạc"],
  [/tai nghe/, "tai nghe"], [/\bsim\b/, "SIM"], [/ve sinh/, "vệ sinh máy"],
  [/ep kinh/, "ép kính"], [/phan mem|backup/, "cài phần mềm"],
];

/** Trích intent + thực thể cố định từ chữ (migrate bộ nhớ cũ / fallback). */
function heuristicStructure(raw: string, dataset?: RobotSkuDataset): { intent: RobotIntent; model: string; items: string[]; navLabel: string; extra: string } {
  const text = stripRobotInvisibles(raw);
  const p = plain(text);
  const model = safeEntity(detectModel(text), dataset);
  const parts = PART_TYPES.filter((t) => t.re.test(p)).map((t) => t.name.toLowerCase());
  const accessories = ACCESSORY_LABELS.filter(([re]) => re.test(p)).map(([, label]) => label);
  const nav = NAV.find((n) => n.re.test(p));
  let intent: RobotIntent = "unknown";
  if (/bao hanh/.test(p) && /sap het|tra|kiem tra/.test(p)) intent = "query-warranty";
  else if (/\b(thong bao|viec can lam|yeu cau khach)\b/.test(p)) intent = "query-notifications";
  else if (/^(tro giup|giup|help)$/.test(p)) intent = "help";
  else if (/^(mo|di toi|vao|chuyen)\b/.test(p) && nav) intent = "navigate";
  else if (/cong no|con no|khach no|ai no/.test(p) && !/\b(ban|thay|sua|tao|lap)\b/.test(p) && !parts.length) intent = "query-debt";
  else if (/doanh thu|bao cao|so quy/.test(p) && !/\b(chi|thu|ban|nhap|thay|sua)\b/.test(p)) intent = "query-report";
  else if (/sap het|het hang|ton thap/.test(p)) intent = "query-low-stock";
  else if (!isSalePhonePhrase(p) && (/\b(ghi thu|ghi chi)\b/.test(p) || /^(chi|thu)\b/.test(p) || isInventoryCashPhrase(p))) intent = "cash-draft";
  else if (/\bnhap\b/.test(p)) intent = "import";
  else if (/\b(thu tien|chi tien|chi phi|dien nuoc|tien dien|tien nuoc)\b/.test(p)) intent = "cash-draft";
  else if (/\bban\b/.test(p) && (model || /dien thoai/.test(p)) && !accessories.length) intent = "sale-phone";
  else if (/\bban\b/.test(p)) intent = "sale-accessory";
  else if (/\b(tao|lap)\s+phieu\b/.test(p) || /\b(thay|sua|ep|kiem tra)\b/.test(p) || parts.length) intent = "ticket";
  else if (/\b(hoi|con bao nhieu)\b/.test(p) || (/\b(gia|ton)\b/.test(p) && (model || accessories.length || parts.length))) intent = /ton|con bao nhieu/.test(p) ? "query-stock" : "query-price";
  else if (/\b(mo|di toi|vao|xem|chuyen)\b/.test(p) && nav) intent = "navigate";
  const items = intent === "ticket" ? parts : [...accessories, ...parts];
  let extra = "";
  if (intent === "cash-draft") {
    const cat = isInventoryCashCategory(p) ? "nhập hàng"
      : /chi phi van hanh|dien nuoc|tien dien|tien nuoc|thue|luong|mat bang|internet/.test(p) ? "chi phí vận hành"
      : /\bvon\b/.test(p) ? "vốn" : "";
    extra = `ghi ${cashKindIn(p)}${cat ? ` ${cat}` : ""}`;
  } else if (intent === "import") {
    extra = skuIn(text, dataset);
  } else if (intent === "navigate") extra = nav?.label ?? "";
  return { intent, model, items: [...new Set(items)], navLabel: nav?.label ?? "", extra };
}

function templateFor(intent: RobotIntent, model: string, items: string[], extra = "", dataset?: RobotSkuDataset): string {
  const m = safeEntity(model, dataset);
  const list = items.map((x) => safeEntity(x, dataset)).filter(Boolean);
  switch (intent) {
    case "ticket":
      return `tạo phiếu${m ? ` ${m}` : ""}${list.length ? ` thay ${list.join(" + thay ")}` : " sửa chữa"}`;
    case "sale-phone": return `bán điện thoại${m ? ` ${m}` : ""}`;
    case "sale-accessory": return `bán ${list.length ? list.join(" và ") : "phụ kiện"}${m && !list.join(" ").includes(m) ? ` ${m}` : ""}`;
    case "import": { const sku = extra ? matchDatasetSku(extra, dataset) : ""; return `nhập ${m || list[0] || "kho"}${sku && skuKey(sku) === skuKey(extra) ? ` mã ${sku}` : ""}`; }
    case "cash-draft": return extra || "ghi chi";
    case "query-price": return `hỏi giá ${[...list, m].filter(Boolean).join(" ") || "sản phẩm"}`;
    case "query-stock": return `hỏi tồn ${[...list, m].filter(Boolean).join(" ") || "sản phẩm"}`;
    case "navigate": return `mở ${extra || "Tổng quan"}`;
    case "unknown": return `lệnh chưa nhận diện${m ? ` ${m}` : ""}${list.length ? ` ${list.join(" ")}` : ""}`;
    default: return INTENT_LABEL[intent];
  }
}

const CASH_CATEGORY_LABEL: Record<string, string> = {
  operating: "chi phí vận hành", inventory_purchase: "nhập hàng", capital: "vốn", other: "",
};

/** Dựng mục bộ nhớ cấu trúc từ kết quả Robot — không chạm nguyên văn. */
export function buildRobotMemoryEntry(result: RobotResult, rawCommand = "", at = Date.now(), dataset?: RobotSkuDataset): RobotMemoryEntry {
  const intent = result.intent;
  let model = "";
  let items: string[] = [];
  let extra = "";
  const draft = result.draft;
  if (draft?.type === "ticket") {
    model = detectModel(draft.ticket.model);
    items = draft.ticket.parts.map((part) => {
      const fixed = PART_TYPES.find((t) => plain(part.name).startsWith(plain(t.name)));
      if (fixed) return fixed.name.toLowerCase();
      const short = model && part.name.includes(model) ? part.name.replace(model, "") : part.name;
      const s = safeEntity(short, dataset);
      return s ? s[0].toLowerCase() + s.slice(1) : "";
    }).filter(Boolean);
    const fault = FAULTS.map(([, v]) => v).find((v) => draft.ticket.fault.includes(v));
    if (fault) items = [...items, fault.toLowerCase()];
  } else if (draft?.type === "sale-accessory") {
    items = [...draft.items.map((x) => safeEntity(x.name, dataset)), ...draft.serviceLines.map((x) => safeEntity(x.name, dataset))].filter(Boolean);
  } else if (draft?.type === "sale-phone") {
    model = detectModel(draft.model) || detectModel(draft.name);
  } else if (draft?.type === "import") {
    model = detectModel(draft.model);
    if (!model && draft.existingProductId) items = [safeEntity(draft.name, dataset)].filter(Boolean);
    const hitSku = matchDatasetSku(draft.sku, dataset);
    if (hitSku && skuKey(hitSku) === skuKey(draft.sku)) extra = hitSku;
  } else if (draft?.type === "cash") {
    const cat = CASH_CATEGORY_LABEL[draft.category] ?? "";
    extra = `ghi ${draft.kind}${cat ? ` ${cat}` : ""}`;
    items = cat ? [cat] : [];
  } else if (intent === "navigate") {
    extra = result.navigate?.label ?? "";
  }
  if (!model && !items.length && !extra) {
    const h = heuristicStructure(rawCommand, dataset);
    model = h.model;
    items = h.items;
    extra = h.extra;
  }
  const entities = [...new Set([model, ...items, extra && intent === "import" ? extra : ""].filter(Boolean))];
  return { text: templateFor(intent, model, items, extra, dataset), at, intent, entities };
}

/** Nhật ký cấu trúc: mẫu lệnh + intent + trạng thái, không đáp án/tiền/tên. */
export function buildRobotLogLine(result: RobotResult, rawCommand = "", dataset?: RobotSkuDataset): string {
  const entry = buildRobotMemoryEntry(result, rawCommand, Date.now(), dataset);
  const count = result.draft?.type === "ticket" ? ` · ${result.draft.ticket.parts.length} linh kiện`
    : result.draft?.type === "sale-accessory" ? ` · ${result.draft.items.length + result.draft.serviceLines.length} món` : "";
  return `${entry.text} → ${INTENT_LABEL[result.intent]} · ${result.ok ? "đã nhận diện" : "cần kiểm tra"}${count}`;
}

/** Dựng lại mục bộ nhớ từ nội dung: intent/thực thể suy lại bằng
 * whitelist, không tin intent/text/entities đã lưu (dữ liệu cũ có thể
 * chứa nguyên văn nhạy cảm gắn nhãn intent hợp lệ). */
function rebuildMemoryEntry(rawText: string, at: number, dataset?: RobotSkuDataset): RobotMemoryEntry {
  const h = heuristicStructure(rawText, dataset);
  const entities = [...new Set([h.model, ...h.items, h.intent === "import" ? h.extra : ""].filter(Boolean))];
  return { text: templateFor(h.intent, h.model, h.items, h.extra, dataset), at, intent: h.intent, entities };
}


// --- Ghi nhanh / ghi chú thu-chi: CHỈ cấu trúc whitelist ---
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

const CASH_CATEGORY_BY_LABEL: Record<string, string> = {
  operating: "chi phí vận hành", inventory_purchase: "nhập hàng",
  capital: "vốn", other: "khác",
  "chi phí vận hành": "chi phí vận hành", "nhập hàng": "nhập hàng",
  "vốn": "vốn", "khác": "khác",
};

function structuredSku(text: string, dataset?: RobotSkuDataset): string {
  // Chỉ SKU khớp dataset thật mới được lưu (mọi dấu nối/case chuẩn hoá
  // về SKU canonical trong kho); token hoa lạ bị bỏ hẳn.
  return matchDatasetSku(text, dataset);
}

function structuredModel(text: string): string {
  // Mọi dấu nối lạ giữa hãng/model đều thành khoảng trắng trước khi
  // khớp whitelist hãng+model (iPhone*13, Vivo*X43, iPhone_13).
  const spaced = text.replace(/[^\p{L}\p{N}\s]+/gu, " ");
  const model = detectModel(spaced);
  if (model) return model;
  const frag = plain(spaced).match(/\b(1[0-9])\s+(pro\s+max|pro|plus|ultra|mini)\b/);
  return frag ? `${frag[1]} ${titleName(frag[2])}` : "";
}

function structuredParts(p: string, model: string): string[] {
  const found: Array<{ label: string; at: number }> = [];
  const add = (label: string, at: number) => {
    if (at >= 0 && !found.some((x) => x.label === label)) found.push({ label, at });
  };
  for (const t of PART_TYPES) {
    if (t.pin) {
      // "pin" chỉ là linh kiện khi ngữ cảnh sửa/linh kiện rõ; nhãn
      // passcode "pin ab*1" không thành linh kiện pin.
      const m = p.match(/\b(thay|lap|sua|ep)\s+pin\b|\bpin\s+(chai|yeu|phong|tut|con|zin|chinh hang)\b|\bdung luong pin\b|\bpin\s+(iphone|samsung|galaxy|pixel|redmi|xiaomi|oppo|vivo|realme)\b|\bpin\s+1[0-9]\s+(pro|max|plus|ultra|mini)\b|(?:^|·)\s*pin\s*(?:·|$)/);
      if (m?.index !== undefined) add("pin", m.index);
      continue;
    }
    if (t.name === "Vỏ máy") {
      const m = p.match(/\bvo may\b/);
      if (m?.index !== undefined) add("vỏ máy", m.index);
      continue;
    }
    const m = p.match(t.re);
    if (m?.index !== undefined) add(t.name.toLowerCase(), m.index);
  }
  for (const [re, label] of ACCESSORY_LABELS) {
    const m = p.match(re);
    if (m?.index !== undefined) add(label, m.index);
  }
  void model;
  return found.sort((a, b) => a.at - b.at).slice(0, 6).map((x) => x.label);
}

function structuredAppointment(text: string, p: string): string {
  const ctx = (at: number, len: number) =>
    /\b(hen|tra may|lay may|giao may|nhan may|tra|lay|giao)\b/.test(
      p.slice(Math.max(0, at - 28), at) + " " + p.slice(at + len, at + len + 18));
  let date = "";
  let dateAt = -1;
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?(?!\d)/g)) {
    const d = Number(m[1]); const mo = Number(m[2]);
    if (d < 1 || mo < 1 || mo > 12 || d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]) continue;
    if (m[3] && m[3].length === 4 && !/^20\d\d$/.test(m[3])) continue;
    if (!ctx(m.index, m[0].length)) continue;
    date = `${String(d).padStart(2, "0")}/${String(mo).padStart(2, "0")}${m[3] ? `/${m[3].length === 2 ? `20${m[3]}` : m[3]}` : ""}`;
    dateAt = m.index;
    break;
  }
  let time = "";
  for (const m of text.matchAll(/(?<!\d)(\d{1,2}):(\d{2})(?!\d)/g)) {
    const h = Number(m[1]); const mi = Number(m[2]);
    if (h > 23 || mi > 59) continue;
    const nearDate = dateAt >= 0 && Math.abs(m.index - dateAt) <= 16;
    if (!nearDate && !ctx(m.index, m[0].length)) continue;
    time = `${String(h).padStart(2, "0")}:${m[2]}`;
    break;
  }
  if (date || time) return `hẹn ${[date, time].filter(Boolean).join(" ")}`;
  if (/\bngay mai\b|\bhen mai\b|\bmai hen\b|\bmai\s+(lay|tra|giao)\b/.test(p)) return "hẹn ngày mai";
  if (/\bhen hom nay\b|\bhom nay\s+(lay|tra|giao)\b/.test(p)) return "hẹn hôm nay";
  return "";
}

/**
 * Trích cấu trúc whitelist duy nhất cho ghi nhanh + ghi chú thu/chi.
 * Mọi token ngoài whitelist (chữ tự do, số, số viết chữ, script lạ,
 * passcode/SĐT/IMEI/tiền/tên) bị bỏ hẳn, không placeholder, không
 * nguyên văn. Đầu ra idempotent: nạp lại vẫn nguyên cấu trúc.
 */
export function buildRobotStructuredNote(
  raw: string,
  opts?: { cashKind?: "thu" | "chi"; category?: string; dataset?: RobotSkuDataset },
): RobotStructuredNote {
  const text = stripRobotInvisibles(raw);
  const p = plain(text);
  const model = structuredModel(text);
  const sku = structuredSku(text, opts?.dataset);
  const textNoSku = text.replace(/(?<![A-Za-z0-9])[A-Z]{2,}(?:[^A-Za-z0-9\s]+[A-Z0-9]+)+(?![A-Za-z0-9])/g, " ");
  const parts = structuredParts(plain(textNoSku), model);
  const appointment = structuredAppointment(text, p);
  const h = heuristicStructure(text, opts?.dataset);

  let intent: RobotIntent = h.intent;
  // "ghi chi nhập hàng" là thu/chi danh mục nhập hàng, không phải nhập kho.
  if (!isSalePhonePhrase(p) && (/\bghi (thu|chi)\b/.test(p) || /^(chi|thu)\b/.test(p) || isInventoryCashPhrase(p))) intent = "cash-draft";
  // Phiếu chỉ khi có động từ nghiệp vụ; linh kiện trần là ghi nhanh.
  if (intent === "ticket" && !/\b(tao|lap)\s+phieu\b|\b(thay|sua|ep|kiem tra)\b/.test(p)) intent = "unknown";
  if (/\btien do phieu\b/.test(p)) intent = "query-ticket";
  else if (/\bphieu dang sua\b/.test(p)) intent = "query-tickets";
  else if (/\bhoi gia\b/.test(p)) intent = "query-price";
  else if (/\bhoi ton\b/.test(p)) intent = "query-stock";

  const cashKind: "thu" | "chi" | null = opts?.cashKind
    ?? (intent === "cash-draft" ? cashKindIn(p) : null);
  let category = "";
  if (cashKind) {
    intent = "cash-draft";
    category = (opts?.category ? CASH_CATEGORY_BY_LABEL[opts.category] : "")
      || (isInventoryCashCategory(p) ? "nhập hàng"
        : /chi phi van hanh|dien|nuoc|thue|luong|mat bang|internet/.test(p) ? "chi phí vận hành"
        : /\bvon\b|gop von/.test(p) ? "vốn" : "khác");
  }

  const head = cashKind ? `ghi ${cashKind}`
    : intent === "navigate" ? `mở ${h.navLabel || "Tổng quan"}`
    : intent === "unknown" ? "ghi nhanh"
    : INTENT_LABEL[intent];
  const entities = [...new Set([
    ...(cashKind && category ? [category] : []),
    ...(model ? [model] : []),
    ...(sku ? [sku] : []),
    ...parts,
    ...(appointment ? [appointment] : []),
  ])];
  return {
    text: [head, ...entities].join(" · "),
    intent: intent === "unknown" ? "note" : intent,
    cashKind, category, model, sku, parts, appointment, entities,
  };
}

/** Ghi chú thu/chi Robot: chỉ loại thu/chi + danh mục + whitelist. */
export function buildRobotCashNote(kind: "thu" | "chi", category: string, raw: string, dataset?: RobotSkuDataset): string {
  return buildRobotStructuredNote(raw, { cashKind: kind, category, dataset }).text;
}

/** Thêm mục bộ nhớ cấu trúc — không cắt/ngắt danh sách ở bất kỳ số nào. */
export function appendRobotMemoryEntry(list: readonly RobotMemoryEntry[], entry: RobotMemoryEntry, dataset?: RobotSkuDataset): RobotMemoryEntry[] {
  return [rebuildMemoryEntry(entry?.text ?? "", entry?.at ?? Date.now(), dataset), ...list];
}

/** Migrate bộ nhớ cũ sang cấu trúc, giữ đủ số mục, dựng lại mọi template. */
export function migrateRobotMemoryEntries(list: readonly RobotMemoryEntry[], dataset?: RobotSkuDataset): RobotMemoryEntry[] {
  return list.map((e) => rebuildMemoryEntry(e?.text ?? "", e?.at ?? Date.now(), dataset));
}

/** Ghi nhanh: chỉ lưu cấu trúc whitelist, không nguyên văn, không giới hạn. */
export function appendRobotQuickNote(list: readonly RobotMemoryEntry[], text: string, at = Date.now(), dataset?: RobotSkuDataset): RobotMemoryEntry[] {
  if (!stripRobotInvisibles(text).trim()) return [...list];
  const note = buildRobotStructuredNote(text, { dataset });
  return [{ text: note.text, at, intent: note.intent, entities: note.entities }, ...list];
}

/** Migrate ghi nhanh cũ sang cấu trúc, giữ đủ số mục, không tin intent/entities cũ. */
export function migrateRobotQuickNotes(list: readonly RobotMemoryEntry[], dataset?: RobotSkuDataset): RobotMemoryEntry[] {
  return list.map((e) => {
    const note = buildRobotStructuredNote(e?.text ?? "", { dataset });
    return { text: note.text, at: e?.at ?? Date.now(), intent: note.intent, entities: note.entities };
  });
}

/**
 * Tương thích cũ: chỉ dùng cho ghi nhanh. Lệnh Robot phải đi qua
 * buildRobotMemoryEntry + appendRobotMemoryEntry (cấu trúc), không qua đây.
 */
export function appendRobotMemory(list: readonly RobotMemoryEntry[], text: string, at = Date.now(), dataset?: RobotSkuDataset): RobotMemoryEntry[] {
  return appendRobotQuickNote(list, text, at, dataset);
}

// --- Trung tâm thông báo + bảng phiếu + báo cáo nhanh (dữ liệu thật) ---
export interface RobotNotification {
  id: string;
  title: string;
  sub: string;
  route: string;
  kind: "bot-draft" | "ticket-waiting" | "debt" | "low-stock" | "warranty" | "waiting-part";
}

export function buildRobotNotifications(ctx: RobotContext): RobotNotification[] {
  const { dataset, isAdmin } = ctx;
  const out: RobotNotification[] = [];
  for (const d of dataset.botDrafts ?? []) {
    if (d.status === "open") out.push({ id: `bot-order-${d.id}`, kind: "bot-draft", title: `Yêu cầu mua hàng chờ xác nhận · ${formatVnd(d.total)}`, sub: d.customerName || "Khách", route: "/(tabs)/sales" });
  }
  for (const d of dataset.botTicketDrafts ?? []) {
    if (d.status === "open") out.push({ id: `bot-ticket-${d.id}`, kind: "bot-draft", title: `Phiếu nháp khách gửi · ${d.model}`, sub: d.customerName || "Khách", route: "/(tabs)/sales" });
  }
  for (const t of dataset.tickets) {
    if (t.status === "sua_xong") out.push({ id: `wait-${t.id}`, kind: "ticket-waiting", title: `${t.customerName} · ${t.model}`, sub: "Sửa xong, chờ khách lấy máy (chưa phải nợ)", route: "/(tabs)/repairs" });
    if (t.status === "cho_linh_kien") out.push({ id: `part-${t.id}`, kind: "waiting-part", title: `${t.customerName} · ${t.model}`, sub: "Đang chờ linh kiện", route: "/(tabs)/repairs" });
    if (t.warrantyUntil) {
      const days = Math.round((Date.parse(t.warrantyUntil) - Date.parse(todayYmd())) / 86_400_000);
      if (days >= 0 && days <= 30) out.push({ id: `bh-${t.id}`, kind: "warranty", title: `${t.customerName} · ${t.model}`, sub: `Bảo hành sắp hết ${t.warrantyUntil} (còn ${days} ngày)`, route: "/(tabs)/repairs" });
    }
  }
  for (const r of buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash)) {
    out.push({ id: `debt-${r.id}`, kind: "debt", title: `${r.customerName} · còn nợ ${formatVnd(r.amount)}`, sub: r.dueDate ? `Hẹn trả ${r.dueDate}` : r.sub, route: "/(tabs)/customers" });
  }
  if (isAdmin) {
    for (const x of lowStockItems(dataset.products)) {
      out.push({ id: `low-${x.id}`, kind: "low-stock", title: `${x.name} còn ${x.qty}`, sub: "Tồn kho sắp hết", route: "/(tabs)/inventory" });
    }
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
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((t) => {
      const sum = summarizeTicketPayment(t, dataset.orders, dataset.cash, linkMap);
      return {
        id: t.id, customerName: t.customerName, model: t.model,
        status: TICKET_STATUS_LABELS[t.status], total: sum.totalDue, paid: sum.paidTotal,
        remaining: sum.balanceDue,
        remainingLabel: t.status === "da_tra" ? "Còn nợ" : "Còn lại dự kiến",
      };
    });
}

export function buildRobotQuickReport(ctx: RobotContext): string {
  const { dataset, isAdmin } = ctx;
  const open = dataset.tickets.filter((t) => !["da_tra", "cancelled"].includes(t.status)).length;
  const waiting = dataset.tickets.filter((t) => t.status === "sua_xong").length;
  const debt = buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash).reduce((s, r) => s + r.amount, 0);
  const botWaiting = (dataset.botDrafts ?? []).filter((d) => d.status === "open").length
    + (dataset.botTicketDrafts ?? []).filter((d) => d.status === "open").length;
  if (!isAdmin) {
    return `Báo cáo nhanh: phiếu đang mở ${open}, chờ khách lấy ${waiting}, công nợ điện thoại/phiếu ${formatVnd(debt)}, yêu cầu khách chờ xác nhận ${botWaiting}. Doanh thu/vốn/lời chỉ ADMIN.`;
  }
  const dash = computeDashboardSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, ctx.period);
  const low = lowStockItems(dataset.products).length;
  return `Báo cáo nhanh kỳ đang chọn: doanh thu thực hiện ${formatVnd(dash.realizedRevenue)}, đã thu thật ${formatVnd(dash.cashCollectedNet)}, lãi ròng ${formatVnd(dash.netProfit)}, công nợ ${formatVnd(dash.debtTotal)}, phiếu đang mở ${open}, chờ lấy ${waiting}, sắp hết ${low} mặt hàng, yêu cầu khách chờ ${botWaiting}.`;
}
