/**
 * shared/backup-codec.ts
 * -----------------------------------------------------------------------------
 * Sao lưu & Khôi phục tương thích 100% chuẩn HQ-BACKUP v1 / HQ-ENC v1 (.hqbak)
 * - Hỗ trợ giải mã & kiểm tra toàn vẹn cấu trúc HQ-BACKUP v1 (và nhận diện file unified cũ).
 * - Hỗ trợ **Đối chiếu & Xem trước (Reconciliation Preview)** trước khi khôi phục:
 *   phân loại chính xác từng bảng: Thêm mới / Đã tồn tại giống nhau / Khác nội dung (xung đột).
 * - Chế độ mặc định **Gộp an toàn — KHÔNG ĐÈ DỮ LIỆU (`merge_safe`)**:
 *   tuyệt đối giữ nguyên toàn bộ bản ghi đang có trong máy, CHỈ bổ sung bản ghi chưa có ID!
 * - Chế độ **Thay toàn bộ (`replace`)** có chốt chặn bảo vệ (`restoreBlocked`) nếu tệp nhập
 *   có ít hơn một nửa số đơn hiện tại (khi cửa hàng có ≥ 10 đơn).
 */

import { z } from "zod";
import {
  computeCashbookSummary,
  computeDashboardSummary,
  ensureOrderPaymentEventsForDataset,
  isConfiguredStoreBank,
  isYmd,
  mergeOrderPaymentEvents,
  normalizeCuongLucType,
  normalizeLegacyFullyRefundedOrders,
  normalizeOrderPaymentStatusForDataset,
  normalizeTicketMachine,
  toIntVnd,
  todayYmd,
  type BotCartDraft,
  type BotTicketDraft,
  type CashEntry,
  type Order,
  type PaymentEvent,
  type Product,
  type ProductImageData,
  type RefundEvent,
  type RepairTicket,
  type StoreBankInfo,
  type StoreDataset,
} from "./money-engine";

export const HQ_BACKUP_FORMAT = "HQ-BACKUP" as const;
export const HQ_ENC_FORMAT = "HQ-ENC" as const;
export const HQ_ENC_ITERATIONS = 600_000;
export const RESTORE_GUARD_MIN_ORDERS = 10;

export const hqEncEnvelopeSchema = z.object({
  format: z.literal(HQ_ENC_FORMAT),
  version: z.literal(1),
  kdf: z.literal("PBKDF2-SHA256"),
  iter: z.number().int().positive(),
  salt: z.string().min(8),
  iv: z.string().min(8),
  data: z.string().min(8),
});

export type HqEncEnvelope = z.infer<typeof hqEncEnvelopeSchema>;

const looseRecord = z.record(z.string(), z.unknown());

export const hqBackupPayloadSchema = z.object({
  format: z.literal(HQ_BACKUP_FORMAT),
  version: z.literal(1),
  exportedAt: z.string().min(1),
  storeId: z.string().optional(),
  scope: z.string().optional(),
  data: z.object({
    products: z.array(looseRecord),
    orders: z.array(looseRecord),
    tickets: z.array(looseRecord),
    cash: z.array(looseRecord),
    tomb: z.record(z.string(), z.union([z.number(), z.string()])).optional().default({}),
    // 14/12 (STK mất khi chuyển máy chủ): backup mới mang theo bank đã
    // cấu hình thật để khôi phục không mất STK lần nữa. Optional nên
    // backup cũ (không có bank) vẫn đọc được; app cũ đọc backup mới thì
    // zod bỏ qua key lạ, không vỡ định dạng HQ-BACKUP v1.
    bank: z
      .object({ bin: z.string(), account: z.string(), name: z.string() })
      .optional(),
    // 30/12: backup mới mang nháp Bot (giỏ + phiếu khách chờ) để Thay
    // toàn bộ/server trống không mất yêu cầu khách. Optional nên backup
    // cũ thiếu trường vẫn đọc được — normalize trả undefined để khôi
    // phục GIỮ nháp hiện tại, phân biệt với mảng rỗng (file mới, không
    // có nháp nào). Ảnh SKU nằm trong từng product (image) như cũ.
    botDrafts: z.array(looseRecord).optional(),
    botTicketDrafts: z.array(looseRecord).optional(),
  }),
});

export type HqBackupPayload = z.infer<typeof hqBackupPayloadSchema>;

// ============================================================================
// ADAPTER CHUẨN HÓA DỮ LIỆU THÔ HQ-BACKUP → MÔ HÌNH TIỆM MÁY MỚI
// ============================================================================

function str(v: unknown, fallback = ""): string {
  return v === undefined || v === null ? fallback : String(v);
}

/** Ảnh SKU trong file sao lưu (30/12): thiếu trường `image` (file cũ)
 *  -> undefined (khôi phục giữ ảnh hiện tại); `image: null` tường minh
 *  -> null (đã xóa ảnh); object hợp lệ -> giữ nguyên. Object hỏng ->
 *  undefined để không crash khôi phục và không xóa ảnh hiện tại oan. */
export function adaptRawProductImage(raw: Record<string, unknown>): ProductImageData | null | undefined {
  if (!("image" in raw)) return undefined;
  if (raw.image === null) return null;
  const img = raw.image as Record<string, unknown> | null;
  if (!img || typeof img !== "object") return undefined;
  const mimeType = str(img.mimeType);
  if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") return undefined;
  const dataBase64 = typeof img.dataBase64 === "string" ? img.dataBase64 : "";
  if (!dataBase64 || dataBase64.length > 2_100_000) return undefined;
  return {
    mimeType,
    width: Math.max(0, toIntVnd(img.width)),
    height: Math.max(0, toIntVnd(img.height)),
    byteSize: Math.max(0, toIntVnd(img.byteSize)),
    dataBase64,
    updatedAt: toIntVnd(img.updatedAt),
    ...(str(img.updatedBy) ? { updatedBy: str(img.updatedBy) } : {}),
  };
}

export function adaptRawProduct(raw: Record<string, unknown>): Product | null {
  const id = str(raw.id);
  if (!id) return null;
  const kind = (str(raw.kind, "phu_kien") as Product["kind"]);
  const status: Product["status"] =
    raw.status === "da_ban" || raw.status === "het_hang" ? raw.status : "trong_kho";
  // Sửa V1 (08/12, CHK-V1-01): giữ trường `type` cường lực qua import
  // (trước đây adapter dựng Product bằng danh sách trường cố định, không
  // copy `type` nên nhãn Thường/Chống nhìn trộm không bao giờ hiện).
  // Chỉ chuẩn hóa về "thuong"/"cnt"; không có / lạ -> bỏ key, không ép.
  const clType = normalizeCuongLucType(typeof raw.type === "string" ? raw.type : null);
  const parts = Array.isArray(raw.parts)
    ? raw.parts
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((x) => ({ name: str(x.name), cost: toIntVnd(x.cost) }))
    : undefined;

  return {
    id,
    sku: str(raw.sku),
    name: str(raw.name, "Sản phẩm"),
    kind,
    ...(clType ? { type: clType } : {}),
    model: str(raw.model),
    brand: str(raw.brand),
    color: str(raw.color),
    imei: str(raw.imei),
    cost: toIntVnd(raw.cost),
    price: toIntVnd(raw.price),
    qty: toIntVnd(raw.qty, kind === "cuong_luc" || kind === "sim" ? 1 : 0),
    status,
    costIncludesParts: Boolean(raw.costIncludesParts),
    stickPrice:
      raw.stickPrice !== undefined && raw.stickPrice !== null ? toIntVnd(raw.stickPrice) : undefined,
    guestPrice:
      raw.guestPrice !== undefined && raw.guestPrice !== null ? toIntVnd(raw.guestPrice) : undefined,
    parts,
    note: str(raw.note) || undefined,
    // 30/12: giữ ảnh SKU qua khôi phục (trước đây adapter bỏ image).
    ...(() => {
      const image = adaptRawProductImage(raw);
      return image === undefined ? {} : { image };
    })(),
    rev: toIntVnd(raw.rev),
    createdAt: toIntVnd(raw.createdAt, Date.now()),
    updatedAt: raw.updatedAt ? toIntVnd(raw.updatedAt) : undefined,
  };
}

export function adaptRawOrder(raw: Record<string, unknown>): Order | null {
  const id = str(raw.id);
  if (!id) return null;
  const status: Order["status"] =
    raw.status === "cancelled" || raw.status === "refunded" || raw.status === "partial"
      ? raw.status
      : "paid";
  const items = Array.isArray(raw.items)
    ? raw.items
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((it) => {
          const w = it.warranty && typeof it.warranty === "object" ? (it.warranty as Record<string, unknown>) : null;
          return {
            productId: it.productId === null || it.productId === undefined ? null : str(it.productId),
            ticketId: it.ticketId ? str(it.ticketId) : null,
            sku: str(it.sku),
            name: str(it.name),
            kind: str(it.kind, "phu_kien"),
            price: toIntVnd(it.price),
            cost: toIntVnd(it.cost),
            qty: Math.max(1, toIntVnd(it.qty, 1)),
            imei: str(it.imei),
            color: str(it.color),
            paidTicketPrice:
              it.paidTicketPrice !== undefined && it.paidTicketPrice !== null
                ? toIntVnd(it.paidTicketPrice)
                : null,
            warranty: w
              ? {
                  id: str(w.id, "none"),
                  months: toIntVnd(w.months),
                  touch: Boolean(w.touch),
                  label: str(w.label, "Không bảo hành"),
                }
              : undefined,
            warrantyUntil: isYmd(it.warrantyUntil) ? it.warrantyUntil : null,
          };
        })
    : [];

  const discRaw = raw.discount && typeof raw.discount === "object" ? (raw.discount as Record<string, unknown>) : null;
  const discount =
    discRaw && toIntVnd(discRaw.amount) > 0
      ? {
          mode: (discRaw.mode === "percent" ? "percent" : "money") as "money" | "percent",
          input: Number(discRaw.input) || 0,
          amount: toIntVnd(discRaw.amount),
          phoneSubtotal: toIntVnd(discRaw.phoneSubtotal),
        }
      : undefined;

  // v6 (09/12): PaymentEvent/RefundEvent đi theo đơn trong file sao lưu.
  // Chỉ giữ event hợp lệ (có id, amount > 0, kind đúng 1 loại).
  const paymentEvents: PaymentEvent[] = Array.isArray(raw.paymentEvents)
    ? (raw.paymentEvents as Record<string, unknown>[])
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((x): PaymentEvent => ({
          paymentId: str(x.paymentId),
          orderId: id,
          amount: toIntVnd(x.amount),
          paymentMethod: x.paymentMethod === "chuyen_khoan" ? "chuyen_khoan" : "tien_mat",
          note: str(x.note) || undefined,
          timestamp: toIntVnd(x.timestamp, toIntVnd(raw.createdAt, Date.now())),
          operator: str(x.operator) || undefined,
          legacy: Boolean(x.legacy),
        }))
        .filter((e) => e.paymentId !== "" && e.amount > 0)
    : [];
  const refundEvents: RefundEvent[] = Array.isArray(raw.refundEvents)
    ? (raw.refundEvents as Record<string, unknown>[])
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((x): RefundEvent => ({
          refundId: str(x.refundId),
          orderId: id,
          amount: toIntVnd(x.amount),
          reason: str(x.reason) || undefined,
          timestamp: toIntVnd(x.timestamp, toIntVnd(raw.createdAt, Date.now())),
          operator: str(x.operator) || undefined,
          kind: x.kind === "return" ? "return" : "cash",
          linkedReturnedItemId: x.linkedReturnedItemId ? str(x.linkedReturnedItemId) : null,
        }))
        .filter((e) => e.refundId !== "" && e.amount > 0)
    : [];

  return {
    id,
    ref: str(raw.ref, id),
    date: isYmd(raw.date) ? raw.date : todayYmd(),
    createdAt: toIntVnd(raw.createdAt, Date.now()),
    customerName: str(raw.customerName) || str(raw.customer),
    customerPhone: str(raw.customerPhone),
    items,
    total: toIntVnd(raw.total),
    costBasisTotal:
      typeof raw.costBasisTotal === "number" && raw.costBasisTotal > 0
        ? toIntVnd(raw.costBasisTotal)
        : undefined,
    discount,
    method: str(raw.method, "tien_mat"),
    note: str(raw.note),
    warrantyMonths: toIntVnd(raw.warrantyMonths),
    touchWarranty: Boolean(raw.touchWarranty),
    cashId: raw.cashId ? str(raw.cashId) : null,
    linkedTicketId: raw.linkedTicketId ? str(raw.linkedTicketId) : null,
    status,
    statusBeforeCancel:
      raw.statusBeforeCancel === "partial" || raw.statusBeforeCancel === "paid"
        ? raw.statusBeforeCancel
        : undefined,
    dueDate: isYmd(raw.dueDate) ? raw.dueDate : null,
    cancelledAt: raw.cancelledAt ? toIntVnd(raw.cancelledAt) : undefined,
    cancelReason: str(raw.cancelReason) || undefined,
    cancelledBy: str(raw.cancelledBy) || undefined,
    refundAmount:
      raw.refundAmount !== undefined && raw.refundAmount !== null ? toIntVnd(raw.refundAmount) : undefined,
    refundMethod: str(raw.refundMethod) || undefined,
    refundDate: isYmd(raw.refundDate) ? raw.refundDate : undefined,
    refundedAt: raw.refundedAt ? toIntVnd(raw.refundedAt) : undefined,
    refundCashId: raw.refundCashId ? str(raw.refundCashId) : null,
    paymentEvents: paymentEvents.length > 0 ? paymentEvents : undefined,
    refundEvents: refundEvents.length > 0 ? refundEvents : undefined,
    returnedItemAmount:
      raw.returnedItemAmount !== undefined && raw.returnedItemAmount !== null
        ? toIntVnd(raw.returnedItemAmount)
        : undefined,
    // V2 (09/12): giữ danh sách món đã trả qua sao lưu/khôi phục.
    returnedItems: Array.isArray(raw.returnedItems)
      ? raw.returnedItems
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
          .map((x) => ({ productId: String(x.productId ?? ""), qty: Math.max(0, toIntVnd(x.qty, 0)) }))
          .filter((x) => x.productId.length > 0)
      : undefined,
    restoredAt: raw.restoredAt ? toIntVnd(raw.restoredAt) : undefined,
    restoredBy: str(raw.restoredBy) || undefined,
    rev: toIntVnd(raw.rev),
  };
}

export function adaptRawTicket(raw: Record<string, unknown>): RepairTicket | null {
  const id = str(raw.id);
  if (!id) return null;
  const validStatuses = ["nhan_may", "dang_kiem_tra", "cho_linh_kien", "dang_sua", "sua_xong", "da_tra", "cancelled"];
  const status = (validStatuses.includes(str(raw.status)) ? str(raw.status) : "nhan_may") as RepairTicket["status"];

  const parts = Array.isArray(raw.parts)
    ? raw.parts
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((p) => ({
          id: p.id ? str(p.id) : undefined,
          name: str(p.name),
          cost: toIntVnd(p.cost),
          sale: toIntVnd(p.sale),
          productId: p.productId ? str(p.productId) : null,
          src: p.src ? str(p.src) : undefined,
        }))
    : [];

  return {
    id,
    date: isYmd(raw.date) ? raw.date : todayYmd(),
    createdAt: toIntVnd(raw.createdAt, Date.now()),
    status,
    model: str(raw.model, "Không rõ đời máy"),
    imei: str(raw.imei),
    color: str(raw.color),
    customerName: str(raw.customerName) || str(raw.customer),
    customerPhone: str(raw.customerPhone),
    intake: str(raw.intake),
    note: str(raw.note),
    partsNote: str(raw.partsNote),
    unlockPassword: str(raw.unlockPassword),
    conditionTags: Array.isArray(raw.conditionTags) ? raw.conditionTags.map((x) => str(x)) : [],
    accessories: Array.isArray(raw.accessories) ? raw.accessories.map((x) => str(x)) : [],
    conditionSummary: str(raw.conditionSummary) || undefined,
    repairDirection: str(raw.repairDirection) || undefined,
    parts,
    history: (() => {
      if (!Array.isArray(raw.history)) return undefined;
      const list = raw.history
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((h) => ({ at: toIntVnd(h.at), status: str(h.status) }))
        .filter((h) => h.at > 0 && h.status !== "");
      return list.length > 0 ? list : undefined;
    })(),
    laborFee: toIntVnd(raw.laborFee),
    costTotal: parts.reduce((s, p) => s + p.cost, 0),
    price: toIntVnd(raw.price),
    costBasisTotal:
      typeof raw.costBasisTotal === "number" && raw.costBasisTotal > 0
        ? toIntVnd(raw.costBasisTotal)
        : undefined,
    warrantyMonths: toIntVnd(raw.warrantyMonths),
    warrantyTest7: Boolean(raw.warrantyTest7),
    warrantyUntil: isYmd(raw.warrantyUntil) ? raw.warrantyUntil : null,
    returnDate: isYmd(raw.returnDate) ? raw.returnDate : null,
    paidAt:
      typeof raw.paidAt === "number" || typeof raw.paidAt === "string" ? raw.paidAt : null,
    expectedReturnDate: isYmd(raw.expectedReturnDate) ? raw.expectedReturnDate : null,
    dueDate: isYmd(raw.dueDate) ? raw.dueDate : null,
    method: str(raw.method, "tien_mat"),
    paymentMethod:
      raw.paymentMethod === "cong_no" || raw.paymentMethod === "tien_mat" || raw.paymentMethod === "chuyen_khoan"
        ? raw.paymentMethod
        : undefined,
    paymentModel: raw.paymentModel === "debt" ? "debt" : null,
    linkedOrderId: raw.linkedOrderId ? str(raw.linkedOrderId) : null,
    payOrderId: raw.payOrderId ? str(raw.payOrderId) : null,
    cashId: raw.cashId ? str(raw.cashId) : null,
    pinUsedIds: Array.isArray(raw.pinUsedIds) ? raw.pinUsedIds.map((x) => str(x)) : null,
    partUsedIds: Array.isArray(raw.partUsedIds) ? raw.partUsedIds.map((x) => str(x)) : null,
    cancelledAt: raw.cancelledAt ? toIntVnd(raw.cancelledAt) : undefined,
    cancelReason: str(raw.cancelReason) || undefined,
    cancelledBy: str(raw.cancelledBy) || undefined,
    refundAmount: raw.refundAmount !== undefined && raw.refundAmount !== null ? toIntVnd(raw.refundAmount) : undefined,
    refundMethod: str(raw.refundMethod) || undefined,
    refundDate: isYmd(raw.refundDate) ? raw.refundDate : undefined,
    refundedAt: raw.refundedAt ? toIntVnd(raw.refundedAt) : undefined,
    refundCashId: raw.refundCashId ? str(raw.refundCashId) : null,
    priceBeforeCancel: raw.priceBeforeCancel !== undefined ? toIntVnd(raw.priceBeforeCancel) : undefined,
    totalCollected: raw.totalCollected !== undefined ? toIntVnd(raw.totalCollected) : undefined,
    totalRefunded: raw.totalRefunded !== undefined ? toIntVnd(raw.totalRefunded) : undefined,
    remainingAmount: raw.remainingAmount !== undefined ? toIntVnd(raw.remainingAmount) : undefined,
    retainedAmount: raw.retainedAmount !== undefined ? toIntVnd(raw.retainedAmount) : undefined,
    refundedParts: Array.isArray(raw.refundedParts)
      ? raw.refundedParts
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
          .map((p) => ({ productId: p.productId ? str(p.productId) : null, name: str(p.name), qty: Math.max(0, toIntVnd(p.qty, 1)), note: str(p.note) || undefined }))
          .filter((p) => Boolean(p.productId) || Boolean(p.name))
      : undefined,
    // 12/12 phiếu nhiều máy: đọc machines (máy nào thiếu model thì bỏ);
    // phiếu cũ không có machines → undefined, đọc qua ticketMachines().
    machines: Array.isArray(raw.machines)
      ? (() => {
          const list = raw.machines
            .map((m, i) => normalizeTicketMachine(m, `restore_${id}_m${i + 1}`))
            .filter((m): m is NonNullable<typeof m> => m !== null);
          return list.length > 0 ? list : undefined;
        })()
      : undefined,
    rev: toIntVnd(raw.rev),
  };
}

export function adaptRawCash(raw: Record<string, unknown>): CashEntry | null {
  const id = str(raw.id);
  if (!id) return null;
  const kind: CashEntry["kind"] = raw.kind === "chi" ? "chi" : "thu";
  const validCat = ["operating", "inventory_purchase", "capital", "other"];
  const category = validCat.includes(str(raw.category)) ? (str(raw.category) as CashEntry["category"]) : undefined;

  return {
    id,
    kind,
    amount: toIntVnd(raw.amount),
    method: str(raw.method, "tien_mat"),
    note: str(raw.note),
    date: isYmd(raw.date) ? raw.date : todayYmd(),
    category,
    orderId: raw.orderId ? str(raw.orderId) : null,
    orderPaymentId: raw.orderPaymentId ? str(raw.orderPaymentId) : null,
    ticketId: raw.ticketId ? str(raw.ticketId) : null,
    ticketPaymentId: raw.ticketPaymentId ? str(raw.ticketPaymentId) : null,
    idemKey: raw.idemKey ? str(raw.idemKey) : undefined,
    createdAt: toIntVnd(raw.createdAt, Date.now()),
  };
}

function adaptKeyHistory(raw: unknown): Array<{ key: string; sig: string }> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
    .map((x) => ({ key: str(x.key), sig: str(x.sig) }))
    .filter((x) => x.key !== "");
  return list.length > 0 ? list : undefined;
}

export function adaptRawBotCartDraft(raw: Record<string, unknown>): BotCartDraft | null {
  const id = str(raw.id);
  if (!id) return null;
  const status = ["open", "consumed", "cancelled", "expired"].includes(str(raw.status))
    ? (str(raw.status) as BotCartDraft["status"])
    : "open";
  const items = Array.isArray(raw.items)
    ? raw.items
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((x) => ({
          productId: str(x.productId),
          sku: str(x.sku),
          name: str(x.name),
          kind: str(x.kind, "phu_kien"),
          qty: Math.max(1, toIntVnd(x.qty, 1)),
          price: toIntVnd(x.price),
        }))
        .filter((x) => x.productId !== "")
    : [];
  return {
    id,
    idempotencyKey: str(raw.idempotencyKey) || id,
    ...(adaptKeyHistory(raw.keyHistory) ? { keyHistory: adaptKeyHistory(raw.keyHistory) } : {}),
    source: raw.source === "android-bot" ? "android-bot" : "bot-rieng",
    status,
    items,
    total: toIntVnd(raw.total),
    ...(str(raw.customerName) ? { customerName: str(raw.customerName) } : {}),
    ...(str(raw.customerPhone) ? { customerPhone: str(raw.customerPhone) } : {}),
    ...(str(raw.cartSessionId) ? { cartSessionId: str(raw.cartSessionId) } : {}),
    paid: toIntVnd(raw.paid),
    orderId: raw.orderId ? str(raw.orderId) : null,
    createdAt: toIntVnd(raw.createdAt, Date.now()),
    updatedAt: toIntVnd(raw.updatedAt, toIntVnd(raw.createdAt, Date.now())),
  };
}

export function adaptRawBotTicketDraft(raw: Record<string, unknown>): BotTicketDraft | null {
  const id = str(raw.id);
  if (!id) return null;
  const status = ["open", "consumed", "cancelled", "expired"].includes(str(raw.status))
    ? (str(raw.status) as BotTicketDraft["status"])
    : "open";
  const tpl = raw.template && typeof raw.template === "object" ? (raw.template as Record<string, unknown>) : {};
  const parts = Array.isArray(tpl.parts)
    ? tpl.parts
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((x) => ({
          sku: str(x.sku),
          name: str(x.name),
          where: str(x.where),
          price: toIntVnd(x.price),
          productId: x.productId ? str(x.productId) : null,
        }))
    : [];
  return {
    id,
    idempotencyKey: str(raw.idempotencyKey) || id,
    ...(adaptKeyHistory(raw.keyHistory) ? { keyHistory: adaptKeyHistory(raw.keyHistory) } : {}),
    source: "bot-rieng",
    status,
    customerName: str(raw.customerName),
    customerPhone: str(raw.customerPhone),
    model: str(raw.model),
    imei: str(raw.imei),
    fault: str(raw.fault),
    condition: str(raw.condition),
    templateId: str(raw.templateId) || str(tpl.id),
    template: {
      id: str(tpl.id) || str(raw.templateId),
      label: str(tpl.label),
      parts,
      labor: toIntVnd(tpl.labor),
      discount: toIntVnd(tpl.discount),
      warranty: str(tpl.warranty),
      test: str(tpl.test),
    },
    subtotal: toIntVnd(raw.subtotal),
    total: toIntVnd(raw.total),
    paid: toIntVnd(raw.paid),
    ticketId: raw.ticketId ? str(raw.ticketId) : null,
    createdAt: toIntVnd(raw.createdAt, Date.now()),
    updatedAt: toIntVnd(raw.updatedAt, toIntVnd(raw.createdAt, Date.now())),
  };
}

export function normalizeBackupToDataset(payload: HqBackupPayload): {
  products: Product[];
  orders: Order[];
  tickets: RepairTicket[];
  cash: CashEntry[];
  tomb: Record<string, number | string>;
  /** Bank thật trong file sao lưu; null nếu file cũ không có bank hoặc
   * bank trong file là số mẫu/không hợp lệ — khôi phục khi đó GIỮ bank
   * hiện tại, tuyệt đối không đè seed (14/12). */
  bankFromBackup: StoreBankInfo | null;
  /** Nháp Bot trong file; undefined = file cũ thiếu trường (khôi phục
   *  giữ nháp hiện tại), mảng (kể cả rỗng) = file mới ghi rõ. */
  botDrafts: BotCartDraft[] | undefined;
  botTicketDrafts: BotTicketDraft[] | undefined;
} {
  const products = payload.data.products.map(adaptRawProduct).filter((x): x is Product => x !== null);
  const orders = payload.data.orders.map(adaptRawOrder).filter((x): x is Order => x !== null);
  const tickets = payload.data.tickets.map(adaptRawTicket).filter((x): x is RepairTicket => x !== null);
  const cash = payload.data.cash.map(adaptRawCash).filter((x): x is CashEntry => x !== null);
  // v6: dữ liệu cũ chưa có PaymentEvent → suy 1 event legacy đúng 1 lần lúc
  // import, sau đó PaymentEvent là nguồn duy nhất (không suy lại).
  ensureOrderPaymentEventsForDataset(orders, cash);
  // 09/12 (sửa full): migration A + chuẩn hóa status đơn sống lúc import
  // (cùng luật loadStoreState).
  normalizeLegacyFullyRefundedOrders(orders, cash);
  normalizeOrderPaymentStatusForDataset(orders, cash, tickets);
  const rawBank = payload.data.bank
    ? {
        bin: str(payload.data.bank.bin).trim(),
        account: str(payload.data.bank.account).replace(/\s+/g, ""),
        name: str(payload.data.bank.name).trim(),
      }
    : null;
  return {
    products,
    orders,
    tickets,
    cash,
    tomb: payload.data.tomb ?? {},
    bankFromBackup: isConfiguredStoreBank(rawBank) ? rawBank : null,
    botDrafts: payload.data.botDrafts
      ? payload.data.botDrafts.map(adaptRawBotCartDraft).filter((x): x is BotCartDraft => x !== null)
      : undefined,
    botTicketDrafts: payload.data.botTicketDrafts
      ? payload.data.botTicketDrafts.map(adaptRawBotTicketDraft).filter((x): x is BotTicketDraft => x !== null)
      : undefined,
  };
}

export function createHqBackupPayload(dataset: StoreDataset, scope: "kho" | "ban" = "kho"): HqBackupPayload {
  return {
    format: HQ_BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    storeId: dataset.storeId || "tiemmay",
    // Quyền cũ GET /api/backup (server.js:3533-3545): file của scope ban
    // ghi scope "ban" để lần khôi phục sau biết đây là file đã lược vốn
    // (server cũ chặn file ban khôi phục vào cửa hàng trống, BAD_BACKUP).
    scope,
    data: {
      products: dataset.products as unknown as Record<string, unknown>[],
      orders: dataset.orders as unknown as Record<string, unknown>[],
      tickets: dataset.tickets as unknown as Record<string, unknown>[],
      cash: dataset.cash as unknown as Record<string, unknown>[],
      tomb: dataset.tomb ?? {},
      // 30/12: luôn ghi rõ nháp Bot (kể cả mảng rỗng) + ảnh SKU nằm
      // trong products[].image — Thay toàn bộ/server trống không mất.
      botDrafts: (dataset.botDrafts ?? []) as unknown as Record<string, unknown>[],
      botTicketDrafts: (dataset.botTicketDrafts ?? []) as unknown as Record<string, unknown>[],
      // 14/12: chỉ backup scope "kho" (ADMIN) mới mang bank đã cấu hình
      // thật; bank seed mẫu không ghi vào file, scope "ban" không mang.
      ...(scope === "kho" && isConfiguredStoreBank(dataset.bank)
        ? { bank: { ...dataset.bank } }
        : {}),
    },
  };
}

// ============================================================================
// ĐỐI CHIẾU & GỘP AN TOÀN KHÔNG ĐÈ DỮ LIỆU (MERGE SAFE + RECONCILIATION)
// ============================================================================

export interface CollectionDiff {
  label: string;
  currentCount: number;
  incomingCount: number;
  toAddCount: number;
  existingSameCount: number;
  existingDifferentCount: number;
}

export interface BackupReconciliationPreview {
  exportedAt: string;
  storeId: string;
  scope: string;
  diffs: {
    products: CollectionDiff;
    orders: CollectionDiff;
    tickets: CollectionDiff;
    cash: CollectionDiff;
    botDrafts: CollectionDiff;
    botTicketDrafts: CollectionDiff;
  };
  /** Chốt chặn khôi phục chế độ Thay toàn bộ khi file có ít hơn 1/2 số đơn hiện tại (hiện tại ≥ 10) */
  replaceGuardTriggered: boolean;
  /** Đối chiếu số liệu tài chính của file sao lưu (năm hiện hành / toàn năm 2026) */
  incomingFinancials: {
    year: number;
    revenue: number;
    grossProfit: number;
    netProfit: number;
    thu: number;
    chiCash: number;
    vonBan: number;
    allTimeBalance: number;
    debtTotal: number;
    stockValue: number;
    reconciled: boolean;
    refundedOrderCount: number;
    partialOrderCount: number;
  };
  /** Đối chiếu tài chính dự kiến SAU KHI GỘP KHÔNG ĐÈ */
  mergedFinancials: {
    year: number;
    revenue: number;
    grossProfit: number;
    netProfit: number;
    allTimeBalance: number;
    debtTotal: number;
    stockValue: number;
    reconciled: boolean;
  };
}

function diffCollection<T extends { id: string }>(
  label: string,
  current: readonly T[],
  incoming: readonly T[],
): CollectionDiff {
  const curMap = new Map(current.map((x) => [x.id, x]));
  let toAddCount = 0;
  let existingSameCount = 0;
  let existingDifferentCount = 0;

  for (const item of incoming) {
    const existing = curMap.get(item.id);
    if (!existing) {
      toAddCount += 1;
    } else if (JSON.stringify(existing) === JSON.stringify(item)) {
      existingSameCount += 1;
    } else {
      existingDifferentCount += 1;
    }
  }

  return {
    label,
    currentCount: current.length,
    incomingCount: incoming.length,
    toAddCount,
    existingSameCount,
    existingDifferentCount,
  };
}

/**
 * Gộp bản sao lưu theo nguyên tắc **KHÔNG GHI ĐÈ DỮ LIỆU ĐANG CÓ (`merge_safe`)**:
 * - Mọi bản ghi đã có trong `current` (trùng `id`) đều được GIỮ NGUYÊN 100%.
 * - Chỉ bổ sung các bản ghi có `id` mới từ tệp sao lưu.
 * - Không bao giờ xóa bản ghi hiện có bằng tombstone.
 */
export function mergeDatasetsNonDestructive(
  current: Pick<StoreDataset, "products" | "orders" | "tickets" | "cash" | "tomb" | "botDrafts" | "botTicketDrafts">,
  incoming: {
    products: Product[];
    orders: Order[];
    tickets: RepairTicket[];
    cash: CashEntry[];
    tomb?: Record<string, number | string>;
    /** undefined = file cũ thiếu trường -> giữ nháp hiện tại. */
    botDrafts?: BotCartDraft[];
    botTicketDrafts?: BotTicketDraft[];
  },
): {
  products: Product[];
  orders: Order[];
  tickets: RepairTicket[];
  cash: CashEntry[];
  tomb: Record<string, number | string>;
  botDrafts: BotCartDraft[];
  botTicketDrafts: BotTicketDraft[];
  added: { products: number; orders: number; tickets: number; cash: number; botDrafts: number; botTicketDrafts: number };
  skippedExisting: { products: number; orders: number; tickets: number; cash: number; botDrafts: number; botTicketDrafts: number };
} {
  const mergeList = <T extends { id: string }>(cur: readonly T[], inc: readonly T[]) => {
    const seen = new Set(cur.map((x) => x.id));
    const merged = [...cur];
    let added = 0;
    let skipped = 0;
    for (const item of inc) {
      if (seen.has(item.id)) {
        skipped += 1;
        continue;
      }
      seen.add(item.id);
      merged.push(item);
      added += 1;
    }
    return { merged, added, skipped };
  };

  const p = mergeList(current.products, incoming.products);
  const o = mergeList(current.orders, incoming.orders);
  const t = mergeList(current.tickets, incoming.tickets);
  const c = mergeList(current.cash, incoming.cash);
  // 30/12: nháp Bot gộp theo id như mọi bảng; file cũ thiếu trường
  // (undefined) thì giữ nguyên nháp hiện tại, không xóa.
  const bd = mergeList(current.botDrafts ?? [], incoming.botDrafts ?? []);
  const bt = mergeList(current.botTicketDrafts ?? [], incoming.botTicketDrafts ?? []);
  // Ảnh SKU: món đã có mà chưa có ảnh, file có ảnh -> bổ sung đúng
  // ảnh, không đè trường nào khác; món đã có ảnh thì giữ ảnh hiện tại.
  const incProductById = new Map(incoming.products.map((x) => [x.id, x]));
  const mergedProducts = p.merged.map((prod) => {
    if (prod.image) return prod;
    const inc = incProductById.get(prod.id);
    return inc?.image ? { ...prod, image: inc.image } : prod;
  });

  // v6: đơn trùng id ở cả 2 phía → gộp PaymentEvent/RefundEvent theo
  // paymentId/refundId (2 máy cùng thu nợ 1 đơn thì không mất khoản thu
  // của máy kia); các bảng khác vẫn giữ nguyên bản ghi hiện có.
  const incOrderById = new Map(incoming.orders.map((x) => [x.id, x]));
  const curOrderById = new Map(current.orders.map((x) => [x.id, x]));
  const mergedOrders = o.merged.map((ord) => {
    const inc = incOrderById.get(ord.id);
    const cur = curOrderById.get(ord.id);
    if (!inc || !cur) return ord;
    // N2/V5 (09/12): truyền dòng cash đã gộp để khử legacy trùng tiền thật
    // và recompute status sau gộp.
    return mergeOrderPaymentEvents(cur, inc, c.merged);
  });

  return {
    products: mergedProducts,
    orders: mergedOrders,
    tickets: t.merged,
    cash: c.merged,
    tomb: { ...(incoming.tomb ?? {}), ...(current.tomb ?? {}) },
    botDrafts: bd.merged,
    botTicketDrafts: bt.merged,
    added: { products: p.added, orders: o.added, tickets: t.added, cash: c.added, botDrafts: bd.added, botTicketDrafts: bt.added },
    skippedExisting: { products: p.skipped, orders: o.skipped, tickets: t.skipped, cash: c.skipped, botDrafts: bd.skipped, botTicketDrafts: bt.skipped },
  };
}

export function isRestoreBlocked(currentOrderCount: number, incomingOrderCount: number): boolean {
  return currentOrderCount >= RESTORE_GUARD_MIN_ORDERS && incomingOrderCount * 2 < currentOrderCount;
}

export function previewBackupReconciliation(
  current: StoreDataset,
  payload: HqBackupPayload,
): BackupReconciliationPreview {
  const incoming = normalizeBackupToDataset(payload);
  const year = Number(todayYmd().slice(0, 4));
  const period = { year, month: "all" as const };

  const incCb = computeCashbookSummary(incoming.orders, incoming.tickets, incoming.cash, period, "collect");
  const incDash = computeDashboardSummary(incoming.products, incoming.orders, incoming.tickets, incoming.cash, period);

  const merged = mergeDatasetsNonDestructive(current, incoming);
  const mergedCb = computeCashbookSummary(merged.orders, merged.tickets, merged.cash, period, "collect");
  const mergedDash = computeDashboardSummary(merged.products, merged.orders, merged.tickets, merged.cash, period);

  return {
    exportedAt: payload.exportedAt,
    storeId: payload.storeId || "tiemmay",
    scope: payload.scope || "kho",
    diffs: {
      products: diffCollection("Sản phẩm", current.products, incoming.products),
      orders: diffCollection("Đơn hàng", current.orders, incoming.orders),
      tickets: diffCollection("Phiếu sửa chữa", current.tickets, incoming.tickets),
      cash: diffCollection("Dòng sổ quỹ", current.cash, incoming.cash),
      botDrafts: diffCollection("Nháp giỏ Bot", current.botDrafts ?? [], incoming.botDrafts ?? []),
      botTicketDrafts: diffCollection("Nháp phiếu Bot", current.botTicketDrafts ?? [], incoming.botTicketDrafts ?? []),
    },
    replaceGuardTriggered: isRestoreBlocked(current.orders.length, incoming.orders.length),
    incomingFinancials: {
      year,
      revenue: incDash.revenue,
      grossProfit: incCb.profitGross,
      netProfit: incCb.profitNet,
      thu: incCb.thu,
      chiCash: incCb.chiCash,
      vonBan: incCb.vonBan,
      allTimeBalance: incCb.allTimeBalance,
      debtTotal: incCb.debtTotal,
      stockValue: incDash.stockValue,
      reconciled: incCb.reconciled,
      refundedOrderCount: incoming.orders.filter((o) => o.status === "refunded").length,
      partialOrderCount: incoming.orders.filter((o) => o.status === "partial").length,
    },
    mergedFinancials: {
      year,
      revenue: mergedDash.revenue,
      grossProfit: mergedCb.profitGross,
      netProfit: mergedCb.profitNet,
      allTimeBalance: mergedCb.allTimeBalance,
      debtTotal: mergedCb.debtTotal,
      stockValue: mergedDash.stockValue,
      reconciled: mergedCb.reconciled,
    },
  };
}
