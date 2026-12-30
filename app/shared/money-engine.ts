/**
 * shared/money-engine.ts
 * -----------------------------------------------------------------------------
 * LÕI TÍNH TIỀN MỚI HOÀN TOÀN CHO TIỆM MÁY (Single Source of Truth)
 *
 * Nguyên tắc bất biến:
 * 1. Chỉ tính tiền ĐÃ THU THẬT (collected cash). Khoản chưa thu là Công nợ (`balanceDue`).
 * 2. Tiền VNĐ là số nguyên tuyệt đối (không làm tròn sai lệch khi lưu).
 * 3. Mọi ngày tháng chuẩn hóa theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, +07:00).
 * 4. Một Sổ cái duy nhất (`buildFinancialState`) phục vụ đồng bộ 100% cho:
 *    - Tổng quan (Dashboard)
 *    - Sổ quỹ (Cashbook — cả 2 chế độ: Tháng thu thật `collect` & Tháng đơn gốc `order`)
 *    - Đơn hàng (Orders — gồm Hủy, Hoàn tiền & Khôi phục đơn đã hoàn tiền)
 *    - Sửa chữa (Repairs — 6 trạng thái, trả trước & thu nợ nhiều lần)
 *    - Khách hàng (Customers — gom theo SĐT chuẩn hóa, không đếm trùng phiếu-đơn)
 * 5. Đẳng thức đối chiếu luôn đúng đến từng đồng:
 *    - Σ(cột Thu)            === Hero Tổng thu
 *    - Σ(cột Gốc)            === Hero Tổng Gốc & Chi phí (Chi tay + Vốn hàng bán)
 *    - Σ(cột Lời)            === Hero Lời gộp
 *    - Lời ròng              === Lời gộp − Chi phí hoạt động
 *    - Số dư cuối kỳ         === Số dư đầu kỳ + Tổng thu − Chi tiền mặt/CK
 *    - Tổng nợ Sổ quỹ        === Tổng nợ Khách hàng === Nợ đơn + Nợ phiếu − Phần trùng link
 */

// ============================================================================
// 1. KIỂU DỮ LIỆU CHUẨN
// ============================================================================

export type ProductKind =
  | "may_iphone"
  | "may_android"
  | "pin"
  | "linh_kien"
  | "phu_kien"
  | "cuong_luc"
  | "sim"
  | "dich_vu";

export type ProductStatus = "trong_kho" | "da_ban" | "het_hang";

export type PaymentMethod = "tien_mat" | "chuyen_khoan";
export type TicketPaymentIntent = PaymentMethod | "cong_no";

export type OrderStatus = "paid" | "partial" | "cancelled" | "refunded";
export type TicketStatus =
  | "nhan_may"
  | "dang_kiem_tra"
  | "cho_linh_kien"
  | "dang_sua"
  | "sua_xong"
  | "da_tra"
  | "cancelled";

export type CashKind = "thu" | "chi";
export type CashCategory = "operating" | "inventory_purchase" | "capital" | "other";
export type DiscountMode = "money" | "percent";
export type CashbookMonthMode = "collect" | "order";

export interface MachinePart {
  name: string;
  // Luật cũ viewProduct (server.js:758-761): scope ban chỉ nhận {name}
  // (lược cả cost lẫn giá) nên cost optional ở đây — nơi đọc duy nhất
  // (productUnitCost) đã dùng toIntVnd(x.cost) nên thiếu cost tính là 0.
  cost?: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  kind: ProductKind;
  model: string;
  brand: string;
  color: string;
  imei: string;
  cost: number;
  price: number;
  /** Loại cường lực từ dữ liệu cũ (sao lưu): "thuong" | "cnt"
      (chống nhìn trộm). Không có trường nhập mới — chỉ đọc để hiển thị. */
  type?: string;
  /** Giá dán (cường lực) — giữ nguyên khi nhập sao lưu. */
  stickPrice?: number;
  /** Giá bán lẻ cho khách — giữ nguyên khi nhập sao lưu. */
  guestPrice?: number;
  qty: number;
  status: ProductStatus;
  costIncludesParts?: boolean;
  parts?: MachinePart[];
  note?: string;
  /** Ảnh sản phẩm thật anh tự chụp/chọn ở app chính (26/12 Bot riêng):
   * bytes nằm trong dataset chung, Bot chỉ đọc qua endpoint ảnh công khai
   * theo productId; không chứa vốn/lời. Server kiểm magic bytes khi lưu. */
  image?: ProductImageData | null;
  rev: number;
  createdAt: number;
  updatedAt?: number;
}

export interface ProductImageData {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
  byteSize: number;
  /** Base64 bytes ảnh đã nén/resize ≤1200px, ≤1.500.000 bytes. */
  dataBase64: string;
  updatedAt: number;
  updatedBy?: string;
}

export interface WarrantyInfo {
  id: string;
  months: number;
  touch: boolean;
  label: string;
}

export interface OrderItem {
  productId: string | null;
  ticketId?: string | null;
  sku: string;
  name: string;
  kind: string;
  price: number;
  cost: number;
  qty: number;
  imei: string;
  color: string;
  paidTicketPrice?: number | null;
  warranty?: WarrantyInfo;
  warrantyUntil?: string | null;
}

export interface OrderDiscount {
  mode: DiscountMode;
  input: number;
  amount: number;
  phoneSubtotal: number;
}

// ============================================================================
// PAYMENTEVENT / REFUNDEVENT (v6, 09/12) — NGUỒN TIỀN DUY NHẤT CỦA ĐƠN
// ============================================================================

/**
 * Một lần thu tiền của đơn. Không chỉ lưu một số tiền tổng duy nhất.
 * Mỗi PaymentEvent sinh đúng 1 dòng INCOME trong sổ quỹ (cash row có
 * idemKey `pe:<paymentId>`); không bao giờ suy paidAmount từ dòng sổ quỹ.
 */
export interface PaymentEvent {
  paymentId: string;
  orderId: string;
  /** Nguồn giao dịch (13/12, thanh toán phiếu): "cart" = tiền bán hàng qua giỏ; "repair_ticket" = tiền phiếu sửa chữa. Event cũ không có trường này → suy ra "cart" (xem paymentEventSource). */
  sourceType?: "cart" | "repair_ticket";
  /** ID phiếu sửa chữa khi nguồn là "repair_ticket" (tiền phiếu có thể chưa có đơn riêng). */
  ticketId?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  note?: string;
  timestamp: number;
  operator?: string;
  /** Event suy từ dòng tiền cũ lúc import/load (đúng 1 lần, xem deriveLegacyPaymentEvents). */
  legacy?: boolean;
  /** Khóa chống thu trùng (L1, 09/12): client gửi else key nội dung auto. */
  idemKey?: string;
}

/**
 * Nguồn giao dịch của 1 PaymentEvent (13/12, thanh toán phiếu): event mới
 * ghi tường minh `sourceType`; event cũ (trước 13/12) không có trường này thì
 * suy ra "repair_ticket" khi có `ticketId`, còn lại là "cart".
 */
export function paymentEventSource(e: Pick<PaymentEvent, "sourceType" | "ticketId">): "cart" | "repair_ticket" {
  return e.sourceType ?? (e.ticketId ? "repair_ticket" : "cart");
}

/**
 * Một lần hoàn tiền của đơn. Mỗi RefundEvent chỉ thuộc MỘT loại:
 * - kind "cash": hoàn tiền không trả hàng → trừ vào doanh thu thực hiện.
 * - kind "return": hoàn gắn với hàng trả lại (linkedReturnedItemId trỏ tới
 *   lần trả hàng) → đã giảm qua adjustedTotal nên KHÔNG trừ thêm vào doanh thu.
 * Mỗi RefundEvent sinh đúng 1 dòng REFUND trong sổ quỹ (idemKey `re:<refundId>`).
 */
export interface RefundEvent {
  refundId: string;
  orderId: string;
  amount: number;
  reason?: string;
  timestamp: number;
  operator?: string;
  kind: "cash" | "return";
  linkedReturnedItemId?: string | null;
  /** Khóa chống hoàn trùng (L1, 09/12). */
  idemKey?: string;
}

export interface Order {
  id: string;
  ref: string;
  date: string; // YYYY-MM-DD (giờ VN)
  createdAt: number;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  total: number;
  costBasisTotal?: number;
  discount?: OrderDiscount;
  method: string;
  note: string;
  warrantyMonths: number;
  touchWarranty: boolean;
  cashId?: string | null;
  linkedTicketId?: string | null;
  /**
   * Khóa chống checkout trùng (13/12, N1): key của lần checkout tạo đơn
   * này — retry cùng key trong 10 phút (so `createdAt`) trả lại đơn cũ
   * thay vì tạo đơn trùng cho cùng phiếu.
   */
  checkoutIdemKey?: string;
  /** Khóa chống trả hàng trùng (18/12 rà unslop): retry cùng key trong 10 phút trả nguyên trạng, kể cả hoàn 0đ không sinh RefundEvent. Mẫu ticket.returnIdemKey. */
  returnIdemKey?: string;
  returnIdemAt?: number;
  /** Danh sách khóa trả hàng gần đây (checker NO-GO 18/12): retry key cũ
   * sau một lượt trả khác (A→B→retry A) vẫn không nhân đôi; giữ tối đa
   * 20 key trong 10 phút. returnIdemKey/At là key cuối (dữ liệu cũ). */
  returnIdemKeys?: Array<{ key: string; at: number }>;
  status: OrderStatus;
  statusBeforeCancel?: "paid" | "partial";
  dueDate?: string | null;
  cancelledAt?: number;
  cancelReason?: string;
  cancelledBy?: string;
  refundAmount?: number;
  refundMethod?: string;
  refundDate?: string;
  refundedAt?: number;
  refundCashId?: string | null;
  /**
   * PaymentEvent/RefundEvent (v6, 09/12) — nguồn tiền DUY NHẤT của đơn.
   * Sổ quỹ (cash rows) được tạo TỪ các event này (1 event = đúng 1 dòng cash,
   * nối bằng idemKey `pe:<paymentId>` / `re:<refundId>`), không suy ngược.
   * Đơn cũ chưa có events → suy 1 PaymentEvent legacy đúng 1 lần lúc
   * load/import (deriveLegacyPaymentEvents), sau đó events là nguồn duy nhất.
   */
  paymentEvents?: PaymentEvent[];
  refundEvents?: RefundEvent[];
  /** Tổng giá trị hàng đã trả lại (giảm tổng phải thu — xem adjustedTotal). */
  returnedItemAmount?: number;
  /** Danh sách món/số lượng đã trả lại (V2, 09/12) — dùng để hoàn kho đúng
   * phần chưa trả và trừ vốn món đã trả khỏi journal. */
  returnedItems?: Array<{ productId: string; qty: number }>;
  restoredAt?: number;
  restoredBy?: string;
  rev: number;
}

export interface TicketPart {
  id?: string;
  name: string;
  cost: number;
  sale: number;
  productId: string | null;
  src?: string;
}

/**
 * Một máy trong phiếu tiếp nhận nhiều máy (12/12, demo phiếu nhiều máy):
 * 1 phiếu · 1 khách · nhiều máy độc lập. Mỗi máy có model/IMEI/mật khẩu/
 * tình trạng/ngày nhận, linh kiện, tiền công, bảo hành và tổng tiền riêng.
 * Phiếu cũ không có `machines` thì `ticketMachines()` suy ra đúng 1 máy từ
 * trường legacy (model/imei/parts/laborFee/warranty/date) — không vỡ dữ
 * liệu cũ. Trường tổng hợp trên phiếu (parts/laborFee/price/costTotal)
 * vẫn là nguồn thật duy nhất của tiền: gộp từ mọi máy.
 */
export interface TicketMachine {
  id: string;
  model: string;
  imei: string;
  unlockPassword: string;
  intake: string;
  date: string; // ngày tiếp nhận từng máy YYYY-MM-DD
  slipDate?: string; // ngày tiếp nhận ghi trên phiếu YYYY-MM-DD (13/12, Android) — mặc định = date, lưu theo từng máy; phiếu cũ không có
  parts: TicketPart[];
  laborFee: number;
  warrantyMonths: number;
  warrantyTest7: boolean;
  warrantyUntil?: string | null;
}

export interface RepairTicket {
  id: string;
  date: string; // ngày nhận YYYY-MM-DD
  createdAt: number;
  status: TicketStatus;
  model: string;
  imei: string;
  color: string;
  customerName: string;
  customerPhone: string;
  intake: string;
  note: string;
  partsNote: string;
  unlockPassword: string;
  conditionTags: string[];
  accessories: string[];
  conditionSummary?: string;
  repairDirection?: string;
  parts: TicketPart[];
  /** Lịch sử đổi trạng thái [{at: ms, status}] — giữ nguyên khi nhập sao lưu. */
  history?: Array<{ at: number; status: string }>;
  laborFee: number;
  /** Giảm giá hợp lệ trên phiếu (Bot riêng 26/12): price = giá khách linh kiện + tiền công − discount. Phiếu cũ không có = 0. */
  discount?: number;
  costTotal: number;
  price: number;
  costBasisTotal?: number;
  warrantyMonths: number;
  warrantyTest7: boolean;
  warrantyUntil: string | null;
  returnDate: string | null;
  paidAt: string | number | null;
  expectedReturnDate?: string | null;
  dueDate?: string | null;
  method: string;
  paymentMethod?: TicketPaymentIntent;
  paymentModel?: "debt" | null;
  linkedOrderId?: string | null;
  /**
   * PaymentEvent của phiếu (13/12, thanh toán phiếu): tiền phiếu ghi event
   * nguồn "repair_ticket" thay vì dòng cash thô — 1 event = đúng 1 dòng cash
   * (idemKey `pe:<paymentId>`), theo đúng mẫu v6 của đơn.
   */
  paymentEvents?: PaymentEvent[];
  /**
   * Khóa chống trả máy trùng (13/12): key của lần trả máy gần nhất + thời
   * điểm — retry cùng key trong 10 phút trả nguyên trạng, không ghi thêm
   * tiền/kho (phủ cả trường hợp `cong_no` 0đ không sinh event).
   */
  returnIdemKey?: string;
  returnIdemAt?: number;
  payOrderId?: string | null;
  cashId?: string | null;
  pinUsedIds?: string[] | null;
  partUsedIds?: string[] | null;
  cancelledAt?: number;
  cancelReason?: string;
  cancelledBy?: string;
  refundAmount?: number;
  refundMethod?: string;
  refundDate?: string;
  refundedAt?: number;
  refundCashId?: string | null;
  priceBeforeCancel?: number;
  totalCollected?: number;
  totalRefunded?: number;
  remainingAmount?: number;
  retainedAmount?: number;
  refundedParts?: Array<{ productId: string | null; name: string; qty: number; note?: string }>;
  /**
   * Nhiều máy trên 1 phiếu (12/12, demo phiếu nhiều máy). Phiếu cũ không có
   * trường này → đọc qua `ticketMachines()` (suy ra 1 máy từ trường legacy).
   * Trường tổng hợp (parts/laborFee/price/costTotal/model/imei/...) trên
   * phiếu vẫn là gộp từ mọi máy — mọi logic tiền/kho/đơn/nợ chạy trên đó.
   */
  machines?: TicketMachine[];
  rev: number;
}

/** Chuẩn hóa 1 linh kiện thô thành TicketPart; tên trống → null (bỏ dòng). */
export function normalizeTicketPart(raw: unknown): TicketPart | null {
  if (typeof raw !== "object" || raw === null) return null;
  const p = raw as Record<string, unknown>;
  const name = typeof p.name === "string" ? p.name.trim() : "";
  if (!name) return null;
  const productId =
    typeof p.productId === "string" && p.productId.trim() ? p.productId.trim() : null;
  const isWarehouse = p.src === "kho" || (p.src !== "ngoai" && productId !== null);
  return {
    id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : undefined,
    name,
    cost: Math.max(0, toIntVnd(p.cost)),
    sale: Math.max(0, toIntVnd(p.sale)),
    productId: isWarehouse ? productId : null,
    src: isWarehouse ? "kho" : "ngoai",
  };
}

/** Chuẩn hóa 1 máy thô; model trống/không phải object → null. */
export function normalizeTicketMachine(raw: unknown, fallbackId: string): TicketMachine | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  const model = typeof m.model === "string" ? m.model.trim() : "";
  if (!model) return null;
  const parts: TicketPart[] = Array.isArray(m.parts)
    ? m.parts.map((p) => normalizeTicketPart(p)).filter((p): p is TicketPart => p !== null)
    : [];
  return {
    id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : fallbackId,
    model,
    imei: typeof m.imei === "string" ? m.imei.trim() : "",
    unlockPassword: typeof m.unlockPassword === "string" ? m.unlockPassword.trim() : "",
    intake: typeof m.intake === "string" ? m.intake.trim() : "",
    date: isYmd(m.date) ? m.date : todayYmd(),
    slipDate: typeof m.slipDate === "string" && isYmd(m.slipDate) ? m.slipDate : undefined,
    parts,
    laborFee: Math.max(0, toIntVnd(m.laborFee)),
    warrantyMonths: Math.max(0, toIntVnd(m.warrantyMonths)),
    warrantyTest7: Boolean(m.warrantyTest7),
    warrantyUntil: isYmd(m.warrantyUntil) ? m.warrantyUntil : null,
  };
}

/**
 * Lấy danh sách máy của 1 phiếu. Phiếu cũ không có `machines` → suy ra đúng
 * 1 máy từ trường legacy (model/imei/parts/laborFee/warranty/date) — phiếu
 * cũ hiển thị/làm việc như 1 máy, không mất dữ liệu. `forceLegacy: true`
 * thì luôn suy từ trường tổng hợp (dùng khi sửa kiểu legacy trên phiếu đã
 * có machines để machines không lệch tiền/linh kiện).
 */
export function ticketMachines(t: RepairTicket, opts?: { forceLegacy?: boolean }): TicketMachine[] {
  if (!opts?.forceLegacy && Array.isArray(t.machines) && t.machines.length > 0) return t.machines;
  return [
    {
      id: `legacy_${t.id}`,
      model: t.model,
      imei: t.imei || "",
      unlockPassword: t.unlockPassword || "",
      intake: t.intake || "",
      date: isYmd(t.date) ? t.date : todayYmd(),
      parts: t.parts ?? [],
      laborFee: toIntVnd(t.laborFee),
      warrantyMonths: toIntVnd(t.warrantyMonths),
      warrantyTest7: Boolean(t.warrantyTest7),
      warrantyUntil: t.warrantyUntil ?? null,
    },
  ];
}

/** Tổng tiền 1 máy: giá gốc linh kiện + giá thay linh kiện + tiền công. */
export function ticketMachineTotals(m: Pick<TicketMachine, "parts" | "laborFee">): {
  partsCost: number;
  partsSale: number;
  laborFee: number;
  total: number;
} {
  const partsCost = ticketPartsCost(m.parts);
  const partsSale = ticketPartsSale(m.parts);
  const laborFee = toIntVnd(m.laborFee);
  return { partsCost, partsSale, laborFee, total: partsSale + laborFee };
}

/** Tổng toàn phiếu: số máy + tổng từng máy + tổng giá gốc + tổng giá trị phiếu. */
export function ticketMachinesGrandTotals(machines: readonly TicketMachine[]): {
  machineCount: number;
  partsCost: number;
  partsSale: number;
  laborFee: number;
  total: number;
} {
  let partsCost = 0;
  let partsSale = 0;
  let laborFee = 0;
  let total = 0;
  for (const m of machines) {
    const t = ticketMachineTotals(m);
    partsCost += t.partsCost;
    partsSale += t.partsSale;
    laborFee += t.laborFee;
    total += t.total;
  }
  return { machineCount: machines.length, partsCost, partsSale, laborFee, total };
}

export interface CashEntry {
  id: string;
  kind: CashKind;
  amount: number;
  method: string;
  note: string;
  date: string; // YYYY-MM-DD
  category?: CashCategory;
  orderId?: string | null;
  orderPaymentId?: string | null;
  ticketId?: string | null;
  ticketPaymentId?: string | null;
  idemKey?: string;
  createdAt: number;
}

export interface StoreBankInfo {
  bin: string;
  account: string;
  name: string;
}

/**
 * STK mẫu trong seed dataset (14/12, điều tra STK mất khi chuyển máy chủ
 * 07/12): file sao lưu không mang bank nên dataset Tiệm Máy mang số mẫu
 * này và QR tạo từ số mẫu. 1 implementation duy nhất: seed dùng hằng này,
 * guard QR/chép STK nhận diện đúng nó là "chưa cài STK thật".
 */
export const SEED_STORE_BANK: StoreBankInfo = {
  bin: "970422",
  account: "0901234567",
  name: "TIEM MAY STORE",
};

/** Bank đã cấu hình thật chưa: đủ BIN 6 số + STK 6–20 số + tên chủ TK,
 * và không phải STK mẫu seed. Chưa cấu hình thật thì tuyệt đối không
 * hiện VietQR / nút Chép STK (tiền khách không được vào số mẫu). */
export function isConfiguredStoreBank(
  bank: StoreBankInfo | null | undefined,
): bank is StoreBankInfo {
  if (!bank) return false;
  const bin = String(bank.bin || "").trim();
  const account = String(bank.account || "").replace(/\s+/g, "");
  const name = String(bank.name || "").trim();
  if (!/^\d{6}$/.test(bin)) return false;
  if (!/^\d{6,20}$/.test(account)) return false;
  if (!name) return false;
  if (bin === SEED_STORE_BANK.bin && account === SEED_STORE_BANK.account) return false;
  return true;
}

/** Nháp giỏ Bot riêng (26/12): nằm trong dataset chung để Windows/APK
 * nhận diện; chỉ là nháp — chưa trừ kho, chưa ghi quỹ, chưa tạo nợ.
 * Giá/tổng do server tính lại từ kho, Bot không gửi giá. */
/** Nháp khách chờ quá 7 ngày tự hết hạn (không xóa lịch sử) — một luật
 * dùng chung server + hộp yêu cầu app chính (checker N1 26/12). */
export const BOT_DRAFT_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;

export interface BotCartDraft {
  id: string;
  /** Khóa của lần tạo nháp — cập nhật nháp KHÔNG ghi đè khóa này. */
  idempotencyKey: string;
  /** Mọi khóa từng gửi cho nháp này kèm vân tay nội dung lúc gửi:
   * retry khóa cũ (mất mạng) trả đúng nháp cũ, không tạo nháp open trùng. */
  keyHistory?: Array<{ key: string; sig: string }>;
  source: "android-bot" | "bot-rieng";
  status: "open" | "consumed" | "cancelled" | "expired";
  items: Array<{ productId: string; sku: string; name: string; kind: string; qty: number; price: number }>;
  total: number;
  /** Khách Bot riêng ghi để tiệm liên hệ xác nhận (nháp cũ không có). */
  customerName?: string;
  customerPhone?: string;
  cartSessionId?: string;
  /** Nháp chưa thu đồng nào; app chính xác nhận checkout mới thu tiền. */
  paid?: number;
  orderId?: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Phiếu nháp khách gửi từ app Bot riêng (26/12): nằm dataset chung để
 * Android + Windows nhận diện; chưa phải phiếu thật, chưa xuất kho/ghi
 * tiền/tạo nợ. Giá dự kiến do server tính lại từ kho tại lúc gửi. */
export interface BotTicketDraft {
  id: string;
  idempotencyKey: string;
  keyHistory?: Array<{ key: string; sig: string }>;
  source: "bot-rieng";
  status: "open" | "consumed" | "cancelled" | "expired";
  customerName: string;
  customerPhone: string;
  model: string;
  imei: string;
  fault: string;
  condition: string;
  templateId: string;
  template: {
    id: string;
    label: string;
    parts: Array<{ sku: string; name: string; where: string; price: number; productId?: string | null }>;
    labor: number;
    discount: number;
    warranty: string;
    test: string;
  };
  subtotal: number;
  total: number;
  paid: number;
  ticketId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface StoreDataset {
  rev: number;
  storeId: string;
  storeName: string;
  bank: StoreBankInfo;
  products: Product[];
  orders: Order[];
  tickets: RepairTicket[];
  cash: CashEntry[];
  botDrafts?: BotCartDraft[];
  botTicketDrafts?: BotTicketDraft[];
  tomb?: Record<string, number | string>;
}

// ============================================================================
// 2. HẰNG SỐ & NHÃN TIẾNG VIỆT
// ============================================================================

export const PRODUCT_KIND_LABELS: Record<ProductKind, string> = {
  may_iphone: "iPhone",
  may_android: "Android",
  pin: "Pin",
  linh_kien: "Linh kiện",
  phu_kien: "Phụ kiện",
  cuong_luc: "Cường lực",
  sim: "SIM",
  dich_vu: "Dịch vụ",
};

// Việc 1 (08/12): nhãn loại cường lực từ trường `type` của dữ liệu cũ
// (sao lưu 07/12): "thuong" = thường, "cnt" = chống nhìn trộm.
// Không phân biệt hoa/thường; lạ/trống -> "" (không hiện gì).
export const CUONG_LUC_TYPE_LABELS: Record<string, string> = {
  thuong: "Thường",
  cnt: "Chống nhìn trộm",
};

export function cuongLucTypeLabel(type: string | undefined | null): string {
  if (!type) return "";
  return CUONG_LUC_TYPE_LABELS[String(type).trim().toLowerCase()] ?? "";
}

// Sửa V1 (08/12, CHK-V1-01): chuẩn hóa `type` cường lực về "thuong"/"cnt".
// Món không có type / giá trị lạ -> undefined (không ép, để trống như cũ).
export function normalizeCuongLucType(type: string | undefined | null): "thuong" | "cnt" | undefined {
  if (!type) return undefined;
  const t = String(type).trim().toLowerCase();
  return t === "thuong" || t === "cnt" ? t : undefined;
}

// Đợt 20/12 (+ Thêm cường lực): validate dùng CHUNG form Bán nhanh +
// server upsertProduct (1 luật 1 implementation). Trả câu lỗi tiếng Việt
// hoặc null. Chỉ áp cường lực; món khác giữ luật cũ. Trùng hệt
// tên+model+loại (chuẩn hóa dấu/hoa/khoảng trắng) bị chặn để không sinh
// 2 món y hệt; sửa chính món đó (editingId) thì qua. Dữ liệu cũ trùng
// sẵn không bị gộp/xóa — chỉ chặn tạo/sửa thành trùng mới.
// Vòng 2 (checker Vừa1): món cũ THIẾU type (25 món thật) trùng tên+model
// coi là trùng bất kể loại chọn — không biết nó là Thường hay Chống nhìn
// trộm nên thêm nữa là sinh món y hệt; gợi sửa món đó + bổ sung loại.
// Giá phải là số nguyên đồng (Nhẹ7): API gửi 0.9 từng lưu thành món 0đ
// qua toIntVnd cắt cụt.
export function validateCuongLucInput(
  input: { name: string; model?: string; type?: string; cost: number; price: number },
  existing: readonly Pick<Product, "id" | "kind" | "name" | "model" | "type">[],
  editingId?: string,
): string | null {
  const name = String(input.name || "").trim();
  if (!name) return "Vui lòng nhập tên cường lực.";
  const model = String(input.model || "").trim();
  if (!model) return "Vui lòng nhập model máy cho cường lực (VD: iPhone 13).";
  const type = normalizeCuongLucType(input.type);
  if (!type) return "Vui lòng chọn loại cường lực: Thường hoặc Chống nhìn trộm.";
  if (!Number.isFinite(input.cost) || !Number.isInteger(input.cost)) return "Giá gốc cường lực phải là số nguyên đồng.";
  if (input.cost < 0) return "Giá gốc cường lực không được âm.";
  if (!Number.isFinite(input.price) || !Number.isInteger(input.price)) return "Giá khách cường lực phải là số nguyên đồng.";
  if (input.price <= 0) return "Giá khách cường lực phải lớn hơn 0.";
  if (input.price < input.cost) return "Giá khách cường lực không được thấp hơn giá gốc.";
  const key = (n: string, m: string) =>
    [n, m].map((s) => normalizeText(s).replace(/\s+/g, " ")).join("|");
  const mine = key(name, model);
  const dup = existing.find((p) => {
    if (p.kind !== "cuong_luc" || p.id === editingId) return false;
    if (key(p.name, p.model || "") !== mine) return false;
    const existingType = normalizeCuongLucType(p.type);
    // Món cũ thiếu type: trùng bất kể loại đang chọn (Vừa1 vòng 2).
    return existingType === undefined || existingType === type;
  });
  if (dup) {
    if (normalizeCuongLucType(dup.type) === undefined) {
      return `Đã có cường lực "${dup.name}" · ${dup.model} (chưa ghi loại) trong Bán nhanh. Hãy sửa món đó và bổ sung loại thay vì thêm trùng.`;
    }
    return `Đã có cường lực "${dup.name}" · ${dup.model} · ${cuongLucTypeLabel(type)} trong Bán nhanh. Hãy sửa món đó thay vì thêm trùng.`;
  }
  return null;
}

// Việc 2 (08/12, sửa 17/12 theo demo Kho/Bán nhanh): nhóm con phụ kiện
// theo TÊN (không thêm trường nhóm, không đổi dữ liệu). Dùng
// normalizeText sẵn có (không dấu, thường). Thứ tự nhóm: 1 Dây sạc ->
// 2 Bộ sạc -> 3 Củ sạc -> 4 Tai nghe -> 5 Sạc dự phòng -> 6 SIM -> 7 Khác.
export type AccessoryGroup =
  | "Dây/Cáp"
  | "Bộ sạc"
  | "Củ sạc"
  | "Tai nghe"
  | "Sạc dự phòng"
  | "SIM"
  | "Khác";

export const ACCESSORY_GROUP_ORDER: Record<AccessoryGroup, number> = {
  "Dây/Cáp": 1,
  "Bộ sạc": 2,
  "Củ sạc": 3,
  "Tai nghe": 4,
  "Sạc dự phòng": 5,
  SIM: 6,
  "Khác": 7,
};

export function accessoryGroupOf(product: Pick<Product, "name">): AccessoryGroup {
  const n = normalizeText(product.name);
  if (
    n.includes("sac du phong") ||
    n.includes("pin du phong") ||
    n.includes("power bank") ||
    n.includes("powerbank")
  ) {
    return "Sạc dự phòng";
  }
  if (
    n.includes("day") ||
    n.includes("cap sac") ||
    n.startsWith("usb") ||
    n.includes("lightning") ||
    n.includes("type-c") ||
    n.includes("type c")
  ) {
    return "Dây/Cáp";
  }
  if (n.includes("bo sac")) return "Bộ sạc";
  if (n.includes("cu sac") || n.includes("adapter")) return "Củ sạc";
  if (n.includes("tai nghe")) return "Tai nghe";
  if (/(^|[^a-z0-9])sim(?=$|[^a-z0-9])/.test(n)) return "SIM";
  return "Khác";
}

// Sort dùng chung cho phụ kiện ở cả 2 màn (Bán nhanh + Kho): nhóm theo
// thứ tự 1→7, trong nhóm sort theo tên (localeCompare vi, numeric) rồi SKU.
export function compareAccessories(a: Product, b: Product): number {
  return (
    ACCESSORY_GROUP_ORDER[accessoryGroupOf(a)] - ACCESSORY_GROUP_ORDER[accessoryGroupOf(b)] ||
    a.name.localeCompare(b.name, "vi", { numeric: true }) ||
    a.sku.localeCompare(b.sku, "vi")
  );
}

// Sửa 09/12 (OTA 2228 không đổi thứ tự): sort phụ kiện GIỮ ĐÚNG VỊ TRÍ
// các món khác — chỉ sắp lại dãy con phụ kiện ngay tại các vị trí cũ của
// nó, bằng cùng compareAccessories. Lý do: comparator cũ trả 0 cho mọi
// cặp khác loại nên KHÔNG phải thứ tự toàn phần (a~b, b~c nhưng a<c) —
// kết quả phụ thuộc engine sort (V8 TimSort / Hermes merge sort) và thứ
// tự dữ liệu, có thể lặng lẽ không đổi hoặc xáo trộn. Hàm này là thứ tự
// toàn phần xác định trên mọi engine: món khác loại giữ nguyên vị trí
// tuyệt đối, phụ kiện xếp nhóm 1→7 trong các vị trí đó.
export function sortAccessoriesInPlace<T extends Product>(list: T[]): T[] {
  const slots: number[] = [];
  const acc: T[] = [];
  list.forEach((p, i) => {
    if (p.kind === "phu_kien") {
      slots.push(i);
      acc.push(p);
    }
  });
  acc.sort(compareAccessories);
  slots.forEach((pos, j) => {
    list[pos] = acc[j];
  });
  return list;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  tien_mat: "Tiền mặt",
  chuyen_khoan: "Chuyển khoản",
};

export const TICKET_STATUS_LIST: TicketStatus[] = [
  "nhan_may",
  "dang_kiem_tra",
  "cho_linh_kien",
  "dang_sua",
  "sua_xong",
  "da_tra",
  "cancelled",
];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  nhan_may: "Nhận máy",
  dang_kiem_tra: "Đang kiểm tra",
  cho_linh_kien: "Chờ linh kiện",
  dang_sua: "Đang sửa",
  sua_xong: "Đã sửa xong",
  da_tra: "Đã trả máy",
  cancelled: "Đã hủy",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  paid: "Đã thanh toán",
  // "Trả một phần" là HÀNH ĐỘNG trả tiền, không phải trạng thái đơn:
  // đơn vẫn còn tiền chưa thu thì trạng thái là "Còn nợ" (09/12).
  partial: "Còn nợ",
  cancelled: "Đã hủy",
  // v6 (09/12): "Đã hoàn tiền" → "Đã hoàn đủ" (chip hàng 2 màn Đơn hàng).
  refunded: "Đã hoàn đủ",
};

export const CASH_CATEGORY_LABELS: Record<CashCategory, string> = {
  operating: "Chi phí hoạt động",
  inventory_purchase: "Nhập hàng",
  capital: "Vốn bổ sung",
  other: "Thu / chi khác",
};

export const CONDITION_TAGS = [
  "Máy bình thường",
  "Máy rơi vỡ",
  "Máy vào nước",
  "Mất nguồn",
  "Màn hình vỡ",
  "Cảm ứng liệt",
  "Pin chai/phồng",
  "Không sạc được",
  "Loa/mic lỗi",
  "Camera lỗi",
  "Lỗi phần mềm",
  "Khác",
] as const;

export const ACCOMPANYING_ACCESSORIES = [
  "Không có",
  "Sạc",
  "Cáp sạc",
  "Ốp lưng",
  "Thẻ nhớ",
  "SIM",
  "Khác",
] as const;

export const REPAIR_DIRECTIONS = ["Thay linh kiện", "Kiểm tra", "Sửa chữa"] as const;

export const MIN_PRICE_FOR_WARRANTY = 150_000;
export const MAX_TEMP_QTY_PER_ORDER = 99;
export const MIN_FILTER_YEAR = 2026;

export const WARRANTY_CHIPS = [
  { id: "none", months: 0, label: "Không BH" },
  { id: "m1", months: 1, label: "1 tháng" },
  { id: "m3", months: 3, label: "3 tháng" },
  { id: "m6", months: 6, label: "6 tháng" },
  { id: "m12", months: 12, label: "12 tháng" },
] as const;

// ============================================================================
// 3. TIỆN ÍCH SỐ TIỀN VNĐ, NGÀY GIỜ VIỆT NAM & CHUẨN HÓA CHUỖI
// ============================================================================

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function toIntVnd(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

export function formatVnd(value: unknown): string {
  const n = Math.round(Number(value) || 0);
  if (!Number.isFinite(n)) return "0đ";
  const clamped = Math.max(-Number.MAX_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, n));
  const absStr = Math.abs(clamped)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (clamped < 0 ? "-" : "") + absStr + "đ";
}

/**
 * Lam tron HIEN THI (23/12, prompt Manus): chi dung o card tong So quy +
 * tong quan Dashboard, tron den 100d (9.595d -> ~9.600d) de de doc.
 * KHONG doi PaymentEvent/so quy/lai/no that; chi tiet van formatVnd
 * chinh xac. So da tron san thi khong co dau ~.
 */
export function formatVndRoundedDisplay(value: unknown): string {
  const n = Math.round(Number(value) || 0);
  const rounded = Math.round(n / 100) * 100;
  return (rounded !== n ? "\u2248" : "") + formatVnd(rounded);
}

/**
 * Ghi no bat ten hoac SDT (23/12, prompt Manus): checkout con no > 0 ma
 * khong co ten lan SDT thi chan bang cau tieng Viet, giu nguyen du lieu
 * gio. Dung chung client (chan truoc) + server checkoutOrder (chot cuoi).
 * Du lieu cu khong xoa/sua; thu du (con no 0) khong bat.
 */
export function debtIdentityError(
  customerName: unknown,
  customerPhone: unknown,
  remainingDebt: number,
): string {
  if (!(remainingDebt > 0)) return "";
  if (String(customerName ?? "").trim() || String(customerPhone ?? "").trim()) return "";
  return "Ghi nợ phải có tên khách hoặc số điện thoại. Hãy nhập tên hoặc SĐT khách rồi thanh toán lại — giỏ hàng vẫn được giữ nguyên.";
}

export function formatMoneyInput(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const raw = String(value);
  const neg = raw.trim().startsWith("-");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  return (neg ? "-" : "") + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function parseMoneyInput(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const raw = String(value);
  const neg = raw.trim().startsWith("-");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  const n = Number(digits.length > 15 ? digits.slice(0, 15) : digits);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

export function isYmd(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function ymdVN(value: unknown): string | null {
  if (typeof value === "string" && isYmd(value)) return value;
  let ms: number | undefined;
  if (typeof value === "number") ms = value;
  else if (value instanceof Date) ms = value.getTime();
  else if (typeof value === "string" && /^\d+$/.test(value.trim())) ms = Number(value.trim());
  else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:/.test(value)) {
    ms = Date.parse(value.replace(" ", "T"));
  } else return null;
  if (ms === undefined || !Number.isFinite(ms)) return null;
  const d = new Date(ms + VN_OFFSET_MS);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function todayYmd(): string {
  return ymdVN(Date.now())!;
}

export function addMonthsYmd(ymd: string, months: number): string | null {
  if (!isYmd(ymd) || !Number.isInteger(months) || months <= 0) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function addDaysYmd(ymd: string, days: number): string | null {
  if (!isYmd(ymd) || !Number.isFinite(days)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + Math.trunc(days))).toISOString().slice(0, 10);
}

export function formatDisplayDate(ymd: string | null | undefined): string {
  if (!ymd || !isYmd(ymd)) return "—";
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

// Ngày tiếp nhận phiếu: cho ghi bù ngày quá khứ (hôm qua nhận máy mà quên
// ghi, hôm sau mới ghi), chỉ chặn ngày tương lai. So sánh chuỗi YMD =
// so sánh ngày nên không cần parse Date (tránh lệch múi giờ).
// Trả về null khi hợp lệ, câu tiếng Việt khi không hợp lệ.
export function validateIntakeDate(ymd: string, today: string = todayYmd()): string | null {
  const v = ymd.trim();
  if (!isYmd(v)) return "Ngày tiếp nhận không đúng định dạng YYYY-MM-DD.";
  if (v > today) return "Ngày tiếp nhận không được là ngày tương lai.";
  return null;
}

// Ngày trả được phép TRÙNG ngày tiếp nhận (trả >= nhận) — cùng luật server
// cũ setTicketStatus (server.js:1988 chỉ chặn rd < t.date, bằng nhau thì qua).
export function isReturnDateOnOrAfterIntake(returnYmd: string, intakeYmd: string): boolean {
  if (!isYmd(returnYmd) || !isYmd(intakeYmd)) return false;
  return returnYmd >= intakeYmd;
}

export function normalizeText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function stripDiacritics(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export function digitsOnly(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

export function normalizePhone(value: unknown): string {
  let p = digitsOnly(value);
  if (p.startsWith("00")) p = p.slice(2);
  if (p.startsWith("84")) {
    if (p.length === 12 && p[2] === "0") return "0" + p.slice(3);
    if (p.length === 11) return "0" + p.slice(2);
    return p;
  }
  if (p.length === 9 && /^[35789]/.test(p)) return "0" + p;
  return p;
}

export function matchesSearch(haystack: unknown, query: string): boolean {
  const q = normalizeText(query);
  if (!q) return true;
  if (normalizeText(haystack).includes(q)) return true;
  const compact = q.replace(/[\s().-]+/g, "");
  if (!/^\+?\d+$/.test(compact)) return false;
  const qDigits = digitsOnly(q);
  const hayDigits = digitsOnly(haystack);
  if (!qDigits || !hayDigits) return false;
  return hayDigits.includes(qDigits) || normalizePhone(hayDigits).includes(normalizePhone(qDigits));
}

// ============================================================================
// 4. LUẬT SẢN PHẨM, GIỎ HÀNG, GIẢM GIÁ, BẢO HÀNH & VIETQR
// ============================================================================

export function isPhoneKind(kind: string): boolean {
  return kind === "may_iphone" || kind === "may_android";
}

export function isTempQtyKind(kind: string): boolean {
  return kind === "cuong_luc" || kind === "sim";
}

export function isStockTracked(kind: string): boolean {
  return !isTempQtyKind(kind) && kind !== "dich_vu";
}

export function productUnitCost(p: Pick<Product, "cost" | "costIncludesParts" | "parts">): number {
  const base = toIntVnd(p.cost);
  if (p.costIncludesParts) return base;
  const partsCost = (p.parts ?? []).reduce((s, x) => s + toIntVnd(x.cost), 0);
  return base + partsCost;
}

export function isProductSellable(p: Product | null | undefined): boolean {
  if (!p) return false;
  if (p.kind === "pin") return false; // Pin chỉ bán qua phiếu sửa
  // Máy đã bán / tồn 0 không bán lại được (18/12: bán nợ còn nợ vẫn là
  // đã bán — qty 0 dù status còn trong_kho ở dữ liệu cũ cũng ẩn).
  if (isPhoneKind(p.kind))
    return p.status === "trong_kho" && toIntVnd(p.qty) > 0 && toIntVnd(p.price) > 0;
  if (!(toIntVnd(p.price) > 0)) return false;
  if (isTempQtyKind(p.kind) || p.kind === "dich_vu") return true;
  if (p.status === "da_ban" || p.status === "het_hang") return false;
  return toIntVnd(p.qty) > 0;
}

/**
 * Món có hiện ở Kho hàng không (18/12, anh báo máy đã bán còn nợ vẫn
 * hiện ở Kho): chỉ điện thoại đã bán / tồn 0 mới ẩn khỏi Kho (nợ vẫn ở
 * Đơn/Khách/Dashboard/Sổ quỹ, không mất) — máy hiện khi qty > 0 và chưa
 * da_ban (het_hang còn qty 1 ở dữ liệu cũ vẫn hiện để quản lý); cường
 * lực ẩn Kho theo luật cũ (bán nhanh quản riêng); mọi món còn lại
 * (phụ kiện/linh kiện/pin/SIM/dịch vụ) hiện Kho để Nhập thêm/quản lý
 * như luật cũ bất kể da_ban/het_hang/tồn 0 ở dữ liệu cũ/import — Bán
 * nhanh giữ luật bán được riêng ở isProductSellable. Hồi tồn khi hủy
 * đơn/trả hàng đặt lại trong_kho + qty > 0 nên máy hiện lại đúng luật
 * này. Dùng chung: Kho hàng + tìm kiếm toàn cục + badge Kho Windows.
 */
export function isInventoryVisible(p: Product | null | undefined): boolean {
  if (!p) return false;
  if (p.kind === "cuong_luc") return false;
  if (isPhoneKind(p.kind)) return toIntVnd(p.qty) > 0 && p.status !== "da_ban";
  return true;
}

export function maxCartQty(p: Product): number {
  if (isPhoneKind(p.kind)) return 1;
  if (isTempQtyKind(p.kind)) return MAX_TEMP_QTY_PER_ORDER;
  if (p.kind === "dich_vu") return MAX_TEMP_QTY_PER_ORDER;
  return Math.max(0, toIntVnd(p.qty));
}

export function isWarrantyEligible(kind: string, unitPrice: number): boolean {
  if (isTempQtyKind(kind) || kind === "dich_vu") return false;
  return toIntVnd(unitPrice) >= MIN_PRICE_FOR_WARRANTY;
}

export function resolveWarranty(id: string | undefined, kind: string, unitPrice: number): WarrantyInfo {
  if (!isWarrantyEligible(kind, unitPrice)) {
    return { id: "none", months: 0, touch: false, label: "Không bảo hành" };
  }
  const map: Record<string, number> = { m1: 1, m3: 3, m6: 6, m12: 12 };
  const months = id && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : 0;
  if (months > 0) {
    return { id: id!, months, touch: false, label: `BH ${months} tháng` };
  }
  return { id: "none", months: 0, touch: false, label: "Không bảo hành" };
}

/**
 * Giảm giá chung trên một cơ sở (base) bất kỳ: có máy thì base là tổng máy,
 * không máy thì base là toàn giỏ phụ kiện/dịch vụ. Cap theo base, % cap 100,
 * VNĐ nguyên; trả undefined khi base/input <= 0.
 */
export function calcCartDiscount(
  mode: DiscountMode,
  input: number,
  base: number,
): OrderDiscount | undefined {
  const pt = Math.max(0, toIntVnd(base));
  if (pt <= 0 || !Number.isFinite(input) || input <= 0) return undefined;
  const amount =
    mode === "percent"
      ? Math.min(pt, Math.round((pt * Math.min(100, input)) / 100))
      : Math.min(pt, Math.trunc(input));
  if (amount <= 0) return undefined;
  return { mode, input, amount, phoneSubtotal: pt };
}

export function calcPhoneDiscount(
  mode: DiscountMode,
  input: number,
  phoneSubtotal: number,
): OrderDiscount | undefined {
  return calcCartDiscount(mode, input, phoneSubtotal);
}

/**
 * Số tiền thu TỐI THIỂU lúc checkout (15/12, fix giỏ trộn 2053): phụ kiện /
 * dịch vụ (kể cả dịch vụ ngoài kho) phải thu đủ 100%, chỉ phần điện thoại /
 * phiếu sửa mới được ghi nợ. Một implementation duy nhất cho client
 * (sales.tsx khóa ô thu) + server (tiemmay-store chốt cuối).
 * Giữ luật giảm giá hiện hành:
 * - Có máy: giảm chỉ tính trên phần máy → phần PK/DV thu đủ số gross.
 * - Không máy: giảm tính trên toàn giỏ phiếu+PK/DV → phần PK/DV thu đủ số
 *   SAU giảm theo tỷ lệ của nó trong cơ sở giảm (giỏ chỉ PK/DV: thu đủ
 *   tổng sau giảm như luật cũ).
 */
export function minimumCheckoutPaidAmount(parts: {
  phoneSubtotal: number;
  ticketSubtotal: number;
  accessorySubtotal: number;
  discountAmount: number;
  /** Phan phieu nam trong co so giam gia (22/12 vong 2): phieu da co don
   * song con no khong duoc giam gia gio moi nen khong tinh vao co so nay;
   * mac dinh = ticketSubtotal (luat cu). */
  discountBaseTicketSubtotal?: number;
}): number {
  const phone = Math.max(0, toIntVnd(parts.phoneSubtotal));
  const ticket = Math.max(0, toIntVnd(parts.discountBaseTicketSubtotal ?? parts.ticketSubtotal));
  const accessory = Math.max(0, toIntVnd(parts.accessorySubtotal));
  const discount = Math.max(0, toIntVnd(parts.discountAmount));
  if (accessory <= 0) return 0;
  if (phone > 0) return accessory;
  const base = ticket + accessory;
  if (base <= 0 || discount <= 0) return accessory;
  const discountOnAccessory = Math.round((discount * accessory) / base);
  return Math.max(0, accessory - discountOnAccessory);
}

export function percentFromAmount(amount: number, total: number): number {
  if (!(total > 0) || !(amount > 0)) return 0;
  return Math.round((amount / total) * 1000) / 10;
}

export function amountFromPercent(percent: number, total: number): number {
  if (!(total > 0) || !(percent > 0)) return 0;
  return Math.min(total, Math.round((total * percent) / 100));
}

/**
 * Nội dung chuyển khoản cho VietQR (demo POS v1 + v2.0, cứng hóa 13/12 đợt v2.0):
 * - Tiền tố theo loại: "DV" khi toàn bộ món là dịch vụ, còn lại "PK".
 * - In hoa, bỏ dấu, lọc ký tự lạ (chỉ giữ A-Z 0-9 khoảng trắng và "-").
 * - Cắt 42 ký tự, không cắt dở từ; kèm tiền " - 120K" khi có tổng tiền.
 * - Không có món nào → trả về ref (mã đơn) như cũ.
 */
export function buildTransferContent(
  items: Array<{ kind?: string; name?: string }>,
  ref: string,
  total?: number,
): string {
  const list = items || [];
  const names = list.map((it) => String(it?.name || "").trim()).filter(Boolean);
  if (!names.length) return ref || "TIEMMAY";
  const allService = list.filter((it) => String(it?.name || "").trim()).every((it) => it.kind === "dich_vu");
  const prefix = allService ? "DV" : "PK";
  const plain = stripDiacritics(`${prefix} - ${names.join(" - ")}`)
    .toUpperCase()
    .replace(/[^A-Z0-9 \-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  let out = plain.slice(0, 42);
  if (plain.length > 42 && plain[42] !== " " && out[41] !== " ") {
    out = out.replace(/\s+\S*$/, "");
  }
  out = out.replace(/-+$/, "").trim();
  const amount = Math.max(0, toIntVnd(total ?? 0));
  if (amount > 0) {
    out = `${out} - ${Math.round(amount / 1000)}K`;
  }
  return out || ref;
}

/** Rút gọn mã đơn dài trên thẻ: ≤ 10 ký tự giữ nguyên, dài hơn → "#..." + 6 ký tự cuối (demo v2.0). */
export function formatShortOrderCode(code: string): string {
  const s = String(code || "");
  return s.length <= 10 ? s : `#...${s.slice(-6)}`;
}

export function buildVietQrImageUrl(
  bank: StoreBankInfo | null | undefined,
  amount: number,
  addInfo: string,
): string | null {
  // Chặn QR số mẫu (14/12): bank seed/chưa cấu hình thật → không tạo QR.
  if (!isConfiguredStoreBank(bank) || amount <= 0) return null;
  const params = new URLSearchParams({
    amount: String(Math.max(0, Math.trunc(amount))),
    addInfo: addInfo.slice(0, 50),
    accountName: bank.name || "",
  });
  return `https://img.vietqr.io/image/${encodeURIComponent(bank.bin)}-${encodeURIComponent(bank.account)}-compact2.png?${params.toString()}`;
}

export function generateShortSku(input: { kind: ProductKind; name: string; model?: string; brand?: string }): string {
  const clean = (s: string) =>
    stripDiacritics(s)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  const m = clean(input.model || input.name)
    .replace(/IPHONE/g, "IP")
    .replace(/PROMAX/g, "PM")
    .replace(/PRO/g, "P");
  switch (input.kind) {
    case "may_iphone":
    case "may_android":
      return `M-${m.slice(0, 12) || "DEV"}`;
    case "pin":
      return `PIN-${m.replace(/^PIN/, "").slice(0, 10) || "GEN"}`;
    case "linh_kien":
      return `LK-${clean(input.name).slice(0, 10) || "PART"}`;
    default:
      return `PK-${clean(input.name).slice(0, 10) || "ITEM"}`;
  }
}

// SKU tự điền mã ngắn, chống trùng (09/12, đợt sku-dinh-dang-0912):
// base = `generateShortSku` đã có sẵn (cùng hàm server dùng làm fallback
// khi lưu ở tiemmay-store.ts:2490 — 1 luật = 1 implementation); trùng thì
// thêm hậu tố -2/-3… tới khi không trùng. Hết 10000 lần thử thì trả "" để
// form để trống + báo toast (vẫn lưu được nhờ fallback server).
export function generateUniqueShortSku(
  input: { kind: ProductKind; name: string; model?: string; brand?: string },
  usedSkus: Iterable<string>,
): string {
  // Vòng 2 (Nhẹ3): SKU trùng không phân biệt hoa thường ở server, nên
  // so mã đã dùng dạng chữ thường — mã gốc bị chiếm dạng "pk-…" thì
  // phải nhảy hậu tố, không sinh lại "PK-…" rồi kẹt lưu trùng SKU.
  const used = new Set([...usedSkus].map((s) => String(s).trim().toLowerCase()));
  const base = generateShortSku(input);
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; n <= 10000; n++) {
    const code = `${base}-${n}`;
    if (!used.has(code.toLowerCase())) return code;
  }
  return "";
}

// ============================================================================
// 5. LIÊN KẾT PHIẾU ↔ ĐƠN (CHỈ LINK TƯỜNG MINH, KHÔNG ĐOÁN MÒ)
// ============================================================================

export function isOrderVoided(o: Pick<Order, "status"> | null | undefined): boolean {
  return !!o && (o.status === "cancelled" || o.status === "refunded");
}

export function orderOriginYmd(o: Pick<Order, "date" | "createdAt">): string {
  if (isYmd(o.date)) return o.date;
  return ymdVN(o.createdAt) ?? todayYmd();
}

export function ticketOriginYmd(t: Pick<RepairTicket, "returnDate" | "paidAt" | "createdAt" | "date">): string {
  if (isYmd(t.returnDate)) return t.returnDate;
  const fromPaid = ymdVN(t.paidAt);
  if (fromPaid) return fromPaid;
  const fromCreated = ymdVN(t.createdAt);
  if (fromCreated) return fromCreated;
  return isYmd(t.date) ? t.date : todayYmd();
}

export function ticketDerivedWarrantyUntil(t: RepairTicket): string | null {
  if (isYmd(t.warrantyUntil)) return t.warrantyUntil;
  if (t.status !== "da_tra") return null;
  const ret = ticketOriginYmd(t);
  if (t.warrantyMonths > 0) return addMonthsYmd(ret, t.warrantyMonths);
  if (t.warrantyTest7) return addDaysYmd(ret, 7);
  return null;
}

export function ticketDisplayStatus(t: RepairTicket, today: string = todayYmd()): string {
  if (t.status === "da_tra") {
    const until = ticketDerivedWarrantyUntil(t);
    return until && until >= today ? "Đang bảo hành" : "Đã trả máy";
  }
  return TICKET_STATUS_LABELS[t.status] ?? t.status;
}

export function ticketPartsCost(parts: readonly Pick<TicketPart, "cost">[] | undefined): number {
  return (parts ?? []).reduce((s, p) => s + toIntVnd(p.cost), 0);
}

export function ticketPartsSale(parts: readonly Pick<TicketPart, "sale">[] | undefined): number {
  return (parts ?? []).reduce((s, p) => s + toIntVnd(p.sale), 0);
}

export function orderTotalCost(o: Pick<Order, "items">): number {
  return (o.items ?? []).reduce((s, it) => {
    const unit = toIntVnd(it.cost);
    const qty = it.ticketId ? 1 : Math.max(1, toIntVnd(it.qty, 1));
    return s + unit * qty;
  }, 0);
}

/**
 * Map link tường minh: ticketId -> liveOrderId.
 * Đơn đã hủy / đã hoàn tự động nhả link (không ẩn tiền phiếu).
 */
export function buildTicketOrderLinks(orders: readonly Order[], tickets: readonly RepairTicket[]): Map<string, string> {
  const liveOrders = orders.filter((o) => !isOrderVoided(o));
  const orderById = new Map(liveOrders.map((o) => [o.id, o]));
  const ticketById = new Map(tickets.map((t) => [t.id, t]));
  const map = new Map<string, string>();

  // 1) ticket.linkedOrderId / payOrderId -> order
  const byOrder = new Map<string, string[]>();
  for (const t of tickets) {
    const link = t.linkedOrderId || t.payOrderId;
    if (link && orderById.has(link)) {
      const list = byOrder.get(link) ?? [];
      list.push(t.id);
      byOrder.set(link, list);
    }
  }
  for (const [oid, tids] of byOrder) {
    if (tids.length === 1) {
      map.set(tids[0], oid);
    } else {
      const o = orderById.get(oid);
      if (o?.linkedTicketId && tids.includes(o.linkedTicketId)) {
        map.set(o.linkedTicketId, oid);
      } else {
        for (const tid of tids) map.set(tid, oid);
      }
    }
  }

  // 2) order.linkedTicketId -> ticket
  for (const o of liveOrders) {
    if (o.linkedTicketId && ticketById.has(o.linkedTicketId) && !map.has(o.linkedTicketId)) {
      map.set(o.linkedTicketId, o.id);
    }
  }

  // 3) order.items[].ticketId -> ticket (only when unique across live orders)
  const byLine = new Map<string, string[]>();
  for (const o of liveOrders) {
    for (const it of o.items ?? []) {
      if (it.ticketId && ticketById.has(it.ticketId)) {
        const list = byLine.get(it.ticketId) ?? [];
        if (!list.includes(o.id)) list.push(o.id);
        byLine.set(it.ticketId, list);
      }
    }
  }
  for (const [tid, oids] of byLine) {
    if (oids.length === 1 && !map.has(tid)) map.set(tid, oids[0]);
  }

  return map;
}

// ============================================================================
// 6. TỔNG HỢP THANH TOÁN & CÔNG NỢ (ĐƠN HÀNG & PHIẾU SỬA)
// ============================================================================

export interface PaymentSummary {
  totalDue: number;
  paidTotal: number;
  balanceDue: number;
  paymentStatus: "not_due" | "unpaid" | "partial" | "paid";
}

/**
 * Ngữ cảnh thành phần phiếu↔đơn cho tầng HIỂN THỊ (17/12 vòng 3): khi có
 * orders+tickets, summarizeOrderPayment/orderDisplayStatus/
 * isOrderPartialRefund đọc vị thế thành phần (buildOrderDisplayPaymentStates)
 * thay vì vị thế riêng đơn — hoàn gắn orderId rồi thu lại qua phiếu/giỏ mới
 * thì thẻ đơn hết nợ như tổng nợ. Không có ngữ cảnh = luật riêng đơn cũ
 * (server hoàn tiền/checkout đọc gross/refundable qua
 * computeOrderPaymentState, không đổi).
 */
export interface OrderPaymentContext {
  orders: readonly Order[];
  tickets: readonly RepairTicket[];
}

export function summarizeOrderPayment(
  order: Order,
  cash: readonly CashEntry[],
  context?: OrderPaymentContext,
): PaymentSummary {
  // Đơn hủy/hoàn (L9, 09/12): 1 nguồn duy nhất — paidTotal =
  // computeOrderPaymentState(...).normalizedNetCashHeld (tiền tiệm thực giữ
  // sau hoàn). Luật cũ (Σ dòng thu, fallback total khi statusBeforeCancel
  // paid) đã bỏ: nó lệch với nguồn event khi refundEvents và dòng cash chi
  // không khớp nhau. Hệ quả đã biết: đơn hủy/hoàn legacy không event/không
  // dòng cash thì paidTotal = 0 (không còn fallback total).
  if (isOrderVoided(order)) {
    const st = computeOrderPaymentState(order, cash);
    return {
      totalDue: 0,
      paidTotal: st.normalizedNetCashHeld,
      balanceDue: 0,
      paymentStatus: "not_due",
    };
  }

  // Đơn sống có ngữ cảnh thành phần: vị thế hiển thị theo thành phần
  // phiếu↔đơn (17/12 vòng 3) — khớp thẻ đơn/tổng nợ/hub/OperatingFlow.
  if (context) {
    const d = buildOrderDisplayPaymentStates(context.orders, context.tickets, cash).get(order.id);
    if (d) {
      return {
        totalDue: d.totalDue,
        paidTotal: d.paidTotal,
        balanceDue: d.balanceDue,
        paymentStatus: d.paymentStatus,
      };
    }
  }
  // Đơn sống (v6): paidTotal = normalizedNetCashHeld, balanceDue = debtAmount
  // (PaymentEvent là nguồn duy nhất; đơn cũ không event thì suy từ cash).
  const st = computeOrderPaymentState(order, cash);
  return {
    totalDue: st.adjustedTotal,
    paidTotal: st.normalizedNetCashHeld,
    balanceDue: st.debtAmount,
    paymentStatus: st.paymentStatus,
  };
}

/** Số tiền tối đa được hoàn cho đơn (chỉ hoàn phần tiệm thực giữ — netCashHeld). */
export function orderRefundableAmount(order: Order, cash: readonly CashEntry[]): number {
  return computeOrderPaymentState(order, cash).netCashHeld;
}

/**
 * VỊ THẾ TIỀN RÒNG CỦA PHIẾU (17/12 vòng 2, checker NO-GO hoàn/thu lại
 * chéo nhánh): một nguồn duy nhất cho Đã thu/Còn nợ của phiếu ở mọi màn.
 * - `directNet`: tiền thu trực tiếp gắn phiếu (không tính dòng thu mang
 *   cả orderId của đơn tồn tại — dòng đó đã nằm trong tiền đơn) trừ chi
 *   hoàn gắn phiếu mà phía đơn CHƯA trừ (chi ticket-only trùng với
 *   RefundEvent của đơn link thì phía đơn đã trừ, không trừ đôi) trừ
 *   phần refundAmount legacy thiếu dòng chi.
 * - `orderShare`: phần tiền giữ ròng KHÔNG kẹp trần của các đơn sống
 *   link phiếu chia cho dòng phiếu (tỷ lệ dòng phiếu/tổng đơn; thu lại
 *   qua đơn vượt tổng đơn vẫn tính, vì nó bù khoản hoàn gắn phiếu).
 * - Giữ ròng = directNet + orderShare, CHỈ kẹp [0, giá phiếu] ở cuối.
 *   Bản cũ kẹp tổng gộp về giá phiếu TRƯỚC khi trừ hoàn nên hoàn gắn
 *   phiếu rồi thu lại đủ vẫn kẹt nợ đúng phần hoàn (ca checker 1/2).
 * Phiếu không link: directNet từ dòng thu được đếm (ticketPaymentId +
 * legacy trực tiếp) hoặc suy legacy đã trả đủ khi không có dòng thu;
 * hoàn rồi thu lại cũng không kẹp trần trước hoàn.
 */
interface TicketMoneyPosition {
  total: number;
  /** Tong phai thu hieu dung = gia phieu - giam gia gio phan bo vao dong
   * phieu o cac don link (22/12 vong 2). totalDue/Da thu/Con no doc tu day
   * de no phieu khop no don khi giam gia + thu mot phan. */
  totalEffective: number;
  directThu: number;
  chiTicketOnly: number;
  /** Chi gắn phiếu sau khi bỏ phần phía đơn đã trừ qua RefundEvent. */
  chiEffective: number;
  missingRefund: number;
  /** directThu − chiEffective − missingRefund (+ suy legacy khi không link). */
  directNet: number;
  orderShare: number;
  linkedOrders: Order[];
  /** directNet + orderShare, chưa kẹp trần tổng hiệu dụng. */
  netRaw: number;
  /** Giữ ròng đã kẹp [0, tổng hiệu dụng sau giảm giá]. */
  netHeld: number;
}

function orderNetRawAmount(order: Order, cash: readonly CashEntry[]): number {
  const st = computeOrderPaymentState(order, cash);
  return st.grossPaidAmount - st.refundedAmount;
}

function ticketLineTotalInOrder(order: Order, ticketId: string): number {
  return (order.items ?? [])
    .filter((it) => it.ticketId === ticketId)
    .reduce((sum, it) => sum + Math.max(0, toIntVnd(it.paidTicketPrice ?? it.price)), 0);
}

/**
 * BASIS HIEU DUNG TUNG THANH PHAN CUA DON (22/12 vong 2, sua NO-GO giam
 * gia + thu mot phan): tong don sau giam/tra hang phan bo ve dung thanh
 * phan theo chinh sach giam gia gio — co may thi giam chi tren may, khong
 * may thi giam tren phu kien/dich vu + phieu theo ty le. Tra hang giam
 * dung thanh phan mon tra. Don legacy khong co truong discount thi phan
 * chenh gross - total coi la giam gia ngam cung luat. Tong cac basis =
 * adjustedTotal. Mot implementation duy nhat cho: phan tien phieu
 * (orderTicketShareAmount), tong hieu dung phieu (ticketMoneyPosition),
 * lai thanh phan (assignLinkedComponentProfit).
 */
interface OrderComponentBases {
  accessoryBasis: number;
  phoneBasis: number;
  ticketBasisById: Map<string, number>;
  adjustedTotal: number;
}

function orderComponentBases(order: Order): OrderComponentBases {
  let accessoryGross = 0;
  let phoneGross = 0;
  const ticketGrossById = new Map<string, number>();
  for (const it of order.items ?? []) {
    const qty = it.ticketId ? 1 : Math.max(1, toIntVnd(it.qty, 1));
    const lineGross = it.ticketId
      ? Math.max(0, toIntVnd(it.paidTicketPrice ?? it.price))
      : Math.max(0, toIntVnd(it.price)) * qty;
    if (it.ticketId) ticketGrossById.set(it.ticketId, (ticketGrossById.get(it.ticketId) ?? 0) + lineGross);
    else if (isPhoneKind(it.kind)) phoneGross += lineGross;
    else accessoryGross += lineGross;
  }
  const ticketGross = [...ticketGrossById.values()].reduce((sum, v) => sum + v, 0);
  const grossTotal = accessoryGross + phoneGross + ticketGross;
  const orderTotal = Math.max(0, toIntVnd(order.total));
  const returnedAmount = Math.max(0, toIntVnd(order.returnedItemAmount));
  const adjustedTotal = Math.max(0, orderTotal - returnedAmount);

  // Thanh phan dang phan bo: khoa "acc" | "phone" | "ticket:<id>".
  const basis = new Map<string, number>();
  basis.set("acc", accessoryGross);
  basis.set("phone", phoneGross);
  for (const [id, v] of ticketGrossById) basis.set(`ticket:${id}`, v);
  const reduceProportional = (keys: string[], amount: number) => {
    let remain = amount;
    const usable = keys.filter((k) => (basis.get(k) ?? 0) > 0);
    const sum = usable.reduce((acc, k) => acc + (basis.get(k) ?? 0), 0);
    if (remain <= 0 || sum <= 0) return remain;
    const take = Math.min(remain, sum);
    for (const k of usable) {
      const cur = basis.get(k) ?? 0;
      basis.set(k, Math.max(0, cur - (take * cur) / sum));
    }
    remain -= take;
    return remain;
  };

  // Giam gia gio theo chinh sach: co may chi giam may; khong may giam
  // phu kien/dich vu + phieu. Phan giam vuot co so (legacy lech) tran
  // sang thanh phan con lai de tong basis van khop tong don.
  const discountAmount =
    order.discount && toIntVnd(order.discount.amount) > 0
      ? Math.max(0, toIntVnd(order.discount.amount))
      : Math.max(0, grossTotal - orderTotal);
  if (discountAmount > 0) {
    const eligible =
      phoneGross > 0 ? ["phone"] : ["acc", ...[...ticketGrossById.keys()].map((id) => `ticket:${id}`)];
    const spill = reduceProportional(eligible, discountAmount);
    if (spill > 0) reduceProportional([...basis.keys()].filter((k) => !eligible.includes(k)), spill);
  }

  // Tra hang: giam dung thanh phan mon tra (theo returnedItems); thieu
  // chi tiet thi giam phu kien + may (dong phieu la dich vu, khong tra).
  if (returnedAmount > 0) {
    const returnedByKey = new Map<string, number>();
    for (const ri of order.returnedItems ?? []) {
      const item = (order.items ?? []).find((x) => x.productId === ri.productId);
      if (!item || item.ticketId) continue;
      const key = isPhoneKind(item.kind) ? "phone" : "acc";
      returnedByKey.set(key, (returnedByKey.get(key) ?? 0) + Math.max(0, toIntVnd(item.price)) * Math.max(1, toIntVnd(ri.qty, 1)));
    }
    if (returnedByKey.size > 0) {
      const spill = reduceProportional([...returnedByKey.keys()], returnedAmount);
      if (spill > 0) reduceProportional(["acc", "phone"], spill);
    } else {
      reduceProportional(["acc", "phone"], returnedAmount);
    }
  }

  // Chuan hoa tong basis = adjustedTotal (legacy tong don lech gross):
  // chenh lech cong/tru vao thanh phan duoc giam gia truoc.
  const sumBasis = [...basis.values()].reduce((acc, v) => acc + v, 0);
  const diff = adjustedTotal - sumBasis;
  if (Math.abs(diff) > 0.5) {
    const eligible =
      phoneGross > 0 ? ["phone"] : ["acc", ...[...ticketGrossById.keys()].map((id) => `ticket:${id}`)];
    if (diff < 0) {
      const spill = reduceProportional(eligible, -diff);
      if (spill > 0) reduceProportional([...basis.keys()].filter((k) => !eligible.includes(k)), spill);
    } else {
      const usable = eligible.filter((k) => (basis.get(k) ?? 0) > 0);
      const sum = usable.reduce((acc, k) => acc + (basis.get(k) ?? 0), 0);
      if (sum > 0) for (const k of usable) basis.set(k, (basis.get(k) ?? 0) + (diff * (basis.get(k) ?? 0)) / sum);
      else if (eligible.length) basis.set(eligible[0], (basis.get(eligible[0]) ?? 0) + diff);
    }
  }

  const ticketBasisById = new Map<string, number>();
  for (const id of ticketGrossById.keys()) ticketBasisById.set(id, Math.max(0, basis.get(`ticket:${id}`) ?? 0));
  return {
    accessoryBasis: Math.max(0, basis.get("acc") ?? 0),
    phoneBasis: Math.max(0, basis.get("phone") ?? 0),
    ticketBasisById,
    adjustedTotal,
  };
}

/**
 * Phan tien giu rong cua don chia cho dong phieu — TIEN THAT, khong phong
 * theo gia goc truoc giam (22/12 vong 2): phieu 600k giam 100k thu 250k
 * thi phieu da thu 250k con no 250k khop don, khong phai 300k/300k nhu
 * ban vong 1. Phu kien/dich vu thu du basis sau giam truoc, phan vuot
 * chia ty le basis may + phieu (2 phan duoc no). Thu vuot tong don (bu
 * hoan gan phieu) van tinh phan vuot nhu luat cu.
 */
function orderTicketShareAmount(order: Order, ticketId: string, netRaw: number): number {
  const bases = orderComponentBases(order);
  const ticketBasis = bases.ticketBasisById.get(ticketId) ?? 0;
  if (ticketBasis <= 0 || bases.adjustedTotal <= 0) return 0;
  if (netRaw < 0) return Math.round((netRaw * ticketBasis) / bases.adjustedTotal);
  const debtBasis =
    bases.phoneBasis + [...bases.ticketBasisById.values()].reduce((sum, v) => sum + v, 0);
  if (debtBasis <= 0) return 0;
  const excess = Math.min(debtBasis, Math.max(0, netRaw - bases.accessoryBasis));
  const over = Math.max(0, netRaw - bases.adjustedTotal);
  return Math.round((ticketBasis * excess) / debtBasis) + over;
}

/**
 * Phan bo tien thu checkout vao tung thanh phan (22/12 vong 2): phu
 * kien/dich vu dap du basis sau giam truoc, phan con lai chia ty le basis
 * may + cac phieu (phieu moi + no phieu don song). Tong cac phan = dung
 * paidAmount (lam tron nguyen dong, du phan bo theo phan le lon nhat).
 * Server checkout dung de tach tien don moi / tien ghi vao don song cu.
 */
export function allocateCheckoutPaidAmount(parts: {
  accessoryBasis: number;
  phoneBasis: number;
  ticketBases: Array<{ id: string; basis: number }>;
  paidAmount: number;
}): { accessory: number; phone: number; tickets: Map<string, number> } {
  const paid = Math.max(0, toIntVnd(parts.paidAmount));
  const accBasis = Math.max(0, parts.accessoryBasis);
  const accessory = Math.min(paid, Math.round(accBasis));
  const remain = paid - accessory;
  const debtParts = [
    { key: "phone", basis: Math.max(0, parts.phoneBasis) },
    ...parts.ticketBases.map((t) => ({ key: `ticket:${t.id}`, basis: Math.max(0, t.basis) })),
  ];
  const debtSum = debtParts.reduce((sum, part) => sum + part.basis, 0);
  const alloc = new Map<string, number>();
  if (remain > 0 && debtSum > 0) {
    const raw = debtParts.map((part) => ({ key: part.key, value: (remain * part.basis) / debtSum }));
    let assigned = 0;
    for (const r of raw) {
      const floored = Math.floor(r.value);
      alloc.set(r.key, floored);
      assigned += floored;
    }
    let leftover = remain - assigned;
    const byFraction = raw
      .slice()
      .sort((a, b) => b.value - Math.floor(b.value) - (a.value - Math.floor(a.value)));
    for (const r of byFraction) {
      if (leftover <= 0) break;
      alloc.set(r.key, (alloc.get(r.key) ?? 0) + 1);
      leftover -= 1;
    }
  }
  const tickets = new Map<string, number>();
  for (const t of parts.ticketBases) tickets.set(t.id, alloc.get(`ticket:${t.id}`) ?? 0);
  return { accessory, phone: alloc.get("phone") ?? 0, tickets };
}

function linkedLiveOrdersForTicket(
  ticket: RepairTicket,
  orders: readonly Order[],
  linkMap?: Map<string, string>,
): Order[] {
  const links = linkMap ?? buildTicketOrderLinks(orders, [ticket]);
  const primaryId = links.get(ticket.id);
  return orders.filter(
    (o) =>
      !isOrderVoided(o) &&
      (o.id === primaryId ||
        o.linkedTicketId === ticket.id ||
        ticket.linkedOrderId === o.id ||
        ticket.payOrderId === o.id ||
        (o.items ?? []).some((it) => it.ticketId === ticket.id)),
  );
}

function ticketMoneyPosition(
  ticket: RepairTicket,
  orders: readonly Order[],
  cash: readonly CashEntry[],
  linkMap?: Map<string, string>,
): TicketMoneyPosition {
  const total = Math.max(0, toIntVnd(ticket.price));
  const linkedOrders = ticket.status === "cancelled" ? [] : linkedLiveOrdersForTicket(ticket, orders, linkMap);
  const directThu = cash
    .filter((c) => c.ticketId === ticket.id && c.kind === "thu" && !chiBelongsToExistingOrder(c, orders))
    .reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
  const chiTicketOnly = cash
    .filter((c) => c.ticketId === ticket.id && c.kind === "chi" && !chiBelongsToExistingOrder(c, orders))
    .reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);

  // Phần hoàn phía đơn đã trừ mà không có dòng chi gắn đơn đại diện
  // (RefundEvent/refundAmount của đơn là gương của chi gắn phiếu).
  let orderShare = 0;
  let orderAccountedWithoutChi = 0;
  let ticketReduction = 0;
  for (const order of linkedOrders) {
    const lineTotal = ticketLineTotalInOrder(order, ticket.id);
    const orderTotal = Math.max(0, toIntVnd(order.total));
    const netRaw = orderNetRawAmount(order, cash);
    if (lineTotal > 0) {
      // Giam gia/tra hang phan bo vao dong phieu lam tong hieu dung giam
      // tuong ung (22/12 vong 2) — ke ca khi tong don = 0 sau giam 100%.
      ticketReduction += lineTotal - (orderComponentBases(order).ticketBasisById.get(ticket.id) ?? 0);
    }
    if (lineTotal > 0 && orderTotal > 0) {
      orderShare += orderTicketShareAmount(order, ticket.id, netRaw);
    } else if (lineTotal <= 0) {
      // Link không có dòng phiếu: tiền đơn đại diện phần phiếu còn thiếu
      // (luật cũ của summarizeTicketPaymentGross), không kẹp theo tổng đơn
      // để thu lại qua đơn sau hoàn gắn phiếu vẫn bù đủ.
      const remaining = Math.max(0, total - (directThu - chiTicketOnly));
      orderShare += Math.min(remaining + chiTicketOnly, Math.max(0, netRaw));
    }
    const st = computeOrderPaymentState(order, cash);
    const orderChiSum = cash
      .filter((c) => c.orderId === order.id && c.kind === "chi")
      .reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
    const accounted = Math.max(0, st.refundedAmount - orderChiSum);
    orderAccountedWithoutChi +=
      lineTotal > 0 && orderTotal > 0
        ? Math.round(
            (accounted * (orderComponentBases(order).ticketBasisById.get(ticket.id) ?? 0)) /
              Math.max(1, orderComponentBases(order).adjustedTotal),
          )
        : accounted;
  }
  const chiEffective = Math.max(0, chiTicketOnly - orderAccountedWithoutChi);

  // Suy legacy không link: phiếu da_tra không phải nợ, không dòng thu
  // được đếm → đã thu đủ (luật cũ). Hoàn legacy (refundAmount > 0, không
  // phải nợ) rồi thu lại một phần ≤ phần hoàn: dòng thu đó là thu LẠI,
  // tiền gốc legacy vẫn phải tính, không thì nợ nhảy ngược sau thu lại.
  let legacyAssumed = 0;
  if (linkedOrders.length === 0 && ticket.status === "da_tra" && ticket.paymentModel !== "debt" && total > 0) {
    const countedThu = ticketCountedThuRows(ticket, cash).reduce(
      (sum, c) => sum + Math.max(0, toIntVnd(c.amount)),
      0,
    );
    const recordedRefund = Math.max(0, toIntVnd(ticket.refundAmount));
    if (countedThu === 0) legacyAssumed = total;
    else if (recordedRefund > 0 && countedThu <= Math.max(chiTicketOnly, recordedRefund)) {
      legacyAssumed = total;
    }
  }

  const heldBeforeMissing = legacyAssumed + directThu - chiEffective + orderShare;
  // Phần refundAmount thiếu dòng chi: trừ chi đã đại diện (gắn phiếu +
  // gắn đơn link) và phần phía đơn đã trừ không chi; kẹp theo tiền giữ.
  const recorded = Math.max(0, toIntVnd(ticket.refundAmount));
  const representedChi = cash
    .filter(
      (c) =>
        c.kind === "chi" &&
        (c.ticketId === ticket.id || linkedOrders.some((o) => c.orderId === o.id)),
    )
    .reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
  const missingRaw = Math.max(0, recorded - representedChi - orderAccountedWithoutChi);
  const missingRefund = Math.min(missingRaw, Math.max(0, heldBeforeMissing));
  const directNet = legacyAssumed + directThu - chiEffective - missingRefund;
  const netRaw = directNet + orderShare;
  const totalEffective = Math.max(0, total - Math.round(ticketReduction));
  return {
    total,
    totalEffective,
    directThu,
    chiTicketOnly,
    chiEffective,
    missingRefund,
    directNet,
    orderShare,
    linkedOrders,
    netRaw,
    netHeld: Math.min(totalEffective, Math.max(0, netRaw)),
  };
}

/**
 * Tổng thu GỘP của phiếu (trước hoàn, kẹp trần giá phiếu) — chỉ dùng nội
 * bộ cho các walk cần số gộp (hiện dòng phiếu hủy, suy hoàn thiếu chi).
 * Mọi màn/API đọc summarizeTicketPayment (ròng, ticketMoneyPosition).
 */
function summarizeTicketPaymentGross(
  ticket: RepairTicket,
  orders: readonly Order[],
  cash: readonly CashEntry[],
  linkMap?: Map<string, string>,
): PaymentSummary {
  const total = Math.max(0, toIntVnd(ticket.price));
  if (total <= 0) {
    return { totalDue: 0, paidTotal: 0, balanceDue: 0, paymentStatus: "not_due" };
  }
  if (ticket.status === "cancelled") {
    const directPaid = cash
      .filter((c) => c.ticketId === ticket.id && c.kind === "thu")
      .reduce((s, c) => s + Math.max(0, toIntVnd(c.amount)), 0);
    const paidTotal = Math.min(total, directPaid);
    return { totalDue: total, paidTotal, balanceDue: 0, paymentStatus: paidTotal > 0 ? "paid" : "not_due" };
  }
  const pos = ticketMoneyPosition(ticket, orders, cash, linkMap);
  // Gộp = giữ ròng + hoàn đã trừ (chi hiệu dụng + phần thiếu chi), kẹp
  // trần tổng hiệu dụng sau giảm giá (22/12 vòng 2).
  const paidTotal = Math.min(pos.totalEffective, Math.max(0, pos.netRaw + pos.chiEffective + pos.missingRefund));
  const balanceDue = Math.max(0, pos.totalEffective - paidTotal);
  return {
    totalDue: pos.totalEffective,
    paidTotal,
    balanceDue,
    paymentStatus: balanceDue === 0 ? "paid" : paidTotal > 0 ? "partial" : "unpaid",
  };
}

/**
 * Đã thu của phiếu = tiền tiệm GIỮ RÒNG (ticketMoneyPosition): hoàn một
 * phần làm nợ tăng đúng phần hoàn, thu lại đủ qua phiếu/đơn/giỏ thì nợ
 * về 0 — mọi màn (thẻ phiếu, Đơn hàng, Giao dịch, Khách nợ, Việc cần
 * làm, Dashboard) đọc cùng một số này.
 */
export function summarizeTicketPayment(
  ticket: RepairTicket,
  orders: readonly Order[],
  cash: readonly CashEntry[],
  linkMap?: Map<string, string>,
): PaymentSummary {
  const total = Math.max(0, toIntVnd(ticket.price));
  if (total <= 0) return summarizeTicketPaymentGross(ticket, orders, cash, linkMap);
  const pos = ticketMoneyPosition(ticket, orders, cash, linkMap);
  const paidTotal = pos.netHeld;
  if (ticket.status === "cancelled") {
    return { totalDue: total, paidTotal, balanceDue: 0, paymentStatus: paidTotal > 0 ? "paid" : "not_due" };
  }
  const balanceDue = Math.max(0, pos.totalEffective - paidTotal);
  return {
    totalDue: pos.totalEffective,
    paidTotal,
    balanceDue,
    paymentStatus: balanceDue === 0 ? "paid" : paidTotal > 0 ? "partial" : "unpaid",
  };
}

/**
 * Tách tiền đã thu của phiếu trước lần trả máy này (13/12, thanh toán phiếu):
 * - `prepay`: tiền trả trước khi phiếu chưa từng trả máy (trước lần `da_tra`
 *   đầu tiên trong `history`; nếu chưa từng trả thì toàn bộ tiền đã thu trực tiếp).
 * - `priorAfterReturn`: tiền thu sau khi phiếu đã trả máy (thu nợ các lần
 *   trước, kể cả phần qua đơn link tạo lúc trả máy).
 * Tổng 2 số = `summarizeTicketPayment(...).paidTotal`.
 */
export function splitTicketPaidBefore(
  ticket: RepairTicket,
  orders: readonly Order[],
  cash: readonly CashEntry[],
): { prepay: number; priorAfterReturn: number } {
  const paidTotal = summarizeTicketPayment(ticket, orders, cash).paidTotal;
  const directRows = cash.filter(
    (c) => c.ticketId === ticket.id && c.kind === "thu" && Boolean(c.ticketPaymentId),
  );
  // Phân loại 1 dòng thu trực tiếp của phiếu: "trả trước" = thu khi phiếu
  // chưa từng trả máy. Dấu hiệu chính là ghi chú mặc định của app
  // ("Trả trước phiếu" khi thu trước lúc trả; "Thu nợ phiếu" / "Trả máy sửa"
  // khi thu lúc/sau khi trả); `history` (nếu có lần `da_tra` đầu tiên) là
  // đối chứng thứ 2 theo thời gian. Tổng 2 số luôn = paidTotal nên dù 1
  // dòng cũ ghi chú khác lạ thì tổng vẫn đúng, chỉ lệch phần tách.
  const firstReturnAt = (ticket.history ?? [])
    .filter((h) => h.status === "da_tra" && typeof h.at === "number")
    .reduce((m, h) => Math.min(m, h.at), Number.POSITIVE_INFINITY);
  const hasReturnedBefore = Number.isFinite(firstReturnAt);
  const isPrepayRow = (c: CashEntry): boolean => {
    const note = c.note || "";
    if (note.startsWith("Trả trước phiếu")) return true;
    if (note.startsWith("Thu nợ phiếu") || note.startsWith("Trả máy sửa")) return false;
    if (hasReturnedBefore) return (c.createdAt ?? 0) < firstReturnAt;
    return true;
  };
  const prepayDirect = directRows.filter(isPrepayRow).reduce((s, c) => s + toIntVnd(c.amount), 0);
  const prepay = Math.min(paidTotal, prepayDirect);
  return { prepay, priorAfterReturn: Math.max(0, paidTotal - prepay) };
}

// ============================================================================
// 6c. PAYMENTEVENT — CÔNG THỨC CHUẨN v6 (09/12)
// grossPaid = Σ PaymentEvent. refunded = Σ RefundEvent.
// netCashHeld = max(gross - refunded, 0) — tiền tiệm thực giữ.
// adjustedTotal = max(total - returnedItemAmount, 0).
// debt = max(adjustedTotal - netCashHeld, 0).
// normalizedNetCashHeld = min(netCashHeld, adjustedTotal); phần vượt lưu riêng
// overpaymentAmount, không tăng "Đã thu"/%/doanh thu, paidPercent tối đa 100%.
// realizedRevenue: CANCELLED → 0; hoàn đủ → 0; còn lại
//   max(adjustedTotal - refundedCashAmount, 0) — hoàn gắn hàng trả đã giảm qua
//   adjustedTotal nên KHÔNG trừ thêm (không giảm 2 lần cho cùng 1 khoản).
// Đẳng thức luôn đúng: min(netCashHeld, adjustedTotal) + debtAmount = adjustedTotal.
// ============================================================================

export interface OrderPaymentState {
  totalAmount: number;
  returnedItemAmount: number;
  adjustedTotal: number;
  grossPaidAmount: number;
  refundedAmount: number;
  /** Hoàn tiền KHÔNG gắn hàng trả (trừ vào doanh thu thực hiện). */
  refundedCashAmount: number;
  /** Hoàn tiền gắn hàng trả (chỉ trừ tiền giữ, không trừ lại doanh thu). */
  refundedReturnAmount: number;
  netCashHeld: number;
  normalizedNetCashHeld: number;
  /** "Đã thu" HIỂN THỊ trên thẻ đơn (orders.tsx) — 09/12 (đợt
   * da-thu-don-huy-hoan): đơn hủy/hoàn → TỔNG THU min(grossPaidAmount,
   * adjustedTotal) = tiền khách ĐÃ TRẢ (vd đơn hoàn đủ 100k hiện 100.000đ,
   * tiền hoàn hiện riêng ở dòng "Đã hoàn"); đơn sống → tiền giữ ròng
   * normalizedNetCashHeld như luật v6. Tiền thực giữ (netCashHeld /
   * normalizedNetCashHeld / cashCollectedNet — Dashboard/Sổ quỹ đọc) KHÔNG
   * đổi nghĩa; trường này chỉ phục vụ hiển thị trên thẻ. */
  cardPaidAmount: number;
  overpaymentAmount: number;
  debtAmount: number;
  paidPercent: number;
  debtPercent: number;
  cashCollectedNet: number;
  realizedRevenue: number;
  /** Có hoàn 1 phần (đã hoàn > 0 nhưng chưa hoàn đủ → status !== "refunded"). */
  isPartialRefund: boolean;
  paymentStatus: PaymentSummary["paymentStatus"];
}

// % đã thanh toán / còn nợ — 1 LUẬT DUY NHẤT cho mọi dòng tiền (đơn thật ở
// computeOrderPaymentState + dòng phiếu ở app/(tabs)/orders.tsx:165):
// dòng đã hủy/hoàn KHÔNG BAO GIỜ có nợ → 100%/0% dù tổng vẫn > 0 hay tiền
// giữ ròng đã về 0 sau hoàn đủ (vd đơn DHMX4Q4C9Q3955168863C0: tổng 100k,
// hoàn đủ tiền mặt, không trả hàng — công thức cũ 0/100k cho 0%/100% sai).
// Dòng sống tính từ tiền giữ / tổng sau trả; tổng 0 → 100%/0% (luật P6).
export function paidDebtPercent(args: {
  isVoided: boolean;
  paidAmount: number;
  total: number;
}): { paidPercent: number; debtPercent: number } {
  if (args.isVoided || !(args.total > 0)) return { paidPercent: 100, debtPercent: 0 };
  const paidPercent = Math.min(100, Math.round((args.paidAmount / args.total) * 1000) / 10);
  return { paidPercent, debtPercent: Math.round((100 - paidPercent) * 10) / 10 };
}


/**
 * Phần hoàn tiền mặt còn chưa thu lại theo thứ tự thời gian: dòng chi
 * hoàn tạo khoản chưa thu lại, dòng thu SAU đó bù dần. Thu trước hoàn
 * (kể cả thu vượt) không bù. Nguồn sự kiện khớp computeOrderPaymentState
 * (PaymentEvent/RefundEvent khi có, không thì dòng cash).
 */
function refundOutstandingFromMoves(
  moves: Array<{ at: number; thu: number; refundCash: number; seq: number }>,
): number {
  let outstanding = 0;
  for (const m of moves.slice().sort((a, b) => a.at - b.at || a.seq - b.seq)) {
    if (m.refundCash > 0) outstanding += m.refundCash;
    if (m.thu > 0) outstanding = Math.max(0, outstanding - m.thu);
  }
  return outstanding;
}

function cashRowTimestamp(c: CashEntry): number {
  if (typeof c.createdAt === "number" && c.createdAt > 0) return c.createdAt;
  if (isYmd(c.date)) return Date.parse(`${c.date}T00:00:00Z`);
  return 0;
}

function cashRefundOutstanding(
  order: Order,
  cash: readonly CashEntry[],
  refundedCashAmount: number,
): number {
  if (refundedCashAmount <= 0) return 0;
  const moves: Array<{ at: number; thu: number; refundCash: number; seq: number }> = [];
  let seq = 0;
  const events = order.paymentEvents ?? [];
  const rEvents = order.refundEvents ?? [];
  if (events.length > 0) {
    for (const e of events) moves.push({ at: e.timestamp || 0, thu: Math.max(0, toIntVnd(e.amount)), refundCash: 0, seq: seq++ });
  } else {
    for (const c of cash.filter((x) => x.orderId === order.id && x.kind === "thu")) {
      moves.push({ at: cashRowTimestamp(c), thu: Math.max(0, toIntVnd(c.amount)), refundCash: 0, seq: seq++ });
    }
  }
  if (rEvents.length > 0) {
    for (const e of rEvents) {
      if (e.kind === "return") continue;
      moves.push({ at: e.timestamp || 0, thu: 0, refundCash: Math.max(0, toIntVnd(e.amount)), seq: seq++ });
    }
  } else if (toIntVnd(order.refundAmount) > 0 && !cash.some((c) => c.orderId === order.id && c.kind === "chi")) {
    // Hoàn legacy chỉ ghi refundAmount, không dòng chi: nếu có dòng thu
    // lại sau ngày hoàn thì khoản thu đó bù hoàn; không có thì giữ
    // nguyên trừ doanh thu.
    const refundAt =
      order.refundedAt || (isYmd(order.refundDate) ? Date.parse(`${order.refundDate}T00:00:00Z`) : 0);
    if (!refundAt) return refundedCashAmount;
    moves.push({ at: refundAt, thu: 0, refundCash: refundedCashAmount, seq: seq++ });
  } else {
    for (const c of cash.filter((x) => x.orderId === order.id && x.kind === "chi")) {
      moves.push({ at: cashRowTimestamp(c), thu: 0, refundCash: Math.max(0, toIntVnd(c.amount)), seq: seq++ });
    }
  }
  return Math.min(refundedCashAmount, refundOutstandingFromMoves(moves));
}

export function computeOrderPaymentState(order: Order, cash: readonly CashEntry[]): OrderPaymentState {
  const totalAmount = Math.max(0, toIntVnd(order.total));
  const returnedItemAmount = Math.max(0, toIntVnd(order.returnedItemAmount));
  const adjustedTotal = Math.max(0, totalAmount - returnedItemAmount);

  // Nguồn tiền: PaymentEvent là duy nhất khi đã có; đơn cũ chưa có events
  // thì suy từ dòng cash (legacy — đúng luật cũ, xem deriveLegacyPaymentEvents).
  // Giữ fallback cũ: đơn legacy status='paid' không có dòng cash nào vẫn tính đã thu đủ.
  const events = order.paymentEvents ?? [];
  const thuRows = cash.filter((c) => c.orderId === order.id && c.kind === "thu");
  const cashPaid = thuRows.reduce((s, c) => s + toIntVnd(c.amount), 0);
  let grossPaidAmount =
    events.length > 0
      ? events.reduce((s, e) => s + Math.max(0, toIntVnd(e.amount)), 0)
      : cashPaid > 0
        ? cashPaid
        : order.status === "paid"
          ? totalAmount
          : 0;

  const rEvents = order.refundEvents ?? [];
  const refundedAmount =
    rEvents.length > 0
      ? rEvents.reduce((s, e) => s + Math.max(0, toIntVnd(e.amount)), 0)
      : toIntVnd(order.refundAmount) > 0
        ? toIntVnd(order.refundAmount)
        : cash
            .filter((c) => c.orderId === order.id && c.kind === "chi")
            .reduce((s, c) => s + toIntVnd(c.amount), 0);
  const refundedCashAmount =
    rEvents.length > 0
      ? rEvents
          .filter((e) => e.kind !== "return")
          .reduce((s, e) => s + Math.max(0, toIntVnd(e.amount)), 0)
      : refundedAmount;
  const refundedReturnAmount = Math.max(0, refundedAmount - refundedCashAmount);
  // Legacy đơn paid ghi refundAmount nhưng mất dòng thu gốc, chỉ còn
  // dòng thu LẠI sau hoàn (≤ phần hoàn): tiền gốc vẫn là tổng đơn,
  // gross = tổng + thu lại, không để nợ nhảy ngược sau khi thu lại.
  if (
    order.status === "paid" &&
    refundedAmount > 0 &&
    grossPaidAmount > 0 &&
    grossPaidAmount <= refundedAmount &&
    grossPaidAmount < totalAmount
  ) {
    grossPaidAmount = totalAmount + grossPaidAmount;
  }

  const netCashHeld = Math.max(0, grossPaidAmount - refundedAmount);
  const normalizedNetCashHeld = Math.min(netCashHeld, adjustedTotal);
  const overpaymentAmount = Math.max(0, netCashHeld - adjustedTotal);
  // Luật thống nhất 09/12 (sửa full): đơn đã hủy/hoàn KHÔNG BAO GIỜ có nợ —
  // debtAmount = 0 dù tiền giữ có lệch adjustedTotal (vd đơn hủy đã thu đủ
  // nhưng chưa hoàn hết: tiền giữ là tiền tiệm đang cầm, không phải nợ khách).
  const isVoided = order.status === "cancelled" || order.status === "refunded";
  const debtAmount = isVoided ? 0 : Math.max(0, adjustedTotal - normalizedNetCashHeld);
  // P6 (09/12): tổng sau trả = 0 → không còn gì phải trả = đã thanh toán đủ.
  // Trước đây nhánh này trả 0% (mặc định "không có tiền giữ"), khiến thẻ đơn
  // hiện "Đã thanh toán 0% / Còn nợ 100%" trong khi "Đã thu 0đ / Còn nợ 0đ".
  // 09/12 (đợt phan-tram-hoan-du): đơn hủy/hoàn mà tổng vẫn > 0 cũng 100%/0%
  // (cùng luật — xem paidDebtPercent).
  // 09/12 (đợt da-thu-don-huy-hoan, anh chốt 19:48): "Đã thu" TRÊN THẺ đơn
  // hủy/hoàn là TỔNG THU (tiền khách đã trả), không phải tiền giữ ròng —
  // vd đơn hoàn đủ 100k hiện "Đã thu 100.000đ", tiền hoàn hiện riêng ở dòng
  // "Đã hoàn". Đơn sống giữ nguyên "Đã thu" = tiền giữ ròng (v6); tiền thực
  // giữ (netCashHeld / normalizedNetCashHeld) KHÔNG đổi nghĩa.
  const cardPaidAmount = isVoided
    ? Math.min(grossPaidAmount, adjustedTotal)
    : normalizedNetCashHeld;
  const { paidPercent, debtPercent } = paidDebtPercent({
    isVoided,
    paidAmount: normalizedNetCashHeld,
    total: adjustedTotal,
  });

  let realizedRevenue: number;
  if (isVoided) {
    realizedRevenue = 0;
  } else {
    // Hoàn tiền mặt giảm doanh thu phần CHƯA thu lại; thu lại sau hoàn
    // (nợ tăng lại rồi trả, 17/12 vòng 2) thì doanh thu hồi tương ứng.
    // Thu vượt TRƯỚC hoàn không tính là thu lại (hoàn ăn phần vượt
    // trước ở két, doanh thu vẫn trừ đủ hoàn — luật 15/12 giữ nguyên).
    const outstanding = cashRefundOutstanding(order, cash, refundedCashAmount);
    realizedRevenue = Math.max(0, Math.min(adjustedTotal, adjustedTotal - outstanding));
  }

  // Đơn voided không bao giờ có nợ → paymentStatus "not_due" (không hiện
  // "partial" ở đâu nữa: badge, chip, tổng nợ, Dashboard đều đọc cùng 1 chỗ).
  const paymentStatus: PaymentSummary["paymentStatus"] =
    isVoided || adjustedTotal === 0
      ? "not_due"
      : debtAmount === 0
        ? "paid"
        : normalizedNetCashHeld > 0
          ? "partial"
          : "unpaid";

  return {
    totalAmount,
    returnedItemAmount,
    adjustedTotal,
    grossPaidAmount,
    refundedAmount,
    refundedCashAmount,
    refundedReturnAmount,
    netCashHeld,
    normalizedNetCashHeld,
    cardPaidAmount,
    overpaymentAmount,
    debtAmount,
    paidPercent,
    debtPercent,
    cashCollectedNet: normalizedNetCashHeld,
    realizedRevenue,
    // L3 (09/12): chỉ cặp "Còn nợ" vs "Hoàn 1 phần" là không dùng chung —
    // đơn đang còn nợ (debtAmount > 0) chỉ ở chip "Còn nợ", không ở chip
    // "Hoàn 1 phần" dù đã hoàn 1 phần; đơn paid/cancelled có hoàn 1 phần
    // vẫn ở cả 2 hàng. Đơn refunded không bao giờ ở "Hoàn 1 phần".
    isPartialRefund: refundedAmount > 0 && order.status !== "refunded" && debtAmount === 0,
    paymentStatus,
  };
}

/** Đơn có hoàn 1 phần không (chip "Hoàn 1 phần" màn Đơn hàng). */
export function isOrderPartialRefund(
  order: Order,
  cash: readonly CashEntry[],
  context?: OrderPaymentContext,
): boolean {
  if (context && !isOrderVoided(order)) {
    const d = buildOrderDisplayPaymentStates(context.orders, context.tickets, cash).get(order.id);
    if (d) return d.isPartialRefund;
  }
  return computeOrderPaymentState(order, cash).isPartialRefund;
}

/**
 * Đơn đã phát sinh giao dịch tiền chưa (10/12, kiem-truoc-dang-vc31-1012,
 * điểm 3 — 1 luật = 1 implementation, server + UI dùng chung).
 * "Có tiền" = có dòng sổ quỹ gắn orderId (bất kỳ kind thu/chi — gồm dòng thu
 * checkout/thu nợ và dòng chi hoàn), HOẶC có PaymentEvent/RefundEvent, HOẶC
 * đã hoàn tiền (refundAmount > 0). Đơn hủy chưa hoàn mà chưa thu đồng nào
 * (không dòng tiền nào) → false → vẫn xóa hẳn được.
 * Dùng để KHÓA xóa hẳn đơn đã có tiền ở cả server (deleteOrder 409) lẫn UI
 * (orders.tsx ẩn nút "Xóa hẳn"): tiền đã thu thật thì dùng Hủy đơn + Hoàn
 * tiền để giữ lại lịch sử, không xóa cứng. Xem điểm căng luật 06/12 trong
 * BAO-CAO-BUILDER đợt này: luật 06/12 là đợt dọn cụ thể đã xong, luật này là
 * hành vi chung từ nay.
 */
export function hasOrderMoneyTransaction(order: Order, cash: readonly CashEntry[]): boolean {
  if ((order.refundAmount ?? 0) > 0) return true;
  if ((order.paymentEvents?.length ?? 0) > 0 || (order.refundEvents?.length ?? 0) > 0) return true;
  return cash.some((c) => c.orderId === order.id);
}

/**
 * Phiếu đã phát sinh giao dịch tiền chưa (10/12, cùng đợt điểm 3 — dùng chung
 * server deleteRepairTicket + UI repairs.tsx).
 * "Có tiền" = có dòng sổ quỹ gắn trực tiếp ticketId, HOẶC dòng sổ quỹ của đơn
 * liên kết với phiếu (đơn thuần phiếu hoặc đơn gộp có món phiếu), HOẶC phiếu
 * đã hoàn tiền (refundAmount > 0), HOẶC còn giữ cashId trả trước. Phiếu chưa
 * thu đồng nào, chưa liên kết đơn có tiền → false → vẫn xóa hẳn được.
 */
export function hasTicketMoneyTransaction(
  ticket: RepairTicket,
  orders: readonly Order[],
  cash: readonly CashEntry[],
): boolean {
  if ((ticket.refundAmount ?? 0) > 0) return true;
  if (ticket.cashId) return true;
  if (cash.some((c) => c.ticketId === ticket.id)) return true;
  const linkedOrderIds = new Set(
    orders
      .filter(
        (o) =>
          o.id === ticket.linkedOrderId ||
          o.id === ticket.payOrderId ||
          o.linkedTicketId === ticket.id ||
          o.items.some((item) => item.ticketId === ticket.id),
      )
      .map((o) => o.id),
  );
  if (linkedOrderIds.size === 0) return false;
  return cash.some((c) => c.orderId !== null && c.orderId !== undefined && linkedOrderIds.has(c.orderId));
}

/**
 * Trạng thái HIỂN THỊ duy nhất của đơn (09/12, sửa full — 1 luật = 1 hàm):
 * suy từ THỰC TẾ THANH TOÁN, không suy từ stored status "refunded" /
 * "cancelled" — đơn KHÔNG NỢ (thu đủ) tính HÀNG TRÊN ("Đã thu đủ"), tiền
 * hoàn chỉ là dòng tiền ("Đã hoàn"), không đổi trạng thái đơn (luật đúng
 * 20:04 09/12, bác hướng cũ "đơn hủy/hoàn chỉ thuộc hàng dưới").
 * Đơn hủy/hoàn mà ĐÃ THU ĐỦ (tổng thu grossPaidAmount >= tổng sau trả,
 * và > 0) → "paid"; chưa thu đủ → giữ stored status (hàng dưới — trạng
 * thái hoàn/hủy là điểm phân biệt của nó). Đơn sống: còn nợ → "partial",
 * hết nợ → "paid" (không đổi). Mọi chỗ hiển thị (badge/chip/tổng nợ/
 * Dashboard) đều phải đọc hàm này, không đọc order.status thô.
 * Lưu ý: hàm này CHỈ đổi hiển thị — tiền (computeOrderPaymentState:
 * debtAmount/%/cardPaidAmount/realizedRevenue) vẫn đọc stored status
 * (isVoided), và các nút Hủy/Trả hàng/Hoàn tiền/Khôi phục ở orders.tsx
 * vẫn chốt theo stored status (đơn đã hoàn không được Hủy/Trả hàng nữa).
 */
export function orderDisplayStatus(
  order: Order,
  cash: readonly CashEntry[],
  context?: OrderPaymentContext,
): Order["status"] {
  if (order.status === "cancelled" || order.status === "refunded") {
    const st = computeOrderPaymentState(order, cash);
    if (st.grossPaidAmount > 0 && st.grossPaidAmount >= st.adjustedTotal) return "paid";
    return order.status;
  }
  // Có ngữ cảnh thành phần: badge/chip theo nợ thành phần (17/12 vòng 3) —
  // thu lại chéo nhánh đủ thì "paid" dù PaymentEvent riêng đơn chưa đủ,
  // hoàn gắn phiếu chưa thu lại thì "partial" dù đơn riêng đã thu đủ.
  if (context) {
    const d = buildOrderDisplayPaymentStates(context.orders, context.tickets, cash).get(order.id);
    if (d) return d.status;
  }
  // Vong 4 F2 (DH0102): don Nhom 1 (chi phu kien/cuong luc/SIM/dich vu)
  // khong co khai niem no (luat 10-11/12, thu du 100%) — legacy partial
  // thieu tien cung khong badge "Con no", khop cot no 0/Khach/cong no.
  // Don trong thanh phan phieu (context o tren) van theo no phieu that.
  if (classifyOrderGroup(order) === 1) return "paid";
  const st = computeOrderPaymentState(order, cash);
  return st.debtAmount > 0 ? "partial" : "paid";
}

/**
 * Tag phụ vòng đời cho thẻ đơn (rà tổng 21:03 09/12, làm lại theo checker
 * NO-GO — phương án (a), KHÔNG đảo luật 20:04): khi badge hiển thị ("paid"
 * theo luật 20:04) khác stored status hủy/hoàn thì thẻ cần thêm 1 tag nhỏ
 * ghi trạng thái vòng đời thật ("Đã hoàn đủ"/"Đã hủy") cạnh badge, để badge
 * + tag + dòng "Đã hoàn" + nút Khôi phục/Hoàn tiền kể cùng 1 câu chuyện.
 * Trả null khi badge đã nói đúng vòng đời (display == stored) hoặc đơn sống.
 */
export function orderLifecycleTag(order: Order, cash: readonly CashEntry[]): Order["status"] | null {
  if (!isOrderVoided(order)) return null;
  const display = orderDisplayStatus(order, cash);
  return display === order.status ? null : order.status;
}

/**
 * Chuẩn hóa status các đơn sống trong dataset lúc load/import (derive-once,
 * như ensureOrderPaymentEventsForDataset): legacy partial kẹt nhưng đã hết
 * nợ → "paid". Đơn hủy/hoàn không đổi. Chỉ sửa memory, persist ở lần save sau.
 */
export function normalizeOrderPaymentStatusForDataset(
  orders: readonly Order[],
  cash: readonly CashEntry[],
  tickets?: readonly RepairTicket[],
): string[] {
  const fixed: string[] = [];
  // Có tickets: status lưu đồng bộ theo vị thế thành phần (17/12 vòng 3)
  // để cổng thu thêm server (status partial) khớp thẻ đơn hiển thị.
  const displayStates = tickets ? buildOrderDisplayPaymentStates(orders, tickets, cash) : null;
  for (const order of orders) {
    if (order.status === "cancelled" || order.status === "refunded") continue;
    const display = displayStates?.get(order.id)?.status ?? orderDisplayStatus(order, cash);
    if (display !== order.status) {
      order.status = display;
      fixed.push(order.id);
    }
  }
  return fixed;
}

/** Đơn có hoàn 1 phần không (chip "Hoàn 1 phần" màn Đơn hàng). */

/** Doanh thu thực hiện của 1 đơn (0 khi hủy / hoàn đủ). */
export function orderRealizedRevenue(order: Order, cash: readonly CashEntry[]): number {
  return computeOrderPaymentState(order, cash).realizedRevenue;
}

/**
 * Suy đúng 1 PaymentEvent legacy từ dòng tiền cũ của đơn (chỉ dùng lúc
 * load/import dữ liệu cũ chưa có PaymentEvent). Sau đó PaymentEvent là
 * nguồn duy nhất — không suy lại lần nữa (kiểm tra events đã có trước).
 */
export function deriveLegacyPaymentEvents(order: Order, cash: readonly CashEntry[]): PaymentEvent[] {
  if ((order.paymentEvents ?? []).length > 0) return [];
  const thuRows = cash
    .filter((c) => c.orderId === order.id && c.kind === "thu")
    .slice()
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const total = thuRows.reduce((s, c) => s + Math.max(0, toIntVnd(c.amount)), 0);
  // Fallback cũ: đơn legacy status='paid' không có dòng cash nào vẫn tính đã thu đủ.
  const legacyAmount = total > 0 ? total : order.status === "paid" ? Math.max(0, toIntVnd(order.total)) : 0;
  if (legacyAmount <= 0) return [];
  return [
    {
      paymentId: `pe_legacy_${order.id}`,
      orderId: order.id,
      amount: legacyAmount,
      paymentMethod: "tien_mat",
      note: "Thu cũ (legacy)",
      timestamp: thuRows[0]?.createdAt || order.createdAt || Date.now(),
      operator: "legacy",
      legacy: true,
    },
  ];
}

/** Gắn legacy PaymentEvent cho mọi đơn chưa có events (load + import dùng chung). */
export function ensureOrderPaymentEventsForDataset(
  orders: readonly Order[],
  cash: readonly CashEntry[],
): void {
  for (const order of orders) {
    if ((order.paymentEvents ?? []).length > 0) continue;
    const legacy = deriveLegacyPaymentEvents(order, cash);
    if (legacy.length > 0) order.paymentEvents = legacy;
  }
}

/**
 * Migration A (09/12) — chuẩn hóa 1 lần đơn legacy hoàn đủ nhưng kẹt status
 * paid/partial: status paid/partial + refundAmount >= adjustedTotal + có
 * refundedAt + chưa có refundEvents. Tạo RefundEvent id ổn định
 * `re_legacy_<orderId>` (kind "cash", amount = refundAmount, timestamp =
 * refundedAt) và bổ sung dòng chi hoàn còn thiếu id ổn định
 * `cash_legacy_refund_<orderId>` (chỉ phần thiếu so với Σ chi đã có của đơn),
 * set status = "refunded", refundCashId = id dòng chi. IDEMPOTENT: chạy lại
 * thì status đã "refunded" nên không đủ tiêu chí; guard theo id ổn định.
 * Chỉ sửa memory, persist ở lần save sau. unrefundOrder gỡ được cả dòng
 * suy ra này (xóa TẤT CẢ dòng chi + clear refundEvents — thiết kế sẵn có).
 * Gọi ở loadStoreState (sau ensureOrderPaymentEventsForDataset) và
 * normalizeBackupToDataset (import).
 */
export function normalizeLegacyFullyRefundedOrders(
  orders: readonly Order[],
  cash: CashEntry[],
): { fixed: string[] } {
  const fixed: string[] = [];
  for (const order of orders) {
    if (order.status !== "paid" && order.status !== "partial") continue;
    const refundAmount = toIntVnd(order.refundAmount);
    if (refundAmount <= 0 || !order.refundedAt) continue;
    const adjustedTotal = Math.max(0, toIntVnd(order.total) - toIntVnd(order.returnedItemAmount));
    if (refundAmount < adjustedTotal) continue;
    if ((order.refundEvents ?? []).length > 0) continue;
    const eventId = `re_legacy_${order.id}`;
    order.refundEvents = [
      {
        refundId: eventId,
        orderId: order.id,
        amount: refundAmount,
        kind: "cash",
        reason: "Hoàn đủ (legacy)",
        timestamp: order.refundedAt,
        operator: "legacy",
        idemKey: `re:${eventId}`,
      },
    ];
    const existingChi = cash
      .filter((c) => c.orderId === order.id && c.kind === "chi")
      .reduce((s, c) => s + toIntVnd(c.amount), 0);
    const missing = refundAmount - existingChi;
    const chiId = `cash_legacy_refund_${order.id}`;
    if (missing > 0 && !cash.some((c) => c.id === chiId)) {
      // 10/12 (kiem-chi-100k-1012): ngày dòng hoàn lấy từ refundedAt TRƯỚC
      // refundDate — refundedAt là timestamp máy chủ lúc hoàn thật, còn
      // refundDate là chuỗi legacy có thể sai (đơn DHMX: refundDate 01/12
      // = ngày bán, trong khi hoàn thật 05/12 08:31; dòng chi mang ngày
      // 01/12 khiến Sổ quỹ hiện trừ 100k ngay ngày bán). refundDate chỉ
      // là fallback khi thiếu refundedAt.
      cash.push({
        id: chiId,
        kind: "chi",
        amount: missing,
        method: order.refundMethod || order.method || "tien_mat",
        note: `Hoàn đơn ${order.ref} (legacy)`,
        date: ymdVN(order.refundedAt) || order.refundDate || order.date,
        createdAt: order.refundedAt,
        orderId: order.id,
        idemKey: `re:${eventId}`,
      });
      order.refundCashId = chiId;
    } else if (cash.some((c) => c.id === chiId)) {
      order.refundCashId = chiId;
    }
    order.status = "refunded";
    fixed.push(order.id);
  }
  return { fixed };
}

/**
 * L1 — chống thu trùng: true khi đã có event (PaymentEvent/RefundEvent) hoặc
 * dòng cash mang cùng idempotencyKey TƯỜNG MINH trong cửa sổ windowMs
 * (mặc định 10 phút). Vòng 2 (10/12, sửa B1): dedup CHỈ dựa trên key tường
 * minh — key nội dung auto cũ không còn dùng để suy "trùng" nữa, vì nó nuốt
 * mất 2 lần thu/hoàn hợp lệ liên tiếp cùng số tiền.
 */
export function hasRecentIdemKeyEvent(
  events: readonly { idemKey?: string; timestamp?: number }[],
  key: string,
  nowMs: number = Date.now(),
  windowMs: number = 10 * 60 * 1000,
): boolean {
  if (!key) return false;
  return events.some(
    (e) => e.idemKey === key && typeof e.timestamp === "number" && nowMs - e.timestamp < windowMs && nowMs - e.timestamp >= 0,
  );
}

/**
 * Key nội dung cho thu/hoàn — DI SẢN vòng 1, KHÔNG còn dùng để dedup
 * (vòng 2, 10/12, sửa B1: dùng nó làm key dedup sẽ nuốt 2 lần thu/hoàn hợp
 * lệ liên tiếp cùng số tiền). Giữ export để code/test cũ còn tham chiếu không
 * gãy; recordOrderPayment/recordOrderRefund giờ chỉ dedup bằng key tường minh
 * và sinh key duy nhất theo từng lần gọi khi không có key.
 */
export function contentIdemKey(orderId: string, amount: number, method: string, ymd: string): string {
  return `auto:${orderId}:${Math.max(0, toIntVnd(amount))}:${method}:${ymd}`;
}

/**
 * L7 (09/12) — chốt chặn VietQR, KHÔNG tự checkout: khi Bank Open API đã
 * báo tiền về (checkPaid === true) mà đóng modal chưa bấm Thanh toán thì
 * hiện nhắc rõ để tiền về ngân hàng không rơi mất đơn. Trả về nhãn nút đóng
 * + có hiện cảnh báo không. Đặt ở money-engine (không import react-native)
 * để test thuần được; VietQrModal chỉ dùng lại.
 */
export function vietQrCloseGuard(checkPaid: boolean | undefined): {
  closeLabel: string;
  showPaidWarning: boolean;
} {
  if (checkPaid === true) {
    return { closeLabel: "Đã hiểu — đóng QR", showPaidWarning: true };
  }
  return { closeLabel: "Đóng mã QR", showPaidWarning: false };
}

/**
 * V12 — tự nhận tab thanh toán khi mở form phiếu (luật 01/12, port nguyên):
 * phiếu mới → "paid"; sua_xong → "paid"; chưa sửa xong + chưa thu đồng nào
 * → "unpaid"; trả trước 1 phần → "unpaid". Tab chỉ là chỉ dấu tự nhận,
 * không tạo dòng tiền khi lưu.
 */
export function inferTicketPaymentTab(
  ticket: Pick<RepairTicket, "status" | "id"> | null | undefined,
  sum: { paidTotal: number },
): "paid" | "unpaid" {
  if (!ticket) return "paid"; // phiếu MỚI mặc định "đủ" theo demo
  if (ticket.status === "sua_xong") return "paid";
  if (sum.paidTotal > 0) return "unpaid"; // trả trước 1 phần → chưa đủ
  const unfinished = ticket.status === "nhan_may" || ticket.status === "dang_kiem_tra" || ticket.status === "cho_linh_kien" || ticket.status === "dang_sua";
  return unfinished ? "unpaid" : "paid";
}

/** V13 — badge tiền trên thẻ phiếu, vẽ từ summarizeTicketPayment. */
export function ticketPaymentBadge(sum: {
  totalDue: number;
  paidTotal: number;
  balanceDue: number;
}): "paid" | "partial" | "unpaid" | null {
  if (sum.totalDue <= 0) return null; // phiếu 0đ: không badge tiền
  if (sum.paidTotal >= sum.totalDue) return "paid";
  if (sum.paidTotal > 0) return "partial";
  return "unpaid";
}

/**
 * Gộp events của 2 bản ghi đơn (merge 2 máy / 2 file sao lưu): union theo
 * paymentId/refundId, không nhân đôi; returnedItemAmount lấy max.
 * Đợt 2 (09/12): trùng id thì bản MỚI HƠN (timestamp lớn hơn) thắng —
 * trước đây incoming thắng lặng lẽ không so thời gian. Timestamp bằng nhau
 * thì GIỮ BẢN HIỆN CÓ (current, first-wins) cho ổn định + merge lại cùng
 * cặp không đổi kết quả; thiếu timestamp tính là 0.
 */
export function mergeOrderPaymentEvents(
  current: Order,
  incoming: Order,
  cash: readonly CashEntry[] = [],
): Order {
  const byId = <T extends { paymentId?: string; refundId?: string; timestamp?: number }>(
    list: readonly T[],
  ) => {
    const m = new Map<string, T>();
    for (const e of list) {
      const id = e.paymentId ?? e.refundId ?? "";
      const prev = m.get(id);
      if (!prev || (e.timestamp ?? 0) > (prev.timestamp ?? 0)) m.set(id, e);
    }
    return m;
  };
  const pays = byId([...(current.paymentEvents ?? []), ...(incoming.paymentEvents ?? [])]);
  const refs = byId([...(current.refundEvents ?? []), ...(incoming.refundEvents ?? [])]);
  // N2 (09/12): khử legacy trùng tiền thật. File pre-v6 suy ra pe_legacy từ
  // đúng dòng cash mà PaymentEvent thật đã bao phủ → gộp xong nhân đôi tiền.
  // Event legacy bị bỏ khi tiền thật đã bao phủ đủ số tiền của nó: ưu tiên
  // so với Σ dòng cash thu đã gộp của đơn (phân biệt ca trùng tiền thật với
  // ca tiền mới trùng số tiền ngẫu nhiên); không có cash thì fallback so
  // Σ event thật. Không bỏ legacy mù.
  const realPayTotal = [...pays.values()]
    .filter((e) => !e.legacy)
    .reduce((s, e) => s + Math.max(0, toIntVnd(e.amount)), 0);
  const orderCashPaid =
    cash.length > 0
      ? cash.filter((c) => c.orderId === current.id && c.kind === "thu").reduce((s, c) => s + toIntVnd(c.amount), 0)
      : null;
  for (const [id, e] of [...pays.entries()]) {
    if (!e.legacy) continue;
    // Bỏ legacy khi tiền thật bao phủ đủ số tiền của nó VÀ bao phủ đủ
    // Σ dòng cash thu đã gộp (phân biệt ca trùng tiền thật với ca tiền mới
    // trùng số tiền ngẫu nhiên); không có cash thì chỉ so Σ event thật.
    const covered = realPayTotal >= Math.max(0, toIntVnd(e.amount)) && (orderCashPaid === null || realPayTotal >= orderCashPaid);
    if (covered) pays.delete(id);
  }
  const merged: Order = {
    ...current,
    paymentEvents: [...pays.values()],
    refundEvents: [...refs.values()],
    returnedItemAmount: Math.max(
      toIntVnd(current.returnedItemAmount),
      toIntVnd(incoming.returnedItemAmount),
    ),
    refundAmount: Math.max(toIntVnd(current.refundAmount), toIntVnd(incoming.refundAmount)) || undefined,
    rev: Math.max(toIntVnd(current.rev), toIntVnd(incoming.rev)),
  };
  // V5 (09/12): recompute status sau gộp — trạng thái kết thúc thắng:
  // 1 phía voided → lấy voided (cả 2 voided thì rev lớn hơn thắng, bằng nhau
  // giữ current); cả 2 sống → suy từ events đã gộp (có event: nợ > 0 ?
  // partial : paid; không event: giữ status current).
  const curVoided = current.status === "cancelled" || current.status === "refunded";
  const incVoided = incoming.status === "cancelled" || incoming.status === "refunded";
  if (curVoided || incVoided) {
    if (curVoided && incVoided) {
      const incRev = toIntVnd(incoming.rev);
      const curRev = toIntVnd(current.rev);
      merged.status = incRev > curRev ? incoming.status : current.status;
    } else {
      merged.status = curVoided ? current.status : incoming.status;
    }
    // Giữ refundedAt/refundAmount theo phía voided thắng.
    const winner = merged.status === current.status ? current : incoming;
    if (winner.refundedAt) merged.refundedAt = winner.refundedAt;
    if (winner.statusBeforeCancel) merged.statusBeforeCancel = winner.statusBeforeCancel;
  } else if ((merged.paymentEvents ?? []).length > 0 || (merged.refundEvents ?? []).length > 0) {
    const st = computeOrderPaymentState(merged, cash);
    merged.status = st.debtAmount > 0 ? "partial" : "paid";
  }
  return merged;
}

/**
 * D1 — LÀM LẠI, đợt 3 (09/12, QUYẾT 2 của parent): Dashboard lọc theo
 * THÁNG THU THẬT, khớp luật tháng kép đã chốt (Dashboard giữ "thu thật").
 * Đợt 2 lọc theo tháng gốc của đơn/phiếu là SAI luật — đã bỏ.
 *
 * Quy tắc cố định (ghi rõ để checker đối chiếu):
 * - realizedRevenue của 1 đơn chỉ tính ĐÚNG 1 LẦN, trong đúng 1 tháng: tháng
 *   của PaymentEvent ĐẦU TIÊN (lần thu thật đầu tiên, amount > 0). Số ghi là
 *   số NET cuối cùng (adjustedTotal − refundedCash), kể cả khi hoàn tiền xảy
 *   ra ở tháng khác. Đơn chưa từng thu đồng nào có ngày (không PaymentEvent
 *   và không dòng cash thu) thì realizedRevenue chỉ tính ở kỳ "all" (năm
 *   gốc của đơn), không tính ở tháng riêng lẻ nào.
 * - cashCollectedNet trong 1 tháng = tiền thực thu trong tháng đó: đi bộ
 *   (walk) qua các chuyển động tiền của đơn theo thời gian (PaymentEvent +
 *   RefundEvent, đơn cũ thì dòng cash thu/chi), mỗi bước kẹp số giữ ròng
 *   vào [0, adjustedTotal] để phần vượt thu không làm lệch tổng tháng; tổng
 *   các tháng = kỳ "all" (trừ đúng 1 ngoại lệ đã ghi: đơn legacy status
 *   'paid' không có dòng tiền nào có ngày — phần này chỉ tính ở "all" năm
 *   gốc, vì không có tháng thu thật nào để ghi).
 * - Phiếu: tháng thu đầu tiên lấy từ journal — dòng thu có ticketId (ngày
 *   dòng cash) hoặc, khi phiếu da_tra không có dòng cash riêng, dòng thu
 *   phái sinh của buildJournalEntries (collectYmd = tháng gốc). Phiếu nợ
 *   (paymentModel "debt") chưa thu đồng nào thì realized chỉ tính ở "all".
 * - Phiếu đã link đơn sống không cộng trùng (tiền đã tính ở đơn).
 * - orderCount/repairCount của Dashboard (dòng sub KPI) đếm đúng tập
 *   đơn/phiếu đóng góp realizedRevenue trong kỳ — không đếm theo journal
 *   từng tháng như trước (1 đơn thu 2 tháng sẽ hiện 2 lần ở journal nhưng
 *   realized chỉ tính 1 lần, nên đếm theo journal là lệch tập).
 */
export interface RealizedRevenueTotals {
  realizedRevenue: number;
  cashCollectedNet: number;
  /** Số đơn đóng góp realizedRevenue trong kỳ (đếm ở tháng thu đầu tiên). */
  orderCount: number;
  /** Số phiếu đóng góp realizedRevenue trong kỳ. */
  repairCount: number;
}

/** Ngày (YYYY-MM-DD) của 1 dòng cash: ưu tiên c.date, rồi createdAt. */
function cashRowYmd(c: CashEntry, fallbackYmd: string): string {
  if (isYmd(c.date)) return c.date;
  return ymdVN(c.createdAt) ?? fallbackYmd;
}

/**
 * Tháng thu thật đầu tiên của 1 đơn: tháng của PaymentEvent đầu tiên
 * (amount > 0); đơn cũ chưa có event thì tháng của dòng cash thu sớm nhất.
 * Trả null khi chưa từng thu đồng nào có ngày. Null KHÔNG đồng nghĩa "chưa
 * thu": đơn legacy status='paid' không dòng cash/event vẫn đã thu đủ theo
 * fallback của computeOrderPaymentState — trường hợp đó hướng (A) đợt 4
 * ghi về tháng gốc (xem orderFullyPaidWithoutCollectionDate).
 */
export function orderFirstCollectionYmd(order: Order, cash: readonly CashEntry[]): string | null {
  const origin = orderOriginYmd(order);
  const events = (order.paymentEvents ?? []).filter((e) => Math.max(0, toIntVnd(e.amount)) > 0);
  if (events.length > 0) {
    let best: string | null = null;
    for (const e of events) {
      const ymd = ymdVN(e.timestamp) ?? origin;
      if (!best || ymd < best) best = ymd;
    }
    return best;
  }
  const thuRows = cash.filter((c) => c.orderId === order.id && c.kind === "thu");
  if (thuRows.length > 0) {
    let best: string | null = null;
    for (const c of thuRows) {
      const ymd = cashRowYmd(c, origin);
      if (!best || ymd < best) best = ymd;
    }
    return best;
  }
  return null;
}

/**
 * Đợt 4 — hướng (A) (parent chốt 09/12, sau checker đợt 3 NO-GO D1-N1):
 * đơn ĐÃ THU ĐỦ nhưng KHÔNG có ngày thu nào (orderFirstCollectionYmd =
 * null — đơn legacy status='paid', không PaymentEvent, không dòng cash)
 * thì tháng gốc của đơn là proxy ngày thu: cash + realized ghi về tháng
 * gốc. Tiền đã thu thật rồi, chỉ thiếu ngày; tháng gốc khớp fallback năm
 * gốc code đã dùng sẵn cho kỳ "all" (attrYear = origin year khi first null).
 * CHỈ áp cho đơn đã thu đủ (đã thu = tổng, theo đúng nguồn
 * computeOrderPaymentState dùng — gồm fallback legacy status paid):
 * đơn chưa thu đồng nào và phiếu nợ chưa thu đồng nào KHÔNG áp, vẫn chỉ
 * tính ở kỳ "all" (không đổi). Không đụng badge/công thức PHIẾU.
 */
export function orderFullyPaidWithoutCollectionDate(order: Order, cash: readonly CashEntry[]): boolean {
  if (orderFirstCollectionYmd(order, cash) !== null) return false;
  const st = computeOrderPaymentState(order, cash);
  return st.adjustedTotal > 0 && st.debtAmount === 0 && st.normalizedNetCashHeld > 0;
}

/**
 * Tiền thực giữ của 1 đơn trong 1 kỳ (tháng thu thật). Không có period →
 * normalizedNetCashHeld toàn thời gian (giữ hành vi cũ của kỳ "all" không
 * giới hạn). Kỳ tháng "all" giới hạn theo năm + cộng phần dư không gắn ngày
 * (đơn legacy status='paid' không dòng tiền) vào đúng năm gốc của đơn.
 * Đợt 4 (A): phần dư của đơn ĐÃ THU ĐỦ không ngày thu ghi về THÁNG GỐC
 * (tháng thu thật = tháng gốc); phần dư còn lại (đơn chưa thu đủ) vẫn chỉ
 * tính ở kỳ "all" của năm gốc.
 */
export function orderCashCollectedInPeriod(
  order: Order,
  cash: readonly CashEntry[],
  period?: PeriodFilter,
  attribution: "collect" | "origin" = "collect",
): number {
  const st = computeOrderPaymentState(order, cash);
  if (!period) return st.normalizedNetCashHeld;
  const origin = orderOriginYmd(order);
  const adjustedTotal = st.adjustedTotal;
  // Các chuyển động tiền — theo đúng nguồn mà computeOrderPaymentState dùng
  // (có PaymentEvent thì dùng events, không thì dùng dòng cash; hoàn: có
  // RefundEvent thì dùng refundEvents, không thì refundAmount 1 lần rồi
  // mới tới dòng cash chi) để tổng các tháng khớp normalizedNetCashHeld.
  interface Move {
    ymd: string;
    delta: number;
    seq: number;
  }
  const moves: Move[] = [];
  let seq = 0;
  const events = order.paymentEvents ?? [];
  const rEvents = order.refundEvents ?? [];
  const pushRefundFallback = () => {
    const refundAmt = toIntVnd(order.refundAmount);
    if (refundAmt > 0) {
      // 10/12 (kiem-chi-100k-1012): cùng thứ tự như Migration A — refundedAt
      // (timestamp hoàn thật) trước refundDate (chuỗi legacy có thể sai ngày).
      const ymd = ymdVN(order.refundedAt) ?? ymdVN(order.refundDate) ?? origin;
      moves.push({ ymd, delta: -refundAmt, seq: seq++ });
    } else {
      for (const c of cash.filter((c) => c.orderId === order.id && c.kind === "chi")) {
        moves.push({ ymd: cashRowYmd(c, origin), delta: -Math.max(0, toIntVnd(c.amount)), seq: seq++ });
      }
    }
  };
  if (events.length > 0 || rEvents.length > 0) {
    for (const e of events) {
      moves.push({ ymd: ymdVN(e.timestamp) ?? origin, delta: Math.max(0, toIntVnd(e.amount)), seq: seq++ });
    }
    for (const e of rEvents) {
      moves.push({ ymd: ymdVN(e.timestamp) ?? origin, delta: -Math.max(0, toIntVnd(e.amount)), seq: seq++ });
    }
    if (rEvents.length === 0) pushRefundFallback();
  } else {
    for (const c of cash.filter((c) => c.orderId === order.id && c.kind === "thu")) {
      moves.push({ ymd: cashRowYmd(c, origin), delta: Math.max(0, toIntVnd(c.amount)), seq: seq++ });
    }
    pushRefundFallback();
  }
  // Legacy đơn paid mất thu gốc, chỉ còn thu lại sau hoàn: bù dòng thu
  // gốc phái sinh ở tháng gốc để tiền giữ khớp normalizedNetCashHeld.
  const grossMovesThu = moves.filter((m) => m.delta > 0).reduce((sum, m) => sum + m.delta, 0);
  if (
    order.status === "paid" &&
    st.refundedAmount > 0 &&
    grossMovesThu > 0 &&
    grossMovesThu <= st.refundedAmount &&
    grossMovesThu < st.totalAmount
  ) {
    moves.push({ ymd: origin, delta: st.totalAmount, seq: -1 });
  }
  // Đi bộ theo thời gian; mỗi bước kẹp số giữ ròng vào [0, adjustedTotal]:
  // thu vượt rồi hoàn sau đó thì khoản hoàn ăn phần vượt trước (không làm
  // tổng tháng lệch), và tổng mọi bước = normalizedNetCashHeld.
  // Luật Dashboard 15/12: attribution "origin" gán mọi chuyển động tiền
  // của đơn về tháng gốc (nợ T11 thu T12 tính T11); "collect" giữ tháng
  // thu thật cho Sổ quỹ. Thứ tự đi bộ vẫn theo ngày thật.
  moves.sort((a, b) => (a.ymd < b.ymd ? -1 : a.ymd > b.ymd ? 1 : a.seq - b.seq));
  if (attribution === "origin") for (const m of moves) m.ymd = origin;
  let uncapped = 0;
  let prevCapped = 0;
  let walkTotal = 0;
  let inPeriod = 0;
  for (const m of moves) {
    uncapped += m.delta;
    const capped = Math.min(Math.max(uncapped, 0), adjustedTotal);
    const d = capped - prevCapped;
    prevCapped = capped;
    walkTotal += d;
    if (period.month === "all") {
      if (Number(m.ymd.slice(0, 4)) === period.year) inPeriod += d;
    } else if (inPeriodYmd(m.ymd, period)) {
      inPeriod += d;
    }
  }
  if (period.month === "all") {
    // Phần dư không gắn ngày (chỉ có ở đơn legacy status='paid' không dòng
    // tiền nào) chỉ tính ở kỳ "all" của năm gốc — trừ đơn đã thu đủ không
    // ngày thu thì đợt 4 (A) đã ghi về tháng gốc ở nhánh dưới.
    const residue = st.normalizedNetCashHeld - walkTotal;
    if (residue !== 0 && Number(origin.slice(0, 4)) === period.year) inPeriod += residue;
  } else if (orderFullyPaidWithoutCollectionDate(order, cash)) {
    // Đợt 4 (A): đơn đã thu đủ không ngày thu → phần dư ghi về tháng gốc
    // của đơn (tháng thu thật = tháng gốc), để Σ 12 tháng = kỳ "all" cho
    // tiền thực giữ. Đơn chưa thu đủ không vào nhánh này (vẫn chỉ "all").
    const residue = st.normalizedNetCashHeld - walkTotal;
    if (residue !== 0 && inPeriodYmd(origin, period)) inPeriod += residue;
  }
  return inPeriod;
}

/** realizedRevenue NET của 1 đơn trong 1 kỳ (tháng thu đầu tiên ∈ kỳ). */
function orderRealizedRevenueInPeriod(
  order: Order,
  realizedRevenue: number,
  cash: readonly CashEntry[],
  period?: PeriodFilter,
  attribution: "collect" | "origin" = "origin",
): number {
  if (!period) return realizedRevenue;
  const first = orderFirstCollectionYmd(order, cash);
  if (attribution === "origin") {
    // Dashboard 15/12: doanh thu thực hiện gán tháng gốc đơn, nhưng chỉ
    // khi đã có thu thật (hoặc legacy thu đủ không ngày thu) — nợ chưa
    // thu đồng nào không tính vào tháng riêng lẻ.
    const origin = orderOriginYmd(order);
    if (!first && !orderFullyPaidWithoutCollectionDate(order, cash)) {
      return period.month === "all" && Number(origin.slice(0, 4)) === period.year ? realizedRevenue : 0;
    }
    if (period.month === "all") return Number(origin.slice(0, 4)) === period.year ? realizedRevenue : 0;
    return inPeriodYmd(origin, period) ? realizedRevenue : 0;
  }
  if (period.month === "all") {
    const attrYear = first ? Number(first.slice(0, 4)) : Number(orderOriginYmd(order).slice(0, 4));
    return attrYear === period.year ? realizedRevenue : 0;
  }
  if (first) return inPeriodYmd(first, period) ? realizedRevenue : 0;
  // Đợt 4 (A): đơn đã thu đủ nhưng không có ngày thu nào → realized ghi về
  // tháng gốc của đơn. Đơn chưa thu đồng nào vẫn 0 ở tháng riêng lẻ (chỉ
  // tính ở "all") — không đổi.
  return orderFullyPaidWithoutCollectionDate(order, cash) && inPeriodYmd(orderOriginYmd(order), period)
    ? realizedRevenue
    : 0;
}

/**
 * Các dòng thu của phiếu mà summarizeTicketPayment đếm vào paidTotal:
 * dòng có ticketPaymentId + dòng legacy trực tiếp (không ticketPaymentId,
 * đúng cashId của phiếu khi có).
 */
function ticketCountedThuRows(ticket: RepairTicket, cash: readonly CashEntry[]): CashEntry[] {
  const paymentRows = cash.filter(
    (c) => c.ticketId === ticket.id && c.kind === "thu" && Boolean(c.ticketPaymentId),
  );
  const directLegacyRows = cash.filter(
    (c) =>
      c.ticketId === ticket.id &&
      c.kind === "thu" &&
      !c.ticketPaymentId &&
      (!ticket.cashId || c.id === ticket.cashId),
  );
  return [...paymentRows, ...directLegacyRows];
}

/**
 * Tháng thu thật đầu tiên của 1 phiếu (theo journal): ngày dòng cash thu
 * sớm nhất; phiếu da_tra không dòng cash riêng (không phải nợ) thì journal
 * suy dòng thu phái sinh với collectYmd = tháng gốc. Trả null khi phiếu nợ
 * chưa thu đồng nào → realized chỉ tính ở "all".
 */
export function ticketFirstCollectionYmd(ticket: RepairTicket, cash: readonly CashEntry[]): string | null {
  const origin = ticketOriginYmd(ticket);
  const rows = ticketCountedThuRows(ticket, cash);
  if (rows.length > 0) {
    let best: string | null = null;
    for (const c of rows) {
      const ymd = cashRowYmd(c, origin);
      if (!best || ymd < best) best = ymd;
    }
    return best;
  }
  if (ticket.status === "da_tra" && ticket.paymentModel !== "debt" && toIntVnd(ticket.price) > 0) {
    return origin;
  }
  return null;
}

/**
 * Phần hoàn ghi trên phiếu (`refundAmount`, data cũ/import) chưa có dòng chi
 * nào đại diện: trừ các dòng chi gắn phiếu và — khi phiếu link đơn sống —
 * dòng chi gắn đơn link (hoàn qua đơn đã emit `order_refund` ở nhánh đơn,
 * refundAmount trên phiếu chỉ là gương của cùng khoản hoàn). Dòng chi gắn
 * cả 2 id chỉ đếm 1 lần. Phần còn lại > 0 là hoàn thật chưa vào journal /
 * tiền giữ ròng, phải suy 1 dòng `ticket_refund` phái sinh (15/12, vòng
 * sửa NO-GO: phiếu legacy refundAmount không dòng chi thì lãi/két chưa trừ
 * hoàn trong khi Đã thu ròng đã trừ).
 */
function ticketRefundAmountMissingChi(
  ticket: RepairTicket,
  cash: readonly CashEntry[],
  linkedOrderId?: string,
): number {
  const recorded = Math.max(0, toIntVnd(ticket.refundAmount));
  if (recorded <= 0) return 0;
  const represented = cash
    .filter(
      (c) =>
        c.kind === "chi" &&
        (c.ticketId === ticket.id || (linkedOrderId !== undefined && c.orderId === linkedOrderId)),
    )
    .reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
  return Math.max(0, recorded - represented);
}

/**
 * Phần hoàn thiếu dòng chi được phép suy thành dòng phái sinh: kẹp theo
 * tiền đã thu thật còn giữ (paidTotal − phần chi đã đại diện) để phiếu
 * chưa thu đồng nào (nợ/cancelled legacy chỉ ghi refundAmount) không bị
 * suy chi âm két/lãi khống. Một nguồn duy nhất cho journal (két/lãi) +
 * tiền giữ ròng KPI + retained phiếu hủy — 3 nơi phải ra cùng 1 số
 * (15/12 vòng NO-GO 2).
 */
/**
 * Một luật duy nhất cho chi gắn cả orderId + ticketId (15/12 vòng NO-GO 2):
 * chi có orderId thuộc đơn TỒN TẠI (đơn link, đơn khác, kể cả voided) đã
 * trừ ở phía đơn đó — journal emit đúng 1 lần ở nhánh đơn — nên mọi walk
 * phía phiếu (da_tra / cancelled retained / phiếu link) KHÔNG trừ nữa.
 * Chi không orderId hoặc orderId không tồn tại thì journal emit ở nhánh
 * phiếu, phía phiếu phải trừ.
 */
function chiBelongsToExistingOrder(c: CashEntry, orders: readonly Order[]): boolean {
  return Boolean(c.orderId) && orders.some((o) => o.id === c.orderId);
}

function ticketDerivedRefundAmount(
  ticket: RepairTicket,
  cash: readonly CashEntry[],
  linkedOrderId: string | undefined,
  paidTotal: number,
): number {
  const missing = ticketRefundAmountMissingChi(ticket, cash, linkedOrderId);
  if (missing <= 0) return 0;
  const represented = Math.max(0, toIntVnd(ticket.refundAmount)) - missing;
  return Math.min(missing, Math.max(0, paidTotal - represented));
}

/**
 * Tiền thực giữ của 1 phiếu (chưa link đơn sống) trong 1 kỳ. Không có
 * period → paidTotal toàn thời gian (giữ hành vi cũ). Có dòng cash thì đi
 * bộ kẹp trần = giá phiếu; không dòng cash nhưng da_tra không phải nợ thì
 * toàn bộ paidTotal ghi vào tháng gốc (dòng thu phái sinh của journal).
 */
export function ticketCashCollectedInPeriod(
  ticket: RepairTicket,
  orders: readonly Order[],
  cash: readonly CashEntry[],
  linkMap: Map<string, string>,
  period?: PeriodFilter,
  attribution: "collect" | "origin" = "collect",
): number {
  const paidTotal = summarizeTicketPaymentGross(ticket, orders, cash, linkMap).paidTotal;
  const origin = ticketOriginYmd(ticket);
  const total = Math.max(0, toIntVnd(ticket.price));
  const thuRows = ticketCountedThuRows(ticket, cash);
  // 15/12 (fix KPI Đã thu ròng): phiếu sống hoàn một phần (dòng chi gắn
  // phiếu) phải trừ khỏi tiền giữ ròng — trước đây chỉ đi bộ dòng thu nên
  // cashCollectedNet của phiếu là thu gộp. Đi bộ thu+chi, kẹp [0, giá phiếu]
  // như ticketRetainedCashInPeriod của phiếu hủy.
  const chiRows = cash.filter(
    (c) => c.ticketId === ticket.id && c.kind === "chi" && !chiBelongsToExistingOrder(c, orders),
  );
  // 15/12 (vòng NO-GO 2): tiền giữ ròng đi bộ đúng các chuyển động journal
  // emit — gồm dòng thu legacy phái sinh (phiếu da_tra không dòng thu,
  // không phải nợ: journal suy thu = giá phiếu ở tháng gốc) và dòng chi
  // hoàn phái sinh phần refundAmount thiếu chi. Trước đây walk chỉ có chi
  // mà không có thu suy ra nên held kẹp về 0, mất luôn phần thu legacy
  // (Đã thu 0 trong khi két/lãi đúng 1tr/300k).
  if (
    thuRows.length === 0 &&
    !linkMap.has(ticket.id) &&
    ticket.status === "da_tra" &&
    ticket.paymentModel !== "debt" &&
    total > 0 &&
    paidTotal > 0
  ) {
    thuRows.push({
      id: `derived:ticket:${ticket.id}`,
      kind: "thu",
      amount: paidTotal,
      method: ticket.method || "tien_mat",
      note: "",
      date: origin,
      ticketId: ticket.id,
      createdAt: ticket.createdAt || 0,
    });
  }
  // Legacy phiếu đã trả đủ mất thu gốc, hoàn ghi refundAmount rồi thu
  // lại: bù dòng thu gốc phái sinh để tiền giữ không về 0 sau thu lại.
  const countedThuSum = thuRows.reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
  const chiSumForLegacy = chiRows.reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
  if (
    countedThuSum > 0 &&
    !linkMap.has(ticket.id) &&
    ticket.status === "da_tra" &&
    ticket.paymentModel !== "debt" &&
    toIntVnd(ticket.refundAmount) > 0 &&
    countedThuSum <= Math.max(chiSumForLegacy, toIntVnd(ticket.refundAmount)) &&
    total > 0
  ) {
    thuRows.push({
      id: `derived:ticket:${ticket.id}`,
      kind: "thu",
      amount: total,
      method: ticket.method || "tien_mat",
      note: "",
      date: origin,
      ticketId: ticket.id,
      createdAt: ticket.createdAt || 0,
    });
  }
  const missingRefund = ticketDerivedRefundAmount(ticket, cash, linkMap.get(ticket.id), paidTotal);
  if (missingRefund > 0) {
    chiRows.push({
      id: `derived:ticket-refund:${ticket.id}`,
      kind: "chi",
      amount: missingRefund,
      method: ticket.refundMethod || ticket.method || "tien_mat",
      note: "",
      date: isYmd(ticket.refundDate) ? ticket.refundDate : origin,
      ticketId: ticket.id,
      createdAt: ticket.refundedAt || ticket.createdAt || 0,
    });
  }
  if (!period) {
    if (thuRows.length === 0 && chiRows.length === 0) {
      return Math.max(0, paidTotal - Math.max(0, toIntVnd(ticket.refundAmount)));
    }
    let held = 0;
    const sortedAll = [...thuRows, ...chiRows].sort(
      (a, b) =>
        cashRowYmd(a, origin).localeCompare(cashRowYmd(b, origin)) || (a.createdAt || 0) - (b.createdAt || 0),
    );
    for (const c of sortedAll) {
      held = Math.min(total, Math.max(0, held + (c.kind === "thu" ? toIntVnd(c.amount) : -toIntVnd(c.amount))));
    }
    return held;
  }
  if (thuRows.length > 0 || chiRows.length > 0) {
    const sorted = [...thuRows, ...chiRows]
      .slice()
      .sort(
        (a, b) =>
          cashRowYmd(a, origin).localeCompare(cashRowYmd(b, origin)) || (a.createdAt || 0) - (b.createdAt || 0),
      );
    let held = 0;
    let inPeriod = 0;
    for (const c of sorted) {
      const before = held;
      held = Math.min(total, Math.max(0, held + (c.kind === "thu" ? toIntVnd(c.amount) : -toIntVnd(c.amount))));
      const d = held - before;
      const ymd = attribution === "origin" ? origin : cashRowYmd(c, origin);
      if (period.month === "all") {
        if (Number(ymd.slice(0, 4)) === period.year) inPeriod += d;
      } else if (inPeriodYmd(ymd, period)) {
        inPeriod += d;
      }
    }
    return inPeriod;
  }
  if (ticket.status === "da_tra" && ticket.paymentModel !== "debt" && total > 0) {
    // Legacy không dòng tiền: tiền giữ ròng = đã thu − hoàn ghi trên phiếu.
    const netPaid = Math.max(0, paidTotal - Math.max(0, toIntVnd(ticket.refundAmount)));
    if (period.month === "all") return Number(origin.slice(0, 4)) === period.year ? netPaid : 0;
    return inPeriodYmd(origin, period) ? netPaid : 0;
  }
  return 0;
}

/**
 * Tiền tiệm thực giữ của 1 phiếu ĐÃ HỦY trong kỳ (V4, 09/12): Σ thu − Σ chi
 * theo tháng thu/hoàn thật, kẹp vào [0, total] theo thứ tự thời gian (cùng
 * cách walk như ticketCashCollectedInPeriod). Phiếu hủy không đóng góp
 * realizedRevenue và không đếm repairCount — chỉ đóng góp cashCollectedNet.
 */
export function ticketRetainedCashInPeriod(
  ticket: RepairTicket,
  cash: readonly CashEntry[],
  period?: PeriodFilter,
  attribution: "collect" | "origin" = "collect",
  orders: readonly Order[] = [],
): number {
  const total = Math.max(0, toIntVnd(ticket.price));
  const origin = ticketOriginYmd(ticket);
  const rows = cash.filter(
    (c) =>
      c.ticketId === ticket.id &&
      (c.kind === "thu" || (c.kind === "chi" && !chiBelongsToExistingOrder(c, orders))),
  );
  // 15/12 (vòng NO-GO 2, Nhẹ): phiếu hủy legacy ghi refundAmount nhưng
  // thiếu dòng chi hoàn → walk trừ phần thiếu phái sinh như journal, hoàn
  // không mất tích; chưa thu đồng nào thì phần phái sinh = 0 (không âm).
  const directPaid = Math.min(
    total,
    rows.filter((c) => c.kind === "thu").reduce((s, c) => s + Math.max(0, toIntVnd(c.amount)), 0),
  );
  const missingRefund = ticketDerivedRefundAmount(ticket, cash, undefined, directPaid);
  if (missingRefund > 0) {
    rows.push({
      id: `derived:ticket-refund:${ticket.id}`,
      kind: "chi",
      amount: missingRefund,
      method: ticket.refundMethod || ticket.method || "tien_mat",
      note: "",
      date: isYmd(ticket.refundDate) ? ticket.refundDate : origin,
      ticketId: ticket.id,
      createdAt: ticket.refundedAt || ticket.createdAt || 0,
    });
  }
  rows.sort(
    (a, b) =>
      cashRowYmd(a, origin).localeCompare(cashRowYmd(b, origin)) || (a.createdAt || 0) - (b.createdAt || 0),
  );
  let retained = 0;
  let inPeriod = 0;
  for (const c of rows) {
    const ymd = attribution === "origin" ? origin : cashRowYmd(c, origin);
    const before = retained;
    retained = Math.min(total, Math.max(0, retained + (c.kind === "thu" ? toIntVnd(c.amount) : -toIntVnd(c.amount))));
    const d = retained - before;
    if (!period) {
      inPeriod += d;
    } else if (period.month === "all") {
      if (Number(ymd.slice(0, 4)) === period.year) inPeriod += d;
    } else if (inPeriodYmd(ymd, period)) {
      inPeriod += d;
    }
  }
  return inPeriod;
}

/**
 * Hoàn của phiếu link đơn sống mà phía đơn CHƯA trừ (fallback cho thành
 * phần không gộp được, vd đơn chứa phiếu chưa trả máy): chi gắn ticketId
 * không đơn tồn tại nào đứng tên + phần refundAmount thiếu chi, trừ phần
 * hoàn phía đơn đã trừ mà không có chi gắn đơn đại diện.
 */
function linkedTicketRefundNotCountedInOrder(
  ticket: RepairTicket,
  order: Order,
  orders: readonly Order[],
  cash: readonly CashEntry[],
  linkMap: Map<string, string>,
  period?: PeriodFilter,
): number {
  const chiTicketOnly = cash
    .filter(
      (c) => c.ticketId === ticket.id && c.kind === "chi" && !chiBelongsToExistingOrder(c, orders),
    )
    .reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
  const paidTotal = summarizeTicketPaymentGross(ticket, orders, cash, linkMap).paidTotal;
  const missing = ticketDerivedRefundAmount(ticket, cash, order.id, paidTotal);
  const orderChiSum = cash
    .filter((c) => c.orderId === order.id && c.kind === "chi")
    .reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
  const orderAccountedWithoutChi = Math.max(
    0,
    computeOrderPaymentState(order, cash).refundedAmount - orderChiSum,
  );
  const deduction = Math.max(0, chiTicketOnly + missing - orderAccountedWithoutChi);
  if (deduction <= 0) return 0;
  if (!period) return deduction;
  return inPeriodYmd(ticketOriginYmd(ticket), period) ? deduction : 0;
}

/**
 * THÀNH PHẦN LIÊN KẾT PHIẾU↔ĐƠN (17/12 vòng 2): phiếu đã trả máy link
 * đơn sống (kể cả giỏ mới mang phần còn lại) là MỘT khoản kinh tế —
 * nợ/doanh thu/tiền giữ tính trên cả thành phần, không cộng nợ đơn +
 * nợ phiếu rồi trừ trùng ước lượng. Hoàn gắn nhánh này, thu lại nhánh
 * kia vẫn về đúng một số:
 * - basis = Σ giá phiếu − Σ dòng phiếu trong các đơn + Σ tổng sau trả
 *   của các đơn (trả trước nằm ngoài đơn, dòng giỏ mang phần còn lại,
 *   giảm giá giỏ làm basis giảm đúng phần giảm).
 * - net = Σ directNet phiếu + Σ tiền giữ ròng không kẹp của đơn.
 * - debt = max(0, basis − net); tiền giữ = kẹp net vào [0, basis].
 * Chỉ gộp khi mọi dòng phiếu trong đơn đều là phiếu đã trả máy trong
 * thành phần; phiếu chưa trả máy giữ luật cũ (chưa phải nợ).
 */
interface LinkedTicketComponent {
  orders: Order[];
  tickets: RepairTicket[];
  orderIds: Set<string>;
  ticketIds: Set<string>;
  basis: number;
  net: number;
  debt: number;
  cashHeld: number;
  cashRefundTotal: number;
  /** Hoàn tiền mặt còn chưa thu lại (thu sau hoàn mới bù). */
  cashRefundOutstanding: number;
  originYmd: string;
}

function linkedTicketComponents(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): LinkedTicketComponent[] {
  const liveOrders = orders.filter((o) => !isOrderVoided(o));
  const daTraTickets = tickets.filter((t) => t.status === "da_tra");
  const ticketById = new Map(tickets.map((t) => [t.id, t]));
  const adjacency = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string) => {
    if (!adjacency.has(a)) adjacency.set(a, new Set());
    if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a)!.add(b);
    adjacency.get(b)!.add(a);
  };
  for (const t of daTraTickets) {
    for (const o of linkedLiveOrdersForTicket(t, liveOrders)) {
      addEdge(`t:${t.id}`, `o:${o.id}`);
    }
  }
  const orderById = new Map(liveOrders.map((o) => [o.id, o]));
  const daTraById = new Map(daTraTickets.map((t) => [t.id, t]));
  const visited = new Set<string>();
  const components: LinkedTicketComponent[] = [];
  for (const key of adjacency.keys()) {
    if (visited.has(key)) continue;
    const stack = [key];
    const nodes: string[] = [];
    while (stack.length) {
      const cur = stack.pop()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      nodes.push(cur);
      for (const next of adjacency.get(cur) ?? []) stack.push(next);
    }
    const compOrders = nodes
      .filter((n) => n.startsWith("o:"))
      .map((n) => orderById.get(n.slice(2))!)
      .filter(Boolean)
      .sort((a, b) => orderOriginYmd(a).localeCompare(orderOriginYmd(b)) || (a.createdAt || 0) - (b.createdAt || 0));
    const compTickets = nodes
      .filter((n) => n.startsWith("t:"))
      .map((n) => daTraById.get(n.slice(2))!)
      .filter(Boolean)
      .sort((a, b) => ticketOriginYmd(a).localeCompare(ticketOriginYmd(b)) || (a.createdAt || 0) - (b.createdAt || 0));
    if (!compOrders.length || !compTickets.length) continue;
    // Đơn chứa dòng phiếu chưa trả máy (hoặc phiếu hủy) → không gộp,
    // giữ cách tính cũ cho cả thành phần để không mất nợ đơn phần đó.
    const hasNonDaTraLine = compOrders.some((o) =>
      (o.items ?? []).some((it) => {
        if (!it.ticketId) return false;
        const t = ticketById.get(it.ticketId);
        return t !== undefined && t.status !== "da_tra";
      }),
    );
    if (hasNonDaTraLine) continue;
    const ticketIds = new Set(compTickets.map((t) => t.id));
    let basis = compTickets.reduce((sum, t) => sum + Math.max(0, toIntVnd(t.price)), 0);
    let net = 0;
    let cashRefundTotal = 0;
    for (const t of compTickets) {
      const pos = ticketMoneyPosition(t, orders, cash);
      net += pos.directNet;
      cashRefundTotal += pos.chiEffective + pos.missingRefund;
    }
    for (const o of compOrders) {
      const st = computeOrderPaymentState(o, cash);
      basis += st.adjustedTotal;
      basis -= (o.items ?? [])
        .filter((it) => it.ticketId && ticketIds.has(it.ticketId))
        .reduce((sum, it) => sum + Math.max(0, toIntVnd(it.paidTicketPrice ?? it.price)), 0);
      net += orderNetRawAmount(o, cash);
      cashRefundTotal += st.refundedCashAmount;
    }
    basis = Math.max(0, basis);
    // Hoàn chưa thu lại của cả thành phần: đi bộ mọi dòng thu/chi của
    // đơn + phiếu (chi cả hai id đếm một lần) + hoàn thiếu dòng chi.
    const refundMoves: Array<{ at: number; thu: number; refundCash: number; seq: number }> = [];
    let moveSeq = 0;
    const seenCash = new Set<string>();
    // 20/12: hoàn gắn hàng trả đã giảm basis (adjustedTotal) nên không
    // tính vào hoàn tiền mặt chưa thu lại — trừ nữa là trừ 2 lần.
    const returnPortionByCash = new Map<string, number>();
    for (const o of compOrders) {
      const chi = cash.filter((c) => c.orderId === o.id && c.kind === "chi");
      for (const [id, portion] of returnRefundPortionByCashId(o, chi)) returnPortionByCash.set(id, portion);
    }
    for (const c of cash) {
      const inComponent =
        (c.orderId !== null && c.orderId !== undefined && compOrders.some((o) => o.id === c.orderId)) ||
        (c.ticketId !== null && c.ticketId !== undefined && ticketIds.has(c.ticketId));
      if (!inComponent || seenCash.has(c.id)) continue;
      seenCash.add(c.id);
      refundMoves.push({
        at: cashRowTimestamp(c),
        thu: c.kind === "thu" ? Math.max(0, toIntVnd(c.amount)) : 0,
        refundCash: c.kind === "chi" ? Math.max(0, toIntVnd(c.amount) - (returnPortionByCash.get(c.id) ?? 0)) : 0,
        seq: moveSeq++,
      });
    }
    for (const t of compTickets) {
      const pos = ticketMoneyPosition(t, orders, cash);
      if (pos.missingRefund > 0) {
        refundMoves.push({
          at: t.refundedAt || (isYmd(t.refundDate) ? Date.parse(`${t.refundDate}T00:00:00Z`) : t.createdAt || 0),
          thu: 0,
          refundCash: pos.missingRefund,
          seq: moveSeq++,
        });
      }
    }
    const cashRefundOutstanding = Math.min(
      cashRefundTotal,
      refundOutstandingFromMoves(refundMoves),
    );
    const originYmd = [
      ...compTickets.map((t) => ticketOriginYmd(t)),
      ...compOrders.map((o) => orderOriginYmd(o)),
    ].sort().slice(-1)[0];
    components.push({
      orders: compOrders,
      tickets: compTickets,
      orderIds: new Set(compOrders.map((o) => o.id)),
      ticketIds,
      basis,
      net,
      // Nợ kẹp ở basis (17/12 vòng 3, lỗi Nhẹ checker vòng 2): hoàn vượt
      // tiền giữ (net âm) thì nợ tối đa = tổng phải thu thành phần, phần
      // hoàn vượt là tiền tiệm chi thừa — không phải nợ khách thêm. Trước
      // đây nợ 2tr trên phiếu 1,5tr trong khi thẻ phiếu/Dashboard kẹp 1,5tr.
      debt: Math.max(0, basis - Math.min(basis, Math.max(0, net))),
      cashHeld: Math.min(basis, Math.max(0, net)),
      cashRefundTotal,
      cashRefundOutstanding,
      originYmd,
    });
  }
  return components;
}


/**
 * VỊ THẾ HIỂN THỊ CỦA THẺ ĐƠN THEO THÀNH PHẦN PHIẾU↔ĐƠN (17/12 vòng 3,
 * checker vòng 2 NO-GO): tổng nợ/Việc cần làm/Khách nợ/Dashboard đã tính
 * thành phần từ vòng 2, nhưng thẻ đơn còn đọc debtAmount riêng đơn nên
 * hoàn gắn orderId/cả hai rồi thu lại qua phiếu/giỏ mới vẫn hiện
 * "Còn nợ 500.000đ · 33,3% · Chưa thu đủ" + nút Thu thêm thu trùng.
 * Hàm này là nguồn hiển thị DUY NHẤT cho thẻ đơn/status/%/badge/chip/
 * tổng nhóm/modal thu thêm/hóa đơn/hub Giao dịch/OperatingFlow:
 * - Đơn ngoài thành phần: nguyên vị thế riêng đơn cũ.
 * - Đơn trong thành phần: Σ balanceDue các thẻ = nợ thành phần
 *   (comp.debt, đã kẹp basis). Phân bổ từ nợ riêng từng đơn, phần chênh
 *   lệch thành phần (thu lại chéo nhánh làm nợ thành phần thấp hơn Σ nợ
 *   riêng, hoặc hoàn gắn phiếu làm nợ thành phần cao hơn) cộng/trừ vào
 *   các thẻ theo thứ tự ngày gốc, kẹp [0, tổng thẻ] từng thẻ — trả trước
 *   qua giỏ giữ nguyên thẻ giỏ (nợ giỏ = nợ thành phần, tiền trả trước
 *   nằm ở phiếu không lấp thẻ giỏ), giỏ mới thu lại thì thẻ gốc hết nợ.
 * - paidTotal = tổng thẻ − balanceDue; % cùng luật paidDebtPercent.
 * - Đơn đại diện (sớm nhất thành phần) mang lãi/hoàn/doanh thu của cả
 *   thành phần (profitSourceIds = mọi đơn+phiếu thành phần để
 *   paymentProfitTimeline cộng đúng lãi lũy kế thành phần, expectedProfitTotal
 *   = basis − vốn thành phần − hoàn gắn hàng trả); đơn còn lại lãi/hoàn
 *   thành phần = 0 để Σ OperatingFlow không đếm đôi, timeline thẻ của
 *   chúng vẫn đọc dòng riêng của chúng.
 * KHÔNG đổi tiền riêng đơn: grossPaidAmount/refundedAmount/netCashHeld/
 * refundable của computeOrderPaymentState giữ nguyên luật PaymentEvent
 * cho server hoàn tiền/checkout — tiền phiếu không cộng vào gross đơn.
 */
export interface OrderDisplayPaymentState {
  orderId: string;
  totalDue: number;
  paidTotal: number;
  /** Tiền giữ hiển thị (OperatingFlow paidNet): đơn sống = paidTotal. */
  paidNet: number;
  balanceDue: number;
  paidPercent: number;
  debtPercent: number;
  status: Order["status"];
  paymentStatus: PaymentSummary["paymentStatus"];
  isPartialRefund: boolean;
  /** Số đã hoàn hiện trên thẻ/OperatingFlow (đại diện = cả thành phần). */
  refundAmount: number;
  realizedRevenue: number;
  inComponent: boolean;
  isComponentRepresentative: boolean;
  /** Nguồn journal cho timeline lãi của thẻ này. */
  profitSourceIds: string[];
  /** Lãi tổng dự kiến khi thu đủ (đại diện thành phần; null = đọc journal). */
  expectedProfitTotal: number | null;
}

export function buildOrderDisplayPaymentStates(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): Map<string, OrderDisplayPaymentState> {
  const out = new Map<string, OrderDisplayPaymentState>();
  for (const o of orders) {
    const st = computeOrderPaymentState(o, cash);
    const voided = isOrderVoided(o);
    // Vong 4 F2 (DH0102): Nhom 1 song khong hien no o bat ky dang nao
    // (badge/cot Con no/nut Thu them/chip/modal/hoa don doc tu map nay)
    // — legacy partial phu kien thieu 150k truoc day badge "Con no"
    // nhung cot 0d va 150k khong nam o Khach/cong no nao. Tien that
    // (paidTotal/computeOrderPaymentState) giu nguyen, khong bu/sua tien.
    // Thanh phan phieu ben duoi ghi de neu co no phieu that lien ket.
    const group1NoDebt = !voided && classifyOrderGroup(o) === 1;
    out.set(o.id, {
      orderId: o.id,
      totalDue: st.adjustedTotal,
      paidTotal: st.cardPaidAmount,
      paidNet: st.normalizedNetCashHeld,
      balanceDue: group1NoDebt ? 0 : st.debtAmount,
      paidPercent: st.paidPercent,
      debtPercent: group1NoDebt ? 0 : st.debtPercent,
      status: voided
        ? st.grossPaidAmount > 0 && st.grossPaidAmount >= st.adjustedTotal
          ? "paid"
          : o.status
        : group1NoDebt
          ? "paid"
          : st.debtAmount > 0
            ? "partial"
            : "paid",
      paymentStatus: group1NoDebt
        ? st.adjustedTotal === 0
          ? "not_due"
          : "paid"
        : st.paymentStatus,
      isPartialRefund: st.isPartialRefund,
      refundAmount: st.refundedAmount,
      realizedRevenue: st.realizedRevenue,
      inComponent: false,
      isComponentRepresentative: false,
      profitSourceIds: [o.id],
      expectedProfitTotal: null,
    });
  }

  for (const comp of linkedTicketComponents(orders, tickets, cash)) {
    // Phân bổ nợ thành phần về từng thẻ từ nợ riêng từng đơn.
    const balances = new Map<string, number>();
    let ownDebtSum = 0;
    for (const o of comp.orders) {
      const own = out.get(o.id)!.balanceDue;
      balances.set(o.id, own);
      ownDebtSum += own;
    }
    let delta = comp.debt - ownDebtSum;
    for (const o of comp.orders) {
      if (delta === 0) break;
      const totalDue = out.get(o.id)!.totalDue;
      const cur = balances.get(o.id)!;
      if (delta < 0) {
        const take = Math.min(cur, -delta);
        balances.set(o.id, cur - take);
        delta += take;
      } else {
        const add = Math.min(Math.max(0, totalDue - cur), delta);
        balances.set(o.id, cur + add);
        delta -= add;
      }
    }
    // Vốn thành phần: vốn phiếu + vốn món ngoài dòng phiếu (trừ món đã
    // trả) — cùng cách assignLinkedComponentProfit tách phần, để lãi dự
    // kiến của thẻ đại diện khớp lãi journal khi thu đủ.
    let componentCost = comp.tickets.reduce((sum, t) => sum + ticketPartsCost(t.parts), 0);
    let returnedRefundTotal = 0;
    for (const o of comp.orders) {
      returnedRefundTotal += computeOrderPaymentState(o, cash).refundedReturnAmount;
      for (const it of o.items ?? []) {
        if (it.ticketId && comp.ticketIds.has(it.ticketId)) continue;
        const qty = it.ticketId ? 1 : Math.max(1, toIntVnd(it.qty, 1));
        componentCost += toIntVnd(it.cost) * qty;
      }
      for (const ri of o.returnedItems ?? []) {
        const item = (o.items ?? []).find((x) => x.productId === ri.productId);
        if (!item || (item.ticketId && comp.ticketIds.has(item.ticketId))) continue;
        const qty = item.ticketId ? 1 : Math.max(1, toIntVnd(ri.qty, 1));
        componentCost = Math.max(0, componentCost - toIntVnd(item.cost) * qty);
      }
    }
    const componentRefundTotal = comp.cashRefundTotal + returnedRefundTotal;
    const componentRealizedRevenue = Math.max(
      0,
      Math.min(comp.basis, comp.basis - comp.cashRefundOutstanding),
    );
    comp.orders.forEach((o, idx) => {
      const d = out.get(o.id)!;
      const balanceDue = balances.get(o.id)!;
      const paidTotal = Math.max(0, d.totalDue - balanceDue);
      const { paidPercent, debtPercent } = paidDebtPercent({
        isVoided: false,
        paidAmount: paidTotal,
        total: d.totalDue,
      });
      const isRep = idx === 0;
      out.set(o.id, {
        ...d,
        paidTotal,
        paidNet: paidTotal,
        balanceDue,
        paidPercent,
        debtPercent,
        status: balanceDue > 0 ? "partial" : "paid",
        paymentStatus:
          d.totalDue === 0 ? "not_due" : balanceDue === 0 ? "paid" : paidTotal > 0 ? "partial" : "unpaid",
        isPartialRefund: isRep && componentRefundTotal > 0 && balanceDue === 0,
        refundAmount: isRep ? componentRefundTotal : 0,
        realizedRevenue: isRep ? componentRealizedRevenue : 0,
        inComponent: true,
        isComponentRepresentative: isRep,
        profitSourceIds: isRep
          ? [...comp.orders.map((x) => x.id), ...comp.tickets.map((x) => x.id)]
          : [o.id],
        expectedProfitTotal: isRep ? comp.basis - componentCost : null,
      });
    });
  }
  return out;
}

export function computeRealizedRevenueTotals(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
  period?: PeriodFilter,
): RealizedRevenueTotals {
  let realizedRevenue = 0;
  let cashCollectedNet = 0;
  let orderCount = 0;
  let repairCount = 0;
  // Thành phần phiếu↔đơn (17/12 vòng 2): đơn trong thành phần KHÔNG
  // cộng riêng ở vòng đơn; cả thành phần cộng một lần ở vòng phiếu
  // (tiền giữ kẹp basis, doanh thu hồi đủ khi thu lại sau hoàn) gán
  // tháng gốc thành phần — hoàn/thu lại chéo nhánh không lệch két,
  // giỏ chưa thu mà đã trả trước vẫn đủ doanh thu tháng gốc.
  const components = linkedTicketComponents(orders, tickets, cash);
  const componentOrderIds = new Set(components.flatMap((c) => [...c.orderIds]));
  const componentByTicket = new Map<string, LinkedTicketComponent>();
  for (const comp of components) for (const t of comp.tickets) componentByTicket.set(t.id, comp);
  const processedComponents = new Set<LinkedTicketComponent>();
  for (const o of orders) {
    if (componentOrderIds.has(o.id)) continue;
    const st = computeOrderPaymentState(o, cash);
    const realizedInPeriod = orderRealizedRevenueInPeriod(o, st.realizedRevenue, cash, period);
    const cashInPeriod = orderCashCollectedInPeriod(o, cash, period, "origin");
    realizedRevenue += realizedInPeriod;
    cashCollectedNet += cashInPeriod;
    if (realizedInPeriod > 0) orderCount++;
  }
  const linkMap = buildTicketOrderLinks(orders, tickets);
  for (const t of tickets) {
    const comp = componentByTicket.get(t.id);
    if (comp) {
      if (!processedComponents.has(comp)) {
        processedComponents.add(comp);
        const pairRealized = Math.min(
          comp.basis,
          comp.basis - comp.cashRefundOutstanding,
        );
        const inOriginPeriod =
          !period ||
          (period.month === "all"
            ? Number(comp.originYmd.slice(0, 4)) === period.year
            : inPeriodYmd(comp.originYmd, period));
        if (inOriginPeriod) cashCollectedNet += comp.cashHeld;
        const hasCollection =
          comp.net > 0 ||
          comp.orders.some(
            (o) => orderFirstCollectionYmd(o, cash) !== null || orderFullyPaidWithoutCollectionDate(o, cash),
          ) ||
          comp.tickets.some((tk) => ticketFirstCollectionYmd(tk, cash) !== null);
        if (inOriginPeriod && (!period || period.month === "all" || hasCollection)) {
          realizedRevenue += pairRealized;
          if (pairRealized > 0) orderCount += comp.orders.length;
        }
      }
      continue;
    }
    const linkedOrderId = linkMap.get(t.id);
    if (linkedOrderId) {
      // Phiếu đã link đơn sống: phần tiền ở đơn tính ở đơn, không cộng
      // trùng. Nhưng tiền thu TRỰC TIẾP gắn phiếu (trả trước trước khi qua
      // giỏ, thu nợ phiếu sau khi đơn đã thu đủ) không nằm trong
      // PaymentEvent của đơn — đơn giỏ chỉ mang phần còn lại — nên phải
      // cộng phần chưa trùng vào Đã thu giữ ròng + doanh thu thực hiện
      // tháng gốc phiếu (17/12, rà Sổ quỹ L-1: trước đây trả trước rơi
      // khỏi Dashboard, Sổ quỹ/journal vẫn đủ). Phần trùng lấy từ
      // linkedTicketOverlap sẵn có (dòng đơn legacy mang nguyên giá phiếu
      // → trùng hết, cộng 0; dòng giỏ mang phần còn lại → trùng 0), kẹp
      // trần giá phiếu để thu vượt không thổi doanh thu. Hoàn gắn phiếu
      // phía đơn không thấy vẫn trừ như cũ (15/12 vòng NO-GO).
      if (t.status === "da_tra" || t.status === "cancelled") {
        const order = orders.find((o) => o.id === linkedOrderId);
        if (order) {
          const origin = ticketOriginYmd(t);
          const inOriginPeriod =
            !period ||
            (period.month === "all"
              ? Number(origin.slice(0, 4)) === period.year
              : inPeriodYmd(origin, period));
          const lines = (order.items ?? []).filter((it) => it.ticketId === t.id);
          const lineThu = lines.reduce((acc, it) => acc + toIntVnd(it.paidTicketPrice ?? it.price), 0);
          const directThu = cash
            .filter((c) => c.ticketId === t.id && c.kind === "thu")
            .reduce((acc, c) => acc + Math.max(0, toIntVnd(c.amount)), 0);
          const overlap = linkedTicketOverlap(t, lines, cash, order, orders).thuOverlap;
          const ticketPrice = Math.max(0, toIntVnd(t.price));
          const st = computeOrderPaymentState(order, cash);
          const cap =
            lines.length > 0
              ? Math.max(0, ticketPrice - lineThu)
              : Math.max(0, ticketPrice - Math.min(ticketPrice, st.adjustedTotal));
          const directAdd = Math.min(Math.max(0, directThu - overlap), cap);
          const refundNotInOrder = linkedTicketRefundNotCountedInOrder(
            t, order, orders, cash, linkMap, period,
          );
          if (inOriginPeriod) cashCollectedNet += directAdd;
          cashCollectedNet -= refundNotInOrder;
          if (t.status === "da_tra" && inOriginPeriod) {
            // Doanh thu phiếu = dòng phiếu trong đơn + phần trả trước chưa
            // trùng − hoàn (cả hoàn phía đơn, chia theo tỉ lệ dòng phiếu
            // như biểu đồ phân bổ nguồn). Phần dòng phiếu đã tính ở vòng
            // đơn trong cùng kỳ thì chỉ cộng phần còn thiếu; giỏ chưa thu
            // đồng nào mà đã trả trước thì doanh thu đủ vẫn vào tháng gốc
            // (đã thu đồng đầu tiên là trả trước, như phiếu không đơn).
            const orderOrigin = orderOriginYmd(order);
            const orderInSamePeriod =
              !period ||
              (period.month === "all"
                ? Number(orderOrigin.slice(0, 4)) === period.year
                : inPeriodYmd(orderOrigin, period));
            const hasCollection =
              directThu > 0 ||
              orderFirstCollectionYmd(order, cash) !== null ||
              orderFullyPaidWithoutCollectionDate(order, cash);
            if (!period || period.month === "all" || hasCollection) {
              if (orderInSamePeriod) {
                const shareRatio =
                  st.adjustedTotal > 0 ? Math.min(1, lineThu / st.adjustedTotal) : lines.length > 0 ? 1 : 0;
                const orderRealizedInPeriod = orderRealizedRevenueInPeriod(
                  order, st.realizedRevenue, cash, period,
                );
                const shareCounted = Math.round(orderRealizedInPeriod * shareRatio);
                const orderRefundShare = Math.round(st.refundedCashAmount * shareRatio);
                const target = Math.min(
                  ticketPrice,
                  Math.max(0, lineThu + directAdd - refundNotInOrder - orderRefundShare),
                );
                realizedRevenue += Math.max(0, target - shareCounted);
              } else {
                realizedRevenue += Math.max(0, directAdd - refundNotInOrder);
              }
            }
          }
        }
      }
      continue;
    }
    // V4 (09/12): phiếu hủy đóng góp cashCollectedNet = retainedAmount theo
    // tháng thu/hoàn thật; realizedRevenue vẫn 0, không đếm repairCount.
    if (t.status === "cancelled" && toIntVnd(t.price) > 0) {
      cashCollectedNet += ticketRetainedCashInPeriod(t, cash, period, "origin", orders);
      continue;
    }
    if (t.status !== "da_tra" || toIntVnd(t.price) <= 0) continue;
    // Hoàn thực tế = max(refundAmount ghi trên phiếu, chi gắn phiếu +
    // phần thiếu chi phái sinh) — chi hoàn có thật mà refundAmount chưa
    // cập nhật thì doanh thu vẫn phải trừ (17/12, cùng họ L-2).
    const grossPaid = summarizeTicketPaymentGross(t, orders, cash, linkMap).paidTotal;
    const chiTicketOnly = cash
      .filter(
        (c) => c.ticketId === t.id && c.kind === "chi" && !chiBelongsToExistingOrder(c, orders),
      )
      .reduce((acc, c) => acc + Math.max(0, toIntVnd(c.amount)), 0);
    const refundActual = Math.max(
      Math.max(0, toIntVnd(t.refundAmount)),
      chiTicketOnly + ticketDerivedRefundAmount(t, cash, undefined, grossPaid),
    );
    // Thu lại sau hoàn thì doanh thu hồi tương ứng như đơn (17/12 vòng
    // 2); thu vượt trước hoàn không tính là thu lại.
    const ticketMoves: Array<{ at: number; thu: number; refundCash: number; seq: number }> = [];
    let ticketSeq = 0;
    for (const c of cash.filter((x) => x.ticketId === t.id)) {
      ticketMoves.push({
        at: cashRowTimestamp(c),
        thu: c.kind === "thu" ? Math.max(0, toIntVnd(c.amount)) : 0,
        refundCash: c.kind === "chi" && !chiBelongsToExistingOrder(c, orders) ? Math.max(0, toIntVnd(c.amount)) : 0,
        seq: ticketSeq++,
      });
    }
    const missingForRealized = ticketDerivedRefundAmount(t, cash, undefined, grossPaid);
    if (missingForRealized > 0) {
      ticketMoves.push({
        at: t.refundedAt || (isYmd(t.refundDate) ? Date.parse(`${t.refundDate}T00:00:00Z`) : t.createdAt || 0),
        thu: 0,
        refundCash: missingForRealized,
        seq: ticketSeq++,
      });
    }
    const refundOutstanding = Math.min(refundActual, refundOutstandingFromMoves(ticketMoves));
    const realized = Math.max(0, Math.min(toIntVnd(t.price), toIntVnd(t.price) - refundOutstanding));
    let realizedInPeriod = 0;
    // Dashboard 15/12: gán tháng gốc phiếu (returnDate), chỉ khi đã có
    // thu thật — nợ chưa thu đồng nào không vào tháng riêng lẻ.
    const origin = ticketOriginYmd(t);
    if (!period) {
      realizedInPeriod = realized;
    } else if (period.month === "all") {
      if (Number(origin.slice(0, 4)) === period.year) realizedInPeriod = realized;
    } else if (ticketFirstCollectionYmd(t, cash) && inPeriodYmd(origin, period)) {
      realizedInPeriod = realized;
    }
    const cashInPeriod = ticketCashCollectedInPeriod(t, orders, cash, linkMap, period, "origin");
    realizedRevenue += realizedInPeriod;
    cashCollectedNet += cashInPeriod;
    if (realizedInPeriod > 0) repairCount++;
  }
  return { realizedRevenue, cashCollectedNet, orderCount, repairCount };
}

// Nhóm 1 = chỉ phụ kiện/cường lực/SIM/dịch vụ, không link phiếu (đơn bán lẻ
// thu đủ 100%, không nợ). Chuyển từ orders.tsx sang đây đợt v2.0 để hàm tỉ lệ
// nhóm dùng chung 1 implementation; orders.tsx import lại + giữ re-export.
export const GROUP1_KINDS = new Set(["phu_kien", "cuong_luc", "sim", "dich_vu"]);

export function classifyOrderGroup(order: Pick<Order, "items" | "linkedTicketId">): 1 | 2 {
  if (order.items.length === 0) return 2;
  if (order.linkedTicketId) return 2;
  for (const it of order.items) {
    if (!GROUP1_KINDS.has(it.kind)) return 2;
    if (it.ticketId) return 2;
  }
  return 1;
}

export interface RevenueBreakdown {
  /** Doanh thu thực hiện từ phiếu sửa chữa (phiếu đã trả không đơn sống + đơn link phiếu). */
  repair: number;
  /** Doanh thu thực hiện từ đơn Nhóm 1 (phụ kiện/cường lực/SIM/dịch vụ). */
  accessory: number;
  /** Doanh thu thực hiện từ đơn Nhóm 2 không link phiếu (bán máy + đơn hỗn hợp). */
  device: number;
  /** Tổng = realizedRevenue (doanh thu thực hiện của kỳ). */
  total: number;
}

/**
 * Tỉ lệ doanh thu thực hiện theo nhóm (đợt v2.0, thẻ "Doanh thu theo mảng kinh
 * doanh"): dùng lại đúng phép gán kỳ của computeRealizedRevenueTotals nên
 * tổng 3 nhóm = total, không đếm trùng phiếu ↔ đơn. Đơn link phiếu tính vào
 * Sửa chữa (tiền phiếu), đơn Nhóm 2 không link phiếu tính vào Bán máy.
 */
export function computeRevenueBreakdown(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
  period?: PeriodFilter,
): RevenueBreakdown {
  const totals = computeRealizedRevenueTotals(orders, tickets, cash, period);
  let accessory = 0;
  let device = 0;
  for (const o of orders) {
    const st = computeOrderPaymentState(o, cash);
    const realizedInPeriod = orderRealizedRevenueInPeriod(o, st.realizedRevenue, cash, period);
    if (realizedInPeriod <= 0) continue;
    if (classifyOrderGroup(o) === 1) {
      accessory += realizedInPeriod;
    } else if (!o.linkedTicketId && !(o.items ?? []).some((it) => it.ticketId)) {
      device += realizedInPeriod;
    }
    // Đơn link phiếu: tiền phiếu, tính vào Sửa chữa qua phần dư bên dưới.
  }
  const repair = Math.max(0, totals.realizedRevenue - accessory - device);
  return { repair, accessory, device, total: totals.realizedRevenue };
}

// ============================================================================
// 6b. DÒNG ĐƠN TỪ PHIẾU KHÔNG CÓ ĐƠN SỐNG (HIỆN TRONG MÀN ĐƠN HÀNG)
// ============================================================================

/**
 * Dòng hiển thị cho 1 khoản thu phiếu chưa có đơn sống — màn Đơn hàng hiện
 * nó như 1 dòng đơn (chỉ hiển thị, KHÔNG tạo bản ghi đơn, KHÔNG tạo dòng
 * tiền mới, KHÔNG đổi số tiền/lời/nợ — tiền đã có sẵn trong Sổ quỹ qua
 * dòng thu gắn phiếu).
 *
 * Bối cảnh (07/12, anh chủ chốt): trên app cũ, đơn thu tiền phiếu sinh ra
 * bằng checkout nên luôn là 1 bản ghi đơn thật trong Đơn hàng. Trên app
 * mới có 2 đường làm phiếu có tiền mà không có đơn sống:
 *  - phiếu đã trả đủ bằng trả trước rồi mới trả máy (N5b chỉ đi checkout
 *    khi còn dư nợ > 0 — trả trước đủ thì remaining = 0 nên trả thẳng,
 *    không sinh đơn; vd phiếu T4 test 600.000đ);
 *  - phiếu đã trả máy từ trước mà đơn liên kết đã mất (đơn bị xóa hẳn theo
 *    quyết riêng 06/12 — vd phiếu Nhung tk_544952db60c3: đã thu đủ
 *    1.700.000đ qua 2 dòng thu gắn phiếu, linkedOrderId null, không còn
 *    đơn nào; cùng họ: Trang/Ron/Bắc/... trên staging).
 * Cả 2 họ đều phải hiện trong Đơn hàng để tra lịch sử, như app cũ.
 */
export interface TicketOnlyOrderRow {
  ticketId: string;
  /** Nhãn hiển thị (không phải mã đơn thật): "Phiếu · <model>". */
  ref: string;
  customerName: string;
  customerPhone: string;
  /** Tên dòng hàng hiển thị — cùng mẫu tên dòng phiếu của checkout. */
  itemName: string;
  /** Tổng phiếu (ticket.price). */
  total: number;
  paidTotal: number;
  balanceDue: number;
  /**
   * Trạng thái HIỂN THỊ (đợt doi-chieu 09/12, V1 — cùng luật 20:04 như
   * orderDisplayStatus của dòng đơn): phiếu hủy/hoàn mà ĐÃ THU ĐỦ
   * (paidTotal >= total, > 0) → "paid"; chưa thu đủ → giữ storedStatus.
   * Trước đây status = stored thô nên lệch badge với dòng đơn cùng trạng thái.
   */
  status: OrderStatus;
  /** Trạng thái vòng đời gốc (stored) — dùng cho % 100/0 + dòng "Đã hoàn". */
  storedStatus: OrderStatus;
  /**
   * Tag phụ vòng đời (như orderLifecycleTag của dòng đơn): stored khi
   * display != stored ("Đã hoàn đủ"/"Đã hủy"), null khi badge đã nói đúng.
   */
  lifecycleTag: OrderStatus | null;
  refundAmount: number;
  /** Ngày hẹn trả phần còn lại (ticket.dueDate) — chỉ hiển thị/đánh dấu quá hạn, không sinh tiền. */
  dueDate?: string | null;
  originYmd: string;
  createdAt: number;
}

export function buildTicketOnlyOrderRows(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): TicketOnlyOrderRow[] {
  const links = buildTicketOrderLinks(orders, tickets);
  const rows: TicketOnlyOrderRow[] = [];
  for (const ticket of tickets) {
    // Chỉ phiếu đã kết thúc (đã trả / đã hủy) — phiếu chưa trả mà khách
    // trả trước thì tiền trả trước vẫn xem ở tab Sửa chữa; đơn sinh ra
    // lúc trả máy (N5b checkout) mới vào Đơn hàng.
    if (ticket.status !== "da_tra" && ticket.status !== "cancelled") continue;
    if (!(toIntVnd(ticket.price) > 0)) continue; // phiếu 0đ: không có tiền để hiện
    if (links.has(ticket.id)) continue; // đã có đơn sống: đơn thật đại diện, không nhân đôi
    const sum = summarizeTicketPayment(ticket, orders, cash, links);
    const grossPaid = summarizeTicketPaymentGross(ticket, orders, cash, links).paidTotal;
    // Hiện khi đã thu được tiền, hoặc còn nợ (phiếu đã trả theo công nợ
    // mà chưa thu đồng nào — vd Ron còn nợ 1.500.000đ). Phiếu hoàn đủ
    // (giữ ròng 0, nợ 0) vẫn hiện để xem lịch sử hoàn.
    if (!(grossPaid > 0 || (ticket.status === "da_tra" && sum.balanceDue > 0))) continue;
    // 17/12: dòng phiếu hoàn một phần (da_tra) cũng hiện số đã hoàn như
    // phiếu hủy — chi gắn phiếu + phần refundAmount thiếu chi, lấy max với
    // refundAmount ghi trên phiếu (data cũ chi/refundAmount lệch nhau).
    const chiTicketOnly = cash
      .filter(
        (c) => c.ticketId === ticket.id && c.kind === "chi" && !chiBelongsToExistingOrder(c, orders),
      )
      .reduce((acc, c) => acc + Math.max(0, toIntVnd(c.amount)), 0);
    const refundAmount = Math.max(
      Math.max(0, toIntVnd(ticket.refundAmount)),
      chiTicketOnly + ticketDerivedRefundAmount(ticket, cash, undefined, grossPaid),
    );
    // V1b (đợt doi-chieu 09/12): "refunded" chỉ khi hoàn ĐỦ phần đã thu
    // (refundAmount >= paidTotal) — như đơn (server chỉ set "refunded" khi
    // amt >= maxRefund). Hoàn 1 phần thì stored vẫn "cancelled"; số hoàn
    // hiện ở dòng "Đã hoàn". Trước đây refundAmount > 0 là "refunded" nên
    // phiếu hoàn 1 phần cũng mang nhãn "Đã hoàn đủ" sai.
    const storedStatus: OrderStatus =
      ticket.status === "cancelled"
        ? refundAmount > 0 && refundAmount >= grossPaid
          ? "refunded"
          : "cancelled"
        : sum.balanceDue === 0
          ? "paid"
          : "partial";
    // V1a (đợt doi-chieu 09/12, hướng (c) checker vòng 1 §5): trạng thái
    // HIỂN THỊ theo cùng luật 20:04 như dòng đơn (orderDisplayStatus) —
    // phiếu hủy/hoàn mà ĐÃ THU ĐỦ (paidTotal >= total, > 0) → "paid" +
    // tag vòng đời; chưa thu đủ → giữ stored, không tag.
    const displayStatus: OrderStatus =
      (storedStatus === "cancelled" || storedStatus === "refunded") &&
      grossPaid > 0 &&
      grossPaid >= toIntVnd(ticket.price)
        ? "paid"
        : storedStatus;
    const lifecycleTag: OrderStatus | null = displayStatus === storedStatus ? null : storedStatus;
    rows.push({
      ticketId: ticket.id,
      ref: `Phiếu · ${ticket.model || "Sửa chữa"}`,
      customerName: ticket.customerName || "",
      customerPhone: ticket.customerPhone || "",
      itemName: `Sửa chữa: ${ticket.model || ""}`.trim(),
      total: toIntVnd(ticket.price),
      // Thẻ phiếu hủy/hoàn hiện TỔNG THU như thẻ đơn hủy/hoàn (luật
      // 09/12, cardPaidAmount) + dòng "Đã hoàn" riêng; phiếu da_tra hoàn
      // một phần hiện giữ ròng (17/12). summarizeTicketPayment là ròng
      // cho mọi tính toán nợ/tiền giữ.
      paidTotal: ticket.status === "cancelled" ? grossPaid : sum.paidTotal,
      balanceDue: sum.balanceDue,
      status: displayStatus,
      storedStatus,
      lifecycleTag,
      refundAmount,
      dueDate: ticket.dueDate ?? null,
      originYmd: ticketOriginYmd(ticket),
      createdAt: ticket.createdAt,
    });
  }
  return rows;
}

// ============================================================================
// 7. SỔ CÁI HỢP NHẤT (SINGLE SOURCE OF TRUTH CHO MỌI TAB)
// ============================================================================

export type JournalSourceType =
  | "order"
  | "order_voided_in"
  | "order_refund"
  | "ticket"
  | "ticket_voided_in"
  | "ticket_refund"
  | "ticket_cost_only"
  | "manual";

export interface JournalEntry {
  id: string;
  cashEntryId?: string;
  sourceType: JournalSourceType;
  sourceId: string;
  kind: CashKind;
  method: string;
  category?: CashCategory;
  note: string;
  /** Ngày thu/chi tiền thực tế (YYYY-MM-DD) — dùng cho mode "collect" */
  collectYmd: string;
  /** Ngày đơn / ngày trả phiếu gốc (YYYY-MM-DD) — dùng cho mode "order" */
  originYmd: string;
  /** Tiền thực thu (>0 nếu kind='thu') */
  thu: number;
  /** Tiền thực chi tiền mặt/CK (>0 nếu kind='chi') */
  chi: number;
  /**
   * Giá vốn phân bổ (với dòng bán/sửa) hoặc Số chi (với dòng chi).
   * `null` với dòng thu thủ công (không biết vốn, hiện "—").
   */
  cost: number | null;
  /**
   * Lời phân bổ theo TỶ LỆ tiền đã thu thật (17/12, lai-ty-le-1712):
   * dòng thu profit = thu - cost với cost chia tỷ lệ; dòng chi hoàn tiền
   * mặt của đơn/phiếu SỐNG trừ lời theo đúng tỷ lệ lãi của đơn/phiếu đó
   * (hoàn gắn hàng trả trừ đủ số hoàn vì vốn món trả đã rời giá vốn).
   * `null` với dòng thu/chi thủ công và cặp thu gốc/hoàn của đơn/phiếu
   * đã hủy (lãi 0).
   */
  profit: number | null;
  /**
   * Lãi tổng dự kiến khi thu đủ của nguồn (đơn/phiếu) dòng này thuộc về
   * — chỉ gắn ở dòng thu/chi hoàn của đơn/phiếu sống đã kết chuyển lãi,
   * để paymentProfitTimeline/expectedProfitWhenPaidInFull hiện đúng lãi
   * tổng (không suy ngược từ số lũy kế đã làm tròn). SALES không thấy:
   * dòng lãi trên thẻ đã gate ADMIN (shouldShowProfitLine).
   */
  expectedProfitTotal?: number;
  /** Chi phí hoạt động (trừ vào Lời ròng = chi thủ công trừ nhập hàng & bổ sung vốn) */
  isOperatingExpense: boolean;
  /** Có thể xóa thủ công hay không (chỉ dòng manual) */
  deletable: boolean;
  createdAt: number;
}

export interface PeriodFilter {
  year: number;
  month: number | "all";
  /** Chế độ lọc kỳ: "month" (mặc định — hành vi cũ) hoặc "week" (tuần Thứ 2–CN trong tháng đang chọn, cắt gọn trong tháng). */
  mode?: "month" | "week";
  /** Tuần đang chọn (chỉ khi mode === "week"): ngày bắt đầu/kết thúc YYYY-MM-DD, đã cắt gọn trong tháng. */
  weekStart?: string;
  weekEnd?: string;
}

export interface WeekRange {
  start: string;
  end: string;
  label: string;
}

const DAY_MS = 86400000;

/** Ngày YYYY-MM-DD từ timestamp UTC. */
function ymdFromUtcMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Các tuần Thứ 2–Chủ nhật giao với tháng, cắt gọn trong tháng (đợt v2.0, lọc
 * Tháng/Tuần 13/12): mỗi ngày trong tháng thuộc đúng 1 tuần nên tổng các tuần
 * = tổng tháng. Nhãn "08–14/12" (ngày đầu–ngày cuối/tháng).
 */
export function weeksOfMonth(year: number, month: number): WeekRange[] {
  const monthStart = Date.UTC(year, month - 1, 1);
  const monthEnd = Date.UTC(year, month, 0);
  const firstDowMon0 = (new Date(monthStart).getUTCDay() + 6) % 7; // Thứ 2 = 0
  let weekMon = monthStart - firstDowMon0 * DAY_MS;
  const out: WeekRange[] = [];
  while (weekMon <= monthEnd) {
    const start = Math.max(weekMon, monthStart);
    const end = Math.min(weekMon + 6 * DAY_MS, monthEnd);
    const s = new Date(start);
    const e = new Date(end);
    out.push({
      start: ymdFromUtcMs(start),
      end: ymdFromUtcMs(end),
      label: `${String(s.getUTCDate()).padStart(2, "0")}–${String(e.getUTCDate()).padStart(2, "0")}/${String(month).padStart(2, "0")}`,
    });
    weekMon += 7 * DAY_MS;
  }
  return out;
}

/** Tuần chứa ngày todayYmd trong tháng đang chọn (null khi hôm nay không thuộc tháng đó). */
export function currentWeekOfMonth(year: number, month: number, todayYmd: string): WeekRange | null {
  if (!isYmd(todayYmd)) return null;
  return weeksOfMonth(year, month).find((w) => w.start <= todayYmd && todayYmd <= w.end) ?? null;
}

export function inPeriodYmd(ymd: string, period: PeriodFilter): boolean {
  if (!isYmd(ymd)) return false;
  if (
    period.mode === "week" &&
    period.month !== "all" &&
    isYmd(period.weekStart) &&
    isYmd(period.weekEnd)
  ) {
    return ymd >= (period.weekStart as string) && ymd <= (period.weekEnd as string);
  }
  if (Number(ymd.slice(0, 4)) !== period.year) return false;
  if (period.month === "all") return true;
  return Number(ymd.slice(5, 7)) === period.month;
}

/** Ngày bắt đầu kỳ: tuần → weekStart; tháng → YYYY-MM-01; cả năm → YYYY-01-01 (dùng cho số dư đầu kỳ). */
export function periodStartYmd(period: PeriodFilter): string {
  if (period.mode === "week" && period.month !== "all" && isYmd(period.weekStart)) {
    return period.weekStart as string;
  }
  if (period.month === "all") return `${period.year}-01-01`;
  return `${period.year}-${String(period.month).padStart(2, "0")}-01`;
}

export function periodStartMonthKey(period: PeriodFilter): string {
  return period.month === "all"
    ? `${period.year}-01`
    : `${period.year}-${String(period.month).padStart(2, "0")}`;
}

/**
 * LÃI TỶ LỆ TIỀN ĐÃ THU THẬT (17/12, lai-ty-le-1712 — anh ra lệnh đổi
 * triệt để, xóa luật cũ ghi trọn vốn vào lần thu đầu tiên):
 * - Lãi lũy kế của 1 đơn/phiếu = trunc(lãi tổng × tiền giữ ròng / tổng
 *   phải thu), lãi tổng = tổng phải thu (basis) − vốn thật. Thu một
 *   phần thì lời đúng tỷ lệ phần đã thu (đơn 5,7tr/vốn 5,58tr thu 4tr
 *   → lời 84.210đ; thu nốt 1,7tr → +35.790đ, tổng đúng 120.000đ —
 *   phần dư làm tròn dồn vào lần thu cuối vì lũy kế chốt ở lãi tổng).
 * - Hoàn tiền mặt: tiền giữ ròng giảm nên lãi lũy kế giảm theo đúng tỷ
 *   lệ (nợ tăng lại tương ứng; thu lại đủ thì tổng khớp lãi tổng).
 * - Hoàn gắn hàng trả (20/12 sửa lỗi nặng 1): basis là tổng SAU trả
 *   hàng và vốn món trả đã rời totalCost, nên phần hoàn đó không trừ
 *   thêm vào lãi — trừ nữa là trừ 2 lần (phiếu↔đơn đúng 500k hiện 0);
 *   basis chưa trừ hàng trả cũng sai khi trả món lúc còn nợ/không hoàn
 *   tiền (thu 600k trả món 400k hết nợ hiện 360k, đúng 200k).
 * - Đơn lỗ thật (vốn > giá) lãi âm theo tỷ lệ; lãi tổng dương + đã thu
 *   dương thì lũy kế không bao giờ âm. Thu vượt tổng (overpayment)
 *   phần vượt lời 0; hoàn vượt tiền giữ thì lãi về 0, không âm khống.
 * - basis ≤ 0 (phiếu miễn phí/bảo hành có tốn linh kiện): lời = tiền
 *   giữ ròng − vốn (chưa thu đồng nào vẫn ghi lỗ vốn khi đã trả máy).
 * Đây là CÔNG THỨC DUY NHẤT: allocateCostAcrossPayments (dòng thu) và
 * assignProportionalProfit (thu + hoàn xen kẽ theo thời gian trong
 * buildJournalEntries) đều đọc từ đây — Dashboard/Sổ quỹ/Đơn/Phiếu/
 * Đối soát cộng lại từ journal nên khớp nhau mọi màn, cả data cũ.
 */
function proportionalProfitTarget(
  netHeld: number,
  basisTotal: number,
  totalCost: number,
): number {
  // 20/12 (lỗi nặng 1): basisTotal là tổng SAU trả hàng (adjustedTotal)
  // và totalCost là vốn hàng chưa hoàn kho. Hoàn gắn hàng trả đã giảm
  // cả basis lẫn tiền giữ nên KHÔNG trừ thêm lần nữa ở đây — trước đây
  // basis chưa trừ hàng trả (đơn thường) hoặc trừ 2 lần (phiếu↔đơn:
  // basis đã adjusted mà vẫn trừ ret) làm lãi sai (vd đúng 500k hiện 0).
  const basis = Math.max(0, toIntVnd(basisTotal));
  const cost = Math.max(0, toIntVnd(totalCost));
  if (basis <= 0) return toIntVnd(netHeld) - cost;
  const totalProfit = basis - cost;
  const effectiveNet = Math.min(basis, Math.max(0, toIntVnd(netHeld)));
  return Math.trunc((totalProfit * effectiveNet) / basis);
}

/**
 * Phần chi hoàn gắn hàng trả theo từng dòng chi của 1 đơn (20/12, một
 * implementation duy nhất cho journal đơn thường + thành phần phiếu↔đơn):
 * nối RefundEvent kind="return" qua idemKey, chi cũ không nối được thì
 * suy từ returnedItemAmount còn lại theo thứ tự dòng chi. Tổng phần gắn
 * hàng trả kẹp ở returnedItemAmount — vượt phần đó là hoàn tiền mặt.
 */
function returnRefundPortionByCashId(
  order: Order,
  chiRows: readonly CashEntry[],
): Map<string, number> {
  const returnedItemAmount = Math.max(0, toIntVnd(order.returnedItemAmount));
  const refundKindByIdem = new Map<string, string>(
    (order.refundEvents ?? []).map((e) => [`re:${e.refundId}`, e.kind] as const),
  );
  const out = new Map<string, number>();
  let capacity = returnedItemAmount;
  for (const c of chiRows) {
    const kind = c.idemKey ? refundKindByIdem.get(c.idemKey) : undefined;
    if (kind === "return") {
      const portion = Math.min(capacity, Math.max(0, toIntVnd(c.amount)));
      out.set(c.id, portion);
      capacity -= portion;
    } else if (kind === "cash") {
      out.set(c.id, 0);
    }
  }
  for (const c of chiRows) {
    if (out.has(c.id)) continue;
    const portion = Math.min(capacity, Math.max(0, toIntVnd(c.amount)));
    out.set(c.id, portion);
    capacity -= portion;
  }
  return out;
}

/**
 * Giá vốn chia TỶ LỆ theo từng lần thu thật: vốn lần thu = số thu −
 * phần lãi tỷ lệ của lần đó (lũy kế theo proportionalProfitTarget).
 * Tổng vốn khi thu đủ = vốn thật chính xác từng đồng; dòng thu 0đ
 * (ghi công nợ) vốn 0, lời 0. `basisTotal` = tổng phải thu của
 * đơn/phiếu (costBasisTotal, mặc định = total/price).
 */
export function allocateCostAcrossPayments(
  payments: Array<{ amount: number }>,
  basisTotal: number,
  totalCost: number,
): number[] {
  if (!payments.length) return [];
  const basis = Math.max(0, toIntVnd(basisTotal));
  const cost = Math.max(0, toIntVnd(totalCost));
  if (basis <= 0) {
    // Tổng phải thu 0đ mà có vốn (miễn phí/BH): vốn ghi ở dòng đầu để
    // journal không mất lỗ vốn; các dòng sau lời trọn số thu.
    return payments.map((_, idx) => (idx === 0 ? cost : 0));
  }
  let cumCollected = 0;
  let prevProfit = 0;
  return payments.map((p) => {
    const amt = Math.max(0, toIntVnd(p.amount));
    cumCollected += amt;
    const cumProfit = proportionalProfitTarget(cumCollected, basis, cost);
    const allocCost = amt - (cumProfit - prevProfit);
    prevProfit = cumProfit;
    return allocCost;
  });
}

interface ProportionalProfitEvent {
  /** Khóa nối về dòng journal sẽ emit (cash id / derived key). */
  key: string;
  kind: "thu" | "chi";
  /** Số tiền của sự kiện: thu hiệu dụng (đã trừ trùng phiếu) / chi hoàn. */
  amount: number;
  /** Phần chi gắn hàng trả (chỉ kind chi; còn lại là hoàn tiền mặt). */
  returnPortion?: number;
  collectYmd: string;
  createdAt: number;
  /** Thứ tự ổn định khi cùng ngày + cùng createdAt (thu trước chi). */
  seq: number;
}

/**
 * Gán profit/cost cho chuỗi thu + hoàn của 1 đơn/phiếu theo đúng thứ tự
 * thời gian: sau mỗi sự kiện, lãi lũy kế chốt theo
 * proportionalProfitTarget(tiền giữ ròng) nên hoàn xen giữa các lần
 * thu cũng trừ lời tỷ lệ chính xác, tổng cuối khớp từng đồng.
 * Dòng thu: cost = thu − profit. Dòng chi hoàn: cost null (két chi
 * thật đã ở cột chi; vốn không ghi lại lần 2).
 */
function assignProportionalProfit(
  events: readonly ProportionalProfitEvent[],
  basisTotal: number,
  totalCost: number,
  initialNetHeld = 0,
): Map<string, { profit: number; cost: number | null }> {
  const sorted = events.slice().sort(
    (a, b) =>
      (a.collectYmd || "").localeCompare(b.collectYmd || "") ||
      (a.createdAt || 0) - (b.createdAt || 0) ||
      a.seq - b.seq,
  );
  const out = new Map<string, { profit: number; cost: number | null }>();
  // initialNetHeld: nhánh chỉ có dòng chi hoàn (tiền thu đã đếm ở nhánh
  // đơn/phiếu liên kết) thì mốc đầu là đã thu đủ, hoàn trừ lời tỷ lệ
  // từ lãi tổng xuống — không để lãi đứng yên vì thiếu dòng thu.
  let netHeld = Math.max(0, toIntVnd(initialNetHeld));
  let prevTarget = proportionalProfitTarget(netHeld, basisTotal, totalCost);
  // basis ≤ 0: target ban đầu = −vốn; dòng thu đầu phải gánh trọn vốn
  // nên mốc so sánh bắt đầu từ 0 (lời dòng đầu = thu − vốn).
  if (Math.max(0, toIntVnd(basisTotal)) <= 0) prevTarget = 0;
  for (const e of sorted) {
    const amt = Math.max(0, toIntVnd(e.amount));
    const netBefore = netHeld;
    if (e.kind === "thu") {
      netHeld += amt;
    } else {
      netHeld -= amt;
    }
    const target = proportionalProfitTarget(netHeld, basisTotal, totalCost);
    const profit = target - prevTarget;
    prevTarget = target;
    // 20/12: phần thu vượt tổng sau trả (vd trả món chưa hoàn tiền) là
    // tiền giữ thừa chờ hoàn, không phải vốn — cost chỉ tính phần thu
    // hiệu dụng trong basis, tổng cost chốt đúng vốn hàng chưa hoàn kho.
    const basis = Math.max(0, toIntVnd(basisTotal));
    const effectiveThu =
      e.kind !== "thu" ? 0 : basis > 0 ? Math.min(amt, Math.max(0, basis - Math.max(0, netBefore))) : amt;
    out.set(e.key, { profit, cost: e.kind === "thu" ? effectiveThu - profit : null });
  }
  return out;
}

/**
 * Phần trùng giữa dòng phiếu trong đơn và dòng thu thật gắn phiếu (nhánh B):
 * luật "1 giao dịch = 1 dòng thu, vốn đếm 1 lần" (07/12, mở rộng pool vốn
 * 07/12 vốn chỉ trừ vốn → nay trừ cả thu trùng).
 * - Dòng đơn legacy (không có dòng cash riêng) mang NGUYÊN giá phiếu thì
 *   tiền phiếu đã thu thật là trùng → trừ khỏi dòng suy ra (ca Hoàng Lộc:
 *   đơn 330k + phiếu thu 330k chỉ tính 330k, vốn 170k chỉ tính 1 lần).
 * - Dòng đơn checkout N5b chỉ mang PHẦN CÒN LẠI (giá phiếu − trả trước)
 *   thì không trùng → trừ 0.
 * Công thức trùng = (phần đơn + phần phiếu) − tổng phiếu, kẹp ≥ 0;
 * vốn dùng đúng allocateCostAcrossPayments của cây này nên đúng với cả 2
 * cách chia vốn, và = 0 khi phiếu chưa trả máy (nhánh B chưa ghi vốn).
 */
export function linkedTicketOverlap(
  ticket: RepairTicket,
  ticketLines: readonly Pick<OrderItem, "price" | "cost" | "paidTicketPrice">[],
  cash: readonly CashEntry[],
  order?: Order,
  orders?: readonly Order[],
): { thuOverlap: number; costOverlap: number } {
  const lineThu = ticketLines.reduce((s, it) => s + Math.max(0, toIntVnd(it.paidTicketPrice ?? it.price)), 0);
  const lineCost = ticketLines.reduce((s, it) => s + toIntVnd(it.cost), 0);
  const ticketPrice = Math.max(0, toIntVnd(ticket.price));
  const ticketTotalCost = ticketPartsCost(ticket.parts);
  if (ticketPrice <= 0) return { thuOverlap: 0, costOverlap: 0 };
  // Tiền trùng tính trên tiền RÒNG (17/12 vòng 2): directNet của phiếu
  // (thu − hoàn gắn phiếu) + phần chia tiền giữ của đơn vượt giá phiếu,
  // chỉ phần directNet vượt phần phiếu nằm ngoài dòng đơn mới là trùng.
  // Hoàn gắn đơn rồi thu lại qua phiếu: directNet dương nhưng phần chia
  // đơn đã giảm tương ứng nên trùng = 0, không trừ thu của đơn nữa.
  const pos = ticketMoneyPosition(ticket, orders ?? (order ? [order] : []), cash);
  const directNet = pos.directNet;
  const orderShare =
    order && toIntVnd(order.total) > 0
      ? orderTicketShareAmount(order, ticket.id, orderNetRawAmount(order, cash))
      : lineThu;
  const excess = Math.max(0, directNet + orderShare - ticketPrice);
  const eligible = Math.max(0, directNet - Math.max(0, ticketPrice - lineThu));
  const thuOverlap = Math.min(excess, eligible);
  if (ticket.status !== "da_tra") return { thuOverlap, costOverlap: 0 };
  const allocatedCostFor = (amount: number): number =>
    amount > 0 ? allocateCostAcrossPayments([{ amount }], ticketPrice, ticketTotalCost)[0] : 0;
  const duplicateCost =
    allocatedCostFor(Math.max(0, directNet)) - allocatedCostFor(Math.max(0, directNet - thuOverlap));
  const prepayPortion = Math.min(Math.max(0, directNet), Math.max(0, ticketPrice - lineThu));
  const roundingAdjust = Math.max(
    0,
    Math.min(1, lineCost - (ticketTotalCost - allocatedCostFor(prepayPortion))),
  );
  return {
    thuOverlap,
    costOverlap: Math.max(0, Math.min(lineCost, duplicateCost + roundingAdjust)),
  };
}

interface LinkedProfitAssignment {
  profit: number;
  cost: number | null;
  /** Thu hiệu dụng sau trừ phần trùng phiếu↔đơn (dòng thu); chi = 0. */
  thuEffective: number;
  amount: number;
}

/**
 * LÃI THÀNH PHẦN PHIẾU↔ĐƠN (17/12 vòng 2, gốc lỗi checker NO-GO):
 * phiếu đã trả máy link đơn sống không còn chia hai nhánh trunc riêng
 * (nhánh phiếu mốc đầu 0/total nhị phân + overlap V11 theo thu gộp làm
 * hoàn gắn phiếu rồi thu lại lãi 0/0, tổng không khớp, lệch 1đ). Thay
 * vào đó đi bộ MỘT chuỗi thu/hoàn theo thời gian của cả thành phần:
 * - Mỗi phiếu là một phần: tiền giữ = directNet (thu/hoàn gắn phiếu)
 *   + phần chia từ tiền đơn theo tỷ lệ dòng phiếu/tổng đơn.
 * - Phần còn lại của mỗi đơn (món khác) là một phần riêng, giữ đúng
 *   tỷ lệ lãi món khác như nhánh đơn cũ; trả trước phiếu giữ tỷ lệ
 *   phiếu, giỏ hỗn hợp chia theo tỷ lệ dòng như cũ.
 * - Sau mỗi sự kiện lãi lũy kế chốt theo proportionalProfitTarget của
 *   từng phần cộng lại (một implementation duy nhất) nên hoàn gắn
 *   ticketId/orderId/cả hai, thu lại qua phiếu/đơn/giỏ mới, hoàn nhiều
 *   lần khác nhánh đều trừ/cộng lời đúng tỷ lệ, thu lại đủ khớp từng
 *   đồng, không lệch 1đ hai nhánh.
 * - Tiền trùng (trả trước đã nằm trong dòng đơn legacy mang nguyên giá,
 *   thu trực tiếp vượt giá sau khi thu đủ) trừ khỏi dòng thu muộn nhất
 *   gây trùng; thu lại sau hoàn không phải tiền trùng nên không trừ.
 * Trả map theo khóa dòng journal (cash:<id> / derived:...) cho hai
 * nhánh emit dùng chung; đơn/phiếu ngoài thành phần giữ cách cũ.
 */
function assignLinkedComponentProfit(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): {
  assigned: Map<string, LinkedProfitAssignment>;
  orderIds: Set<string>;
  ticketIds: Set<string>;
} {
  const assigned = new Map<string, LinkedProfitAssignment>();
  const components = linkedTicketComponents(orders, tickets, cash);
  const orderIds = new Set<string>();
  const ticketIds = new Set<string>();

  for (const comp of components) {
    for (const o of comp.orders) orderIds.add(o.id);
    for (const t of comp.tickets) ticketIds.add(t.id);

    // Phần phiếu: basis hiệu dụng = giá phiếu - giảm giá giỏ phân bổ vào
    // dòng phiếu (orderComponentBases, 22/12 vòng 2: giảm chỉ trên máy khi
    // có máy; không máy giảm PK + phiếu theo tỷ lệ — bản cũ chỉ giảm phiếu
    // khi tổng đơn nhỏ hơn tổng dòng phiếu nên giỏ hỗn hợp lệch lãi).
    interface TicketPart {
      ticket: RepairTicket;
      basis: number;
      cost: number;
      directNet: number;
      orderNetShare: number;
      lineTotalAll: number;
    }
    const ticketParts = new Map<string, TicketPart>();
    for (const t of comp.tickets) {
      let lineTotalAll = 0;
      let reductionAll = 0;
      for (const o of comp.orders) {
        const lineTotal = ticketLineTotalInOrder(o, t.id);
        lineTotalAll += lineTotal;
        if (lineTotal > 0) {
          reductionAll += lineTotal - (orderComponentBases(o).ticketBasisById.get(t.id) ?? 0);
        }
      }
      const discount = Math.max(0, reductionAll);
      ticketParts.set(t.id, {
        ticket: t,
        basis: Math.max(0, toIntVnd(t.price) - discount),
        cost: ticketPartsCost(t.parts),
        directNet: 0,
        orderNetShare: 0,
        lineTotalAll,
      });
    }
    // Phần còn lại của từng đơn (món không phải dòng phiếu thành phần).
    interface OtherPart {
      order: Order;
      basis: number;
      cost: number;
      net: number;
      // 22/12 gio hon hop: tach phan PK/DV (thu du truoc) khoi phan dien
      // thoai (duoc no nhu phieu) de lai theo dung phan tien da thu.
      accBasis: number;
      accCost: number;
      accNet: number;
      phoneBasis: number;
      phoneCost: number;
      phoneNet: number;
      ratioByTicket: Map<string, number>;
    }
    const otherParts = new Map<string, OtherPart>();
    for (const o of comp.orders) {
      const bases = orderComponentBases(o);
      const ratioByTicket = new Map<string, number>();
      for (const t of comp.tickets) {
        const allocated = bases.ticketBasisById.get(t.id) ?? 0;
        ratioByTicket.set(t.id, bases.adjustedTotal > 0 ? allocated / bases.adjustedTotal : 0);
      }
      let otherCost = 0;
      let accGross = 0;
      let phoneGross = 0;
      let accCost = 0;
      let phoneCost = 0;
      const isAccLine = (it: OrderItem) => !it.ticketId && !isPhoneKind(it.kind);
      for (const it of o.items ?? []) {
        if (it.ticketId && ticketParts.has(it.ticketId)) continue;
        const qty = it.ticketId ? 1 : Math.max(1, toIntVnd(it.qty, 1));
        otherCost += toIntVnd(it.cost) * qty;
        if (isAccLine(it)) {
          accGross += Math.max(0, toIntVnd(it.price)) * qty;
          accCost += toIntVnd(it.cost) * qty;
        } else {
          phoneGross += it.ticketId
            ? Math.max(0, toIntVnd(it.paidTicketPrice ?? it.price))
            : Math.max(0, toIntVnd(it.price)) * qty;
          phoneCost += toIntVnd(it.cost) * qty;
        }
      }
      for (const ri of o.returnedItems ?? []) {
        const item = (o.items ?? []).find((x) => x.productId === ri.productId);
        if (!item || (item.ticketId && ticketParts.has(item.ticketId))) continue;
        const qty = item.ticketId ? 1 : Math.max(1, toIntVnd(ri.qty, 1));
        otherCost = Math.max(0, otherCost - toIntVnd(item.cost) * qty);
        if (isAccLine(item)) accCost = Math.max(0, accCost - toIntVnd(item.cost) * qty);
        else phoneCost = Math.max(0, phoneCost - toIntVnd(item.cost) * qty);
      }
      // Basis PK/máy từ helper chung (giảm giá đúng chính sách, trả hàng
      // đúng thành phần); dòng phiếu lạ ngoài thành phần gộp vào phần
      // được nợ như máy để tiền phân bổ không mất.
      const accBasis = bases.accessoryBasis;
      const strayTicketBasis = [...bases.ticketBasisById.entries()]
        .filter(([id]) => !ticketParts.has(id))
        .reduce((sum, [, v]) => sum + v, 0);
      const phoneBasis = bases.phoneBasis + strayTicketBasis;
      const otherBasis = accBasis + phoneBasis;
      void accGross;
      void phoneGross;
      otherParts.set(o.id, {
        order: o,
        basis: otherBasis,
        cost: otherCost,
        net: 0,
        accBasis,
        accCost,
        accNet: 0,
        phoneBasis,
        phoneCost,
        phoneNet: 0,
        ratioByTicket,
      });
    }

    interface CompEvent {
      key: string;
      kind: "thu" | "chi";
      amount: number;
      returnPortion: number;
      collectYmd: string;
      createdAt: number;
      seqCat: number;
      seq: number;
      apply: (signedAmount: number) => void;
    }
    const events: CompEvent[] = [];
    let seq = 0;
    const seenCash = new Set<string>();

    for (const o of comp.orders) {
      const origin = orderOriginYmd(o);
      const other = otherParts.get(o.id)!;
      const applyOrder = (signed: number) => {
        // Phân bổ tiền đơn vào các phần theo phần còn thiếu (thu) /
        // phần đang giữ (chi hoàn), kẹp trần từng phần ở basis/held:
        // giỏ hỗn hợp chia đúng tỷ lệ dòng như cũ, thu lại qua đơn sau
        // hoàn gắn một phiếu vào đúng phiếu đang nợ, phần vượt tổng
        // còn thiếu là tiền trùng/thu vượt — không đẩy held vượt basis
        // làm lãi phình (ca chart A3: phiếu thu trùng dòng đơn).
        const ticketPartsList: Array<{ held: number; basis: number; add: (v: number) => void }> =
          comp.tickets.map((t) => {
            const part = ticketParts.get(t.id)!;
            return {
              held: part.directNet + part.orderNetShare,
              basis: part.basis,
              add: (v: number) => {
                part.orderNetShare += v;
              },
            };
          });
        const accPart = {
          held: other.accNet,
          basis: other.accBasis,
          add: (v: number) => {
            other.accNet += v;
            other.net += v;
          },
        };
        const phonePart = {
          held: other.phoneNet,
          basis: other.phoneBasis,
          add: (v: number) => {
            other.phoneNet += v;
            other.net += v;
          },
        };
        if (signed >= 0) {
          // Thu: dap PK/DV du truoc (luat thu du 100%), phan con lai chia
          // ty le phan con thieu giua dien thoai + phieu (duoc no).
          let remain = signed;
          const accCap = Math.max(0, accPart.basis - accPart.held);
          const toAcc = Math.min(remain, accCap);
          if (toAcc > 0) accPart.add(toAcc);
          remain -= toAcc;
          if (remain <= 0) return;
          const debtParts = [...ticketPartsList, phonePart];
          const caps = debtParts.map((part) => Math.max(0, part.basis - part.held));
          const capSum = caps.reduce((sum, w) => sum + w, 0);
          if (capSum <= 0) return;
          const allocatable = Math.min(remain, capSum);
          debtParts.forEach((part, idx) => part.add((allocatable * caps[idx]) / capSum));
          return;
        }
        const parts = [...ticketPartsList, accPart, phonePart];
        const caps = parts.map((part) => Math.max(0, part.held));
        const capSum = caps.reduce((sum, w) => sum + w, 0);
        if (capSum <= 0) return;
        const allocatable = Math.min(Math.abs(signed), capSum);
        parts.forEach((part, idx) => part.add((-allocatable * caps[idx]) / capSum));
      };
      const thuRows = cash.filter((c) => c.orderId === o.id && c.kind === "thu");
      for (const c of thuRows) {
        if (seenCash.has(c.id)) continue;
        seenCash.add(c.id);
        events.push({
          key: `cash:${c.id}`, kind: "thu", amount: Math.max(0, toIntVnd(c.amount)), returnPortion: 0,
          collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
          createdAt: c.createdAt || o.createdAt || 0, seqCat: 1, seq: seq++, apply: applyOrder,
        });
      }
      if (thuRows.length === 0 && o.status === "paid" && (toIntVnd(o.total) > 0 || orderTotalCost(o) > 0)) {
        events.push({
          key: `derived:order:${o.id}`, kind: "thu", amount: Math.max(0, toIntVnd(o.total)), returnPortion: 0,
          collectYmd: origin, createdAt: o.createdAt || 0, seqCat: 1, seq: seq++, apply: applyOrder,
        });
      }
      // Phần chi gắn hàng trả của đơn: basis phần còn lại đã là tổng
      // sau trả nên phần hoàn này không trừ tiền giữ của các phần nữa
      // (trừ nữa là trừ 2 lần — lỗi nặng 1, 20/12).
      const chiRows = cash.filter((c) => c.orderId === o.id && c.kind === "chi");
      const returnPortionByCashId = returnRefundPortionByCashId(o, chiRows);
      for (const c of chiRows) {
        if (seenCash.has(c.id)) continue;
        seenCash.add(c.id);
        const returnPortion = returnPortionByCashId.get(c.id) ?? 0;
        events.push({
          key: `cash:${c.id}`, kind: "chi", amount: Math.max(0, toIntVnd(c.amount)), returnPortion,
          collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
          createdAt: c.createdAt || o.createdAt || 0, seqCat: 2, seq: seq++,
          apply: () => {
            applyOrder(-(Math.max(0, toIntVnd(c.amount)) - returnPortion));
          },
        });
      }
    }

    for (const t of comp.tickets) {
      const origin = ticketOriginYmd(t);
      const part = ticketParts.get(t.id)!;
      const applyTicket = (signed: number) => {
        part.directNet += signed;
      };
      for (const c of cash.filter((x) => x.ticketId === t.id && x.kind === "thu")) {
        // Dòng thu mang cả orderId của đơn thành phần đã là sự kiện đơn.
        if (c.orderId && comp.orderIds.has(c.orderId)) continue;
        if (seenCash.has(c.id)) continue;
        seenCash.add(c.id);
        events.push({
          key: `cash:${c.id}`, kind: "thu", amount: Math.max(0, toIntVnd(c.amount)), returnPortion: 0,
          collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
          createdAt: c.createdAt || t.createdAt || 0, seqCat: 0, seq: seq++, apply: applyTicket,
        });
      }
      for (const c of cash.filter((x) => x.ticketId === t.id && x.kind === "chi")) {
        if (c.orderId && comp.orderIds.has(c.orderId)) continue; // đã ở sự kiện đơn
        if (seenCash.has(c.id)) continue;
        seenCash.add(c.id);
        events.push({
          key: `cash:${c.id}`, kind: "chi", amount: Math.max(0, toIntVnd(c.amount)), returnPortion: 0,
          collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
          createdAt: c.createdAt || t.createdAt || 0, seqCat: 2, seq: seq++, apply: applyTicket,
        });
      }
      const pos = ticketMoneyPosition(t, orders, cash);
      if (pos.missingRefund > 0) {
        events.push({
          key: `derived:ticket-refund:${t.id}`, kind: "chi", amount: pos.missingRefund, returnPortion: 0,
          collectYmd: isYmd(t.refundDate) ? t.refundDate : origin,
          createdAt: t.refundedAt || t.createdAt || 0, seqCat: 3, seq: seq++, apply: applyTicket,
        });
      }
    }

    const targetNow = (): number => {
      let target = 0;
      for (const part of ticketParts.values()) {
        target += proportionalProfitTarget(part.directNet + part.orderNetShare, part.basis, part.cost);
      }
      for (const other of otherParts.values()) {
        target += proportionalProfitTarget(other.accNet, other.accBasis, other.accCost);
        target += proportionalProfitTarget(other.phoneNet, other.phoneBasis, other.phoneCost);
      }
      return target;
    };
    // Mốc đầu: phần basis ≤ 0 (miễn phí có vốn) chưa ghi lỗ cho tới sự
    // kiện đầu tiên, như assignProportionalProfit.
    let prevTarget = 0;
    const sorted = events.slice().sort(
      (a, b) =>
        (a.collectYmd || "").localeCompare(b.collectYmd || "") ||
        (a.createdAt || 0) - (b.createdAt || 0) ||
        a.seqCat - b.seqCat ||
        a.seq - b.seq,
    );
    const profitByKey = new Map<string, number>();
    for (const e of sorted) {
      e.apply(e.kind === "thu" ? e.amount : -e.amount);
      const target = targetNow();
      profitByKey.set(e.key, target - prevTarget);
      prevTarget = target;
    }

    // Tiền trùng phiếu↔đơn tính theo TỔNG thành phần: tiền giữ ròng
    // vượt basis, giới hạn ở phần directNet vượt phần phiếu nằm ngoài
    // dòng đơn. Thu lại sau hoàn không vượt basis nên không bị trừ;
    // thu trùng trực tiếp (phiếu đã thu + dòng đơn thu nữa) bị trừ ở
    // dòng thu muộn nhất.
    let duplicate = 0;
    {
      const compNet =
        comp.tickets.reduce((sum, t) => sum + ticketParts.get(t.id)!.directNet, 0) +
        comp.orders.reduce((sum, o) => sum + orderNetRawAmount(o, cash), 0);
      const eligible = comp.tickets.reduce((sum, t) => {
        const part = ticketParts.get(t.id)!;
        return sum + Math.max(0, part.directNet - Math.max(0, toIntVnd(t.price) - part.lineTotalAll));
      }, 0);
      duplicate = Math.min(Math.max(0, compNet - comp.basis), eligible);
    }
    const thuEffectiveByKey = new Map<string, number>();
    for (const e of sorted) if (e.kind === "thu") thuEffectiveByKey.set(e.key, e.amount);
    for (const e of sorted.slice().reverse()) {
      if (duplicate <= 0) break;
      if (e.kind !== "thu") continue;
      const take = Math.min(duplicate, e.amount);
      thuEffectiveByKey.set(e.key, e.amount - take);
      duplicate -= take;
    }

    for (const e of sorted) {
      const profit = profitByKey.get(e.key) ?? 0;
      const thuEffective = e.kind === "thu" ? thuEffectiveByKey.get(e.key) ?? e.amount : 0;
      assigned.set(e.key, {
        profit,
        cost: e.kind === "thu" ? thuEffective - profit : null,
        thuEffective,
        amount: e.amount,
      });
    }
  }
  return { assigned, orderIds, ticketIds };
}

/**
 * Xây dựng toàn bộ danh sách JournalEntry từ trạng thái cửa hàng.
 * Mọi con số ở Tổng quan, Sổ quỹ, Khách hàng đều tổng hợp trực tiếp từ mảng này.
 */
export function buildJournalEntries(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): JournalEntry[] {
  const entries: JournalEntry[] = [];
  const linkMap = buildTicketOrderLinks(orders, tickets);
  const orderById = new Map(orders.map((o) => [o.id, o]));
  const ticketById = new Map(tickets.map((t) => [t.id, t]));
  const usedCashIds = new Set<string>();
  // Lãi thành phần phiếu↔đơn (17/12 vòng 2): profit/cost/thu hiệu dụng
  // của mọi dòng thuộc thành phần lấy từ một chuỗi đi bộ chung.
  const linkedProfit = assignLinkedComponentProfit(orders, tickets, cash);

  // --------------------------------------------------------------------------
  // A. ĐƠN HÀNG (Đơn sống → dòng thu + vốn + lời; Đơn hoàn tiền → dòng chi hoàn)
  // --------------------------------------------------------------------------
  for (const order of orders) {
    const origin = orderOriginYmd(order);

    if (isOrderVoided(order)) {
      // Bút toán kép chuẩn kế toán:
      // Đơn đã hủy/hoàn KHÔNG tính vào Doanh thu thuần hay Lời gộp (cost = null, profit = null),
      // nhưng giữ cặp đối ứng THU gốc + CHI hoàn trong dòng tiền két để Số dư quỹ thực tế = 0đ biến động khi hoàn đủ.
      const orderCashRows = cash.filter((c) => c.orderId === order.id);
      const hasRealThu = orderCashRows.some((c) => c.kind === "thu");
      let totalChiRefund = 0;
      for (const c of orderCashRows) {
        if (c.kind === "chi" && usedCashIds.has(c.id)) continue;
        usedCashIds.add(c.id);
        const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
        const amt = toIntVnd(c.amount);
        if (c.kind === "chi") {
          totalChiRefund += amt;
          entries.push({
            id: `cash:${c.id}`,
            cashEntryId: c.id,
            sourceType: "order_refund",
            sourceId: order.id,
            kind: "chi",
            method: c.method || order.method || "tien_mat",
            note: c.note || `Hoàn đơn ${order.ref}`,
            collectYmd: cYmd,
            originYmd: origin,
            thu: 0,
            chi: amt,
            cost: null,
            profit: null,
            isOperatingExpense: false,
            deletable: false,
            createdAt: c.createdAt || order.refundedAt || order.createdAt || 0,
          });
        } else if (c.kind === "thu") {
          entries.push({
            id: `cash:${c.id}`,
            cashEntryId: c.id,
            sourceType: "order_voided_in",
            sourceId: order.id,
            kind: "thu",
            method: c.method || order.method || "tien_mat",
            note:
              order.status === "refunded"
                ? `Thu gốc (đã hoàn) · ${order.ref}`
                : `Thu gốc (đã hủy — chờ hoàn) · ${order.ref}`,
            collectYmd: cYmd,
            originYmd: origin,
            thu: amt,
            chi: 0,
            cost: null,
            profit: null,
            isOperatingExpense: false,
            deletable: false,
            createdAt: c.createdAt || order.createdAt || 0,
          });
        }
      }
      // Nếu đơn legacy từng thu tiền nhưng không lưu dòng thu riêng mà sau đó có dòng chi hoàn:
      // bổ sung dòng thu đối ứng bằng số đã hoàn để két tiền không bị âm khống.
      // Áp cho cả đơn trả đủ (statusBeforeCancel='paid') lẫn đơn trả 1 phần
      // (statusBeforeCancel='partial'): tiền hoàn không bao giờ vượt tiền đã
      // thu thật, nên thu đối ứng = số đã hoàn là giả định đúng nhất khi
      // không còn dòng thu gốc. LỆCH 400K 08/12 (DH0120): bản cũ chỉ bù cho
      // 'paid', đơn 'partial' mất chân thu nên Sổ quỹ thiếu 400k so Dashboard.
      if (
        !hasRealThu &&
        totalChiRefund > 0 &&
        (!order.statusBeforeCancel ||
          order.statusBeforeCancel === "paid" ||
          order.statusBeforeCancel === "partial")
      ) {
        entries.push({
          id: `derived:voided-in:${order.id}`,
          sourceType: "order_voided_in",
          sourceId: order.id,
          kind: "thu",
          method: order.method || "tien_mat",
          note: `Thu gốc (legacy đã hoàn) · ${order.ref}`,
          collectYmd: origin,
          originYmd: origin,
          thu: totalChiRefund,
          chi: 0,
          cost: null,
          profit: null,
          isOperatingExpense: false,
          deletable: false,
          createdAt: order.createdAt || 0,
        });
      }
      continue;
    }

    // Đơn sống (paid / partial)
    const thuRows = cash
      .filter((c) => c.orderId === order.id && c.kind === "thu")
      .slice()
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));

    const total = Math.max(0, toIntVnd(order.total));
    // 1 giao dịch = 1 dòng thu, vốn đếm 1 lần (07/12): phần dòng phiếu đã
    // có dòng thu thật gắn phiếu thì nhánh B đã tính thu + vốn, nên nhánh A
    // trừ đúng phần trùng khỏi đơn — cả vốn phân bổ (đơn có dòng cash)
    // lẫn dòng suy ra (đơn legacy). Thay pool vốn 07/12 (chỉ trừ vốn,
    // chỉ đúng khi line cost còn nguyên); công thức trùng trong
    // linkedTicketOverlap đúng cả khi line chỉ mang phần còn lại (N5b).
    let totalCost = orderTotalCost(order);
    // V9 (09/12): vốn trừ vốn món đã trả — hàng trả về kho thì vốn của nó
    // rời khỏi giá vốn (returnedItems[] do V2/V3 lưu). Không có returnedItems
    // (dữ liệu cũ) thì giữ nguyên như trước.
    for (const ri of order.returnedItems ?? []) {
      const item = (order.items ?? []).find((x) => x.productId === ri.productId);
      if (!item) continue;
      const qty = item.ticketId ? 1 : Math.max(1, toIntVnd(ri.qty, 1));
      totalCost = Math.max(0, totalCost - toIntVnd(item.cost) * qty);
    }
    let derivedThu = total;
    const seenTicketIds = new Set<string>();
    // V11 (09/12): tổng thuOverlap của đơn (phần tiền phiếu đã có dòng thu
    // thật gắn phiếu) — trừ khỏi các dòng thu của đơn theo thứ tự thời gian
    // ở nhánh có dòng cash bên dưới; derivedThu đã trừ sẵn cho dòng suy ra.
    let thuOverlapTotal = 0;
    for (const it of order.items ?? []) {
      if (!it.ticketId || seenTicketIds.has(it.ticketId)) continue;
      seenTicketIds.add(it.ticketId);
      const t = ticketById.get(it.ticketId);
      if (!t) continue;
      const lines = (order.items ?? []).filter((x) => x.ticketId === t.id);
      const overlap = linkedTicketOverlap(t, lines, cash, order, orders);
      totalCost = Math.max(0, totalCost - overlap.costOverlap);
      derivedThu = Math.max(0, derivedThu - overlap.thuOverlap);
      thuOverlapTotal += overlap.thuOverlap;
    }

    // Lãi tỷ lệ tiền đã thu thật (17/12): chuỗi thu hiệu dụng (đã trừ
    // trùng phiếu V11) + chi hoàn của đơn gán profit/cost theo thứ tự
    // thời gian bằng assignProportionalProfit — hoàn tiền mặt trừ lời
    // tỷ lệ, hoàn gắn hàng trả trừ đủ số hoàn. Mẫu số tỷ lệ là phần
    // đơn còn phải thu qua nhánh này (derivedThu = tổng − trùng phiếu);
    // lãi tổng dự kiến khi thu đủ = derivedThu − vốn còn lại − hàng trả.
    const chiRows = cash
      .filter((c) => c.orderId === order.id && c.kind === "chi" && !usedCashIds.has(c.id))
      .slice()
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));
    const returnedItemAmount = Math.max(0, toIntVnd(order.returnedItemAmount));
    const returnPortionByCashId = returnRefundPortionByCashId(order, chiRows);
    // 20/12 (lỗi nặng 1): basis lãi là tổng SAU trả hàng — trước đây
    // basis = tổng gốc nên trả món khi còn nợ/không hoàn tiền lãi phình
    // (thu 600k trả món 400k hết nợ: hiện 360k, đúng 200k).
    const effectiveBasis = Math.max(0, derivedThu - returnedItemAmount);
    const expectedProfitTotal = effectiveBasis - totalCost;
    const profitEvents: ProportionalProfitEvent[] = [];
    const thuEffectiveByCashId = new Map<string, number>();
    if (thuRows.length > 0) {
      let remainingOverlap = thuOverlapTotal;
      thuRows.forEach((c, idx) => {
        const amt = toIntVnd(c.amount);
        // V11: trừ thuOverlap theo thứ tự thời gian — dòng thu đầu tiên
        // của đơn gánh phần trùng trước (tiền phiếu đã tính ở nhánh B).
        const take = Math.min(remainingOverlap, amt);
        remainingOverlap -= take;
        const thu = amt - take;
        thuEffectiveByCashId.set(c.id, thu);
        profitEvents.push({
          key: `cash:${c.id}`,
          kind: "thu",
          amount: thu,
          collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
          createdAt: c.createdAt || order.createdAt || 0,
          seq: idx,
        });
      });
    } else if (order.status === "paid" && (derivedThu > 0 || totalCost > 0)) {
      // Đơn legacy status='paid' chưa có dòng cash riêng → suy 1 dòng chuẩn
      // (đã trừ phần trùng phiếu có dòng thu thật — derivedThu có thể = 0
      // thì không suy dòng nữa khi vốn cũng = 0).
      profitEvents.push({
        key: `derived:order:${order.id}`,
        kind: "thu",
        amount: derivedThu,
        collectYmd: origin,
        createdAt: order.createdAt || 0,
        seq: -1,
      });
    }
    chiRows.forEach((c, idx) => {
      profitEvents.push({
        key: `cash:${c.id}`,
        kind: "chi",
        amount: toIntVnd(c.amount),
        returnPortion: returnPortionByCashId.get(c.id) ?? 0,
        collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
        createdAt: c.createdAt || order.createdAt || 0,
        seq: 1000 + idx,
      });
    });
    // Legacy đơn paid mất thu gốc, chỉ còn thu lại sau hoàn ghi
    // refundAmount thiếu dòng chi: suy thu gốc + chi hoàn phái sinh để
    // két/lãi khớp tiền giữ ròng (cùng luật computeOrderPaymentState).
    const orderStateForLegacy = computeOrderPaymentState(order, cash);
    const thuRowsSum = thuRows.reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
    const legacyDerivedOrder =
      !linkedProfit.orderIds.has(order.id) &&
      order.status === "paid" &&
      orderStateForLegacy.refundedAmount > 0 &&
      thuRowsSum > 0 &&
      thuRowsSum <= orderStateForLegacy.refundedAmount &&
      thuRowsSum < total;
    if (legacyDerivedOrder) {
      profitEvents.push({
        key: `derived:order:${order.id}`,
        kind: "thu",
        amount: total,
        collectYmd: origin,
        createdAt: order.createdAt || 0,
        seq: -1,
      });
      if (chiRows.length === 0) {
        profitEvents.push({
          key: `derived:order-refund:${order.id}`,
          kind: "chi",
          amount: orderStateForLegacy.refundedAmount,
          returnPortion: orderStateForLegacy.refundedReturnAmount,
          collectYmd: isYmd(order.refundDate) ? order.refundDate : origin,
          createdAt: order.refundedAt || order.createdAt || 0,
          seq: 500,
        });
      }
    }
    const hasThuEvent = profitEvents.some((e) => e.kind === "thu");
    const assigned = assignProportionalProfit(
      profitEvents,
      effectiveBasis,
      totalCost,
      hasThuEvent ? 0 : effectiveBasis,
    );
    const inLinkedComponent = linkedProfit.orderIds.has(order.id);
    if (inLinkedComponent) {
      for (const c of [...thuRows, ...chiRows]) {
        const a = linkedProfit.assigned.get(`cash:${c.id}`);
        if (a) {
          assigned.set(`cash:${c.id}`, { profit: a.profit, cost: a.cost });
          if (c.kind === "thu") thuEffectiveByCashId.set(c.id, a.thuEffective);
        }
      }
      const derivedLinked = linkedProfit.assigned.get(`derived:order:${order.id}`);
      if (derivedLinked) {
        assigned.set(`derived:order:${order.id}`, { profit: derivedLinked.profit, cost: derivedLinked.cost });
      }
    }

    if (legacyDerivedOrder) {
      const a = assigned.get(`derived:order:${order.id}`) ?? { profit: total - totalCost, cost: totalCost };
      entries.push({
        id: `derived:order:${order.id}`,
        sourceType: "order",
        sourceId: order.id,
        kind: "thu",
        method: order.method || "tien_mat",
        note: `Đơn ${order.ref}`,
        collectYmd: origin,
        originYmd: origin,
        thu: total,
        chi: 0,
        cost: a.cost,
        profit: a.profit,
        expectedProfitTotal,
        isOperatingExpense: false,
        deletable: false,
        createdAt: order.createdAt || 0,
      });
    }
    if (thuRows.length > 0) {
      for (const c of thuRows) {
        usedCashIds.add(c.id);
        const thu = thuEffectiveByCashId.get(c.id) ?? 0;
        const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
        const a = assigned.get(`cash:${c.id}`) ?? { profit: 0, cost: thu };
        if (inLinkedComponent && thu === 0 && a.profit === 0 && (a.cost ?? 0) === 0) continue;
        entries.push({
          id: `cash:${c.id}`,
          cashEntryId: c.id,
          sourceType: "order",
          sourceId: order.id,
          kind: "thu",
          method: c.method || order.method || "tien_mat",
          note: c.note || `Thu đơn ${order.ref}`,
          collectYmd: cYmd,
          originYmd: origin,
          thu,
          chi: 0,
          cost: a.cost,
          profit: a.profit,
          expectedProfitTotal,
          isOperatingExpense: false,
          deletable: false,
          createdAt: c.createdAt || order.createdAt || 0,
        });
      }
    } else if (
      order.status === "paid" &&
      (inLinkedComponent
        ? (() => {
            const d = linkedProfit.assigned.get(`derived:order:${order.id}`);
            return !!d && (d.thuEffective > 0 || d.profit !== 0 || (d.cost ?? 0) !== 0);
          })()
        : derivedThu > 0 || totalCost > 0)
    ) {
      const a = assigned.get(`derived:order:${order.id}`) ?? {
        profit: derivedThu - totalCost,
        cost: totalCost,
      };
      entries.push({
        id: `derived:order:${order.id}`,
        sourceType: "order",
        sourceId: order.id,
        kind: "thu",
        method: order.method || "tien_mat",
        note: `Đơn ${order.ref}`,
        collectYmd: origin,
        originYmd: origin,
        thu: inLinkedComponent
          ? linkedProfit.assigned.get(`derived:order:${order.id}`)?.thuEffective ?? derivedThu
          : derivedThu,
        chi: 0,
        cost: a.cost,
        profit: a.profit,
        expectedProfitTotal,
        isOperatingExpense: false,
        deletable: false,
        createdAt: order.createdAt || 0,
      });
    }
    // V9 (09/12) + fix 15/12 + lãi tỷ lệ 17/12: dòng chi hoàn của đơn
    // SỐNG (hoàn một phần / trả hàng chưa hủy đơn) emit thành
    // order_refund, KHÔNG rơi sang nhánh C dạng manual — kể cả đơn
    // legacy không có dòng thu riêng (dòng thu suy ra ở trên). Profit
    // do assignProportionalProfit gán: hoàn tiền mặt trừ lời theo tỷ
    // lệ lãi, hoàn gắn hàng trả trừ đủ số hoàn (vốn món trả đã rời
    // totalCost). Đơn hủy/hoàn đủ ở nhánh voided giữ profit null (cặp
    // thu gốc + hoàn, lãi 0 — không âm khống).
    for (const c of chiRows) {
      usedCashIds.add(c.id);
      const amt = toIntVnd(c.amount);
      const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
      const a = assigned.get(`cash:${c.id}`) ?? { profit: -amt, cost: null };
      entries.push({
        id: `cash:${c.id}`,
        cashEntryId: c.id,
        sourceType: "order_refund",
        sourceId: order.id,
        kind: "chi",
        method: c.method || order.method || "tien_mat",
        note: c.note || `Hoàn đơn ${order.ref}`,
        collectYmd: cYmd,
        originYmd: origin,
        thu: 0,
        chi: amt,
        cost: null,
        profit: a.profit,
        expectedProfitTotal,
        isOperatingExpense: false,
        deletable: false,
        createdAt: c.createdAt || order.createdAt || 0,
      });
    }
    if (legacyDerivedOrder && chiRows.length === 0) {
      const a = assigned.get(`derived:order-refund:${order.id}`) ?? {
        profit: -orderStateForLegacy.refundedAmount,
        cost: null,
      };
      entries.push({
        id: `derived:order-refund:${order.id}`,
        sourceType: "order_refund",
        sourceId: order.id,
        kind: "chi",
        method: order.method || "tien_mat",
        note: `Hoàn đơn ${order.ref}`,
        collectYmd: isYmd(order.refundDate) ? order.refundDate : origin,
        originYmd: origin,
        thu: 0,
        chi: orderStateForLegacy.refundedAmount,
        cost: null,
        profit: a.profit,
        expectedProfitTotal,
        isOperatingExpense: false,
        deletable: false,
        createdAt: order.refundedAt || order.createdAt || 0,
      });
    }
  }

  // --------------------------------------------------------------------------
  // B. PHIẾU SỬA CHỮA (Tránh đếm trùng phiếu đã link đơn sống; giữ trả trước)
  // --------------------------------------------------------------------------
  for (const ticket of tickets) {
    const origin = ticketOriginYmd(ticket);
    const isLinkedToLiveOrder = linkMap.has(ticket.id);
    const total = Math.max(0, toIntVnd(ticket.price));
    const totalCost = ticketPartsCost(ticket.parts);

    const ticketThuRows = cash
      .filter((c) => c.ticketId === ticket.id && c.kind === "thu")
      .slice()
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));

    // Các dòng thu tiền của phiếu CHƯA TRẢ MÁY:
    // - Nếu khách có trả trước (ticketPaymentId), tiền đã vào quỹ → hiện thu, chưa ghi nhận vốn/lời cho tới khi trả máy (hoặc nếu đã trả máy thì ghi nhận đầy đủ).
    // Đánh dấu mọi dòng cash của phiếu để không bị rơi sang manual.
    // Giữ mọi dòng thu tiền trực tiếp gắn với phiếu (cả trả trước lẫn dòng thu legacy) để không mất dòng tiền thật.
    const relevantRows = ticketThuRows;

    for (const c of ticketThuRows) usedCashIds.add(c.id);

    if (ticket.status === "cancelled") {
      // Hủy phiếu: giữ tiền thu thật trong sổ quỹ nhưng tách khỏi doanh thu/vốn.
      for (const c of relevantRows) {
        const amt = toIntVnd(c.amount);
        const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
        entries.push({
          id: `cash:${c.id}`,
          cashEntryId: c.id,
          sourceType: "ticket_voided_in",
          sourceId: ticket.id,
          kind: "thu",
          method: c.method || ticket.method || "tien_mat",
          note: `Thu gốc (${toIntVnd(ticket.totalRefunded) > 0 ? "đã hoàn" : "đã hủy — chờ hoàn"}) · ${ticket.model}`,
          collectYmd: cYmd,
          originYmd: origin,
          thu: amt,
          chi: 0,
          cost: null,
          profit: null,
          isOperatingExpense: false,
          deletable: false,
          createdAt: c.createdAt || ticket.createdAt || 0,
        });
      }
      for (const c of cash.filter((x) => x.ticketId === ticket.id && x.kind === "chi")) {
        if (usedCashIds.has(c.id)) continue; // chi gắn cả orderId: đã emit ở nhánh đơn
        usedCashIds.add(c.id);
        const amt = toIntVnd(c.amount);
        const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
        entries.push({
          id: `cash:${c.id}`,
          cashEntryId: c.id,
          sourceType: "ticket_refund",
          sourceId: ticket.id,
          kind: "chi",
          method: c.method || ticket.refundMethod || "tien_mat",
          note: c.note || `Hoàn phiếu · ${ticket.model}`,
          collectYmd: cYmd,
          originYmd: origin,
          thu: 0,
          chi: amt,
          cost: null,
          profit: null,
          isOperatingExpense: false,
          deletable: false,
          createdAt: c.createdAt || ticket.refundedAt || ticket.createdAt || 0,
        });
      }
      // 15/12 (vòng NO-GO 2, Nhẹ): phiếu hủy legacy ghi refundAmount nhưng
      // thiếu dòng chi hoàn → suy dòng ticket_refund phái sinh phần thiếu
      // (profit null như cặp hủy, lãi 0), kẹp theo thu trực tiếp còn giữ
      // để chưa thu đồng nào thì không âm két. Khớp retained KPI.
      const missingCancelledRefund = ticketDerivedRefundAmount(
        ticket,
        cash,
        linkMap.get(ticket.id),
        summarizeTicketPaymentGross(ticket, orders, cash, linkMap).paidTotal,
      );
      if (missingCancelledRefund > 0) {
        entries.push({
          id: `derived:ticket-refund:${ticket.id}`,
          sourceType: "ticket_refund",
          sourceId: ticket.id,
          kind: "chi",
          method: ticket.refundMethod || ticket.method || "tien_mat",
          note: `Hoàn phiếu · ${ticket.model}`,
          collectYmd: isYmd(ticket.refundDate) ? ticket.refundDate : origin,
          originYmd: origin,
          thu: 0,
          chi: missingCancelledRefund,
          cost: null,
          profit: null,
          isOperatingExpense: false,
          deletable: false,
          createdAt: ticket.refundedAt || ticket.createdAt || 0,
        });
      }
      continue;
    }

    if (ticket.status !== "da_tra") {
      // Phiếu chưa trả máy: nếu có trả trước thật thì ghi dòng thu quỹ (chưa tính lời/vốn vì chưa hoàn thành sửa)
      for (const c of relevantRows) {
        const amt = toIntVnd(c.amount);
        const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
        entries.push({
          id: `cash:${c.id}`,
          cashEntryId: c.id,
          sourceType: "ticket",
          sourceId: ticket.id,
          kind: "thu",
          method: c.method || ticket.method || "tien_mat",
          note: c.note || `Trả trước phiếu · ${ticket.model}`,
          collectYmd: cYmd,
          originYmd: origin,
          thu: amt,
          chi: 0,
          cost: 0,
          profit: 0, // chưa trả máy → chưa kết chuyển lời/vốn
          isOperatingExpense: false,
          deletable: false,
          createdAt: c.createdAt || ticket.createdAt || 0,
        });
      }
      // Fix 15/12: hoàn trả trước của phiếu chưa trả máy cũng là
      // ticket_refund (không rơi sang manual/chi tiền lẻ). profit null:
      // lãi chưa kết chuyển (dòng thu profit 0) nên hoàn không trừ lãi.
      for (const c of cash.filter((x) => x.ticketId === ticket.id && x.kind === "chi")) {
        if (usedCashIds.has(c.id)) continue; // chi gắn cả orderId: đã emit ở nhánh đơn
        usedCashIds.add(c.id);
        const amt = toIntVnd(c.amount);
        const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
        entries.push({
          id: `cash:${c.id}`,
          cashEntryId: c.id,
          sourceType: "ticket_refund",
          sourceId: ticket.id,
          kind: "chi",
          method: c.method || ticket.refundMethod || "tien_mat",
          note: c.note || `Hoàn phiếu · ${ticket.model}`,
          collectYmd: cYmd,
          originYmd: origin,
          thu: 0,
          chi: amt,
          cost: null,
          profit: null,
          isOperatingExpense: false,
          deletable: false,
          createdAt: c.createdAt || ticket.refundedAt || ticket.createdAt || 0,
        });
      }
      continue;
    }

    // Phiếu ĐÃ TRẢ MÁY (`da_tra`) — lãi tỷ lệ tiền đã thu thật (17/12):
    // chuỗi thu (trả trước + thu khi trả máy + thu nợ) và chi hoàn gán
    // profit/cost theo thứ tự thời gian, cùng công thức với đơn.
    const ticketChiRows = cash
      .filter((c) => c.ticketId === ticket.id && c.kind === "chi" && !usedCashIds.has(c.id))
      .slice()
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));
    // 15/12 (vòng NO-GO, lỗi Nhẹ checker): phiếu đã trả legacy ghi
    // refundAmount nhưng không có dòng chi hoàn (hoặc chi chưa đủ) → suy
    // dòng ticket_refund phái sinh cho phần thiếu, để két trừ hoàn khớp
    // Đã thu ròng; lãi của dòng suy ra cũng trừ theo tỷ lệ như chi thật.
    // Hoàn đã có chi gắn phiếu/đơn link đại diện thì phần thiếu = 0,
    // không emit trùng. Kẹp theo tiền đã thu thật còn giữ — phiếu nợ
    // chưa thu đồng nào chỉ ghi refundAmount thì không suy chi âm két.
    const inLinkedComponent = linkedProfit.ticketIds.has(ticket.id);
    const missingRefund = inLinkedComponent
      ? linkedProfit.assigned.get(`derived:ticket-refund:${ticket.id}`)?.amount ?? 0
      : ticketDerivedRefundAmount(
          ticket,
          cash,
          linkMap.get(ticket.id),
          summarizeTicketPaymentGross(ticket, orders, cash, linkMap).paidTotal,
        );
    const ticketExpectedProfitTotal = total - totalCost;
    const ticketProfitEvents: ProportionalProfitEvent[] = [];
    // Legacy phiếu đã trả đủ mất thu gốc, hoàn ghi refundAmount rồi thu
    // lại: suy thu gốc phái sinh (cùng luật ticketMoneyPosition).
    const relevantThuSum = relevantRows.reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
    const ticketChiSum = ticketChiRows.reduce((sum, c) => sum + Math.max(0, toIntVnd(c.amount)), 0);
    const legacyDerivedTicket =
      !inLinkedComponent &&
      !isLinkedToLiveOrder &&
      total > 0 &&
      ticket.paymentModel !== "debt" &&
      toIntVnd(ticket.refundAmount) > 0 &&
      relevantThuSum > 0 &&
      relevantThuSum <= Math.max(ticketChiSum, toIntVnd(ticket.refundAmount));
    if (legacyDerivedTicket) {
      ticketProfitEvents.push({
        key: `derived:ticket:${ticket.id}`,
        kind: "thu",
        amount: total,
        collectYmd: origin,
        createdAt: ticket.createdAt || 0,
        seq: -1,
      });
    }
    if (relevantRows.length > 0) {
      relevantRows.forEach((c, idx) => {
        ticketProfitEvents.push({
          key: `cash:${c.id}`,
          kind: "thu",
          amount: toIntVnd(c.amount),
          collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
          createdAt: c.createdAt || ticket.createdAt || 0,
          seq: idx,
        });
      });
    } else if (!isLinkedToLiveOrder) {
      if (total > 0 && ticket.paymentModel !== "debt") {
        // Phiếu legacy đã trả không có dòng cash riêng & không phải công nợ
        ticketProfitEvents.push({
          key: `derived:ticket:${ticket.id}`,
          kind: "thu",
          amount: total,
          collectYmd: origin,
          createdAt: ticket.createdAt || 0,
          seq: -1,
        });
      } else if (total === 0 && totalCost > 0) {
        // Phiếu bảo hành / miễn phí có tốn linh kiện → dòng chỉ-vốn
        ticketProfitEvents.push({
          key: `derived:ticket-cost:${ticket.id}`,
          kind: "thu",
          amount: 0,
          collectYmd: origin,
          createdAt: ticket.createdAt || 0,
          seq: -1,
        });
      }
    }
    ticketChiRows.forEach((c, idx) => {
      ticketProfitEvents.push({
        key: `cash:${c.id}`,
        kind: "chi",
        amount: toIntVnd(c.amount),
        collectYmd: isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin,
        createdAt: c.createdAt || ticket.createdAt || 0,
        seq: 1000 + idx,
      });
    });
    if (missingRefund > 0) {
      ticketProfitEvents.push({
        key: `derived:ticket-refund:${ticket.id}`,
        kind: "chi",
        amount: missingRefund,
        collectYmd: isYmd(ticket.refundDate) ? ticket.refundDate : origin,
        createdAt: ticket.refundedAt || ticket.createdAt || 0,
        seq: 2000,
      });
    }
    const ticketHasThuEvent = ticketProfitEvents.some((e) => e.kind === "thu");
    const ticketAssigned = assignProportionalProfit(
      ticketProfitEvents,
      total,
      totalCost,
      ticketHasThuEvent ? 0 : total,
    );
    if (inLinkedComponent) {
      for (const c of [...relevantRows, ...ticketChiRows]) {
        const a = linkedProfit.assigned.get(`cash:${c.id}`);
        if (a) ticketAssigned.set(`cash:${c.id}`, { profit: a.profit, cost: a.cost });
      }
      const derivedLinked = linkedProfit.assigned.get(`derived:ticket-refund:${ticket.id}`);
      if (derivedLinked) {
        ticketAssigned.set(`derived:ticket-refund:${ticket.id}`, {
          profit: derivedLinked.profit,
          cost: derivedLinked.cost,
        });
      }
    }

    if (legacyDerivedTicket) {
      const a = ticketAssigned.get(`derived:ticket:${ticket.id}`) ?? {
        profit: total - totalCost,
        cost: totalCost,
      };
      entries.push({
        id: `derived:ticket:${ticket.id}`,
        sourceType: "ticket",
        sourceId: ticket.id,
        kind: "thu",
        method: ticket.method || "tien_mat",
        note: `Phiếu sửa · ${ticket.model}`,
        collectYmd: origin,
        originYmd: origin,
        thu: total,
        chi: 0,
        cost: a.cost,
        profit: a.profit,
        expectedProfitTotal: ticketExpectedProfitTotal,
        isOperatingExpense: false,
        deletable: false,
        createdAt: ticket.createdAt || 0,
      });
    }
    if (relevantRows.length > 0) {
      for (const c of relevantRows) {
        // Dòng thu mang cả orderId của đơn thành phần đã emit ở nhánh đơn.
        if (inLinkedComponent && c.orderId && linkedProfit.orderIds.has(c.orderId)) continue;
        const amt = inLinkedComponent
          ? linkedProfit.assigned.get(`cash:${c.id}`)?.thuEffective ?? toIntVnd(c.amount)
          : toIntVnd(c.amount);
        const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
        const a = ticketAssigned.get(`cash:${c.id}`) ?? { profit: 0, cost: amt };
        if (inLinkedComponent && amt === 0 && a.profit === 0 && (a.cost ?? 0) === 0) continue;
        entries.push({
          id: `cash:${c.id}`,
          cashEntryId: c.id,
          sourceType: "ticket",
          sourceId: ticket.id,
          kind: "thu",
          method: c.method || ticket.method || "tien_mat",
          note: c.note || `Phiếu sửa · ${ticket.model}`,
          collectYmd: cYmd,
          originYmd: origin,
          thu: amt,
          chi: 0,
          cost: a.cost,
          profit: a.profit,
          expectedProfitTotal: ticketExpectedProfitTotal,
          isOperatingExpense: false,
          deletable: false,
          createdAt: c.createdAt || ticket.createdAt || 0,
        });
      }
    } else if (!isLinkedToLiveOrder) {
      if (total > 0 && ticket.paymentModel !== "debt") {
        const a = ticketAssigned.get(`derived:ticket:${ticket.id}`) ?? {
          profit: total - totalCost,
          cost: totalCost,
        };
        entries.push({
          id: `derived:ticket:${ticket.id}`,
          sourceType: "ticket",
          sourceId: ticket.id,
          kind: "thu",
          method: ticket.method || "tien_mat",
          note: `Phiếu sửa · ${ticket.model}`,
          collectYmd: origin,
          originYmd: origin,
          thu: total,
          chi: 0,
          cost: a.cost,
          profit: a.profit,
          expectedProfitTotal: ticketExpectedProfitTotal,
          isOperatingExpense: false,
          deletable: false,
          createdAt: ticket.createdAt || 0,
        });
      } else if (total === 0 && totalCost > 0) {
        const a = ticketAssigned.get(`derived:ticket-cost:${ticket.id}`) ?? {
          profit: -totalCost,
          cost: totalCost,
        };
        entries.push({
          id: `derived:ticket-cost:${ticket.id}`,
          sourceType: "ticket_cost_only",
          sourceId: ticket.id,
          kind: "thu",
          method: ticket.method || "tien_mat",
          note: `BH/Miễn phí · ${ticket.model} (chỉ vốn)`,
          collectYmd: origin,
          originYmd: origin,
          thu: 0,
          chi: 0,
          cost: a.cost,
          profit: a.profit,
          expectedProfitTotal: ticketExpectedProfitTotal,
          isOperatingExpense: false,
          deletable: false,
          createdAt: ticket.createdAt || 0,
        });
      }
    }
    // Phiếu đã trả máy hoàn một phần — dòng chi gắn phiếu emit
    // ticket_refund, profit trừ lời theo tỷ lệ (17/12). Phiếu hủy ở
    // nhánh trên giữ profit null (cặp thu gốc + hoàn, lãi 0).
    for (const c of ticketChiRows) {
      usedCashIds.add(c.id);
      const amt = toIntVnd(c.amount);
      const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? origin;
      const a = ticketAssigned.get(`cash:${c.id}`) ?? { profit: -amt, cost: null };
      entries.push({
        id: `cash:${c.id}`,
        cashEntryId: c.id,
        sourceType: "ticket_refund",
        sourceId: ticket.id,
        kind: "chi",
        method: c.method || ticket.refundMethod || "tien_mat",
        note: c.note || `Hoàn phiếu · ${ticket.model}`,
        collectYmd: cYmd,
        originYmd: origin,
        thu: 0,
        chi: amt,
        cost: null,
        profit: a.profit,
        expectedProfitTotal: ticketExpectedProfitTotal,
        isOperatingExpense: false,
        deletable: false,
        createdAt: c.createdAt || ticket.refundedAt || ticket.createdAt || 0,
      });
    }
    if (missingRefund > 0) {
      const a = ticketAssigned.get(`derived:ticket-refund:${ticket.id}`) ?? {
        profit: -missingRefund,
        cost: null,
      };
      entries.push({
        id: `derived:ticket-refund:${ticket.id}`,
        sourceType: "ticket_refund",
        sourceId: ticket.id,
        kind: "chi",
        method: ticket.refundMethod || ticket.method || "tien_mat",
        note: `Hoàn phiếu · ${ticket.model}`,
        collectYmd: isYmd(ticket.refundDate) ? ticket.refundDate : origin,
        originYmd: origin,
        thu: 0,
        chi: missingRefund,
        cost: null,
        profit: a.profit,
        expectedProfitTotal: ticketExpectedProfitTotal,
        isOperatingExpense: false,
        deletable: false,
        createdAt: ticket.refundedAt || ticket.createdAt || 0,
      });
    }
  }

  // --------------------------------------------------------------------------
  // C. DÒNG SỔ QUỸ THỦ CÔNG (Manual cash entries; ẩn dòng thu của phiếu/đơn đã xóa)
  // --------------------------------------------------------------------------
  for (const c of cash) {
    if (usedCashIds.has(c.id)) continue;
    // Luật 05/12: Dòng thu gắn orderId/ticketId mà bản ghi gốc đã bị xóa/hủy → ẨN
    if (c.kind === "thu" && c.orderId && !orderById.has(c.orderId)) continue;
    if (c.kind === "thu" && c.ticketId && !ticketById.has(c.ticketId)) continue;

    const amt = toIntVnd(c.amount);
    const cYmd = isYmd(c.date) ? c.date : ymdVN(c.createdAt) ?? todayYmd();
    const isManual = !c.orderId && !c.ticketId;
    const isOpExp =
      c.kind === "chi" &&
      isManual &&
      c.category !== "inventory_purchase" &&
      c.category !== "capital";

    entries.push({
      id: `cash:${c.id}`,
      cashEntryId: c.id,
      sourceType: "manual",
      sourceId: c.id,
      kind: c.kind,
      method: c.method || "tien_mat",
      category: c.category,
      note: c.note || (c.kind === "thu" ? "Thu thủ công" : "Chi thủ công"),
      collectYmd: cYmd,
      originYmd: cYmd,
      thu: c.kind === "thu" ? amt : 0,
      chi: c.kind === "chi" ? amt : 0,
      cost: c.kind === "chi" ? amt : null,
      profit: null,
      isOperatingExpense: isOpExp,
      deletable: isManual,
      createdAt: c.createdAt || 0,
    });
  }

  return entries;
}

// ============================================================================
// 7b. LÃI TỪNG LẦN THU + LÃI LŨY KẾ CỦA 1 ĐƠN/PHIẾU (10/12 hiển thị;
// 17/12 lãi mỗi lần thu theo TỶ LỆ tiền đã thu thật — xem
// proportionalProfitTarget).
// CHỈ CỘNG LẠI journal đã có (cùng cách computeOperatingFlowSummary cộng
// realizedProfit theo sourceId) — không tính lại tiền, không đổi công thức:
// - Mỗi dòng journal thu của đơn/phiếu ĐÃ mang profit tỷ lệ của lần thu
//   đó → đó là "lãi lần thu này"; dòng chi hoàn mang phần trừ lời tỷ lệ.
// - "Lãi lũy kế" = Σ profit các lần thu của cùng đơn/phiếu tới thời điểm đó.
// - Đơn/phiếu hủy-hoàn: journal để profit = null → không dòng nào → UI ẩn.
// - Phiếu chưa trả máy: profit 0 + cost 0 (chưa kết chuyển) → hasRealizedProfit
//   false → UI ẩn, không hiện "lãi lũy kế 0đ" gây hiểu nhầm.
// Thứ tự dòng = thứ tự allocateCostAcrossPayments đã dùng (collectYmd, createdAt).
// ============================================================================

export interface PaymentProfitLine {
  cashEntryId: string | null;
  collectYmd: string;
  /** Tiền thu thật của lần thu này. */
  thu: number;
  /** Vốn phân bổ tỷ lệ cho lần thu này (= thu − lãi lần thu này). */
  cost: number;
  /** Lãi của lần thu này (= thu − vốn phân bổ cho lần thu đó). */
  profitThisPayment: number;
  /** Lãi lũy kế của toàn đơn/phiếu tới lần thu này. */
  cumulativeProfit: number;
}

export interface PaymentProfitTimeline {
  lines: PaymentProfitLine[];
  /** Lãi của lần thu gần nhất (null khi chưa có lần thu nào ghi lãi). */
  latestProfitThisPayment: number | null;
  /** Lãi lũy kế của toàn đơn/phiếu (= Σ profit các lần thu). */
  cumulativeProfit: number;
  /** Có lãi thực hiện để hiện hay không (false → UI ẩn dòng lãi). */
  hasRealizedProfit: boolean;
  /** Lãi tổng dự kiến khi thu đủ (journal gắn sẵn; null khi chưa kết chuyển). */
  expectedProfitTotal: number | null;
}

export function paymentProfitTimeline(
  sourceId: string,
  journal: readonly JournalEntry[],
  // Thẻ đại diện thành phần phiếu↔đơn (17/12 vòng 3): cộng journal của
  // mọi nguồn thành phần (thu lại qua phiếu/giỏ mới cũng vào lãi lũy kế
  // thẻ gốc) + lãi dự kiến của cả thành phần. Không truyền = riêng nguồn.
  opts?: { sourceIds?: readonly string[]; expectedProfitTotal?: number | null },
): PaymentProfitTimeline {
  const sourceIds = new Set(opts?.sourceIds?.length ? opts.sourceIds : [sourceId]);
  const rows = journal
    .filter((e) => sourceIds.has(e.sourceId) && e.kind === "thu" && e.profit !== null)
    .slice()
    .sort((a, b) => (a.collectYmd || "").localeCompare(b.collectYmd || "") || (a.createdAt || 0) - (b.createdAt || 0));
  // Fix 15/12: lãi lũy kế trừ hoàn một phần (dòng chi profit âm của đơn/
  // phiếu sống) theo đúng thứ tự thời gian; "lãi lần thu này" vẫn chỉ là
  // dòng thu. Hoàn sau lần thu cuối vẫn trừ vào lũy kế cuối.
  const refunds = journal
    .filter((e) => sourceIds.has(e.sourceId) && e.kind === "chi" && e.profit !== null)
    .slice()
    .sort((a, b) => (a.collectYmd || "").localeCompare(b.collectYmd || "") || (a.createdAt || 0) - (b.createdAt || 0));
  let cumulative = 0;
  let refundIdx = 0;
  const applyRefundsBefore = (ymd: string, createdAt: number) => {
    while (
      refundIdx < refunds.length &&
      ((refunds[refundIdx].collectYmd || "") < ymd ||
        ((refunds[refundIdx].collectYmd || "") === ymd && (refunds[refundIdx].createdAt || 0) <= createdAt))
    ) {
      cumulative += refunds[refundIdx].profit ?? 0;
      refundIdx += 1;
    }
  };
  const lines: PaymentProfitLine[] = rows.map((e) => {
    applyRefundsBefore(e.collectYmd || "", e.createdAt || 0);
    cumulative += e.profit ?? 0;
    return {
      cashEntryId: e.cashEntryId ?? null,
      collectYmd: e.collectYmd,
      thu: e.thu,
      cost: e.cost ?? 0,
      profitThisPayment: e.profit ?? 0,
      cumulativeProfit: cumulative,
    };
  });
  applyRefundsBefore("9999-12-31", Number.MAX_SAFE_INTEGER);
  const hasRealizedProfit = lines.some((l) => l.cost > 0 || l.profitThisPayment !== 0);
  const expectedProfitTotal =
    opts?.expectedProfitTotal !== undefined && opts?.expectedProfitTotal !== null
      ? opts.expectedProfitTotal
      : journal.find((e) => e.sourceId === sourceId && e.expectedProfitTotal !== undefined)
          ?.expectedProfitTotal ?? null;
  return {
    lines,
    latestProfitThisPayment: lines.length ? lines[lines.length - 1].profitThisPayment : null,
    cumulativeProfit: cumulative,
    hasRealizedProfit,
    expectedProfitTotal,
  };
}

// Cổng hiển thị DUY NHẤT cho dòng lãi trên thẻ đơn/phiếu (10/12, sửa lỗi Nặng
// checker NO-GO): SALES KHÔNG được thấy vốn/lời (luật 08/12,
// filterStateForRole lược items[].cost → 0 cho SALES nên journal client-side
// của SALES có vốn 0 → lãi tính lại = toàn bộ tiền thu, SAI tuyệt đối).
// Chỉ ADMIN mới thấy dòng lãi; SALES không thấy gì (không hiện số sai, không
// lộ lời). Dùng ở orders.tsx — 1 cổng bao cả dòng đơn lẫn dòng phiếu.
export function shouldShowProfitLine(
  isAdmin: boolean,
  timeline: PaymentProfitTimeline,
): timeline is PaymentProfitTimeline & { latestProfitThisPayment: number } {
  return isAdmin && timeline.hasRealizedProfit && timeline.latestProfitThisPayment !== null;
}

// Lãi dự kiến khi thu đủ phần còn nợ (17/12): lãi tổng của đơn/phiếu
// (journal gắn expectedProfitTotal lúc build — tổng phải thu − vốn −
// hàng trả) để thẻ phân biệt lãi lũy kế tỷ lệ tới giờ với lãi cuối khi
// thu đủ. Không suy ngược từ lũy kế đã làm tròn (lệch 1đ ở ví dụ
// 5,7tr: 84.210 + phần còn lại phải ra đúng 120.000). Null khi chưa
// kết chuyển lãi (phiếu chưa trả máy, chưa thu) hoặc đã thu đủ (lũy kế
// là lãi cuối). Journal cũ không gắn expectedProfitTotal (test dựng
// tay) thì fallback lũy kế + còn nợ như trước.
export function expectedProfitWhenPaidInFull(
  timeline: PaymentProfitTimeline,
  balanceDue: number,
): number | null {
  if (!timeline.hasRealizedProfit) return null;
  const debt = Math.max(0, toIntVnd(balanceDue));
  if (debt <= 0) return null;
  if (timeline.expectedProfitTotal !== null && timeline.expectedProfitTotal !== undefined) {
    return timeline.expectedProfitTotal;
  }
  return timeline.cumulativeProfit + debt;
}

// ============================================================================
// 8. TỔNG HỢP CÔNG NỢ TOÀN CỬA HÀNG (KHÔNG ĐẾM TRÙNG PHIẾU ↔ ĐƠN)
// ============================================================================

export function computeDebtSummary(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
  period?: PeriodFilter,
): { orderDebt: number; ticketDebt: number; overlap: number; totalDebt: number } {
  const linkMap = buildTicketOrderLinks(orders, tickets);

  let orderDebt = 0;
  for (const o of orders) {
    // V7 (09/12): nợ khách hiện đủ mọi tháng — KHÔNG lọc nợ theo tháng gốc
    // của đơn (nợ là khoản còn phải thu, không phải doanh thu của 1 kỳ).
    // Tham số period giữ lại cho tương thích chữ ký, không dùng để lọc.
    // 15/12 (viec-can-lam-no-gia): đơn Nhóm 1 (chỉ phụ kiện/cường lực/SIM/
    // dịch vụ) không có khái niệm nợ — luôn thu đủ 100% (luật 10/12), data
    // cũ còn thiếu cũng không cộng vào tổng nợ mọi màn.
    if (classifyOrderGroup(o) === 1) continue;
    if (orderDisplayStatus(o, cash) !== "partial") continue;
    orderDebt += summarizeOrderPayment(o, cash).balanceDue;
  }

  let ticketDebt = 0;
  let overlap = 0;
  for (const t of tickets) {
    if (t.status === "cancelled") continue;
    // 11/12 (no-don-chua-tra-may): nợ phiếu chỉ xác nhận lúc khách trả tiền
    // (ở giỏ thanh toán / lúc trả máy thu tiền). Phiếu chưa trả máy (sua_xong,
    // dang_sua, nhan_may...) dù chưa thu đồng nào cũng chỉ là "chưa thanh
    // toán", KHÔNG phải "còn nợ" — không cộng balanceDue vào tổng nợ.
    // Không bắt buộc paymentModel === "debt": phiếu da_tra đời cũ trả thiếu
    // nhưng chưa có trường này vẫn là nợ đã xác nhận qua việc trả máy.
    if (t.status !== "da_tra") continue;
    // V7: nợ phiếu cũng không lọc theo tháng gốc (cùng luật với nợ đơn).
    const tSum = summarizeTicketPayment(t, orders, cash, linkMap);
    ticketDebt += tSum.balanceDue;

    // Nếu phiếu link đơn trả một phần trong cùng kỳ → trừ phần trùng
    const linkedOrderId = linkMap.get(t.id);
    if (linkedOrderId && tSum.balanceDue > 0) {
      const o = orders.find((x) => x.id === linkedOrderId);
      // Chỉ trừ trùng khi nợ đơn thật sự được cộng ở trên (Nhóm 2 partial);
      // đơn Nhóm 1 không cộng nợ đơn nên không trừ overlap của phiếu.
      if (o && classifyOrderGroup(o) === 2 && orderDisplayStatus(o, cash) === "partial") {
        const tLines = (o.items ?? []).filter((it) => it.ticketId === t.id);
        const lineTotal = tLines.length
          ? tLines.reduce((s, it) => s + toIntVnd(it.paidTicketPrice ?? it.price), 0)
          : tSum.balanceDue;
        const prepay = cash
          .filter((c) => c.ticketId === t.id && c.ticketPaymentId && c.kind === "thu")
          .reduce((s, c) => s + toIntVnd(c.amount), 0);
        const sharePaid = Math.max(0, tSum.paidTotal - prepay);
        overlap += Math.min(tSum.balanceDue, Math.max(0, lineTotal - sharePaid));
      }
    }
  }

  // Thành phần phiếu↔đơn (17/12 vòng 2): nợ của cả thành phần tính
  // một lần (basis − net), thay cho cộng nợ đơn + nợ phiếu − trùng ước
  // lượng — hoàn nhánh này thu lại nhánh kia về đúng 0. Phần không gộp
  // được giữ cách cũ (orderDebt + ticketDebt − overlap ở trên, chỉ tính
  // cho đơn/phiếu ngoài thành phần).
  const components = linkedTicketComponents(orders, tickets, cash);
  const compOrderIds = new Set(components.flatMap((c) => [...c.orderIds]));
  const compTicketIds = new Set(components.flatMap((c) => [...c.ticketIds]));
  let totalDebt = components.reduce((sum, c) => sum + c.debt, 0);
  for (const o of orders) {
    if (compOrderIds.has(o.id)) continue;
    if (classifyOrderGroup(o) === 1) continue;
    if (orderDisplayStatus(o, cash) !== "partial") continue;
    totalDebt += summarizeOrderPayment(o, cash).balanceDue;
  }
  for (const t of tickets) {
    if (t.status !== "da_tra" || compTicketIds.has(t.id)) continue;
    totalDebt += summarizeTicketPayment(t, orders, cash, linkMap).balanceDue;
  }
  // Trừ trùng cũ chỉ còn áp cho cặp không gộp được (đơn/phiếu ngoài
  // thành phần); overlap ở trên đã tính cho mọi phiếu nên lọc lại:
  let legacyOverlap = 0;
  for (const t of tickets) {
    if (t.status !== "da_tra" || compTicketIds.has(t.id)) continue;
    const tSum = summarizeTicketPayment(t, orders, cash, linkMap);
    const linkedOrderId = linkMap.get(t.id);
    if (!linkedOrderId || tSum.balanceDue <= 0 || compOrderIds.has(linkedOrderId)) continue;
    const o = orders.find((x) => x.id === linkedOrderId);
    if (o && classifyOrderGroup(o) === 2 && orderDisplayStatus(o, cash) === "partial") {
      const tLines = (o.items ?? []).filter((it) => it.ticketId === t.id);
      const lineTotal = tLines.length
        ? tLines.reduce((sum, it) => sum + toIntVnd(it.paidTicketPrice ?? it.price), 0)
        : tSum.balanceDue;
      const prepay = cash
        .filter((c) => c.ticketId === t.id && c.ticketPaymentId && c.kind === "thu")
        .reduce((sum, c) => sum + toIntVnd(c.amount), 0);
      const sharePaid = Math.max(0, tSum.paidTotal - prepay);
      legacyOverlap += Math.min(tSum.balanceDue, Math.max(0, lineTotal - sharePaid));
    }
  }
  totalDebt = Math.max(0, totalDebt - legacyOverlap);
  return {
    orderDebt,
    ticketDebt,
    // Giữ đẳng thức orderDebt + ticketDebt − overlap = totalDebt.
    overlap: orderDebt + ticketDebt - totalDebt,
    totalDebt,
  };
}

/** 1 dòng nợ thật cho màn Việc cần làm (15/12, viec-can-lam-no-gia). */
export interface DebtTaskRow {
  id: string;
  kind: "ticket" | "order";
  customerName: string;
  /** Số còn nợ thật (đã trừ mọi khoản thu: PaymentEvent đơn link, trả
   *  trước/thu nợ phiếu, data cũ da_tra đã thu không dòng cash riêng). */
  amount: number;
  sub: string;
  dueDate: string | null;
}

/**
 * Danh sách nợ thật từng khoản — CÙNG logic với computeDebtSummary
 * (Dashboard/Sổ quỹ/Khách nợ), không tự tính riêng ở component.
 * Lỗi cũ (ảnh 15/12): Việc cần làm tính owed = price − Σ cash(ticketId)
 * nên phiếu thu đủ ở đơn link (dòng cash gắn orderId, PaymentEvent của
 * đơn) và phiếu data cũ da_tra đã thu đều hiện nợ giả đủ giá; đồng thời
 * liệt kê cả phiếu lẫn đơn partial (trùng phiếu↔đơn).
 *
 * Luật áp ở đây, dùng lại code sẵn:
 * - Phiếu: chỉ da_tra mới là nợ (chờ lấy máy chưa nợ — 11/12);
 *   summarizeTicketPayment đã gồm tiền ở đơn link + legacy đã trả.
 * - Phiếu link đơn sống Nhóm 2: đơn đại diện 1 dòng duy nhất (trừ trùng);
 *   đơn thu đủ thì không dòng nào.
 * - Đơn: orderDisplayStatus theo PaymentEvent (không đọc status thô),
 *   Nhóm 1 phụ kiện/dịch vụ không nợ.
 * Σ amount = computeDebtSummary(...).totalDebt trên data thường.
 */
export function buildDebtTaskRows(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): DebtTaskRow[] {
  const linkMap = buildTicketOrderLinks(orders, tickets);
  const orderById = new Map(orders.map((o) => [o.id, o]));
  const rows: DebtTaskRow[] = [];
  // Thành phần phiếu↔đơn: một dòng nợ duy nhất theo nợ cả thành phần
  // (hoàn gắn phiếu khi đơn đã thu đủ vẫn hiện nợ; thu lại chéo nhánh
  // đủ thì không còn dòng nào) — Σ amount khớp computeDebtSummary.
  const components = linkedTicketComponents(orders, tickets, cash);
  const compOrderIds = new Set(components.flatMap((c) => [...c.orderIds]));
  const compTicketIds = new Set(components.flatMap((c) => [...c.ticketIds]));
  for (const comp of components) {
    if (comp.debt <= 0) continue;
    const rep = comp.orders[0];
    rows.push({
      id: `o-${rep.id}`,
      kind: "order",
      customerName: rep.customerName || comp.tickets[0]?.customerName || rep.ref,
      amount: comp.debt,
      sub: rep.ref,
      dueDate: comp.tickets.find((t) => t.dueDate)?.dueDate ?? null,
    });
  }

  for (const t of tickets) {
    if (t.status !== "da_tra" || compTicketIds.has(t.id)) continue;
    const linkedOrderId = linkMap.get(t.id);
    const linkedOrder = linkedOrderId ? orderById.get(linkedOrderId) : undefined;
    // Đơn link Nhóm 2 đại diện khoản nợ này ở vòng đơn bên dưới.
    if (linkedOrder && classifyOrderGroup(linkedOrder) === 2) continue;
    const amount = summarizeTicketPayment(t, orders, cash, linkMap).balanceDue;
    if (amount > 0) {
      rows.push({
        id: `d-${t.id}`,
        kind: "ticket",
        customerName: t.customerName,
        amount,
        sub: `Phiếu ${t.model}`,
        dueDate: t.dueDate ?? null,
      });
    }
  }

  for (const o of orders) {
    if (compOrderIds.has(o.id)) continue;
    if (classifyOrderGroup(o) === 1) continue;
    if (orderDisplayStatus(o, cash) !== "partial") continue;
    const amount = summarizeOrderPayment(o, cash).balanceDue;
    if (amount > 0) {
      rows.push({
        id: `o-${o.id}`,
        kind: "order",
        customerName: o.customerName || o.ref,
        amount,
        sub: o.ref,
        dueDate: o.dueDate ?? null,
      });
    }
  }

  return rows;
}

// ============================================================================
// 9. TÓM TẮT SỔ QUỸ (2 CHẾ ĐỘ THÁNG) & TỔNG QUAN (DASHBOARD)
// ============================================================================

export interface CashbookSummary {
  mode: CashbookMonthMode;
  entries: JournalEntry[];
  /** Số dư đầu kỳ */
  openingBalance: number;
  /** Tổng thu trong kỳ = Σ(entries.thu) */
  thu: number;
  /** Tổng thu tiền mặt trong kỳ (đợt v2.0: tách Tiền mặt/Chuyển khoản trong hero) */
  thuCash: number;
  /** Tổng thu chuyển khoản trong kỳ (đợt v2.0) */
  thuTransfer: number;
  /** Tổng chi tiền mặt/CK trong kỳ = Σ(entries.chi) */
  chiCash: number;
  /** Chi tiền lẻ = tổng chi ghi tay (sourceType manual) trong kỳ, theo
   * đúng chế độ tháng đang chọn; không gồm hoàn tiền/chi đơn/phiếu. */
  chiTienLe: number;
  /** Tổng vốn hàng đã bán / sửa trong kỳ */
  vonBan: number;
  /** Tổng Gốc & Chi phí = chiCash + vonBan === Σ(entries.cost ?? 0) */
  tongGocVaChi: number;
  /** Lãi gộp = Σ(entries.profit ?? 0) */
  profitGross: number;
  /** Chi phí hoạt động (trừ nhập hàng & vốn bổ sung) */
  expenses: number;
  /** Lãi ròng = profitGross - expenses */
  profitNet: number;
  /** Số dư cuối kỳ = openingBalance + thu - chiCash */
  endBalance: number;
  /** Số dư toàn thời gian */
  allTimeBalance: number;
  /** Tổng dư nợ trong kỳ */
  debtTotal: number;
  /** Kiểm chứng đối chiếu tự động: luôn true */
  reconciled: boolean;
}

export function computeCashbookSummary(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
  period: PeriodFilter,
  mode: CashbookMonthMode = "collect",
): CashbookSummary {
  const all = buildJournalEntries(orders, tickets, cash);
  const ymdOf = (e: JournalEntry) => (mode === "order" ? e.originYmd : e.collectYmd);

  const entries = all
    .filter((e) => inPeriodYmd(ymdOf(e), period))
    .sort((a, b) => ymdOf(b).localeCompare(ymdOf(a)) || b.createdAt - a.createdAt);

  const startYmd = periodStartYmd(period);
  const openingBalance = all
    .filter((e) => ymdOf(e) < startYmd)
    .reduce((s, e) => s + e.thu - e.chi, 0);

  const allTimeBalance = all.reduce((s, e) => s + e.thu - e.chi, 0);

  const thu = entries.reduce((s, e) => s + e.thu, 0);
  const thuCash = entries.filter((e) => e.method === "tien_mat").reduce((s, e) => s + e.thu, 0);
  const thuTransfer = entries.filter((e) => e.method === "chuyen_khoan").reduce((s, e) => s + e.thu, 0);
  const chiCash = entries.reduce((s, e) => s + e.chi, 0);
  const chiTienLe = entries.reduce((s, e) => s + (e.sourceType === "manual" ? e.chi : 0), 0);
  const vonBan = entries.reduce((s, e) => s + (e.profit !== null && e.cost !== null ? e.cost : 0), 0);
  const tongGocVaChi = entries.reduce((s, e) => s + (e.cost ?? 0), 0);
  const profitGross = entries.reduce((s, e) => s + (e.profit ?? 0), 0);
  const expenses = entries.reduce((s, e) => s + (e.isOperatingExpense ? e.chi : 0), 0);
  const profitNet = profitGross - expenses;
  const endBalance = openingBalance + thu - chiCash;
  const debtTotal = computeDebtSummary(orders, tickets, cash, period).totalDebt;

  // Kiểm chứng toán học tuyệt đối
  const reconciled =
    tongGocVaChi === chiTienLe + vonBan &&
    endBalance === openingBalance + thu - chiCash &&
    profitNet === profitGross - expenses;

  return {
    mode,
    entries,
    openingBalance,
    thu,
    thuCash,
    thuTransfer,
    chiCash,
    chiTienLe,
    vonBan,
    tongGocVaChi,
    profitGross,
    expenses,
    profitNet,
    endBalance,
    allTimeBalance,
    debtTotal,
    reconciled,
  };
}

export interface TransactionsHubOrderRow {
  key: string;
  ref: string;
  customerName: string;
  customerPhone: string;
  content: string;
  originYmd: string;
  total: number;
  paid: number;
  debt: number;
  status: OrderStatus;
}

export interface TransactionsHubSummary {
  orderCount: number;
  cashCount: number;
  total: number;
  paid: number;
  debt: number;
  rows: TransactionsHubOrderRow[];
}

/**
 * Số hub Giao dịch Windows: cùng tập dòng + cùng trường tiền màn Đơn hàng
 * (đơn thật adjustedTotal/cardPaidAmount/debtAmount + dòng phiếu không đơn),
 * lọc theo ngày gốc trong kỳ, bỏ hủy/hoàn đủ như chip "Tất cả" của Đơn hàng.
 * Đếm Sổ quỹ lấy entries của computeCashbookSummary theo chế độ tháng chọn.
 */
export function summarizeTransactionsHub(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
  period: PeriodFilter,
  cashbookMode: CashbookMonthMode = "collect",
  // 20/12 (anh lệnh tìm Giao dịch qua mọi kỳ): khi ô tìm có nội dung, màn
  // truyền allPeriods để danh sách đơn bỏ lọc kỳ (tìm toàn bộ dataset như
  // Đơn hàng/phiếu); đếm dòng Sổ quỹ (cashCount) vẫn theo kỳ đang chọn vì
  // Sổ quỹ không có ô tìm. Không truyền → hành vi cũ y hệt.
  options?: { allPeriods?: boolean },
): TransactionsHubSummary {
  // Vị thế hiển thị thành phần phiếu↔đơn (17/12 vòng 3): nợ/đã thu/status
  // từng dòng khớp thẻ đơn, Σ nợ Giao dịch khớp tổng nợ chung — hoàn gắn
  // orderId thu lại qua phiếu/giỏ mới không còn status partial nợ 0.
  const displayStates = buildOrderDisplayPaymentStates(orders, tickets, cash);
  const rows: TransactionsHubOrderRow[] = [
    ...orders.map((o) => {
      const d = displayStates.get(o.id)!;
      return {
        key: `order:${o.id}`,
        ref: o.ref,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        content: o.items.map((it) => it.name).join(", "),
        originYmd: orderOriginYmd(o),
        total: d.totalDue,
        paid: d.paidTotal,
        // Đơn Nhóm 1 phụ kiện/dịch vụ không nợ (15/12) — không hiện nợ
        // ở Giao dịch, khớp computeDebtSummary/buildDebtTaskRows.
        debt: classifyOrderGroup(o) === 1 ? 0 : d.balanceDue,
        status: d.status,
      };
    }),
    ...buildTicketOnlyOrderRows(orders, tickets, cash).map((r) => ({
      key: `ticket:${r.ticketId}`,
      ref: r.ref,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      content: r.itemName,
      originYmd: r.originYmd,
      total: r.total,
      paid: r.paidTotal,
      debt: r.balanceDue,
      status: r.status,
    })),
  ]
    .filter((r) => options?.allPeriods || inPeriodYmd(r.originYmd, period))
    .filter((r) => r.status !== "cancelled" && r.status !== "refunded")
    .sort((a, b) => b.originYmd.localeCompare(a.originYmd) || b.key.localeCompare(a.key));
  return {
    orderCount: rows.length,
    cashCount: computeCashbookSummary(orders, tickets, cash, period, cashbookMode).entries.length,
    total: rows.reduce((s, r) => s + r.total, 0),
    paid: rows.reduce((s, r) => s + r.paid, 0),
    debt: rows.reduce((s, r) => s + r.debt, 0),
    rows,
  };
}

export interface DashboardSummary {
  revenue: number;
  /** v6 (09/12, đợt 3 lọc theo tháng thu thật): doanh thu thực hiện = Σ realizedRevenue
      NET (đơn + phiếu đã trả) — 1 đơn/phiếu chỉ tính 1 lần ở tháng thu thật
      đầu tiên; đơn chưa thu đủ vẫn tính đủ doanh thu; khác `revenue` (tiền
      thu thật trong tháng). */
  realizedRevenue: number;
  /** v6 (09/12, đợt 3 lọc theo tháng thu thật): tiền tiệm thực giữ = tiền
      thực thu trong kỳ (PaymentEvent − RefundEvent trong tháng, kẹp trần
      adjustedTotal) — khác `revenue` ở chỗ hoàn tiền đã trừ. */
  cashCollectedNet: number;
  /** Tổng thu tiền mặt trong kỳ (đợt v2.0: tách Tiền mặt/Chuyển khoản). */
  thuCash: number;
  /** Tổng thu chuyển khoản trong kỳ (đợt v2.0). */
  thuTransfer: number;
  /** Doanh thu thực hiện theo nhóm Sửa chữa/Phụ kiện/Bán máy (đợt v2.0). */
  revenueBreakdown: RevenueBreakdown;
  /** Lợi nhuận thực hiện (30/12 anh chốt, Android=Windows): doanh thu
      thực hiện − giá vốn theo tỷ lệ đã thu thật (journal profit).
      KHÔNG trừ chi vận hành trong nhãn này. */
  grossProfit: number;
  costOfGoods: number;
  /** Chi vận hành trong kỳ — chỉ trừ ở lãi ròng, nhãn riêng. */
  expenses: number;
  /** Lãi ròng sau chi = grossProfit − expenses. Nhãn riêng, không
      bao giờ hiện dưới tên "Lợi nhuận thực hiện". */
  netProfit: number;
  incomeCash: number;
  cashBalance: number;
  debtTotal: number;
  orderCount: number;
  repairCount: number;
  stockValue: number;
  potentialValue: number;
  itemCount: number;
  outOfStockCount: number;
  profitToday: number;
  chart: Array<{ label: string; revenue: number; counter: number; repair: number; accessory: number }>;
  recentTransactions: Array<{
    id: string;
    title: string;
    person: string;
    amount: number;
    dateYmd: string;
    createdAt: number;
    kind: "sale" | "repair";
    statusLabel: string;
  }>;
}

export function isStockCounted(p: Product): boolean {
  return p.status !== "da_ban" && !isTempQtyKind(p.kind) && p.kind !== "dich_vu" && toIntVnd(p.qty) > 0;
}

export function computeDashboardSummary(
  products: readonly Product[],
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
  period: PeriodFilter,
): DashboardSummary {
  // Luật mới anh chốt 12:09 15/12: Dashboard doanh thu/đã thu/lời gán
  // theo tháng GỐC đơn/phiếu (nợ T11 thu đủ 15/12 tính T11, không T12).
  // Sổ quỹ vẫn 2 chế độ Thu thật/Theo đơn riêng; cashBalance toàn thời
  // gian không đổi. Manual thu/chi origin = ngày ghi nên không lệch.
  const cb = computeCashbookSummary(orders, tickets, cash, period, "order");
  // CÔNG NỢ CHƯA THU = tổng nợ còn lại TOÀN THỜI GIAN, không lọc theo kỳ.
  // Luật mới anh chủ chốt 07/12 (báo trên VC12: nợ chỉ hiện theo 1 tháng
  // mặc định, chuyển tháng là mất): thay luật cũ "Còn nợ lọc theo tháng
  // gốc". Dùng lại computeDebtSummary không truyền period (đã dùng sẵn
  // ở customers.tsx + settings.tsx). Doanh thu/lời vẫn lấy theo kỳ từ cb;
  // Sổ quỹ cũng hiện cùng số nợ toàn thời gian này (nhãn "Nợ toàn thời
  // gian", đợt doi-chieu 09/12 — computeDebtSummary không lọc theo kỳ (V7),
  // nên nhãn cũ "Nợ kỳ này" là sai chữ dù số đúng).
  const debtTotalAllTime = computeDebtSummary(orders, tickets, cash).totalDebt;
  const allJournal = buildJournalEntries(orders, tickets, cash);

  // Doanh thu = chỉ tiền thu bán hàng & sửa chữa (không tính thu tay vốn/khác)
  const businessEntries = cb.entries.filter(
    (e) => e.sourceType === "order" || e.sourceType === "ticket" || e.sourceType === "ticket_cost_only",
  );
  const revenue = businessEntries.reduce((s, e) => s + e.thu, 0);
  // v6 (09/12): doanh thu thực hiện theo công thức chuẩn — đơn bán rồi (kể cả
  // chưa thu đủ) vẫn tính đủ adjustedTotal trừ hoàn tiền không trả hàng; đơn
  // hủy/hoàn đủ = 0. Tiền thực giữ theo netCashHeld đã chuẩn hóa.
  // Đợt 3 (09/12, QUYẾT 2): lọc theo THÁNG THU THẬT — realizedRevenue của 1
  // đơn/phiếu chỉ tính 1 lần ở tháng thu thật đầu tiên; cashCollectedNet là
  // tiền thực thu trong tháng đó. Khác revenue cash-based (cũng thu thật
  // nhưng cộng mọi dòng thu trong tháng, kể cả tháng thu thứ 2 trở đi).
  // orderCount/repairCount đếm đúng tập đóng góp realizedRevenue trong kỳ
  // (xem computeRealizedRevenueTotals), để dòng sub KPI khớp tập này.
  const realizedTotals = computeRealizedRevenueTotals(orders, tickets, cash, period);
  const orderCount = realizedTotals.orderCount;
  const repairCount = realizedTotals.repairCount;

  const today = todayYmd();
  const profitToday = allJournal
    .filter((e) => e.collectYmd === today && e.profit !== null)
    .reduce((s, e) => s + (e.profit ?? 0), 0);

  const stockValue = products
    .filter(isStockCounted)
    .reduce((s, p) => s + productUnitCost(p) * toIntVnd(p.qty), 0);
  const potentialValue = products
    .filter(isStockCounted)
    .reduce((s, p) => s + toIntVnd(p.price) * toIntVnd(p.qty), 0);
  // Mã quản tồn = đúng tập tính tiền (isStockTracked: trừ cường lực + SIM +
  // dịch vụ — các món bán theo lượt, không quản tồn theo số lượng). Code cũ
  // chỉ trừ cường lực nên đếm thừa SIM (live 35 thay vì 33) trong khi Vốn
  // nằm trong kho / Giá trị bán dự kiến trên cùng panel đã trừ cả SIM.
  const itemCount = products.filter((p) => isStockTracked(p.kind)).length;
  const outOfStockCount = products.filter(
    (p) => p.status !== "da_ban" && isStockTracked(p.kind) && toIntVnd(p.qty) <= 0,
  ).length;

  // Biểu đồ doanh thu theo tháng (cả năm) hoặc theo ngày (1 tháng).
  // Vòng 3 (A3 checker): tách nguồn THẬT từng cột cho legend Windows
  // Bán tại quầy / Sửa chữa / Phụ kiện — không chia màu theo tỉ lệ hình.
  // Phiếu (ticket/ticket_cost_only) = Sửa chữa; đơn chia theo dòng hàng:
  // dòng gắn phiếu = Sửa chữa, phụ kiện/cường lực/SIM/dịch vụ = Phụ
  // kiện, còn lại (máy/linh kiện/pin) = Bán tại quầy; tiền thu của đơn
  // phân bổ theo tỉ lệ giá trị dòng, phần dư làm tròn dồn vào nhóm lớn
  // nhất để counter+repair+accessory === revenue từng cột.
  const orderByIdForChart = new Map(orders.map((o) => [o.id, o]));
  const entrySegments = (e: (typeof businessEntries)[number]) => {
    if (e.sourceType === "ticket" || e.sourceType === "ticket_cost_only") {
      return { counter: 0, repair: e.thu, accessory: 0 };
    }
    const order = orderByIdForChart.get(e.sourceId);
    const items = order?.items ?? [];
    let counter = 0, repair = 0, accessory = 0;
    for (const it of items) {
      const amt = toIntVnd(it.price) * Math.max(1, toIntVnd(it.qty) || 1);
      if ((it as { ticketId?: string | null }).ticketId) repair += amt;
      else if (["phu_kien", "cuong_luc", "sim", "dich_vu"].includes(String(it.kind))) accessory += amt;
      else counter += amt;
    }
    const total = counter + repair + accessory;
    if (total <= 0) return { counter: e.thu, repair: 0, accessory: 0 };
    const seg = {
      counter: Math.round((e.thu * counter) / total),
      repair: Math.round((e.thu * repair) / total),
      accessory: Math.round((e.thu * accessory) / total),
    };
    const diff = e.thu - (seg.counter + seg.repair + seg.accessory);
    if (diff !== 0) {
      const largest = (Object.keys(seg) as Array<keyof typeof seg>).reduce((a, k) => (seg[k] > seg[a] ? k : a), "counter" as keyof typeof seg);
      seg[largest] += diff;
    }
    return seg;
  };
  const chartBucket = (label: string, entries: typeof businessEntries) => {
    const seg = { counter: 0, repair: 0, accessory: 0 };
    for (const e of entries) {
      const x = entrySegments(e);
      seg.counter += x.counter; seg.repair += x.repair; seg.accessory += x.accessory;
    }
    return { label, revenue: seg.counter + seg.repair + seg.accessory, ...seg };
  };
  const chart: DashboardSummary["chart"] = [];
  if (period.month === "all") {
    for (let m = 1; m <= 12; m++) {
      const key = `${period.year}-${String(m).padStart(2, "0")}`;
      chart.push(chartBucket(`T${m}`, businessEntries.filter((e) => e.originYmd.slice(0, 7) === key)));
    }
  } else if (period.mode === "week" && isYmd(period.weekStart) && isYmd(period.weekEnd)) {
    // Đợt v2.0 (lọc Tháng/Tuần): tuần → 7 cột ngày Thứ 2–CN, nhãn T2..CN.
    const weekLabels = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
    const startMs = Date.parse(`${period.weekStart}T00:00:00Z`);
    for (let i = 0; i < 7; i++) {
      const key = new Date(startMs + i * DAY_MS).toISOString().slice(0, 10);
      chart.push(chartBucket(weekLabels[i], businessEntries.filter((e) => e.originYmd === key)));
    }
  } else {
    const daysInMonth = new Date(Date.UTC(period.year, period.month, 0)).getUTCDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${period.year}-${String(period.month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      chart.push(chartBucket(String(d), businessEntries.filter((e) => e.originYmd === key)));
    }
  }

  // Giao dịch gần đây (loại đơn cancelled; đơn refunded hiện 0đ sau hoàn)
  const linkMap = buildTicketOrderLinks(orders, tickets);
  const recentTransactions = [
    ...orders
      .filter((o) => o.status !== "cancelled")
      .map((o) => {
        const sum = summarizeOrderPayment(o, cash, { orders, tickets });
        // L4 (09/12): dùng thẳng sum.paidTotal — summarizeOrderPayment đã
        // trả normalizedNetCashHeld (đã trừ hoàn rồi); trừ refundAmount thêm
        // 1 lần nữa là trừ 2 lần (đơn refunded thu 4,5tr hoàn 2tr hiện 500k).
        const amount = sum.paidTotal;
        return {
          id: `o:${o.id}`,
          title: `Đơn ${o.ref}`,
          person: o.customerName || "Khách lẻ",
          amount,
          dateYmd: orderOriginYmd(o),
          createdAt: o.createdAt || 0,
          kind: "sale" as const,
          // C4 (rà tổng 21:03 09/12, làm lại): nhãn trạng thái ở Dashboard
          // "Giao dịch gần đây" phải đọc cùng luật hiển thị 20:04 như badge
          // màn Đơn hàng — đơn hoàn đủ thu đủ hiện "Đã thanh toán" ở cả 2 màn,
          // không lệch "Đã hoàn đủ" (stored) ở Dashboard. (Trước đây đọc
          // ORDER_STATUS_LABELS[o.status] = stored.)
          statusLabel: ORDER_STATUS_LABELS[orderDisplayStatus(o, cash, { orders, tickets })],
        };
      }),
    ...tickets
      .filter((t) => t.status === "da_tra" && !linkMap.has(t.id))
      .map((t) => {
        const sum = summarizeTicketPayment(t, orders, cash, linkMap);
        return {
          id: `t:${t.id}`,
          title: `Phiếu ${t.model}`,
          person: t.customerName || "Khách lẻ",
          amount: sum.paidTotal,
          dateYmd: ticketOriginYmd(t),
          createdAt: t.createdAt || 0,
          kind: "repair" as const,
          statusLabel: ticketDisplayStatus(t),
        };
      }),
  ]
    .sort((a, b) => b.dateYmd.localeCompare(a.dateYmd) || b.createdAt - a.createdAt)
    .slice(0, 8);

  return {
    revenue,
    realizedRevenue: realizedTotals.realizedRevenue,
    cashCollectedNet: realizedTotals.cashCollectedNet,
    thuCash: cb.thuCash,
    thuTransfer: cb.thuTransfer,
    revenueBreakdown: computeRevenueBreakdown(orders, tickets, cash, period),
    grossProfit: cb.profitGross,
    costOfGoods: cb.vonBan,
    expenses: cb.expenses,
    netProfit: cb.profitNet,
    incomeCash: cb.thu,
    cashBalance: cb.allTimeBalance,
    debtTotal: debtTotalAllTime,
    orderCount,
    repairCount,
    stockValue,
    potentialValue,
    itemCount,
    outOfStockCount,
    profitToday,
    chart,
    recentTransactions,
  };
}

// ============================================================================
// 9b. CÔNG THỨC VẬN HÀNH — computeOperatingFlowSummary (10/12, đợt
// cong-thuc-van-hanh-1012). Prompt nói hàm này "đã có" — KIỂM CHỨNG 10/12:
// KHÔNG CÓ trong code (grep toàn cây = 0). Thêm mới TỐI THIỂU tại đây, CHỈ
// ĐỌC computeDashboardSummary() + computeCashbookSummary() + các hàm per-order
// /per-ticket/journal đã có. Không tạo sổ tiền mới, không sửa mutation cũ,
// không tính lại tiền: mọi số đều cộng lại từ journal / state đã có.
// - Giá vốn per-row: cộng từ journal theo sourceId (vốn chia tỷ lệ theo
//   tiền đã thu thật từ 17/12 — allocateCostAcrossPayments).
// - Phiếu link đơn sống: journal không sinh dòng thu/vốn trùng cho phiếu nên
//   realizedCost/realizedProfit của phiếu = 0 (tiền/vốn đếm 1 lần ở đơn).
// - Đơn hủy/hoàn: journal để cost/profit = null nên realized = 0 (loại khỏi
//   doanh thu/lợi nhuận thực hiện, nhưng PaymentEvent gốc vẫn còn để audit).
// ============================================================================

/**
 * Số ngày quá hạn của 1 ngày hẹn (YYYY-MM-DD) so với hôm nay. Thuần hiển thị:
 * chưa hẹn / chưa tới hạn / sai định dạng → 0. Không sinh tiền, không giảm nợ.
 */
export function daysOverdue(dueDate: string | null | undefined, today: string = todayYmd()): number {
  if (!isYmd(dueDate) || !isYmd(today)) return 0;
  const dueMs = Date.UTC(Number(dueDate.slice(0, 4)), Number(dueDate.slice(5, 7)) - 1, Number(dueDate.slice(8, 10)));
  const todayMs = Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)));
  return Math.max(0, Math.floor((todayMs - dueMs) / 86_400_000));
}

/**
 * Ngưỡng "sắp hết hàng" — ĐỊNH NGHĨA MỚI đợt 10/12 (chưa từng có trong code,
 * chưa từng được chốt): món quản tồn còn 1–5 cái. Anh chốt lại ngưỡng nếu khác.
 */
export const LOW_STOCK_THRESHOLD = 5;

/** Số mã quản tồn còn hàng nhưng sắp hết (0 < qty ≤ LOW_STOCK_THRESHOLD). */
export function lowStockCount(products: readonly Product[], threshold: number = LOW_STOCK_THRESHOLD): number {
  const limit = Math.max(0, toIntVnd(threshold));
  return products.filter(
    (p) => p.status !== "da_ban" && isStockTracked(p.kind) && toIntVnd(p.qty) > 0 && toIntVnd(p.qty) <= limit,
  ).length;
}

export interface LowStockItem {
  id: string;
  name: string;
  qty: number;
  kind: string;
}

/** Danh sách món quản tồn sắp hết (đợt v2.0, thẻ "Món sắp hết"): tên + số lượng còn, xếp theo qty tăng dần. */
export function lowStockItems(products: readonly Product[], threshold: number = LOW_STOCK_THRESHOLD): LowStockItem[] {
  const limit = Math.max(0, toIntVnd(threshold));
  return products
    .filter(
      (p) => p.status !== "da_ban" && isStockTracked(p.kind) && toIntVnd(p.qty) > 0 && toIntVnd(p.qty) <= limit,
    )
    .map((p) => ({ id: p.id, name: p.name, qty: toIntVnd(p.qty), kind: p.kind }))
    .sort((a, b) => a.qty - b.qty || a.name.localeCompare(b.name));
}

export interface OperatingFlowOrderRow {
  id: string;
  ref: string;
  /** Tổng phải thu sau trả hàng (adjustedTotal). */
  totalDue: number;
  /** Tổng thu gộp (Σ PaymentEvent). */
  paidGross: number;
  /** "Đã thu" hiển thị — cùng số thẻ đơn đang hiện (cardPaidAmount). */
  paidTotal: number;
  /** Tiền tiệm thực giữ (normalizedNetCashHeld). */
  paidNet: number;
  balanceDue: number;
  paidPercent: number;
  debtPercent: number;
  status: OrderStatus;
  lifecycleTag: OrderStatus | null;
  dueDate: string | null;
  daysOverdue: number;
  refundedAmount: number;
  overpaymentAmount: number;
  /** Giá vốn thực hiện (Σ journal cost theo đơn; 0 khi hủy/hoàn đủ). */
  realizedCost: number;
  /** Lợi nhuận thực hiện (Σ journal profit theo đơn; 0 khi hủy/hoàn đủ). */
  realizedProfit: number;
  realizedRevenue: number;
}

export interface OperatingFlowTicketRow {
  id: string;
  totalDue: number;
  paidTotal: number;
  balanceDue: number;
  paidPercent: number;
  debtPercent: number;
  statusLabel: string;
  dueDate: string | null;
  daysOverdue: number;
  /** Giá vốn / lợi nhuận thực hiện theo phiếu (0 khi phiếu link đơn sống — đếm ở đơn). */
  realizedCost: number;
  realizedProfit: number;
}

export interface OperatingFlowSummary {
  dashboard: DashboardSummary;
  cashbook: CashbookSummary;
  orders: OperatingFlowOrderRow[];
  tickets: OperatingFlowTicketRow[];
  totals: {
    /** Công nợ chưa thu TOÀN THỜI GIAN (không lọc kỳ). */
    debtTotal: number;
    /** Tiền hoàn trong kỳ (Σ chi hoàn journal, mode tháng thu thật). */
    refundedTotal: number;
    stockValue: number;
    potentialValue: number;
    outOfStockCount: number;
    lowStockCount: number;
    /** Sổ quỹ đối chiếu khớp tuyệt đối. */
    reconciled: boolean;
  };
}

export function computeOperatingFlowSummary(
  products: readonly Product[],
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
  period: PeriodFilter,
): OperatingFlowSummary {
  const dashboard = computeDashboardSummary(products, orders, tickets, cash, period);
  const cashbook = computeCashbookSummary(orders, tickets, cash, period, "collect");
  const journal = buildJournalEntries(orders, tickets, cash);

  // Giá vốn / lợi nhuận thực hiện theo từng nguồn — chỉ CỘNG LẠI từ journal
  // (dòng có profit !== null); đơn hủy/hoàn profit null → 0, hoàn một phần
  // của đơn/phiếu sống profit âm nên realizedProfit giảm tương ứng (15/12).
  const realizedBySource = new Map<string, { cost: number; profit: number }>();
  for (const e of journal) {
    if (e.profit === null) continue;
    const cur = realizedBySource.get(e.sourceId) ?? { cost: 0, profit: 0 };
    cur.cost += e.cost ?? 0;
    cur.profit += e.profit;
    realizedBySource.set(e.sourceId, cur);
  }
  const realizedOf = (sourceId: string) => realizedBySource.get(sourceId) ?? { cost: 0, profit: 0 };

  // Vị thế hiển thị thành phần (17/12 vòng 3): dòng đơn nợ/đã thu/%/status
  // khớp thẻ đơn + totals.debtTotal; lãi/vốn thực hiện của thành phần nằm
  // ở đơn đại diện (cộng journal mọi nguồn thành phần), đơn còn lại + phiếu
  // thành phần = 0 để Σ dòng khớp lãi journal, không đếm đôi.
  const displayStates = buildOrderDisplayPaymentStates(orders, tickets, cash);
  const componentTicketIds = new Set(
    linkedTicketComponents(orders, tickets, cash).flatMap((c) => [...c.ticketIds]),
  );
  const orderRows: OperatingFlowOrderRow[] = orders.map((o) => {
    const st = computeOrderPaymentState(o, cash);
    const d = displayStates.get(o.id)!;
    const realized = d.isComponentRepresentative
      ? d.profitSourceIds.reduce(
          (acc, id) => {
            const r = realizedOf(id);
            return { cost: acc.cost + r.cost, profit: acc.profit + r.profit };
          },
          { cost: 0, profit: 0 },
        )
      : d.inComponent
        ? { cost: 0, profit: 0 }
        : realizedOf(o.id);
    return {
      id: o.id,
      ref: o.ref,
      totalDue: d.totalDue,
      paidGross: st.grossPaidAmount,
      paidTotal: d.paidTotal,
      paidNet: d.paidNet,
      balanceDue: d.balanceDue,
      paidPercent: d.paidPercent,
      debtPercent: d.debtPercent,
      status: d.status,
      lifecycleTag: orderLifecycleTag(o, cash),
      dueDate: o.dueDate ?? null,
      daysOverdue: daysOverdue(o.dueDate),
      refundedAmount: d.refundAmount,
      overpaymentAmount: st.overpaymentAmount,
      realizedCost: realized.cost,
      realizedProfit: realized.profit,
      realizedRevenue: d.realizedRevenue,
    };
  });

  const ticketRows: OperatingFlowTicketRow[] = tickets.map((t) => {
    const sum = summarizeTicketPayment(t, orders, cash);
    const realized = componentTicketIds.has(t.id) ? { cost: 0, profit: 0 } : realizedOf(t.id);
    const { paidPercent, debtPercent } = paidDebtPercent({
      isVoided: t.status === "cancelled",
      paidAmount: sum.paidTotal,
      total: sum.totalDue,
    });
    return {
      id: t.id,
      totalDue: sum.totalDue,
      paidTotal: sum.paidTotal,
      balanceDue: sum.balanceDue,
      paidPercent,
      debtPercent,
      statusLabel: ticketDisplayStatus(t),
      dueDate: t.dueDate ?? null,
      daysOverdue: daysOverdue(t.dueDate),
      realizedCost: realized.cost,
      realizedProfit: realized.profit,
    };
  });

  const refundedTotal = journal
    .filter(
      (e) =>
        e.kind === "chi" &&
        (e.sourceType === "order_refund" || e.sourceType === "ticket_refund") &&
        inPeriodYmd(e.originYmd, period),
    )
    .reduce((s, e) => s + e.chi, 0);

  return {
    dashboard,
    cashbook,
    orders: orderRows,
    tickets: ticketRows,
    totals: {
      debtTotal: computeDebtSummary(orders, tickets, cash).totalDebt,
      refundedTotal,
      stockValue: dashboard.stockValue,
      potentialValue: dashboard.potentialValue,
      outOfStockCount: dashboard.outOfStockCount,
      lowStockCount: lowStockCount(products),
      reconciled: cashbook.reconciled,
    },
  };
}

// ============================================================================
// 10. GOM NHÓM KHÁCH HÀNG (THEO SĐT CHUẨN HÓA, KHỚP CÔNG NỢ & TIỀN ĐÃ TRẢ)
// ============================================================================

export interface CustomerHistoryLine {
  id: string;
  date: string;
  label: string;
  amount: number;
  kind: "order" | "ticket" | "prepay";
}

export interface CustomerGroup {
  key: string;
  name: string;
  phone: string;
  totalPaid: number;
  debt: number;
  purchaseCount: number;
  note: string;
  firstDate: string;
  lastDate: string;
  lines: CustomerHistoryLine[];
}

export function customerKeyOf(phone: unknown, name: unknown): string {
  const p = normalizePhone(phone);
  if (p) return `phone:${p}`;
  const n = String(name ?? "").trim().toLowerCase();
  if (!n || n === "khách lẻ") return "KHACH_LE";
  return `name:${n}`;
}

export function groupCustomers(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): CustomerGroup[] {
  const map = new Map<string, CustomerGroup & { _latestNameDate: string; _latestNoteDate: string }>();
  const linkMap = buildTicketOrderLinks(orders, tickets);
  const customerComponents = linkedTicketComponents(orders, tickets, cash);
  const customerCompOrderIds = new Set(customerComponents.flatMap((c) => [...c.orderIds]));

  const ensure = (key: string) => {
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        name: "Khách lẻ",
        phone: key.startsWith("phone:") ? key.slice(6) : "",
        totalPaid: 0,
        debt: 0,
        purchaseCount: 0,
        note: "",
        firstDate: "",
        lastDate: "",
        lines: [],
        _latestNameDate: "",
        _latestNoteDate: "",
      };
      map.set(key, g);
    }
    return g;
  };

  const touch = (g: ReturnType<typeof ensure>, name: string, date: string, note: string) => {
    const cleanName = String(name || "").trim();
    if (cleanName && cleanName !== "Khách lẻ" && date >= g._latestNameDate) {
      g.name = cleanName;
      g._latestNameDate = date;
    }
    const cleanNote = String(note || "").trim();
    if (cleanNote && (!g._latestNoteDate || date >= g._latestNoteDate)) {
      g.note = cleanNote;
      g._latestNoteDate = date;
    }
    if (date) {
      if (!g.firstDate || date < g.firstDate) g.firstDate = date;
      if (!g.lastDate || date > g.lastDate) g.lastDate = date;
    }
  };

  for (const o of orders) {
    const key = customerKeyOf(o.customerPhone, o.customerName);
    const date = orderOriginYmd(o);
    const g = ensure(key);
    touch(g, o.customerName, date, o.note);
    if (isOrderVoided(o) || toIntVnd(o.total) <= 0) continue;

    const sum = summarizeOrderPayment(o, cash);
    if (sum.paidTotal > 0) {
      g.lines.push({
        id: o.id,
        date,
        label: (o.items ?? []).map((i) => i.name).join(", ") || `Đơn ${o.ref}`,
        amount: sum.paidTotal,
        kind: "order",
      });
      g.totalPaid += sum.paidTotal;
    }
    // 15/12 (viec-can-lam-no-gia): đơn Nhóm 1 phụ kiện/dịch vụ không nợ —
    // cùng guard với computeDebtSummary/buildDebtTaskRows, Σ Khách nợ
    // phải khớp tổng nợ Dashboard/Sổ quỹ/Việc cần làm. Đơn trong thành
    // phần phiếu↔đơn tính nợ cả thành phần ở dưới (17/12 vòng 2).
    if (sum.balanceDue > 0 && classifyOrderGroup(o) === 2 && !customerCompOrderIds.has(o.id)) {
      g.debt += sum.balanceDue;
    }
  }
  for (const comp of customerComponents) {
    if (comp.debt <= 0) continue;
    const rep = comp.orders[0];
    const g = ensure(customerKeyOf(rep.customerPhone, rep.customerName));
    g.debt += comp.debt;
  }

  for (const t of tickets) {
    const key = customerKeyOf(t.customerPhone, t.customerName);
    const date = ticketOriginYmd(t);
    const g = ensure(key);
    touch(g, t.customerName, date, t.note);
    if (toIntVnd(t.price) <= 0) continue;

    // F4 (đợt doi-chieu 09/12): phiếu HỦY không tính vào tổng mua/nợ/lần
    // mua — như đơn hủy/hoàn ở vòng đơn trên (isOrderVoided → continue).
    // Trước đây vòng phiếu đếm GROSS tiền đã thu của phiếu hủy (vd phiếu
    // hoàn đủ 1.500.000đ vẫn +1.500.000đ vào tổng mua), lệch với đơn hủy/
    // hoàn (0đ) và với Dashboard/Sổ quỹ (chỉ tính tiền thực giữ, net 0đ).
    if (t.status === "cancelled") continue;

    if (linkMap.has(t.id)) {
      // Đã cộng phần đơn ở vòng trên → chỉ cộng thêm các lần trả trước của phiếu (nếu có)
      const prepays = cash.filter((c) => c.ticketId === t.id && c.ticketPaymentId && c.kind === "thu");
      for (const c of prepays) {
        const amt = toIntVnd(c.amount);
        if (amt > 0) {
          g.lines.push({
            id: c.id,
            date: isYmd(c.date) ? c.date : date,
            label: `Trả trước · Sửa ${t.model}`,
            amount: amt,
            kind: "prepay",
          });
          g.totalPaid += amt;
        }
      }
      continue;
    }

    const sum = summarizeTicketPayment(t, orders, cash, linkMap);
    if (sum.paidTotal > 0) {
      g.lines.push({
        id: t.id,
        date,
        label: `Sửa chữa · ${t.model}`,
        amount: sum.paidTotal,
        kind: "ticket",
      });
      g.totalPaid += sum.paidTotal;
    }
    // 11/12 (no-don-chua-tra-may, vòng 2): nợ phiếu ở Khách hàng cũng chỉ
    // tính khi phiếu đã trả máy — cùng guard với computeDebtSummary.
    // Phiếu sua_xong chờ trả máy & kết sổ chưa xác nhận nợ (chưa qua giỏ /
    // trả máy thu tiền), không cộng balanceDue vào nợ khách.
    if (t.status === "da_tra" && sum.balanceDue > 0) {
      g.debt += sum.balanceDue;
    }
  }

  return [...map.values()]
    .map(({ _latestNameDate: _, _latestNoteDate: __, ...g }) => ({
      ...g,
      purchaseCount: g.lines.length,
      lines: [...g.lines].sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount),
    }))
    .sort((a, b) => b.totalPaid - a.totalPaid || b.debt - a.debt || a.name.localeCompare(b.name, "vi"));
}

// ============================================================================
// 11. KIỂM TRA KHÔI PHỤC ĐƠN ĐÃ HOÀN TIỀN (UNREFUND — ATOMIC SPEC §5)
// ============================================================================

export type UnrefundCheckResult =
  | { ok: true; restoreStatus: "paid" | "partial"; refundCashId: string | null; stockDeductions: Array<{ productId: string; name: string; qty: number; isPhone: boolean }> }
  | { ok: false; statusCode: number; code: string; message: string };

/**
 * Kiểm tra đầy đủ điều kiện khôi phục đơn đã hoàn tiền TRƯỚC khi thay đổi bất kỳ dữ liệu nào (atomic):
 * 1. Đúng rev (nếu có)
 * 2. Trạng thái hiện tại PHẢI là `refunded`
 * 3. Không khôi phục tự động đơn có phiếu sửa (vì lúc hoàn đã đổi phiếu sang paymentModel='debt' & gỡ cashId)
 * 4. Kiểm tra đủ tồn kho cho TẤT CẢ các dòng hàng quản lý tồn trước khi trừ
 * 5. Tìm chính xác 1 dòng chi hoàn của chính lần hoàn tiền này
 */
export function validateOrderUnrefund(
  order: Order,
  products: readonly Product[],
  cash: readonly CashEntry[],
  expectedRev?: number,
): UnrefundCheckResult {
  if (expectedRev !== undefined && expectedRev !== null && Number(expectedRev) !== order.rev) {
    return {
      ok: false,
      statusCode: 409,
      code: "REV_CONFLICT",
      message: "Đơn đã được cập nhật ở máy khác, vui lòng tải lại trước khi khôi phục.",
    };
  }
  if (order.status !== "refunded") {
    return {
      ok: false,
      statusCode: 409,
      code: "NOT_REFUNDED",
      message:
        order.status === "cancelled"
          ? "Đơn đang ở trạng thái Đã hủy (chưa hoàn tiền), không dùng thao tác khôi phục đơn hoàn."
          : "Đơn đang còn hiệu lực, không cần khôi phục.",
    };
  }

  // §5.6: Đơn có phiếu sửa → từ chối sạch 409 (không khôi phục nửa vời)
  const hasTicketItems =
    Boolean(order.linkedTicketId) || (order.items ?? []).some((it) => Boolean(it.ticketId));
  if (hasTicketItems) {
    return {
      ok: false,
      statusCode: 409,
      code: "TICKET_ORDER_UNRESTORABLE",
      message:
        "Đơn có phiếu sửa đã bị thay đổi trạng thái công nợ lúc hoàn tiền, không thể khôi phục tự động.",
    };
  }

  // §5.5: Kiểm đủ tồn kho cho MỌI dòng trước khi trừ (atomic)
  const productById = new Map(products.map((p) => [p.id, p]));
  const neededByProduct = new Map<string, { name: string; qty: number; isPhone: boolean }>();

  for (const item of order.items ?? []) {
    if (!item.productId) continue;
    if (!isStockTracked(item.kind)) continue;
    const prev = neededByProduct.get(item.productId);
    const qty = Math.max(1, toIntVnd(item.qty, 1));
    neededByProduct.set(item.productId, {
      name: item.name,
      qty: (prev?.qty ?? 0) + qty,
      isPhone: isPhoneKind(item.kind),
    });
  }

  const stockDeductions: Array<{ productId: string; name: string; qty: number; isPhone: boolean }> = [];
  for (const [productId, need] of neededByProduct) {
    const prod = productById.get(productId);
    if (!prod) {
      return {
        ok: false,
        statusCode: 409,
        code: "INSUFFICIENT_STOCK",
        message: `Không thể khôi phục: sản phẩm "${need.name}" không còn trong kho.`,
      };
    }
    if (need.isPhone) {
      if (prod.status !== "trong_kho" || toIntVnd(prod.qty) < need.qty) {
        return {
          ok: false,
          statusCode: 409,
          code: "INSUFFICIENT_STOCK",
          message: `Không thể khôi phục: máy "${need.name}" đã bán lại hoặc không còn trong kho.`,
        };
      }
    } else if (prod.status === "da_ban" || toIntVnd(prod.qty) < need.qty) {
      return {
        ok: false,
        statusCode: 409,
        code: "INSUFFICIENT_STOCK",
        message: `Không đủ tồn kho để khôi phục "${need.name}" (cần ${need.qty}, hiện còn ${Math.max(0, toIntVnd(prod.qty))}).`,
      };
    }
    stockDeductions.push({ productId, ...need });
  }

  // §5.4: Tìm đúng 1 dòng chi hoàn của chính lần hoàn tiền này.
  // V1 (09/12): khi đơn đã có refundEvents thì BỎ HẲN nhánh này —
  // unrefundOrder gỡ TẤT CẢ dòng chi hoàn của đơn (thiết kế sẵn có), nên
  // không cần xác định đúng 1 dòng; giữ nhánh chỉ cho đơn legacy không có
  // refundEvents (hoàn 2 lần trên đơn legacy vẫn 409 AMBIGUOUS như cũ).
  let refundCashId: string | null = null;
  if ((order.refundEvents ?? []).length === 0) {
    if (
      order.refundCashId &&
      cash.some((c) => c.id === order.refundCashId && c.orderId === order.id && c.kind === "chi")
    ) {
      refundCashId = order.refundCashId;
    } else {
      const candidates = cash.filter((c) => c.orderId === order.id && c.kind === "chi");
      if (candidates.length === 1) {
        refundCashId = candidates[0].id;
      } else if (candidates.length > 1) {
        const exactMatches = candidates.filter(
          (c) =>
            (order.refundAmount === undefined || toIntVnd(c.amount) === toIntVnd(order.refundAmount)) &&
            (!order.refundDate || c.date === order.refundDate),
        );
        if (exactMatches.length === 1) {
          refundCashId = exactMatches[0].id;
        } else {
          return {
            ok: false,
            statusCode: 409,
            code: "AMBIGUOUS_REFUND_CASH",
            message: "Có nhiều dòng chi hoàn trùng khớp trên đơn này, không thể xác định chính xác 1 dòng để gỡ.",
          };
        }
      }
    }
    if (toIntVnd(order.refundAmount) > 0 && !refundCashId) {
      return {
        ok: false,
        statusCode: 409,
        code: "MISSING_REFUND_CASH",
        message: "Không tìm thấy dòng chi hoàn tương ứng của đơn trong sổ quỹ để hoàn tác an toàn.",
      };
    }
  }

  const restoreStatus: "paid" | "partial" =
    order.statusBeforeCancel === "partial" ? "partial" : "paid";

  return {
    ok: true,
    restoreStatus,
    refundCashId,
    stockDeductions,
  };
}

// ============================================================================
// 12. DANH SÁCH NĂM LỌC (TỪ 2026 TRỞ ĐI — LUẬT 04/12)
// ============================================================================

export function availableFilterYears(orders: readonly Order[], cash: readonly CashEntry[]): number[] {
  const currentYear = Number(todayYmd().slice(0, 4));
  const years = new Set<number>([Math.max(MIN_FILTER_YEAR, currentYear)]);
  for (const o of orders) {
    const y = Number(orderOriginYmd(o).slice(0, 4));
    if (y >= MIN_FILTER_YEAR) years.add(y);
  }
  for (const c of cash) {
    if (isYmd(c.date)) {
      const y = Number(c.date.slice(0, 4));
      if (y >= MIN_FILTER_YEAR) years.add(y);
    }
  }
  return [...years].sort((a, b) => b - a);
}
