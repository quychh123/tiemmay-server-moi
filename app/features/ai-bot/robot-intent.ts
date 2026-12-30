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
import { EXCEL_SAFETY_TEXT, isExcelImportCommand } from "./excel-import";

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
  | { type: "sale-phone"; productId: string | null; sku?: string; name: string; model: string; imei: string; customerName: string; customerPhone: string; total: number; paid: number; debt: number; dueDate: string | null; discount: number; items?: RobotSaleItem[]; serviceLines?: Array<{ name: string; price: number; cost: number; qty: number }> }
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
  /** Hiện vốn/lời: ADMIN và không ở chế độ quầy (useShowCost). Thiếu
   * thì theo isAdmin (test cũ). Quyền hành động (ghi quỹ/nhập kho/màn
   * ADMIN) vẫn theo isAdmin — chế độ quầy chỉ giấu vốn/lời hiển thị. */
  showCost?: boolean;
}
const showCostOf = (ctx: RobotContext) => ctx.showCost ?? ctx.isAdmin;

export const plain = (s: unknown) => normalizeText(s).replace(/\s+/g, " ").trim();

/** Tiền tố bao quanh câu lệnh (prompt 30/12): Nghiệp vụ:/Lệnh:/Yêu
 * cầu:/Nội dung: có dấu hoặc không dấu, lặp nhiều lớp, đều bỏ qua
 * trước khi phân tích — tiền tố không phải ý nghiệp vụ, không được
 * làm hỏng nhận diện SKU/intent hay bị residual gate chặn. Chỉ bóc
 * ở đầu câu; "lệnh" trần (hỏi trợ giúp) không có dấu hai chấm thì
 * giữ nguyên. Sau khi bóc mà trống = chưa có nội dung lệnh. */
const COMMAND_PREFIX_RE = /^\s*(?:(?:nghiệp\s*vụ|nghiep\s*vu|yêu\s*cầu|yeu\s*cau|nội\s*dung|noi\s*dung)\s*(?:[:：\-–—]\s*|$)|(?:lệnh|lenh)\s*[:：\-–—]\s*)/i;
export function stripRobotCommandPrefix(text: unknown): string {
  let out = stripRobotInvisibles(String(text ?? "")).trim();
  for (let i = 0; i < 6; i++) {
    const next = out.replace(COMMAND_PREFIX_RE, "").trim();
    if (next === out) break;
    out = next;
  }
  return out;
}
export const hasRobotCommandPrefix = (text: unknown): boolean =>
  COMMAND_PREFIX_RE.test(stripRobotInvisibles(String(text ?? "")).trim());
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
/** Họ giảm giá MỘT mẫu dùng chung mọi đường (máy/giỏ/phiếu/khớp
 * catalog/bỏ cụm tiền/SL): giảm/bớt/hạ/chiết khấu/sale/off/khuyến
 * mãi/ưu đãi + (giá) + CHUỖI BỔ NGỮ BẤT KỲ tối đa 4 token (kịch
 * sàn/sập sàn/chút đỉnh/hết cỡ/cực sốc/tới bến/không phanh...) +
 * (giá) + số tiền/% là khoản giảm thật (checker V13: bổ ngữ ngoài
 * danh sách cũ từng không áp giảm, số giảm đọc thành giá ghi).
 * Bổ ngữ không nuốt token cấu trúc khác: còn/xuống/thành (giá cuối
 * "giảm còn 500k" không phải giảm 500k), thanh toán/khách/nợ/hẹn/
 * kèm/tặng, danh từ món/máy/phiếu — "sale ốp lưng 90k" không thành
 * giảm 90k. "giảm cho khách/chị Lan 500k" là giảm cho người đó. */
const DISCOUNT_MOD_STOP = "giat|con|xuong|thanh|ra|ve|den|tra|thu|dua|gui|nhan|ck|chuyen|khoan|mat|no|hen|kem|tang|va|roi|op|lung|cuong|luc|cu|cap|tai|nghe|sac|sim|pin|man|hinh|loa|camera|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|honor|pixel|may|dien|thoai|phieu|mon|ban|nhap|tao|lap|ghi|chi|sua|thay|mo|them vao|cho";
const DISCOUNT_SRC = `(?:giam gia|bot gia|ha gia|chiet khau|khuyen mai|uu dai|xa hang|xa kho|thanh ly|don kho|giam|bot|ha|sale|off)(?:\\s+gia)?(?:\\s+cho\\s+(?:khach|anh|chi|em|co|chu|bac)(?:\\s+(?!(?:giat|con|xuong|thanh|ra|den|tra|thu|dua|gui|nhan|ck|chuyen|khoan|mat|no|hen|kem|tang|va|roi|op|lung|cuong|luc|cu|cap|tai|nghe|sac|sim|pin|man|hinh|loa|camera|may|dien|thoai|phieu|mon|ban|nhap|tao|lap|ghi|chi|sua|thay|mo|cho)\\b)[a-z]+){0,3}|\\s+cho(?:\\s+(?!(?:tra|thu|kem|tang|no|hen|con|xuong|thanh)\\b)[a-z]+){1,5})?(?:\\s+(?:thu hoi von|hoi von|(?!(?:${DISCOUNT_MOD_STOP})\\b)[a-z]+)){0,4}(?:\\s+gia)?`;
/** "giảm giá 50k": nhãn giá đứng sau động từ giảm là khoản giảm,
 * tuyệt đối không đọc thành giá ghi 50k bỏ giảm (checker V8). */
function discountGiaContext(before: string): boolean {
  return new RegExp(`\\b${DISCOUNT_SRC}\\s*$`).test(before);
}
function labelMoneyGuard(label: string, rest: string): boolean {
  // "bán cho khách 1 dây sạc": số nhỏ trước tên món là số lượng, không phải giá.
  if (/^\d{1,2}\s+(day sac|cap sac|cuong luc|sim|tai nghe|cu sac|bo sac|sac du phong|pin|iphone|samsung|xiaomi)\b/.test(rest)) return false;
  if (label === "khach" && /^(tra sau|no|quen|le|vang lai|hen|can|muon|lay|mai|tra truoc|dat coc|coc|dua|gui|nhan|chuyen khoan|ck|tra|thu|thanh toan|bu|nop|dong|ung|da|chua|khong|ko)\b/.test(rest)) return false;
  if (label === "gia" && /^(goc|von|nhap|thanh|mua|si)\b/.test(rest)) return false;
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
    // Nhập kho có món/số lượng rõ + "và ghi chi/thu ..." là HAI ý
    // (nhập kho + ghi quỹ), không phải quỹ nhập hàng một ý: để đa ý
    // chặn tách lệnh, không nuốt ý nhập kho (checker audit 28/12).
    if (/\bnhap(?:\s+kho|\s+them)?\s+\d/.test(p)
      || /\b(?:va|roi|dong thoi|cung luc|song song)\s+ghi\s+(?:chi|thu)\b/.test(p)) return false;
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
function isSalePhonePhrase(p: string, dataset?: StoreDataset): boolean {
  return /\bban\b/.test(p)
    && (/dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|huawei|honor|oneplus|nokia|tecno|infinix|asus|sony|google|pixel|motorola|nothing|iqoo|poco|sharp|lg|htc|zte|nubia|redmagic|lenovo|meizu|itel|vsmart|bphone/.test(p)
      || Boolean(dataset && warehouseModelIn(dataset, p)))
    && !/phu kien|cuong luc|day sac|cap sac|sim|ve sinh/.test(p);
}
/** Động từ tiền đã thu: trả/thu/thanh toán + đưa/gửi/nhận/chuyển
 * khoản/ck. Chỉ thành paid khi đi với trước/đủ/hết/số tiền rõ —
 * "nhận máy/gửi phiếu/đưa vào giỏ/chuyển khoản" (phương thức) trần
 * không phải tiền đã thu. */
const PAID_VERB = "(?:thanh toan|chuyen khoan|khach tra|tra|thu|dua|gui|nhan|ck|bu|nop|dong)";
const PAID_FILLER = "(?:(?:tien mat|mot phan|tien|truoc|du|het)\\s+){0,2}";
const PAID_AMOUNT = "(-?\\d+\\s*tr\\d{1,6}(?![a-z0-9])|-?\\d[\\d.,]*\\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|-?\\d{1,3}(?:[.,]\\d{3})+(?![a-z0-9])|-?\\d{4,}(?![a-z0-9])|-?\\d{3}(?![a-z0-9/]))";
/** Phủ định tu từ CẤU TRÚC mọi phrasing (checker V14: mắc công gì/hà
 * tất/cần-mắc-tội-việc quái gì/hà cớ từng bán lặng máy hai): [từ bất
 * kỳ +] quái (gì/chi), họ danh/động từ tu từ + gì/chi (cần/mắc/tội/
 * việc/cớ/lý/mắc mớ/mắc công/tốn công/mất công/phí công/tội tình/
 * dại/ngu/làm/cần thiết/ích/lợi/đáng/nên/hư/phiền/rắc rối gì-chi),
 * hà tất/hà cớ/hà cần/hà đáng/hà nên, hơi đâu, sao phải + phủ định
 * thường. MỘT nguồn cho biên segment KEM, paidVerbNegated,
 * isFullPayPhrase và strip thu nợ — các danh sách không lệch nhau. */
const NEG_HEAD_PLAIN = "(?:(?:chuyen|khi|quai quy|the|tro) (?:gi|chi)|(?:[a-z]+ ){0,2}quai(?: (?:gi|chi))?|(?:lo|so|ngai|tiec|uong|ban tam|phan van|do du|e ngai|lo lang|so hai|tiec nuoi|met|kho|buon|ranh|dien|ngoc|khung|chan|nan|tuc|gian|ham|tham|can|mac|toi|viec|co|ly|ly do|ha co|mac mo|mac cong|ton cong|mat cong|phi cong|toi tinh|dai|ngu|lam|can thiet|ich|loi|dang|nen|hu|phien|rac roi) (?:gi|chi)|(?:phi|mat|ton|hao|bo|lang phi|phung phi|uong) (?:cong suc|cong|suc|tien|thoi gian) (?:gi|chi)|ha (?:tat|co|can|dang|nen)|hoi dau|sao phai|khong|ko|chang|dung|mien|khoi|chua|cha|dau)";
const NEG_FILLER_PLAIN = "(?:can thiet|nhat thiet|bat buoc|viec gi|doi nao|lam gi|lam chi|cai gi|cai chi|the nao|can|phai|co|nen|he|bao gio|thiet|gi|chi|sao|ma|thi|dau|quai|vay|nua|chu|day|the|nhi|nhe|nha|ha|a|oi|roi|luon|cung|van|con|lai|dau ma|the ma|chu phai|chu sao|chu gi|kia|ho|co ma|day ma|kia ma)";
/** Phủ định/hẹn tương lai đứng ngay trước động từ tiền: chưa đưa 5tr,
 * hẹn ck 5tr không phải đã thu. */
function paidVerbNegated(p: string, index: number): boolean {
  // V40: "doi/the he/mau/ban dau", "gia cam dau" (dau = first/head)
  // plain trung "dau" (where) trong NEG_HEAD: che dau sau danh tu
  // mau/cam de khong nuot "tra du" dung sau khung lo/ton.
  p = p.replace(/\b(doi|the he|mau ma|mau|phien ban|ban|kieu dang|kieu|dong may|dong|cam|dang|form|thiet ke|giay|xang) dau\b/g, "$1 xmon");

  // "hộp đựng/bao đựng" plain trùng negator "đừng", tên "anh Dũng"
  // cũng vậy: che trước khi quét phủ định để "kèm hộp đựng trả đủ"
  // không mất trả đủ (builder V15 tự bắt).
  p = p.replace(/\b(khay|hop|bao|tui|gio|ke|thung) dung\b/g, "$1 xmon")
    .replace(/\b(anh|chi|em|co|chu|bac|khach) dung\b/g, "$1 xmon");
  const before = p.slice(Math.max(0, index - 48), index);
  const m = before.match(new RegExp(`\\b(${NEG_HEAD_PLAIN}|hen|se|sap)\\s+(?:(?:${NEG_FILLER_PLAIN})\\s+)*(da\\s+)?$`));
  if (!m) return false;
  // Hậu tố model "SE" (TCL 50 SE / iPhone SE trả trước 1tr) không
  // phải "sẽ" tương lai: "sẽ" thật đứng sau đại từ/chủ ngữ người
  // hoặc đầu câu, không đứng sau số/model.
  if (m[1] === "se") {
    const prevToken = before.slice(0, m.index).trimEnd().split(/\s+/).pop() || "";
    return !prevToken || /^(khach|anh|chi|em|co|chu|bac|minh|ho|no|toi|ban)$/.test(prevToken);
  }
  return true;
}
/** Trả đủ/thu đủ/thanh toán đủ/đưa đủ/gửi đủ/nhận đủ/chuyển khoản đủ/
 * ck đủ/trả hết/không nợ (kể cả không dấu): bán máy thu đủ tổng, nợ 0,
 * không bắt tên/SĐT. Phủ định "chưa/không ... đủ" không tính. */
function isFullPayPhrase(p: string): boolean {
  // V40: "doi/the he/mau/ban dau", "gia cam dau" (dau = first/head)
  // plain trung "dau" (where) trong NEG_HEAD: che dau sau danh tu
  // mau/cam de khong nuot "tra du" dung sau khung lo/ton.
  p = p.replace(/\b(doi|the he|mau ma|mau|phien ban|ban|kieu dang|kieu|dong may|dong|cam|dang|form|thiet ke|giay|xang) dau\b/g, "$1 xmon");
  p = p.replace(/\b(khay|hop|bao|tui|gio|ke|thung) dung\b/g, "$1 xmon")
    .replace(/\b(anh|chi|em|co|chu|bac|khach) dung\b/g, "$1 xmon");
  if (new RegExp(`\\b(?:${NEG_HEAD_PLAIN})\\s+(?:(?:${NEG_FILLER_PLAIN})\\s+)*(da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)(?:tien mat\\s+|tien\\s+)?(du|het|toan bo)\\b`).test(p)) return false;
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
    new RegExp(`\\b(?:tra truoc|dat tien truoc|dat truoc tien|tien dat truoc|dat coc truoc|coc truoc|tien coc truoc|dat coc|tien coc|coc|da thu|dua tien truoc|gui tien truoc|chuyen tien truoc|ung truoc|tam ung|dat truoc|giu truoc|chot truoc|giu hang|giu cho|tien giu cho)\\s*[:\\-]?\\s*${PAID_AMOUNT}`, "g"),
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
  const datRe = /\b(?:dat tien truoc|dat truoc tien|tien dat truoc|dat truoc|ung truoc|tam ung)\b\s*[:\-]?\s*(\S*)/g;
  for (const m of p.matchAll(datRe)) {
    if (paidVerbNegated(p, m.index)) continue;
    const token = (m[1] || "").replace(/[,.;)]+$/, "");
    if (!token || /^\d{1,2}\/\d{1,2}/.test(token) || !/^-?\d/.test(token)) return true;
  }
  const re = new RegExp(`\\b(?:da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)(?:tien\\s+)?truoc\\b\\s*[:\\-]?\\s*(\\S*)`, "g");
  for (const m of p.matchAll(re)) {
    if (paidVerbNegated(p, m.index)) continue;
    const token = (m[1] || "").replace(/[,.;)]+$/, "");
    if (!token || /^\d{1,2}\/\d{1,2}/.test(token) || !/^-?\d/.test(token)) return true;
  }
  return false;
}
/** Token chữ-số dính liền xN (X7/X9/X43) trong tên model là MỘT token
 * model, không tách số làm số lượng (checker V12: ốp Fable X7 từng
 * đọc SL 7 nạp ốp Fable ngắn ×4). xN chỉ là số lượng khi ở vị trí số
 * lượng rõ: đầu segment/sau động từ bán-nhập-kèm-thêm (x2 củ sạc),
 * cuối segment, hoặc ngay trước cụm thanh toán/khách/giảm/tiền/danh
 * từ món (củ sạc x2, ốp K4 x2 trả đủ). xN đứng giữa tên món, theo sau
 * là token mô tả/model (chống sốc/đen/Pro...) là token model giữ
 * nguyên mọi đường: qtyIn, khớp catalog, bỏ cụm tiền. */
const X_QTY_FOLLOW = new Set((
  "cai chiec bo mon gia tra thu dua gui nhan cho kem tang bieu va roi con no hen giam bot tien mat chuyen khoan ck " +
  "khach anh chi em co chu bac sdt von goc cong coc truoc du het sau ngay mai hom nay " +
  "cu day cap tai sac cuong op bao loa the adapter chuot pin man camera sim ve ep dien iphone ip samsung galaxy " +
  "xiaomi redmi oppo vivo realme huawei honor oneplus nokia tecno infinix asus sony google pixel motorola nothing " +
  "iqoo poco sharp lg htc zte nubia redmagic lenovo meizu itel vsmart bphone mieng tam tui den moc hop"
).split(" "));
const X_QTY_PREV_END = new Set((
  "sac nghe phong luc da bluetooth nho adapter chuot sim kinh trang den xanh do vang hong tim xam bac nau trong suot " +
  "ung ho do tay lup nhanh day cap cu bo tai op viettel mobifone vinaphone vietnamobile gmobile dan tui den moc hop dung pin man hinh loa camera mic ron rung vo soc xach deo khoa de"
).split(" "));
function isQtyXAt(p: string, index: number, tokenLength: number): boolean {
  const before = p.slice(0, index).trimEnd();
  const prev = before.split(/[\s,;(+]+/).filter(Boolean).pop() || "";
  if (!prev || /^(?:ban|nhap|kem|them|tang|bieu|lay|dua|cho|va|roi)$/.test(prev)) return true;
  // x0 là số lượng 0 ghi rõ (chặn), không phải token model X0.
  if (/^x\s*0+$/.test(p.slice(index, index + tokenLength))) return true;
  const rest = p.slice(index + tokenLength).trimStart();
  const next = (rest.split(/[\s,;]+/)[0] || "").replace(/[^a-z0-9]/g, "");
  if (!rest || /^[,.;:)\]]/.test(rest) || /^\d/.test(rest) || X_QTY_FOLLOW.has(next)) {
    // Cuối segment/trước cụm thanh toán: xN sau danh từ món/màu/đơn
    // vị/số là SL (củ sạc x2, ốp đen x2); xN sau token tên model lạ
    // (Fable X7, Arlo K4 kiểu X) là token model, không phải SL.
    return X_QTY_PREV_END.has(prev) || /\d/.test(prev);
  }
  return false;
}
/** Gỡ xN số lượng thật khỏi chuỗi, giữ xN token model nguyên vẹn. */
function stripQtyXTokens(p: string): string {
  return p.replace(/\bx\s*(\d{1,3})\b/g, (m, _n, offset: number) =>
    isQtyXAt(p, offset, m.length) ? " " : m);
}
/** Số lượng xN thật đầu tiên trong segment, null nếu chỉ có xN model. */
function qtyXIn(p: string): number | null {
  for (const m of p.matchAll(/(?:^|[\s,;(+])x\s*\(?\s*(\d{1,3})\b/g)) {
    const at = (m.index ?? 0) + m[0].indexOf("x");
    if (isQtyXAt(p, at, m[0].length - (at - (m.index ?? 0)))) return Number(m[1]);
  }
  return null;
}
/** Bỏ các cụm không phải giá khách (tiền đã đưa/giảm/giá gốc/nợ/công/
 * SĐT/IMEI/model/dung lượng/ngày hẹn/số lượng/SKU) trước khi tìm số
 * trần giá khách, để "đưa 5tr/giảm 500k/128gb/hẹn 30/12" không thành giá. */
function stripMoneyClauses(p: string): string {
  let s = ` ${stripResolutionTokens(p)} `;
  const model = detectModel(p);
  if (model) s = s.split(plain(model)).join(" ");
  s = s
    .replace(/\+84\d{9}\b|\b0\d{9}\b|\b\d{15}\b/g, " ")
    .replace(/\biphone\d+[a-z]*\b|\bip\d+[a-z]*\b/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|mg|lit|ml|gb|tb|mah|wh|kw|w|cm|mm|km|hz|khz|mhz|ghz|mp|inch|dpi|fps|g|l|m)\b/g, " ")
    .replace(/\b\d+(?:v|a)\b/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*%/g, " ")
    .replace(new RegExp(`\\b(?:giam|bot|ha|chiet khau|khuyen mai|uu dai|sale|off)(?:\\s+gia)?(?:\\s+(?!(?:${QTY_WORD_RE}|phan)\\b)[a-z]+){0,5}\\s*[:\\-]?\\s*(?:${QTY_WORD_RE}|\\d+(?:[.,]\\d+)?)\\s*(?:%|phan tram\\b)`, "g"), " ")
    .replace(/\b(?:giam|bot|ha|chiet khau)(?:\s+gia)?\s+(?:\d+\s*\/\s*\d+(?:\s+gia)?|(?:mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)(?:\s+(?:mot|hai|ba|bon|tu|lam|sau|bay|tam|chin))?\s+phan\s+(?:mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)(?:\s+gia)?|(?:mot\s+)?nua(?:\s+(?:gia|tien))?)\b/g, " ")
    .replace(/\b(?:giam|bot|ha|chiet khau)(?:\s+gia)?(?:\s+[a-z]+){0,4}\s+\d+[.,]\d+\s*(?:gia|tien)\b/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ")
    .replace(/\b(?:bh|bao hanh|bao test)\s*\d+\s*(?:thang|nam|ngay)\b/g, " ")
    .replace(/\b\d+\s*(?:thang|nam|ngay)\b/g, " ")
    .replace(/\bnam\s+20\d{2}\b/g, " ")
    .replace(new RegExp(`\\b(?:${DISCOUNT_SRC}|don gia thanh nhap|gia thanh nhap|gia thanh mua vao|gia thanh|gia mua vao|don gia mua|chi phi mua vao|chi phi nhap kho|von mua vao|von thanh nhap|gia von mua|gia nhap kho|gia mua si|gia si nhap|don gia nhap|gia von nhap|chi phi nhap|don gia|gia von|gia goc|goc|von|gia nhap|gia mua|gia si|tien nhap kho|tien mua vao|tien nhap|tien mua|con no|khach no|tra truoc|dat coc truoc|coc truoc|tien coc truoc|dat coc|tien coc|coc|ung truoc|tam ung|dat truoc|giu truoc|chot truoc|giu hang|giu cho|tien giu cho|da thu|tien cong|cong)\\s*[:\\-]?\\s*(?:-?\\d+(?:[.,]\\d+)?\\s*(?:trieu|tr|k|dong|vnd|d|%)(?![a-z0-9])|-?\\d{1,3}(?:[.,]\\d{3})+(?![a-z0-9])|-?\\d{4,}(?![a-z0-9])|-?\\d{1,3}(?![a-z0-9%]))`, "g"), " ")
    .replace(new RegExp(`\\b(?:da\\s+)?${PAID_VERB}(?:\\s*[:\\-]\\s*|\\s+)${PAID_FILLER}[:\\-]?\\s*-?\\d[^\\s,;]*`, "g"), " ")
    .replace(/\b[a-z]{1,5}(?:[-_][a-z0-9]+)+\b/g, " ")
    .replace(/\bx\s*\d+\b/g, (m, offset, whole) => isQtyXAt(whole, offset, m.length) ? " " : m)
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
      // Token đơn vị thuộc tính trong tên món (200kg/500g/1.5lít/
      // 500ml/65W...) không phải tiền, không chặn họ hậu tố tiền
      // (checker V5: bàn cân 200kg từng chặn sai). Tiền hỏng thật
      // 100kxyz/11500k5 vẫn chặn như cũ.
      if (/^\d+(?:[.,]\d+)?(?:kg|mg|g|lit|l|ml|cm|mm|m|km|kw|w|mah|wh|gb|tb|mb|hz|khz|mhz|ghz|mp|inch|dpi|fps|lm|px|v|a|ohm|bit|kbps)$/.test(token)) continue;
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
      if (label === "gia" && discountGiaContext(p.slice(0, m.index))) continue;
      if (/^-?\d+(?:[.,]\d+)?\s*%/.test(rest)) continue;
      const mm = rest.match(new RegExp(`^${MONEY_RE.source}`, "i")) || rest.match(/^(\d{1,3})(?![a-z0-9%])/);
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
    .replace(/([A-Za-z])-(?=[A-Za-z0-9])/g, "$1\uE002");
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
  const m = stripResolutionTokens(p).replace(/\b0\d{9}\b/g, " ").replace(/\b\d{15}\b/g, " ")
    .match(/-?\d+\s*tr\d{1,6}(?![a-z0-9])|-?\d[\d.,]*\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|-?\d{1,3}(?:[.,]\d{3})+(?:\s*(?:trieu|tr|k|dong|d|vnd))?(?![a-z0-9])|-?\d{4,}\s*(?:dong|d|vnd)?(?![a-z0-9])/);
  return m ? parseMoneyToken(m[0].replace(/\s/g, "")) : null;
}

const QTY_ITEM_NOUN = "(?:den pin|tui chong nuoc|but cam ung|dong ho|thuoc do|so tay|kinh lup|cu sac|day sac|cap sac|bo sac|tai nghe|sac du phong|sac khong day|cuong luc|op lung|bao da|de sac|tui xach|tui chong soc|balo|gia do|loa|the nho|adapter|chuot|pin|man hinh|camera|chan sac|sim|ve sinh|ep kinh|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|tui deo|chan de|kep|gay|khay|dien thoai|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|huawei|honor|oneplus|nokia|tecno|infinix|asus|sony|google|apple|pixel|motorola|nothing|iqoo|poco|sharp|lg|htc|zte|nubia|redmagic|lenovo|meizu|itel|hmd|vsmart|masstel|mobell|wiko|bphone|kinh lung|vo may|mic|ron|rung|usb|phu kien|linh kien|dich vu|may|o cung|ssd|ram|den|mieng dan|tam dan|tui|day deo|moc khoa|ban phim|ban chai|tivi|quat|loa bluetooth|op|cu|cap|day|1[0-9] (?:pro max|pro|plus|mini))";
// Số đếm chữ tiếng Việt (không dấu sau plain): một..chín mươi chín.
// Chỉ đọc ở vị trí số lượng rõ (trước tên món / sau nhãn số lượng /
// sau động từ bán-nhập-kèm + tên món) để "năm 2026", "thứ hai",
// "bảo hành một năm" không thành số lượng.
const QTY_WORD_VALUES: Record<string, number> = {
  mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, sau: 6,
  bay: 7, tam: 8, chin: 9, muoi: 10,
};
/** MỘT họ nối đa ý dùng chung thật mọi đường (checker V11): định
 * nghĩa một lần dạng không dấu ở đây; đường plain (MULTI chặn quỹ/
 * mở/bán/phiếu, che SL) dùng trực tiếp, biên KEM trên văn bản gốc
 * dùng bản sinh không-phân-biệt-dấu từ chính chuỗi này
 * (diacriticInsensitiveSrc) — hai danh sách không thể lệch nhau nữa.
 * Đối xứng: chưa/không/chẳng/chả + nhắc/kể/tính/đề cập/nói/bao gồm
 * (+gì/đến/tới/cả), cộng + chuỗi thêm/với/cả/vào/luôn/nữa (+đó),
 * kèm + chuỗi theo/vào/luôn/thêm/cả (+đó), (thêm/còn) (một)
 * khoản/ý/phần nữa/khác, ngoài khoản/ý/phần đó/này (ra), bổ sung
 * (+thêm/vào/nữa/đó), thêm vào nữa/đó, kể/nhắc/nói/đề cập thêm,
 * ngoài ra (còn), không tính khoản. Quỹ↔quỹ nối họ này chặn tách;
 * giỏ nạp món nối họ này tách segment nạp đúng món, không chặn oan. */
const MULTI_CONN_PLAIN = "(?:(?:chua|khong|chang|cha) (?:nhac|ke|tinh|de cap|noi|bao gom)(?: gi)?(?: den| toi| ca)?|khong tinh khoan|(?:ke|nhac|noi|de cap) them|them vao (?:nua|do)|bo sung(?: (?:them|vao|nua))*(?: do)?|cong(?: (?:them|voi|ca|vao|luon|nua))+(?: do)?|kem(?: (?:theo|vao|luon|them|ca|san|ngay|lien|chung|cung|nua(?! (?:ta|lo|chuc|cap|doi)(?:\\s|$))))*(?: do)?|(?:(?:them|con) )?(?:mot )?(?:khoan|y|phan) (?:nua|khac(?: nua)?)|ngoai (?:khoan|y|phan) (?:do|nay)(?: ra)?|ngoai ra(?: con)?)";
/** Biên negator + chuỗi trợ từ tổ hợp bất kỳ + động từ tiền (checker
 * V11+V13): phủ định thường không/chẳng/đừng/miễn/khỏi/chưa/chả/đâu
 * VÀ phủ định tu từ cần gì/mắc gì/tội gì/việc gì/lý gì/cớ gì/mắc mớ
 * gì/tội tình gì/hà cớ gì/làm gì/dại gì/ngu gì/cần chi/mắc chi/việc
 * chi/hơi đâu (mà)/sao phải + chuỗi lặp bất kỳ cần thiết/nhất thiết/
 * bắt buộc/việc gì/đời nào/cần/phải/có/nên/hề/bao giờ/thiết/gì/chi/
 * sao/mà/thì + thu/lấy/tính/nhận/đòi (+thêm/nữa, +tiền), trả/đưa/
 * nộp/đóng/gửi (+thêm/nữa) + tiền, thanh toán/chuyển khoản (+tiền)
 * — máy thứ hai sau biên chặn tách từng IMEI, máy đầu giữ nguyên,
 * không bán máy hai lặng, cả có dấu/không dấu (bản KEM sinh từ
 * chính chuỗi này). */
const NEG_BOUNDARY_PLAIN = `(?:[^\\s]+ (?:cong suc|cong|suc|tien|thoi gian) (?:gi|chi)|[^\\s]+ (?:gi|chi)|${NEG_HEAD_PLAIN})(?: (?:${NEG_FILLER_PLAIN}))* (?:(?:thu|lay|tinh|nhan|doi|rut|gom|giu|xin|cam|vay|muon|ung|dem|kiem|soat|hot|vet|tum|nam|bat|quo|cao|rinh|cuom|chom|giat|om|vo)(?: (?:them|nua|lai))?(?: tien)?|(?:tra|dua|nop|dong|gui|chuyen|chi|phat|hoan|bu)(?: (?:them|nua|lai))? tien|(?:thanh toan|chuyen khoan)(?: tien)?)`;
const DIACRITIC_CLASSES: Record<string, string> = {
  a: "[aàáảãạăằắẳẵặâầấẩẫậ]", e: "[eèéẻẽẹêềếểễệ]", i: "[iìíỉĩị]",
  o: "[oòóỏõọôồốổỗộơờớởỡợ]", u: "[uùúủũụưừứửữự]", y: "[yỳýỷỹỵ]", d: "[dđ]",
};
/** Sinh regex không phân biệt dấu từ mẫu không dấu: mỗi nguyên âm/d
 * thành lớp chữ có dấu tương ứng, cấu trúc nhóm/giữ nguyên — một
 * nguồn duy nhất cho cả đường plain lẫn biên trên văn bản gốc. */
function diacriticInsensitiveSrc(plainSrc: string): string {
  return plainSrc.replace(/ /g, "\\s+")
    .replace(/[aeiouyd]/g, (ch) => DIACRITIC_CLASSES[ch]);
}
const QTY_WORD_RE = "(?:(?:chin muoi|tam muoi|bay muoi|sau muoi|nam muoi|bon muoi|ba muoi|hai muoi|muoi)(?: (?:mot|hai|ba|bon|tu|lam|sau|bay|tam|chin))?|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin)";
/** SL dẫn đầu segment mọi cách ghi: xN, N, N cái/chiếc/bộ/món, số
 * chữ, số chữ + cái — đứng trước danh từ phụ kiện là phụ kiện
 * (ốp/ví da...), không cướp thành máy trần (checker V13). */
const QTY_LEAD_SRC = `(?:nua\\s+(?:ta|lo|chuc)|(?:${QTY_WORD_RE}\\s+)?(?:ta|lo|chuc)|(?:${QTY_WORD_RE}\\s+)?(?:cap|doi)(?!\\s+sac\\b)|x\\s*\\d{1,3}|\\d{1,3}(?:\\s+(?:cai|chiec|bo|mon))?|${QTY_WORD_RE}(?:\\s+(?:cai|chiec|bo|mon))?)`;
function qtyWordValue(raw: string): number | null {
  const tokens = raw.trim().split(/\s+/);
  if (tokens.length === 1) return QTY_WORD_VALUES[tokens[0]] ?? null;
  if (tokens[0] === "muoi") return 10 + (QTY_WORD_VALUES[tokens[1]] ?? 0);
  if (tokens[1] === "muoi") {
    const tens = QTY_WORD_VALUES[tokens[0]];
    if (!tens || tens < 2) return null;
    return tens * 10 + (tokens[2] ? (QTY_WORD_VALUES[tokens[2]] ?? 0) : 0);
  }
  return null;
}
/** Số lượng âm/lẻ ghi rõ ở vị trí số lượng (nhập/bán/phiếu/giỏ/kèm):
 * "-5 dây sạc", "x(-2)", "qty -2", "số lượng = -2", "–2 củ sạc"
 * (en-dash), "- 3 củ sạc" (trừ cách số), "3.5 củ sạc", "2,5 cái",
 * lẻ chữ "hai phẩy năm củ sạc" / "2 cái rưỡi" / "nửa củ sạc" /
 * "một phần hai củ sạc" đều chặn, tuyệt đối không nuốt dấu trừ/cắt
 * lẻ thành số dương (checker V2+V3). Số thập phân thuộc tính/tiền
 * (dây 1.5m, củ 22.5W, adapter 3.5mm, giá 1.5tr, hai phẩy năm
 * triệu) không ở vị trí số lượng nên không bị chặn oan; kỳ/ngày
 * gạch nối (11-2026, 30-12) cũng không phải số lượng âm. */
function invalidQuantityValue(p: string): string | null {
  // En-dash/em-dash/dấu trừ Unicode đứng trước số là dấu âm như "-".
  // "nữa" trong cụm nối đa ý (một ý/khoản nữa, thêm nữa) và cụm giảm
  // (giảm/bớt nữa) không phải "nửa" số lượng lẻ: che cụm nối trước khi
  // quét SL để giỏ "một ý nữa cáp sạc" không chặn oan (builder V11).
  const q = p.replace(/\bmay (cu|cap)\b(?!\s+sac\b)/g, "may xmon")
    .replace(/[\u2013\u2014\u2212](?=\s*\d)/g, "-")
    .replace(new RegExp(`\\b${MULTI_CONN_PLAIN}\\b`, "g"), " xnoi ")
    .replace(new RegExp(`\\b${DISCOUNT_SRC}\\b`, "g"), " xnoi ")
    .replace(/\bthem\s+(?:nua|tiep)\b/g, " xnoi ");
  const bad = "(-\\s*\\d+(?:[.,]\\d+)?|\\d+[.,]\\d+)";
  const label = "(?:so luong|sl|qty|quantity)";
  const patterns = [
    new RegExp(`\\b${label}\\s*[:=]?\\s*\\(?\\s*${bad}(?![a-z0-9])`),
    new RegExp(`(?:^|[\\s,;(+])x\\s*\\(?\\s*${bad}(?![a-z0-9])`),
    new RegExp(`[×*]\\s*\\(?\\s*${bad}(?![a-z0-9])`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap|sua)(?:\\s+(?:kho|hang|them|vao gio))?\\s+${bad}\\b(?!\\s*(?:trieu|tr|k|dong|vnd|d|mah|gb|tb|wh|w|mm|cm|m|inch|hz|dpi)\\b)`),
    new RegExp(`(?:^|[\\s,;(+])${bad}\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`${bad}\\s+(?:cai|chiec|bo|mon)\\b`),
    // Phân số chỉ là SL lẻ khi đứng ngay sau động từ + trước tên món
    // ("bán 1/2 củ sạc"); ngày hẹn "30/12 phụ kiện đi kèm" không phải.
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap)(?:\\s+(?:kho|hang|them))?\\s+(\\d+\\s*[/⁄]\\s*\\d+)\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`\\b${label}\\s*[:=]?\\s*(\\d+\\s*[/⁄]\\s*\\d+)\\b`),
    // Phân số Unicode (½/¼/¾/⅓/⅔...) ở vị trí số lượng là SL lẻ.
    new RegExp(`(?:\\b(?:ban|nhap|them|kem|thay|lap)\\s+|\\b${label}\\s*[:=]?\\s*|^\\s*)([¼-¾⅐-⅞])`),
    new RegExp(`([¼-¾⅐-⅞])\\s+${QTY_ITEM_NOUN}\\b`),
    // Lẻ chữ: "hai phẩy năm củ sạc" / "số lượng hai phẩy năm" /
    // "2 cái rưỡi" / "ba rưỡi củ" / "nửa củ sạc" / "một phần hai củ".
    // "hai phẩy năm triệu" là tiền, không phải số lượng lẻ.
    new RegExp(`\\b(${QTY_WORD_RE}) phay (?:${QTY_WORD_RE})\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`\\b${label}\\s*[:=]?\\s*(${QTY_WORD_RE} phay (?:${QTY_WORD_RE}))\\b(?!\\s*(?:trieu|tr|k|dong))`),
    new RegExp(`\\b((?:\\d+|${QTY_WORD_RE})(?:\\s+(?:cai|chiec|bo|mon))?\\s+ruoi)\\b`),
    new RegExp(`\\b(nua\\s+${QTY_ITEM_NOUN})\\b`),
    new RegExp(`\\b(${QTY_WORD_RE} phan (?:${QTY_WORD_RE})\\s+${QTY_ITEM_NOUN})\\b`),
    new RegExp(`\\b${label}\\s*[:=]?\\s*(${QTY_WORD_RE} phan (?:${QTY_WORD_RE}))\\b`),
  ];
  for (const re of patterns) {
    const m = q.match(re);
    if (m) return m[1].replace(/\s+/g, " ").trim();
  }
  // SL khoảng/ước lượng (checker V4): "2-3/2~3/2–3 củ sạc", "tầm/
  // khoảng/chừng/xấp xỉ/hơn/ít nhất 2 củ", "2+ củ", "hai đến ba củ",
  // "ba bốn củ" đều không phải số lượng xác định — chặn rõ mọi lệnh
  // bán/nhập/phiếu/kèm, tuyệt đối không lặng thành số đầu/số cuối và
  // nhập kho không tạo món tên chứa khoảng SL. Ngày hẹn 30-12, kỳ
  // 11-2026, thuộc tính 1-2m/13-128GB không ở vị trí số lượng nên
  // không bị chặn oan (mẫu dưới bắt buộc động từ/nhãn/tên món kề).
  const RANGE = "(\\d+\\s*[-~\\u2013\\u2014\\u223c\\uFF5E]\\s*\\d+|\\d+\\s*\\.\\.\\.?\\s*\\d+)";
  const APPROX = "(?:tam|khoang|chung|uoc chung|xap xi|gan|hon|tren|it nhat|toi thieu|toi da|do)";
  const rangePatterns = [
    new RegExp(`\\b${label}\\s*[:=]?\\s*(${RANGE}|\\d+\\s*\\+|${APPROX}\\s+(?:\\d+|${QTY_WORD_RE}))\\b`),
    new RegExp(`(?:^|[\\s,;(+])x\\s*(${RANGE})\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap|sua)(?:\\s+(?:kho|hang|them|vao gio))?\\s+(${RANGE}|\\d+\\s*\\+|${APPROX}\\s+(?:\\d+|${QTY_WORD_RE}))\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`(?:^|[\\s,;(+])(${RANGE})\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`(?:^|[\\s,;(+])(\\d+\\s*\\+)\\s+(?:cu sac|day sac|cap sac|bo sac|tai nghe|sac du phong|cuong luc|op lung|bao da|loa|the nho|adapter|chuot|pin|man hinh|camera|sim|ban phim|ban chai|tivi|quat)\\b`),
    new RegExp(`(${RANGE}|\\d+\\s*\\+)\\s+(?:cai|chiec|bo|mon)\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap)(?:\\s+(?:kho|hang|them))?\\s+((?:\\d+|${QTY_WORD_RE})\\s+(?:den|toi)\\s+(?:\\d+|${QTY_WORD_RE}))\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap)(?:\\s+(?:kho|hang|them))?\\s+((?:mot|hai|ba|bon|nam|sau|bay|tam|chin)\\s+(?:mot|hai|ba|bon|nam|sau|bay|tam|chin))\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`\\b(${APPROX}\\s+(?:\\d+|${QTY_WORD_RE}))\\s+${QTY_ITEM_NOUN}\\b`),
  ];
  for (const re of rangePatterns) {
    const m = q.match(re);
    if (m) return m[1].replace(/\s+/g, " ").trim();
  }
  // SL ước lượng chữ (checker V5 + họ): "mấy/vài/ít/một ít/một vài/
  // vài ba/dăm ba củ sạc/iPhone/Google Pixel", "khoảng mấy củ",
  // "củ sạc vài cái", "SL mấy" đều không phải số lượng xác định —
  // chặn rõ mọi lệnh bán/nhập/phiếu/kèm/giỏ, nhập không tạo món
  // tên chứa "vài/mấy/ít". "Mấy máy đang sửa" (hỏi phiếu) không ở
  // vị trí số lượng sau động từ bán/nhập nên không chặn oan: mẫu
  // đầu segment chỉ nhận danh từ phụ kiện/linh kiện, máy/hãng bắt
  // buộc động từ bán/nhập/kèm/thay đứng trước.
  const APPROX_QTY = "(?:mot it|mot vai|vai ba|dam ba|may|vai|it)";
  const ACC_NOUN = "(?:cu sac|day sac|cap sac|bo sac|tai nghe|sac du phong|sac khong day|cuong luc|op lung|bao da|vi da|tui xach|balo|gia do|loa|the nho|adapter|chuot|pin|man hinh|camera|sim|ve sinh|ep kinh|ban phim|ban chai|tivi|quat)";
  const approxPatterns = [
    new RegExp(`\\b${label}\\s*[:=]?\\s*(${APPROX_QTY}|${APPROX}\\s+(?:may|vai))\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap|sua)(?:\\s+(?:kho|hang|them|vao gio))?\\s+(${APPROX_QTY})\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap)(?:\\s+(?:kho|hang|them))?\\s+(${APPROX}\\s+(?:may|vai|it))\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`(?:^|[,;]\\s*)(${APPROX_QTY})\\s+${ACC_NOUN}\\b`),
    new RegExp(`\\b(${APPROX_QTY})\\s+(?:cai|chiec|bo|mon)\\b`),
    // Ước lượng/khoảng/phân số đứng trước SKU hoặc trước nhãn vốn
    // ("nhập kho vài PK-CU20", "nhập kho 4/5 vốn 150k"): vẫn chặn,
    // không tạo món rác tên chứa SL ước lượng.
    new RegExp(`\\b(?:ban|nhap|them|kem)(?:\\s+(?:kho|hang|them))?\\s+(${APPROX_QTY}|${RANGE}|\\d+\\s*/\\s*\\d+)\\s+[a-z]{1,5}-[a-z0-9]+\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem)(?:\\s+(?:kho|hang|them))?\\s+(${APPROX_QTY}|${RANGE}|\\d+\\s*/\\s*\\d+)\\s*(?:$|[,;]|\\s+(?:von|goc|gia)\\b)`),
  ];
  for (const re of approxPatterns) {
    const m = q.match(re);
    if (m) return m[1].replace(/\s+/g, " ").trim();
  }
  // Hai số rời trước món (checker V7 "5 6 củ sạc" lặng ×5; đối chứng
  // "năm sáu" đã chặn): số+ số/chữ+ số/số+ chữ ở vị trí số lượng đều
  // chặn rõ mọi bán/nhập/phiếu/kèm/giỏ, không lấy số đầu lặng. Số
  // model/dung lượng (iPhone 13 128GB, S23 256GB) không đứng trước
  // danh từ món nên không bị chặn oan.
  const twoNumPatterns = [
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap|sua)(?:\\s+(?:kho|hang|them|vao gio))?\\s+(\\d{1,3}\\s+\\d{1,3})\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`(?:^|[,;]\\s*)(\\d{1,3}\\s+\\d{1,3})\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`\\b${label}\\s*[:=]?\\s*(\\d{1,3}\\s+\\d{1,3})\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap)(?:\\s+(?:kho|hang|them))?\\s+((?:\\d{1,3}\\s+(?:${QTY_WORD_RE}))|(?:(?:${QTY_WORD_RE})\\s+\\d{1,3}))\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`(\\d{1,3}\\s+\\d{1,3})\\s+(?:cai|chiec|bo|mon)\\b`),
  ];
  for (const re of twoNumPatterns) {
    const m = q.match(re);
    if (m) return m[1].replace(/\s+/g, " ").trim();
  }
  // Ước lượng chục/tá/trăm (gần/suýt/hơn/độ/chừng/khoảng/tầm/xấp xỉ/
  // trên dưới/vài/mấy + chục/tá/trăm): bán đã chặn một phần, nhập/
  // phiếu/kèm từng tạo món rác "gần chục củ..." (checker V7) — chặn
  // mọi vị trí số lượng như bán, không món rác. Chục/tá trần chính
  // xác (một chục/hai tá/nửa chục/một đôi/một cặp) đọc ở qtyIn.
  const APPROX_UNIT = "(?:gan|suyt soat|suyt|hon|tren duoi|tren|duoi|do|chung|khoang|tam|xap xi|vai|may|it|uoc chung)";
  const UNIT_QTY = "(?:mot\\s+)?(?:chuc|ta|lo|tram|nghin)";
  const approxUnitPatterns = [
    new RegExp(`\\b${label}\\s*[:=]?\\s*(${APPROX_UNIT}\\s+${UNIT_QTY})\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem|thay|lap|sua)(?:\\s+(?:kho|hang|them|vao gio))?\\s+(${APPROX_UNIT}\\s+${UNIT_QTY})\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`(?:^|[,;]\\s*)(${APPROX_UNIT}\\s+${UNIT_QTY})\\s+${QTY_ITEM_NOUN}\\b`),
    new RegExp(`\\b(${APPROX_UNIT}\\s+${UNIT_QTY})\\s+(?:cai|chiec|bo|mon)\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem)(?:\\s+(?:kho|hang|them))?\\s+(${APPROX_UNIT}\\s+${UNIT_QTY})\\s+[a-z]{1,5}-[a-z0-9]+\\b`),
    new RegExp(`\\b(?:ban|nhap|them|kem)(?:\\s+(?:kho|hang|them))?\\s+(${APPROX_UNIT}\\s+${UNIT_QTY})\\s*(?:$|[,;]|\\s+(?:von|goc|gia)\\b)`),
  ];
  for (const re of approxUnitPatterns) {
    const m = q.match(re);
    if (m) return m[1].replace(/\s+/g, " ").trim();
  }
  return null;
}

function qtyIn(p: string, rawForModel = "", dataset?: StoreDataset): number {
  // SL âm/lẻ ở segment: trả 0 để mọi nơi gọi chặn như SL0, không
  // nuốt dấu/cắt lẻ thành số dương.
  if (invalidQuantityValue(p)) return 0;
  // xN chỉ là số lượng khi không thuộc model (Vivo X43 / Oppo Find X7
  // không dấu phẩy từng bị lấy qty 43/7): gỡ model whitelist + SKU khỏi
  // chuỗi trước khi tìm xN, xN thật đứng sau model vẫn nhận.
  let s = ` ${p} `;
  const model = detectModel(rawForModel || p);
  if (model) s = s.split(plain(model)).join(" ");
  s = s.replace(/\b[a-z]{1,5}(?:-[a-z0-9]+)+\b/g, " ");
  // Cụm giảm (giảm thêm 10%/90k) không phải số lượng "thêm N món":
  // bỏ cụm giảm trước khi quét qty, "bán thêm 2 củ" vẫn qty 2.
  s = s.replace(new RegExp(`\\b${DISCOUNT_SRC}\\b\\s*[:\\-]?\\s*(?:-?\\d+(?:[.,]\\d+)?\\s*(?:trieu|tr|k|dong|vnd|d|%)(?![a-z0-9])|-?\\d{1,3}(?:[.,]\\d{3})+(?![a-z0-9])|-?\\d{4,}(?![a-z0-9])|-?\\d{1,3}(?![a-z0-9%]))`, "g"), " ");
  const xQty = qtyXIn(s) ?? trailingQtyX(p, dataset);
  // SL dạng Nx ("bao da 2x", "2x bao da") là số lượng như xN mọi
  // flow phụ kiện/nhập — không lặng ×1, không thành token tên món.
  const nxQtyM = s.match(/(?:^|[\s,;(+])(\d{1,3})x\b/);
  const nxQty = nxQtyM && !(dataset && dataset.products.some((prod) =>
    plain(`${prod.name} ${prod.model} ${prod.sku}`).split(/[^a-z0-9]+/).includes(`${nxQtyM[1]}x`)))
    ? Number(nxQtyM[1]) : null;
  const m = s.match(/\b(?:so luong|sl|qty|quantity)\s*[:=]?\s*\(?\s*(\d+)\b/)
    || (xQty != null ? [String(xQty), String(xQty)] : null)
    || (nxQty != null ? [String(nxQty), String(nxQty)] : null)
    || s.match(/[×*]\s*\(?\s*(\d+)\b/)
    // "nhập kho 20 dây sạc" qty 20; "giá bán 15 triệu" số 15 là tiền
    // (hậu tố triệu/tr/k/đồng ngay sau) không phải số lượng.
    || s.match(/\b(?:ban|nhap|them|kem|tang|bieu)(?:\s+(?:kho|hang|them))?\s+(\d{1,3})\b(?!\s*(?:trieu|tr|k|dong|vnd|d)\b)/)
    // Số lượng đứng trước tên món: "kèm 99 củ sạc", segment "99 củ
    // sạc"/"2 dây sạc"/"3 pin" — không lặng thành qty 1 (checker
    // audit 28/12 giỏ trộn kèm 99 củ). Số sau tên món (20W/128GB/
    // iPhone 15) không khớp mẫu này.
    || s.match(new RegExp(`(?<![\\d/])(\\d{1,3})\\s+${QTY_ITEM_NOUN}\\b`))
    || s.match(/^\s*(\d{1,3})\s+(?:vi da|vi|de sac|de|bao da|tui)\b/)
    || s.match(/\b(\d{1,3})\s+(?:von|goc|gia ban|gia khach)\b/)
    || s.match(/\b(\d+)\s*(?:cai|chiec|bo|mon)\b/);
  if (m) return Math.min(999, Number(m[1]));
  // SL đơn vị chính xác: một đôi/một cặp=2, nửa chục=5, (một..chín)
  // chục=×10, tá=×12 — không lặng ×1, ước lượng gần chục đã chặn trên.
  const UNIT_SRC = `(?:nua\\s+(?:chuc|ta|lo)|(?:mot\\s+)?(?:doi|cap)|(?:${QTY_WORD_RE}\\s+)?(?:chuc|ta|lo))`;
  const unitQty = s.match(new RegExp(`\\b(?:so luong|sl|qty|quantity)\\s*[:=]?\\s*(${UNIT_SRC})\\b`))
    || s.match(new RegExp(`\\b(?:ban|nhap|them|kem)(?:\\s+(?:kho|hang|them))?\\s+(${UNIT_SRC})\\s+${QTY_ITEM_NOUN}\\b`))
    || s.match(new RegExp(`(?:^\\s*|[,;]\\s*)(${UNIT_SRC})\\s+${QTY_ITEM_NOUN}\\b`))
    // Đơn vị đứng sau tên món ("đèn pin một tá", "bao da nửa tá",
    // "túi chống nước 2 lố"): cùng giá trị ×12/×6/×10, không lặng ×1.
    || s.match(new RegExp(`\\b${QTY_ITEM_NOUN}\\b[^,;]{0,28}?\\b(${UNIT_SRC}|\\d{1,3}\\s+(?:ta|lo|chuc))\\b(?!\\s+sac\\b)`));
  const pairTrail = !unitQty
    ? s.match(new RegExp(`\\b${QTY_ITEM_NOUN}\\b[^,;]{0,28}?\\b(?:(${QTY_WORD_RE})\\s+)?(cap|doi)\\b(?!\\s+sac\\b)`))
    : null;
  if (pairTrail) return Math.min(999, (pairTrail[1] ? (qtyWordValue(pairTrail[1]) ?? 1) : 1) * 2);
  if (unitQty) {
    const u = unitQty[1].trim();
    if (/doi|cap/.test(u)) return 2;
    const half = u.match(/^nua\s+(chuc|ta|lo)$/);
    if (half) return half[1] === "chuc" ? 5 : 6;
    const um = u.match(new RegExp(`^(?:(\\d{1,3}|${QTY_WORD_RE})\\s+)?(chuc|ta|lo)$`));
    if (um) {
      const n = um[1] ? (/^\d+$/.test(um[1]) ? Number(um[1]) : (qtyWordValue(um[1]) ?? 1)) : 1;
      return Math.min(999, n * (um[2] === "chuc" ? 10 : 12));
    }
  }
  // SL chữ ở vị trí số lượng rõ: "bán ba củ sạc" = 3, "số lượng
  // năm" = 5, "hai cái" = 2 — không lặng thành ×1 (checker V3).
  const word = s.match(new RegExp(`\\b(?:so luong|sl|qty|quantity)\\s*[:=]?\\s*(${QTY_WORD_RE})\\b(?!\\s*(?:nam|thang|ngay|tuoi)\\b)`))
    || s.match(new RegExp(`\\b(?:ban|nhap|them|kem)(?:\\s+(?:kho|hang|them))?\\s+(${QTY_WORD_RE})\\s+${QTY_ITEM_NOUN}\\b`))
    || s.match(new RegExp(`(?:^\\s*|[,;]\\s*)(${QTY_WORD_RE})\\s+${QTY_ITEM_NOUN}\\b`))
    || s.match(new RegExp(`(?:^\\s*|\\b(?:ban|nhap|them|kem|tang|bieu)\\s+)(${QTY_WORD_RE})\\s+(?:vi da|vi|de sac|de|bao da|tui)\\b`))
    || s.match(new RegExp(`\\b(${QTY_WORD_RE})\\s+(?:cai|chiec|bo|mon)\\b`));
  if (word) {
    const v = qtyWordValue(word[1]);
    if (v != null) return Math.min(999, v);
  }
  // SL trước đầu tên món trong catalog thật (lead lạ ngoài danh sách
  // cố định: "2 vòng tay X", "hai vòng tay X"): số/số chữ đứng ngay
  // trước đầu tên món kho là SL đúng món, không lặng qty=1.
  if (dataset) {
    const toks = s.trim().split(/\s+/).filter(Boolean);
    for (const prod of dataset.products) {
     for (const headLen of [3, 2]) {
      const head = plain(prod.name).split(" ").filter(Boolean).slice(0, headLen);
      if (head.length < 2) continue;
      for (let i = 1; i + head.length <= toks.length; i++) {
        if (!head.every((t, j) => toks[i + j] === t)) continue;
        const prev = toks[i - 1];
        if (/^\d{1,3}$/.test(prev) && Number(prev) > 0) return Math.min(999, Number(prev));
        const wv = qtyWordValue(prev);
        if (wv != null && i - 1 <= 2) return Math.min(999, wv);
      }
     }
    }
  }
  // SL ghi rõ 0 giữ nguyên 0 để nơi gọi chặn, không kẹp lặng thành 1.
  return 1;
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
  // TYPE-C/USB-C là thuộc tính món, không phải mã SKU anh ghi.
  return m && !/^(TYPE-C|USB-C|MICRO-USB)$/.test(m[0]) ? m[0] : "";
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
  asus: "Asus", sony: "Sony", google: "Google", motorola: "Motorola",
  nothing: "Nothing", iqoo: "iQOO", poco: "Poco", sharp: "Sharp",
  lg: "LG", htc: "HTC", zte: "ZTE", nubia: "Nubia", redmagic: "RedMagic",
  lenovo: "Lenovo", meizu: "Meizu", itel: "Itel", hmd: "HMD",
  vsmart: "Vsmart", masstel: "Masstel", mobell: "Mobell", wiko: "Wiko",
  bphone: "Bphone", bkav: "Bphone", vertu: "Vertu", blackshark: "Black Shark",
  rog: "Asus ROG",
};
const MODEL_SERIES = new Set([
  "galaxy", "note", "find", "reno", "mate", "magic", "spark", "hot",
  "rog", "phone", "xperia", "pixel", "redmi", "poco", "narzo", "camon",
  "nova", "pura", "ace", "nord", "edge", "moto", "zenfone", "fold", "flip",
  "pova", "zero", "aquos", "blade", "legion", "joy", "live", "active",
  "star", "aris", "gt", "neo", "ultra", "pro", "max", "plus", "mini",
  "lite", "turbo", "prime", "fe", "se", "signature",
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
  const p = plain(stripRobotInvisibles(text))
    // Model dính hậu tố/series (Magic6Pro, Reno12Pro, FindX7, MotoG84,
    // PocoX6, RedmiNote13) tách về dạng chuẩn trước khi nhận diện.
    .replace(/\b([a-z]+\d+)(pro|max|plus|ultra|mini|lite|turbo|prime|neo|fe)\b/g, "$1 $2")
    .replace(/\b(find)([a-z]\d+)\b/g, "$1 $2")
    .replace(/\b(moto)([a-z]\d+)\b/g, "$1 $2")
    .replace(/\b(poco)([a-z]\d+)\b/g, "$1 $2")
    .replace(/\b(redmi)(note\d+)\b/g, "$1 $2")
    .replace(/\b(black)(shark\d+)\b/g, "$1 $2");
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
  const explicitIp = p.match(/\b(?:iphone|ip)\s*(1[0-9]|[5-9])(?:e)?[\s-]*(?:pro[-\s]*max|promax|pro|plus|mini|pm|\+)?(?![a-z0-9])/);
  const prm = p.match(/\b(?:iphone|ip)\s*(1[0-9])\s*(?:prm|pm)\b/) || p.match(/\b(1[0-9])\s*(?:prm|pm)\b/);
  // Model trần đoạn kèm/sau ("ốp 13 Pro Max") không cướp máy chính
  // ghi rõ hãng đoạn trước ("iPhone 13 kèm ốp 13 Pro Max").
  if (prm && !(explicitIp && /^\d/.test(prm[0]) && (explicitIp.index ?? 0) < (prm.index ?? 0))) {
    return `iPhone ${prm[1]} Pro Max`;
  }
  // Model trần không hãng "13 Pro Max" (bán máy/phiếu/cường lực):
  // bắt buộc hậu tố Pro/Plus/Mini để số trần/passcode không thành model.
  const bareGen = p.match(/\b(1[0-9])\s+(pro\s+max|promax|pro|plus|mini)\b/);
  if (bareGen && !Object.keys(MODEL_BRANDS).some((b) => new RegExp(`\\b${b}\\b`).test(p))
    && !(explicitIp && (explicitIp.index ?? 0) < (bareGen.index ?? 0))) {
    return `iPhone ${bareGen[1]} ${/promax|pro\s+max/.test(bareGen[2]) ? "Pro Max" : titleName(bareGen[2])}`;
  }
  let m = p.match(/\biphone\s*(1[0-9]|[5-9])(e)?[\s-]*(pro[-\s]*max|promax|pro|plus|mini|pm|\+)?(?![a-z0-9])/);
  if (m) return `iPhone ${m[1]}${m[2] ? "e" : ""}${m[3] ? ` ${/pm|promax|pro.max/.test(m[3]) ? "Pro Max" : m[3] === "+" ? "Plus" : titleName(m[3])}` : ""}`;
  m = p.match(/\bip\s*(1[0-9]|[5-9])(e)?[\s-]*(pro\s*max|promax|pro|plus|mini|pm|\+)?(?![a-z0-9])/);
  if (m) return `iPhone ${m[1]}${m[2] ? "e" : ""}${m[3] ? ` ${/pm|promax|pro.max/.test(m[3]) ? "Pro Max" : m[3] === "+" ? "Plus" : titleName(m[3])}` : ""}`;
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
  m = p.match(/\b(?:samsung\s+(?:galaxy\s+)?)?z\s+(fold|flip)(\s*)(\d)\b/);
  if (m) return `Samsung Galaxy Z ${titleName(m[1])}${m[2] ? " " : ""}${m[3]}`;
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
    // Token model dính series+số mọi hãng (Magic6/Reno12/FindX7 đã
    // tách/Mate60/Spark20/Camon30/Narzo70/Zenfone11/Xperia1/Nord4/
    // Ace3/Edge50/Nova12/Pura70/Pova6/Aquos8/Blade54/Joy4): hãng đứng
    // trước là bằng chứng đủ, không giới hạn độ dài series như trước
    // (Magic6/Reno12 từng bị ốp cùng model cướp máy trần).
    const firstHasDigit = /\d/.test(first) && /^[a-z]{0,10}\d{1,4}[a-z]{0,2}$/.test(first)
      && !/^\d+(?:w|mah|gb|tb|mm|cm|km|m|inch|hz|khz|mhz|ghz|v|a|kg|mg|g|ml|lit|l|mp|fps|dpi)$/.test(first);
    const firstSeries = MODEL_SERIES.has(first) && tokens.length > 1 && /\d/.test(tokens[1]);
    if (!firstHasDigit && !firstSeries) continue;
    const taken = [first];
    for (const t of tokens.slice(1)) {
      if (taken.length >= 4) break;
      if (/\d/.test(t) && taken.some((x) => /\d/.test(x))) break;
      if (MODEL_SUFFIX.has(t) || MODEL_SERIES.has(t) || /^[a-z]{0,10}\d{1,4}[a-z]{0,2}$/.test(t)) taken.push(t);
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
  "pin man loa mic camera ron vo kinh lung chan sac passcode mat khau sdt imei model may dien thoai iphone samsung xiaomi redmi oppo vivo realme huawei honor oneplus nokia tecno infinix asus sony google pixel galaxy motorola nothing iqoo poco sharp lg htc zte nubia redmagic lenovo meizu itel hmd vsmart masstel mobell wiko bphone " +
  "quen le vang lai moi cu than can muon se da dang hom nay mai so luong sl ma sku nhap kho hang phu kien cuong luc sim dich vu ve sinh thu chi ghi tong con lai dat chot ok test mau tinh trang loi ghi chu di kem cho anh chi em co chu bac hang oi nha nhe voi bu nop dong ung tiem don dut diem sach xong gach tat toan quyet khau den bank ting momo zalopay vnpay khuyen them motorola nothing iqoo poco sharp htc zte nubia redmagic lenovo meizu itel vsmart masstel mobell wiko bphone cham tap nap vi ve vao tai khoan mien phi uu dai combo qua theo duoc bot ca lan pos pay apple google thanh cong giao dich roi thiet buoc viec cha dau chang noi bao gom phan bo sung luon manh han"
).split(" "));
function cleanCustomerName(raw: string): string {
  let tokens = clean(raw).split(/\s+/).filter((w) => /^[\p{L}]+$/u.test(w));
  const headPhrase = tokens.slice(0, 2).map((w) => plain(w)).join(" ");
  if (/^(ca the|quet pos|quet the|xin khat|xin no|gia han|ghi no|ghi so|chot so|chot no|treo no|mua chiu|tra gop|hoan tra|khat no|khat tien|nhat thiet|bat buoc|viec gi|can thiet|bao gom|bo sung)$/.test(headPhrase)) return "";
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
    // Tên thường/không dấu/1 chữ sau kính ngữ vẫn là tên khách ("anh
    // hung", "cho anh hung", "chị lan"): cleanCustomerName cắt ở từ
    // nghiệp vụ nên "anh thay pin"/"chị ơi" không thành tên.
    // Kính ngữ phải đứng độc lập: "chưa nhất thiết" không được đọc
    // chữ "a" cuối "chưa" thành kính ngữ rồi bẩn tên "Nhất Thiết".
    for (const honor of text.matchAll(/(?<![\p{L}\d])(anh|a|chị|chi|em|cô|co|chú|chu|bác|bac|cho)\s+([\p{L}]+(?:\s+[\p{L}]+){0,3})/giu)) {
      const cleaned = cleanCustomerName(honor[2]);
      if (cleaned) { name = (/^(anh|a)$/i.test(honor[1]) ? "anh " : "") + cleaned; break; }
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
  // Hẹn tương đối ghi rõ ("hẹn 3 ngày", "hẹn hai tuần", "hẹn mai",
  // "hẹn tuần sau") tính ngày thật từ hôm nay — không bỏ lặng hẹn.
  const relM = p.match(/\bhen(?:\s+(?:tra|lay|nhan|ngay tra|tra may))?\s+(?:(\d{1,3}|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|muoi)\s+(ngay|tuan|thang)\b|(mai|ngay mai|tuan sau|thang sau)\b)/);
  if (relM) {
    const wordVal: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
    const days = relM[3]
      ? (relM[3] === "tuan sau" ? 7 : relM[3] === "thang sau" ? 30 : 1)
      : (wordVal[relM[1]] ?? Number(relM[1])) * (relM[2] === "tuan" ? 7 : relM[2] === "thang" ? 30 : 1);
    if (days > 0 && days <= 366) {
      const d = new Date(`${todayYmd()}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    }
  }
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
  { re: /\bvan tay\b/, name: "Vân tay", keywords: ["van tay"] },
  { re: /\b(kinh camera)\b/, name: "Kính camera", keywords: ["kinh camera"] },
  { re: /\bcamera (truoc|selfie)\b/, name: "Camera trước", keywords: ["camera truoc", "camera selfie"] },
  { re: /\bcamera sau\b/, name: "Camera sau", keywords: ["camera sau"] },
  { re: /\bcamera\b/, name: "Camera", keywords: ["camera"] },
  { re: /\bloa trong\b/, name: "Loa trong", keywords: ["loa trong"] },
  { re: /\bloa ngoai\b/, name: "Loa ngoài", keywords: ["loa ngoai"] },
  { re: /\bloa\b/, name: "Loa", keywords: ["loa"] },
  { re: /\b(mic|micro|microphone)\b/, name: "Mic", keywords: ["mic"] },
  { re: /\bluoi loa\b/, name: "Lưới loa", keywords: ["luoi loa"] },
  { re: /\b(chan sac|cum sac|cong sac|duoi sac)\b/, name: "Chân sạc", keywords: ["chan sac", "cum sac", "cong sac", "duoi sac"] },
  { re: /\bron\b/, name: "Ron khung viền", keywords: ["ron"] },
  { re: /\b(kinh lung|nap lung|lung)\b/, name: "Kính lưng", keywords: ["kinh lung", "nap lung", "lung"] },
  { re: /\b(kinh mat|mat kinh)\b/, name: "Kính mắt", keywords: ["kinh mat"] },
  { re: /\b(khung vien|khung may)\b/, name: "Khung viền", keywords: ["khung vien", "khung may"] },
  { re: /\b(vo may|vo)\b/, name: "Vỏ máy", keywords: ["vo"] },
  { re: /\brung\b/, name: "Rung", keywords: ["rung"] },
  { re: /\b(nut nguon|phim nguon)\b/, name: "Nút nguồn", keywords: ["nut nguon", "phim nguon"] },
  { re: /\b(nut am luong|phim am luong)\b/, name: "Nút âm lượng", keywords: ["nut am luong", "phim am luong"] },
  { re: /\b(nut home|phim home)\b/, name: "Nút home", keywords: ["nut home", "phim home"] },
  { re: /\bkhay sim\b/, name: "Khay SIM", keywords: ["khay sim"] },
  { re: /\b(wifi|wi fi|ang ten|anten)\b/, name: "Wifi/Ăng ten", keywords: ["wifi", "wi fi", "ang ten", "anten"] },
  { re: /\bcam bien\b/, name: "Cảm biến", keywords: ["cam bien"] },
  { re: /\b(main|mainboard|bo mach)\b/, name: "Main/IC", keywords: ["main", "bo mach"] },
  { re: /\bic (nguon|sac|audio|wifi|song|cam ung|hien thi)\b/, name: "IC", keywords: ["ic"] },
  { re: /\b(den flash|flash)\b/, name: "Đèn flash", keywords: ["den flash", "flash"] },
  { re: /\bden nen\b/, name: "Đèn nền", keywords: ["den nen"] },
  { re: /\boc vit\b/, name: "Ốc vít", keywords: ["oc vit"] },
  { re: /\b(cap man|cap man hinh)\b/, name: "Cáp màn hình", keywords: ["cap man"] },
  { re: /\b(cap nguon|cap sac trong|day nguon)\b/, name: "Cáp nguồn", keywords: ["cap nguon", "cap sac trong"] },
  { re: /\b(cap am luong|day am luong|cap volume|day volume)\b/, name: "Cáp âm lượng", keywords: ["cap am luong"] },
  { re: /\b(cap face id|cap wifi|cap song|cap loa)\b/, name: "Cáp linh kiện", keywords: ["cap face id", "cap wifi", "cap song", "cap loa"] },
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
  // Series dính số (Magic6/Reno12/Mate60/Spark20...) tách hai phía
  // câu lệnh + tên kho về cùng khóa; FindX7/MotoG84/PocoX6 tương tự.
  t = t.replace(/\b(magic|reno|mate|spark|hot|camon|narzo|zenfone|xperia|nord|ace|edge|nova|pura|note|pova|zero|aquos|blade|legion|joy|live|active|star|aris|pixel|galaxy|flip|fold)(\d)/g, "$1 $2")
    .replace(/\b(find)([a-z]\d)/g, "$1 $2")
    .replace(/\b(moto)([a-z]\d)/g, "$1 $2")
    .replace(/\b(poco)([a-z]\d)/g, "$1 $2")
    .replace(/\b(redmi)(note\d)/g, "$1 $2");
  return t.replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function iphoneVariantKeys(text: string): string[] {
  const keys = new Set<string>();
  const hasIphone = /iphone|\bip\s*\d/.test(plain(text));
  // Sản phẩm dùng chung nhiều model "Pin iPhone 8/8 Plus", cường lực
  // "iPhone 14/15": tách từng vế, vế số trần thừa hưởng hãng iPhone.
  for (const segment of String(text || "").split(/[/,;]|\s+-\s+/)) {
    const bareSeg = plain(segment).trim().match(/^(1[0-9]|[5-9])$/);
    if (bareSeg && hasIphone) { keys.add(`iphone ${bareSeg[1]}`); continue; }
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

const VARIANT_SUFFIX_TOKENS = ["plus", "pro", "max", "mini", "ultra", "fe", "se", "fold", "flip"];
/** Token đứng ngay sau cụm model trong tên/ô model mà KHÔNG phải hậu
 * tố biến thể: dung lượng, màu, kết nối, mô tả tình trạng/phụ kiện.
 * Mọi token chữ/chữ-số khác đứng sau cụm model exact đều là hậu tố
 * biến thể phân biệt máy (Jelly ≠ Jelly Star, Flint ≠ Flint X9) —
 * không phụ thuộc danh sách hậu tố (checker V11). */
const MODEL_FOLLOW_ALLOW = new Set((
  "den trang xanh do vang hong tim xam bac nau kem black white blue red green gold silver gray grey pink purple yellow brown " +
  "4g 5g lte wifi cellular gps chong soc silicon da nhua kinh cuong luc zin moi cu dep tray nut vo hong loi ban quoc te " +
  "chinh hang fullbox box seal lock unlock active dual sim esim"
).split(" "));
const isModelFollowAllow = (t: string) =>
  MODEL_FOLLOW_ALLOW.has(t) || /^\d+(?:gb|tb)$/.test(t) || /^(?:64|128|256|512|1024)$/.test(t);
function productMatchesModel(product: Product, model: string): boolean {
  if (!model) return false;
  const wanted = modelVariantKeys(model);
  for (const source of [product.model, product.name, product.sku, `${product.brand} ${product.model}`]) {
    if (!source) continue;
    const keys = modelVariantKeys(source);
    if (wanted.length && keys.some((k) => wanted.includes(k))) return true;
  }
  const modelTokens = normalizeVariantText(model).split(" ").filter((x) => x && x !== "galaxy");
  if (!modelTokens.length) return false;
  const tokensOf = (raw: string) =>
    normalizeVariantText(raw).split(" ").filter((x) => x && x !== "galaxy");
  // Ô model kho là bằng chứng mạnh nhất: khớp exact đủ token thắng
  // model dài hơn thêm hậu tố chữ bất kỳ; ô model thừa hậu tố sau
  // cụm exact là máy biến thể khác, không mơ hồ chặn oan máy trần.
  const pmTokens = tokensOf(product.model || "");
  if (pmTokens.length && modelTokens.every((t, i) => pmTokens[i] === t)) {
    return pmTokens.slice(modelTokens.length).every(isModelFollowAllow);
  }
  // Tên kho chứa cụm model liên tục: token ngay sau cụm quyết định
  // biến thể (Jelly 128GB/đen = Jelly; Jelly Star = máy khác).
  const nameTokens = tokensOf(product.name || "");
  let sawContiguous = false;
  for (let i = 0; i + modelTokens.length <= nameTokens.length; i++) {
    if (!modelTokens.every((t, j) => nameTokens[i + j] === t)) continue;
    sawContiguous = true;
    const follow = nameTokens[i + modelTokens.length];
    if (!follow || isModelFollowAllow(follow)) return true;
  }
  if (sawContiguous) return false;
  // Hãng khác đảo thứ tự chữ ("Pin A54 Samsung" ↔ Samsung Galaxy A54):
  // token model phải nằm đủ trong tên/model/hãng món kho và món kho
  // không thừa hậu tố phân biệt (Pro/Plus/Ultra...) ngoài model.
  const productTokens = new Set(
    normalizeVariantText(`${product.name} ${product.model} ${product.brand}`).split(" ").filter(Boolean),
  );
  if (!modelTokens.every((x) => productTokens.has(x))) return false;
  return ![...VARIANT_SUFFIX_TOKENS, "air", "xl"].some((x) => productTokens.has(x) && !modelTokens.includes(x));
}

function exactWarehouseParts(
  dataset: StoreDataset,
  type: (typeof PART_TYPES)[number],
  model: string,
  attrPairs: string[] = [],
): Product[] {
  const pool = dataset.products.filter(
    (p) => (p.kind === "pin" || p.kind === "linh_kien") && p.qty > 0 && p.status !== "da_ban",
  );
  const candidates = pool.filter((p) => {
    const t = productText(p);
    if (type.pin && p.kind !== "pin" && !/\bpin\b/.test(t)) return false;
    return type.keywords.some((k) => t.includes(k));
  });
  return candidates.filter((p) => productMatchesModel(p, model) && productHasAttributes(p, attrPairs));
}

function matchWarehousePart(dataset: StoreDataset, type: (typeof PART_TYPES)[number], model: string, attrPairs: string[] = []): Product | null {
  const exact = exactWarehouseParts(dataset, type, model, attrPairs);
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
      && productHasAttributes(p, attrPairs)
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
  const model = bestModelIn(dataset, `${deviceRaw} ${nameRaw} ${requestRaw} ${skuRaw}`)
    || deviceRaw;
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
    const exact = exactWarehouseParts(dataset, type, model, attributePairs(`${nameRaw} ${requestRaw}`));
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
      return type.keywords.some((k) => t.includes(k)) && productMatchesModel(x, model)
        && productHasAttributes(x, attributePairs(`${nameRaw} ${requestRaw}`));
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
  // Model phiếu nhận từ kho thật (máy/pin cùng model) khi hãng/model
  // ngoài danh sách nhận diện: phiếu pin hãng lạ vẫn khớp pin kho.
  const model = bestModelIn(ctx.dataset, text);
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
  let discount = 0;
  if (hasMalformedDiscount(p)) {
    warnings.push("Số tiền giảm ghi sai hậu tố (vd giảm 50kxyz) — Robot chặn xác nhận, anh ghi lại số giảm.");
  }
  if (discountPhraseUnapplied(p)) {
    warnings.push("Cụm giảm giá trong câu chưa đọc chắc chắn số giảm — Robot chặn xác nhận, anh ghi lại rõ \"giảm <số tiền>\" hoặc \"giảm <số>%\", không tính nguyên giá lặng.");
  }
  let paidBefore = paidMoneyIn(p) ?? 0;
  if (paidBefore < 0) {
    warnings.push("Trả trước âm không hợp lệ — Robot chặn xác nhận, anh ghi lại số tiền khách đưa trước.");
    paidBefore = 0;
  }

  let warrantyMonths = 0;
  let warrantyTest7 = false;
  if (/\b(khong bh|khong bao hanh|ko bh|ko bao hanh)\b/.test(p)) warrantyMonths = 0;
  else {
    const wm = p.match(/(?:bh|bao hanh)(?:\s+\w+){0,3}?\s*(\d+)\s*(thang|nam)/);
    if (wm) warrantyMonths = wm[2] === "nam" ? Number(wm[1]) * 12 : Number(wm[1]);
    else {
      const ww = p.match(new RegExp(`(?:bh|bao hanh)(?:\\s+\\w+){0,3}?\\s*(${QTY_WORD_RE})\\s+(thang|nam)\\b`));
      const wv = ww ? qtyWordValue(ww[1]) : null;
      if (ww && wv != null) warrantyMonths = ww[2] === "nam" ? wv * 12 : wv;
    }
  }
  // BH/hẹn không biểu diễn được trong form (trọn đời/vĩnh viễn/không
  // thời hạn, hẹn chiều/cuối tuần...) không bỏ lặng: cảnh báo chặn
  // xác nhận, anh chốt lại số tháng/ngày cụ thể trong form phiếu.
  if (/\b(?:bh|bao hanh)\b/.test(p) && warrantyMonths <= 0
    && !/\b(khong bh|khong bao hanh|ko bh|ko bao hanh|bao test)\b/.test(p)) {
    warnings.push("Bảo hành trong câu chưa biểu diễn được trong form phiếu (form chỉ có số tháng/năm hoặc Bao test 7 ngày, không có trọn đời/vĩnh viễn/không thời hạn) — Robot chặn xác nhận, anh chốt lại thời hạn bảo hành cụ thể, không bỏ lặng bảo hành.");
  }
  if (/\bhen\b/.test(p) && !dueDateIn(text)) {
    warnings.push("Hẹn trả máy trong câu chưa biểu diễn được ngày cụ thể — Robot chặn xác nhận, anh ghi rõ ngày hẹn (VD hẹn 30/12 hoặc hẹn 3 ngày), không bỏ lặng hẹn.");
  }
  const tm = p.match(/bao test\s*(\d+)\s*(ngay|thang)/);
  if (tm) {
    if (Number(tm[1]) === 7 && tm[2] === "ngay") warrantyTest7 = true;
    else warnings.push(`Bao test ${tm[1]} ${tm[2] === "ngay" ? "ngày" : "tháng"}: form phiếu chỉ có Bao test 7 ngày — anh kiểm/chọn lại trong form.`);
  }

  const parts: RobotPart[] = [];
  // Đa linh kiện không lặp động từ ("thay pin và màn hình iPhone 13",
  // "thay pin, màn hình", "thay pin màn hình"): động từ sửa ở segment
  // trước/trong segment áp cho mọi loại linh kiện nhận diện được,
  // không mất dòng. SALES giá gốc luôn null trong nháp (như mẫu phiếu),
  // không dựa backend strip duy nhất; chế độ quầy giữ cost dữ liệu,
  // chỉ ẩn hiển thị ở UI/preview.
  const costOf = (v: number | null) => (ctx.isAdmin ? v : null);
  let seenRepairVerb = false;
  for (const seg of splitSegments(text)) {
    const sp = plain(seg);
    if (/^(ghi chu|luu y|bh|bao hanh|bao test|khong bh|khong bao hanh)\b/.test(sp)) continue;
    const hasVerb = /\b(thay|lap|sua|ep|dan)\b/.test(sp);
    const qualifies = hasVerb || seenRepairVerb || /\b(goc|von|khach|gia|ngoai kho)\b/.test(sp)
      || catalogSpansIn(ctx.dataset, sp).some((x) =>
        ["linh_kien", "pin", "dich_vu"].includes(x.product.kind));
    if (hasVerb) seenRepairVerb = true;
    if (!qualifies) continue;
    // Segment chỉ nói lỗi (pin phồng/vỡ màn) không phải dòng linh kiện.
    if (FAULTS.some(([k]) => sp.includes(k)) && !hasVerb && !seenRepairVerb) continue;
    // Bỏ cụm phụ kiện đi kèm/lỗi/tình trạng khỏi chuỗi quét loại:
    // "phụ kiện đi kèm ốp lưng", "nứt kính lưng" không thành dòng
    // linh kiện kính lưng khi đang thay pin/loa.
    let scanSp = sp.replace(/\bphu kien di kem\b.*$/, " ");
    for (const [k] of [...FAULTS, ...CONDITIONS]) scanSp = scanSp.split(k).join(" ");
    const spans: Array<[number, number]> = [];
    const types: Array<(typeof PART_TYPES)[number]> = [];
    for (const t of PART_TYPES) {
      const m = scanSp.match(t.re);
      if (!m || m.index === undefined) continue;
      const span: [number, number] = [m.index, m.index + m[0].length];
      if (spans.some(([a, b]) => span[0] < b && a < span[1])) continue;
      spans.push(span);
      types.push(t);
    }
    if (!types.length) {
      // KHỚP CATALOG THẮNG VOCAB PHIẾU (vòng 3): linh kiện/dịch vụ
      // đã có trong kho mà danh từ ngoài PART_TYPES (thay cảm ứng,
      // ép kính, taptic engine, tên lạ bất kỳ) vẫn thành dòng phiếu
      // đúng SKU/giá khách — không nháp trống 0đ. Nhiều ứng viên
      // cùng cụm -> Chờ khớp mã kho + liệt kê SKU, không tự chọn.
      const ticketModelKeys = modelVariantKeys(model);
      const catSpans = catalogSpansIn(ctx.dataset, scanSp)
        .filter((x) => ["linh_kien", "pin", "dich_vu"].includes(x.product.kind))
        .filter((x) => {
          if (!ticketModelKeys.length) return true;
          const keys = [...modelVariantKeys(x.product.model), ...modelVariantKeys(x.product.name)];
          return !keys.length || keys.some((k) => ticketModelKeys.includes(k));
        });
      if (!catSpans.length) continue;
      const topLen = catSpans[0].end - catSpans[0].start;
      const topSpans = catSpans.filter((x) => x.end - x.start === topLen && x.start === catSpans[0].start);
      const candMap = new Map<string, typeof topSpans[number]>();
      for (const x of topSpans) if (!candMap.has(x.product.id)) candMap.set(x.product.id, x);
      const cands = [...candMap.values()];
      const segCostC = moneyAfter(scanSp, ["gia goc", "goc", "von"]);
      const segNoCostC = scanSp.replace(/(?:gia goc|goc|von)\s*[:\-]?\s*\S+/i, " ");
      let segSaleC = moneyAfter(segNoCostC, ["gia khach", "gia ban", "khach", "gia"]);
      if (segSaleC == null) {
        const monies = [...stripMoneyClauses(stripPayLaterMoney(segNoCostC)).matchAll(new RegExp(MONEY_RE.source, "gi"))]
          .map((x) => parseMoneyToken(x[1])).filter((v): v is number => v != null && v !== segCostC);
        if (monies.length && !/\b(giam|tra truoc|da thu|dat coc|cong)\b/.test(scanSp)) {
          segSaleC = monies[monies.length - 1];
        }
      }
      const qtyC = Math.min(99, qtyIn(sp, seg, ctx.dataset));
      const explicitOutsideC = /\b(ngoai kho|linh kien ngoai|mua ngoai)\b/.test(sp);
      if (cands.length > 1 && !explicitOutsideC) {
        const partNameC = `${catSpans[0].text}${model ? ` ${model}` : ""}`;
        if (!parts.some((x) => x.name === partNameC)) {
          parts.push({
            name: partNameC, where: "chờ khớp mã kho", productId: null, sku: "",
            qty: qtyC, cost: costOf(segCostC), sale: segSaleC, stock: null,
          });
          warnings.push(`Có ${cands.length} ứng viên khớp — anh chọn đúng SKU: ${cands.map((x) => `${x.product.name} (${x.product.sku}, tồn ${x.product.qty}, giá khách ${formatVnd(x.product.price)})`).join("; ")}. Chờ khớp mã kho — chưa xuất kho/ghi tiền.`);
        }
        continue;
      }
      const prod = cands[0].product;
      if (parts.some((x) => x.productId === prod.id || x.name === prod.name)) continue;
      if (explicitOutsideC) {
        parts.push({
          name: prod.name, where: "ngoài kho", productId: null, sku: "",
          qty: qtyC, cost: costOf(segCostC ?? prod.cost), sale: segSaleC ?? prod.price, stock: null,
        });
        continue;
      }
      const saleC = prod.kind === "pin" ? prod.price : (segSaleC ?? prod.price);
      if (prod.kind === "pin" && segSaleC != null && segSaleC !== prod.price) {
        warnings.push(`${prod.name}: pin lấy giá khách từ kho ${formatVnd(prod.price)}, không dùng giá ghi ${formatVnd(segSaleC)}.`);
      }
      if (prod.kind !== "dich_vu" && (prod.qty <= 0 || prod.status === "da_ban")) {
        parts.push({
          name: prod.name, where: "chờ khớp mã kho", productId: null, sku: "",
          qty: qtyC, cost: costOf(segCostC ?? prod.cost), sale: saleC, stock: Math.max(0, prod.qty),
        });
        warnings.push(`${prod.name}: Hết hàng · tồn ${Math.max(0, prod.qty)} — Chờ khớp mã kho, chưa xuất kho/ghi tiền.`);
        continue;
      }
      parts.push({
        name: prod.name, where: "trong kho", productId: prod.id, sku: prod.sku,
        qty: qtyC, cost: costOf(segCostC ?? prod.cost), sale: saleC, stock: prod.qty,
      });
      if (prod.kind !== "dich_vu" && qtyC > prod.qty) {
        warnings.push(`${prod.name}: cần ${qtyC} nhưng kho còn ${prod.qty} — vượt tồn, Robot chặn xác nhận.`);
      }
      continue;
    }
    const qtyMatch = sp.replace(plain(model), " ").match(/\b(?:thay|lap|sua)\s+(\d+)\s+\w+/);
    const qty = types.length > 1 ? 1
      : qtyMatch ? Math.min(99, Number(qtyMatch[1])) : Math.min(99, qtyIn(sp, seg, ctx.dataset));
    // Nguồn + giá theo TỪNG linh kiện (prompt 30/12): "thay pin
    // 650k, lưng ngoài kho 550k" pin trong kho, lưng ngoài kho —
    // "ngoài kho" của dòng này không biến dòng kia thành ngoài kho.
    // Cửa sổ của mỗi loại: từ tên linh kiện tới linh kiện kế tiếp.
    const sortedEntries = types.map((type, i) => ({ type, span: spans[i] }))
      .sort((a, b) => a.span[0] - b.span[0]);
    // Thứ tự dòng phiếu giữ thứ tự PART_TYPES cũ (pin trước ron...),
    // cửa sổ nguồn/giá tính theo vị trí xuất hiện trong câu.
    for (const type of types) {
      const ei = sortedEntries.findIndex((e) => e.type === type);
      const span = sortedEntries[ei].span;
      const winStart = ei === 0 ? Math.max(0, span[0] - 24) : span[0];
      const winEnd = ei + 1 < sortedEntries.length ? sortedEntries[ei + 1].span[0] : scanSp.length;
      const windowPlain = scanSp.slice(winStart, winEnd);
      const preWindow = scanSp.slice(Math.max(ei === 0 ? 0 : sortedEntries[ei - 1].span[1], span[0] - 14), span[0]);
      const explicitOutside = /\b(ngoai kho|linh kien ngoai|mua ngoai)\b/.test(windowPlain)
        || /\b(ngoai kho|mua ngoai)\s*$/.test(preWindow.trimEnd() + " ")
        || (types.length === 1 && /\b(ngoai kho|linh kien ngoai|mua ngoai)\b/.test(sp))
        || (/\b(?:tat ca|linh kien)\s+(?:deu\s+)?ngoai kho\b/.test(p) && !/trong kho/.test(windowPlain));
      const segCost = moneyAfter(windowPlain, ["gia goc", "goc", "von"]);
      const segNoCost = windowPlain.replace(/(?:gia goc|goc|von)\s*[:\-]?\s*\S+/i, " ");
      let segSale = moneyAfter(segNoCost, ["gia khach", "gia ban", "khach", "gia"]);
      if (segSale == null) {
        const monies = [...stripMoneyClauses(stripPayLaterMoney(segNoCost)).matchAll(new RegExp(MONEY_RE.source, "gi"))]
          .map((x) => parseMoneyToken(x[1])).filter((v): v is number => v != null && v !== segCost);
        if (monies.length && !/\b(giam|tra truoc|da thu|dat coc|cong)\b/.test(windowPlain)) segSale = monies[monies.length - 1];
      }
      const matched = explicitOutside ? null : matchWarehousePart(ctx.dataset, type, model, attributePairs(seg));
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
          cost: costOf(segCost ?? matched.cost), sale, stock: matched.qty,
        });
        if (qty > matched.qty) warnings.push(`${matched.name}: cần ${qty} nhưng kho còn ${matched.qty} — vượt tồn, Robot chặn xác nhận.`);
      } else if (explicitOutside) {
        parts.push({ name: partName, where: "ngoài kho", productId: null, sku: "", qty, cost: costOf(segCost), sale: segSale, stock: null });
      } else {
        // Không khớp mã + không nói ngoài kho = Chờ khớp mã kho, tuyệt đối
        // không tự suy thành Ngoài kho (prompt Manus mục 4). Pin hết tồn
        // cũng rơi vào đây kèm cảnh báo chờ khớp (không gắn kho).
        parts.push({ name: partName, where: "chờ khớp mã kho", productId: null, sku: "", qty, cost: costOf(segCost), sale: segSale, stock: null });
        warnings.push(`${partName}: Chờ khớp mã kho — chọn lại mã trong kho hoặc chủ động xác nhận ngoài kho; chưa xuất kho/ghi tiền.`);
      }
    }
  }
  const pinQtyTotal = parts.filter((x) => /\bpin\b/.test(plain(x.name))).reduce((sum, x) => sum + x.qty, 0);
  if (pinQtyTotal > 1) warnings.push("Mỗi phiếu chỉ gắn tối đa 1 pin — anh kiểm lại số lượng pin, Robot chặn xác nhận.");
  if (parts.some((x) => x.qty <= 0)) warnings.push("Số lượng linh kiện 0 không hợp lệ — Robot chặn xác nhận, anh ghi số lượng lớn hơn 0.");
  const fault = faultLabel ? clean(faultLabel[1])
    : [...new Set(faults)].join(", ") || (parts.length ? `Yêu cầu thay ${parts.map((x) => x.name.toLowerCase()).join(", ")}` : "");
  const condition = conditionLabel ? clean(conditionLabel[1]) : [...new Set(conditions)].join(", ");
  const subtotal = parts.reduce((s, x) => s + (x.sale ?? 0) * x.qty, 0) + laborFee;
  {
    const discTotal = discountTotalIn(p, subtotal);
    if (discTotal.pctTotal > 100) warnings.push(`Giảm ${discTotal.pctTotal}% vượt 100% — Robot chặn xác nhận, anh kiểm lại số giảm.`);
    discount = discTotal.discount;
  }
  if (discount < 0) {
    warnings.push("Giảm giá âm không hợp lệ — Robot chặn xác nhận, anh ghi lại số giảm.");
    discount = 0;
  }
  if (discount > subtotal) {
    warnings.push(`Giảm ${formatVnd(discount)} vượt tổng dự kiến ${formatVnd(subtotal)} — Robot chặn xác nhận, anh kiểm lại số giảm.`);
    discount = subtotal;
  }
  const total = Math.max(0, subtotal - discount);
  const remaining = Math.max(0, total - paidBefore);

  if (!model) warnings.push("Thiếu model — giữ bản nháp, không tạo phiếu hoàn chỉnh.");
  if (!fault) warnings.push("Thiếu lỗi/yêu cầu sửa — giữ bản nháp.");
  if (!parts.length && laborFee <= 0) warnings.push("Chưa nhận diện linh kiện/hạng mục sửa.");
  for (const part of parts) {
    if (part.sale == null || part.sale <= 0) warnings.push(`${part.name}: chưa có giá khách, Robot không tự bịa — anh nhập giá ở dòng này.`);
    if (part.where === "ngoài kho" && part.cost != null && part.sale != null && part.sale < part.cost) {
      warnings.push(`${part.name}: giá khách thấp hơn giá gốc — form phiếu sẽ chặn lưu, anh kiểm lại.`);
    }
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
      // Ngoài kho không mang mã kho/giá gốc kho cũ vào mẫu gửi phiếu.
      `Mã kho: ${part.source === "ngoài kho" ? "" : part.sku}`.trimEnd(),
      `Giá gốc: ${part.source === "ngoài kho" ? "" : part.cost}`.trimEnd(),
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
  return robotTicketTemplatePricing(parts, labor, discount).total;
}

/** Tính tiền phiếu hướng 2: thiếu giá khách thì KHÔNG bịa giá — tổng
 * chỉ là tạm tính phần đã có giá, liệt kê khối thiếu giá/thiếu nguồn
 * để UI chặn xác nhận tạo phiếu chính (vẫn lưu bản nháp được). */
export function robotTicketTemplatePricing(
  parts: RobotTicketTemplatePart[],
  labor = "",
  discount = "",
): {
  total: number;
  complete: boolean;
  missingPriceParts: number[];
  missingSourceParts: number[];
} {
  const missingPriceParts: number[] = [];
  const missingSourceParts: number[] = [];
  let subtotal = templateMoney(labor) ?? 0;
  parts.forEach((part, i) => {
    if (!part.enabled) return;
    const named = Boolean(part.name.trim() || part.request.trim() || part.sku.trim());
    if (!named) return;
    const sale = templateMoney(part.sale);
    if (sale == null) missingPriceParts.push(i + 1);
    else subtotal += sale;
    if (!part.source) missingSourceParts.push(i + 1);
  });
  const total = Math.max(0, subtotal - Math.min(templateMoney(discount) ?? 0, subtotal));
  return {
    total,
    complete: missingPriceParts.length === 0 && missingSourceParts.length === 0,
    missingPriceParts,
    missingSourceParts,
  };
}

/** Robot 3 trạng thái (Manus hướng 2): chắc chắn / cần kiểm tra /
 * chưa rõ. Chỉ là nhãn hiển thị suy từ kết quả parser hiện tại,
 * không đổi logic fail-safe/nháp. */
export type RobotResultStateKey = "sure" | "check" | "blocked";
export function robotResultState(result: RobotResult): {
  key: RobotResultStateKey;
  label: string;
  detail: string;
} {
  // Nhãn preview prompt 30/12: Đã nhận diện / Cần kiểm tra / Chưa rõ
  // — hỏi lại / Chưa khớp mã kho. Cảnh báo thông tin (món đã có,
  // nhập thêm vào SKU cũ) không hạ nhãn; cảnh báo thiếu/chưa khớp/
  // vượt tồn/lỗ mới là Cần kiểm tra.
  const warnText = result.warnings.join(" ");
  if (/chưa khớp mã kho|chờ khớp mã kho/i.test(warnText + " " + result.answer)
    && (result.draft?.type === "ticket" || !result.draft)) {
    return {
      key: "check",
      label: "Chưa khớp mã kho",
      detail: "Chọn đúng mã trong kho hoặc ghi rõ ngoài kho — chưa ghi sổ / chưa trừ kho.",
    };
  }
  if (!result.draft && !result.navigate) {
    if (result.ok && result.answer && result.warnings.length === 0) {
      return { key: "sure", label: "Đã nhận diện", detail: "Đã trả lời rõ, không tạo nháp." };
    }
    return {
      key: "blocked",
      label: "Chưa rõ — hỏi lại",
      detail: "Chưa tạo nháp, anh nói rõ lại một ý.",
    };
  }
  if (!result.draft && result.navigate && result.ok) {
    return { key: "sure", label: "Đã nhận diện", detail: "Preview/điều hướng — chưa ghi sổ / chưa trừ kho." };
  }
  const serious = /thiếu|chưa có giá|chưa ghi|chưa chọn|hết hàng|vượt|âm|lỗ|chặn|không hợp lệ|sai hậu tố|mâu thuẫn/i.test(warnText);
  if (result.ok && !serious) {
    return {
      key: "sure",
      label: "Đã nhận diện",
      detail: "Có nháp — anh kiểm rồi xác nhận mới ghi thật. Chưa ghi sổ / chưa trừ kho.",
    };
  }
  return {
    key: "check",
    label: "Cần kiểm tra",
    detail: "Có nháp, còn cảnh báo — kiểm kỹ trước khi xác nhận.",
  };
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
  const model = bestModelIn(ctx.dataset, `${deviceRaw} ${blocks.map((b) => `${b.fields.name || ""} ${b.fields.request || ""}`).join(" ")}`)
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
        // SALES giá gốc null trong nháp kể cả dòng khớp kho.
        cost: !ctx.isAdmin ? null : isPin ? matched.cost : (filledCost != null ? filledCost : matched.cost),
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
  if (discount > subtotal) {
    warnings.push(`Giảm ${formatVnd(discount)} vượt tổng dự kiến ${formatVnd(subtotal)} — Robot chặn xác nhận, anh kiểm lại số giảm.`);
    discount = subtotal;
  }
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

// --- Khớp catalog chính xác theo thuộc tính (audit 28/12 họ 2/3/7) ---
// Mọi món kho thật (kể cả họ ngoài SALE_RULES: ốp/loa BT/thẻ nhớ/USB/
// adapter/sạc không dây/chuột) khớp theo token thuộc tính: token phân
// biệt trong câu lệnh (Lightning/Type-C, 20W/35W, bluetooth/có dây,
// 10000/20000, chống nhìn trộm, hãng SIM, model/biến thể, pin/linh
// kiện) bắt buộc có trong món kho; món thừa thuộc tính phân biệt ngoài
// câu lệnh bị trừ điểm nặng. Hết tồn/chưa giá trả đúng món đó kèm trạng
// thái để báo rõ, tuyệt đối không lấy món cùng họ khác thay.
const CATALOG_STOP = new Set((
  "ban hoi gia ton con bao nhieu cho khach them lay mua vao gio cua la va roi di nhe oi " +
  "hang san pham mon cai chiec bo x sl so luong ma sku anh chi em co chu bac dien thoai " +
  "khach hang tra truoc sau no hen dua gui nhan chuyen khoan ck tien mat giam cong von goc may khong du het " +
  // Động từ/cụm lệnh + thanh toán/khách/hẹn lọt vào segment món không
  // phải thuộc tính món: thay/sửa/lắp/dán/mở/xem/tìm/nhập/kèm/cọc/
  // đặt/hôm nay/ngày mai/giúp mình luôn... Thuộc tính thật (quốc gia/
  // hãng/dòng/màu/chất liệu/kiểu dáng) KHÔNG nằm ở đây: token ý
  // nghĩa anh ghi mà món kho không có thì không khớp (checker V3:
  // SIM Hàn Quốc/Thái Lan từng nạp SIM Nhật Bản).
  "thay sua lap dan nhap kho kem tang bieu qua dat coc hom nay mai ngay thang tuan giup minh luon dich vu phu kien linh robot mien phi uu dai combo theo duoc bot ca lan ngoai them nua ben canh tiep sau xong voi " +
  "tot dep xin moi ben chuan chinh caocap re gon tien loi danang vua nho lon dai ngan khoang tam chung manh han"
).split(" "));
const CATALOG_DISC = new Set((
  "pin lightning bluetooth micro usb type magsafe chong nhin trom viettel mobifone vinaphone " +
  "vietnamobile gmobile pro max plus ultra mini fe lite zin clone loaitot chinhhang oled trong ngoai truoc sau selfie " +
  "khongday coday day sac nhanh du phong cuong luc sim op lung loa the nho adapter chuot kinh man " +
  "hinh camera mic ron vo rung face anten van nut nguon khung khay ic main flash wifi luoi iphone apple samsung xiaomi redmi oppo vivo realme huawei " +
  "honor nokia pisen kingkong galaxy note reno find mate pixel magic oneplus tecno infinix itel motorola nothing iqoo poco sharp htc zte nubia redmagic lenovo meizu vsmart bphone spark hot camon narzo zenfone xperia nord ace edge nova pura pova aquos blade"
).split(" "));
const CATALOG_UNITS = new Set(["mah", "wh", "gb", "tb", "w", "kw", "mm", "cm", "km", "m", "inch", "hz", "khz", "mhz", "ghz", "v", "a", "g", "kg", "mg", "lit", "l", "ml", "dpi", "mp", "fps", "lm", "px", "bit", "mb", "kbps", "ohm"]);
function catalogTokens(text: string): string[] {
  let t = plain(text)
    .replace(/\bcao cap\b/g, "caocap")
    .replace(/\bda nang\b/g, "danang")
    // "không dây" (wireless) là MỘT thuộc tính phân biệt, không phải
    // token "không" + "dây": sạc không dây không khớp dây sạc, tai
    // nghe không dây không khớp tai nghe có dây (checker audit 28/12).
    .replace(/\bkhong day\b/g, "khongday")
    .replace(/\bco day\b/g, "coday")
    // Đồng nghĩa họ món chuẩn hóa một khóa hai phía (câu lệnh + tên
    // kho): dây sạc ≡ cáp sạc, củ sạc ≡ bộ sạc, ốp lưng ≡ bao da,
    // sạc dự phòng ≡ pin dự phòng, kính cường lực ≡ cường lực,
    // CL ≡ cường lực. Ngoài các cặp này, token ý nghĩa ghi rõ
    // (quốc gia/hãng/dòng/màu/kiểu) bắt buộc có trong món kho.
    .replace(/\bday sac\b/g, "cap sac")
    .replace(/\bday cap\b/g, "cap sac")
    .replace(/\bbo sac\b/g, "cu sac")
    .replace(/\bbao da\b/g, "op lung")
    .replace(/\bpin du phong\b/g, "sac du phong")
    .replace(/\bkinh cuong luc\b/g, "cuong luc")
    .replace(/\bcl\b/g, "cuong luc")
    // Hậu tố biến thể linh kiện một khóa hai phía (30/12 đồng nhất
    // Android/Windows): "Zin bóc máy"/"bóc máy" ≡ Zin, "loại tốt" và
    // "chính hãng" là thuộc tính phân biệt giá (khác clone/Zin) nên
    // giữ một token bắt buộc khớp, không rơi vào stopword "tốt/chính".
    // Đồng nghĩa linh kiện sửa chữa một khóa hai phía (vòng 2
    // 30/12): cụm/đuôi/cổng sạc ≡ chân sạc, nắp lưng ≡ kính lưng,
    // anten/ăng-ten ≡ ăng ten, phím ≡ nút, loa nghe ≡ loa trong,
    // micro ≡ mic, gioăng ≡ ron, main/bo mạch một khóa, faceid
    // tách face id, cáp/dây flex cùng họ. Hai món kho khác tên
    // đồng nghĩa cùng khớp thì liệt kê ứng viên, không tự chọn.
    .replace(/\b(cum sac|duoi sac|cong sac)\b/g, "chan sac")
    .replace(/\b(nap lung|vo lung)\b/g, "kinh lung")
    .replace(/\b(ang ten|ang-ten|anten)\b/g, "anten")
    .replace(/\bphim (nguon|am luong|home)\b/g, "nut $1")
    .replace(/\bloa nghe\b/g, "loa trong")
    .replace(/\b(micro|microphone)\b/g, "mic")
    .replace(/\bgioang\b/g, "ron")
    .replace(/\b(mainboard|bo mach)\b/g, "main")
    .replace(/\bfaceid\b/g, "face id")
    .replace(/\bcamera selfie\b/g, "camera truoc")
    .replace(/\bday (nguon|am luong|volume)\b/g, "cap $1")
    .replace(/\bcap volume\b/g, "cap am luong")
    .replace(/\bmat kinh\b/g, "kinh mat")
    .replace(/\bkhung may\b/g, "khung vien")
    .replace(/\bzin boc may\b/g, "zin")
    .replace(/\bboc may\b/g, "zin")
    .replace(/\bloai tot\b/g, "loaitot")
    .replace(/\bchinh hang\b/g, "chinhhang");
  // Nhóm nghìn thuộc tính: 10.000mAh / 20,000 mAh = 10000/20000mAh,
  // không tách thành 10 + 000 rồi khớp sai dung lượng (checker V2).
  for (let i = 0; i < 3; i++) {
    t = t.replace(/(\d)[.,](\d{3})(?=\s*(?:mah|wh|gb|tb|w|mm|cm|m|inch|hz|dpi|mp|fps|lm|px)\b|\s|$)/g, "$1$2");
  }
  // Thập phân thuộc tính giữ một token (1.5m/1,5m -> 1p5 m, 22.5W ->
  // 22p5 w, 3.5mm -> 3p5 mm): "1m" không khớp "1.5m", "22W" không
  // khớp "22.5W" (họ thuộc tính số checker V2).
  t = t.replace(/(\d)[.,](\d{1,2})(?=\s*(?:mah|wh|gb|tb|w|kw|mm|cm|km|m|inch|hz|v|a|kg|mg|g|lit|ml|l|dpi|mp|fps|lm|px)\b|\s|$|[,;)])/g, "$1p$2");
  return normalizeVariantText(t)
    .replace(/(\d(?:p\d+)?)(mah|wh|gb|tb|mm|cm|km|kg|mg|ml|lit|inch|khz|mhz|ghz|hz|dpi|mp|fps|lm|px|mb|kbps|ohm|bit|kw|w|v|a|g|l|m)\b/g, "$1 $2")
    .split(" ").filter(Boolean);
}
/** Cặp số+đơn vị thuộc tính ghi rõ (10000mAh/22.5W/128GB/3.5mm):
 * món kho phải có đúng cặp này, không thay số gần (checker V2). */
const DISPLAY_CONTEXT = /camera|man hinh|tivi|\btv\b|monitor|laptop|do phan giai|fps|hz|inch/;
function stripResolutionTokens(p: string): string {
  return DISPLAY_CONTEXT.test(p) ? p.replace(/\b(?:1|2|4|8|16)k\b/g, " ") : p;
}
function attributePairs(text: string): string[] {
  const p = plain(text);
  const out = new Set<string>();
  if (DISPLAY_CONTEXT.test(p)) {
    for (const m of p.matchAll(/\b(1|2|4|8|16)k\b/g)) out.add(`${m[1]}k`);
  }
  for (const m of p.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(mah|wh|gb|tb|kw|w|mm|cm|km|m|inch|hz|dpi|mp|fps|lm|px|khz|mhz|ghz|mb|kg|mg|g|lit|ml|l|v|a)\b/g)) {
    let v = m[1];
    if (/^\d{1,3}(?:[.,]\d{3})+$/.test(v)) v = v.replace(/[.,]/g, "");
    else v = v.replace(",", ".");
    out.add(`${v}${m[2]}`);
  }
  return [...out];
}
function productHasAttributes(product: Product, pairs: string[]): boolean {
  if (!pairs.length) return true;
  const have = attributePairs(`${product.name} ${product.model} ${product.sku}`);
  // Tên kho ghi số trần đúng giá trị ("Sạc dự phòng 10000") vẫn là
  // đúng dung lượng khi câu lệnh ghi kèm đơn vị; số khác/đơn vị khác
  // cùng giá trị thì không.
  const bareNumbers = new Set(
    [...plain(`${product.name} ${product.model}`).matchAll(/\d+(?:[.,]\d+)?/g)]
      .map((m) => m[0].replace(",", ".")),
  );
  return pairs.every((x) => {
    if (have.includes(x)) return true;
    if (/^(?:1|2|4|8|16)k$/.test(x)) return false;
    const m = x.match(/^(\d+(?:\.\d+)?)(mah|wh|gb|tb|kw|w|mm|cm|km|m|inch|hz|dpi|mp|fps|lm|px|khz|mhz|ghz|mb|kg|mg|g|lit|ml|l|v|a)$/);
    if (!m || !bareNumbers.has(m[1])) return false;
    return !have.some((h) => h.startsWith(m[1]) || h.endsWith(m[2]));
  });
}
const isCatalogDisc = (t: string) => CATALOG_DISC.has(t) || /\d/.test(t);
/** Danh từ đầu món canonical (checker V14: kèm bao da từng nạp ốp vì
 * đồng nghĩa bao da≡ốp lưng trong catalogTokens + augmented model
 * máy chính): bao da KHÁC ốp lưng, đế khác đế sạc trần đồng nhất,
 * ốp/củ/cáp/dây/đế/ví trần đồng nhất dạng đầy đủ. Dùng cho bonus
 * khớp catalog (món đúng danh từ đầu thắng món đồng nghĩa) và guard
 * augmented kèm (chỉ nhận món augmented cùng danh từ đầu segment). */
const HEAD_PHRASES = [
  "but cam ung", "dong ho", "thuoc do", "so tay", "kinh lup", "kinh cuong luc", "sac du phong", "sac khong day", "tui chong soc", "op lung", "bao da",
  "vi da", "de sac", "cu sac", "bo sac", "day sac", "cap sac", "cuong luc", "tai nghe",
  "the nho", "loa bluetooth", "khay dung", "gio dung", "ke dung", "thung dung", "tui dung", "tay cam", "gia treo", "moc treo", "vong deo", "bao tay", "gang tay", "mu bao hiem", "binh giu nhiet", "ly giu nhiet", "hop dung", "bao dung", "tui deo", "chan de", "day deo", "moc khoa", "mieng dan",
  "tam dan", "ban phim", "ban chai", "gia do", "man hinh", "kinh lung", "nap lung", "vo may", "chan sac",
  "face id", "van tay", "nut nguon", "nut am luong", "nut home", "phim nguon", "phim am luong",
  "ang ten", "anten", "khung vien", "loa trong", "loa ngoai", "loa nghe", "camera truoc", "camera sau",
  "kinh camera", "kinh mat", "khay sim", "cap man hinh", "cap nguon", "cap am luong", "cum sac",
  "duoi sac", "cong sac", "bo mach", "cam bien", "luoi loa", "den flash", "den nen", "oc vit",
  "rung", "ron", "gioang", "flash", "wifi", "main", "vo",
  "linh kien", "phu kien", "dich vu", "ve sinh", "ep kinh", "tui xach", "balo", "adapter",
  "chuot", "camera", "loa", "sim", "usb", "mic", "ssd", "ram", "tivi", "quat", "den", "kep", "gay", "khay", "pin",
  "tui", "vi", "op", "cu", "cap", "day", "de", "kinh",
];
const HEAD_CANON: Record<string, string> = {
  op: "op lung", cu: "cu sac", "bo sac": "cu sac", cap: "cap sac", day: "day sac",
  "day sac": "cap sac", de: "de sac", "kinh cuong luc": "cuong luc",
  "tui chong soc": "tui", vi: "vi da",
  "nap lung": "kinh lung", anten: "ang ten", "phim nguon": "nut nguon",
  "phim am luong": "nut am luong", "loa nghe": "loa trong",
  "cum sac": "chan sac", "duoi sac": "chan sac", "cong sac": "chan sac",
  "bo mach": "main", gioang: "ron",
};
function headCanonical(plainText: string): string {
  let t = plainText.trim()
    .replace(/^(?:nhap kho|nhap them|nhap|ban|them|kem|tang|bieu|cho|lay|dua)(?:\s+(?:theo|vao|luon|them|ca|san|ngay|lien|chung|cung|nua|kem))*\s+/, "")
    .replace(new RegExp(`^${QTY_LEAD_SRC}\\s+`), "")
    .replace(/^(?:bo|cai|chiec|mon)\s+/, "");
  for (const h of HEAD_PHRASES) {
    if (t === h || t.startsWith(`${h} `)) return HEAD_CANON[h] ?? h;
  }
  return "";
}
/** Catalog có token xN trong tên/model/SKU (Vireo X9, ốp Fable X7)
 * thì xN là token model, không phải SL cuối segment. */
function catalogHasXToken(dataset: StoreDataset, n: number): boolean {
  const want = `x${n}`;
  return dataset.products.some((prod) =>
    plain(`${prod.name} ${prod.model} ${prod.sku}`).split(/[^a-z0-9]+/).includes(want));
}
/** xN cuối segment phụ kiện (sau danh từ đầu món, trước cụm thanh
 * toán/khách/vốn hoặc cuối câu) là SL khi catalog không có token
 * model xN đó (checker V14: bao da Meridian Sol x2 / túi Quartzine
 * x2 / đế sạc Quartzine x2 từng không tìm thấy món). */
function trailingQtyX(plainSeg: string, dataset?: StoreDataset): number | null {
  if (!dataset || !headCanonical(plainSeg)) return null;
  const m = plainSeg.match(/\bx\s*(\d{1,3})\b((?:\s+(?:tra|thu|dua|gui|nhan|ck|chuyen khoan|tien mat|du|het|cho|khach|anh|chi|em|co|chu|bac|con no|hen|giam|bot|von|goc|gia|khach|truoc|sau|ngay|mai|hom nay|don|chi|phi|nhap)\b[^,;]*)?)$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (n <= 0 || catalogHasXToken(dataset, n)) return null;
  return n;
}

export interface RobotCatalogMatch {
  product: Product;
  score: number;
  exactName: boolean;
  /** Mọi token ý nghĩa trong câu lệnh đều có trong món kho. */
  fullQuery: boolean;
}
/** Mọi ứng viên catalog khớp đủ token ý nghĩa, xếp theo điểm — một
 * nguồn chấm điểm duy nhất: matchCatalogProduct lấy ứng viên đầu,
 * hỏi giá/tồn + bán mơ hồ liệt kê ứng viên để anh chọn (prompt
 * 30/12: một kết quả tự khớp, nhiều kết quả hỏi chọn, không khớp
 * không tự đoán). Ứng viên thừa hậu tố biến thể (hỏi 13 Pro mà món
 * 13 Pro Max) bị loại khỏi danh sách ứng viên hiển thị. */
function matchCatalogCandidates(
  dataset: StoreDataset,
  rawQuery: string,
  kinds?: ProductKind[],
): RobotCatalogMatch[] {
  const bySku = findBySku(dataset, skuIn(rawQuery, dataset));
  if (bySku && (!kinds || kinds.includes(bySku.kind))) {
    return [{ product: bySku, score: 1000, exactName: true, fullQuery: true }];
  }
  // Bỏ số lượng/tiền/ngày hẹn khỏi token món: "bán 99 củ sạc 20W",
  // "vệ sinh máy 100k", "củ sạc hẹn trả 30/12" vẫn khớp đúng món.
  const queryPlain = plain(rawQuery)
    .replace(new RegExp(`^(?:ban|kem|tang|bieu|them|nhap(?: kho| them)?)?\\s*(?:${QTY_WORD_RE}|\\d{1,3})\\s+(?=[a-z])`), " ")
    .replace(/\b(?:khoang|tam|chung)\s+(?=\d)/g, " ")
    .replace(/^(?:mo|xem|tim|hoi|kiem tra)\s+/, " ")
    // Cụm khách/thanh toán/hẹn không phải thuộc tính món ("bán dây
    // sạc cho chị Lan trả đủ", "kèm ốp khách nợ hẹn 30/12"): bỏ trước
    // khi bắt token ý nghĩa khớp, tên khách không chặn khớp món.
    .replace(/\bcho (?:anh|chi|em|co|chu|bac)\s+[a-z]+(?:\s+[a-z]+){0,2}(?=\s+(?:sdt|gia|tra|thu|dua|gui|nhan|ck|chuyen|no|hen|giam|tien|mat|kem)\b|\s+\d|$)/g, " ")
    .replace(/\bcho khach(?: quen| le| vang lai| than thiet| ruot)?\b/g, " ")
    .replace(/\bkhach quen\b/g, " ")
    .replace(/\bkhach(?: hang)?(?: [a-z]+){0,2}(?=\b(?:tra|thu|dua|gui|nhan|ck|chuyen|no|hen|giam|tien|mat|quen|le|sdt|gia)\b)/g, " ")
    .replace(/\bsdt\b\s*:?\s*\d+/g, " ")
    .replace(/\b0\d{9}\b|\b\d{15}\b/g, " ")
    // Số lượng trần trước tên món ("cho khách 1 dây sạc") không phải
    // thuộc tính; số thuộc tính có đơn vị/model giữ nguyên.
    .replace(/\b\d{1,3}\s+(?:cai|chiec|bo|mon)\b/g, " ")
    .replace(new RegExp(`\\b${QTY_WORD_RE}\\s+(?:cai|chiec|bo|mon)\\b`, "g"), " ")
    .replace(/\b\d{1,3}\s+(?=(?:but cam ung|dong ho|thuoc do|so tay|kinh lup|cu sac|day sac|cap sac|bo sac|tai nghe|sac du phong|sac khong day|cuong luc|op lung|bao da|vi da|de sac|tui xach|tui chong soc|balo|gia do|loa|the nho|adapter|chuot|sim|ve sinh|ep kinh|mieng dan|tam dan|tui|den|day deo|moc khoa|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|tui deo|chan de|\b(?:kep|gay|khay)\b|op|cu|cap|day)\b)/g, " ")
    .replace(/(?:^|\b(?:ban|kem|tang|bieu|them|nhap)\s+)\d{1,3}\s+(?=(?:vi da|vi)\b)/g, " ")
    .replace(new RegExp(`\\b(?:so luong|sl|qty|quantity)\\s*[:=]?\\s*(?:\\d{1,3}|${QTY_WORD_RE})\\b`, "g"), " ")
    .replace(/\b(?:nua\s+)?(?:mot|hai|ba|bon|nam|sau|bay|tam|chin)?\s*(?:cap|doi|ta|lo|chuc)\s+(?=(?:den|tui|bao da|op lung|cu sac|cap sac|day sac|tai nghe|sac du phong|cuong luc|sim|loa|the nho|adapter|chuot|vi da|de sac|balo|gia do|moc khoa|day deo|ban phim|ban chai|tivi|quat|op|cu|day|de|vi)\b)/g, " ")
    .replace(/\s+(?:nua\s+)?(?:mot|hai|ba|bon|nam|sau|bay|tam|chin|\d{1,3})?\s*(?:ta|lo|chuc)\b(?=\s+(?:tra|thu|dua|gui|nhan|ck|chuyen|tien|mat|khach|cho|hen|giam|bot|con|no)\b|\s*$)/g, " ")
    .replace(/\s+(?:(mot|hai|ba)\s+)?(?:cap|doi)\b(?=\s+(?:tra|thu|dua|gui|nhan|ck|chuyen|tien|mat|khach|cho|hen|giam|bot|con|no)\b|\s*$)/g,
      (m, qtyWord, offset, whole) => qtyWord || /\b(?:den|tui|bao da|op lung|cu sac|cap sac|day sac|tai nghe|sac du phong|cuong luc|sim|loa|the nho|adapter|chuot|vi da|de sac|balo|gia do|moc khoa|day deo|ban phim|ban chai|tivi|quat)\b/.test(whole.slice(0, offset)) ? " " : m)
    .replace(new RegExp(`\\b${QTY_WORD_RE}\\s+(?=(?:but cam ung|dong ho|thuoc do|so tay|kinh lup|cu sac|day sac|cap sac|bo sac|tai nghe|sac du phong|sac khong day|cuong luc|op lung|bao da|vi da|de sac|tui xach|tui chong soc|balo|gia do|loa|the nho|adapter|chuot|sim|ve sinh|ep kinh|mieng dan|tam dan|tui|den|day deo|moc khoa|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|tui deo|chan de|kep|gay|khay|op|cu|cap|day|de|cai|chiec|bo|mon)\\b)`, "g"), " ")
    .replace(new RegExp(`(?:^|\\b(?:ban|kem|tang|bieu|them|nhap)\\s+)${QTY_WORD_RE}\\s+(?=(?:vi da|vi)\\b)`, "g"), " ")
    .replace(new RegExp(`\\b(?:giam gia|bot gia|ha gia|chiet khau|khuyen mai|uu dai|giam|bot|ha|sale|off)(?:\\s+gia)?(?:\\s+(?!(?:${QTY_WORD_RE}|phan)\\b)[a-z]+){0,5}\\s*[:\\-]?\\s*(?:${QTY_WORD_RE}|\\d+(?:[.,]\\d+)?)\\s*(?:%|phan tram\\b)`, "g"), " ")
    .replace(new RegExp(`\\b${DISCOUNT_SRC}\\b\\s*[:\\-]?\\s*(?:-?\\d+(?:[.,]\\d+)?\\s*(?:trieu|tr|k|dong|vnd|d|%)(?![a-z0-9])|-?\\d{1,3}(?:[.,]\\d{3})+(?![a-z0-9])|-?\\d{4,}(?![a-z0-9])|-?\\d{1,3}(?![a-z0-9%]))`, "g"), " ")
    .replace(/\b(?:tra|thu|thanh toan|dua|gui|nhan|ck|chuyen khoan)(?: tien)?(?: truoc| du| het| sau)?\b/g, " ")
    .replace(/\b(?:tien mat|dat coc|con no|khach no|hen tra|hen lay)\b/g, " ")
    .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/g, (m, d, mo) => (Number(d) <= 31 && Number(mo) <= 12 ? " " : m))
    .replace(/\b(\d{1,2})-(\d{1,2})(?:-\d{2,4})?\b/g, (m, d, mo) => (Number(d) <= 31 && Number(mo) <= 12 ? " " : m))
    .replace(/\b(?:gia ban|gia khach|gia|khach)\s+\d{1,3}\b/g, " ")
    .replace(/\b(?:ban|nhap|them)(?:\s+(?:kho|hang|them))?\s+\d{1,3}\b/g, " ")
    .replace(/^\s*\d{1,3}\s+(?!(?:pro|plus|mini|max)\b)/, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:trieu|tr|k|dong|vnd|d)\b/g, (m) =>
      DISPLAY_CONTEXT.test(plain(rawQuery)) && /^(?:1|2|4|8|16)k$/.test(m.replace(/\s/g, "")) ? ` ${m} ` : " ")
    .replace(/\b\d+(?:[.,]\d+)?%/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?(?:tr|k|dong|vnd|d)[a-z0-9]+\b/g, (m) =>
      /^\d+(?:[.,]\d+)?(?:kg|kw|g|lit|l|ml|mg)$/.test(m) ? ` ${m} ` : " ")
    .replace(/\bx\d+\b/g, (m, offset, whole) => isQtyXAt(whole, offset, m.length) ? " " : m)
    // SL Nx/quantity là số lượng, không phải thuộc tính món (trừ khi
    // catalog thật có token Nx trong tên/model/SKU).
    .replace(/\b(\d{1,3})x\b/g, (m, n) => dataset.products.some((prod) =>
      plain(`${prod.name} ${prod.model} ${prod.sku}`).split(/[^a-z0-9]+/).includes(`${n}x`)) ? m : " ")
    .replace(/\s\d{3}$/, " ");
  const queryTokens = catalogTokens(queryPlain);
  // Token số thuộc tính giữ làm token phân biệt kể cả >=4 số khi đi
  // với đơn vị (10000mAh/1024GB) hoặc dung lượng trần theo họ món
  // (sạc dự phòng 10000, thẻ nhớ 1024): kho không có đúng số thì
  // không khớp, tuyệt đối không thay dung lượng khác (checker V2:
  // 10000 từng bị lọc mất nên nạp SDP 5000). Số tiền trần >=4 số
  // không đơn vị/ngữ cảnh dung lượng vẫn bỏ như cũ.
  const capacityContext = /sac du phong|pin du phong/.test(queryPlain);
  const storageContext = /the nho|\busb\b|o cung|ssd/.test(queryPlain);
  const sig = [...new Set(queryTokens.filter((t, i) => {
    if (CATALOG_STOP.has(t)) return false;
    if (!/^\d{4,}$/.test(t)) return true;
    const next = queryTokens[i + 1] || "";
    const prev = queryTokens[i - 1] || "";
    if (CATALOG_UNITS.has(next)) return true;
    if (/^(gia|khach|von|goc|thu|chi|dua|gui|tra|ck|giam|con|no|coc)$/.test(prev)) return false;
    const v = Number(t);
    if (capacityContext && v >= 1000 && v <= 100000) return true;
    if (storageContext && [1024, 2048].includes(v)) return true;
    return false;
  }))];
  if (!sig.length) return [];
  // Hậu tố biến thể đứng trước hãng ("Pin Pro Max iPhone 12") vẫn là
  // model chính xác đó, không rút thành iPhone 12 trần.
  const wantedModelKeys = modelVariantKeys(rawQuery);
  const disc = sig.filter(isCatalogDisc);
  const candidates: RobotCatalogMatch[] = [];
  for (const product of dataset.products) {
    if (kinds && !kinds.includes(product.kind)) continue;
    const nameTokens = catalogTokens(product.name);
    const allTokens = new Set(catalogTokens(`${product.name} ${product.model} ${product.brand}`));
    if (iphoneVariantKeys(`${product.name} ${product.model} ${product.sku}`).length) allTokens.add("iphone");
    if (disc.some((t) => !allTokens.has(t))) continue;
    if (wantedModelKeys.length) {
      const prodKeys = [...modelVariantKeys(product.model), ...modelVariantKeys(product.name)];
      if (prodKeys.length && !prodKeys.some((k) => wantedModelKeys.includes(k))) continue;
    }
    if (!productHasAttributes(product, attributePairs(rawQuery))) continue;
    const matched = sig.filter((t) => allTokens.has(t));
    if (!matched.length) continue;
    // MỌI token ý nghĩa anh ghi rõ (quốc gia/hãng/dòng/màu/kiểu
    // dáng/chất liệu + token chữ-số DPI/GB/W/mAh/mm...) bắt buộc có
    // trong món kho: kho không có đúng thuộc tính thì báo không tìm
    // thấy, tuyệt đối không thay món gần (checker V3 họ thuộc tính).
    // Token lệnh/thanh toán/khách/mô tả chung đã lọc ở CATALOG_STOP
    // + cụm khách/thanh toán phía trên; đồng nghĩa họ món đã chuẩn
    // hóa trong catalogTokens.
    if (matched.length < sig.length) continue;
    const exactName = nameTokens.length > 0 && nameTokens.every((t) => queryTokens.includes(t));
    const extraDiscTokens = [...allTokens].filter((t) => isCatalogDisc(t) && !sig.includes(t));
    // Thừa hậu tố biến thể (Pro/Max/Plus/Ultra/Mini) là sai biến thể:
    // trừ nặng để "pin iPhone 13" không lấy pin 13 Pro đứng trước.
    const extraDisc = extraDiscTokens.reduce(
      (sum, t) => sum + (VARIANT_SUFFIX_TOKENS.includes(t) ? 15 : 4), 0);
    const extraSig = [...allTokens].filter((t) => !CATALOG_STOP.has(t) && !sig.includes(t)).length;
    const inStock = product.qty > 0 && product.status !== "da_ban";
    const queryHead = headCanonical(queryPlain);
    const headBonus = queryHead && headCanonical(plain(product.name)) === queryHead ? 30 : 0;
    const score = matched.length * 10 - extraDisc - extraSig * 0.5
      + (exactName ? 100 : 0) + (inStock ? 2 : 0) + headBonus;
    candidates.push({ product, score, exactName, fullQuery: matched.length === sig.length });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}
function matchCatalogProduct(
  dataset: StoreDataset,
  rawQuery: string,
  kinds?: ProductKind[],
): RobotCatalogMatch | null {
  return matchCatalogCandidates(dataset, rawQuery, kinds)[0] ?? null;
}
/** Ứng viên hiển thị cho hỏi giá/tồn/bán mơ hồ: bỏ món thừa hậu tố
 * biến thể so với câu hỏi (13 Pro ≠ 13 Pro Max, 13 ≠ 13 Pro) và
 * món điểm thấp hẳn so với ứng viên đầu (món cùng họ khác model). */
function displayCandidates(
  dataset: StoreDataset,
  rawQuery: string,
  kinds?: ProductKind[],
): RobotCatalogMatch[] {
  const all = matchCatalogCandidates(dataset, rawQuery, kinds);
  if (all.length <= 1) return all;
  const queryToks = new Set(catalogTokens(plain(rawQuery)));
  const sameVariant = all.filter((c) => {
    const toks = new Set(catalogTokens(`${c.product.name} ${c.product.model}`));
    return !VARIANT_SUFFIX_TOKENS.some((t) => toks.has(t) && !queryToks.has(t));
  });
  const pool = sameVariant.length ? sameVariant : all;
  const top = pool[0].score;
  // exactName cộng 100 điểm nên ứng viên biến thể cùng model (loại
  // tốt/zin) thấp hơn ~100 — ngưỡng 120 giữ đúng họ, vẫn loại món
  // khớp yếu hẳn.
  return pool.filter((c, i) => i === 0 || c.score >= top - 120).slice(0, 8);
}

/** KHỚP CATALOG THẮNG PHÂN LOẠI (vòng 3, sửa gốc NO-GO checker vòng
 * 2): tên món ĐÃ CÓ trong kho xuất hiện nguyên cụm trong câu lệnh
 * (toàn tên, hoặc tiền tố tên + hậu tố model/phẩm chất — "cảm ứng"
 * của "Cảm ứng iPhone 12" trong phiếu) là bằng chứng món đó, thắng
 * mọi phân loại theo danh từ cứng: không xếp điện thoại, không chặn
 * nhiều-ý vì chữ nghiệp vụ nằm trong tên món (ứng/chuyển/thu/giá/
 * bán/chi...), không residual chặn token tên món. Vocab danh từ chỉ
 * còn là lớp phụ cho món CHƯA có trong kho. Một món khớp -> SKU/giá
 * món đó; nhiều món cùng cụm -> liệt kê ứng viên, không tự chọn. */
const CATALOG_SPAN_SUFFIX = new Set((
  "iphone ip samsung galaxy xiaomi redmi oppo vivo realme huawei honor oneplus nokia tecno infinix asus sony google pixel motorola nothing iqoo poco sharp lg htc zte nubia redmagic lenovo meizu itel vsmart bphone apple " +
  "pro max plus ultra mini fe lite se fold flip note reno find mate magic spark hot camon narzo zenfone xperia nord ace edge nova pura pova aquos blade " +
  "zin boc may clone loai tot chinh hang cao cap xs xr x gb tb mah wh mm cm inch hz w v a kg g ml l " +
  "den trang xanh do vang hong tim xam bac nau black white blue red green gold silver gray grey pink purple yellow brown"
).split(" "));
const catalogSpanTokens = (text: unknown): string[] =>
  plain(String(text ?? "")).split(/[^a-z0-9]+/).filter(Boolean);
interface CatalogSpan { product: Product; start: number; end: number; full: boolean; text: string }
function catalogSpansIn(dataset: StoreDataset | undefined, plainText: string): CatalogSpan[] {
  if (!dataset?.products?.length) return [];
  const toks = catalogSpanTokens(plainText);
  if (!toks.length) return [];
  const out: CatalogSpan[] = [];
  for (const product of dataset.products) {
    const nameToks = catalogSpanTokens(product.name);
    if (!nameToks.length) continue;
    // Toàn tên nguyên cụm.
    let foundFull = false;
    for (let i = 0; i + nameToks.length <= toks.length; i++) {
      if (nameToks.every((t, j) => toks[i + j] === t)) {
        out.push({ product, start: i, end: i + nameToks.length, full: true, text: nameToks.join(" ") });
        foundFull = true;
      }
    }
    if (foundFull || nameToks.length < 2) continue;
    // Tiền tố tên (danh từ món) + hậu tố chỉ gồm model/hãng/phẩm
    // chất/màu/đơn vị: "thay cảm ứng" khớp "Cảm ứng iPhone 12",
    // "loa chuông" khớp "Loa chuông iPhone 11 Zin". Tiền tố phải có
    // token phân biệt (không phải hãng/model trần) để "iPhone 12"
    // trần không cướp món theo model thành món đó.
    for (let len = nameToks.length - 1; len >= 1; len--) {
      const suffix = nameToks.slice(len);
      if (!suffix.every((t) => CATALOG_SPAN_SUFFIX.has(t) || /\d/.test(t))) continue;
      const prefix = nameToks.slice(0, len);
      if (!prefix.some((t) => !CATALOG_SPAN_SUFFIX.has(t) && !/\d/.test(t) && t.length >= 2)) continue;
      if (len === 1 && prefix[0].length < 3) continue;
      let hit = false;
      for (let i = 0; i + len <= toks.length; i++) {
        if (prefix.every((t, j) => toks[i + j] === t)) {
          out.push({ product, start: i, end: i + len, full: false, text: prefix.join(" ") });
          hit = true;
        }
      }
      if (hit) break;
    }
  }
  return out.sort((a, b) => (b.end - b.start) - (a.end - a.start) || Number(b.full) - Number(a.full));
}
/** Token nghiệp vụ nằm TRONG cụm tên món đã có không phải ý lệnh:
 * che thành xmon cho mọi cổng phân loại/đa ý/thu nợ/nav/hỏi giá
 * ("cảm ứng" ứng tiền, "jack chuyển" chuyển màn, "micro thu âm"
 * thu tiền, "giá đỡ" hỏi giá, "bàn phím" bán). Động từ thật ngoài
 * cụm tên món giữ nguyên nên đa ý thật vẫn chặn. */
const CATALOG_TRIGGER_TOKS = new Set((
  "ban thu chi ghi mo xem nhap tao lap thay sua kem hoi gia ton no coc tra dua gui nhan chuyen khoan ung ep dan " +
  "huy xoa hoan thanh toan dat hen giam bot khach tien von goc cong phieu don kho hang day tam cach"
).split(" "));
function maskCatalogTriggers(dataset: StoreDataset | undefined, plainText: string): string {
  const toks = catalogSpanTokens(plainText);
  if (!toks.length || !dataset?.products?.length) return plainText;
  const spans = catalogSpansIn(dataset, toks.join(" "));
  if (!spans.length) return toks.join(" ");
  const masked = [...toks];
  for (const span of spans) {
    for (let i = span.start; i < span.end; i++) {
      if (CATALOG_TRIGGER_TOKS.has(masked[i])) masked[i] = "xmon";
    }
  }
  return masked.join(" ");
}
/** Cụm tên món không phải máy đứng trong câu/segment: món theo
 * model đã có thắng nhắc model trần. Cụm phải bắt đầu không muộn
 * hơn vị trí model (ốp kèm sau máy chính không cướp máy chính). */
function catalogNonPhoneSpan(dataset: StoreDataset | undefined, plainText: string): CatalogSpan | null {
  const spans = catalogSpansIn(dataset, plainText)
    .filter((s) => !isPhoneKind(s.product.kind) && !s.product.imei);
  return spans[0] ?? null;
}

/** Model máy nhận từ KHO THẬT (checker V8 họ 1 + V9 model không số):
 * segment khớp đúng model của một món trong kho (máy kind máy/IMEI,
 * hoặc model ghi trên pin/ốp/linh kiện cùng máy) thì đó là model máy
 * đó — mọi hãng/model/hậu tố (TCL/Alcatel/Coolpad, Z Flip6, iPhone
 * 16e, iPhone SE, Google Pixel Fold, Teracube Thrive, hãng/model chữ
 * lạ kế tiếp) không phụ thuộc danh sách hãng/series trong detectModel
 * và KHÔNG đòi token chứa số. Khớp nguyên cụm liên tục trong câu;
 * máy thật thắng món theo model, model dài thắng model ngắn (S24
 * Ultra không rút thành S24). Danh từ phụ kiện đứng trước model
 * ("ốp lưng iPhone SE") vẫn là phụ kiện — nơi gọi kiểm vị trí.
 * Chặn cướp oan: model không số lấy từ món KHÔNG phải máy (pin/ốp/CL)
 * phải có token phân biệt (không phải từ thường/phụ kiện/màu như
 * "Type C", "Sạc Nhanh", "Chống Nhìn Trộm" ghi ở ô model phụ kiện);
 * model 1 token chỉ nhận từ máy thật trong kho (kind máy/IMEI, token
 * dài phân biệt) — từ thường trùng tên model không cướp lệnh khác. */
interface WarehouseModelEntry { model: string; tokens: string[]; product: Product; score: number }
const GENERIC_MODEL_TOKENS = new Set((
  "type usb pd qc lightning micro sac nhanh khong day chong nhin trom trong suot " +
  "den trang xanh do vang hong tim xam bac nau kem silicon da nhua kinh cuong luc " +
  "op lung bao pin man hinh camera loa mic sim the nho cap day cu bo tai nghe " +
  "phu kien linh kien dich vu ve sinh ep chuan zin dung luong mau may dien thoai " +
  "phone mobile smart pro max plus ultra mini lite note air fold flip se fe " +
  "black white blue red green gold silver gray grey pink purple yellow brown " +
  "braided nylon woven mesh fabric leather carbon kevlar rugged crystal clear " +
  "matte glossy transparent magnetic wireless charging fast armor shockproof waterproof"
).split(" "));
const warehouseModelCache = new WeakMap<StoreDataset, WarehouseModelEntry[]>();
function warehouseModelEntries(dataset: StoreDataset): WarehouseModelEntry[] {
  const cached = warehouseModelCache.get(dataset);
  if (cached) return cached;
  const entries: WarehouseModelEntry[] = [];
  for (const product of dataset.products) {
    let modelRaw = clean(product.model || "");
    const isPhone = isPhoneKind(product.kind) || Boolean(product.imei);
    if (!modelRaw && isPhoneKind(product.kind)) {
      // Máy kho trống ô model: suy từ tên bỏ "điện thoại/máy" đầu,
      // dung lượng + màu cuối ("Điện thoại Teracube Thrive 128GB" ->
      // "Teracube Thrive", "iPhone SE đen 128GB" -> "iPhone SE").
      modelRaw = clean(product.name.replace(/\b\d+\s*(?:gb|tb)\b/gi, " ")
        .replace(/\s+(?:64|128|256|512|1024)\s*$/, "")
        .replace(/^(?:điện thoại|dien thoai|máy|may)\s+/i, "")
        .replace(/\s+(?:đen|den|trắng|trang|xanh|đỏ|do|vàng|vang|hồng|hong|tím|tim|xám|xam|bạc|bac|nâu|nau|kem)\s*$/i, ""));
    }
    if (!modelRaw) continue;
    const tokens = normalizeVariantText(modelRaw).split(" ").filter(Boolean);
    const hasDigit = tokens.some((t) => /\d/.test(t));
    const distinctive = tokens.some((t) => t.length >= 3 && !GENERIC_MODEL_TOKENS.has(t));
    if (tokens.length >= 2) {
      // Model không số từ món theo model phải có token phân biệt;
      // máy thật trong kho là bằng chứng đủ cho mọi cụm model chữ.
      if (!hasDigit && !isPhone && !distinctive) continue;
    } else if (tokens.length === 1) {
      if (!isPhone || tokens[0].length < 4 || GENERIC_MODEL_TOKENS.has(tokens[0])) continue;
    } else continue;
    entries.push({
      model: modelRaw, tokens, product,
      score: tokens.length * 10 + (isPhoneKind(product.kind) ? 5 : 0) + (product.model ? 2 : 0),
    });
  }
  warehouseModelCache.set(dataset, entries);
  return entries;
}
function warehouseModelIn(
  dataset: StoreDataset | undefined,
  text: string,
): { model: string; product: Product } | null {
  if (!dataset) return null;
  const textTokens = normalizeVariantText(text).split(" ").filter(Boolean);
  if (!textTokens.length) return null;
  let best: WarehouseModelEntry | null = null;
  for (const entry of warehouseModelEntries(dataset)) {
    const { tokens } = entry;
    let hit = false;
    for (let i = 0; i + tokens.length <= textTokens.length && !hit; i++) {
      hit = tokens.every((t, j) => textTokens[i + j] === t);
    }
    if (hit && (!best || entry.score > best.score)) best = entry;
  }
  return best ? { model: best.model, product: best.product } : null;
}
/** Model tốt nhất cho câu lệnh: model kho exact (đủ hậu tố Fusion/
 * 2a/X9c đúng chữ kho) thắng detectModel rút gọn/sai hoa thường khi
 * dài bằng/dài hơn; detectModel thắng khi kho ghi model tắt. */
function bestModelIn(dataset: StoreDataset | undefined, text: string): string {
  const detected = detectModel(text);
  const warehouse = warehouseModelIn(dataset, text)?.model || "";
  if (!warehouse) return detected;
  if (!detected) return warehouse;
  const whTokens = normalizeVariantText(warehouse).split(" ").filter(Boolean).length;
  const detTokens = normalizeVariantText(detected).split(" ").filter(Boolean).length;
  return whTokens >= detTokens ? warehouse : detected;
}

const SALE_KINDS: ProductKind[] = ["phu_kien", "cuong_luc", "sim", "dich_vu"];
const isTempSaleKind = (kind: string) => kind === "cuong_luc" || kind === "sim" || kind === "dich_vu";
interface SaleSegmentMatch { product: Product | null; blocked: string }
/** Danh từ đầu món quyết định họ bán nhanh/phiếu khi kind lưu lệch
 * nhóm dữ liệu cũ (30/12): cáp/ốp/CL/SIM lưu "linh_kien" vẫn bán
 * nhanh; pin/màn/loa trong lưu "phu_kien" vẫn chỉ gắn phiếu. */
const PART_MODEL_LOOKAHEAD = "(?=iphone|ip\\d|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|huawei|honor|oneplus|nokia|tecno|infinix|asus|sony|google|pixel|motorola|nothing|iqoo|poco|sharp|lg|htc|zte|nubia|redmagic|lenovo|meizu|itel|vsmart|bphone|apple)";
const PART_NOUN_SRC = "(?:face ?id|van tay|nut (?:nguon|am luong|home|tang giam)|phim (?:nguon|am luong|home)|ang[ -]ten|anten|vo may|nap lung|kinh (?:lung|camera|mat)|mat kinh|khung (?:vien|may)|loa (?:trong|ngoai|nghe)|luoi loa|mic|micro|microphone|camera (?:truoc|sau|selfie)|camera|chan sac|cum sac|cong sac|duoi sac|cap (?:man hinh|man|nguon|am luong|volume|face id|wifi|song|loa|sac trong)|day (?:nguon|am luong|volume)|khay (?:sim|the)|man hinh|ic (?:nguon|sac|audio|wifi|song|cam ung|hien thi)|bo mach|mainboard|main|cam bien|den flash|den nen|flash|wifi|gioang|oc vit|rung|ron|linh kien"
  + `|vo ${PART_MODEL_LOOKAHEAD}|kinh ${PART_MODEL_LOOKAHEAD}|loa ${PART_MODEL_LOOKAHEAD}|man ${PART_MODEL_LOOKAHEAD}|ic ${PART_MODEL_LOOKAHEAD})`;
const PART_FAMILY_RE = new RegExp(`\\b${PART_NOUN_SRC}\\b`);
const isPartHeadName = (name: string) =>
  new RegExp(`^(?:pin(?! du phong)|${PART_NOUN_SRC})\\b`).test(plain(name));
const isAccessoryHeadName = (name: string) =>
  /^(?:cap sac|day sac|cu sac|bo sac|tai nghe|op lung|bao da|cuong luc|kinh cuong luc|sim|sac du phong|pin du phong|sac khong day|de sac|loa bluetooth|the nho|adapter|chuot|vi da|tui|balo|gia do|moc khoa|day deo|mieng dan|tam dan|but cam ung|dong ho|den|quat|tivi|usb)\b/.test(plain(name));
function matchSaleSegment(ctx: RobotContext, rawSegment: string): SaleSegmentMatch {
  if (isPhoneMentionSegment(rawSegment, ctx.dataset)) {
    const model = bestModelIn(ctx.dataset, rawSegment);
    return { product: null, blocked: `${model || "Điện thoại"} là điện thoại — bán qua lệnh "bán điện thoại ${model}" để vào giỏ đúng IMEI/nợ, Robot không thay bằng ốp/cường lực cùng model.` };
  }
  let hit = matchCatalogProduct(ctx.dataset, rawSegment, SALE_KINDS);
  if (!hit) {
    // xN cuối segment lead phụ kiện là SL (bao da Meridian Sol x2):
    // gỡ xN rồi khớp lại, SL đọc ở qtyIn cùng luật catalog-aware.
    const tq = trailingQtyX(plain(rawSegment), ctx.dataset);
    if (tq != null) {
      const stripped = plain(rawSegment).replace(new RegExp(`\\bx\\s*${tq}\\b`), " ");
      hit = matchCatalogProduct(ctx.dataset, stripped, SALE_KINDS);
    }
  }
  if (!hit) {
    // Phụ kiện thật lưu kind linh_kien/pin lệch nhóm: khớp theo tên
    // vẫn bán nhanh đúng SKU, không báo nhầm "chỉ gắn phiếu".
    const anyKind = matchCatalogProduct(ctx.dataset, rawSegment);
    if (anyKind && (anyKind.exactName || anyKind.fullQuery)
      && isAccessoryHeadName(anyKind.product.name) && !isPartHeadName(anyKind.product.name)) {
      hit = anyKind;
    }
  }
  if (hit) {
    const p = hit.product;
    // Pin/linh kiện thật lưu kind phu_kien lệch nhóm: vẫn chỉ gắn
    // phiếu, tuyệt đối không vào giỏ Bán nhanh.
    if (isPartHeadName(p.name)) {
      const cands = displayCandidates(ctx.dataset, rawSegment)
        .filter((c) => isPartHeadName(c.product.name));
      const candText = cands.length > 1
        ? ` Có ${cands.length} ứng viên khớp — anh chọn đúng SKU: ${cands.map((c) => `${c.product.name} (${c.product.sku}, tồn ${c.product.qty}, giá khách ${formatVnd(c.product.price)})`).join("; ")}.`
        : "";
      return { product: null, blocked: `${p.name} (${p.sku}) là pin/linh kiện — chỉ gắn qua phiếu sửa chữa, không vào giỏ Bán nhanh.${candText} Chưa ghi sổ / chưa trừ kho.` };
    }
    // Nhiều ứng viên bán nhanh cùng khớp mà không có món khớp tên
    // chính xác: hỏi chọn đúng SKU, không tự nạp món đầu lặng.
    if (!hit.exactName && !skuIn(rawSegment, ctx.dataset)) {
      const allCands = displayCandidates(ctx.dataset, rawSegment)
        .filter((c) => (SALE_KINDS.includes(c.product.kind) || isAccessoryHeadName(c.product.name))
          && !isPartHeadName(c.product.name)
          && (isTempSaleKind(c.product.kind) || (c.product.qty > 0 && c.product.status !== "da_ban")));
      // Chỉ chặn khi ứng viên cùng tên/model, khác nhau ở từ phẩm
      // chất (loại tốt/zin/chính hãng) mà câu không nói rõ — chọn
      // sai SKU là sai giá. Món generic khác thuộc tính số/hãng
      // (củ sạc 20W/35W, bao da) giữ luật live: nạp món khớp nhất,
      // preview hiện SKU để anh kiểm tại giỏ trước thanh toán.
      const QUAL = new Set(["loai", "tot", "zin", "boc", "may", "clone", "chinh", "hang", "cao", "cap", "xin", "dep", "ben", "moi", "chuan"]);
      const nameToks = (prod: Product) => new Set(plain(prod.name).split(" ").filter(Boolean));
      const topToks = allCands.length ? nameToks(allCands[0].product) : new Set<string>();
      const cands = allCands.filter((c) => {
        const toks = nameToks(c.product);
        const diff = [...toks].filter((t) => !topToks.has(t))
          .concat([...topToks].filter((t) => !toks.has(t)));
        return diff.length > 0 && diff.every((t) => QUAL.has(t));
      });
      if (allCands.length > 1 && cands.length >= 1 && cands.some((c) => c.product.price !== allCands[0].product.price)) {
        const list = [allCands[0], ...cands];
        return { product: null, blocked: `Có ${list.length} ứng viên khớp — anh chọn đúng SKU rồi gõ lại kèm mã/tên đầy đủ: ${list.map((c) => `${c.product.name} (${c.product.sku}, tồn ${c.product.qty}, giá khách ${formatVnd(c.product.price)})`).join("; ")}. Chưa nạp giỏ, chưa ghi sổ / chưa trừ kho.` };
      }
    }
    if (p.price <= 0) return { product: null, blocked: `${p.name} (${p.sku}) chưa có giá bán trong kho — Robot không nạp giỏ, anh nhập giá ở Kho trước.` };
    if (!isTempSaleKind(p.kind) && (p.qty <= 0 || p.status === "da_ban" || p.status === "het_hang")) {
      return { product: null, blocked: `${p.name} (${p.sku}) đã hết tồn (còn ${Math.max(0, p.qty)}) — Robot không lấy món khác thay, anh nhập thêm ở Kho.` };
    }
    return { product: p, blocked: "" };
  }
  // Không có món bán nhanh khớp: nếu câu lệnh chỉ đúng pin/linh kiện/
  // máy thì báo rõ đường đúng, không nạp giỏ bán nhanh.
  const any = matchCatalogProduct(ctx.dataset, rawSegment);
  if (any && (any.exactName || any.fullQuery)) {
    const p = any.product;
    if ((p.kind === "pin" || p.kind === "linh_kien") && !isAccessoryHeadName(p.name)) {
      // Nhiều SKU cùng khớp: liệt kê ứng viên để anh chọn đúng mã
      // trên phiếu, không tự chọn một món lặng (prompt 30/12).
      const cands = displayCandidates(ctx.dataset, rawSegment)
        .filter((c) => c.product.kind === "pin" || c.product.kind === "linh_kien");
      const candText = cands.length > 1
        ? ` Có ${cands.length} ứng viên khớp — anh chọn đúng SKU: ${cands.map((c) => `${c.product.name} (${c.product.sku}, tồn ${c.product.qty}, giá khách ${formatVnd(c.product.price)})`).join("; ")}.`
        : "";
      return { product: null, blocked: `${p.name} (${p.sku}) là ${p.kind === "pin" ? "pin" : "linh kiện"} — chỉ gắn qua phiếu sửa chữa, không vào giỏ Bán nhanh.${candText} Chưa ghi sổ / chưa trừ kho.` };
    }
    if (isPhoneKind(p.kind)) {
      return { product: null, blocked: `${p.name} (${p.sku}) là điện thoại — bán qua lệnh "bán điện thoại ${p.model || p.name}" để vào giỏ đúng IMEI/nợ.` };
    }
  }
  return { product: null, blocked: "" };
}
function findSaleProduct(ctx: RobotContext, segmentPlain: string, rawSegment: string): Product | null {
  void segmentPlain;
  return matchSaleSegment(ctx, rawSegment).product;
}
const SALE_HEAD_NOUN = "(?:but cam ung|dong ho|thuoc do|so tay|kinh lup|cuong luc|day sac|cap sac|sac du phong|sac khong day|cu sac|bo sac|tai nghe|sim|ve sinh may|ep kinh|op lung|bao da|de sac|tui xach|tui chong soc|balo|gia do|loa bluetooth|the nho|chuot|ban phim|ban chai|mic|camera|quat|tivi|o cung|ssd|ram|mieng dan|tam dan|tui deo|tui|day deo|moc khoa|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|chan de|kep|gay|khay)";
/** Nối kèm/tặng/biếu là biên segment giỏ như và/+/kèm (checker V5):
 * "bán máy tặng máy thứ hai" chặn tách từng IMEI, "bán ốp/CL kèm
 * máy trần trùng model" không lặng bán riêng ốp/CL nuốt máy, tặng
 * phụ kiện đúng model nạp giỏ trộn như kèm phụ kiện. "Tăng giá"
 * không dấu (tang gia) không phải tặng. Họ khuyến mãi/cho/thưởng +
 * thêm/kèm/luôn (checker V6) cùng luật: máy thứ hai sau mọi cụm
 * tặng/cho thêm/khuyến mãi chặn tách, không lặng nuốt máy, tên
 * khách không bẩn "Thêm". Giỏ nối cùng/cùng với/đi cùng/gồm cả/bao
 * gồm cũng là biên segment như kèm (giỏ "cùng" nạp đúng 2 món);
 * "cùng lúc/đồng thời/song song" nối hai món giỏ tách segment, nối
 * hai ý nghiệp vụ đã bị chặn đa ý trước. Không dấu "cung" chỉ tách
 * khi món/máy đứng ngay sau (ốp cứng/cung cấp không phải nối),
 * "gom" trần là gốm nên chỉ gồm cả/bao gồm không dấu mới tách. */
const KEM_REST_RE = /\s+(?:bên cạnh đó|ben canh do|mặt khác|mat khac|hơn nữa|hon nua|tiếp theo|tiep theo|tiếp đó|tiep do|sau đó|sau do|đồng thời|dong thoi|cùng lúc|cung luc|song song|cùng với cả|cùng với|đi cùng|cùng(?!\s+(?:lúc|nhau)\b)|cung voi ca|cung voi|di cung|cung(?=\s+(?:\d{1,3}\s+)?(?:cu sac|cap sac|day sac|bo sac|op lung|cuong luc|tai nghe|sac du phong|sim|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|tecno|infinix|asus|sony|pixel|motorola|nothing|iqoo|poco|sharp|itel|dien thoai)\b)|gồm cả|gồm|gom ca|đi kèm theo|đi kèm|kèm quà|di kem theo|di kem|kem qua|quà tặng kèm|quà tặng|quà kèm|tặng quà|qua tang kem|qua tang|qua kem|tang qua|khuyến mãi(?=\s+giảm\b)|khuyen mai(?=\s+giam\b)|khuyến mãi(?:\s+(?:thêm|kèm|luôn))?(?!\s+(?:giảm|\d))|khuyen mai(?:\s+(?:them|kem|luon))?(?!\s+(?:giam|\d))|khuyến mại(?=\s+giảm\b)|khuyen mai(?=\s+giam\b)|khuyến mại(?:\s+(?:thêm|kèm|luôn))?(?!\s+(?:giảm|\d))|ưu đãi(?:\s+(?:thêm|kèm|luôn))?(?!\s+(?:giảm|\d))|uu dai(?:\s+(?:them|kem|luon))?(?!\s+(?:giam|\d))|combo(?:\s+(?:thêm|kèm|luôn))?(?=\s+(?:\d{1,3}\s+)?(?:cu sac|cap sac|day sac|bo sac|op lung|cuong luc|tai nghe|sac du phong|sim|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|tecno|infinix|asus|sony|pixel|motorola|nothing|iqoo|poco|sharp|itel|dien thoai)\b)|cho\s+(?:thêm|kèm|luôn|không(?:\s+tiền)?|free|miễn phí)|cho\s+(?:them|kem|luon|khong(?:\s+tien)?|mien phi)|thưởng cho|thuong cho|thưởng(?:\s+(?:thêm|kèm|luôn))?(?!\s+(?:cho|tiền)\b)|thuong(?:\s+(?:them|kem|luon))?(?!\s+(?:cho|tien)\b)|được tặng(?:\s+(?:thêm|kèm|luôn))?|duoc tang(?:\s+(?:them|kem|luon))?|tặng(?:\s+(?:kèm|theo|sẵn|luôn|thêm|ngay|liền|chung|cùng))*|tang(?:\s+(?:kem|theo|san|luon|them|ngay|lien|chung|cung))*(?!\s+(?:giá|gia)\b)|biếu(?:\s+(?:kèm|theo|sẵn|luôn|thêm|ngay|liền|chung|cùng))*|bieu(?:\s+(?:kem|theo|san|luon|them|ngay|lien|chung|cung))*|miễn phí(?:\s+(?:thêm|kèm|luôn))?|mien phi(?:\s+(?:them|kem|luon))?|không tính tiền(?:\s+thêm)?|khong tinh tien(?:\s+them)?|không lấy tiền(?:\s+thêm)?|khong lay tien(?:\s+them)?|free(?:\s+(?:kèm|kem|thêm|them|luôn|luon))?|đi theo|di theo|với cả|voi ca|với(?=\s+(?:\d{1,3}\s+)?(?:củ sạc|cáp sạc|dây sạc|bộ sạc|ốp lưng|cường lực|tai nghe|sạc dự phòng|sim|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|tecno|infinix|asus|sony|pixel|motorola|nothing|iqoo|poco|sharp|itel|điện thoại)\b)|voi(?=\s+(?:\d{1,3}\s+)?(?:cu sac|cap sac|day sac|bo sac|op lung|cuong luc|tai nghe|sac du phong|sim|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|tecno|infinix|asus|sony|pixel|motorola|nothing|iqoo|poco|sharp|itel|dien thoai)\b)|lẫn|lan(?=\s+(?:\d{1,3}\s+)?(?:cu sac|cap sac|day sac|bo sac|op lung|cuong luc|tai nghe|sac du phong|sim|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|tecno|infinix|asus|sony|pixel|motorola|nothing|iqoo|poco|sharp|itel|dien thoai)\b)|thêm nữa(?=\s+(?:\d{1,3}\s+)?(?:củ sạc|cáp sạc|dây sạc|bộ sạc|ốp lưng|cường lực|tai nghe|sạc dự phòng|sim|iphone|samsung|xiaomi|oppo|vivo|realme|honor|điện thoại)\b)|them nua(?=\s+(?:\d{1,3}\s+)?(?:cu sac|cap sac|day sac|bo sac|op lung|cuong luc|tai nghe|sac du phong|sim|iphone|samsung|xiaomi|oppo|vivo|realme|honor|dien thoai)\b)|thêm(?=\s+(?:\d{1,3}\s+)?(?:củ sạc|cáp sạc|dây sạc|bộ sạc|ốp lưng|cường lực|tai nghe|sạc dự phòng|sim|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|tecno|infinix|asus|sony|pixel|motorola|nothing|iqoo|poco|sharp|itel|điện thoại)\b)|them(?=\s+(?:\d{1,3}\s+)?(?:cu sac|cap sac|day sac|bo sac|op lung|cuong luc|tai nghe|sac du phong|sim|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|tecno|infinix|asus|sony|pixel|motorola|nothing|iqoo|poco|sharp|itel|dien thoai)\b)|xong(?=\s+(?:\d{1,3}\s+)?(?:củ sạc|cáp sạc|ốp lưng|cường lực|tai nghe|sạc dự phòng|sim|iphone|samsung|xiaomi|oppo|honor|điện thoại|mở|ghi|bán|nhập|tạo)\b))\s+/gi;
/** Biên segment kèm = họ negator + họ nối đa ý DÙNG CHUNG sinh từ
 * NEG_BOUNDARY_PLAIN/MULTI_CONN_PLAIN (một nguồn, có dấu + không
 * dấu) + họ tặng/biếu/khuyến mãi/cùng/với còn lại ở KEM_REST_RE. */
const KEM_CONNECTOR_RE = new RegExp(
  `\\s+(?:${diacriticInsensitiveSrc(NEG_BOUNDARY_PLAIN)}|${diacriticInsensitiveSrc(MULTI_CONN_PLAIN)}|${KEM_REST_RE.source.slice("\\s+(?:".length, -")\\s+".length)})\\s+`,
  "gi",
);
function splitSaleSegments(ctx: RobotContext, text: string): string[] {
  return text.split(KEM_CONNECTOR_RE).flatMap((part) => splitSegments(part)).flatMap((seg) => {
    const sp = plain(seg);
    if (matchSaleSegment(ctx, seg).product) return [seg];
    const hits = [...sp.matchAll(new RegExp(`\\b(${SALE_HEAD_NOUN}|usb|adapter)\\b`, "g"))];
    if (hits.length < 2) return [seg];
    const cuts = hits.slice(1).map((h) => {
      const before = sp.slice(0, h.index);
      const qtyAt = before.search(/\b\d{1,3}\s*$/);
      const isHead = new RegExp(`^${SALE_HEAD_NOUN}$`).test(h[1]);
      if (!isHead && qtyAt < 0) return -1;
      return qtyAt >= 0 ? qtyAt : h.index;
    }).filter((at) => at > 0);
    if (!cuts.length) return [seg];
    const parts: string[] = [];
    let last = 0;
    for (const at of cuts) { parts.push(sp.slice(last, at).trim()); last = at; }
    parts.push(sp.slice(last).trim());
    return parts.filter(Boolean);
  });
}
/** Segment chỉ là cụm thanh toán/khách/giảm/hẹn (không tên món) thì
 * thuộc phần giỏ chung; segment có nội dung món mà không khớp kho
 * phải báo chặn, không lặng bỏ qua (preview nạp món khác/nuốt món). */
function isClauseSegment(sp: string): boolean {
  if (/^(?:cho|khach|anh|chi|em|co|chu|bac)(?:\s+\S+){0,4}$/.test(sp) && !/\d+\s*(?:k|tr|dong)\b/.test(sp)) return true;
  const clause = new Set("tra thu dua gui nhan ck chuyen khoan tien mat giam bot hen con no khach cho anh chi em co chu bac dat coc truoc du het sau ngay mai hom nay sdt gia ban khong va roi kem mien phi uu dai combo qua theo duoc ca lan voi xong dong nao gi them nua can phai chua khoi chang dung lay tinh doi nop thanh toan nhat thiet bat buoc viec cha dau sao noi den toi bao gom phan bo sung cong luon manh han tiep kich sap san chut dinh cuc soc cham day ben tung noc banh phanh nac mac toi ly hoi dai lam doi".split(" "));
  return sp.split(" ").filter(Boolean).every((t) =>
    clause.has(t) || /^\d+(?:[.,]\d+)?(?:k|tr|trieu|dong|vnd|d)?$/.test(t)
    || /^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$/.test(t) || /^0\d{9}$/.test(t));
}

const ACCESSORY_NOUN_RE = new RegExp(`but cam ung|dong ho|thuoc do|so tay|kinh lup|op lung|bao da|vi da|de sac|tui xach|tui chong soc|balo|cuong luc|day sac|cap sac|cu sac|bo sac|tai nghe|sac du phong|sac khong day|\\bsim\\b|ve sinh|ep kinh|loa bluetooth|the nho|\\busb\\b|adapter|chuot|gia do|\\bpin\\b|phu kien|ban phim|ban chai|mieng dan|tam dan|tui deo|tui|den|day deo|moc khoa|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|chan de|\\b(?:kep|gay|khay)\\b|\\b${PART_NOUN_SRC}\\b`);
// Danh từ phụ kiện trần dẫn đầu segment (sau bán/thêm/kèm/tặng + SL):
// "bán cáp Braided Nylon", "kèm củ GaN Pro", "bán dây Kevlar Armor" là
// phụ kiện có model riêng phân biệt giả, không phải máy trần — model
// phụ kiện chữ lạ đứng sau danh từ món không cướp thành điện thoại
// (checker V10). Chỉ tính khi dẫn đầu segment để "máy cũ <model>" /
// "cao cấp <model>" không bị chữ cũ/cấp (cu/cap) cướp.
const ACCESSORY_LEAD_NOUN = `(?:but cam ung|dong ho|thuoc do|so tay|kinh lup|op lung|bao da|vi da|de sac|tui xach|tui chong soc|balo|kinh cuong luc|cuong luc|kinh|day sac|cap sac|cap|day|cu sac|bo sac|cu|tai nghe|sac du phong|sac khong day|sim|ve sinh|ep kinh|loa bluetooth|loa|the nho|usb|adapter|chuot|gia do|pin|phu kien|dich vu|ban phim|ban chai|op|ssd|o cung|ram|tivi|quat|mieng dan|tam dan|tui deo|tui|den|day deo|moc khoa|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|chan de|kep|gay|khay|vi|de|${PART_NOUN_SRC})`;
const ACCESSORY_LEAD_RE = new RegExp(`^(?:ban|them|kem|tang|bieu|cho|lay|dua)?\\s*(?:${QTY_LEAD_SRC}\\s+)?(${ACCESSORY_LEAD_NOUN})\\b`);
/** Segment nhắc một chiếc máy (model/điện thoại/IMEI đứng trước danh
 * từ phụ kiện/linh kiện): "Xiaomi 14 Pro trả đủ", "điện thoại S24
 * Ultra" là máy; "ốp lưng Xiaomi 14 Pro", "pin Xiaomi 14" là món
 * theo model, không phải máy thứ hai. */
function isPhoneMentionSegment(seg: string, dataset?: StoreDataset): boolean {
  const sp = plain(seg).replace(/\bpin\s*\d+\s*%/g, " ");
  // Khớp catalog thắng model trần (vòng 3): segment chứa cụm tên món
  // không-phải-máy đã có (cảm ứng/loa chuông/dán PPF/tên lạ bất kỳ)
  // bắt đầu trước hoặc tại model là món theo model, không phải máy.
  // Cụm món đứng SAU model trần (máy chính kèm ốp) vẫn là máy chính.
  const catSpan = catalogNonPhoneSpan(dataset, sp);
  if (catSpan) {
    const toks = catalogSpanTokens(sp);
    const modelToks = catalogSpanTokens(bestModelIn(dataset, seg));
    let modelAt = -1;
    if (modelToks.length) {
      for (let i = 0; i + modelToks.length <= toks.length; i++) {
        if (modelToks.every((t, j) => toks[i + j] === t)) { modelAt = i; break; }
      }
    }
    const phoneAt = toks.findIndex((t, i) => t === "dien" && toks[i + 1] === "thoai");
    const leadAt = [modelAt, phoneAt].filter((x) => x >= 0);
    if (!leadAt.length || catSpan.start <= Math.min(...leadAt)) return false;
  }
  // Model từ kho thật thắng danh sách hãng: segment khớp máy trong
  // kho mà không có danh từ phụ kiện/linh kiện đứng trước model là
  // nhắc máy trần — không bao giờ nạp ốp/CL cùng model thay máy.
  const model = bestModelIn(dataset, seg);
  const imei = /(?<!\d)\d{15}(?!\d)/.test(sp.replace(/[\s.-]/g, ""));
  if (!model && !/dien thoai/.test(sp) && !imei) return false;
  const phraseAt = sp.search(ACCESSORY_NOUN_RE);
  const leadM = sp.match(ACCESSORY_LEAD_RE);
  const leadAt0 = leadM ? sp.indexOf(leadM[1]) : -1;
  // Danh từ phụ kiện sớm nhất quyết định: "cáp Aramid Braid đen"
  // danh từ cáp dẫn đầu thắng chữ đen (màu) cuối segment.
  const accAt = [phraseAt, leadAt0].filter((x) => x >= 0).sort((a, b) => a - b)[0] ?? -1;
  if (accAt < 0) return true;
  const modelPlain = plain(model);
  const modelAt = model
    ? (sp.indexOf(modelPlain) >= 0 ? sp.indexOf(modelPlain)
      : sp.indexOf(modelPlain.replace(/\bgalaxy\b/g, "").replace(/\s+/g, " ").trim().split(" ")[0]))
    : -1;
  const phoneAt = sp.search(/dien thoai/);
  const leadAt = [modelAt, phoneAt].filter((x) => x >= 0);
  return leadAt.length > 0 && Math.min(...leadAt) < accAt;
}
function phoneMentionCount(text: string, dataset?: StoreDataset): number {
  const split = text.replace(KEM_CONNECTOR_RE, ", ").replace(/\s+(?:với|voi|cùng|cung)\s+/gi, ", ");
  const segs = splitSegments(split).filter((seg) => isPhoneMentionSegment(seg, dataset));
  const imeis = new Set([...text.replace(/[\s.-]/g, "").matchAll(/(?<!\d)\d{15}(?!\d)/g)].map((m) => m[0]));
  return Math.max(segs.length, imeis.size > 1 ? imeis.size : 0);
}
/** FAIL-SAFE CẤU TRÚC máy thứ hai (vòng 18): đếm mọi lần nhắc model
 * máy trong kho thật bất kể connector/filler/động từ tiền lạ đứng
 * giữa (kia/hốt/vét/túm/nắm/bắt/quơ/cào/rinh/cuỗm... hay bất kỳ cụm
 * chưa nhận diện nào) — segment chưa nhận diện chứa máy thứ hai
 * chặn tách từng IMEI, không bán lặng máy nào. Nhắc model sau danh
 * từ phụ kiện/linh kiện (ốp/pin/màn/cường lực...) là món theo model,
 * không tính máy trần; model dài thắng model ngắn chồng lấp. */
function phoneModelMentions(text: string, dataset?: StoreDataset): Array<{ key: string; bare: boolean; start: number; end: number }> {
  if (!dataset) return [];
  const toks = normalizeVariantText(text).split(" ").filter(Boolean);
  const byKey = new Map<string, string[]>();
  for (const e of warehouseModelEntries(dataset)) {
    if (!isPhoneKind(e.product.kind) && !e.product.imei) continue;
    byKey.set(e.tokens.join(" "), e.tokens);
  }
  const entries = [...byKey.values()].sort((a, b) => b.length - a.length);
  const ACC_PREV = new Set("op bao vi de cuong pin man loa camera chan kinh vo mic ron rung sim cap day cu tai sac phu linh the adapter chuot gia moc tui balo den quat tivi ram ssd usb but dong thuoc so face van nut phim ang anten khay khung ic main flash wifi gioang luoi cum duoi cong nap".split(" "));
  const BOUNDARY = new Set("ban tao lap nhap ghi kem tang bieu va roi xong".split(" "));
  const isBareAt = (i: number) => {
    for (let j = i - 1; j >= Math.max(0, i - 5); j--) {
      if (BOUNDARY.has(toks[j])) break;
      if (ACC_PREV.has(toks[j])) return false;
      // Tên khách trùng token model ("cho khách Sovani") không phải
      // máy thứ hai; kèm/tặng + token vẫn là máy (BOUNDARY thắng).
      if (/^(?:khach|anh|chi|em|co|chu|bac)$/.test(toks[j]) && j >= i - 2) return false;
    }
    return true;
  };
  const out: Array<{ key: string; bare: boolean; start: number; end: number }> = [];
  const consumed = new Set<number>();
  for (let i = 0; i < toks.length;) {
    const hit = entries.find((t) => t.every((x, j) => toks[i + j] === x));
    if (!hit) { i++; continue; }
    out.push({ key: hit.join(" "), bare: isBareAt(i), start: i, end: i + hit.length });
    for (let j = i; j < i + hit.length; j++) consumed.add(j);
    i += hit.length;
  }
  // FAIL-SAFE một phần model (vòng 19): token phân biệt DUY NHẤT của
  // một model máy trong kho (Corvina/Ondrelle/Sovani...) nhắc trần
  // ngoài cụm model đầy đủ cũng là nhắc máy đó — máy hai nhắc một
  // phần model chặn tách như đủ model, không nuốt lặng. Token dùng
  // chung nhiều model (iPhone/Samsung/Galaxy/Pro) không tính; nhắc
  // sau danh từ phụ kiện/linh kiện (ốp/pin Sovani) là món theo
  // model, không tính máy trần.
  const tokenKeys = new Map<string, Set<string>>();
  for (const [key, tokens] of byKey) {
    for (const t of tokens) {
      if (!tokenKeys.has(t)) tokenKeys.set(t, new Set());
      tokenKeys.get(t)!.add(key);
    }
  }
  for (let i = 0; i < toks.length; i++) {
    if (consumed.has(i)) continue;
    const t = toks[i];
    if (t.length < 4 || /\d/.test(t) || GENERIC_MODEL_TOKENS.has(t)) continue;
    if (/^(?:iphone|apple|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|huawei|honor|oneplus|nokia|tecno|infinix|asus|sony|google|pixel|motorola|nothing|iqoo|poco|sharp|htc|zte|nubia|redmagic|lenovo|meizu|itel|vsmart|bphone)$/.test(t)) continue;
    const keys = tokenKeys.get(t);
    if (!keys || keys.size !== 1) continue;
    out.push({ key: [...keys][0], bare: isBareAt(i), start: i, end: i + 1 });
  }
  return out.sort((a, b) => a.start - b.start);
}
/** SL ghi rõ trong segment (số/số chữ đầu segment hoặc xN cuối) mà
 * qty đọc được vẫn 1: chặn hỏi rõ, không nạp qty=1 lặng (fail-safe
 * lead lạ ngoài mọi danh sách). */
function explicitQtyMismatch(sp: string, segQty: number, dataset?: StoreDataset): boolean {
  if (segQty !== 1) return false;
  const head = sp.replace(/^(?:ban|kem|tang|bieu|them|lay|dua|cho)\s+/, "");
  const numM = head.match(/^(\d{1,3})\s+[a-z]/);
  if (numM && Number(numM[1]) > 1) return true;
  const wordM = head.match(new RegExp(`^(${QTY_WORD_RE})\\s+[a-z]`));
  // "tấm dán" (tam dan) là danh từ món, không phải SL "tám".
  const headIsNoun = wordM && HEAD_PHRASES.some((h) => (head === h || head.startsWith(`${h} `)) && h.split(" ")[0] === wordM[1]);
  if (wordM && (qtyWordValue(wordM[1]) ?? 1) > 1 && !headIsNoun) return true;
  const xM = sp.match(/\bx\s*(\d{1,3})\b(?:\s+(?:tra|thu|dua|gui|nhan|ck|chuyen khoan|tien mat|du|het|cho|khach|hen|giam|bot)\b[^,;]*)?$/);
  if (xM && Number(xM[1]) > 1 && !(dataset && catalogHasXToken(dataset, Number(xM[1])))) return true;
  return false;
}

/** Màu máy nêu trong lệnh bán (checker V12): "màu hồng/bản màu tím/
 * màu ngọc trai" sau nhãn màu, hoặc màu trần đứng trong segment máy
 * ("Arlo K4 đen") — phải khớp màu/tên máy kho như dung lượng, lệch
 * chặn, kho chưa ghi màu cảnh báo rõ, màu đúng bán bình thường. Tên
 * khách trùng màu (chị Hồng) không phải màu máy. */
const COLOR_LEXICON: Array<[string, string]> = [
  ["xanh la", "xanh lá"], ["xanh duong", "xanh dương"], ["xanh ngoc", "xanh ngọc"],
  ["xanh reu", "xanh rêu"], ["xanh mint", "xanh mint"], ["vang hong", "vàng hồng"],
  ["hong phan", "hồng phấn"], ["den tuyen", "đen tuyền"], ["trang ngoc", "trắng ngọc"],
  ["tim dam", "tím đậm"], ["rose gold", "rose gold"], ["deep purple", "deep purple"],
  ["sierra blue", "sierra blue"], ["alpine green", "alpine green"],
  ["den", "đen"], ["trang", "trắng"], ["hong", "hồng"], ["tim", "tím"], ["vang", "vàng"],
  ["do", "đỏ"], ["cam", "cam"], ["nau", "nâu"], ["xam", "xám"], ["bac", "bạc"],
  ["xanh", "xanh"], ["black", "black"], ["white", "white"], ["pink", "pink"],
  ["purple", "purple"], ["blue", "blue"], ["green", "green"], ["red", "red"],
  ["yellow", "yellow"], ["orange", "orange"], ["brown", "brown"], ["gray", "gray"],
  ["grey", "grey"], ["silver", "silver"], ["gold", "gold"], ["graphite", "graphite"],
  ["midnight", "midnight"], ["starlight", "starlight"], ["natural", "natural"],
  ["titan", "titan"], ["titanium", "titanium"], ["lavender", "lavender"],
  ["mint", "mint"], ["cream", "cream"], ["beige", "beige"],
];
const COLOR_STOP = new Set((
  "tra thu dua gui nhan cho kem tang va roi con no hen giam bot tien mat chuyen khoan ck khach anh chi em co chu bac " +
  "sdt gia ban dung luong gb tb sim esim pin man loa camera sac"
).split(" "));
function statedPhoneColor(phonePlain: string, customerName: string, model: string): { key: string; label: string } | null {
  const mauM = phonePlain.match(/\bmau\s+([a-z]+(?:\s+[a-z]+){0,2})/);
  // V40: "mau ma/mau cu/mau dau" (mau = model) plain trung nhan
  // "mau" (color): khong doc ma/cu/dau thanh mau may, roi xuong
  // quet mau tran (den/trang) nhu binh thuong.
  if (mauM && !/^(?:ma|cu|xua|dau|truoc|co)\b/.test(mauM[1])) {
    const tokens: string[] = [];
    for (const t of mauM[1].split(" ")) {
      if (COLOR_STOP.has(t) || /^\d/.test(t)) break;
      tokens.push(t);
    }
    if (tokens.length) {
      const key = tokens.join(" ");
      const known = COLOR_LEXICON.find(([k]) => key === k || key.startsWith(`${k} `));
      // Hướng 2: "mẫu" (mẫu hoài cổ/mẫu mã) plain trùng "màu" —
      // chỉ coi là màu khi từ sau thuộc lexicon màu đã biết; màu
      // lạ vẫn rơi xuống quét màu trần + residual chặn fail-safe.
      if (known) return { key: known[0], label: known[1] };
    }
  }
  // Màu trần: chỉ quét phần trước cụm khách ("cho chị Hồng" cắt bỏ),
  // bỏ token thuộc model và tên khách.
  const beforeCustomer = phonePlain.split(/\bcho\b/)[0];
  const modelTokens = new Set(normalizeVariantText(model || "").split(" ").filter(Boolean));
  const customerTokens = new Set(plain(customerName).split(" ").filter(Boolean));
  const tokens = beforeCustomer.split(" ").filter(Boolean);
  for (const [key, label] of COLOR_LEXICON) {
    const parts = key.split(" ");
    if (parts.some((t) => modelTokens.has(t) || customerTokens.has(t))) continue;
    for (let i = 0; i + parts.length <= tokens.length; i++) {
      if (parts.every((t, j) => tokens[i + j] === t)) return { key, label };
    }
  }
  return null;
}
function productKnownColor(product: Product): string {
  const field = plain(product.color || "");
  if (field) {
    const known = COLOR_LEXICON.find(([k]) => field === k || field.startsWith(`${k} `) || field.includes(` ${k}`));
    return known ? known[0] : field;
  }
  const tokens = plain(`${product.name} ${product.model}`).split(" ").filter(Boolean);
  for (const [key] of COLOR_LEXICON) {
    const parts = key.split(" ");
    for (let i = 0; i + parts.length <= tokens.length; i++) {
      if (parts.every((t, j) => tokens[i + j] === t)) return key;
    }
  }
  return "";
}
function colorMatches(stated: string, known: string): boolean {
  if (!stated || !known) return false;
  const a = stated.split(" "), b = known.split(" ");
  const n = Math.min(a.length, b.length);
  return a.slice(0, n).join(" ") === b.slice(0, n).join(" ");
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

// --- CỔNG RESIDUAL-TOKEN WHITELIST GRAMMAR (vòng 22, 29/12) ---
// Đổi nguyên tắc triệt để, tránh vòng synonym: KHÔNG liệt kê cụm
// điều kiện/hoãn/mô phỏng/phủ định để chặn. Lệnh tạo nháp chỉ qua
// khi MỌI token thuộc một slot grammar đã nhận diện: động từ nghiệp
// vụ, catalog/model/SKU/IMEI của chính nháp, khách/SĐT, SL, tiền có
// nhãn hoặc đúng vị trí giá, giảm, BH/hẹn, ghi chú an toàn (không
// tiền/số/dấu lựa chọn/động từ nghiệp vụ, mọi chữ thuộc từ vựng ghi
// chú), từ vựng nghiệp vụ whitelist. Token/mệnh đề còn dư chứa
// chữ/số/dấu lựa chọn (/ - + ngoài ngày/phân số giảm/SKU/model) thì
// chặn hỏi rõ, KHÔNG nháp — mọi flow, ép loại, ADMIN/SALES, có/không
// dấu. Từ lạ chưa từng gặp tự động là residual, không cần biết nghĩa.
// Dấu tiếng Việt chỉ dùng tách đồng âm plain (đưa≠đùa, cho≠chờ,
// công≠cộng, bộ≠bỏ, giá≠giả, sáu≠sau, tám≠tạm): whitelist là từ có
// dấu đúng slot; bản không dấu của đúng từ đó vẫn qua.
const GATE_PHRASES = [
  "tao phieu", "lap phieu", "tiep nhan", "sua chua", "ban nhanh", "ban le", "ban si", "ban buon",
  "nhap kho", "nhap them", "nhap hang", "mua vao", "ghi thu", "ghi chi", "them vao gio", "vao gio",
  "chuyen khoan", "thanh toan", "tra du", "tra het", "thu du", "thu het", "dua du", "tra truoc",
  "dat coc", "coc truoc", "con no", "khach no", "hen tra", "bao hanh", "bao test", "khong bao hanh",
  "giam gia", "ha gia", "chiet khau", "khuyen mai", "uu dai", "gia ban", "gia khach", "gia goc",
  "gia von", "gia nhap", "gia mua", "gia si", "gia le", "tien cong", "cong sua", "cong thay",
  "tien mat", "quet the", "vi dien tu", "ngan hang", "tai khoan", "so tai khoan", "so dien thoai",
  "khach hang", "dung luong", "phien ban", "quoc te", "chinh hang", "xach tay", "linh kien",
  "phu kien", "dich vu", "cuong luc", "kinh cuong luc", "dien thoai", "trong kho", "ngoai kho",
  "ton kho", "het hang", "con hang", "sap het", "man hinh", "face id", "camera truoc",
  "camera selfie", "camera sau", "loa trong", "loa ngoai", "chan sac", "cum sac", "cong sac",
  "duoi sac", "kinh lung", "nap lung", "vo may", "nut nguon", "phim nguon", "nut am luong",
  "phim am luong", "khay sim", "wi fi", "ang ten", "cam bien", "bo mach", "ic nguon", "ic sac",
  "van tay", "nut home", "phim home", "khung vien", "khung may", "khay the", "kinh mat",
  "kinh camera", "loa nghe", "cap am luong", "cap volume", "day am luong", "ic audio",
  "ic wifi", "ic song", "den flash", "den nen", "luoi loa", "oc vit", "cap face id",
  "cap man hinh", "cap man", "cap nguon", "pin phong", "pin chai", "pin yeu", "pin tut nhanh",
  "khong sac", "sac khong vao", "vo man", "liet cam ung", "man hinh den", "mat nguon", "loa re",
  "mat face id", "camera mo", "camera hong", "nut kinh", "treo logo", "hao pin", "nong may",
  "mat song", "khong len nguon", "tray nhe", "tray nhieu", "nut kinh lung", "con face id",
  "may zin", "da thay man", "da sua", "vo goc", "cong vien", "hom nay", "ngay hom nay", "sang nay",
  "chieu nay", "toi nay", "tuan nay", "thang nay", "nam nay", "thang truoc", "tuan truoc", "hom qua",
  "hen ngay mai", "hen chieu mai", "hen sang mai", "hen toi mai", "hen mai", "hen ngay kia",
  "hen tuan sau", "hen thang sau", "hen cuoi tuan", "hen cuoi thang", "hen vai ngay", "hen may ngay",
  "hen tuan toi", "hen thang toi", "hen ngay", "hen tuan", "hen thang", "bao hanh tron doi",
  "bao hanh vinh vien", "bao hanh mai mai", "bao hanh vo thoi han", "bao hanh suot doi",
  "bao hanh theo hang", "bao hanh khong thoi han", "tron doi", "vinh vien", "vo thoi han",
  "suot doi", "theo hang", "khong thoi han", "tien dien", "tien nuoc", "tien nha", "mat bang",
  "thue nha", "thue mat bang", "luong nhan vien", "nhan vien", "van hanh", "quang cao",
  "van chuyen", "an uong", "tien khac", "thu khac", "chi khac", "le phi", "bao hiem", "ve sinh",
  "bao tri", "do dung", "van phong pham", "ca phe", "tra sua", "khong can", "khong lay", "khong kem",
  "khong tinh", "mien phi", "khong dong", "khong tien", "khong day", "co day", "so luong",
  "mot nua", "nua gia", "nua tien", "nua ta", "nua chuc", "phan muoi", "phan tram", "phan tu",
  "khong phay", "xanh la", "xanh duong", "xanh ngoc", "xanh reu", "xanh mint", "vang hong",
  "hong phan", "den tuyen", "trang ngoc", "tim dam", "rose gold", "deep purple", "sierra blue",
  "alpine green", "but cam ung", "dong ho", "thuoc do", "so tay", "kinh lup", "sac du phong",
  "pin du phong", "sac khong day", "tui chong soc", "op lung", "bao da", "vi da", "de sac",
  "cu sac", "bo sac", "day sac", "cap sac", "tai nghe", "the nho", "loa bluetooth", "khay dung",
  "gio dung", "ke dung", "thung dung", "tui dung", "tay cam", "gia treo", "moc treo", "vong deo",
  "bao tay", "gang tay", "mu bao hiem", "binh giu nhiet", "ly giu nhiet", "hop dung", "bao dung",
  "tui deo", "chan de", "day deo", "moc khoa", "mieng dan", "tam dan", "ban phim", "ban chai",
  "gia do", "chan sac", "ep kinh", "tui xach", "nha cung cap", "dai ly", "khach si", "khach le",
  "kiem tra", "bao gia", "hen tra may", "tra may", "lay may", "nhan may", "gui may", "de lai",
  "giu lai", "kem theo", "mat khau", "mo khoa", "tinh trang", "yeu cau", "ghi chu", "luu y",
  "trang thai", "dang sua", "sua xong", "hoan thanh", "tang kem", "chua tra", "chua thu",
  "chua thanh toan", "da tra", "da thu", "da thanh toan", "thanh toan du", "tra mot phan",
  "mot phan", "phan con lai", "con lai", "con thieu", "dua thieu", "tra gop", "gop thang",
  "xuat kho", "kiem ke", "danh muc", "ma vach", "giao hang", "doi may", "doi tra", "thoi gian",
  "tam ung", "ung truoc", "may nay", "mon nay", "cai nay", "con nay", "loai nay", "mau nay",
  "tu kho", "tu choi", "bat dau", "ket thuc", "tong cong", "tong tien", "tong gia", "thanh tien",
  "can thanh toan", "phai tra", "phai thu", "se tra", "se thu", "chuyen tien", "nhan tien",
  "gui tien", "dua tien", "tra tien", "thu tien", "chi tien", "tien thua", "tien thoi", "thoi tien",
  "bu tien", "nop tien", "dong tien", "rut tien", "gui ngan hang", "chuyen ngan hang",
  "gia thanh", "don gia", "gia lay ve", "lay ve", "mua ve", "bo ra", "nhap ve", "lay vao",
  "chi ra", "xuat tien", "chi tra", "thanh toan nha ban", "nha ban", "ban hang", "mua hang",
  "hang hoa", "san pham", "ma sku", "ma may", "ma don", "ma phieu", "don hang", "so quy",
  "giao dich", "doi soat", "bao cao", "tong quan", "kho tong", "kho hang", "ban hang nhanh",
  "chong nhin trom", "nhin trom", "chong soc", "chong nuoc", "chong xuoc", "chong ban",
  "cao cap", "da nang", "sieu nhanh", "sieu toc", "sac nhanh", "tu tinh", "khong phai mau",
  "dat truoc", "dat coc", "dat hang", "dat tien", "bo sung", "bao gom", "gom ca", "cong them",
  "cong nua", "cong vao do", "cong luon", "cong ca", "cong voi", "mot phan khac", "noi them",
  "mot y nua", "cung luc", "kem chung", "kem lien", "lam on", "robot oi", "dong nao", "gia khoang",
  "cho khach quen", "khach quen", "dien tu", "hanh trinh", "an ninh", "ngoai troi", "thanh ly",
  "giay in", "muc in", "hoa don", "bao bi", "dong hang", "phe lieu", "ke trung bay", "tu kinh",
  "thung giay", "bia carton", "sat vun", "giay vun", "mat sau", "phia sau", "mon khac",
  "khach khac", "hang khac", "xa hang", "xa kho", "xa lo", "thu hoi von", "hoi von", "don kho",
  "bo ra", "bo vao gio", "bo qua", "tam ung", "bao test", "phan mem", "phan con lai",
];
const GATE_WORDS = new Set((
  "ban nhap mua ghi thu chi tao lap tiep nhan sua thay kiem tra bao gia hen tra lay nhan gui dua " +
  "chuyen khoan thanh toan coc no giam bot ha sale off khuyen  uu dai gia von goc khach tien mat " +
  "ck the quet vi momo zalopay ngan hang tai khoan stk qr vietqr anh chi em co chu bac ong ba ban ten " +
  "sdt imei ma sku model mau dung luong phien quoc te chinh xach tay zin lo clone   phu dich vu " +
  "cuong  sim esim dien thoai may con chiec cai bo mon sp san pham hang kho trong ngoai ton het sap " +
  "pin man hinh camera loa mic chan sac ron kinh lung vo rung nut nguon am khay wifi anten cam bien main " +
  "mach ic cap face id chai phong yeu tut nhanh vao liet ung mat re mo hong treo logo hao nong song len " +
  "tray nhe nhieu da vo cong vien be xuoc mop can tham roi dap ngay gio phut chieu sang toi tuan thang nam " +
  " qua  truoc cuoi vai may kia dien nuoc  thue luong nhan vien van hanh quang cao ship an uong " +
  "xang  phi le bao hiem internet rac ve sinh tri do dung phong pham ca phe sua tra khong chua dung " +
  "mien free tang bieu sl so qty quantity mot hai ba bon bay chin muoi tram nghin ngan trieu ty le chan " +
  "cap ta chuc nua  phay cham den trang hong tim vang nau xam bac xanh black white pink purple blue " +
  "green red yellow orange brown gray grey silver gold graphite midnight starlight natural titan titanium " +
  "lavender mint cream beige iphone ipad samsung galaxy xiaomi redmi oppo vivo realme honor pixel google " +
  "apple sony xperia nokia huawei oneplus asus rog infinix tecno itel masstel mobell vsmart lg htc pro max " +
  "plus ultra mini fe se fold flip note lite prime neo ace gt turbo power play zoom edge air watch buds " +
  "airpods pencil magic mate nova reno find op bao cu day de tai nghe bluetooth nho usb adapter chuot phim " +
  "quat tui vi kep gay moc khoa vong deo gia treo tay but dong ho thuoc so lup soc giu nhiet binh ly hop " +
  "balo xach mu gang mieng dan tam chai lau khan ep loai thuong trong suot nham bong silicon vai nhua kim " +
  "magsafe sieu toc gon dai ngan met xuat kiem ke danh muc vach barcode hinh chup giao chuyen cung cap " +
  "ly xuong si le buon loi trang thai dang xong hoan thanh kem theo mat khau passcode tinh trang benh yeu " +
  "cau note bh va voi cung theo cho cua o tai tren duoi ve ra len xuong qua lai them hon nhat rat " +
  "di nhe a oi do them bot xong roi luon het du thieu gop thang phai se bu nop dong rut thanh tong can " +
  "ket thuc bat  thoi gian ung truoc mon loai mau  choi chong nhin trom nuoc xuoc ban cao cap nang " +
  "nhanh tinh trong suot dac biet gioi han dac dung sim esim ban quoc te xach tay chinh hang nguyen " +
  "seal hop phu  kem theo sac cap sim the nho mat khau khoa mo tinh trang loi yeu cau ghi chu luu  " +
  "dang sua xong hoan thanh bao hanh thang nam ngay tuan test tron doi vinh vien suot theo hang thoi han " +
  "dien nuoc  bang thue luong nhan vien van hanh quang cao ship chuyen an uong xang  phi bao hiem " +
  "internet wifi rac ve sinh tri dung phong pham phe sua tra  khong can lay kem tinh mien phi dong " +
  "tien sl so luong qty quantity mot hai ba bon nam bay tam chin muoi tram nghin ngan trieu ty le chan " +
  "doi cap ta lo chuc nua  phay cham khong a b c d e f g h   k l m n o p  r s t  v w x  z " +
  "gb tb mah wh kw mm cm km inch hz khz mhz ghz dpi mp fps lm px bit mb kbps ohm v w " +
  "dat gom sung noi lan chung lien robot nao khoi khoang lam giay in bill hoa muc tem thung bia carton " +
  "sat vun ghe trung bay phe lieu bi gao bank pos tho thanh ly ssd hdd ram cpu gpu mobifone viettel " +
  "vinaphone vina mobi carrier quen chung lien ca lan gom sung noi anker baseus ugreen remax hoco borofone essager joyroom mh passcode " +
  "faceid micro microphone gioang home khung vien flash nen luoi oc vit audio selfie anten"
).split(/\s+/).filter(Boolean));
// Từ ghi chú an toàn: mô tả thuần, không tiền/đề kiện/động từ nghiệp vụ.
const GATE_NOTE_WORDS = new Set((
  "khach hay ghe tiem quen than thiet rat vui ve de thuong nhe nhang can than ky luong sach dep moi cu " +
  "tot xau dep tray xuoc mop can be nut vo hong loi cham nhanh yeu manh pin man hinh loa camera sac may " +
  "zin lo da thay sua truoc sau trong ngoai tren duoi canh ben trai phai giua dau cuoi sang chieu toi " +
  "dem ngay tuan thang nam hom qua nay mai kia anh chi em co chu bac ong ba ban ten nha o tai ve ra vao " +
  "len xuong qua lai them bot rat qua lam nhe a oi va voi cung theo cho cua khong chua da dang se van con " +
  "het du thieu nhieu it lon nho dai ngan cao thap nang nhe cung mem kho uot sach ban thom hoi nong lanh " +
  "am mat sang toi mo ro net dep xau mau den trang hong tim vang do cam nau xam bac xanh kem be nau"
).split(/\s+/).filter(Boolean));
// Đồng âm plain: dạng có dấu này KHÔNG thuộc slot whitelist (đưa≠đùa...).
const GATE_BAD_RAW = new Set([
  "chờ", "đùa", "thì", "hễ", "đợi", "thôi", "hủy", "huỷ", "chớ", "tránh", "chơi",
  "giả", "tạm", "tới", "vờ", "diễn", "hoãn", "amount", "count", "pcs", "units", "cod", "pair", "duo", "set",
]);
function gateTokens(raw: string): Array<{ plain: string; raw: string; orig: string }> {
  const strip = (s: string) => s.replace(/^[.,;:!?()\[\]{}"'«»“”‘’]+|[.,;:!?()\[\]{}"'«»“”‘’]+$/g, "");
  const rawParts = raw.split(/\s+/).map(strip).filter(Boolean)
    .flatMap((t) => (/^\d{1,2}:\d{2}$/.test(t) ? [t] : t.split(":").filter(Boolean)));
  return rawParts.map((r) => ({ plain: plain(r), raw: r.toLowerCase(), orig: r })).filter((t) => t.plain);
}
// (25)(26) VONG 41 tach ham rieng: residualGate da cham gioi han
// control-flow cua tsc (TS2563) khi them khoi V41 truc tiep.
function residualGateV41(ctx41: any): void {
  const { p, toks, i, consumed, bad, draft, exempt31, discountSlot31,
    debtSlot30, mark30, next30, hasDiac33, firstMoney30, cashCatStart30,
    cashVerb30, moneyRe30 } = ctx41;
// (25)(26) VONG 41 khung phu/vun/vo/hong + bu dap/tinh-chuyen
// vao no/ghi danh no/len-dua no/ghi-len treo residual moi
// flow/ep loai/ADMIN-SALES/khong dau (sua NO-GO checker V40):
// grammar slot chat DAU + MODIFIER + VAI SLOT nhu V30-V40, mo
// rong theo HO chu khong synonym le. Khung lo/ton (phu + vat
// phu vai/vat lieu moi, bit-niem/phu-trum-boc kin, nam-cat
// trong thung/hop, vat lieu mo rong + vun, hang/do/may + vo/
// hong/hu hong/tan nat, hang loi thoi/ton dong/e am/nam tu/
// cu ky/lac hau, thua thot/leo teo, thi truong yeu-cham-nguoi,
// gia lao xuong) chi qua khi khoan giam trich dung slot giam
// — luc do tieu thu token khung (giam 400k kem khung moi gom
// dang/form/thiet ke dau khong chan oan, khong nuot tra du),
// con lai residual ke ca duoi quy, khung truoc tien quy,
// phieu va ten mon nhap moi. Khung dat/no/giữ hộ (de/luu/cat/
// gui tam may, gui gam, uy thac, bu dap, tinh/chuyen/gop/don/
// quy vao no, quy doi/hoan tru/hoan no, ghi danh no, len/dua
// no, ghi/len treo, no chim/mat hut/hen hoai, doi/lui tra,
// cho/nhap vao so, len/ghi/dua he thong no, cat phan/slot,
// reserve, hen/xi may-hang) chi qua khi co slot no that +
// khach/SDT — luc do tieu thu (no that kem khung moi giu),
// con lai chan tach, khong nhap tra du/phieu/nhap/chi. Giu:
// nhap vien carbon+kim loai+aramid + ho vat lieu (4) (vien/
// khung/canh + chat lieu khong phai khung phu/vun), thu ban
// vat lieu vun dung vai danh muc quy, tam ung luong, dat/de
// cho + nguoi, khach de lai may, so tay.
{
  const w41 = p[i], n41 = next30(i), n2_41 = p[i + 2] || "", n3_41 = p[i + 3] || "";
  const rawIs41 = (j: number, ...forms: string[]) =>
    !hasDiac33 || forms.includes(toks[j]?.raw || "");
  const goods41 = (j: number) => {
    if (["hang", "may", "mon", "kho", "ton"].includes(p[j] || "")) return j;
    if (p[j] === "do" && rawIs41(j, "đồ")) return j;
    if ((p[j] === "san" && p[j + 1] === "pham")
      || (p[j] === "phu" && p[j + 1] === "kien")
      || (p[j] === "linh" && p[j + 1] === "kien")) return j + 1;
    return -1;
  };
  const obj41 = (j: number) => {
    if (["may", "do", "hang", "mon", "suat", "phan"].includes(p[j] || "")) {
      return p[j] === "do" && p[j + 1] === "dac" ? j + 1 : j;
    }
    return -1;
  };
  const loss41 = (a: number, b: number) => {
    if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
    if (discountSlot31(a, b + 1 - a)) {
      for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
    } else mark30(a, b);
  };
  const debt41 = (a: number, b: number) => {
    if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
    if (debtSlot30) {
      for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
    } else mark30(a, b);
  };
  const g41 = goods41(i);
  // --- (25) Khung lo/ton.
  // Phu + vat phu: DAU phu/dap/che/trum/boc/quan/day/ke/trai/
  // giang/mac/nam + NOUN vai/vat lieu (khan/ao/giay/bao/tui/
  // luoi/mung/rem/dem/ga/nem/chan/men/chieu/vai/bat/tham/tam/
  // nilon/man + goi/manh/voan/ren/len/nhung/lua/xop/bia/da/
  // gam/cotton/lanh/bo/tai), NOUN ghep bao bo/tai, tui bong/
  // nilon, giay dau/bong/bao, cao su, vai lanh; bit/niem +
  // kin/phong, phu/trum/boc/che/day/quan/goi + kin, bao phu.
  // Raw dong am: goi (goi/goi), len (len), bia (bia), da (da/
  // da), bo (bo), tai (tai), bong (bong), dau (dau = first).
  const coverNoun41 = (j: number) => {
    const w = p[j] || "";
    if (w === "cao" && p[j + 1] === "su" && rawIs41(j + 1, "su")) return j + 1;
    if (w === "bao" && ["bo", "tai"].includes(p[j + 1] || "")
      && rawIs41(j + 1, "bố", "tải")) return j + 1;
    if (w === "tui" && ["bong", "nilon", "nylon"].includes(p[j + 1] || "")
      && rawIs41(j, "túi") && rawIs41(j + 1, "bóng", "nilon", "nylon")) return j + 1;
    if (w === "giay" && ["dau", "bong", "bao"].includes(p[j + 1] || "")
      && rawIs41(j, "giấy") && rawIs41(j + 1, "dầu", "bóng", "báo")) return j + 1;
    if (w === "vai" && ["lanh", "cotton", "len", "lua"].includes(p[j + 1] || "")
      && rawIs41(j, "vải") && rawIs41(j + 1, "lanh", "cotton", "len", "lụa")) return j + 1;
    const RAW41: Record<string, string[]> = {
      khan: ["khăn"], ao: ["áo"], giay: ["giấy", "giày"], bao: ["bao"],
      tui: ["túi"], luoi: ["lưới"], mung: ["mùng"], rem: ["rèm"],
      dem: ["đệm"], ga: ["ga"], nem: ["nệm"], chan: ["chăn"],
      men: ["mền"], chieu: ["chiếu"], vai: ["vải"], bat: ["bạt"],
      tham: ["thảm"], tam: ["tấm"], nilon: ["nilon"], nylon: ["nylon"],
      man: ["màn"], goi: ["gối"], manh: ["mành"], voan: ["voan"],
      ren: ["ren"], len: ["len"], nhung: ["nhung"], lua: ["lụa"],
      xop: ["xốp"], bia: ["bìa"], da: ["dạ", "da"], gam: ["gấm"],
      cotton: ["cotton"], lanh: ["lanh", "lãnh"], bo: ["bố"],
      tai: ["tải"], bong: ["bóng"], dau: ["dầu"],
    };
    if (!(w in RAW41)) return -1;
    return rawIs41(j, ...RAW41[w]) ? j : -1;
  };
  const coverVerb41 = (j: number) => {
    const w = p[j] || "";
    const RAW41: Record<string, string[]> = {
      phu: ["phủ"], dap: ["đắp"], che: ["che"], trum: ["trùm"],
      boc: ["bọc"], quan: ["quấn"], day: ["đậy"], ke: ["kê"],
      trai: ["trải"], giang: ["giăng"], mac: ["mắc"], nam: ["nằm"],
      goi: ["gói"], bit: ["bịt"], niem: ["niêm"],
    };
    if (!(w in RAW41)) return false;
    return rawIs41(j, ...RAW41[w]);
  };
  if (coverVerb41(i)) {
    const e41 = coverNoun41(i + 1);
    if (e41 > 0) {
      const g2_41 = goods41(e41 + 1);
      loss41(i, g2_41 > 0 ? g2_41 : e41);
    }
    if (n41 === "kin" && rawIs41(i + 1, "kín")) loss41(i, i + 1);
    if (w41 === "niem" && n41 === "phong" && rawIs41(i, "niêm")) loss41(i, i + 1);
    if (w41 === "bit" && ["mieng", "kin"].includes(n41) && rawIs41(i, "bịt")) loss41(i, i + 1);
  }
  // Bit mieng: token mieng o vong sau bi khung no mieng (V30)
  // danh dau lai, khung phu bit mieng co slot giam thi tieu thu.
  if (w41 === "mieng" && p[i - 1] === "bit" && rawIs41(i - 1, "bịt")
    && rawIs41(i, "miệng")) loss41(i - 1, i);
  if (w41 === "bao" && n41 === "phu" && rawIs41(i + 1, "phủ")) loss41(i, i + 1);
  // Dao nguoc vat phu ro rang + dong tu phu, hang/may + dong
  // tu phu + vat phu (giong V40 mo rong vat phu moi).
  {
    const e41 = coverNoun41(i);
    if (e41 > 0 && ["phu", "dap", "che", "trum", "boc", "quan"].includes(p[e41 + 1] || "")
      && coverVerb41(e41 + 1)) loss41(i, e41 + 1);
    if (g41 > 0 && coverVerb41(g41 + 1)) {
      const e2_41 = coverNoun41(g41 + 2);
      if (e2_41 > 0) loss41(i, e2_41);
      if (p[g41 + 2] === "kin" && rawIs41(g41 + 2, "kín")) loss41(i, g41 + 2);
    }
  }
  // Nam/cat/de/giu/luu/tru + trong/duoi/goc/xo/day + thung/
  // hop/tu/kho/ke/ngan/hoc, nam + thung/hop/tu/kho/ke, hang/
  // may/do + nam + thung/hop/tu/kho/ke/ngan: ton trong kho
  // chua. Raw tu (tu), ke (ke), ngan (ngan), hoc (hoc) phan
  // biet tu/ke/ngan/hoc khac nghia; nhap hop dung/thung giay
  // dau mon khong co dong tu nam/cat + trong nen giu.
  const container41 = (j: number) => {
    const w = p[j] || "";
    const RAW41: Record<string, string[]> = {
      thung: ["thùng"], hop: ["hộp"], tu: ["tủ"], kho: ["kho"],
      ke: ["kệ"], ngan: ["ngăn"], hoc: ["hộc"],
    };
    if (!(w in RAW41)) return false;
    return rawIs41(j, ...RAW41[w]);
  };
  if (["nam", "cat", "de", "giu", "luu", "tru"].includes(w41)
    && rawIs41(i, "nằm", "cất", "để", "giữ", "lưu", "trữ")) {
    if (["trong", "duoi", "goc", "xo", "day"].includes(n41)
      && rawIs41(i + 1, "trong", "dưới", "góc", "xó", "đáy")
      && container41(i + 2)) loss41(i, i + 2);
    else if (w41 === "nam" && container41(i + 1)) loss41(i, i + 1);
    else if (["goc", "xo"].includes(n41) && rawIs41(i + 1, "góc", "xó")) loss41(i, i + 1);
  }
  if (g41 > 0 && p[g41 + 1] === "nam" && rawIs41(g41 + 1, "nằm")
    && container41(g41 + 2)) loss41(i, g41 + 2);
  // Vat lieu + vun mo rong: DAU vat lieu (gom/su/thuy tinh/
  // kinh/cao su/vai/xop/go/da/than/bac/hop kim/titan/silicon/
  // da/len/bong/tre + nhua/kim loai/chi/sat/dong/nhom/thep/
  // kem/thiec/gang/inox/giay/bia/carton/chai/lo/vang/ngoc/
  // pha le/mica/acrylic/composite/carbon/kevlar/aramid) + vun,
  // vun/phe + vat lieu, manh vun. Dung vai danh muc quy thu
  // ban truoc/sau tien hoac chi mua dung danh muc truoc tien
  // thi giu nhu phe lieu; duoi quy/ban/phieu/nhap va khung
  // truoc danh muc khac van chan. Vien carbon/kim loai/aramid
  // khong co vun nen khong thuoc khung.
  const scrapCashRole41 = (a: number, b: number) => {
    if (draft.type !== "cash" || firstMoney30 <= 0) return false;
    const prefix41 = p.slice(cashCatStart30, a)
      .filter((w: string) => !moneyRe30.test(w) && !/^\d{5,}$/.test(w));
    const nextIsMoney41 = b + 1 === firstMoney30 || b + 1 >= p.length;
    if (p[cashVerb30] === "thu") {
      return nextIsMoney41
        && prefix41.every((w: string) => ["tien", "phi", "khac", "ban"].includes(w));
    }
    return b < firstMoney30 && nextIsMoney41
      && prefix41.every((w: string) => ["tien", "phi", "mua", "khac"].includes(w));
  };
  const scrap41 = (a: number, b: number) => {
    if (scrapCashRole41(a, b)) {
      for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
    } else loss41(a, b);
  };
  const material41 = (j: number) => {
    const w = p[j] || "", w2 = p[j + 1] || "";
    if (w === "thuy" && w2 === "tinh" && rawIs41(j, "thủy")) return j + 1;
    if (w === "cao" && w2 === "su" && rawIs41(j + 1, "su")) return j + 1;
    if (w === "hop" && w2 === "kim" && rawIs41(j, "hợp")) return j + 1;
    if (w === "kim" && w2 === "loai") return j + 1;
    if (w === "dong" && w2 === "thau" && rawIs41(j + 1, "thau")) return j + 1;
    if (w === "sat" && w2 === "thep" && rawIs41(j, "sắt")) return j + 1;
    if (w === "pha" && w2 === "le" && rawIs41(j + 1, "lê")) return j + 1;
    const RAW41: Record<string, string[]> = {
      gom: ["gốm"], su: ["sứ"], kinh: ["kính"], vai: ["vải"],
      xop: ["xốp"], go: ["gỗ"], da: ["đá", "da"], than: ["than"],
      bac: ["bạc"], titan: ["titan"], titanium: ["titanium"],
      silicon: ["silicon"], silicone: ["silicone"], len: ["len"],
      bong: ["bông"], tre: ["tre"], nhua: ["nhựa"], chi: ["chì"],
      sat: ["sắt"], dong: ["đồng"], nhom: ["nhôm"], thep: ["thép"],
      kem: ["kẽm"], thiec: ["thiếc"], gang: ["gang"], inox: ["inox"],
      giay: ["giấy"], bia: ["bìa"], carton: ["carton"], chai: ["chai"],
      lo: ["lọ"], vang: ["vàng"], ngoc: ["ngọc"], mica: ["mica"],
      acrylic: ["acrylic"], composite: ["composite"], carbon: ["carbon"],
      kevlar: ["kevlar"], aramid: ["aramid"], nhung: ["nhung"],
      lua: ["lụa"], gam: ["gấm"], cotton: ["cotton"],
    };
    if (!(w in RAW41)) return -1;
    return rawIs41(j, ...RAW41[w]) ? j : -1;
  };
  {
    const e41 = material41(i);
    if (e41 > 0 && p[e41 + 1] === "vun" && rawIs41(e41 + 1, "vụn")) scrap41(i, e41 + 1);
    if (g41 > 0) {
      const m41 = material41(g41 + 1);
      if (m41 > 0 && p[m41 + 1] === "vun" && rawIs41(m41 + 1, "vụn")) scrap41(i, m41 + 1);
    }
  }
  if ((w41 === "vun" && rawIs41(i, "vụn")) || (w41 === "phe" && rawIs41(i, "phế"))) {
    const e41 = material41(i + 1);
    if (e41 > 0) scrap41(i, e41);
  }
  if (w41 === "manh" && n41 === "vun" && rawIs41(i, "mảnh") && rawIs41(i + 1, "vụn")) {
    scrap41(i, i + 1);
  }
  // Vo/hong: hang/may/do/mon/kho/ton + vo/hong/hu/hu hong/tan
  // nat/nat tan/vo nat/nat, tan nat/nat tan/vo nat/hu hong
  // tran. Raw vo (vo) phan biet vo (case), hu (hu), hong
  // (hong). Linh kien + vo (kinh vo/man vo) la loi phieu,
  // khong co dau hang/may/do nen khong thuoc khung.
  const broken41 = (j: number) => {
    const w = p[j] || "";
    if (w === "hu" && p[j + 1] === "hong" && rawIs41(j, "hư") && rawIs41(j + 1, "hỏng")) return j + 1;
    if (w === "tan" && p[j + 1] === "nat" && rawIs41(j + 1, "nát")) return j + 1;
    if (w === "nat" && p[j + 1] === "tan" && rawIs41(j, "nát")) return j + 1;
    if (w === "vo" && p[j + 1] === "nat" && rawIs41(j, "vỡ") && rawIs41(j + 1, "nát")) return j + 1;
    if (w === "vo" && rawIs41(j, "vỡ")) return j;
    if (w === "hong" && rawIs41(j, "hỏng")) return j;
    if (w === "hu" && rawIs41(j, "hư")) return j;
    if (w === "nat" && rawIs41(j, "nát")) return j;
    return -1;
  };
  if (g41 > 0) {
    const e41 = broken41(g41 + 1);
    if (e41 > 0) loss41(i, e41);
  }
  if (["tan", "nat", "vo", "hu"].includes(w41)) {
    const e41 = broken41(i);
    if (e41 > i) loss41(i, e41);
  }
  // Loi thoi/ton dong/e am/cu ky/lac hau: hang/may/do/mon/kho/
  // ton + loi thoi/ton dong/e am/e/ton lau/cu ky/lac hau/qua
  // thoi/het thoi/loi mot/qua mot/cu mem/cu rich/de lau/nam
  // kho-lau, loi thoi/lac hau/qua thoi/ton dong/e am/cu ky
  // tran, mau ma/dang/form/thiet ke/dong may + loi thoi/lac
  // hau/cu ky. Raw loi (loi), e (e), ky (ky), lac (lac).
  const stale41 = (j: number) => {
    const w = p[j] || "", w2 = p[j + 1] || "";
    if (w === "loi" && ["thoi", "mot"].includes(w2)
      && rawIs41(j, "lỗi") && rawIs41(j + 1, "thời", "mốt")) return j + 1;
    if (w === "ton" && ["dong", "lau"].includes(w2)
      && rawIs41(j, "tồn") && rawIs41(j + 1, "đọng", "lâu")) return j + 1;
    if (w === "e" && w2 === "am" && rawIs41(j, "ế") && rawIs41(j + 1, "ẩm")) return j + 1;
    if (w === "e" && rawIs41(j, "ế")) return j;
    if (w === "cu" && ["ky", "mem", "rich", "xi"].includes(w2)
      && rawIs41(j, "cũ") && rawIs41(j + 1, "kỹ", "mèm", "rích", "xì")) return j + 1;
    if (w === "lac" && w2 === "hau" && rawIs41(j, "lạc") && rawIs41(j + 1, "hậu")) return j + 1;
    if (["qua", "het"].includes(w) && ["thoi", "mot"].includes(w2)
      && rawIs41(j, "qua", "hết") && rawIs41(j + 1, "thời", "mốt")) return j + 1;
    if (w === "de" && w2 === "lau" && rawIs41(j, "để") && rawIs41(j + 1, "lâu")) return j + 1;
    return -1;
  };
  if (g41 > 0) {
    const e41 = stale41(g41 + 1);
    if (e41 > 0) loss41(i, e41);
    if (p[g41 + 1] === "nam" && ["kho", "ke", "tu"].includes(p[g41 + 2] || "")
      && rawIs41(g41 + 1, "nằm")) loss41(i, g41 + 2);
  }
  {
    const e41 = stale41(i);
    if (e41 > i) loss41(i, e41);
  }
  if ((w41 === "mau" && n41 === "ma") || (w41 === "thiet" && n41 === "ke")
    || (w41 === "dong" && n41 === "may") || (w41 === "kieu" && n41 === "dang")
    || ["dang", "form"].includes(w41)) {
    const head41 = ["dang", "form"].includes(w41) ? i : i + 1;
    const e41 = stale41(head41 + 1);
    if (e41 > 0) loss41(i, e41);
  }
  // Cau yeu/thi truong: (khach) thua thot/leo teo/vang ve,
  // thua thot/leo teo tran, thi truong + yeu/cham/nguoi/am
  // dam/tram lang/dong bang, gia + lao xuong/lao doc/tut/sut/
  // rot, suc mua/cau/nhu cau + tram/yeu/thap/kem. Raw nguoi
  // (nguoi) phan biet nguoi (person), thua (thua).
  if (w41 === "thua" && n41 === "thot" && rawIs41(i, "thưa") && rawIs41(i + 1, "thớt")) {
    loss41(i, i + 1);
  }
  if (w41 === "leo" && n41 === "teo" && rawIs41(i, "lèo") && rawIs41(i + 1, "tèo")) {
    loss41(i, i + 1);
  }
  if (w41 === "khach" && ((n41 === "thua" && n2_41 === "thot") || (n41 === "leo" && n2_41 === "teo")
    || (n41 === "vang" && n2_41 === "ve" && rawIs41(i + 1, "vắng") && rawIs41(i + 2, "vẻ")))) {
    loss41(i, i + 2);
  }
  if (w41 === "vang" && n41 === "ve" && rawIs41(i, "vắng") && rawIs41(i + 1, "vẻ")) {
    loss41(i, i + 1);
  }
  if (w41 === "thi" && n41 === "truong" && rawIs41(i, "thị") && rawIs41(i + 1, "trường")) {
    if (["yeu", "cham", "nguoi", "den"].includes(n2_41)
      && rawIs41(i + 2, "yếu", "chậm", "nguội", "đen")) loss41(i, i + 2);
    else if ((n2_41 === "am" && n3_41 === "dam") || (n2_41 === "tram" && n3_41 === "lang")
      || (n2_41 === "dong" && n3_41 === "bang")) loss41(i, i + 3);
  }
  if (w41 === "gia" && rawIs41(i, "giá")) {
    if (n41 === "lao" && ["xuong", "doc"].includes(n2_41)
      && rawIs41(i + 1, "lao") && rawIs41(i + 2, "xuống", "dốc")) loss41(i, i + 2);
    else if (["tut", "sut", "rot"].includes(n41)
      && rawIs41(i + 1, "tụt", "sụt", "rớt")) loss41(i, i + 1);
  }
  // --- (26) Khung dat/no/giữ hộ.
  // Tam/gui gam/uy thac: de/cat/luu/gui/giu/tru/giao/nho + tam
  // (+may/do/hang/mon), gui/cat/de/giu + may/do/hang/mon + tam,
  // gui gam (+may/do), uy thac (+may/do), ky gui (+kho/may/do),
  // the chap (+may/do). Tam ung luong (tam + ung) khong thuoc
  // khung; khach de lai may (de lai) giu.
  if (["de", "cat", "luu", "gui", "giu", "tru", "giao", "nho"].includes(w41)
    && n41 === "tam" && rawIs41(i, "để", "cất", "lưu", "gửi", "giữ", "trữ", "giao", "nhờ")
    && rawIs41(i + 1, "tạm")) {
    const e41 = obj41(i + 2);
    debt41(i, e41 > 0 ? e41 : i + 1);
  }
  if (["gui", "cat", "de", "giu", "luu"].includes(w41)
    && obj41(i + 1) > 0 && p[obj41(i + 1) + 1] === "tam"
    && rawIs41(i, "gửi", "cất", "để", "giữ", "lưu")
    && rawIs41(obj41(i + 1) + 1, "tạm")) debt41(i, obj41(i + 1) + 1);
  if (w41 === "gui" && n41 === "gam" && rawIs41(i, "gửi") && rawIs41(i + 1, "gắm")) {
    const e41 = obj41(i + 2);
    debt41(i, e41 > 0 ? e41 : i + 1);
  }
  if (w41 === "uy" && n41 === "thac" && rawIs41(i, "ủy") && rawIs41(i + 1, "thác")) {
    const e41 = obj41(i + 2);
    debt41(i, e41 > 0 ? e41 : i + 1);
  }
  if (w41 === "ky" && n41 === "gui" && rawIs41(i, "ký") && rawIs41(i + 1, "gửi")) {
    const e41 = obj41(i + 2) > 0 ? obj41(i + 2) : n2_41 === "kho" ? i + 2 : i + 1;
    debt41(i, e41);
  }
  if (w41 === "the" && n41 === "chap" && rawIs41(i, "thế") && rawIs41(i + 1, "chấp")) {
    const e41 = obj41(i + 2);
    debt41(i, e41 > 0 ? e41 : i + 1);
  }
  // Bu dap/can tru vao no: bu dap (+no), tinh/chuyen/gop/don/
  // quy/dua/nhap + vao + no/tien/so, quy doi/hoan tru/hoan/
  // doi tru/hoan doi + no, tinh/gop/don/quy + no truc tiep.
  // Chuyen khoan/tinh tien dung vai khong co vao + no nen giu.
  if (w41 === "bu" && n41 === "dap" && rawIs41(i, "bù") && rawIs41(i + 1, "đắp")) {
    debt41(i, n2_41 === "no" ? i + 2 : i + 1);
  }
  if (["tinh", "chuyen", "gop", "don", "quy", "dua", "nhap"].includes(w41)
    && n41 === "vao" && ["no", "tien", "so"].includes(n2_41)
    && rawIs41(i, "tính", "chuyển", "gộp", "dồn", "quy", "đưa", "nhập")
    && rawIs41(i + 2, "nợ", "tiền", "sổ")) debt41(i, i + 2);
  if (["tinh", "gop", "don", "quy"].includes(w41) && n41 === "no"
    && rawIs41(i, "tính", "gộp", "dồn", "quy") && rawIs41(i + 1, "nợ")) debt41(i, i + 1);
  if (w41 === "quy" && n41 === "doi" && rawIs41(i, "quy") && rawIs41(i + 1, "đổi")) {
    debt41(i, n2_41 === "no" ? i + 2 : i + 1);
  }
  if (w41 === "hoan" && ["tru", "doi"].includes(n41)
    && rawIs41(i, "hoàn", "hoán") && rawIs41(i + 1, "trừ", "đổi")) {
    debt41(i, n2_41 === "no" ? i + 2 : i + 1);
  }
  if (w41 === "hoan" && n41 === "no" && rawIs41(i, "hoán") && rawIs41(i + 1, "nợ")) {
    debt41(i, i + 1);
  }
  if (w41 === "doi" && n41 === "tru" && rawIs41(i, "đối", "đổi") && rawIs41(i + 1, "trừ")) {
    debt41(i, n2_41 === "no" ? i + 2 : i + 1);
  }
  // Ghi danh/len-dua no/treo/he thong: ghi danh + no, len/dua/
  // ghi + no/treo, treo + so/no, len/ghi/dua/cho/nhap/vao/
  // tinh + so cai/danh sach no/bang no/he thong no/cong no/so
  // no, dua len he thong, cho/nhap/dua/ghi/len/vao + so.
  // So tay/quy/sach dung vai khong thuoc khung.
  if (w41 === "ghi" && n41 === "danh" && rawIs41(i, "ghi") && rawIs41(i + 1, "danh")) {
    debt41(i, n2_41 === "no" ? i + 2 : i + 1);
  }
  if (["len", "dua", "ghi"].includes(w41) && ["no", "treo"].includes(n41)
    && rawIs41(i, "lên", "đưa", "ghi") && rawIs41(i + 1, "nợ", "treo")) debt41(i, i + 1);
  if (w41 === "treo" && ["so", "no"].includes(n41)
    && rawIs41(i, "treo") && rawIs41(i + 1, "sổ", "nợ")) debt41(i, i + 1);
  const docNoun41 = (j: number) => {
    const w = p[j] || "", w2 = p[j + 1] || "";
    if (w === "so" && w2 === "cai" && rawIs41(j, "sổ") && rawIs41(j + 1, "cái")) return j + 1;
    if (w === "danh" && w2 === "sach" && rawIs41(j, "danh")) {
      return p[j + 2] === "no" ? j + 2 : j + 1;
    }
    if (w === "bang" && w2 === "no" && rawIs41(j, "bảng") && rawIs41(j + 1, "nợ")) return j + 1;
    if (w === "he" && w2 === "thong" && rawIs41(j, "hệ") && rawIs41(j + 1, "thống")) {
      return p[j + 2] === "no" ? j + 2 : j + 1;
    }
    if (w === "cong" && w2 === "no" && rawIs41(j, "công") && rawIs41(j + 1, "nợ")) return j + 1;
    if (w === "so" && ["no", "chiu"].includes(w2) && rawIs41(j, "sổ")) return j + 1;
    if (w === "so" && rawIs41(j, "sổ") && !["tay", "quy", "sach"].includes(w2)) return j;
    return -1;
  };
  if (["len", "ghi", "dua", "cho", "nhap", "vao", "tinh"].includes(w41)
    && rawIs41(i, "lên", "ghi", "đưa", "cho", "nhập", "vào", "tính")) {
    const e41 = docNoun41(i + 1);
    if (e41 > 0) debt41(i, e41);
    else if (n41 === "vao" && rawIs41(i + 1, "vào")) {
      const e2_41 = docNoun41(i + 2);
      if (e2_41 > 0) debt41(i, e2_41);
    } else if (n41 === "len" && rawIs41(i + 1, "lên")) {
      const e2_41 = docNoun41(i + 2);
      if (e2_41 > 0) debt41(i, e2_41);
    }
  }
  // No chim/mat hut/hen hoai/dai han, keo dai/gia han/hoan/
  // doi/lui + no/tra/hen: no + chim/mat hut/hen hoai/dai han/
  // kho doi/xau/treo/ngam/khat/trien mien/le the, keo dai no,
  // gia han/hoan + no/tra, doi/lui + tra/no/hen. Hen ngay cu
  // the (hen 30/12) khong thuoc khung.
  if (w41 === "no" && rawIs41(i, "nợ")) {
    if (["chim", "xau", "treo", "ngam", "khat"].includes(n41)
      && rawIs41(i + 1, "chìm", "xấu", "treo", "ngâm", "khất")) debt41(i, i + 1);
    else if ((n41 === "mat" && n2_41 === "hut" && rawIs41(i + 1, "mất") && rawIs41(i + 2, "hút"))
      || (n41 === "hen" && n2_41 === "hoai" && rawIs41(i + 1, "hẹn") && rawIs41(i + 2, "hoài"))
      || (n41 === "dai" && ["han", "dang"].includes(n2_41))
      || (n41 === "kho" && n2_41 === "doi" && rawIs41(i + 1, "khó"))
      || (n41 === "trien" && n2_41 === "mien")
      || (n41 === "le" && n2_41 === "the")) debt41(i, i + 2);
  }
  if (w41 === "keo" && n41 === "dai" && rawIs41(i, "kéo")) {
    debt41(i, n2_41 === "no" ? i + 2 : i + 1);
  }
  if (w41 === "gia" && n41 === "han" && rawIs41(i, "gia") && rawIs41(i + 1, "hạn")) {
    debt41(i, ["no", "tra"].includes(n2_41) ? i + 2 : i + 1);
  }
  if (w41 === "hoan" && ["no", "tra"].includes(n41) && rawIs41(i, "hoãn")) debt41(i, i + 1);
  if (["doi", "lui"].includes(w41) && ["tra", "no", "hen"].includes(n41)
    && rawIs41(i, "dời", "lùi") && rawIs41(i + 1, "trả", "nợ", "hẹn")) debt41(i, i + 1);
  if (w41 === "hen" && n41 === "hoai" && rawIs41(i, "hẹn") && rawIs41(i + 1, "hoài")) {
    debt41(i, i + 1);
  }
  // Giu cho/reserve: hen/xi/cat/giu/chua/danh/dat + may/hang/
  // mon/phan/slot/suat/cho, reserve (+may/hang), giu/de/chua/
  // dat + reserve, cat + phan/slot. Dat/de cho + nguoi (raw
  // cho = for) giu, cho raw cho (place) moi la khung; hen tra
  // may (hen + tra) khong thuoc khung hen + may.
  if (["hen", "xi", "cat"].includes(w41)
    && ["may", "hang", "mon", "phan", "slot", "suat"].includes(n41)
    && rawIs41(i, "hẹn", "xí", "cất")
    && rawIs41(i + 1, "máy", "hàng", "món", "phần", "slot", "suất")) {
    const e41 = obj41(i + 2);
    debt41(i, e41 > 0 ? e41 : i + 1);
  }
  if (w41 === "reserve") {
    const e41 = obj41(i + 1);
    debt41(i, e41 > 0 ? e41 : i);
  }
  if (["giu", "de", "chua", "dat", "hen"].includes(w41) && n41 === "reserve"
    && rawIs41(i, "giữ", "để", "chừa", "đặt", "hẹn")) {
    const e41 = obj41(i + 2);
    debt41(i, e41 > 0 ? e41 : i + 1);
  }
  void n3_41;
}
}
function residualGate(rawInput: string, ctx: RobotContext, result: RobotResult): RobotResult {
  const raw = stripRobotCommandPrefix(rawInput);
  if (!result.draft || isRobotTicketTemplateText(raw)) return result;
  const toks = gateTokens(raw);
  if (!toks.length) return result;
  // Viet hoa THAT (chu cai dau uppercase): raw da lowercase, regex
  // A-Z\u00C0-\u1EF8 tren raw tung khop ca chu thuong co dau
  // (dinh/gia...) lam slot ten/hang nuot khung y dinh (vong 24).
  const isCap = (i: number) => {
    const c = toks[i]?.orig?.[0] || "";
    return /\p{L}/u.test(c) && c === c.toUpperCase() && c !== c.toLowerCase();
  };
  const consumed = toks.map(() => false);
  const bad = toks.map(() => false);
  const draft: any = result.draft;
  const p = toks.map((t) => t.plain);
  const consumeSeq = (seq: string[], all = true) => {
    if (!seq.length) return;
    for (let i = 0; i + seq.length <= p.length; i++) {
      if (seq.every((w, j) => p[i + j] === w)) {
        for (let j = 0; j < seq.length; j++) consumed[i + j] = true;
        if (!all) return;
      }
    }
  };
  const consumePhraseText = (text: unknown) => {
    const seq = plain(String(text || "")).split(/[^a-z0-9]+/).filter(Boolean);
    if (seq.length) consumeSeq(seq);
    return seq;
  };
  // Dấu lựa chọn: / - + ngoài ngày, phân số giảm, SKU/model/catalog.
  const catalogTokenSet = new Set<string>();
  for (const prod of ctx.dataset.products) {
    for (const t of plain(`${prod.name} ${prod.model} ${prod.sku} ${prod.brand} ${prod.color}`).split(/\s+/)) {
      if (t) catalogTokenSet.add(t);
    }
  }
  toks.forEach((t, i) => {
    const w = t.plain;
    if (GATE_BAD_RAW.has(t.raw)) bad[i] = true;
    if (w === "+" || w === "-" || w === "/") bad[i] = true;
    if (w.includes("/")) {
      const isDate = /^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(w);
      const isFrac = /^\d+\/\d+$/.test(w) && p.slice(Math.max(0, i - 3), i).some((x) => ["giam", "bot", "ha", "khuyen", "uu", "sale", "off"].includes(x));
      if (!isDate && !isFrac && !catalogTokenSet.has(w)) bad[i] = true;
    }
    if (/^[a-z]{3,}-[a-z]{2,}$/.test(w) && !/\d/.test(w) && !catalogTokenSet.has(w)
      && !["type-c", "wi-fi", "e-sim", "usb-c", "face-id"].includes(w)) bad[i] = true;
    if (w.includes("+") && !/^\d+\+$/.test(w) && !catalogTokenSet.has(w)) bad[i] = true;
  });
  // Cụm không thuộc slot: dự kiến/đồng ý; cộng chỉ là connector giỏ
  // (cộng thêm/cả/với...) hoặc tổng cộng, cộng + tiền sau giảm là
  // khoản giảm thứ hai residual; bỏ chỉ slot bỏ ra/vào giỏ/qua/thêm;
  // tạm chỉ tạm ứng; test chỉ bao test; tới chỉ bổ ngữ giảm (xử lý ở
  // span giảm) hoặc tới nơi giao.
  for (let i = 0; i < p.length; i++) {
    if (p[i] === "du" && p[i + 1] === "kien") { bad[i] = true; bad[i + 1] = true; }
    if (p[i] === "dong" && toks[i + 1]?.raw === "ý") { bad[i + 1] = true; }
    if (toks[i].raw === "cộng") {
      const prev = p[i - 1] || ""; const next = p[i + 1] || "";
      const connector = ["them", "nua", "vao", "luon", "ca", "voi"].includes(next) || prev === "tong";
      if (!connector) bad[i] = true;
    }
    if (toks[i].raw === "bỏ" && !["ra", "vao", "qua", "them"].includes(p[i + 1] || "")) bad[i] = true;
    if (toks[i].raw === "tạm") bad[i] = p[i + 1] !== "ung";
    if (toks[i].raw === "test" && p[i - 1] !== "bao") bad[i] = true;
    if (p[i] === "lam" && p[i + 1] === "mau") { bad[i] = true; bad[i + 1] = true; }
  }
  if (draft.type === "import") {
    const DEBT_SEQ = [["thanh", "toan", "cham"], ["ghi", "so"], ["ky", "gui"], ["tra", "gop"], ["mua", "chiu"], ["tra", "cham"], ["tra", "sau"], ["cong", "no"]];
    for (const seq of DEBT_SEQ) {
      for (let i = 0; i + seq.length <= p.length; i++) {
        if (seq.every((w, j) => p[i + j] === w)) for (let j = 0; j < seq.length; j++) bad[i + j] = true;
      }
    }
  }
  // SL >1 đơn vị máy/chiếc/con trong phiếu/bán máy: một phiếu/một IMEI
  // không nuốt SL máy thứ hai (thay 2 pin là SL linh kiện, giữ).
  if (draft.type === "ticket" || draft.type === "sale-phone") {
    const QTY_WORD = new Set(["hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"]);
    for (let i = 0; i + 1 < p.length; i++) {
      const n = /^\d{1,3}$/.test(p[i]) ? Number(p[i]) : QTY_WORD.has(p[i]) && toks[i].raw !== "sau" ? 2 : 0;
      if (n > 1 && ["may", "chiec", "con"].includes(p[i + 1])
        && !(draft.items ?? []).some((x: any) => x.qty === n)) {
        bad[i] = true; bad[i + 1] = true;
      }
    }
  }
  // Ghi chú: chỉ miễn khi thuần mô tả an toàn tới cuối câu.
  for (let i = 0; i + 1 < p.length; i++) {
    if ((p[i] === "ghi" && p[i + 1] === "chu") || (p[i] === "luu" && p[i + 1] === "y")
      || (p[i] === "note" && (i === 0 || /\d/.test(p[i - 1] || "") || ["mat", "khoan", "du", "het", "xong"].includes(p[i - 1] || "")))) {
      const start = p[i] === "note" ? i + 1 : i + 2;
      const span = toks.slice(start);
      const NOTE_STOP = new Set(["neu", "khi", "tuy", "muon", "choi", "thoi", "huy", "tuan", "sau", "mai", "khac", "luc", "chut", "thi", "he", "ban", "nhap", "tao", "giam", "hen"]);
      // Ghi chú đuôi quỹ sau khoản tiền đã đủ slot: dữ liệu ghi chú
      // được sanitize cấu trúc (pin/SĐT/token lạ), không phải lệnh;
      // vẫn chặn điều kiện/động từ nghiệp vụ/tiền k-tr trong ghi chú.
      const firstMoneyAt = p.findIndex((w) => /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(w));
      // Vong 23: ghi chu duoi quy cung chi mien noi dung tu vung ghi
      // chu/code da trich (pin/SDT/ma), token la trong ghi chu la
      // residual — khong mien blanket theo vi tri sau khoan tien.
      void firstMoneyAt;
      const safe = span.length > 0 && span.every((t, j) => {
        if (bad[start + j] || NOTE_STOP.has(t.plain) || /[/+%]/.test(t.plain)) return false;
        if (/^\d[\d.,]*(k|tr\d*|trieu)$/.test(t.plain)) return false;
        if (GATE_NOTE_WORDS.has(t.plain) || catalogTokenSet.has(t.plain)) return true;
        if (["passcode", "pin", "sdt", "imei", "mat", "khau", "khach", "no", "gia", "tien", "bi", "ma", "code", "sku", "token", "mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(t.plain)) return true;
        if (/^[a-z]$/.test(t.plain)) return true;
        if (!/[a-z0-9]/.test(t.plain)) return true;
        if (/^[a-z]{3,}$/.test(t.plain) && !/[aeiouy]/.test(t.plain)) return true;
        if (/^[a-z0-9_']+$/.test(t.plain) && /\d/.test(t.plain)) return true;
        if (/^[a-z0-9*^_']+$/.test(t.plain) && /\d/.test(t.plain)) return true;
        if (/^[a-z]+-[a-z0-9]+$/.test(t.plain)) return true;
        return false;
      });
      if (safe) {
        for (let j = i; j < p.length; j++) consumed[j] = true;
      } else {
        // Marker ghi chú mà span không an toàn: marker không tự miễn.
        bad[i] = true;
        if (p[i] !== "note") bad[i + 1] = true;
      }
      break;
    }
  }
  // Slot catalog của chính nháp (không nuốt món thứ hai ngoài nháp).
  const draftProducts: any[] = [];
  const byId = (id: unknown) => ctx.dataset.products.find((x) => x.id === id);
  if (draft.productId) draftProducts.push(byId(draft.productId));
  if (draft.existingProductId) draftProducts.push(byId(draft.existingProductId));
  for (const it of draft.items ?? []) draftProducts.push(byId(it.productId));
  if (draft.ticket) for (const part of draft.ticket.parts ?? []) draftProducts.push(byId(part.productId));
  for (const prod of draftProducts.filter(Boolean)) {
    consumePhraseText(prod.name); consumePhraseText(prod.model);
    consumePhraseText(prod.sku); consumePhraseText(prod.brand); consumePhraseText(prod.color);
    consumePhraseText(prod.imei);
  }
  // Màu/dung lượng thừa ngoài nháp: lựa chọn đen, trắng / 128GB 256GB
  // không bán lặng một biến thể.
  {
    const allowedColor = new Set<string>();
    const allowedStorage = new Set<string>();
    const collect = (text: unknown) => {
      for (const w of plain(String(text || "")).split(/[^a-z0-9]+/).filter(Boolean)) {
        allowedColor.add(w);
        if (/^\d+(gb|tb)$/.test(w)) allowedStorage.add(w);
      }
    };
    for (const prod of draftProducts) if (prod) { collect(prod.name); collect(prod.model); collect(prod.color); }
    collect(draft.name); collect(draft.model); collect(draft.color);
    collect(draft.customerName ?? draft.ticket?.customerName);
    if (draft.ticket) { collect(draft.ticket.model); collect(draft.ticket.color); }
    for (const it of draft.items ?? []) collect(it.name);
    const COLOR_KEYS = new Set(COLOR_LEXICON.map(([k]) => k).filter((k) => !k.includes(" ")));
    const COLOR_RAW = new Map<string, Set<string>>();
    for (const [k, v] of COLOR_LEXICON) { if (!COLOR_RAW.has(k)) COLOR_RAW.set(k, new Set()); COLOR_RAW.get(k)!.add(v); }
    toks.forEach((t, i) => {
      const rawIsColor = /^[a-z0-9]+$/.test(t.raw) || (COLOR_RAW.get(t.plain)?.has(t.raw) ?? false);
      if (rawIsColor && COLOR_KEYS.has(t.plain) && !allowedColor.has(t.plain)
        && ["mau", "den", "trang"].includes(p[i - 1] || "") === false
        && draft.type !== "cash") {
        // Chỉ chặn khi màu thừa đứng cạnh model/màu đã chọn (lựa chọn),
        // không chặn màu trong tên món kèm/danh mục quỹ.
        const nearModel = p.slice(Math.max(0, i - 4), i + 2).some((w) => allowedColor.has(w));
        if (nearModel) bad[i] = true;
      }
      if (/^\d+(gb|tb)$/.test(t.plain) && allowedStorage.size && !allowedStorage.has(t.plain)) bad[i] = true;
    });
  }
  // Nhập món mới: tên/model nháp là chữ tự do parser trích, KHÔNG tự
  // miễn residual (tên bẩn chứa nhãn nợ); slot tên đúng vị trí ở dưới
  // mới miễn. Nháp khác tên là catalog/máy đã khớp.
  if (!(draft.type === "import" && !draft.existingProductId)) {
    consumePhraseText(draft.name); consumePhraseText(draft.model);
    consumePhraseText(draft.color); consumePhraseText(draft.brand);
  }
  consumePhraseText(draft.sku); consumePhraseText(draft.imei);
  for (const it of draft.items ?? []) { consumePhraseText(it.name); consumePhraseText(it.sku); }
  for (const sl of draft.serviceLines ?? []) consumePhraseText(sl.name);
  if (draft.ticket) {
    const t = draft.ticket;
    consumePhraseText(t.model); consumePhraseText(t.imei); consumePhraseText(t.color);
    consumePhraseText(t.fault); consumePhraseText(t.condition);
    for (const a of t.accessories ?? []) consumePhraseText(a);
    for (const part of t.parts ?? []) {
      consumePhraseText(part.name); consumePhraseText(part.sku);
      consumePhraseText(part.request); consumePhraseText(part.status);
    }
    // Ghi chú phiếu chỉ miễn khi an toàn như ghi chú lệnh.
    if (t.note) {
      const seq = plain(t.note).split(/[^a-z0-9]+/).filter(Boolean);
      if (seq.every((w) => !/\d/.test(w) && (GATE_NOTE_WORDS.has(w) || catalogTokenSet.has(w)))) {
        consumeSeq(seq);
      }
    }
  }
  // Khách/SĐT của nháp. Tên khách là slot khi viết hoa trong câu gốc,
  // có kính ngữ, là khách đã có trong dữ liệu, hoặc kèm SĐT; token
  // thường không dấu sau "cho/khách" (cho chut = chờ chút) không phải
  // slot tên, để residual chặn hỏi rõ.
  {
    const custName = String(draft.customerName ?? draft.ticket?.customerName ?? "");
    const custSeq = plain(custName).split(/[^a-z0-9]+/).filter(Boolean);
    const knownCust = new Set<string>();
    for (const t of ctx.dataset.tickets ?? []) for (const w of plain(t.customerName || "").split(/\s+/)) knownCust.add(w);
    for (const o of (ctx.dataset as any).orders ?? []) for (const w of plain(o.customerName || "").split(/\s+/)) knownCust.add(w);
    const hasPhone = Boolean(draft.customerPhone ?? draft.ticket?.customerPhone);
    for (let i = 0; i + custSeq.length <= p.length && custSeq.length; i++) {
      if (!custSeq.every((w, j) => p[i + j] === w)) continue;
      const capitalized = custSeq.some((_, j) => isCap(i + j));
      const known = custSeq.some((w) => knownCust.has(w));
      if (capitalized || known || hasPhone) {
        for (let j = 0; j < custSeq.length; j++) consumed[i + j] = true;
      }
    }
  }
  consumePhraseText(draft.customerPhone ?? draft.ticket?.customerPhone);
  // Nhập món mới: tên là slot tự do ĐÚNG VỊ TRÍ (sau SL/động từ, trước
  // nhãn tiền), không dấu lựa chọn/tiền/động từ nghiệp vụ trong tên.
  if (draft.type === "import" && !draft.existingProductId) {
    let moneyLabelAt = p.findIndex((w) => ["von", "gia", "goc"].includes(w));
    const soLuongAt = p.findIndex((w, i) => w === "so" && p[i + 1] === "luong");
    if (soLuongAt >= 0 && (moneyLabelAt < 0 || soLuongAt < moneyLabelAt)) moneyLabelAt = soLuongAt;
    const verbAt = p.findIndex((w) => ["nhap", "mua", "them"].includes(w));
    let start = verbAt >= 0 ? verbAt + 1 : 0;
    while (["kho", "them", "hang"].includes(p[start] || "")) start++;
    let end = moneyLabelAt >= 0 ? moneyLabelAt : p.length;
    // Tên món đã có trong catalog xuất hiện trong câu: slot tên chỉ tới
    // hết tên catalog, đuôi sau nó (nợ/nhãn lạ) là residual.
    for (const prod of ctx.dataset.products) {
      for (const seqText of [prod.name, prod.model]) {
        const seq = plain(seqText || "").split(/[^a-z0-9]+/).filter(Boolean);
        if (seq.length < 2) continue;
        for (let i = start; i + seq.length <= end; i++) {
          if (seq.every((w, j) => p[i + j] === w)) end = Math.min(end, i + seq.length);
        }
      }
    }
    if (end > start && end - start <= 12) {
      const NAME_STOP = new Set(["choi", "dua", "tam", "test", "thoi", "huy", "neu", "khi", "muon", "tuan", "thang", "sau", "mai", "khac", "luc", "chut", "thi"]);
      // Vong 23: slot ten chi mien token da trich vao ten/model nhap
      // (multiset), SL/spec/brand viet hoa; duoi dieu kien sau ten da
      // trich (khach ung bung/gat gu) la residual, ten nguoi trong
      // slot ten cung residual.
      const nameBag = new Map<string, number>();
      for (const w of plain(`${draft.name || ""} ${draft.model || ""}`).split(/[^a-z0-9]+/).filter(Boolean)) {
        nameBag.set(w, (nameBag.get(w) || 0) + 1);
      }
      for (const w of plain(`${draft.name || ""} ${draft.model || ""}`).split(/\s+/).filter(Boolean)) {
        if (w.includes("-")) nameBag.set(w, (nameBag.get(w) || 0) + 1);
      }
      const PERSON = new Set(["khach", "sep", "chu", "bac", "ong", "ba"]);
      for (let i = start; i < end; i++) {
        if (bad[i] || NAME_STOP.has(p[i]) || /^\d+(k|tr\d*|trieu|dong|vnd|d)$/.test(p[i])) continue;
        if (PERSON.has(p[i]) || (p[i] === "giu" && p[i + 1] !== "nhiet")
          || (p[i] === "dinh" && !isCap(i))) { bad[i] = true; continue; }
        const inName = (nameBag.get(p[i]) || 0) > 0;
        if (inName) nameBag.set(p[i], (nameBag.get(p[i]) || 0) - 1);
        if (inName || /^\d/.test(p[i]) || isCap(i)
          || ["dien", "thoai", "linh", "kien", "phu", "dich", "vu", "may", "ma", "sku", "imei"].includes(p[i])
          || /^[a-z]+-[a-z0-9]+$/.test(p[i]) || /^[a-z]+\d+[a-z]*$/.test(p[i])
          || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(p[i])) {
          consumed[i] = true;
        } else bad[i] = true;
      }
    }
  }
  // Cụm grammar whitelist (dài trước).
  for (const phrase of [...GATE_PHRASES].sort((a, b) => b.length - a.length)) {
    consumeSeq(phrase.split(" "));
  }
  // Nhãn nợ nhập kho không thuộc slot nhập (Robot không ghi nợ NCC):
  // trả sau/công nợ trong nháp nhập là residual, không nuốt lặng.
  if (draft.type === "import") {
    for (let i = 0; i + 1 < p.length; i++) {
      if ((p[i] === "tra" && p[i + 1] === "sau") || (p[i] === "cong" && p[i + 1] === "no")) {
        consumed[i] = false; consumed[i + 1] = false; bad[i] = true; bad[i + 1] = true;
      }
    }
  }
  if (draft.type !== "import") {
    consumeSeq(["tra", "sau"]); consumeSeq(["cong", "no"]);
  }
  // Token trich dung vai vao nhap (catalog/mon kem/linh kien/khach/
  // model): slot tu do chi mien cac token nay, tu vung nghiep vu
  // dung sai vai (bao da ngoai gio, khach no trong cong) la residual
  // du da duoc cum grammar whitelist tieu thu o tren (vong 24).
  const draftRoleToks = new Set<string>();
  {
    const addRole = (text: unknown) => {
      for (const w of plain(String(text || "")).split(/[^a-z0-9]+/).filter(Boolean)) draftRoleToks.add(w);
    };
    for (const prod of draftProducts) if (prod) { addRole(prod.name); addRole(prod.model); addRole(prod.brand); addRole(prod.color); addRole(prod.sku); }
    for (const it of draft.items ?? []) addRole(it.name);
    for (const sl of draft.serviceLines ?? []) addRole(sl.name);
    if (draft.ticket) { addRole(draft.ticket.model); for (const part of draft.ticket.parts ?? []) addRole(part.name); }
    addRole(draft.name); addRole(draft.model);
    addRole(draft.customerName ?? draft.ticket?.customerName);
  }
  // Bổ ngữ giảm: chữ giữa động từ giảm và tiền/% là slot bổ ngữ giảm
  // (giảm kịch sàn/xả hàng/thu hồi vốn/tới bến...), tối đa 6 token,
  // không chứa tiền/động từ nghiệp vụ khác.
  for (let i = 0; i < p.length; i++) {
    if (!["giam", "bot", "ha", "sale", "off", "xa"].includes(p[i])
      && !(p[i] === "chiet" && p[i + 1] === "khau")) continue;
    const spanEnd = (() => {
      for (let j = i + 1; j < Math.min(p.length, i + 8); j++) {
        if (/\d/.test(p[j])) return j;
        if (["ban", "nhap", "tao", "ghi", "chi", "thay", "sua"].includes(p[j])) return -1;
        if (p[j] === "thu" && p[j + 1] !== "hoi") return -1;
        if (["tra", "dua", "ck", "tien"].includes(p[j])
          && p.slice(i + 1, j).every((w) => ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi", "phan", "tram", "tu", "nua", "gia", "tien", "lam"].includes(w))) return j;
      }
      return -1;
    })();
    if (spanEnd > i + 1) for (let j = i + 1; j < spanEnd; j++) {
      // Vong 23: bo ngu giam chi mien tu vung giam/catalog/khach da
      // trich; token la giua dong tu giam va khoan giam la residual.
      const MOD = new Set(("gia them nua tiep luon sau xa hang kho thanh ly don het co manh tay thu hoi von nhanh de cuc soc cham day toi ben khong phanh kich san cho khach quen si le dac biet lo lon nho it nhieu vua sap minh nac dam mau troi han chut tung noc ti dinh bat chap thang banh nhiet tuoc tuot doc ton vui ve off sale khau mot hai ba bon nam bay tam chin muoi phan tram tu phay lam nghin ngan trieu ty le anh chi em may mon tien").split(" "));
      if (MOD.has(p[j]) || (consumed[j] && draftRoleToks.has(p[j]))) {
        consumed[j] = true;
        if (toks[j].raw === "tới") bad[j] = false;
      } else bad[j] = true;
    }
  }
  // Bổ ngữ nhãn tiền: chữ giữa nhãn (vốn/giá/tiền/công...) và khoản
  // tiền là slot bổ ngữ (vốn liếng/giá thanh...), không mốc tương lai.
  for (let i = 0; i < p.length; i++) {
    if (!["von", "gia", "goc", "tien", "cong", "coc"].includes(p[i])) continue;
    if (p[i] === "gia" && ["giam", "bot", "ha", "xa", "sale"].includes(p[i - 1] || "")) continue;
    const spanEnd = (() => {
      for (let j = i + 1; j < Math.min(p.length, i + 5); j++) {
        if (/\d/.test(p[j])) return j;
        if (["tuan", "thang", "sau", "mai", "khac", "luc", "chut", "thi", "neu", "khi", "muon"].includes(p[j])) return -1;
        if (["ban", "nhap", "tao", "ghi", "thay", "sua", "thu", "chi"].includes(p[j])) return -1;
      }
      return -1;
    })();
    if (spanEnd > i + 1) for (let j = i + 1; j < spanEnd; j++) {
      // Vong 23: bo ngu nhan tien chi mien tu vung cua nhan do.
      const LABEL_MOD: Record<string, string> = {
        von: "lieng bo ra lay vao goc nhap mua hang hoa may mon dien thoai thanh si",
        gia: "ban khach goc von nhap mua si le thanh lay ve vao mem tot cao thap that chuan khoang tam re dat uu dai khuyen mai may mon hang dien thoai",
        goc: "ban khach von nhap mua si le thanh may mon",
        tien: "dien thoai nuoc nha hang cong mat cho khach dua tra thu chi no coc sua may phieu don thue mat bang internet rac xang phi von lieng lay truoc mua goc bo ra vao",
        cong: "sua thay may man pin lap dat bao tri ve sinh ep kinh dien thoai",
        coc: "truoc tien may hang",
      };
      const mod = new Set((LABEL_MOD[p[i]] || "").split(" ").filter(Boolean));
      if (mod.has(p[j]) || (consumed[j] && draftRoleToks.has(p[j]))) consumed[j] = true;
      else bad[j] = true;
    }
  }
  // Danh mục quỹ: chữ giữa ghi thu/chi và khoản tiền đầu là slot danh
  // mục (giấy in hóa đơn/sắt vụn/lương thợ...), không chứa mốc tương
  // lai/điều kiện; khoản tiền thứ hai vẫn residual ở vòng tiền.
  if (draft.type === "cash") {
    const firstMoney = p.findIndex((w) => /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(w) || /^\d{5,}$/.test(w));
    const verbAt = p.findIndex((w) => ["thu", "chi"].includes(w));
    if (firstMoney > 0 && verbAt >= 0 && verbAt < firstMoney) {
      const STOP = new Set(["neu", "khi", "tuy", "muon", "tuan", "thang", "sau", "mai", "khac", "luc", "dip", "bua", "chut", "thi", "he"]);
      for (let j = verbAt + 1; j < firstMoney; j++) {
        if (p[j] === "ghi" && p[j + 1] === "chu") break;
        if (p[j] === "luu" && p[j + 1] === "y") break;
        if (bad[j] || STOP.has(p[j]) || /\d/.test(p[j])) continue;
        // Vong 23: danh muc chi mien tu vung nghiep vu/catalog/brand
        // viet hoa da trich; token la hoac chu ngu nguoi (khach/sep
        // khong dung slot cho khach/khach quen-si-le-no) la residual.
        const personSlot = p[j] === "khach" && p[j - 1] === "cho" && j + 1 >= firstMoney;
        if (p[j] === "sep" || (p[j] === "khach" && !personSlot)) { bad[j] = true; continue; }
        if (["quen", "no", "si", "le"].includes(p[j]) && p[j - 1] === "khach") { bad[j] = true; continue; }
        const ITEM_PHRASE = [["bao", "da"], ["op", "lung"], ["cu", "sac"], ["day", "sac"], ["cap", "sac"], ["tai", "nghe"], ["den", "pin"], ["sac", "du"], ["cuong", "luc"]];
        if (ITEM_PHRASE.some(([a, b]) => p[j] === a && p[j + 1] === b)
          && !p.slice(Math.max(0, j - 3), j).some((w) => ["mua", "nhap", "sua", "thay", "ep", "ban", "thanh"].includes(w))
          && !draftRoleToks.has(p[j])) { bad[j] = true; continue; }
        if (GATE_WORDS.has(p[j]) || catalogTokenSet.has(p[j]) || consumed[j]
          || isCap(j)) consumed[j] = true;
        else bad[j] = true;
      }
    }
  }
  const slotConsumed = [...consumed];
  // Tiền/SL/số: nhãn hoặc đúng vị trí, khoản bare thừa là residual.
  const MONEY_LABELS = new Set(["giam", "bot", "ha", "khuyen", "uu", "sale", "off", "chiet", "khau", "xa", "gia", "von", "goc", "khach", "ban", "le", "si", "nhap", "mua", "dua", "tra", "thu", "nhan", "coc", "no", "hen", "cong", "tien", "thanh", "chuyen", "gui", "bu", "nop", "dong", "rut", "thieu", "truoc"]);
  const isMoneyTok = (w: string) =>
    /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(w) || /^\d{1,3}([.,]\d{3})+$/.test(w)
    || /^\d{5,}$/.test(w) || /^\d+[.,]\d+tr\d*$/.test(w);
  let moneyCount = 0;
  let bareMoneyCount = 0;
  const bareLimit = draft.type === "cash" ? 1
    : draft.type === "import" ? 2
    : draft.type === "sale-accessory" ? Math.max(1, (draft.items?.length ?? 0) + (draft.serviceLines?.length ?? 0))
    : 1;
  toks.forEach((t, i) => {
    const w = t.plain;
    if (bad[i]) return;
    // Ngày/SĐT/IMEI/năm/BH-SL số trần có ngữ cảnh.
    if (/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(w) || /^\d{1,2}-\d{1,2}(-\d{2,4})?$/.test(w)) { consumed[i] = true; return; }
    if (/^0\d{9}$/.test(w) || /^\d{15}$/.test(w) || /^20\d{2}$/.test(w) || /^\d{1,2}:\d{2}$/.test(w)) { consumed[i] = true; return; }
    if (/^\d+([.,]\d+)?%$/.test(w)) {
      const near = p.slice(Math.max(0, i - 3), i + 3);
      if (near.some((x) => ["giam", "bot", "ha", "khuyen", "uu", "sale", "off", "pin", "con", "chiet", "khau", "xa"].includes(x))) consumed[i] = true;
      return;
    }
    if (/^\d+\/\d+$/.test(w)) {
      if (p.slice(Math.max(0, i - 3), i).some((x) => ["giam", "bot", "ha", "khuyen", "uu", "sale", "off"].includes(x))) consumed[i] = true;
      return;
    }
    // SL xN: phụ kiện/nhập là slot SL; máy/phiếu/quỹ xN>1 là residual.
    const xm = w.match(/^(?:x|\*)(\d{1,3})$/) || w.match(/^(\d{1,3})x$/)
      || w.match(/^(?:sl|qty|quantity)=?(\d{1,3})$/);
    if (xm) {
      const n = Number(xm[1]);
      if (catalogTokenSet.has(w) && consumed[i]) return;
      const itemQtyMatch = [...(draft.items ?? []), ...(draft.serviceLines ?? []),
        ...(draft.ticket?.parts ?? [])].some((x: any) => x.qty === n);
      if ((draft.type === "sale-accessory" || draft.type === "import") && n >= 1) consumed[i] = true;
      else if (itemQtyMatch) consumed[i] = true;
      else if (n <= 1) consumed[i] = true;
      return;
    }
    if (/^\d+([.,]\d+)?(gb|tb|mah|wh|kw|mm|cm|km|inch|hz|khz|mhz|ghz|dpi|mp|fps|lm|px|ml|kg|mg|ohm|bit|mb|kbps|w|v|a|g|l)$/.test(w)) { consumed[i] = true; return; }
    if (/^\d{1,3}([.,]\d{3})+(mah|gb|tb|wh|mm|cm|hz|mp|fps|ml|kg)$/.test(w)) { consumed[i] = true; return; }
    if (/^\d+([.,]\d+)?m$/.test(w) && !["gia", "von", "goc", "giam", "bot", "dua", "tra", "thu", "chi", "coc", "no"].includes(p[i - 1] || "")) { consumed[i] = true; return; }
    if (/^(2|4|8|16)k$/.test(w) && ["camera", "man", "hinh", "tivi", "trinh", "tv", "monitor"].some((x) => p.slice(Math.max(0, i - 3), i).includes(x))) { consumed[i] = true; return; }
    if (/^\d{1,2}(prm|pm|pro|max|plus)$/.test(w) || /^ip\d+[a-z]*$/.test(w)
      || /^iphone\d+[a-z]*$/.test(w) || /^(xsmax|xsm|xs|xr)$/.test(w) || /^\d+\+$/.test(w)) { consumed[i] = true; return; }
    if (/^[a-z]{1,3}\d{1,4}[a-z]{0,3}$/.test(w) && !/^(amount|count|pcs|units)/.test(w)) { consumed[i] = true; return; }
    if (/^[a-z]{1,12}-[a-z0-9]+$/.test(w) && !bad[i]) { consumed[i] = true; return; }
    if (/^\d+t$/.test(w) && p.slice(Math.max(0, i - 2), i).some((x) => ["hanh", "bh"].includes(x))) { consumed[i] = true; return; }
    if (isMoneyTok(w)) {
      moneyCount++;
      const prev = p.slice(Math.max(0, i - 3), i);
      const labeled = prev.some((x, j) => {
        if (!MONEY_LABELS.has(x)) return false;
        const between = prev.slice(j + 1);
        const hasAmount = between.some((y) => isMoneyTok(y) || /%$/.test(y));
        const hasJoiner = between.some((y) => ["va", "voi", "cung", "kem", "them", "nua"].includes(y));
        return !(hasAmount && (hasJoiner || between.some((y) => isMoneyTok(y))));
      });
      if (draft.type === "cash" && moneyCount > 1) return;
      if (labeled || draft.type === "cash") { consumed[i] = true; return; }
      // Tiền bare chỉ ở vị trí giá: sau catalog/màu/head món/danh mục
      // hoặc đầu câu; sau giảm/và/tiền khác là khoản thứ hai residual.
      const prevTok = p[i - 1] || "";
      const pricePos = i === 0 || consumed[i - 1] && !isMoneyTok(prevTok)
        && !["va", "voi", "cung", "kem", "them", "nua"].includes(prevTok);
      if (pricePos && bareMoneyCount < bareLimit) { bareMoneyCount++; consumed[i] = true; }
      return;
    }
    if (/^\d+([.,]\d+)?$/.test(w)) {
      const prev = p[i - 1] || "";
      const next = p[i + 1] || "";
      // Số + đơn vị tiền chữ (2 triệu/500 nghìn) là tiền có nhãn vị trí.
      if (["trieu", "nghin", "ngan", "dong", "vnd", "k", "tr"].includes(next)) {
        moneyCount++;
        if (!(draft.type === "cash" && moneyCount > 1)) consumed[i] = true;
        return;
      }
      if (["thang", "ngay", "tuan", "nam", "gio", "phut", "con", "chiec", "cai", "bo", "mon", "sp", "ta", "lo", "chuc", "cap", "doi", "gb", "tb", "mah", "w", "mm", "cm", "inch", "hz", "mp", "ml", "kg", "g", "l", "m", "phan", "tram", "nghin", "trieu"].includes(next)) { consumed[i] = true; return; }
      if (["sl", "qty", "quantity", "luong", "hanh", "bh", "hen", "gia", "von", "goc", "giam", "bot", "coc", "no", "dua", "tra", "thu", "cong", "tien", "x"].includes(prev)) { consumed[i] = true; return; }
      if (consumed[i]) return;
      // SL trần trước món/catalog, số model sau brand: đúng vị trí.
      if (next && (consumed[i + 1] || GATE_WORDS.has(next))) { consumed[i] = true; return; }
      if (prev && consumed[i - 1]) { consumed[i] = true; return; }
      return;
    }
    if (GATE_WORDS.has(w) && !bad[i]) consumed[i] = true;
    // Hãng viết hoa cạnh thuộc tính/model/head món là slot hãng.
    if (!bad[i] && isCap(i) && /^[a-zà-ỹ]+$/.test(t.raw.slice(1)) && i > 0
      && (/\d/.test(p[i + 1] || "")
        || ["op", "bao", "pin", "cu", "day", "cap", "tai", "sim", "kinh", "man", "loa", "camera", "may", "thoai"].includes(p[i - 1] || ""))) consumed[i] = true;
    if (catalogTokenSet.has(w) && draftProducts.some((prod: any) => prod
      && plain(`${prod.name} ${prod.model} ${prod.brand} ${prod.color}`).split(/\s+/).includes(w))) {
      consumed[i] = true;
    }
  });
  // Khách tự do sau cho/kính ngữ khi nháp chưa có tên (quỹ/phiếu):
  // tối đa 2 token chữ không thuộc grammar, đúng vị trí sau kính ngữ.
  for (let i = 0; i < p.length; i++) {
    if (["anh", "chi", "em", "co", "chu", "bac", "ong", "ba"].includes(p[i]) && p[i - 1] === "cho") {
      for (let j = i + 1; j < Math.min(p.length, i + 3); j++) {
        if (!consumed[j] && !bad[j] && /^[a-z]+$/.test(p[j]) && !GATE_WORDS.has(p[j])) consumed[j] = true;
        else break;
      }
    }
  }
  // --- VONG 23: whitelist theo vai tro + vi tri slot ---
  // Tu chuc nang/dong am plain chi qua dung slot cua no; token SL/
  // SKU/ma chi qua khi khop nhap; model/mau/BH/hen/SDT doi chan;
  // tien/%/phan so/so chu thu hai khop slot nhap hoac residual.
  {
    const prev = (i: number) => p[i - 1] || "";
    const next = (i: number) => p[i + 1] || "";
    const ascii = (i: number) => /^[a-z0-9]+$/.test(toks[i].raw);
    const moneyTokRe = /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/;
    // 1) Dong am plain khong dau cua tu mo phong/hoan/phu dinh: chi
    // qua khi dung slot dong am hop le (dua du/vo may/dien thoai/
    // thoi gian/bo sac/hoan tien/toi nay/do choi/gia ban/tam ung/
    // cho khach/dong tien). Ban co dau dung slot da qua o tren.
    const HOMO: Record<string, (i: number) => boolean> = {
      choi: (i) => prev(i) === "do",
      dua: (i) => ["du", "tien", "truoc", "thieu", "may", "cho", "hang", "day", "op", "bao", "cu", "cap", "tai", "pin", "sim", "kinh"].includes(next(i)) || moneyTokRe.test(next(i)) || /^\d+$/.test(next(i)),
      vo: (i) => ["may", "lung", "goc", "da", "nhua"].includes(next(i)) || ["thay", "ep", "dan"].includes(prev(i)),
      dien: (i) => ["thoai", "tu", "nuoc", "may"].includes(next(i)) || ["tien", "vi", "chi", "thu"].includes(prev(i)),
      thoi: (i) => ["gian", "han", "tien"].includes(next(i)) || prev(i) === "tien",
      bo: (i) => ["sac", "mach", "nho", "ra", "vao", "qua", "them", "op", "bao", "pin", "cap", "tai", "cu", "day"].includes(next(i))
        || /^\d+$/.test(prev(i)) || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(prev(i)),
      hoan: (i) => ["tien", "thanh", "toan", "kho", "may"].includes(next(i)) || moneyTokRe.test(next(i)),
      toi: (i) => ["nay", "mai"].includes(next(i)),
      gia: (i) => ["ban", "khach", "goc", "von", "nhap", "mua", "si", "le", "thanh", "tot", "mem", "cao", "thap", "khoang", "tam", "re", "dat"].includes(next(i))
        || moneyTokRe.test(next(i)) || /^\d+$/.test(next(i)) || ["giam", "ha", "bot", "nua", "sale"].includes(prev(i)),
      tam: (i) => next(i) === "ung" || ["tram", "trieu", "nghin", "muoi"].includes(next(i)) || prev(i) === "thang"
        || ["bao", "op", "cu", "day", "cap", "tai", "pin", "may", "bo"].includes(next(i)),
      cho: (i) => ["khach", "anh", "chi", "em", "co", "chu", "bac", "ong", "ba", "tien", "may", "hang", "nha", "vo", "chong", "con", "sep", "thue", "xuong", "dai", "kem", "them", "khong", "a"].includes(next(i)) || ["bot", "gia", "giam", "ha"].includes(prev(i)),
      dong: (i) => ["tien", "hang", "ho"].includes(next(i)) || moneyTokRe.test(prev(i)) || /^\d+$/.test(prev(i)),
    };
    toks.forEach((t, i) => {
      if (ascii(i) && HOMO[t.plain] && !slotConsumed[i] && !HOMO[t.plain](i)) bad[i] = true;
    });
    // 2) Tu chuc nang chi qua dung slot: se tra/thu, de sac/lai,
    // chua tra/thu/thanh, di kem/giao, ve sau lay/mua/nhap/tra/hang,
    // qua sau bo hoac truoc vi/ngan, lay may/ve/tien/hang, roi sau
    // xong/het/du/tien, nha trong tien nha/nha cung cap-ban.
    const FUNC: Record<string, (i: number) => boolean> = {
      se: (i) => ["tra", "thu"].includes(next(i)),
      de: (i) => ["sac", "lai"].includes(next(i)) || ["kem", "ban", "hai", "ba", "bon", "nam", "chiec", "con", "cai"].includes(prev(i)) || /^\d+$/.test(prev(i)) || /^x\d+$/.test(next(i)),
      chua: (i) => ["tra", "thu", "thanh", "bao", "ke", "dua"].includes(next(i)),
      di: (i) => ["kem", "giao", "cung"].includes(next(i)) || prev(i) === "tien" || slotConsumed[i - 1],
      ve: (i) => ["lay", "mua", "nhap", "tra", "giao", "hang", "chuyen", "ban"].includes(prev(i)),
      qua: (i) => prev(i) === "bo" || ["vi", "ngan"].includes(next(i)),
      lay: (i) => ["may", "ve", "tien", "hang", "vao", "dong"].includes(next(i)),
      roi: (i) => ["xong", "het", "du", "tra", "thu", "nhan", "giao"].includes(prev(i)) || moneyTokRe.test(prev(i)),
      nha: (i) => ["cung", "ban"].includes(next(i)) || ["tien", "thue"].includes(prev(i)),
    };
    toks.forEach((t, i) => {
      if (FUNC[t.plain] && !slotConsumed[i] && !FUNC[t.plain](i)) bad[i] = true;
    });
    // 3) Hen/BH dung flow + doi: hen chi phieu hoac ban may con no;
    // BH co thoi han chi phieu/ban, khong quy/nhap; hen/BH/SDT doi
    // chan khong chon lang mot gia tri.
    const henAt = p.map((w, i) => (w === "hen" ? i : -1)).filter((i) => i >= 0);
    if (henAt.length > 1) henAt.forEach((i) => { bad[i] = true; });
    if (henAt.length >= 1 && (result.ok || draft.type === "ticket" || draft.type === "import")) {
      const henOk = draft.type === "ticket"
        || (draft.type === "sale-phone" && (draft.debt ?? 0) > 0);
      if (!henOk) henAt.forEach((i) => { bad[i] = true; });
    }
    const bhAt: number[] = [];
    p.forEach((w, i) => { if (w === "bao" && p[i + 1] === "hanh") bhAt.push(i); });
    if (bhAt.length > 1) bhAt.forEach((i) => { bad[i] = true; bad[i + 1] = true; });
    if ((draft.type === "cash" || draft.type === "import") && bhAt.length) {
      for (const i of bhAt) {
        const tail = p.slice(i + 2, i + 6);
        if (tail.some((w) => /^\d+$/.test(w) || ["tron", "vinh", "suot"].includes(w))
          && tail.some((w) => ["thang", "nam", "ngay", "doi", "vien"].includes(w))) {
          bad[i] = true; bad[i + 1] = true;
        }
      }
    }
    const phoneAt = p.map((w, i) => (/^0\d{9}$/.test(w) ? i : -1)).filter((i) => i >= 0);
    if (phoneAt.length > 1) phoneAt.forEach((i) => { bad[i] = true; });
    // 4) Lap model/ten mon chinh: xuat hien lan hai la SL/model doi.
    {
      const seqs: string[][] = [];
      if (draft.type === "sale-phone" && draft.model) seqs.push(plain(draft.model).split(/[^a-z0-9]+/).filter(Boolean));
      if (draft.type === "import" && draft.existingProductId && draft.name) seqs.push(plain(draft.name).split(/[^a-z0-9]+/).filter(Boolean));
      if (draft.type === "sale-accessory") for (const it of draft.items ?? []) seqs.push(plain(it.name).split(/[^a-z0-9]+/).filter(Boolean));
      for (const seq of seqs) {
        if (seq.length < 2) continue;
        // Model lap trong ten mon kem dung model (op iPhone 13) la
        // slot mon kem, khong phai may thu hai.
        const itemAllowance = [...(draft.items ?? []), ...(draft.serviceLines ?? [])]
          .filter((it: any) => { const n = plain(it.name).split(/[^a-z0-9]+/).filter(Boolean);
            return seq.every((w) => n.includes(w)); }).length;
        let count = 0;
        for (let i = 0; i + seq.length <= p.length; i++) {
          if (seq.every((w, j) => p[i + j] === w)) {
            count++;
            const kemSegment = p.slice(Math.max(0, i - 3), i).some((w) => ["kem", "op", "tang", "bao"].includes(w));
            if (count > 1 + itemAllowance && !kemSegment) for (let j = 0; j < seq.length; j++) bad[i + j] = true;
          }
        }
      }
    }
    // 5) Mau bien the khac cua cung model: lua chon mau doi chan ke
    // ca gio co mon kem/mo xa; mau cua mon kem (sau ten mon kem) giu.
    if (draft.type === "sale-phone" && draft.productId) {
      const me = byId(draft.productId);
      const itemToks = new Set<string>();
      for (const it of draft.items ?? []) for (const w of plain(it.name).split(/[^a-z0-9]+/).filter(Boolean)) itemToks.add(w);
      if (me) {
        const variantColors = new Set<string>();
        for (const prod of ctx.dataset.products) {
          if (prod.id !== me.id && plain(prod.model) === plain(me.model) && prod.color) {
            for (const w of plain(prod.color).split(/\s+/)) variantColors.add(w);
          }
        }
        const myColors = new Set(plain(me.color || "").split(/\s+/).filter(Boolean));
        toks.forEach((t, i) => {
          if (variantColors.has(t.plain) && !myColors.has(t.plain) && !itemToks.has(prev(i))) bad[i] = true;
        });
      }
    }
    // 6) Token SL/SKU/ma chi qua khi khop nhap/slot da trich.
    {
      const headToks = new Set(["op", "bao", "pin", "may", "cu", "day", "cap", "tai", "sim", "kinh", "man", "camera", "loa", "don", "phieu", "ma", "sku", "imei", "mh", "passcode", "mat", "khau", "thay", "iphone", "samsung", "xiaomi", "oppo", "vivo", "realme", "pixel", "galaxy", "redmi", "honor", "nokia", "sony", "huawei", "oneplus", "asus", "infinix", "tecno", "itel", "lg", "htc", "apple", "google"]);
      const draftNameToks = new Set<string>();
      for (const prod of draftProducts) if (prod) {
        for (const w of plain(`${prod.model} ${prod.brand}`).split(/[^a-z0-9]+/).filter(Boolean)) draftNameToks.add(w);
      }
      for (const w of plain(`${draft.model || ""} ${draft.ticket?.model || ""}`).split(/[^a-z0-9]+/).filter(Boolean)) draftNameToks.add(w);
      toks.forEach((t, i) => {
        const w = t.plain;
        if (/^\d+\+$/.test(w)) {
          if (["iphone", "ip"].includes(prev(i)) || draftNameToks.has("plus")) return;
          const n = Number(w.slice(0, -1));
          const qtyOk = draft.type === "import" && draft.qty === n
            && (slotConsumed[i + 1] || GATE_WORDS.has(next(i)));
          if (!qtyOk && !slotConsumed[i]) bad[i] = true;
          return;
        }
        if (/^\d+([.,]\d+)?(kg|mg|ml|l|g)$/.test(w) && !slotConsumed[i]) {
          const cashWeighed = draft.type === "cash" && p.slice(0, i).includes("mua");
          const importName = draft.type === "import" && slotConsumed[i - 1];
          const unit = w.replace(/^[\d.,]+/, "");
          const catalogUnit = draftProducts.some((prod: any) => prod
            && plain(prod.name).split(/\s+/).some((x: string) => x.replace(",", ".") === w.replace(",", ".")
              || (slotConsumed[i - 1] && x.endsWith(unit))));
          const simNet = unit === "g" && prev(i) === "sim";
          if (!cashWeighed && !importName && !catalogUnit && !simNet) bad[i] = true;
          return;
        }
        if (w.includes("-") && !slotConsumed[i]
          && !/^\d{1,2}-\d{1,2}(-\d{2,4})?$/.test(w)
          && !["type-c", "wi-fi", "e-sim", "usb-c", "face-id"].includes(w)) {
          const draftCode = draftProducts.some((prod: any) => prod
            && (plain(prod.sku) === w || plain(prod.name).split(/\s+/).includes(w)))
            || plain(draft.sku || "") === w;
          if (!draftCode) bad[i] = true;
          return;
        }
        if (/^\d{1,3}$/.test(w) && moneyTokRe.test(next(i))) {
          const n = Number(w);
          const qtyMatch = draft.qty === n
            || (draft.items ?? []).some((x: any) => x.qty === n)
            || (draft.ticket?.parts ?? []).some((x: any) => x.qty === n);
          if (!qtyMatch && !headToks.has(prev(i)) && !draftNameToks.has(prev(i))
            && !["gia", "von", "goc", "giam", "bot", "coc", "no", "dua", "tra", "thu", "cong", "tien"].includes(prev(i))) bad[i] = true;
          return;
        }
        if (/^[a-z]+\d+[a-z]*$/.test(w) && !slotConsumed[i] && !moneyTokRe.test(w)
          && !/^\d/.test(w) && !/^(x|sl|qty|quantity)\d+$/.test(w)) {
          const prevOk = headToks.has(prev(i)) || draftNameToks.has(prev(i));
          const specOk = /^\d*(gb|tb|mah|wh|w|hz|fps|mp|mm|cm|inch|prm|pm)$/.test(w.replace(/^[a-z]+/, "")) && /\d+(gb|tb|mah|wh|w|hz|fps|mp|mm|cm|inch)$/.test(w);
          if (!prevOk && !specOk) bad[i] = true;
        }
      });
    }
    // 7) Mien phi/sale-off dung slot: mien phi khong o quy, ban thu
    // tien; sale/off phai co khoan giam so/%/phan so sau do.
    for (let i = 0; i + 1 < p.length; i++) {
      if (p[i] === "mien" && p[i + 1] === "phi") {
        const okFree = draft.type === "ticket"
          || (draft.type === "import" && (draft.cost === 0 || draft.cost == null))
          || ((draft.type === "sale-phone" || draft.type === "sale-accessory") && (draft.total ?? 0) === 0);
        if (!okFree) { bad[i] = true; bad[i + 1] = true; }
      }
    }
    toks.forEach((t, i) => {
      if (t.plain === "sale" || t.plain === "off") {
        const tail = p.slice(i + 1, i + 7);
        const hasAmount = tail.some((w) => /\d/.test(w))
          || tail.some((w) => ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi", "nua"].includes(w));
        if (!hasAmount) bad[i] = true;
      }
    });
    // 8) Tien/%/phan so/so chu: moi khoan phai khop mot slot tien
    // cua nhap (multiset) hoac la thanh phan giam cong dung tong
    // giam; khoan hai gan nhan tien/gia/%/so chu ngoai slot la
    // residual, khong bo lang sai tien.
    {
      const discount = Number(draft.discount ?? draft.ticket?.discount ?? 0) || 0;
      const totalBefore = (Number(draft.total ?? 0) || 0) + discount;
      const slots: number[] = [];
      const addSlot = (v: unknown) => { const n = Number(v); if (Number.isFinite(n) && n > 0) slots.push(n); };
      addSlot(draft.total); addSlot(draft.paid); addSlot(draft.debt); addSlot(draft.amount);
      addSlot(draft.cost); addSlot(draft.price); addSlot(draft.remaining);
      if (draft.type === "import") { addSlot((draft.cost ?? 0) * (draft.qty ?? 0)); addSlot((draft.price ?? 0) * (draft.qty ?? 0)); }
      for (const it of draft.items ?? []) { addSlot(it.price); addSlot(it.price * it.qty); }
      for (const sl of draft.serviceLines ?? []) { addSlot(sl.price); addSlot(sl.price * sl.qty); addSlot(sl.cost); }
      if (draft.ticket) {
        addSlot(draft.ticket.laborFee); addSlot(draft.ticket.paidBefore);
        for (const part of draft.ticket.parts ?? []) { addSlot(part.sale); addSlot(part.cost); }
      }
      for (const prod of draftProducts) if (prod) {
        addSlot(prod.price);
        if (draft.type === "ticket" || draft.type === "import" || (draft.debt ?? 0) > 0) addSlot(prod.cost);
      }
      if (totalBefore > 0) addSlot(totalBefore);
      // Thanh phan giam: khoan tien/%/phan so/so chu ngay sau dong
      // tu giam (khong khoan tien khac chen giua) cong dung tong giam.
      const NUMW: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, lam: 5 };
      const wordMoneyAt = (i: number): { value: number; end: number } | null => {
        if (!(p[i] in NUMW) && p[i] !== "muoi") return null;
        let j = i; let value = 0; let cur = 0; let sawBig = false; let lastBig = 0;
        while (j < p.length) {
          const w = p[j];
          if (w in NUMW) { cur += NUMW[w]; j++; continue; }
          if (w === "muoi") { cur = cur === 0 ? 10 : cur * 10; j++; continue; }
          if (w === "tram") {
            if (p[j - 1] === "phan") break;
            cur = (cur === 0 ? 1 : cur) * 100; j++; continue;
          }
          if (w === "le") { j++; continue; }
          if (w === "phay") {
            const dec = NUMW[p[j + 1]]; const unit = { nghin: 1000, ngan: 1000, trieu: 1000000, ty: 1000000000 }[p[j + 2] as string];
            if (dec == null || !unit) break;
            value += (cur + dec / 10) * unit; cur = 0; sawBig = true; lastBig = unit; j += 3; continue;
          }
          const big = { nghin: 1000, ngan: 1000, trieu: 1000000, ty: 1000000000 }[w as string];
          if (big) { value += (cur === 0 ? 1 : cur) * big; cur = 0; sawBig = true; lastBig = big; j++; continue; }
          break;
        }
        if (!sawBig) return null;
        // "mot trieu nam tram" = 1,5tr: tram duoi sau don vi lon.
        if (cur > 0 && cur < 1000 && lastBig >= 1000000) value += cur * 1000;
        else if (cur > 0) value += cur;
        if (p[j] === "dong") j++;
        return value > 0 ? { value, end: j } : null;
      };
      interface Amt { at: number; end: number; value: number; kind: string; ratio?: number }
      const amounts: Amt[] = [];
      for (let i = 0; i < p.length; i++) {
        const w = p[i];
        if (moneyTokRe.test(w) || /^\d{1,3}([.,]\d{3})+$/.test(w) || /^\d{5,}$/.test(w)) {
          if (/^(2|4|8|16)k$/.test(w) && ["camera", "man", "hinh", "tivi", "trinh", "tv", "monitor"].some((x) => p.slice(Math.max(0, i - 3), i).includes(x))) continue;
          if (/^0\d{9}$/.test(w) || /^\d{15}$/.test(w)) continue;
          if (/^\d{5,}$/.test(w) && draftProducts.some((prod: any) => prod
            && plain(prod.name).split(/\s+/).some((x: string) => x.startsWith(w)))) continue;
          const v = parseMoneyToken(w);
          if (v != null && v > 0) amounts.push({ at: i, end: i + 1, value: v, kind: "money" });
          continue;
        }
        if (/^\d+([.,]\d+)?%$/.test(w)) {
          amounts.push({ at: i, end: i + 1, value: totalBefore * parseFloat(w.replace(",", ".")) / 100, kind: "pct", ratio: parseFloat(w.replace(",", ".")) / 100 });
          continue;
        }
        if (/^\d+\/\d+$/.test(w) && p.slice(Math.max(0, i - 3), i).some((x) => ["giam", "bot", "ha", "sale", "off"].includes(x))) {
          const [a, b] = w.split("/").map(Number);
          if (b > 0) amounts.push({ at: i, end: i + 1, value: totalBefore * a / b, kind: "frac", ratio: a / b });
          continue;
        }
        const wm = wordMoneyAt(i);
        if (wm) { amounts.push({ at: i, end: wm.end, value: wm.value, kind: "word" }); i = wm.end - 1; continue; }
        // So + don vi tien chu: 2 trieu/500 nghin (khong phai so chu).
        if (/^\d+([.,]\d+)?$/.test(w) && ["trieu", "nghin", "ngan"].includes(next(i))) {
          const mult = next(i) === "trieu" ? 1000000 : 1000;
          amounts.push({ at: i, end: i + 2, value: parseFloat(w.replace(",", ".")) * mult, kind: "money" });
          i++;
        }
      }
      const isDiscountComponent = (a: Amt) => {
        for (let i = a.at - 1; i >= Math.max(0, a.at - 7); i--) {
          if (amounts.some((x) => x !== a && x.at >= i && x.end <= a.at && x.at > i)) return false;
          if (["giam", "bot", "ha", "sale", "off", "xa"].includes(p[i])
            || (p[i] === "chiet" && p[i + 1] === "khau")) {
            return !amounts.some((x) => x !== a && x.at > i && x.at < a.at);
          }
          if (["tra", "thu", "ck", "tien", "gia", "von", "coc"].includes(p[i])) return false;
        }
        return false;
      };
      const components = amounts.filter(isDiscountComponent);
      const candTotals = [totalBefore, Number(draft.total ?? 0), (Number(draft.paid ?? 0) || 0) + discount,
        (Number(draft.remaining ?? 0) || 0) + discount,
        draftProducts.reduce((s2, prod) => s2 + (prod?.price ?? 0), 0)
          + (draft.items ?? []).reduce((s2: number, it: any) => s2 + it.price * it.qty, 0)];
      const compOk = discount > 0 && components.length > 0 && candTotals.some((cand) => cand > 0
        && Math.abs(components.reduce((s2, a) => s2 + (a.ratio != null ? cand * a.ratio : a.value), 0) - discount)
          <= Math.max(1000, discount * 0.01));
      const handled = new Set<Amt>();
      if (compOk) components.forEach((a) => handled.add(a));
      else if (discount > 0) slots.push(discount);
      let given = 0;
      for (const a of amounts) {
        if (handled.has(a)) continue;
        const before = p.slice(Math.max(0, a.at - 3), a.at);
        if (a.kind === "pct" && (before.includes("pin") || before.includes("con") || next(a.at) === "pin")) continue;
        if (a.kind === "pct" && Math.abs(a.value - totalBefore) < 1 && before.some((x) => ["du", "thu", "tra"].includes(x))) continue;
        if (before.includes("dua")) { given = a.value; continue; }
        if (before.includes("no")) continue;
        // Gia ghi tay khac gia kho: parser da canh bao dung gia kho,
        // khoan tien o vi tri gia (sau khach/gia/model) la slot gia
        // ghi, khong phai khoan hai sau giam.
        const giamBefore = p.slice(Math.max(0, a.at - 4), a.at).some((x) => ["giam", "bot", "ha", "sale", "off"].includes(x));
        if (!giamBefore && (["khach", "gia"].includes(p[a.at - 1] || "")
          || isCap(a.at - 1)
          || (slotConsumed[a.at - 1]
            && !["von", "goc", "cong", "coc", "lai", "phi", "ship", "thue"].includes(p[a.at - 1] || "")))) continue;
        if (!showCostOf(ctx) && (draft.type === "import" || draft.type === "ticket")
          && before.some((x) => ["goc", "von"].includes(x))) continue;
        if (before.includes("thoi") && given > 0) continue;
        const idx = slots.findIndex((v) => Math.abs(v - a.value) <= Math.max(1, a.value * 0.001));
        if (idx >= 0) { slots.splice(idx, 1); continue; }
        for (let j = a.at; j < a.end; j++) bad[j] = true;
      }
      // Phan so/so chu giam thu hai sau khoan giam tien: mot nua/
      // phan muoi/phan tram so chu canh giam khi da co giam tien.
      const moneyDiscount = amounts.some((a) => a.kind === "money" || a.kind === "word");
      if (discount > 0 && moneyDiscount) {
        for (let i = 0; i < p.length; i++) {
          const fracPhrase = (p[i] === "mot" && p[i + 1] === "nua") || p[i] === "nua" && p[i + 1] === "gia"
            || (p[i] === "phan" && ["muoi", "tu", "tram"].includes(p[i + 1] || ""));
          if (fracPhrase && p.slice(Math.max(0, i - 4), i).some((x) => ["giam", "bot", "ha", "sale", "off"].includes(x))
            && amounts.some((a) => a.at < i && (a.kind === "money" || a.kind === "word"))) {
            bad[i] = true; if (p[i + 1]) bad[i + 1] = true;
          }
        }
      }
    }
  }
  // --- VONG 24: khung dinh/giu/bao gia/y dinh + slot dung vai +
  // slot doi moi viet tat + von/gop tien hai (sua NO-GO checker V23).
  // Cau truc: token chi mien khi trich dung vai vao nhap; khung chua
  // phai lenh truc tiep (dinh/tinh/sap/dang + dong tu nghiep vu, giu
  // hang/may, bao/hoi/xin gia, tu van) quanh lenh tao nhap la
  // residual moi flow/ep loai/ADMIN-SALES/co-khong dau; slot don gia
  // tri xuat hien lan hai khac gia tri (SL/BH ke ca BH viet tat/gia/
  // tra truoc/von/SDT) chan hoi ro, khong chon lang; tien khoan hai
  // von/gop/lai ngoai slot cua flow chan tach, khong bo lang.
  {
    const prev = (i: number) => p[i - 1] || "";
    const next = (i: number) => p[i + 1] || "";
    const BIZ = new Set(["mua", "ban", "sua", "thay", "lay", "nhap", "doi", "tra", "thu", "giao", "nhan", "gui", "dat", "chot", "thanh", "kiem"]);
    for (let i = 0; i < p.length; i++) {
      const w = p[i]; const n = next(i);
      if ((w === "bao" || w === "hoi" || w === "xin") && n === "gia") { bad[i] = true; bad[i + 1] = true; }
      if (w === "tu" && n === "van" && !(draftRoleToks.has("tu") && draftRoleToks.has("van"))) { bad[i] = true; bad[i + 1] = true; }
      if (w === "tham" && n === "khao") { bad[i] = true; bad[i + 1] = true; }
      if (w === "de" && n === "danh") { bad[i] = true; bad[i + 1] = true; }
      // Giu chi la slot trong ten mon giu nhiet; giu may/hang/cho/lai
      // la khung giu hang chua phai lenh ban/phieu/nhap truc tiep.
      if (w === "giu" && n !== "nhiet") bad[i] = true;
      if (w === "dinh" && BIZ.has(n) && toks[i]?.raw !== "dính") { bad[i] = true; bad[i + 1] = true; }
      if (w === "tinh" && ["mua", "sua", "lay", "nhap", "ban", "thay", "doi", "dat", "tra"].includes(n)) { bad[i] = true; bad[i + 1] = true; }
      if (w === "sap" && (BIZ.has(n) || ["qua", "toi"].includes(n)) && toks[i]?.raw !== "sập") { bad[i] = true; bad[i + 1] = true; }
      if (w === "dang" && ["mua", "lay", "ban", "nhap", "thay", "qua", "toi", "doi"].includes(n)) { bad[i] = true; bad[i + 1] = true; }
      if (w === "chuan" && n === "bi" && BIZ.has(p[i + 2] || "")) { bad[i] = true; bad[i + 1] = true; }
    }
    // Menh de chu ngu khach + dong tu mua/lay/doi/ban/nhap giua/duoi
    // cau la y dinh cua khach, khong phai lenh truc tiep cua chu tiem
    // (dau cau khach mua... la lenh dan; mua them mon kem trong gio
    // la slot gio; phieu khach sua/gui/nhan may la vai phieu).
    for (let i = 2; i + 1 < p.length; i++) {
      if (p[i] !== "khach") continue;
      const v = next(i);
      if (!["mua", "lay", "doi", "ban", "nhap"].includes(v)) continue;
      if (v === "mua" && p[i + 2] === "them" && (draft.items?.length ?? 0) > 0) continue;
      bad[i] = true; bad[i + 1] = true;
    }
    // Khach no/quen-si-le trong quy/nhap khong trich vao danh muc/
    // ghi chu/ten mon thi la residual; ban/phieu la slot khach/no.
    if (draft.type === "cash" || draft.type === "import") {
      const noteToks = new Set(plain(String(draft.note || "")).split(/[^a-z0-9]+/).filter(Boolean));
      const noteAt = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
      for (let i = 0; i + 1 < p.length; i++) {
        if (p[i] === "khach" && ["no", "quen", "si", "le"].includes(next(i))
          && !(draft.type === "cash" && noteAt >= 0 && i > noteAt)
          && !(noteToks.has("khach") && noteToks.has(next(i)))) { bad[i] = true; bad[i + 1] = true; }
      }
      if (draft.type === "import") {
        for (let i = 0; i < p.length; i++) {
          if (p[i] === "khach" && !draftRoleToks.has("khach")) bad[i] = true;
        }
      }
    }
    // BH doi moi viet tat: bao hanh/bao test/BH/BH6 la cung mot slot
    // don gia tri; hai marker (tru khong bao hanh/test) chan hoi ro.
    {
      const markers: number[][] = [];
      const testMarkers: number[][] = [];
      for (let i = 0; i < p.length; i++) {
        if (p[i] === "bao" && next(i) === "hanh" && prev(i) !== "khong") markers.push([i, i + 1]);
        else if (p[i] === "bao" && next(i) === "test" && prev(i) !== "khong") testMarkers.push([i, i + 1]);
        else if (p[i] === "bh" || /^bh\d{1,2}$/.test(p[i])) markers.push([i]);
      }
      if (markers.length > 1) for (const m of markers) for (const j of m) bad[j] = true;
      if (testMarkers.length > 1) for (const m of testMarkers) for (const j of m) bad[j] = true;
      if ((draft.type === "cash" || draft.type === "import") && markers.length) {
        for (const m of markers) {
          const tail = p.slice(m[m.length - 1] + 1, m[m.length - 1] + 5);
          if (/^bh\d{1,2}$/.test(p[m[0]])
            || (tail.some((w) => /^\d+$/.test(w) || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi", "tron", "vinh", "suot"].includes(w))
              && tail.some((w) => ["thang", "nam", "ngay", "doi", "vien"].includes(w)))) {
            for (const j of m) bad[j] = true;
          }
        }
      }
    }
    // SDT doi moi dinh dang 0/+84.
    {
      const phones = p.map((w, i) => (/^(\+?84|0)\d{9}$/.test(w) ? i : -1)).filter((i) => i >= 0);
      const distinct = new Set(phones.map((i) => p[i].replace(/^\+?84/, "0")));
      if (distinct.size > 1) phones.forEach((i) => { bad[i] = true; });
    }
    // Gop la khung tra gop, nhap khong co slot gop: chi mien dong gop
    // danh muc quy / gop von quy-nhap, con lai chan tach moi flow.
    for (let i = 0; i < p.length; i++) {
      if (p[i] !== "gop") continue;
      const okGop = (prev(i) === "dong" && draft.type === "cash")
        || (next(i) === "von" && (draft.type === "cash" || draft.type === "import"));
      if (!okGop) bad[i] = true;
    }
    // Tien theo nhan slot: moi nhom nhan (gia/von/tra truoc/cong/lai)
    // chi duoc so gia tri phan biet bang so thuc the co slot do trong
    // nhap; gia doi/tra truoc doi/von doi/von o ban/lai ngoai quy la
    // khoan hai residual, khong chon lang gia tri dau.
    {
      const NUMW2: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, lam: 5 };
      const wordMoneyAt2 = (i: number): { value: number; end: number } | null => {
        if (!(p[i] in NUMW2) && p[i] !== "muoi") return null;
        let j = i; let value = 0; let cur = 0; let sawBig = false;
        while (j < p.length) {
          const w = p[j];
          if (w in NUMW2) { cur += NUMW2[w]; j++; continue; }
          if (w === "muoi") { cur = cur === 0 ? 10 : cur * 10; j++; continue; }
          if (w === "tram" && p[j - 1] !== "phan") { cur = (cur === 0 ? 1 : cur) * 100; j++; continue; }
          if (w === "le") { j++; continue; }
          const big = { nghin: 1000, ngan: 1000, trieu: 1000000, ty: 1000000000 }[w as string];
          if (big) { value += (cur === 0 ? 1 : cur) * big; cur = 0; sawBig = true; j++; continue; }
          break;
        }
        if (!sawBig) return null;
        value += cur;
        return value > 0 ? { value, end: j } : null;
      };
      interface Amt2 { at: number; end: number; value: number }
      const amounts2: Amt2[] = [];
      for (let i = 0; i < p.length; i++) {
        const w = p[i];
        if (/^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(w) || /^\d{1,3}([.,]\d{3})+$/.test(w) || /^\d{5,}$/.test(w)) {
          if (/^0\d{9}$/.test(w) || /^\d{15}$/.test(w)) continue;
          const v = parseMoneyToken(w);
          if (v != null && v > 0) amounts2.push({ at: i, end: i + 1, value: v });
          continue;
        }
        if (/^\d+([.,]\d+)?$/.test(w) && ["trieu", "nghin", "ngan"].includes(next(i))) {
          amounts2.push({ at: i, end: i + 2, value: parseFloat(w.replace(",", ".")) * (next(i) === "trieu" ? 1000000 : 1000) });
          i++; continue;
        }
        const wm = wordMoneyAt2(i);
        if (wm) { amounts2.push({ at: i, end: wm.end, value: wm.value }); i = wm.end - 1; }
      }
      const labelOf = (a: Amt2): string => {
        for (let j = a.at - 1; j >= Math.max(0, a.at - 4); j--) {
          const w = p[j];
          if (amounts2.some((x) => x !== a && x.at <= j && j < x.end)) break;
          if (w === "truoc" && ["tra", "dat", "ung", "coc"].includes(prev(j))) return "prepaid";
          if (w === "coc") return "prepaid";
          if (w === "von" || w === "goc") {
            return p.slice(Math.max(0, j - 4), j).some((x) => ["giam", "bot", "ha", "xa", "sale", "off", "chiet", "khau"].includes(x)) ? "discount" : "cost";
          }
          if (["ban", "le", "si", "khach", "thanh"].includes(w) && prev(j) === "gia") return "price";
          if (w === "gia") return ["goc", "von", "nhap", "mua"].includes(next(j)) ? "cost" : "price";
          if (w === "cong" && next(j) !== "no") return "labor";
          if (w === "lai") return "lai";
          if (["giam", "bot", "ha", "xa", "sale", "off"].includes(w)) return "discount";
          if (["ban", "nhap", "tao", "ghi", "thay", "sua", "thu", "dua", "ck", "tra"].includes(w)) break;
        }
        return "";
      };
      const entities = (draft.items?.length ?? 0) + (draft.serviceLines?.length ?? 0)
        + (draft.ticket?.parts?.length ?? 0);
      const allowed: Record<string, number> = {
        price: draft.type === "sale-phone" ? 1 + entities : Math.max(1, entities),
        cost: draft.type === "import" || draft.type === "cash" ? 1
          : draft.type === "ticket" ? Math.max(1, entities)
          : (draft.debt ?? 0) > 0 ? 1 : 0,
        prepaid: 1,
        labor: draft.type === "ticket" || draft.type === "cash" ? 1 : 0,
        lai: draft.type === "cash" ? 1 : 0,
      };
      const groups = new Map<string, Amt2[]>();
      for (const a of amounts2) {
        const g = labelOf(a);
        if (!g || g === "discount") continue;
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(a);
      }
      for (const [g, list] of groups) {
        const distinct = new Set(list.map((a) => a.value));
        if (distinct.size > (allowed[g] ?? 0)) {
          for (const a of list) for (let j = a.at; j < a.end; j++) bad[j] = true;
        }
      }
    }
    // SL doi theo tung mon: bieu thuc SL (so+don vi, so truoc ten mon,
    // xN/SL=N, so chu) gan cho mon gan nhat; mot mon hai gia tri SL
    // phan biet la residual, SL rieng tung mon kem giu nguyen.
    if (draft.type !== "cash") {
      interface Ent { name: string; qty: number; main?: boolean }
      const ents: Ent[] = [];
      for (const it of draft.items ?? []) ents.push({ name: it.name, qty: it.qty });
      for (const sl of draft.serviceLines ?? []) ents.push({ name: sl.name, qty: sl.qty });
      if (draft.ticket) for (const part of draft.ticket.parts ?? []) ents.push({ name: part.name, qty: part.qty ?? 1 });
      if (draft.type === "import") ents.push({ name: draft.name, qty: draft.qty ?? 1 });
      if (draft.type === "sale-phone") ents.push({ name: draft.model || draft.name, qty: 1, main: true });
      const occOf = (name: string): Array<[number, number]> => {
        const seq = plain(name || "").split(/[^a-z0-9]+/).filter(Boolean);
        const find = (q: string[]): Array<[number, number]> => {
          const occ: Array<[number, number]> = [];
          for (let i = 0; i + q.length <= p.length; i++) {
            if (q.every((w, j) => p[i + j] === w)) occ.push([i, i + q.length]);
          }
          return occ;
        };
        if (!seq.length) return [];
        const full = find(seq);
        // Mon kem ghi dau mon (den pin/bao da/op lung) khong ghi model:
        // occ dau mon de gan SL kem dung mon, khong cuop SL may chinh.
        return full.length ? full : find(seq.slice(0, Math.min(2, seq.length)));
      };
      const entOcc = ents.map((e) => occOf(e.name));
      const occStarts = new Set(entOcc.flat().map(([a]) => a));
      const NUMW3: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
      const UNITS = new Set(["cai", "chiec", "con", "bo", "mon", "sp", "ta", "lo", "chuc", "cap", "doi"]);
      interface QtyExpr { at: number; end: number; value: number }
      const exprs: QtyExpr[] = [];
      for (let i = 0; i < p.length; i++) {
        const w = p[i];
        const xm = w.match(/^(?:x|\*)(\d{1,3})$/) || w.match(/^(\d{1,3})x$/)
          || w.match(/^(?:sl|qty|quantity)=?(\d{1,3})$/);
        if (xm) {
          if (!draftRoleToks.has(w)) exprs.push({ at: i, end: i + 1, value: Number(xm[1]) });
          continue;
        }
        let value: number | null = null;
        if (/^\d{1,3}$/.test(w)) value = Number(w);
        else if (w in NUMW3 && (toks[i].raw !== "sau" && toks[i].raw !== "tạm" || UNITS.has(next(i)))) value = NUMW3[w];
        if (value == null || value <= 0) continue;
        // Don gia sau khoan tien (het 90k mot cai) khong phai SL doi.
        if (UNITS.has(next(i)) && /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(prev(i))) { i++; continue; }
        if (UNITS.has(next(i))) { exprs.push({ at: i, end: i + 2, value }); i++; continue; }
        if (occStarts.has(i + 1)) { exprs.push({ at: i, end: i + 1, value }); continue; }
        if (["sl", "luong", "qty", "quantity"].includes(prev(i))) exprs.push({ at: i, end: i + 1, value });
      }
      const byEnt = new Map<number, QtyExpr[]>();
      for (const e of exprs) {
        let best = -1; let bestDist = Infinity;
        entOcc.forEach((occ, idx) => {
          for (const [a, b] of occ) {
            const dist = e.end <= a ? a - e.end - 0.5 : e.at >= b ? e.at - b : 0;
            if (dist < bestDist) { bestDist = dist; best = idx; }
          }
        });
        if (best < 0 || bestDist > 6) continue;
        if (!byEnt.has(best)) byEnt.set(best, []);
        byEnt.get(best)!.push(e);
      }
      for (const [idx, list] of byEnt) {
        const distinct = new Set(list.map((e) => e.value));
        const mainBad = ents[idx].main && list.some((e) => e.value !== 1
          && !p.slice(Math.max(0, e.at - 5), e.at).some((w) => ["kem", "tang"].includes(w)));
        if (distinct.size > 1 || mainBad) {
          for (const e of list) for (let j = e.at; j < e.end; j++) bad[j] = true;
        }
      }
    }
  }
  // --- VONG 25: khung do/so gia quanh gia + slot khach si/le +
  // bao hanh duoi ten nhap + tien hai dong nghia (sua NO-GO V24).
  // Cau truc theo vai khung, khong theo cum le: (1) menh de chu ngu
  // khach chi qua dung slot khach (cho khach/phan loai/ten hoa/SDT/
  // dua-tra-thieu-con no/hen tra/lay-nhan-gui may), dong tu y dinh
  // sau khach (do/so/khao/xem/tham/tra/muon/nhu cau...) la residual
  // moi flow; dong tu hoi gia + gia (ke ca muc/bang gia, gia ca)
  // khong phai lenh truc tiep. (2) Phan loai khach si/le/quen/no
  // trong bo ngu giam/nhan tien sai vai la residual (giam CHO khach
  // quen la slot nguoi huong, gia khach/gia si/gia le don giu);
  // bao hanh duoi ten nhap/quy (tru tem/phieu/the bao hanh) la
  // residual, khong thanh ten mon ban. (3) Tien khoan hai theo
  // nhan trich dung vai: nhan von dong nghia (gia nhap/lay ve/bo
  // ra/thanh/mua ve...) chi qua khi khoan tien that su vao slot von
  // cua nhap (nhap=draft.cost, phieu gia goc/von=part.cost, quy=
  // khoan chinh, ban con no mot khoan von ke chuyen nhu vong 24);
  // khung gop dong nghia (tra/thanh toan dan, tung/nhieu dot,
  // chia ky) khong co slot nhap nen chan tach; phi/phu thu/hoa
  // hong/ship kem khoan tien chi qua khi la khoan chinh quy hoac
  // dong dich vu da trich, con lai chan tach moi flow/SALES/ep loai.
  {
    const prev = (i: number) => p[i - 1] || "";
    const next = (i: number) => p[i + 1] || "";
    // (1a) Dong tu hoi/do gia + gia (muc/bang gia, gia ca/sao).
    const ASK_VERB = new Set(["do", "so", "khao", "bao", "hoi", "xin", "xem", "ngo", "liec", "tham", "tra", "check", "tim", "uom", "nhin", "nghe", "biet", "can"]);
    for (let i = 0; i < p.length; i++) {
      if (p[i] !== "gia") continue;
      // tra gia = tra tien theo gia (slot tra), can gia = can ban
      // theo gia; chi chan khi chu ngu khach dung truoc dong tu.
      const askAt = [i - 1, i - 2].find((j) => j >= 0 && ASK_VERB.has(p[j])
        && (j === i - 1 || ["muc", "bang", "tham", "hoi"].includes(p[i - 1]))
        && !(p[j] === "tra" && prev(j) !== "khach")
        && !(p[j] === "can" && prev(j) !== "khach"));
      if (askAt != null) { bad[askAt] = true; bad[i] = true; }
      if (["sao", "vay", "nhi"].includes(next(i))) { bad[i] = true; bad[i + 1] = true; }
      if (next(i) === "ca" && ASK_VERB.has(prev(i))) { bad[i] = true; bad[i + 1] = true; }
    }
    // Dong tu xem/ngam may/hang khong chu ngu cung chua phai lenh.
    for (let i = 0; i + 1 < p.length; i++) {
      if (["tham", "xem", "ngo", "liec", "uom", "nhin", "ngam"].includes(p[i])
        && ["may", "hang", "mon"].includes(next(i))
        && !draftRoleToks.has(p[i])) { bad[i] = true; }
    }
    // (1b) Menh de chu ngu khach: khach chi qua dung slot khach.
    const noteAt25 = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
    for (let i = 0; i < p.length; i++) {
      if (p[i] !== "khach") continue;
      if (noteAt25 >= 0 && i > noteAt25) continue;
      const n = next(i); const pv = prev(i);
      if (["quen", "si", "le", "no", "hang", "dua", "thieu", "tra", "con", "da", "chua", "se"].includes(n)) continue;
      if (["cho", "ten"].includes(pv)) continue;
      if (pv === "gia" && !["si", "le", "quen", "no"].includes(n)) continue;
      if (pv === "tien" && ["dua", "tra", "thieu", "no"].includes(n)) continue;
      if (n === "hen" && ["tra", "dua", "gui", "chuyen", "ngay", "tuan", "thang", "mai", "chieu", "sang", "toi", "cuoi"].includes(p[i + 2] || "")) continue;
      if (["lay", "nhan", "gui"].includes(n) && p[i + 2] === "may") continue;
      if (n === "mua" && p[i + 2] === "them" && (draft.items?.length ?? 0) > 0) continue;
      if (n === "dat" && ["tien", "coc"].includes(p[i + 2] || "")) continue;
      if (n === "chuyen" && ["khoan", "tien"].includes(p[i + 2] || "")) continue;
      if (n === "thanh" && p[i + 2] === "toan") continue;
      // Ten khach thuong da trich dung vai vao nhap (khach hung):
      // chi qua khi token ten khong phai tu khung/phan loai/dong tu.
      const custToks25 = plain(String(draft.customerName ?? draft.ticket?.customerName ?? ""))
        .split(/[^a-z0-9]+/).filter(Boolean);
      if (custToks25.includes(n) && !ASK_VERB.has(n)
        && !["si", "le", "quen", "no", "gia", "may", "hang", "mua", "sua", "ban", "lay", "doi", "nhap", "hen", "muon", "can"].includes(n)) continue;
      if (i === 0 && ["mua", "lay"].includes(n)) continue;
      if (i + 1 < p.length && isCap(i + 1)) continue;
      if (/^0\d{9}$/.test(n) || /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)?$/.test(n)) continue;
      if (["gui", "nhan", "ck", "dua"].includes(n)
        && (["du", "het", "tien", "truoc"].includes(p[i + 2] || "")
          || /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)?$/.test(p[i + 2] || ""))) continue;
      if (i === p.length - 1 && pv === "cho") continue;
      bad[i] = true;
      if (n) bad[i + 1] = true;
    }
    // (2a) Phan loai khach trong bo ngu giam/nhan tien sai vai.
    for (let i = 0; i + 1 < p.length; i++) {
      if (p[i] !== "khach" || !["si", "le", "quen", "no"].includes(next(i))) continue;
      const pv = prev(i);
      if (["gia", "von", "goc", "cong", "tien", "phi", "coc", "lai"].includes(pv)) {
        bad[i] = true; bad[i + 1] = true; continue;
      }
      // Giam ... khach si/le/quen/no ... tien, khong co "cho" truoc
      // khach: phan loai dung vai bo ngu giam, khong phai nguoi huong.
      if (pv !== "cho") {
        const giamAt = p.slice(Math.max(0, i - 4), i).findIndex((w) => ["giam", "bot", "ha", "xa", "sale", "off"].includes(w));
        if (giamAt >= 0) { bad[i] = true; bad[i + 1] = true; }
      }
    }
    // (2b) Bao hanh/bao test duoi ten nhap + quy: chi qua khi la
    // dau mon tem/phieu/the/giay/nhan bao hanh hoac ten catalog
    // cua chinh nhap; con lai la tu nghiep vu duoi ten, residual.
    if (draft.type === "import" || draft.type === "cash") {
      const noteAt = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
      for (let i = 0; i + 1 < p.length; i++) {
        if (p[i] !== "bao" || !["hanh", "test"].includes(next(i))) continue;
        if (["tem", "phieu", "the", "giay", "nhan"].includes(prev(i))) continue;
        if (noteAt >= 0 && i > noteAt) continue;
        if (draft.existingProductId && draftRoleToks.has("bao") && draftRoleToks.has(next(i))) continue;
        bad[i] = true; bad[i + 1] = true;
      }
      // Khung giam gia/khuyen mai trong ten nhap: duoi dieu kien
      // sau ten mon da khop, khong thanh ten mon moi.
      if (draft.type === "import") {
        for (let i = 0; i + 1 < p.length; i++) {
          if ((p[i] === "giam" && next(i) === "gia") || (p[i] === "khuyen" && next(i) === "mai")) {
            bad[i] = true; bad[i + 1] = true;
          }
        }
      }
    }
    // (3a) Khung gop dong nghia: tra/thanh toan/no/chia + dan/gop/
    // tung/nhieu/theo, tung phan/dot/ky, chia ky/dot. Dan plain
    // chi khi sau dong tu tra (dan kinh/mieng dan la slot dan).
    for (let i = 0; i < p.length; i++) {
      const w = p[i]; const n = next(i);
      if (toks[i].raw === "dần" && !draftRoleToks.has("dan")) bad[i] = true;
      if (w === "dan" && ["tra", "toan", "no", "chia", "thanh"].includes(prev(i))) bad[i] = true;
      if (["tra", "no", "chia"].includes(w) && ["tung", "nhieu"].includes(n)) { bad[i] = true; bad[i + 1] = true; }
      if (w === "toan" && ["tung", "nhieu", "dan"].includes(n)) { bad[i] = true; bad[i + 1] = true; }
      if (w === "tung" && ["phan", "dot", "ky"].includes(n)) { bad[i] = true; bad[i + 1] = true; }
      if (w === "chia" && ["ky", "dot", "gop"].includes(n)) { bad[i] = true; bad[i + 1] = true; }
      if (w === "theo" && ["ky", "dot"].includes(n)
        && p.slice(Math.max(0, i - 3), i).some((x) => ["tra", "toan", "no"].includes(x))) { bad[i] = true; bad[i + 1] = true; }
      if (w === "tra" && n === "cham" && (draft.debt ?? 0) <= 0) { bad[i] = true; bad[i + 1] = true; }
    }
    // (3b) Tien khoan hai theo nhan von/phi trich dung vai.
    {
      interface Amt3 { at: number; end: number; value: number }
      const amounts3: Amt3[] = [];
      const NUMW4: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, lam: 5 };
      for (let i = 0; i < p.length; i++) {
        const w = p[i];
        if (/^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(w) || /^\d{1,3}([.,]\d{3})+$/.test(w) || /^\d{5,}$/.test(w)) {
          if (/^0\d{9}$/.test(w) || /^\d{15}$/.test(w)) continue;
          const v = parseMoneyToken(w);
          if (v != null && v > 0) amounts3.push({ at: i, end: i + 1, value: v });
          continue;
        }
        if (/^\d+([.,]\d+)?$/.test(w) && ["trieu", "nghin", "ngan"].includes(next(i))) {
          amounts3.push({ at: i, end: i + 2, value: parseFloat(w.replace(",", ".")) * (next(i) === "trieu" ? 1000000 : 1000) });
          i++; continue;
        }
        if ((w in NUMW4 || w === "muoi")) {
          let j = i; let value = 0; let cur = 0; let sawBig = false;
          while (j < p.length) {
            const x = p[j];
            if (x in NUMW4) { cur += NUMW4[x]; j++; continue; }
            if (x === "muoi") { cur = cur === 0 ? 10 : cur * 10; j++; continue; }
            if (x === "tram" && p[j - 1] !== "phan") { cur = (cur === 0 ? 1 : cur) * 100; j++; continue; }
            if (x === "le") { j++; continue; }
            const big = { nghin: 1000, ngan: 1000, trieu: 1000000, ty: 1000000000 }[x as string];
            if (big) { value += (cur === 0 ? 1 : cur) * big; cur = 0; sawBig = true; j++; continue; }
            break;
          }
          if (sawBig && value + cur > 0) { amounts3.push({ at: i, end: j, value: value + cur }); i = j - 1; }
        }
      }
      const discount3 = Number(draft.discount ?? draft.ticket?.discount ?? 0) || 0;
      const costValues: number[] = [];
      for (const a of amounts3) {
        const prevAmtEnd = amounts3.filter((x) => x.end <= a.at && x !== a)
          .reduce((m, x) => Math.max(m, x.end), 0);
        const winStart = Math.max(0, a.at - 5, prevAmtEnd);
        const win = p.slice(winStart, a.at);
        const pair = (x: string, ys: string[]) => win.some((w, j) => w === x && ys.includes(win[j + 1] || ""));
        const hasDiscountVerb = win.some((w) => ["giam", "bot", "ha", "xa", "sale", "off"].includes(w));
        if (hasDiscountVerb && discount3 > 0 && Math.abs(a.value - discount3) <= 1) continue;
        const costFrame = pair("gia", ["nhap", "mua", "goc", "von", "lay", "bo", "thanh"])
          || pair("tien", ["von", "goc", "lay", "bo"])
          || pair("von", ["nhap", "mua", "goc", "lay", "bo"])
          || pair("goc", ["nhap", "mua", "von"])
          || pair("mua", ["ve", "vao"]) || pair("lay", ["ve", "vao"])
          || pair("nhap", ["ve", "vao"]) || pair("bo", ["ra"])
          || pair("phi", ["mua", "nhap"]) || pair("chi", ["phi"])
          || win.slice(-2).some((w) => w === "von" || w === "goc");
        const feeFrame = !costFrame && (win.slice(-4).includes("phi")
          || pair("phu", ["thu"]) || pair("hoa", ["hong"])
          || win.slice(-3).some((w) => ["ship", "cuoc", "vat", "thue"].includes(w)));
        if (!costFrame && !feeFrame) continue;
        // Nhan von parser that su trich: gia goc/von (phieu/nhap),
        // gia nhap/phi mua/chi phi nhap (nhap), von don.
        const extracting = pair("gia", ["goc", "von"]) || win.slice(-2).some((w) => w === "von" || w === "goc")
          || draft.type === "import";
        let okAmt = false;
        if (feeFrame) {
          okAmt = (draft.type === "cash" && Math.abs(a.value - (draft.amount ?? -1)) <= 1)
            || (draft.serviceLines ?? []).some((sl: any) => Math.abs(sl.price - a.value) <= 1)
            || (draft.items ?? []).some((it: any) => Math.abs(it.price - a.value) <= 1 && draftRoleToks.has("phi"));
        } else if (draft.type === "import") {
          okAmt = extracting && draft.cost != null && Math.abs(a.value - draft.cost) <= 1;
        } else if (draft.type === "ticket") {
          okAmt = extracting && (!showCostOf(ctx)
            || (draft.ticket?.parts ?? []).some((part: any) => part.cost != null && Math.abs(part.cost - a.value) <= 1));
        } else if (draft.type === "cash") {
          okAmt = Math.abs(a.value - (draft.amount ?? -1)) <= 1 && a === amounts3[0];
        } else if ((draft.debt ?? 0) > 0) {
          costValues.push(a.value);
          okAmt = new Set(costValues).size <= 1;
        }
        if (!okAmt) for (let j = a.at; j < a.end; j++) bad[j] = true;
      }
    }
  }
  // --- VONG 26: slot phan loai khach viet hoa VIP + tu nghiep vu
  // duoi nhap/cong + khung gop dong nghia (sua NO-GO checker V25).
  // Cau truc theo vai slot, khong theo cum le: (1) phan loai khach
  // (si/le/quen/no/than/ruot/moi/VIP/VVIP/SVIP/vip/than thiet/dac
  // biet/trung thanh/uu tien, viet tat viet hoa sau khach) chi qua
  // dung vai nguoi huong "cho khach ..."; trong bo ngu giam (khong
  // cho), sau nhan gia/von/goc/cong/tien/phi/coc/lai, trong nhap/
  // quy, hoac khi phan loai bi trich thanh ten khach ban la
  // residual. (2) Tu nghiep vu (bao tri/bao hanh/chiet khau/uu
  // dai/khuyen mai/hau mai/doi tra/giam gia/tang kem/mien phi...)
  // o duoi ten nhap (sau dau mon, khong phai ten catalog cua chinh
  // nhap), bo ngu cong phieu, duoi quy sau khoan tien la residual,
  // khong thanh ten mon ban/nuot lang khop mon co san; dau mon
  // tem/phieu bao hanh, danh muc quy bao tri, giam chiet khau/uu
  // dai dung slot giam giu. (3) Khung gop dong nghia (thanh toan
  // cham, tra/thanh toan/chia lam N lan-dot-ky N>=2, tra theo
  // thang, mua/ban gop) khong co slot nhap nen chan tach moi
  // flow/ep loai/ADMIN-SALES; dong tu dau cau (nhap/tao phieu/ghi
  // thu-chi/ban) ma nhap lech flow (nhap -> thu quy) la residual,
  // khong chuyen flow. Dong gop/gop von quy dung vai giu.
  {
    const prev26 = (i: number) => p[i - 1] || "";
    const next26 = (i: number) => p[i + 1] || "";
    const noteAt26 = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
    const inNote26 = (i: number) => noteAt26 >= 0 && i > noteAt26;
    // (1) Phan loai khach dung/sai vai.
    const CLASS1 = new Set(["si", "le", "quen", "no", "than", "ruot", "moi", "vip", "vvip", "svip", "premium", "member"]);
    const CLASS2 = [["than", "thiet"], ["dac", "biet"], ["trung", "thanh"], ["uu", "tien"], ["than", "quen"]];
    const custPlain26 = plain(String(draft.customerName ?? draft.ticket?.customerName ?? ""))
      .split(/[^a-z0-9]+/).filter(Boolean).join(" ");
    for (let i = 0; i + 1 < p.length; i++) {
      if (p[i] !== "khach" || inNote26(i)) continue;
      let end = -1;
      if (CLASS2.some(([a, b]) => p[i + 1] === a && p[i + 2] === b)) end = i + 3;
      else if (CLASS1.has(next26(i))) end = i + 2;
      else if (/^[A-Z]{2,}$/.test((toks[i + 1]?.orig || "").replace(/[^A-Za-z]/g, ""))
        && /^[A-Za-z]+$/.test(toks[i + 1]?.orig || "")) end = i + 2;
      if (end < 0) continue;
      if (prev26(i) === "cho") {
        for (let j = i; j < end; j++) { consumed[j] = true; bad[j] = false; }
        continue;
      }
      const labelBefore = ["gia", "von", "goc", "cong", "tien", "phi", "coc", "lai"].includes(prev26(i));
      const discountBefore = p.slice(Math.max(0, i - 4), i)
        .some((w) => ["giam", "bot", "ha", "xa", "sale", "off", "chiet", "khuyen", "uu"].includes(w));
      const classPlain = p.slice(i + 1, end).join(" ");
      const dirtyName = custPlain26 === classPlain;
      if (labelBefore || discountBefore || dirtyName
        || draft.type === "import" || draft.type === "cash") {
        for (let j = i; j < end; j++) bad[j] = true;
      }
    }
    // (2) Tu nghiep vu duoi ten nhap / bo ngu cong / duoi quy.
    const BIZ2 = [["bao", "tri"], ["bao", "hanh"], ["bao", "test"], ["chiet", "khau"],
      ["uu", "dai"], ["khuyen", "mai"], ["hau", "mai"], ["doi", "tra"], ["giam", "gia"],
      ["ha", "gia"], ["xa", "hang"], ["xa", "kho"], ["thanh", "ly"], ["tang", "kem"],
      ["mien", "phi"], ["tra", "gop"], ["mua", "gop"], ["ban", "gop"]];
    const bizAt = (i: number) => BIZ2.some(([a, b]) => p[i] === a && p[i + 1] === b)
      || ["sale", "off"].includes(p[i]);
    const bizLen = (i: number) => (BIZ2.some(([a, b]) => p[i] === a && p[i + 1] === b) ? 2 : 1);
    const nameHasBiz = (i: number) => {
      const phrase = p.slice(i, i + bizLen(i)).join(" ");
      const names = [...(draft.items ?? []), ...(draft.serviceLines ?? []),
        ...(draft.ticket?.parts ?? [])].map((x: any) => plain(String(x.name || "")));
      if (draft.existingProductId) names.push(plain(String(draft.name || "")));
      return names.some((n) => n.includes(phrase));
    };
    if (draft.type === "import") {
      let nameStart = 0;
      while (["robot", "oi", "lam", "on", "nhap", "kho", "hang", "them"].includes(p[nameStart] || "")) nameStart++;
      if (/^\d{1,3}$/.test(p[nameStart] || "")
        || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(p[nameStart] || "")) nameStart++;
      for (let i = 0; i < p.length; i++) {
        if (!bizAt(i) || inNote26(i)) continue;
        if (i <= nameStart + 1) continue;
        if (nameHasBiz(i)) continue;
        for (let j = i; j < i + bizLen(i); j++) bad[j] = true;
      }
    }
    if (draft.type === "cash") {
      const firstMoney26 = p.findIndex((w) => /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(w) || /^\d{5,}$/.test(w));
      for (let i = 0; i < p.length; i++) {
        if (!bizAt(i) || inNote26(i)) continue;
        if (firstMoney26 >= 0 && i > firstMoney26 && !nameHasBiz(i)) {
          for (let j = i; j < i + bizLen(i); j++) bad[j] = true;
        }
      }
    }
    if (draft.type === "ticket") {
      for (let i = 0; i < p.length; i++) {
        if (p[i] !== "cong" || next26(i) === "no") continue;
        for (const j of [i + 1, i + 2]) {
          if (j < p.length && bizAt(j) && !inNote26(j) && !nameHasBiz(j)) {
            for (let k = j; k < j + bizLen(j); k++) bad[k] = true;
          }
        }
      }
    }
    if (draft.type === "sale-phone" || draft.type === "sale-accessory") {
      for (let i = 0; i + 1 < p.length; i++) {
        if (![["bao", "tri"], ["hau", "mai"], ["doi", "tra"]].some(([a, b]) => p[i] === a && p[i + 1] === b)) continue;
        if (inNote26(i) || nameHasBiz(i)) continue;
        bad[i] = true; bad[i + 1] = true;
      }
    }
    // (3) Khung gop dong nghia + chong chuyen flow.
    const NUM26: Record<string, number> = { hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
    for (let i = 0; i < p.length; i++) {
      const w = p[i]; const n = next26(i);
      if (w === "toan" && n === "cham" && (draft.debt ?? 0) <= 0) { bad[i] = true; bad[i + 1] = true; }
      if (["dong", "nop"].includes(w) && n === "cham") { bad[i] = true; bad[i + 1] = true; }
      if (["tra", "chia", "gop"].includes(w) || (w === "toan" && prev26(i) === "thanh")) {
        let j = i + 1;
        if (p[j] === "lam") j++;
        const num = /^\d{1,2}$/.test(p[j] || "") ? Number(p[j]) : NUM26[p[j] || ""] ?? 0;
        if (num >= 2 && ["lan", "dot", "ky"].includes(p[j + 1] || "")) {
          for (let k = i; k <= j + 1; k++) bad[k] = true;
        }
        if (n === "theo" && ["thang", "tuan", "dot", "ky", "lan"].includes(p[i + 2] || "")) {
          bad[i] = true; bad[i + 1] = true; bad[i + 2] = true;
        }
        if (["moi", "hang"].includes(n) && ["thang", "tuan"].includes(p[i + 2] || "")) {
          bad[i] = true; bad[i + 1] = true; bad[i + 2] = true;
        }
      }
      if (w === "gop") {
        const muaBanTra = ["mua", "ban", "tra"].includes(prev26(i));
        const nhapBefore = p.slice(0, i).includes("nhap");
        if (muaBanTra || nhapBefore || draft.type === "import") bad[i] = true;
      }
    }
    // Dong tu dau cau lech flow nhap: nhap kho khong thanh thu quy,
    // tao phieu/ghi thu-chi/ban khong chuyen flow khac.
    {
      let h = 0;
      while (["robot", "oi", "lam", "on"].includes(p[h] || "")) h++;
      const headFlow: Array<[string[], string[]]> = [
        [["nhap", "kho"], ["import"]],
        [["tao", "phieu"], ["ticket"]],
        [["lap", "phieu"], ["ticket"]],
        [["ghi", "thu"], ["cash"]],
        [["ghi", "chi"], ["cash"]],
        [["ban"], ["sale-phone", "sale-accessory"]],
      ];
      for (const [seq, types] of headFlow) {
        // Nhap kho/hang + chi/thu + tien la danh muc quy dung vai.
        if (seq[0] === "nhap" && ["chi", "thu"].includes(p[h + seq.length] || "")) continue;
        if (seq.every((w, j) => p[h + j] === w) && !types.includes(draft.type)) {
          for (let j = 0; j < seq.length; j++) bad[h + j] = true;
        }
      }
    }
  }
  // --- VONG 27: tu nghiep vu duoi nhap dong nghia + khung gop
  // tra/thanh toan trong N thang + mua truoc tra sau (sua NO-GO
  // checker V26). Cau truc theo vai slot: (1) tu nghiep vu theo truong
  // nghia (bao duong/bao hiem/cham soc, tro gia/ho tro gia/gia soc/
  // qua tang, doi moi/thu cu/doi cu/len doi, mien ship/mien phi van
  // chuyen/free ship, hoan tien, lai suat...) o duoi ten nhap (sau dau
  // mon, khong phai ten catalog/dich vu cua chinh nhap), bo ngu cong
  // phieu, duoi quy sau khoan tien, quanh ban khong trich dung slot
  // giam/dich vu la residual, khong thanh ten mon ban/nuot lang khop
  // mon co san; dau mon tem bao hanh/mu bao hiem, danh muc quy bao
  // duong/bao tri may dung vai (truoc khoan tien) giu. (2) Khung gop
  // dong nghia khong co slot nhap: tra/thanh toan/gop/chia/dong/nop
  // (dan) trong (vong) N thang/tuan/nam, tra/thanh toan N thang, trong
  // N thang tran (tru bao hanh), mua/dung/nhan/lay truoc/ngay tra/
  // thanh toan sau/dan (BNPL) chan tach moi flow/ep loai/ADMIN-SALES,
  // khong nhap tra du; no hen tuan sau + SDT, dong gop/gop von quy,
  // BH thang dung slot giu.
  {
    const next27 = (i: number) => p[i + 1] || "";
    const noteAt27 = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
    const inNote27 = (i: number) => noteAt27 >= 0 && i > noteAt27;
    const BIZ27: string[][] = [
      ["bao", "hanh", "mo", "rong"], ["mo", "rong", "bao", "hanh"],
      ["mien", "phi", "van", "chuyen"], ["mien", "phi", "giao", "hang"],
      ["giao", "hang", "mien", "phi"], ["thu", "cu", "doi", "moi"],
      ["bao", "duong"], ["bao", "hiem"], ["cham", "soc"], ["ve", "sinh"],
      ["sua", "chua"], ["lap", "dat"], ["kiem", "tra"], ["gia", "han"],
      ["tro", "gia"], ["ho", "tro", "gia"], ["ho", "tro"], ["gia", "soc"],
      ["giam", "soc"], ["soc", "gia"], ["dong", "gia"], ["gia", "tot"],
      ["gia", "mem"], ["gia", "re"], ["re", "nhat"], ["qua", "tang"],
      ["tang", "qua"], ["khuyen", "mai"], ["doi", "moi"], ["thu", "cu"],
      ["doi", "cu"], ["len", "doi"], ["nang", "cap"], ["thu", "mua"],
      ["mien", "ship"], ["mien", "phi", "ship"], ["mien", "van", "chuyen"],
      ["free", "ship"], ["ship", "mien", "phi"], ["hoan", "tien"],
      ["hoan", "lai"], ["tra", "lai", "tien"], ["lai", "suat"],
      ["freeship"],
    ];
    const bizLen27 = (i: number) => {
      let best = 0;
      for (const seq of BIZ27) {
        if (seq.length > best && seq.every((w, j) => p[i + j] === w)) best = seq.length;
      }
      return best;
    };
    const nameHas27 = (i: number, len: number) => {
      const phrase = p.slice(i, i + len).join(" ");
      const names = [...(draft.items ?? []), ...(draft.serviceLines ?? []),
        ...(draft.ticket?.parts ?? [])].map((x: any) => plain(String(x.name || "")));
      if (draft.existingProductId) names.push(plain(String(draft.name || "")));
      return names.some((n) => n.includes(phrase));
    };
    const markBiz27 = (i: number, len: number) => {
      for (let j = i; j < i + len; j++) bad[j] = true;
    };
    if (draft.type === "import") {
      let nameStart = 0;
      while (["robot", "oi", "lam", "on", "nhap", "kho", "hang", "them"].includes(p[nameStart] || "")) nameStart++;
      if (/^\d{1,3}$/.test(p[nameStart] || "")
        || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(p[nameStart] || "")) nameStart++;
      for (let i = 0; i < p.length; i++) {
        const len = bizLen27(i);
        if (!len || inNote27(i) || i <= nameStart + 1 || nameHas27(i, len)) continue;
        markBiz27(i, len);
      }
    }
    if (draft.type === "cash") {
      const firstMoney27 = p.findIndex((w) => /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/.test(w) || /^\d{5,}$/.test(w));
      const verbAt27 = p.findIndex((w) => ["thu", "chi"].includes(w));
      for (let i = 0; i < p.length; i++) {
        const len = bizLen27(i);
        if (!len || inNote27(i) || nameHas27(i, len)) continue;
        if (firstMoney27 >= 0 && i > firstMoney27) markBiz27(i, len);
      }
      // Danh muc quy bao duong/bao tri dung vai: cum dung dau danh muc
      // (sau ghi thu/chi, truoc khoan tien) + vat duoc bao duong la
      // slot danh muc, giu nhu bao tri may; duoi sau tien o tren chan.
      if (firstMoney27 > 0 && verbAt27 >= 0 && verbAt27 < firstMoney27) {
        for (let i = verbAt27 + 1; i + 1 < firstMoney27; i++) {
          if (!(p[i] === "bao" && ["duong", "tri"].includes(next27(i)))) continue;
          const before = p.slice(verbAt27 + 1, i);
          if (!before.every((w) => ["tien", "phi", "mua"].includes(w))) continue;
          consumed[i] = true; consumed[i + 1] = true;
          bad[i] = false; bad[i + 1] = false;
          const OBJ27 = [["dieu", "hoa"], ["may", "tinh"], ["dien", "thoai"],
            ["thiet", "bi"], ["tu", "lanh"], ["cua", "hang"], ["may"], ["quat"], ["xe"], ["tiem"]];
          for (const seq of OBJ27) {
            if (seq.every((w, j) => p[i + 2 + j] === w)) {
              for (let j = 0; j < seq.length; j++) {
                consumed[i + 2 + j] = true; bad[i + 2 + j] = false;
              }
              break;
            }
          }
        }
      }
    }
    if (draft.type === "ticket") {
      for (let i = 0; i < p.length; i++) {
        if (p[i] !== "cong" || next27(i) === "no") continue;
        for (const j of [i + 1, i + 2]) {
          const len = j < p.length ? bizLen27(j) : 0;
          if (len && !inNote27(j) && !nameHas27(j, len)) markBiz27(j, len);
        }
      }
    }
    if (draft.type === "sale-phone" || draft.type === "sale-accessory") {
      const discount27 = Number(draft.discount ?? 0) || 0;
      for (let i = 0; i < p.length; i++) {
        const len = bizLen27(i);
        if (!len || inNote27(i) || nameHas27(i, len)) continue;
        const phrase = p.slice(i, i + len).join(" ");
        // Giam soc/gia soc/khuyen mai + khoan giam da trich dung slot
        // giam thi giu; khong khoan giam la dieu kien chua nhan dien.
        const moneyAfter = p.slice(i + len, i + len + 2)
          .some((w) => /\d/.test(w));
        if (["giam soc", "gia soc", "soc gia", "khuyen mai"].includes(phrase)
          && discount27 > 0 && moneyAfter) continue;
        // Khuyen mai/qua tang + mon kem da trich vao gio dung vai
        // khuyen mai kem mon thi giu; khuyen mai tran khong mon/khong
        // khoan giam o tren da chan.
        if (["khuyen mai", "qua tang", "tang qua"].includes(phrase)) {
          const after = p.slice(i + len).join(" ");
          const itemAfter = [...(draft.items ?? []), ...(draft.serviceLines ?? [])]
            .some((x: any) => {
              const seq = plain(String(x.name || "")).split(/[^a-z0-9]+/).filter(Boolean);
              return seq.length >= 2 && after.includes(seq.slice(0, 2).join(" "));
            });
          if (itemAfter) continue;
        }
        markBiz27(i, len);
      }
    }
    // Khung gop trong N thang + BNPL moi flow.
    const NUM27: Record<string, number> = {
      mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8,
      chin: 9, muoi: 10, muoi_hai: 12,
    };
    const numAt27 = (i: number) => (/^\d{1,2}$/.test(p[i] || "")
      ? Number(p[i]) : NUM27[p[i] || ""] ?? 0);
    const UNIT27 = ["thang", "tuan", "nam", "ngay", "ky", "dot"];
    const markSpan27 = (a: number, b: number) => {
      for (let j = a; j <= b && j < p.length; j++) bad[j] = true;
    };
    for (let i = 0; i < p.length; i++) {
      if (inNote27(i)) continue;
      // Dong tu thanh toan: tra / thanh toan / dong / nop / gop / chia.
      let verbLen = 0;
      if (["tra", "dong", "nop", "gop", "chia"].includes(p[i])) verbLen = 1;
      if (p[i] === "thanh" && next27(i) === "toan") verbLen = 2;
      if (verbLen) {
        let j = i + verbLen;
        if (["dan", "tu"].includes(p[j] || "")) j += p[j] === "tu" && p[j + 1] === "tu" ? 2 : 1;
        // (dan) trong (vong) N don-vi
        if (p[j] === "trong") {
          let k = j + 1;
          if (p[k] === "vong") k++;
          const num = numAt27(k);
          if (num >= 1 && UNIT27.includes(p[k + 1] || "")
            && !(p[k + 1] === "ngay" && num < 2)) markSpan27(i, k + 1);
        } else if (p[j] === "vong") {
          const num = numAt27(j + 1);
          if (num >= 1 && UNIT27.includes(p[j + 2] || "")) markSpan27(i, j + 2);
        } else {
          // Tra/thanh toan/gop N thang-tuan-nam tran (gop 6 thang da
          // co o vong truoc, tra 6 thang la khung gop chua co slot);
          // hen tra N thang sau + no that la han no dung vai, giu.
          const num = numAt27(j);
          const henDebt = (p[i - 1] === "hen" && (draft.debt ?? 0) > 0
            && p[j + 2] === "sau");
          if (num >= 2 && ["thang", "tuan", "nam"].includes(p[j + 1] || "")
            && !henDebt) markSpan27(i, j + 1);
        }
      }
      // Trong (vong) N thang/nam tran quanh nhap: khung keo dai chua
      // co slot, tru bao hanh/bao test trong N thang dung slot BH.
      if (p[i] === "trong" && !["hanh", "test"].includes(p[i - 1] || "")) {
        let k = i + 1;
        if (p[k] === "vong") k++;
        const num = numAt27(k);
        if (num >= 1 && ["thang", "nam"].includes(p[k + 1] || "")) {
          markSpan27(i, k + 1);
        }
      }
      // BNPL: mua/dung/nhan/lay (may/hang) truoc/ngay ... tra/thanh
      // toan sau/dan. Nhan may truoc tra du, mua truoc tra truoc con
      // no hen tuan sau khong phai khung nay.
      if (["mua", "dung", "nhan", "lay"].includes(p[i])) {
        let head = -1;
        for (let j = i + 1; j <= Math.min(p.length - 1, i + 4); j++) {
          if (["truoc", "ngay"].includes(p[j])) { head = j; break; }
          if (!["may", "hang", "san", "pham", "dien", "thoai"].includes(p[j])) break;
        }
        if (head > 0) {
          for (let j = head + 1; j <= Math.min(p.length - 1, head + 4); j++) {
            const payLen = p[j] === "tra" ? 1
              : p[j] === "thanh" && p[j + 1] === "toan" ? 2 : 0;
            if (payLen && ["sau", "dan"].includes(p[j + payLen] || "")) {
              markSpan27(i, j + payLen);
              break;
            }
            if (!["tien", "may", "hang"].includes(p[j])) break;
          }
        }
      }
      if ((p[i] === "buy" && p[i + 1] === "now") || p[i] === "bnpl") {
        markSpan27(i, p[i] === "bnpl" ? i : Math.min(p.length - 1, i + 3));
      }
      // Moi/hang thang-tuan + dong tu thanh toan (tra hang thang da
      // chan o vong 26 theo chieu nguoc).
      if (["moi", "hang"].includes(p[i]) && ["thang", "tuan"].includes(next27(i))
        && (["tra", "dong", "nop", "gop"].includes(p[i + 2] || "")
          || (p[i + 2] === "thanh" && p[i + 3] === "toan"))) {
        markSpan27(i, i + 2);
      }
    }
  }
  // --- VONG 28: GRAMMAR SLOT CHAT (sua NO-GO checker V27). Cum bo
  // ngu ngoai slot trich la residual, khong synonym le: (1) dau bo
  // ngu nghiep vu (giam/xa/deal/ship/giao/doi/nang/tang/kem/mien/
  // bao hanh/dich vu/hoan/phi/vay...) + bo ngu tu do phia sau chi
  // qua khi trich dung vai vao nhap (khoan giam khop discount, mon
  // kem trong gio, BH co thoi han, dich vu trong serviceLine/loi
  // phieu, danh muc quy truoc khoan tien, dau mon tem/mu/bo/may);
  // con lai la residual moi flow/ep loai/ADMIN-SALES/co-khong dau,
  // khong thanh ten mon ban/nuot lang khop mon co san/trich cong
  // thanh discount. Ghi chi tien ship/phi van chuyen dung vai danh
  // muc quy giu nhu bao duong/ve sinh may. (2) Nhan tien (von/gia/
  // goc/tien/cong/coc) + bo ngu ngoai grammar cua nhan do truoc
  // khoan tien la residual. (3) Khung gop/no = dong tu tra/dong/
  // nop/gop/chia/thanh toan + bo ngu thoi gian/dinh ky/hoan (trong
  // nua nam, theo ngay, N tuan mot lan, thang nao cung, tra sau,
  // khong can tra truoc, ghi so no/treo no...) khong co slot nhap
  // thi chan tach; chi qua khi no that + hen + khach/SDT da trich
  // vao nhap ban may, tra du mau thuan thi chan.
  {
    const prev28 = (i: number) => p[i - 1] || "";
    const next28 = (i: number) => p[i + 1] || "";
    const noteAt28 = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
    const inNote28 = (i: number) => noteAt28 >= 0 && i > noteAt28;
    const moneyRe28 = /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/;
    const firstMoney28 = p.findIndex((w) => moneyRe28.test(w) || /^\d{5,}$/.test(w));
    const discount28 = Number(draft.discount ?? draft.ticket?.discount ?? 0) || 0;
    const debt28 = Number(draft.debt ?? 0) || 0;
    const total28 = Number(draft.total ?? 0) || 0;
    const paidFull28 = (draft.type === "sale-phone" || draft.type === "sale-accessory")
      && debt28 <= 0 && total28 > 0 && (Number(draft.paid ?? 0) || 0) >= total28;
    const hasCust28 = Boolean(draft.customerName ?? draft.ticket?.customerName)
      || Boolean(draft.customerPhone ?? draft.ticket?.customerPhone);
    const henDebt28 = draft.type === "sale-phone" && debt28 > 0 && hasCust28
      && p.includes("hen") && !paidFull28;
    const mark28 = (a: number, b: number) => {
      for (let j = a; j <= b && j < p.length; j++) if (j >= 0) bad[j] = true;
    };
    const itemNames28 = [...(draft.items ?? []), ...(draft.serviceLines ?? []),
      ...(draft.ticket?.parts ?? [])].map((x: any) => plain(String(x.name || "")));
    for (const a of draft.ticket?.accessories ?? []) itemNames28.push(plain(String(a || "")));
    if (draft.existingProductId) itemNames28.push(plain(String(draft.name || "")));
    const nameHas28 = (i: number, len: number) => {
      const ph = p.slice(i, i + len).join(" ");
      return itemNames28.some((n) => n.includes(ph));
    };
    const fault28 = `${plain(String(draft.ticket?.fault || ""))} ${plain(String(draft.ticket?.condition || ""))}`;
    const cashVerb28 = p.findIndex((w) => ["thu", "chi"].includes(w));
    const cashCatStart28 = draft.type === "cash" ? (cashVerb28 >= 0 ? cashVerb28 + 1 : 0) : -1;
    // Danh muc quy dung vai: dau danh muc (sau ghi thu/chi, tien/phi/
    // mua + danh muc) truoc khoan tien la slot danh muc, ke ca tien
    // ship/phi van chuyen/giao hang/ve sinh/bao duong; xoa bad oan
    // tu nhan tien (tien + ship) cho dung vai nay.
    const CASH_CAT28: string[][] = [
      ["tien", "ship"], ["phi", "ship"], ["ship"], ["tien", "van", "chuyen"],
      ["phi", "van", "chuyen"], ["van", "chuyen"], ["giao", "hang"],
      ["cuoc", "van", "chuyen"], ["cuoc", "giao", "hang"], ["cuoc", "gui", "hang"],
      ["cuoc", "chuyen", "hang"], ["cuoc", "van", "tai"], ["cuoc", "mang", "hang"],
      ["cuoc", "ship"], ["tien", "cuoc"], ["phi", "cuoc"], ["ve", "sinh"],
      ["bao", "duong"], ["bao", "tri"], ["lap", "dat"], ["kiem", "tra"],
      ["cai", "dat"], ["chan", "doan"], ["tan", "trang"], ["sua", "chua"],
      ["bao", "hanh"], ["bao", "hiem"], ["hoan", "tien"], ["cham", "soc"],
      ["chuyen", "du", "lieu"], ["cong", "no"], ["so", "no"], ["vay"], ["le", "phi"],
    ];
    const cashCatAt28 = new Set<number>();
    if (draft.type === "cash" && firstMoney28 > 0) {
      const catFrom28 = cashVerb28 >= 0 ? cashVerb28 + 1 : 0;
      for (const seq of CASH_CAT28) {
        for (let i = catFrom28; i + seq.length <= firstMoney28; i++) {
          if (!seq.every((w, j) => p[i + j] === w)) continue;
          const before = p.slice(catFrom28, i);
          if (!before.every((w) => ["tien", "phi", "mua"].includes(w))) continue;
          for (let j = i; j < i + seq.length; j++) {
            consumed[j] = true; bad[j] = false; cashCatAt28.add(j);
          }
          // Vat duoc phuc vu sau danh muc (bao duong may/tan trang
          // tiem/ve sinh dieu hoa) la slot danh muc.
          const OBJ28 = [["dieu", "hoa"], ["may", "tinh"], ["dien", "thoai"],
            ["thiet", "bi"], ["tu", "lanh"], ["cua", "hang"], ["may"],
            ["quat"], ["xe"], ["tiem"], ["camera"]];
          for (const obj of OBJ28) {
            if (obj.every((w, j) => p[i + seq.length + j] === w)) {
              for (let j = 0; j < obj.length; j++) {
                consumed[i + seq.length + j] = true;
                bad[i + seq.length + j] = false;
                cashCatAt28.add(i + seq.length + j);
              }
              break;
            }
          }
        }
      }
    }
    const isCashCat28 = (i: number) => draft.type === "cash" && firstMoney28 > 0
      && i < firstMoney28 && cashCatAt28.has(i);
    // Vi tri dau mon nhap + cong phieu de xet vai slot.
    let importStart28 = 0;
    while (["robot", "oi", "lam", "on", "nhap", "kho", "hang", "them"].includes(p[importStart28] || "")) importStart28++;
    if (/^\d{1,3}$/.test(p[importStart28] || "")
      || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(p[importStart28] || "")) importStart28++;
    const congAt28 = p.findIndex((w, i) => w === "cong" && next28(i) !== "no");
    const amountAfter28 = (i: number, len: number) => {
      // Khoan giam trich dung slot: tien/%/phan so/so chu trong cua
      // so bo ngu, truoc nhan slot khac (von/gia ban/cong/tra du).
      for (let j = i + len; j < Math.min(p.length, i + len + 7); j++) {
        const w = p[j];
        if (moneyRe28.test(w) || /^\d{1,3}([.,]\d{3})+$/.test(w) || /^\d{5,}$/.test(w) || /^\d+([.,]\d+)?%$/.test(w) || /^\d+\/\d+$/.test(w)) {
          const v = parseMoneyToken(w);
          if (/%$/.test(w) || w.includes("/")) return discount28 > 0;
          // Thanh phan giam cong dung tong (giam 10% giam them 100k):
          // khoan tien <= tong giam da trich la thanh phan slot giam.
          return discount28 > 0 && v != null && v <= discount28 + 1;
        }
        if (["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(w)
          && p.slice(j, j + 5).some((x) => ["nghin", "ngan", "trieu", "tram"].includes(x))) {
          return discount28 > 0;
        }
        // Phan tram/phan so chu: 10 phan tram, mot phan muoi, hai
        // phan nam, nua gia/tien la khoan giam trich dung slot.
        if ((/^\d+([.,]\d+)?$/.test(w)
          || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(w))
          && p[j + 1] === "phan"
          && ["tram", "muoi", "tu", "nam", "ba", "bon", "sau", "bay", "tam", "chin"].includes(p[j + 2] || "")) {
          return discount28 > 0;
        }
        if (w === "nua" && ["gia", "tien"].includes(p[j + 1] || "")) return discount28 > 0;
        if (/^\d+[.,]\d+$/.test(w) && ["gia", "tien"].includes(p[j + 1] || "")) return discount28 > 0;
        if (["von", "goc", "cong", "coc"].includes(w)) {
          // Giam thu hoi von + khoan giam: von la bo ngu giam, khong
          // phai nhan von; nhan von that dung sau dau giam thi chan.
          if (w === "von" && p[j - 1] === "hoi") continue;
          return false;
        }
        if (w === "gia" && ["ban", "khach", "goc", "von", "nhap"].includes(next28(j))) return false;
        if (w === "tra" && ["du", "het"].includes(next28(j))) return false;
      }
      return false;
    };
    const itemAfter28 = (i: number, len: number) => {
      const afterToks = p.slice(i + len, i + len + 8);
      const after = afterToks.join(" ");
      return itemNames28.some((n) => {
        const seq = n.split(/[^a-z0-9]+/).filter(Boolean);
        if (seq.length >= 2 && after.includes(seq.slice(0, 2).join(" "))) return true;
        // Kem/tang + [SL] + dau mon tran (kem 2 op/de/kep): dau mon
        // trong gio la slot mon kem, khong can ghi du ten catalog.
        return seq.slice(0, 2).some((w) => w.length >= 2 && afterToks.includes(w));
      });
    };
    const durationAfter28 = (i: number, len: number) => {
      const tail = p.slice(i + len, i + len + 5);
      if (tail.some((w) => ["tron", "vinh", "suot"].includes(w))) return true;
      return tail.some((w, j) => (/^\d{1,2}$/.test(w)
        || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(w))
        && ["thang", "nam", "ngay", "tuan"].includes(tail[j + 1] || ""));
    };
    type BizKind28 = "discount" | "promo" | "gift" | "delivery" | "exchange"
      | "refund" | "service" | "warranty" | "warrantyMod" | "free" | "fee" | "installment";
    const BIZ28: Array<[string[], BizKind28]> = [
      [["mua", "mot", "tang", "mot"], "gift"], [["mua", "1", "tang", "1"], "gift"],
      [["goi", "bao", "hanh"], "warrantyMod"], [["keo", "dai", "bao", "hanh"], "warrantyMod"],
      [["gia", "han", "bao", "hanh"], "warrantyMod"], [["mo", "rong", "bao", "hanh"], "warrantyMod"],
      [["chuyen", "du", "lieu"], "service"], [["khong", "tinh"], "free"],
      [["khong", "thu"], "free"], [["giao", "hang"], "delivery"],
      [["van", "chuyen"], "delivery"], [["free", "ship"], "delivery"],
      [["doi", "tra"], "exchange"], [["doi", "moi"], "exchange"],
      [["doi", "may"], "exchange"], [["doi", "cu"], "exchange"],
      [["thu", "cu"], "exchange"], [["thu", "may", "cu"], "exchange"],
      [["mua", "lai"], "exchange"], [["len", "doi"], "exchange"],
      [["nang", "doi"], "exchange"], [["nang", "cap"], "exchange"],
      [["hoan", "tien"], "refund"], [["hoan", "lai"], "refund"],
      [["tra", "lai", "tien"], "refund"], [["bao", "duong"], "service"],
      [["bao", "tri"], "service"], [["ve", "sinh"], "service"],
      [["lap", "dat"], "service"], [["cai", "dat"], "service"],
      [["kiem", "tra"], "service"], [["chan", "doan"], "service"],
      [["tan", "trang"], "service"], [["cham", "soc"], "service"],
      [["sua", "chua"], "service"], [["sao", "luu"], "service"],
      [["khoi", "phuc"], "service"], [["bao", "hiem"], "service"],
      [["bao", "hanh"], "warranty"], [["bao", "test"], "warranty"],
      [["keo", "dai"], "warrantyMod"], [["gia", "han"], "warrantyMod"],
      [["khuyen", "mai"], "promo"], [["uu", "dai"], "promo"],
      [["chiet", "khau"], "promo"], [["tro", "gia"], "promo"],
      [["ho", "tro"], "promo"], [["qua", "tang"], "gift"],
      [["tang", "qua"], "gift"], [["tang", "kem"], "gift"],
      [["kem", "qua"], "gift"], [["mien", "phi"], "free"],
      [["tra", "gop"], "installment"], [["mua", "gop"], "installment"],
      [["ban", "gop"], "installment"], [["ho", "so", "gop"], "installment"],
      [["ho", "so", "vay"], "installment"], [["ha", "gia"], "discount"],
      [["xa", "kho"], "discount"], [["xa", "hang"], "discount"],
      [["thanh", "ly"], "discount"], [["don", "kho"], "discount"],
      [["cat", "lo"], "discount"], [["ban", "lo"], "discount"],
      [["ban", "von"], "discount"], [["ban", "re"], "discount"],
      [["ship"], "delivery"], [["freeship"], "delivery"],
      [["refund"], "refund"], [["deal"], "promo"], [["sale"], "promo"],
      [["flash"], "promo"], [["combo"], "promo"], [["voucher"], "promo"],
      [["coupon"], "promo"], [["off"], "promo"], [["tang"], "gift"],
      [["kem"], "gift"], [["mien"], "free"], [["free"], "free"],
      [["giam"], "discount"], [["bot"], "discount"], [["phi"], "fee"],
      [["vay"], "installment"],
    ];
    const HEAD_NOUN28 = new Set(["tem", "mu", "phieu", "the", "giay", "nhan",
      "bo", "may", "dung", "cu", "thiet", "bi", "khan", "nuoc", "chat"]);
    const LABOR_OK28 = new Set(["lap dat", "ve sinh", "bao tri", "sua chua"]);
    for (let i = 0; i < p.length; i++) {
      if (inNote28(i)) continue;
      // Dau bo ngu dai nhat tai i.
      let best: [string[], BizKind28] | null = null;
      for (const entry of BIZ28) {
        const [seq] = entry;
        if (seq.length > (best?.[0].length ?? 0)
          && seq.every((w, j) => p[i + j] === w)) best = entry;
      }
      // Giao + bo ngu giao hang (tan noi/nhanh/hoa toc/tai nha...).
      if (!best && p[i] === "giao"
        && ["tan", "nhanh", "hoa", "tai", "ngay", "luon"].includes(next28(i))) {
        best = [["giao"], "delivery"];
      }
      if (!best) continue;
      const [seq, kind] = best;
      const len = seq.length;
      const phrase = seq.join(" ");
      if (nameHas28(i, len)) continue;
      if (isCashCat28(i)) continue;
      // Dau mon ghep: tem/mu/bo/may/khan + dich vu/BH o dau ten nhap
      // hoac danh muc quy la ten mon, khong phai bo ngu duoi.
      if ((kind === "service" || kind === "warranty")
        && HEAD_NOUN28.has(prev28(i))
        && (draft.type !== "import" || i <= importStart28 + 2)
        && (draft.type !== "cash" || i < firstMoney28)) continue;
      if (draft.type === "cash") {
        // Quy: dau danh muc truoc tien giu (tren), bo ngu sau khoan
        // tien hoac sau danh muc khac la residual. Thanh ly/xa hang
        // sau thu khac la danh muc thu thanh ly dung vai.
        if (firstMoney28 >= 0 && i > firstMoney28) { mark28(i, i + len - 1); continue; }
        if (cashCatStart28 >= 0 && i > cashCatStart28
          && !["tien", "phi", "mua", "khac"].includes(prev28(i))) {
          mark28(i, i + len - 1); continue;
        }
        continue;
      }
      if (kind === "discount" || kind === "promo") {
        // Slot giam: chi ban/phieu, khoan giam khop discount, khong
        // nam trong bo ngu nhan von/gia/cong (cong giam sau 120k).
        const labelBefore = ["von", "goc", "cong", "coc", "tien"].includes(prev28(i))
          || (prev28(i) === "gia" && kind === "discount"
            && !["ha", "giam", "bot", "xa"].includes(p[i - 2] || ""));
        const laborBefore28 = draft.type === "ticket" && congAt28 >= 0 && i > congAt28
          && p.slice(congAt28 + 1, i).some((w) => moneyRe28.test(w)
            && Math.abs((parseMoneyToken(w) ?? -1) - (draft.ticket?.laborFee ?? -2)) <= 1);
        const slotOk = !labelBefore
          && ((draft.type === "sale-phone" || draft.type === "sale-accessory")
            || (draft.type === "ticket" && (congAt28 < 0 || i < congAt28 || laborBefore28)));
        if (slotOk && (amountAfter28(i, len) || itemAfter28(i, len))) continue;
        mark28(i, i + len - 1); continue;
      }
      if (kind === "gift") {
        if (draft.type === "sale-phone" || draft.type === "sale-accessory"
          || draft.type === "ticket") {
          if (itemAfter28(i, len)) continue;
          // Kem tien cong/tien mat la connector; kem/tang + dau mon
          // cu the (kem 2 balo/op lung) parser canh bao mon kem
          // khong thay, nhap chinh giu nhu cu. Kem qua/voucher/combo
          // khong co mon trong gio moi la y tang chua trich.
          let k = i + len;
          if (["lien", "san", "theo"].includes(p[k] || "")) k++;
          if (/^\d{1,3}$/.test(p[k] || "")
            || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(p[k] || "")) k++;
          const ITEM_HEAD28 = new Set(["op", "bao", "cu", "day", "cap", "tai",
            "sim", "kinh", "man", "pin", "balo", "tui", "vi", "de", "den",
            "loa", "chuot", "phim", "quat", "mu", "gang", "binh", "ly",
            "hop", "kep", "gay", "but", "dong", "thuoc", "so", "khan",
            "tem", "the", "usb", "adapter", "moc", "khay", "gio", "ke",
            "thung", "tay", "vong", "chan", "gia", "tien"]);
          if (ITEM_HEAD28.has(p[k] || "")) continue;
        }
        mark28(i, i + len - 1); continue;
      }
      if (kind === "warranty") {
        if (draft.type === "sale-phone" || draft.type === "sale-accessory"
          || draft.type === "ticket") {
          const tail = p.slice(i + len, i + len + 4);
          const modClaim = tail.some((w) => ["vang", "goi", "dai", "chinh", "mo", "rong", "keo", "gia"].includes(w)
            && !(w === "gia" && tail.includes("han") && durationAfter28(i, len)));
          if (!modClaim || durationAfter28(i, len)) continue;
        }
        mark28(i, i + len - 1); continue;
      }
      if (kind === "warrantyMod") {
        if ((draft.type === "sale-phone" || draft.type === "ticket")
          && durationAfter28(i, len)) continue;
        mark28(i, i + len - 1); continue;
      }
      if (kind === "service") {
        if (draft.type === "ticket") {
          if (fault28.includes(phrase)) continue;
          // Dich vu la loi phieu chinh (truoc cong) giu; sau cong chi
          // bo ngu cong dung grammar (lap dat/ve sinh/bao tri/sua chua).
          if (congAt28 < 0 || i < congAt28) continue;
          if (LABOR_OK28.has(phrase) && i === congAt28 + 1) continue;
          mark28(i, i + len - 1); continue;
        }
        if (draft.type === "import" && i <= importStart28 + 1
          && HEAD_NOUN28.has(prev28(i))) continue;
        mark28(i, i + len - 1); continue;
      }
      if (kind === "free") {
        const noPrepaidOk = phrase.startsWith("khong")
          && ["tien", "coc"].includes(p[i + len] || "") && paidFull28;
        const freeOk = noPrepaidOk || total28 === 0
          || (draft.type === "ticket" && (Number(draft.ticket?.laborFee ?? -1) === 0)
            && ["cong", "phi"].includes(next28(i) === "phi" ? p[i + len] || "" : next28(i)));
        if (freeOk) continue;
        mark28(i, i + len - 1); continue;
      }
      if (kind === "fee") {
        // Phi mua/chi phi bo ra + khoan tien khop von nhap la nhan
        // von dung vai; phi dich vu khop dong dich vu/cong phieu.
        let feeAmt: number | null = null;
        for (let j = i + len; j < Math.min(p.length, i + len + 4); j++) {
          if (moneyRe28.test(p[j])) { feeAmt = parseMoneyToken(p[j]); break; }
          if (!["mua", "lay", "hang", "bo", "ra", "nhap", "van", "chuyen", "ship", "thanh", "vao", "kho", "tran"].includes(p[j])) break;
        }
        const feeOk = feeAmt != null && ((draft.serviceLines ?? [])
          .some((sl: any) => Math.abs(sl.price - feeAmt) <= 1)
          || (draft.type === "ticket" && Math.abs((draft.ticket?.laborFee ?? -1) - feeAmt) <= 1)
          || (draft.type === "import" && draft.cost != null
            && Math.abs(draft.cost - feeAmt) <= 1
            && (prev28(i) === "chi"
              || ["mua", "lay", "bo", "nhap", "thanh"].includes(next28(i)))));
        if (feeOk) continue;
        mark28(i, i + len - 1); continue;
      }
      // delivery/exchange/refund/installment: khong co slot nhap
      // (tru ten mon/dich vu da trich o tren, danh muc quy o tren).
      mark28(i, i + len - 1);
    }
    // Nhan tien + bo ngu ngoai grammar cua nhan truoc khoan tien.
    {
      const LABEL_MOD28: Record<string, Set<string>> = {
        von: new Set("lieng bo ra lay vao goc nhap mua hang hoa may mon dien thoai thanh si".split(" ")),
        gia: new Set("ban khach goc von nhap mua si le thanh lay ve vao mem tot cao thap that chuan khoang tam re dat uu dai khuyen mai may mon hang dien thoai".split(" ")),
        goc: new Set("ban khach von nhap mua si le thanh may mon".split(" ")),
        tien: new Set("dien thoai nuoc nha hang cong mat cho khach dua tra thu chi no coc sua may phieu don thue bang internet rac xang phi von lieng lay truoc mua goc bo ra vao".split(" ")),
        cong: new Set("sua thay may man pin lap dat bao tri ve sinh ep kinh dien thoai".split(" ")),
        coc: new Set("truoc tien may hang".split(" ")),
      };
      for (let i = 0; i < p.length; i++) {
        const mod = LABEL_MOD28[p[i]];
        if (!mod || inNote28(i)) continue;
        if (p[i] === "gia" && ["giam", "bot", "ha", "xa", "sale"].includes(prev28(i))) continue;
        let moneyAt = -1;
        for (let j = i + 1; j < Math.min(p.length, i + 6); j++) {
          if (moneyRe28.test(p[j]) || /^\d{5,}$/.test(p[j])) { moneyAt = j; break; }
          if (["ban", "nhap", "tao", "ghi", "thay", "thu", "chi"].includes(p[j])) break;
        }
        if (moneyAt <= i + 1) continue;
        for (let j = i + 1; j < moneyAt; j++) {
          if (mod.has(p[j]) || (consumed[j] && draftRoleToks.has(p[j]))) continue;
          if (p[i] === "tien" && draft.type === "cash" && isCashCat28(j)) continue;
          if (p[i] === "tien" && draft.type === "cash"
            && Math.abs((parseMoneyToken(p[moneyAt]) ?? -1) - (draft.amount ?? -2)) <= 1
            && !["giam", "bot", "ha", "xa", "sale", "deal", "gop", "theo"].includes(p[j])) continue;
          bad[j] = true;
        }
      }
    }
    // Khung gop/no dong nghia theo grammar dong tu tra + bo ngu.
    {
      const UNIT28 = new Set(["ngay", "tuan", "thang", "quy", "nam", "ky", "dot"]);
      const NUM28: Record<string, number> = {
        mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8,
        chin: 9, muoi: 10,
      };
      const num28 = (i: number) => (/^\d{1,2}$/.test(p[i] || "")
        ? Number(p[i]) : NUM28[p[i] || ""] ?? 0);
      // Thoi luong tai i: N don-vi [ruoi] / nua don-vi / vai-may don-vi.
      // Tra ve chi so sau thoi luong, -1 neu khong phai.
      const durationAt28 = (i: number): number => {
        if (p[i] === "nua" && UNIT28.has(next28(i))) return i + 2;
        if (["vai", "may"].includes(p[i] || "") && UNIT28.has(next28(i))) return i + 2;
        const n = num28(i);
        if (n >= 1 && UNIT28.has(next28(i))) {
          return p[i + 2] === "ruoi" ? i + 3 : i + 2;
        }
        return -1;
      };
      const pvLen28 = (i: number) => {
        if (p[i] === "thanh" && next28(i) === "toan") return 2;
        if (["tra", "dong", "nop", "gop", "chia", "dua"].includes(p[i])) return 1;
        return 0;
      };
      for (let i = 0; i < p.length; i++) {
        if (inNote28(i)) continue;
        const pv = pvLen28(i);
        if (pv) {
          const j = i + pv;
          // Dong gop/gop von quy dung vai, tra may/tra du/tra truoc
          // + tien la slot da trich, khong phai khung gop.
          const cashGop = draft.type === "cash"
            && ((p[i] === "dong" && next28(i) === "gop")
              || (p[i] === "gop" && next28(i) === "von"));
          if (!cashGop) {
            if (["dan", "cham", "linh"].includes(p[j] || "")) mark28(i, j);
            if (p[j] === "theo" && UNIT28.has(p[j + 1] || "")) mark28(i, j + 1);
            if (p[j] === "theo" && ["ky", "dot", "lan"].includes(p[j + 1] || "")) mark28(i, j + 1);
            if (["trong", "vong"].includes(p[j] || "")) {
              let k = j + 1;
              if (p[k] === "vong") k++;
              const end = durationAt28(k);
              if (end > 0 && !(p[end - 1] === "ngay" && num28(k) < 2)) mark28(i, end - 1);
              else if (UNIT28.has(p[k] || "") && p[k] !== "ngay") mark28(i, k);
            }
            const durEnd = durationAt28(j);
            if (durEnd > 0 && ["thang", "tuan", "quy", "nam", "ky", "dot"].includes(p[durEnd - 1] === "ruoi" ? p[durEnd - 2] : p[durEnd - 1])) {
              const henOk = henDebt28 && prev28(i) === "hen" && p[durEnd] === "sau";
              if (!henOk) mark28(i, durEnd - 1);
            }
            if (p[j] === "sau") {
              const debtSlot28 = draft.type === "sale-phone" && debt28 > 0
                && hasCust28 && !paidFull28;
              const svcLabel28 = draft.type === "sale-accessory"
                && prev28(i) === "khach"
                && moneyRe28.test(p[j + 1] || "")
                && Math.abs((parseMoneyToken(p[j + 1]) ?? -1) - total28) <= 1;
              const henOk = debtSlot28 || svcLabel28
                || (draft.type === "ticket" && prev28(i) === "khach");
              if (!henOk) {
                const end = durationAt28(j + 1);
                mark28(i, end > 0 ? end - 1 : j);
              }
            }
            if (["nho", "tach"].includes(p[j] || "")
              || (p[i] === "chia" && ["ky", "dot", "gop", "nho"].includes(p[j] || ""))
              || (pv === 2 && ["linh", "nho", "tach"].includes(p[j] || ""))) mark28(i, j);
            if (p[j] === "truoc" && /^0+(dong|d|k)?$/.test(p[j + 1] || "")) mark28(i, j + 1);
          }
        }
        // Bo ngu dinh ky/hoan dung truoc dong tu tra.
        const durEnd = durationAt28(i);
        // V40: "may nam" raw may (phone) + nam (mushroom) plain trung
        // "may nam" (how many years): khong phai thoi luong + tra.
        const moldDur28 = toks[i]?.raw === "máy" || toks[durEnd - 1]?.raw === "nấm";
        const bhDur28 = moldDur28 || ["hanh", "test", "bh"].includes(prev28(i))
          || (prev28(i) === "bao" && ["hanh", "test"].includes(p[i] || ""));
        if (durEnd > 0 && !bhDur28) {
          if (pvLen28(durEnd) > 0) mark28(i, durEnd);
          if (["nua", "sau"].includes(p[durEnd] || "") && pvLen28(durEnd + 1) > 0) {
            if (!(henDebt28 && prev28(i) === "hen")) mark28(i, durEnd + 1);
          }
          if (p[durEnd] === "mot" && p[durEnd + 1] === "lan") mark28(i, durEnd + 1);
        }
        if (UNIT28.has(p[i]) && p[i] !== "ngay") {
          if (next28(i) === "sau" && pvLen28(i + 2) > 0) {
            if (!(henDebt28 && prev28(i) === "hen")) mark28(i, i + 2);
          }
          if (next28(i) === "nao" && p[i + 2] === "cung" && pvLen28(i + 3) > 0) {
            mark28(i, i + 3);
          }
        }
        if (["moi", "hang", "tung"].includes(p[i])) {
          let k = i + 1;
          const end = durationAt28(k);
          if (end > 0) k = end;
          else if (UNIT28.has(p[k] || "")) k++;
          else k = -1;
          if (k > 0 && pvLen28(k) > 0) mark28(i, k);
        }
        if (p[i] === "theo" && UNIT28.has(next28(i))
          && p.slice(Math.max(0, i - 4), i).some((w) => ["tra", "dong", "nop", "gop", "chia", "toan"].includes(w))) {
          mark28(i, i + 1);
        }
        // Phu dinh tra truoc/dat coc: khung khong tra truoc khong co
        // slot khi tra du; no that + hen + khach moi la slot no.
        if (["khong", "chua"].includes(p[i])) {
          let k = i + 1;
          if (["can", "phai"].includes(p[k] || "")) k++;
          const negFrame = (p[k] === "tra" && p[k + 1] === "truoc")
            || (p[k] === "dat" && p[k + 1] === "coc") || p[k] === "coc";
          const debtSlotNeg28 = draft.type === "sale-phone" && debt28 > 0
            && hasCust28 && !paidFull28;
          if (negFrame && !debtSlotNeg28) mark28(i, k + 1);
        }
        // So no: ghi so/ky so/treo no/ghi no/de no/cho no/so no.
        const DEBT_BOOK28: string[][] = [
          ["ghi", "so", "no"], ["ghi", "vao", "so"], ["ghi", "so"],
          ["ky", "so"], ["treo", "no"], ["treo", "so"], ["ghi", "no"],
          ["de", "no"], ["cho", "no"], ["no", "lai"], ["so", "no"],
          ["ky", "no"], ["cong", "no"],
        ];
        for (const seq of DEBT_BOOK28) {
          if (!seq.every((w, j) => p[i + j] === w)) continue;
          if (isCashCat28(i)) continue;
          const debtSlotOk = draft.type === "sale-phone" && debt28 > 0
            && hasCust28 && !paidFull28;
          if (!debtSlotOk) mark28(i, i + seq.length - 1);
        }
        if (p[i] === "chia" && ["nho", "tach"].includes(next28(i))) mark28(i, i + 1);
        if (p[i] === "tach" && ["khoan", "thanh"].includes(next28(i))) mark28(i, i + 1);
        if (p[i] === "thanh" && next28(i) === "toan"
          && ["linh", "nho", "tach"].includes(p[i + 2] || "")) mark28(i, i + 2);
      }
    }
  }
  // --- VONG 29: BO NGU DUOI HO MOI + GIA DAY/MUA HAI TINH MOT +
  // KHUNG GIAY NO/GHI TEN VAO SO/CAM KET/CUOI THANG/QUA NGAN HANG
  // (sua NO-GO checker V28). Grammar slot chat theo TRUONG NGHIA va
  // VAI SLOT, khong synonym le: (1) khung gia/khuyen mai/tang qua/
  // tich diem-hoan xu/giao hang tan nha-noi-tay/BH cap bac/dich vu
  // free/english promo chi qua khi trich dung vai vao nhap (khoan
  // giam khop discount, mon kem trong gio, BH co thoi han, dich vu
  // 0d trong serviceLine/cong phieu, danh muc quy truoc khoan tien
  // ke ca cuoc van chuyen/giao hang, ten mon catalog/loi phieu);
  // con lai residual moi flow/ep loai/ADMIN-SALES/co-khong dau,
  // khong thanh ten mon ban/nuot lang. (2) Ten mon nhap chi nhan
  // dau mon + thuoc tinh mon (chat lieu/mau/kieu/spec/brand viet
  // hoa/model/catalog), token ngoai grammar thuoc tinh la residual.
  // (3) Khung no dong nghia giay no/ghi ten vao so/cam ket-hua tra/
  // moc thoi gian + dong tu tra/qua ngan hang-tai chinh khong co
  // slot no that + khach/SDT thi chan tach, khong nhap tra du;
  // chuyen khoan/thanh toan qua ngan hang dung vai phuong thuc giu.
  {
    const prev29 = (i: number) => p[i - 1] || "";
    const next29 = (i: number) => p[i + 1] || "";
    const noteAt29 = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
    const inNote29 = (i: number) => noteAt29 >= 0 && i > noteAt29;
    const moneyRe29 = /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/;
    const firstMoney29 = p.findIndex((w) => moneyRe29.test(w) || /^\d{5,}$/.test(w));
    const discount29 = Number(draft.discount ?? draft.ticket?.discount ?? 0) || 0;
    const debt29 = Number(draft.debt ?? 0) || 0;
    const total29 = Number(draft.total ?? 0) || 0;
    const paidFull29 = (draft.type === "sale-phone" || draft.type === "sale-accessory")
      && debt29 <= 0 && total29 > 0 && (Number(draft.paid ?? 0) || 0) >= total29;
    const hasCust29 = Boolean(draft.customerName ?? draft.ticket?.customerName)
      || Boolean(draft.customerPhone ?? draft.ticket?.customerPhone);
    const debtSlot29 = draft.type === "sale-phone" && debt29 > 0 && hasCust29 && !paidFull29;
    const mark29 = (a: number, b: number) => {
      for (let j = a; j <= b && j < p.length; j++) if (j >= 0) bad[j] = true;
    };
    const itemNames29 = [...(draft.items ?? []), ...(draft.serviceLines ?? []),
      ...(draft.ticket?.parts ?? [])].map((x: any) => plain(String(x.name || "")));
    for (const a of draft.ticket?.accessories ?? []) itemNames29.push(plain(String(a || "")));
    if (draft.existingProductId) itemNames29.push(plain(String(draft.name || "")));
    const nameHas29 = (i: number, len: number) => {
      const ph = p.slice(i, i + len).join(" ");
      return itemNames29.some((n) => n.includes(ph));
    };
    const fault29 = `${plain(String(draft.ticket?.fault || ""))} ${plain(String(draft.ticket?.condition || ""))}`;
    const cashVerb29 = p.findIndex((w) => ["thu", "chi"].includes(w));
    const CASH_CAT29: string[][] = [
      ["cuoc", "van", "chuyen"], ["cuoc", "giao", "hang"], ["cuoc", "gui", "hang"],
      ["cuoc", "chuyen", "hang"], ["cuoc", "van", "tai"], ["cuoc", "mang", "hang"],
      ["cuoc", "ship"], ["tien", "ship"], ["phi", "ship"], ["ship"],
      ["tien", "van", "chuyen"], ["phi", "van", "chuyen"], ["van", "chuyen"],
      ["giao", "hang"], ["tien", "cuoc"], ["phi", "cuoc"], ["ve", "sinh"],
      ["bao", "duong"], ["bao", "tri"], ["lap", "dat"], ["kiem", "tra"],
      ["cai", "dat"], ["chan", "doan"], ["tan", "trang"], ["sua", "chua"],
      ["bao", "hanh"], ["bao", "hiem"], ["hoan", "tien"], ["cham", "soc"],
      ["chuyen", "du", "lieu"], ["cong", "no"], ["so", "no"], ["vay"], ["le", "phi"],
      ["qua", "tang"],
    ];
    const cashCatAt29 = new Set<number>();
    if (draft.type === "cash" && firstMoney29 > 0) {
      const catFrom29 = cashVerb29 >= 0 ? cashVerb29 + 1 : 0;
      for (const seq of CASH_CAT29) {
        for (let i = catFrom29; i + seq.length <= firstMoney29; i++) {
          if (!seq.every((w, j) => p[i + j] === w)) continue;
          const before = p.slice(catFrom29, i);
          if (!before.every((w) => ["tien", "phi", "mua"].includes(w))) continue;
          for (let j = i; j < i + seq.length; j++) {
            consumed[j] = true; bad[j] = false; cashCatAt29.add(j);
          }
        }
      }
    }
    const isCashCat29 = (i: number) => draft.type === "cash" && firstMoney29 > 0
      && i < firstMoney29 && cashCatAt29.has(i);
    const exempt29 = (i: number, len: number) => nameHas29(i, len) || isCashCat29(i)
      || (draft.type === "ticket" && fault29.includes(p.slice(i, i + len).join(" ")));
    const amountAfter29 = (i: number, len: number) => {
      for (let j = i + len; j < Math.min(p.length, i + len + 6); j++) {
        const w = p[j];
        if (moneyRe29.test(w) || /^\d{5,}$/.test(w) || /^\d+([.,]\d+)?%$/.test(w)) {
          if (/%$/.test(w)) return discount29 > 0;
          const v = parseMoneyToken(w);
          return discount29 > 0 && v != null && v <= discount29 + 1;
        }
        if (["von", "goc", "cong", "coc"].includes(w) && discount29 <= 0) return false;
        if (w === "tra" && ["du", "het"].includes(next29(j))) return false;
      }
      return false;
    };
    const itemAfter29 = (i: number, len: number) => {
      const afterToks = p.slice(i + len, i + len + 8);
      const after = afterToks.join(" ");
      return itemNames29.some((n) => {
        const seq = n.split(/[^a-z0-9]+/).filter(Boolean);
        if (seq.length >= 2 && after.includes(seq.slice(0, 2).join(" "))) return true;
        return seq.slice(0, 2).some((w) => w.length >= 2 && afterToks.includes(w));
      });
    };
    const durationAfter29 = (i: number, len: number) => {
      const tail = p.slice(i + len, i + len + 5);
      return tail.some((w, j) => (/^\d{1,2}$/.test(w)
        || ["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"].includes(w))
        && ["thang", "nam", "ngay", "tuan"].includes(tail[j + 1] || ""));
    };
    const svcFreeOk29 = (draft.serviceLines ?? []).some((sl: any) => Number(sl.price) === 0)
      || (draft.type === "ticket" && Number(draft.ticket?.laborFee ?? -1) === 0);
    const ITEM_HEAD29 = new Set(["op", "bao", "cu", "day", "cap", "tai", "sim",
      "kinh", "man", "pin", "balo", "tui", "vi", "de", "den", "loa", "chuot",
      "phim", "quat", "mu", "gang", "binh", "ly", "hop", "kep", "gay", "but",
      "dong", "thuoc", "so", "khan", "tem", "the", "usb", "adapter", "moc",
      "khay", "gio", "ke", "thung", "tay", "vong", "chan", "gia"]);
    const PLACE29 = new Set(["nha", "noi", "tay", "giuong", "phong", "tiem", "cho"]);
    const placeAt29 = (j: number) => PLACE29.has(p[j] || "")
      || (p[j] === "cong" && p[j + 1] === "ty")
      || (p[j] === "cua" && p[j + 1] === "hang");
    const ENG_PROMO29 = new Set(["cashback", "clearance", "bonus", "gift",
      "delivery", "best", "price", "promo", "promotion", "discount", "points",
      "point", "reward", "rewards", "loyalty", "member", "voucher", "coupon",
      "deal", "sale", "flash", "combo", "off", "refund", "freeship"]);
    const GIA_OK29 = new Set(("ban khach goc von nhap mua si le thanh lay ve vao mem tot cao thap that chuan khoang tam re dat uu khuyen may mon hang dien thoai nuoc nha xang dau vang ca").split(" "));
    const QTY29: Record<string, number> = {
      mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8,
      chin: 9, muoi: 10,
    };
    const qtyAt29 = (i: number) => {
      if (/^\d{1,2}$/.test(p[i] || "")) return Number(p[i]);
      if (toks[i]?.raw === "sau" || toks[i]?.raw === "tám") return 0;
      return QTY29[p[i] || ""] ?? 0;
    };
    for (let i = 0; i < p.length; i++) {
      if (inNote29(i)) continue;
      // Khung gia: gia + bo ngu ngoai grammar nhan gia (gia day/san/
      // chot/hoi...) khong trich khoan giam thi residual; gia ban/
      // khach/goc/nhap/si/le + tien, giam gia, gia dien/nuoc danh
      // muc quy truoc tien giu dung vai.
      if (p[i] === "gia" && /^[a-z]+$/.test(next29(i)) && !GIA_OK29.has(next29(i))
        && !["giam", "bot", "ha", "xa", "sale"].includes(prev29(i))
        && !(/^\d+\/\d+$/.test(prev29(i)) || /^\d+[.,]\d+%?$/.test(prev29(i)) || ["nua", "tram", "phan"].includes(prev29(i)))
        && !(discount29 > 0 && p.slice(Math.max(0, i - 3), i)
          .some((w) => ["giam", "bot", "ha", "sale", "off", "chiet"].includes(w)))
        && !exempt29(i, 2) && !amountAfter29(i, 2)) {
        mark29(i, i + 1);
      }
      // Re + cuong dieu (re nhu cho/re nhat), ha + nhiet/san: khung
      // gia re khong co slot giam trich.
      if (p[i] === "re" && ["nhu", "nhat", "beo", "thoi"].includes(next29(i))
        && !exempt29(i, 2) && !amountAfter29(i, 2)) mark29(i, i + 1);
      if (p[i] === "ha" && ["nhiet", "san", "kich"].includes(next29(i))
        && !exempt29(i, 2) && !amountAfter29(i, 2)) mark29(i, i + 1);
      // Qua la dau tang: chi qua khi mon kem trong gio/dau mon cu
      // the sau tang-kem, hop/bao/tui qua la dau mon, qua tang danh
      // muc quy truoc tien giu; qua khung/lon/tran la residual.
      const quaGiftNoun29 = ["tang", "kem", "khung", "lon", "nho", "to", "xin",
        "dac", "bat", "tra", "von", "gia"].includes(next29(i))
        || ["tang", "kem", "nhan", "co", "mot"].includes(prev29(i))
        || moneyRe29.test(next29(i)) || i === p.length - 1;
      if (p[i] === "qua" && quaGiftNoun29
        && !["hop", "bao", "tui", "goi"].includes(prev29(i))
        && !exempt29(i, 1)) {
        let k = i + 1;
        if (["tang", "kem"].includes(p[k] || "")) k++;
        if (/^\d{1,3}$/.test(p[k] || "") || qtyAt29(k)) k++;
        const giftOk = itemAfter29(i, 1)
          || (["tang", "kem", "nhan"].includes(prev29(i)) && ITEM_HEAD29.has(p[k] || ""))
          || (["tang", "kem"].includes(next29(i)) && ITEM_HEAD29.has(p[k] || ""));
        if (!giftOk) mark29(i, i);
      }
      // Loyalty: tich/cong/doi/hoan/nhan + diem/xu/coin, diem
      // thuong, the thanh vien/hoi vien khong co slot nhap.
      if (["tich", "cong", "doi", "hoan", "nhan"].includes(p[i])
        && ["diem", "xu", "coin", "token"].includes(next29(i))
        && !exempt29(i, 2)) mark29(i, i + 1);
      if (p[i] === "diem" && ["thuong", "tich", "doi"].includes(next29(i))
        && !exempt29(i, 2)) mark29(i, i + 1);
      if (p[i] === "the" && ["thanh", "hoi"].includes(next29(i))
        && p[i + 2] === "vien" && !exempt29(i, 3)) mark29(i, i + 2);
      // English promo ngoai catalog/brand viet hoa: cashback/
      // clearance/bonus gift/free-home delivery/best price...
      // discount + khoan giam khop discount giu dung vai giam.
      if (ENG_PROMO29.has(p[i]) && !isCap(i) && !exempt29(i, 1)) {
        if (!((["discount", "sale", "deal", "off", "flash", "promo"].includes(p[i])) && amountAfter29(i, 1))) mark29(i, i);
      }
      // Giao hang tan noi: dong tu mang/cho/dua/ship/giao/lap/gan/
      // dem + tan/tai/den + noi den, hoac tan + nha/noi/tay tran;
      // danh muc quy cuoc/giao hang truoc tien da mien o tren.
      if (["mang", "cho", "dua", "ship", "giao", "lap", "gan", "dem"].includes(p[i])) {
        const maxJ29 = ["lap", "gan"].includes(p[i]) ? i + 1 : i + 2;
        for (let j = i + 1; j <= Math.min(p.length - 2, maxJ29); j++) {
          if (["tan", "tai", "den", "ve"].includes(p[j]) && placeAt29(j + 1)
            && !exempt29(i, j + 2 - i)) mark29(i, j + 1);
        }
      }
      if (p[i] === "tan" && placeAt29(i + 1) && !exempt29(i, 2)) {
        mark29(i, i + 1);
      }
      // BH cap bac (BH vang/bac/kim cuong) hoac BH tran duoi ten
      // nhap/quy: chi BH + thoi luong ban/phieu la slot BH; nhap
      // BH + thoi luong cung khong phai thuoc tinh mon.
      if (p[i] === "bh" && !["khong", "chua"].includes(prev29(i)) && !exempt29(i, 1)) {
        if (!durationAfter29(i, 1)) mark29(i, /^[a-z]+$/.test(next29(i)) ? i + 1 : i);
        else if (draft.type === "import" || draft.type === "cash") mark29(i, i);
      }
      // Dich vu free: dan/lap/gan/cai + mon + free/mien phi, hoac
      // free/mien phi duoi ten nhap, khong co dong dich vu 0d/cong
      // phieu 0d trich thi residual (tong nhap khong phai slot free).
      if (["dan", "lap", "gan", "cai"].includes(p[i]) && !svcFreeOk29) {
        for (let j = i + 1; j <= Math.min(p.length - 1, i + 4); j++) {
          if (p[j] === "free" && !exempt29(i, j + 1 - i)) mark29(i, j);
          if (p[j] === "mien" && p[j + 1] === "phi" && !exempt29(i, j + 2 - i)) mark29(i, j + 1);
        }
      }
      if ((p[i] === "free" || (p[i] === "mien" && next29(i) === "phi"))
        && draft.type === "import" && !svcFreeOk29 && !exempt29(i, 1)) {
        mark29(i, next29(i) === "phi" ? i + 1 : i);
      }
      // Khuyen mai so luong: mua N tang/tinh/lay/tra M, N tinh
      // (tien) M khong co mon tang trong gio/khoan giam trich thi
      // residual, khong ban lang mot IMEI/gia day.
      if (p[i] === "mua" && qtyAt29(i + 1)) {
        let k = i + 2;
        if (p[k] === "tien") k++;
        if (["tang", "tinh", "lay", "tra"].includes(p[k] || "")) {
          let m = k + 1;
          if (p[m] === "tien") m++;
          if (qtyAt29(m)) {
            const giftInCart = (draft.items ?? []).some((x: any) => (x.qty ?? 1) > 1)
              || (draft.items?.length ?? 0) > 1;
            if (!giftInCart && !exempt29(i, m + 1 - i)) mark29(i, m);
          }
        }
      }
      if (qtyAt29(i) && p[i + 1] === "tinh" && prev29(i) !== "mua") {
        let m = i + 2;
        if (p[m] === "tien") m++;
        if (qtyAt29(m) && !exempt29(i, m + 1 - i)) mark29(i, m);
      }
    }
    // Khung gop/no dong nghia giay no/so/cam ket/moc thoi gian/qua
    // ngan hang: khong slot no that + khach/SDT thi chan tach.
    {
      const UNIT29 = new Set(["thang", "tuan", "nam", "quy", "ngay"]);
      const payLen29 = (i: number) => {
        if (p[i] === "thanh" && next29(i) === "toan") return 2;
        if (["tra", "dong", "nop", "gui", "chuyen", "dua"].includes(p[i])) return 1;
        return 0;
      };
      const custSeq29 = plain(String(draft.customerName ?? draft.ticket?.customerName ?? ""))
        .split(/[^a-z0-9]+/).filter(Boolean);
      for (let i = 0; i < p.length; i++) {
        if (inNote29(i)) continue;
        // Giay no: lam/viet/ky/lap/soan giay (no), giay no/cam ket.
        if (["lam", "viet", "ky", "lap", "soan"].includes(p[i])
          && next29(i) === "giay" && !debtSlot29 && !exempt29(i, 2)) {
          mark29(i, ["no", "cam", "hen"].includes(p[i + 2] || "") ? i + 2 : i + 1);
        }
        if (p[i] === "giay" && ["no", "cam", "hen"].includes(next29(i))
          && !debtSlot29 && !exempt29(i, 2)) mark29(i, i + 1);
        // Ghi ten/khach vao so, ghi vao so tay: ghi ten + ten khach
        // da trich giu, con lai khung so no chua co slot.
        if (p[i] === "ghi" && ["ten", "khach"].includes(next29(i)) && !debtSlot29) {
          const soAt = p.slice(i + 2, i + 6).findIndex((w) => w === "so");
          const custAfter = custSeq29.length > 0
            && custSeq29.every((w, j) => p[i + 2 + j] === w || p[i + 3 + j] === w);
          if (soAt >= 0) mark29(i, i + 2 + soAt);
          else if (!custAfter && !exempt29(i, 2)) mark29(i, i + 1);
        }
        if (p[i] === "so" && next29(i) === "tay"
          && ["ghi", "vao", "trong", "len"].includes(prev29(i)) && !debtSlot29) {
          mark29(i, i + 1);
        }
        // Cam ket/hua + tra: khung hen tra khong co slot no.
        if (p[i] === "cam" && next29(i) === "ket" && !debtSlot29 && !exempt29(i, 2)) {
          mark29(i, payLen29(i + 2) ? i + 2 : i + 1);
        }
        if (p[i] === "hua" && (payLen29(i + 1) || next29(i) === "hen")
          && !debtSlot29 && !exempt29(i, 2)) mark29(i, i + 1);
        // Moc thoi gian cuoi/dau/giua thang-tuan-nam-quy + dong tu
        // tra: hen no that + khach da trich giu, tra du thi chan.
        if (["cuoi", "dau", "giua"].includes(p[i]) && UNIT29.has(next29(i))) {
          let k = i + 2;
          while (["nay", "sau", "toi", "ke"].includes(p[k] || "")) k++;
          const pl = payLen29(k);
          // V40: "giam 400k cuoi nam tra du" la khung lo/ton co slot
          // giam (cong residual V40 tieu thu), khong phai moc hen tra.
          const lossDiscount29 = discount29 > 0
            && p.slice(Math.max(0, i - 4), i).some((w) => ["giam", "bot", "ha", "sale", "off", "chiet"].includes(w));
          if (pl && !debtSlot29 && !lossDiscount29 && !exempt29(i, k + pl - i)) mark29(i, k + pl - 1);
        }
        if (["linh", "nhan"].includes(p[i]) && next29(i) === "luong") {
          const pl = payLen29(i + 2);
          if (pl && !debtSlot29) mark29(i, i + 1 + pl);
        }
        // Qua ngan hang/tai chinh/the tin dung/vi dien tu/cong ty:
        // khong dong tu phuong thuc (chuyen khoan/thanh toan/ck)
        // dung truoc la khung gop qua to chuc tai chinh; danh muc
        // quy truoc khoan tien giu.
        if (p[i] === "qua" && !debtSlot29) {
          const inst = (next29(i) === "ngan" && p[i + 2] === "hang")
            || (next29(i) === "tai" && p[i + 2] === "chinh")
            || (next29(i) === "the" && p[i + 2] === "tin")
            || (next29(i) === "vi" && p[i + 2] === "dien")
            || (next29(i) === "cong" && p[i + 2] === "ty");
          const methodBefore = p.slice(Math.max(0, i - 3), i)
            .some((w) => ["ck", "khoan", "toan", "chuyen"].includes(w));
          const cashCatRole = draft.type === "cash" && firstMoney29 > 0 && i < firstMoney29;
          if (inst && (methodBefore || cashCatRole)) {
            for (let j = i; j <= i + 2; j++) { consumed[j] = true; bad[j] = false; }
          } else if (inst && !exempt29(i, 3)) mark29(i, i + 2);
        }
        if (["vay", "muon"].includes(p[i]) && ["ngan", "tai"].includes(next29(i))
          && !debtSlot29 && !isCashCat29(i)) mark29(i, i + 2);
      }
    }
    // Ten mon nhap: dau mon + thuoc tinh mon. Token ngoai grammar
    // thuoc tinh (chat lieu/mau/kieu/spec/brand viet hoa/model/
    // catalog) la bo ngu nghiep vu duoi, residual khong thanh ten
    // mon ban tao mon trung.
    if (draft.type === "import" && !draft.existingProductId) {
      let end29 = p.findIndex((w) => ["von", "gia", "goc"].includes(w));
      const soLuongAt29 = p.findIndex((w, i) => w === "so" && p[i + 1] === "luong");
      if (soLuongAt29 >= 0 && (end29 < 0 || soLuongAt29 < end29)) end29 = soLuongAt29;
      const costLabelAt29 = p.findIndex((w, i) =>
        (["phi", "tien", "chi"].includes(w) && ["mua", "nhap", "von", "goc", "phi"].includes(p[i + 1] || ""))
        || (w === "don" && p[i + 1] === "gia"));
      if (costLabelAt29 > 0 && (end29 < 0 || costLabelAt29 < end29)) end29 = costLabelAt29;
      if (noteAt29 >= 0 && (end29 < 0 || noteAt29 < end29)) end29 = noteAt29;
      if (end29 < 0) end29 = p.length;
      const verbAt29 = p.findIndex((w) => ["nhap", "mua", "them"].includes(w));
      let start29 = verbAt29 >= 0 ? verbAt29 + 1 : 0;
      while (["kho", "them", "hang"].includes(p[start29] || "")) start29++;
      if (/^\d{1,3}$/.test(p[start29] || "") || qtyAt29(start29)) start29++;
      const HEAD_PHRASE29: string[][] = [
        ["kinh", "cuong", "luc"], ["sac", "du", "phong"], ["pin", "du", "phong"],
        ["camera", "hanh", "trinh"], ["camera", "an", "ninh"], ["binh", "giu", "nhiet"],
        ["ly", "giu", "nhiet"], ["mu", "bao", "hiem"], ["tem", "bao", "hanh"],
        ["op", "lung"], ["bao", "da"], ["vi", "da"], ["cu", "sac"], ["bo", "sac"],
        ["day", "sac"], ["cap", "sac"], ["tai", "nghe"], ["den", "pin"],
        ["cuong", "luc"], ["mieng", "dan"], ["tam", "dan"], ["khan", "lau"],
        ["tui", "chong", "soc"], ["tui", "xach"], ["chuot"], ["ban", "phim"],
        ["loa", "bluetooth"], ["dong", "ho"], ["but", "cam", "ung"],
        ["gia", "treo"], ["gia", "do"], ["de", "sac"], ["moc", "khoa"],
        ["moc", "treo"], ["vong", "deo"], ["day", "deo"], ["tay", "cam"],
        ["khay", "dung"], ["gio", "dung"], ["ke", "dung"], ["thung", "dung"],
        ["hop", "dung"], ["hop", "qua"], ["bao", "dung"], ["bao", "tay"],
        ["gang", "tay"], ["thuoc", "do"], ["so", "tay"], ["kinh", "lup"],
        ["ban", "chai"], ["chan", "sac"], ["dien", "thoai"], ["may", "tinh"],
        ["tu", "lanh"], ["dieu", "hoa"], ["giay", "in"], ["muc", "in"],
        ["hoa", "don"], ["bao", "bi"], ["thung", "giay"], ["bia", "carton"],
        ["ke", "trung", "bay"], ["tu", "kinh"], ["phe", "lieu"], ["sat", "vun"],
        ["giay", "vun"], ["the", "nho"], ["khay", "sim"], ["nap", "lung"],
        ["kinh", "lung"], ["man", "hinh"], ["nut", "nguon"], ["phu", "kien"],
        ["linh", "kien"], ["dich", "vu"], ["balo"], ["quat"], ["tem"], ["nhan"],
        ["sim"], ["pin"], ["loa"], ["mic"], ["vo"], ["ghe"], ["ban"], ["tu"],
        ["ke"], ["den"], ["tivi"], ["camera"], ["adapter"], ["usb"],
      ];
      let headEnd29 = start29;
      for (const seq of HEAD_PHRASE29) {
        if (seq.length > headEnd29 - start29
          && seq.every((w, j) => p[start29 + j] === w)) headEnd29 = start29 + seq.length;
      }
      const ATTR29 = new Set((
        "den trang hong tim vang do cam nau xam bac xanh kem be mint lavender graphite midnight starlight natural titan titanium silver gold black white pink purple blue green red yellow orange brown gray grey cream beige rose deep sierra alpine la duong ngoc reu phan tuyen " +
        "da silicon silicone nhua kim loai vai cao su kinh go tre inox nhom thep du canvas mesh luoi " +
        "chong soc nuoc xuoc ban nhin trom va dap roi tu tinh magsafe khong day co sac nhanh sieu toc gon nhe mini pro max plus ultra lite prime neo ace gt turbo power play zoom edge air fold flip note fe se smart wireless charging case cover screen protector tempered glass leather magnetic fast charger cable earbuds headphones speaker watch band strap holder stand mount ring grip " +
        "lon nho vua dai ngan mong rong hep cao thap hoa tiet hinh in theu noi phan quang phat sang doi mau gradient ombre marble van loang soc caro cham bi " +
        "cong dau chan de kep xoay gap dung treo dan tuong cam tay ban xach deo vai cheo chup tai nhet karaoke keo hoa la gau meo cho tho chim buom sao boc suot nham bong mem cung deo dan hoi gioi han dac biet vien khung canh " +
        "hanh trinh an ninh ngoai troi trong nha lau man hinh giu nhiet bao ve " +
        "chinh hang tay quoc te nhat han viet nam trung dai loan thai my duc moi cu zin lo clone nguyen seal full box hop tot dep xin ben " +
        "cho dung tuong thich loai phien ban luong bo nho ram rom chip cpu gpu ssd hdd cung sim esim bluetooth wifi wi fi usb type c " +
        "gb tb mah wh kw mm cm inch hz khz mhz ghz dpi mp fps lm px bit mb kbps ohm v a k " +
        "dien thoai may mon san pham phu kien linh dich vu pin camera loa mic ron lung vo rung nut nguon am khay anten cam bien main mach ic cap face id ma sku imei"
      ).split(/\s+/).filter(Boolean));
      for (let j = start29; j < end29; j++) {
        if (j < headEnd29) continue;
        const w = p[j];
        if (bad[j]) continue;
        if (isCap(j) || catalogTokenSet.has(w) || ATTR29.has(w)) continue;
        if (/^\d/.test(w) || /^[a-z]+-[a-z0-9]+$/.test(w) || /^[a-z]+\d+[a-z]*$/.test(w)) continue;
        if (/^[a-z]$/.test(w)) continue;
        bad[j] = true;
      }
    }
  }

  // --- VONG 30: XA LO/LO VON/HOAN HANG-MAY + BIEN NHAN NO/NO
  // MIENG + VIEN KIM LOAI (sua NO-GO checker V29). Grammar slot
  // chat theo DAU + MODIFIER + VAI SLOT, khong synonym le: (1) khung
  // lo/xa von-gia (xa + lo/von/gia, lo von/nang, duoi/hoa von, khong
  // loi-lai, pha/dap/sap gia, cat von, don hang, thu hoi von, gia
  // von/goc tran) chi qua khi khoan giam trich dung slot (giam xa lo
  // 400k), con lai residual moi flow/ep loai/ADMIN-SALES/co-khong
  // dau; lo = lo hang (raw lo, von + tien nhap) la thuoc tinh giu.
  // (2) Khung hoan/doi/tra + hang/may/mon (+ lai/trong thoi gian/
  // mien phi), dung thu/trai nghiem + thoi gian khong co slot hoan/
  // doi trong nhap thi residual; tra may phieu, danh muc quy truoc
  // tien, ten mon/loi phieu giu. (3) Khung chung tu no (bien nhan/
  // bien ban/chung tu/hop dong/thoa thuan tran, giay/phieu/to/so +
  // no/vay/hen/cam, dong tu lap/ky/lam + chung tu) va no mieng/mom/
  // ghi tay/muon khong co slot no that + khach/SDT thi chan tach
  // moi flow/ep loai/ADMIN-SALES, khong nhap tra du/phieu/chi; no
  // that + khach, mieng dan, so tay mon, danh muc quy giu. (4)
  // Thuoc tinh mon vien/khung/canh + chat lieu/mau/kieu (vien kim
  // loai den) la slot thuoc tinh dung vai, khong chan chu vien.
  {
    const prev30 = (i: number) => p[i - 1] || "";
    const next30 = (i: number) => p[i + 1] || "";
    const noteAt30 = p.findIndex((w, i) => (w === "ghi" && p[i + 1] === "chu") || (w === "luu" && p[i + 1] === "y"));
    const inNote30 = (i: number) => noteAt30 >= 0 && i > noteAt30;
    const moneyRe30 = /^\d[\d.,]*(k|tr\d*|trieu|dong|vnd|d)$/;
    const firstMoney30 = p.findIndex((w) => moneyRe30.test(w) || /^\d{5,}$/.test(w));
    const discount30 = Number(draft.discount ?? draft.ticket?.discount ?? 0) || 0;
    const debt30 = Number(draft.debt ?? 0) || 0;
    const total30 = Number(draft.total ?? 0) || 0;
    const paidFull30 = (draft.type === "sale-phone" || draft.type === "sale-accessory")
      && debt30 <= 0 && total30 > 0 && (Number(draft.paid ?? 0) || 0) >= total30;
    const hasCust30 = Boolean(draft.customerName ?? draft.ticket?.customerName)
      || Boolean(draft.customerPhone ?? draft.ticket?.customerPhone);
    const debtSlot30 = draft.type === "sale-phone" && debt30 > 0 && hasCust30 && !paidFull30;
    const mark30 = (a: number, b: number) => {
      for (let j = a; j <= b && j < p.length; j++) if (j >= 0) bad[j] = true;
    };
    const itemNames30 = [...(draft.items ?? []), ...(draft.serviceLines ?? []),
      ...(draft.ticket?.parts ?? [])].map((x: any) => plain(String(x.name || "")));
    for (const a of draft.ticket?.accessories ?? []) itemNames30.push(plain(String(a || "")));
    if (draft.existingProductId) itemNames30.push(plain(String(draft.name || "")));
    if (draft.type === "import" && draft.name) itemNames30.push(plain(String(draft.name)));
    const nameHas30 = (i: number, len: number) => {
      const ph = p.slice(i, i + len).join(" ");
      return itemNames30.some((n) => n.includes(ph));
    };
    const fault30 = `${plain(String(draft.ticket?.fault || ""))} ${plain(String(draft.ticket?.condition || ""))}`;
    const cashVerb30 = p.findIndex((w) => ["thu", "chi"].includes(w));
    const cashCatStart30 = draft.type === "cash" ? (cashVerb30 >= 0 ? cashVerb30 + 1 : 0) : -1;
    // Danh muc quy dung vai: khung nam ngay dau danh muc (sau ghi
    // thu/chi, tien/phi/mua/khac + khung) truoc khoan tien la ten
    // danh muc; khung sau khoan tien/sau danh muc khac la duoi residual.
    const cashCatRole30 = (i: number, len: number) => draft.type === "cash"
      && firstMoney30 > 0 && i + len <= firstMoney30
      && (i === cashCatStart30
        || p.slice(cashCatStart30, i).every((w) => ["tien", "phi", "mua", "khac", "kiem", "ve", "bao", "lap", "cai", "chan", "tan", "sua", "cham", "cuoc", "giao"].includes(w)));
    const exempt30 = (i: number, len: number) => nameHas30(i, len)
      || (draft.type === "ticket" && fault30.includes(p.slice(i, i + len).join(" ")))
      || cashCatRole30(i, len);
    const amountNear30 = (i: number, len: number) => {
      if (discount30 <= 0) return false;
      for (let j = Math.max(0, i - 4); j < Math.min(p.length, i + len + 6); j++) {
        const w = p[j];
        if (moneyRe30.test(w) || /^\d{5,}$/.test(w)) {
          const v = parseMoneyToken(w);
          if (v != null && v <= discount30 + 1
            && p.slice(Math.max(0, j - 5), j + 1).some((x) => ["giam", "bot", "ha", "sale", "off", "chiet", "xa"].includes(x))) return true;
        }
        if (/^\d+([.,]\d+)?%$/.test(w) || /^\d+\/\d+$/.test(w)) return true;
      }
      return p.slice(Math.max(0, i - 4), i).some((w) => ["giam", "bot", "ha", "sale", "off", "chiet"].includes(w));
    };
    const discountSlot30 = (i: number, len: number) =>
      (draft.type === "sale-phone" || draft.type === "sale-accessory" || draft.type === "ticket")
      && amountNear30(i, len);
    const UNIT30 = new Set(["ngay", "tuan", "thang", "quy", "nam"]);
    const QTY30 = new Set(["mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"]);
    const durAt30 = (i: number) => {
      if (["trong", "vong"].includes(p[i] || "")) {
        let k = i + 1;
        if (p[k] === "vong") k++;
        if (UNIT30.has(p[k] || "")) return k;
        if ((/^\d{1,3}$/.test(p[k] || "") || QTY30.has(p[k] || "")) && UNIT30.has(p[k + 1] || "")) return k + 1;
        return -1;
      }
      if ((/^\d{1,3}$/.test(p[i] || "") || QTY30.has(p[i] || "")) && UNIT30.has(p[i + 1] || "")) return i + 1;
      if (UNIT30.has(p[i] || "") && ["nay", "sau", "toi"].includes(p[i + 1] || "")) return i + 1;
      return -1;
    };
    // Vi tri ten mon nhap de xet thuoc tinh (lo hang, mieng rut, vien).
    let importNameEnd30 = -1;
    if (draft.type === "import") {
      importNameEnd30 = p.findIndex((w) => ["von", "gia", "goc"].includes(w));
      if (importNameEnd30 < 0) importNameEnd30 = p.length;
    }
    const inImportName30 = (i: number) => draft.type === "import" && i < importNameEnd30;
    // --- VONG 31 (sua NO-GO checker V30): khung lo dong nghia
    // am/mat/hao von, khong (co) loi, day hang ton, sap san tran +
    // chung tu no giay/phieu nhan/ghi no. Grammar slot chat DAU +
    // MODIFIER + VAI SLOT nhu V30, nhung khung lo/chung tu no KHONG
    // duoc exempt vai danh muc quy (chi am von/giay nhan no 500k
    // dung truoc tien van la residual, khong thanh ten danh muc)
    // va khong exempt ten mon nhap moi (chi ten catalog cua nhap
    // ban/phieu). Khung lo chi qua khi khoan giam trich dung slot
    // giam (ha gia troi hang ton 400k), chung tu no chi qua khi co
    // slot no that + khach/SDT. Giu: hao pin/mat nguon/sap nguon
    // (loi phieu), am thanh, mat tien (mat bang), day sac (raw
    // day), khong co loi (raw loi = fault), phieu nhan may/hen tra
    // may, giay in/so tay mon nhap, vien kim loai (V30).
    const exempt31 = (i: number, len: number) =>
      !(draft.type === "import" && !draft.existingProductId) && nameHas30(i, len);
    const discountSlot31 = (i: number, len: number) => {
      if (!["sale-phone", "sale-accessory", "ticket"].includes(draft.type) || discount30 <= 0) return false;
      if (amountNear30(i, len)) return true;
      const lo = Math.max(0, i - 8), hi = Math.min(p.length, i + len + 8);
      const hasVerb = p.slice(lo, hi).some((w) => ["giam", "bot", "ha", "sale", "off", "chiet"].includes(w));
      if (!hasVerb) return false;
      for (let j = lo; j < hi; j++) {
        if (moneyRe30.test(p[j]) || /^\d{5,}$/.test(p[j])) {
          const v = parseMoneyToken(p[j]);
          if (v != null && v <= discount30 + 1) return true;
        }
        if (/^\d+([.,]\d+)?%$/.test(p[j]) || /^\d+\/\d+$/.test(p[j])) return true;
      }
      return false;
    };
    // --- VONG 32 (sua NO-GO checker V31): khung lo/ton dong nghia
    // sat nut/dong/ket/chon von, hang nam kho lau/may ton lau nam,
    // thu khong du bu von, am so + chung tu no bien lai/chung nhan/
    // hoa don/van ban no, nhan/ghi nhan no tran, the tra, cam co.
    // Grammar slot chat DAU + MODIFIER + VAI SLOT: khung lo chi qua
    // khi khoan giam trich dung slot giam, chung tu no chi qua khi
    // co slot no that + khach/SDT; khong exempt danh muc quy/ten mon
    // nhap moi cho duoi no/lo (chi dau chung tu tran dung vai ten mon
    // nhap/danh muc quy mua-in moi giu: nhap hoa don/bien lai, ghi chi
    // mua giay in hoa don). Giu vien kim loai + bien the (V30), giam
    // co khoan, no that kem khach, hao pin/mat nguon, phieu nhan may.
    const moneyNounEnd32 = (j: number) => {
      if ((p[j] === "loi" && p[j + 1] === "nhuan")
        || (p[j] === "doanh" && p[j + 1] === "thu")
        || (p[j] === "so" && ["quy", "sach"].includes(p[j + 1] || ""))) return j + 1;
      if (["von", "tien", "loi", "lai", "gia", "quy"].includes(p[j] || "")) return j;
      return -1;
    };
    const lossMark32 = (a: number, b: number) => {
      if (!exempt31(a, b + 1 - a) && !discountSlot31(a, b + 1 - a)) mark30(a, b);
    };
    const debtMark32 = (a: number, b: number) => {
      if (!debtSlot30 && !exempt31(a, b + 1 - a)) mark30(a, b);
    };
    const DOC32: string[][] = [
      ["ban", "cam", "ket"], ["ban", "ghi", "no"], ["ban", "xac", "nhan"],
      ["bien", "lai"], ["chung", "nhan"], ["hoa", "don"], ["van", "ban"],
      ["ho", "so"], ["giay", "to"], ["so", "sach"],
      ["giay"], ["phieu"], ["to"], ["so"], ["don"], ["the"],
    ];
    // VONG 33: cau khong dau hoan toan thi token plain nhu e/dong/
    // kho/du la dang khong dau cua e/dong/kho/du; cau co dau thi
    // raw phan biet e (em tat) / dong (dong hang) / kho (kho hang)
    // / du (du tien) voi khung lo/no.
    const hasDiac33 = toks.some((t) => t.raw !== t.plain);
    for (let i = 0; i < p.length; i++) {
      if (inNote30(i)) continue;
      const raw30 = toks[i]?.raw || "";
      // (4) Thuoc tinh vien/khung/canh + chat lieu/mau/kieu hoac sau
      // dau mon: slot thuoc tinh, xoa bad oan, tieu thu token.
      if (["vien", "khung", "canh"].includes(p[i])) {
        // V36/V37: vat lieu op carbon/kevlar/aramid/soi/da/vai/go/
        // tre/nhua/cao su/su/gom/silicone/tpu/hop kim/crom/magie +
        // kieu trong suot/mo/nham/bong cung slot thuoc tinh vien/
        // khung/canh nhu vien kim loai (nhap vien carbon/aramid
        // khong chan oan); khung lo/no o duoi van chan. V37: dung
        // vai dau mon nhap, mot token vat lieu la ngay sau vien/
        // khung/canh cung la slot thuoc tinh (ho vat lieu op mo),
        // tru dau khung nghiep vu (ban/phe/dat/no/ghi/ton/moc...)
        // thi de khung V37 o duoi chan, khong nuot thanh vat lieu.
        const ATTR_AFTER30 = new Set(("kim loai nhom thep inox vang bac den trang xanh do hong tim nau xam kem cong vuong mong day tron dep titan titanium silver gold black white pink carbon kevlar aramid soi van da vai go tre nhua cao su gom trong suot mo nham bong li mem cung deo fiber leather wood clear matte silicone tpu pc abs pu gel crom chrome magie graphite grafit polycarbonate polyurethane hop bo that non").split(" "));
        const headBefore30 = ["op", "lung", "bao", "may", "ron", "kinh", "man", "vo", "nap"].includes(prev30(i));
        if (ATTR_AFTER30.has(next30(i)) || headBefore30 || inImportName30(i)) {
          consumed[i] = true; bad[i] = false;
          // Chat lieu + mau sau vien/khung/canh la cung slot thuoc
          // tinh (vien nhom bac, khung kim loai den).
          for (let j = i + 1; j <= Math.min(p.length - 1, i + 3); j++) {
            if (ATTR_AFTER30.has(p[j]) || p[j] === "loai") {
              consumed[j] = true; bad[j] = false; continue;
            }
            if (j === i + 1 && inImportName30(i) && /^[a-z]{2,}$/.test(p[j])
              && !["ban", "phe", "dat", "no", "ghi", "ton", "moc", "tra", "giam", "cuon", "chiu", "hang", "kho", "may", "von", "gia", "goc", "thao", "chet", "chieu", "cho"].includes(p[j])) {
              consumed[j] = true; bad[j] = false; continue;
            }
            break;
          }
        }
      }
      // (1) Khung lo/xa von-gia.
      if (p[i] === "xa" && ["lo", "von", "gia", "hang", "kho"].includes(next30(i))
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      if (p[i] === "lo") {
        const batchRaw30 = raw30 === "lô";
        const vonLabel30 = next30(i) === "von"
          && (moneyRe30.test(p[i + 2] || "") || /^\d{5,}$/.test(p[i + 2] || ""));
        const predicate30 = ["xa", "ban", "chiu", "cat", "don", "gia", "thanh"].includes(prev30(i))
          || ["nang", "sau", "nhieu"].includes(next30(i))
          || (next30(i) === "von" && !vonLabel30)
          || raw30 === "lỗ";
        if (predicate30 && !batchRaw30 && !(vonLabel30 && raw30 !== "lỗ")
          && !exempt30(i, next30(i) === "von" ? 2 : 1) && !discountSlot30(i, 1)) {
          mark30(i, next30(i) === "von" ? i + 1 : i);
        }
      }
      if (["duoi", "hoa", "hue"].includes(p[i]) && ["von", "gia"].includes(next30(i))) {
        const flower30 = p[i] === "hoa" && raw30 === "hoa" && inImportName30(i);
        const vonMoney30 = moneyRe30.test(p[i + 2] || "") || /^\d{5,}$/.test(p[i + 2] || "");
        if (!flower30 && !(inImportName30(i) && vonMoney30)
          && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      }
      if (p[i] === "khong" && ["loi", "lai"].includes(next30(i))
        && toks[i + 1]?.raw !== "lỗi"
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      if (["pha", "dap", "sap"].includes(p[i]) && next30(i) === "gia"
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      if (p[i] === "ban" && ["thao", "tong"].includes(next30(i))
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      if (p[i] === "ban" && toks[i + 1]?.raw === "đổ"
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      if (p[i] === "cat" && ["von", "gia"].includes(next30(i))
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      if (p[i] === "don" && ["hang", "kho"].includes(next30(i))
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      if ((p[i] === "thu" && next30(i) === "hoi" && p[i + 2] === "von")
        || (p[i] === "hoi" && next30(i) === "von" && prev30(i) !== "thu")) {
        const len30 = p[i] === "thu" ? 3 : 2;
        if (!exempt30(i, len30) && !discountSlot30(i, len30)) mark30(i, i + len30 - 1);
      }
      if (p[i] === "gia" && ["von", "goc"].includes(next30(i))
        && draft.type !== "import"
        && !(moneyRe30.test(p[i + 2] || "") || /^\d{5,}$/.test(p[i + 2] || ""))
        && !exempt30(i, 2) && !discountSlot30(i, 2)) mark30(i, i + 1);
      // (2) Khung hoan/doi/tra + hang/may/mon, dung thu/trai nghiem.
      if (["hoan", "doi", "tra"].includes(p[i])) {
        let k = i + 1;
        if (p[k] === "lai") k++;
        const obj30 = p[k] || "";
        const afterObj30 = k + 1;
        const timeEnd30 = durAt30(afterObj30);
        const freeAfter30 = p[afterObj30] === "mien" && p[afterObj30 + 1] === "phi";
        const ticketReturn30 = draft.type === "ticket" && p[i] === "tra" && obj30 === "may"
          && timeEnd30 < 0 && !freeAfter30;
        if (["hang", "mon"].includes(obj30) || (obj30 === "san" && p[k + 1] === "pham")) {
          const end30 = obj30 === "san" ? k + 1 : k;
          if (!exempt30(i, end30 + 1 - i)) mark30(i, timeEnd30 > 0 ? timeEnd30 : end30);
        } else if (obj30 === "may" && !ticketReturn30
          && (timeEnd30 > 0 || freeAfter30 || p[i] !== "tra" || draft.type !== "ticket")) {
          if (!exempt30(i, k + 1 - i)) mark30(i, timeEnd30 > 0 ? timeEnd30 : k);
        } else if (["trong", "vong"].includes(obj30) && durAt30(k) > 0
          && prev30(i) !== "hen" && !debtSlot30 && !exempt30(i, 2)) {
          mark30(i, durAt30(k));
        } else if (p[i] === "hoan" && obj30 === "tra" && !exempt30(i, 2)) {
          mark30(i, durAt30(k + 1) > 0 ? durAt30(k + 1) : k);
        }
      }
      if ((p[i] === "dung" && next30(i) === "thu")
        || (p[i] === "trai" && next30(i) === "nghiem")) {
        const timeEnd30 = durAt30(i + 2);
        const freeAfter30 = p[i + 2] === "mien" && p[i + 3] === "phi";
        if ((timeEnd30 > 0 || freeAfter30 || ["may", "hang"].includes(p[i + 2] || ""))
          && !exempt30(i, 2)) mark30(i, timeEnd30 > 0 ? timeEnd30 : i + 1);
      }
      if (p[i] === "mien" && next30(i) === "phi"
        && ["doi", "tra", "hoan"].includes(p[i + 2] || "")
        && !exempt30(i, 3)) mark30(i, i + 2);
      // (3) Khung chung tu no + no mieng/mom/ghi tay/muon.
      const DOC30: string[][] = [["bien", "nhan"], ["bien", "ban"],
        ["chung", "tu"], ["hop", "dong"], ["thoa", "thuan"]];
      for (const seq of DOC30) {
        if (seq.every((w, j) => p[i + j] === w)
          && !debtSlot30 && !exempt30(i, seq.length)) mark30(i, i + seq.length - 1);
      }
      if (["giay", "phieu", "to", "so"].includes(p[i])
        && ["no", "vay", "muon", "cam"].includes(next30(i))
        && !debtSlot30 && !exempt30(i, 2)) mark30(i, i + 1);
      if (["giay", "phieu", "to"].includes(p[i]) && next30(i) === "hen"
        && !(p[i + 2] === "tra" && p[i + 3] === "may")
        && !(p[i + 2] === "lay" && p[i + 3] === "may")
        && !debtSlot30 && !exempt30(i, 2)) mark30(i, i + 1);
      if (["ky", "lam", "viet", "soan", "lap", "tao", "ghi"].includes(p[i])) {
        const docAfter30 = DOC30.some((seq) => seq.every((w, j) => p[i + 1 + j] === w))
          || (["giay", "to"].includes(next30(i))
            && ["no", "vay", "hen", "cam", "bien"].includes(p[i + 2] || ""))
          || (p[i] === "ky" && ["giay", "phieu", "no", "so", "cam"].includes(next30(i)));
        if (docAfter30 && !debtSlot30 && !exempt30(i, 2)) mark30(i, i + 1);
      }
      if (["mieng", "mom"].includes(p[i])) {
        const itemRole30 = next30(i) === "dan" || nameHas30(i, 1)
          || (inImportName30(i) && ["rut", "keo", "dan"].includes(next30(i)))
          || (inImportName30(i) && prev30(i) === "tui");
        if (!itemRole30 && !debtSlot30 && !exempt30(i, 1)) mark30(i, i);
      }
      if (p[i] === "ghi" && next30(i) === "tay"
        && !debtSlot30 && !exempt30(i, 2)) mark30(i, i + 1);
      if (p[i] === "muon" && !debtSlot30 && !exempt30(i, 1)
        && !(draft.type === "ticket" && fault30.includes("muon"))) mark30(i, i);
      // (5) VONG 31 khung lo dong nghia: vi tu am/mat/hao/hut/thieu/
      // bay + danh tu tien von/tien/loi/lai/gia (va dao nguoc von/
      // tien/loi/lai + am), that thoat/mat trang/hao hut + von/tien.
      // Mat tien chi chan khi raw mat (mat bang/mat tien = mat
      // tien nha, giu); hao pin/mat nguon/am thanh khong thuoc khung.
      {
        const MONEY_NOUN31 = ["von", "tien", "loi", "lai", "gia"];
        const lossHead31 = ["am", "hao", "hut", "thieu"].includes(p[i])
          || (p[i] === "bay" && raw30 === "bay")
          || (p[i] === "mat" && (raw30 === "mất" || next30(i) !== "tien"));
        if (lossHead31 && MONEY_NOUN31.includes(next30(i))
          && toks[i + 1]?.raw !== "lỗi"
          && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        if ((p[i] === "that" && next30(i) === "thoat")
          || (p[i] === "mat" && next30(i) === "trang")
          || (p[i] === "hao" && next30(i) === "hut")) {
          if (["von", "tien", "loi", "lai"].includes(p[i + 2] || "")
            && !exempt31(i, 3) && !discountSlot31(i, 3)) mark30(i, i + 2);
        }
        if (["von", "tien", "loi", "lai"].includes(p[i]) && next30(i) === "am"
          && raw30 !== "lỗi"
          && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        // Khong/chang/cha (he) (co/thay/sinh/ra/duoc) loi/lai: khong
        // co loi (raw loi = fault phieu) giu, con lai residual.
        if (["khong", "chang", "cha"].includes(p[i])) {
          let k = i + 1;
          if (p[k] === "he") k++;
          if (["co", "thay", "sinh", "ra", "duoc"].includes(p[k] || "")) k++;
          if (["loi", "lai"].includes(p[k] || "") && toks[k]?.raw !== "lỗi"
            && k > i + 1
            && !exempt31(i, k + 1 - i) && !discountSlot31(i, k + 1 - i)) mark30(i, k);
        }
        // Hoa/hue/ngang/bang/sat/cham/kich + von/tien/gia, ve/rut/
        // lay/go + von: ban hoa von/ve von khong slot giam residual.
        if (["hoa", "hue", "ngang", "bang", "sat", "cham", "kich"].includes(p[i])
          && ["von", "tien", "gia"].includes(next30(i))
          && !(p[i] === "hoa" && raw30 === "hoa" && inImportName30(i))
          && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        if (["ve", "rut", "lay", "go"].includes(p[i]) && next30(i) === "von"
          && !(p[i] === "rut" && cashCatRole30(i, 2))
          && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        // Day/xa/don/thanh ly/giai phong/tong/troi + (hang) ton/kho/
        // e/u dong, hang ton/ton kho/hang e tran: day sac (raw day)
        // giu, giam trich dung slot giu (ha gia troi hang ton 400k).
        const pushVerb31 = (["day", "xa", "don", "tong", "troi"].includes(p[i]) && raw30 !== "dây")
          || (p[i] === "thanh" && next30(i) === "ly")
          || (p[i] === "giai" && next30(i) === "phong");
        if (pushVerb31) {
          let k = i + (["thanh", "giai"].includes(p[i]) ? 2 : 1);
          if (p[k] === "hang") k++;
          if (["ton", "kho", "e", "u"].includes(p[k] || "")) {
            const end31 = p[k + 1] === "dong" ? k + 1 : k;
            if (!exempt31(i, end31 + 1 - i) && !discountSlot31(i, end31 + 1 - i)) mark30(i, end31);
          } else if (["day", "troi"].includes(p[i]) && p[i + 1] === "hang"
            && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
          else if (p[i] === "thanh"
            && (!p[i + 2] || ["tra", "het", "von", "gia"].includes(p[i + 2])
              || moneyRe30.test(p[i + 2]) || /^\d{5,}$/.test(p[i + 2]))
            && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        }
        if ((p[i] === "hang" && ["ton", "e", "u"].includes(next30(i)))
          || (p[i] === "ton" && next30(i) === "kho")) {
          const end31 = p[i + 2] === "dong" ? i + 2 : i + 1;
          if (!exempt31(i, end31 + 1 - i) && !discountSlot31(i, end31 + 1 - i)) mark30(i, end31);
        }
        // Sap/cham/kich/rot/tut/tuot/xuong/ve + san (sap san tran,
        // khong can chu gia), gia san/day, sap tran; sap nguon giu.
        if (["sap", "cham", "kich", "rot", "tut", "tuot", "xuong", "ve"].includes(p[i])
          && ["san", "day"].includes(next30(i))
          && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        if (p[i] === "sap" && next30(i) === "tran"
          && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        if (p[i] === "gia" && ["san", "day"].includes(next30(i))
          && !exempt31(i, 2) && !discountSlot31(i, 2)) mark30(i, i + 1);
        // English loss frame cung vai: at/below cost, no/zero
        // profit, break even/breakeven, at a loss.
        if (((p[i] === "at" || p[i] === "below") && next30(i) === "cost")
          || ((p[i] === "no" || p[i] === "zero") && next30(i) === "profit")
          || (p[i] === "break" && next30(i) === "even")
          || p[i] === "breakeven"
          || (p[i] === "at" && next30(i) === "a" && p[i + 2] === "loss")) {
          const len31 = p[i] === "breakeven" ? 1 : p[i + 2] === "loss" ? 3 : 2;
          if (!exempt31(i, len31) && !discountSlot31(i, len31)) mark30(i, i + len31 - 1);
        }
      }
      // (6) VONG 31 chung tu no: dau giay/phieu/to/so + (ghi/nhan/
      // vay/muon/hen/cam/ky/xac nhan) + duoi no/vay/muon/tien, dao
      // nguoc no + co/viet/ky/lam + giay/phieu/to/so, ghi no vao
      // giay/so. Khong slot no that + khach/SDT thi chan tach moi
      // flow/ep loai/ADMIN-SALES; phieu nhan may/hen tra may, giay
      // in, so tay, ghi chu giu (duoi may/in/tay/chu ngoai khung).
      {
        if (["giay", "phieu", "to", "so"].includes(p[i])) {
          let k = i + 1;
          if (p[k] === "xac" && p[k + 1] === "nhan") k += 2;
          else if (["ghi", "nhan", "vay", "muon", "hen", "cam", "ky"].includes(p[k] || "")) k++;
          const tail31 = p[k] || "";
          const mid31 = k > i + 1;
          if (mid31 && ["no", "vay", "muon"].includes(tail31)
            && !debtSlot30 && !exempt31(i, k + 1 - i)) mark30(i, k);
          else if (mid31 && tail31 === "tien" && p[i + 1] === "nhan"
            && !debtSlot30 && !exempt31(i, k + 1 - i)) mark30(i, k);
          else if (mid31 && tail31 === "ket" && p[k - 1] === "cam"
            && !debtSlot30 && !exempt31(i, k + 1 - i)) mark30(i, k);
        }
        if (p[i] === "no" && ["co", "viet", "ky", "lam", "ghi"].includes(next30(i))
          && ["giay", "phieu", "to", "so"].includes(p[i + 2] || "")
          && !debtSlot30 && !exempt31(i, 3)) mark30(i, i + 2);
        if (p[i] === "ghi" && next30(i) === "no" && p[i + 2] === "vao"
          && ["giay", "phieu", "to", "so"].includes(p[i + 3] || "")
          && !debtSlot30 && !exempt31(i, 4)) mark30(i, i + 3);
      }
      // (7) VONG 32 khung lo/ton: sat nut/khit + danh tu tien, von
      // dong/ket/chon/ngam/treo/chiem (dong tien = dong tien giu),
      // am/do + so/quy/ket/loi nhuan/doanh thu, loi/lai mong-thap,
      // gia chet/re mat/lao doc/roi tu do/cat mau/thua/chiu von,
      // khong/chua (du/bu/duoc/co/go/lay/thu/ve) + danh tu tien
      // (chua thu tien = trang thai thanh toan, khong co tien + no
      // that kem khach giu), hang/may/mon + nam kho/ton/e/u dong/
      // de lau/lau nam/qua lau, ton lau/dong, kho e, english dead/
      // slow/aged stock, zero/thin margin, loss making.
      {
        const w32 = p[i], n32 = next30(i), n2_32 = p[i + 2] || "", n3_32 = p[i + 3] || "";
        if (w32 === "sat" && n32 === "nut") {
          const e32 = moneyNounEnd32(i + 2);
          if (e32 > 0) lossMark32(i, e32);
        }
        if (w32 === "khit") {
          const e32 = moneyNounEnd32(i + 1);
          if (e32 > 0) lossMark32(i, e32);
        }
        if (["dong", "ket", "chon", "ngam", "treo", "chiem"].includes(w32)
          && ["von", "tien"].includes(n32) && !(w32 === "dong" && n32 === "tien" && raw30 !== "đọng")) {
          lossMark32(i, n2_32 === "lieng" ? i + 2 : i + 1);
        }
        if (w32 === "om" && ["hang", "may", "von"].includes(n32)) lossMark32(i, i + 1);
        if (["von", "tien"].includes(w32)
          && (["dong", "ket", "chon", "ngam", "treo", "am"].includes(n32)
            || (w32 === "von" && ["mat", "hao", "hut"].includes(n32)))
          && !(w32 === "tien" && n32 === "dong" && toks[i + 1]?.raw !== "đọng")) lossMark32(i, i + 1);
        if (["von", "tien"].includes(w32)
          && ((n32 === "nam" && ["chet", "im", "kho"].includes(n2_32))
            || (n32 === "di" && n2_32 === "tong")
            || (n32 === "bi" && ["ket", "dong", "chon", "treo"].includes(n2_32))
            || (n32 === "dong" && n2_32 === "bang")
            || (["chua", "khong"].includes(n32) && ["duoc", "du", "bu"].includes(n2_32)))) {
          lossMark32(i, i + 2);
        }
        if (w32 === "dong" && n32 === "bang" && ["von", "tien"].includes(n2_32)) lossMark32(i, i + 2);
        if (["am", "do"].includes(w32) && raw30 !== "đồ") {
          const e32 = moneyNounEnd32(i + 1);
          if (e32 > 0 && !(w32 === "do" && n32 === "gia" && n2_32 === "dung")) lossMark32(i, e32);
          else if (["so", "ket"].includes(n32)) lossMark32(i, i + 1);
        }
        if (["so", "quy", "ket"].includes(w32) && ["am", "do"].includes(n32)
          && toks[i + 1]?.raw !== "đồ") lossMark32(i, i + 1);
        if (w32 === "loi" && n32 === "nhuan" && ["am", "mong", "thap", "bang"].includes(n2_32)) {
          lossMark32(i, n2_32 === "bang" && ["khong", "0"].includes(n3_32) ? i + 3 : i + 2);
        }
        if (["loi", "lai"].includes(w32) && ["mong", "thap"].includes(n32)
          && raw30 !== "lỗi") lossMark32(i, i + 1);
        if (w32 === "doanh" && n32 === "thu" && ["am", "thap", "mong"].includes(n2_32)) lossMark32(i, i + 2);
        if (w32 === "gia" && n32 === "chet") lossMark32(i, i + 1);
        if (w32 === "gia" && n32 === "re" && ["mat", "beo", "nhu"].includes(n2_32)) lossMark32(i, i + 2);
        if (w32 === "re" && ["mat", "beo"].includes(n32)) lossMark32(i, i + 1);
        if ((w32 === "lao" && n32 === "doc") || (w32 === "tut" && n32 === "doc")) lossMark32(i, i + 1);
        if (w32 === "roi" && n32 === "tu" && n2_32 === "do") lossMark32(i, i + 2);
        if (w32 === "gia" && ["lao", "roi", "tut", "rot"].includes(n32)) lossMark32(i, i + 1);
        if (w32 === "cat" && n32 === "mau") lossMark32(i, i + 1);
        if (w32 === "thua" && ["lo", "thiet", "von", "tien", "loi", "lai"].includes(n32)) lossMark32(i, i + 1);
        if (w32 === "chiu" && (["von", "tien"].includes(n32)
          || (n32 === "lo" && toks[i + 1]?.raw !== "lô"))) lossMark32(i, i + 1);
        if (["bang", "dung"].includes(w32) && n32 === "gia"
          && ["von", "nhap", "goc", "si", "mua"].includes(n2_32)) lossMark32(i, i + 2);
        if (w32 === "gia" && ["nhap", "si"].includes(n32) && draft.type !== "import"
          && !(moneyRe30.test(n2_32) || /^\d{5,}$/.test(n2_32))) lossMark32(i, i + 1);
        // Phu dinh thieu tien: khong/chua (he) (du/bu/duoc/co/thay/
        // sinh/ra/go/lay/thu/ve)* + danh tu tien; thu/ban (ve) khong/
        // chua du bu von cung khung. Chua thu tien la trang thai
        // thanh toan, khong co/du tien khi no that kem khach la slot no.
        if (["khong", "chua", "chang", "cha"].includes(w32)) {
          let k32 = i + 1;
          if (p[k32] === "he") k32++;
          const mids32: string[] = [];
          while (k32 < i + 5 && ["du", "bu", "duoc", "co", "thay", "sinh", "ra", "go", "lay", "thu", "ve"].includes(p[k32] || "")) {
            mids32.push(p[k32]); k32++;
          }
          const e32 = moneyNounEnd32(k32);
          if (mids32.length && e32 > 0 && toks[k32]?.raw !== "lỗi"
            && !(p[k32] === "tien" && p[k32 + 1] === "cong")
            && !(p[k32] === "tien" && mids32.includes("thu"))
            && !(p[k32] === "tien" && debtSlot30)) lossMark32(i, e32);
        }
        if (["thu", "ban", "go", "lay", "ve"].includes(w32) && ["khong", "chua"].includes(n32)) {
          let k32 = i + 2;
          while (k32 < i + 5 && ["du", "bu", "duoc"].includes(p[k32] || "")) k32++;
          const e32 = moneyNounEnd32(k32);
          if (e32 > 0 && !(p[k32] === "tien" && debtSlot30)) lossMark32(i, e32);
        }
        if (["thu", "ban"].includes(w32) && n32 === "ve" && ["khong", "chua"].includes(n2_32)) {
          let k32 = i + 3;
          while (k32 < i + 6 && ["du", "bu", "duoc"].includes(p[k32] || "")) k32++;
          const e32 = moneyNounEnd32(k32);
          if (e32 > 0) lossMark32(i, e32);
        }
        // Ton dong: hang/may/mon/san pham + nam kho/ton/e/u/de lau/
        // lau nam/qua lau/ca nam; nam kho, ton lau/dong/e, kho e/u,
        // e am tran. Dung lau nam (loi phieu) prev dung khong thuoc khung.
        const invHead32 = ["hang", "may", "mon"].includes(w32) || (w32 === "san" && n32 === "pham");
        if (invHead32) {
          const k32 = w32 === "san" ? i + 2 : i + 1;
          if (p[k32] === "nam" && ["kho", "im", "lau"].includes(p[k32 + 1] || "")) {
            lossMark32(i, ["lau", "nam"].includes(p[k32 + 2] || "") ? k32 + 2 : k32 + 1);
          } else if (["ton", "e", "u"].includes(p[k32] || "")) {
            lossMark32(i, ["dong", "am", "lau"].includes(p[k32 + 1] || "") ? k32 + 1 : k32);
          } else if (p[k32] === "dong" && p[k32 + 1] === "kho") lossMark32(i, k32 + 1);
          else if (p[k32] === "de" && p[k32 + 1] === "lau") lossMark32(i, k32 + 1);
          else if (p[k32] === "lau" && ["nam", "ngay", "thang"].includes(p[k32 + 1] || "")) lossMark32(i, k32 + 1);
          else if (p[k32] === "qua" && ["lau", "han"].includes(p[k32 + 1] || "")) lossMark32(i, k32 + 1);
          else if (p[k32] === "ca" && ["nam", "thang"].includes(p[k32 + 1] || "")) lossMark32(i, k32 + 1);
        }
        if (w32 === "nam" && n32 === "kho") lossMark32(i, n2_32 === "lau" ? i + 2 : i + 1);
        if (w32 === "ton" && ["lau", "dong", "e", "qua"].includes(n32)) {
          lossMark32(i, (n32 === "lau" && ["nam", "ngay", "thang"].includes(n2_32))
            || (n32 === "qua" && ["lau", "han"].includes(n2_32)) ? i + 2 : i + 1);
        }
        if (w32 === "kho" && (["e", "u"].includes(n32)
          || (n32 === "dong" && toks[i + 1]?.raw === "đọng"))) lossMark32(i, i + 1);
        if (w32 === "e" && n32 === "am" && n2_32 !== "thanh") lossMark32(i, i + 1);
        if (w32 === "giai" && n32 === "phong"
          && ["von", "tien", "kho", "ton", "hang", "e"].includes(n2_32)) lossMark32(i, i + 2);
        if (["xa", "don", "day", "troi"].includes(w32) && raw30 !== "dây"
          && ["ton", "e", "kho"].includes(n32)) lossMark32(i, i + 1);
        if (w32 === "troi" && ["hang", "may", "mon"].includes(n32)) lossMark32(i, i + 1);
        if (w32 === "thanh" && n32 === "ly" && ["e", "kho", "ton"].includes(n2_32)) lossMark32(i, i + 2);
        if (["dead", "slow", "aged", "stale", "excess"].includes(w32)
          && ["stock", "inventory", "moving", "sale"].includes(n32)) lossMark32(i, i + 1);
        if (["overstock", "unprofitable", "profitless"].includes(w32)) lossMark32(i, i);
        if (["zero", "no", "thin", "low", "negative"].includes(w32) && n32 === "margin") lossMark32(i, i + 1);
        if (w32 === "margin" && ["zero", "thin", "low", "negative"].includes(n32)) lossMark32(i, i + 1);
        if (w32 === "loss" && ["making", "maker"].includes(n32)) lossMark32(i, i + 1);
        if (w32 === "fire" && n32 === "sale") lossMark32(i, i + 1);
      }
      // (8) VONG 32 chung tu no: dau bien lai/chung nhan/hoa don/van
      // ban/ban cam ket/ho so/giay to/so sach/giay/phieu/to/so/don/the
      // + (chung nhan) + (ghi/nhan/ky/lap/cam/vay/muon/hen/tra) + duoi
      // no/vay/muon/nhan tien/cam ket/hen tra tien; dau tran bien lai/
      // chung nhan/hoa don/van ban/ban cam ket/ho so/giay to/so sach
      // quanh ban/phieu la chung tu ngoai slot, dung vai ten mon nhap
      // hoac danh muc quy mua/in truoc tien thi giu. Nhan/ghi nhan/xac
      // nhan/ky nhan no tran, the tra/cam doan/hua/tin nhau/uy tin,
      // cam co/the chap/lam tin/giu giay to, ban-mua chiu, gia han no
      // khong slot no that + khach/SDT thi chan tach moi flow/ep loai.
      {
        const w32 = p[i], n32 = next30(i), n2_32 = p[i + 2] || "";
        for (const seq32 of DOC32) {
          if (!seq32.every((w, j) => p[i + j] === w)) continue;
          let k32 = i + seq32.length;
          if (p[k32] === "chung" && p[k32 + 1] === "nhan") k32 += 2;
          let mid32 = "";
          if (p[k32] === "xac" && p[k32 + 1] === "nhan") { mid32 = "xac nhan"; k32 += 2; }
          else if (["ghi", "nhan", "ky", "lap", "cam", "vay", "muon", "hen", "tra"].includes(p[k32] || "")) {
            mid32 = p[k32]; k32++;
          }
          const tail32 = p[k32] || "";
          const debtTail32 = ["no", "vay", "muon"].includes(tail32)
            || (tail32 === "tien" && ["nhan", "tra"].includes(mid32))
            || (tail32 === "ket" && mid32 === "cam")
            || (tail32 === "tra" && ["hen", "cam"].includes(mid32)
              && !["may", "hang"].includes(p[k32 + 1] || ""))
            || (seq32.join(" ").includes("cam") && ["tra", "thanh", "no"].includes(tail32)
              && p[k32 + 1] !== "may");
          if (debtTail32) { debtMark32(i, k32); continue; }
          const alone32 = ["bien lai", "chung nhan", "hoa don", "van ban",
            "ban cam ket", "ho so", "giay to", "so sach"].includes(seq32.join(" "));
          if (alone32 && !debtSlot30 && !exempt31(i, seq32.length)) {
            const importItem32 = draft.type === "import" && inImportName30(i);
            const cashCat32 = draft.type === "cash" && firstMoney30 > 0 && i < firstMoney30
              && (i === cashCatStart30
                || ["mua", "in", "tien", "phi", "chi", "thu", "khac"].includes(prev30(i)));
            if (!importItem32 && !cashCat32) mark30(i, i + seq32.length - 1);
          }
        }
        if (["lap", "ky", "lam", "viet", "soan", "tao", "ghi"].includes(w32)) {
          const docAfter32 = DOC32.find((seq32) => seq32.length >= 2
            && seq32.every((w, j) => p[i + 1 + j] === w));
          if (docAfter32) debtMark32(i, i + docAfter32.length);
        }
        if (w32 === "nhan" && ["no", "vay", "muon"].includes(n32)) debtMark32(i, i + 1);
        if (["ghi", "ky"].includes(w32) && n32 === "nhan"
          && ["no", "vay", "muon"].includes(n2_32)) debtMark32(i, i + 2);
        if (w32 === "xac" && n32 === "nhan" && ["no", "vay", "muon"].includes(n2_32)) debtMark32(i, i + 2);
        if (w32 === "the" && n32 === "tra"
          && !["quet", "ca", "cham", "tap"].includes(prev30(i))) {
          debtMark32(i, n2_32 === "tien" ? i + 2 : i + 1);
        }
        if (raw30 === "thề" && ["tra", "thanh", "no", "hen"].includes(n32)) debtMark32(i, i + 1);
        if (w32 === "cam" && ["doan", "ket"].includes(n32)) debtMark32(i, i + 1);
        if (w32 === "hua" && ["tra", "hen", "thanh", "no", "mieng"].includes(n32)) debtMark32(i, i + 1);
        if (w32 === "mieng" && n32 === "hua") debtMark32(i, i + 1);
        if (w32 === "tin" && n32 === "nhau") debtMark32(i, i + 1);
        if (w32 === "uy" && n32 === "tin") debtMark32(i, i + 1);
        if (w32 === "danh" && n32 === "du" && ["tra", "hen", "no", "lam"].includes(n2_32)) debtMark32(i, i + 2);
        if (w32 === "cam" && n32 === "co") {
          debtMark32(i, ["may", "hang", "giay", "to", "tien", "vang", "xe"].includes(n2_32) ? i + 2 : i + 1);
        }
        if (w32 === "the" && n32 === "chap") debtMark32(i, i + 1);
        if (w32 === "lam" && n32 === "tin") debtMark32(i, i + 1);
        if (["giu", "de", "dat"].includes(w32)
          && ((n32 === "giay" && n2_32 === "to") || ["cccd", "cmnd", "passport"].includes(n32)
            || (n32 === "ho" && n2_32 === "chieu"))) {
          debtMark32(i, ["giay", "ho"].includes(n32) ? i + 2 : i + 1);
        }
        if (["ban", "mua"].includes(w32) && n32 === "chiu") debtMark32(i, i + 1);
        if (w32 === "no" && ["gac", "treo", "mieng", "mom"].includes(n32)) debtMark32(i, i + 1);
        if (w32 === "gac" && ["no", "so"].includes(n32)) debtMark32(i, i + 1);
        if (w32 === "gia" && n32 === "han" && ["no", "tra", "thanh"].includes(n2_32)) debtMark32(i, i + 2);
        if (w32 === "doi" && ["ngay", "han"].includes(n32)
          && ["tra", "thanh", "no"].includes(n2_32) && p[i + 3] !== "may") debtMark32(i, i + 2);
      }
      // (9) VONG 33 khung lo/ton dong nghia (sua NO-GO checker V32):
      // khong/chua bu noi/het/tron von-tien, thu/lai khong bu noi,
      // e dai co/han/lau/ca nam tran, hang/may/mon/kho cham ban,
      // ton cham va ho cau truc cung vai (ban cham/kho ban/khong
      // troi/khong ai mua/ban mai khong duoc, ton u dong, von ngu/
      // giam/chet, quay cham, ket-quy rong, tham hut, thap hon von).
      // Chi qua khi khoan giam trich dung slot giam (giam 400k e
      // dai co/hang cham ban/khong bu noi von), con lai residual
      // moi flow/ep loai/ADMIN-SALES/co-khong dau, ke ca duoi quy,
      // khung truoc tien quy va ten mon nhap moi ban (exempt31 chi
      // ten catalog that). Giu: may cham (loi phieu), dung lau nam
      // hao pin, BH ca nam, vien kim loai (4), tien mat/quyet the.
      {
        const w33 = p[i], n33 = next30(i), n2_33 = p[i + 2] || "", n3_33 = p[i + 3] || "";
        const moneyEnd33 = (j: number) => {
          if ((p[j] === "loi" && p[j + 1] === "nhuan")
            || (p[j] === "doanh" && p[j + 1] === "thu")
            || (p[j] === "chi" && p[j + 1] === "phi")
            || (p[j] === "gia" && ["von", "nhap", "goc", "si"].includes(p[j + 1] || ""))
            || (p[j] === "tien" && ["von", "mat"].includes(p[j + 1] || ""))
            || (p[j] === "so" && ["quy", "sach"].includes(p[j + 1] || ""))) return j + 1;
          if (["von", "tien", "loi", "lai", "gia", "quy", "chi"].includes(p[j] || "")
            && toks[j]?.raw !== "lỗi") return j;
          return -1;
        };
        // Phu dinh bu von: khong/chua/chang/cha (he) + bu/hoi/lap/
        // trang trai/noi + (noi/duoc/het/tron/xong/xue/du) + danh
        // tu tien; bu/hoi/thu hoi + danh tu + khong/chua + noi/duoc.
        // Chua thu tien la trang thai thanh toan, khong co/du tien
        // khi no that kem khach la slot no (giu nhu V32).
        if (["khong", "chua", "chang", "cha"].includes(w33)) {
          let k33 = i + 1;
          if (p[k33] === "he") k33++;
          const mids33: string[] = [];
          while (k33 < i + 6 && ["bu", "hoi", "lap", "trang", "trai", "noi", "duoc",
            "het", "tron", "xong", "xue", "du", "co", "go", "lay", "thu", "ve"].includes(p[k33] || "")) {
            mids33.push(p[k33]); k33++;
          }
          const e33 = moneyEnd33(k33);
          if (mids33.some((m) => ["bu", "hoi", "lap", "trang", "noi"].includes(m)) && e33 > 0
            && !(p[k33] === "tien" && p[k33 + 1] === "cong")
            && !(p[k33] === "tien" && mids33.includes("thu") && p[k33 + 1] !== "von")
            && !(p[k33] === "tien" && debtSlot30 && p[k33 + 1] !== "von")) lossMark32(i, e33);
        }
        if (["bu", "hoi"].includes(w33) || (w33 === "thu" && n33 === "hoi")) {
          const k33 = w33 === "thu" ? i + 2 : i + 1;
          const e33 = moneyEnd33(k33);
          if (e33 > 0 && ["khong", "chua"].includes(p[e33 + 1] || "")
            && ["noi", "duoc", "xue", "het", "tron"].includes(p[e33 + 2] || "")) lossMark32(i, e33 + 2);
          if (["khong", "chua"].includes(n33) && ["noi", "duoc", "xue"].includes(n2_33)) {
            const e2_33 = moneyEnd33(i + 3);
            if (e2_33 > 0) lossMark32(i, e2_33);
          }
        }
        // E + bo ngu thoi gian/muc do tran: e dai co/han/dai/lau/
        // ca nam/ca thang/mai/hoai/cham/moc/sung/nang/tham, e tu
        // lau, e nhieu thang, e nam kho/bai, e chong cho. Raw e
        // tran (co dau) cung la khung ton; e khong dau chi khi co
        // bo ngu (e = em tat dung mot minh khong chan).
        if (w33 === "e" && prev30(i) !== "cho") {
          const eMod33 = ["dai", "lau", "mai", "hoai", "cham", "moc", "sung", "truong",
            "nang", "tham", "kinh", "am"].includes(n33)
            || (n33 === "ca" && ["nam", "thang", "tuan"].includes(n2_33))
            || (n33 === "tu" && n2_33 === "lau")
            || (n33 === "nhieu" && ["thang", "nam", "ngay"].includes(n2_33))
            || (n33 === "qua" && ["lau", "han"].includes(n2_33))
            || (n33 === "nam" && ["kho", "bai", "im"].includes(n2_33))
            || (n33 === "chong" && n2_33 === "cho")
            || (n33 === "dai" && ["co", "han", "dang", "ngay"].includes(n2_33));
          if (eMod33 && (raw30 === "ế" || !hasDiac33)) {
            lossMark32(i, ["ca", "tu", "nhieu", "qua", "nam", "chong"].includes(n33)
              || (n33 === "dai" && ["co", "han", "dang", "ngay"].includes(n2_33)) ? i + 2 : i + 1);
          } else if (raw30 === "ế" && !discountSlot31(i, 1)
            && !(draft.type === "ticket" && fault30.includes("e"))) mark30(i, i);
        }
        // Cham ban cung vai: hang/may/mon/kho/ton/san pham + cham
        // ban/tieu thu/luan chuyen, cham ban/tieu thu/luan chuyen
        // tran, ban/tieu thu/luan chuyen/xuat + cham. May cham
        // tran la loi phieu (may cham hao pin) giu.
        const invHead33 = ["hang", "may", "mon", "kho", "ton"].includes(w33)
          || (w33 === "san" && n33 === "pham") || (w33 === "phu" && n33 === "kien");
        if (invHead33) {
          const k33 = ["san", "phu"].includes(w33) ? i + 2 : i + 1;
          if (p[k33] === "cham" && ["ban", "tieu", "luan", "xuat", "troi"].includes(p[k33 + 1] || "")) {
            lossMark32(i, p[k33 + 1] === "tieu" && p[k33 + 2] === "thu" ? k33 + 2
              : p[k33 + 1] === "luan" && p[k33 + 2] === "chuyen" ? k33 + 2 : k33 + 1);
          } else if (p[k33] === "cham" && w33 !== "may") lossMark32(i, k33);
          else if (p[k33] === "ban" && p[k33 + 1] === "cham") lossMark32(i, k33 + 1);
          else if (p[k33] === "kho" && ["ban", "troi", "tieu"].includes(p[k33 + 1] || "")
            && (toks[k33]?.raw === "khó" || !hasDiac33)) lossMark32(i, k33 + 1);
          else if (["khong", "chua"].includes(p[k33] || "") && ["troi", "chay"].includes(p[k33 + 1] || "")
            && !(draft.type === "ticket" && fault30.includes(p.slice(i, k33 + 2).join(" ")))) lossMark32(i, k33 + 1);
          else if (p[k33] === "nam" && ["bai", "day"].includes(p[k33 + 1] || "")
            && (toks[k33]?.raw === "nằm" || !hasDiac33)) lossMark32(i, k33 + 1);
          else if (p[k33] === "de" && ["kho", "ton", "e"].includes(p[k33 + 1] || "")) lossMark32(i, k33 + 1);
          else if (p[k33] === "cat" && ["kho", "ton"].includes(p[k33 + 1] || "")) lossMark32(i, k33 + 1);
          else if (p[k33] === "u" && ["dong", "ton"].includes(p[k33 + 1] || "")) lossMark32(i, k33 + 1);
          else if (p[k33] === "ton" && ["dong", "u", "cham", "e"].includes(p[k33 + 1] || "")) lossMark32(i, k33 + 1);
          else if (p[k33] === "dong" && toks[k33]?.raw === "đọng") lossMark32(i, k33);
        }
        if (w33 === "cham" && ["ban", "troi", "xuat"].includes(n33)) lossMark32(i, i + 1);
        if (w33 === "cham" && ((n33 === "tieu" && n2_33 === "thu") || (n33 === "luan" && n2_33 === "chuyen"))) lossMark32(i, i + 2);
        if (["ban", "xuat"].includes(w33) && n33 === "cham") lossMark32(i, i + 1);
        if (((w33 === "tieu" && n33 === "thu") || (w33 === "luan" && n33 === "chuyen")) && n2_33 === "cham") lossMark32(i, i + 2);
        if (w33 === "kho" && ["ban", "troi", "tieu"].includes(n33)
          && (raw30 === "khó" || !hasDiac33)) lossMark32(i, i + 1);
        // Khong troi/chay, khong ai mua, ban mai/hoai khong duoc,
        // mai/hoai khong ban duoc, khong/chua ban duoc/noi, ban
        // khong noi: y ton chua co slot giam la residual. May
        // khong chay trong loi phieu giu qua fault30.
        if (["khong", "chua", "chang"].includes(w33)
          && (["troi", "chay"].includes(n33)
            || (n33 === "ai" && n2_33 === "mua")
            || (n33 === "nguoi" && n2_33 === "mua")
            || (n33 === "ban" && ["duoc", "noi", "xong", "het", "troi"].includes(n2_33)))
          && !(draft.type === "ticket" && fault30.includes(p.slice(i, i + 3).join(" ")))) {
          lossMark32(i, ["ai", "nguoi", "ban"].includes(n33) ? i + 2 : i + 1);
        }
        if (w33 === "ban" && ["mai", "hoai"].includes(n33)
          && ["khong", "chua"].includes(n2_33)
          && ["duoc", "xong", "troi", "het", "noi"].includes(n3_33)) lossMark32(i, i + 3);
        if (["mai", "hoai"].includes(w33) && ["khong", "chua"].includes(n33)
          && n2_33 === "ban" && ["duoc", "xong", "noi"].includes(n3_33)) lossMark32(i, i + 3);
        if (w33 === "ban" && ["khong", "chua"].includes(n33) && ["noi", "duoc", "xong"].includes(n2_33)) lossMark32(i, i + 2);
        // Ton u dong/dong hang-kho (raw dong), nam bai tran.
        if (w33 === "ton" && ["cham", "u"].includes(n33)) lossMark32(i, n2_33 === "dong" ? i + 2 : i + 1);
        if (w33 === "u" && ["dong", "ton", "hang", "kho", "von", "tien"].includes(n33)) lossMark32(i, i + 1);
        if (w33 === "dong" && raw30 === "đọng" && ["hang", "kho", "ton"].includes(n33)) lossMark32(i, i + 1);
        if (w33 === "nam" && n33 === "bai" && (raw30 === "nằm" || !hasDiac33)) lossMark32(i, i + 1);
        if (w33 === "kho" && ["ton", "cham"].includes(n33)) {
          lossMark32(i, n33 === "cham" && n2_33 === "ban" ? i + 2 : i + 1);
        }
        // Von/tien ngu/gam/chet/ket cung/dong cung/u dong, giam/
        // chon von-tien-hang, quay cham/khong noi: von bi giam
        // trong kho cung khung. Giam gia (dau giam + gia) la slot
        // giam, khong thuoc khung giam von.
        if (["von", "tien"].includes(w33)
          && (["ngu", "chet", "giam"].includes(n33)
            || (["ket", "dong"].includes(n33) && n2_33 === "cung")
            || (n33 === "u" && n2_33 === "dong")
            || (n33 === "nam" && ["chet", "ngu"].includes(n2_33))
            || (n33 === "bi" && ["giam", "ket", "chon"].includes(n2_33)))) {
          lossMark32(i, ["cung", "dong", "chet", "ngu", "giam", "ket", "chon"].includes(n2_33)
            && ["ket", "dong", "u", "nam", "bi"].includes(n33) ? i + 2 : i + 1);
        }
        if (["giam", "chon"].includes(w33) && ["von", "tien", "hang"].includes(n33)
          && !(w33 === "giam" && raw30 === "giảm" && discount30 > 0)) lossMark32(i, i + 1);
        if (["von", "tien"].includes(w33) && n33 === "quay"
          && ["cham", "khong", "chua"].includes(n2_33)) lossMark32(i, i + 2);
        if (w33 === "quay" && ((n33 === "vong" && ["cham", "khong", "chua"].includes(n2_33))
          || n33 === "cham")) lossMark32(i, n33 === "vong" ? i + 2 : i + 1);
        // Ket/quy rong/trong/can, tham hut/tham von, thap/re hon
        // von-gia nhap, khong/chua bang von, gia beo/mem.
        if (["ket", "quy"].includes(w33)
          && (["rong", "can"].includes(n33)
            || (n33 === "trong" && (toks[i + 1]?.raw === "trống"
              || (!hasDiac33 && !["thang", "nam", "ngay", "tuan"].includes(n2_33))))
            || (n33 === "het" && n2_33 === "sach"))) {
          lossMark32(i, n33 === "het" ? i + 2 : i + 1);
        }
        if (w33 === "tham" && (n33 === "hut" || ["von", "tien", "loi", "lai"].includes(n33))) {
          lossMark32(i, n33 === "hut" && ["von", "tien"].includes(n2_33) ? i + 2 : i + 1);
        }
        if (["thap", "re"].includes(w33) && n33 === "hon") {
          const e33 = moneyEnd33(i + 2);
          if (e33 > 0) lossMark32(i, e33);
        }
        if (["khong", "chua"].includes(w33) && n33 === "bang") {
          const e33 = moneyEnd33(i + 2);
          if (e33 > 0) lossMark32(i, e33);
        }
        if (w33 === "gia" && ["beo", "mem"].includes(n33)) lossMark32(i, i + 1);
        if (["unsold", "stagnant", "aging", "ageing", "slow"].includes(w33)
          && ["stock", "inventory", "seller", "selling", "moving"].includes(n33)) lossMark32(i, i + 1);
        if (["clearance", "liquidation"].includes(w33)) lossMark32(i, i);
      }
      // (10) VONG 33 chung tu/no dong nghia (sua NO-GO checker
      // V32): so/bang/danh sach + theo doi/ghi chep/ke + no/tien/
      // cong no, bang no, ung tien (truoc/mat), no cu/ton/dong/
      // ket/lau ngay/dai, no tien mat/hang/may, du no/so du no va
      // ho cau truc cung vai (theo doi no tran, ke khai/liet ke
      // no, khoan no, cong no, tien no, vay/muon tien-no, tra dan/
      // nhieu dot, ky/ghi vao so, outstanding/overdue debt, on
      // credit, installment). Khong slot no that + khach/SDT thi
      // chan tach moi flow/ep loai/ADMIN-SALES/co-khong dau, khong
      // nhap tra du/phieu/nhap/chi ke ca khung truoc tien quy va
      // ten mon nhap moi ban. Giu: no that kem khach/SDT (debtSlot
      // 30), so tay/bang gia/danh sach khach-san pham, tam ung
      // luong + ung tien luong dung vai danh muc quy truoc tien,
      // but cam ung/ung dung, so du quy/ket, tra du no (du = du).
      {
        const w33 = p[i], n33 = next30(i), n2_33 = p[i + 2] || "", n3_33 = p[i + 3] || "";
        const debtNounEnd33 = (j: number) => {
          if (p[j] === "cong" && p[j + 1] === "no") return j + 1;
          if (p[j] === "khoan" && ["no", "vay", "muon", "ung"].includes(p[j + 1] || "")) return j + 1;
          if (["no", "vay", "muon", "tien"].includes(p[j] || "")) return j;
          return -1;
        };
        // Dau chung tu + (theo doi/ghi chep/ke/ghi/luu/quan ly/
        // cam ket/xac nhan/nhan/ky/hen/ung) + duoi no/cong no/vay/
        // muon/tien, hoac dau + duoi no truc tiep (bang no, danh
        // sach no, so cong no). Bang = bang (bang tien mat) va
        // so = so (so tien) khong thuoc khung khi khong co duoi no.
        const docHeads33: string[][] = [
          ["danh", "sach"], ["quyen", "so"], ["cuon", "so"],
          ["chung", "tu"], ["hop", "dong"], ["thoa", "thuan"],
          ["bang"], ["so"], ["to"], ["phieu"], ["giay"], ["tep"],
        ];
        for (const seq33 of docHeads33) {
          if (!seq33.every((w, j) => p[i + j] === w)) continue;
          if (seq33[0] === "bang" && raw30 === "bằng") continue;
          let k33 = i + seq33.length;
          let mid33 = false;
          if ((p[k33] === "theo" && p[k33 + 1] === "doi")
            || (p[k33] === "ghi" && p[k33 + 1] === "chep")
            || (p[k33] === "quan" && p[k33 + 1] === "ly")
            || (p[k33] === "cam" && p[k33 + 1] === "ket")
            || (p[k33] === "xac" && p[k33 + 1] === "nhan")) { mid33 = true; k33 += 2; }
          else if (["ke", "ghi", "luu", "nhan", "ky", "hen", "ung", "lap"].includes(p[k33] || "")) {
            mid33 = true; k33++;
          }
          const e33 = debtNounEnd33(k33);
          if (e33 > 0 && (mid33 || p[k33] !== "tien")) debtMark32(i, e33);
        }
        if ((w33 === "theo" && n33 === "doi") || (w33 === "ghi" && n33 === "chep")) {
          const e33 = debtNounEnd33(i + 2);
          if (e33 > 0) debtMark32(i, e33);
        }
        if (((w33 === "ke" && n33 === "khai") || (w33 === "liet" && n33 === "ke")
          || (w33 === "thong" && n33 === "ke"))) {
          const e33 = debtNounEnd33(i + 2);
          if (e33 > 0 && p[i + 2] !== "tien") debtMark32(i, e33);
        }
        // Ung tien/truoc/khoan/von, tam ung tien, ung truoc tien,
        // cho/xin ung: khong slot no that thi residual. Cam ung
        // (but cam ung) va ung dung khong thuoc khung; ung tien
        // luong dung vai danh muc quy truoc khoan tien giu nhu
        // tam ung luong.
        if (w33 === "ung" && prev30(i) !== "cam"
          && (["tien", "truoc", "khoan", "von"].includes(n33)
            || (n33 === "mat" && raw30 === "ứng"))) {
          const end33 = n33 === "truoc" && ["tien", "mat"].includes(n2_33) ? i + 2
            : n33 === "tien" && ["truoc", "mat"].includes(n2_33) ? i + 2 : i + 1;
          const cashCatUng33 = draft.type === "cash" && firstMoney30 > 0 && i < firstMoney30
            && p.slice(end33 + 1, firstMoney30).some((w) => ["luong", "nhan"].includes(w));
          if (!cashCatUng33) debtMark32(i, end33);
        }
        if (["cho", "xin"].includes(w33) && n33 === "ung"
          && ["tien", "truoc", "khoan"].includes(n2_33)) debtMark32(i, i + 2);
        // No + bo ngu trang thai (cu/ton/dong/ket/lau/dai/qua han/
        // xau/kho doi/chua tra...), no tien + danh tu, no hang/may,
        // ton/dong/ket no, no chua tra/thanh toan, con no lai.
        if (w33 === "no") {
          if (["cu", "ton", "dai", "xau", "treo", "gac", "mieng", "mom"].includes(n33)) debtMark32(i, i + 1);
          else if (n33 === "dong" && toks[i + 1]?.raw !== "đóng") debtMark32(i, i + 1);
          else if (n33 === "ket" && toks[i + 1]?.raw !== "kết") debtMark32(i, i + 1);
          else if (n33 === "lau" && ["ngay", "nam", "thang"].includes(n2_33)) debtMark32(i, i + 2);
          else if (n33 === "lau") debtMark32(i, i + 1);
          else if (n33 === "qua" && n2_33 === "han") debtMark32(i, i + 2);
          else if (n33 === "keo" && n2_33 === "dai") debtMark32(i, i + 2);
          else if (n33 === "trien" && n2_33 === "mien") debtMark32(i, i + 2);
          else if (n33 === "kho" && ["doi", "thu"].includes(n2_33)
            && (toks[i + 1]?.raw === "khó" || !hasDiac33)) debtMark32(i, i + 2);
          else if (n33 === "tien" && ["mat", "hang", "may", "sua", "phieu", "don", "cong"].includes(n2_33)) debtMark32(i, i + 2);
          else if (["hang", "may"].includes(n33)) debtMark32(i, i + 1);
          else if (n33 === "chua" && ["tra", "thanh", "thu", "doi", "xong", "het"].includes(n2_33)) {
            debtMark32(i, n2_33 === "thanh" && n3_33 === "toan" ? i + 3 : i + 2);
          } else if (n33 === "con" && n2_33 === "lai") debtMark32(i, i + 2);
          else if (n33 === "ton" && n2_33 === "dong") debtMark32(i, i + 2);
        }
        if (["ton", "dong", "ket"].includes(w33) && n33 === "no"
          && !(w33 === "dong" && raw30 === "đóng") && !(w33 === "ket" && raw30 === "kết")) debtMark32(i, i + 1);
        if (w33 === "chua" && ["tra", "thanh"].includes(n33)
          && (n2_33 === "no" || (n33 === "thanh" && n2_33 === "toan" && n3_33 === "no"))) {
          debtMark32(i, n33 === "thanh" ? i + 3 : i + 2);
        }
        // Du no/so du no/du cong no/ton du no: du = du (tra du no)
        // va so du quy/ket/tai khoan khong thuoc khung.
        if (w33 === "du" && raw30 !== "đủ" && prev30(i) !== "tra"
          && (n33 === "no" || (n33 === "cong" && n2_33 === "no"))) {
          debtMark32(i, n33 === "cong" ? i + 2 : n2_33 === "cu" ? i + 2 : i + 1);
        }
        if (w33 === "so" && n33 === "du" && (n2_33 === "no" || (n2_33 === "cong" && n3_33 === "no"))) {
          debtMark32(i, n2_33 === "cong" ? i + 3 : i + 2);
        }
        // Cong no/khoan no/tien no-vay-muon tran quanh ban/phieu/
        // nhap/quy la y no ngoai slot; no that kem khach giu.
        if (w33 === "cong" && n33 === "no") debtMark32(i, i + 1);
        if (w33 === "khoan" && ["no", "vay", "muon", "ung"].includes(n33)) debtMark32(i, i + 1);
        if (w33 === "tien" && ["no", "vay", "muon"].includes(n33)) debtMark32(i, i + 1);
        if (["vay", "muon"].includes(w33)
          && ["tien", "no", "nong", "tam", "lai", "ngoai"].includes(n33)) debtMark32(i, i + 1);
        if (w33 === "vay" && n33 === "ben" && n2_33 === "ngoai") debtMark32(i, i + 2);
        if (["cho"].includes(w33) && ["vay", "muon", "no", "chiu", "ung"].includes(n33)) debtMark32(i, i + 1);
        // Tra/thanh toan dan/tu tu/nhieu dot-ky/tung phan, truoc
        // tra sau tran, ky/ghi (vao) so (no): tra may phieu va
        // ghi so quy giu.
        if (["tra", "thanh"].includes(w33)) {
          const k33 = w33 === "thanh" && n33 === "toan" ? i + 2 : i + 1;
          if (["dan", "gop", "cham", "sau"].includes(p[k33] || "")
            && !(p[k33] === "sau" && draft.type === "ticket" && prev30(i) === "hen")
            // Nhan gia khach tra sau + khoan tien trong phieu/dich
            // vu la slot nhan da trich (khong thanh gia khach/no),
            // khac khung tra sau duoi ban may/phu kien tran.
            && !(p[k33] === "sau" && prev30(i) === "khach"
              && ["ticket", "sale-accessory"].includes(draft.type)
              && (moneyRe30.test(p[k33 + 1] || "") || /^\d{5,}$/.test(p[k33 + 1] || "")))) debtMark32(i, k33);
          else if (p[k33] === "tu" && p[k33 + 1] === "tu") debtMark32(i, k33 + 1);
          else if (p[k33] === "nhieu" && ["dot", "ky", "lan"].includes(p[k33 + 1] || "")) debtMark32(i, k33 + 1);
          else if (p[k33] === "tung" && ["phan", "dot", "ky"].includes(p[k33 + 1] || "")) debtMark32(i, k33 + 1);
        }
        if (w33 === "truoc" && n33 === "tra" && n2_33 === "sau") debtMark32(i, i + 2);
        if (["ky", "ghi"].includes(w33)) {
          const k33 = n33 === "vao" ? i + 2 : i + 1;
          if (p[k33] === "so" && p[k33 + 1] !== "quy" && p[k33 + 1] !== "tay") {
            debtMark32(i, p[k33 + 1] === "no" ? k33 + 1 : k33);
          }
        }
        if (["outstanding", "overdue", "bad"].includes(w33) && ["debt", "balance"].includes(n33)) debtMark32(i, i + 1);
        if (w33 === "debt" && ["ledger", "book", "record"].includes(n33)) debtMark32(i, i + 1);
        if (w33 === "on" && n33 === "credit") debtMark32(i, i + 1);
        if (w33 === "credit" && ["terms", "sale"].includes(n33)) debtMark32(i, i + 1);
        if (["installment", "installments", "bnpl", "iou"].includes(w33)) debtMark32(i, i);
        if (w33 === "deferred" && n33 === "payment") debtMark32(i, i + 1);
        if (w33 === "buy" && n33 === "now" && n2_33 === "pay" && n3_33 === "later") debtMark32(i, i + 3);
      }
      // (11) VONG 34 khung lo/ton tong/day hang + nam/trung ke lau
      // (sua NO-GO checker V33): dong tu tong/day/xa/don/giai phong/
      // thanh ly + (nhanh/gap/het/sach/di/khu/ra/dep) + hang/may/
      // mon/kho/ton, tong/day + bo ngu tran; nam/tren/de/o/dat/xep
      // + ke/quay/tu/ngan keo (+ lau/ca nam), ke/quay/tu + lau,
      // trung (bay)/bay + lau, nam/de trung. Chi qua khi khoan
      // giam trich dung slot giam (giam 400k tong hang/nam ke lau/
      // trung lau), con lai residual moi flow/ep loai/ADMIN-SALES/
      // co-khong dau ke ca duoi quy, khung truoc tien quy va ten
      // mon nhap moi ban (exempt31 chi ten catalog that). Giu: day
      // sac (raw day), tong hop/tong hang (raw tong), ke/tu/quay
      // trung bay dung vai dau mon nhap/danh muc quy truoc tien/
      // ten catalog, vien kim loai + bien the (4), giam co khoan.
      {
        const w34 = p[i], n34 = next30(i), n2_34 = p[i + 2] || "";
        const pushHead34 = (["tong", "day", "xa", "don"].includes(w34)
          && raw30 !== "dây" && !(w34 === "tong" && raw30 === "tổng"))
          || (w34 === "giai" && n34 === "phong")
          || (w34 === "thanh" && n34 === "ly");
        if (pushHead34) {
          let k34 = i + (["giai", "thanh"].includes(w34) ? 2 : 1);
          const mods34: string[] = [];
          while (k34 < i + 6 && ["nhanh", "gap", "het", "sach", "di", "khu",
            "ra", "luon", "bot", "dep"].includes(p[k34] || "")) {
            mods34.push(p[k34]); k34++;
          }
          if (["hang", "may", "mon", "kho", "ton", "e"].includes(p[k34] || "")) {
            lossMark32(i, p[k34 + 1] === "ton" || p[k34 + 1] === "dong" ? k34 + 1 : k34);
          } else if (["tong", "day"].includes(w34) && mods34.length) lossMark32(i, k34 - 1);
        }
        const shelfEnd34 = (j: number) => {
          if (["ke", "quay"].includes(p[j] || "")) return j;
          if (p[j] === "tu" && p[j + 1] !== "lanh") return j;
          if (p[j] === "ngan" && p[j + 1] === "keo") return j + 1;
          return -1;
        };
        if (["nam", "tren", "de", "o", "dat", "xep"].includes(w34)
          && (w34 !== "nam" || raw30 === "nằm" || !hasDiac33)) {
          const e34 = shelfEnd34(i + 1);
          if (e34 > 0) {
            const lau34 = ["lau", "mai", "hoai"].includes(p[e34 + 1] || "")
              || (p[e34 + 1] === "ca" && ["nam", "thang", "tuan"].includes(p[e34 + 2] || ""));
            if (lau34) lossMark32(i, p[e34 + 1] === "ca" ? e34 + 2 : e34 + 1);
            else if (["nam", "tren"].includes(w34)) lossMark32(i, e34);
          }
          if (["nam", "de"].includes(w34) && n34 === "trung") {
            lossMark32(i, n2_34 === "bay" ? i + 2 : i + 1);
          }
        }
        if (["ke", "quay"].includes(w34) && ["lau", "mai", "hoai"].includes(n34)) lossMark32(i, i + 1);
        if (w34 === "tu" && n34 === "lau" && prev30(i) !== "de") lossMark32(i, i + 1);
        if (w34 === "trung" || (w34 === "bay" && (raw30 === "bày"
          || (!hasDiac33 && ["lau", "hang", "ban"].includes(n34))))) {
          const end34 = w34 === "trung" && n34 === "bay" ? i + 1 : i;
          const lau34 = ["lau", "mai", "hoai"].includes(p[end34 + 1] || "")
            || (p[end34 + 1] === "ca" && ["nam", "thang"].includes(p[end34 + 2] || ""));
          const furnAt34 = w34 === "bay" && prev30(i) === "trung" ? i - 1 : i;
          const furnHead34 = ["ke", "tu", "quay"].includes(p[furnAt34 - 1] || "")
            && (inImportName30(furnAt34 - 1)
              || (draft.type === "cash" && firstMoney30 > 0 && furnAt34 < firstMoney30)
              || nameHas30(furnAt34 - 1, end34 + 2 - furnAt34));
          if (!furnHead34) lossMark32(i, lau34 ? (p[end34 + 1] === "ca" ? end34 + 2 : end34 + 1) : end34);
        }
      }
      // (12) VONG 34 chung tu/no de lai no/mua thieu/thieu no/cam
      // may/so tong hop no/ung hang (sua NO-GO checker V33): de/
      // treo/gac (lai) + (khoan) no, no + de/treo/gac lai, mua/
      // ban/lay/cho/giao + thieu, thieu + no/tien/lai, con/dang/
      // van thieu, cam/dat cam/the + may/do/giay to, dau so/bang/
      // danh sach + tong hop/thong ke/liet ke/ke khai + no/cong
      // no, ung/tam ung/cho-xin ung + hang/may/phu kien/linh kien/
      // mon. Khong slot no that + khach/SDT thi chan tach moi flow/
      // ep loai/ADMIN-SALES/co-khong dau, khong nhap tra du/phieu/
      // nhap/chi ke ca khung truoc tien quy va ten mon nhap moi
      // ban. Giu: no that kem khach/SDT (debtSlot30), de lai may/
      // SDT phieu, but cam ung/cam bien, tam ung luong/ung tien
      // luong danh muc quy, phan thieu tien thu no dung vai, quet
      // the (raw the), vien kim loai + bien the (4).
      {
        const w34 = p[i], n34 = next30(i), n2_34 = p[i + 2] || "", n3_34 = p[i + 3] || "";
        const debtTailEnd34 = (j: number) => {
          if (p[j] === "cong" && p[j + 1] === "no") return j + 1;
          if (p[j] === "khoan" && ["no", "vay", "muon"].includes(p[j + 1] || "")) return j + 1;
          if (["no", "vay", "muon"].includes(p[j] || "")) return j;
          return -1;
        };
        if (["de", "treo", "gac"].includes(w34)) {
          let k34 = i + 1;
          if (p[k34] === "lai") k34++;
          const e34 = debtTailEnd34(k34);
          if (e34 > 0) debtMark32(i, e34);
          else if (w34 === "de" && n34 === "no" && n2_34 === "lai") debtMark32(i, i + 2);
        }
        if (w34 === "no" && ["de", "treo", "gac"].includes(n34) && n2_34 === "lai") debtMark32(i, i + 2);
        if (["mua", "ban", "lay", "cho", "giao"].includes(w34) && n34 === "thieu") {
          debtMark32(i, ["lai", "no", "tien", "truoc"].includes(n2_34) ? i + 2 : i + 1);
        }
        if (w34 === "thieu" && ["no", "lai"].includes(n34) && prev30(i) !== "phan") debtMark32(i, i + 1);
        if (w34 === "thieu" && n34 === "tien" && prev30(i) !== "phan"
          && !(draft.type === "cash" && firstMoney30 > 0 && i < firstMoney30)) debtMark32(i, i + 1);
        if (["con", "dang", "van"].includes(w34) && n34 === "thieu") {
          debtMark32(i, ["no", "lai", "tien"].includes(n2_34) ? i + 2 : i + 1);
        }
        const pawnObj34 = (j: number) => {
          if (["may", "do", "hang", "vang", "xe", "cccd", "cmnd"].includes(p[j] || "")) return j;
          if (p[j] === "giay" && p[j + 1] === "to") return j + 1;
          if (p[j] === "ho" && p[j + 1] === "chieu") return j + 1;
          return -1;
        };
        if (w34 === "cam" && prev30(i) !== "but" && (raw30 === "cầm" || !hasDiac33)) {
          const e34 = pawnObj34(i + 1);
          if (e34 > 0) debtMark32(i, e34);
        }
        if (w34 === "dat" && n34 === "cam" && (toks[i + 1]?.raw === "cầm" || !hasDiac33)) {
          const e34 = pawnObj34(i + 2);
          debtMark32(i, e34 > 0 ? e34 : i + 1);
        }
        if (w34 === "the" && (raw30 === "thế" || !hasDiac33) && prev30(i) !== "quet") {
          const e34 = pawnObj34(i + 1);
          if (e34 > 0) debtMark32(i, e34);
        }
        const docHeads34: string[][] = [
          ["danh", "sach"], ["quyen", "so"], ["cuon", "so"], ["chung", "tu"],
          ["bang"], ["so"], ["to"], ["phieu"], ["giay"], ["tep"], ["file"],
        ];
        for (const seq34 of docHeads34) {
          if (!seq34.every((w, j) => p[i + j] === w)) continue;
          if (seq34[0] === "bang" && raw30 === "bằng") continue;
          let k34 = i + seq34.length;
          if (p[k34] === "ke" && p[k34 + 1] === "tong") k34++;
          if ((p[k34] === "tong" && p[k34 + 1] === "hop")
            || (p[k34] === "thong" && p[k34 + 1] === "ke")
            || (p[k34] === "liet" && p[k34 + 1] === "ke")
            || (p[k34] === "ke" && p[k34 + 1] === "khai")) k34 += 2;
          else continue;
          const e34 = debtTailEnd34(k34);
          if (e34 > 0) debtMark32(i, e34);
        }
        if ((w34 === "tong" && n34 === "hop") || (w34 === "thong" && n34 === "ke")
          || (w34 === "liet" && n34 === "ke")) {
          const e34 = debtTailEnd34(i + 2);
          if (e34 > 0) debtMark32(i, e34);
        }
        const advObj34 = (j: number) => {
          if (["hang", "may", "mon", "do"].includes(p[j] || "")) return j;
          if (p[j] === "phu" && p[j + 1] === "kien") return j + 1;
          if (p[j] === "linh" && p[j + 1] === "kien") return j + 1;
          if (p[j] === "san" && p[j + 1] === "pham") return j + 1;
          return -1;
        };
        if (w34 === "ung" && prev30(i) !== "cam") {
          let e34 = advObj34(i + 1);
          if (e34 < 0 && n34 === "truoc") e34 = advObj34(i + 2);
          if (e34 > 0) debtMark32(i, e34);
        }
        if (["tam", "cho", "xin"].includes(w34) && n34 === "ung") {
          let e34 = advObj34(i + 2);
          if (e34 < 0 && n2_34 === "truoc") e34 = advObj34(i + 3);
          if (e34 > 0) debtMark32(i, e34);
        }
        void n3_34;
      }
      // (13) VONG 35 khung lo/ton thai/quang hang, trong kho,
      // trong/goc kho lau, ke ca nam (sua NO-GO checker V34):
      // dong tu thai/quang/vut/nem/hat/loai bo + (mod) + hang/
      // may/mon/kho/ton, hang/may + thai/quang, trong (raw
      // trong hoac cau khong dau) + kho/ke/quay/tu va kho/ke
      // trong, noi (ke/quay/tu/ngan keo/kho/goc/bai) + bo ngu
      // lau/mai/hoai/ca nam/ca thang/tu lau/nhieu thang, gioi tu
      // trong/goc/duoi/sau + noi (+ lau), cat/bo/giu/de/o/dat/
      // xep + noi + lau. Chi qua khi khoan giam trich dung slot
      // giam (giam 400k thai hang/trong kho/ke ca nam), con lai
      // residual moi flow/ep loai/ADMIN-SALES/co-khong dau ke ca
      // duoi quy, khung truoc tien quy va ten mon nhap moi ban
      // (exempt31 chi ten catalog that). Giu vien kim loai +
      // bien the (4), ke trung bay dung vai dau mon/danh muc,
      // giam co khoan.
      {
        const w35 = p[i], n35 = next30(i), n2_35 = p[i + 2] || "";
        const goodsEnd35 = (j: number) => {
          if (["hang", "may", "mon", "kho", "ton"].includes(p[j] || "")) return j;
          if ((p[j] === "san" && p[j + 1] === "pham")
            || (p[j] === "phu" && p[j + 1] === "kien")
            || (p[j] === "linh" && p[j + 1] === "kien")) return j + 1;
          return -1;
        };
        const placeEnd35 = (j: number) => {
          if (["ke", "quay", "kho", "goc", "bai"].includes(p[j] || "")) return j;
          if (p[j] === "tu" && p[j + 1] !== "lanh") return j;
          if (p[j] === "ngan" && p[j + 1] === "keo") return j + 1;
          return -1;
        };
        const durEnd35 = (j: number) => {
          if (["lau", "mai", "hoai"].includes(p[j] || "")) return j;
          if (p[j] === "ca" && ["nam", "thang", "tuan"].includes(p[j + 1] || "")) return j + 1;
          if (p[j] === "tu" && p[j + 1] === "lau") return j + 1;
          if (p[j] === "nhieu" && ["thang", "nam", "ngay", "tuan"].includes(p[j + 1] || "")) return j + 1;
          if (p[j] === "qua" && ["lau", "han"].includes(p[j + 1] || "")) return j + 1;
          if (p[j] === "dai" && ["han", "ngay"].includes(p[j + 1] || "")) return j + 1;
          return -1;
        };
        const disp35 = ["thai", "quang", "vut", "nem", "hat"].includes(w35)
          || (w35 === "loai" && ["bo", "tru"].includes(n35));
        if (disp35) {
          let k35 = i + (w35 === "loai" ? 2 : 1);
          const mods35: string[] = [];
          while (k35 < i + 6 && ["nhanh", "gap", "het", "sach", "di", "ra",
            "luon", "bot", "dep", "khu", "loai"].includes(p[k35] || "")) {
            mods35.push(p[k35]); k35++;
          }
          const e35 = goodsEnd35(k35);
          if (e35 > 0) lossMark32(i, e35);
          else if (mods35.length) lossMark32(i, k35 - 1);
          else if (["thai", "quang", "vut"].includes(w35)) lossMark32(i, i);
        }
        if (w35 === "bo" && ["hang", "ton", "kho"].includes(n35)) lossMark32(i, i + 1);
        const gHead35 = goodsEnd35(i);
        if (gHead35 > 0 && ["thai", "quang", "vut"].includes(p[gHead35 + 1] || "")) {
          lossMark32(i, gHead35 + 1);
        }
        if (["dump", "discard", "dispose"].includes(w35)
          && ["stock", "inventory", "goods"].includes(n35)) lossMark32(i, i + 1);
        // Trong kho/ke/quay/tu: raw trong la khung ton trong;
        // cau khong dau trong + noi mo ho trong/trong thi chan
        // hoi ro (fail-safe). Noi + trong cung khung.
        if (w35 === "trong" && (raw30 === "trống" || !hasDiac33)) {
          const e35 = placeEnd35(i + 1);
          if (e35 > 0) lossMark32(i, e35);
          else if (n35 === "tron") lossMark32(i, i + 1);
        }
        const pl35 = placeEnd35(i);
        if (pl35 > 0) {
          const d35 = durEnd35(pl35 + 1);
          if (d35 > 0) lossMark32(i, d35);
          if (p[pl35 + 1] === "trong"
            && (toks[pl35 + 1]?.raw === "trống"
              || (!hasDiac33 && !["thang", "nam", "ngay", "tuan"].includes(p[pl35 + 2] || "")))) {
            lossMark32(i, pl35 + 1);
          }
        }
        // Gioi tu trong/goc/duoi/sau + noi (+ bo ngu lau): trong
        // kho lau, goc kho lau, trong goc, duoi kho ca nam.
        if (["trong", "goc", "duoi", "sau"].includes(w35)
          && !(w35 === "trong" && raw30 === "trống")) {
          const e35 = placeEnd35(i + 1);
          if (e35 > 0) {
            const d35 = durEnd35(e35 + 1);
            lossMark32(i, d35 > 0 ? d35 : e35);
          }
        }
        if (["cat", "bo", "giu", "de", "o", "dat", "xep", "nam", "tren"].includes(w35)
          && (w35 !== "nam" || raw30 === "nằm" || !hasDiac33)) {
          const e35 = placeEnd35(i + 1);
          if (e35 > 0) {
            const d35 = durEnd35(e35 + 1);
            if (d35 > 0) lossMark32(i, d35);
          }
        }
        void n2_35;
      }
      // (14) VONG 35 chung tu/no no doi lai/chong no/tra-thanh
      // toan-dua-thu thieu/dat coc-coc may/gui may lai/cam ho
      // may/ung + danh tu mon cu the/so cai no (sua NO-GO
      // checker V34): doi/hoan/gian/chong/goi/dao/keo + no va
      // no + doi/hoan/gian/chong (+ lai/chat), tra/thanh toan/
      // dua/thu/nhan/dong/nop/gop + thieu/hut/chua-du, dat coc/
      // coc + may/do/hang/truoc, tien/nhan/thu/giu coc, gui +
      // may/do + lai, gui lai/ho + may, ky gui + may, cam/giu/
      // de/nho + ho/gium/dum + may/do, ung/tam ung/cho-xin ung
      // (+ truoc) + pin/op/bao da/cuong luc/sim/sac/tai nghe/
      // kho/ton/man hinh/cap/vo/loa/kinh/the..., dau so/bang/
      // danh sach + cai/tong + no/cong no. Khong slot no that +
      // khach/SDT thi chan tach moi flow/ep loai/ADMIN-SALES/
      // co-khong dau, khong nhap tra du/phieu/nhap/chi ke ca
      // khung truoc tien quy va ten mon nhap moi ban. Giu: no
      // that kem khach/SDT (debtSlot30), de lai may phieu, but
      // cam ung/cam bien, tam ung luong/ung tien luong danh muc
      // quy, phan thieu dung vai, vien kim loai + bien the (4).
      {
        const w35 = p[i], n35 = next30(i), n2_35 = p[i + 2] || "";
        const objEnd35 = (j: number) => {
          if (["may", "do", "hang", "vang", "xe", "cccd", "cmnd"].includes(p[j] || "")) return j;
          if (p[j] === "giay" && p[j + 1] === "to") return j + 1;
          if (p[j] === "ho" && p[j + 1] === "chieu") return j + 1;
          return -1;
        };
        const debtTail35 = (j: number) => {
          if (p[j] === "cong" && p[j + 1] === "no") return j + 1;
          if (p[j] === "khoan" && ["no", "vay", "muon"].includes(p[j + 1] || "")) return j + 1;
          if (["no", "vay", "muon"].includes(p[j] || "")) return j;
          return -1;
        };
        // No doi lai/chong no va ho doi/hoan/gian/goi/dao/keo no.
        // Hoan raw hoan = tra no, chong raw chong khong thuoc khung.
        if (w35 === "no" && ["doi", "hoan", "gian", "chong", "goi", "dao", "keo"].includes(n35)
          && toks[i + 1]?.raw !== "hoàn" && toks[i + 1]?.raw !== "chống") {
          debtMark32(i, ["lai", "chat", "dai", "tiep"].includes(n2_35) ? i + 2 : i + 1);
        }
        if (["doi", "hoan", "gian", "chong", "goi", "dao", "keo"].includes(w35)
          && raw30 !== "hoàn" && raw30 !== "chống") {
          if (n35 === "no") debtMark32(i, i + 1);
          else if (["chat", "dai", "lai"].includes(n35) && n2_35 === "no") debtMark32(i, i + 2);
        }
        // Tra/thanh toan/dua/thu/nhan/dong/nop/gop/chuyen/giao/
        // cho + thieu/hut/chua du/khong du: y thieu tien ngoai
        // slot no that la residual, khong nhap tra du. Dua not
        // phan thieu (thieu khong ke dong tu) giu.
        const payVerbEnd35 = w35 === "thanh" && n35 === "toan" ? i + 1
          : ["tra", "dua", "thu", "nhan", "dong", "nop", "gop", "chuyen", "giao", "cho"].includes(w35) ? i : -1;
        if (payVerbEnd35 > 0) {
          const k35 = payVerbEnd35 + 1;
          if (p[k35] === "thieu" && prev30(i) !== "phan") {
            debtMark32(i, ["tien", "khoan", "lai", "no", "phan"].includes(p[k35 + 1] || "") ? k35 + 1 : k35);
          } else if (p[k35] === "hut") {
            debtMark32(i, p[k35 + 1] === "tien" ? k35 + 1 : k35);
          } else if (["chua", "khong"].includes(p[k35] || "") && p[k35 + 1] === "du") {
            debtMark32(i, k35 + 1);
          }
        }
        // Dat coc/coc may: dat coc (+ may/do/hang/truoc/tran),
        // coc + may/do/hang/truoc/lai, tien/nhan/thu/giu/tra coc.
        if (w35 === "dat" && n35 === "coc") {
          const e35 = objEnd35(i + 2);
          debtMark32(i, e35 > 0 ? e35 : n2_35 === "truoc" ? i + 2 : i + 1);
        }
        if (w35 === "coc" && prev30(i) !== "dat") {
          const e35 = objEnd35(i + 1);
          if (e35 > 0) debtMark32(i, e35);
          else if (["truoc", "lai", "tien"].includes(n35)) debtMark32(i, i + 1);
          else if (["tien", "nhan", "thu", "giu", "tra", "hoan"].includes(prev30(i))) debtMark32(i, i);
          else debtMark32(i, i);
        }
        // Gui may lai/gui lai may/gui ho may, ky gui may, cam/
        // giu/de ho-gium-dum may, nho giu/cam/gui may.
        if (w35 === "gui") {
          const e35 = objEnd35(i + 1);
          if (e35 > 0 && ["lai", "ho", "gium", "dum"].includes(p[e35 + 1] || "")) debtMark32(i, e35 + 1);
          else if (["lai", "ho", "gium", "dum"].includes(n35) && objEnd35(i + 2) > 0) {
            debtMark32(i, objEnd35(i + 2));
          }
        }
        if (w35 === "ky" && n35 === "gui") {
          const e35 = objEnd35(i + 2);
          debtMark32(i, e35 > 0 ? e35 : i + 1);
        }
        if (["cam", "giu", "de"].includes(w35) && ["ho", "gium", "dum"].includes(n35)
          && !(w35 === "cam" && prev30(i) === "but")) {
          const e35 = objEnd35(i + 2);
          debtMark32(i, e35 > 0 ? e35 : i + 1);
        }
        if (w35 === "nho" && ["giu", "cam", "gui"].includes(n35)) {
          const e35 = objEnd35(i + 2);
          if (e35 > 0) debtMark32(i, e35);
        }
        // Ung + danh tu mon cu the (pin/op/bao da/cuong luc/sim/
        // sac/tai nghe/kho/ton...): ung chi bat duoi hang/may/
        // phu kien o V34, nay bat ca danh tu mon. Cam ung/dap
        // ung/tuong ung/ung dung khong thuoc khung; ung luong
        // danh muc quy giu (luong khong phai danh tu mon).
        const itemEnd35 = (j: number) => {
          const multi35: string[][] = [
            ["bao", "da"], ["cuong", "luc"], ["tai", "nghe"], ["op", "lung"],
            ["day", "sac"], ["cu", "sac"], ["bo", "sac"], ["man", "hinh"],
            ["the", "nho"], ["ban", "phim"], ["dong", "ho"], ["phu", "kien"],
            ["linh", "kien"], ["san", "pham"], ["dien", "thoai"], ["sac", "du"],
          ];
          for (const seq35 of multi35) {
            if (seq35.every((w, x) => p[j + x] === w)) return j + seq35.length - 1;
          }
          if (["pin", "op", "sim", "sac", "kho", "ton", "may", "hang", "mon",
            "do", "kinh", "vo", "loa", "cap", "camera", "usb", "chuot", "the",
            "bao", "cuong", "tai", "man", "ron", "mic", "nut", "day", "cu",
            "thoai", "phim", "chuot"].includes(p[j] || "")) return j;
          return -1;
        };
        if (w35 === "ung" && !["cam", "dap", "tuong"].includes(prev30(i))) {
          let e35 = itemEnd35(i + 1);
          if (e35 < 0 && n35 === "truoc") e35 = itemEnd35(i + 2);
          if (e35 > 0) debtMark32(i, e35);
        }
        if (["tam", "cho", "xin"].includes(w35) && n35 === "ung") {
          let e35 = itemEnd35(i + 2);
          if (e35 < 0 && n2_35 === "truoc") e35 = itemEnd35(i + 3);
          if (e35 > 0) debtMark32(i, e35);
        }
        // So cai no/so tong no: dau chung tu + cai/tong + no/
        // cong no. So cai tran dung vai ten mon/danh muc mua
        // giu (chi khung co duoi no moi chan).
        const docHeads35: string[][] = [
          ["danh", "sach"], ["quyen", "so"], ["cuon", "so"], ["chung", "tu"],
          ["ho", "so"], ["bang"], ["so"], ["to"], ["phieu"], ["giay"],
          ["tep"], ["file"], ["ban"],
        ];
        for (const seq35 of docHeads35) {
          if (!seq35.every((w, j) => p[i + j] === w)) continue;
          if (seq35[0] === "bang" && raw30 === "bằng") continue;
          const k35 = i + seq35.length;
          if (!["cai", "tong"].includes(p[k35] || "")) continue;
          const e35 = debtTail35(k35 + 1);
          if (e35 > 0) debtMark32(i, e35);
        }
      }
      // (15) VONG 36 khung lo/ton phe/do hang, can/het/ket kho,
      // dap chieu, hang/ton moc, lau ngay khong ban (sua NO-GO
      // checker V35): phe + hang/may/mon/kho/ton va dao nguoc
      // (phe lieu/phe pham danh muc thu khac giu, chi phe + hang
      // moi khung), do (raw do hoac cau khong dau) + hang/may/
      // kho, can (raw can/cau khong dau, can = can giu) / het /
      // ket (raw ket/cau khong dau, ket so giu) + kho/ke/quay/
      // tu/goc/bai/ton/hang va dao nguoc, dap chieu/chan (+
      // hang/may truoc/sau, tran), hang/may/mon/ton/kho + moc
      // (raw moc = moc khoa giu) va moc + hang, lau ngay/thang/
      // nam + khong/chua ban, nhieu thang khong ban, mai/hoai
      // khong ban, khong/chua ban duoc, ban khong/chua duoc/
      // chay, e + hang/may/ton va dao nguoc, chat dong/day/
      // tran/ngap kho, loi thoi/het thoi/can han. Chi qua khi
      // khoan giam trich dung slot giam (giam 400k phe hang/
      // can kho/dap chieu), con lai residual moi flow/ep loai/
      // ADMIN-SALES/co-khong dau ke ca duoi quy, khung truoc
      // tien quy va ten mon nhap moi ban (exempt31 chi ten
      // catalog that). Giu vien carbon/kim loai + bien the (4),
      // het pin/bao hanh, ket may/phim loi phieu, moc khoa.
      {
        const w36 = p[i], n36 = next30(i), n2_36 = p[i + 2] || "", n3_36 = p[i + 3] || "";
        const goodsEnd36 = (j: number) => {
          if (["hang", "may", "mon", "kho", "ton"].includes(p[j] || "")) return j;
          if ((p[j] === "san" && p[j + 1] === "pham")
            || (p[j] === "phu" && p[j + 1] === "kien")
            || (p[j] === "linh" && p[j + 1] === "kien")) return j + 1;
          return -1;
        };
        const placeEnd36 = (j: number) => {
          if (["kho", "ke", "quay", "goc", "bai", "ton", "hang"].includes(p[j] || "")) return j;
          if (p[j] === "tu" && p[j + 1] !== "lanh") return j;
          if (p[j] === "ngan" && p[j + 1] === "keo") return j + 1;
          return -1;
        };
        // Phe hang/hang phe/phe tran (tru phe lieu/phe pham).
        if (w36 === "phe" && !["lieu", "pham"].includes(n36)) {
          const e36 = goodsEnd36(i + 1);
          lossMark32(i, e36 > 0 ? e36 : i);
        }
        const g36 = goodsEnd36(i);
        if (g36 > 0 && p[g36 + 1] === "phe" && !["lieu", "pham"].includes(p[g36 + 2] || "")) {
          lossMark32(i, g36 + 1);
        }
        // Do hang/do kho/hang do: raw do (do = do, do = do dung
        // giu khi co dau), cau khong dau mo ho thi chan hoi ro.
        const doRaw36 = raw30 === "đổ" || !hasDiac33;
        if (w36 === "do" && doRaw36) {
          const e36 = goodsEnd36(i + 1);
          if (e36 > 0) lossMark32(i, e36);
          else if (["dong", "nguoi"].includes(n36)) lossMark32(i, i + 1);
        }
        if (g36 > 0 && p[g36 + 1] === "do"
          && (toks[g36 + 1]?.raw === "đổ" || !hasDiac33)) lossMark32(i, g36 + 1);
        // Can/het/ket + noi/ton/hang va dao nguoc; can kiet,
        // het sach/trơn cung khung. Can = can, ket = ket so
        // giu khi co dau; het pin/bao hanh/han ngoai khung.
        const emptyHead36 = (j: number) => {
          const w = p[j] || "", r = toks[j]?.raw || "";
          if (w === "het") return j;
          if (w === "can" && (r === "cạn" || !hasDiac33)) {
            return p[j + 1] === "kiet" ? j + 1 : j;
          }
          if (w === "ket" && (r === "kẹt" || !hasDiac33)) return j;
          return -1;
        };
        const eh36 = emptyHead36(i);
        if (eh36 > 0) {
          let k36 = eh36 + 1;
          if (["sach", "tron"].includes(p[k36] || "")) k36++;
          const e36 = placeEnd36(k36);
          if (e36 > 0) lossMark32(i, e36);
        }
        const pl36 = placeEnd36(i);
        if (pl36 > 0) {
          const e36 = emptyHead36(pl36 + 1);
          if (e36 > 0) {
            lossMark32(i, ["sach", "tron"].includes(p[e36 + 1] || "") ? e36 + 1 : e36);
          }
        }
        // Dap chieu/chan tran, hang/may dap chieu, dap chieu
        // hang: raw dap = dap giu khi co dau.
        if (w36 === "dap" && ["chieu", "chan"].includes(n36)
          && raw30 !== "đáp") {
          const e36 = goodsEnd36(i + 2);
          lossMark32(i, e36 > 0 ? e36 : i + 1);
        }
        if (g36 > 0 && p[g36 + 1] === "dap" && ["chieu", "chan"].includes(p[g36 + 2] || "")
          && toks[g36 + 1]?.raw !== "đáp") lossMark32(i, g36 + 2);
        // Hang/ton/may/mon/kho moc, moc hang/moc meo: raw moc
        // (moc khoa) giu khi co dau.
        if (g36 > 0 && p[g36 + 1] === "moc"
          && toks[g36 + 1]?.raw !== "móc") {
          lossMark32(i, p[g36 + 2] === "meo" ? g36 + 2 : g36 + 1);
        }
        if (w36 === "moc" && raw30 !== "móc") {
          const e36 = goodsEnd36(i + 1);
          if (e36 > 0) lossMark32(i, e36);
          else if (["meo", "xanh"].includes(n36)) lossMark32(i, i + 1);
        }
        // Lau ngay/thang/nam khong/chua ban, nhieu thang khong
        // ban, mai/hoai khong ban, khong/chua ban duoc, ban
        // khong/chua duoc/chay: y ton khong co slot giam la
        // residual; khong ban no/hen ngoai khung.
        if (["lau", "mai", "hoai"].includes(w36)) {
          let k36 = i + 1;
          if (["ngay", "thang", "nam", "tuan"].includes(p[k36] || "")) k36++;
          if (["khong", "chua"].includes(p[k36] || "") && p[k36 + 1] === "ban") {
            lossMark32(i, p[k36 + 2] === "duoc" ? k36 + 2 : k36 + 1);
          }
        }
        if (w36 === "nhieu" && ["ngay", "thang", "nam", "tuan"].includes(n36)
          && ["khong", "chua"].includes(n2_36) && n3_36 === "ban") {
          lossMark32(i, p[i + 4] === "duoc" ? i + 4 : i + 3);
        }
        if (["khong", "chua"].includes(w36) && n36 === "ban"
          && ["duoc", "chay", "noi"].includes(n2_36)) lossMark32(i, i + 2);
        if (w36 === "ban" && ["khong", "chua"].includes(n36)
          && ["duoc", "chay", "noi"].includes(n2_36)) lossMark32(i, i + 2);
        // E hang/hang e va ho chat dong/day/tran/ngap kho, loi
        // thoi/het thoi/can han (can raw can hoac khong dau).
        if (w36 === "e" && (raw30 === "ế" || !hasDiac33)) {
          const e36 = goodsEnd36(i + 1);
          if (e36 > 0) lossMark32(i, e36);
        }
        if (g36 > 0 && p[g36 + 1] === "e"
          && (toks[g36 + 1]?.raw === "ế" || !hasDiac33)) lossMark32(i, g36 + 1);
        if (w36 === "chat" && n36 === "dong") {
          const e36 = goodsEnd36(i + 2);
          lossMark32(i, e36 > 0 ? e36 : i + 1);
        }
        if (g36 > 0 && p[g36 + 1] === "chat" && p[g36 + 2] === "dong") lossMark32(i, g36 + 2);
        if (["day", "tran", "ngap"].includes(w36)
          && !(w36 === "day" && raw30 === "dây")) {
          const e36 = placeEnd36(i + 1);
          if (e36 > 0) lossMark32(i, e36);
        }
        if (pl36 > 0 && ["day", "tran", "ngap"].includes(p[pl36 + 1] || "")
          && toks[pl36 + 1]?.raw !== "dây") lossMark32(i, pl36 + 1);
        if ((w36 === "loi" && n36 === "thoi")
          || (w36 === "het" && n36 === "thoi")) lossMark32(i, i + 1);
        if (w36 === "can" && ["han", "date"].includes(n36)
          && (raw30 === "cận" || !hasDiac33)) lossMark32(i, i + 1);
        if (g36 > 0 && p[g36 + 1] === "qua" && p[g36 + 2] === "han") lossMark32(i, g36 + 2);
      }
      // (16) VONG 36 chung tu/no no lan/tra lan, con lai chua
      // tra, thieu mot khoan, dat hang truoc, trong ho may, so
      // tay no (sua NO-GO checker V35): no/tra + (tung/theo) +
      // lan/luot/dot, con lai/phan con lai/so con lai + chua
      // tra/thanh toan/thu/dong/nop, thieu + mot + khoan/phan/
      // tien, dat + hang/may/mon/do + truoc va dat truoc +
      // hang/may/mon/do, trong/coi + ho/gium/dum + may/do va
      // trong/coi + may/do + ho/gium (raw trong = trong giu
      // khi co dau, cau khong dau mo ho chan hoi ro), so tay +
      // no/cong no/khoan no/ghi no. Khong slot no that + khach/
      // SDT thi chan tach moi flow/ep loai/ADMIN-SALES/co-khong
      // dau, khong nhap tra du/phieu/nhap/chi ke ca khung truoc
      // tien quy va ten mon nhap moi ban. Giu: no that kem
      // khach/SDT (debtSlot30), so tay tran/ghi ten vao so tay,
      // ghi thu khac phe lieu, vien carbon/kim loai (4).
      {
        const w36 = p[i], n36 = next30(i), n2_36 = p[i + 2] || "", n3_36 = p[i + 3] || "";
        const objEnd36 = (j: number) => {
          if (["may", "do", "hang", "mon", "vang", "xe", "cccd", "cmnd"].includes(p[j] || "")) return j;
          if (p[j] === "giay" && p[j + 1] === "to") return j + 1;
          if (p[j] === "ho" && p[j + 1] === "chieu") return j + 1;
          return -1;
        };
        // No lan/tra lan/no tung lan/tra theo dot.
        if (["no", "tra", "thanh"].includes(w36)) {
          let k36 = i + 1;
          if (w36 === "thanh") {
            if (n36 !== "toan") k36 = -1;
            else k36 = i + 2;
          }
          if (k36 > 0) {
            if (["tung", "theo", "thanh"].includes(p[k36] || "")) k36++;
            if (["lan", "luot", "dot"].includes(p[k36] || "")) debtMark32(i, k36);
          }
        }
        // Con lai/phan con lai/so con lai chua tra/thanh toan/
        // thu/dong/nop (+ het).
        {
          let k36 = -1;
          if (w36 === "con" && n36 === "lai") k36 = i + 2;
          else if (["phan", "so", "khoan"].includes(w36) && n36 === "con" && n2_36 === "lai") k36 = i + 3;
          if (k36 > 0 && p[k36] === "chua") {
            let e36 = -1;
            if (["tra", "thu", "dong", "nop"].includes(p[k36 + 1] || "")) e36 = k36 + 1;
            else if (p[k36 + 1] === "thanh" && p[k36 + 2] === "toan") e36 = k36 + 2;
            if (e36 > 0) debtMark32(i, p[e36 + 1] === "het" ? e36 + 1 : e36);
          }
        }
        // Thieu mot khoan/phan/tien (+ tien/no sau).
        if (w36 === "thieu" && n36 === "mot"
          && ["khoan", "phan", "tien"].includes(n2_36)) {
          debtMark32(i, ["tien", "no"].includes(n3_36) ? i + 3 : i + 2);
        }
        // Dat hang/may/mon/do truoc, dat truoc hang/may/mon/do.
        if (w36 === "dat") {
          const e36 = objEnd36(i + 1);
          if (e36 > 0 && p[e36 + 1] === "truoc") debtMark32(i, e36 + 1);
          else if (n36 === "truoc" && objEnd36(i + 2) > 0) debtMark32(i, objEnd36(i + 2));
        }
        // Trong/coi ho/gium/dum may/do, trong/coi may/do ho.
        if (["trong", "coi"].includes(w36)
          && !(w36 === "trong" && raw30 === "trong" && hasDiac33)) {
          if (["ho", "gium", "dum"].includes(n36)) {
            const e36 = objEnd36(i + 2);
            debtMark32(i, e36 > 0 ? e36 : i + 1);
          } else {
            const e36 = objEnd36(i + 1);
            if (e36 > 0 && ["ho", "gium", "dum"].includes(p[e36 + 1] || "")) {
              debtMark32(i, e36 + 1);
            }
          }
        }
        // So tay no/cong no/khoan no/ghi no: so tay tran dung
        // vai ten mon/ghi ten vao so tay giu, duoi no moi chan.
        if (w36 === "so" && n36 === "tay") {
          let k36 = i + 2;
          if (p[k36] === "ghi") k36++;
          if (p[k36] === "cong" && p[k36 + 1] === "no") debtMark32(i, k36 + 1);
          else if (p[k36] === "khoan" && ["no", "vay"].includes(p[k36 + 1] || "")) debtMark32(i, k36 + 1);
          else if (["no", "vay", "muon"].includes(p[k36] || "")) debtMark32(i, k36);
        }
      }
      // (17)(18) VONG 37 khung lo/ton len/bi moc, het mua/mau/
      // dat, loi mot, phu/nam chieu, phe pham + dat cho, no day
      // dua va ho dong nghia quanh ban/phu kien/phieu/nhap/chi
      // (sua NO-GO checker V36): grammar slot chat DAU + MODIFIER
      // + VAI SLOT nhu V30-V36. Khung lo/ton chi qua khi khoan
      // giam trich dung slot giam — luc do tieu thu token khung
      // (giam 400k ban thao/ton chet/len moc khong chan oan vi
      // token la), con lai residual moi flow/ep loai/ADMIN-SALES/
      // co-khong dau ke ca duoi quy, khung truoc tien quy va ten
      // mon nhap moi ban (exempt31 chi ten catalog that). Khung
      // dat/no/chung tu chi qua khi co slot no that + khach/SDT
      // — luc do tieu thu (no that kem ghi chiu/cuon so no/dat
      // cho/no day dua giu), con lai chan tach, khong nhap tra
      // du/phieu/nhap/chi. Giu: nhap vien carbon/kim loai/aramid
      // + ho vat lieu (4), phe lieu danh muc thu khac, so tay
      // tran, moc khoa/treo, dat cho + nguoi (dat cho chi Hang),
      // het pin/bao hanh, khach de lai may, tam ung luong.
      {
        const w37 = p[i], n37 = next30(i), n2_37 = p[i + 2] || "", n3_37 = p[i + 3] || "";
        const rawN37 = toks[i + 1]?.raw || "";
        const goods37 = (j: number) => {
          if (["hang", "may", "mon", "kho", "ton"].includes(p[j] || "")) return j;
          if ((p[j] === "san" && p[j + 1] === "pham")
            || (p[j] === "phu" && p[j + 1] === "kien")
            || (p[j] === "linh" && p[j + 1] === "kien")) return j + 1;
          return -1;
        };
        const place37 = (j: number) => {
          if (["kho", "ke", "quay", "goc", "bai", "ton", "hang"].includes(p[j] || "")) return j;
          if (p[j] === "tu" && p[j + 1] !== "lanh") return j;
          if (p[j] === "ngan" && p[j + 1] === "keo") return j + 1;
          return -1;
        };
        const obj37 = (j: number) => {
          if (["may", "do", "hang", "mon", "suat", "phan"].includes(p[j] || "")) {
            return p[j] === "do" && p[j + 1] === "dac" ? j + 1 : j;
          }
          return -1;
        };
        const loss37 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (discountSlot31(a, b + 1 - a)) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const debt37 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (debtSlot30) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const g37 = goods37(i);
        // --- (17) Khung lo/ton.
        // Moc: len/bi/dinh/noi + moc (+meo/xanh/trang/den/xi),
        // moc + bo ngu/hang, hang/may/kho/ton + moc, moc tran
        // duoi ban/phieu/chi (moc khoa/treo, ten catalog giu).
        if (["len", "bi", "dinh", "noi"].includes(w37) && n37 === "moc" && rawN37 !== "móc") {
          loss37(i, ["meo", "xanh", "trang", "den", "xi"].includes(n2_37) ? i + 2 : i + 1);
        }
        if (w37 === "moc" && raw30 !== "móc" && !["len", "bi", "dinh", "noi"].includes(prev30(i))) {
          if (["meo", "xanh", "trang", "den", "xi"].includes(n37)) loss37(i, i + 1);
          else if (goods37(i + 1) > 0) loss37(i, goods37(i + 1));
          else if (!["khoa", "treo", "dan"].includes(n37) && draft.type !== "import") loss37(i, i);
        }
        if (g37 > 0 && p[g37 + 1] === "moc" && toks[g37 + 1]?.raw !== "móc") {
          loss37(i, ["meo", "xanh", "trang"].includes(p[g37 + 2] || "") ? g37 + 2 : g37 + 1);
        }
        // Het/qua/loi/bo/lac + mua/mau/mot/dat/date/thoi/han,
        // can + han/date/dat, sap het han/date, mau/mua/mot cu
        // ngoai ten mon nhap. Mot chi khi raw mot/cau khong dau/
        // sau loi (het mot = het mot cai khong thuoc khung).
        if (["het", "qua", "loi", "bo", "lac"].includes(w37)
          && ["mua", "mau", "mot", "dat", "date", "thoi", "han"].includes(n37)
          && !(n37 === "mot" && rawN37 !== "mốt" && hasDiac33 && w37 !== "loi")) {
          let e37 = i + 1;
          if (n37 === "han" && n2_37 === "su" && n3_37 === "dung") e37 = i + 3;
          else if (["cu", "moi"].includes(n2_37) && ["mau", "mua"].includes(n37)) e37 = i + 2;
          loss37(i, e37);
        }
        if (w37 === "can" && ["han", "date", "dat"].includes(n37)
          && (raw30 === "cận" || !hasDiac33)) loss37(i, i + 1);
        if (w37 === "sap" && n37 === "het" && ["han", "date", "dat", "mua", "mau"].includes(n2_37)) {
          loss37(i, i + 2);
        }
        if (["mua", "mau", "mot"].includes(w37) && ["cu", "loi"].includes(n37)
          && draft.type !== "import"
          && (["mùa", "mẫu", "mốt"].includes(raw30) || !hasDiac33)) loss37(i, i + 1);
        // Dap/trum/phu/nam/trai/ke + chieu/chan/men (+hang/lau),
        // hang/may + khung chieu. Raw dap/phu/nam/chan dong am
        // (dap = tra loi, phu kien, nam = nam, chan sac) giu.
        const blanket37 = (j: number) => ["dap", "trum", "phu", "nam", "trai", "ke"].includes(p[j] || "")
          && ["chieu", "chan", "men"].includes(p[j + 1] || "")
          && toks[j]?.raw !== "đáp" && toks[j]?.raw !== "phụ" && toks[j]?.raw !== "năm"
          && toks[j + 1]?.raw !== "chân";
        if (blanket37(i)) {
          const e37 = goods37(i + 2);
          loss37(i, e37 > 0 ? e37 : p[i + 2] === "lau" ? i + 2 : i + 1);
        }
        if (g37 > 0 && blanket37(g37 + 1)) loss37(i, g37 + 2);
        // Phe pham/phe thai (+hang truoc/sau), do phe (tru do
        // phe lieu danh muc thu khac giu nhu phe lieu).
        if (w37 === "phe" && ["pham", "thai"].includes(n37)) {
          const e37 = goods37(i + 2);
          loss37(i, e37 > 0 ? e37 : i + 1);
        }
        if (g37 > 0 && p[g37 + 1] === "phe" && ["pham", "thai"].includes(p[g37 + 2] || "")) {
          loss37(i, g37 + 2);
        }
        if (w37 === "do" && n37 === "phe" && n2_37 !== "lieu"
          && (raw30 === "đồ" || !hasDiac33)) {
          loss37(i, ["pham", "thai"].includes(n2_37) ? i + 2 : i + 1);
        }
        // Ban thao/tong/do, tong/day hang-ton, giai phong ton/
        // kho, thu hoi von ton: giam co khoan thi tieu thu khung.
        if (w37 === "ban" && ["thao", "tong"].includes(n37)) loss37(i, i + 1);
        if (w37 === "ban" && n37 === "do" && (rawN37 === "đổ" || !hasDiac33)) loss37(i, i + 1);
        if (["tong", "day"].includes(w37) && raw30 !== "dây") {
          const e37 = goods37(i + 1) > 0 ? goods37(i + 1) : place37(i + 1);
          if (e37 > 0) loss37(i, e37);
        }
        if (w37 === "giai" && n37 === "phong") {
          const e37 = goods37(i + 2) > 0 ? goods37(i + 2) : place37(i + 2);
          if (e37 > 0 || n2_37 === "von") loss37(i, e37 > 0 ? e37 : i + 2);
        }
        if (w37 === "thu" && n37 === "hoi" && n2_37 === "von") {
          const e37 = goods37(i + 3) > 0 ? goods37(i + 3) : place37(i + 3);
          loss37(i, e37 > 0 ? e37 : i + 2);
        }
        // Trang thai ton/hang/kho: ton chet, hang nguoi, kho tac,
        // dong kho (raw dong/cau khong dau), nam chet kho, mat/
        // sut/tut/roi gia, khong ai mua, nam bai lau, trung lau,
        // cham luan chuyen, stale stock/inventory markdown.
        if (g37 > 0) {
          const s37 = p[g37 + 1] || "", sr37 = toks[g37 + 1]?.raw || "";
          if (["chet", "nguoi", "tac", "ngu", "im"].includes(s37)) loss37(i, g37 + 1);
          else if (s37 === "dong" && (sr37 === "đọng" || !hasDiac33)) loss37(i, g37 + 1);
          else if (s37 === "phe" && !["lieu", "pham"].includes(p[g37 + 2] || "")) loss37(i, g37 + 1);
          else if (s37 === "ket" && (sr37 === "kẹt" || !hasDiac33)) loss37(i, g37 + 1);
          else if (s37 === "can" && (sr37 === "cạn" || !hasDiac33)) loss37(i, g37 + 1);
          else if (s37 === "do" && (sr37 === "đổ" || !hasDiac33)) loss37(i, g37 + 1);
          else if (s37 === "e" && (sr37 === "ế" || !hasDiac33)) loss37(i, g37 + 1);
        }
        if (["chet", "nguoi", "tac"].includes(w37)) {
          const e37 = goods37(i + 1) > 0 ? goods37(i + 1) : place37(i + 1);
          if (e37 > 0) loss37(i, e37);
        }
        if (w37 === "dong" && (raw30 === "đọng" || !hasDiac33)) {
          const e37 = goods37(i + 1) > 0 ? goods37(i + 1) : place37(i + 1);
          if (e37 > 0) loss37(i, e37);
        }
        if (w37 === "nam" && (raw30 === "nằm" || !hasDiac33)
          && ["chet", "im", "ngu", "dong"].includes(n37)) {
          const e37 = goods37(i + 2) > 0 ? goods37(i + 2) : place37(i + 2);
          loss37(i, e37 > 0 ? e37 : i + 1);
        }
        if (w37 === "mat" && n37 === "gia" && raw30 !== "mặt") loss37(i, i + 1);
        if (["sut", "tut", "roi"].includes(w37) && n37 === "gia") loss37(i, i + 1);
        if (w37 === "gia" && ["sut", "tut", "roi", "chet"].includes(n37)) loss37(i, i + 1);
        if (w37 === "khong" && n37 === "ai") {
          if (n2_37 === "mua") loss37(i, i + 2);
          else if (n2_37 === "hoi" && n3_37 === "mua") loss37(i, i + 3);
        }
        if (w37 === "it" && n37 === "nguoi" && n2_37 === "mua") loss37(i, i + 2);
        if (w37 === "vang" && n37 === "khach") loss37(i, i + 1);
        if (w37 === "it" && n37 === "khach") loss37(i, n2_37 === "mua" ? i + 2 : i + 1);
        if (w37 === "nam" && (raw30 === "nằm" || !hasDiac33)) {
          const e37 = place37(i + 1);
          if (e37 > 0 && p[e37 + 1] === "lau") loss37(i, e37 + 1);
        }
        if (w37 === "trung" && n37 === "lau") loss37(i, i + 1);
        if (w37 === "de" && place37(i + 1) > 0 && p[place37(i + 1) + 1] === "lau") {
          loss37(i, place37(i + 1) + 1);
        }
        if (w37 === "cham" && n37 === "luan" && n2_37 === "chuyen") loss37(i, i + 2);
        if (w37 === "quay" && n37 === "vong" && n2_37 === "cham") loss37(i, i + 2);
        if (w37 === "luan" && n37 === "chuyen" && n2_37 === "cham") loss37(i, i + 2);
        if (w37 === "stale" && n37 === "stock") loss37(i, i + 1);
        if (w37 === "inventory" && n37 === "markdown") loss37(i, i + 1);
        if (w37 === "markdown" || w37 === "clearance") loss37(i, i);
        if (w37 === "chat" && n37 === "dong") {
          const e37 = goods37(i + 2);
          loss37(i, e37 > 0 ? e37 : i + 1);
        }
        if (["day", "tran", "ngap"].includes(w37) && raw30 !== "dây") {
          const e37 = place37(i + 1);
          if (e37 > 0) loss37(i, e37);
        }
        // --- (18) Khung dat/no/chung tu.
        // Dat/giu/de/chua cho (+may/hang), dat/giu suat/phan/
        // gach, de danh: dat cho + nguoi (raw cho + kinh ngu/
        // ten viet hoa) la dat cho khach giu, con lai dat cho
        // la giu cho/dat truoc khong slot no thi chan tach.
        if (["dat", "giu", "de", "chua"].includes(w37) && n37 === "cho") {
          const person37 = rawN37 === "cho" && hasDiac33
            && (["anh", "chi", "em", "co", "chu", "bac", "ong", "ba", "khach"].includes(n2_37) || isCap(i + 2));
          if (!person37) {
            const e37 = obj37(i + 2);
            debt37(i, e37 > 0 ? e37 : i + 1);
          }
        }
        if (["dat", "giu"].includes(w37) && ["suat", "phan", "gach"].includes(n37)) {
          const e37 = obj37(i + 2);
          debt37(i, e37 > 0 ? e37 : i + 1);
        }
        if (w37 === "de" && n37 === "danh") {
          const e37 = obj37(i + 2);
          debt37(i, e37 > 0 ? e37 : i + 1);
        }
        if (w37 === "dat" && n37 === "truoc" && ["suat", "phan"].includes(n2_37)) {
          const e37 = obj37(i + 3);
          debt37(i, e37 > 0 ? e37 : i + 2);
        }
        // No day dua/dai dang/lat nhat/nho giot/ra rich/keo dai/
        // chong chat, day dua/dai dang tran, tra nho giot...
        if (w37 === "no"
          && ((n37 === "day" && n2_37 === "dua") || (n37 === "dai" && n2_37 === "dang")
            || (n37 === "lat" && n2_37 === "nhat") || (n37 === "nho" && n2_37 === "giot")
            || (n37 === "ra" && n2_37 === "rich") || (n37 === "keo" && n2_37 === "dai")
            || (n37 === "chong" && n2_37 === "chat"))) debt37(i, i + 2);
        if (w37 === "day" && n37 === "dua") debt37(i, i + 1);
        if (w37 === "dai" && n37 === "dang") debt37(i, i + 1);
        if (["tra", "no"].includes(w37)
          && ((n37 === "nho" && n2_37 === "giot") || (n37 === "lat" && n2_37 === "nhat")
            || (n37 === "ra" && n2_37 === "rich"))) debt37(i, i + 2);
        // Ghi chiu/so chiu/khach chiu/cho khach chiu/chiu tien-no:
        // no that + khach/SDT thi tieu thu, tra du thi chan.
        if (w37 === "ghi" && n37 === "chiu") debt37(i, i + 1);
        if (w37 === "ghi" && n37 === "so" && n2_37 === "chiu") debt37(i, i + 2);
        if (w37 === "so" && n37 === "chiu") debt37(i, i + 1);
        if (["khach", "ban", "mua"].includes(w37) && n37 === "chiu") {
          debt37(i, n2_37 === "tien" ? i + 2 : i + 1);
        }
        if (w37 === "cho" && n37 === "khach" && n2_37 === "chiu") debt37(i, i + 2);
        if (w37 === "chiu" && ["tien", "no"].includes(n37)) debt37(i, i + 1);
        // Chung tu no: cuon/quyen so no, vo/tap ghi no, nhat ky
        // no, danh sach no, so tay khoan con lai/no/chiu, so no.
        // Dau chung tu tran (so tay mon, danh sach hang) giu,
        // duoi no/chiu/khoan con lai moi la khung.
        {
          let k37 = -1;
          if ((w37 === "cuon" || w37 === "quyen") && n37 === "so") k37 = i + 2;
          else if (w37 === "cuon" && n37 === "vo") k37 = i + 2;
          else if (["vo", "tap"].includes(w37)) k37 = i + 1;
          else if (w37 === "nhat" && n37 === "ky") k37 = i + 2;
          else if (w37 === "danh" && n37 === "sach") k37 = i + 2;
          else if (w37 === "so" && n37 === "tay") k37 = i + 2;
          if (k37 > 0) {
            let e37 = -1;
            if (p[k37] === "ghi" && ["no", "chiu"].includes(p[k37 + 1] || "")) e37 = k37 + 1;
            else if (p[k37] === "cong" && p[k37 + 1] === "no") e37 = k37 + 1;
            else if (p[k37] === "khoan" && p[k37 + 1] === "con" && p[k37 + 2] === "lai") e37 = k37 + 2;
            else if (p[k37] === "khoan" && ["no", "vay"].includes(p[k37 + 1] || "")) e37 = k37 + 1;
            else if (["no", "chiu", "vay", "muon"].includes(p[k37] || "")) e37 = k37;
            if (e37 > 0) debt37(i, e37);
          }
        }
        if (w37 === "so" && n37 === "no") debt37(i, i + 1);
        // Vay/muon xai may, xai truoc tra sau, giu/gui/cat/canh/
        // trong/coi tam-ho-nom may/do dac.
        if (w37 === "vay" && obj37(i + 1) > 0) debt37(i, obj37(i + 1));
        if (w37 === "muon" && n37 === "xai") {
          const e37 = obj37(i + 2);
          debt37(i, e37 > 0 ? e37 : i + 1);
        }
        if (w37 === "xai" && n37 === "truoc" && n2_37 === "tra" && n3_37 === "sau") debt37(i, i + 3);
        if (["giu", "gui", "cat", "canh", "trong", "coi"].includes(w37)
          && ["tam", "ho", "gium", "dum", "nom"].includes(n37)
          && !(w37 === "trong" && raw30 === "trong" && hasDiac33)) {
          const e37 = obj37(i + 2);
          debt37(i, e37 > 0 ? e37 : i + 1);
        }
        // Hut/thieu khoan-tien, phan thieu con lai, chua/khong du
        // tien tra, mai/tuan sau/thang sau tra (tru tra may phieu),
        // no qua han, thu hoi/nhac no, no/tra moi lan.
        if (["hut", "thieu"].includes(w37) && n37 === "mot"
          && ["khoan", "phan", "tien"].includes(n2_37)) debt37(i, i + 2);
        if (w37 === "thieu" && n37 === "hut" && ["tien", "khoan"].includes(n2_37)) debt37(i, i + 2);
        if (w37 === "con" && n37 === "hut" && n2_37 === "tien") debt37(i, i + 2);
        if (w37 === "hut" && ["tien", "khoan"].includes(n37)) debt37(i, i + 1);
        if (["phan", "khoan"].includes(w37) && n37 === "thieu" && n2_37 === "con" && n3_37 === "lai") {
          debt37(i, i + 3);
        }
        if (w37 === "thieu" && n37 === "khoan" && n2_37 === "con" && n3_37 === "lai") debt37(i, i + 3);
        if (["chua", "khong"].includes(w37) && n37 === "du" && n2_37 === "tien") {
          debt37(i, n3_37 === "tra" ? i + 3 : i + 2);
        }
        if (w37 === "mai" && n37 === "tra" && n2_37 !== "may") debt37(i, i + 1);
        if (["tuan", "thang"].includes(w37) && n37 === "sau" && n2_37 === "tra" && n3_37 !== "may") {
          debt37(i, i + 2);
        }
        if (w37 === "hen" && n37 === "hom" && n2_37 === "khac" && n3_37 === "tra") debt37(i, i + 3);
        if (w37 === "hom" && n37 === "khac" && n2_37 === "tra") debt37(i, i + 2);
        if (w37 === "no" && n37 === "qua" && n2_37 === "han") debt37(i, i + 2);
        if (w37 === "thu" && n37 === "hoi" && n2_37 === "no") debt37(i, i + 2);
        if (w37 === "nhac" && n37 === "no") debt37(i, i + 1);
        if (["no", "tra"].includes(w37) && n37 === "moi" && ["lan", "luot", "dot"].includes(n2_37)) {
          debt37(i, i + 2);
        }
      }
      // (19)(20) VONG 38 khung lo mua/het-loi vu/phu man + can
      // no/gui nho-nho trong-luu kho ho may/no le the phieu-chi
      // residual moi flow/ep loai/ADMIN-SALES/khong dau (sua NO-GO
      // checker V37): grammar slot chat DAU + MODIFIER + VAI SLOT
      // nhu V30-V37, mo rong ho mua/vu/man + dat/no/giữ hộ de
      // giam co khoan kem trai mua/nam xo/day bui/do dong nat va
      // no that + khach/SDT kem xi cho/cuon no tieu thu khung giu,
      // khung duoi khong slot van chan. Giu: nhap vien carbon+kim
      // loai+aramid + ho vat lieu (4), dat cho + nguoi, khach de
      // lai/gui may sua, so tay, moc khoa, phe lieu thu khac, tam
      // ung luong, but cam ung.
      {
        const w38 = p[i], n38 = next30(i), n2_38 = p[i + 2] || "", n3_38 = p[i + 3] || "";
        const rawN38 = toks[i + 1]?.raw || "";
        const rawIs38 = (j: number, ...forms: string[]) =>
          !hasDiac33 || forms.includes(toks[j]?.raw || "");
        const goods38 = (j: number) => {
          if (["hang", "may", "mon", "kho", "ton"].includes(p[j] || "")) return j;
          if ((p[j] === "san" && p[j + 1] === "pham")
            || (p[j] === "phu" && p[j + 1] === "kien")
            || (p[j] === "linh" && p[j + 1] === "kien")) return j + 1;
          return -1;
        };
        const obj38 = (j: number) => {
          if (["may", "do", "hang", "mon", "suat", "phan"].includes(p[j] || "")) {
            return p[j] === "do" && p[j + 1] === "dac" ? j + 1 : j;
          }
          return -1;
        };
        const loss38 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (discountSlot31(a, b + 1 - a)) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const debt38 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (debtSlot30) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const g38 = goods38(i);
        // --- (19) Khung lo/ton.
        // Mua/vu/mot/kieu/mau/dat/thoi/nien han/tuoi tho/vong doi:
        // trai/lo/het/qua/loi/lac/bo/ngung/tre/muon/can + noun,
        // khai tu + noun, sap het + noun, noun + cu/xua/loi/ngung/
        // khai tu. Raw phan biet mua (buy)/mau (color)/lo (batch).
        const seasonEnd38 = (j: number) => {
          if (p[j] === "mua" && rawIs38(j, "mùa")) return j;
          if (p[j] === "vu" && rawIs38(j, "vụ")) return j;
          if (p[j] === "mot" && rawIs38(j, "mốt")) return j;
          if (p[j] === "kieu" && rawIs38(j, "kiểu")) return j;
          if (p[j] === "mau" && rawIs38(j, "mẫu")) return j;
          if (p[j] === "dat" && rawIs38(j, "đát")) return j;
          if (p[j] === "date") return j;
          if (p[j] === "thoi" && rawIs38(j, "thời")) return p[j + 1] === "trang" ? j + 1 : j;
          if (p[j] === "nien" && p[j + 1] === "han") return j + 1;
          if (p[j] === "tuoi" && p[j + 1] === "tho") return j + 1;
          if (p[j] === "vong" && p[j + 1] === "doi") return j + 1;
          if (p[j] === "doi" && rawIs38(j, "đời")) return j;
          return -1;
        };
        const seasonMod38: Record<string, string[]> = {
          trai: ["trái"], lo: ["lỡ"], het: ["hết"], qua: ["quá", "qua"],
          loi: ["lỗi"], lac: ["lạc"], bo: ["bỏ"], ngung: ["ngừng"],
          tre: ["trễ"], muon: ["muộn"], can: ["cận"],
        };
        if (seasonMod38[w38] && rawIs38(i, ...seasonMod38[w38])) {
          const e38 = seasonEnd38(i + 1);
          if (e38 > 0) loss38(i, e38);
        }
        if (w38 === "khai" && n38 === "tu") {
          const e38 = seasonEnd38(i + 2);
          if (e38 > 0) loss38(i, e38);
        }
        if (w38 === "sap" && n38 === "het") {
          const e38 = seasonEnd38(i + 2);
          if (e38 > 0) loss38(i, e38);
        }
        {
          const e38 = seasonEnd38(i);
          if (e38 > 0 && draft.type !== "import") {
            const after38 = p[e38 + 1] || "";
            if (["cu", "xua"].includes(after38) && rawIs38(e38 + 1, "cũ", "xưa")) loss38(i, e38 + 1);
            else if (["loi", "ngung", "het"].includes(after38)
              && rawIs38(e38 + 1, "lỗi", "ngừng", "hết")) loss38(i, e38 + 1);
            else if (after38 === "khai" && p[e38 + 2] === "tu") loss38(i, e38 + 2);
          }
        }
        // Moc/bui: am/bam/dom/vet/phu/day/kin + moc, moc + bam/am,
        // hang + am/bam moc, day/phu/bam/kin + bui, bui + bam/phu.
        if (["am", "bam", "dom", "vet", "phu", "day", "kin"].includes(w38)
          && n38 === "moc" && rawIs38(i + 1, "mốc")) {
          loss38(i, ["meo", "xanh", "trang", "den", "xi"].includes(n2_38) ? i + 2 : i + 1);
        }
        if (w38 === "moc" && rawIs38(i, "mốc")
          && ["bam", "am", "day", "dom", "vet"].includes(n38)) loss38(i, i + 1);
        if (g38 > 0 && ["am", "bam", "dom", "vet"].includes(p[g38 + 1] || "")
          && p[g38 + 2] === "moc" && rawIs38(g38 + 2, "mốc")) loss38(i, g38 + 2);
        if (["day", "phu", "bam", "kin"].includes(w38) && n38 === "bui"
          && rawIs38(i + 1, "bụi") && raw30 !== "dây" && raw30 !== "phụ") loss38(i, i + 1);
        if (w38 === "bui" && rawIs38(i, "bụi")
          && ["bam", "phu", "day", "kin"].includes(n38)) loss38(i, i + 1);
        if (g38 > 0 && ["day", "phu", "bam", "kin"].includes(p[g38 + 1] || "")
          && p[g38 + 2] === "bui" && rawIs38(g38 + 2, "bụi")) loss38(i, g38 + 2);
        // Phu/trum/dap/nam/trai/ke + man/chieu/chan/men/bui
        // (+hinh sau man), hang/may + khung phu. Raw phu/nam/chan/
        // dap dong am (phu kien, nam, chan sac, dap loi) giu.
        const cover38 = (j: number) => ["dap", "trum", "phu", "nam", "trai", "ke"].includes(p[j] || "")
          && ["man", "chieu", "chan", "men", "bui"].includes(p[j + 1] || "")
          && toks[j]?.raw !== "đáp" && toks[j]?.raw !== "phụ" && toks[j]?.raw !== "năm"
          && toks[j + 1]?.raw !== "chân"
          && !(p[j + 1] === "man" && hasDiac33 && toks[j + 1]?.raw !== "màn");
        if (cover38(i)) {
          const e38 = goods38(i + 2);
          loss38(i, e38 > 0 ? e38 : n38 === "man" && n2_38 === "hinh" ? i + 2 : i + 1);
        }
        if (g38 > 0 && cover38(g38 + 1)) loss38(i, g38 + 2);
        // Nam/bo/de/cat + xo/goc (+kho/ke/tu/bai), hang + xo,
        // xo + kho/ke: ton o xo/goc khong slot giam thi residual.
        if (["nam", "bo", "de", "cat"].includes(w38)
          && ["xo", "goc"].includes(n38)
          && rawIs38(i, "nằm", "bỏ", "để", "cất") && rawIs38(i + 1, "xó", "góc")) {
          loss38(i, ["kho", "ke", "tu", "bai"].includes(n2_38) ? i + 2 : i + 1);
        }
        if (g38 > 0 && p[g38 + 1] === "xo" && rawIs38(g38 + 1, "xó")) loss38(i, g38 + 1);
        if (w38 === "xo" && rawIs38(i, "xó") && ["kho", "ke"].includes(n38)) loss38(i, i + 1);
        // Dong nat, thai loai, bo di: do/hang + dong nat/thai
        // loai/bo di, dong nat/thai loai/bo di tran, thai + hang.
        // Phe lieu danh muc thu khac giu (khong phai khung nay).
        if (w38 === "dong" && n38 === "nat" && rawIs38(i, "đồng") && rawIs38(i + 1, "nát")) {
          loss38(i, i + 1);
        }
        if (w38 === "thai" && n38 === "loai" && rawIs38(i, "thải")) {
          const e38 = goods38(i + 2);
          loss38(i, e38 > 0 ? e38 : i + 1);
        }
        if (w38 === "thai" && rawIs38(i, "thải") && goods38(i + 1) > 0) {
          loss38(i, goods38(i + 1));
        }
        if (w38 === "bo" && n38 === "di" && rawIs38(i, "bỏ")) loss38(i, i + 1);
        if (g38 > 0 && p[g38 + 1] === "bo" && p[g38 + 2] === "di") loss38(i, g38 + 2);
        if (g38 > 0 && p[g38 + 1] === "thai" && p[g38 + 2] === "loai") loss38(i, g38 + 2);
        // Nghen/tac/ket/e + hang-kho, hang + nghen, luan chuyen/
        // quay vong kem-cham-yeu, cham/kho ban, ban e/gap.
        if (["nghen", "tac", "ket"].includes(w38)
          && rawIs38(i, "nghẽn", "tắc", "kẹt")) {
          const e38 = goods38(i + 1);
          if (e38 > 0) loss38(i, e38);
        }
        if (g38 > 0 && p[g38 + 1] === "nghen" && rawIs38(g38 + 1, "nghẽn")) loss38(i, g38 + 1);
        if (w38 === "luan" && n38 === "chuyen" && ["kem", "cham", "yeu"].includes(n2_38)) {
          loss38(i, i + 2);
        }
        if (w38 === "quay" && n38 === "vong" && ["kem", "yeu"].includes(n2_38)) loss38(i, i + 2);
        if (["cham", "kho"].includes(w38) && n38 === "ban"
          && rawIs38(i, "chậm", "khó")) loss38(i, i + 1);
        if (w38 === "ban" && n38 === "e" && rawIs38(i + 1, "ế")) loss38(i, i + 1);
        if (w38 === "ban" && n38 === "gap" && rawIs38(i + 1, "gấp")) loss38(i, i + 1);
        // Hao/mat/xuong/sut/tut/roi + gia (+tri), gia + xuong/hao:
        // giam co khoan thi tieu thu, con lai residual.
        if (["hao", "mat", "xuong", "sut", "tut", "roi"].includes(w38) && n38 === "gia"
          && raw30 !== "mặt") {
          loss38(i, n2_38 === "tri" ? i + 2 : i + 1);
        }
        if (w38 === "gia" && ["xuong", "hao"].includes(n38)) loss38(i, i + 1);
        // --- (20) Khung dat/no/giữ hộ.
        // Xi + cho/phan/may/suat/gach/slot/hang, giu/dat/chua/de
        // + slot, chot + cho/slot/phan/suat, book + may/hang/cho/
        // slot (+may/hang sau slot). Dat/giu/de/chua + cho da o
        // (18) kem dat cho + nguoi giu, khong danh lai o day.
        if (w38 === "xi" && rawIs38(i, "xí")
          && ["cho", "phan", "may", "suat", "gach", "slot", "hang", "mon"].includes(n38)) {
          const e38 = n38 === "slot" ? obj38(i + 2) : -1;
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        if (["giu", "dat", "chua", "de"].includes(w38) && n38 === "slot") {
          const e38 = obj38(i + 2);
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        if (w38 === "chot" && ["cho", "slot", "phan", "suat"].includes(n38)
          && rawIs38(i + 1, "chỗ", "slot", "phần", "suất")) {
          const e38 = n38 === "slot" ? obj38(i + 2) : -1;
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        if (w38 === "book" && ["may", "hang", "cho", "slot", "mon"].includes(n38)) {
          const e38 = n38 === "slot" ? obj38(i + 2) : -1;
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        // Hang/may cho, cho hang/may (raw cho = waiting), order
        // truoc/may/hang, dat truoc hang/may/mon, preorder tran.
        if (g38 > 0 && p[g38 + 1] === "cho" && rawIs38(g38 + 1, "chờ")) debt38(i, g38 + 1);
        if (w38 === "cho" && rawIs38(i, "chờ") && goods38(i + 1) > 0) {
          debt38(i, goods38(i + 1));
        }
        if (w38 === "order" && ["truoc", "may", "hang", "mon"].includes(n38)) debt38(i, i + 1);
        if (w38 === "preorder") debt38(i, i);
        if (w38 === "dat" && n38 === "truoc" && ["hang", "may", "mon"].includes(n2_38)) {
          debt38(i, i + 2);
        }
        // No le the/dai hoi/nhay/dai/lau/mai/hoai/chay, tra le
        // the/nhay, le the tran, chay no, chua dut no, dut no:
        // moi flow ke ca phieu/chi duoi + truoc tien, khong slot
        // no that + khach/SDT thi chan tach.
        const debtAdj38 = (j: number) => {
          if ((p[j] === "le" && p[j + 1] === "the")
            || (p[j] === "dai" && p[j + 1] === "hoi")
            || (p[j] === "day" && p[j + 1] === "dua")
            || (p[j] === "dai" && p[j + 1] === "dang")
            || (p[j] === "lat" && p[j + 1] === "nhat")
            || (p[j] === "nho" && p[j + 1] === "giot")
            || (p[j] === "ra" && p[j + 1] === "rich")
            || (p[j] === "keo" && p[j + 1] === "dai")
            || (p[j] === "chong" && p[j + 1] === "chat")) return j + 1;
          if (["nhay", "dai", "lau", "mai", "hoai", "chay"].includes(p[j] || "")) return j;
          return -1;
        };
        if (["no", "tra"].includes(w38)) {
          const e38 = debtAdj38(i + 1);
          if (e38 > 0) debt38(i, e38);
        }
        if (w38 === "le" && n38 === "the" && rawIs38(i, "lê")) debt38(i, i + 1);
        if (w38 === "chay" && n38 === "no" && rawIs38(i, "chây")) debt38(i, i + 1);
        if (w38 === "chua" && n38 === "dut" && n2_38 === "no") debt38(i, i + 2);
        if (w38 === "dut" && n38 === "no" && prev30(i) !== "chua") debt38(i, i + 1);
        // Cuon/quyen/so + no, so ghi chiu/no, cuon/quyen ghi no:
        // no that + khach/SDT thi tieu thu, tra du thi chan.
        if (["cuon", "quyen", "so"].includes(w38) && n38 === "no") debt38(i, i + 1);
        if (w38 === "so" && n38 === "ghi" && ["chiu", "no"].includes(n2_38)) debt38(i, i + 2);
        if (["cuon", "quyen"].includes(w38) && n38 === "ghi"
          && ["no", "chiu"].includes(n2_38)) debt38(i, i + 2);
        // Can no/tien, can/khau/doi tru (+no/tien), bu/tru/khau
        // no: khung can tru khong slot no that thi chan tach.
        // Raw can = need (can no = need debt) khong thuoc khung.
        if (w38 === "can" && rawIs38(i, "cấn") && ["no", "tien"].includes(n38)) debt38(i, i + 1);
        if (["can", "khau", "doi"].includes(w38) && n38 === "tru"
          && rawIs38(i, "cấn", "khấu", "đối")) {
          debt38(i, ["no", "tien"].includes(n2_38) ? i + 2 : i + 1);
        }
        if (["bu", "tru", "khau"].includes(w38) && n38 === "no"
          && rawIs38(i, "bù", "trừ", "khấu")) debt38(i, i + 1);
        // Giu ho/gui nho: gui/de + nho (+may/do), nho + trong/coi/
        // gui/cat/giu/de (+may/do), giu/gui/cat/canh/trong/coi/de/
        // luu + nho (+may/do), luu kho ho (+may/do), luu ho may.
        // Khach de lai/gui may sua, nho sua may giu (khong nho/ho).
        if (["gui", "de"].includes(w38) && n38 === "nho" && rawIs38(i + 1, "nhờ")) {
          const e38 = obj38(i + 2);
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        if (w38 === "nho" && rawIs38(i, "nhờ")
          && ["trong", "coi", "gui", "cat", "giu", "de"].includes(n38)) {
          const e38 = obj38(i + 2);
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        if (["giu", "gui", "cat", "canh", "trong", "coi", "de", "luu"].includes(w38)
          && n38 === "nho" && rawIs38(i + 1, "nhờ")) {
          const e38 = obj38(i + 2);
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        if (w38 === "luu" && n38 === "kho" && n2_38 === "ho") {
          const e38 = obj38(i + 3);
          debt38(i, e38 > 0 ? e38 : i + 2);
        }
        if (w38 === "luu" && n38 === "ho" && obj38(i + 2) > 0) debt38(i, obj38(i + 2));
        if (w38 === "ky" && n38 === "gui") {
          const e38 = obj38(i + 2);
          debt38(i, e38 > 0 ? e38 : i + 1);
        }
        if (w38 === "the" && n38 === "chap" && rawIs38(i, "thế")) debt38(i, i + 1);
        if (w38 === "cam" && n38 === "co" && rawIs38(i, "cầm")) debt38(i, i + 1);
        void n3_38; void rawN38;
      }
      // (21)(22) VONG 39 khung cuoi mua/vu, day man/phu vai-bat-
      // tham-tam-ban, ve chai/sat vun + gui trong/kho ho, cam
      // may/do, can/bu lai no, khau tien, bu so, no dang dac/cham,
      // danh cho residual moi flow/ep loai/ADMIN-SALES/khong dau
      // (sua NO-GO checker V38): grammar slot chat DAU + MODIFIER
      // + VAI SLOT nhu V30-V38. Khung lo/ton chi qua khi khoan
      // giam trich dung slot giam — luc do tieu thu token khung
      // (giam 400k che man/len reu/gia rot/cuoi mua/phu bat khong
      // chan oan), con lai residual ke ca duoi quy, khung truoc
      // tien quy va ten mon nhap moi ban. Khung dat/no/giữ hộ chi
      // qua khi co slot no that + khach/SDT — luc do tieu thu (no
      // that kem no mien man/danh cho/gui trong giu), con lai chan
      // tach, khong nhap tra du/phieu/nhap/chi. Giu: nhap vien
      // carbon+kim loai+aramid + ho vat lieu (4) (vien vai khong
      // phai phu vai), ghi thu ban ve chai/sat vun dung vai danh
      // muc quy truoc tien, cam sac/cap, dat/de cho + nguoi, khach
      // de lai/gui may sua, so tay tran, moc khoa, tam ung luong.
      {
        const w39 = p[i], n39 = next30(i), n2_39 = p[i + 2] || "", n3_39 = p[i + 3] || "";
        const rawIs39 = (j: number, ...forms: string[]) =>
          !hasDiac33 || forms.includes(toks[j]?.raw || "");
        const goods39 = (j: number) => {
          if (["hang", "may", "mon", "kho", "ton"].includes(p[j] || "")) return j;
          if ((p[j] === "san" && p[j + 1] === "pham")
            || (p[j] === "phu" && p[j + 1] === "kien")
            || (p[j] === "linh" && p[j + 1] === "kien")) return j + 1;
          return -1;
        };
        const obj39 = (j: number) => {
          if (["may", "do", "hang", "mon", "suat", "phan"].includes(p[j] || "")) {
            return p[j] === "do" && p[j + 1] === "dac" ? j + 1 : j;
          }
          return -1;
        };
        const loss39 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (discountSlot31(a, b + 1 - a)) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const debt39 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (debtSlot30) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const g39 = goods39(i);
        // --- (21) Khung lo/ton.
        // Cuoi/tan/chot/sap qua/gan cuoi + mua/vu/mot/kieu/mau/
        // dat/date/thoi/nien/doi/the he/dot, noun + cuoi/tan/chot
        // (ke ca ten mon nhap), noun/the he/dong + xua/truoc/co
        // ngoai ten mon nhap (mau cu ten nhap giu nhu V37/V38).
        const seasonEnd39 = (j: number) => {
          if (p[j] === "mua" && rawIs39(j, "mùa")) return j;
          if (p[j] === "vu" && rawIs39(j, "vụ")) return j;
          if (p[j] === "mot" && rawIs39(j, "mốt")) return j;
          if (p[j] === "kieu" && rawIs39(j, "kiểu")) return j;
          if (p[j] === "mau" && rawIs39(j, "mẫu")) return j;
          if (p[j] === "dat" && rawIs39(j, "đát")) return j;
          if (p[j] === "date") return j;
          if (p[j] === "thoi" && rawIs39(j, "thời")) return p[j + 1] === "trang" ? j + 1 : j;
          if (p[j] === "nien" && rawIs39(j, "niên")) return p[j + 1] === "han" ? j + 1 : j;
          if (p[j] === "tuoi" && p[j + 1] === "tho") return j + 1;
          if (p[j] === "vong" && p[j + 1] === "doi") return j + 1;
          if (p[j] === "doi" && rawIs39(j, "đời")) return j;
          if (p[j] === "the" && p[j + 1] === "he" && rawIs39(j, "thế")) return j + 1;
          if (p[j] === "dot" && rawIs39(j, "đợt")) return j;
          return -1;
        };
        if ((w39 === "cuoi" && rawIs39(i, "cuối")) || (w39 === "tan" && rawIs39(i, "tàn"))
          || (w39 === "chot" && rawIs39(i, "chót"))) {
          const e39 = seasonEnd39(i + 1);
          if (e39 > 0) loss39(i, e39);
        }
        if (w39 === "sap" && ["qua", "tan", "cuoi"].includes(n39)) {
          const e39 = seasonEnd39(i + 2);
          if (e39 > 0) loss39(i, e39);
        }
        if (w39 === "gan" && n39 === "cuoi") {
          const e39 = seasonEnd39(i + 2);
          if (e39 > 0) loss39(i, e39);
        }
        if (w39 === "qua" && n39 === "nien" && rawIs39(i + 1, "niên")) loss39(i, i + 1);
        {
          const e39 = seasonEnd39(i);
          if (e39 > 0) {
            const after39 = p[e39 + 1] || "";
            if (["cuoi", "tan", "chot"].includes(after39)
              && rawIs39(e39 + 1, "cuối", "tàn", "chót")) loss39(i, e39 + 1);
            else if (draft.type !== "import" && ["xua", "truoc", "co"].includes(after39)
              && rawIs39(e39 + 1, "xưa", "trước", "cổ")) loss39(i, e39 + 1);
          }
        }
        if (w39 === "dong" && rawIs39(i, "dòng") && draft.type !== "import"
          && ["cu", "xua", "truoc", "co"].includes(n39)
          && rawIs39(i + 1, "cũ", "xưa", "trước", "cổ")) loss39(i, i + 1);
        // Che/day/boc/quan + man/vai/bat/tham/tam/nilon, phu/dap/
        // trum/nam/trai/ke + vai/bat/tham/tam/ban/nilon/man/chieu/
        // chan/men, nam/de/cat + duoi + khung phu, dao nguoc noun
        // phu + che/day/phu/trum/dap, hang/may + khung phu. Raw
        // phu/nam/chan/dap/day dong am (phu kien, nam, chan sac,
        // dap loi, day sac) giu; vien vai khong thuoc khung.
        const coverNoun39 = (j: number) => ["man", "chieu", "chan", "men", "vai", "bat", "tham", "tam", "nilon", "nylon", "ban", "bui", "reu"].includes(p[j] || "")
          && toks[j]?.raw !== "chân" && toks[j]?.raw !== "bàn" && toks[j]?.raw !== "tám"
          && !(p[j] === "man" && hasDiac33 && toks[j]?.raw !== "màn")
          && !(p[j] === "ban" && hasDiac33 && toks[j]?.raw !== "bẩn")
          && !(p[j] === "vai" && hasDiac33 && toks[j]?.raw !== "vải")
          && !(p[j] === "bat" && hasDiac33 && toks[j]?.raw !== "bạt")
          && !(p[j] === "tham" && hasDiac33 && toks[j]?.raw !== "thảm")
          && !(p[j] === "tam" && hasDiac33 && toks[j]?.raw !== "tấm");
        const coverVerb39 = (j: number) => ["dap", "trum", "phu", "nam", "trai", "ke", "che", "day", "boc", "quan"].includes(p[j] || "")
          && toks[j]?.raw !== "đáp" && toks[j]?.raw !== "phụ" && toks[j]?.raw !== "năm"
          && toks[j]?.raw !== "dây" && toks[j]?.raw !== "đầy"
          && !(p[j] === "day" && hasDiac33 && toks[j]?.raw !== "đậy")
          && !(p[j] === "che" && hasDiac33 && toks[j]?.raw !== "che")
          && !(p[j] === "boc" && hasDiac33 && toks[j]?.raw !== "bọc")
          && !(p[j] === "quan" && hasDiac33 && toks[j]?.raw !== "quấn");
        if (coverVerb39(i) && coverNoun39(i + 1)) {
          const e39 = goods39(i + 2);
          loss39(i, e39 > 0 ? e39 : n39 === "man" && n2_39 === "hinh" ? i + 2 : i + 1);
        }
        if (["nam", "de", "cat", "giu"].includes(w39) && n39 === "duoi" && coverNoun39(i + 2)
          && rawIs39(i, "nằm", "để", "cất", "giữ")) loss39(i, i + 2);
        if (coverNoun39(i) && coverVerb39(i + 1)
          && ["vai", "bat", "tham", "tam", "nilon", "nylon", "man"].includes(w39)
          && ["che", "day", "phu", "trum", "dap"].includes(n39)) loss39(i, i + 1);
        if (g39 > 0 && coverVerb39(g39 + 1) && coverNoun39(g39 + 2)) loss39(i, g39 + 2);
        // Reu/ban/moc: len/bam/phu/day/dinh/am/o + reu/ban/moc,
        // reu/ban + bam/phu/day/xanh/den, o moc/reu. Giam co khoan
        // thi tieu thu (giam 400k len reu/che man giu).
        if (["len", "bam", "phu", "day", "dinh", "am", "o"].includes(w39)
          && ["reu", "ban"].includes(n39) && coverNoun39(i + 1)
          && raw30 !== "dây" && raw30 !== "phụ") loss39(i, i + 1);
        if (w39 === "o" && n39 === "moc" && rawIs39(i, "ố") && rawIs39(i + 1, "mốc")) {
          loss39(i, i + 1);
        }
        if (["reu", "ban"].includes(w39) && coverNoun39(i) && (w39 !== "ban" || i > 0)
          && ["bam", "phu", "day", "xanh", "den", "kin"].includes(n39)) loss39(i, i + 1);
        // Ve chai/sat vun: (hang/do/may) + ve chai, (do/hang) +
        // sat/dong/nhom/thep + vun, vun sat, phe sat. Dung vai
        // danh muc quy truoc tien (ghi thu ban ve chai/sat vun)
        // giu nhu phe lieu; duoi quy/ban/phieu/nhap van chan.
        const scrapCashRole39 = (a: number, b: number) => {
          if (draft.type !== "cash" || firstMoney30 <= 0) return false;
          const prefix39 = p.slice(cashCatStart30, a)
            .filter((w) => !moneyRe30.test(w) && !/^\d{5,}$/.test(w));
          // Thu ban ve chai/sat vun: danh muc truoc tien hoac sau
          // tien dang "tien ban ve chai" deu la nguon thu dung vai.
          if (p[cashVerb30] === "thu") {
            return prefix39.every((w) => ["tien", "phi", "khac", "ban"].includes(w));
          }
          return b < firstMoney30
            && prefix39.every((w) => ["tien", "phi", "mua", "khac", "kiem", "ve", "bao", "lap", "cai", "chan", "tan", "sua", "cham", "cuoc", "giao", "ban"].includes(w));
        };
        const scrap39 = (a: number, b: number) => {
          if (!scrapCashRole39(a, b)) loss39(a, b);
        };
        if (w39 === "ve" && n39 === "chai" && rawIs39(i, "ve")) scrap39(i, i + 1);
        if (g39 > 0 && p[g39 + 1] === "ve" && p[g39 + 2] === "chai") scrap39(i, g39 + 2);
        if (w39 === "do" && rawIs39(i, "đồ") && n39 === "ve" && n2_39 === "chai") scrap39(i, i + 2);
        if (["sat", "dong", "nhom", "thep"].includes(w39) && n39 === "vun"
          && rawIs39(i, "sắt", "đồng", "nhôm", "thép") && rawIs39(i + 1, "vụn")) scrap39(i, i + 1);
        if (w39 === "vun" && ["sat", "dong", "nhom", "thep"].includes(n39)
          && rawIs39(i, "vụn")) scrap39(i, i + 1);
        if (["do", "hang", "may"].includes(w39)
          && ["sat", "dong", "nhom", "thep"].includes(n39) && n2_39 === "vun") scrap39(i, i + 2);
        if (w39 === "phe" && ["sat", "dong", "nhom", "thep"].includes(n39)
          && rawIs39(i, "phế")) scrap39(i, i + 1);
        if (["do", "hang"].includes(w39) && n39 === "vun" && rawIs39(i + 1, "vụn")) {
          scrap39(i, i + 1);
        }
        // E/i/thua khach, hang u, nam dong, vut bo/di/hang: giam
        // co khoan thi tieu thu, con lai residual.
        if (w39 === "ban" && ["i", "e"].includes(n39) && rawIs39(i + 1, "ì", "ế")) loss39(i, i + 1);
        if (g39 > 0 && ["e", "i", "u"].includes(p[g39 + 1] || "")
          && rawIs39(g39 + 1, "ế", "ì", "ứ")) loss39(i, g39 + 1);
        if (["e", "thua"].includes(w39) && n39 === "khach"
          && rawIs39(i, "ế", "thưa")) loss39(i, i + 1);
        if (w39 === "khach" && n39 === "thua"
          && rawIs39(i + 1, "thưa")) loss39(i, i + 1);
        if (w39 === "u" && rawIs39(i, "ứ") && ["dong", "hang", "kho", "ton"].includes(n39)) {
          loss39(i, i + 1);
        }
        if (w39 === "nam" && rawIs39(i, "nằm") && n39 === "dong" && rawIs39(i + 1, "đống")) {
          const e39 = goods39(i + 2);
          loss39(i, e39 > 0 ? e39 : i + 1);
        }
        if (w39 === "vut" && rawIs39(i, "vứt")
          && ["bo", "di", "hang", "may", "do", "xo"].includes(n39)) loss39(i, i + 1);
        if (g39 > 0 && p[g39 + 1] === "vut" && rawIs39(g39 + 1, "vứt")) {
          loss39(i, ["di", "bo"].includes(p[g39 + 2] || "") ? g39 + 2 : g39 + 1);
        }
        if (w39 === "do" && rawIs39(i, "đồ") && n39 === "vut") {
          loss39(i, ["di", "bo"].includes(n2_39) ? i + 2 : i + 1);
        }
        // Gia rot/tut/truot/sap/lui + gia, gia + rot/tut/truot/
        // sap/lui/roi/sut/xuong/hao: giam co khoan tieu thu (giam
        // 400k gia rot giu), con lai residual. Sap raw sap (sap
        // het mua la khung mua o tren, khong phai gia sap).
        if (["rot", "tut", "truot", "sap", "lui"].includes(w39) && n39 === "gia"
          && rawIs39(i, "rớt", "tụt", "trượt", "sập", "lùi")) {
          loss39(i, n2_39 === "tri" ? i + 2 : i + 1);
        }
        if (w39 === "gia" && ["rot", "tut", "truot", "sap", "lui", "roi", "sut", "xuong", "hao"].includes(n39)
          && rawIs39(i + 1, "rớt", "tụt", "trượt", "sập", "lùi", "rơi", "sụt", "xuống", "hao")) {
          loss39(i, i + 1);
        }
        // --- (22) Khung dat/no/giữ hộ.
        // Gui/de/cat/giu/luu/tru + trong/canh/ngo/coi (+may/do),
        // nho + ngo/canh/trong/coi, trong/canh/ngo/coi/giu/cat/
        // de/gui + ho/gium/dum (+may/do), gui/cat/giu/de/luu/tru
        // + kho + ho/gium/dum/nho (+may/do), luu tru/tru + ho,
        // ky thac (+may/do), gui ky thac. Khach de lai/gui may
        // sua, nho sua may giu (khong trong/ho/kho ho).
        if (["gui", "de", "cat", "giu", "luu", "tru"].includes(w39)
          && ["trong", "canh", "ngo", "coi"].includes(n39)
          && rawIs39(i, "gửi", "để", "cất", "giữ", "lưu", "trữ")
          && rawIs39(i + 1, "trông", "canh", "ngó", "coi")) {
          const e39 = obj39(i + 2);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        if (w39 === "nho" && rawIs39(i, "nhờ")
          && ["ngo", "canh", "trong", "coi", "cat", "giu", "de", "gui"].includes(n39)) {
          const e39 = obj39(i + 2);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        if (["trong", "canh", "ngo", "coi", "giu", "cat", "de", "gui", "luu", "tru"].includes(w39)
          && ["ho", "gium", "dum"].includes(n39)
          && rawIs39(i, "trông", "canh", "ngó", "coi", "giữ", "cất", "để", "gửi", "lưu", "trữ")
          && rawIs39(i + 1, "hộ", "giùm", "dùm")) {
          const e39 = obj39(i + 2);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        if (["gui", "cat", "giu", "de", "luu", "tru"].includes(w39) && n39 === "kho"
          && ["ho", "gium", "dum", "nho"].includes(n2_39)
          && rawIs39(i, "gửi", "cất", "giữ", "để", "lưu", "trữ")
          && rawIs39(i + 2, "hộ", "giùm", "dùm", "nhờ")) {
          const e39 = obj39(i + 3);
          debt39(i, e39 > 0 ? e39 : i + 2);
        }
        if (w39 === "luu" && n39 === "tru" && ["ho", "gium", "dum", "nho"].includes(n2_39)) {
          const e39 = obj39(i + 3);
          debt39(i, e39 > 0 ? e39 : i + 2);
        }
        if (w39 === "ky" && n39 === "thac" && rawIs39(i, "ký")) {
          const e39 = obj39(i + 2);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        if (w39 === "gui" && n39 === "ky" && n2_39 === "thac") {
          const e39 = obj39(i + 3);
          debt39(i, e39 > 0 ? e39 : i + 2);
        }
        // Cam may/do (cam co), cam may/do (pawn): cam sac/cap giu
        // (obj sac/cap ngoai khung), the chap/cam co da o V38.
        if (w39 === "cam" && ["may", "do", "hang", "mon"].includes(n39)
          && rawIs39(i, "cắm", "cầm")) {
          const e39 = obj39(i + 1);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        // Can/bu/khau/tru/gach/doi + lai/qua/so/no/tien/khoan,
        // tru can/khau, gan/chuyen/sang no: khung can tru khong
        // slot no that thi chan tach. Raw can = need giu, chuyen
        // khoan (thanh toan) giu, tru khoan tien giam dung slot
        // giam o cong khac khong thuoc khung nay.
        if (["can", "bu", "khau", "tru", "gach", "doi"].includes(w39)
          && ["lai", "qua", "so", "no", "tien"].includes(n39)
          && rawIs39(i, "cấn", "bù", "khấu", "trừ", "gạch", "đối")) {
          const e39 = ["lai", "qua"].includes(n39) && ["no", "tien", "so"].includes(n2_39) ? i + 2 : i + 1;
          debt39(i, e39);
        }
        if (w39 === "tru" && ["can", "khau"].includes(n39)
          && rawIs39(i, "trừ") && rawIs39(i + 1, "cấn", "khấu")) debt39(i, i + 1);
        if (["gan", "chuyen", "sang"].includes(w39) && n39 === "no"
          && rawIs39(i, "gán", "chuyển", "sang")) debt39(i, i + 1);
        // No/tra + mien man/dang dac/lang nhang/nhung nhang/loi
        // thoi/chay i/lau nam/tu lau/ton dong/treo lau/khong dut/
        // chua xong/cham/i/hoai/mai/lau/dai/nhay, cum tran mien
        // man/dang dac/lang nhang/nhung nhang/loi thoi/chay i:
        // no that + khach/SDT thi tieu thu (no that kem no mien
        // man giu), tra du/phieu/chi thi chan tach.
        const debtAdj39 = (j: number) => {
          if ((p[j] === "mien" && p[j + 1] === "man")
            || (p[j] === "dang" && p[j + 1] === "dac")
            || (p[j] === "lang" && p[j + 1] === "nhang")
            || (p[j] === "nhung" && p[j + 1] === "nhang")
            || (p[j] === "loi" && p[j + 1] === "thoi")
            || (p[j] === "chay" && p[j + 1] === "i")
            || (p[j] === "lau" && p[j + 1] === "nam")
            || (p[j] === "tu" && p[j + 1] === "lau")
            || (p[j] === "ton" && p[j + 1] === "dong")
            || (p[j] === "treo" && p[j + 1] === "lau")
            || (p[j] === "khong" && p[j + 1] === "dut")
            || (p[j] === "chua" && p[j + 1] === "dut")
            || (p[j] === "chua" && p[j + 1] === "xong")
            || (p[j] === "keo" && p[j + 1] === "dai")
            || (p[j] === "dai" && p[j + 1] === "dang")
            || (p[j] === "day" && p[j + 1] === "dua")
            || (p[j] === "le" && p[j + 1] === "the")
            || (p[j] === "dai" && p[j + 1] === "hoi")
            || (p[j] === "lat" && p[j + 1] === "nhat")
            || (p[j] === "nho" && p[j + 1] === "giot")
            || (p[j] === "ra" && p[j + 1] === "rich")
            || (p[j] === "chong" && p[j + 1] === "chat")
            || (p[j] === "qua" && p[j + 1] === "han")) return j + 1;
          if (["cham", "i", "hoai", "mai", "lau", "dai", "nhay", "chay"].includes(p[j] || "")
            && rawIs39(j, "chậm", "ì", "hoài", "mãi", "lâu", "dai", "nhây", "chây")) return j;
          return -1;
        };
        if (["no", "tra"].includes(w39)) {
          const e39 = debtAdj39(i + 1);
          if (e39 > 0) debt39(i, e39);
        }
        if ((w39 === "mien" && n39 === "man") || (w39 === "dang" && n39 === "dac")
          || (w39 === "lang" && n39 === "nhang") || (w39 === "nhung" && n39 === "nhang")
          || (w39 === "loi" && n39 === "thoi") || (w39 === "chay" && n39 === "i")) {
          debt39(i, i + 1);
        }
        // Danh/gianh/chiem/chot/hen + cho/phan/suat/gach/slot,
        // danh/gianh + may/hang, dat/giu/hen + giu + may/cho,
        // giu truoc may/hang, de + phan/suat/gach: dat/de cho +
        // nguoi (raw cho + kinh ngu/ten) giu nhu V37, khong danh
        // lai o day; cho raw cho (for) khong phai cho (place).
        if (["danh", "gianh", "chiem", "chot", "hen", "chua"].includes(w39)
          && ["cho", "phan", "suat", "gach", "slot"].includes(n39)
          && rawIs39(i, "dành", "giành", "chiếm", "chốt", "hẹn", "chừa")
          && rawIs39(i + 1, "chỗ", "phần", "suất", "gạch", "slot")) {
          const e39 = n39 === "slot" ? obj39(i + 2) : obj39(i + 2);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        if (["danh", "gianh"].includes(w39) && ["may", "hang", "mon"].includes(n39)
          && rawIs39(i, "dành", "giành")) debt39(i, i + 1);
        if (["dat", "giu", "hen"].includes(w39) && n39 === "giu"
          && ["may", "hang", "cho"].includes(n2_39)
          && rawIs39(i + 2, "máy", "hàng", "chỗ")) debt39(i, i + 2);
        if (w39 === "giu" && n39 === "truoc" && ["may", "hang", "cho"].includes(n2_39)
          && rawIs39(i + 2, "máy", "hàng", "chỗ")) debt39(i, i + 2);
        if (w39 === "de" && ["phan", "suat", "gach"].includes(n39)
          && rawIs39(i, "để") && rawIs39(i + 1, "phần", "suất", "gạch")) {
          const e39 = obj39(i + 2);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        if (["giu", "dat"].includes(w39) && ["gach", "slot"].includes(n39)
          && rawIs39(i + 1, "gạch", "slot")) {
          const e39 = obj39(i + 2);
          debt39(i, e39 > 0 ? e39 : i + 1);
        }
        if (w39 === "de" && n39 === "cho" && raw30 === "để" && toks[i + 1]?.raw === "cho"
          && (["anh", "chi", "em", "co", "chu", "bac", "ong", "ba", "khach"].includes(n2_39) || isCap(i + 2))) {
          consumed[i] = true; bad[i] = false; consumed[i + 1] = true; bad[i + 1] = false;
        }
        // Bang ghi no, bang no: chung tu no nhu so tay ghi chiu/
        // nhat ky/danh sach ghi no (V37/V38), no that + khach/SDT
        // thi tieu thu, tra du thi chan. So tay tran giu.
        if (w39 === "bang" && rawIs39(i, "bảng")) {
          if (n39 === "ghi" && ["no", "chiu"].includes(n2_39)) debt39(i, i + 2);
          else if (["no", "chiu"].includes(n39)) debt39(i, i + 1);
        }
        void n3_39;
      }
      // (23)(24) VONG 40 khung phu/vun/nat/mau ma + gui kho/can
      // vao no/no dang dang/len so residual moi flow/ep loai/
      // ADMIN-SALES/khong dau (sua NO-GO checker V39): grammar
      // slot chat DAU + MODIFIER + VAI SLOT nhu V30-V39, mo rong
      // theo HO chu khong synonym le. Khung lo/ton (het/tan nam,
      // cuoi mua mang, phu/dap/che/trum/boc/quan + khan-ao-giay-
      // bao-tui-luoi-mung-rem-dem-ga-nem va ho vat phu, hang/do
      // rac-tai che, vat lieu + vun, hang/may/do nat, am/nam/
      // rong/reu/bui, khach hiem/cau yeu/kho ra hang, mau ma/
      // phien ban/dang/form/thiet ke/dong may + cu-xua, doi/the
      // he/mau/ban + dau) chi qua khi khoan giam trich dung slot
      // giam — luc do tieu thu token khung (giam 400k kem khung
      // moi khong chan oan), con lai residual ke ca duoi quy,
      // khung truoc tien quy va ten mon nhap moi. Khung dat/no/
      // giu ho (trong coi/canh giu/nom ho, gui/luu/cat/de/giu kho
      // may, cam/cam no, can/bu/khau/tru + vao no, bu tru, xoa so
      // no, truy no, no dang dang/khong tra/xua, lau ngay chua
      // tra, muon/tre tra, chia nho/gop no, danh/giu/de/dat/chua
      // rieng, chua may, giu/dat booking, book truoc, len so)
      // chi qua khi co slot no that + khach/SDT — luc do tieu thu
      // (no that kem khung moi giu), con lai chan tach, khong
      // nhap tra du/phieu/nhap/chi. Giu: nhap vien carbon+kim
      // loai+aramid + ho vat lieu (4) (vien/khung/canh + chat
      // lieu khong phai khung phu/vun), nhap khan lau man hinh,
      // mau cu ten mon nhap, ghi thu ban ve chai/sat-giay vun dung
      // vai danh muc quy, cam sac/cap, dat/de cho + nguoi, khach
      // de lai/gui may sua, nho sua may, so tay/moc khoa, tam ung.
      {
        const w40 = p[i], n40 = next30(i), n2_40 = p[i + 2] || "", n3_40 = p[i + 3] || "";
        const rawIs40 = (j: number, ...forms: string[]) =>
          !hasDiac33 || forms.includes(toks[j]?.raw || "");
        const goods40 = (j: number) => {
          if (["hang", "may", "mon", "kho", "ton"].includes(p[j] || "")) return j;
          if ((p[j] === "san" && p[j + 1] === "pham")
            || (p[j] === "phu" && p[j + 1] === "kien")
            || (p[j] === "linh" && p[j + 1] === "kien")) return j + 1;
          return -1;
        };
        const obj40 = (j: number) => {
          if (["may", "do", "hang", "mon", "suat", "phan"].includes(p[j] || "")) {
            return p[j] === "do" && p[j + 1] === "dac" ? j + 1 : j;
          }
          return -1;
        };
        const loss40 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (discountSlot31(a, b + 1 - a)) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const debt40 = (a: number, b: number) => {
          if (a < 0 || b < a || exempt31(a, b + 1 - a)) return;
          if (debtSlot30) {
            for (let j = a; j <= b; j++) { consumed[j] = true; bad[j] = false; }
          } else mark30(a, b);
        };
        const g40 = goods40(i);
        // --- (23) Khung lo/ton.
        // Mua/vu/nam het-tan-cuoi: DAU cuoi/tan/chot/het/sap het/
        // gan cuoi/sap qua + NOUN nam/mua(+mang)/vu(+mua)/mot/
        // kieu/mau(+ma)/dat/date/thoi(+trang)/nien(+han)/doi/the
        // he/dot, NOUN + cuoi/tan/chot/het. Raw nam = nam (year)
        // phan biet nam (five)/nam (lie); het raw het.
        const timeNoun40 = (j: number) => {
          if (p[j] === "nam" && rawIs40(j, "năm")) return j;
          if (p[j] === "mua" && rawIs40(j, "mùa")) return p[j + 1] === "mang" ? j + 1 : j;
          if (p[j] === "vu" && rawIs40(j, "vụ")) return p[j + 1] === "mua" ? j + 1 : j;
          if (p[j] === "mot" && rawIs40(j, "mốt")) return j;
          if (p[j] === "kieu" && rawIs40(j, "kiểu")) {
            return ["dang", "mau"].includes(p[j + 1] || "") ? j + 1 : j;
          }
          if (p[j] === "mau" && rawIs40(j, "mẫu")) return p[j + 1] === "ma" ? j + 1 : j;
          if (p[j] === "dat" && rawIs40(j, "đát")) return j;
          if (p[j] === "date") return j;
          if (p[j] === "thoi" && rawIs40(j, "thời")) return p[j + 1] === "trang" ? j + 1 : j;
          if (p[j] === "nien" && rawIs40(j, "niên")) return p[j + 1] === "han" ? j + 1 : j;
          if (p[j] === "doi" && rawIs40(j, "đời")) return j;
          if (p[j] === "the" && p[j + 1] === "he" && rawIs40(j, "thế")) return j + 1;
          if (p[j] === "dot" && rawIs40(j, "đợt")) return j;
          return -1;
        };
        const endHead40 = (j: number) =>
          ((p[j] === "cuoi" && rawIs40(j, "cuối")) || (p[j] === "tan" && rawIs40(j, "tàn"))
            || (p[j] === "chot" && rawIs40(j, "chót")) || (p[j] === "het" && rawIs40(j, "hết")));
        if (endHead40(i)) {
          const e40 = timeNoun40(i + 1);
          if (e40 > 0) loss40(i, e40);
        }
        if (w40 === "sap" && ["het", "qua", "tan", "cuoi"].includes(n40)) {
          const e40 = timeNoun40(i + 2);
          if (e40 > 0) loss40(i, e40);
        }
        if (w40 === "gan" && ["cuoi", "het"].includes(n40)) {
          const e40 = timeNoun40(i + 2);
          if (e40 > 0) loss40(i, e40);
        }
        {
          const e40 = timeNoun40(i);
          if (e40 > 0 && endHead40(e40 + 1)) loss40(i, e40 + 1);
        }
        // Mau ma/phien ban/kieu dang/dang/form/thiet ke/dong may/
        // dong/mau/ban/doi/the he/kieu/version + cu/xua/truoc/co/
        // dau: khung mau cu khong slot giam thi residual moi flow
        // ke ca ten mon nhap (mau ma cu nhap chan), chi dung
        // "mau cu" ten mon nhap giu nhu V37. Raw ban = ban
        // (version) phan biet ban (sell)/ban (table)/ban (dirty),
        // dang = dang (shape) phan biet dang (progressive).
        const modelNoun40 = (j: number) => {
          if (p[j] === "mau" && p[j + 1] === "ma" && rawIs40(j, "mẫu")) return j + 1;
          if (p[j] === "phien" && p[j + 1] === "ban" && rawIs40(j, "phiên")) return j + 1;
          if (p[j] === "kieu" && p[j + 1] === "dang" && rawIs40(j, "kiểu")) return j + 1;
          if (p[j] === "thiet" && p[j + 1] === "ke" && rawIs40(j, "thiết")) return j + 1;
          if (p[j] === "dong" && p[j + 1] === "may" && rawIs40(j, "dòng")) return j + 1;
          if (p[j] === "the" && p[j + 1] === "he" && rawIs40(j, "thế")) return j + 1;
          if (p[j] === "dang" && rawIs40(j, "dáng")) return j;
          if (p[j] === "form") return j;
          if (p[j] === "version" || p[j] === "ver") return j;
          if (p[j] === "dong" && rawIs40(j, "dòng")) return j;
          if (p[j] === "mau" && rawIs40(j, "mẫu")) return j;
          if (p[j] === "ban" && rawIs40(j, "bản")) return j;
          if (p[j] === "doi" && rawIs40(j, "đời")) return j;
          if (p[j] === "kieu" && rawIs40(j, "kiểu")) return j;
          return -1;
        };
        {
          const e40 = modelNoun40(i);
          if (e40 > 0 && ["cu", "xua", "truoc", "co", "dau"].includes(p[e40 + 1] || "")
            && rawIs40(e40 + 1, "cũ", "xưa", "trước", "cổ", "đầu")) {
            const importMauCu40 = draft.type === "import" && e40 === i
              && w40 === "mau" && p[e40 + 1] === "cu";
            if (!importMauCu40) loss40(i, e40 + 1);
          }
        }
        // Phu/dap/che/trum/boc/quan/day/ke/trai/nam/giang/mac +
        // vat phu khan/ao/giay/bao/tui/luoi/mung/rem/dem/ga/nem/
        // chan/men/chieu/vai/bat/tham/tam/nilon/man/bui/ban/reu/
        // nam/moc/rong, dao nguoc vat phu + dong tu phu, hang/may
        // + dong tu phu + vat phu, nam/de/cat/giu + duoi/trong +
        // vat phu. Raw dong am: phu (accessory), dap (answer),
        // day (cable/full), nam (year/five), chan (foot), ban
        // (table/sell), tam (eight), man (screen raw man) giu;
        // khan lau man hinh (dau mon) va vien vai khong thuoc khung.
        const coverNoun40 = (j: number) => {
          const w = p[j] || "";
          if (!["khan", "ao", "giay", "bao", "tui", "luoi", "mung", "rem", "dem", "ga",
            "nem", "chan", "men", "chieu", "vai", "bat", "tham", "tam", "nilon", "nylon",
            "man", "bui", "ban", "reu", "nam", "moc", "rong"].includes(w)) return false;
          if (w === "khan") return rawIs40(j, "khăn");
          if (w === "ao") return rawIs40(j, "áo");
          if (w === "giay") return rawIs40(j, "giấy", "giày");
          if (w === "tui") return rawIs40(j, "túi");
          if (w === "luoi") return rawIs40(j, "lưới");
          if (w === "mung") return rawIs40(j, "mùng");
          if (w === "rem") return rawIs40(j, "rèm");
          if (w === "dem") return rawIs40(j, "đệm");
          if (w === "nem") return rawIs40(j, "nệm");
          if (w === "chan") return rawIs40(j, "chăn");
          if (w === "men") return rawIs40(j, "mền");
          if (w === "chieu") return rawIs40(j, "chiếu");
          if (w === "vai") return rawIs40(j, "vải");
          if (w === "bat") return rawIs40(j, "bạt");
          if (w === "tham") return rawIs40(j, "thảm");
          if (w === "tam") return rawIs40(j, "tấm");
          if (w === "man") return rawIs40(j, "màn");
          if (w === "bui") return rawIs40(j, "bụi");
          if (w === "ban") return rawIs40(j, "bẩn");
          if (w === "reu") return rawIs40(j, "rêu");
          if (w === "nam") return rawIs40(j, "nấm");
          if (w === "moc") return rawIs40(j, "mốc");
          return true;
        };
        const coverVerb40 = (j: number) => {
          const w = p[j] || "";
          if (!["phu", "dap", "che", "trum", "boc", "quan", "day", "ke", "trai",
            "nam", "giang", "mac"].includes(w)) return false;
          if (w === "phu") return rawIs40(j, "phủ");
          if (w === "dap") return rawIs40(j, "đắp");
          if (w === "trum") return rawIs40(j, "trùm");
          if (w === "boc") return rawIs40(j, "bọc");
          if (w === "quan") return rawIs40(j, "quấn");
          if (w === "day") return rawIs40(j, "đậy");
          if (w === "ke") return rawIs40(j, "kê");
          if (w === "trai") return rawIs40(j, "trải");
          if (w === "nam") return rawIs40(j, "nằm");
          if (w === "giang") return rawIs40(j, "giăng");
          if (w === "mac") return rawIs40(j, "mắc");
          return true;
        };
        if (coverVerb40(i) && coverNoun40(i + 1)) {
          const e40 = goods40(i + 2);
          loss40(i, e40 > 0 ? e40 : n40 === "man" && n2_40 === "hinh" ? i + 2 : i + 1);
        }
        // Dao nguoc chi vat phu ro rang + dong tu phu ro rang:
        // ban/day khong dau la ban day sac (dau mon), khong phai
        // ban (dirty) + day (cover) dao nguoc.
        if (["khan", "ao", "giay", "bao", "tui", "luoi", "mung", "rem", "dem", "ga", "nem"].includes(w40)
          && coverNoun40(i) && ["phu", "dap", "che", "trum", "boc", "quan"].includes(n40)
          && coverVerb40(i + 1)) loss40(i, i + 1);
        if (g40 > 0 && coverVerb40(g40 + 1) && coverNoun40(g40 + 2)) loss40(i, g40 + 2);
        if (["nam", "de", "cat", "giu"].includes(w40) && ["duoi", "trong"].includes(n40)
          && coverNoun40(i + 2) && rawIs40(i, "nằm", "để", "cất", "giữ")) loss40(i, i + 2);
        // Rac/tai che/nat/vun: hang/do/may/mon/kho/ton + rac/tai
        // che/nat, rac thai, dong rac, tai che tran, vat lieu
        // (nhua/kim loai/chi/dong thau/sat thep/sat/dong/nhom/
        // thep/kem/thiec/gang/inox/giay/bia/carton/chai/lo) + vun,
        // vun + vat lieu, phe + vat lieu, nat + bet/bay/nhu/tuom,
        // ve chai + nat. Dung vai danh muc quy thu ban truoc/sau
        // tien (ghi thu ban giay vun/sat vun/ve chai) hoac chi mua
        // dung danh muc truoc tien thi giu; duoi quy/ban/phieu/
        // nhap va khung truoc danh muc khac van chan.
        const scrapCashRole40 = (a: number, b: number) => {
          if (draft.type !== "cash" || firstMoney30 <= 0) return false;
          const prefix40 = p.slice(cashCatStart30, a)
            .filter((w) => !moneyRe30.test(w) && !/^\d{5,}$/.test(w));
          const nextIsMoney40 = b + 1 === firstMoney30 || b + 1 >= p.length;
          if (p[cashVerb30] === "thu") {
            return nextIsMoney40
              && prefix40.every((w) => ["tien", "phi", "khac", "ban"].includes(w));
          }
          return b < firstMoney30 && nextIsMoney40
            && prefix40.every((w) => ["tien", "phi", "mua", "khac"].includes(w));
        };
        const scrap40 = (a: number, b: number) => {
          if (!scrapCashRole40(a, b)) loss40(a, b);
        };
        const material40 = (j: number) => {
          if ((p[j] === "kim" && p[j + 1] === "loai") || (p[j] === "dong" && p[j + 1] === "thau")
            || (p[j] === "sat" && p[j + 1] === "thep")) return j + 1;
          if (["nhua", "chi", "sat", "dong", "nhom", "thep", "kem", "thiec", "gang",
            "inox", "giay", "bia", "carton", "chai", "lo"].includes(p[j] || "")
            && rawIs40(j, "nhựa", "chì", "sắt", "đồng", "nhôm", "thép", "kẽm", "thiếc",
              "gang", "inox", "giấy", "bìa", "carton", "chai", "lọ")) return j;
          return -1;
        };
        if (g40 > 0 && ["rac", "nat"].includes(p[g40 + 1] || "")
          && rawIs40(g40 + 1, "rác", "nát")) scrap40(i, g40 + 1);
        if (w40 === "do" && rawIs40(i, "đồ") && ["rac", "nat"].includes(n40)
          && rawIs40(i + 1, "rác", "nát")) scrap40(i, i + 1);
        if (g40 > 0 && p[g40 + 1] === "tai" && p[g40 + 2] === "che") scrap40(i, g40 + 2);
        if (w40 === "do" && rawIs40(i, "đồ") && n40 === "tai" && n2_40 === "che") scrap40(i, i + 2);
        if (w40 === "rac" && rawIs40(i, "rác") && ["thai", "ruoi"].includes(n40)) scrap40(i, i + 1);
        if (w40 === "dong" && rawIs40(i, "đống") && n40 === "rac") scrap40(i, i + 1);
        if (w40 === "tai" && n40 === "che" && rawIs40(i, "tái")) scrap40(i, i + 1);
        {
          const e40 = material40(i);
          if (e40 > 0 && p[e40 + 1] === "vun" && rawIs40(e40 + 1, "vụn")) scrap40(i, e40 + 1);
          if (g40 > 0) {
            const m40 = material40(g40 + 1);
            if (m40 > 0 && p[m40 + 1] === "vun") scrap40(i, m40 + 1);
          }
        }
        if (w40 === "vun" && rawIs40(i, "vụn")) {
          const e40 = material40(i + 1);
          if (e40 > 0) scrap40(i, e40);
        }
        if (w40 === "phe" && rawIs40(i, "phế")) {
          const e40 = material40(i + 1);
          if (e40 > 0) scrap40(i, e40);
        }
        if (w40 === "nat" && rawIs40(i, "nát")
          && ["bet", "bay", "nhu", "tuom", "rua"].includes(n40)) scrap40(i, i + 1);
        if (w40 === "ve" && n40 === "chai" && n2_40 === "nat") scrap40(i, i + 2);
        if (["vut", "quang", "nem"].includes(w40) && ["xo", "goc"].includes(n40)
          && rawIs40(i, "vứt", "quăng", "ném") && rawIs40(i + 1, "xó", "góc")) loss40(i, i + 1);
        if (w40 === "bo" && rawIs40(i, "bỏ") && ["xo", "goc"].includes(n40)
          && rawIs40(i + 1, "xó", "góc")) loss40(i, i + 1);
        // Am/nam/rong/reu/bui: len/bam/phu/day/dinh/am/o/bi/kin +
        // nam/moc/rong/reu/bui/ban, am + moc/nam/uot, nam/moc/
        // rong/reu/bui + moc/reu/rong/bam/phu/day/kin/mu/xanh/den,
        // hang/may/mon/kho/ton + am/moc/nam/rong/reu/bui. Chong
        // bui/khan lau bui dung vai thuoc tinh khong thuoc khung.
        const moldNoun40 = (j: number) => ["nam", "moc", "rong", "reu", "bui", "ban"].includes(p[j] || "")
          && coverNoun40(j);
        if (["len", "bam", "phu", "day", "dinh", "am", "o", "bi", "kin"].includes(w40)
          && moldNoun40(i + 1) && rawIs40(i, "lên", "bám", "phủ", "đầy", "dính", "ám", "ố", "bị", "kín")) {
          loss40(i, i + 1);
        }
        if (w40 === "am" && rawIs40(i, "ẩm") && ["moc", "nam", "uot"].includes(n40)
          && rawIs40(i + 1, "mốc", "nấm", "ướt")) loss40(i, i + 1);
        if (moldNoun40(i) && ["moc", "reu", "rong", "bam", "phu", "kin", "mu", "xanh", "den"].includes(n40)
          || (["bui", "reu", "moc", "nam", "rong"].includes(w40) && moldNoun40(i) && n40 === "day")
          && rawIs40(i + 1, "mốc", "rêu", "rong", "bám", "phủ", "đầy", "kín", "mù", "xanh", "đen")) {
          loss40(i, i + 1);
        }
        if (g40 > 0 && (moldNoun40(g40 + 1) || (p[g40 + 1] === "am" && rawIs40(g40 + 1, "ẩm")))) {
          loss40(i, g40 + 1);
        }
        if (w40 === "bui" && rawIs40(i, "bụi") && ["mu", "day", "kin", "bam"].includes(n40)
          && rawIs40(i + 1, "mù", "dày", "kín", "bám")) loss40(i, i + 1);
        // Cau yeu/khach hiem/kho ra hang/vang hoe/gia cam dau/vot
        // von/chon-ngam hang: khach + hiem/thua/cham/it/yeu/vang,
        // hiem/thua/cham/it + khach, cau/nhu cau/suc mua + yeu/
        // thap/kem, kho/cham + ra/day/ban/tieu thu + hang, khong
        // chay hang, ra hang cham/kho, vang + hoe/tanh/ngat/khach,
        // gia + cam dau/lao doc, vot/go/cuu + von, chon/ngam/om +
        // hang/may/kho, hang + chon/ngam.
        if (w40 === "khach" && ["hiem", "thua", "cham", "it", "yeu"].includes(n40)
          && rawIs40(i + 1, "hiếm", "thưa", "chậm", "ít", "yếu")) loss40(i, i + 1);
        if (["hiem", "thua", "cham", "it"].includes(w40) && n40 === "khach"
          && rawIs40(i, "hiếm", "thưa", "chậm", "ít")) loss40(i, i + 1);
        if (w40 === "cau" && ["yeu", "thap", "kem"].includes(n40)
          && rawIs40(i, "cầu") && rawIs40(i + 1, "yếu", "thấp", "kém")) loss40(i, i + 1);
        if (w40 === "nhu" && n40 === "cau" && ["yeu", "thap", "kem"].includes(n2_40)
          && rawIs40(i, "nhu") && rawIs40(i + 2, "yếu", "thấp", "kém")) loss40(i, i + 2);
        if (w40 === "suc" && n40 === "mua" && ["yeu", "thap", "kem"].includes(n2_40)
          && rawIs40(i, "sức")) loss40(i, i + 2);
        if (["kho", "cham"].includes(w40) && ["ra", "day", "ban"].includes(n40)
          && rawIs40(i, "khó", "chậm") && goods40(i + 2) > 0) loss40(i, goods40(i + 2));
        if (["kho", "cham"].includes(w40) && n40 === "tieu" && n2_40 === "thu"
          && rawIs40(i, "khó", "chậm")) {
          const e40 = goods40(i + 3);
          loss40(i, e40 > 0 ? e40 : i + 2);
        }
        if (w40 === "khong" && n40 === "chay" && goods40(i + 2) > 0
          && rawIs40(i, "không")) loss40(i, goods40(i + 2));
        if (g40 > 0 && p[g40 + 1] === "khong" && p[g40 + 2] === "chay") loss40(i, g40 + 2);
        if (w40 === "ra" && goods40(i + 1) > 0 && ["cham", "kho"].includes(p[goods40(i + 1) + 1] || "")
          && rawIs40(goods40(i + 1) + 1, "chậm", "khó")) loss40(i, goods40(i + 1) + 1);
        if (w40 === "vang" && ["hoe", "tanh", "ngat", "khach"].includes(n40)
          && rawIs40(i, "vắng") && rawIs40(i + 1, "hoe", "tanh", "ngắt", "khách")) loss40(i, i + 1);
        if (w40 === "gia" && n40 === "cam" && n2_40 === "dau"
          && rawIs40(i + 1, "cắm")) loss40(i, i + 2);
        if (w40 === "gia" && n40 === "lao" && n2_40 === "doc"
          && rawIs40(i + 1, "lao")) loss40(i, i + 2);
        if (["vot", "go", "cuu"].includes(w40) && n40 === "von"
          && rawIs40(i, "vớt", "gỡ", "cứu")) loss40(i, i + 1);
        if (["chon", "ngam", "om"].includes(w40) && goods40(i + 1) > 0
          && rawIs40(i, "chôn", "ngâm", "ôm")) loss40(i, goods40(i + 1));
        if (g40 > 0 && ["chon", "ngam"].includes(p[g40 + 1] || "")
          && rawIs40(g40 + 1, "chôn", "ngâm")) loss40(i, g40 + 1);
        // --- (24) Khung dat/no/giữ hộ.
        // Trong coi/canh giu/nom ho: DAU trong/coi/canh/ngo/nom +
        // trong/coi/canh/ngo/nom/giu/ho/gium/dum (+may/do), DAU
        // gui/de/cat/giu/luu/tru/nho + trong/canh/ngo/coi/nom/giu
        // (+may/do), coi/giữ + dum/gium/ho + may. Khach de lai/gui
        // may sua, nho sua may, de cho + nguoi giu (khong trong/
        // coi/nom/giu sau dau).
        const watch40 = (j: number) => ["trong", "coi", "canh", "ngo", "nom"].includes(p[j] || "")
          && rawIs40(j, "trông", "coi", "canh", "ngó", "nom");
        if (watch40(i) && (watch40(i + 1) || ["giu", "ho", "gium", "dum"].includes(n40)
          || obj40(i + 1) > 0)) {
          const e40 = obj40(i + 2);
          debt40(i, e40 > 0 ? e40 : obj40(i + 1) > 0 ? i + 1 : i + 1);
        }
        if (["gui", "de", "cat", "giu", "luu", "tru", "nho"].includes(w40)
          && (watch40(i + 1) || (w40 !== "giu" && n40 === "giu" && rawIs40(i + 1, "giữ")))
          && rawIs40(i, "gửi", "để", "cất", "giữ", "lưu", "trữ", "nhờ")) {
          const e40 = obj40(i + 2);
          debt40(i, e40 > 0 ? e40 : i + 1);
        }
        if (["coi", "giu", "trong", "canh", "ngo", "nom"].includes(w40)
          && ["dum", "gium", "ho"].includes(n40)
          && rawIs40(i, "coi", "giữ", "trông", "canh", "ngó", "nom")
          && rawIs40(i + 1, "dùm", "giùm", "hộ")) {
          const e40 = obj40(i + 2);
          debt40(i, e40 > 0 ? e40 : i + 1);
        }
        if (w40 === "nho" && rawIs40(i, "nhờ") && ["ho", "gium", "dum"].includes(n40)) {
          const e40 = obj40(i + 2);
          debt40(i, e40 > 0 ? e40 : i + 1);
        }
        // Gui/luu/cat/de/giu/tru + kho (+may/do/ho/gium/dum/nho):
        // gui kho may/luu kho may khong slot no that thi chan tach
        // moi flow; nhap kho (dau nhap) khong thuoc khung.
        if (["gui", "cat", "de", "giu", "luu", "tru"].includes(w40) && n40 === "kho"
          && rawIs40(i, "gửi", "cất", "để", "giữ", "lưu", "trữ")) {
          const e40 = obj40(i + 2);
          if (e40 > 0) debt40(i, e40);
          else if (["ho", "gium", "dum", "nho"].includes(n2_40)) {
            const e2_40 = obj40(i + 3);
            debt40(i, e2_40 > 0 ? e2_40 : i + 2);
          } else debt40(i, i + 1);
        }
        // Cam/cam + no/may/do/hang/mon, cam + co (+may): cam sac/
        // cap giu (sac/cap ngoai khung), cam ket/hua o cong khac.
        if (["cam"].includes(w40) && ["no", "may", "do", "hang", "mon"].includes(n40)
          && rawIs40(i, "cắm", "cầm")) debt40(i, i + 1);
        if (w40 === "cam" && n40 === "co" && rawIs40(i, "cắm", "cầm")) {
          const e40 = obj40(i + 2);
          debt40(i, e40 > 0 ? e40 : i + 1);
        }
        // Can/bu/khau/tru/gach/doi + vao/lai/qua/so/no/tien va
        // can/bu/khau/tru/doi + can/bu/khau/tru/doi (+no/tien/so),
        // tra + can/khau/bu, xoa/gach + (so) + no, truy/doi/nhac
        // + no, doi so/doi chieu (so/no): khung can tru khong slot
        // no that thi chan tach. Raw can = need, doi = change giu.
        const offset40 = (j: number) => ["can", "bu", "khau", "tru", "gach", "doi"].includes(p[j] || "")
          && rawIs40(j, "cấn", "bù", "khấu", "trừ", "gạch", "đối");
        if (offset40(i) && n40 === "vao" && ["no", "tien", "so"].includes(n2_40)) {
          debt40(i, i + 2);
        }
        if (offset40(i) && offset40(i + 1)) {
          debt40(i, ["no", "tien", "so"].includes(n2_40) ? i + 2 : i + 1);
        }
        if (offset40(i) && ["lai", "qua", "so", "no", "tien"].includes(n40)) {
          const e40 = ["lai", "qua"].includes(n40) && ["no", "tien", "so"].includes(n2_40) ? i + 2 : i + 1;
          debt40(i, e40);
        }
        if (w40 === "tra" && ["can", "khau", "bu"].includes(n40)
          && rawIs40(i + 1, "cấn", "khấu", "bù")) debt40(i, i + 1);
        if (["xoa", "gach"].includes(w40) && rawIs40(i, "xóa", "gạch")) {
          if (n40 === "so" && ["no", "chiu"].includes(n2_40)) debt40(i, i + 2);
          else if (["no", "chiu"].includes(n40)) debt40(i, i + 1);
        }
        if (["truy", "doi", "nhac"].includes(w40) && n40 === "no"
          && rawIs40(i, "truy", "đòi", "nhắc")) debt40(i, i + 1);
        if (w40 === "doi" && rawIs40(i, "đối") && ["so", "chieu"].includes(n40)) {
          debt40(i, ["so", "no"].includes(n2_40) ? i + 2 : i + 1);
        }
        // Len/ghi/vao/dua + so (+no/tien/ghi/chiu): len so/len so
        // no khong slot no that thi chan tach; so tay (dau mon) va
        // so quy/sach dung vai khong thuoc khung (so + tay/quy).
        if (["len", "ghi", "vao", "dua"].includes(w40) && n40 === "so"
          && rawIs40(i, "lên", "ghi", "vào", "đưa") && rawIs40(i + 1, "sổ")
          && !["tay", "quy", "sach"].includes(n2_40)) {
          debt40(i, ["no", "tien", "ghi", "chiu"].includes(n2_40) ? i + 2 : i + 1);
        }
        // No dang dang/khong tra/xua, lau ngay chua tra, muon/tre
        // tra, chia nho/gop no: no/tra + dang dang, dang dang tran,
        // dai dang dang, no + khong/chua + tra/dut/xong, lau ngay
        // (chua/khong) tra, muon/tre/cham + tra, tra + muon/tre,
        // no + xua/cu, chia nho (+no), gop/tra gop + no/tien.
        if (w40 === "dang" && n40 === "dang" && rawIs40(i, "đằng") && rawIs40(i + 1, "đẵng")) {
          debt40(i, i + 1);
        }
        if (w40 === "dai" && n40 === "dang" && n2_40 === "dang") debt40(i, i + 2);
        if (["no", "tra"].includes(w40) && n40 === "dang" && n2_40 === "dang") debt40(i, i + 2);
        if (w40 === "no" && ["khong", "chua"].includes(n40)
          && ["tra", "dut", "xong"].includes(n2_40)) debt40(i, i + 2);
        if (w40 === "lau" && n40 === "ngay" && rawIs40(i, "lâu")) {
          if (["chua", "khong"].includes(n2_40) && n3_40 === "tra") debt40(i, i + 3);
          else if (n2_40 === "tra") debt40(i, i + 2);
        }
        if (["muon", "tre", "cham"].includes(w40) && n40 === "tra"
          && rawIs40(i, "muộn", "trễ", "chậm")
          && !["hang", "may", "mon", "kho", "ton", "truong"].includes(p[i - 1] || "")) debt40(i, i + 1);
        if (w40 === "tra" && ["muon", "tre"].includes(n40)
          && rawIs40(i + 1, "muộn", "trễ")) debt40(i, i + 1);
        if (w40 === "no" && ["xua", "cu"].includes(n40)
          && rawIs40(i + 1, "xưa", "cũ")) debt40(i, i + 1);
        if (w40 === "chia" && n40 === "nho" && rawIs40(i, "chia")) {
          debt40(i, ["no", "tien"].includes(n2_40) ? i + 2 : i + 1);
        }
        if (w40 === "gop" && ["no", "tien"].includes(n40) && rawIs40(i, "góp")) debt40(i, i + 1);
        if (w40 === "tra" && n40 === "gop" && rawIs40(i + 1, "góp")) {
          debt40(i, ["no", "tien"].includes(n2_40) ? i + 2 : i + 1);
        }
        // Danh/giu/de/dat/chua/gianh/chiem/chot/hen + rieng/cho/
        // phan/suat/gach/slot/booking (+may/hang), de danh (+rieng/
        // may), chua/danh/gianh/giu/dat + may/hang/mon, book +
        // truoc/may/hang/cho/slot, booking tran: dat/de cho + nguoi
        // (raw cho = for) giu, cho raw cho (place) moi la khung.
        if (["danh", "giu", "de", "dat", "chua", "gianh", "chiem", "chot", "hen"].includes(w40)
          && ["rieng", "cho", "phan", "suat", "gach", "slot", "booking"].includes(n40)
          && rawIs40(i, "dành", "giữ", "để", "đặt", "chừa", "giành", "chiếm", "chốt", "hẹn")
          && rawIs40(i + 1, "riêng", "chỗ", "phần", "suất", "gạch", "slot", "booking")) {
          const e40 = obj40(i + 2);
          debt40(i, e40 > 0 ? e40 : i + 1);
        }
        if (w40 === "de" && n40 === "danh" && rawIs40(i, "để") && rawIs40(i + 1, "dành")) {
          const e40 = n2_40 === "rieng" ? (obj40(i + 3) > 0 ? obj40(i + 3) : i + 2)
            : obj40(i + 2) > 0 ? obj40(i + 2) : i + 1;
          debt40(i, e40);
        }
        if (["chua", "danh", "gianh", "giu", "dat"].includes(w40)
          && ["may", "hang", "mon"].includes(n40)
          && rawIs40(i, "chừa", "dành", "giành", "giữ", "đặt")) debt40(i, i + 1);
        if (w40 === "book" && ["truoc", "may", "hang", "cho", "slot", "mon"].includes(n40)) {
          const e40 = n40 === "slot" ? obj40(i + 2) : -1;
          debt40(i, e40 > 0 ? e40 : i + 1);
        }
        if (w40 === "booking") {
          const e40 = obj40(i + 1);
          debt40(i, e40 > 0 ? e40 : i);
        }
        void n3_40;
      }
      residualGateV41({ p, toks, i, consumed, bad, draft, exempt31,
        discountSlot31, debtSlot30, mark30, next30, hasDiac33, firstMoney30,
        cashCatStart30, cashVerb30, moneyRe30 });
    }
  }
  // Manus hướng 2 (29/12): DỪNG đối kháng đồng nghĩa, chỉ sửa CHẶN
  // OAN theo cấu trúc slot tiền — không thêm danh sách đồng nghĩa.
  // Slot tiền đã đủ và khớp (giảm có khoản trích + trả đủ không nợ,
  // hoặc nợ thật + khách/SĐT) thì phần dư thuần mô tả lý do/trạng
  // thái (không số/tiền/SL, không điều kiện/lựa chọn, không
  // hủy/hoàn/xóa, không nối ý thứ hai) là ghi chú lý do, không chặn
  // oan. Khung đứng một mình không slot tiền vẫn chặn fail-safe như
  // cũ; residual chứa dấu hiệu nguy hiểm vẫn chặn.
  {
    const discountComplete = (draft.type === "sale-phone" || draft.type === "sale-accessory")
      && Number(draft.discount) > 0
      && (draft.type !== "sale-phone" || (Number(draft.debt) === 0 && Number(draft.paid) > 0));
    const debtComplete = draft.type === "sale-phone" && Number(draft.debt) > 0
      && Boolean(String(draft.customerName || "").trim() || String(draft.customerPhone || "").trim());
    if (discountComplete || debtComplete) {
      const DANGER = new Set([
        "neu", "khi", "tuy", "hoac", "hay", "huy", "xoa",
        "va", "voi", "kem", "them", "nua", "cong", "roi", "xong",
        "dung", "cam", "tranh",
      ]);
      const idx = toks.map((t, i) => i)
        .filter((i) => bad[i] || (!consumed[i] && /[a-z0-9]/.test(toks[i].plain)));
      // Va chạm không dấu: thị (thị trường) ≠ thì điều kiện, hoãn
      // (hoãn việc trả) ≠ hoàn tiền — chỉ chặn raw đúng nghĩa nguy hiểm.
      const isDanger = (i: number) => DANGER.has(toks[i].plain)
        || (toks[i].plain === "thi" && toks[i].raw === "thì")
        || (toks[i].plain === "hoan" && toks[i].raw === "hoàn");
      // "không/chưa" trong khung mô tả ("hàng không ai mua") chỉ qua
      // khi không đi cùng động từ phủ định nghiệp vụ ngay sau.
      const negatedAction = idx.some((i) =>
        ["khong", "chua"].includes(toks[i].plain)
        && ["ban", "tra", "thu", "lay", "giao", "nhan", "sua", "doi"].includes(p[i + 1] || ""));
      // Vị trí slot: khung mô tả chỉ miễn khi đứng SAU khoản giảm
      // đã trích (giảm 400k <khung> trả đủ) hoặc sau "còn nợ" trước
      // khách (còn nợ <khung> cho chị Hằng SĐT). Khung đứng trước
      // khoản giảm (giảm khách sỉ/VIP/bao da 200k) vẫn chặn như cũ
      // — đó là modifier chưa nhận diện, không phải lý do sau slot.
      const giamAt = p.findIndex((w) => ["giam", "bot", "ha", "sale", "off"].includes(w));
      const discountMoneyAt = giamAt >= 0
        ? p.findIndex((w, i) => i > giamAt && /^\d[\d.,]*(k|tr\d*|trieu|%|dong|vnd)?$/.test(w) && /\d/.test(w))
        : -1;
      const conNoAt = p.findIndex((w, i) => w === "con" && p[i + 1] === "no");
      const customerAt = conNoAt >= 0
        ? p.findIndex((w, i) => i > conNoAt + 1
          && ((w === "cho" && toks[i].raw === "cho"
            && ["chi", "anh", "em", "co", "chu", "bac", "khach"].includes(p[i + 1] || ""))
            || /^0\d{8,10}$/.test(w)))
        : -1;
      const inSlotPosition = idx.every((i) =>
        (discountComplete && discountMoneyAt >= 0 && i > discountMoneyAt)
        || (debtComplete && conNoAt >= 0 && i > conNoAt + 1
          && (customerAt < 0 || i < customerAt)));
      const descriptive = idx.length > 0 && idx.length <= 6 && !negatedAction && inSlotPosition
        && idx.every((i) => /^[a-z]+$/.test(toks[i].plain)
          && !/[/+%]/.test(toks[i].raw) && !isDanger(i));
      if (descriptive) {
        for (const i of idx) { bad[i] = false; consumed[i] = true; }
      }
    }
  }
  // KHỚP CATALOG THẮNG RESIDUAL (vòng 3): token nằm trong cụm tên
  // món của chính nháp (toàn tên/tiền tố tên + hậu tố model) không
  // phải phần chưa rõ — khung đồng nghĩa chồng biên cụm ("micro
  // thu âm" + "vốn" thành khung âm vốn, "giá đỡ", "bàn phím") không
  // chặn oan; nhãn tiền kề ngay cụm + số tiền slot sau nó cũng là
  // slot của nháp. Khung thật ngoài cụm tên món vẫn chặn như cũ.
  {
    // Chỉ món catalog khớp thật (có productId trong nháp) mới miễn
    // residual — tên nhập mới/tên ghi tay chứa khung lạ vẫn chặn.
    const draftNames: string[] = [];
    for (const prod of draftProducts.filter(Boolean)) draftNames.push(prod.name);
    const SLOT_LABEL = new Set(["von", "gia", "goc", "khach", "tien", "cong"]);
    for (const name of draftNames) {
      const nameToks = plain(String(name || "")).split(/[^a-z0-9]+/).filter(Boolean);
      if (!nameToks.length) continue;
      const variants: string[][] = [nameToks];
      for (let len = nameToks.length - 1; len >= 1; len--) {
        const suffix = nameToks.slice(len);
        if (suffix.every((t) => CATALOG_SPAN_SUFFIX.has(t) || /\d/.test(t))) {
          variants.push(nameToks.slice(0, len));
        }
      }
      for (const seq of variants) {
        // Token gate giữ "3.5mm" một token, tên tách "3 5mm": khớp
        // theo chuỗi token gate đã tách số thập phân tương đương.
        const gateSeq = seq.flatMap((t) => t.split(/(?<=\d)\.(?=\d)/));
        for (let i = 0; i + gateSeq.length <= p.length; i++) {
          const hit = gateSeq.every((w, j) => p[i + j] === w
            || p[i + j].replace(/\./g, " ") === gateSeq.slice(j, j + 2).join(" "));
          if (!hit) continue;
          for (let j = i; j < i + gateSeq.length && j < p.length; j++) {
            bad[j] = false; consumed[j] = true;
          }
          const after = i + gateSeq.length;
          if (after < p.length && SLOT_LABEL.has(p[after])
            && /^\d/.test(p[after + 1] || "")) {
            bad[after] = false; consumed[after] = true;
          }
          if (i > 0 && SLOT_LABEL.has(p[i - 1])) {
            bad[i - 1] = false; consumed[i - 1] = true;
          }
        }
      }
    }
  }
  // Tiền tổng lô nhập kho (vòng 3): khoản tiền = vốn/món × SL đứng
  // sau nhãn tổng/cả lô/tất cả (hoặc trước cả hai/cả lô) là slot
  // tổng của nháp nhập, không phải khoản lạ chưa rõ.
  if (draft.type === "import" && draft.cost != null && draft.qty > 1) {
    const totalVal = draft.cost * draft.qty;
    for (let i = 0; i < p.length; i++) {
      const v = parseMoneyToken(p[i]);
      if (v == null || v !== totalVal) continue;
      const before = p.slice(Math.max(0, i - 4), i).join(" ");
      const after = p.slice(i + 1, i + 4).join(" ");
      if (/\b(tong|ca lo|tat ca)\b/.test(before)
        || /^ca (hai|ba|bon|nam|lo|\d+)\b/.test(after)
        || /^tat ca\b/.test(after)) {
        bad[i] = false; consumed[i] = true;
        for (let j = Math.max(0, i - 4); j < i; j++) {
          if (["tong", "tien", "von", "gia", "goc", "nhap", "kho", "ca", "lo", "tat"].includes(p[j])) {
            bad[j] = false; consumed[j] = true;
          }
        }
        for (let j = i + 1; j < Math.min(p.length, i + 4); j++) {
          if (["ca", "hai", "ba", "bon", "nam", "lo", "tat"].includes(p[j])) {
            bad[j] = false; consumed[j] = true;
          }
        }
      }
    }
  }
  const residual = toks.filter((t, i) => bad[i] || (!consumed[i] && /[a-z0-9]/.test(t.plain)));
  if (!residual.length) return result;
  const shown = [...new Set(residual.map((t) => t.raw))].slice(0, 8).join(" ");
  return {
    ...result, ok: false, draft: null, navigate: null,
    // 30/12 video anh: cảnh báo dài lặp 3-4 dòng cùng một ý. Chặn
    // fail-safe giữ nguyên (draft/giỏ/phiếu/thu-chi/nhập kho đều
    // không tạo), chữ rút còn 1 câu; cảnh báo của nháp bị chặn
    // (SKU/giá vốn...) bỏ vì nháp không còn — sửa câu xong preview
    // parse lại sẽ hiện lại nếu còn.
    answer: `Chưa rõ phần "${shown}" — chặn hỏi rõ, chưa tạo nháp. Anh nói rõ món/máy, số lượng và tiền.`,
    // warnings giữ chi tiết gốc cho API/log/test; UI preview khi bị
    // chặn chỉ hiện answer ngắn, không chồng warnings lặp (video 30/12).
    warnings: [`Chưa rõ phần "${shown}" — chặn hỏi rõ, chưa tạo nháp.`, ...result.warnings],
  };
}
// 30/12 anh báo câu nhập kho tự nhiên Robot không hiểu: đồng nghĩa
// (cho vào kho/hàng về/mua về/bổ sung/nạp kho/nk), đảo thứ tự
// (vốn trước, món trước động từ, IMEI đầu câu), viết tắt (cl/ip13),
// không dấu, "bán 150k" nghĩa giá bán từng bị coi đa ý bán hàng.
// Chuẩn hóa về đúng một câu "nhập kho <món> số lượng.. mã.. imei..
// vốn.. giá bán.." rồi parser nhập kho sẵn có + residual gate chạy
// trên câu chuẩn — không thêm đường ghi kho/tiền mới, vẫn nháp form
// Kho anh xác nhận mới lưu. Câu có ý thứ hai thật (bán cho khách,
// thu/chi, phiếu, hủy/hoàn/xóa, nợ khách, giảm giá, hỏi giá/tồn)
// KHÔNG chuẩn hóa: rơi về parser + fail-safe cũ chặn hỏi rõ.
const IMPORT_SIGNAL_RE = /\bnhap(?:\s+(?:kho|hang|them|vao\s+kho))?\b|\bthem\s+(?:hang|vao\s+kho|kho)\b|\b(?:cho|dua|bo|cat|de)\s+vao\s+kho\b|\bvao\s+kho\b|\bhang\s+ve\b|\bve\s+kho\b|\bmua\s+(?:ve|vao)\b|\bmua\b[^.;]*\bve\s+ban\b|\bbo\s+sung(?:\s+(?:kho|hang))?\b|\bnap\s+kho\b|\bkho\s+them\b|^nk\b|\blay\s+them\b[^.;]*\bkho\b/;
const IMPORT_SECOND_INTENT_RE = /\btao\s+phieu\b|\blap\s+phieu\b|\bsua\s+may\b|\bthay\s+(?:pin|man)\b|\bghi\s+(?:thu|chi)\b|\bthu\s+tien\b|\bchi\s+tien\b|\bhoan\s+tien\b|\bhuy\b|\bxoa\b|\btra\s+may\b|\bban\s+cho\b|\broi\s+ban\b|\bva\s+ban\b|\bkem\b|\bkhach\s+no\b|\bcon\s+no\b|\bdat\s+coc\b|\btra\s+truoc\b|\bhen\s+tra\b|\bbao\s+hanh\b|\bgiam\b|\bchiet\s+khau\b|\bbao\s+nhieu\b|\bcon\s+bao\b|\bkiem\s+tra\b|\bno\s+nha\s+cung\s+cap\b|\bchua\s+tra\b|\bthanh\s+toan\b|\bqua\s+vi\b|\bquet\s+the\b/;
const IMPORT_MONEY_TOKEN_RE = /^-?\d+(?:[.,]\d+)?(?:trieu|tr|k|nghin|ngan|dong|vnd|d)?(?:\/(?:cai|chiec|vien|bo))?$/;
function importMoneyValue(tok: string, unitTok?: string): number | null {
  const t = tok.replace(/\/(?:cai|chiec|vien|bo)$/, "");
  if (/(nghin|ngan)$/.test(t)) {
    const n = parseMoneyToken(t.replace(/(nghin|ngan)$/, "k"));
    return n;
  }
  const v = parseMoneyToken(t);
  if (v == null) return null;
  if (unitTok && /^(nghin|ngan)$/.test(unitTok)) return v * 1000;
  if (unitTok && /^trieu$/.test(unitTok)) return v * 1_000_000;
  if (unitTok && /^dong$/.test(unitTok)) return v;
  return v;
}
function isImportMoneyTok(tok: string): boolean {
  if (!IMPORT_MONEY_TOKEN_RE.test(tok)) return false;
  // Số trần nhỏ là SL/model, không phải tiền (5, 13, 128).
  if (/^\d{1,3}$/.test(tok)) return false;
  return importMoneyValue(tok) != null && (importMoneyValue(tok) as number) > 0;
}
const IMPORT_NAME_VOCAB = new Set((
  "day cap cu bo sac tai nghe bluetooth khongday coday du phong cuong luc op lung bao da vi de tui xach chong soc balo khay dung gio ke thung tay cam gia treo moc khoa vong deo bao tay gang mu hiem binh giu nhiet ly hop chan kep gay dan mieng tam loa mini the nho usb adapter chuot pin man hinh camera mic ron rung vo may kinh chan sim viettel mobifone vinaphone vietnamobile gmobile iphone ip samsung galaxy xiaomi redmi oppo vivo realme huawei honor oneplus nokia tecno infinix asus sony google pixel motorola nothing iqoo poco sharp lg htc zte nubia redmagic lenovo meizu itel vsmart bphone apple pro max plus ultra mini fe lite zin oled trong ngoai truoc sau selfie lightning type magsafe nhanh trang den xanh do vang hong tim xam bac nau suot carbon kim loai aramid nhua da vai mem cung mong nhe ben tot dep xin moi chuan chinh hang quoc te han thai nhat my trung viet linh kien phu dien thoai may but cam ung dong ho thuoc so tay lup den pin sac " +
  "pro max plus ultra note reno find mate magic spark hot camon narzo zenfone xperia nord ace edge nova pura pova aquos blade boc clone loai c " +
  "face id faceid van tay nut phim nguon am luong home ang ten anten khung vien nap mat ep gioang flash wifi ic main mach cam bien luoi oc vit cum duoi cong nghe micro selfie"
).split(" "));
export function normalizeImportSentence(
  raw: string,
  force?: RobotForceIntent,
  dataset?: StoreDataset,
): { canonical: string } | { missing: string[] } | null {
  raw = stripRobotCommandPrefix(raw);
  const p = plain(raw);
  if (!p || isRobotTicketTemplateText(raw)) return null;
  if (force && force !== "AUTO" && force !== "inventory") return null;
  const forced = force === "inventory";
  if (!forced && !IMPORT_SIGNAL_RE.test(p)) return null;
  if (IMPORT_SECOND_INTENT_RE.test(p)) return null;
  // Hỏi cách/guide/phủ định/khung lạ: không chuẩn hóa, parser cũ +
  // fail-safe 41 vòng xử lý (chuẩn hóa chỉ cho lệnh nhập trực tiếp).
  if (/\b(?:hoi|cach|huong dan|lam sao|tu van|tim hieu|thac mac|viec|chuyen|dung|chua|so|lo|ngai|tiec|uong|khi|quai)\b/.test(p)) return null;
  if (/\bkhong\b(?!\s+day\b)/.test(p)) return null;
  if (/\bthu\b/.test(p)) return null;
  if (/\bchi\b(?!\s+ra\s+-?\d)/.test(p)) return null;
  if (/\b\d+[.,]\d+\b(?!\s*(?:k|tr|trieu)\b)/.test(p)) return null; // SL lẻ 3.5
  // Câu đã chuẩn "nhập kho/hàng ..." và không có "bán <tiền>"/viết tắt
  // thì parser cũ xử lý đúng cả fail-safe khung lạ — không chuẩn hóa.
  const needsNormalize = forced
    // Đồng nghĩa nhập kho.
    || /\b(?:cho|dua|bo|cat|de|them)\s+vao\s+kho\b|\bvao\s+kho\b|\bhang\s+ve\b|\bve\s+kho\b|\bmua\s+(?:ve|vao)\b|\bmua\b[^.;]*\bve\s+ban\b|\bbo\s+sung\b|\bnap\s+kho\b|\bkho\s+them\b|^nk\b|\blay\s+them\b[^.;]*\bkho\b/.test(p)
    // Đảo thứ tự: không mở đầu bằng động từ nhập/thêm.
    || !/^(?:nhap|them)\b/.test(p)
    // Giá bán viết tắt, đơn vị đếm lạ, mỗi cái/tổng/nghìn, viết tắt.
    || /(?<!gia )\bban\s+-?\d|(?<!gia )\bban\s+(?:ra|le)\b|\bve\s+ban\b/.test(p)
    || /\b\d+\s+(?:cai|chiec|cuc|vien|tam|mieng|soi)\b|\bmoi\s+(?:cai|chiec)\b|\btong\s+-?\d|\b\d+\s+(?:nghin|ngan)\b/.test(p)
    || /\b(?:cl|ip\d|sl)\b/.test(p)
    // "Nhập kho giúp em." — chỉ từ đệm, thiếu trường: hỏi đúng trường.
    || /\b(?:giup|dum)\b/.test(p)
    || (/\b(?:day sac|cap sac|cu sac|cuong luc|op lung|man hinh|sac du phong)\b/.test(p) && !/[àáâãèéêìíòóôõùúýăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(raw));
  if (!needsNormalize) return null;
  // Khớp catalog thắng chuẩn hóa (vòng 3): đơn vị đếm nằm trong tên
  // món đã có ("2 tấm ứng lực..." tấm là tên món, không phải đơn vị)
  // thì không chuẩn hóa ăn mất token tên — parser nhập kho gốc khớp
  // catalog trực tiếp trên câu nguyên văn.
  if (dataset) {
    const toksN = catalogSpanTokens(p);
    const unitAt = toksN.findIndex((t, i) => i > 0 && /^\d{1,4}$/.test(toksN[i - 1])
      && ["cai", "chiec", "cuc", "vien", "tam", "mieng", "soi"].includes(t));
    if (unitAt >= 0 && catalogSpansIn(dataset, p).some((x) =>
      !isPhoneKind(x.product.kind) && unitAt >= x.start && unitAt < x.end)) return null;
  }
  if (/\bva\b/.test(p)) return null; // nhiều món/ý: fail-safe cũ tách lệnh
  // "bán" chỉ được là giá bán: gia ban/ban ra/ban le/ve ban/de ban/ban <tiền>.
  for (const m of p.matchAll(/\bban\b/g)) {
    const before = p.slice(Math.max(0, (m.index ?? 0) - 10), m.index);
    const after = p.slice((m.index ?? 0) + 3).trim();
    if (/\bgia\s*$/.test(before)) continue;
    if (/^(ra|le)\b/.test(after)) continue;
    if (/\b(?:ve|de)\s*$/.test(before)) continue;
    if (/^-?\d/.test(after)) continue;
    return null;
  }
  if (/-\d/.test(p)) return null; // tiền âm: parser cũ chặn rõ
  const rawToks = raw.split(/[\s,;]+/).filter(Boolean);
  const toks = rawToks.map((t) => plain(t).replace(/[.:;!?]+$/, ""));
  const used = new Array(toks.length).fill(false);
  const mark = (i: number, n = 1) => { for (let j = i; j < Math.min(toks.length, i + n); j++) used[j] = true; };
  const moneyAt = (i: number): { value: number; len: number } | null => {
    if (i >= toks.length) return null;
    // "60 nghìn" / "2 triệu": số nhỏ + đơn vị tiền đứng riêng.
    if (/^\d+(?:[.,]\d+)?$/.test(toks[i]) && /^(nghin|ngan|trieu|dong)$/.test(toks[i + 1] || "")) {
      const v = importMoneyValue(toks[i], toks[i + 1]);
      return v == null ? null : { value: v, len: 2 };
    }
    if (!isImportMoneyTok(toks[i])) return null;
    const unit = toks[i + 1];
    if (unit && /^(nghin|ngan|trieu|dong)$/.test(unit) && /^\d+(?:[.,]\d+)?$/.test(toks[i])) {
      const v = importMoneyValue(toks[i], unit);
      return v == null ? null : { value: v, len: 2 };
    }
    const v = importMoneyValue(toks[i]);
    return v == null ? null : { value: v, len: 1 };
  };
  let cost: number | null = null;
  let price: number | null = null;
  let total: number | null = null;
  let qty: number | null = null;
  let sku = "";
  let imei = "";
  let color = "";
  const COST_LABELS_N = [["don", "gia", "nhap"], ["gia", "thanh", "nhap"], ["tien", "nhap", "kho"], ["gia", "von", "nhap"], ["chi", "phi", "nhap"], ["xuat", "tien"], ["gia", "von"], ["gia", "goc"], ["gia", "nhap"], ["gia", "mua"], ["gia", "si"], ["gia", "thanh"], ["don", "gia"], ["chi", "phi"], ["tien", "von"], ["tien", "nhap"], ["moi", "cai"], ["moi", "chiec"], ["chi", "ra"], ["bo", "ra"], ["lay", "ve"], ["von"], ["goc"]];
  const PRICE_LABELS_N = [["gia", "ban"], ["gia", "khach"], ["gia", "le"], ["ban", "ra"], ["ban", "le"], ["khach"], ["gia"]];
  const scanLabels = (labels: string[][], set: (v: number) => void) => {
    for (let i = 0; i < toks.length; i++) {
      if (used[i]) continue;
      for (const lab of labels) {
        if (lab.every((w, j) => toks[i + j] === w && !used[i + j])) {
          const m = moneyAt(i + lab.length);
          if (m) { set(m.value); mark(i, lab.length + m.len); break; }
        }
      }
    }
  };
  scanLabels(COST_LABELS_N, (v) => { if (cost == null) cost = v; });
  scanLabels(PRICE_LABELS_N, (v) => { if (price == null) price = v; });
  // ban <tiền> / ve ban <tiền> = giá bán.
  for (let i = 0; i < toks.length; i++) {
    if (used[i] || toks[i] !== "ban") continue;
    const m = moneyAt(i + 1);
    if (m) { if (price == null) price = m.value; mark(i, 1 + m.len); if (i > 0 && (toks[i - 1] === "ve" || toks[i - 1] === "de")) mark(i - 1); }
  }
  // tong/het <tiền> = tổng tiền nhập.
  for (let i = 0; i < toks.length; i++) {
    if (used[i] || !["tong", "het"].includes(toks[i])) continue;
    const start = toks[i + 1] === "tien" ? i + 2 : i + 1;
    const m = moneyAt(start);
    if (m) { total = m.value; mark(i, start - i + m.len); }
  }
  // IMEI / SKU / màu / SL nhãn.
  for (let i = 0; i < toks.length; i++) {
    if (used[i]) continue;
    if (toks[i] === "imei" && /^\d{15}$/.test(toks[i + 1] || "")) { imei = toks[i + 1]; mark(i, 2); continue; }
    if (/^\d{15}$/.test(toks[i])) { imei = toks[i]; mark(i); continue; }
    if ((toks[i] === "ma" || toks[i] === "sku") && rawToks[i + 1]) { sku = rawToks[i + 1]; mark(i, 2); continue; }
    if (/^[A-Za-z]{2,}-[A-Za-z0-9][A-Za-z0-9-]*$/.test(rawToks[i]) && (rawToks[i] === rawToks[i].toUpperCase() || /\d/.test(rawToks[i]))) { sku = rawToks[i]; mark(i); continue; }
    if (toks[i] === "mau" && rawToks[i + 1]) { color = rawToks[i + 1]; mark(i, 2); continue; }
    if ((toks[i] === "sl" || toks[i] === "soluong") && /^\d+$/.test(toks[i + 1] || "")) { qty = Number(toks[i + 1]); mark(i, 2); continue; }
    if (toks[i] === "so" && toks[i + 1] === "luong" && /^\d+$/.test(toks[i + 2] || "")) { qty = Number(toks[i + 2]); mark(i, 3); continue; }
    const xm = toks[i].match(/^x(\d{1,4})$/);
    if (xm) { qty = Number(xm[1]); mark(i); continue; }
  }
  // SL ngay sau động từ nhập ("pin ip13 nhập 3", "nhập kho 5 dây").
  for (let i = 0; i < toks.length; i++) {
    if (used[i] || !["nhap", "them", "nk"].includes(toks[i])) continue;
    let j = i + 1;
    if (["kho", "hang", "them"].includes(toks[j] || "")) j++;
    if (/^\d{1,4}$/.test(toks[j] || "") && !used[j]) {
      if (qty == null) qty = Number(toks[j]);
      mark(j);
      if (["cai", "chiec", "vien", "cuc", "bo", "hop", "may", "con", "tam", "mieng", "soi"].includes(toks[j + 1] || "")) mark(j + 1);
    }
  }
  // SL <số> <đơn vị đếm>.
  const UNITS = new Set(["cai", "chiec", "vien", "cuc", "bo", "hop", "may", "con", "tam", "mieng", "soi"]);
  for (let i = 0; i < toks.length - 1; i++) {
    if (used[i] || used[i + 1]) continue;
    if (/^\d{1,4}$/.test(toks[i]) && UNITS.has(toks[i + 1])) {
      if (qty == null) qty = Number(toks[i]);
      mark(i, 2);
    }
  }
  // Tiền trần còn lại: đầu là vốn, sau là giá bán.
  const bare: number[] = [];
  for (let i = 0; i < toks.length; i++) {
    if (used[i]) continue;
    const m = moneyAt(i);
    if (m) { bare.push(m.value); mark(i, m.len); i += m.len - 1; }
  }
  if (cost == null && bare.length) cost = bare.shift() as number;
  if (price == null && bare.length) price = bare.shift() as number;
  if (bare.length) return null; // thừa số tiền không rõ vai: fail-safe cũ
  // Cụm động từ nhập + từ đệm không thuộc tên món.
  const PHRASES = [["nhap", "vao", "kho"], ["cho", "vao", "kho"], ["dua", "vao", "kho"], ["bo", "vao", "kho"], ["cat", "vao", "kho"], ["de", "vao", "kho"], ["them", "vao", "kho"], ["nhap", "kho"], ["nhap", "hang"], ["nhap", "them"], ["them", "hang"], ["them", "kho"], ["hang", "ve"], ["ve", "kho"], ["mua", "ve"], ["mua", "vao"], ["bo", "sung", "kho"], ["bo", "sung", "hang"], ["bo", "sung"], ["nap", "kho"], ["kho", "them"], ["lay", "them"], ["vao", "kho"], ["nhap"], ["mua"], ["nk"]];
  for (const ph of PHRASES) {
    for (let i = 0; i + ph.length <= toks.length; i++) {
      if (ph.every((w, j) => toks[i + j] === w && !used[i + j])) mark(i, ph.length);
    }
  }
  const FILLER = new Set(["toi", "cho", "giup", "em", "anh", "chi", "a", "voi", "nhe", "nha", "oi", "luon", "ngay", "them", "vao", "kho", "ve", "hang", "mon", "do"]);
  const nameToks: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    if (used[i] || FILLER.has(toks[i])) continue;
    nameToks.push(rawToks[i]);
  }
  // Viết tắt tên món/model.
  const expand = (t: string): string => {
    const pt = plain(t);
    if (pt === "cl") return "cường lực";
    if (pt === "pk") return "phụ kiện";
    if (pt === "lk") return "linh kiện";
    if (pt === "mh") return "màn hình";
    if (pt === "sdp") return "sạc dự phòng";
    if (pt === "tn") return "tai nghe";
    if (pt === "dt") return "điện thoại";
    const ip = pt.match(/^ip(\d{1,2})(prm|prmax|pm|pro|max|plus)?$/);
    if (ip) return `iPhone ${ip[1]}${["pm", "prm", "prmax"].includes(ip[2] || "") ? " Pro Max" : ip[2] ? ` ${ip[2]}` : ""}`;
    if (pt === "ip") return "iPhone";
    if (pt === "ss") return "Samsung";
    if (pt === "samsung") return "Samsung";
    if (pt === "viettel") return "Viettel";
    if (pt === "mobifone") return "MobiFone";
    if (pt === "vinaphone") return "VinaPhone";
    if (pt === "galaxy") return "Galaxy";
    return t;
  };
  // Cụm món không dấu -> có dấu (residual/catalog đọc đúng tên).
  const PHRASE_EXPAND: Array<[string, string]> = [
    ["day sac", "dây sạc"], ["cap sac", "cáp sạc"], ["cu sac", "củ sạc"],
    ["bo sac", "bộ sạc"], ["sac du phong", "sạc dự phòng"], ["sac khong day", "sạc không dây"],
    ["cuong luc", "cường lực"], ["op lung", "ốp lưng"], ["bao da", "bao da"],
    ["man hinh", "màn hình"], ["linh kien", "linh kiện"], ["phu kien", "phụ kiện"],
    ["dien thoai", "điện thoại"], ["the nho", "thẻ nhớ"], ["kinh lung", "kính lưng"],
    ["chan sac", "chân sạc"], ["vo may", "vỏ máy"], ["mieng dan", "miếng dán"],
    ["tam dan", "tấm dán"], ["de sac", "đế sạc"], ["moc khoa", "móc khóa"],
    ["day deo", "dây đeo"], ["ban phim", "bàn phím"], ["chuot", "chuột"],
    ["van tay", "vân tay"], ["nut nguon", "nút nguồn"], ["nut am luong", "nút âm lượng"],
    ["nut home", "nút home"], ["ang ten", "ăng ten"], ["nap lung", "nắp lưng"],
    ["khung vien", "khung viền"], ["loa trong", "loa trong"], ["loa ngoai", "loa ngoài"],
    ["camera truoc", "camera trước"], ["camera sau", "camera sau"], ["kinh camera", "kính camera"],
    ["kinh mat", "kính mắt"], ["khay sim", "khay SIM"], ["cap man hinh", "cáp màn hình"],
    ["cap nguon", "cáp nguồn"], ["cap am luong", "cáp âm lượng"], ["cum sac", "cụm sạc"],
    ["duoi sac", "đuôi sạc"], ["bo mach", "bo mạch"], ["cam bien", "cảm biến"],
    ["den flash", "đèn flash"], ["den nen", "đèn nền"], ["luoi loa", "lưới loa"],
    ["oc vit", "ốc vít"], ["face id", "Face ID"],
  ];
  let nameJoined = nameToks.join(" ");
  for (const [from, to] of PHRASE_EXPAND) {
    nameJoined = nameJoined.replace(new RegExp(`\\b${from}\\b`, "gi"), to);
  }
  const expanded = nameJoined.split(/\s+/).filter(Boolean).map(expand);
  // "samsung s23" -> "Samsung Galaxy S23" (residual/model đọc đúng).
  for (let i = 0; i + 1 < expanded.length; i++) {
    if (expanded[i] === "Samsung" && /^[a-z]\d{1,3}$/i.test(expanded[i + 1])) {
      expanded.splice(i + 1, 0, "Galaxy");
      expanded[i + 2] = expanded[i + 2].toUpperCase();
    }
  }
  const name = expanded.join(" ").trim();
  const namePlain = plain(name).replace(/\b\d{1,4}\b/g, " ").replace(/\s+/g, " ").trim();
  const nameToksPlain = namePlain.split(" ").filter(Boolean);
  const nameKnown = namePlain.length >= 3
    && !/^(kho|hang|mon|may|do|von|gia|tien|goc)$/.test(namePlain)
    // Tên rác không nguyên âm ("đ sdd" trong video) = thiếu tên;
    // "dây sạc" (day sac) có nguyên âm nên vẫn là tên thật.
    && nameToksPlain.some((t) => /[aeiouy]/.test(t));
  // SL đứng đầu tên ("5 dây sạc") parser chuẩn tự đọc; SL nhãn đã tách.
  if (total != null && cost == null) {
    const q = qty ?? Number((name.match(/^(\d{1,4})\b/) || [])[1] || 0);
    if (q > 0 && total % q === 0) cost = total / q;
    else return { missing: ["giá vốn/món (tổng tiền chưa chia rõ theo số lượng)"] };
  }
  if (!nameKnown && !sku && !imei) {
    const missing = ["tên món/máy"];
    if (qty == null && !/^\d+\b/.test(name)) missing.push("số lượng");
    if (cost == null) missing.push("giá vốn");
    return { missing };
  }
  // Tên món phải thuộc vocab họ món/model/màu hoặc catalog thật;
  // token khung lạ (đặt chỗ/lỡ mùa/mẫu mã cũ...) thì không chuẩn hóa,
  // rơi về fail-safe cũ chặn hỏi rõ.
  const catalogVocab = new Set<string>();
  for (const prod of dataset?.products ?? []) {
    for (const t of plain(`${prod.name} ${prod.model} ${prod.sku} ${prod.brand}`).split(/[\s-]+/)) catalogVocab.add(t);
  }
  const nameCheckToks = plain(name).split(/[\s-]+/).filter((t) => t && !/^\d+$/.test(t) && !/\d/.test(t));
  if (nameKnown && nameCheckToks.some((t) => !IMPORT_NAME_VOCAB.has(t) && !catalogVocab.has(t))) return null;
  const parts = ["nhập kho", name];
  if (qty != null) parts.push(`số lượng ${qty}`);
  if (sku) parts.push(`mã ${sku}`);
  if (imei) parts.push(`imei ${imei}`);
  if (color) parts.push(`màu ${color}`);
  if (cost != null) parts.push(`vốn ${cost}d`);
  if (price != null) parts.push(`giá bán ${price}d`);
  return { canonical: parts.filter(Boolean).join(" ") };
}

/** Preview phiếu tách từng linh kiện (prompt 30/12): tên, yêu cầu,
 * nguồn Trong/Ngoài/Chưa khớp, SKU, giá gốc (chỉ showCost), giá
 * khách, trạng thái chờ — chưa lưu phiếu/trừ kho/ghi quỹ. */
function ticketPreviewAnswer(
  draft: RobotTicketDraft, total: number, remaining: number, ctx: RobotContext, extra = "",
): string {
  const partLine = (part: RobotPart) => {
    const source = part.where === "trong kho"
      ? "Trong kho · Chờ xác nhận xuất kho"
      : part.where === "ngoài kho"
        ? "Ngoài kho · Chờ mua linh kiện"
        : "Chưa khớp mã kho · chọn mã trong kho hoặc ghi rõ ngoài kho";
    return `• ${part.name}${part.request ? ` (${part.request})` : ""} × ${part.qty} — ${source}${part.sku ? ` · SKU ${part.sku}` : ""}${part.stock != null ? ` · tồn ${part.stock}` : ""}${showCostOf(ctx) ? ` · giá gốc ${part.cost == null ? "chưa ghi" : formatVnd(part.cost)}` : ""} · giá khách ${part.sale == null ? "chưa ghi" : formatVnd(part.sale)}`;
  };
  const head = `Nháp phiếu ${draft.customerName || "khách (trống)"}${draft.customerPhone ? ` · SĐT ${draft.customerPhone}` : " · SĐT trống"} · ${draft.model || "chưa thiết bị"}${draft.imei ? ` · IMEI ${draft.imei}` : ""} · tổng dự kiến ${formatVnd(total)} · còn lại dự kiến ${formatVnd(remaining)}${extra}.`;
  const lines = draft.parts.length ? `\n${draft.parts.map(partLine).join("\n")}` : "";
  return `${head}${lines}\nChưa lưu phiếu chính, chưa ghi sổ / chưa trừ kho — anh kiểm rồi xác nhận trong app chính mới lưu/xuất kho/ghi quỹ.`;
}

export function parseRobotCommand(input: string, ctx: RobotContext, opts?: { forceIntent?: RobotForceIntent }): RobotResult {
  const rawOriginal = stripRobotInvisibles(String(input || "")).trim();
  // Tiền tố Nghiệp vụ:/Lệnh:/Yêu cầu:/Nội dung: (có/không dấu, lặp
  // lớp) bỏ qua trước mọi phân tích + residual gate.
  const raw = stripRobotCommandPrefix(rawOriginal);
  if (!raw) {
    return {
      intent: "unknown", ok: false, draft: null, navigate: null, robotSourceText: rawOriginal,
      answer: hasRobotCommandPrefix(rawOriginal)
        ? "Anh nhập nội dung lệnh sau tiền tố — VD: \"Nghiệp vụ: nhập kho 2 pin iPhone 13 Pro Max, vốn 325k\" hoặc \"hỏi tồn kho pin iPhone 13 Pro\". Chưa tạo nháp, chưa ghi sổ / chưa trừ kho."
        : "Anh nhập nội dung lệnh — VD: \"nhập kho 2 pin iPhone 13 Pro Max, vốn 325k\", \"tạo phiếu thay pin iPhone 11\", \"hỏi tồn kho pin iPhone 13 Pro\".",
      warnings: [],
    };
  }
  // Câu phiếu prompt 30/12 chuẩn hóa về khung parser/residual đã
  // nhận: trường để trống = trống thật (bỏ cụm), "pin trong kho"
  // nguồn trong kho (khớp SKU thì trong kho, không khớp thì Chưa
  // khớp mã kho — không tự ngoài kho), giá trần sau linh kiện là
  // giá khách, "lưng ngoài kho 550k" là thay kính lưng ngoài kho.
  // Nhập kho bằng Excel (30/12 bổ sung): câu lệnh mở bộ chọn file ở
  // panel Robot; preview/kiểm tra/xác nhận nằm ở module excel-import,
  // parser không tạo nháp tiền/kho từ câu lệnh này.
  if (isExcelImportCommand(plain(raw))) {
    if (!ctx.isAdmin) {
      return { intent: "excel-import", ok: false, draft: null, navigate: null, robotSourceText: rawOriginal,
        answer: "", warnings: ["Nhập kho từ Excel chỉ ADMIN — SALES không nhập/sửa kho."] };
    }
    return { intent: "excel-import", ok: true, draft: null, navigate: null, robotSourceText: rawOriginal,
      answer: `Anh bấm "Chọn file Excel" (.xlsx/.xls/.csv) ngay dưới ô lệnh — Robot quét file, hiện bản xem trước kiểm tra từng dòng (trùng SKU cộng tồn, tồn 0 loại, giá 0 cảnh báo). ${EXCEL_SAFETY_TEXT}`,
      warnings: [] };
  }
  let rawCmd = raw;
  // Hỏi tồn một món cụ thể kèm đuôi "sắp hết chưa/còn không" vẫn là
  // tra cứu món đó, không phải báo cáo sắp hết toàn kho.
  if (/\b(hoi ton|ton kho|ton)\b/.test(plain(rawCmd))
      && /\b(pin|man hinh|cuong luc|day sac|cu sac|op lung|tai nghe|iphone|samsung)\b/.test(plain(rawCmd))) {
    rawCmd = rawCmd.replace(/\s+(sắp hết chưa|sắp hết không|còn hàng không|còn không|sap het chua|sap het khong|con hang khong|con khong)\s*[?.!]*\s*$/i, "");
  }
  if (!isRobotTicketTemplateText(rawCmd)
    && /\b(?:tao|lap)\s+phieu\b|\btiep\s+nhan\b|\bthay\b/.test(plain(rawCmd))) {
    rawCmd = rawCmd
      .replace(/\b(?:khách|khach)\s+(?:và|va)\s+(?:sđt|sdt)\s+(?:để trống|de trong|trống|trong)\b/gi, " ")
      .replace(/\b(?:khách hàng|khach hang|khách|khach|sđt|sdt|imei|thiết bị|thiet bi|model)\s+(?:để trống|de trong)\b/gi, " ")
      .replace(/(^|[,;]\s*)(lưng|lung)(\s+(?:ngoài kho|ngoai kho|trong kho)\b)/gi, "$1thay kính lưng$3")
      .replace(/(^|[,;]\s*)(pin|màn hình|man hinh|kính lưng|kinh lung|loa|mic|camera|chân sạc|chan sac)(\s+(?:ngoài kho|ngoai kho|trong kho)\b)/gi, "$1thay $2$3")
      .replace(/\b(pin|màn hình|man hinh|kính lưng|kinh lung|lưng|lung|loa|mic|camera|chân sạc|chan sac)\s+trong kho\b/gi, "$1")
      .replace(/\b(thay\s+(?:pin|màn hình|man hinh|kính lưng|kinh lung|lưng|lung|loa|mic|camera|chân sạc|chan sac)(?:\s+(?:ngoài kho|ngoai kho))?)\s+(\d[\d.,]*\s*(?:trieu|tr|k|dong|vnd|đ)(?![a-z0-9]))/gi, "$1 khách $2");
  }
  // Nhập kho tự nhiên: chuẩn hóa rồi parse câu chuẩn (residual gate
  // trên câu chuẩn). Thiếu trường cốt lõi thì hỏi đúng trường thiếu,
  // không chặn chung, không tạo nháp rác.
  const norm = normalizeImportSentence(rawCmd, opts?.forceIntent, ctx.dataset);
  if (norm && "missing" in norm) {
    if (!ctx.isAdmin) {
      return { intent: "import", ok: false, answer: "", warnings: ["Nhập kho chỉ ADMIN — SALES không nhập/sửa kho."], draft: null, navigate: null, robotSourceText: raw };
    }
    return {
      intent: "import", ok: false, draft: null, navigate: null, robotSourceText: raw,
      answer: `Thiếu ${norm.missing.join(", ")} — anh bổ sung rồi Robot điền nháp nhập kho. VD: "nhập kho 5 dây sạc vốn 60k giá bán 150k".`,
      warnings: [],
    };
  }
  if (norm && "canonical" in norm) {
    const result = parseRobotCommandInner(norm.canonical, ctx, opts);
    const gated = residualGate(norm.canonical, ctx, result);
    return { ...gated, robotSourceText: raw };
  }
  const result = parseRobotCommandInner(rawCmd, ctx, opts);
  return { ...residualGate(rawCmd, ctx, result), robotSourceText: rawOriginal };
}

function parseRobotCommandInner(input: string, ctx: RobotContext, opts?: { forceIntent?: RobotForceIntent }): RobotResult {
  const rawText = stripRobotCommandPrefix(input);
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
      && !warnings.some((w) => /tối đa 1 pin|vượt tồn|cần \d+ nhưng kho còn|chưa có giá bán|Hết hàng|Trả trước âm|Giảm giá âm|vượt tổng dự kiến|vượt 100%|số lượng (?:linh kiện )?0/i.test(w))
      && !(draft.paidBefore > total && total > 0);
    const existingCustomer = draft.customerPhone
      ? ctx.dataset.tickets.find((t) => t.customerPhone === draft.customerPhone)
      : undefined;
    if (existingCustomer) warnings.push(`SĐT đã có phiếu của ${existingCustomer.customerName} — Robot không tạo trùng khách, anh kiểm tên.`);
    return {
      ...base, intent: "ticket", ok: canFill, warnings,
      draft: { type: "ticket", ticket: draft, total, remaining },
      answer: ticketPreviewAnswer(draft, total, remaining, ctx,
        `${pending.length ? " · Chưa khớp mã kho" : ""}${skippedDisabled ? ` · đã bỏ qua ${skippedDisabled} linh kiện tắt` : ""}`),
    };
  }
  const textNoSku = text.replace(/\b[A-Za-z]{1,12}(?:-[A-Za-z0-9]+)+\b/g, " ");
  // Tiền âm sau nhãn tiền (giá/vốn/gốc/khách/thu/chi/giảm/trả trước/
  // cọc/công): chặn, không nuốt dấu trừ thành số dương. Dấu gạch nối
  // model/dung lượng ("iPhone 13 - 128GB") không phải tiền âm.
  const pNoSku = plain(textNoSku);
  const negMoney = pNoSku.match(/-\s*\d+(?:[.,]\d+)?\s*(?:trieu|tr|k|dong|vnd|d)?\b/);
  // Kỳ "11-2026" / ngày hẹn "30-12" có gạch nối, không phải tiền âm.
  const negBefore = pNoSku.slice(0, negMoney?.index ?? 0).trimEnd().split(/\s+/).pop() || "";
  const negIsPeriod = negMoney != null
    && ((/^\d{1,2}$/.test(negBefore) && /^-\s*(?:20\d{2}|\d{1,2})$/.test(negMoney[0].trim()))
      || (/^20\d{2}$/.test(negBefore) && /^-\s*(?:0?[1-9]|1[0-2])$/.test(negMoney[0].trim())));
  if (negMoney && !negIsPeriod && /\b(gia|von|goc|khach|thu|chi|giam|tra truoc|dat coc|coc|cong|dua|bu|nop|dong)\b/.test(pNoSku.slice(0, (negMoney.index ?? 0) + 1))) {
    return { ...base, warnings: ["Số tiền âm không hợp lệ — Robot chặn, không ghi dữ liệu."] };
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

  // Câu hỏi cách làm CẤU TRÚC mọi khung hỏi cách (checker V12+V13):
  // tiền tố/giữa câu/hậu tố — có cách nào/các bước/phương pháp/cách
  // thức/quy trình/cách + động từ nghiệp vụ/làm sao/làm như nào/sao
  // để/thế nào để/cần-phải làm gì/làm sao/bắt đầu từ đâu/cho mình hỏi
  // cách/hỏi chút cách/robot ơi cách/làm ơn chỉ giúp cách, hoặc hậu
  // tố kiểu gì/kiểu nào/ra sao/như nào/như thế nào/bằng cách gì sau
  // động từ tạo/bán/ghi/nhập/thu nợ/hủy — intent guide mọi họ
  // (phiếu/bán/chi/nhập/thu/hủy/doanh thu/mở màn), trả hướng dẫn
  // đúng màn + cách gõ lệnh trực tiếp, TUYỆT ĐỐI không dựng nháp
  // nghiệp vụ để bấm nhầm xác nhận. Lệnh thật giữ nguyên; "cáp cách
  // nhiệt/điện", "khoảng cách", "cách đây/nhau", tên khách "chị
  // Cách" (có dấu phân biệt với "chỉ cách") không phải khung guide.
  const guideRawPlain = plain(rawText);
  let guideScan = maskCatalogTriggers(dataset, guideRawPlain)
    .replace(/\bcap cach\b/g, "cap xmon")
    .replace(/\bkhoang cach\b/g, "khoang xmon")
    .replace(/\bcach (day|nhau|biet)\b/g, "xmon $1");
  if (/(?:[Cc]hị|[Aa]nh|[Ee]m|[Cc]ô|[Cc]hú|[Bb]ác)\s+Cách/.test(rawText)) {
    guideScan = guideScan.replace(/\b(chi|anh|em|co|chu|bac) cach\b/g, "$1 xmon");
  }
  const GUIDE_ACTION = "(?:tao|lap|ban|ghi|nhap|thu|chi|sua|thay|huy|xoa|hoan|tra|mo|them|thanh toan|kiem tra|su dung|dung)";
  // Khung hỏi/tìm hiểu/tư vấn CẤU TRÚC (checker V15): động từ hỏi
  // (tìm hiểu/hỏi/thắc mắc/tư vấn/tham khảo/xin ý kiến) + chuỗi bổ
  // ngữ bất kỳ (han/chút/xíu/thêm/kỹ/rõ/cặn kẽ/chi tiết...) + (về)
  // việc/chuyện/vấn đề/nội dung/thủ tục/quy trình/cách thức/cách
  // (hoặc trần) + động từ nghiệp vụ là câu hỏi cách làm, không nháp
  // phiếu/chi/bán/nhập. "Hỏi giá" trần không có động từ nghiệp vụ
  // sau khung nên giữ trả giá; lệnh thật giữ nguyên.
  const GUIDE_ASK = "(?:pho bien kien thuc|pho bien|truyen dat|giang giai|dien giai|thuyet minh|thuyet trinh|trinh bay|phan tich|mo xe|tham van|xin kinh nghiem|chia se kinh nghiem|buoi chia se|chia se|kinh nghiem|ke nghe|tam su|khai sang|ngam cuu|toa dam|hoi thao|hoi nghi|dien thuyet|tam tinh|man dam|seminar|workshop|huan luyen|dao tao|tap huan|dien dan|buoi hop|cuoc hop|buoi thao luan|thao luan|lop hoc|khoa hoc|buoi hoc|bai giang|buoi giang|phong van|khao sat|nghien cuu|trao doi|ban bac|giang|tim hieu|hoi y kien|xin loi khuyen|loi khuyen|y kien|chi giao|chi dan|chi bao|giai thich|giai dap|hoc hoi|day|hoc|hoi|thac mac|tu van|tham khao|nghe tu van|xin y kien|can y kien)";
  const GUIDE_DISCUSS = "(?:nghien cuu|xem xet|trao doi|thao luan|ban bac|ban luan|noi chuyen|doc|ban)";
  const GUIDE_DISCUSS_FRAME = " (?:ve )?(?:viec|chuyen|van de|noi dung|thu tuc|quy trinh|cach thuc|phuong phap|trinh tu|cach)";
  const GUIDE_ASK_MOD = "(?: (?:han|tham|chut|xiu|ti|nho|them|ky|ro|can ke|chi tiet|qua|voi|nhe|nha|giup|dum|ho|thao luan|em|anh|chi|co|chu|bac|minh|toi|cho|nghe|biet|cach|kien thuc|kinh nghiem|sau|ro rang)){0,3}";
  const GUIDE_FRAME_NOUN = "(?: (?:ve )?(?:viec|chuyen|van de|noi dung|thu tuc|quy trinh|cach thuc|phuong phap|trinh tu|cach)| ve)?";
  const guidePrefix = new RegExp(
    "^(?:(?:robot|bot)(?: oi)? |anh |em )?(?:lam on |vui long |xin )?"
    + "(?:(?:cho (?:minh|toi|anh|em) )?hoi (?:chut |ti |nho )?(?:cach|lam sao|lam the nao|lam nhu nao)"
    + "|chi (?:giup |dum |ho )?(?:cho )?(?:minh |toi |anh |em )?cach"
    + "|day (?:minh |toi |anh |em )?cach"
    + "|huong dan(?: (?:cho|minh|toi|anh|em|giup))?(?: cach)?"
    + "|co cach(?: nao| gi)?(?: de)?"
    + "|cac buoc|buoc (?:de|tao|ban|ghi|nhap|thu|chi)"
    + "|phuong phap|cach thuc|quy trinh|trinh tu|thu tuc"
    + "|cach(?: nao| gi)?(?: de)?"
    + "|lam (?:sao|the nao|nhu nao|kieu gi|kieu nao|cach nao)(?: de)?"
    + "|sao de|the nao de|nhu nao de|kieu gi de|kieu nao de"
    + "|muon biet cach|can biet cach|biet cach|chi dan(?: cach)?"
    + "|can lam gi(?: de)?|phai lam (?:sao|gi|the nao|nhu nao)(?: de)?"
    + "|lam gi de|bat dau tu dau(?: de)?|tu dau de"
    // Khung hỏi-về-việc (checker V14): (muốn/cho/xin) hỏi/thắc mắc +
    // (về) việc/chuyện/vấn đề/nội dung + động từ nghiệp vụ là câu hỏi
    // cách làm, không nháp phiếu/chi/bán/nhập — "hỏi giá" trần không
    // có khung việc nên không guide oan.
    + `|(?:(?:muon|cho|xin|can|nho)(?: (?:minh|toi|anh|em|duoc|nghe))? )?(?:${GUIDE_ASK}${GUIDE_ASK_MOD}${GUIDE_FRAME_NOUN}|${GUIDE_DISCUSS}${GUIDE_ASK_MOD}${GUIDE_DISCUSS_FRAME})(?: de)? ${GUIDE_ACTION})\\b`,
  ).test(guideScan);
  const guideMid = new RegExp(
    "\\bco cach (?:nao|gi)\\b|\\bcach (?:nao|gi) de\\b"
    + `|\\bcach ${GUIDE_ACTION}\\b`
    + `|\\b(?:cac buoc|phuong phap|cach thuc|quy trinh|trinh tu|thu tuc) (?:de )?${GUIDE_ACTION}\\b`
    + "|\\blam (?:sao|the nao|nhu nao|kieu gi|kieu nao|cach nao) de\\b"
    + "|\\b(?:can|phai|muon|nen) lam (?:gi|sao|the nao|nhu nao)\\b"
    + "|\\bhoi (?:chut |ti |nho )?cach\\b"
    + `|\\b(?:(?:muon|cho|xin|can|nho)(?: (?:minh|toi|anh|em|duoc|nghe))? )?(?:${GUIDE_ASK}${GUIDE_ASK_MOD}(?: (?:ve )?(?:viec|chuyen|van de|noi dung|thu tuc|quy trinh|cach thuc|phuong phap|trinh tu|cach)(?: de)? ${GUIDE_ACTION}|(?: de)? (?:tao|lap|ban|ghi|nhap|thu|huy|xoa|hoan|thanh toan))|${GUIDE_DISCUSS}${GUIDE_ASK_MOD}${GUIDE_DISCUSS_FRAME}(?: de)? ${GUIDE_ACTION})\\b`
    + `|\\bhuong dan (?:cach )?${GUIDE_ACTION}\\b`,
  ).test(guideScan);
  const guideSuffix = /\b(?:kieu gi|kieu nao|ra sao|nhu nao|nhu the nao|the nao|lam sao|cach nao|bang cach (?:gi|nao)|bang phuong phap (?:gi|nao)|theo cach (?:gi|nao)|theo phuong phap (?:gi|nao))\s*(?:khong\s*)?\??$/.test(guideScan)
    && /\b(?:tao|lap)\s+phieu\b|\bban\b|\bghi\s+(?:thu|chi)\b|\bnhap\b|\bthu\s+no\b|\b(?:huy|xoa|hoan|tra\s+may|thanh\s+toan|thay)\b/.test(guideScan);
  // FAIL-SAFE guide cấu trúc (vòng 18): BẤT KỲ cụm chưa nhận diện
  // nào + (về) việc/chuyện/vấn đề/thủ tục/quy trình + động từ nghiệp
  // vụ là khung hỏi-học-thảo luận-giảng giải, không nháp — không phụ
  // thuộc danh sách động từ guide (tọa đàm/hội thảo/diễn thuyết/tâm
  // tình/mạn đàm...). Lệnh trực tiếp bắt đầu bằng động từ nghiệp vụ
  // không bị khung này cướp.
  const guideFrameM = guideScan.match(/^(.+?)\s+(?:ve\s+)?(?:viec|chuyen|van de|noi dung|thu tuc|quy trinh|cach thuc|phuong phap|trinh tu)\s+(?:de\s+)?(?:tao|lap|ban|ghi|nhap|thu|chi|sua|thay|huy|xoa|hoan|tra|mo|them|thanh toan)\b/);
  const guideFrame = Boolean(guideFrameM)
    && !/^(?:ban|tao|lap|nhap|ghi|thu|chi|thay|sua|mo|them|kem|tang|khach|cho khach)\b/.test(guideFrameM![1])
    && guideFrameM![1].split(" ").length <= 6;
  const guideVerb = /\b(?:tao|lap|ban|ghi|nhap|thu|chi|sua|thay|huy|xoa|hoan|tra|mo|them|thanh\s+toan|kiem\s+tra|xem|tim|doi|sao\s+luu|khoi\s+phuc|dang\s+xuat|cap\s+nhat|dung|su\s+dung)\b/.test(guideScan);
  // FAIL-SAFE giả sử/hỏi ý cấu trúc (vòng 19): giả sử/giả dụ/giả
  // thiết/trong trường hợp/nếu (như) đứng trước động từ nghiệp vụ,
  // ví dụ/làm ví dụ/chẳng hạn, có nên/nên...không, giải thích cho
  // nghe ở bất kỳ vị trí nào + động từ nghiệp vụ là câu giả định/
  // hỏi ý/giảng giải — guide không nháp phiếu/chi/thu/bán/nhập,
  // ADMIN/SALES/không dấu. Lệnh trực tiếp/hỏi giá không khung giữ.
  const BIZ_VERB = "(?:tao\\s+phieu|lap\\s+phieu|tiep\\s+nhan|ban|ghi\\s+(?:thu|chi)|nhap|thu\\s+no|thay|sua)";
  const hypoFrame = new RegExp(
    `\\b(?:gia su|gia du|gia thiet|gia dinh|trong truong hop|truong hop|vi du|lay vi du|chang han)\\b[^.;]{0,60}?\\b${BIZ_VERB}\\b`
    + `|\\b${BIZ_VERB}\\b[^.;]{0,60}?\\b(?:lam vi du|vi du|giai thich|giai dap)\\b`
    + `|^\\s*(?:neu nhu|neu)\\b[^.;]{0,60}?\\b${BIZ_VERB}\\b`
    + `|\\bneu\\b[^.;]{0,60}?\\bthi sao\\b`
    + `|\\bco nen\\b[^.;]{0,60}?\\b${BIZ_VERB}\\b`
    + `|^\\s*nen\\b[^.;]{0,60}?\\b${BIZ_VERB}\\b[^.;]{0,40}?\\bkhong\\b`
    + `|\\b(?:giai thich|giai dap|chi dan)\\b[^.;]{0,40}?\\b(?:cho (?:toi|minh|anh|em)|nghe|voi|dum|giup)\\b[^.;]{0,60}?\\b${BIZ_VERB}\\b`,
  ).test(guideScan)
    || (/\b(?:giai thich|giai dap)\b[^.;]{0,40}?\b(?:cho (?:toi|minh|anh|em)(?: nghe)?|nghe)\b/.test(guideScan)
      && new RegExp(`\\b${BIZ_VERB}\\b`).test(guideScan));
  // FAIL-SAFE phủ định nghiệp vụ cấu trúc (vòng 19): không/ko/đừng/
  // chớ/chưa/không cần/chẳng/cấm + chuỗi trợ từ (cần/phải/nên/có/
  // được...) + động từ nghiệp vụ (tạo-lập phiếu/bán/ghi thu-chi/
  // nhập/thu nợ/thay/sửa) là KHÔNG tạo nháp. Phủ định đầu câu (sau
  // thôi/nhớ/tuyệt đối/robot ơi...) mọi họ; phủ định giữa câu chỉ
  // tính khi chưa có động từ nghiệp vụ nào đứng trước (bán X không
  // ghi nợ / tạo phiếu không cần bảo hành / negator tu từ "không
  // cần phải lấy tiền <máy hai>" giữ nguyên đường cũ). "Cho" trần
  // chỉ là chớ khi nguyên văn có dấu chớ hoặc "chớ có"; hộp đựng/
  // anh Dũng che như paidVerbNegated.
  const negScan = guideScan
    .replace(/\b(khay|hop|bao|tui|gio|ke|thung) dung\b/g, "$1 xmon")
    .replace(/\b(anh|chi|em|co|chu|bac|khach) dung\b/g, "$1 xmon");
  const negatedBiz = (() => {
    const NEG = "(?:khong|ko|dung|chang|cha|cam|chua|khoi|mien|cho co" + (/chớ/i.test(rawText) ? "|cho" : "") + ")";
    const FILL = "(?:\\s+(?:can thiet|nhat thiet|bat buoc|can|phai|nen|co|duoc|the|bao gio|nua|thiet)){0,3}";
    const re = new RegExp(`\\b(${NEG})${FILL}\\s+${BIZ_VERB}\\b`, "g");
    for (const m of negScan.matchAll(re)) {
      const before = negScan.slice(0, m.index).trim();
      const beforeToks = before ? before.split(/\s+/) : [];
      const startish = beforeToks.length <= 4
        && beforeToks.every((t) => /^(robot|bot|oi|anh|em|thoi|nho|tuyet|doi|that|su|lam|on|xin|cho|minh|toi|nhe|nha|day|nay)$/.test(t));
      if (startish) return true;
      if (/^(?:chua|khoi|mien)$/.test(m[1])) continue;
      if (!new RegExp(`\\b${BIZ_VERB}\\b`).test(before)) return true;
    }
    return false;
  })();
  if (negatedBiz) {
    return { ...base, warnings: ["Câu lệnh phủ định nghiệp vụ (không/đừng/chớ/chưa/không cần + tạo phiếu/bán/ghi thu-chi/nhập) — Robot không tạo nháp nào. Anh muốn làm thật thì gõ lệnh trực tiếp không phủ định (VD \"tạo phiếu thay pin <model>\", \"bán <máy/món> trả đủ\")."] };
  }
  if (((guidePrefix || guideMid || guideFrame || hypoFrame) && guideVerb) || guideSuffix) {
    const gp = guideRawPlain;
    if (/phieu|sua\s+chua|thay\s+(?:pin|man|loa|camera)/.test(gp)) {
      return guideTo("Sửa chữa", "/(tabs)/repairs",
        "Hướng dẫn tạo phiếu: vào Sửa chữa bấm tạo phiếu, hoặc gõ lệnh trực tiếp \"tạo phiếu thay pin <model>\" để Robot điền nháp — anh kiểm khách/model/linh kiện/giá rồi mới lưu phiếu. Đây là câu hỏi cách làm nên Robot không tạo nháp phiếu.");
    }
    if (/nhap|kho/.test(gp)) {
      return guideTo("Kho hàng", "/(tabs)/inventory",
        "Hướng dẫn nhập kho: vào Kho hàng bấm nhập/thêm món, hoặc gõ lệnh trực tiếp \"nhập kho <số lượng> <món> vốn <giá>\" để Robot điền nháp form Kho — anh xác nhận lưu mới tăng tồn. Đây là câu hỏi cách làm nên Robot không tạo nháp nhập kho.", true);
    }
    if (/ghi\s+(?:thu|chi)|so\s+quy|chi\s+tien|thu\s+tien/.test(gp)) {
      return guideTo("Sổ quỹ", "/(tabs)/cashbook",
        "Hướng dẫn ghi thu/chi: vào Sổ quỹ bấm ghi thu/chi, hoặc gõ lệnh trực tiếp \"ghi chi tiền điện 500k\" để Robot điền nháp modal Sổ quỹ — anh chọn Tiền mặt/Chuyển khoản rồi xác nhận mới ghi quỹ. Đây là câu hỏi cách làm nên Robot không tạo nháp thu/chi.", true);
    }
    if (/thu\s+no|cong\s+no|dut\s+no/.test(gp)) {
      return guideTo("Khách & Công nợ", "/(tabs)/customers",
        "Hướng dẫn thu nợ: mở Khách & Công nợ (hoặc Đơn hàng/Phiếu của khách) rồi bấm Thu nợ/thu thêm tại đúng đơn/phiếu để tiền vào PaymentEvent một lần — Robot không ghi quỹ tay cho tiền nợ và không tạo nháp cho câu hỏi cách làm.");
    }
    if (/huy|xoa|hoan|tra\s+hang|doi\s+tra/.test(gp)) {
      return guideTo("Đơn hàng", "/(tabs)/orders",
        "Hướng dẫn hủy/hoàn/xóa: mở đúng đơn/phiếu trong Đơn hàng/Sửa chữa, kiểm tiền đã thu/kho rồi xác nhận tại đó — Robot không tự hủy/hoàn/xóa và không tạo nháp cho câu hỏi cách làm.");
    }
    if (/doanh\s+thu|\blai\b|bao\s+cao|so\s+du/.test(gp)) {
      return guideTo("Tổng quan", "/(tabs)",
        "Hướng dẫn xem doanh thu/lãi: hỏi trực tiếp \"doanh thu tháng này\" / \"doanh thu tháng 11\" để Robot đọc số đúng kỳ, hoặc mở Tổng quan/Đối chiếu số liệu. Đây là câu hỏi cách làm nên Robot không tạo nháp.", true);
    }
    if (/ban|gio|thanh\s+toan/.test(gp)) {
      return guideTo("Bán nhanh", "/(tabs)/sales",
        "Hướng dẫn bán hàng: phụ kiện/cường lực/SIM/dịch vụ vào giỏ Bán nhanh thu đủ 100%; điện thoại/phiếu trả máy cũng qua giỏ, được thu một phần/ghi nợ/hẹn ngày khi ghi rõ tên hoặc SĐT. Gõ lệnh trực tiếp \"bán <máy/món> trả đủ\" để Robot điền nháp giỏ — anh xác nhận thanh toán tại giỏ mới trừ kho/ghi quỹ. Đây là câu hỏi cách làm nên Robot không tạo nháp bán.");
    }
    return {
      ...base, intent: "guide", ok: true,
      answer: "Hướng dẫn: Robot nhận 1 ý/lệnh trực tiếp (tạo phiếu, bán máy/món, nhập kho, ghi thu/chi, hỏi giá/tồn/doanh thu, mở màn) và chỉ điền nháp — anh xác nhận trong app chính mới lưu/thanh toán/trừ kho/ghi quỹ. Đây là câu hỏi cách làm nên Robot không tạo nháp nghiệp vụ.",
    };
  }

  // FAIL-SAFE KHUNG CHƯA NHẬN DIỆN (vòng 20, nguyên tắc mới): lệnh
  // tạo nháp/giỏ/phiếu/thu-chi/nhập kho chỉ chạy khi câu là lệnh
  // trực tiếp nhận diện đầy đủ. BẤT KỲ cụm lạ nào đứng trước động từ
  // nghiệp vụ (hoãn/khoan/đừng-chưa vội/để sau-mai hãy/đình chỉ/hủy
  // bỏ lệnh, mô phỏng/diễn tập/minh họa/demo/giới thiệu, giả như,
  // hay khung lạ chưa từng gặp) đều chặn hỏi rõ, KHÔNG tạo nháp —
  // không phụ thuộc danh sách từ hoãn/mô phỏng. Đuôi hỏi ý (có được
  // không/có ổn không/theo anh có...không/được chứ/thì sao/dấu ?)
  // + động từ nghiệp vụ cũng chặn. Ép loại theo tab: câu gốc mở đầu
  // bằng cụm lạ không phải món/máy/khách/SL/tiền/danh mục quỹ nhận
  // diện được cũng chặn, ép loại không cứu khung hoãn/mô phỏng.
  // Lệnh trực tiếp, kính ngữ (robot ơi/làm ơn/xin/nhờ), khách/model/
  // linh kiện đứng trước động từ sửa, hỏi giá/tồn/doanh thu giữ nguyên.
  {
    const frameScan = guideScan
      .replace(/\bban nhanh\b/g, "pos")
      .replace(/\bgia ban\b/g, "gia")
      .replace(/\bnhat ban\b/g, "nhat")
      .replace(/\bban (?:le|si|buon)\b/g, "xmon")
      .replace(/\b(?:gia|phi|ngay|lan|don|phieu|von|goc)(?: thanh| mua)? nhap\b/g, "gia von")
      .replace(/\bnhap khau\b/g, "xmon")
      .replace(/\bsua chua\b/g, "xmon");
    const strongVerbM = frameScan.match(/\b(tao phieu|lap phieu|tiep nhan|ghi thu|ghi chi|ban|nhap|thay|ep kinh|ve sinh)\b/);
    const weakVerbM = frameScan.match(/\b(sua|them|chi|thu)\b/);
    const draftVerbM = strongVerbM ?? weakVerbM;
    const verb = draftVerbM?.[1] ?? "";
    const prefix = draftVerbM ? frameScan.slice(0, draftVerbM.index).trim() : "";
    const prefixToks = prefix ? prefix.split(/\s+/).filter(Boolean) : [];
    const POLITE = new Set("robot bot oi anh em minh toi ban lam on vui long xin nho giup ho dum cho ngay luon nhanh gap hom nay bay gio luc nay truoc mat duoc roi ok oke vang da vao kho trong can muon".split(" "));
    const customerLead = /^(?:khach|anh|chi|em|co|chu|bac)(?:\s+[a-z]+){0,3}$/.test(prefix);
    const recipientLead = /^cho\s+(?:khach|anh|chi|em|co|chu|bac)(?:\s+[a-z]+){0,3}$/.test(prefix);
    // Tiền tố sửa chỉ hợp lệ khi MỌI token thuộc miền phiếu (khách/
    // máy/model/linh kiện/lỗi) — một token khung lạ ("mô phỏng" có
    // "phong" trùng phồng pin, "chờ đã" có "cho/da" trùng kính ngữ)
    // là khung chưa nhận diện, chặn hỏi rõ.
    const REPAIR_TOK = new Set("khach anh chi em co chu bac may dien thoai nhan tiep pin man hinh loa camera chan sac kinh vo mic ron rung loi hong nut tray phong chai be nut bi cua cho va khong len nguon treo logo cham nong hao pin yeu mat song loa trong ngoai truoc sau".split(" "));
    const modelTokIdx = new Set<number>();
    for (const m of phoneModelMentions(rawText, dataset)) {
      for (let i = m.start; i < Math.min(m.end, prefixToks.length); i++) modelTokIdx.add(i);
    }
    const repairLead = /^(?:thay|sua|ep kinh|ve sinh)$/.test(verb) && prefixToks.length > 0 && (
      customerLead || recipientLead
      || prefixToks.every((t, i) => REPAIR_TOK.has(t) || modelTokIdx.has(i) || /^\d+$/.test(t)
        || /^(?:iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|honor|oneplus|nokia|pixel|sony|asus|tecno|infinix|poco|iqoo|nothing|motorola|sharp|itel)$/.test(t))
    );
    const politeSeq = prefixToks.length > 0 && prefixToks.every((t) => POLITE.has(t))
      && prefixToks.every((t, i) => t !== "da" || i === 0 || /^(?:oi|vang)$/.test(prefixToks[i - 1] ?? ""));
    const queryLead = /\b(?:hoi|doanh thu|bao cao|bao nhieu|con khong|sap het|cong no|bao hanh|thong bao|tien do)\b/.test(prefix)
      || /\bbao nhieu\b/.test(frameScan)
      // Hỏi giá/tồn mở đầu "giá <món/dịch vụ>..." (kể cả không dấu,
      // không "bao nhiêu") là truy vấn, không phải nháp — trừ giả
      // định "giả như/giả sử" (gia nhu/gia su không dấu).
      || (/^(?:gia|ton)\b/.test(prefix) && !/^gia (?:nhu|su)\b/.test(prefix));
    const verbIsDraft = Boolean(draftVerbM) && !queryLead
      && !(verb === "sua" && (prefixToks[prefixToks.length - 1] === "dang" || /\bphieu\b/.test(prefix)))
      && !(verb === "them" && !/^\s*(?:vao gio|hang)\b/.test(frameScan.slice((draftVerbM?.index ?? 0) + verb.length))
        && !new RegExp(`^\\s+(?:${ACCESSORY_LEAD_NOUN})\\b`).test(frameScan.slice((draftVerbM?.index ?? 0) + verb.length)))
      && !((verb === "chi" || verb === "thu") && prefixToks.length > 0 && !/\b(?:ghi|tien|phi)\b/.test(prefix));
    // Tiền tố miền tiền/guide (nhận cọc, bù nốt tiền, chuyển khoản
    // xong, thu đủ, chi tiền...) là ý tiền đã có cổng guide/đa ý
    // phía sau xử lý — mọi token phải thuộc miền tiền, token khung
    // lạ lẫn vào vẫn chặn ở cổng khung/marker.
    const MONEY_TOK = new Set("thu tra nhan gach xoa chi tien no not coc bu nop dong thanh toan can tru du het xong roi khach pos apple pay vi dien tu giao dich thanh cong ck chuyen khoan mat da".split(" "));
    const moneyLead = prefixToks.length > 0 && prefixToks.every((t) => MONEY_TOK.has(t));
    const prefixKnown = prefixToks.length === 0
      || politeSeq
      || moneyLead
      // Mở màn/thu nợ đứng trước là ý riêng đã có cổng đa ý/guide
      // phía sau chặn tách, không cướp thành khung lạ ở đây.
      || /^(?:mo|vao|xem|di toi|chuyen sang|chuyen)\s+(?:kho|ban nhanh|sua chua|xmon|don hang|so quy|khach hang|tong quan|giao dich|he thong|tai khoan|sao luu|doi soat|cong no)(?:\s+(?:va|roi))?$/.test(prefix)
      || /\b(?:thu|tra|gach|xoa)\s+no\b/.test(prefix)
      || /^(?:thu|tra|nhan|gach|xoa)\s+tien\b/.test(prefix)
      || /^khach\s+(?:tra|thanh toan|dua|gui|ck|chuyen khoan|chuyen)\b/.test(prefix)
      || repairLead
      || ((verb === "tao phieu" || verb === "lap phieu" || verb === "tiep nhan") && (customerLead || recipientLead))
      || (verb === "ban" && recipientLead);
    const questionTail = verbIsDraft && (
      /\?\s*$/.test(rawText.trim())
      || /\bkhong\s*$/.test(frameScan)
      || /\b(?:duoc|on|tot|hay)\s+(?:chu|ha|nhi)\s*$/.test(frameScan)
      || /\bnhi\s*$/.test(frameScan)
      || /\b(?:thi sao|ra sao|the nao|nhu nao|lam sao)\s*$/.test(frameScan)
      || /\bchua\s*$/.test(frameScan)
    );
    if (verbIsDraft && (!prefixKnown || questionTail)) {
      return {
        ...base,
        warnings: [`Chưa rõ khung câu${prefix && !prefixKnown ? ` ("${prefix}")` : " (đuôi hỏi ý/giả định)"} — chưa tạo nháp. Gõ lệnh trực tiếp một ý, VD "bán <máy/món> trả đủ".`],
      };
    }
    if (force && force !== "AUTO" && !draftVerbM) {
      const frameToks = frameScan.split(/\s+/).filter(Boolean);
      const firstTok = frameToks[0] ?? "";
      const secondTok = frameToks[1] ?? "";
      const HEAD_LEAD = /^(?:khach|anh|chi|em|co|chu|bac|may|dien|thoai|tien|phi|cuoc|luong|thue|nuoc|internet|mat|bang|van|chuyen|ship|giay|muc|tem|von|goc|gia|hang|mon|ma|sku|imei|sdt|pin|man|loa|camera|chan|kinh|vo|mic|ron|rung|sim|cuong|op|bao|day|cap|cu|bo|tai|sac|ve|ep|den|tui|vi|de|the|usb|adapter|chuot|moc|khay|gio|ke|thung|tay|vong|gang|mu|binh|ly|hop|kep|gay|but|dong|thuoc|so|quat|tivi|ram|ssd|o|nhap|mua|thu|chi|gop|rut|khac|x\d+)$/;
      const catalogFirstToks = new Set<string>();
      for (const prod of dataset.products ?? []) {
        for (const src of [prod.name ?? "", prod.model ?? ""]) {
          const t = plain(src).split(/\s+/).filter(Boolean)[0];
          if (t) catalogFirstToks.add(t);
        }
      }
      const leadKnown = !firstTok
        || /^\d/.test(firstTok)
        || POLITE.has(firstTok)
        || HEAD_LEAD.test(firstTok)
        // Số chữ mở đầu chỉ là SL khi token sau là món/máy/tiền —
        // "tạm ngưng" (tám) không phải SL tám.
        || (/^(?:mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|muoi|nua)$/.test(firstTok)
          && (HEAD_LEAD.test(secondTok) || catalogFirstToks.has(secondTok) || /^\d/.test(secondTok)))
        || phoneModelMentions(rawText, dataset).some((m) => m.start === 0)
        || Boolean(detectModel(frameToks.slice(0, 3).join(" ")))
        || catalogFirstToks.has(firstTok);
      if (!leadKnown) {
        return {
          ...base,
          warnings: [`Chưa rõ cụm đầu câu ("${firstTok}") — chưa tạo nháp. Gõ rõ món/máy/số tiền hoặc bỏ ép loại.`],
        };
      }
    }
  }

  // FAIL-SAFE khung hoãn/mô phỏng MỌI VỊ TRÍ (vòng 20): cụm khung
  // mạnh đứng giữa/đuôi lệnh nghiệp vụ ("bán máy trả đủ khoan",
  // "ghi chi tiền điện demo", "tạo phiếu thay pin mô phỏng") cũng
  // chặn hỏi rõ như đứng đầu câu — không nuốt lặng đuôi lạ. Span
  // tự do hợp lệ được miễn: ghi chú/lưu ý tới cuối câu, tên món/
  // model catalog chứa sẵn chữ đó, tên khách.
  {
    let markerScan = guideScan.replace(/\b(?:ghi chu|luu y|chu thich)\b.*$/, " ");
    for (const prod of dataset.products ?? []) {
      for (const src of [prod.name ?? "", prod.model ?? ""]) {
        const key = plain(src).trim();
        if (key.length > 2 && markerScan.includes(key)) markerScan = markerScan.split(key).join(" ");
      }
    }
    const custName = customerIn(rawText).name;
    if (custName) {
      const key = plain(custName).trim();
      if (key) markerScan = markerScan.split(key).join(" ");
    }
    const hasDraftVerb = /\b(?:tao phieu|lap phieu|tiep nhan|ghi thu|ghi chi|ban|nhap|thay|ep kinh|ve sinh|sua|them)\b/.test(markerScan)
      || (force && force !== "AUTO");
    const strongMarker = /\b(?:mo phong|dien tap|minh hoa|demo|gia lap|thu nghiem|tap duot|ban thu|dong gia|huy (?:bo )?lenh|bo lenh|dinh chi|dinh lai|tam ngung|ngung tay|dung voi|chua voi|dung co voi|cho da|doi chut|cho mot chut|lat nua hay|mai hay|tu tu hay|de sau hay|hoan lai)\b/.exec(markerScan);
    const khoanM = /\bkhoan\b(?!\s+(?:tien|vay|chi|thu|no|phi|dau|cuoi|nay|do|tren|duoi|ngan|dai)\b)/.exec(markerScan);
    const khoanIsPause = khoanM && !/\b(?:mot|cac|so|tong|tung|moi|chuyen|tien)\s+$/.test(markerScan.slice(0, khoanM.index));
    if (hasDraftVerb && (strongMarker || khoanIsPause)) {
      return {
        ...base,
        warnings: [`Câu có cụm hoãn/mô phỏng/hủy ("${(strongMarker ?? khoanM)![0]}") — chưa tạo nháp. Muốn làm thật thì gõ lệnh trực tiếp một ý.`],
      };
    }
  }

  // FAIL-SAFE TOÀN CÂU (vòng 21, đổi cổng V20 chỉ khóa tiền tố):
  // quét ĐẦU/GIỮA/ĐUÔI mọi flow + ép loại + ADMIN/SALES/không dấu.
  // Mệnh đề điều kiện/thời điểm chưa chắc (nếu/khi/khi nào/tùy/có
  // thể/có lẽ/chắc vậy/phòng khi/trừ khi...), lựa chọn (hoặc/hay/
  // hay thôi/một trong/chọn một/cái nào...), ý muốn/định chưa chốt
  // (muốn/dự định/tính + động từ nghiệp vụ, sẽ + động từ), "thử"
  // mọi vị trí quanh mọi động từ (ghi chi thử/tạo phiếu thử/nhập
  // thử kho/bán món thử), phủ định giữa/đuôi (không phải.../đừng/
  // chưa vậy/không nhé/không lấy-chọn thuộc tính), chưa chắc/chưa
  // chốt, hoãn để sau/lát nữa + động từ nghiệp vụ (kể cả ép loại
  // không động từ trong nguyên văn) là chặn hỏi rõ KHÔNG nháp —
  // cấu trúc theo họ mệnh đề, không danh sách câu. Miễn span ghi
  // chú/lưu ý tới cuối câu, tên món/model catalog, tên khách;
  // lệnh trực tiếp/giỏ nối món (và/kèm/cùng)/hỏi giá-tồn giữ.
  {
    let scan = guideScan
      .replace(/\b(?:ghi chu|luu y|chu thich)\b.*$/, " ")
      .replace(/\bban nhanh\b/g, "pos")
      .replace(/\bgia ban\b/g, "gia")
      .replace(/\bnhat ban\b/g, "nhat")
      .replace(/\bban (?:le|si|buon)\b/g, "xmon")
      .replace(/\b(?:gia|phi|ngay|lan|don|phieu|von|goc)(?: thanh| mua)? nhap\b/g, "gia von")
      .replace(/\bnhap khau\b/g, "xmon")
      .replace(/\b(khay|hop|bao|tui|gio|ke|thung) dung\b/g, "$1 xmon")
      .replace(/\b(anh|chi|em|co|chu|bac|khach) dung\b/g, "$1 xmon")
      .replace(/\bkhong day\b/g, "khongday")
      .replace(/\bkhong dau\b/g, "xmon")
      .replace(/[:;,.!?()[\]]/g, " ")
      .replace(/\s+/g, " ");
    for (const prod of dataset.products ?? []) {
      for (const src of [prod.name ?? "", prod.model ?? ""]) {
        const key = plain(src).trim();
        if (key.length > 2 && scan.includes(key)) scan = scan.split(key).join(" ");
      }
    }
    const custName21 = customerIn(rawText).name;
    if (custName21) {
      const key = plain(custName21).trim();
      if (key) scan = scan.split(key).join(" ");
    }
    // "muon vu/mua" raw muon (late season) la khung lo/ton V38,
    // khong phai y muon chua chot (raw muon = want).
    if (/muộn/i.test(rawText)) scan = scan.replace(/\bmuon (vu|mua|mau|mot|kieu|tra)\b/g, "xmon $1")
      .replace(/\btra muon\b/g, "tra xmon");
    // "dinh ban/moc" raw dinh (dirty/mold) la khung lo/ton V39,
    // khong phai y dinh ban (raw dinh = intend).
    if (/dính/i.test(rawText)) scan = scan.replace(/\bdinh (ban|moc|reu)\b/g, "xmon $1");
    const draftVerb21 = /\b(?:tao phieu|lap phieu|tiep nhan|ghi thu|ghi chi|ban|nhap|thay|ep kinh|ve sinh|sua|them vao gio|chi tien|thu tien)\b/.test(scan)
      || (force && force !== "AUTO");
    const queryOnly21 = !force && /^(?:hoi|gia|ton|doanh thu|bao cao|bao nhieu|con khong|sap het|cong no|bao hanh|thong bao|tien do|loi|so du)\b/.test(scan)
      && !/\b(?:tao phieu|lap phieu|ghi thu|ghi chi|nhap kho)\b/.test(scan);
    if (draftVerb21 && !queryOnly21) {
      const BIZ21 = "(?:tao phieu|lap phieu|tiep nhan|ghi thu|ghi chi|ban|nhap|thay|sua|chi|thu)";
      const uncertain21: Array<[RegExp, string]> = [
        [/\b(?:neu|khi nao|khi|tuy|co the|co le|co khi|biet dau|phong khi|tru khi|mien la|lo nhu|nho dau|gia nhu|gia su|trong truong hop|truong hop)\b/, "điều kiện/giả định"],
        [/\bchac\s+(?:vay|la|the|roi|nhi|ha)\b|\bchac\s*$/, "chưa chắc"],
        [/\b(?:hoac|hay|mot trong|chon mot|cai nao|may nao|mon nao|mau nao)\b/, "lựa chọn chưa chốt"],
        [/\bmuon\b/, "ý muốn chưa chốt"],
        [new RegExp(`\\b(?:du dinh|y dinh|dinh|tinh|se)\\s+${BIZ21}\\b`), "ý định chưa chốt"],
        [/\b(?:chua chac|chua ro|chua biet|chua quyet|chua chot|chua dong y|chua thong nhat)\b/, "chưa chốt"],
        [/\bkhong phai\b/, "phủ định"],
        [/\b(?:chua vay|khong vay|khong nhe|chua nhe|dung nhe|nhe dung|dung vay|khong the nay)\b/, "phủ định đuôi"],
        [/\bdung\s*$/, "phủ định đuôi"],
        [/\b(?:khong|ko|chang)\s+(?:lay|chon|muon|can lay|can chon)\s+(?!(?:dong|tien|phi)\b)/, "phủ định thuộc tính/món"],
        [/\b(?:de sau|de mai|de lat|lat nua|chut nua|ti nua)\b/, "hoãn"],
      ];
      // "thử" có dấu mọi vị trí; không dấu chỉ ở vị trí cấu trúc
      // quanh động từ nghiệp vụ (thu = thu tiền không bị cướp):
      // động từ + thu + món/số, món + thu + trả đủ, nhập thu kho.
      // "miễn/không/khỏi thu" là thu tiền bị phủ định, không phải "thử":
      const scanTrial21 = scan.replace(/\b(?:mien|khong|khoi|dung) thu\b/g, "mien tien");
      const thuTrial21 = /thử/i.test(rawText)
        || new RegExp(`\\b${BIZ21}\\s+thu\\b(?!\\s+(?:du|het|tien|truoc|no|them|bot)\\b)`).test(scanTrial21)
        || /\bthu\s+(?:tra du|thanh toan du|tra het)\b/.test(scanTrial21)
        || /\bnhap thu kho\b/.test(scanTrial21);
      let hit21: string | null = thuTrial21 ? "thử/mô phỏng" : null;
      if (!hit21 && /đừng/i.test(rawText)) hit21 = "phủ định";
      if (!hit21) {
        for (const [re, label] of uncertain21) {
          if (re.test(scan)) { hit21 = label; break; }
        }
      }
      if (hit21) {
        return {
          ...base,
          warnings: [`Chưa rõ mệnh đề ${hit21} — chưa tạo nháp. Chốt một ý rồi gõ lệnh trực tiếp, VD "bán <máy/món> trả đủ".`],
        };
      }
    }
  }

  // FAIL-SAFE máy thứ hai / hai model phiếu (vòng 18): cụm chưa nhận
  // diện chứa máy/model thứ hai chặn ok=false hỏi rõ tách lệnh,
  // không lặng nuốt/bán máy nào (negator filler/động từ tiền lạ).
  {
    const mentions = phoneModelMentions(text, dataset);
    const bareCount = mentions.filter((m) => m.bare).length;
    const distinctModels = new Set(mentions.map((m) => m.key)).size;
    const imeiCount = new Set([...text.replace(/[\s.-]/g, "").matchAll(/(?<!\d)\d{15}(?!\d)/g)].map((m) => m[0])).size;
    const isTicketCmd = /(?:tao|lap)\s+phieu|tiep nhan/.test(p)
      || (/\b(?:thay|sua)\b/.test(p) && PART_TYPES.some((t) => t.re.test(p)));
    if ((bareCount >= 2 || imeiCount >= 2) && /\b(?:ban|nhap|ghi thu|ghi chi)\b/.test(p)) {
      return { ...base, warnings: ["Câu lệnh có từ 2 điện thoại/IMEI trở lên trong một lệnh (kể cả cụm nối chưa rõ) — mỗi máy một IMEI, anh tách từng máy thành lệnh riêng, Robot chưa nạp/bán lặng máy nào."] };
    }
    if (isTicketCmd && distinctModels >= 2) {
      return { ...base, intent: "ticket", warnings: ["Câu lệnh phiếu nhắc 2 model máy khác nhau — một phiếu một máy, anh tách từng phiếu riêng, Robot chưa tạo nháp phiếu nào."] };
    }
    // FAIL-SAFE SL máy CẤU TRÚC (vòng 19+20): mọi cụm số lượng ghi
    // rõ >1 quanh model máy trần — trước/sau model, mọi đơn vị
    // con/chiếc/cái/máy/điện thoại/bộ, đôi/cặp trần, SL/số lượng N,
    // xN/×N/(N)/N trần trước cụm thanh toán — đều chặn tách từng
    // IMEI, không bán/nhập/lập phiếu lặng 1 máy. SL phụ kiện kèm
    // (máy kèm ốp x2, hai bao da, 2 sim) không bị cổng này cướp:
    // chỉ quét cửa sổ kề model trần, dừng ở kèm/danh từ phụ kiện.
    const bareQtyM0 = p.match(new RegExp(`\\b(?:ban|nhap)\\s+(?:(doi|cap)\\s+(?:may|dien thoai)|(?:sl|so luong)\\s+(\\d{1,3}|${QTY_WORD_RE})\\s+(?:may|dien thoai)|(\\d{1,3}|${QTY_WORD_RE})\\s+(?:con|chiec|cai|bo)?\\s*(?:may|dien thoai))\\b`));
    if (/\b(?:ban|nhap|tao phieu|lap phieu)\b/.test(p) && (mentions.some((m) => m.bare) || bareQtyM0)) {
      const toks = normalizeVariantText(text).split(" ").filter(Boolean);
      const qtyAt = (i: number): { value: number; len: number } | null => {
        if (i < 0 || i >= toks.length) return null;
        if (/^\d{1,3}$/.test(toks[i])) return { value: Number(toks[i]), len: 1 };
        const three = toks.slice(i, i + 3).join(" ");
        const v3 = qtyWordValue(three);
        if (v3 != null && toks[i + 1] === "muoi") return { value: v3, len: 3 };
        const two = toks.slice(i, i + 2).join(" ");
        const v2 = qtyWordValue(two);
        if (v2 != null && (toks[i] === "muoi" || toks[i + 1] === "muoi")) return { value: v2, len: 2 };
        const v1 = qtyWordValue(toks[i]);
        return v1 != null ? { value: v1, len: 1 } : null;
      };
      const qtyEndingAt = (end: number): { value: number; start: number } | null => {
        for (const len of [3, 2, 1]) {
          const q = qtyAt(end - len);
          if (q && q.len === len) return { value: q.value, start: end - len };
        }
        return null;
      };
      const PHONE_UNIT = new Set(["con", "chiec", "cai", "may", "bo", "dien", "thoai"]);
      let phoneQty = 1;
      for (const m of mentions.filter((x) => x.bare)) {
        // Trước model: bỏ danh từ máy/đơn vị ở cuối cửa sổ rồi đọc
        // cụm SL ngay trước đó (bán 2 con/hai chiếc điện thoại/SL 2/
        // đôi/một cặp/x2 <model>).
        let end = m.start;
        let strippedUnit = false;
        while (end > 0 && PHONE_UNIT.has(toks[end - 1])) { end--; strippedUnit = true; }
        if (end > 0 && /^(?:cap|doi)$/.test(toks[end - 1])) {
          const q = qtyEndingAt(end - 1);
          phoneQty = Math.max(phoneQty, (q?.value ?? 1) * 2);
        } else if (end > 0 && /^x\d{1,3}$/.test(toks[end - 1])) {
          phoneQty = Math.max(phoneQty, Number(toks[end - 1].slice(1)));
        } else {
          const q = qtyEndingAt(end);
          if (q) {
            const beforeQ = toks[q.start - 1] ?? "";
            if (strippedUnit || /^(?:ban|nhap|kem|tang|bieu|them|lay|dua|cho|sl|luong|dien|thoai|may|kho|phieu)$/.test(beforeQ)) {
              phoneQty = Math.max(phoneQty, q.value);
            }
          }
        }
        // Sau model: bỏ dung lượng/màu rồi đọc cụm SL ngay sau
        // (<model> hai con/2 con/SL 2/×2/(2)/một đôi/2 trả đủ).
        let i = m.end;
        const COLOR_TOK = new Set("den trang xanh do vang hong tim xam bac nau black white blue red green gold silver gray grey pink purple yellow brown titan titanium lavender mint cream beige graphite midnight starlight natural la duong ngoc reu phan tuyen".split(" "));
        for (let skip = 0; skip < 4 && i < toks.length; skip++) {
          if (toks[i] === "mau") { i += 2; continue; }
          if (/^(?:64|128|256|512|1024|gb|tb)$/.test(toks[i]) || COLOR_TOK.has(toks[i])) i++;
          else break;
        }
        const afterTok = toks[i] ?? "";
        const xM = afterTok.match(/^x(\d{1,3})$/);
        if (xM) phoneQty = Math.max(phoneQty, Number(xM[1]));
        else if (afterTok === "x" && qtyAt(i + 1)) phoneQty = Math.max(phoneQty, qtyAt(i + 1)!.value);
        else if (/^(?:cap|doi)$/.test(afterTok)) phoneQty = Math.max(phoneQty, 2);
        else if (afterTok === "sl" && qtyAt(i + 1)) phoneQty = Math.max(phoneQty, qtyAt(i + 1)!.value);
        else if (afterTok === "so" && toks[i + 1] === "luong" && qtyAt(i + 2)) {
          phoneQty = Math.max(phoneQty, qtyAt(i + 2)!.value);
        } else {
          const q = qtyAt(i);
          if (q) {
            const next = toks[i + q.len] ?? "";
            if (/^(?:cap|doi)$/.test(next)) phoneQty = Math.max(phoneQty, q.value * 2);
            else if (PHONE_UNIT.has(next) || next === "mau") phoneQty = Math.max(phoneQty, q.value);
            else if (!next || /^(?:tra|thu|dua|gui|nhan|cho|khach|kem|tang|giam|bot|hen|con|no|coc|tien|mat|chuyen|khoan|ck|het|du|gia|von|goc|thay|sua)$/.test(next)) {
              // Số trần sau model chỉ là SL khi nhỏ và không phải
              // dung lượng/năm/giá (128/256/2026/5000k không tính).
              if (q.value <= 63) phoneQty = Math.max(phoneQty, q.value);
            }
          }
        }
      }
      // "bán/nhập đôi/hai con/2 máy/điện thoại" không ghi model
      // cũng là SL máy >1.
      const bareQtyM = bareQtyM0;
      if (bareQtyM) {
        phoneQty = Math.max(phoneQty, bareQtyM[1] ? 2
          : (qtyWordValue(bareQtyM[2] ?? bareQtyM[3] ?? "") ?? Number(bareQtyM[2] ?? bareQtyM[3] ?? 1)));
      }
      if (phoneQty > 1) {
        return { ...base, warnings: [`Câu lệnh có số lượng ${phoneQty} điện thoại — mỗi máy một IMEI, anh tách từng máy kèm IMEI thành lệnh riêng, Robot chưa nạp/bán/nhập lặng thành 1 máy.`] };
      }
    }
    // FAIL-SAFE SL định dạng lạ (vòng 21): Nx/qty/quantity/thành
    // cặp-đôi quanh model máy mọi flow bán/phiếu/nhập/ép loại là
    // SL máy >1 — chặn tách từng IMEI không nháp, không bán/phiếu/
    // nhập lặng 1 máy. Phụ kiện Nx/qty đọc đúng ×N ở qtyIn, không
    // bị cổng này cướp (chỉ khi có model máy/phiếu/ép đơn máy).
    {
      const nxM = p.match(/(?:^|[\s,;(+])(\d{1,3})x\b/);
      const qtyLabelM = p.match(/\b(?:qty|quantity|sl|so luong)\s*[:=]?\s*(\d{1,3})\b/);
      const pairM = /\b(?:thanh|lam|gop thanh|du)\s+(?:mot\s+)?(?:cap|doi)\b/.test(p);
      const fmtIdx = Math.min(
        nxM ? (nxM.index ?? 0) : Number.MAX_SAFE_INTEGER,
        qtyLabelM ? (qtyLabelM.index ?? 0) : Number.MAX_SAFE_INTEGER,
        pairM ? p.search(/\b(?:thanh|lam|gop thanh|du)\s+(?:mot\s+)?(?:cap|doi)\b/) : Number.MAX_SAFE_INTEGER,
      );
      const fmtAfterKem = fmtIdx !== Number.MAX_SAFE_INTEGER
        && /\b(?:kem|tang kem|cho kem)\b/.test(p.slice(0, fmtIdx));
      const fmtQty = fmtAfterKem ? 1 : Math.max(
        nxM && !dataset.products.some((prod) => plain(`${prod.name} ${prod.model} ${prod.sku}`).split(/[^a-z0-9]+/).includes(`${nxM[1]}x`)) ? Number(nxM[1]) : 1,
        qtyLabelM ? Number(qtyLabelM[1]) : 1,
        pairM ? 2 : 1,
      );
      const accessoryLead21 = new RegExp(`^ban\\s+(?:${QTY_LEAD_SRC}\\s+)?${ACCESSORY_LEAD_NOUN}\\b`).test(p)
        || /\b(?:op lung|bao da|cu sac|day sac|cap sac|tai nghe|sac du phong|cuong luc|sim|den pin|tui chong nuoc|pin|man hinh|loa|camera|chan sac|kinh lung|vo may|mic|ron|rung|linh kien)\b/.test(p) && !mentions.some((m) => m.bare);
      const phoneCtx21 = mentions.some((m) => m.bare)
        || (isTicketCmd && mentions.length > 0)
        || (force === "order")
        || (/\bnhap\b/.test(p) && mentions.length > 0 && !accessoryLead21);
      const cashCtx21 = /\bghi (?:thu|chi)\b/.test(p) || force === "cash";
      if (fmtQty > 1 && phoneCtx21 && !(accessoryLead21 && !isTicketCmd)) {
        return { ...base, warnings: [`Câu lệnh có số lượng ${fmtQty} điện thoại (định dạng Nx/qty/thành cặp) — mỗi máy một IMEI, anh tách từng máy kèm IMEI thành lệnh riêng, Robot chưa tạo nháp/bán/phiếu/nhập lặng thành 1 máy.`] };
      }
      if (fmtQty > 1 && cashCtx21) {
        return { ...base, warnings: ["Câu lệnh thu/chi chứa số lượng định dạng lạ (Nx/qty) chưa rõ ý — Robot chặn hỏi rõ, chưa tạo nháp thu/chi nào. Anh gõ lại một khoản tiền rõ ràng."] };
      }
    }
  }

  // Thu nợ/trả nợ/thu tiền phiếu-đơn-bán/sửa/cọc: tiền phải vào qua
  // giỏ/đơn/phiếu/khách (PaymentEvent), ghi quỹ tay sẽ nhân đôi
  // tiền, nháp phiếu mới sẽ trùng phiếu cũ. Mọi biến thể thu/nhận/
  // trả/cọc/nốt/còn lại liên quan đơn/phiếu/máy/hàng đều guide;
  // chỉ thu/chi vận hành thuần, góp/rút vốn, chi nhập hàng và
  // "ghi thu khác" (kể cả bán ve chai) là nháp quỹ tay hợp lệ.
  // Khớp catalog thắng phân loại (vòng 3): chữ nghiệp vụ trong tên
  // món đã có (ứng/chuyển/thu/giá/bán...) che trước mọi cổng tín
  // hiệu/đa ý/thu nợ — động từ thật ngoài tên món vẫn chặn như cũ.
  const pMasked = maskCatalogTriggers(dataset, p);
  const debtPhrase = isDebtCollectionPhrase(pMasked);

  // Đa ý: chặn tách lệnh mọi cặp nghiệp vụ (phiếu+nhập/ghi chi/thu nợ,
  // bán máy+bán phụ kiện là MỘT ý giỏ trộn, không chặn). Không lặng lẽ
  // nuốt một ý. "ghi thu tiền nợ"/"khách trả tiền thay pin" là MỘT ý
  // thu tiền -> guide ở dưới, chữ thay pin/bán trong đó không tính ý
  // tạo phiếu/bán riêng; chỉ ý tạo/bán/nhập/ghi chi rõ ràng đi kèm
  // thu tiền mới là đa ý.
  const pNoGiaBan = p.replace(/gia ban/g, " ").replace(/ban nhanh/g, "pos")
    // "giá nhập/phí nhập/ngày nhập/nhập khẩu" là nhãn giá/thuộc tính,
    // không phải động từ nhập thứ hai gây chặn đa ý oan (checker V13:
    // nhập kho ... giá nhập 320k từng chặn nhiều ý).
    .replace(/\b(?:don gia|gia von|gia goc|gia thanh|gia mua|gia si|chi phi|von thanh|von mua|goc thanh)(?: (?:nhap kho|nhap|mua vao|mua|thanh|si)){0,2}\b/g, " gia von ")
    .replace(/\b(?:gia|phi|ngay|lan|don|phieu|von|goc)(?: thanh| mua)? nhap\b/g, " gia von ")
    .replace(/\btong (?:tien )?nhap(?: kho)?\b/g, "tong von")
    .replace(/\btien (?:nhap kho|nhap|mua vao|mua|von|goc)\b/g, " gia von ")
    .replace(/\bnhap khau\b/g, " xmon ");
  // Tên món trong catalog chứa từ nghiệp vụ ("SIM du lịch Nhật
  // Bản", "máy thu tiền") không phải ý lệnh: che token nghiệp vụ
  // không đứng đầu tên món khi tên món xuất hiện nguyên cụm trong
  // câu, đa ý/động từ không cướp từ trong tên món (checker V3).
  // V41: khung chung tu/can tru no trong lenh ban co slot no that
  // (tra truoc + con no) khong phai y nhap kho/doi tra rieng: che
  // dau nhap/doi trong khung de sigImport/guide khong cuop nhap ban.
  const debtSaleCtx41 = /\bban\b/.test(p) && /\bcon no\b/.test(p)
    && /\b(?:tra truoc|dua truoc|coc)\b/.test(p);
  let pSignal = ` ${debtSaleCtx41
    ? pNoGiaBan.replace(/\bnhap (?:vao |len )?(?:so cai|danh sach no|bang no|he thong(?: no)?|cong no|so no|so)\b/g, "xmon")
      .replace(/\b(?:doi|lui) (?:tra|no|hen)\b/g, "xmon")
      // Hướng 2: bán nợ thật (trả trước + còn nợ) thì "nhập" không
      // kèm kho/hàng là mô tả chứng từ (nhập treo), không phải ý
      // nhập kho thứ hai cướp nháp bán.
      .replace(/\bnhap\b(?!\s+(?:kho|hang)\b)/g, "xmon")
    : pNoGiaBan} `;
  const INTENT_TOKENS = new Set(["ban", "thu", "chi", "ghi", "mo", "xem", "nhap", "tao", "lap", "thay", "sua", "kem", "hoi", "gia", "ton", "no", "coc", "tra", "dua", "gui", "nhan", "chuyen", "khoan"]);
  for (const prod of dataset.products) {
    const namePlain = plain(prod.name);
    const tokens = namePlain.split(" ").filter(Boolean);
    if (tokens.length < 2) continue;
    const masked = tokens.map((t) => (INTENT_TOKENS.has(t) ? "xmon" : t)).join(" ");
    if (masked !== namePlain) pSignal = pSignal.split(` ${namePlain} `).join(` ${masked} `);
  }
  pSignal = maskCatalogTriggers(dataset, pSignal
    .replace(/\bban (chai|phim|la|ghe|hoc|an|uong|cafe|tra|trang diem|lam viec|nay)\b/g, "xmon $1")
    .replace(/\bthu am\b/g, "xmon am")
    .trim());
  // Đếm động từ "bán" thật: "Nhật Bản"/"chị Bản" (tên riêng) và
  // "bán lẻ/sỉ" không phải ý bán riêng.
  const saleVerbMatches = [...pSignal.matchAll(/\bban\b/g)];
  const saleVerbCount = saleVerbMatches.filter((m) => {
    const before = pSignal.slice(0, m.index).trimEnd().split(/\s+/).pop() || "";
    const afterToks = pSignal.slice((m.index ?? 0) + 3).trimStart().split(/\s+/);
    const after = (afterToks[0] || "").replace(/[^a-z]/g, "");
    const after2 = (afterToks[1] || "").replace(/[^a-z]/g, "");
    return !["nhat", "chi", "anh", "em", "co", "chu", "bac", "khach", "ten", "nha", "nguoi", "ben"].includes(before)
      && !["le", "si", "buon", "nay"].includes(after)
      // V37: "ban X giam 400k ban thao/tong tra du" — ban thao/
      // tong o duoi sau dong tu ban chinh la bo ngu lo/ton cua
      // cung mot y ban (slot giam o cong residual), khong phai
      // y ban thu hai gay chan da y oan; ban thao dung mot minh
      // van la dong tu ban chinh (residual chan khi khong giam).
      && !(saleVerbMatches.length >= 2 && ["thao", "tong", "e", "gap", "do", "xa", "i", "cham"].includes(after))
      // V40: "phien ban cu/ban cu/ban dau" (ban = version) plain
      // trung dong tu ban: khong dem la y ban thu hai (slot giam/
      // residual o cong residual quyet dinh khung mau cu).
      && !(saleVerbMatches.length >= 2 && (before === "phien"
        || (["cu", "xua", "truoc", "co", "dau"].includes(after)
          && !["sac", "lung", "da", "nghe", "luc"].includes(after2))))
      // "bản màu/bản đặc biệt/bản quốc tế/128GB" (version) plain trùng
      // "bán": không đếm là động từ bán thứ hai gây chặn đa ý oan.
      && !/^(?:mau|dac|gioi|quoc|xach|chinh|dung|sim|esim)$/.test(after)
      && !/^\d+(?:gb|tb)$/.test(after);
  }).length;
  const sigTicket = /(tao|lap)\s+phieu|tiep nhan/.test(pMasked)
    || (/\bthay\b/.test(pMasked) && PART_TYPES.some((t) => t.re.test(pMasked)));
  const sigSale = saleVerbCount >= 1 && !/^(thu|tra)\s+tien\s+ban\b/.test(p)
    && !isOtherIncomeSalePhrase(p);
  const repeatedSale = saleVerbCount >= 2 && !/^(thu|tra)\s+tien\s+ban\b/.test(p)
    && !isOtherIncomeSalePhrase(p);
  const sigImport = (/\bnhap\b/.test(pSignal) && !isInventoryCashPhrase(p) && !/nhap hang|mua hang/.test(pSignal))
    || (/^them\b/.test(p) && /\b(von|goc|gia ban|gia khach)\b/.test(p) && !/vao gio/.test(p));
  const sigCash = /\bghi (thu|chi)\b/.test(pMasked) || /^chi\b/.test(pMasked)
    || (/^thu\b/.test(pMasked) && !sigSale && !sigTicket);
  // "ghi chi khách dứt nợ tiền sửa" (ép loại quỹ) là MỘT ý trả tiền
  // ghi sai đường -> guide, không chặn đa ý; hai mệnh đề quỹ/trả
  // tiền tách bằng dấu phẩy/và/rồi vẫn là đa ý.
  // Họ nối đa ý (checker V9): không/chẳng kể, thêm (một) khoản/ý
  // nữa-khác, ngoài khoản/ý đó-này, còn/một khoản nữa — đối xứng
  // chưa kể/chưa tính/thêm vào nữa/kể thêm, mọi cặp ý chặn tách.
  // Họ nối đa ý MULTI_CONN_PLAIN dùng chung mọi đường chặn (quỹ/mở/
  // bán/phiếu/kèm) + biên KEM — định nghĩa một lần ở đầu file
  // (checker V11: nói/bao gồm/phần/cộng luôn/kèm vào đó/bổ sung thêm
  // từng thiếu ở đường quỹ nên nuốt ý chi thứ hai lặng).
  const cashDebtSingleClause = debtPhrase && /^ghi (chi|thu)\b/.test(p)
    && !/[,;]/.test(p) && !new RegExp(`\\b(?:va|roi|dong thoi|cung luc|song song|ngoai ra|them nua|ben canh do|tiep theo|sau do|xong)\\s+(?:ghi|ban|tao|nhap|khach|thu|chi)\\b|\\b${MULTI_CONN_PLAIN}\\s+(?:ghi|ban|tao|nhap|khach|thu|chi|tien|mo)\\b`).test(p);
  const explicitOtherIntent = /(tao|lap)\s+phieu|tiep nhan/.test(p) || sigImport || repeatedSale
    || (sigSale && !/\btien ban\b|\bkhach mua\b/.test(p) && !/^ghi thu\b/.test(p))
    || (/\bghi chi\b/.test(p) && !cashDebtSingleClause) || /\bghi thu khac\b/.test(p);
  const sigCount = [sigTicket, sigSale, sigImport, sigCash, debtPhrase].filter(Boolean).length;
  // Mở màn + nghiệp vụ là hai ý: "mở Kho và bán củ sạc" không được
  // nuốt ý mở Kho (checker V2). Mở màn một mình vẫn điều hướng;
  // "vào kho nhập..." không nối từ thì là một ý nhập kho.
  const sigNavScreen = /\b(kho|ban nhanh|sua chua|don hang|so quy|khach hang|tong quan|giao dich|he thong|tai khoan|sao luu|doi soat|cong no)\b/.test(pMasked);
  const sigNav = sigNavScreen && (/\b(mo|di toi|chuyen sang|chuyen)\b/.test(pMasked)
    || /\b(?:vao|xem)\b[^.;]{0,32}\b(?:va|roi|sau do|dong thoi|cung luc|song song)\b/.test(pMasked));
  const sigQuery = /\b(hoi gia|gia bao nhieu|doanh thu|bao cao|so du quy|sap het(?! (?:mua|vu|mau|mot|dat|kieu|thoi|nien|tuoi|vong|doi)\b)|thong bao|viec can lam)\b/.test(pMasked);
  // Mở màn + hỏi số liệu/tồn/giá là hai ý ("mở Kho xem tồn củ sạc"):
  // không nuốt ý hỏi thành điều hướng lặng (checker V3).
  const sigQueryBroad = sigQuery
    || /\b(?:xem|hoi|kiem tra|tra)\b[^.;]{0,28}\b(?:ton|gia|con bao nhieu|cong no|bao hanh|doanh thu|sap het|tien do)\b/.test(pSignal)
    || /\b(?:ton|gia bao nhieu|con bao nhieu)\b/.test(pSignal);
  const sigBusiness = sigTicket || sigSale || sigImport || sigCash || debtPhrase;
  // Hai ý quỹ tay trong một câu (chi+chi/thu+chi cách nhau dấu
  // phẩy/chấm phẩy/và/rồi/xuống dòng) chặn tách, không nuốt ý hai.
  const repeatedCash = (pMasked.match(/\bghi (?:thu|chi)\b/g) ?? []).length >= 2
    || /(?:ghi\s+)?(?:chi|thu)\b[^.;,\n]*[,;\n]\s*(?:ghi\s+)?(?:thu|chi)\b/.test(pMasked)
    || /(?:ghi\s+)?(chi|thu)\b[^.;]*\b(?:va|roi|dong thoi|cung luc|song song|ngoai ra|them nua|ben canh do|tiep theo|sau do|xong)\s+(?:ghi\s+)?(thu|chi)\b/.test(pMasked)
    || new RegExp(`(?:ghi\\s+)?(?:chi|thu)\\b[^.;]*\\b${MULTI_CONN_PLAIN}\\s+(?:ghi\\s+)?(?:thu|chi|tien)\\b`).test(pMasked);
  // Mở hai màn trong một lệnh ("mở Kho và mở Sổ quỹ", "mở Kho và
  // Sổ quỹ") chặn tách, không lặng mở một màn (checker V4). "Khách
  // & Công nợ" là một màn, không tính hai.
  const navOpenCount = (p.match(/\b(?:mo|di toi|chuyen sang|chuyen|vao|xem)\b[^.;,]{0,24}?\b(?:kho|ban nhanh|sua chua|don hang|so quy|khach hang|tong quan|giao dich|he thong|tai khoan|sao luu|doi soat|cong no)\b/g) ?? []).length;
  const navGroups = [
    /tong quan/, /sua chua/, /don hang/, /\bkho\b/, /ban nhanh/,
    /khach hang|cong no/, /so quy/, /giao dich/, /he thong|cai dat/,
    /tai khoan/, /sao luu/, /doi soat/,
  ].filter((re) => re.test(p)).length;
  const repeatedNav = navOpenCount >= 2
    || (sigNav && navGroups >= 2 && /\b(?:va|roi|dong thoi|cung luc|song song)\b|,|&/.test(p));
  // Quỹ tay hai mệnh đề tiền ("ghi chi điện 500k và nước 200k",
  // "thu sắt vụn 200k, thanh lý tủ 1tr") chặn tách, không nuốt ý hai.
  const cashMoneyTokens = [...p.replace(/\b(?:ghi chu|luu y|chu thich)\b.*$/, " ").replace(/\b0\d{9}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ")
    .matchAll(/-?\d+\s*tr\d{1,6}(?![a-z0-9])|-?\d[\d.,]*\s*(?:trieu|tr|k|dong|vnd)(?![a-z0-9])|-?\d{1,3}(?:[.,]\d{3})+(?![a-z0-9])|-?\d{4,}(?![a-z0-9])/g)];
  // Thu-chi MỘT khoản (vòng 21): lệnh ghi thu/chi/ép Quỹ chứa từ
  // 2 khoản tiền hoặc 2 hạng mục trở lên (kể cả không nối từ:
  // "500k tiền nước 200k", "500k 200k") chặn tách từng lệnh, không
  // nuốt khoản hai lặng; thu+chi cùng câu chặn hỏi rõ chiều tiền.
  const cashExplicit21 = /\bghi (?:thu|chi)\b/.test(p) || force === "cash";
  const cashMasked21 = p
    .replace(/\bchi (?!(?:tien|phi|cho|nhap|mua|tra|thu|ghi)\b)[a-z]+/g, "khach")
    .replace(/\b(?:anh|em|co|chu|bac) (?:thu|chi)\b/g, "khach");
  const cashThuChi21 = cashExplicit21 && /\bthu\b/.test(cashMasked21) && /\bchi\b/.test(cashMasked21);
  const cashCategoryCount21 = (p.match(/\btien (?:dien|nuoc|nha|thue|hang|luong|ship|van chuyen)\b|\b(?:luong nhan vien|internet)\b/g) ?? []).length;
  const cashTwoMoney = (/\bghi (?:thu|chi)\b|^(?:chi|thu)\b/.test(p)
    && cashMoneyTokens.length >= 2
    && (cashExplicit21
      || new RegExp(`\\b(?:va|roi|dong thoi|cung luc|song song|ngoai ra|them nua|ben canh do|tiep theo|sau do|xong|${MULTI_CONN_PLAIN})\\b|[,;]`).test(p.slice(cashMoneyTokens[0].index, cashMoneyTokens[1].index))))
    || cashThuChi21
    || (cashExplicit21 && cashCategoryCount21 >= 2);
  const repeatedImport = (pSignal.match(/\bnhap(?:\s+kho|\s+them)?\b/g) ?? []).length >= 2;
  const importTwoItems = sigImport && splitSegments(text)
    .filter((seg) => new RegExp(`\\b${SALE_HEAD_NOUN}\\b`).test(plain(seg)) || isPhoneMentionSegment(seg, dataset)).length >= 2;
  const repeatedTicket = (p.match(/\b(?:tao|lap)\s+phieu\b/g) ?? []).length >= 2;
  const connParts = pMasked.split(new RegExp(`\\b(?:dong thoi|cung luc|song song|ngoai ra(?: con)?|them vao do|ben canh do|mat khac|hon nua|tiep theo|tiep do|sau do|them nua|${MULTI_CONN_PLAIN})\\b|\\b(?:xong)\\b(?=\\s+(?:mo|ghi|ban|nhap|tao|lap|chi|thu|doanh thu)\\b)`));
  const connSignal = /\b(?:mo|di toi|chuyen|vao|xem|ban|nhap|tao|lap|ghi|chi|thu|doanh thu|bao cao|gia|ton|cong no|bao hanh|thong bao|kho|so quy|don hang|sua chua|ban nhanh|tong quan|giao dich|he thong|tai khoan|sao luu|doi soat|phieu|tien)\b/;
  // "kèm/bao gồm tiền công", "kèm tiền mặt" là cụm của chính ý
  // phiếu/giỏ, không phải ý tiền thứ hai.
  const connPartSignal = (x: string) =>
    connSignal.test(x.replace(new RegExp(`\\b(?:${SALE_HEAD_NOUN}|${ACCESSORY_LEAD_NOUN})\\b`, "g"), " xmon ")
      .replace(/\btien (?:cong|mat)\b/g, " ").replace(/\bcong sua\b/g, " ")
      // Kính ngữ "chị Lan"/"anh Thu" không phải động từ chi/thu quỹ.
      .replace(/\bchi (?!(?:tien|phi|cho|nhap|mua|tra|thu|ghi)\b)[a-z]+/g, "khach")
      .replace(/\b(?:anh|em|co|chu|bac) (?:thu|chi)\b/g, "khach"));
  const connMulti = connParts.length >= 2
    && connPartSignal(connParts[0]) && connParts.slice(1).some(connPartSignal);
  const multiIntent = repeatedSale
    || (sigCount >= 2 && !(debtPhrase && !explicitOtherIntent))
    || (sigNav && sigBusiness)
    || (sigNav && sigQueryBroad)
    || (sigQuery && sigBusiness)
    || (repeatedCash && !debtPhrase)
    || repeatedNav || cashTwoMoney || repeatedImport || importTwoItems || repeatedTicket || connMulti;
  const debtGuide = (): RobotResult => {
    const isTicket = /\bphieu\b|\bsua\b|\bthay\b|\btien cong\b|\bcong sua\b/.test(p);
    const isOrder = /\bdon\b|don hang|\bkhach mua\b|\btien ban\b/.test(p);
    // Preview giao dịch Thu/Hoàn (prompt 30/12) nhưng luật tiền live:
    // không nháp quỹ tay cho tiền nợ/bán/sửa (nhân đôi PaymentEvent)
    // — preview số tiền/khách + điều hướng xác nhận tại đúng
    // đơn/phiếu, chưa ghi sổ khi chưa xác nhận tại đó.
    const amount = anyMoney(p);
    const { name: debtCustomer } = customerIn(text);
    const isRefund = /\bhoan\b/.test(p);
    const preview = amount != null && amount > 0
      ? `Preview ${isRefund ? "Hoàn" : "Thu"}${debtCustomer ? ` khách ${debtCustomer.replace(/^(anh|chị|em|cô|chú|bác)\s+/i, "")}` : ""} ${formatVnd(amount)} — Chưa ghi sổ / chưa trừ kho. `
      : "Chưa ghi sổ / chưa trừ kho. ";
    return guideTo(isTicket ? "Sửa chữa" : isOrder ? "Đơn hàng" : "Khách & Công nợ",
      isTicket ? "/(tabs)/repairs" : isOrder ? "/(tabs)/orders" : "/(tabs)/customers",
      `${preview}Robot không tự ghi quỹ tay/nháp phiếu mới cho tiền nợ/bán/sửa/cọc — thu/hoàn tiền phải qua giỏ Bán nhanh/Đơn hàng/Phiếu sửa chữa/Khách & Công nợ để tiền vào đúng đơn/phiếu một lần (PaymentEvent). Anh mở đúng khách/đơn/phiếu rồi bấm Thu nợ/thu thêm/hoàn và xác nhận tại đó mới ghi Sổ quỹ.`);
  };
  // Ép loại lệnh (tab Quỹ/Phiếu...) không cướp ý trả tiền rõ trong
  // nguyên văn: dứt nợ/đặt tiền trước vẫn guide, không nháp ép loại.
  const rawPlain = plain(rawText);
  const rawCreating = /^(?:tao|lap)\s+phieu\b|^tiep nhan\b/.test(rawPlain)
    || (/\bthay\b/.test(rawPlain) && PART_TYPES.some((t) => t.re.test(rawPlain)));
  const rawSelling = /\bban\b/.test(rawPlain) && !/\btien ban\b|\bkhach mua\b/.test(rawPlain);
  if (force && force !== "AUTO" && isDebtCollectionPhrase(rawPlain) && !rawCreating && !rawSelling) {
    return debtGuide();
  }
  if (cashThuChi21) {
    return { ...base, warnings: ["Câu lệnh thu/chi mơ hồ chiều tiền (có cả thu và chi trong một câu) — Robot chặn hỏi rõ, chưa tạo nháp thu/chi nào. Anh gõ lại một chiều: \"ghi thu <hạng mục> <số tiền>\" hoặc \"ghi chi <hạng mục> <số tiền>\"."] };
  }
  if (cashTwoMoney && cashExplicit21) {
    return { ...base, warnings: ["Câu lệnh thu/chi có nhiều ý: từ 2 khoản tiền/hạng mục trở lên — anh tách từng khoản thành lệnh riêng để Robot điền đúng Sổ quỹ, Robot chưa tạo nháp thu/chi nào, không nuốt khoản thứ hai lặng."] };
  }
  if (multiIntent) {
    return { ...base, warnings: ["Câu lệnh có nhiều ý nghiệp vụ — anh tách thành từng lệnh riêng (mỗi lệnh một ý) để Robot điền đúng quy trình, Robot chưa tạo nháp nào."] };
  }
  if (debtPhrase) return debtGuide();

  // Số lượng âm/lẻ mọi lệnh nhập/bán/phiếu/giỏ/kèm: chặn rõ
  // ok=false, không nháp nào, không nuốt dấu/cắt lẻ thành số dương
  // và tên món không bẩn số lượng (checker V2).
  const badQty = /\b(ban|nhap|them|kem|thay|lap|sua|tao phieu|vao gio|ghi thu|ghi chi|so luong|sl|qty|quantity)\b/.test(p)
    || /(?:^|[\s,;(+])x\s*\(?\s*-/.test(p)
    ? invalidQuantityValue(p) : null;
  if (badQty) {
    const intent: RobotIntent = /\bnhap\b/.test(p) ? "import"
      : /(tao|lap)\s+phieu|\bthay\b/.test(p) ? "ticket"
      : /\bban\b/.test(p) ? "sale-accessory" : "unknown";
    return {
      ...base, intent,
      warnings: [`Số lượng "${badQty.replace(/\bmot it\b/g, "một ít").replace(/\bmot vai\b/g, "một vài").replace(/\bvai ba\b/g, "vài ba").replace(/\bdam ba\b/g, "dăm ba").replace(/\bmay\b/g, "mấy").replace(/\bvai\b/g, "vài").replace(/\bit\b/g, "ít")}" không xác định/không hợp lệ — Robot chặn, anh ghi số lượng nguyên lớn hơn 0 rõ ràng (không âm, không lẻ, không khoảng/ước lượng mấy-vài-ít).`],
    };
  }

  // Chức năng app chính Robot không tự làm: hướng đúng màn, không nháp.
  if (/^tra may\b|\btra may phieu\b|\bkhach tra may\b/.test(p)) {
    return guideTo("Sửa chữa", "/(tabs)/repairs",
      "Robot không tự trả máy — anh mở phiếu rồi bấm Đã trả máy & kết sổ, phiếu vào giỏ Bán nhanh để thanh toán/ghi nợ đúng quy trình.");
  }
  // "ghi chi mua giấy in hóa đơn/mực in/tem" là chi vận hành hợp lệ,
  // không phải lệnh in hóa đơn cho khách (checker V3).
  const explicitCashMoney = /\bghi (thu|chi)\b/.test(p) && anyMoney(p) != null;
  const invoiceAction = /\b(in|gui|xuat) hoa don\b/.test(p) && !explicitCashMoney
    && !/\b(?:mua|giay|muc|tem)\b[^.;]{0,28}\bin hoa don\b/.test(p);
  if (/\b(huy|xoa|sua)\s+(don|phieu|khach hang|khach|san pham|giao dich|hang|mon)\b/.test(p)
    || (/\b(tra hang|doi tra)\b/.test(p) && !debtSaleCtx41) || invoiceAction) {
    const isTicket = /phieu/.test(p);
    const isCustomer = /khach/.test(p);
    const isProduct = /(huy|xoa|sua)\s+(san pham|hang|mon)\b/.test(p);
    return guideTo(
      isTicket ? "Sửa chữa" : isCustomer ? "Khách & Công nợ" : isProduct ? "Kho hàng" : "Đơn hàng",
      isTicket ? "/(tabs)/repairs" : isCustomer ? "/(tabs)/customers" : isProduct ? "/(tabs)/inventory" : "/(tabs)/orders",
      "Robot không tự hủy/hoàn/trả hàng/xóa/sửa đơn-phiếu-khách-sản phẩm/in hóa đơn — anh tự mở đúng mục trong app chính để kiểm tiền/kho rồi xác nhận tại đó (sửa phiếu/đơn cũ không tạo nháp mới).",
      isProduct);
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

  // Điều hướng mạnh (mở/đi tới/chuyển + tên màn) thắng truy vấn:
  // "mở Khách & Công nợ" mở màn, không bị truy vấn công nợ cướp.
  if (/\b(mo|di toi|chuyen)\b/.test(p) && !/vao gio|them .*gio|dua .*gio/.test(p)
    && !/\b(tao|lap|ban|nhap|thay|ghi thu|ghi chi)\b/.test(p.replace(/ban nhanh/g, "pos"))) {
    const hit = NAV.find((n) => n.re.test(p));
    if (hit) {
      if (hit.adminOnly && !isAdmin) return { ...base, intent: "navigate", warnings: [`Màn ${hit.label} chỉ ADMIN — SALES không vào được.`] };
      return { ...base, intent: "navigate", ok: true, navigate: { label: hit.label, route: hit.route }, answer: `Mở ${hit.label}.` };
    }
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
    const { name: warrantyName } = customerIn(text);
    const nameTokens = plain(warrantyName).split(" ").filter((t) => t.length > 1 && t !== "anh");
    const looseTokens = p.replace(/bao hanh|tra|kiem tra|con khong|con bao lau|het han|den khi nao|khach/g, " ")
      .split(" ").filter((t) => t.length > 2);
    const ticket = dataset.tickets.find((t) => (phone && t.customerPhone === phone) || (imei && t.imei === imei))
      ?? (nameTokens.length ? [...dataset.tickets].reverse().find((t) => nameTokens.every((tok) => plain(t.customerName).includes(tok))) : undefined)
      ?? (looseTokens.length ? [...dataset.tickets].reverse().find((t) => looseTokens.some((tok) => plain(t.customerName).includes(tok))) : undefined)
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

  // Hỏi giá / tồn / giá gốc / lãi món: khớp catalog thật mọi loại
  // (máy/pin/linh kiện/phụ kiện/cường lực/SIM/dịch vụ) theo tên/SKU/
  // không dấu/model trần. Hết tồn/đã bán/chưa giá báo rõ đúng món,
  // không trả món cùng họ khác. Giá gốc/lãi chỉ khi showCost (ADMIN
  // không chế độ quầy); SALES/quầy hỏi giá gốc bị chặn, không lộ số.
  const asksCost = /gia goc|gia von|\bvon\b|\blai\b|loi nhuan/.test(pMasked)
    && !/doanh thu|bao cao|so quy|thang|hom nay/.test(pMasked);
  if ((/(\b(hoi|gia|ton|con bao nhieu|bao nhieu)\b|con (may|hang)? ?khong|con khong)/.test(p) || asksCost)
    && !/\bban\b/.test(pSignal)
    && !/\b(tao|lap|nhap|thay|sua|ghi thu|ghi chi)\b/.test(pMasked) && !/^(chi|thu)\b/.test(pMasked)
    && !(/^them\b/.test(p) && /\b(von|goc|gia ban|gia khach)\b/.test(pMasked))
    && !/doanh thu|cong no|con no|khach no|dang sua|cho lay|tien do|bao hanh|thong bao/.test(pMasked)
    // Hỏi tồn mặt hàng cụ thể (pin iPhone 13 Pro) trả đúng món đó,
    // không rơi báo cáo sắp hết/hết hàng chung; chỉ câu hỏi chung
    // "món nào sắp hết/báo cáo tồn thấp" mới đi nhánh cảnh báo kho.
    && !(/sap het|ton thap|het hang/.test(p)
      && !new RegExp(`\\b(pin|cuong luc|op lung|bao da|day sac|cap sac|cu sac|bo sac|tai nghe|sac du phong|sim|the nho|usb|adapter|chuot|phu kien|${PART_NOUN_SRC})\\b`).test(p)
      && !bestModelIn(dataset, text) && !skuIn(text, dataset))) {
    // Hỏi giá/tồn model trần ("hỏi giá iPhone 13") là hỏi ĐIỆN THOẠI:
    // chỉ khớp máy, kho không có máy thì báo rõ, không trả giá pin/
    // màn/phụ kiện cùng model thay (checker audit 28/12). Có danh từ
    // món (pin/màn/ốp/cường lực...) hoặc SKU thì khớp mọi loại.
    const queryModel = bestModelIn(dataset, text);
    const bareModelQuery = Boolean(queryModel) && !skuIn(text, dataset)
      && !catalogNonPhoneSpan(dataset, p)
      && !new RegExp(`\\b(pin|cuong luc|op lung|bao da|day sac|cap sac|cu sac|bo sac|tai nghe|sac du phong|sac khong day|sim|ve sinh|ep kinh|loa bluetooth|the nho|usb|adapter|chuot|gia do|phu kien|dich vu|${PART_NOUN_SRC})\\b`).test(p);
    const candKinds = bareModelQuery ? ["may_iphone", "may_android"] as ProductKind[] : undefined;
    const hit = matchCatalogProduct(dataset, text, candKinds);
    if (asksCost && !showCostOf(ctx)) {
      return { ...base, intent: "query-price", warnings: ["Số vốn/lời chỉ ADMIN xem khi không ở chế độ quầy — Robot không trả số này ở chế độ hiện tại."] };
    }
    if (hit) {
      // Nhiều SKU cùng khớp (pin 13 Pro + pin 13 Pro loại tốt): liệt
      // kê toàn bộ ứng viên đúng họ kèm tồn/vị trí/giá, không lấy
      // một món lặng, không kèm món không liên quan.
      const cands = displayCandidates(dataset, text, candKinds);
      const line = (item: Product) => {
        const stockText = isTempSaleKind(item.kind)
          ? "không quản tồn"
          : item.status === "da_ban" ? `đã bán, tồn còn ${Math.max(0, item.qty)}`
          : `tồn còn ${item.qty}${item.qty <= 0 ? " (hết hàng)" : ""}`;
        const priceText = item.price > 0 ? `giá khách ${formatVnd(item.price)}` : "chưa có giá bán";
        const costText = showCostOf(ctx) ? `, giá gốc ${formatVnd(item.cost)}` : "";
        const profitText = asksCost && showCostOf(ctx) && item.price > 0
          ? `, lãi gộp/món ${formatVnd(item.price - item.cost)}` : "";
        return `${item.name} (${item.sku}): ${priceText}${costText}${profitText}, ${stockText}, vị trí Kho hàng`;
      };
      return {
        ...base, intent: /ton|con bao nhieu/.test(p) ? "query-stock" : "query-price", ok: true,
        answer: cands.length > 1
          ? `Có ${cands.length} ứng viên khớp trong kho — anh chọn đúng SKU:\n${cands.map((c) => `• ${line(c.product)}`).join("\n")}. Robot chỉ đọc, chưa tạo giỏ/đơn, chưa ghi sổ / chưa trừ kho.`
          : `${line(hit.product)}. Robot chỉ đọc, chưa tạo giỏ/đơn, chưa ghi sổ / chưa trừ kho.`,
      };
    }
    // Chỉ trả "không tìm thấy" khi câu hỏi thật sự về món hàng (có
    // token catalog/model/SKU), câu hỏi số liệu khác đi route dưới.
    if (/\b(hoi|gia|ton)\b/.test(p) || skuIn(text, dataset)) {
      return {
        ...base, intent: /ton|con bao nhieu/.test(p) ? "query-stock" : "query-price",
        warnings: [bareModelQuery
          ? `Kho không có điện thoại ${queryModel} khớp để báo giá/tồn — Robot không lấy pin/linh kiện/phụ kiện cùng model thay.`
          : "Không tìm thấy sản phẩm khớp trong kho thật — Robot không tự đoán giá/tồn."],
      };
    }
  }
  if (/sap het|het hang|can nhap|ton thap/.test(p) && !/\bban\b/.test(pSignal)) {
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
    && !/\b(ban|tao phieu|lap phieu|thay|nhap)\b/.test(p.replace(/\bban nay\b/g, " "))) {
    if (!isAdmin) return { ...base, intent: "query-report", warnings: ["Doanh thu/Sổ quỹ/báo cáo tiền chỉ ADMIN — SALES không xem vốn/lời/doanh thu."] };
    const isReport = /bao cao|so quy/.test(p);
    // Kỳ mơ hồ MỌI phrasing (checker V12+V13): dạo này/gần đây/lúc
    // này/hiện nay/bây giờ/mới đây/vừa rồi/bữa giờ/đợt này/kỳ này/
    // lâu nay/hôm rày/mấy hôm-bữa-ngày nay/thời gian qua/trước giờ/
    // xưa nay/hồi giờ/nãy giờ/đợt-kỳ trước-sau/từ trước tới nay chưa
    // xác định kỳ — báo rõ TRƯỚC nhánh hôm nay (mấy hôm nay không
    // phải hôm nay), tuyệt đối không trả kỳ đang chọn/hôm nay lặng.
    // Kỳ cụ thể chứa gần đây/vừa rồi (3 tháng gần đây, nửa năm gần
    // đây, quý gần đây, tháng/năm/tuần vừa rồi) tính/báo rõ ở nhánh
    // riêng nên không chặn oan.
    const ambiguousPeriod = (/\b(?:dao (?:nay|gan day|toi)|gan day|luc nay|hien nay|bay gio|hien tai|moi day|bua gio|bua nay|dot nay|ky nay|lau nay|hom ray|thoi gian (?:nay|qua|gan day|truoc|roi|sau|toi|sap toi)|truoc gio|xua nay|hoi gio|nay gio|sang gio|chieu gio|toi gio|giai doan(?: nay| truoc| qua| sau| roi| gan day| toi| sap toi)?|mua (?:nay|truoc|qua|sau|roi|gan day|toi|sap toi)|hoi (?:nay|som|sang|chieu|toi|dem|qua|truoc|do)|(?:vai|it|may|mot vai|mot it) (?:hom|bua|ngay|mua|thang|tuan) nay|dot truoc|ky truoc|dot sau|ky sau|dot toi|ky toi|tu truoc (?:toi|den) (?:nay|gio)|tu xua (?:toi|den) nay|gan nhat|moi nhat|(?:vua|ban|luc|hoi|khi) nay|(?:moi |vua )?tuc thi|(?:choc|lat|ti|chut|xiu)(?: nua)?|mai (?:mot|kia)|vua xong|vua moi|moi roi|moi xong|sap sua(?: toi| den)?|chuan bi (?:toi|den)|sap den|toi day|(?:thoi gian|giai doan|dot|ky) gan)\b/.test(p)
      || (/\bsap toi\b/.test(p) && !/\b(?:thang|nam|tuan|quy) sap toi\b/.test(p))
      || (/\b(?:vua roi|vua qua)\b/.test(p)
        && !/\b(?:thang|nam|tuan|quy) (?:vua roi|vua qua)\b/.test(p)
        && !/\b\d{1,2} thang (?:vua roi|vua qua)\b/.test(p)))
      && !/\b\d{1,2} thang (?:gan day|gan nhat|qua|tro lai|vua qua|vua roi)\b/.test(p)
      && !/\bnua nam (?:gan day|gan nhat|qua)\b/.test(p)
      && !/\bquy (?:gan day|gan nhat)\b/.test(p);
    if (ambiguousPeriod) {
      return {
        ...base, intent: isReport ? "query-report" : "query-revenue",
        warnings: ["Kỳ mơ hồ trong câu (dạo này/gần đây/mới đây/vừa rồi/bữa giờ/đợt này/kỳ này/lâu nay/mấy hôm nay...) chưa xác định rõ kỳ — Robot không trả số kỳ đang chọn hay hôm nay thay. Anh ghi kỳ rõ (VD doanh thu tháng này, tháng 11/2026, 3 tháng gần đây, cả năm) hoặc xem Đối soát toàn quanh năm trong app."],
      };
    }
    // Hôm nay: tiền thu/chi thật trong Sổ quỹ đúng ngày hôm nay,
    // không lặng lẽ trả số kỳ đang chọn.
    if (/hom nay/.test(p)) {
      const today = todayYmd();
      const rows = dataset.cash.filter((c) => c.date === today);
      const thu = rows.filter((c) => c.kind === "thu").reduce((sum, c) => sum + c.amount, 0);
      const chi = rows.filter((c) => c.kind === "chi").reduce((sum, c) => sum + c.amount, 0);
      return {
        ...base, intent: "query-revenue", ok: true,
        answer: `Hôm nay (${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}) Sổ quỹ thu thật: thu ${formatVnd(thu)}, chi ${formatVnd(chi)}, ròng ${formatVnd(thu - chi)}. Robot chỉ đọc, không ghi quỹ.`,
      };
    }
    // Kỳ ghi rõ trong câu (tháng trước/tháng này/tháng 11/tháng
    // 11/2025/năm ngoái/năm 2025/cả năm) tính ĐÚNG kỳ đó, không trả
    // số kỳ đang chọn (checker audit 28/12). Kỳ Robot không tính
    // được (quý/tuần/tháng không hợp lệ) nói rõ không hỗ trợ.
    if (/\btuan\b/.test(p)) {
      return {
        ...base, intent: "query-revenue",
        warnings: ["Robot chưa hỗ trợ doanh thu theo tuần — anh hỏi theo tháng (VD doanh thu tháng 11), quý, khoảng tháng hoặc cả năm, hoặc xem Đối soát toàn quanh năm trong app."],
      };
    }
    const relDayM = p.match(/\b(\d{1,2}|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)\s+ngay\s+(truoc|sau|toi|nua|qua)\b/);
    if (/hom qua|hom kia|hom sau|ngay mai|ngay kia|ngay mot|ngay sau/.test(p) || relDayM) {
      const DAY_WORDS: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
      const dayOffset = relDayM
        ? (DAY_WORDS[relDayM[1]] ?? Number(relDayM[1])) * (/truoc|qua/.test(relDayM[2]) ? -1 : 1)
        : /ngay kia|ngay mot/.test(p) ? 2 : /ngay mai|hom sau|ngay sau/.test(p) ? 1 : /hom kia/.test(p) ? -2 : -1;
      const dayLabel = relDayM ? `${Math.abs(dayOffset)} ngày ${dayOffset < 0 ? "trước" : "sau"}`
        : dayOffset === 2 ? "Ngày kia" : dayOffset === 1 ? "Ngày mai" : dayOffset === -2 ? "Hôm kia" : "Hôm qua";
      const d = new Date(`${todayYmd()}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + dayOffset);
      const ymd = d.toISOString().slice(0, 10);
      const rows = dataset.cash.filter((c) => c.date === ymd);
      const thu = rows.filter((c) => c.kind === "thu").reduce((sum, c) => sum + c.amount, 0);
      const chi = rows.filter((c) => c.kind === "chi").reduce((sum, c) => sum + c.amount, 0);
      return {
        ...base, intent: "query-revenue", ok: true,
        answer: `${dayLabel} (${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}) Sổ quỹ thu thật: thu ${formatVnd(thu)}, chi ${formatVnd(chi)}, ròng ${formatVnd(thu - chi)}. Robot chỉ đọc, không ghi quỹ.`,
      };
    }
    const dateRangeM = p.match(/(?:tu\s+)?(?:ngay\s+)?(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(?:den|toi|-)\s*(?:ngay\s+)?(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    // Khoảng ngày thiếu năm một đầu ("từ 01/11 đến 15/11/2026"):
    // năm lấy từ đầu còn lại/năm nay, không rút lặng thành 1 ngày.
    const partialRangeM = dateRangeM ? null
      : p.match(/\btu\s+(?:ngay\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*(?:den|toi)\s*(?:ngay\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
    const singleDateM = dateRangeM || partialRangeM ? null
      : p.match(/(?:ngay\s+)?(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
    const bareDateM = dateRangeM || partialRangeM || singleDateM ? null
      : p.match(/\bngay\s+(\d{1,2})\/(\d{1,2})\b/)
        // Ngày trần DD/MM (DD>12 không thể là MM/YY): đúng ngày đó
        // năm nay, không lặng kỳ đang chọn. DD/MM cả hai <=12 mơ hồ
        // với MM/YY nên báo rõ ở phần kỳ phía dưới.
        || (() => {
          const m = p.match(/(?<![\d/.-])(\d{1,2})[/-](\d{1,2})(?![\d/.-])/);
          return m && Number(m[1]) > 12 && Number(m[1]) <= 31 && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? m : null;
        })();
    if (dateRangeM || partialRangeM || singleDateM || bareDateM) {
      const toYmd = (d: string, m: string, y: string) => {
        const dd = Number(d), mm = Number(m), yy = Number(y);
        const dt = new Date(Date.UTC(yy, mm - 1, dd));
        return dt.getUTCFullYear() === yy && dt.getUTCMonth() === mm - 1 && dt.getUTCDate() === dd
          ? `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}` : null;
      };
      const from = dateRangeM ? toYmd(dateRangeM[1], dateRangeM[2], dateRangeM[3])
        : partialRangeM ? toYmd(partialRangeM[1], partialRangeM[2], partialRangeM[3] ?? partialRangeM[6] ?? todayYmd().slice(0, 4))
        : singleDateM ? toYmd(singleDateM[1], singleDateM[2], singleDateM[3])
        : toYmd(bareDateM![1], bareDateM![2], todayYmd().slice(0, 4));
      const to = dateRangeM ? toYmd(dateRangeM[4], dateRangeM[5], dateRangeM[6])
        : partialRangeM ? toYmd(partialRangeM[4], partialRangeM[5], partialRangeM[6] ?? partialRangeM[3] ?? todayYmd().slice(0, 4))
        : from;
      if (!from || !to || from > to) {
        return { ...base, intent: "query-revenue", warnings: ["Ngày/khoảng ngày không hợp lệ — Robot không trả số kỳ khác thay, anh ghi ngày rõ (VD 15/11/2026 hoặc từ 01/11/2026 đến 30/11/2026)."] };
      }
      const rows = dataset.cash.filter((c) => c.date >= from && c.date <= to);
      const thu = rows.filter((c) => c.kind === "thu").reduce((sum, c) => sum + c.amount, 0);
      const chi = rows.filter((c) => c.kind === "chi").reduce((sum, c) => sum + c.amount, 0);
      const fmtD = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
      return {
        ...base, intent: "query-revenue", ok: true,
        answer: `${dateRangeM || partialRangeM ? `Từ ngày ${fmtD(from)} đến ngày ${fmtD(to)}` : `Ngày ${fmtD(from)}`} Sổ quỹ thu thật: thu ${formatVnd(thu)}, chi ${formatVnd(chi)}, ròng ${formatVnd(thu - chi)}. Doanh thu thực hiện/lãi Robot tính theo tháng/khoảng tháng. Robot chỉ đọc, không ghi quỹ.`,
      };
    }
    const todayYear = Number(todayYmd().slice(0, 4));
    const todayMonth = Number(todayYmd().slice(5, 7));
    const basePeriod = ctx.period.month === "all"
      ? { year: todayYear, month: todayMonth }
      : { year: ctx.period.year, month: ctx.period.month };
    let period: PeriodFilter = ctx.period;
    let periodLabel = ctx.period.month === "all"
      ? `Kỳ đang chọn (cả năm ${ctx.period.year})`
      : `Kỳ đang chọn (${String(ctx.period.month).padStart(2, "0")}/${ctx.period.year})`;
    const monthYear = p.match(/\bthang\s*(\d{1,2})\s*(?:\/|-|\s+nam\s*)(\d{4})\b/);
    const bareMonthYear = p.match(/(?<![\d/.-])(\d{1,2})\s*[/.-]\s*(20\d{2})\b/);
    const monthOnly = p.match(/\bthang\s*(\d{1,2})\b/);
    const yearOnly = p.match(/\bnam\s*(20\d{2})\b/);
    // Khoảng kỳ ghi rõ (checker V3): từ tháng X đến tháng Y, N tháng
    // đầu/cuối năm, nửa đầu/cuối năm, quý, N tháng gần nhất — cộng
    // đúng từng tháng trong khoảng, không trả một tháng/cả năm thay.
    const ymLabel = (y: number, m: number) => `${String(m).padStart(2, "0")}/${y}`;
    const rangeAnswer = (fromY: number, fromM: number, toY: number, toM: number, label: string): RobotResult => {
      const months: Array<{ year: number; month: number }> = [];
      for (let y = fromY, m = fromM; y < toY || (y === toY && m <= toM);) {
        months.push({ year: y, month: m });
        if (++m > 12) { m = 1; y++; }
        if (months.length > 36) break;
      }
      if (!months.length || months.length > 36) {
        return { ...base, intent: "query-revenue", warnings: ["Khoảng kỳ không hợp lệ hoặc quá dài — Robot không trả số kỳ khác thay, anh ghi khoảng tháng rõ (VD từ tháng 10 đến tháng 11)."] };
      }
      let rev = 0, collected = 0, profit = 0, thu = 0, chi = 0, endBalance = 0, debt = 0;
      for (const ym of months) {
        const d = computeDashboardSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, ym);
        const c = computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, ym, "collect");
        rev += d.realizedRevenue; collected += d.cashCollectedNet; profit += d.netProfit;
        thu += c.thu; chi += c.chiCash; endBalance = c.endBalance; debt = d.debtTotal;
      }
      const profitText = showCostOf(ctx) ? `, lãi ròng ${formatVnd(profit)}` : "";
      return {
        ...base, intent: isReport ? "query-report" : "query-revenue", ok: true,
        answer: `${label}: doanh thu thực hiện ${formatVnd(rev)}, đã thu thật ${formatVnd(collected)}${profitText}, công nợ ${formatVnd(debt)}; Sổ quỹ thu thật thu ${formatVnd(thu)}, chi ${formatVnd(chi)}, số dư cuối kỳ ${formatVnd(endBalance)}. Robot chỉ đọc, không ghi quỹ.`,
      };
    };
    const monthMentions = p.match(/\bthang\s*(?:\d{1,2}|muoi mot|muoi hai|muoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|gieng|chap)\b/g) ?? [];
    if (monthMentions.length >= 2 && !/\btu thang\b[^.;]*\b(?:den|toi)\b/.test(p)) {
      return { ...base, intent: "query-revenue", warnings: ["Câu lệnh hỏi hai tháng rời nhau — anh tách từng tháng, hoặc hỏi khoảng tháng rõ (VD từ tháng 11 đến tháng 12), Robot không lặng trả một tháng."] };
    }
    const rangeM = p.match(/\btu thang\s*(\d{1,2})(?:\s*(?:\/|-)\s*(20\d{2}))?\s*(?:den|toi)\s*(?:thang\s*)?(\d{1,2})(?:\s*(?:\/|-)\s*(20\d{2}))?/);
    if (rangeM) {
      const m1 = Number(rangeM[1]), m2 = Number(rangeM[3]);
      if (m1 < 1 || m1 > 12 || m2 < 1 || m2 > 12) {
        return { ...base, intent: "query-revenue", warnings: ["Tháng trong khoảng kỳ không hợp lệ — Robot không trả số kỳ khác thay, anh ghi tháng 1-12."] };
      }
      const y2 = rangeM[4] ? Number(rangeM[4]) : rangeM[2] ? Number(rangeM[2]) : yearOnly ? Number(yearOnly[1]) : basePeriod.year;
      const y1 = rangeM[2] ? Number(rangeM[2]) : m1 > m2 ? y2 - 1 : y2;
      return rangeAnswer(y1, m1, y2, m2, `Từ tháng ${ymLabel(y1, m1)} đến tháng ${ymLabel(y2, m2)}`);
    }
    if (/\b(?:tu\s+)?dau nam\s+(?:den|toi)\s+nay\b|\bnam nay\s+(?:den|toi)\s+nay\b/.test(p)) {
      return rangeAnswer(todayYear, 1, basePeriod.year, basePeriod.month,
        `Từ đầu năm ${todayYear} đến nay (01/${todayYear}–${ymLabel(basePeriod.year, basePeriod.month)})`);
    }
    if (/\bnua nam\s+(?:qua|gan day|gan nhat)\b/.test(p)) {
      const endIdx = basePeriod.year * 12 + (basePeriod.month - 1);
      const startIdx = endIdx - 5;
      return rangeAnswer(Math.floor(startIdx / 12), (startIdx % 12) + 1, basePeriod.year, basePeriod.month,
        `Nửa năm qua (${ymLabel(Math.floor(startIdx / 12), (startIdx % 12) + 1)}–${ymLabel(basePeriod.year, basePeriod.month)})`);
    }
    const halfM = p.match(/\b(\d{1,2})\s*thang\s+(dau|cuoi)\s+nam\s*(20\d{2})?/)
      || p.match(/\bnua\s+(dau|cuoi)\s+nam\s*(20\d{2})?/);
    if (halfM) {
      const isCountForm = /^\d/.test(halfM[0].trim()) || /\d+\s*thang/.test(halfM[0]);
      const n = isCountForm ? Number(halfM[1]) : 6;
      const side = isCountForm ? halfM[2] : halfM[1];
      const y = Number((isCountForm ? halfM[3] : halfM[2]) ?? yearOnly?.[1]
        ?? (/nam (?:ngoai|truoc)(?: nua)?\b/.test(p) ? todayYear - (/nam (?:ngoai|truoc) nua\b/.test(p) ? 2 : 1)
          : /nam (?:sau|toi)(?: nua)?\b/.test(p) ? todayYear + (/nam (?:sau|toi) nua\b/.test(p) ? 2 : 1)
          : /nam nay\b/.test(p) ? todayYear : basePeriod.year));
      if (n < 1 || n > 12) {
        return { ...base, intent: "query-revenue", warnings: [`${n} tháng không hợp lệ — Robot không trả số kỳ khác thay, anh ghi 1-12 tháng.`] };
      }
      const fromM = side === "dau" ? 1 : 13 - n;
      const toM = side === "dau" ? n : 12;
      return rangeAnswer(y, fromM, y, toM,
        `${n} tháng ${side === "dau" ? "đầu" : "cuối"} năm ${y} (${ymLabel(y, fromM)}–${ymLabel(y, toM)})`);
    }
    // Kỳ "nửa năm/nửa tháng" trần (vòng 19): chưa rõ nửa đầu/cuối
    // hay khoảng nào — báo rõ, tuyệt đối không trả cả năm/cả tháng
    // lặng. Nửa đầu/cuối năm + nửa năm qua/trước/sau đã tính đúng
    // khoảng/kỳ ở nhánh trên/dưới nên không chặn oan.
    if (/\bnua\s+(?:nam|thang)\b/.test(p)
      && !/\bnua\s+(?:dau|cuoi)\s+nam\b/.test(p)
      && !/\bnua\s+nam\s+(?:qua|gan day|gan nhat|truoc|sau|toi|nua)\b/.test(p)) {
      return {
        ...base, intent: "query-revenue",
        warnings: ["Kỳ nửa năm/nửa tháng chưa rõ nửa đầu hay nửa cuối — Robot không trả số cả năm/cả tháng thay. Anh ghi rõ (VD doanh thu 6 tháng đầu năm nay, nửa cuối năm nay, tháng 11/2026) hoặc xem Đối soát toàn quanh năm trong app."],
      };
    }
    // Quý mọi cách ghi (quý 2/II/Q2/quý này/trước/sau/tới/qua/vừa
    // rồi) báo chưa hỗ trợ rõ, tuyệt đối không lặng trả Kỳ đang
    // chọn (checker V5). "Quỹ" có dấu (số dư quỹ) không phải quý:
    // chỉ chặn khi nguyên văn không ghi quỹ hoặc ghi rõ quý.
    const quyRaw = /quý/i.test(text) || !/quỹ/i.test(text);
    if (quyRaw && (/\bquy\s*(?:[1-4]|i{1,3}|iv|nay|truoc|sau|toi|qua|vua qua|vua roi|roi|gan day|gan nhat|sap toi|ke tiep|ke|dau|cuoi|giua)\b|\b(?:dau|cuoi|giua)\s+quy\b|\bq[1-4]\b/.test(p))) {
      return {
        ...base, intent: "query-revenue",
        warnings: ["Robot chưa hỗ trợ doanh thu theo quý — anh hỏi theo tháng (VD doanh thu tháng 11), khoảng tháng (từ tháng 10 đến tháng 12) hoặc cả năm, hoặc xem Đối soát toàn quanh năm trong app."],
      };
    }
    // MM/YY năm 2 số (11/26, tháng 11-25, 02/26) là tháng/năm
    // 20YY đúng kỳ, không lặng Kỳ đang chọn (checker V5). Tháng
    // >12 báo rõ. Khoảng tháng gạch nối cả hai <=12 (tháng 11-12,
    // 11-12) cộng đúng khoảng tháng, không đọc thành năm 2012.
    const dashRangeM = p.match(/\bthang\s*(\d{1,2})\s*-\s*(\d{1,2})(?![0-9a-z])/)
      || p.match(/(?<![\d/.-])(\d{1,2})\s*-\s*(\d{1,2})(?![0-9a-z])/);
    if (dashRangeM && Number(dashRangeM[1]) >= 1 && Number(dashRangeM[1]) <= 12
      && Number(dashRangeM[2]) >= 1 && Number(dashRangeM[2]) <= 12) {
      const m1 = Number(dashRangeM[1]), m2 = Number(dashRangeM[2]);
      const y2 = yearOnly ? Number(yearOnly[1]) : basePeriod.year;
      const y1 = m1 > m2 ? y2 - 1 : y2;
      return rangeAnswer(y1, m1, y2, m2,
        `Từ tháng ${ymLabel(y1, m1)} đến tháng ${ymLabel(y2, m2)}`);
    }
    const mmYyM = p.match(/(?<![\d/.-])(\d{1,2})\s*[/.-]\s*(\d{2})(?![0-9a-z])/);
    if (mmYyM && Number(mmYyM[2]) >= 20) {
      const m = Number(mmYyM[1]), y = 2000 + Number(mmYyM[2]);
      if (m < 1 || m > 12) {
        return { ...base, intent: "query-revenue", warnings: [`Tháng ${m} không hợp lệ — Robot không trả số kỳ khác thay, anh ghi tháng 1-12 (VD 11/26 là tháng 11/2026).`] };
      }
      return rangeAnswer(y, m, y, m, `Tháng ${ymLabel(y, m)}`);
    }
    // DD/MM cả hai <=12 (12/11) mơ hồ ngày/tháng với tháng/năm cũ:
    // báo rõ cách ghi, không lặng Kỳ đang chọn hay đoán một kỳ.
    const ambSlashM = p.match(/(?<![\d/.-])(\d{1,2})\/(\d{1,2})(?![0-9a-z])/);
    if (ambSlashM && Number(ambSlashM[1]) <= 12 && Number(ambSlashM[2]) <= 12
      && !/\bngay\b/.test(p)) {
      return { ...base, intent: "query-revenue", warnings: [`Kỳ "${ambSlashM[0]}" chưa rõ là ngày hay tháng/năm — anh ghi rõ ngày (VD ngày ${ambSlashM[1]}/${ambSlashM[2]}/${basePeriod.year}) hoặc tháng/năm (VD tháng ${ambSlashM[1]}/${basePeriod.year}), Robot không trả số kỳ đang chọn thay.`] };
    }
    const lastM = p.match(/\b(\d{1,2})\s*thang\s+(?:gan nhat|gan day|qua|tro lai|vua qua|vua roi)\b/);
    if (lastM) {
      const n = Number(lastM[1]);
      if (n < 1 || n > 36) {
        return { ...base, intent: "query-revenue", warnings: [`${n} tháng không hợp lệ — Robot không trả số kỳ khác thay.`] };
      }
      const endIdx = basePeriod.year * 12 + (basePeriod.month - 1);
      const startIdx = endIdx - (n - 1);
      const fromY = Math.floor(startIdx / 12), fromM = (startIdx % 12) + 1;
      return rangeAnswer(fromY, fromM, basePeriod.year, basePeriod.month,
        `${n} tháng gần nhất (${ymLabel(fromY, fromM)}–${ymLabel(basePeriod.year, basePeriod.month)})`);
    }
    if (/\b(?:dau|cuoi|giua)\s+thang\b/.test(p) && !/\bthang\s*\d{1,2}\b/.test(p)) {
      return { ...base, intent: "query-revenue", warnings: ["Kỳ đầu/cuối/giữa tháng chưa rõ tháng nào — anh ghi tháng hoặc khoảng tháng rõ (VD tháng 11, từ tháng 10 đến tháng 12), Robot không trả số kỳ đang chọn thay."] };
    }
    if (/\b(?:dau|cuoi|giua)\s+nam\b/.test(p) && !/\bthang\s+(?:dau|cuoi|giua)\s+nam\b/.test(p)) {
      return { ...base, intent: "query-revenue", warnings: ["Kỳ đầu/cuối/giữa năm chưa rõ tháng — anh ghi tháng hoặc khoảng tháng rõ (VD tháng 1, từ tháng 10 đến tháng 12, 3 tháng cuối năm), Robot không trả số kỳ đang chọn thay."] };
    }
    // Tháng chữ (tháng mười một/giêng/chạp) + YYYY/MM ghi rõ.
    const MONTH_WORDS: Record<string, number> = {
      mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7,
      tam: 8, chin: 9, muoi: 10, "muoi mot": 11, "muoi hai": 12, gieng: 1, chap: 12,
    };
    const wordMonthM = p.match(/\bthang\s+(muoi mot|muoi hai|muoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|gieng|chap)\b/);
    const yearMonthM = p.match(/\b(20\d{2})\s*[/-]\s*(\d{1,2})\b(?!\s*[/-]\d)/);
    const year2M = p.match(/\bnam\s*(\d{2})\b(?!\d)/);
    const year2 = year2M ? 2000 + Number(year2M[1]) : null;
    const isThangSau = /\bthang\s+(?:sau|toi|ke tiep|ke(?!\s+truoc)|sap toi|tiep theo|lien sau|ke sau)\b/.test(p) && !/tháng\s+sáu/i.test(text);
    // Kỳ tương đối họ "nữa/năm ngoái/đầu-cuối năm" (checker V7):
    // tháng trước/sau nữa = ±2 tháng, tháng này/cùng kỳ năm ngoái =
    // tháng hiện tại/đang chọn của năm ngoái, tháng đầu/cuối năm =
    // 01/12 của năm ghi rõ, năm trước/sau nữa = ±2 năm — đúng kỳ+số,
    // không lặng sai kỳ/Kỳ đang chọn.
    const shiftMonth = (offset: number, label: string) => {
      const idx = basePeriod.year * 12 + (basePeriod.month - 1) + offset;
      period = { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
      periodLabel = `${label} (${String(period.month).padStart(2, "0")}/${period.year})`;
    };
    const yearNuaCount = (dir: string) => {
      const m = p.match(new RegExp(`\\bnam\\s+(?:${dir})((?:\\s+nua)+)\\b`));
      return m ? m[1].trim().split(/\s+/).length : 0;
    };
    const yearShiftOf = (fallback: number) =>
      /\bnam kia\b/.test(p) ? todayYear - 2
      : yearNuaCount("ngoai|truoc") ? todayYear - 1 - yearNuaCount("ngoai|truoc")
      : yearNuaCount("sau|toi") ? todayYear + 1 + yearNuaCount("sau|toi")
      : /nam ngoai\b|\bnam\s+(?:truoc|qua|vua roi|vua qua|lien truoc|ke truoc|roi)\b/.test(p) ? todayYear - 1
      : /\bnam\s+(?:sau|toi|ke tiep|ke(?!\s+truoc)|sap toi|tiep theo|lien sau|ke sau)\b/.test(p) ? todayYear + 1
      : /nam nay\b/.test(p) ? todayYear
      : yearOnly ? Number(yearOnly[1]) : year2 ?? fallback;
    const REL_NUM: Record<string, number> = {
      mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7,
      tam: 8, chin: 9, muoi: 10, "muoi mot": 11, "muoi hai": 12,
    };
    const relMonthM = p.match(/\b(\d{1,2}|muoi mot|muoi hai|muoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin)\s+thang\s+(truoc|sau|toi|nua|qua)\b/);
    const relYearM = p.match(/\b(\d{1,2}|muoi mot|muoi hai|muoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin)\s+nam\s+(truoc|sau|toi|nua|qua)\b/);
    const thangNuaM = p.match(/\bthang\s+(truoc|qua|sau|toi|ke tiep|tiep theo|lien sau|lien truoc)((?:\s+nua)+)\b/);
    if (relMonthM && !/tháng\s+sáu/i.test(text)) {
      // N tháng trước/sau (số + chữ): đúng kỳ cách N tháng, không
      // rút lặng thành tháng trước/sau 1 tháng.
      const n = REL_NUM[relMonthM[1]] ?? Number(relMonthM[1]);
      const back = /truoc|qua/.test(relMonthM[2]);
      if (n < 1 || n > 36) {
        return { ...base, intent: "query-revenue", warnings: [`${n} tháng không hợp lệ — Robot không trả số kỳ khác thay.`] };
      }
      shiftMonth(back ? -n : n, `${n} tháng ${back ? "trước" : "sau"}`);
    } else if (/\bnua nam\s+(?:truoc|qua)\b/.test(p)) {
      shiftMonth(-6, "Nửa năm trước");
    } else if (/\bnua nam\s+(?:sau|toi|nua)\b/.test(p)) {
      shiftMonth(6, "Nửa năm sau");
    } else if (thangNuaM && !/tháng\s+sáu/i.test(text)) {
      // Tháng trước/sau nữa... đếm số "nữa": mỗi nữa thêm 1 tháng.
      const back = /truoc|qua/.test(thangNuaM[1]);
      const extra = thangNuaM[2].trim().split(/\s+/).length;
      shiftMonth(back ? -(1 + extra) : 1 + extra, `Tháng ${back ? "trước" : "sau"} ${"nữa ".repeat(extra).trim()}`);
    } else if (/\bthang\s+(?:truoc|qua)\s+truoc\b/.test(p)) {
      shiftMonth(-2, "Tháng trước nữa");
    } else if (/\bthang\s+(?:sau|toi)\s+sau\b/.test(p) && !/tháng\s+sáu/i.test(text)) {
      shiftMonth(2, "Tháng sau nữa");
    } else if (/\bthang\s+nay\s+nam\s+(?:ngoai|truoc|sau|toi|nay|kia)\b/.test(p)) {
      period = { year: yearShiftOf(todayYear), month: todayMonth };
      periodLabel = `Tháng này năm ${period.year} (${String(todayMonth).padStart(2, "0")}/${period.year})`;
    } else if (/\bcung\s+(?:ky|thang)\b/.test(p)) {
      // Cùng tháng/kỳ năm ngoái/sau/kia: tháng đang chọn của năm đó,
      // không đọc "tháng năm" thành tháng 5.
      period = { year: yearShiftOf(basePeriod.year), month: basePeriod.month };
      periodLabel = `Cùng tháng (${String(basePeriod.month).padStart(2, "0")}/${period.year})`;
    } else if (/\bthang\s+(dau|cuoi)\s+nam\b/.test(p)) {
      const side = p.match(/\bthang\s+(dau|cuoi)\s+nam\b/)![1];
      const y = yearShiftOf(basePeriod.year);
      period = { year: y, month: side === "dau" ? 1 : 12 };
      periodLabel = `Tháng ${side === "dau" ? "đầu" : "cuối"} năm ${y} (${String(period.month).padStart(2, "0")}/${y})`;
    } else if (/\bthang\s+giua\s+nam\b/.test(p)) {
      return { ...base, intent: "query-revenue", warnings: ["Tháng giữa năm chưa rõ tháng 6 hay 7 — anh ghi tháng rõ (VD tháng 6), Robot không trả số kỳ đang chọn thay."] };
    } else if (relYearM && !monthOnly && !wordMonthM) {
      const n = REL_NUM[relYearM[1]] ?? Number(relYearM[1]);
      const back = /truoc|qua/.test(relYearM[2]);
      if (n < 1 || n > 10) {
        return { ...base, intent: "query-revenue", warnings: [`${n} năm không hợp lệ — Robot không trả số kỳ khác thay.`] };
      }
      period = { year: todayYear + (back ? -n : n), month: "all" };
      periodLabel = `${n} năm ${back ? "trước" : "sau"} (${period.year}, cả năm)`;
    } else if (/\bnam kia\b/.test(p) && !monthOnly && !wordMonthM) {
      period = { year: todayYear - 2, month: "all" };
      periodLabel = `Năm kia (${todayYear - 2}, cả năm)`;
    } else if (yearNuaCount("truoc|ngoai") && !monthOnly && !wordMonthM) {
      period = { year: todayYear - 1 - yearNuaCount("truoc|ngoai"), month: "all" };
      periodLabel = `Năm trước ${"nữa ".repeat(yearNuaCount("truoc|ngoai")).trim()} (${period.year}, cả năm)`;
    } else if (yearNuaCount("sau|toi") && !monthOnly && !wordMonthM) {
      period = { year: todayYear + 1 + yearNuaCount("sau|toi"), month: "all" };
      periodLabel = `Năm sau ${"nữa ".repeat(yearNuaCount("sau|toi")).trim()} (${period.year}, cả năm)`;
    } else if (isThangSau) {
      period = basePeriod.month === 12
        ? { year: basePeriod.year + 1, month: 1 }
        : { year: basePeriod.year, month: basePeriod.month + 1 };
      periodLabel = `Tháng sau (${String(period.month).padStart(2, "0")}/${period.year})`;
    } else if (/\bthang\s+(?:qua|truoc|vua roi|vua qua|lien truoc|ke truoc|roi)\b/.test(p)) {
      period = basePeriod.month === 1
        ? { year: basePeriod.year - 1, month: 12 }
        : { year: basePeriod.year, month: basePeriod.month - 1 };
      periodLabel = `Tháng trước (${String(period.month).padStart(2, "0")}/${period.year})`;
    } else if (/thang nay/.test(p)) {
      period = { year: todayYear, month: todayMonth };
      periodLabel = `Tháng này (${String(todayMonth).padStart(2, "0")}/${todayYear})`;
    } else if (wordMonthM || yearMonthM) {
      const m = wordMonthM ? MONTH_WORDS[wordMonthM[1]] : Number(yearMonthM![2]);
      const y = yearMonthM ? Number(yearMonthM[1])
        : /nam (?:ngoai|truoc) nua\b/.test(p) ? todayYear - 2 : /nam ngoai|nam truoc|nam\s+(?:vua roi|vua qua|roi)\b/.test(p) ? todayYear - 1
        : yearOnly ? Number(yearOnly[1]) : year2 ?? basePeriod.year;
      if (m < 1 || m > 12) {
        return { ...base, intent: "query-revenue", warnings: [`Tháng ${m} không hợp lệ — Robot không trả số kỳ khác thay, anh ghi tháng 1-12.`] };
      }
      period = { year: y, month: m };
      periodLabel = `Tháng ${String(m).padStart(2, "0")}/${y}`;
    } else if (monthYear || bareMonthYear || monthOnly) {
      // "tháng 12 năm ngoái" / "năm ngoái tháng 12" / "tháng 11 năm
      // nay" / "11/2026" / "11-2026" đều đúng kỳ ghi rõ, không trả
      // cả năm ngoái hay kỳ đang chọn (checker V2).
      const m = Number((monthYear ?? bareMonthYear ?? monthOnly)![1]);
      const y = monthYear ? Number(monthYear[2])
        : bareMonthYear ? Number(bareMonthYear[2])
        : /nam (?:ngoai|truoc) nua\b/.test(p) ? todayYear - 2 : /nam ngoai|nam truoc|nam\s+(?:vua roi|vua qua|roi)\b/.test(p) ? todayYear - 1
        : /nam nay/.test(p) ? todayYear
        : yearOnly ? Number(yearOnly[1]) : year2 ?? basePeriod.year;
      if (m < 1 || m > 12) {
        return {
          ...base, intent: "query-revenue",
          warnings: [`Tháng ${m} không hợp lệ — Robot không trả số kỳ khác thay, anh ghi tháng 1-12.`],
        };
      }
      period = { year: y, month: m };
      periodLabel = `Tháng ${String(m).padStart(2, "0")}/${y}`;
    } else if (/\bnam\s+(?:sau|toi|ke tiep|ke(?!\s+truoc)|sap toi|tiep theo|lien sau|ke sau)\b/.test(p)) {
      period = { year: todayYear + 1, month: "all" };
      periodLabel = `Năm sau (${todayYear + 1}, cả năm)`;
    } else if (/nam ngoai|\bnam\s+(?:truoc|qua|vua roi|vua qua|lien truoc|ke truoc|roi)\b/.test(p)) {
      period = { year: todayYear - 1, month: "all" };
      periodLabel = `Năm ngoái (${todayYear - 1}, cả năm)`;
    } else if (/nam nay|ca nam|toan nam|trong nam/.test(p)) {
      period = { year: todayYear, month: "all" };
      periodLabel = `Năm nay (${todayYear}, cả năm)`;
    } else if (yearOnly || year2) {
      const y = yearOnly ? Number(yearOnly[1]) : year2!;
      period = { year: y, month: "all" };
      periodLabel = `Năm ${y} (cả năm)`;
    }
    if (periodLabel.startsWith("Kỳ đang chọn") && !/ky dang chon/.test(p)
      && (/\b(?:thang|nam|hom|ngay|tuan|quy)\b[^.;]{0,24}\b(?:truoc|sau|toi|qua|nua|kia|lien|tiep|ke tiep|sap toi|gan nhat|gan day)\b/.test(p)
        || /\b(?:dot|ky|bua|thoi gian|dao|luc|gan day|moi day|vua roi|vua qua|vua nay|vua xong|vua moi|moi roi|ban nay|sap toi|sap sua|chuan bi toi|sap den|toi day|lau nay|truoc gio|xua nay|hoi gio|nay gio|hom ray|giai doan|mua|hoi (?:nay|som|qua|truoc))\b/.test(p))) {
      return {
        ...base, intent: "query-revenue",
        warnings: ["Kỳ tương đối trong câu lệnh Robot chưa xác định rõ kỳ/chưa tính chắc chắn — anh ghi tháng/năm rõ (VD tháng 11/2026, 2 tháng trước, năm 2025) hoặc xem Đối soát toàn quanh năm, Robot không trả số kỳ đang chọn thay."],
      };
    }
    // FAIL-SAFE kỳ cấu trúc (vòng 18): kỳ chưa nhận diện (cụm thời
    // gian lạ còn sót sau khi bỏ từ truy vấn/danh mục/kỳ rõ) báo rõ
    // chưa xác định kỳ, không trả kỳ đang chọn lặng.
    if (periodLabel.startsWith("Kỳ đang chọn") && !/ky dang chon/.test(p)) {
      const KNOWN_PERIOD_WORDS = new Set(("doanh thu lai loi nhuan bao cao so quy so du quy tien da thu that thuc hien rong tong hop cua hang tiem ban hang dien thoai sua chua phu kien phieu don hang khach cong no may dich vu cuong luc sim pin linh kien op lung thang nam hom ngay tuan quy nay truoc sau toi qua ke tiep lien sau lien truoc sap toi gan nhat gan day vua roi vua qua ca toan trong dau cuoi giua nua va voi cung ca roi them").split(" "));
      const leftover = p.split(" ").filter((t) => t && !KNOWN_PERIOD_WORDS.has(t) && !/^\d+$/.test(t));
      if (leftover.length) {
        return {
          ...base, intent: isReport ? "query-report" : "query-revenue",
          warnings: [`Kỳ trong câu ("${leftover.join(" ")}") chưa xác định rõ kỳ — Robot không trả số kỳ đang chọn thay. Anh ghi kỳ rõ (VD doanh thu tháng này, tháng 11/2026, 3 tháng gần đây, cả năm) hoặc xem Đối soát toàn quanh năm trong app.`],
        };
      }
    }
    const dash = computeDashboardSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, period);
    const formatWarnings = yearMonthM && !wordMonthM
      ? [`Kỳ ghi dạng năm/tháng (${yearMonthM[1]}/${String(Number(yearMonthM[2])).padStart(2, "0")}) — Robot đọc là tháng ${String(Number(yearMonthM[2])).padStart(2, "0")}/${yearMonthM[1]}.`]
      : [];
    const cb = computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, "collect");
    // Chế độ quầy: doanh thu/đã thu/công nợ hiện, lãi ròng ẩn.
    const profitText = showCostOf(ctx) ? `, lãi ròng ${formatVnd(dash.netProfit)}` : "";
    return {
      ...base, intent: isReport ? "query-report" : "query-revenue", ok: true, warnings: formatWarnings,
      answer: `${periodLabel}: doanh thu thực hiện ${formatVnd(dash.realizedRevenue)}, đã thu thật ${formatVnd(dash.cashCollectedNet)}${profitText}, công nợ ${formatVnd(dash.debtTotal)}; Sổ quỹ thu thật thu ${formatVnd(cb.thu)}, chi ${formatVnd(cb.chiCash)}, số dư cuối kỳ ${formatVnd(cb.endBalance)}. Robot chỉ đọc, không ghi quỹ.`,
    };
  }
  if (/tien do phieu|phieu.*(xong|den dau|the nao)|trang thai phieu/.test(p)
    && !/(tao|lap)\s+phieu/.test(p) && !/\bthay\b/.test(p)) {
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
  const explicitCash = !isSalePhonePhrase(pMasked, dataset) && (/\b(ghi thu|ghi chi|gop von|rut von)\b/.test(pMasked) || /^(chi|thu)\b/.test(pMasked)
    || isInventoryCashPhrase(pMasked));
  const businessVerb = /\b(ban|tao phieu|lap phieu|thay|sua)\b/.test(pMasked);
  if (explicitCash || (!/\bnhap\b/.test(pMasked) && !businessVerb && (/\b(thu tien|chi tien|chi phi|chi so quy|dien nuoc|tien dien|tien nuoc|khach tra|nhan tien|thu coc|thu truoc)\b/.test(pMasked)))) {
    if (!isAdmin) return { ...base, intent: "cash-draft", warnings: ["Ghi thu/chi Sổ quỹ chỉ ADMIN — SALES không ghi quỹ tay."] };
    const amount = anyMoney(p);
    const kind = /rut von/.test(p) ? "chi" as const : /gop von/.test(p) ? "thu" as const : cashKindIn(p);
    if (amount == null || amount <= 0) return { ...base, intent: "cash-draft", warnings: ["Thiếu số tiền thu/chi hợp lệ."] };
    const category: CashCategory = isInventoryCashCategory(p) ? "inventory_purchase"
      : /\bvon\b|gop von/.test(p) ? "capital"
      : /dien|nuoc|thue|luong|mat bang|internet|giay|muc in|tem|van phong|in an/.test(p) ? "operating" : "other";
    const method: PaymentMethod | null = /chuyen khoan|ck\b/.test(p) ? "chuyen_khoan" : /tien mat/.test(p) ? "tien_mat" : null;
    return {
      ...base, intent: "cash-draft", ok: true,
      draft: { type: "cash", kind, amount, note: buildRobotCashNote(kind, category, rawText, dataset), category, method },
      warnings: method ? [] : ["Chưa chọn Tiền mặt/Chuyển khoản — anh chọn trong modal Sổ quỹ trước khi lưu."],
      answer: `Preview ${kind === "thu" ? "Thu" : "Chi"} ${formatVnd(amount)} — Chưa ghi sổ, chưa ghi Sổ quỹ / chưa trừ kho; anh xác nhận lưu trong modal Sổ quỹ mới ghi thật.`,
    };
  }


  // Nhập kho — nháp điền form Kho, ADMIN xác nhận lưu mới tăng tồn.
  // "thêm hàng/cường lực + vốn/gốc/giá" là nhập; "thêm vào giỏ" là bán.
  if (/\bnhap\b/.test(pSignal) || (/^them\b/.test(p) && /\b(von|goc|gia ban|gia khach)\b/.test(p) && !/vao gio/.test(p))) {
    if (!isAdmin) return { ...base, intent: "import", warnings: ["Nhập kho chỉ ADMIN — SALES không nhập/sửa kho."] };
    if (/ve sinh|dich vu/.test(p)) return { ...base, intent: "import", warnings: ["Dịch vụ không đưa vào giỏ nhập kho hữu hình."] };
    // Họ phụ kiện/linh kiện thắng model máy: "nhập ốp lưng iPhone 13"
    // là phụ kiện, không phải máy iPhone thiếu IMEI.
    const accessoryFamily = /den pin|tui chong nuoc|but cam ung|dong ho|thuoc do|so tay|kinh lup|op lung|bao da|vi da|de sac|tui xach|tui chong soc|balo|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|tui deo|chan de|\b(?:kep|gay|khay)\b|day deo|moc khoa|mieng dan|tam dan|loa bluetooth|loa mini|the nho|\busb\b|adapter|sac khong day|chuot|day sac|cap sac|tai nghe|cu sac|bo sac|sac du phong|phu kien/.test(p);
    const partFamily = PART_FAMILY_RE.test(p);
    const importWarehouseModel = warehouseModelIn(dataset, text);
    // Tên sạch: bỏ "nhập kho 20" đầu câu, nhãn mã/SL/vốn/giá phía sau.
    const rawName = clean(text
      .replace(/^(nhập kho|nhap kho|nhập thêm|nhap them|nhập|nhap|thêm hàng|them hang|thêm|them)\s+/i, "")
      .replace(/^(điện thoại|dien thoai|linh kiện|linh kien|phụ kiện|phu kien)\s+/i, "")
      .split(/[,;]|\s+lấy về\s+|\s+lay ve\s+|\s+chi ra\s+|\s+mua về\s+|\s+mua ve\s+|\s+bỏ ra\s+|\s+bo ra\s+|\s+nhập về\s+|\s+nhap ve\s+|\s+lấy vào\s+|\s+lay vao\s+|\s+đơn giá\s+|\s+don gia\s+|\s+giá vốn\s+|\s+gia von\s+|\s+chi phí\s+|\s+chi phi\s+|\s+mã\s+|\s+ma\s+|\s+số lượng\s+|\s+so luong\s+|\s+vốn\s+|\s+von\s+|\s+giá\s+|\s+gia\s+|\s+gốc\s+|\s+goc\s+|\s+khách\s+|\s+khach\s+|\s+tiền\s+|\s+tien\s+|\s+imei\s+/i)[0]
      .replace(/^-?\d+(?:[.,]\d+)?\s+/, "")
      .replace(/\s+(?:sl|so luong|số lượng)\s*[:\-]?\s*-?\d+(?:[.,]\d+)?$/i, "")
      .replace(/\s+x\s*-?\d+(?:[.,]\d+)?$/i, ""));
    // Số cuối là số lượng ("dây sạc 5") thì bỏ, là model ("iPhone 13",
    // "thẻ nhớ 64") thì giữ để khớp đúng món đã có.
    const rawNameClean0 = /\s+\d{1,3}$/.test(rawName)
      && !/(iphone|ip|galaxy|samsung|xiaomi|redmi|oppo|vivo|realme|nho|usb)\s+\d{1,3}$/i.test(rawName)
      ? rawName.replace(/\s+\d{1,3}$/, "") : rawName;
    // KHỚP CATALOG THẮNG PHÂN LOẠI ĐIỆN THOẠI (vòng 3): món đã có
    // khớp câu lệnh (cụm tên nguyên văn/tiền tố tên, hoặc khớp đủ
    // token tên qua displayCandidates) thì nhập vào SKU cũ/liệt kê
    // ứng viên bất kể danh từ có trong vocab hay không — loa chuông,
    // dán PPF, cảm ứng, tên lạ tự chế đều vậy. Chỉ khi không khớp
    // món nào mới rơi về phân loại vocab/model cũ. Chặn cướp máy
    // trần: ứng viên phải có token tên phân biệt (không phải hãng/
    // model/số) xuất hiện trong câu ("nhập iPhone 12" không thành
    // cảm ứng iPhone 12), và model ghi trong câu không lệch model món.
    const importSpans = catalogSpansIn(dataset, p)
      .filter((x) => !isPhoneKind(x.product.kind) && !x.product.imei && x.product.kind !== "dich_vu");
    const importSpan = importSpans[0] ?? null;
    const rawNameClean = (/^\d+$/.test(rawNameClean0) ? "" : rawNameClean0)
      || (importSpan ? importSpan.product.name : "");
    const cmdToks = new Set(catalogSpanTokens(p));
    const hasHeadToken = (prod: Product) => catalogSpanTokens(prod.name)
      .some((t) => !CATALOG_SPAN_SUFFIX.has(t) && !/\d/.test(t)
        && !["dien", "thoai", "may", "linh", "kien", "phu", "dich", "vu"].includes(t)
        && cmdToks.has(t));
    const cmdModelKeys = modelVariantKeys(rawNameClean || text);
    const modelOk = (prod: Product) => {
      if (!cmdModelKeys.length) return true;
      const keys = [...modelVariantKeys(prod.model), ...modelVariantKeys(prod.name)];
      return !keys.length || keys.some((k) => cmdModelKeys.includes(k));
    };
    interface ImportCand { product: Product; score: number; exactName: boolean }
    const importCandMap = new Map<string, ImportCand>();
    if (rawNameClean) {
      for (const c of displayCandidates(dataset, rawNameClean)) {
        if (!(c.exactName || c.fullQuery) || isPhoneKind(c.product.kind)
          || c.product.kind === "dich_vu" || !hasHeadToken(c.product) || !modelOk(c.product)) continue;
        importCandMap.set(c.product.id, { product: c.product, score: c.score, exactName: c.exactName });
      }
    }
    for (const span of importSpans) {
      if (!hasHeadToken(span.product) || !modelOk(span.product)) continue;
      // Thuộc tính thừa ngoài cụm tên (bản giới hạn/màu/zin/chất
      // liệu...) là biến thể khác: không khớp món cũ lặng, để
      // displayCandidates quyết theo đủ token thuộc tính.
      const itemToks = catalogSpanTokens(rawNameClean);
      const spanToks = span.text.split(" ");
      let extraToks = itemToks;
      for (let i = 0; i + spanToks.length <= itemToks.length; i++) {
        if (spanToks.every((t, j) => itemToks[i + j] === t)) {
          extraToks = [...itemToks.slice(0, i), ...itemToks.slice(i + spanToks.length)];
          break;
        }
      }
      const EXTRA_OK = new Set(("iphone ip samsung galaxy xiaomi redmi oppo vivo realme huawei honor oneplus nokia tecno infinix asus sony google pixel motorola nothing iqoo poco sharp lg htc zte nubia redmagic lenovo meizu itel vsmart bphone apple pro max plus ultra mini fe lite se fold flip note reno find mate magic spark hot camon narzo zenfone xperia nord ace edge nova pura pova aquos blade gb tb mah wh mm cm inch hz w v a kg g ml l cai chiec vien tam mieng soi bo hop con linh kien phu dien thoai may trong ngoai kho").split(" "));
      const prodToks = new Set(catalogSpanTokens(`${span.product.name} ${span.product.model}`));
      if (extraToks.some((t) => (!EXTRA_OK.has(t) && !/\d/.test(t))
        || (/\d/.test(t) && !prodToks.has(t)))) continue;
      // Cụm tiền tố chỉ tính khi nằm ở vị trí món nhập (đầu câu sau
      // động từ/SL), cụm toàn tên tính mọi vị trí món.
      if (!span.full && span.start > 4) continue;
      const prev = importCandMap.get(span.product.id);
      const score = (span.full ? 200 : 120) + (span.end - span.start) * 10;
      if (!prev || score > prev.score) {
        importCandMap.set(span.product.id, { product: span.product, score, exactName: span.full });
      }
    }
    const importCands = [...importCandMap.values()].sort((a, b) => b.score - a.score);
    const isPhone = !importCands.length && !accessoryFamily && !partFamily
      && !/\bpin\b|cuong luc|\bsim\b/.test(p)
      && (/dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|huawei|honor|oneplus|nokia|tecno|infinix|asus|sony|google|pixel|motorola|nothing|iqoo|poco|sharp|lg|htc|zte|nubia|redmagic|lenovo|meizu|itel|vsmart|bphone/.test(p)
        || Boolean(importWarehouseModel && isPhoneKind(importWarehouseModel.product.kind))
        || imeiIn(text).length === 15);
    const sku = rawSkuIn(text);
    const COST_LABELS = ["tien nhap kho", "tien mua vao", "tien nhap", "tien mua", "tien von", "tien goc", "don gia thanh nhap", "gia thanh nhap", "gia thanh mua vao", "gia thanh", "gia mua vao", "don gia mua", "chi phi mua vao", "chi phi nhap kho", "von mua vao", "von thanh nhap", "gia von mua", "gia nhap kho", "gia mua si", "gia si nhap", "don gia nhap", "gia von nhap", "chi phi nhap", "gia goc nhap", "von nhap", "goc nhap", "lay ve", "chi ra", "mua ve", "bo ra", "nhap ve", "lay vao", "chi tien mua", "tien lay ve", "gia lay ve", "von lay ve", "don gia", "gia von", "von", "gia goc", "goc", "gia nhap", "gia mua", "gia si"];
    const malformedImport = hasMalformedMoney(p, [...COST_LABELS, "gia ban", "gia khach"]);
    const price = malformedImport ? null : moneyIn(p, ["gia ban", "gia khach"]);
    const qty = qtyIn(p, text, dataset);
    // TIỀN LÔ (vòng 3): "tổng vốn/tổng tiền vốn/tổng giá vốn/tổng
    // nhập/cả lô/tất cả/vốn X cả hai-cả lô-tất cả" là TỔNG tiền cả
    // lô, vốn/món = tổng / SL — cấm lặng nhân đôi thành vốn/món.
    // Tổng không chia hết theo SL thì chặn hỏi rõ, không đoán.
    const totalCostLabel = malformedImport ? null : moneyIn(p, [
      "tong tien von", "tong von", "tong gia von", "tong gia goc", "tong tien nhap kho",
      "tong tien nhap", "tong nhap kho", "tong nhap", "tong cong von", "tong tien mua", "tong mua",
      "tong cong", "tong tien", "tong gia", "ca lo von", "von ca lo", "tong",
    ]);
    const totalCostSuffix = (() => {
      if (malformedImport) return null;
      const m = p.match(/\b(?:von|goc|gia von|gia goc)\s*[:\-]?\s*(-?\d[\d.,]*\s*(?:trieu|tr|k|dong|vnd|d)?)\s+(?:ca hai|ca ba|ca bon|ca nam|ca lo|tat ca|ca \d+|cho ca lo|cho tat ca)\b/)
        || p.match(/(-?\d[\d.,]*\s*(?:trieu|tr|k|dong|vnd|d))\s+(?:ca lo|tat ca|cho ca lo|cho tat ca)\b/);
      return m ? parseMoneyToken(m[1].replace(/\s/g, "")) : null;
    })();
    const totalCost = totalCostLabel ?? totalCostSuffix;
    let totalCostBad = false;
    // Giá bán không bao giờ thành vốn fallback: thiếu vốn thì báo thiếu.
    const perUnitCost = malformedImport ? null
      : moneyIn(p, COST_LABELS) ?? (price == null && totalCost == null ? anyMoney(p) : null);
    let cost: number | null;
    if (totalCost != null && totalCost > 0) {
      if (qty > 1 && totalCost % qty !== 0) { cost = null; totalCostBad = true; }
      else {
        cost = qty > 1 ? totalCost / qty : totalCost;
        // Ghi cả vốn/món lẫn tổng mà lệch nhau: chặn hỏi rõ.
        if (perUnitCost != null && qty > 1 && perUnitCost !== cost
          && perUnitCost !== totalCost) { cost = null; totalCostBad = true; }
      }
    } else {
      cost = perUnitCost;
    }
    const imei = imeiIn(text);
    const model = bestModelIn(dataset, text);
    const kind: ProductKind = isPhone
      ? (/iphone/.test(p) ? "may_iphone" : "may_android")
      : partFamily ? "linh_kien"
      : accessoryFamily ? "phu_kien"
      : /\bpin\b/.test(p) ? "pin"
      : /cuong luc/.test(p) ? "cuong_luc"
      : /\bsim\b/.test(p) ? "sim"
      : "linh_kien";
    // Món đã có: khớp SKU, hoặc khớp tên/thuộc tính chính xác khi anh
    // không ghi mã mới — nhập thêm vào món cũ, không tạo trùng SKU.
    // 30/12 đồng nhất Android/Windows: KHÔNG so kind tuyệt đối — dữ
    // liệu thật cũ lưu pin/màn kind "linh_kien", cường lực/SIM kind
    // "phu_kien", cáp kind "linh_kien" trong khi câu lệnh suy kind
    // pin/cuong_luc/sim/phu_kien; so bằng tuyệt đối từng loại món đã
    // có (pin 13 Pro Max Zin bóc máy) rồi tạo SKU trùng + đòi giá
    // bán. Tên/thuộc tính khớp đủ + không phải máy/dịch vụ là cùng
    // một món; draft giữ kind thật của món đã có. Nhiều ứng viên
    // cùng khớp mà không món nào khớp tên chính xác vượt trội thì
    // liệt kê chọn đúng SKU, không tự chọn lặng/tạo SKU mới.
    let existing = findBySku(dataset, sku);
    let ambiguousImport: Product[] = [];
    const resolveImportExisting = (q: string): Product | null => {
      const cands = displayCandidates(dataset, q)
        .filter((c) => (c.exactName || c.fullQuery)
          && !isPhoneKind(c.product.kind) && c.product.kind !== "dich_vu");
      if (!cands.length) return null;
      if (cands.length === 1) return cands[0].product;
      const top = cands[0];
      if (top.exactName && top.score - cands[1].score >= 5) return top.product;
      ambiguousImport = cands.map((c) => c.product);
      return null;
    };
    if (!existing && !sku && importCands.length) {
      // Khớp catalog thắng: một món -> SKU cũ; nhiều ứng viên không
      // món nào khớp toàn tên vượt trội -> liệt kê chọn.
      if (importCands.length === 1) existing = importCands[0].product;
      else if (importCands[0].exactName && importCands[0].score - importCands[1].score >= 5) {
        existing = importCands[0].product;
      } else {
        ambiguousImport = importCands.map((c) => c.product);
      }
    }
    if (!existing && !ambiguousImport.length && !sku && !isPhone && rawNameClean) {
      existing = resolveImportExisting(rawNameClean);
    }
    // FAIL-SAFE nhãn tiền nhập lạ CẤU TRÚC (vòng 19+20): tên còn
    // dính cụm giao dịch chưa nhận diện ("đèn pin X xuất [tiền 90k]",
    // "ốp lưng X thanh toán nhà bán 80k", "chi trả cho xưởng 90k")
    // thì thử bỏ đuôi giao dịch (động từ/nhãn tiền/người nhận + tiền)
    // tối đa 6 từ, khớp catalog thật đúng kind mới nhận món đã có
    // tên sạch — không tạo món trùng tên bẩn, không đa ý oan. Đuôi
    // là thuộc tính món (bản giới hạn/chống sốc/màu/model/số) thì
    // KHÔNG bỏ: món mới biến thể giữ nguyên tên nhập.
    if (!existing && !ambiguousImport.length && !sku && !isPhone && rawNameClean && anyMoney(p) != null) {
      const toks = rawNameClean.split(/\s+/).filter(Boolean);
      const CLAUSE_TOK = new Set("xuat kho thanh toan tra chi gui nop dong chuyen ck mua lay bo nhap von goc gia tien phi het ton mat nha ban cung cap xuong dai ly nguoi ben cho het ca cong no truoc sau ngay mai hom nay mot cai chiec qua vi dien tu quet the ngan hang chua con thieu gop dan sau nay".split(" "));
      for (let drop = 1; drop <= 8 && toks.length - drop >= 1 && !existing && !ambiguousImport.length; drop++) {
        const tail = toks.slice(toks.length - drop).map((t) => plain(t).replace(/[^a-z0-9]/g, ""));
        const tailIsClause = tail.every((t) =>
          CLAUSE_TOK.has(t) || /^(?:\d{4,}|\d+(?:trieu|tr|k|dong|vnd|d))$/.test(t));
        if (!tailIsClause) continue;
        const cand = toks.slice(0, toks.length - drop).join(" ");
        existing = resolveImportExisting(cand);
      }
    }
    let name = existing?.name || rawNameClean
      || (kind === "cuong_luc" && model ? `Cường lực ${model}` : kind === "sim" ? "SIM" : kind === "pin" && model ? `Pin ${model}` : "")
      || (isPhone ? model : "") || model;
    // 30/12: thiếu tên món mà tên còn dính nhãn tiền/SL ("nhập kho
    // vốn 60k" -> tên "vốn 60k", "nhập kho 5 vốn 60k" -> tên "5")
    // là nháp rác ok=true cũ — coi như thiếu tên, hỏi bổ sung.
    if (!existing && (/^\d+$/.test(plain(name)) || /^(von|gia|tien|goc|kho|hang)(\s+\d.*)?$/.test(plain(name)))) name = "";
    // SL 0 mọi cách ghi ("nhập kho 0 củ sạc", "số lượng 0", "x0"):
    // chặn ok=false, draft qty 0, không kẹp lặng thành 1.
    const qtyZero = qty === 0;
    // Lớp chặn thứ hai: tên món bắt đầu bằng SL ước lượng/khoảng/
    // phân số ("vài củ sạc", "4/5 củ sạc", "khoảng 3 củ") là món
    // rác — chặn xác nhận, không để form Kho tạo món tên đó dù mẫu
    // chặn sớm phía trên lọt một cách ghi lạ.
    const nameQtyRac = !existing
      && /^(?:mot it|mot vai|vai ba|dam ba|may|vai|it|khoang|tam|chung|xap xi|gan|suyt|hon|do|tren duoi)\b|^\d+\s*[-/]\s*\d+\b|^\d{1,3}\s+\d{1,3}\s+\w/.test(plain(rawNameClean));
    // Nhãn giao dịch lạ còn dính tên mà không khớp món đã có: chặn
    // xác nhận, không tạo món trùng tên bẩn (qua ví/quẹt thẻ/chưa
    // trả/nợ nhà cung cấp...). Nợ/chưa trả NCC cảnh báo rõ mọi ca.
    const importClauseDirty = !existing
      && /\b(?:thanh toan|qua vi|quet the|chua tra|chua thanh toan|no nha cung cap|con no|tra gop|thanh toan sau)\b/.test(plain(rawNameClean));
    const supplierDebt21 = /\b(?:no|con no|chua tra|chua thanh toan|thieu)\b[^.;]{0,24}\b(?:nha cung cap|ncc|xuong|dai ly|nha ban|nguoi ban)\b|\b(?:chua tra tien|chua thanh toan)\b/.test(p);
    const warnings: string[] = [];
    if (supplierDebt21) warnings.push("Nhập kho còn nợ/chưa trả tiền nhà cung cấp — Robot chỉ điền nháp nhập kho, không ghi công nợ nhà cung cấp vào Sổ quỹ; anh theo dõi khoản nợ này riêng và xác nhận trước khi lưu.");
    if (importClauseDirty) warnings.push("Tên món nhập còn dính nhãn giao dịch chưa nhận diện (thanh toán/qua ví/quẹt thẻ/chưa trả) và không khớp món đã có — Robot chặn xác nhận, anh ghi lại tên món sạch kèm vốn, không tạo món trùng tên bẩn.");
    if (nameQtyRac) warnings.push("Số lượng nhập chưa xác định (mấy/vài/ít/khoảng) — Robot chặn, anh ghi số lượng nguyên rõ ràng, không tạo món tên chứa số lượng ước lượng.");
    if (!sku && !existing) warnings.push("Chưa có mã SKU — Kho tự sinh mã khi lưu, kiểm lại trước khi lưu.");
    if (existing) warnings.push(`Món đã có trong kho (${existing.sku}) — nhập thêm vào món này, không tạo món/SKU trùng.`);
    if (malformedImport) warnings.push("Số tiền vốn/giá bán ghi sai hậu tố (vd 60kxyz) — Robot chặn, anh ghi lại số tiền.");
    if (totalCostBad) warnings.push("Tổng vốn cả lô chưa chia rõ theo số lượng (hoặc lệch vốn/món đã ghi) — Robot chặn, anh ghi rõ vốn/món hoặc tổng vốn chia hết theo SL, không nhân đôi vốn lặng.");
    else if (cost == null || cost <= 0) warnings.push("Thiếu giá vốn — chưa nhập kho.");
    const effectivePrice = price ?? (existing && existing.price > 0 ? existing.price : null);
    if (effectivePrice != null && cost != null && effectivePrice < cost) {
      warnings.push(showCostOf(ctx)
        ? `Giá bán ${price != null ? "" : "hiện có "}${formatVnd(effectivePrice)} thấp hơn giá vốn ${formatVnd(cost)} — bán sẽ lỗ, anh kiểm lại giá bán/vốn.`
        : "Giá bán thấp hơn giá vốn — bán sẽ lỗ, anh kiểm lại.");
    }
    if (qtyZero) warnings.push("Số lượng 0 không hợp lệ — anh ghi số lượng nhập lớn hơn 0.");
    // Thiếu SL/giá bán: hỏi bổ sung đúng trường, vẫn điền nháp form
    // Kho để anh điền nốt (không chặn chung, không tự ghi kho/tiền).
    const hasQtyExplicit = /\b(?:sl|so luong)\b|\bx\d+\b|\b\d+\s*(?:cai|chiec|vien|cuc|bo|hop|may|con|tam|mieng|soi)\b|^(?:nhap|them)(?:\s+(?:kho|hang|them|phu kien|linh kien|dien thoai))?\s+\d{1,4}\b/.test(p);
    if (!isPhone && !qtyZero && !hasQtyExplicit) warnings.push("Chưa ghi số lượng — đang để 1, anh bổ sung SL nếu nhập nhiều hơn.");
    if (!existing && price == null) warnings.push("Chưa ghi giá bán — anh bổ sung giá bán trước khi lưu.");
    if (isPhone && imei.length !== 15) warnings.push("Nhập điện thoại thiếu IMEI 15 số.");
    if (!name) warnings.push("Thiếu tên món/máy nhập kho — anh bổ sung tên món.");
    if (ambiguousImport.length > 1) {
      const list = ambiguousImport.map((x) =>
        `${x.name} (${x.sku}, tồn ${x.qty}, giá bán ${formatVnd(x.price)})`).join("; ");
      return {
        ...base, intent: "import", ok: false, draft: null,
        warnings: [
          `Có ${ambiguousImport.length} ứng viên khớp — anh chọn đúng SKU rồi gõ lại kèm mã/tên đầy đủ, Robot không tự chọn/tạo SKU trùng.`,
          ...(cost != null && ((price != null && price < cost) || ambiguousImport.some((x) => x.price > 0 && x.price < cost))
            ? [showCostOf(ctx)
              ? `Giá bán hiện có thấp hơn giá vốn ${formatVnd(cost)} — bán sẽ lỗ, anh kiểm lại giá bán/vốn.`
              : "Giá bán hiện có thấp hơn giá vốn — bán sẽ lỗ, anh kiểm lại."] : []),
        ],
        answer: `Có ${ambiguousImport.length} ứng viên khớp — anh chọn đúng SKU rồi gõ lại kèm mã/tên đầy đủ: ${list}. Chưa tạo nháp nhập kho, chưa tăng tồn, chưa ghi sổ / chưa trừ kho.`,
      };
    }
    const draftKind = existing?.kind ?? kind;
    const draft: RobotDraft = {
      type: "import", kind: draftKind, name, sku: existing?.sku ?? sku,
      model: existing?.model || model,
      imei, color: clean((text.match(/(?:màu|mau)\s*[:\-]?\s*([^,;]+)/i) || [])[1] || ""),
      brand: existing?.brand ?? "", qty, cost, price, existingProductId: existing?.id ?? null,
    };
    const ok = cost != null && cost > 0 && Boolean(name) && !qtyZero && !malformedImport && !nameQtyRac && !importClauseDirty
      && (!isPhone || imei.length === 15);
    return {
      ...base, intent: "import", ok, draft, warnings,
      // Chế độ quầy: preview không hiện vốn anh tự gõ trên màn quầy.
      answer: !name
        ? "Thiếu tên món/máy nhập kho — anh bổ sung tên món rồi Robot điền nháp. Chưa tăng tồn — chờ xác nhận."
        : `Nháp nhập ${isPhone ? "điện thoại" : draftKind === "cuong_luc" ? "cường lực" : draftKind === "sim" ? "SIM" : draftKind === "phu_kien" ? "phụ kiện" : draftKind === "pin" ? "pin" : "linh kiện"} ${name}${draft.sku ? ` (${draft.sku})` : " (chưa có SKU, Kho tự sinh khi lưu)"}${existing ? `, tồn hiện tại ${existing.qty}` : ""} × ${qty}${showCostOf(ctx) ? `, giá vốn/món ${cost == null ? "chưa ghi" : formatVnd(cost)}${cost != null && qty > 0 ? `, tổng tiền nhập ${formatVnd(cost * qty)}` : ""}` : ""}${price != null ? `, giá bán ${formatVnd(price)}` : existing ? `, giá bán ${formatVnd(existing.price)}` : ""}${existing ? " — nhập thêm vào SKU đã có, không tạo SKU trùng" : ""}. Chưa tăng tồn — chờ xác nhận lưu ở form Kho. Chưa ghi sổ / chưa trừ kho.`,
    };
  }

  // Bán điện thoại — đưa máy thật trong kho vào giỏ, được nợ/hẹn trả.
  // Khớp chính xác biến thể model (13 ≠ 13 Pro ≠ 13 Pro Max, S23 ≠
  // S23 Ultra), IMEI/SKU ưu tiên tuyệt đối, IMEI lệch model hoặc nhiều
  // máy cùng model mơ hồ thì chặn hỏi lại, không lấy máy khác thay.
  // Giỏ trộn máy + phụ kiện nạp cả hai, món phụ kiện không khớp báo rõ
  // không rớt lặng.
  // Segment chính/kèm tách tuyệt đối TRƯỚC khi nhận diện máy:
  // model/IMEI/SKU/dung lượng/SL máy chính chỉ đọc segment chính,
  // model/IMEI trong segment kèm không bao giờ cướp máy chính
  // (checker V3: bán iPhone 15 kèm ốp 15 Pro từng nạp máy 15 Pro).
  const phoneSegments: string[] = [];
  const accessorySegments: string[] = [];
  const markedText = text.replace(KEM_CONNECTOR_RE, ", KEMMARK ");
  for (const rawSeg of splitSegments(markedText)) {
    const afterKem = /^KEMMARK\b/.test(rawSeg.trim());
    // Bổ ngữ kèm sót đầu segment (sẵn/luôn/ngay/liền/chung sau mọi
    // connector tặng/khuyến mãi/cho...) không phải tên món/SL: bỏ
    // để "tặng kèm sẵn 2 ví da" nạp ví ×2 đúng món.
    const seg = rawSeg.replace(/^KEMMARK\s*/i, "")
      .replace(/^(?:sẵn|san|luôn|luon|ngay|liền|lien|chung|cùng|cung|theo)\s+(?=\d|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mot|bon|nam|sau|bay|tam|chin|x\d)/i, "");
    const sp = plain(seg);
    const segCatSpan = catalogNonPhoneSpan(dataset, sp);
    const isPhoneLeadSeg = /^ban\b/.test(sp) && !ACCESSORY_LEAD_RE.test(sp)
      && !(segCatSpan && segCatSpan.start <= 2)
      && Boolean(detectModel(seg) || warehouseModelIn(dataset, seg) || /dien thoai|imei/.test(sp));
    const spNoBattery = sp.replace(/\bpin\s*\d+\s*%/g, " ");
    const isAccessorySeg = afterKem
      || Boolean(segCatSpan && segCatSpan.start <= 2)
      || (!isPhoneLeadSeg
        && new RegExp(`but cam ung|dong ho|thuoc do|so tay|kinh lup|op lung|bao da|vi da|de sac|tui xach|tui chong soc|balo|cuong luc|day sac|cap sac|cu sac|bo sac|tai nghe|sac du phong|sac khong day|\\bsim\\b|ve sinh|ep kinh|loa bluetooth|the nho|\\busb\\b|adapter|chuot|gia do|day deo|moc khoa|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|tui deo|tui|chan de|\\b(?:kep|gay|khay)\\b|\\bpin\\b|phu kien|\\b${PART_NOUN_SRC}\\b`).test(spNoBattery)
        && !/dien thoai/.test(sp));
    if (!isAccessorySeg) { phoneSegments.push(seg); continue; }
    // Segment kèm chỉ là cụm thanh toán/khách/nợ/hẹn (không tên món)
    // thì thuộc phần máy, không phải món kèm ("khỏi thu tiền trước
    // còn nợ hẹn 20/01 cho anh Tuấn 0909..." là cụm nợ/khách).
    const segCustomerTokens = plain(customerIn(text).name).split(" ").filter(Boolean);
    let spClause = sp.replace(/\b(tra|thu|dua|khach|no|hen|truoc|du|het|tien|mat|chuyen|khoan|ck|giam|khuyen|mai|con|cho|anh|chi|em|co|chu|bac|ngay|den|sdt|dong|nao|gi|them|nua|can|phai|khong|chua|mien|khoi|chang|dung|lay|tinh|nhan|doi|nop|gui|thanh|toan|nhat|thiet|bat|buoc|viec|cha|dau|sao|noi|toi|bao|gom|phan|bo|sung|cong|luon|manh|han|tiep|mac|ly|hoi|dai|lam|kich|sap|san|chut|dinh|cuc|soc|cham|ben|tung|noc|banh|phanh|nac|vun|rac|nat|moc|nam|rong|reu|bui)\b/g, "");
    for (const tok of segCustomerTokens) spClause = spClause.replace(new RegExp(`\\b${tok}\\b`, "g"), " ");
    if (afterKem && !/[a-z]/.test(spClause.replace(/\d+(?:[.,]\d+)?\s*(?:trieu|tr|k|dong|vnd)?\b/g, ""))
      && !matchSaleSegment(ctx, seg).product) {
      phoneSegments.push(seg);
      continue;
    }
    accessorySegments.push(seg);
  }
  const phoneIdentityText = phoneSegments.join(", ") || text;
  const phoneIdentityPlain = plain(phoneIdentityText);
  const phoneModel = bestModelIn(dataset, phoneIdentityText);
  const phoneImei = imeiIn(phoneIdentityText);
  const accessoryLead = new RegExp(`^ban\\s+(?:${QTY_LEAD_SRC}\\s+)?${ACCESSORY_LEAD_NOUN}\\b`).test(p)
    || Boolean((() => { const cs = catalogNonPhoneSpan(dataset, p); return cs && cs.start <= 2; })());
  const bareModelToken = /\b[a-z]\d{2,3}\s+(ultra|plus|fe)\b/.test(p) || /\bban\s+(?:dien thoai\s+)?[a-z]\d{2,3}\b/.test(p);
  if (/\bban\b/.test(pSignal) && !accessoryLead
    && (/dien thoai/.test(p) || phoneModel || phoneImei || bareModelToken)) {
    const { name: customerName, phone: customerPhone } = customerIn(text);
    const model = phoneModel;
    const imei = phoneImei;
    const phones = dataset.products.filter((x) => isPhoneKind(x.kind) && x.qty > 0 && x.status !== "da_ban");
    const byImei = imei ? phones.find((x) => x.imei === imei) ?? null : null;
    const skuHit = findBySku(dataset, skuIn(phoneIdentityText, dataset));
    const bySku = skuHit && isPhoneKind(skuHit.kind) && skuHit.qty > 0 && skuHit.status !== "da_ban" ? skuHit : null;
    let candidates: Product[] = [];
    if (model) candidates = phones.filter((x) => productMatchesModel(x, model));
    else {
      const qTokens = new Set(catalogTokens(phoneIdentityText));
      candidates = phones.filter((x) => {
        // Model trần "S23 Ultra"/"A54": token lõi model (có số/hậu tố)
        // phải nằm đủ trong lệnh và lệnh không thừa thuộc tính phân biệt.
        const coreTokens = catalogTokens(x.model).filter((t) => /\d/.test(t) || VARIANT_SUFFIX_TOKENS.includes(t));
        const all = new Set(catalogTokens(`${x.name} ${x.model} ${x.brand}`));
        return coreTokens.length >= 1 && coreTokens.every((t) => qTokens.has(t))
          && [...qTokens].filter((t) => isCatalogDisc(t) && !["tra", "du", "het", "no", "hen", "khach"].includes(t)).every((t) => all.has(t));
      });
    }
    const warnings: string[] = [];
    let product: Product | null = null;
    let blocked = false;
    if (phoneMentionCount(text, dataset) >= 2) {
      blocked = true;
      warnings.push("Câu lệnh có từ 2 điện thoại trở lên (nối và/+/kèm/tặng/biếu/với/cùng) — mỗi máy một IMEI, anh tách từng máy kèm IMEI, Robot chưa nạp lặng thành 1 máy và không thay máy kèm/tặng bằng ốp/cường lực.");
    }
    // Dung lượng ghi rõ phân biệt biến thể cùng model ("iPhone 15
    // 256GB" không mơ hồ với bản 128GB); ghi dung lượng kho không
    // có thì chặn, không nạp bản khác thay.
    const storageM = phoneIdentityPlain.match(/\b(64|128|256|512|1024)\s*gb\b|\b1\s*tb\b/);
    const storageGb = storageM ? (storageM[1] ? Number(storageM[1]) : 1024) : null;
    const productStorage = (x: Product) => {
      const m = plain(`${x.name} ${x.model} ${x.sku}`).match(/\b(64|128|256|512|1024)\s*gb\b|\b(64|128|256|512|1024)\b(?=[^0-9]*$)/);
      return m ? Number(m[1] ?? m[2]) : null;
    };
    if (storageGb != null && !imei && !bySku && candidates.length) {
      const matchedStorage = candidates.filter((x) => productStorage(x) === storageGb);
      if (matchedStorage.length) candidates = matchedStorage;
      else if (candidates.some((x) => productStorage(x) != null)) {
        blocked = true;
        warnings.push(`Kho không có ${model || "máy"} bản ${storageGb}GB còn tồn (chỉ có ${candidates.map((x) => x.name).join("; ")}) — Robot chặn, không nạp dung lượng khác thay.`);
        candidates = [];
      } else {
        warnings.push(`Câu lệnh ghi bản ${storageGb}GB nhưng kho chưa ghi dung lượng cho ${candidates[0].name} — anh kiểm đúng máy/IMEI trong giỏ.`);
      }
    }
    // Màu ghi rõ phân biệt máy cùng model như dung lượng: khớp màu
    // kho thì thu hẹp ứng viên, kho ghi màu khác thì chặn không nạp
    // màu khác thay, kho chưa ghi màu thì cảnh báo rõ (checker V12:
    // màu hồng từng bán lặng máy đen/trắng ok=true 0 cảnh báo).
    const statedColor = statedPhoneColor(
      phoneIdentityPlain.replace(new RegExp(`\\b${DISCOUNT_SRC}\\b\\s*[:\\-]?\\s*(?:-?\\d+(?:[.,]\\d+)?\\s*(?:trieu|tr|k|dong|vnd|d|%)(?![a-z0-9])|-?\\d{1,3}(?:[.,]\\d{3})+(?![a-z0-9])|-?\\d{4,}(?![a-z0-9])|-?\\d{1,3}(?![a-z0-9%]))`, "g"), " "),
      customerName, model);
    if (statedColor && !imei && !bySku && candidates.length) {
      const matchedColor = candidates.filter((x) => colorMatches(statedColor.key, productKnownColor(x)));
      if (matchedColor.length) candidates = matchedColor;
      else if (candidates.some((x) => productKnownColor(x))) {
        blocked = true;
        warnings.push(`Kho không có ${model || "máy"} màu ${statedColor.label} còn tồn (chỉ có ${candidates.map((x) => x.name).join("; ")}) — Robot chặn, không nạp màu khác thay.`);
        candidates = [];
      } else {
        warnings.push(`Câu lệnh ghi màu ${statedColor.label} nhưng kho chưa ghi màu cho ${candidates[0].name} — anh kiểm đúng máy/IMEI trong giỏ trước khi xác nhận.`);
      }
    }
    if (imei && !byImei) {
      blocked = true;
      warnings.push(`IMEI ${imei} không khớp máy nào còn trong kho — Robot chặn, không nạp máy khác thay.`);
    } else if (byImei) {
      product = byImei;
      if (model && !productMatchesModel(byImei, model)) {
        blocked = true;
        warnings.push(`IMEI thuộc ${byImei.name} nhưng câu lệnh ghi model ${model} — lệch IMEI/model, Robot chặn, anh kiểm lại máy.`);
      }
      if (storageGb != null && productStorage(byImei) != null && productStorage(byImei) !== storageGb) {
        blocked = true;
        warnings.push(`IMEI thuộc ${byImei.name} nhưng câu lệnh ghi bản ${storageGb}GB — lệch IMEI/dung lượng, Robot chặn, anh kiểm lại máy.`);
      }
    } else if (bySku) {
      product = bySku;
      if (model && !productMatchesModel(bySku, model)) {
        blocked = true;
        warnings.push(`Mã ${bySku.sku} là ${bySku.name} nhưng câu lệnh ghi model ${model} — lệch mã/model, Robot chặn.`);
      }
    } else if (candidates.length === 1) {
      product = candidates[0];
    } else if (candidates.length > 1) {
      blocked = true;
      warnings.push(`Kho có ${candidates.length} máy khớp ${model || "model này"} (${candidates.map((x) => `${x.name} · IMEI …${x.imei.slice(-4)}`).join("; ")}) — anh ghi rõ IMEI để Robot nạp đúng máy, chưa nạp giỏ.`);
    }
    if (statedColor && product && (byImei || bySku)) {
      const knownColor = productKnownColor(product);
      if (knownColor && !colorMatches(statedColor.key, knownColor)) {
        blocked = true;
        warnings.push(`${byImei ? "IMEI" : `Mã ${product.sku}`} thuộc ${product.name} nhưng câu lệnh ghi màu ${statedColor.label} — lệch màu máy, Robot chặn, anh kiểm lại máy.`);
      } else if (!knownColor) {
        warnings.push(`Câu lệnh ghi màu ${statedColor.label} nhưng kho chưa ghi màu cho ${product.name} — anh kiểm đúng máy/IMEI trong giỏ trước khi xác nhận.`);
      }
    }
    const phoneQtyMatch = phoneIdentityPlain.match(/\bban\s+(\d{1,3})\s+(?:dien thoai|iphone|ip|samsung|galaxy|xiaomi|redmi|oppo|vivo|realme|huawei|honor|oneplus|nokia|tecno|infinix|asus|sony|google|apple|pixel|may)\b/)
      || phoneIdentityPlain.match(/\b(\d{1,3})\s+(?:dien thoai|may)\b/)
      || phoneIdentityPlain.match(new RegExp(`\\bban\\s+(${QTY_WORD_RE})\\s+(?:dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|huawei|google|pixel|may)\\b`));
    const phoneQtyWord = phoneQtyMatch && !/^\d+$/.test(phoneQtyMatch[1]) ? qtyWordValue(phoneQtyMatch[1]) : null;
    const phoneQty = phoneQtyWord ?? (phoneQtyMatch ? Number(phoneQtyMatch[1]) : 1);
    if (phoneQty === 0) {
      blocked = true;
      warnings.push("Số lượng điện thoại 0 không hợp lệ — Robot chặn, anh ghi số lượng lớn hơn 0.");
    }
    if (phoneQty > 1) {
      blocked = true;
      warnings.push(`Câu lệnh bán ${phoneQty} điện thoại — mỗi máy một IMEI, anh tách từng máy kèm IMEI, Robot chưa nạp lặng thành 1 máy.`);
    }
    // Phụ kiện/món kèm theo trong cùng lệnh: nạp cả vào giỏ trộn.
    // MỌI segment sau "kèm" đều phải xử lý: món kèm hết tồn/chưa
    // giá/pin/linh kiện/không khớp báo rõ + chặn, tuyệt đối không
    // nuốt lặng (checker audit 28/12: kèm giá đỡ hết tồn/pin/màn
    // hình từng ok=true items rỗng 0 cảnh báo). Qty kèm đúng số ghi,
    // vượt tồn kẹp + chặn như bán nhanh.
    const mixItems: RobotSaleItem[] = [];
    const mixServices: Array<{ name: string; price: number; cost: number; qty: number }> = [];
    const phoneModelKeys = modelVariantKeys(model || product?.model || product?.name || "");
    for (const seg of accessorySegments.flatMap((x) => splitSaleSegments(ctx, x))) {
      const sp = plain(seg);
      if (isPhoneMentionSegment(seg, dataset)) {
        blocked = true;
        if (!warnings.some((w) => /2 điện thoại/.test(w))) {
          warnings.push(`Món kèm "${clean(seg)}" là điện thoại thứ hai — anh tách từng máy kèm IMEI, Robot không thay bằng ốp/cường lực.`);
        }
        continue;
      }
      let segMatch = matchSaleSegment(ctx, seg);
      // Món kèm trần không ghi model ("kèm ốp/cường lực") đi theo máy
      // chính: khớp lại segment + model máy chính để nạp đúng biến
      // thể (máy Fable X7 kèm ốp -> ốp Fable X7, không ốp Fable ngắn
      // lệch model). Segment ghi rõ model khác thì giữ nguyên để cảnh
      // báo lệch như cũ.
      const mainModelForKem = model || product?.model || "";
      if (mainModelForKem && !bestModelIn(dataset, seg)) {
        const augmented = matchSaleSegment(ctx, `${seg} ${mainModelForKem}`);
        // Chỉ nhận augmented CÙNG danh từ đầu segment: kèm bao da
        // không được thành ốp cùng model máy chính (checker V14).
        const segHead = headCanonical(sp);
        const augHead = augmented.product ? headCanonical(plain(augmented.product.name)) : "";
        if (augmented.product && productMatchesModel(augmented.product, mainModelForKem)
          && (!segHead || augHead === segHead)) {
          segMatch = augmented;
        }
      }
      const segQty = qtyIn(sp, seg, dataset);
      if (segQty === 0) {
        blocked = true;
        warnings.push(`Món kèm "${clean(seg)}": số lượng 0 không hợp lệ — Robot chặn, anh ghi số lượng lớn hơn 0.`);
        continue;
      }
      if (explicitQtyMismatch(sp, segQty, dataset)) {
        blocked = true;
        warnings.push(`Món kèm "${clean(seg)}": số lượng ghi rõ chưa đọc chắc chắn — Robot chặn xác nhận, anh ghi lại số lượng/món rõ ràng, không nạp qty=1 lặng.`);
        continue;
      }
      if (segMatch.product) {
        const prod = segMatch.product;
        // Món kèm có model (ốp/cường lực/bao da/linh kiện theo máy)
        // lệch model máy chính thì chặn + không nạp món lệch, mọi
        // cặp chính-kèm cả hai chiều (15 kèm ốp 15 Pro và ngược lại).
        const prodModelKeys = modelVariantKeys(prod.model || prod.name);
        const segModel = bestModelIn(dataset, seg);
        const kemKeys = prodModelKeys.length ? prodModelKeys : (segModel ? modelVariantKeys(segModel) : []);
        const kemModelText = prod.model || segModel;
        const mainModelText = model || product?.model || "";
        const keyMismatch = phoneModelKeys.length && kemKeys.length
          && !kemKeys.some((k) => phoneModelKeys.includes(k));
        // Lệch biến thể hậu tố chữ (ốp Jelly Star kèm máy Jelly và
        // ngược lại) cũng là lệch model: exact-token productMatchesModel
        // quyết định, quan hệ chứa nhau (includes) không còn che lệch.
        const kemNorm = normalizeVariantText(kemModelText || "");
        const mainNorm = normalizeVariantText(mainModelText || "");
        const variantRelation = kemNorm && mainNorm
          && (mainNorm === kemNorm || mainNorm.startsWith(`${kemNorm} `) || kemNorm.startsWith(`${mainNorm} `));
        const textMismatch = !keyMismatch && kemModelText && mainModelText
          && kemNorm !== mainNorm
          && ((variantRelation && !productMatchesModel(prod, mainModelText))
            || (!mainNorm.includes(kemNorm) && !kemNorm.includes(mainNorm)));
        if (keyMismatch || textMismatch) {
          warnings.push(`${prod.name}: lệch model với máy chính ${model || product?.name || ""} — anh kiểm lại món kèm đúng model trước khi xác nhận giỏ.`);
        }
        const exist = mixItems.find((x) => x.productId === prod.id);
        const already = exist?.qty ?? 0;
        const stockLimit = isTempSaleKind(prod.kind) ? 99 : prod.qty;
        let qty = segQty;
        if (already + qty > stockLimit) {
          blocked = true;
          warnings.push(`${prod.name}: kèm ${already + qty} vượt tồn ${stockLimit} — Robot kẹp còn ${stockLimit} và chặn xác nhận, anh kiểm lại số lượng.`);
          qty = Math.max(0, stockLimit - already);
        }
        if (qty > 0) {
          if (exist) exist.qty += qty;
          else mixItems.push({ productId: prod.id, sku: prod.sku, name: prod.name, kind: prod.kind, qty, price: prod.price });
        }
        continue;
      }
      const serviceRule = SALE_RULES.find((r) => r.serviceName && r.re.test(sp));
      const svcPrice = statedPriceIn(sp).price ?? anyMoney(stripPayLaterMoney(sp));
      if (!segMatch.blocked && serviceRule?.serviceName && svcPrice != null && svcPrice > 0) {
        mixServices.push({ name: serviceRule.serviceName, price: svcPrice, cost: ctx.isAdmin ? (moneyIn(sp, ["goc", "von"]) ?? 0) : 0, qty: segQty });
        continue;
      }
      blocked = true;
      warnings.push(segMatch.blocked || `Không tìm thấy món kèm "${clean(seg)}" trong kho thật — Robot chặn xác nhận, không nạp giỏ món này, anh kiểm lại để không mất món.`);
    }
    const phoneText = phoneSegments.join(", ") || text;
    const stated = statedPriceIn(plain(phoneText));
    const missingPaidAmount = hasPaidBeforeWithoutAmount(p);
    const malformedSale = stated.malformed
      || hasMalformedMoney(p, ["tra truoc", "da thu", "coc"]) || hasMalformedDiscount(p)
      || hasMalformedPaidMoney(p);
    const ghiGia = malformedSale ? null : stated.price;
    const total = ghiGia ?? product?.price ?? null;
    const effectiveTotal = product?.price ?? total ?? 0;
    const phoneDiscTotal = discountTotalIn(p, effectiveTotal);
    if (phoneDiscTotal.pctTotal > 100) { warnings.push(`Giảm ${phoneDiscTotal.pctTotal}% vượt 100% — Robot chặn.`); blocked = true; }
    let discount = phoneDiscTotal.discount;
    if (discount < 0) { warnings.push("Giảm giá âm không hợp lệ — Robot chặn."); discount = 0; blocked = true; }
    if (discount > effectiveTotal && effectiveTotal > 0) {
      warnings.push(`Giảm ${formatVnd(discount)} vượt tổng ${formatVnd(effectiveTotal)} — Robot chặn, anh kiểm lại.`);
      discount = effectiveTotal;
      blocked = true;
    }
    if (discountPhraseUnapplied(p)) {
      blocked = true;
      warnings.push("Cụm giảm giá trong câu chưa đọc chắc chắn số giảm — Robot chặn xác nhận, anh ghi lại rõ \"giảm <số tiền>\", không thu đủ nguyên giá lặng.");
    }
    const due = Math.max(0, effectiveTotal - discount);
    const leftoverPhone = leftoverSaleMoney(p, due);
    if (leftoverPhone != null) {
      blocked = true;
      warnings.push(`Khoản tiền ${formatVnd(leftoverPhone)} sau trả đủ/thêm tiền chưa rõ ý (tiền sót) — Robot chặn xác nhận, anh ghi lại rõ giá/giảm/số đã thu, không thu đủ lặng bỏ khoản này.`);
    }
    const explicitPaid = malformedSale ? null : paidMoneyIn(p);
    const fullPay = isFullPayPhrase(p);
    const statedDebt = malformedSale ? null : moneyIn(p, ["con no", "khach no"]);
    const payConflict = fullPay && explicitPaid == null && statedDebt != null && statedDebt > 0;
    const paid = explicitPaid ?? (payConflict ? Math.max(0, due - statedDebt) : fullPay ? due : 0);
    if (!product && !blocked) warnings.push("Không tìm thấy máy khớp còn trong kho — Robot không tự tạo máy/nạp giỏ.");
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
    const mixTotal = mixItems.reduce((sum, x) => sum + x.price * x.qty, 0)
      + mixServices.reduce((sum, x) => sum + x.price * x.qty, 0);
    if (mixTotal > 0) warnings.push(`Giỏ trộn thêm phụ kiện/dịch vụ ${formatVnd(mixTotal)} thu đủ 100% tại giỏ (nợ chỉ tính phần điện thoại).`);
    const ok = Boolean(product) && !blocked && !malformedSale && !missingPaidAmount && !payConflict
      && total != null && total > 0 && paid >= 0 && paid <= effectiveTotal && !(debt > 0 && !hasRealCustomer);
    return {
      ...base, intent: "sale-phone", ok, warnings,
      draft: {
        type: "sale-phone", productId: product?.id ?? null, sku: product?.sku ?? "", name: product?.name ?? model, model,
        imei: product?.imei ?? imei, customerName, customerPhone,
        total: product?.price ?? total ?? 0, paid, debt, dueDate: dueDateIn(text), discount,
        items: mixItems, serviceLines: mixServices,
      },
      answer: `Nháp bán ${product?.name ?? model ?? "điện thoại"}${product?.sku ? ` (${product.sku})` : ""} ${formatVnd(effectiveTotal)}${discount > 0 ? `, giảm ${formatVnd(discount)}, còn thu ${formatVnd(due)}` : ""}${mixTotal > 0 ? ` + phụ kiện/dịch vụ ${formatVnd(mixTotal)} thu đủ` : ""}, ${debt === 0 && paid > 0 ? `đã thu thật ${formatVnd(paid)}` : `trả trước/đã thu thật ${formatVnd(paid)}`}, còn phải thu (còn nợ) ${formatVnd(debt)}${dueDateIn(text) ? `, hẹn trả ${dueDateIn(text)} (ngày hẹn không phải ngày thu)` : ""}. Chưa ghi sổ / chưa trừ kho — thanh toán/ghi nợ xác nhận tại giỏ mới ghi quỹ, phần còn nợ chưa trả không ghi Sổ quỹ.`,
    };
  }

  // Bán phụ kiện/cường lực/SIM/dịch vụ — nhiều món 1 lệnh vào giỏ, thu đủ.
  // Khớp đúng thuộc tính catalog thật (mọi họ phụ kiện), hết tồn báo
  // hết không thay món, pin/linh kiện/máy không vào giỏ bán nhanh,
  // qty vượt tồn/giảm vượt-âm chặn, hẹn trả/nợ cảnh báo thu đủ.
  if (/\bban\b/.test(pSignal) || /them vao gio|vao gio/.test(p)
    || (/cuong luc|day sac|cap sac|day cap|bo sac|cu sac|tai nghe|sac du phong|op lung|ve sinh may/.test(p) && /\b(cho|them|lay|dua)\b/.test(p))) {
    const { name: customerName, phone: customerPhone } = customerIn(text);
    let discount = 0;
    const segments = splitSaleSegments(ctx, text);
    const items: RobotSaleItem[] = [];
    const serviceLines: Array<{ name: string; price: number; cost: number; qty: number }> = [];
    const warnings: string[] = [];
    let blocked = false;
    const statedWhole = statedPriceIn(p);
    let malformedAccessory = hasMalformedPaidMoney(p) || hasPaidBeforeWithoutAmount(p) || statedWhole.malformed
      || hasMalformedMoney(p, ["tra truoc", "da thu", "coc"]) || hasMalformedDiscount(p);
    const priceWarnings: Array<{ price: number; lineTotal: number; text: string }> = [];
    const saleWords = /but cam ung|dong ho|thuoc do|so tay|kinh lup|cuong luc|day sac|cap sac|day cap|cap|sac|tai nghe|sim|ve sinh|ep kinh|op lung|bao da|vi da|de sac|tui xach|tui chong soc|tui|balo|day deo|gia do|moc khoa|khay dung|gio dung|ke dung|thung dung|tui dung|tay cam|gia treo|moc treo|vong deo|bao tay|gang tay|mu bao hiem|binh giu nhiet|ly giu nhiet|hop dung|bao dung|tui deo|chan de|\b(?:kep|gay|khay)\b|loa|the nho|usb|adapter|chuot|pin|man hinh|phu kien|dich vu|phan mem|ban phim|ban chai|tivi|quat|camera|mic|o cung|ssd|ram|den|may in/;
    for (const seg of segments) {
      const sp = plain(seg);
      // Mọi họ catalog thật ngoài danh từ cố định (bàn phím/ổ cứng/
      // RAM/đèn...) vẫn vào giỏ nếu khớp đúng món kho. Segment có
      // nội dung món mà không khớp (kể cả máy/pin bị chặn đường giỏ)
      // báo rõ + chặn, không lặng bỏ qua/thay món khác.
      if (!saleWords.test(sp) && !skuIn(seg, dataset) && !matchSaleSegment(ctx, seg).product
        && !matchSaleSegment(ctx, seg).blocked && isClauseSegment(sp)) continue;
      const segMatch = matchSaleSegment(ctx, seg);
      const product = segMatch.product;
      const statedSeg = statedPriceIn(sp);
      if (statedSeg.malformed) malformedAccessory = true;
      if (qtyIn(sp, seg, dataset) === 0) {
        warnings.push(`Món "${clean(seg)}": số lượng 0 không hợp lệ — Robot chặn, anh ghi số lượng lớn hơn 0.`);
        blocked = true;
        continue;
      }
      if (explicitQtyMismatch(sp, qtyIn(sp, seg, dataset), dataset)) {
        warnings.push(`Món "${clean(seg)}": số lượng ghi rõ chưa đọc chắc chắn — Robot chặn xác nhận, anh ghi lại số lượng/món rõ ràng, không nạp qty=1 lặng.`);
        blocked = true;
        continue;
      }
      if (product) {
        // Dịch vụ catalog nhưng anh ghi giá khác: dòng dịch vụ giá ghi.
        if (product.kind === "dich_vu" && statedSeg.price != null && statedSeg.price !== product.price) {
          serviceLines.push({ name: product.name, price: statedSeg.price, cost: ctx.isAdmin ? product.cost : 0, qty: qtyIn(sp, seg, dataset) });
          continue;
        }
        if (statedSeg.price != null && statedSeg.price !== product.price) {
          priceWarnings.push({
            price: statedSeg.price, lineTotal: product.price * qtyIn(sp, seg, dataset),
            text: `${product.name}: giá ghi ${formatVnd(statedSeg.price)} khác giá kho ${formatVnd(product.price)} — giỏ dùng giá kho, anh sửa giá trong giỏ nếu chốt khác.`,
          });
        }
        let qty = qtyIn(sp, seg, dataset);
        const stockLimit = isTempSaleKind(product.kind) ? 99 : product.qty;
        const existing = items.find((x) => x.productId === product.id);
        const already = existing?.qty ?? 0;
        if (already + qty > stockLimit) {
          warnings.push(`${product.name}: bán ${already + qty} vượt tồn ${stockLimit} — Robot kẹp còn ${stockLimit} và chặn xác nhận, anh kiểm lại số lượng.`);
          qty = Math.max(0, stockLimit - already);
          blocked = true;
        }
        if (qty > 0) {
          if (existing) existing.qty += qty;
          else items.push({ productId: product.id, sku: product.sku, name: product.name, kind: product.kind, qty, price: product.price });
        }
        continue;
      }
      if (segMatch.blocked) {
        warnings.push(segMatch.blocked);
        blocked = true;
        continue;
      }
      const serviceRule = SALE_RULES.find((r) => r.serviceName && r.re.test(sp));
      const svcPrice = statedSeg.price ?? anyMoney(stripPayLaterMoney(sp));
      if (serviceRule?.serviceName && svcPrice != null && svcPrice > 0) {
        serviceLines.push({ name: serviceRule.serviceName, price: svcPrice, cost: ctx.isAdmin ? (moneyIn(sp, ["goc", "von"]) ?? 0) : 0, qty: qtyIn(sp, seg, dataset) });
        continue;
      }
      warnings.push(`Chưa khớp mã kho: không tìm thấy món khớp "${clean(seg)}" trong kho thật — Robot không tự tạo hàng, không tự nạp giỏ món này; anh chọn mặt hàng trong kho hoặc ghi rõ ngoài kho (phiếu sửa chữa).`);
      blocked = true;
    }
    if (!items.length && !serviceLines.length) {
      return { ...base, intent: "sale-accessory", warnings: warnings.length ? warnings : ["Chưa khớp mã kho: không tìm thấy phụ kiện/dịch vụ khớp — Robot không tự tạo hàng, không tự nạp giỏ."] };
    }
    const subtotal = items.reduce((sum, x) => sum + x.price * x.qty, 0) + serviceLines.reduce((sum, x) => sum + x.price * x.qty, 0);
    const accessoryDiscTotal = discountTotalIn(p, subtotal);
    if (accessoryDiscTotal.pctTotal > 100) {
      warnings.push(`Giảm ${accessoryDiscTotal.pctTotal}% vượt 100% — Robot chặn xác nhận, anh kiểm lại số giảm.`);
      blocked = true;
    }
    discount = accessoryDiscTotal.discount;
    for (const pw of priceWarnings) {
      if (pw.price !== pw.lineTotal && pw.price !== subtotal) warnings.push(pw.text);
    }
    if (items.length === 1 && !serviceLines.length && !priceWarnings.length
      && statedWhole.price != null && statedWhole.price !== items[0].price
      && statedWhole.price !== subtotal) {
      warnings.push(`${items[0].name}: giá ghi ${formatVnd(statedWhole.price)} khác giá kho ${formatVnd(items[0].price)} — giỏ dùng giá kho, anh sửa giá trong giỏ nếu chốt khác.`);
    }
    if (discount < 0) {
      warnings.push("Giảm giá âm không hợp lệ — Robot chặn.");
      discount = 0;
      blocked = true;
    }
    if (discount > subtotal) {
      warnings.push(`Giảm ${formatVnd(discount)} vượt tổng giỏ ${formatVnd(subtotal)} — Robot chặn, anh kiểm lại.`);
      discount = subtotal;
      blocked = true;
    }
    // Tổng nháp giỏ là số thu sau giảm (điều kiện GO checker V8):
    // preview/draft.total khớp tiền thu thật, giỏ áp discount riêng
    // trên món gốc nên không nhân đôi giảm.
    const total = Math.max(0, subtotal - discount);
    const pNoFull = p.replace(/khong\s+(con\s+)?no/g, " ").replace(/khong\s+(?:dat\s+)?coc/g, " ")
      .replace(/khong\s+(?:dat truoc|giu truoc|chot truoc|giu hang|giu cho)/g, " ");
    // Phụ kiện hẹn trả/trả sau/cọc mọi phrasing chặn xác nhận như
    // ghi nợ (checker V15+V18: hẹn trả sau/cọc trước từng nháp
    // ok=true thu đủ, tiền cọc còn đọc thành giá món SIM — luật
    // live phụ kiện/cường lực/SIM/dịch vụ thu đủ 100%, không nợ/
    // hẹn trả/cọc dưới bất kỳ dạng nào). Hẹn lấy hàng (đã thu đủ)
    // chỉ cảnh báo, không chặn.
    const accessoryDebtHen = /\bno\b|con no|khach no|dat coc|coc truoc|tien coc|\bcoc\b|ung truoc|tam ung|dat tien truoc|dat truoc|giu truoc|chot truoc|giu hang|giu cho|tien giu cho|tra (?:sau|dan|gop|cham|tu tu|nhieu lan|nhieu dot|theo dot|theo thang|theo tuan)|thanh toan (?:dan|sau|nhieu|theo)|gop (?:dan|tien|thang|dot)?\b|chia (?:nho|dot)|hen (?:tra|ngay tra|ngay|tien)|de (?:no|so)|ghi (?:no|so)|treo (?:no|so)|cho (?:no|thieu)|mua chiu|ban chiu|khat|xin (?:no|tra sau|khat)|(?:mai|ngay mai|tuan sau|thang sau|hom sau) (?:tra|thanh toan|ck|chuyen khoan)\b/.test(pNoFull);
    if (accessoryDebtHen || /hen lay/.test(pNoFull)) {
      warnings.push("Phụ kiện/cường lực/SIM/dịch vụ thu đủ 100%, không ghi nợ/không hẹn trả — Robot chặn xác nhận, anh thu đủ tại giỏ hoặc tách lệnh điện thoại/phiếu nếu khách nợ máy/phiếu.");
      if (accessoryDebtHen) blocked = true;
    }
    if (discountPhraseUnapplied(p)) {
      blocked = true;
      warnings.push("Cụm giảm giá trong câu chưa đọc chắc chắn số giảm — Robot chặn xác nhận, anh ghi lại rõ \"giảm <số tiền>\", không thu đủ nguyên giá lặng.");
    }
    const leftoverAcc = leftoverSaleMoney(p, total);
    if (leftoverAcc != null) {
      blocked = true;
      warnings.push(`Khoản tiền ${formatVnd(leftoverAcc)} sau trả đủ/thêm tiền chưa rõ ý (tiền sót) — Robot chặn xác nhận, anh ghi lại rõ giá/giảm/số đã thu, không thu đủ lặng bỏ khoản này.`);
    }
    if (malformedAccessory) warnings.push("Số tiền giá/thu ghi sai hậu tố hoặc thiếu số tiền đưa trước (vd 100kxyz) — Robot chặn, anh ghi lại số tiền.");
    const explicitPaidAcc = malformedAccessory ? null : paidMoneyIn(p);
    const dueAcc = total;
    const paidShort = explicitPaidAcc != null && explicitPaidAcc < dueAcc;
    if (paidShort) warnings.push(`Phụ kiện/cường lực/SIM/dịch vụ thu đủ 100%: khách đã đưa ${formatVnd(explicitPaidAcc)}, còn thiếu ${formatVnd(dueAcc - explicitPaidAcc)} — không ghi nợ.`);
    if (explicitPaidAcc != null && explicitPaidAcc > dueAcc) {
      warnings.push(`Khách đưa ${formatVnd(explicitPaidAcc)}, thừa ${formatVnd(explicitPaidAcc - dueAcc)} — anh trả lại tiền thừa khi thanh toán tại giỏ.`);
    }
    const ok = !malformedAccessory && !paidShort && !blocked;
    return {
      ...base, intent: "sale-accessory", ok, warnings,
      draft: { type: "sale-accessory", items, serviceLines, total, customerName, customerPhone, discount },
      answer: `${[...items.map((x) => `${x.name} (${x.sku}) × ${x.qty}`), ...serviceLines.map((x) => `${x.name} × ${x.qty}`)].join(" + ")} = ${formatVnd(subtotal)}${discount > 0 ? `, giảm ${formatVnd(discount)}, còn thu ${formatVnd(total)}` : ""}, thu đủ 100%, không công nợ. Chưa ghi sổ / chưa trừ kho — xác nhận thanh toán tại giỏ mới ghi đơn/doanh thu/trừ kho.`,
    };
  }

  // Phiếu sửa chữa
  if (/\b(tao|lap)\s+phieu\b/.test(p) || /^tiep nhan\b/.test(p) || /\b(thay|sua|ep|ve sinh|kiem tra)\b/.test(p)) {
    const { draft, total, remaining, warnings } = parseTicketDraft(text, ctx);
    const pending = draft.parts.filter((x) => x.where === "chờ khớp mã kho");
    const missingPrice = draft.parts.some((x) => x.sale == null || x.sale <= 0);
    const canFill = Boolean(draft.model) && Boolean(draft.fault) && !missingPrice
      && !warnings.some((w) => /hậu tố|Thiếu số tiền trả trước|tối đa 1 pin|vượt tồn|cần \d+ nhưng kho còn|chưa có giá bán|Hết hàng|Trả trước âm|Giảm giá âm|vượt tổng dự kiến|vượt 100%|số lượng (?:linh kiện )?0|Cụm giảm giá|chưa biểu diễn được/i.test(w))
      && !(draft.paidBefore > total && total > 0);
    const existingCustomer = draft.customerPhone
      ? dataset.tickets.find((t) => t.customerPhone === draft.customerPhone)
      : undefined;
    if (existingCustomer) warnings.push(`SĐT đã có phiếu của ${existingCustomer.customerName} — Robot không tạo trùng khách, anh kiểm tên.`);
    return {
      ...base, intent: "ticket", ok: canFill, warnings,
      draft: { type: "ticket", ticket: draft, total, remaining },
      answer: ticketPreviewAnswer(draft, total, remaining, ctx,
        pending.length ? " · Chưa khớp mã kho" : ""),
    };
  }

  // Tên món trần ngắn -> hỏi giá (mọi loại catalog, vốn gate showCost).
  // Model trần không danh từ món là hỏi điện thoại, không trả pin thay.
  if (rawText.split(/\s+/).length <= 9 && !/\b(ban|thu|chi)\b/.test(pSignal) && !/\b(thay|nhap|sua)\b/.test(p)) {
    const bareModel = (detectModel(text) || warehouseModelIn(dataset, text)?.model) && !skuIn(text, dataset)
      && !catalogNonPhoneSpan(dataset, p)
      && !/\b(pin|man hinh|loa|camera|chan sac|kinh|vo may|mic|ron|rung|cuong luc|op lung|bao da|day sac|cap sac|cu sac|bo sac|tai nghe|sac du phong|sac khong day|sim|ve sinh|ep kinh|the nho|usb|adapter|chuot|gia do|linh kien|phu kien|dich vu)\b/.test(p);
    const hit = matchCatalogProduct(dataset, text,
      bareModel ? ["may_iphone", "may_android"] : undefined);
    if (hit && (hit.exactName || hit.fullQuery)) {
      const product = hit.product;
      return {
        ...base, intent: "query-price", ok: true,
        answer: `${product.name} (${product.sku}): ${product.price > 0 ? `giá khách ${formatVnd(product.price)}` : "chưa có giá bán"}${showCostOf(ctx) ? `, giá gốc ${formatVnd(product.cost)}` : ""}${isTempSaleKind(product.kind) ? ", không quản tồn" : product.status === "da_ban" ? `, đã bán, còn ${Math.max(0, product.qty)}` : `, còn ${product.qty}`}.`,
      };
    }
  }
  return { ...base, warnings: ["Robot chưa nhận diện nghiệp vụ chắc chắn — không tự tạo phiếu/đơn/giao dịch. Gõ \"trợ giúp\" để xem lệnh Robot nhận."] };
}

/** Họ giảm giá mọi cách ghi: DISCOUNT_SRC một mẫu ở đầu file
 * (giảm/bớt/hạ/chiết khấu/sale/off + bổ ngữ bất kỳ + tiền/%) —
 * áp đúng khoản giảm ở giỏ/máy/phiếu, không bỏ giảm ok=true và
 * không đọc số giảm thành giá ghi (checker V10+V11+V13). */

/** Tiền sót sau trả đủ/thêm tiền (vòng 19): "trả đủ thêm 500k",
 * "trả đủ 300k" (khác tổng phải thu) là khoản tiền chưa rõ ý —
 * chặn hỏi rõ, không đọc thành giá ghi rồi thu đủ lặng. Giảm thêm
 * 500k là giảm giá thật, trả đủ đúng tổng giữ nguyên. */
function leftoverSaleMoney(p: string, due: number): number | null {
  const parseAmt = (raw: string) => {
    let v = parseMoneyToken(raw.replace(/\s/g, ""));
    if (v != null && /^\d{3}$/.test(raw.trim())) v *= 1000;
    return v;
  };
  for (const m of p.matchAll(/\b(?:them|nua)\s+(-?\d[\d.,]*\s*(?:trieu|tr|k|dong|vnd)?)(?![a-z0-9%])/g)) {
    if (/^\s*(?:%|phan tram\b)/.test(p.slice(m.index + m[0].length))) continue;
    const prevToks = p.slice(0, m.index).trimEnd().split(/\s+/);
    const prev = prevToks[prevToks.length - 1] || "";
    const prev2 = prevToks[prevToks.length - 2] || "";
    if (/^(?:giam|bot|ha|khuyen|uu|sale|off)$/.test(prev)) continue;
    if (prev === "them" && /^(?:giam|bot|ha|khuyen|uu|sale|off)$/.test(prev2)) continue;
    const v = parseAmt(m[1]);
    if (v != null && v > 0 && v !== discountMoneyIn(p)) return v;
  }
  const fullM = p.match(/\b(?:tra|thu|thanh toan)\s+(?:du|het)\s+(-?\d[\d.,]*\s*(?:trieu|tr|k|dong|vnd)?)(?![a-z0-9])/);
  if (fullM) {
    const v = parseAmt(fullM[1]);
    if (v != null && v > 0 && due > 0 && v !== due) return v;
  }
  return null;
}
/** MỘT nguồn cụm giảm (vòng 21): mọi cụm giảm trong câu — tiền,
 * %, phần trăm chữ, thập phân chữ, phân số số/chữ, nửa/một nửa,
 * thập phân giá "0,5 giá/0.5 giá/không phẩy năm giá" — đọc thành
 * từng khoản rồi CỘNG đúng tổng trên cùng gốc giá (giảm đôi
 * 10%+200k, 200k+300k, 10%+20% không bỏ giảm hai lặng). Bổ ngữ
 * giữa động từ giảm và số (thêm/sâu/cho khách vui/chút đỉnh...)
 * bỏ qua tối đa 6 token; danh từ món/giá cuối "giảm còn X"/
 * "sale ốp 90k" không thành khoản giảm; ước lượng vài/ít/nhiều
 * trước phân số/nửa là mơ hồ, không áp (cổng chưa áp chặn). */
interface DiscountClause { index: number; money: number | null; pct: number | null }
function parseDiscountRest(rest0: string): { money: number | null; pct: number | null } | null {
  let rest = rest0.replace(/^\s*[:\-]?\s*/, "");
  const skipped: string[] = [];
  for (let step = 0; step < 7; step++) {
    if (/^(?:con|xuong|thanh|ra|den)\b/.test(rest)) return null;
    if (/^ve\b/.test(rest) && skipped[skipped.length - 1] !== "vui") return null;
    const pctNum = rest.match(/^(-?\d+(?:[.,]\d+)?)\s*(?:%|phan tram\b)/);
    if (pctNum) return { money: null, pct: parseFloat(pctNum[1].replace(",", ".")) };
    const decGia = rest.match(/^(-?\d+[.,]\d+)\s*(?:gia|tien)\b/);
    if (decGia) return { money: null, pct: parseFloat(decGia[1].replace(",", ".")) * 100 };
    const decBare = rest.match(/^(0[.,]\d+)(?![a-z0-9%])/);
    if (decBare) return { money: null, pct: parseFloat(decBare[1].replace(",", ".")) * 100 };
    const frac = rest.match(/^(-?\d+)\s*\/\s*(\d+)\b/);
    if (frac && Number(frac[2]) > 0) return { money: null, pct: (Number(frac[1]) / Number(frac[2])) * 100 };
    const wordFrac = rest.match(new RegExp(`^(${QTY_WORD_RE})\\s+phan\\s+(${QTY_WORD_RE})\\b`));
    if (wordFrac) {
      const num = qtyWordValue(wordFrac[1]); const den = qtyWordValue(wordFrac[2]);
      if (num != null && den) {
        if (skipped.some((t) => /^(?:vai|it|nhieu|may)$/.test(t))) return null;
        return { money: null, pct: (num / den) * 100 };
      }
    }
    if (/^(?:mot\s+|1\s+)?nua\b(?!\s+-?\d)/.test(rest)) {
      if (skipped.some((t) => /^(?:vai|it|nhieu|may)$/.test(t))) return null;
      return { money: null, pct: 50 };
    }
    const decWord = rest.match(new RegExp(`^(khong|${QTY_WORD_RE})\\s+(?:phay|cham)\\s+(${QTY_WORD_RE})\\s*(?:%|phan tram\\b|gia\\b|tien\\b)`));
    if (decWord) {
      const intPart = decWord[1] === "khong" ? 0 : qtyWordValue(decWord[1]);
      const fracPart = qtyWordValue(decWord[2]);
      if (intPart != null && fracPart != null) {
        const v = intPart + fracPart / (fracPart >= 10 ? 100 : 10);
        return { money: null, pct: /gia|tien/.test(decWord[0]) && !/%|phan tram/.test(decWord[0]) ? v * 100 : v };
      }
    }
    const wordPct = rest.match(new RegExp(`^(${QTY_WORD_RE})\\s*(?:%|phan tram\\b)`));
    if (wordPct) {
      const v = qtyWordValue(wordPct[1]);
      if (v != null) return { money: null, pct: v };
    }
    const mm = rest.match(/^(-?\d+\s*tr\d{1,6}(?![a-z0-9])|-?\d[\d.,]*\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|-?\d{1,3}(?:[.,]\d{3})+(?![a-z0-9])|-?\d{4,}(?![a-z0-9])|-?\d{1,3}(?![a-z0-9%]))/);
    if (mm && !/^-?\d+[.,]\d{1,2}$/.test(mm[1].trim())) {
      let v = parseMoneyToken(mm[1].replace(/\s/g, ""));
      if (v != null && /^\d{1,3}$/.test(mm[1].trim())) v *= 1000;
      if (v != null) return { money: v, pct: null };
      return null;
    }
    const tokM = rest.match(/^([a-z]+)\b\s*/);
    if (!tokM) return null;
    const tok = tokM[1];
    // Danh từ món/máy/thanh toán sau động từ giảm: không phải bổ ngữ
    // giảm ("sale ốp lưng 90k" là giá món, không giảm 90k).
    if (!/^(?:cho|thu|hoi|von)$/.test(tok) && !(tok === "ve" && skipped[skipped.length - 1] === "vui")
      && new RegExp(`^(?:${DISCOUNT_MOD_STOP})$`).test(tok)
      || /^(?:iphone|samsung|xiaomi|redmi|oppo|vivo|realme|honor|pixel|dien|thoai|phieu|mon|ban|nhap|tao|lap|ghi|chi|sua|thay|mo)$/.test(tok)) return null;
    skipped.push(tok);
    rest = rest.slice(tokM[0].length);
  }
  return null;
}
function discountClausesIn(p: string): DiscountClause[] {
  const headRe = /\b(?:giam gia|bot gia|ha gia|chiet khau|khuyen mai|uu dai|xa hang|xa kho|thanh ly|don kho|giam|bot|ha|sale|off)(?:\s+gia)?\b/g;
  const out: DiscountClause[] = [];
  for (const m of p.matchAll(headRe)) {
    const parsed = parseDiscountRest(p.slice(m.index + m[0].length));
    if (!parsed) continue;
    // Hai đầu giảm kề nhau cùng một khoản ("giảm xả hàng 400k",
    // "khuyến mãi giảm 10%"): giữa hai đầu không có số tiền/% nào
    // thì là MỘT cụm giảm, không cộng đôi. Giảm đôi thật có số ở
    // cụm đầu ("giảm 10% giảm 200k") vẫn cộng đủ hai khoản.
    const prev = out[out.length - 1];
    if (prev && prev.money === parsed.money && prev.pct === parsed.pct
      && !/\d|%/.test(p.slice(prev.index, m.index))) continue;
    out.push({ index: m.index, ...parsed });
  }
  return out;
}
/** Tổng giảm mọi cụm trên cùng gốc giá; pctTotal để cổng vượt 100%. */
function discountTotalIn(p: string, base: number): { discount: number; pctTotal: number; clauses: number } {
  const clauses = discountClausesIn(p);
  let discount = 0; let pctTotal = 0;
  for (const c of clauses) {
    if (c.money != null) discount += c.money;
    if (c.pct != null) { pctTotal += c.pct; discount += Math.round(base * c.pct / 100); }
  }
  return { discount, pctTotal, clauses: clauses.length };
}
function discountMoneyIn(p: string): number | null {
  return discountClausesIn(p).find((c) => c.money != null)?.money ?? null;
}
function hasMalformedDiscount(p: string): boolean {
  const re = new RegExp(`\\b${DISCOUNT_SRC}\\b\\s*[:\\-]?\\s*`, "g");
  for (const m of p.matchAll(re)) {
    const rest = p.slice(m.index + m[0].length);
    const token = (rest.split(/\s+/)[0] || "").replace(/[,.;)]+$/, "");
    if (/^-?\d+(?:[.,]\d+)?%$/.test(token)) continue;
    if (/^-?\d+(?:[.,]\d+)?\s+phan tram\b/.test(rest)) continue;
    if (/^\d+\s*\/\s*\d+\b/.test(rest)) continue;
    if (/^-?\d/.test(token) && parseMoneyToken(token) == null) return true;
  }
  return false;
}
/** Cụm giảm + tiền mà không áp được giảm (bổ ngữ lạ) và không phải
 * giá cuối "giảm còn/xuống X" hay giá món "sale ốp 90k": chặn hỏi
 * rõ, không thu đủ nguyên giá lặng (fail-safe vòng 18). */
function discountPhraseUnapplied(p: string): boolean {
  const clauses = discountClausesIn(p);
  if (clauses.length) {
    // Giảm đôi: cụm giảm thứ hai mơ hồ (vài phần mười/ít nửa giá/
    // nhiều phần trăm) không được bỏ lặng sau cụm đầu đã áp.
    const headRe = /\b(?:giam gia|bot gia|ha gia|chiet khau|khuyen mai|uu dai|xa hang|xa kho|thanh ly|don kho|giam|bot|ha|sale|off)(?:\s+gia)?\b/g;
    const heads = [...p.matchAll(headRe)];
    for (let i = 0; i < heads.length; i++) {
      if (clauses.some((c) => c.index === heads[i].index)) continue;
      const seg = p.slice(heads[i].index, heads[i + 1]?.index ?? p.length);
      if (/\bphan tram\b|\bphan\s+(?!mem\b)|\bnua\s+(?:gia|tien)\b/.test(seg)) return true;
    }
    return false;
  }
  // Cụm giảm phần trăm không đọc chắc số (giảm nhiều phần trăm/giảm
  // phần trăm trần): chặn hỏi rõ, không thu đủ nguyên giá lặng.
  if (/\b(?:giam|bot|ha|chiet khau|khuyen mai|uu dai|sale|off)\b[^.;]{0,40}?\bphan tram\b/.test(p)) return true;
  // Giảm phân số/nửa không đọc chắc (giảm vài phần mười/giảm ít nửa
  // giá): chặn hỏi rõ, không thu đủ nguyên giá lặng. "Phần mềm" là
  // tên món, không phải phân số giảm.
  if (/\b(?:giam|bot|ha|chiet khau)\b[^.;]{0,32}?\bphan\s+(?!mem\b)/.test(p)) return true;
  if (/\b(?:giam|bot|ha|chiet khau)\b[^.;]{0,24}?\bnua\s+(?:gia|tien)\b/.test(p)) return true;
  const m = p.match(/\b(?:giam gia|bot gia|ha gia|chiet khau|khuyen mai|uu dai|xa hang|xa kho|thanh ly|don kho|giam|bot|ha|sale|off)\b([^.;]{0,48}?)(-?\d+(?:[.,]\d+)?\s*(?:trieu|tr|k|dong|vnd|%|phan tram)(?![a-z0-9]))/);
  if (!m) return false;
  const between = m[1];
  if (/\b(?:con|xuong|thanh|ra|ve|den)\b/.test(between)) return false;
  if (new RegExp(`\\b(?:${SALE_HEAD_NOUN}|${ACCESSORY_LEAD_NOUN})\\b`).test(between)) return false;
  if (/iphone|samsung|xiaomi|redmi|oppo|vivo|realme|honor|pixel|dien thoai/.test(between)) return false;
  return true;
}
/** Giảm phần trăm mọi cách ghi (vòng 19+20): "10%", "10 phần trăm",
 * "mười/mười lăm/hai mươi phần trăm", thập phân chữ "bảy phẩy năm
 * phần trăm", phân số số/chữ "1/10", "một phần mười/tư", "nửa giá"
 * đồng bộ một giá trị % đúng tiền máy + phụ kiện + phiếu — không
 * đọc tử số thành giảm 1.000đ, không bỏ giảm phân số/nửa thành thu
 * đủ nguyên giá lặng. Bổ ngữ giữa động từ giảm và số (cho khách
 * vui/chút lộc) không nuốt số chữ; bổ ngữ sau % (cho khách quen)
 * không nuốt món. */
function discountPercentIn(p: string): number | null {
  return discountClausesIn(p).find((c) => c.pct != null)?.pct ?? null;
}
function moneyIn(p: string, labels: string[]): number | null {
  for (const label of labels) {
    const re = new RegExp(`\\b${label.replace(/ /g, "\\s+")}\\b\\s*[:\\-]?\\s*`, "g");
    for (const m of p.matchAll(re)) {
      const rest = p.slice(m.index + m[0].length);
      if (!labelMoneyGuard(label, rest)) continue;
      if (label === "gia" && discountGiaContext(p.slice(0, m.index))) continue;
      if (/^-?\d+(?:[.,]\d+)?\s*%/.test(rest)) continue;
      if (/^\d+\s*\/\s*\d+\b/.test(rest)) continue;
      const mm = rest.match(/^(-?\d+\s*tr\d{1,6}(?![a-z0-9])|-?\d[\d.,]*\s*(?:trieu|tr|k|dong|d|vnd)(?![a-z0-9])|-?\d{1,3}(?:[.,]\d{3})+(?![a-z0-9])|-?\d{4,}(?![a-z0-9])|-?\d{1,3}(?![a-z0-9%]))/);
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
      if (label === "gia" && discountGiaContext(p.slice(0, m.index))) continue;
      const token = (rest.split(/\s+/)[0] || "").replace(/[,.;)]+$/, "");
      if (/^-?\d+(?:[.,]\d+)?%$/.test(token)) continue;
      if (/^\d+\/\d+$/.test(token)) continue;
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
    .replace(/\u2212/g, "-")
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
  navigate: "mở màn", "excel-import": "nhập kho Excel", unknown: "lệnh chưa nhận diện",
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
  [/sac du phong|pin du phong/, "sạc dự phòng"], [/sac khong day/, "sạc không dây"],
  [/cu sac|bo sac|sac nhanh/, "củ sạc"], [/op lung|bao da/, "ốp lưng"],
  [/loa bluetooth|loa mini/, "loa bluetooth"], [/the nho/, "thẻ nhớ"],
  [/\busb\b/, "USB"], [/adapter/, "adapter"], [/chuot/, "chuột"],
  [/tai nghe/, "tai nghe"], [/\bsim\b/, "SIM"], [/ve sinh/, "vệ sinh máy"],
  [/ep kinh/, "ép kính"], [/phan mem|backup/, "cài phần mềm"],
];
/** Thu khác ngoài nghiệp vụ tiệm: bán phế liệu/thùng giấy/hộp cũ/
 * chai nhựa/giấy vụn/bìa carton/kệ cũ... là quỹ tay hợp lệ, không
 * phải tiền bán hàng tiệm (checker V2: ghi thu khác bán thùng giấy
 * từng bị chặn đa ý oan). "Ghi thu khác bán X" mà X không phải món/
 * máy/phiếu của tiệm cũng là thu khác; bán máy/món tiệm vẫn guide. */
function isOtherIncomeSalePhrase(p: string): boolean {
  const scrap = /\b(ve chai|phe lieu|thung giay|hop giay|hop cu|thung cu|giay vun|bia carton|carton|chai nhua|chai lo|lon bia|sat vun|dong nat|nhua vun|bao bi cu|pallet|(?:hang|do|may|mon) (?:rac|nat|tai che)|rac thai)\b/.test(p);
  if (scrap && /\bban\b/.test(p)) return true;
  if (!/\bghi thu khac\b/.test(p) || !/\bban\b/.test(p)) return false;
  return !/\b(dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|pixel|may|phu kien|cu sac|day sac|cap sac|tai nghe|sac du phong|sac khong day|cuong luc|\bsim\b|op lung|bao da|pin|man hinh|linh kien|hang hoa|hang|mon|sua|phieu|don|khach mua|ve sinh|ep kinh|dich vu)\b/.test(p);
}
/** Cụm thu nợ/bán/sửa/cọc dùng chung parser + bộ nhớ: tiền khách
 * trả cho đơn/phiếu/máy/hàng phải vào qua giỏ/đơn/phiếu/khách
 * (PaymentEvent), không bao giờ thành ghi quỹ tay (nhân đôi tiền)
 * hay nháp phiếu mới ở bất kỳ lớp nào. Mọi động từ trả tiền phiếu/
 * đơn cũ — thu/nhận/trả/thanh toán/gửi/chuyển/đưa/bù/nộp/đóng/ck/
 * gạch/xóa/tất toán/cấn trừ/ứng trước + nốt/còn lại/phần thiếu/cọc/
 * nợ + đối tượng đơn/phiếu/máy/sửa/hàng — đều guide (checker V2:
 * "bù nốt tiền thay màn hình" từng thành nháp phiếu mới).
 * Chỉ thu/chi vận hành thuần (điện nước/mặt bằng/lương/thuê/
 * internet/vận chuyển), góp/rút vốn, chi nhập hàng, thu khác
 * (kể cả bán ve chai/thùng giấy) mới là nháp quỹ tay. Lệnh bán/tạo
 * phiếu có trả trước/cọc/khách đưa/bù thêm là nháp bán/phiếu,
 * không phải thu nợ. */
function isDebtCollectionPhrase(rawP: string): boolean {
  // Phần ghi chú/lưu ý phía sau không biến lệnh ghi thu/chi thuần
  // thành thu nợ ("ghi thu 500k ghi chú khách nợ..." là nháp quỹ
  // ghi chú đã sanitize); ý thu tiền thật nằm trước ghi chú.
  let p = rawP.split(/\b(?:ghi chu|luu y)\b/)[0];
  // Thu khác ngoài nghiệp vụ tiệm (ve chai/thùng giấy...) là quỹ tay.
  if (isOtherIncomeSalePhrase(p)) return false;
  // Câu hỏi số liệu nợ, không phải lệnh thu tiền.
  if (/\b(bao nhieu|khach nao|ai dang no|chua tra|chua thanh toan)\b/.test(p)
    && !/\d+\s*(?:trieu|tr|k|dong|vnd)\b/.test(p)) return false;
  const OBJECT = "(?:no|coc|phieu|don hang|don|hoa don|may|dien thoai|iphone|samsung|xiaomi|redmi|oppo|vivo|realme|pixel|sua chua|sua may|sua|thay|pin|man hinh|loa|camera|chan sac|kinh lung|vo may|linh kien|tien cong|cong sua|hang hoa|hang|mon|cu sac|day sac|cap sac|bo sac|tai nghe|sac du phong|sac khong day|cuong luc|sim|op lung|bao da|gia do|ve sinh|ep kinh|dich vu|phu kien)";
  const VERB = "(?:thu|nhan|tra|thanh toan|gach|xoa|huy|ck|chuyen khoan|chuyen|gui|dua|bu|nop|dong|tat toan|quyet toan|den bu|can tru|khau tru|dut)";
  const REMAIN = "(?:not|con lai|phan con lai|phan thieu|con thieu|phan con thieu)";
  const MONEY = "\\d+\\s*(?:trieu|tr|k|dong|vnd)\\b";
  const operating = /\b(tien dien|tien nuoc|dien nuoc|hoa don dien|hoa don nuoc|mat bang|tien luong|luong nhan vien|internet|tien thue|thue nha|tien nha|tien hoc|hoc phi|bao hiem|tien mang|cuoc mang|phi van chuyen|tien van chuyen|phi ship|tien ship|gop von|rut von)\b/.test(p);
  const strongObject = /\b(?:no|coc|phieu|don|sua|thay|ban|khach mua|khat|gia han|chot so|ghi no|ca the|quet pos|quet the|cham the|tap the|nap vi|ting|tien ve|ban tien|ban khoan|treo no|mua chiu|tra gop|bank|ting ting|momo|zalopay|vnpay)\b/.test(p);
  if (operating && !strongObject) return false;
  // "Bù lỗ" là chi vận hành, không phải khách bù tiền phiếu cũ.
  if (/\bbu lo\b/.test(p) && !/\b(?:phieu|don|khach|sua|thay)\b/.test(p)) return false;
  // Chi/thu nhập hàng (trả nhà cung cấp) là quỹ danh mục nhập hàng,
  // trừ khi rõ là tiền khách mua/bán hàng.
  if (/\b(nhap hang|mua hang)\b/.test(p) && !/\bkhach\b/.test(p)
    && /\b(ghi chi|ghi thu|chi|thu)\b/.test(p) && !/\btien ban\b/.test(p)) return false;
  if (/\b(nha cung cap|ncc)\b/.test(p) && /\b(tra|thanh toan|chi|nop|dong)\b/.test(p)) return false;

  // V40/V41: "ban X tra truoc .. con no xoa/gach so no/hoan tru
  // no/hoan no/doi-lui tra/nhap-cho vao so/len-ghi-dua he thong no
  // cho khach" la khung chung tu/can tru no cua chinh nhap ban co
  // slot no that (cong residual tieu thu), khong phai y xoa/thu no/
  // doi tra/nhap kho rieng gay da y oan.
  if (/\bban\b/.test(p) && /\bcon no\b/.test(p) && /\b(?:tra truoc|dua truoc|coc)\b/.test(p)) {
    p = p.replace(/\b(?:xoa|gach)(?: so)? no\b/g, "xmon")
      .replace(/\b(?:hoan tru|hoan doi|doi tru|quy doi)(?: no)?\b/g, "xmon")
      .replace(/\bhoan no\b/g, "xmon")
      .replace(/\b(?:doi|lui) (?:tra|no|hen)\b/g, "xmon")
      .replace(/\b(?:nhap|cho|dua|ghi|len) (?:vao |len )?(?:so cai|danh sach no|bang no|he thong(?: no)?|cong no|so no|so)\b/g, "xmon");
  }
  const creating = /^(?:tao|lap)\s+phieu\b/.test(p) || /^tiep nhan\b/.test(p);
  const selling = /\bban\b/.test(p) && !/\btien ban\b|\bkhach mua\b|\bban\s+(?:tien|khoan)\b/.test(p)
    && !isOtherIncomeSalePhrase(p);
  // Trong lệnh bán/tạo phiếu, "khỏi/không/miễn thu-lấy-tính-nhận-đòi
  // tiền (trước)" là biên tặng/miễn của chính nháp, không phải ý thu
  // nợ riêng — không chặn đa ý oan (checker V9 họ biên đối xứng).
  if (selling || creating) {
    p = p.replace(new RegExp(`\\b(?:${NEG_HEAD_PLAIN})\\s+(?:(?:${NEG_FILLER_PLAIN})\\s+)*(?:thu|lay|tinh|nhan|doi|rut|gom|giu|xin|cam)(?:\\s+tien)?\\b`, "g"), " ");
  }
  // Thu/bù/nộp/đóng tiền-nốt-cọc-nợ là ý thu tiền chính, thắng cả
  // khi câu có chữ bán/tạo phiếu (đa ý sẽ chặn tách ở parser).
  const collectMain = /\b(?:thu|nhan|gach|xoa)\b[^.;]{0,24}\b(?:tien|not|coc|no|con lai)\b/.test(p)
    || new RegExp(`\\b(?:bu|nop|dong|tat toan)\\b[^.;]{0,24}\\b(?:not|coc|no|phan thieu|con thieu)\\b`).test(p)
    || new RegExp(`\\b(?:gui|dua|chuyen)\\b[^.;]{0,24}\\b(?:not|phan thieu|con thieu)\\b`).test(p)
    || /\bkhach mua\b/.test(p) || /\btien ban\b/.test(p)
    || /\b(?:hoan|tra lai)\b[^.;]{0,24}\b(?:tien|coc|thua|khach)\b/.test(p);

  const strong = new RegExp(
    `\\b${VERB}\\b[^.;]{0,40}\\b(?:no|coc|${REMAIN}|phieu|don|hoa don)\\b`
    + `|\\b${VERB}\\b[^.;]{0,24}\\btien\\b[^.;]{0,32}\\b${OBJECT}\\b`
    // "nhận máy thay pin" là tiếp nhận phiếu, không phải thu tiền:
    // động từ nhận không đi với thay/sửa ở mẫu này.
    + `|\\b(?:thu|tra|thanh toan|bu|nop|dong|gui|dua|chuyen|ck|tat toan|quyet toan)\\b[^.;]{0,32}\\b(?:sua may|sua chua|thay|tien cong|cong sua)\\b`
    + `|\\btien\\s+(?:may|sua|phieu|don|cong|thay|ban|hang|khach|bu|nop|dong)\\b[^.;]{0,40}\\b(?:${VERB}|no|coc|${REMAIN})\\b`
    + `|\\b${VERB}\\b[^.;]{0,32}\\b(?:${REMAIN}|bo sung)\\b`
    + `|\\b(?:${REMAIN})\\b[^.;]{0,32}\\b(?:${VERB}|phieu|don|may)\\b`
    + `|\\b(?:hoan tien|tra lai tien|hoan coc|tra coc|hoan lai)\\b`
    + `|\\btra lai\\b[^.;]{0,24}\\b(?:khach|tien thua|thua)\\b`
    + `|\\b(?:thu|bu|gui|dua|chuyen|nop|dong|tra|nhan)\\s+them\\b[^.;]{0,24}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\bthu tien ban\\b`
    // Bù/nộp/đóng đứng riêng kèm tiền/số tiền là tiền bổ sung cho
    // phiếu/đơn cũ: "khách bù 300k", "bù thêm 300k", "đóng tiền
    // 500k", "nộp tiền 1tr" đều guide, không nháp phiếu/quỹ mới.
    + `|\\bbu\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|\\bthem\\b|\\bdu\\b|${MONEY})`
    + `|\\b(?:dong|nop)\\s+tien\\b[^.;]{0,24}(?:${MONEY}|\\b${OBJECT}\\b)`
    + `|\\b(?:ung truoc|tam ung|ung tien)\\b[^.;]{0,40}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\bkhach mua\\b[^.;]{0,40}(?:\\btien\\b|${MONEY}|\\b${OBJECT}\\b)`
    // Họ dứt nợ/đặt tiền trước/ứng tiền (checker V3): "khách dứt nợ
    // tiền sửa", "đặt tiền trước thay màn", "trả dứt/dứt điểm",
    // "ứng tiền sửa" đứng riêng là thu tiền phiếu/đơn cũ -> guide,
    // không nháp phiếu mới/quỹ tay. Trong lệnh tạo phiếu/bán máy,
    // đặt tiền trước là trả trước của chính nháp đó (ngoại lệ dưới).
    + `|\\b(?:dut no|dut diem|tra dut|thanh toan dut|dut tien|tra sach no|tra het no|tra du no|thanh toan xong|tra xong no)\\b[^.;]{0,40}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\b(?:dat tien truoc|dat truoc tien|tien dat truoc|dat tien|dat truoc|dua tien truoc|gui tien truoc|chuyen tien truoc|nop tien truoc|dong tien truoc|ung tien truoc|tra tien truoc)\\b[^.;]{0,40}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\b(?:khach\\s+)?(?:ung|ung truoc|tam ung)\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    // Họ thanh toán thẻ/POS + khất/gia hạn/ghi nợ/chốt sổ/trả góp
    // (checker V4): tiền sửa/đơn cũ trả qua thẻ, xin khất/gia hạn
    // nợ, ghi/chốt sổ nợ đều qua phiếu/đơn/khách, không nháp phiếu
    // mới tên "Cà Thẻ/Xin Khất". Chi vận hành quẹt pos mua giấy in
    // không có khách/tiền+đối tượng sửa-đơn nên vẫn nháp quỹ; bán/
    // tạo phiếu ghi nợ/bán chịu/cà thẻ là tiền của chính nháp đó
    // (ngoại lệ creating/selling phía dưới).
    + `|\\bkhach\\b[^.;]{0,16}\\b(?:ca the|quet the|quet pos|ca pos)\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\b(?:ca the|quet the|quet pos|ca pos|thanh toan qua pos|tra qua pos|qua may pos)\\b[^.;]{0,24}\\btien\\b[^.;]{0,24}\\b${OBJECT}\\b`
    + `|\\b(?:xin khat|khat no|khat tien|khat lai|gia han no|gia han tra|xin gia han|xin no|xin tra sau|hoan tra|hoan no|xin lui hen|lui hen tra|doi hen tra|treo no|ghi so no|ghi no|chot so|chot no|mua chiu|ban chiu|tra gop|tra dan|xin tra dan|cho no|de no lai|no lai)\\b[^.;]{0,40}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY}|\\bkhach\\b)`
    + `|\\b(?:con thieu|thieu tien)\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\bgop tien\\b[^.;]{0,32}\\b${OBJECT}\\b`
    // Họ tiếng lóng chuyển khoản (checker V6): bank/banking/ting
    // ting/momo/zalopay/vnpay/quét mã + tiền/nốt/đối tượng sửa-đơn
    // là khách đã chuyển tiền phiếu/đơn cũ -> guide qua phiếu/đơn/
    // khách, không nháp phiếu tên bẩn "Bank Nốt/Ting Ting". Phí bank
    // vận hành (không khách/tiền+đối tượng) vẫn nháp quỹ.
    + `|\\b(?:bank|banking|ting ting|tingting|momo|zalopay|zalo pay|vnpay|vn pay|quet ma|quet qr)\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|\\b${REMAIN}\\b)`
    + `|\\bkhach\\b[^.;]{0,16}\\b(?:bank|banking|ting ting|tingting|momo|zalopay|zalo pay|vnpay|vn pay)\\b`
    // Họ lóng thanh toán (checker V7): chạm/tap thẻ, nạp ví, ting
    // rồi, tiền về/vào tài khoản rồi, bắn tiền/khoản + tiền/đối
    // tượng sửa-đơn/khách là khách đã trả phiếu/đơn cũ -> guide qua
    // phiếu/đơn/khách kể cả ép intent, không nháp phiếu tên bẩn
    // "Chạm Thẻ/Tap Thẻ/Nạp Ví" hay nháp chi. Chi vận hành nạp ví/
    // phí thẻ không khách/tiền+đối tượng vẫn nháp quỹ.
    + `|\\bkhach\\b[^.;]{0,16}\\b(?:cham the|tap the|cham pos|tap pos|nap vi|nap momo|nap zalopay|ting|ban tien|ban khoan)\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY}|\\broi\\b)`
    + `|\\b(?:cham the|tap the|cham pos|tap pos|nap vi|ban tien|ban khoan)\\b[^.;]{0,24}\\btien\\b[^.;]{0,24}\\b${OBJECT}\\b`
    + `|\\b(?:ting|ting ting|tingting)\\s+roi\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\bkhach\\b[^.;]{0,16}\\bting\\b`
    + `|\\btien\\s+(?:sua|phieu|don|may|ban|hang|cong|khach)?\\s*(?:ve|toi|den|vao tai khoan|vao tk|vao)\\b[^.;]{0,24}(?:\\broi\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\b(?:ck|bank|chuyen khoan|chuyen)\\s+(?:ve|toi|den)\\b[^.;]{0,24}(?:\\broi\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\b(?:no ting|ting no|bao co|co tien ve|tai khoan no|so du tang)\\b[^.;]{0,32}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY}|\\bkhach\\b)`
    // Họ thanh toán xong/rồi/thành công (checker V8): mọi phương
    // thức (chuyển khoản/ck/thanh toán/giao dịch/POS/Apple Pay/ví
    // điện tử/momo/bank...) + xong/rồi/thành công/hoàn tất, hoặc đã
    // thanh toán/chuyển khoản/ck + tiền/đối tượng sửa-đơn là khách
    // đã trả phiếu/đơn cũ -> guide qua phiếu/đơn/khách, không nháp
    // phiếu 0đ/tên bẩn "Pos Rồi/Apple Pay Rồi". Trong lệnh bán/tạo
    // phiếu là tiền của chính nháp đó (ngoại lệ creating/selling).
    + `|\\b(?:da\\s+)?(?:chuyen khoan|ck|thanh toan|giao dich|bank|banking|pos|apple pay|google pay|samsung pay|vi dien tu|momo|zalopay|zalo pay|vnpay|vn pay|quet the|ca the|cham the|tap the|nap vi)\\s+(?:xong|roi|thanh cong|hoan tat)\\b[^.;]{0,40}(?:\\btien\\b|\\b${OBJECT}\\b)`
    + `|\\bkhach\\b[^.;]{0,16}\\b(?:pos|apple pay|google pay|samsung pay|vi dien tu|momo|zalopay|zalo pay|vnpay|vn pay|bank|banking|ck|chuyen khoan|thanh toan)\\b[^.;]{0,32}(?:\\broi\\b|\\bxong\\b|\\bthanh cong\\b|\\btien\\b|\\b${OBJECT}\\b)`
    + `|\\bda\\s+(?:thanh toan|chuyen khoan|ck|tra tien|thu tien|nhan tien)\\b[^.;]{0,40}(?:\\btien\\b|\\b${OBJECT}\\b)`,
  ).test(p);
  if (strong) {
    // Trong lệnh bán/tạo phiếu, "trả trước ... còn nợ" / "khách bù
    // thêm" là tiền trả trước + nợ của chính nháp bán/phiếu đó,
    // không phải thu nợ cũ. Chỉ ý thu tiền tách biệt rõ (động từ +
    // nợ/nốt/còn lại/phần thiếu/phiếu/đơn/hóa đơn, khách mua, tiền
    // bán, trả nợ, trả lại) mới là ý riêng (parser chặn đa ý).
    if ((creating || selling)
      && !new RegExp(`\\b(?:thu|gach|xoa|hoan)\\b[^.;]{0,32}\\b(?:no|${REMAIN}|phieu|don|hoa don)\\b`).test(p)
      && !new RegExp(`\\b(?:bu|nop|dong|gui|dua|chuyen|tat toan|thanh toan)\\b[^.;]{0,32}\\b(?:not|phan thieu|con thieu|phan con lai)\\b`).test(p)
      && !new RegExp(`\\b(?:bu|nop|dong|gui|dua|chuyen|tat toan)\\b[^.;]{0,24}\\btien\\b[^.;]{0,24}\\b(?:phieu|don|hoa don|sua|thay)\\b`).test(p)
      && !/\bkhach mua\b|\btien ban\b|\btra\s+no\b|\btra lai\b|\b(?:dut no|dut diem|tra dut|thanh toan dut)\b/.test(p)) return false;
    return true;
  }
  // Cọc/trả trước/khách trả-đưa-bù-nộp-đóng: trong lệnh bán/tạo
  // phiếu là tiền trả trước của nháp đó; đứng riêng là thu cọc/thu
  // tiền phiếu-đơn cũ -> guide, không nháp phiếu/quỹ mới.
  if (creating || (selling && !collectMain)) return false;
  const weak = new RegExp(
    `\\b(?:dat coc|tien coc|coc)\\b[^.;]{0,40}(?:\\b${OBJECT}\\b|${MONEY})`
    + `|\\bkhach\\s+(?:tra|thanh toan|dua|gui|ck|chuyen khoan|chuyen|bu|nop|dong|ung truoc)\\b[^.;]{0,40}(?:\\btien\\b|\\b${OBJECT}\\b|${MONEY})`
    + `|\\b(?:thu|nhan)\\s+tien\\b[^.;]{0,32}(?:\\bkhach\\b|${MONEY})`
    + `|\\b(?:tra|thanh toan|bu|nop|dong|gui|dua|chuyen)\\s+tien\\b[^.;]{0,32}\\b${OBJECT}\\b`,
  ).test(p);
  return weak;
}

/** Trích intent + thực thể cố định từ chữ (migrate bộ nhớ cũ / fallback). */
function heuristicStructure(raw: string, dataset?: RobotSkuDataset): { intent: RobotIntent; model: string; items: string[]; navLabel: string; extra: string } {
  const text = stripRobotInvisibles(raw);
  const p = plain(text);
  const model = safeEntity(detectModel(text), dataset);
  const parts = PART_TYPES.filter((t) => t.re.test(p)).map((t) => t.name.toLowerCase());
  const accessories = ACCESSORY_LABELS.filter(([re]) => re.test(p)).map(([, label]) => label);
  const nav = NAV.find((n) => n.re.test(p));
  let intent: RobotIntent = "unknown";
  if (isDebtCollectionPhrase(p)) intent = "guide";
  else if (/bao hanh/.test(p) && /sap het|tra|kiem tra/.test(p)) intent = "query-warranty";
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
  if (!isDebtCollectionPhrase(p) && !isSalePhonePhrase(p) && (/\bghi (thu|chi)\b/.test(p) || /^(chi|thu)\b/.test(p) || isInventoryCashPhrase(p))) intent = "cash-draft";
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
        // Nhãn theo số dư thật: hết dư không hiện "Còn nợ 0đ".
        remainingLabel: sum.balanceDue > 0
          ? (t.status === "da_tra" ? "Còn nợ" : "Còn lại dự kiến")
          : (sum.totalDue > 0 ? "Đã thu đủ" : "Còn lại dự kiến"),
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
  // Chế độ quầy (ADMIN + showCost=false): ẩn lãi ròng như Dashboard.
  const profitText = showCostOf(ctx) ? `, lãi ròng ${formatVnd(dash.netProfit)}` : "";
  return `Báo cáo nhanh kỳ đang chọn: doanh thu thực hiện ${formatVnd(dash.realizedRevenue)}, đã thu thật ${formatVnd(dash.cashCollectedNet)}${profitText}, công nợ ${formatVnd(dash.debtTotal)}, phiếu đang mở ${open}, chờ lấy ${waiting}, sắp hết ${low} mặt hàng, yêu cầu khách chờ ${botWaiting}.`;
}
