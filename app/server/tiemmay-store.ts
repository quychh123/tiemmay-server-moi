import crypto from "node:crypto";
import { inflateSync } from "node:zlib";
import { TRPCError } from "@trpc/server";
import { desc, eq, and } from "drizzle-orm";
import { tmRestoreSnapshots, tmStoreState } from "../drizzle/schema";
import { getDb } from "./db";
import {
  addDaysYmd,
  BOT_DRAFT_EXPIRE_MS,
  allocateCheckoutPaidAmount,
  addMonthsYmd,
  buildOrderDisplayPaymentStates,
  buildTicketOrderLinks,
  buildJournalEntries,
  calcCartDiscount,
  computeOrderPaymentState,
  debtIdentityError,
  ensureOrderPaymentEventsForDataset,
  generateUniqueShortSku,
  hasOrderMoneyTransaction,
  hasRecentIdemKeyEvent,
  hasTicketMoneyTransaction,
  isConfiguredStoreBank,
  isPhoneKind,
  isProductSellable,
  isStockTracked,
  isTempQtyKind,
  isYmd,
  minimumCheckoutPaidAmount,
  normalizeCuongLucType,
  normalizeLegacyFullyRefundedOrders,
  normalizeOrderPaymentStatusForDataset,
  normalizeTicketMachine,
  orderRefundableAmount,
  productUnitCost,
  resolveWarranty,
  SEED_STORE_BANK,
  summarizeOrderPayment,
  summarizeTicketPayment,
  ticketMachines,
  ticketMachinesGrandTotals,
  ticketPartsCost,
  todayYmd,
  toIntVnd,
  validateCuongLucInput,
  validateIntakeDate,
  validateOrderUnrefund,
  ymdVN,
  type CashCategory,
  type CashEntry,
  type DiscountMode,
  type Order,
  type OrderItem,
  type PaymentEvent,
  type PaymentMethod,
  type Product,
  type ProductKind,
  type RefundEvent,
  type RepairTicket,
  type StoreBankInfo,
  type BotCartDraft,
  type BotTicketDraft,
  type StoreDataset,
  type TicketMachine,
  type TicketPart,
  type TicketPaymentIntent,
  type TicketStatus,
} from "../shared/money-engine";
import {
  createHqBackupPayload,
  isRestoreBlocked,
  mergeDatasetsNonDestructive,
  normalizeBackupToDataset,
  previewBackupReconciliation,
  type BackupReconciliationPreview,
  type HqBackupPayload,
} from "../shared/backup-codec";

const DEFAULT_STORE_KEY = "tiemmay_default";

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
}

function makeOrderRef(existingOrders: readonly Order[]): string {
  const num = existingOrders.length + 101;
  return `DH${String(num).padStart(4, "0")}`;
}

/**
 * Dữ liệu mẫu thực tế ban đầu cho Tiệm Máy (không chứa dữ liệu cá nhân thật).
 * Người dùng có thể dùng thử ngay hoặc kết nối Server Render / Khôi phục tệp .hqbak.
 */
function createInitialSeedDataset(): StoreDataset {
  const today = todayYmd();
  const prevDay = addDaysYmd(today, -2) ?? today;
  const prevWeek = addDaysYmd(today, -6) ?? today;
  const now = Date.now();

  const products: Product[] = [
    {
      id: "p_ip14pm",
      sku: "M-IP14PM256",
      name: "iPhone 14 Pro Max 256GB",
      kind: "may_iphone",
      model: "iPhone 14 Pro Max",
      brand: "Apple",
      color: "Tím đậm",
      imei: "359102881234561",
      cost: 15_200_000,
      price: 17_500_000,
      qty: 1,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 10,
    },
    {
      id: "p_ip13p",
      sku: "M-IP13P128",
      name: "iPhone 13 Pro 128GB",
      kind: "may_iphone",
      model: "iPhone 13 Pro",
      brand: "Apple",
      color: "Xanh Sierra",
      imei: "359102881234562",
      cost: 10_400_000,
      price: 12_200_000,
      qty: 1,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 9,
    },
    {
      id: "p_s23u",
      sku: "M-S23U256",
      name: "Samsung Galaxy S23 Ultra 256GB",
      kind: "may_android",
      model: "S23 Ultra",
      brand: "Samsung",
      color: "Đen Phantom",
      imei: "354901779876543",
      cost: 12_800_000,
      price: 14_900_000,
      qty: 1,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 8,
    },
    {
      id: "p_pin13",
      sku: "PIN-IP13",
      name: "Pin Pisen iPhone 13 dung lượng chuẩn",
      kind: "pin",
      model: "iPhone 13",
      brand: "Pisen",
      color: "",
      imei: "",
      cost: 290_000,
      price: 550_000,
      qty: 6,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 7,
    },
    {
      id: "p_pin12pm",
      sku: "PIN-IP12PM",
      name: "Pin Pisen iPhone 12 Pro Max",
      kind: "pin",
      model: "iPhone 12 Pro Max",
      brand: "Pisen",
      color: "",
      imei: "",
      cost: 340_000,
      price: 650_000,
      qty: 4,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 7,
    },
    {
      id: "p_sac20w",
      sku: "PK-SAC20W",
      name: "Củ sạc nhanh Apple 20W PD",
      kind: "phu_kien",
      model: "20W PD",
      brand: "Apple",
      color: "Trắng",
      imei: "",
      cost: 180_000,
      price: 350_000,
      qty: 12,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 6,
    },
    {
      id: "p_cl_ip14",
      sku: "PK-CLIP14",
      name: "Kính cường lực KingKong iPhone 14/15",
      kind: "cuong_luc",
      model: "iPhone 14/15",
      brand: "KingKong",
      color: "Trong suốt",
      imei: "",
      cost: 15_000,
      price: 80_000,
      qty: 1,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 5,
    },
    {
      id: "p_man13",
      sku: "LK-MAN13OLED",
      name: "Màn hình OLED iPhone 13 zin ép kính",
      kind: "linh_kien",
      model: "iPhone 13",
      brand: "Zin",
      color: "Đen",
      imei: "",
      cost: 1_850_000,
      price: 2_650_000,
      qty: 3,
      status: "trong_kho",
      rev: 1,
      createdAt: now - 86_400_000 * 5,
    },
  ];

  const orders: Order[] = [
    {
      id: "o_demo_1",
      ref: "DH0101",
      date: prevWeek,
      createdAt: now - 86_400_000 * 6,
      customerName: "Nguyễn Minh Khoa",
      customerPhone: "0901234567",
      items: [
        {
          productId: "p_sac20w",
          sku: "PK-SAC20W",
          name: "Củ sạc nhanh Apple 20W PD",
          kind: "phu_kien",
          price: 350_000,
          cost: 180_000,
          qty: 2,
          imei: "",
          color: "Trắng",
          warranty: { id: "m6", months: 6, touch: false, label: "BH 6 tháng" },
          warrantyUntil: addMonthsYmd(prevWeek, 6),
        },
      ],
      total: 700_000,
      costBasisTotal: 700_000,
      method: "chuyen_khoan",
      note: "Khách mua kèm hộp",
      warrantyMonths: 6,
      touchWarranty: false,
      cashId: "c_demo_1",
      status: "paid",
      rev: 1,
    },
    {
      id: "o_demo_2",
      ref: "DH0102",
      date: prevDay,
      createdAt: now - 86_400_000 * 2,
      customerName: "Trần Thị Lan",
      customerPhone: "0912345678",
      items: [
        {
          productId: "p_sac20w",
          sku: "PK-SAC20W",
          name: "Củ sạc nhanh Apple 20W PD",
          kind: "phu_kien",
          price: 350_000,
          cost: 180_000,
          qty: 1,
          imei: "",
          color: "Trắng",
        },
      ],
      total: 350_000,
      costBasisTotal: 350_000,
      method: "tien_mat",
      note: "Khách mua củ sạc, thu đủ tại quầy",
      warrantyMonths: 0,
      touchWarranty: false,
      cashId: "c_demo_2",
      // Vong 4 F2: phu kien thu du 100%, khong ban no (luat 10/12) —
      // seed cu partial 200/350 trai luat, badge Con no nhung cot 0d.
      status: "paid",
      rev: 1,
    },
    {
      id: "o_demo_3",
      ref: "DH0103",
      date: prevDay,
      createdAt: now - 86_400_000 * 2 + 3_600_000,
      customerName: "Lê Hoàng Nam",
      customerPhone: "0988777666",
      items: [
        {
          productId: "p_sac20w",
          sku: "PK-SAC20W",
          name: "Củ sạc nhanh Apple 20W PD",
          kind: "phu_kien",
          price: 350_000,
          cost: 180_000,
          qty: 1,
          imei: "",
          color: "Trắng",
        },
      ],
      total: 350_000,
      costBasisTotal: 350_000,
      method: "tien_mat",
      note: "Khách đổi ý — có thể thử Khôi phục đơn đã hoàn tiền",
      warrantyMonths: 0,
      touchWarranty: false,
      cashId: "c_demo_3",
      status: "refunded",
      statusBeforeCancel: "paid",
      cancelledAt: now - 86_400_000,
      cancelReason: "Khách đổi loại khác",
      refundAmount: 350_000,
      refundMethod: "tien_mat",
      refundDate: today,
      refundedAt: now - 43_200_000,
      refundCashId: "c_demo_3_ref",
      rev: 3,
    },
  ];

  const tickets: RepairTicket[] = [
    {
      id: "t_demo_1",
      date: prevDay,
      createdAt: now - 86_400_000 * 2,
      status: "da_tra",
      model: "iPhone 13",
      imei: "358899001122334",
      color: "Đen",
      customerName: "Phạm Văn Hùng",
      customerPhone: "0933445566",
      intake: "Pin chai 71%, sập nguồn",
      note: "Đã thay pin Pisen & test sạc",
      partsNote: "Pin Pisen iPhone 13",
      unlockPassword: "",
      conditionTags: ["Pin chai/phồng"],
      accessories: ["Không có"],
      repairDirection: "Thay linh kiện",
      parts: [
        {
          id: "tp_1",
          name: "Pin Pisen iPhone 13 dung lượng chuẩn",
          cost: 290_000,
          sale: 550_000,
          productId: "p_pin13",
          src: "kho",
        },
      ],
      laborFee: 100_000,
      costTotal: 290_000,
      price: 650_000,
      costBasisTotal: 650_000,
      warrantyMonths: 6,
      warrantyTest7: false,
      warrantyUntil: addMonthsYmd(prevDay, 6),
      returnDate: prevDay,
      paidAt: prevDay,
      method: "chuyen_khoan",
      paymentMethod: "chuyen_khoan",
      cashId: "c_demo_t1",
      pinUsedIds: ["p_pin13"],
      rev: 2,
    },
    {
      id: "t_demo_2",
      date: today,
      createdAt: now - 7_200_000,
      status: "dang_sua",
      model: "iPhone 12 Pro Max",
      imei: "357766554433221",
      color: "Vàng",
      customerName: "Đỗ Thu Hà",
      customerPhone: "0977889900",
      intake: "Thay pin + kiểm tra loa trong",
      note: "Khách hẹn chiều lấy",
      partsNote: "Pin Pisen 12 Pro Max",
      unlockPassword: "",
      conditionTags: ["Pin chai/phồng", "Loa/mic lỗi"],
      accessories: ["Ốp lưng"],
      repairDirection: "Thay linh kiện",
      parts: [
        {
          id: "tp_2",
          name: "Pin Pisen iPhone 12 Pro Max",
          cost: 340_000,
          sale: 650_000,
          productId: "p_pin12pm",
          src: "kho",
        },
      ],
      laborFee: 150_000,
      costTotal: 340_000,
      price: 800_000,
      warrantyMonths: 6,
      warrantyTest7: false,
      warrantyUntil: null,
      returnDate: null,
      paidAt: null,
      expectedReturnDate: today,
      method: "tien_mat",
      rev: 1,
    },
  ];

  const cash: CashEntry[] = [
    {
      id: "c_demo_1",
      kind: "thu",
      amount: 700_000,
      method: "chuyen_khoan",
      note: "Bán hàng · DH0101 · Nguyễn Minh Khoa",
      date: prevWeek,
      orderId: "o_demo_1",
      createdAt: now - 86_400_000 * 6,
    },
    {
      id: "c_demo_2",
      kind: "thu",
      amount: 350_000,
      method: "tien_mat",
      note: "Bán hàng · DH0102 · Trần Thị Lan",
      date: prevDay,
      orderId: "o_demo_2",
      createdAt: now - 86_400_000 * 2,
    },
    {
      id: "c_demo_3",
      kind: "thu",
      amount: 350_000,
      method: "tien_mat",
      note: "Bán hàng · DH0103 · Lê Hoàng Nam",
      date: prevDay,
      orderId: "o_demo_3",
      createdAt: now - 86_400_000 * 2 + 3_600_000,
    },
    {
      id: "c_demo_3_ref",
      kind: "chi",
      amount: 350_000,
      method: "tien_mat",
      note: "Hoàn tiền đơn DH0103 · Lê Hoàng Nam",
      date: today,
      orderId: "o_demo_3",
      createdAt: now - 43_200_000,
    },
    {
      id: "c_demo_t1",
      kind: "thu",
      amount: 650_000,
      method: "chuyen_khoan",
      note: "Sửa chữa · iPhone 13 · Phạm Văn Hùng",
      date: prevDay,
      ticketId: "t_demo_1",
      createdAt: now - 86_400_000 * 2,
    },
    {
      id: "c_demo_op1",
      kind: "chi",
      amount: 120_000,
      method: "tien_mat",
      category: "operating",
      note: "Keo dán màn hình & cồn vệ sinh quầy",
      date: today,
      createdAt: now - 10_800_000,
    },
  ];

  return {
    rev: 1,
    storeId: DEFAULT_STORE_KEY,
    storeName: "Tiệm Máy — Quầy Sửa Chữa & Bán Lẻ",
    // STK mẫu seed — QR/chép STK bị chặn tới khi ADMIN nhập STK thật
    // ở màn Tài khoản (isConfiguredStoreBank, 14/12).
    bank: { ...SEED_STORE_BANK },
    products,
    orders,
    tickets,
    cash,
    tomb: {},
  };
}

// ============================================================================
// LỚP LƯU TRỮ BỀN VỮNG (MYSQL + FALLBACK BỘ NHỚ)
// ============================================================================

let memoryState: StoreDataset | null = null;
let saveStoreStateTestHook: ((next: StoreDataset, storeKey: string) => Promise<StoreDataset>) | null = null;
let memorySnapshots: Array<{
  id: string;
  reason: string;
  rev: number;
  summary: { products: number; orders: number; tickets: number; cash: number; botDrafts: number; botTicketDrafts: number };
  dataset: StoreDataset;
  createdAt: number;
}> = [];

/** Khóa tuần tự các thao tác ghi trong tiến trình để chống ghi đè đồng thời */
let mutationQueue: Promise<unknown> = Promise.resolve();
function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = mutationQueue.then(fn, fn);
  mutationQueue = run.then(() => undefined, () => undefined);
  return run;
}

/** Chỉ dùng trong test để mô phỏng lỗi DB trước khi memoryState được cập nhật. */
export function __setSaveStoreStateTestHook(
  hook: ((next: StoreDataset, storeKey: string) => Promise<StoreDataset>) | null,
): void {
  saveStoreStateTestHook = hook;
}

export async function loadStoreState(storeKey = DEFAULT_STORE_KEY): Promise<StoreDataset> {
  const db = await getDb();
  if (db) {
    try {
      const rows = await db
        .select()
        .from(tmStoreState)
        .where(eq(tmStoreState.storeKey, storeKey))
        .limit(1);
      if (rows.length > 0) {
        const parsed = JSON.parse(rows[0].payloadJson) as StoreDataset;
        parsed.rev = rows[0].rev;
        // v6: đơn cũ chưa có PaymentEvent → suy 1 event legacy đúng 1 lần
        // (chỉ memory; persist ở lần save sau).
        ensureOrderPaymentEventsForDataset(parsed.orders, parsed.cash);
        // 09/12 (sửa full): migration A — đơn legacy hoàn đủ kẹt paid/partial
        // → refunded + RefundEvent + dòng chi hoàn; chuẩn hóa status đơn sống
        // theo PaymentEvent. Chỉ memory; persist ở lần save sau.
        normalizeLegacyFullyRefundedOrders(parsed.orders, parsed.cash);
        normalizeOrderPaymentStatusForDataset(parsed.orders, parsed.cash, parsed.tickets);
        memoryState = parsed;
        return parsed;
      }
      const seeded = createInitialSeedDataset();
      ensureOrderPaymentEventsForDataset(seeded.orders, seeded.cash);
      normalizeLegacyFullyRefundedOrders(seeded.orders, seeded.cash);
      normalizeOrderPaymentStatusForDataset(seeded.orders, seeded.cash, seeded.tickets);
      await db.insert(tmStoreState).values({
        storeKey,
        rev: seeded.rev,
        payloadJson: JSON.stringify(seeded),
      });
      memoryState = seeded;
      return seeded;
    } catch (err) {
      console.warn("[TiemMayStore] DB read fallback:", err);
    }
  }
  if (!memoryState) {
    memoryState = createInitialSeedDataset();
    ensureOrderPaymentEventsForDataset(memoryState.orders, memoryState.cash);
    normalizeLegacyFullyRefundedOrders(memoryState.orders, memoryState.cash);
    normalizeOrderPaymentStatusForDataset(memoryState.orders, memoryState.cash, memoryState.tickets);
  }
  return memoryState;
}

// LỌC GIÁ VỐN THEO ROLE (08/12, đợt tổng thể Dashboard + quyền SALES;
// 09/12 đợt quyền-cũ: khớp Y LUẬT CŨ server 0749, không lược quá tay):
//  - viewProduct cũ (server.js:750-762): scope ban GIỮ cost cho pin +
//    linh_kien (form phiếu cần "Giá gốc lấy từ kho" + tự điền ô Giá gốc),
//    ẩn cost các kind còn lại; linh kiện gắn theo máy chỉ giữ TÊN.
//  - viewOrder cũ (server.js:768-789): ẩn cost từng dòng đơn; parts
//    trong dòng (nếu có từ dữ liệu cũ) cũng chỉ giữ tên.
//  - viewTicket cũ (server.js:793-803): GIỮ nguyên giá gốc + giá thay
//    từng linh kiện phiếu cho cả 2 scope (form tự gõ giá này), chỉ ẩn
//    costTotal (tổng vốn phiếu). SALES vẫn thấy giá bán, số tiền đã
//    thu/nợ, dòng tiền để bán hàng, thu nợ và tạo VietQR.
//  - stateFor cũ (server.js:901-911): scope ban KHÔNG nhận profitToday /
//    profitByMonth / costByMonth — StoreDataset mới không mang các số này
//    (lời tính ở client từ cost đã lọc; Dashboard đã chặn SALES).
// ADMIN trả nguyên vẹn, không lọc. getState + mọi mutation SALES được
// gọi đều phải đi qua đây — nếu không, SALES đọc được cost qua API, và
// sau mỗi lần checkout thì cache getState trên máy SALES cũng bị bơm đầy
// cost trở lại.
export function filterStateForRole(state: StoreDataset, role: string | undefined | null): StoreDataset {
  if (role === "ADMIN") return state;
  return {
    ...state,
    products: state.products.map((p) => ({
      ...p,
      // N6 16/12: von linh kien/pin chi ADMIN (bo ngoai le cu).
      cost: 0,
      parts: (p.parts ?? []).map((x) => ({ name: x.name })),
    })),
    orders: state.orders.map((o) => ({
      ...o,
      costBasisTotal: 0,
      items: (o.items ?? []).map((it) => {
        const itemParts = (it as unknown as { parts?: Array<{ name: string }> }).parts;
        return {
          ...it,
          cost: 0,
          ...(Array.isArray(itemParts) ? { parts: itemParts.map((x) => ({ name: x.name })) } : {}),
        };
      }),
    })),
    tickets: state.tickets.map((t) => ({
      ...t,
      costTotal: 0,
      costBasisTotal: 0,
      parts: (t.parts ?? []).map((x) => ({ ...x, cost: 0 })),
      ...(Array.isArray(t.machines)
        ? { machines: t.machines.map((m) => ({ ...m, parts: (m.parts ?? []).map((x) => ({ ...x, cost: 0 })) })) }
        : {}),
    })),
  };
}

// Món lẻ trả về từ upsertProduct — lọc cùng luật cũ viewProduct.
export function stripCostsFromProduct(product: Product, role: string | undefined | null): Product {
  if (role === "ADMIN") return product;
  return {
    ...product,
    cost: 0,
    parts: (product.parts ?? []).map((x) => ({ name: x.name })),
  };
}

// Đơn lẻ trả về từ checkout/addOrderPayment cũng mang items[].cost — lọc cùng
// luật với filterStateForRole để SALES không đọc được vốn qua đó.
export function stripCostsFromOrder<T extends { costBasisTotal?: number; items?: Array<{ cost: number }> }>(
  order: T,
  role: string | undefined | null,
): T {
  if (role === "ADMIN") return order;
  return {
    ...order,
    costBasisTotal: 0,
    items: (order.items ?? []).map((it) => {
      const itemParts = (it as unknown as { parts?: Array<{ name: string }> }).parts;
      return {
        ...it,
        cost: 0,
        ...(Array.isArray(itemParts) ? { parts: itemParts.map((x) => ({ name: x.name })) } : {}),
      };
    }),
  };
}

// Phiếu lẻ trả về từ addTicketPayment/createTicket/updateTicket/
// updateTicketStatus — lọc cùng luật cũ viewTicket: GIỮ nguyên giá gốc +
// giá thay từng linh kiện (form tự gõ), chỉ ẩn costTotal/costBasisTotal.
export function stripCostsFromTicket<T extends { costTotal?: number; costBasisTotal?: number; parts?: Array<{ cost: number }>; machines?: Array<{ parts?: Array<{ cost: number }> }> }>(
  ticket: T,
  role: string | undefined | null,
): T {
  if (role === "ADMIN") return ticket;
  return {
    ...ticket,
    costTotal: 0,
    costBasisTotal: 0,
    parts: (ticket.parts ?? []).map((p) => ({ ...p, cost: 0 })),
    ...(Array.isArray(ticket.machines)
      ? { machines: ticket.machines.map((m) => ({ ...m, parts: (m.parts ?? []).map((p) => ({ ...p, cost: 0 })) })) }
      : {}),
  } as T;
}

// Xem trước sao lưu cho SALES (09/12, đợt preview-sales-0812, V-1 của đợt
// quyền-cũ): cùng 1 mẫu lọc với filterStateForRole — ADMIN trả nguyên vẹn,
// SALES chỉ ẩn đúng các số lời/vốn/tồn, giữ số đếm + tiền thu:
//  - ẨN: grossProfit / netProfit / vonBan / stockValue (cả incoming lẫn
//    merged) — lời = doanh thu − vốn nên chỉ cần lộ 1 trong 2 là lộ lời.
//  - GIỮ: diffs (chỉ số đếm món/đơn/phiếu/dòng tiền), revenue, thu, chiCash,
//    allTimeBalance, debtTotal, reconciled, refunded/partialOrderCount —
//    SALES đã thấy giá bán, dòng tiền, công nợ qua getState.
//  - Ngoại lệ pin/linh_kien của luật cũ chỉ áp cho cost TỪNG món trong
//    getState/export (xem filterStateForRole); preview chỉ có số tổng hợp,
//    không có cost từng món nên không có gì để giữ — số tổng hợp lời/vốn
//    ẩn hết. File SALES tự xuất vẫn giữ cost pin/linh_kien như cũ.
//  - File scope "kho" (ADMIN xuất, đủ vốn) mà SALES xem trước cũng bị lọc
//    ở đây, vì lọc tính trên số đã tính xong, không phụ thuộc scope file.
export function filterPreviewForRole(
  preview: BackupReconciliationPreview,
  role: string | undefined | null,
): BackupReconciliationPreview {
  if (role === "ADMIN") return preview;
  return {
    ...preview,
    incomingFinancials: {
      ...preview.incomingFinancials,
      grossProfit: 0,
      netProfit: 0,
      vonBan: 0,
      stockValue: 0,
    },
    mergedFinancials: {
      ...preview.mergedFinancials,
      grossProfit: 0,
      netProfit: 0,
      stockValue: 0,
    },
  };
}

async function saveStoreState(next: StoreDataset, storeKey = DEFAULT_STORE_KEY): Promise<StoreDataset> {
  const expectedRev = toIntVnd(next.rev, 0);
  const bumped: StoreDataset = { ...next, rev: expectedRev + 1 };
  if (saveStoreStateTestHook) return saveStoreStateTestHook(bumped, storeKey);
  const db = await getDb();
  if (db) {
    try {
      const result = await db
        .update(tmStoreState)
        .set({ rev: bumped.rev, payloadJson: JSON.stringify(bumped) })
        .where(and(eq(tmStoreState.storeKey, storeKey), eq(tmStoreState.rev, expectedRev)));
      const affectedRows = Number(
        (result as any)?.affectedRows ?? (Array.isArray(result) ? (result as any)[0]?.affectedRows : 0) ?? 0,
      );
      if (!result || affectedRows !== 1) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Dữ liệu đã thay đổi trên thiết bị khác. Vui lòng bấm Làm mới rồi thao tác lại.",
        });
      }
      memoryState = bumped;
      return bumped;
    } catch (err) {
      console.error("[TiemMayStore] DB write failed:", err);
      throw err;
    }
  }
  // Chế độ không có DATABASE_URL chỉ dành cho local/demo; vẫn giữ hành vi memory.
  memoryState = bumped;
  return bumped;
}

// --- Chống spam nháp khách (checker NO-GO 26/12, N1) ---
// Ngưỡng chọn rộng hơn nhu cầu tiệm thật nhiều lần để không chặn oan khách
// dùng chung mạng tiệm: 1 SĐT tối đa 3 yêu cầu đang chờ (mua + sửa cộng
// chung), toàn tiệm tối đa 100 yêu cầu đang chờ, nháp chờ quá 7 ngày tự
// hết hạn (đổi trạng thái expired, KHÔNG xóa lịch sử). Khách thật gửi 1-2
// yêu cầu rồi tiệm xác nhận/bỏ qua là hết chờ nên không chạm trần.
export const BOT_DRAFT_MAX_OPEN_PER_PHONE = 3;
export const BOT_DRAFT_MAX_OPEN_TOTAL = 100;
export { BOT_DRAFT_EXPIRE_MS };
/** Trần số lượng 1 dòng nhóm không quản tồn (cường lực/SIM/dịch vụ). */
export const BOT_DRAFT_MAX_QTY_NON_TRACKED = 20;

const botPhoneDigits = (phone: string | undefined) => String(phone ?? "").replace(/\D/g, "");

export function isBotDraftExpired(draft: { status: string; createdAt: number }, now = Date.now()): boolean {
  return draft.status === "expired" || (draft.status === "open" && now - draft.createdAt > BOT_DRAFT_EXPIRE_MS);
}

/** Quét hết hạn nháp chờ quá 7 ngày + kiểm trần trước khi tạo nháp MỚI.
 * Retry duplicate không qua đây (đã trả nháp cũ trước), cập nhật nháp open
 * sẵn có cũng không tính thêm. Ném lỗi tiếng Việt khi chạm trần. */
function assertBotDraftCapacity(state: StoreDataset, customerPhone: string, now: number): void {
  state.botDrafts = state.botDrafts ?? [];
  state.botTicketDrafts = state.botTicketDrafts ?? [];
  for (const d of [...state.botDrafts, ...state.botTicketDrafts]) {
    if (d.status === "open" && now - d.createdAt > BOT_DRAFT_EXPIRE_MS) {
      d.status = "expired";
      d.updatedAt = now;
    }
  }
  const open = [...state.botDrafts, ...state.botTicketDrafts].filter((d) => d.status === "open");
  const digits = botPhoneDigits(customerPhone);
  if (digits && open.filter((d) => botPhoneDigits(d.customerPhone) === digits).length >= BOT_DRAFT_MAX_OPEN_PER_PHONE) {
    throw new Error("Số điện thoại này đang có 3 yêu cầu chờ tiệm xác nhận. Anh/chị chờ tiệm liên hệ, hoặc gọi trực tiếp cho tiệm.");
  }
  if (open.length >= BOT_DRAFT_MAX_OPEN_TOTAL) {
    throw new Error("Tiệm đang có quá nhiều yêu cầu chờ xác nhận. Anh/chị gọi trực tiếp cho tiệm hoặc thử lại sau.");
  }
}

/** Nháp giỏ Bot riêng (26/12, staging): Bot chỉ gửi productId/SKU/số lượng;
 * server tra lại tên/giá/tồn từ kho, tính tổng, ghi vào dataset chung để
 * Windows/APK nhận diện. Chưa trừ kho, chưa ghi quỹ, chưa tạo nợ/đơn.
 * Idempotent theo idempotencyKey; cùng key khác nội dung bị chặn. */
export async function saveBotCartDraft(input: {
  draftId?: string;
  idempotencyKey: string;
  items: Array<{ productId: string; sku?: string; qty: number }>;
  customerName?: string;
  customerPhone?: string;
  cartSessionId?: string;
}): Promise<{ state: StoreDataset; draft: BotCartDraft; duplicate: boolean }> {
  return withStoreLock(async () => {
    const key = String(input.idempotencyKey || "").trim();
    if (!key) throw new Error("Thiếu khóa chống trùng của nháp giỏ Bot.");
    if (!input.items.length) throw new Error("Nháp giỏ Bot đang trống.");
    const state = structuredClone(await loadStoreState());
    state.botDrafts = state.botDrafts ?? [];
    const customerName = cleanBotText(input.customerName, 120);
    const customerPhone = cleanBotText(input.customerPhone, 32);
    const cartSessionId = cleanBotText(input.cartSessionId, 128);
    const oldSig = input.items.map((i) => `${i.productId}x${toIntVnd(i.qty)}`).sort().join("|");
    const sig = JSON.stringify({ items: oldSig, customerName, customerPhone, cartSessionId });
    // 26/12 checker Vừa 2: cập nhật nháp không được ghi đè idempotencyKey.
    // Mọi khóa từng gửi nằm trong keyHistory kèm vân tay nội dung lúc gửi;
    // retry khóa cũ (kể cả sau khi nháp đã cập nhật bằng khóa mới) trả đúng
    // nháp cũ duplicate=true, không tạo nháp open thứ hai. Cùng khóa mà
    // nội dung khác vân tay đã ghi thì vẫn chặn.
    const keyHistoryOf = (d: BotCartDraft) =>
      d.keyHistory?.length
        ? d.keyHistory
        : [{ key: d.idempotencyKey, sig: d.items.map((i) => `${i.productId}x${i.qty}`).sort().join("|") }];
    for (const d of state.botDrafts) {
      const hit = keyHistoryOf(d).find((h) => h.key === key);
      if (!hit) continue;
      if (hit.sig !== sig && hit.sig !== oldSig) throw new Error("Khóa chống trùng đã dùng cho nháp giỏ khác. Hãy tạo nháp mới.");
      if (input.draftId && input.draftId !== d.id) {
        throw new Error("Khóa chống trùng đã dùng cho nháp giỏ khác. Hãy tạo nháp mới.");
      }
      return { state, draft: d, duplicate: true };
    }
    // Trần chống spam chỉ áp khi tạo nháp mới; cập nhật nháp open sẵn có
    // (draftId) không tính thêm. Quét hết hạn chạy kèm tại đây.
    const updatingOpen = input.draftId
      ? state.botDrafts.some((d) => d.id === input.draftId && d.status === "open")
      : false;
    if (!updatingOpen) assertBotDraftCapacity(state, customerPhone, Date.now());
    const merged = new Map<string, number>();
    for (const it of input.items) {
      const qty = toIntVnd(it.qty);
      if (qty <= 0) throw new Error("Số lượng trong nháp giỏ Bot phải lớn hơn 0.");
      merged.set(it.productId, (merged.get(it.productId) ?? 0) + qty);
    }
    const items: BotCartDraft["items"] = [];
    for (const [productId, qty] of merged) {
      const prod = state.products.find((x) => x.id === productId);
      if (!prod) throw new Error("Không tìm thấy SKU trong danh mục app chính. Bot không tự đoán sản phẩm.");
      const req = input.items.find((i) => i.productId === productId);
      if (req?.sku && prod.sku && req.sku.trim().toUpperCase() !== prod.sku.trim().toUpperCase()) {
        throw new Error("SKU Bot gửi không khớp sản phẩm trong app chính.");
      }
      if (!["phu_kien", "cuong_luc", "sim", "dich_vu"].includes(prod.kind)) {
        throw new Error(`"${prod.name}" không thuộc nhóm bán nhanh của Bot. Hãy bán qua luồng app chính.`);
      }
      if (!isProductSellable(prod) || prod.price <= 0) throw new Error(`"${prod.name}" chưa bán được trong Bán nhanh.`);
      if (isStockTracked(prod.kind) && qty > toIntVnd(prod.qty)) {
        throw new Error(`"${prod.name}" chỉ còn ${prod.qty} trong kho.`);
      }
      if (!isStockTracked(prod.kind) && qty > BOT_DRAFT_MAX_QTY_NON_TRACKED) {
        throw new Error(`"${prod.name}" mỗi yêu cầu tối đa ${BOT_DRAFT_MAX_QTY_NON_TRACKED} món. Anh/chị cần nhiều hơn thì gọi trực tiếp cho tiệm.`);
      }
      items.push({ productId: prod.id, sku: prod.sku || "", name: prod.name, kind: prod.kind, qty, price: toIntVnd(prod.price) });
    }
    const now = Date.now();
    const existing = input.draftId ? state.botDrafts.find((d) => d.id === input.draftId && d.status === "open") : undefined;
    const draft: BotCartDraft = existing ?? {
      id: makeId("botdraft"), idempotencyKey: key, keyHistory: [], source: "bot-rieng", status: "open",
      items: [], total: 0, orderId: null, createdAt: now, updatedAt: now,
    };
    // Giữ nguyên idempotencyKey gốc; khóa lần cập nhật này chỉ ghi thêm
    // vào keyHistory để retry khóa cũ/mới đều nhận diện đúng một nháp.
    draft.keyHistory = [...keyHistoryOf(draft).filter((h) => h.key !== key), { key, sig }];
    draft.items = items;
    if (customerName) draft.customerName = customerName;
    if (customerPhone) draft.customerPhone = customerPhone;
    if (cartSessionId) draft.cartSessionId = cartSessionId;
    draft.paid = 0;
    draft.total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    draft.updatedAt = now;
    if (!existing) state.botDrafts.push(draft);
    const saved = await saveStoreState(state);
    return { state: saved, draft: (saved.botDrafts ?? []).find((d) => d.id === draft.id) ?? draft, duplicate: false };
  });
}


// ============================================================================
// APP KHÁCH RIÊNG (26/12): catalog/templates/nháp phiếu/ảnh sản phẩm.
// Khách không dùng token nhân viên, không thấy vốn/lời/dữ liệu khách khác.
// Mọi giá/tồn server tra lại từ kho; nháp chưa trừ kho/ghi quỹ/tạo nợ.
// ============================================================================

/** Làm sạch chữ khách gửi: bỏ ký tự điều khiển, cắt độ dài. Render phía
 * app chính bằng <Text>/escapeHtml nên injection chỉ còn là chữ thường. */
export function cleanBotText(value: unknown, maxLen: number): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function botPhoneError(phone: string): string | null {
  // SĐT tùy chọn: để trống là hợp lệ; đã ghi thì phải đúng 9-11 số.
  if (!phone.trim()) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 11) return "Số điện thoại chưa đúng. Anh/chị sửa lại hoặc để trống.";
  return null;
}

const BOT_CATALOG_KINDS = ["phu_kien", "cuong_luc", "sim", "dich_vu"];
const IMAGE_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export interface BotCatalogItem {
  productId: string; sku: string; name: string; price: number;
  /** Tồn thật của nhóm quản tồn; null = không quản tồn (cường lực/SIM/dịch
   * vụ) — Bot hiện "Còn hàng", tuyệt đối không bịa số tồn. */
  stock: number | null;
  kind: string; desc: string;
  image: { uri: string; width: number; height: number; mimeType: string; byteSize: number; updatedAt: string } | null;
}

/** Danh mục khách: chỉ nhóm bán nhanh thu đủ 100%, giá khách + tồn + ảnh.
 * Tuyệt đối không vốn/lời/IMEI/ghi chú nội bộ. Hết tồn vẫn hiện để khách
 * biết, Bot chặn thêm giỏ. */
export function botCatalogFromState(state: StoreDataset): BotCatalogItem[] {
  return state.products
    .filter((p) => BOT_CATALOG_KINDS.includes(p.kind) && toIntVnd(p.price) > 0 && p.status !== "da_ban" && p.sku?.trim())
    .map((p) => ({
      productId: p.id,
      sku: p.sku,
      name: p.name,
      price: toIntVnd(p.price),
      stock: isStockTracked(p.kind) ? Math.max(0, toIntVnd(p.qty)) : null,
      kind: p.kind,
      desc: "Thu đủ 100% khi tiệm xác nhận.",
      image: p.image
        ? {
            uri: `/api/bot/product-images/${encodeURIComponent(p.id)}.${IMAGE_EXT[p.image.mimeType] ?? "jpg"}?v=${p.image.updatedAt}`,
            width: p.image.width, height: p.image.height,
            mimeType: p.image.mimeType, byteSize: p.image.byteSize,
            updatedAt: new Date(p.image.updatedAt).toISOString(),
          }
        : null,
    }));
}

export type BotRepairTemplate = BotTicketDraft["template"];

/** Hạng mục sửa + giá dự kiến từ kho thật: pin/linh kiện còn tồn, giá
 * khách hiện tại; tiền công/BH tiệm xác nhận khi tiếp nhận (không bịa
 * giá công, không mặc định bảo hành). */
export function botRepairTemplatesFromState(state: StoreDataset): BotRepairTemplate[] {
  const templates: BotRepairTemplate[] = [{
    id: "kiem-tra",
    label: "Kiểm tra máy — tiệm báo giá sau khi kiểm tra",
    parts: [], labor: 0, discount: 0,
    warranty: "Tiệm xác nhận khi tiếp nhận", test: "Tiệm xác nhận khi tiếp nhận",
  }];
  for (const p of state.products) {
    if ((p.kind !== "pin" && p.kind !== "linh_kien") || toIntVnd(p.price) <= 0) continue;
    if (toIntVnd(p.qty) <= 0 || p.status === "da_ban") continue;
    templates.push({
      id: `${p.kind === "pin" ? "pin" : "lk"}:${p.id}`,
      label: p.kind === "pin" ? `Thay pin ${p.model || p.name}` : p.name,
      parts: [{ sku: p.sku || "", name: p.name, where: "trong kho", price: toIntVnd(p.price), productId: p.id }],
      labor: 0, discount: 0,
      warranty: "Tiệm xác nhận khi tiếp nhận", test: "Tiệm xác nhận khi tiếp nhận",
    });
  }
  return templates;
}

export async function createBotTicketDraft(input: {
  idempotencyKey: string;
  customerName: string; customerPhone: string; model: string; imei?: string;
  fault: string; condition?: string; templateId: string;
}): Promise<{ draft: BotTicketDraft; duplicate: boolean }> {
  return withStoreLock(async () => {
    const key = cleanBotText(input.idempotencyKey, 128);
    if (!key) throw new Error("Thiếu khóa chống trùng của phiếu nháp.");
    const customerName = cleanBotText(input.customerName, 120);
    const customerPhone = cleanBotText(input.customerPhone, 32);
    const model = cleanBotText(input.model, 120);
    const imei = cleanBotText(input.imei, 64);
    const fault = cleanBotText(input.fault, 1000);
    const condition = cleanBotText(input.condition, 1000);
    const templateId = cleanBotText(input.templateId, 128);
    // Tên/SĐT phiếu tùy chọn; đời máy + lỗi mới là nội dung bắt buộc.
    const phoneErr = botPhoneError(customerPhone);
    if (phoneErr) throw new Error(phoneErr);
    if (!model) throw new Error("Anh/chị ghi tên/mã máy cần sửa.");
    if (!fault) throw new Error("Anh/chị mô tả lỗi của máy.");
    const sig = JSON.stringify({ customerName, customerPhone, model, imei, fault, condition, templateId });
    const state = structuredClone(await loadStoreState());
    state.botTicketDrafts = state.botTicketDrafts ?? [];
    for (const d of state.botTicketDrafts) {
      const hit = (d.keyHistory?.length ? d.keyHistory : [{ key: d.idempotencyKey, sig }]).find((h) => h.key === key);
      if (!hit) continue;
      if (hit.sig !== sig) throw new Error("Khóa chống trùng đã dùng cho phiếu nháp khác. Hãy tạo phiếu mới.");
      return { draft: d, duplicate: true };
    }
    assertBotDraftCapacity(state, customerPhone, Date.now());
    const template = botRepairTemplatesFromState(state).find((t) => t.id === templateId);
    if (!template) throw new Error("Hạng mục sửa không còn trong danh mục app chính. Anh/chị chọn lại hạng mục.");
    const subtotal = template.parts.reduce((s, x) => s + toIntVnd(x.price), 0) + toIntVnd(template.labor);
    const now = Date.now();
    const draft: BotTicketDraft = {
      id: makeId("botticket"), idempotencyKey: key, keyHistory: [{ key, sig }],
      source: "bot-rieng", status: "open",
      customerName, customerPhone, model, imei, fault, condition, templateId,
      template, subtotal, total: Math.max(0, subtotal - toIntVnd(template.discount)), paid: 0,
      ticketId: null, createdAt: now, updatedAt: now,
    };
    state.botTicketDrafts.push(draft);
    const saved = await saveStoreState(state);
    return { draft: (saved.botTicketDrafts ?? []).find((d) => d.id === draft.id) ?? draft, duplicate: false };
  });
}

/** Anh/nhân viên xác nhận phiếu nháp khách → lưu phiếu thật một lần.
 * Bấm đúp/retry trả lại đúng phiếu đã tạo. Chưa thu tiền/trừ kho ở bước
 * này (kho trừ khi trả máy qua giỏ như phiếu thường). */
export async function confirmBotTicketDraft(input: { draftId: string }): Promise<{ state: StoreDataset; ticket: RepairTicket; duplicate: boolean }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const draft = (state.botTicketDrafts ?? []).find((d) => d.id === input.draftId);
    if (!draft) throw new Error("Không tìm thấy phiếu nháp của khách.");
    if (draft.status === "consumed" && draft.ticketId) {
      const done = state.tickets.find((t) => t.id === draft.ticketId);
      if (done) return { state, ticket: done, duplicate: true };
    }
    if (draft.status !== "open") throw new Error("Phiếu nháp này đã được xử lý, không lưu lại.");
    if (isBotDraftExpired(draft)) throw new Error("Phiếu nháp này đã hết hạn chờ quá 7 ngày. Hãy bỏ qua và nhờ khách gửi lại yêu cầu mới.");
    const parts: TicketPart[] = draft.template.parts.map((part) => {
      const prod = part.productId ? state.products.find((x) => x.id === part.productId) : undefined;
      if (part.productId && !prod) throw new Error(`Linh kiện "${part.name}" không còn trong kho. Hãy kiểm tra lại trước khi lưu phiếu.`);
      if (prod && isStockTracked(prod.kind) && toIntVnd(prod.qty) <= 0) {
        throw new Error(`Linh kiện "${prod.name}" đã hết tồn. Hãy kiểm tra lại trước khi lưu phiếu.`);
      }
      return {
        id: makeId("tp"), name: prod?.name ?? part.name,
        cost: prod ? Math.max(0, toIntVnd(prod.cost)) : 0,
        // Pin/linh kiện kho: giá khách lấy từ kho hiện tại; ngoài kho giữ giá dự kiến đã báo.
        sale: prod ? Math.max(0, toIntVnd(prod.price)) : Math.max(0, toIntVnd(part.price)),
        productId: prod?.id ?? null, src: prod ? "kho" : "ngoai",
      };
    });
    const laborFee = Math.max(0, toIntVnd(draft.template.labor));
    const discount = Math.max(0, toIntVnd(draft.template.discount));
    const subtotal = parts.reduce((s, x) => s + x.sale, 0) + laborFee;
    if (discount > subtotal) throw new Error("Giảm giá lớn hơn tổng phiếu, không lưu được.");
    const ticket: RepairTicket = {
      id: makeId("tkt"), date: todayYmd(), createdAt: Date.now(), status: "nhan_may",
      model: draft.model, imei: draft.imei, color: "",
      customerName: draft.customerName, customerPhone: draft.customerPhone,
      intake: draft.fault,
      note: `Yêu cầu từ app khách${draft.condition ? ` · Tình trạng: ${draft.condition}` : ""} · Hạng mục: ${draft.template.label} · Bảo hành/bao test: tiệm xác nhận khi tiếp nhận`,
      partsNote: parts.map((x) => `${x.src === "kho" ? "[Kho]" : "[Ngoài]"} ${x.name}`).join(", "),
      unlockPassword: "", conditionTags: [], accessories: [],
      repairDirection: draft.template.label, parts, laborFee,
      discount: discount || undefined, costTotal: ticketPartsCost(parts),
      price: subtotal - discount, costBasisTotal: subtotal - discount,
      warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
      returnDate: null, paidAt: null, expectedReturnDate: null,
      method: "tien_mat", rev: 1,
    };
    state.tickets.push(ticket);
    draft.status = "consumed";
    draft.ticketId = ticket.id;
    draft.updatedAt = Date.now();
    const saved = await saveStoreState(state);
    return { state: saved, ticket: saved.tickets.find((t) => t.id === ticket.id) ?? ticket, duplicate: false };
  });
}

export async function cancelBotDraft(input: { draftId: string; kind: "order" | "ticket" }): Promise<{ state: StoreDataset }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const list = input.kind === "order" ? (state.botDrafts ?? []) : (state.botTicketDrafts ?? []);
    const draft = list.find((d) => d.id === input.draftId);
    if (!draft) throw new Error("Không tìm thấy yêu cầu của khách.");
    if (draft.status === "open") {
      draft.status = "cancelled";
      draft.updatedAt = Date.now();
      return { state: await saveStoreState(state) };
    }
    return { state };
  });
}

// --- Ảnh sản phẩm: server kiểm cấu trúc ảnh thật sâu (V3 26/12), không tin mime khai ---
export const PRODUCT_IMAGE_MAX_BYTES = 1_500_000;
export const PRODUCT_IMAGE_MAX_EDGE = 1200;

const PNG_CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function pngCrc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = PNG_CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const IMAGE_NOT_REAL = "Chỉ nhận ảnh JPG, PNG hoặc WebP thật. File SVG/HTML/script/ảnh hỏng bị chặn.";

/** PNG thật: duyệt hết chunk, CRC từng chunk, bắt buộc IHDR đầu + IDAT +
 * IEND đúng cuối file (không đuôi script), giải nén IDAT kiểm đúng số
 * byte scanline + filter byte. Header giả/polyglot bị chặn (V3 26/12). */
function parsePngDeep(bytes: Buffer): { width: number; height: number } {
  let off = 8;
  let width = 0; let height = 0; let bitDepth = 0; let colorType = -1; let interlace = 0;
  let seenIhdr = false; let seenPlte = false; let seenIend = false;
  const idat: Buffer[] = [];
  while (off < bytes.length) {
    if (off + 12 > bytes.length) throw new Error(IMAGE_NOT_REAL);
    const len = bytes.readUInt32BE(off);
    const type = bytes.subarray(off + 4, off + 8).toString("ascii");
    if (!/^[A-Za-z]{4}$/.test(type) || off + 12 + len > bytes.length) throw new Error(IMAGE_NOT_REAL);
    const data = bytes.subarray(off + 8, off + 8 + len);
    if (bytes.readUInt32BE(off + 8 + len) !== pngCrc32(bytes.subarray(off + 4, off + 8 + len))) {
      throw new Error(IMAGE_NOT_REAL);
    }
    if (!seenIhdr && type !== "IHDR") throw new Error(IMAGE_NOT_REAL);
    if (type === "IHDR") {
      if (seenIhdr || len !== 13) throw new Error(IMAGE_NOT_REAL);
      seenIhdr = true;
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
      const channels: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
      const depths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!width || !height || !(colorType in channels) || !depths[colorType].includes(bitDepth)
        || data[10] !== 0 || data[11] !== 0 || interlace > 1) throw new Error(IMAGE_NOT_REAL);
    } else if (type === "PLTE") {
      seenPlte = true;
    } else if (type === "IDAT") {
      idat.push(Buffer.from(data));
    } else if (type === "IEND") {
      if (len !== 0 || off + 12 !== bytes.length) throw new Error(IMAGE_NOT_REAL);
      seenIend = true;
    }
    off += 12 + len;
  }
  if (!seenIhdr || !seenIend || !idat.length || (colorType === 3 && !seenPlte)) throw new Error(IMAGE_NOT_REAL);
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[colorType];
  const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
  const expected = (rowBytes + 1) * height;
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idat), { maxOutputLength: expected + height * 8 + 4096 });
  } catch {
    throw new Error(IMAGE_NOT_REAL);
  }
  if (interlace === 0) {
    if (raw.length !== expected) throw new Error(IMAGE_NOT_REAL);
    for (let y = 0; y < height; y++) if (raw[y * (rowBytes + 1)] > 4) throw new Error(IMAGE_NOT_REAL);
  } else if (!raw.length) {
    throw new Error(IMAGE_NOT_REAL);
  }
  return { width, height };
}

/** JPEG thật: duyệt marker/segment đúng độ dài, bắt buộc SOF + DQT + DHT +
 * SOS có dữ liệu scan, EOI đúng cuối file. Header-only/file cụt/đuôi
 * script bị chặn (V3 26/12). */
function parseJpegDeep(bytes: Buffer): { width: number; height: number } {
  let off = 2;
  let width = 0; let height = 0;
  let seenSof = false; let seenDqt = false; let seenDht = false; let scanBytes = 0;
  while (off < bytes.length) {
    if (bytes[off] !== 0xff) throw new Error(IMAGE_NOT_REAL);
    let markerAt = off + 1;
    while (markerAt < bytes.length && bytes[markerAt] === 0xff) markerAt += 1;
    if (markerAt >= bytes.length) throw new Error(IMAGE_NOT_REAL);
    const marker = bytes[markerAt];
    off = markerAt + 1;
    if (marker === 0xd9) { // EOI phải là 2 byte cuối file
      if (off !== bytes.length || !seenSof || !seenDqt || !seenDht || scanBytes <= 0) {
        throw new Error(IMAGE_NOT_REAL);
      }
      return { width, height };
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      throw new Error(IMAGE_NOT_REAL);
    }
    if (off + 2 > bytes.length) throw new Error(IMAGE_NOT_REAL);
    const len = bytes.readUInt16BE(off);
    if (len < 2 || off + len > bytes.length) throw new Error(IMAGE_NOT_REAL);
    const seg = bytes.subarray(off + 2, off + len);
    if (marker >= 0xc0 && marker <= 0xc2) { // SOF0/1/2
      if (seg.length < 6) throw new Error(IMAGE_NOT_REAL);
      height = seg.readUInt16BE(1); width = seg.readUInt16BE(3);
      if (!width || !height) throw new Error(IMAGE_NOT_REAL);
      seenSof = true;
    } else if (marker === 0xdb) seenDqt = true;
    else if (marker === 0xc4) seenDht = true;
    off += len;
    if (marker === 0xda) { // SOS: quét entropy tới marker kế tiếp/EOI
      if (!seenSof) throw new Error(IMAGE_NOT_REAL);
      let i = off;
      let ended = false;
      while (i < bytes.length) {
        if (bytes[i] !== 0xff) { scanBytes += 1; i += 1; continue; }
        if (i + 1 >= bytes.length) throw new Error(IMAGE_NOT_REAL);
        const next = bytes[i + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) { scanBytes += 2; i += 2; continue; }
        if (next === 0xff) { i += 1; continue; }
        off = i;
        ended = true;
        break;
      }
      if (!ended) throw new Error(IMAGE_NOT_REAL);
    }
  }
  throw new Error(IMAGE_NOT_REAL);
}

/** WebP thật: RIFF size khớp đúng độ dài file, duyệt chunk đúng biên +
 * padding, bắt buộc chunk ảnh VP8/VP8L (VP8X một mình chưa đủ), kích
 * thước canvas khớp chunk ảnh, không đuôi thừa (V3 26/12). */
function parseWebpDeep(bytes: Buffer): { width: number; height: number } {
  if (bytes.readUInt32LE(4) !== bytes.length - 8) throw new Error(IMAGE_NOT_REAL);
  let off = 12;
  let canvasW = 0; let canvasH = 0; let width = 0; let height = 0; let seenImage = false;
  let first = true;
  while (off < bytes.length) {
    if (off + 8 > bytes.length) throw new Error(IMAGE_NOT_REAL);
    const type = bytes.subarray(off, off + 4).toString("ascii");
    const size = bytes.readUInt32LE(off + 4);
    const dataAt = off + 8;
    if (dataAt + size > bytes.length) throw new Error(IMAGE_NOT_REAL);
    const data = bytes.subarray(dataAt, dataAt + size);
    if (first && !["VP8X", "VP8 ", "VP8L"].includes(type)) throw new Error(IMAGE_NOT_REAL);
    first = false;
    if (type === "VP8X") {
      if (size < 10) throw new Error(IMAGE_NOT_REAL);
      canvasW = 1 + (data[4] | (data[5] << 8) | (data[6] << 16));
      canvasH = 1 + (data[7] | (data[8] << 8) | (data[9] << 16));
    } else if (type === "VP8 ") {
      if (size < 10 || (data[0] & 1) !== 0 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) {
        throw new Error(IMAGE_NOT_REAL);
      }
      width = data.readUInt16LE(6) & 0x3fff;
      height = data.readUInt16LE(8) & 0x3fff;
      seenImage = true;
    } else if (type === "VP8L") {
      if (size < 5 || data[0] !== 0x2f) throw new Error(IMAGE_NOT_REAL);
      const b = data.readUInt32LE(1);
      width = 1 + (b & 0x3fff);
      height = 1 + ((b >> 14) & 0x3fff);
      seenImage = true;
    }
    off = dataAt + size + (size % 2);
  }
  if (off !== bytes.length || !seenImage || !width || !height) throw new Error(IMAGE_NOT_REAL);
  if (canvasW && (canvasW !== width || canvasH !== height)) throw new Error(IMAGE_NOT_REAL);
  return { width, height };
}

export function parseProductImage(bytes: Buffer, declaredMime: string): { mimeType: "image/jpeg" | "image/png" | "image/webp"; width: number; height: number } {
  if (bytes.length < 12 || bytes.length > PRODUCT_IMAGE_MAX_BYTES) {
    throw new Error("Ảnh phải từ 1 byte đến 1,5MB sau khi nén.");
  }
  let mimeType: "image/jpeg" | "image/png" | "image/webp" | null = null;
  let width = 0; let height = 0;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    mimeType = "image/jpeg";
    ({ width, height } = parseJpegDeep(bytes));
  } else if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    mimeType = "image/png";
    ({ width, height } = parsePngDeep(bytes));
  } else if (bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    mimeType = "image/webp";
    ({ width, height } = parseWebpDeep(bytes));
  }
  if (!mimeType) throw new Error(IMAGE_NOT_REAL);
  if (declaredMime && declaredMime.toLowerCase() !== mimeType) {
    throw new Error("Định dạng ảnh khai báo không khớp nội dung file.");
  }
  if (!width || !height || width > PRODUCT_IMAGE_MAX_EDGE || height > PRODUCT_IMAGE_MAX_EDGE) {
    throw new Error("Ảnh phải nén/resize tối đa 1200px trước khi lưu.");
  }
  return { mimeType, width, height };
}

export async function setProductImage(input: {
  productId: string;
  image: { mimeType: string; dataBase64: string } | null;
  actor: string;
}): Promise<{ state: StoreDataset; product: Product }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const product = state.products.find((p) => p.id === input.productId);
    if (!product) throw new Error("Không tìm thấy sản phẩm để gắn ảnh.");
    const now = Date.now();
    if (input.image === null) {
      product.image = null;
    } else {
      const base64 = String(input.image.dataBase64 || "").replace(/\s/g, "");
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
        throw new Error("Dữ liệu ảnh không hợp lệ.");
      }
      const bytes = Buffer.from(base64, "base64");
      const parsed = parseProductImage(bytes, input.image.mimeType);
      product.image = {
        mimeType: parsed.mimeType, width: parsed.width, height: parsed.height,
        byteSize: bytes.length, dataBase64: base64, updatedAt: now, updatedBy: input.actor,
      };
    }
    product.rev += 1;
    product.updatedAt = now;
    state.tomb = {
      ...(state.tomb ?? {}),
      [`audit_product_image:${product.id}:${now}`]: JSON.stringify({
        actor: input.actor, action: input.image === null ? "delete" : "set",
        sku: product.sku, byteSize: product.image?.byteSize ?? 0,
        mimeType: product.image?.mimeType ?? null, at: now,
      }),
    };
    const saved = await saveStoreState(state);
    return { state: saved, product: saved.products.find((p) => p.id === product.id) ?? product };
  });
}

export async function createPreRestoreSnapshot(
  current: StoreDataset,
  reason: string,
  storeKey = DEFAULT_STORE_KEY,
): Promise<{ id: string; createdAt: number }> {
  const id = makeId("snap");
  const createdAt = Date.now();
  const summary = {
    products: current.products.length,
    orders: current.orders.length,
    tickets: current.tickets.length,
    cash: current.cash.length,
    botDrafts: (current.botDrafts ?? []).length,
    botTicketDrafts: (current.botTicketDrafts ?? []).length,
  };
  memorySnapshots = [
    { id, reason, rev: current.rev, summary, dataset: structuredClone(current), createdAt },
    ...memorySnapshots,
  ].slice(0, 15);

  const db = await getDb();
  if (db) {
    try {
      await db.insert(tmRestoreSnapshots).values({
        id,
        storeKey,
        reason: reason.slice(0, 155),
        rev: current.rev,
        summaryJson: JSON.stringify(summary),
        payloadJson: JSON.stringify(current),
      });
    } catch (err) {
      console.warn("[TiemMayStore] Snapshot write fallback:", err);
    }
  }
  return { id, createdAt };
}

export async function listPreRestoreSnapshots(storeKey = DEFAULT_STORE_KEY): Promise<
  Array<{
    id: string;
    reason: string;
    rev: number;
    summary: { products: number; orders: number; tickets: number; cash: number; botDrafts: number; botTicketDrafts: number };
    createdAt: number;
  }>
> {
  const db = await getDb();
  if (db) {
    try {
      const rows = await db
        .select({
          id: tmRestoreSnapshots.id,
          reason: tmRestoreSnapshots.reason,
          rev: tmRestoreSnapshots.rev,
          summaryJson: tmRestoreSnapshots.summaryJson,
          createdAt: tmRestoreSnapshots.createdAt,
        })
        .from(tmRestoreSnapshots)
        .where(eq(tmRestoreSnapshots.storeKey, storeKey))
        .orderBy(desc(tmRestoreSnapshots.createdAt))
        .limit(15);
      return rows.map((r) => ({
        id: r.id,
        reason: r.reason,
        rev: r.rev,
        // Snapshot cũ chưa đếm nháp Bot -> 0, không vỡ danh sách.
        summary: { botDrafts: 0, botTicketDrafts: 0, ...JSON.parse(r.summaryJson) },
        createdAt: r.createdAt instanceof Date ? r.createdAt.getTime() : Date.now(),
      }));
    } catch (err) {
      console.warn("[TiemMayStore] Snapshot list fallback:", err);
    }
  }
  return memorySnapshots.map((s) => ({
    id: s.id,
    reason: s.reason,
    rev: s.rev,
    summary: s.summary,
    createdAt: s.createdAt,
  }));
}

export async function restoreFromSnapshotId(
  snapshotId: string,
  storeKey = DEFAULT_STORE_KEY,
): Promise<StoreDataset> {
  const current = await loadStoreState(storeKey);
  let target: StoreDataset | null = null;

  const db = await getDb();
  if (db) {
    try {
      const rows = await db
        .select()
        .from(tmRestoreSnapshots)
        .where(eq(tmRestoreSnapshots.id, snapshotId))
        .limit(1);
      if (rows.length > 0) {
        target = JSON.parse(rows[0].payloadJson) as StoreDataset;
      }
    } catch (err) {
      console.warn("[TiemMayStore] Snapshot load fallback:", err);
    }
  }
  if (!target) {
    const mem = memorySnapshots.find((s) => s.id === snapshotId);
    if (mem) target = structuredClone(mem.dataset);
  }
  if (!target) {
    throw new Error("Không tìm thấy bản chụp bảo vệ (snapshot) để hoàn tác.");
  }

  await createPreRestoreSnapshot(current, `Trước khi hoàn tác snapshot ${snapshotId}`, storeKey);
  // Snapshot cũ thiếu nháp Bot/ảnh SKU (30/12): giữ của hiện tại,
  // không để hoàn tác xóa yêu cầu khách/ảnh anh chụp. Snapshot mới
  // mang đủ dataset (structuredClone/JSON nguyên vẹn) nên dùng đúng nó.
  const curImageById = new Map(current.products.filter((x) => x.image).map((x) => [x.id, x.image]));
  const restored: StoreDataset = {
    ...target,
    products: (target.products ?? []).map((prod) =>
      prod.image === undefined && curImageById.has(prod.id)
        ? { ...prod, image: curImageById.get(prod.id) }
        : prod,
    ),
    botDrafts: target.botDrafts ?? current.botDrafts ?? [],
    botTicketDrafts: target.botTicketDrafts ?? current.botTicketDrafts ?? [],
    rev: current.rev,
  };
  return saveStoreState(restored, storeKey);
}

// ============================================================================
// NGHIỆP VỤ CỐT LÕI (ATOMIC MUTATIONS)
// ============================================================================

// ============================================================================
// PAYMENTEVENT / REFUNDEVENT (v6, 09/12) — GHI EVENT + DÒNG SỔ QUỸ 1:1
// PaymentEvent là nguồn tiền duy nhất; mỗi event sinh đúng 1 dòng cash nối
// bằng idemKey. Gọi 2 lần cùng idemKey không nhân đôi dòng cash.
// ============================================================================

function recordOrderPayment(
  state: StoreDataset,
  order: Order,
  input: { amount: number; method: PaymentMethod; ymd: string; note: string; operator?: string; idempotencyKey?: string; sourceType?: "cart" | "repair_ticket"; ticketId?: string },
): { event: PaymentEvent; cashId: string; deduped: boolean } {
  // L1 vòng 2 (10/12, sửa B1): chống trùng CHỈ dựa trên key tường minh của
  // client (cửa sổ 10 phút — retry cùng request). Không có key thì sinh key
  // duy nhất theo từng lần gọi (makeId) — key nội dung auto cũ
  // (`auto:<orderId>:<amount>:<method>:<ymd>`) đã bỏ vì nó nuốt mất 2 lần
  // thu/hoàn hợp lệ liên tiếp cùng số tiền trong 60 giây. Trùng key tường
  // minh → trả event cũ, không ghi thêm event/cash.
  const now = Date.now();
  const explicitKey = input.idempotencyKey?.trim() || "";
  const key = explicitKey || makeId("idem");
  if (explicitKey) {
    const dup = (order.paymentEvents ?? [])
      .filter((e) => e.idemKey === key && now - (e.timestamp ?? 0) < 10 * 60 * 1000 && now - (e.timestamp ?? 0) >= 0)
      .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))[0];
    if (dup) {
      const cashId = state.cash.find((c) => c.orderPaymentId === dup.paymentId)?.id ?? "";
      return { event: dup, cashId, deduped: true };
    }
  }
  const event: PaymentEvent = {
    paymentId: makeId("pe"),
    orderId: order.id,
    // 13/12 (thanh toán phiếu): tiền phiếu qua đơn link mang nguồn riêng
    // "repair_ticket" + ticketId để đối chiếu; đơn thuần giỏ là "cart".
    // Event cũ không có sourceType → suy ra "cart" (paymentEventSource).
    sourceType: input.sourceType ?? "cart",
    ticketId: input.ticketId,
    amount: toIntVnd(input.amount),
    paymentMethod: input.method,
    note: input.note,
    timestamp: now,
    operator: input.operator,
    idemKey: key,
  };
  order.paymentEvents = [...(order.paymentEvents ?? []), event];
  const idemKey = `pe:${event.paymentId}`;
  let cashId = state.cash.find((c) => c.idemKey === idemKey)?.id ?? "";
  if (!cashId) {
    cashId = makeId("cash");
    state.cash.push({
      id: cashId,
      kind: "thu",
      amount: event.amount,
      method: input.method,
      note: input.note,
      date: input.ymd,
      orderId: order.id,
      orderPaymentId: event.paymentId,
      idemKey,
      createdAt: event.timestamp,
    });
  }
  return { event, cashId, deduped: false };
}

// ===========================================================================
// recordTicketPayment (13/12, thanh toán phiếu) — 1 IMPLEMENTATION duy nhất
// cho tiền phiếu KHÔNG qua đơn: trả trước / phần vượt nợ của đơn link.
// Theo đúng mẫu recordOrderPayment: 1 PaymentEvent nguồn "repair_ticket" +
// đúng 1 dòng cash nối bằng idemKey `pe:<paymentId>`; gọi 2 lần cùng key
// tường minh (10 phút) không nhân đôi event/dòng cash.
// Event lưu trên phiếu (ticket.paymentEvents), KHÔNG lưu trên đơn — dòng
// cash phiếu KHÔNG mang orderId/orderPaymentId để `summarizeTicketPayment`
// (đường 1: dòng có ticketPaymentId; đường 2: phần chia từ đơn sống) và
// journal không đếm trùng. orderId trên event chỉ để đối chiếu.
// ===========================================================================
function recordTicketPayment(
  state: StoreDataset,
  ticket: RepairTicket,
  input: {
    amount: number;
    method: PaymentMethod;
    ymd: string;
    note: string;
    operator?: string;
    idempotencyKey?: string;
    linkedOrderId?: string | null;
  },
): { event: PaymentEvent; cashId: string; deduped: boolean } {
  const now = Date.now();
  const explicitKey = input.idempotencyKey?.trim() || "";
  const key = explicitKey || makeId("idem");
  if (explicitKey && hasRecentIdemKeyEvent(ticket.paymentEvents ?? [], key, now)) {
    const dup = (ticket.paymentEvents ?? [])
      .filter((e) => e.idemKey === key && now - (e.timestamp ?? 0) < 10 * 60 * 1000 && now - (e.timestamp ?? 0) >= 0)
      .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))[0];
    const cashId = state.cash.find((c) => c.ticketPaymentId === dup.paymentId)?.id ?? "";
    return { event: dup, cashId, deduped: true };
  }
  const amt = toIntVnd(input.amount);
  if (amt <= 0) throw new Error("Số tiền thu phải lớn hơn 0.");
  const event: PaymentEvent = {
    paymentId: makeId("pe"),
    orderId: input.linkedOrderId ?? "",
    sourceType: "repair_ticket",
    ticketId: ticket.id,
    amount: amt,
    paymentMethod: input.method,
    note: input.note,
    timestamp: now,
    operator: input.operator,
    idemKey: key,
  };
  ticket.paymentEvents = [...(ticket.paymentEvents ?? []), event];
  const idemKey = `pe:${event.paymentId}`;
  let cashId = state.cash.find((c) => c.idemKey === idemKey)?.id ?? "";
  if (!cashId) {
    cashId = makeId("cash_tp");
    state.cash.push({
      id: cashId,
      kind: "thu",
      amount: event.amount,
      method: input.method,
      note: input.note,
      date: input.ymd,
      ticketId: ticket.id,
      ticketPaymentId: event.paymentId,
      idemKey,
      createdAt: event.timestamp,
    });
  }
  return { event, cashId, deduped: false };
}

function recordOrderRefund(
  state: StoreDataset,
  order: Order,
  input: {
    amount: number;
    method: PaymentMethod;
    ymd: string;
    reason: string;
    kind: "cash" | "return";
    linkedReturnedItemId?: string | null;
    operator?: string;
    idempotencyKey?: string;
  },
): { event: RefundEvent; cashId: string; deduped: boolean } {
  const amt = toIntVnd(input.amount);
  if (amt <= 0) throw new Error("Số tiền hoàn phải lớn hơn 0.");
  // L1 vòng 2 (10/12, sửa B1): cùng luật như recordOrderPayment — chống
  // trùng CHỈ bằng key tường minh; không key thì key duy nhất theo lần gọi.
  const now = Date.now();
  const explicitKey = input.idempotencyKey?.trim() || "";
  const key = explicitKey || makeId("idem");
  if (explicitKey) {
    const dup = (order.refundEvents ?? [])
      .filter((e) => e.idemKey === key && now - (e.timestamp ?? 0) < 10 * 60 * 1000 && now - (e.timestamp ?? 0) >= 0)
      .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))[0];
    if (dup) {
      const cashId = state.cash.find((c) => c.idemKey === `re:${dup.refundId}`)?.id ?? "";
      return { event: dup, cashId, deduped: true };
    }
  }
  const event: RefundEvent = {
    refundId: makeId("re"),
    orderId: order.id,
    amount: amt,
    reason: input.reason,
    timestamp: now,
    operator: input.operator,
    kind: input.kind,
    linkedReturnedItemId: input.linkedReturnedItemId ?? null,
    idemKey: key,
  };
  order.refundEvents = [...(order.refundEvents ?? []), event];
  const idemKey = `re:${event.refundId}`;
  let cashId = state.cash.find((c) => c.idemKey === idemKey)?.id ?? "";
  if (!cashId) {
    cashId = makeId("cash_ref");
    state.cash.push({
      id: cashId,
      kind: "chi",
      amount: amt,
      method: input.method,
      note: input.reason,
      date: input.ymd,
      orderId: order.id,
      idemKey,
      createdAt: event.timestamp,
    });
  }
  return { event, cashId, deduped: false };
}

export async function checkoutOrder(input: {
  items: Array<{
    productId?: string | null;
    ticketId?: string | null;
    name?: string;
    price?: number;
    cost?: number;
    qty: number;
    warrantyId?: string;
  }>;
  customerName?: string;
  customerPhone?: string;
  method: PaymentMethod;
  note?: string;
  date?: string;
  discountMode?: DiscountMode;
  discountInput?: number;
  paidAmount?: number;
  dueDate?: string | null;
  /** L1 (13/12, N1): khóa chống checkout trùng — retry cùng key trong 10 phút trả lại đơn cũ. */
  idempotencyKey?: string;
  /** Nháp giỏ Bot riêng đi kèm giỏ này — checkout xong đánh dấu consumed cùng transaction. */
  botDraftId?: string;
  /** Người thao tác (router lấy từ tài khoản đăng nhập, không nhận từ client). */
  operator?: string;
}): Promise<{ state: StoreDataset; order: Order }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  if (!input.items.length) throw new Error("Giỏ hàng đang trống.");
  // Rà unslop 18/12: cùng 1 phiếu 2 dòng trong giỏ tính tiền 2 lần
  // (guard đơn sống chỉ thấy trạng thái trước checkout). Chặn trùng.
  const ticketLineIds = input.items.map((it) => it.ticketId).filter(Boolean);
  if (new Set(ticketLineIds).size !== ticketLineIds.length) {
    throw new Error("Phiếu sửa bị trùng trong giỏ hàng, chỉ được thêm một lần.");
  }

  const ymd = isYmd(input.date) ? input.date : todayYmd();
  // L1 (13/12, N1): key chống checkout trùng — xem nhánh ticket + đơn mới.
  const checkoutKey = input.idempotencyKey?.trim() || "";
  // Đợt 3 tab Windows 14/12 (lỗi Nặng giỏ nhân đôi): retry cùng
  // idempotencyKey trong 10 phút trả lại ĐƠN CŨ cho MỌI giỏ (trước đây chỉ
  // checkout 1 dòng phiếu) — bấm 2 lần/mất mạng bấm lại không tạo đơn trùng,
  // không trừ kho 2 lần. Kiểm trước mọi guard tồn kho/phiếu.
  if (checkoutKey) {
    const replay = state.orders.find(
      (o) =>
        o.checkoutIdemKey === checkoutKey &&
        o.status !== "cancelled" &&
        o.status !== "refunded" &&
        Date.now() - (o.createdAt ?? 0) < 10 * 60 * 1000 &&
        Date.now() - (o.createdAt ?? 0) >= 0,
    );
    if (replay) return { state, order: replay };
    // 22/12 vong 2: gio chi phieu da co don song khong tao don moi nen
    // khong co checkoutIdemKey tren don moi — retry cung key nhan dien
    // qua returnIdemKey cua phieu (da tra may o lan checkout truoc).
    for (const it of input.items) {
      if (!it.ticketId) continue;
      const t = state.tickets.find((x) => x.id === it.ticketId);
      if (
        t && t.status === "da_tra" && t.returnIdemKey === checkoutKey &&
        typeof t.returnIdemAt === "number" &&
        Date.now() - t.returnIdemAt < 10 * 60 * 1000 && Date.now() - t.returnIdemAt >= 0
      ) {
        const liveId = buildTicketOrderLinks(state.orders, state.tickets).get(t.id);
        const liveOrder = state.orders.find((o) => o.id === liveId);
        if (liveOrder) return { state, order: liveOrder };
      }
    }
  }
  // Nháp khách Bot riêng: chỉ checkout đúng giỏ của nháp, consumed một lần.
  // Bấm đúp bằng khóa khác sau khi đã consumed trả lại đúng đơn cũ.
  if (input.botDraftId) {
    const botDraft = (state.botDrafts ?? []).find((d) => d.id === input.botDraftId);
    if (!botDraft) throw new Error("Không tìm thấy yêu cầu mua của khách.");
    if (botDraft.status === "consumed" && botDraft.orderId) {
      const doneOrder = state.orders.find((o) => o.id === botDraft.orderId);
      if (doneOrder) return { state, order: doneOrder };
    }
    if (botDraft.status !== "open") throw new Error("Yêu cầu mua này đã được xử lý, không thanh toán lại.");
    if (isBotDraftExpired(botDraft)) throw new Error("Yêu cầu mua này đã hết hạn chờ quá 7 ngày. Hãy bỏ qua và nhờ khách gửi lại yêu cầu mới.");
    const want = botDraft.items.map((i) => `${i.productId}x${i.qty}`).sort().join("|");
    const got = input.items.filter((i) => i.productId).map((i) => `${i.productId}x${toIntVnd(i.qty, 1)}`).sort().join("|");
    if (want !== got || input.items.some((i) => !i.productId)) {
      throw new Error("Giỏ thanh toán không khớp yêu cầu mua của khách. Hãy mở lại yêu cầu rồi xác nhận.");
    }
    // V1 (checker 26/12): giá kho đổi sau khi khách gửi nháp thì xác nhận
    // theo GIÁ HIỆN TẠI (thẻ yêu cầu hiện giá nháp vs giá hiện tại, anh bấm
    // xác nhận là đồng ý giá hiện tại). Server chốt cuối: tiền thu gửi kèm
    // phải đúng tổng hiện tại, lệch là báo rõ để làm mới — không thu sai
    // giá lặng lẽ, không kẹt câu lỗi chung.
    const currentTotal = botDraft.items.reduce((sum, i) => {
      const prod = state.products.find((x) => x.id === i.productId);
      return prod ? sum + toIntVnd(prod.price) * i.qty : sum;
    }, 0);
    if (
      input.paidAmount !== undefined && !input.discountInput &&
      botDraft.items.every((i) => state.products.some((x) => x.id === i.productId)) &&
      toIntVnd(input.paidAmount) !== currentTotal
    ) {
      throw new Error(
        `Giá đã thay đổi từ lúc khách gửi yêu cầu: giá lúc gửi ${botDraft.total.toLocaleString("vi-VN")}đ, giá hiện tại ${currentTotal.toLocaleString("vi-VN")}đ. Bấm Làm mới, kiểm tra giá hiện tại trên thẻ yêu cầu rồi xác nhận thu đủ theo giá hiện tại, hoặc Bỏ qua yêu cầu.`,
      );
    }
  }
  const orderItems: OrderItem[] = [];
  // 22/12 vong 2: phieu da co don SONG ma chua tra may (du lieu cu/import)
  // — gio hien dung con no that cua don cu; checkout thu dung phan con no
  // MOT lan ghi vao don cu (khong tao don moi, khong thu trung phan da
  // thu), da thu du thi 0d chi danh dau tra/ket so.
  const returnOnlyTickets: Array<{ ticket: RepairTicket; liveOrder: Order; debt: number }> = [];
  const markTicketReturned = (t: RepairTicket) => {
    if (t.status !== "da_tra") {
      const usedIds = t.parts.map((pp) => pp.productId).filter((id): id is string => Boolean(id));
      const pinUsedIds = usedIds.filter((id) => state.products.find((x) => x.id === id)?.kind === "pin");
      const partUsedIds = usedIds.filter((id) => state.products.find((x) => x.id === id)?.kind !== "pin");
      t.pinUsedIds = pinUsedIds.length ? pinUsedIds : null;
      t.partUsedIds = partUsedIds.length ? partUsedIds : null;
    }
    t.status = "da_tra";
    // Ngay tra may = ngay thao tac that; BH tinh tu ngay tra (20/12 loi nang 4).
    t.returnDate = t.returnDate || todayYmd();
    if (checkoutKey) {
      t.returnIdemKey = checkoutKey;
      t.returnIdemAt = Date.now();
    }
    const warrantyBaseYmd = t.returnDate || todayYmd();
    if (t.warrantyMonths > 0) {
      t.warrantyUntil = addMonthsYmd(warrantyBaseYmd, t.warrantyMonths);
    } else if (t.warrantyTest7) {
      t.warrantyUntil = addDaysYmd(warrantyBaseYmd, 7);
    } else {
      t.warrantyUntil = null;
    }
    if (Array.isArray(t.machines) && t.machines.length > 0) {
      for (const m of t.machines) {
        m.warrantyUntil =
          m.warrantyMonths > 0 ? addMonthsYmd(warrantyBaseYmd, m.warrantyMonths) : m.warrantyTest7 ? addDaysYmd(warrantyBaseYmd, 7) : null;
      }
      t.warrantyUntil = t.machines[0].warrantyUntil ?? null;
    }
    t.rev += 1;
  };
  let phoneSubtotal = 0;
  let otherSubtotal = 0;
  // Fix 15/12 (giỏ trộn): tách phần được nợ (máy + phiếu) khỏi phần phải
  // thu đủ 100% (phụ kiện/dịch vụ + dịch vụ ngoài kho) trong otherSubtotal.
  let ticketSubtotal = 0;
  let liveTicketDebtSubtotal = 0;
  let accessorySubtotal = 0;

  // 1) Kiểm tra tồn kho toàn bộ trước khi trừ (atomic)
  const needed = new Map<string, number>();
  for (const req of input.items) {
    if (req.productId) {
      const prod = state.products.find((p) => p.id === req.productId);
      if (!prod) throw new Error("Sản phẩm không tồn tại trong kho.");
      if (prod.kind === "pin") throw new Error("Pin chỉ được dùng trong phiếu sửa chữa, không bán qua giỏ bán lẻ.");
      if (!isProductSellable(prod)) throw new Error(`Sản phẩm "${prod.name}" đã hết hàng hoặc không thể bán.`);
      const qty = isPhoneKind(prod.kind) ? 1 : Math.max(1, toIntVnd(req.qty, 1));
      if (isStockTracked(prod.kind)) {
        const totalNeed = (needed.get(prod.id) ?? 0) + qty;
        if (toIntVnd(prod.qty) < totalNeed) {
          throw new Error(`Không đủ tồn kho cho "${prod.name}" (cần ${totalNeed}, còn ${prod.qty}).`);
        }
        needed.set(prod.id, totalNeed);
      }
      // Đợt 3 tab Windows 14/12 (lỗi Nặng giá đè): giá món kho LUÔN lấy từ
      // kho server, bỏ qua giá client gửi kèm (sửa giá đi đường upsertProduct).
      // Dòng dịch vụ ngoài kho/phiếu ở nhánh dưới giữ nguyên giá của chúng.
      const unitPrice = toIntVnd(prod.price);
      const unitCost = productUnitCost(prod);
      const warranty = resolveWarranty(req.warrantyId, prod.kind, unitPrice);
      const warrantyUntil = warranty.months > 0 ? addMonthsYmd(ymd, warranty.months) : null;
      orderItems.push({
        productId: prod.id,
        sku: prod.sku,
        name: prod.name,
        kind: prod.kind,
        price: unitPrice,
        cost: unitCost,
        qty,
        imei: prod.imei,
        color: prod.color,
        warranty,
        warrantyUntil,
      });
      if (isPhoneKind(prod.kind)) phoneSubtotal += unitPrice * qty;
      else {
        otherSubtotal += unitPrice * qty;
        accessorySubtotal += unitPrice * qty;
      }
    } else if (req.ticketId) {
      const ticket = state.tickets.find((t) => t.id === req.ticketId);
      if (!ticket) throw new Error("Không tìm thấy phiếu sửa.");
      if (ticket.status === "cancelled") {
        throw new TRPCError({ code: "CONFLICT", message: `Phiếu đã hủy lúc ${ticket.cancelledAt ? new Date(ticket.cancelledAt).toLocaleString("vi-VN") : "trước đó"} vì ${ticket.cancelReason || "không rõ lý do"}, không thể đưa vào giỏ.` });
      }
      const tSum = summarizeTicketPayment(ticket, state.orders, state.cash);
      // N1 (13/12): phiếu đã có đơn SỐNG thì không tạo đơn mới — đơn trùng
      // làm lệch tổng phiếu + tổng nợ (test CHK-7 đã ghi nhận "phiếu 2 đơn").
      // Ngoại lệ duy nhất: retry cùng idempotencyKey trong 10 phút → trả
      // lại đơn cũ (kiểm TRƯỚC guard 409 vì retry hợp lệ cũng thấy đơn sống).
      // Chỉ áp cho checkout 1 phiếu (đường trả máy); giỏ nhiều phiếu vẫn 409.
      if (checkoutKey && input.items.length === 1) {
        const replay = state.orders.find(
          (o) =>
            o.linkedTicketId === ticket.id &&
            o.checkoutIdemKey === checkoutKey &&
            o.status !== "cancelled" &&
            o.status !== "refunded" &&
            Date.now() - (o.createdAt ?? 0) < 10 * 60 * 1000 &&
            Date.now() - (o.createdAt ?? 0) >= 0,
        );
        if (replay) return { state, order: replay };
      }
      const liveOrderId = buildTicketOrderLinks(state.orders, state.tickets).get(ticket.id);
      // 22/12 (tra may qua gio): phieu 0d / tra truoc du chua tra may duoc qua
      // gio ket so (dong 0d, khong sinh tien/no). Da tra + thu du thi chan ro,
      // khong nhan doi. Da tra + con no + da co don song: thu o Don hang.
      if (ticket.status === "da_tra" && tSum.balanceDue <= 0) {
        throw new Error("Phiếu sửa này đã trả máy và thanh toán đủ, không đưa vào giỏ nữa.");
      }
      if (liveOrderId && ticket.status === "da_tra") {
        const liveOrder = state.orders.find((o) => o.id === liveOrderId);
        throw new TRPCError({
          code: "CONFLICT",
          message: `Phiếu này đã có đơn ${liveOrder?.ref ?? liveOrderId} đang mở, không tạo đơn mới. Hãy thu nốt công nợ tại tab Đơn hàng.`,
        });
      }
      const returnOnly = Boolean(liveOrderId);
      const linePrice = tSum.balanceDue;
      // Nếu phiếu đã có trả trước, chỉ phân bổ phần vốn còn lại vào đơn để không đếm trùng giá vốn
      const fullPartsCost = ticketPartsCost(ticket.parts);
      const prepayAllocatedCost =
        tSum.paidTotal > 0 && ticket.price > 0
          ? Math.min(fullPartsCost, Math.round((fullPartsCost * tSum.paidTotal) / ticket.price))
          : 0;
      const remainingCost = Math.max(0, fullPartsCost - prepayAllocatedCost);
      // Nếu phiếu chưa trả máy, cộng dồn nhu cầu tồn kho linh kiện của phiếu vào bước kiểm tồn atomic
      if (ticket.status !== "da_tra") {
        for (const tp of ticket.parts) {
          if (!tp.productId) continue;
          const p = state.products.find((x) => x.id === tp.productId);
          if (!p || !isStockTracked(p.kind)) continue;
          const totalNeed = (needed.get(p.id) ?? 0) + 1;
          if (toIntVnd(p.qty) < totalNeed) {
            throw new Error(`Không đủ tồn kho linh kiện "${p.name}" cho phiếu sửa ${ticket.model}.`);
          }
          needed.set(p.id, totalNeed);
        }
      }
      if (returnOnly) {
        const liveOrder = state.orders.find((o) => o.id === liveOrderId)!;
        returnOnlyTickets.push({ ticket, liveOrder, debt: tSum.balanceDue });
        liveTicketDebtSubtotal += tSum.balanceDue;
      } else orderItems.push({
        productId: null,
        ticketId: ticket.id,
        sku: `SC-${ticket.id.slice(-4).toUpperCase()}`,
        name: `Sửa chữa: ${ticket.model}`,
        kind: "dich_vu",
        price: linePrice,
        cost: remainingCost,
        qty: 1,
        imei: ticket.imei,
        color: ticket.color,
        paidTicketPrice: linePrice,
      });
      if (!returnOnly) {
        otherSubtotal += linePrice;
        ticketSubtotal += linePrice;
      }
    } else {
      const name = String(req.name || "").trim();
      const price = Math.max(0, toIntVnd(req.price));
      const cost = Math.max(0, toIntVnd(req.cost));
      const qty = Math.max(1, toIntVnd(req.qty, 1));
      if (!name || price <= 0) throw new Error("Dịch vụ/hàng ngoài cần tên và đơn giá > 0.");
      orderItems.push({
        productId: null,
        sku: "DV-NGOAI",
        name,
        kind: "dich_vu",
        price,
        cost,
        qty,
        imei: "",
        color: "",
      });
      otherSubtotal += price * qty;
      accessorySubtotal += price * qty;
    }
  }

  // 2) Tính giảm giá: giỏ có máy → CHỈ áp lên phần máy (giữ chính sách cũ);
  //    giỏ không máy → áp lên toàn giỏ phụ kiện/dịch vụ (cơ sở = otherSubtotal).
  //    Trường OrderDiscount.phoneSubtotal lưu CƠ SỞ tính giảm thực tế.
  // Giam gia chi tren mon MOI cua gio (may, hoac PK + phieu moi): no phieu
  // don song da chot tong o don cu, khong giam them qua gio tra may.
  const discountBase = phoneSubtotal > 0 ? phoneSubtotal : otherSubtotal;
  const discount =
    input.discountMode && input.discountInput && input.discountInput > 0
      ? calcCartDiscount(input.discountMode, input.discountInput, discountBase)
      : undefined;
  const total = Math.max(0, phoneSubtotal + otherSubtotal - (discount?.amount ?? 0));
  // Tong phai thu cua gio = tong don moi + con no that cua phieu don song.
  const payableTotal = total + liveTicketDebtSubtotal;

  // Tiền khách trả lần này (mặc định trả đủ). 13/12 (V4): số tường minh
  // ngoài [0, total] thì LỖI rõ thay vì kẹp lặng — gọi API trực tiếp với số
  // vượt không được ghi ít hơn số gửi mà không báo. Giỏ bán hàng không ảnh
  // hưởng: cart luôn gửi paidAmount ≤ total (effectivePaid đã kẹp ở client).
  if (input.paidAmount !== undefined) {
    const rawPaid = toIntVnd(input.paidAmount);
    if (rawPaid < 0 || rawPaid > payableTotal) {
      throw new Error(
        `Số tiền thu ${rawPaid.toLocaleString("vi-VN")}đ không hợp lệ (tổng phải thu ${payableTotal.toLocaleString("vi-VN")}đ).`,
      );
    }
  }
  const paidNow = input.paidAmount === undefined ? payableTotal : Math.max(0, toIntVnd(input.paidAmount));

  // Fix 15/12 (giỏ trộn 2053): phụ kiện/dịch vụ LUÔN thu đủ 100% kể cả khi
  // giỏ trộn máy/phiếu — chỉ phần điện thoại/phiếu mới được nợ. Server là
  // chốt cuối (chặn cả gọi API trực tiếp), client khóa cùng helper chung
  // minimumCheckoutPaidAmount. Giỏ chỉ PK/DV giữ nguyên câu lỗi cũ; giỏ
  // chỉ máy/phiếu tối thiểu 0 (trả máy phiếu paidAmount = 0 vẫn được nợ).
  const minimumPaid = minimumCheckoutPaidAmount({
    phoneSubtotal,
    ticketSubtotal: ticketSubtotal + liveTicketDebtSubtotal,
    accessorySubtotal,
    discountAmount: discount?.amount ?? 0,
    discountBaseTicketSubtotal: ticketSubtotal,
  });
  if (paidNow < minimumPaid) {
    throw new Error(
      phoneSubtotal <= 0 && ticketSubtotal <= 0 && liveTicketDebtSubtotal <= 0
        ? "Phụ kiện/dịch vụ phải thanh toán đủ sau khi giảm giá, không ghi công nợ."
        : `Phụ kiện/dịch vụ phải thanh toán đủ ${minimumPaid.toLocaleString("vi-VN")}đ ngay, chỉ phần điện thoại/phiếu sửa mới được ghi nợ.`,
    );
  }

  // 23/12 (prompt Manus): ghi no bat ten hoac SDT — server chot cuoi.
  // Danh tinh lay tu checkout, thieu thi lay tu phieu trong gio (phieu
  // da co ten/SDT khach thi khong bat nhap lai). Du lieu cu khong sua.
  const ticketIdentity = input.items
    .map((it) => (it.ticketId ? state.tickets.find((t) => t.id === it.ticketId) : undefined))
    .find((t) => t && (t.customerName?.trim() || t.customerPhone?.trim()));
  const debtErr = debtIdentityError(
    String(input.customerName || "").trim() || ticketIdentity?.customerName || "",
    String(input.customerPhone || "").trim() || ticketIdentity?.customerPhone || "",
    payableTotal - paidNow,
  );
  if (debtErr) throw new Error(debtErr);

  // 3) Trừ tồn kho an toàn
  for (const [pid, qty] of needed) {
    const prod = state.products.find((p) => p.id === pid);
    if (!prod) continue;
    prod.qty = Math.max(0, toIntVnd(prod.qty) - qty);
    if (isPhoneKind(prod.kind)) {
      prod.status = "da_ban";
    } else if (prod.qty <= 0) {
      prod.status = "het_hang";
    }
    prod.rev += 1;
    prod.updatedAt = Date.now();
  }

  // Phan bo tien thu: PK/DV dap du basis sau giam truoc, con lai chia ty
  // le may + phieu moi + no phieu don song (allocateCheckoutPaidAmount).
  const discountAmount = discount?.amount ?? 0;
  const ticketNewBases = orderItems
    .filter((it) => it.ticketId)
    .map((it) => ({
      id: it.ticketId!,
      basis:
        phoneSubtotal > 0 || discountAmount <= 0
          ? Math.max(0, toIntVnd(it.paidTicketPrice ?? it.price))
          : Math.max(
              0,
              toIntVnd(it.paidTicketPrice ?? it.price) -
                (discountAmount * Math.max(0, toIntVnd(it.paidTicketPrice ?? it.price))) /
                  Math.max(1, accessorySubtotal + ticketSubtotal),
            ),
    }));
  const paidAlloc = allocateCheckoutPaidAmount({
    accessoryBasis: minimumPaid,
    phoneBasis: Math.max(0, phoneSubtotal - (phoneSubtotal > 0 ? discountAmount : 0)),
    ticketBases: [
      ...ticketNewBases,
      ...returnOnlyTickets.map((entry) => ({ id: entry.ticket.id, basis: entry.debt })),
    ],
    paidAmount: paidNow,
  });
  const newOrderPaid =
    paidAlloc.accessory +
    paidAlloc.phone +
    ticketNewBases.reduce((sum, entry) => sum + (paidAlloc.tickets.get(entry.id) ?? 0), 0);

  // Ghi phan thu cua phieu don song vao DON CU + danh dau tra may/ket so.
  const applyLiveTicketCheckout = (entry: { ticket: RepairTicket; liveOrder: Order; debt: number }) => {
    const { ticket: t, liveOrder, debt } = entry;
    const alloc = paidAlloc.tickets.get(t.id) ?? 0;
    if (alloc > 0) {
      recordOrderPayment(state, liveOrder, {
        amount: alloc,
        method: input.method,
        ymd,
        note: `Trả máy sửa · ${t.model}${t.customerName ? ` · ${t.customerName}` : ""} · ${liveOrder.ref}`,
        operator: input.operator,
        idempotencyKey: checkoutKey || undefined,
        sourceType: "repair_ticket",
        ticketId: t.id,
      });
      t.paymentMethod = input.method;
      t.method = input.method;
    } else if (debt > 0) {
      // Chua thu dong nao cho phieu: khong ghi phuong thuc gia.
      t.paymentMethod = "cong_no";
      t.method = "cong_no";
    }
    const remainingDebt = Math.max(0, debt - alloc);
    if (remainingDebt > 0) {
      t.paymentModel = "debt";
      t.dueDate = isYmd(input.dueDate) ? input.dueDate : t.dueDate ?? liveOrder.dueDate ?? null;
    } else {
      t.paymentModel = null;
      t.dueDate = null;
      if (alloc > 0) t.paidAt = ymd;
    }
    const liveDebtAfter = computeOrderPaymentState(liveOrder, state.cash).debtAmount;
    if (liveDebtAfter <= 0) {
      liveOrder.status = "paid";
      liveOrder.dueDate = null;
    } else {
      liveOrder.status = "partial";
      if (isYmd(input.dueDate)) liveOrder.dueDate = input.dueDate;
    }
    liveOrder.rev += 1;
    markTicketReturned(t);
  };

  if (orderItems.length === 0 && returnOnlyTickets.length > 0) {
    for (const entry of returnOnlyTickets) applyLiveTicketCheckout(entry);
    const savedOnly = await saveStoreState(state);
    const liveOrder =
      savedOnly.orders.find((o) => o.id === returnOnlyTickets[0].liveOrder.id) ?? savedOnly.orders[0];
    return { state: savedOnly, order: liveOrder };
  }

  // 4) Tạo đơn & dòng sổ quỹ theo số tiền THỰC THU
  const isPartial = newOrderPaid < total;
  const orderId = makeId("ord");
  const ref = makeOrderRef(state.orders);
  const now = Date.now();
  let cashId: string | null = null;

  // v6: dòng cash thu checkout được tạo TỪ PaymentEvent ở dưới (sau khi có
  // bản ghi order) — không tạo dòng cash riêng ở đây nữa.

  const maxWarranty = orderItems.reduce((m, it) => Math.max(m, it.warranty?.months ?? 0), 0);
  const firstTicketItem = orderItems.find((it) => it.ticketId);
  const order: Order = {
    id: orderId,
    ref,
    date: ymd,
    createdAt: now,
    customerName: String(input.customerName || "").trim(),
    customerPhone: String(input.customerPhone || "").trim(),
    items: orderItems,
    total,
    costBasisTotal: total,
    discount,
    method: input.method,
    note: String(input.note || "").trim(),
    warrantyMonths: maxWarranty,
    touchWarranty: false,
    cashId,
    linkedTicketId: firstTicketItem?.ticketId ?? null,
    checkoutIdemKey: checkoutKey || undefined,
    status: isPartial ? "partial" : "paid",
    dueDate: isPartial && isYmd(input.dueDate) ? input.dueDate : null,
    rev: 1,
  };

  // v6: tiền thu checkout là 1 PaymentEvent + đúng 1 dòng INCOME từ event đó.
  if (newOrderPaid > 0) {
    const rec = recordOrderPayment(state, order, {
      amount: newOrderPaid,
      method: input.method,
      ymd,
      note: `${isPartial ? "Thu 1 phần" : "Bán hàng"} · ${ref}${input.customerName ? ` · ${input.customerName}` : ""}`,
      operator: input.operator,
      idempotencyKey: checkoutKey || undefined,
      // 13/12: đơn có dòng phiếu thì event tiền mang nguồn repair_ticket.
      sourceType: firstTicketItem ? "repair_ticket" : "cart",
      ticketId: firstTicketItem?.ticketId ?? undefined,
    });
    order.cashId = rec.cashId;
  }

  // Neu don thanh toan kem phieu sua -> gan link tuong minh va chuyen phieu
  // sang da tra may (helper dung chung voi ca returnOnly o tren).
  for (const it of orderItems) {
    if (!it.ticketId) continue;
    const t = state.tickets.find((x) => x.id === it.ticketId);
    if (!t) continue;
    const transitioningToReturned = t.status !== "da_tra";
    t.linkedOrderId = orderId;
    markTicketReturned(t);
    // Chi ghi phuong thuc khi phan phieu that su duoc thu lan nay (22/12
    // vong 2, nhe 1 checker: gio hon hop thu dung phan PK thi phieu ghi
    // cong_no, khong ghi phuong thuc gia cua phan PK).
    const ticketAlloc = paidAlloc.tickets.get(t.id) ?? 0;
    const ticketBasis = ticketNewBases.find((entry) => entry.id === t.id)?.basis ?? 0;
    const ticketRemaining = Math.max(0, Math.round(ticketBasis) - ticketAlloc);
    if (ticketAlloc > 0) {
      t.paymentMethod = input.method;
      t.method = input.method;
    } else if (ticketRemaining > 0) {
      t.paymentMethod = "cong_no";
      t.method = "cong_no";
    }
    if (ticketRemaining > 0) {
      t.paymentModel = "debt";
      t.dueDate = isYmd(input.dueDate) ? input.dueDate : null;
    } else {
      t.paymentModel = null;
      t.dueDate = null;
      // Tra truoc du da co paidAt tu lan thu truoc: giu nguyen, khong ghi de
      // bang ngay tra may (ngay tra != ngay thu).
      t.paidAt = t.paidAt || (transitioningToReturned ? todayYmd() : ymd);
    }
  }
  // Phieu don song trong gio hon hop: phan thu ghi vao don cu, tra may/ket so.
  for (const entry of returnOnlyTickets) applyLiveTicketCheckout(entry);

  state.orders.push(order);
  if (input.botDraftId) {
    const draft = (state.botDrafts ?? []).find((d) => d.id === input.botDraftId);
    if (draft && draft.status === "open") {
      draft.status = "consumed";
      draft.orderId = order.id;
      draft.updatedAt = Date.now();
    }
  }
  const saved = await saveStoreState(state);
  return { state: saved, order };
  });
}

/** Đồng bộ Google Sheets (25/12): sửa ghi chú/hẹn trả đơn qua staging ADMIN. */
export async function updateOrderNoteDue(input: {
  orderId: string; note?: string; dueDate?: string | null;
}): Promise<{ state: StoreDataset; order: Order }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const order = state.orders.find((o) => o.id === input.orderId);
    if (!order) throw new Error("Không tìm thấy đơn hàng.");
    if (input.note !== undefined) order.note = input.note;
    if (input.dueDate !== undefined) order.dueDate = input.dueDate;
    order.rev += 1;
    const saved = await saveStoreState(state);
    return { state: saved, order };
  });
}

/** Đồng bộ Google Sheets (25/12): sửa ghi chú phiếu qua staging ADMIN. */
export async function updateTicketNote(input: {
  ticketId: string; note: string;
}): Promise<{ state: StoreDataset; ticket: RepairTicket }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const ticket = state.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new Error("Không tìm thấy phiếu sửa.");
    ticket.note = input.note;
    ticket.rev = (ticket.rev ?? 1) + 1;
    const saved = await saveStoreState(state);
    return { state: saved, ticket };
  });
}

export async function addOrderPayment(input: {
  orderId: string;
  amount: number;
  method: PaymentMethod;
  date?: string;
  note?: string;
  /** Ghi chú điều chỉnh riêng — bắt buộc khi thu vượt nợ (chỉ Quản trị viên). */
  adjustmentNote?: string;
  isAdmin?: boolean;
  /** Khóa chống thu trùng do client sinh mỗi lần bấm (L1, 09/12). */
  idempotencyKey?: string;
}): Promise<{ state: StoreDataset; order: Order }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  // 20/12 (lỗi nặng 2): retry cùng idempotencyKey trả kết quả cũ TRƯỚC
  // kiểm trạng thái/nợ — thu đủ lần đầu rồi mất response bấm lại không
  // bị báo lỗi oan "chỉ đơn còn nợ", cũng không thu trùng.
  if (input.idempotencyKey?.trim() && hasRecentIdemKeyEvent(order.paymentEvents ?? [], input.idempotencyKey.trim())) {
    return { state, order };
  }
  if (order.status === "cancelled" || order.status === "refunded") {
    throw new Error("Chỉ đơn còn nợ mới cần thu thêm.");
  }

  // Nợ thu thêm theo vị thế thành phần phiếu↔đơn (17/12 vòng 3): hoàn gắn
  // orderId rồi thu lại đủ qua phiếu/giỏ mới thì nợ thành phần = 0, thu
  // thêm qua đơn là thu trùng — chặn như thu vượt (chỉ ADMIN + ghi chú
  // điều chỉnh mới qua). Hoàn gắn phiếu chưa thu lại thì nợ thành phần
  // hiện trên thẻ đơn và thu qua đơn được dù PaymentEvent riêng đơn đã
  // đủ. Gross/refundable riêng đơn không đổi.
  const displayDebt =
    buildOrderDisplayPaymentStates(state.orders, state.tickets, state.cash).get(order.id)
      ?.balanceDue ?? computeOrderPaymentState(order, state.cash).debtAmount;
  if (order.status !== "partial" && displayDebt <= 0 && !(input.isAdmin && input.adjustmentNote?.trim())) {
    throw new Error("Chỉ đơn còn nợ mới cần thu thêm.");
  }
  const amt = toIntVnd(input.amount);
  if (amt <= 0) throw new Error("Số tiền thu thêm phải lớn hơn 0.");
  const isOver = amt > displayDebt;
  if (isOver && !(input.isAdmin && input.adjustmentNote?.trim())) {
    throw new Error(
      `Số tiền thu vượt quá công nợ còn lại (${displayDebt.toLocaleString("vi-VN")}đ). Chỉ Quản trị viên mới được thu vượt khi có ghi chú điều chỉnh riêng.`,
    );
  }

  const ymd = isYmd(input.date) ? input.date : todayYmd();
  recordOrderPayment(state, order, {
    amount: amt,
    method: input.method,
    ymd,
    idempotencyKey: input.idempotencyKey,
    note:
      input.note?.trim() ||
      (isOver
        ? `Thu vượt (điều chỉnh) · ${order.ref}: ${input.adjustmentNote!.trim()}`
        : `Thu nợ đơn ${order.ref}${order.customerName ? ` · ${order.customerName}` : ""}`),
  });

  // Status lưu theo nợ thành phần sau thu (17/12 vòng 3).
  const afterDebt =
    buildOrderDisplayPaymentStates(state.orders, state.tickets, state.cash).get(order.id)
      ?.balanceDue ?? 0;
  order.status = afterDebt > 0 ? "partial" : "paid";
  if (afterDebt === 0) {
    order.dueDate = null;
  }
  order.rev += 1;

  const saved = await saveStoreState(state);
  return { state: saved, order };
  });
}

/**
 * V2 (09/12) — hoàn kho dùng chung cho cancelOrder + deleteOrder: chỉ hoàn
 * `qty đặt − qty đã trả` (món đã trả về kho lúc returnOrderItems rồi, hoàn
 * nữa là cộng đôi). Không có returnedItems (dữ liệu cũ) thì hoàn đủ như trước.
 */
function restockOrderItems(state: StoreDataset, order: Order): void {
  const returnedQty = new Map<string, number>();
  for (const ri of order.returnedItems ?? []) {
    returnedQty.set(ri.productId, (returnedQty.get(ri.productId) ?? 0) + Math.max(0, toIntVnd(ri.qty, 0)));
  }
  for (const item of order.items) {
    if (!item.productId || !isStockTracked(item.kind)) continue;
    const prod = state.products.find((p) => p.id === item.productId);
    if (!prod) continue;
    const orderedQty = Math.max(1, toIntVnd(item.qty, 1));
    const restockQty = Math.max(0, orderedQty - (returnedQty.get(item.productId) ?? 0));
    if (restockQty <= 0) continue;
    if (isPhoneKind(prod.kind)) {
      prod.qty = 1;
      prod.status = "trong_kho";
    } else {
      prod.qty = Math.max(0, toIntVnd(prod.qty)) + restockQty;
      if (prod.qty > 0) prod.status = "trong_kho";
    }
    prod.rev += 1;
  }
}

export async function cancelOrder(input: {
  orderId: string;
  reason?: string;
}): Promise<{ state: StoreDataset; order: Order }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.status === "cancelled" || order.status === "refunded") {
    throw new Error("Đơn hàng đã ở trạng thái hủy hoặc hoàn tiền.");
  }

  // Lưu trạng thái gốc trước khi hủy (phục vụ hoàn tiền & khôi phục đơn đã hoàn)
  order.statusBeforeCancel = order.status === "partial" ? "partial" : "paid";
  order.status = "cancelled";
  order.cancelledAt = Date.now();
  order.cancelReason = String(input.reason || "Hủy đơn hàng").trim();

  // Trả tồn kho — chỉ phần chưa trả (V2); món đã trả về kho lúc trả hàng rồi.
  restockOrderItems(state, order);

  // Nhả link phiếu sửa nếu có
  for (const t of state.tickets) {
    if (t.linkedOrderId === order.id || t.payOrderId === order.id) {
      t.linkedOrderId = null;
      t.payOrderId = null;
      // Đơn hủy vẫn giữ dòng thu gốc trong sổ quỹ. Phiếu phải chuyển thành công nợ
      // tường minh để money-engine không suy diễn legacy "đã trả" thêm một lần.
      // Không xóa cashId: các khoản trả trước trực tiếp của phiếu vẫn phải giữ nguyên.
      t.paymentModel = "debt";
      t.paidAt = null;
      t.rev += 1;
    }
  }

  order.rev += 1;
  const saved = await saveStoreState(state);
  return { state: saved, order };
  });
}

/**
 * XÓA HẲN ĐƠN (LK3, 07/12 — theo luật anh chốt 06/12 "đơn sai thì xóa
 * hẳn", đối chiếu app cũ 0749 DELETE /api/orders/:id + deleteOrder).
 * Chỉ dùng cho ĐƠN GHI NHẦM (có xác nhận ở UI, chỉ ADMIN). Xóa thật bản
 * ghi đơn + MỌI dòng sổ quỹ gắn orderId đó (thu checkout, thu nợ, chi
 * hoàn) + hoàn tồn kho khi đơn còn sống (đơn đã hủy/hoàn thì cancel đã
 * hoàn kho rồi — hoàn nữa là cộng đôi; khác app cũ ở đúng điểm này) +
 * gỡ link phiếu 2 chiều (linkedOrderId/payOrderId → null).
 * Phiếu SỐNG TIẾP với tiền trả trước trực tiếp của nó (dòng cash gắn
 * ticketId, không đụng): phiếu da_tra mất đơn sẽ hiện lại ở Đơn hàng qua
 * dòng phiếu (buildTicketOnlyOrderRows), đúng như app cũ syncTicketCash
 * giữ tiền phiếu — không bịa thêm dòng tiền nào. Muốn xóa cả cụm phiếu +
 * đơn + sổ quỹ thì dùng deleteRepairTicket (Xóa phiếu), không dùng hàm
 * này. Tiền đã thu thật thì KHÔNG xóa hẳn — dùng Hủy đơn + Hoàn tiền.
 */
export async function deleteOrder(
  input: { orderId: string },
  // 30/12: chỉ ADMIN xóa đơn (kể cả đơn nợ chưa thu). Router đã là
  // internalAdminProcedure; guard ở store chặn mọi đường gọi khác.
  // Không truyền role = đường nội bộ/test cũ, coi như ADMIN như
  // deleteProduct/deleteRepairTicket.
  actorRole?: string,
): Promise<{ state: StoreDataset; orderId: string; cashIds: string[] }> {
  return withStoreLock(async () => {
  if (actorRole && actorRole !== "ADMIN") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được xóa đơn hàng. Nhân viên bán hàng không xóa nợ/lịch sử thanh toán." });
  }
  const state = structuredClone(await loadStoreState());
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn hàng." });

  // 10/12 (kiem-truoc-dang-vc31-1012, điểm 3) — KHÓA xóa hẳn đơn đã có tiền:
  // đơn đã phát sinh giao dịch tiền (dòng thu/chi hoàn, Payment/RefundEvent)
  // thì không xóa cứng để giữ audit; dùng Hủy đơn + Hoàn tiền. Comment cũ ở
  // trên đã ghi đúng luật này nhưng code chưa thực thi — nay thực thi.
  // Luật 06/12 "đơn sai xóa hẳn" là đợt dọn cụ thể đã xong, không áp cho
  // hành vi chung từ nay (xem BAO-CAO-BUILDER đợt này, mục điểm căng).
  if (hasOrderMoneyTransaction(order, state.cash)) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Đơn này đã phát sinh giao dịch tiền, không thể xóa hẳn. Hãy dùng Hủy đơn + Hoàn tiền để giữ lại lịch sử.",
    });
  }

  const isLive = order.status !== "cancelled" && order.status !== "refunded";
  // Hoàn tồn kho — y hệt vòng hoàn kho của cancelOrder, chỉ hoàn khi đơn
  // còn sống (chỉ phần chưa trả — V2).
  if (isLive) {
    restockOrderItems(state, order);
  }

  // Gỡ link phiếu 2 chiều — phiếu sống tiếp, giữ tiền trả trước trực tiếp.
  // CHK-7 (N-1, 07/12): CHỈ clear khi linkedOrderId/payOrderId trỏ đúng đơn
  // đang xóa — như cancelOrder đã làm. Mệnh đề cũ `t.id ===
  // order.linkedTicketId` xóa link ngay cả khi chúng trỏ sang đơn KHÁC còn
  // sống (phiếu có 2 đơn: xóa đơn cũ làm mất link của đơn mới).
  for (const t of state.tickets) {
    if (t.linkedOrderId === order.id || t.payOrderId === order.id) {
      t.linkedOrderId = null;
      t.payOrderId = null;
      t.rev += 1;
    }
  }

  const deletedCashIds = state.cash.filter((c) => c.orderId === order.id).map((c) => c.id);
  state.cash = state.cash.filter((c) => c.orderId !== order.id);
  state.orders = state.orders.filter((o) => o.id !== order.id);

  // Tomb chỉ để backup/đối soát biết bản ghi này đã xóa hẳn (không hiện UI).
  state.tomb = {
    ...(state.tomb ?? {}),
    [`deleted_order:${order.id}`]: JSON.stringify({
      deletedAt: Date.now(),
      ref: order.ref,
      cashIds: deletedCashIds,
      reason: "Admin xóa đơn ghi nhầm — xóa hẳn đơn + dòng tiền của đơn (LK3)",
    }),
  };

  const saved = await saveStoreState(state);
  return { state: saved, orderId: order.id, cashIds: deletedCashIds };
  });
}

export async function refundOrder(input: {
  orderId: string;
  amount: number;
  method: PaymentMethod;
  date?: string;
  note?: string;
  /** Loại hoàn: "cash" (hoàn tiền không trả hàng) mặc định; "return" cần kèm linkedReturnedItemId. */
  kind?: "cash" | "return";
  linkedReturnedItemId?: string | null;
  reason?: string;
  operator?: string;
  /** Khóa chống hoàn trùng do client sinh mỗi lần bấm (L1 vòng 2, 10/12). */
  idempotencyKey?: string;
}): Promise<{ state: StoreDataset; order: Order }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  // 20/12 (lỗi nặng 2): retry cùng key trả kết quả cũ trước kiểm trạng
  // thái — hoàn đủ lần đầu (status refunded) bấm lại không lỗi oan.
  if (input.idempotencyKey?.trim() && hasRecentIdemKeyEvent(order.refundEvents ?? [], input.idempotencyKey.trim())) {
    return { state, order };
  }
  if (order.status !== "cancelled") {
    throw new Error("Cần hủy đơn trước khi ghi nhận hoàn tiền.");
  }

  // v6: chỉ hoàn tối đa bằng tiền tiệm thực giữ (netCashHeld); mỗi lần hoàn
  // là 1 RefundEvent + 1 dòng REFUND từ event đó. "Hoàn 1 phần" KHÔNG tự đổi
  // trạng thái thanh toán — hoàn 1 phần giữ "cancelled", hoàn đủ mới thành "refunded".
  const kind = input.kind ?? "cash";
  if (kind === "return" && !input.linkedReturnedItemId) {
    throw new Error("Hoàn tiền gắn hàng trả cần có mã lần trả hàng (linkedReturnedItemId).");
  }
  // L2 (09/12): hoàn kind "return" chỉ khi đơn đã có hàng trả thật
  // (returnedItemAmount > 0) — không cho hoàn "gắn hàng trả" trên đơn chưa trả món nào.
  if (kind === "return" && toIntVnd(order.returnedItemAmount) <= 0) {
    throw new Error("Hoàn tiền gắn hàng trả chỉ dùng khi đơn đã có món trả lại (returnedItemAmount > 0).");
  }
  const maxRefund = orderRefundableAmount(order, state.cash);
  const amt = toIntVnd(input.amount);
  if (amt <= 0) throw new Error("Số tiền hoàn phải lớn hơn 0.");
  if (amt > maxRefund) {
    throw new Error(`Không thể hoàn vượt quá số tiền khách đã trả (${maxRefund.toLocaleString("vi-VN")}đ).`);
  }

  const ymd = isYmd(input.date) ? input.date : todayYmd();
  const reason =
    input.reason?.trim() ||
    input.note?.trim() ||
    `Hoàn tiền đơn ${order.ref}${order.customerName ? ` · ${order.customerName}` : ""}`;
  const rec = recordOrderRefund(state, order, {
    amount: amt,
    method: input.method,
    ymd,
    reason,
    kind,
    linkedReturnedItemId: input.linkedReturnedItemId ?? null,
    operator: input.operator,
    idempotencyKey: input.idempotencyKey,
  });
  // B1 vòng 2: retry cùng key tường minh đã ghi rồi → không cộng refundAmount
  // / đổi status lần nữa (trước đây refundAmount vẫn +amt dù event bị nuốt,
  // lệch Σ refundEvents). Trả về nguyên trạng, không save.
  if (rec.deduped) {
    return { state, order };
  }

  order.status = amt >= maxRefund ? "refunded" : "cancelled";
  order.refundAmount = toIntVnd(order.refundAmount) + amt;
  order.refundMethod = input.method;
  order.refundDate = ymd;
  order.refundedAt = Date.now();
  order.refundCashId = rec.cashId;
  order.rev += 1;

  const saved = await saveStoreState(state);
  return { state: saved, order };
  });
}

/**
 * TRẢ HÀNG 1 PHẦN (v6, 09/12 — ADMIN, chỉ đơn sống).
 * Giảm adjustedTotal theo giá trị hàng trả + hoàn kho từng món (luật hoàn kho
 * của cancelOrder, chỉ món quản tồn, chạy 1 lần cho 1 lần trả nên không cộng
 * trùng). Kèm hoàn tiền thì ghi RefundEvent kind="return" (đã giảm qua
 * adjustedTotal nên KHÔNG trừ thêm vào doanh thu thực hiện).
 */
export async function returnOrderItems(input: {
  orderId: string;
  returnedAmount: number;
  refundAmount?: number;
  method?: PaymentMethod;
  reason?: string;
  operator?: string;
  items?: Array<{ productId: string; qty: number }>;
  /** Khóa chống hoàn trùng do client sinh mỗi lần bấm (L1 vòng 2, 10/12). */
  idempotencyKey?: string;
}): Promise<{ state: StoreDataset; order: Order }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  const order = state.orders.find((o) => o.id === input.orderId);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  // Rà unslop 18/12 + 20/12: retry cùng idempotencyKey trong 10 phút trả
  // nguyên trạng — trước đây chỉ RefundEvent được dedupe, kho + giá
  // trị trả vẫn nhân đôi (hoàn 0đ còn không có event để dedupe).
  const returnKey = input.idempotencyKey?.trim() || "";
  if (returnKey) {
    const nowMs = Date.now();
    const recent = (at: unknown) =>
      typeof at === "number" && nowMs - at < 10 * 60 * 1000 && nowMs - at >= 0;
    // Checker NO-GO 18/12: giữ nhiều key gần đây — retry A sau lượt B
    // (A→B→retry A) vẫn nguyên trạng, không chỉ key cuối.
    const keyOnOrder =
      (order.returnIdemKey === returnKey && recent(order.returnIdemAt)) ||
      (order.returnIdemKeys ?? []).some((k) => k.key === returnKey && recent(k.at));
    if (keyOnOrder || hasRecentIdemKeyEvent(order.refundEvents ?? [], returnKey, nowMs)) {
      return { state, order };
    }
  }

  if (order.status === "cancelled" || order.status === "refunded") {
    throw new Error("Đơn đã hủy hoặc đã hoàn tiền, không thể trả hàng.");
  }
  const returnedAmount = toIntVnd(input.returnedAmount);
  if (returnedAmount <= 0) throw new Error("Giá trị hàng trả lại phải lớn hơn 0.");
  const st = computeOrderPaymentState(order, state.cash);
  if (returnedAmount > st.adjustedTotal) {
    throw new Error(`Giá trị hàng trả vượt quá tổng đơn còn lại (${st.adjustedTotal.toLocaleString("vi-VN")}đ).`);
  }
  const refundAmt = toIntVnd(input.refundAmount);
  if (refundAmt < 0) throw new Error("Số tiền hoàn kèm không được âm.");
  if (refundAmt > st.netCashHeld) {
    throw new Error(`Không thể hoàn vượt quá số tiền tiệm đang giữ (${st.netCashHeld.toLocaleString("vi-VN")}đ).`);
  }

  // V3/L2 (09/12): đơn có món quản tồn thì BẮT BUỘC gửi items; kiểm items
  // thuộc đơn, qty ≤ qty đặt − qty đã trả, returnedAmount ≤ Σ giá trị món
  // trả + giá trị line không quản tồn. Không cho qua lặng lẽ.
  const stockedLines = (order.items ?? []).filter((it) => it.productId && isStockTracked(it.kind));
  // Rà unslop 18/12: gộp dòng trùng món trước khi kiểm — 2 dòng cùng
  // món mỗi dòng qua kiểm riêng thì trả vượt số mua + hoàn kho đôi.
  const itemsByProduct = new Map<string, { productId: string; qty: number }>();
  for (const it of input.items ?? []) {
    const prev = itemsByProduct.get(it.productId);
    if (prev) prev.qty += Math.max(1, toIntVnd(it.qty, 1));
    else itemsByProduct.set(it.productId, { productId: it.productId, qty: Math.max(1, toIntVnd(it.qty, 1)) });
  }
  const items = [...itemsByProduct.values()];
  if (stockedLines.length > 0 && items.length === 0) {
    throw new Error("Đơn có món quản tồn: cần chọn món và số lượng trả lại, không trả chung chung.");
  }
  let returnedItemsValue = 0;
  for (const it of items) {
    const line = (order.items ?? []).find((x) => x.productId === it.productId);
    if (!line) throw new Error(`Món trả không thuộc đơn này (${it.productId}).`);
    const orderedQty = Math.max(1, toIntVnd(line.qty, 1));
    const alreadyReturned = (order.returnedItems ?? [])
      .filter((r) => r.productId === it.productId)
      .reduce((s, r) => s + Math.max(0, toIntVnd(r.qty, 0)), 0);
    const qty = Math.max(1, toIntVnd(it.qty, 1));
    if (qty > orderedQty - alreadyReturned) {
      throw new Error(`Số lượng trả vượt quá số lượng còn lại của món "${line.name}" (đặt ${orderedQty}, đã trả ${alreadyReturned}).`);
    }
    returnedItemsValue += toIntVnd(line.price) * qty;
  }
  const nonStockedValue = (order.items ?? [])
    .filter((it) => !it.productId || !isStockTracked(it.kind))
    .reduce((s, it) => s + toIntVnd(it.price) * Math.max(1, toIntVnd(it.qty, 1)), 0);
  if (returnedAmount > returnedItemsValue + nonStockedValue) {
    throw new Error(`Giá trị hàng trả (${returnedAmount.toLocaleString("vi-VN")}đ) vượt tổng giá trị món trả (${(returnedItemsValue + nonStockedValue).toLocaleString("vi-VN")}đ).`);
  }

  const ymd = todayYmd();
  for (const it of items) {
    const prod = state.products.find((p) => p.id === it.productId);
    if (!prod || !isStockTracked(prod.kind)) continue;
    const qty = Math.max(1, toIntVnd(it.qty, 1));
    if (isPhoneKind(prod.kind)) {
      prod.qty = 1;
      prod.status = "trong_kho";
    } else {
      prod.qty = Math.max(0, toIntVnd(prod.qty)) + qty;
      if (prod.qty > 0) prod.status = "trong_kho";
    }
    prod.rev += 1;
  }
  // V2: lưu danh sách món/số lượng đã trả trên đơn (cộng dồn qua các lần trả).
  if (items.length > 0) {
    const mergedReturned = [...(order.returnedItems ?? [])];
    for (const it of items) {
      const prev = mergedReturned.find((r) => r.productId === it.productId);
      if (prev) prev.qty = toIntVnd(prev.qty, 0) + Math.max(1, toIntVnd(it.qty, 1));
      else mergedReturned.push({ productId: it.productId, qty: Math.max(1, toIntVnd(it.qty, 1)) });
    }
    order.returnedItems = mergedReturned;
  }

  order.returnedItemAmount = toIntVnd(order.returnedItemAmount) + returnedAmount;
  if (returnKey) {
    const nowMs = Date.now();
    order.returnIdemKey = returnKey;
    order.returnIdemAt = nowMs;
    order.returnIdemKeys = [
      ...(order.returnIdemKeys ?? []),
      { key: returnKey, at: nowMs },
    ]
      .filter((k) => nowMs - k.at < 10 * 60 * 1000 && nowMs - k.at >= 0)
      .slice(-20);
  }
  if (refundAmt > 0) {
    const returnId = `ret_${order.id}_${Date.now().toString(36)}`;
    const rec = recordOrderRefund(state, order, {
      amount: refundAmt,
      method: input.method ?? "tien_mat",
      ymd,
      reason: input.reason?.trim() || `Hoàn tiền kèm trả hàng · ${order.ref}`,
      kind: "return",
      linkedReturnedItemId: returnId,
      operator: input.operator,
      idempotencyKey: input.idempotencyKey,
    });
    // B1 vòng 2: retry cùng key tường minh → event đã có, không cộng
    // refundAmount lần nữa (phần trả hàng/kho ở trên vẫn thuộc lần trả này).
    if (!rec.deduped) {
      order.refundAmount = toIntVnd(order.refundAmount) + refundAmt;
      order.refundMethod = input.method ?? "tien_mat";
      order.refundDate = ymd;
    }
  }

  // N1 (09/12): set status theo debtAmount như addOrderPayment — còn nợ →
  // "partial", hết nợ → "paid" (trước đây chỉ set paid, đơn còn nợ kẹt paid
  // nên không thu thêm được, không thấy ở lọc "Còn nợ"/Dashboard).
  const afterDebt =
    buildOrderDisplayPaymentStates(state.orders, state.tickets, state.cash).get(order.id)
      ?.balanceDue ?? computeOrderPaymentState(order, state.cash).debtAmount;
  order.status = afterDebt > 0 ? "partial" : "paid";
  if (afterDebt === 0) {
    order.dueDate = null;
  }
  order.rev += 1;

  const saved = await saveStoreState(state);
  return { state: saved, order };
  });
}

/**
 * KHÔI PHỤC ĐƠN ĐÃ HOÀN TIỀN (UNREFUND — SPEC §5)
 * Atomic 100%: kiểm tra đủ mọi điều kiện & tồn kho trước khi chạm bất kỳ bảng nào.
 */
export async function unrefundOrder(input: {
  orderId: string;
  expectedRev?: number;
  actor?: string;
}): Promise<{ state: StoreDataset; order: Order }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const order = state.orders.find((o) => o.id === input.orderId);
    if (!order) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn hàng." });
    }

    const check = validateOrderUnrefund(order, state.products, state.cash, input.expectedRev);
    if (!check.ok) {
      throw new TRPCError({ code: "CONFLICT", message: check.message });
    }

    // 1) Trừ lại tồn kho (đã kiểm đủ ở trên nên không bao giờ trừ nửa vời)
    for (const ded of check.stockDeductions) {
      const prod = state.products.find((p) => p.id === ded.productId)!;
      if (ded.isPhone) {
        prod.qty = Math.max(0, toIntVnd(prod.qty) - ded.qty);
        prod.status = "da_ban";
      } else {
        prod.qty = Math.max(0, toIntVnd(prod.qty) - ded.qty);
        if (prod.qty === 0) prod.status = "het_hang";
      }
      prod.rev += 1;
      prod.updatedAt = Date.now();
    }

    // 2) Xóa TẤT CẢ dòng chi hoàn của đơn (v6: hoàn 1 phần nhiều lần) + gỡ
    // RefundEvent tương ứng — events là nguồn duy nhất, giữ lại sẽ trừ trùng
    // khi tính netCashHeld. Dấu vết hoàn còn ở restoredAt/restoredBy.
    state.cash = state.cash.filter((c) => !(c.orderId === order.id && c.kind === "chi"));
    order.refundEvents = [];
    order.refundAmount = undefined;
    order.refundDate = undefined;
    order.refundedAt = undefined;

    // 3) Khôi phục trạng thái gốc (giữ lại refundMethod làm lịch sử vết)
    order.status = check.restoreStatus;
    order.refundCashId = null;
    // V2 (09/12): hoàn tác luôn lần trả hàng — reset returnedItemAmount về 0
    // và xóa returnedItems, để adjustedTotal về lại tổng gốc (không còn
    // overpayment do giữ tiền đủ trong khi tổng đã giảm vì trả hàng).
    order.returnedItemAmount = 0;
    order.returnedItems = [];
    order.restoredAt = Date.now();
    order.restoredBy = input.actor || "admin";
    order.rev += 1;

    const saved = await saveStoreState(state);
    return { state: saved, order };
  });
}

/**
 * Audit 1 lần sửa ngày hoàn (VC32, 10/12/2026 — đợt dang-vc32-1012).
 * Ghi vào `tomb` dạng JSON string (cùng tiền lệ deleteRepairTicket ghi
 * snapshot audit vào tomb — tomb được giữ qua backup/restore, không hiện ở
 * UI nào). Đủ 6 trường spec yêu cầu: ngày cũ, ngày mới, lý do, actorId,
 * requestId, thời gian sửa.
 */
export interface RefundDateFixAudit {
  kind: "refund_date_fix";
  orderId: string;
  orderRef: string;
  cashRowId: string;
  oldRefundDate: string | undefined;
  oldCashDate: string;
  newRefundDate: string;
  reason: string;
  actorId: string;
  requestId: string;
  correctedAt: number;
  storeRevBefore: number;
  storeRevAfter: number;
  snapshotBeforeId: string;
  snapshotAfterId: string;
}

export interface RefundDateFixChecks {
  totalThuBefore: number;
  totalThuAfter: number;
  totalChiBefore: number;
  totalChiAfter: number;
  balanceBefore: number;
  balanceAfter: number;
  refundChiBefore: number;
  refundChiAfter: number;
  orderStatus: string;
  realizedRevenue: number;
  netCashHeld: number;
  paymentEventCount: number;
  refundEventCount: number;
  cashRowCount: number;
}

/**
 * SỬA NGÀY HOÀN CỦA ĐƠN ĐÃ HOÀN ĐỦ (VC32, 10/12/2026 — phương án 1 anh chốt
 * 15:02 10/12). Mutation ADMIN update-by-id duy nhất sửa được ngày hoàn:
 * đổi nguyên tử cả 2 trường ngày của cùng 1 giao dịch hoàn
 * (`order.refundDate` + `cash.date` của dòng chi hoàn) sang ngày mới.
 *
 * Bối cảnh: đơn DHMX4Q4C9Q3955168863C0 hoàn thật 05/12 nhưng 2 trường này
 * lưu 01/12 (Migration A cũ tin `refundDate` trước `refundedAt` — code fix
 * chống tái diễn đã có ở shared/server money-engine.ts). Sổ quỹ chi −100k
 * là tiền hoàn THẬT, phải giữ để audit — chỉ sai ngày hiển thị.
 *
 * Ràng buộc (đủ 8 yêu cầu spec):
 * 1. Kiểm tra id + rev (order.rev, cùng mẫu validateOrderUnrefund) trước khi sửa.
 * 2. Snapshot trước VÀ sau khi sửa (createPreRestoreSnapshot đã có).
 * 3. CHỈ sửa 2 trường ngày; KHÔNG sửa amount, status, totalCollected,
 *    refundAmount, refundCashId — và KHÔNG đổi originDate (order.date là
 *    ngày bán, giữ nguyên). Ngày mới phải khớp ngày hoàn thật: nếu đơn có
 *    `refundedAt` thì newRefundDate bắt buộc = ymdVN(refundedAt); nếu
 *    không có thì phải nằm trong [ngày bán, hôm nay].
 * 4. Không xóa PaymentEvent, RefundEvent hay dòng sổ quỹ (chỉ gán lại
 *    `.date` trên 2 bản ghi đã có; số lượng event/dòng tiền kiểm lại sau sửa).
 * 5. Rebuild journal (buildJournalEntries — journal là tính toán, không
 *    lưu) + kiểm đủ 5 điểm TRƯỚC khi save: tổng thu gộp, tổng chi hoàn,
 *    số dư két không đổi; đơn vẫn `refunded` + hoàn đủ (netCashHeld = 0);
 *    doanh thu/lợi nhuận thực hiện của đơn hoàn đủ vẫn = 0.
 * 6. Ghi audit đủ 6 trường vào tomb (xem RefundDateFixAudit).
 * 7. Chỉ ADMIN: router dùng internalAdminProcedure → SALES 403 FORBIDDEN,
 *    không thấy endpoint; state trả về vẫn qua filterStateForRole.
 * 8. Test trước/sau ở tests/update-refund-date-1012.test.ts.
 *
 * Chỉ cho phép dòng cash là dòng chi hoàn gắn RefundEvent của chính đơn này
 * (khớp idemKey `re:<refundId>` hoặc `order.refundCashId`; đơn legacy không
 * event thì dòng chi duy nhất của đơn hoặc đúng refundCashId) — mọi dòng
 * khác (dòng thu, dòng chi tay, dòng của đơn khác) đều bị từ chối 409.
 * requestId chống ghi trùng: cùng orderId + requestId đã có audit thì 409.
 */
export async function updateOrderRefundDate(input: {
  orderId: string;
  cashRowId: string;
  newRefundDate: string;
  expectedRev?: number;
  reason: string;
  requestId: string;
  actorId: string;
}): Promise<{
  state: StoreDataset;
  order: Order;
  audit: RefundDateFixAudit;
  checks: RefundDateFixChecks;
}> {
  return withStoreLock(async () => {
    const newDate = input.newRefundDate?.trim();
    if (!isYmd(newDate)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Ngày hoàn mới phải đúng định dạng YYYY-MM-DD." });
    }
    if (!input.requestId?.trim() || !input.reason?.trim() || !input.actorId?.trim()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Thiếu lý do, requestId hoặc actorId để ghi audit." });
    }
    const requestId = input.requestId.trim();
    const reason = input.reason.trim();

    const pre = structuredClone(await loadStoreState());
    const order = pre.orders.find((o) => o.id === input.orderId);
    if (!order) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn hàng." });
    }
    if (input.expectedRev !== undefined && input.expectedRev !== null && Number(input.expectedRev) !== order.rev) {
      throw new TRPCError({ code: "CONFLICT", message: "Đơn đã được cập nhật ở máy khác, vui lòng tải lại trước khi sửa." });
    }
    const auditKey = `audit_refund_date:${order.id}:${requestId}`;
    if (pre.tomb?.[auditKey] !== undefined) {
      throw new TRPCError({ code: "CONFLICT", message: "requestId này đã được dùng để sửa ngày hoàn cho đơn này." });
    }
    if (order.status !== "refunded" || toIntVnd(order.refundAmount) <= 0) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Chỉ sửa được ngày hoàn của đơn đã hoàn tiền (đơn chưa hoàn hoặc chưa hoàn đủ thì dùng Hoàn tiền / Khôi phục).",
      });
    }
    const oldRefundDate = order.refundDate;
    if (oldRefundDate === newDate) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Ngày hoàn mới trùng với ngày hoàn đang lưu, không có gì để sửa." });
    }
    // Ngày hoàn thật là nguồn duy nhất: đơn có refundedAt thì ngày mới bắt
    // buộc phải khớp đúng ngày đó (tránh sửa 01/12 sai thành 1 ngày sai khác);
    // đơn legacy không có refundedAt thì ngày mới phải nằm trong khoảng
    // [ngày bán, hôm nay] — hoàn tiền không thể trước ngày bán hay ở tương lai.
    const trueYmd = ymdVN(order.refundedAt);
    if (trueYmd) {
      if (newDate !== trueYmd) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Ngày hoàn mới phải khớp ngày hoàn thật ${trueYmd} (theo thời điểm hoàn đã ghi).`,
        });
      }
    } else if (newDate < order.date || newDate > todayYmd()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Ngày hoàn mới phải nằm trong khoảng từ ngày bán đến hôm nay." });
    }

    // Xác định đúng 1 dòng chi hoàn của chính giao dịch hoàn này.
    const row = pre.cash.find((c) => c.id === input.cashRowId);
    if (!row) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy dòng sổ quỹ." });
    }
    if (row.kind !== "chi" || row.orderId !== order.id) {
      throw new TRPCError({ code: "CONFLICT", message: "Chỉ sửa được dòng chi hoàn gắn với đơn này (không sửa dòng thu hay dòng của đơn khác)." });
    }
    const linkedEvent = (order.refundEvents ?? []).find((e) => row.idemKey === `re:${e.refundId}`);
    if ((order.refundEvents ?? []).length > 0) {
      if (!linkedEvent) {
        throw new TRPCError({ code: "CONFLICT", message: "Dòng sổ quỹ này không gắn với lần hoàn tiền nào của đơn." });
      }
      if (toIntVnd(row.amount) !== toIntVnd(linkedEvent.amount)) {
        throw new TRPCError({ code: "CONFLICT", message: "Số tiền dòng chi hoàn không khớp với lần hoàn tiền của đơn." });
      }
    } else if (row.id !== order.refundCashId) {
      const chiRows = pre.cash.filter((c) => c.orderId === order.id && c.kind === "chi");
      if (chiRows.length !== 1 || chiRows[0].id !== row.id) {
        throw new TRPCError({ code: "CONFLICT", message: "Không xác định được đúng 1 dòng chi hoàn của đơn này." });
      }
    } else if (toIntVnd(row.amount) !== toIntVnd(order.refundAmount)) {
      throw new TRPCError({ code: "CONFLICT", message: "Số tiền dòng chi hoàn không khớp với tổng tiền hoàn của đơn." });
    }
    const oldCashDate = row.date;

    // Tổng tiền trước sửa (journal toàn thời gian — rebuild sau sửa phải khớp).
    const totalsBefore = refundDateFixTotals(pre.orders, pre.tickets, pre.cash);
    const refundChiBefore = pre.cash
      .filter((c) => c.orderId === order.id && c.kind === "chi")
      .reduce((s, c) => s + toIntVnd(c.amount), 0);

    // Snapshot TRƯỚC khi sửa (dataset nguyên trạng, chưa đổi ngày).
    const snapBefore = await createPreRestoreSnapshot(pre, `Truoc khi sua ngay hoan ${order.ref}`);

    // Đổi nguyên tử đúng 2 trường ngày — không đụng gì khác.
    const next = structuredClone(pre);
    const nextOrder = next.orders.find((o) => o.id === order.id)!;
    const nextRow = next.cash.find((c) => c.id === input.cashRowId)!;
    nextOrder.refundDate = newDate;
    nextRow.date = newDate;
    nextOrder.rev += 1;

    // Rebuild journal + kiểm đủ 5 điểm TRƯỚC khi save (lệch là dừng, chưa ghi gì).
    const totalsAfter = refundDateFixTotals(next.orders, next.tickets, next.cash);
    const refundChiAfter = next.cash
      .filter((c) => c.orderId === order.id && c.kind === "chi")
      .reduce((s, c) => s + toIntVnd(c.amount), 0);
    const stAfter = computeOrderPaymentState(nextOrder, next.cash);
    const checks: RefundDateFixChecks = {
      totalThuBefore: totalsBefore.thu,
      totalThuAfter: totalsAfter.thu,
      totalChiBefore: totalsBefore.chi,
      totalChiAfter: totalsAfter.chi,
      balanceBefore: totalsBefore.balance,
      balanceAfter: totalsAfter.balance,
      refundChiBefore,
      refundChiAfter,
      orderStatus: nextOrder.status,
      realizedRevenue: stAfter.realizedRevenue,
      netCashHeld: stAfter.netCashHeld,
      paymentEventCount: (nextOrder.paymentEvents ?? []).length,
      refundEventCount: (nextOrder.refundEvents ?? []).length,
      cashRowCount: next.cash.length,
    };
    if (
      totalsAfter.thu !== totalsBefore.thu ||
      totalsAfter.chi !== totalsBefore.chi ||
      totalsAfter.balance !== totalsBefore.balance ||
      refundChiAfter !== refundChiBefore ||
      nextOrder.status !== "refunded" ||
      stAfter.realizedRevenue !== 0 ||
      stAfter.netCashHeld !== 0 ||
      (nextOrder.paymentEvents ?? []).length !== (order.paymentEvents ?? []).length ||
      (nextOrder.refundEvents ?? []).length !== (order.refundEvents ?? []).length ||
      next.cash.length !== pre.cash.length
    ) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Kiểm tra sau sửa ngày hoàn không đạt (tổng thu/chi, số dư két hoặc trạng thái đơn lệch) — đã dừng trước khi ghi.",
      });
    }

    // Snapshot SAU khi sửa: chụp dataset đã đổi ngày (rev đã bump như
    // saveStoreState sẽ ghi — {...next, rev: pre.rev + 1} chính là payload
    // sau save) TRƯỚC khi save, để audit ghi đủ cả 2 snapshot id mà chỉ
    // cần save đúng 1 lần (1 lần sửa = đúng 1 rev mới). Lưu ý nhỏ: payload
    // snapshot sau chưa có key audit trong tomb (audit chỉ ghi vào `next`
    // sau khi đã có snapAfter.id) — dữ liệu nghiệp vụ (ngày đã sửa) thì
    // khớp 100% với state sau save; audit đầy đủ nằm trong state đã save.
    const snapAfter = await createPreRestoreSnapshot(
      { ...next, rev: pre.rev + 1 },
      `Sau khi sua ngay hoan ${order.ref}`,
    );

    const audit: RefundDateFixAudit = {
      kind: "refund_date_fix",
      orderId: order.id,
      orderRef: order.ref,
      cashRowId: row.id,
      oldRefundDate,
      oldCashDate,
      newRefundDate: newDate,
      reason,
      actorId: input.actorId.trim(),
      requestId,
      correctedAt: Date.now(),
      storeRevBefore: pre.rev,
      storeRevAfter: pre.rev + 1,
      snapshotBeforeId: snapBefore.id,
      snapshotAfterId: snapAfter.id,
    };
    next.tomb = { ...(next.tomb ?? {}), [auditKey]: JSON.stringify(audit) };

    const saved = await saveStoreState(next);
    const finalOrder = saved.orders.find((o) => o.id === order.id)!;
    return { state: saved, order: finalOrder, audit, checks };
  });
}

/** Tổng thu/chi toàn thời gian từ journal rebuild (không lọc kỳ). */
function refundDateFixTotals(
  orders: readonly Order[],
  tickets: readonly RepairTicket[],
  cash: readonly CashEntry[],
): { thu: number; chi: number; balance: number } {
  const entries = buildJournalEntries(orders, tickets, cash);
  const thu = entries.reduce((s, e) => s + e.thu, 0);
  const chi = entries.reduce((s, e) => s + e.chi, 0);
  return { thu, chi, balance: thu - chi };
}

// ============================================================================
// PHIẾU SỬA CHỮA (6 TRẠNG THÁI, TRỪ/HOÀN TỒN PIN-LINH KIỆN, THU NỢ)
// ============================================================================

// Việc 3 (08/12) — chốt chặn server theo luật cũ (server.js ~1389):
// part gắn từ kho (có productId) chỉ được là pin hoặc linh kiện. Phụ kiện
// (dây, bộ sạc, tai nghe...) bán qua giỏ, không gắn vào phiếu sửa.
// Phiếu CŨ đã có part phụ kiện được giữ nguyên snapshot khi sửa: chỉ chặn
// part MỚI thêm (id chưa có trong phiếu cũ) — truyền keepPartIds là tập id
// part cũ của phiếu đang sửa; create thì để trống.
const WAREHOUSE_TICKET_KINDS = new Set(["pin", "linh_kien"]);

function assertTicketWarehouseParts(
  parts: Array<{ id?: string; name: string; productId: string | null }>,
  products: Array<{ id: string; kind: string; name: string }>,
  keepPartIds: ReadonlySet<string> = new Set(),
): void {
  for (const part of parts) {
    if (!part.productId || (part.id && keepPartIds.has(part.id))) continue;
    const prod = products.find((x) => x.id === part.productId);
    if (prod && !WAREHOUSE_TICKET_KINDS.has(prod.kind)) {
      throw new Error(
        `Phụ kiện "${prod.name}" không gắn vào phiếu sửa chữa được — chỉ pin và linh kiện trong kho mới gắn được vào phiếu.`,
      );
    }
  }
}

// Việc 4 (08/12) — giữ luật cũ "Thiếu giá khách" (server.js ~1421) cho
// part NGOÀI KHO mới thêm: giá thay (giá tính khách) bắt buộc > 0.
// Giá gốc thì KHÔNG bắt buộc (trống/thiếu = 0, lời = giá thay).
// 14/12 sửa NO-GO checker: giá tính KHÔNG được thấp hơn giá vốn — chặn ở
// server cho part mới VÀ part cũ bị sửa giá (client lưu thẳng phần đang
// gõ dở / sửa giá trong form từng vòng qua được nút "+ LK ngoài").
// Part cũ giữ nguyên snapshot (cùng id + cùng cost/sale như đã lưu) thì
// không chặn lại, để sửa trường khác trên phiếu cũ không bị kẹt vì dữ
// liệu lịch sử; đã đụng vào giá thì phải đúng luật.
function assertExternalPartSale(
  parts: Array<{ id?: string; name: string; productId: string | null; cost: number; sale: number }>,
  keepPartIds: ReadonlySet<string> = new Set(),
  oldPartsById: ReadonlyMap<string, { cost: number; sale: number }> = new Map(),
): void {
  for (const part of parts) {
    if (part.productId) continue;
    if (part.id && keepPartIds.has(part.id)) {
      const old = oldPartsById.get(part.id);
      if (old && toIntVnd(old.cost) === toIntVnd(part.cost) && toIntVnd(old.sale) === toIntVnd(part.sale)) {
        continue;
      }
    }
    if (Math.max(0, toIntVnd(part.sale)) <= 0) {
      throw new Error(
        `Thiếu giá thay của linh kiện ngoài kho "${part.name}" — vui lòng nhập giá tính khách.`,
      );
    }
    if (toIntVnd(part.sale) < toIntVnd(part.cost)) {
      throw new Error(
        `Giá tính không được thấp hơn giá vốn linh kiện ngoài kho "${part.name}".`,
      );
    }
  }
}

/**
 * Luật pin (20/12, lỗi nặng 5): pin kho chưa có giá bán thì KHÔNG thêm
 * vào phiếu được, không lấy giá gốc thay; giá pin (gốc + khách) lấy từ
 * kho, không gõ tay khác giá kho. Part pin cũ giữ nguyên snapshot
 * (cùng id + cùng cost/sale đã lưu) không chặn lại khi sửa trường khác.
 */
function assertPinWarehouseParts(
  parts: Array<{ id?: string; name: string; productId: string | null; cost: number; sale: number }>,
  products: Array<{ id: string; kind: string; name: string; cost: number; price: number }>,
  keepPartIds: ReadonlySet<string> = new Set(),
  oldPartsById: ReadonlyMap<string, { cost: number; sale: number }> = new Map(),
): void {
  for (const part of parts) {
    if (!part.productId) continue;
    const prod = products.find((x) => x.id === part.productId);
    if (!prod || prod.kind !== "pin") continue;
    if (part.id && keepPartIds.has(part.id)) {
      const old = oldPartsById.get(part.id);
      if (old && toIntVnd(old.cost) === toIntVnd(part.cost) && toIntVnd(old.sale) === toIntVnd(part.sale)) continue;
    }
    if (toIntVnd(prod.price) <= 0) {
      throw new Error(
        `Pin "${prod.name}" chưa có giá bán trong kho, không thêm vào phiếu được. Hãy nhập giá bán pin ở Kho trước.`,
      );
    }
    if (toIntVnd(part.sale) !== toIntVnd(prod.price) || toIntVnd(part.cost) !== toIntVnd(prod.cost)) {
      throw new Error(
        `Giá pin "${prod.name}" phải lấy từ kho (gốc ${toIntVnd(prod.cost).toLocaleString("vi-VN")}đ, bán ${toIntVnd(prod.price).toLocaleString("vi-VN")}đ), không gõ tay giá khác.`,
      );
    }
  }
}

/**
 * Chuẩn hóa mảng machines thô từ client/router (12/12, phiếu nhiều máy).
 * undefined/null → null (đường legacy). Mảng rỗng → lỗi (phiếu cần ≥1 máy).
 * Máy nào thiếu model → lỗi tiếng Việt đúng số máy đó. Linh kiện thiếu id
 * thì cấp id mới; id máy thiếu thì cấp id mới.
 */
function normalizeMachinesInput(raw: unknown): TicketMachine[] | null {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("Phiếu cần có ít nhất một máy.");
  const out: TicketMachine[] = [];
  for (let i = 0; i < raw.length; i++) {
    const m = normalizeTicketMachine(raw[i], makeId("tmc"));
    if (!m) throw new Error(`Máy số ${i + 1}: vui lòng nhập tên/mã máy.`);
    for (const part of m.parts) {
      if (!part.id) part.id = makeId("tp");
    }
    out.push(m);
  }
  return out;
}

export async function createRepairTicket(input: {
  model?: string;
  imei?: string;
  color?: string;
  customerName?: string;
  customerPhone?: string;
  intake?: string;
  note?: string;
  unlockPassword?: string;
  conditionTags?: string[];
  accessories?: string[];
  repairDirection?: string;
  parts?: TicketPart[];
  laborFee?: number;
  price?: number;
  /** Giảm giá hợp lệ (Bot riêng): 0 <= discount <= tạm tính, server chặn vượt. */
  discount?: number;
  warrantyMonths?: number;
  warrantyTest7?: boolean;
  expectedReturnDate?: string | null;
  date?: string;
  /** Đường phiếu nhiều máy (12/12): mảng máy thô; có machines thì bắt tên + model từng máy, gộp trường tổng hợp từ mọi máy. 13/12: SĐT khách KHÔNG bắt buộc nữa. */
  machines?: unknown;
  actorRole?: string;
}): Promise<{ state: StoreDataset; ticket: RepairTicket }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    // 12/12 phiếu nhiều máy: chuẩn hóa từng máy; thiếu model máy nào thì
    // báo đúng số máy đó bằng tiếng Việt.
    const machines = normalizeMachinesInput(input.machines);
    if (machines) {
      // 13/12: chỉ bắt tên khách hàng — SĐT khách KHÔNG bắt buộc nữa (anh
      // chốt); SĐT trống lưu "" lên phiếu, nhóm khách fallback theo tên
      // (customerKeyOf) nên không tạo bản ghi khách rỗng, không phá dedup.
      if (!String(input.customerName || "").trim()) throw new Error("Vui lòng nhập tên khách hàng.");
    }
    const model = machines ? machines[0].model : String(input.model || "").trim();
    if (!model) throw new Error("Vui lòng nhập tên/mã máy.");

    const parts: TicketPart[] = machines
      ? machines.flatMap((m) => m.parts)
      : (input.parts ?? [])
      .filter((p) => String(p.name || "").trim().length > 0)
      .map((p) => {
        const isWarehouse = p.src === "kho" || (p.src !== "ngoai" && Boolean(p.productId));
        const productId = isWarehouse ? p.productId || null : null;
        return {
          id: p.id || makeId("tp"),
          name: String(p.name || "").trim(),
          cost: Math.max(0, toIntVnd(p.cost)),
          sale: Math.max(0, toIntVnd(p.sale)),
          productId,
          src: productId ? "kho" : "ngoai",
        };
      });

    if (input.actorRole !== "ADMIN") {
      for (const part of parts) {
        const prod = part.productId ? state.products.find((x) => x.id === part.productId) : undefined;
        if (prod) part.cost = Math.max(0, toIntVnd(prod.cost));
      }
      if (machines) {
        const costById = new Map(parts.map((p) => [p.id, p.cost]));
        for (const m of machines) for (const p of m.parts) if (p.id && costById.has(p.id)) p.cost = costById.get(p.id) ?? p.cost;
      }
    }
    // Luật pin: tối đa 1 pin kho trên 1 phiếu
    const pinCount = parts.filter((p) => {
      if (!p.productId) return false;
      const prod = state.products.find((x) => x.id === p.productId);
      return prod?.kind === "pin";
    }).length;
    if (pinCount > 1) throw new Error("Mỗi phiếu sửa chỉ được chọn tối đa 1 pin trong kho.");

    // Việc 3 (08/12): chỉ pin + linh kiện kho mới gắn được vào phiếu.
    assertTicketWarehouseParts(parts, state.products);

    // Việc 4 (08/12): part ngoài kho mới phải có giá thay (giá khách).
    assertExternalPartSale(parts);
    assertPinWarehouseParts(parts, state.products);

    // Kiểm tra tồn kho dự kiến cho linh kiện trong kho
    const needed = new Map<string, number>();
    for (const part of parts) {
      if (!part.productId) continue;
      const prod = state.products.find((x) => x.id === part.productId);
      if (!prod || !isStockTracked(prod.kind)) continue;
      const cnt = (needed.get(prod.id) ?? 0) + 1;
      if (toIntVnd(prod.qty) < cnt) {
        throw new Error(`Linh kiện trong kho "${prod.name}" chỉ còn ${prod.qty}, không đủ chọn ${cnt}.`);
      }
      needed.set(prod.id, cnt);
    }

    const laborFee = machines ? ticketMachinesGrandTotals(machines).laborFee : Math.max(0, toIntVnd(input.laborFee));
    const partsSale = parts.reduce((s, p) => s + p.sale, 0);
    // Đường machines: giá phiếu luôn = tổng từng máy (bỏ qua input.price);
    // đường legacy giữ nguyên hành vi cũ.
    const subtotal = partsSale + laborFee;
    const discount = toIntVnd(input.discount);
    if (discount < 0) throw new Error("Giảm giá không được âm.");
    if (discount > subtotal) throw new Error("Giảm giá lớn hơn tổng phiếu, không lưu được.");
    // Có discount thì công thức tạm tính − giảm thắng cả đường legacy
    // input.price, không để giá gửi kèm ghi đè làm mất giảm.
    const computedPrice = machines || discount > 0
      ? subtotal - discount
      : input.price !== undefined && input.price >= 0
        ? toIntVnd(input.price)
        : subtotal - discount;
    const ymd = machines ? machines[0].date : isYmd(input.date) ? input.date : todayYmd();

    const ticket: RepairTicket = {
      id: makeId("tkt"),
      date: ymd,
      createdAt: Date.now(),
      status: "nhan_may",
      model,
      imei: machines ? machines[0].imei : String(input.imei || "").trim(),
      color: String(input.color || "").trim(),
      customerName: String(input.customerName || "").trim(),
      customerPhone: String(input.customerPhone || "").trim(),
      intake: machines ? machines[0].intake : String(input.intake || "").trim(),
      note: String(input.note || "").trim(),
      partsNote: parts.map((p) => `${p.src === "kho" ? "[Kho]" : "[Ngoài]"} ${p.name}`).join(", "),
      unlockPassword: machines ? machines[0].unlockPassword : String(input.unlockPassword || "").trim(),
      conditionTags: input.conditionTags ?? [],
      accessories: input.accessories ?? [],
      repairDirection: input.repairDirection || "Sửa chữa",
      parts,
      laborFee,
      discount: discount || undefined,
      costTotal: ticketPartsCost(parts),
      price: computedPrice,
      costBasisTotal: computedPrice,
      warrantyMonths: machines ? machines[0].warrantyMonths : Math.max(0, toIntVnd(input.warrantyMonths)),
      warrantyTest7: machines ? machines[0].warrantyTest7 : Boolean(input.warrantyTest7),
      warrantyUntil: null,
      returnDate: null,
      paidAt: null,
      expectedReturnDate: isYmd(input.expectedReturnDate) ? input.expectedReturnDate : null,
      method: "tien_mat",
      machines: machines ?? undefined,
      rev: 1,
    };

    state.tickets.push(ticket);
    const saved = await saveStoreState(state);
    return { state: saved, ticket };
  });
}

export async function deleteRepairTicket(
  input: { ticketId: string },
  // 30/12 anh chốt: chỉ ADMIN xóa phiếu (thay quyền cũ scope ban).
  // LK3 xóa cả cụm (phiếu + đơn thuần phiếu) giữ nguyên cho ADMIN;
  // phiếu đã có tiền vẫn chặn xóa cứng bên dưới.
  actorRole?: string,
): Promise<{ state: StoreDataset; ticketId: string; orderIds: string[]; cashIds: string[] }> {
  return withStoreLock(async () => {
    // 30/12: SALES không xóa phiếu nào (kể cả chưa thu/chưa đơn).
    if (actorRole && actorRole !== "ADMIN") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được xóa phiếu sửa chữa. Nhân viên bán hàng không xóa nợ/lịch sử thanh toán." });
    }
    const state = structuredClone(await loadStoreState());
    const ticket = state.tickets.find((item) => item.id === input.ticketId);
    if (!ticket) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy phiếu sửa chữa." });
    if (ticket.status === "cancelled") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Phiếu đã hủy, không xóa cứng để giữ audit." });
    }

    // 10/12 (kiem-truoc-dang-vc31-1012, điểm 3) — KHÓA xóa hẳn phiếu đã có
    // tiền (trả trước trực tiếp, tiền của đơn liên kết, hoặc đã hoàn tiền):
    // dùng Hủy phiếu + Hoàn tiền để giữ lại lịch sử, không xóa cứng.
    if (hasTicketMoneyTransaction(ticket, state.orders, state.cash)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Phiếu này đã phát sinh giao dịch tiền, không thể xóa hẳn. Hãy dùng Hủy phiếu + Hoàn tiền để giữ lại lịch sử.",
      });
    }

    const linkedOrders = state.orders.filter(
      (order) =>
        order.id === ticket.linkedOrderId ||
        order.id === ticket.payOrderId ||
        order.linkedTicketId === ticket.id ||
        order.items.some((item) => item.ticketId === ticket.id),
    );
    const linkedOrderIds = new Set(linkedOrders.map((order) => order.id));

    // Chỉ xóa chung đơn THUẦN phiếu (mọi dòng đều là dòng phiếu này).
    // Đơn gộp thêm hàng độc lập thì không xóa chung — chặn để khỏi xóa
    // nhầm tiền/hàng của giao dịch khác.
    if (linkedOrders.length > 0) {
      const isTicketOnlyOrder = linkedOrders.every(
        (order) => order.items.length > 0 && order.items.every((item) => item.ticketId === ticket.id),
      );
      if (!isTicketOnlyOrder) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Đơn liên kết có thêm hàng độc lập, không thể xóa chung với phiếu." });
      }
    }

    // LK3 (07/12) — XÓA HẲN CẢ CỤM, theo luật anh chốt 06/12 "đơn sai thì
    // xóa hẳn" + đúng lời hứa ở nút Xóa phiếu (repairs.tsx: "Hệ thống sẽ
    // xóa phiếu, đơn hàng tự sinh và các dòng sổ quỹ của đơn đó"). Bản cũ
    // chặn mọi phiếu đã phát sinh giao dịch, và khi xóa được thì chỉ
    // tombstone phiếu + chuyển đơn sang cancelled + giữ dòng tiền gắn nhãn
    // audit — trái luật xóa hẳn nên Đơn hàng/Sổ quỹ vẫn thấy dấu vết.
    // Chỉ dùng cho PHIẾU GHI NHẦM (có xác nhận ở UI). ADMIN xóa cả cụm;
    // SALES chỉ xóa được phiếu KHÔNG còn đơn liên kết (chặn 409 ở trên,
    // đúng luật cũ) — tiền đã thu thật thì dùng Hủy phiếu + Hoàn tiền,
    // không dùng đường này.
    // Mọi dòng tiền liên đới đều bị xóa thật: dòng thu trực tiếp của phiếu
    // (ticketId), dòng thu/chi của đơn tự sinh (orderId). Không tạo dòng
    // tiền mới, không đổi số tiền/lời/nợ của dữ liệu còn lại.
    const deletedCash = state.cash.filter(
      (entry) => entry.ticketId === ticket.id || (entry.orderId && linkedOrderIds.has(entry.orderId)),
    );
    const deletedCashIds = deletedCash.map((entry) => entry.id);

    // Đơn sửa chữa tự sinh đã trừ kho lúc trả máy; xóa cả cụm thì trả lại
    // đúng tồn kho. Đơn đã cancelled/refunded trước đó đã hoàn dòng hàng,
    // nên không hoàn lại lần hai.
    for (const order of linkedOrders) {
      if (order.status === "cancelled" || order.status === "refunded") continue;
      for (const item of order.items) {
        if (!item.productId || !isStockTracked(item.kind)) continue;
        const product = state.products.find((candidate) => candidate.id === item.productId);
        if (!product) continue;
        if (isPhoneKind(product.kind)) {
          product.qty = 1;
          product.status = "trong_kho";
        } else {
          product.qty = Math.max(0, toIntVnd(product.qty)) + Math.max(1, toIntVnd(item.qty, 1));
          product.status = product.qty > 0 ? "trong_kho" : "het_hang";
        }
        product.rev += 1;
        product.updatedAt = Date.now();
      }
    }

    // Dòng phiếu trong đơn thường là dịch vụ (productId = null), nhưng pin
    // và linh kiện kho đã bị trừ riêng lúc trả máy. Hoàn theo các cờ tiêu thụ
    // của phiếu, giữ lại ID món bị thiếu để backup/đối soát và xóa cờ khi đã
    // hoàn đủ, nhờ đó retry/xóa sau hủy đơn không hoàn kho hai lần.
    const restoreIds = (ids: string[] | null | undefined) => {
      const remaining: string[] = [];
      for (const id of ids ?? []) {
        const product = state.products.find((candidate) => candidate.id === id);
        if (!product) {
          remaining.push(id);
          continue;
        }
        product.qty = Math.max(0, toIntVnd(product.qty)) + 1;
        product.status = product.qty > 0 ? "trong_kho" : "het_hang";
        product.rev += 1;
        product.updatedAt = Date.now();
      }
      return remaining;
    };
    const pinIds = ticket.pinUsedIds ?? [];
    const remainingPinIds = restoreIds(pinIds);
    const remainingPartIds = restoreIds(ticket.partUsedIds);
    ticket.pinUsedIds = remainingPinIds.length ? remainingPinIds : null;
    ticket.partUsedIds = remainingPartIds.length ? remainingPartIds : null;

    // Snapshot dòng tiền trước khi xóa — chỉ để backup/đối soát qua tomb
    // (tomb không hiện ở UI nào).
    const auditCash = deletedCash
      .map((entry) => ({
        id: entry.id,
        amount: entry.amount,
        kind: entry.kind,
        method: entry.method,
        date: entry.date,
        note: entry.note,
      }));
    // Xóa hẳn: phiếu + đơn tự sinh + mọi dòng tiền liên đới biến mất khỏi
    // state sống (không còn bản ghi cancelled, không còn dòng audit).
    state.cash = state.cash.filter(
      (entry) => !(entry.ticketId === ticket.id || (entry.orderId && linkedOrderIds.has(entry.orderId))),
    );
    state.orders = state.orders.filter((order) => !linkedOrderIds.has(order.id));

    // Tomb chỉ dùng cho backup/đối soát; các bản ghi nghiệp vụ đã xóa hẳn
    // khỏi state sống.
    state.tomb = {
      ...(state.tomb ?? {}),
      [`deleted_repair:${ticket.id}`]: JSON.stringify({
        deletedAt: Date.now(),
        orderIds: [...linkedOrderIds],
        cashIds: deletedCashIds,
        cashRows: auditCash,
        reason: `${actorRole && actorRole !== "ADMIN" ? "Nhân viên" : "Admin"} xóa phiếu nhập sai — xóa hẳn phiếu + đơn tự sinh + dòng tiền liên đới (LK3)`,
      }),
    };
    state.tickets = state.tickets.filter((item) => item.id !== ticket.id);
    const saved = await saveStoreState(state);
    return { state: saved, ticketId: ticket.id, orderIds: [...linkedOrderIds], cashIds: deletedCashIds };
  });
}

export async function updateRepairTicket(input: {
  ticketId: string;
  model?: string;
  imei?: string;
  color?: string;
  customerName?: string;
  customerPhone?: string;
  intake?: string;
  note?: string;
  unlockPassword?: string;
  parts?: TicketPart[];
  laborFee?: number;
  price?: number;
  /** Giảm giá hợp lệ: gửi số mới (kể cả 0 để xóa giảm); không gửi thì
   * giữ discount hiện tại của phiếu, tổng luôn trừ discount. */
  discount?: number;
  warrantyMonths?: number;
  warrantyTest7?: boolean;
  date?: string;
  /** Đường phiếu nhiều máy (12/12): mảng máy thô; có machines thì gộp linh kiện mọi máy thành parts phẳng, chạy chung luật kiểm bên dưới. */
  machines?: unknown;
  actorRole?: string;
  /** 20/12 (lỗi nặng 3): rev lúc mở form — lệch là 409, không ghi đè. */
  expectedRev?: number;
}): Promise<{ state: StoreDataset; ticket: RepairTicket }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const ticket = state.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new Error("Không tìm thấy phiếu sửa chữa.");
    if (input.expectedRev !== undefined && input.expectedRev !== null && Number(input.expectedRev) !== ticket.rev) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Phiếu đã bị sửa ở nơi khác. Hãy tải lại dữ liệu rồi sửa lại, không lưu form cũ.",
      });
    }
    if (ticket.status === "cancelled") {
      throw new TRPCError({ code: "CONFLICT", message: `Phiếu đã hủy lúc ${ticket.cancelledAt ? new Date(ticket.cancelledAt).toLocaleString("vi-VN") : "trước đó"} vì ${ticket.cancelReason || "không rõ lý do"}, không thể sửa.` });
    }
    if (ticket.status === "da_tra") {
      throw new Error("Phiếu đã trả máy và kết sổ không thể sửa danh sách linh kiện.");
    }

    // 12/12 phiếu nhiều máy: chuẩn hóa từng máy, gộp linh kiện mọi máy
    // thành parts phẳng để chạy chung block kiểm (pin ≤1/phiếu, linh kiện
    // kho, giá thay ngoài kho, tồn kho) bên dưới.
    let machines: TicketMachine[] | null = null;
    if (input.machines !== undefined) {
      machines = normalizeMachinesInput(input.machines);
      if (machines) input.parts = machines.flatMap((m) => m.parts);
    }

    if (input.model !== undefined) {
      const m = String(input.model || "").trim();
      if (!m) throw new Error("Tên/mã máy không được để trống.");
      ticket.model = m;
    }
    if (input.imei !== undefined) ticket.imei = String(input.imei || "").trim();
    if (input.color !== undefined) ticket.color = String(input.color || "").trim();
    if (input.customerName !== undefined) ticket.customerName = String(input.customerName || "").trim();
    if (input.customerPhone !== undefined) ticket.customerPhone = String(input.customerPhone || "").trim();
    if (input.intake !== undefined) ticket.intake = String(input.intake || "").trim();
    if (input.note !== undefined) ticket.note = String(input.note || "").trim();
    if (input.unlockPassword !== undefined) ticket.unlockPassword = String(input.unlockPassword || "").trim();
    // Vừa #2 (07/12): sửa ngày tiếp nhận — trước đây router strip `date`
    // nên không tới được đây. Chặn như PATCH server cũ (BAD_DATE /
    // FUTURE_DATE): sai định dạng hoặc tương lai thì báo rõ thay vì âm
    // thầm giữ ngày cũ; hợp lệ thì cập nhật thật.
    if (input.date !== undefined) {
      const err = validateIntakeDate(input.date);
      if (err) throw new Error(err);
      ticket.date = input.date.trim();
    }
    if (input.warrantyMonths !== undefined) ticket.warrantyMonths = Math.max(0, toIntVnd(input.warrantyMonths));
    if (input.warrantyTest7 !== undefined) ticket.warrantyTest7 = Boolean(input.warrantyTest7);

    if (input.parts !== undefined) {
      // Rà unslop 18/12 + checker NO-GO vòng 2: part dữ liệu cũ có thể
      // không có id (backup cũ); SALES nhận cost=0 nên khớp id trượt là
      // xóa vốn thật — kể cả khi SALES sửa giá khách (quyền đã chốt) hay
      // đổi tên part. Khớp part cũ theo tầng, mỗi part cũ chỉ khớp 1 lần:
      // id → tên+giá+productId → tên+productId (đổi giá) →
      // giá+productId (đổi tên) → cùng vị trí+productId (đổi cả hai;
      // form sửa tại chỗ giữ nguyên thứ tự, part mới thêm ở cuối nên
      // không cướp vốn part cũ — regression "them part moi").
      const inputParts = input.parts.filter((p) => String(p.name || "").trim().length > 0);
      const productIdOf = (p: TicketPart) =>
        p.src === "kho" || (p.src !== "ngoai" && Boolean(p.productId)) ? p.productId || null : null;
      const matchedOld: Array<TicketPart | undefined> = inputParts.map((p) =>
        p.id ? ticket.parts.find((x) => x.id === p.id) : undefined,
      );
      if (input.actorRole !== "ADMIN") {
        const usedOld = new Set(matchedOld.filter(Boolean));
        const tiers: Array<(x: TicketPart, p: TicketPart) => boolean> = [
          (x, p) =>
            x.name === String(p.name || "").trim() &&
            toIntVnd(x.sale) === Math.max(0, toIntVnd(p.sale)) &&
            (x.productId || null) === productIdOf(p),
          (x, p) => x.name === String(p.name || "").trim() && (x.productId || null) === productIdOf(p),
          (x, p) => toIntVnd(x.sale) === Math.max(0, toIntVnd(p.sale)) && (x.productId || null) === productIdOf(p),
        ];
        for (const tier of tiers) {
          inputParts.forEach((p, i) => {
            if (matchedOld[i]) return;
            const found = ticket.parts.find((x) => !usedOld.has(x) && tier(x, p));
            if (found) {
              matchedOld[i] = found;
              usedOld.add(found);
            }
          });
        }
        inputParts.forEach((p, i) => {
          if (matchedOld[i]) return;
          const sameSlot = ticket.parts[i];
          if (sameSlot && !usedOld.has(sameSlot) && (sameSlot.productId || null) === productIdOf(p)) {
            matchedOld[i] = sameSlot;
            usedOld.add(sameSlot);
          }
        });
      }
      const parts: TicketPart[] = inputParts
        .map((p, i) => {
          const productId = productIdOf(p);
          const existingPart = matchedOld[i];
          const warehouseProduct = productId ? state.products.find((x) => x.id === productId) : undefined;
          return {
            id: p.id || makeId("tp"),
            name: String(p.name || "").trim(),
            // N6: SALES khong nhan cost nen gui 0; giu cost cu / lay von kho phia server, khong xoa von that.
            cost: input.actorRole !== "ADMIN" && existingPart
              ? Math.max(0, toIntVnd(existingPart.cost))
              : input.actorRole !== "ADMIN" && warehouseProduct
                ? Math.max(0, toIntVnd(warehouseProduct.cost))
                : Math.max(0, toIntVnd(p.cost)),
            sale: Math.max(0, toIntVnd(p.sale)),
            productId,
            src: productId ? "kho" : "ngoai",
          };
        });

      const pinCount = parts.filter((p) => {
        if (!p.productId) return false;
        const prod = state.products.find((x) => x.id === p.productId);
        return prod?.kind === "pin";
      }).length;
      if (pinCount > 1) throw new Error("Mỗi phiếu sửa chỉ được chọn tối đa 1 pin trong kho.");

      // Việc 3 (08/12): chỉ pin + linh kiện kho mới gắn được vào phiếu;
      // part cũ của phiếu (cùng id) giữ nguyên snapshot, chỉ chặn part mới.
      assertTicketWarehouseParts(parts, state.products, new Set(ticket.parts.map((p) => p.id).filter(Boolean) as string[]));

      // Việc 4 (08/12) + 14/12: part ngoài kho mới/sửa giá phải có giá
      // thay > 0 và giá tính không thấp hơn giá vốn; part cũ nguyên
      // snapshot thì giữ nguyên.
      assertExternalPartSale(
        parts,
        new Set(ticket.parts.map((p) => p.id).filter(Boolean) as string[]),
        new Map(
          ticket.parts
            .filter((p) => p.id)
            .map((p) => [p.id as string, { cost: p.cost, sale: p.sale }]),
        ),
      );

      assertPinWarehouseParts(
        parts,
        state.products,
        new Set(ticket.parts.map((p) => p.id).filter(Boolean) as string[]),
        new Map(
          ticket.parts
            .filter((p) => p.id)
            .map((p) => [p.id as string, { cost: p.cost, sale: p.sale }]),
        ),
      );

      const needed = new Map<string, number>();
      for (const part of parts) {
        if (!part.productId) continue;
        const prod = state.products.find((x) => x.id === part.productId);
        if (!prod || !isStockTracked(prod.kind)) continue;
        const cnt = (needed.get(prod.id) ?? 0) + 1;
        if (toIntVnd(prod.qty) < cnt) {
          throw new Error(`Linh kiện trong kho "${prod.name}" chỉ còn ${prod.qty}, không đủ chọn ${cnt}.`);
        }
        needed.set(prod.id, cnt);
      }

      ticket.parts = parts;
      ticket.partsNote = parts.map((p) => `${p.src === "kho" ? "[Kho]" : "[Ngoài]"} ${p.name}`).join(", ");
      ticket.costTotal = ticketPartsCost(parts);
    }

    if (input.laborFee !== undefined) {
      ticket.laborFee = Math.max(0, toIntVnd(input.laborFee));
    }

    if (machines) {
      // Gộp trường tổng hợp từ mọi máy (model/IMEI/ngày/BH lấy từ máy đầu);
      // parts/costTotal đã gộp qua input.parts ở block trên.
      const first = machines[0];
      const totals = ticketMachinesGrandTotals(machines);
      if (input.actorRole !== "ADMIN") {
        const costById = new Map(ticket.parts.map((p) => [p.id, p.cost]));
        for (const m of machines) for (const p of m.parts) if (p.id && costById.has(p.id)) p.cost = costById.get(p.id) ?? p.cost;
      }
      ticket.machines = machines;
      ticket.model = first.model;
      ticket.imei = first.imei;
      ticket.unlockPassword = first.unlockPassword;
      ticket.intake = first.intake;
      ticket.date = first.date;
      ticket.laborFee = totals.laborFee;
      ticket.warrantyMonths = first.warrantyMonths;
      ticket.warrantyTest7 = first.warrantyTest7;
    } else if (Array.isArray(ticket.machines) && ticket.machines.length > 0) {
      // Sửa kiểu legacy trên phiếu đã có machines (client cũ): suy lại 1 máy
      // từ trường tổng hợp để machines không lệch tiền/linh kiện.
      ticket.machines = ticketMachines(ticket, { forceLegacy: true });
    }

    const partsSale = ticket.parts.reduce((s, p) => s + Math.max(0, toIntVnd(p.sale)), 0);
    // 26/12 checker Vừa 1: sửa phiếu phải giữ discount trong tổng.
    // Công thức duy nhất: giá khách linh kiện + tiền công − giảm giá.
    // Không gửi discount = giữ giảm hiện tại; gửi 0 = xóa giảm rõ ràng.
    const subtotal = partsSale + toIntVnd(ticket.laborFee);
    const nextDiscount = input.discount !== undefined ? toIntVnd(input.discount) : Math.max(0, toIntVnd(ticket.discount));
    if (nextDiscount < 0) throw new Error("Giảm giá không được âm.");
    if (nextDiscount > subtotal) {
      throw new Error("Giảm giá lớn hơn tổng phiếu, không lưu được. Hãy sửa lại giảm giá trong form phiếu.");
    }
    // input.price chỉ còn là đường legacy khi phiếu không có giảm giá và
    // client không gửi discount; có discount thì công thức trên thắng,
    // không để giá cũ ghi đè làm mất giảm.
    const nextPrice =
      input.discount === undefined && nextDiscount === 0 && input.price !== undefined && input.price >= 0
        ? toIntVnd(input.price)
        : subtotal - nextDiscount;
    ticket.discount = nextDiscount || undefined;
    const paymentBeforeChange = summarizeTicketPayment(ticket, state.orders, state.cash);
    if (nextPrice < paymentBeforeChange.paidTotal) {
      throw new Error(
        `Không thể giảm giá phiếu xuống ${nextPrice.toLocaleString("vi-VN")}đ vì đã thu ${paymentBeforeChange.paidTotal.toLocaleString("vi-VN")}đ. Hãy hoàn tiền/điều chỉnh rõ ràng trước rồi mới sửa giá.`,
      );
    }
    ticket.price = nextPrice;
    ticket.costBasisTotal = ticket.price;
    ticket.rev += 1;

    const saved = await saveStoreState(state);
    return { state: saved, ticket };
  });
}

export async function updateRepairTicketStatus(input: {
  ticketId: string;
  status: TicketStatus;
  /** 22/12 vòng 2: các trường tiền/trả máy cũ chỉ còn để tương thích chữ
   * ký — chuyển sang da_tra qua hàm này bị chặn, trả máy + thu tiền chỉ
   * qua checkout giỏ Bán nhanh (một implementation duy nhất). */
  paymentIntent?: TicketPaymentIntent;
  paidAmount?: number;
  dueDate?: string | null;
  warrantyMonths?: number;
  warrantyTest7?: boolean;
  returnDate?: string;
  /** L1 (13/12, N2): khóa chống trả máy/thu trùng — retry cùng key trong 10 phút trả nguyên trạng. */
  idempotencyKey?: string;
  /** Người thao tác (router lấy từ tài khoản đăng nhập, không nhận từ client). */
  operator?: string;
}): Promise<{ state: StoreDataset; ticket: RepairTicket }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  const ticket = state.tickets.find((t) => t.id === input.ticketId);
  if (!ticket) throw new Error("Không tìm thấy phiếu sửa.");
  if (ticket.status === "cancelled") {
    throw new TRPCError({ code: "CONFLICT", message: `Phiếu đã hủy lúc ${ticket.cancelledAt ? new Date(ticket.cancelledAt).toLocaleString("vi-VN") : "trước đó"} vì ${ticket.cancelReason || "không rõ lý do"}, không thể đổi trạng thái.` });
  }

  const prevStatus = ticket.status;
  const nextStatus = input.status;

  // L1 (13/12, N2): retry cùng key trong 10 phút → trả nguyên trạng, không
  // ghi thêm tiền/kho. Phủ 3 nơi key có thể nằm: event phiếu, event đơn
  // sống link, và key lần trả máy gần nhất (trường hợp `cong_no` 0đ không
  // sinh event). Kiểm TRƯỚC mọi chặn (kẹp tiền/kho) để retry không bị lỗi oan.
  if (nextStatus === "da_tra" && input.idempotencyKey?.trim()) {
    const key = input.idempotencyKey.trim();
    const now = Date.now();
    const linkMap0 = buildTicketOrderLinks(state.orders, state.tickets);
    const linkedId0 = linkMap0.get(ticket.id);
    const linked0 = linkedId0 ? state.orders.find((o) => o.id === linkedId0) : undefined;
    const keyOnTicket = hasRecentIdemKeyEvent(ticket.paymentEvents ?? [], key, now);
    const keyOnOrder = linked0 ? hasRecentIdemKeyEvent(linked0.paymentEvents ?? [], key, now) : false;
    const keyOnReturn =
      ticket.returnIdemKey === key &&
      typeof ticket.returnIdemAt === "number" &&
      now - ticket.returnIdemAt < 10 * 60 * 1000 &&
      now - ticket.returnIdemAt >= 0;
    if (keyOnTicket || keyOnOrder || keyOnReturn) return { state, ticket };
  }

  if (prevStatus === "da_tra" && nextStatus !== "da_tra") {
    const collected = summarizeTicketPayment(ticket, state.orders, state.cash).paidTotal;
    if (collected > 0) {
      throw new TRPCError({ code: "CONFLICT", message: `Phiếu đã thu ${collected.toLocaleString("vi-VN")}đ. Không thể quay trạng thái vì sẽ làm mồ côi dòng tiền; hãy dùng Hủy phiếu và ghi nhận hoàn tiền.` });
    }
  }

  // 22/12 vòng 2 (NO-GO checker): đường trả máy + thu tiền song song ngoài
  // giỏ ĐÃ XÓA — chuyển sang ĐÃ TRẢ MÁY chỉ qua checkout giỏ Bán nhanh
  // (nơi chọn rõ phương thức, phân bổ hỗn hợp, nợ/hẹn tại checkout).
  // Client cũ chưa lên bản mới gọi vào đây nhận lỗi tiếng Việt rõ, không
  // ghi tiền/kho. Hàm này chỉ còn trạng thái xử lý thường + quay lui
  // da_tra khi chưa thu đồng nào (tương thích trạng thái không tiền).
  if (nextStatus === "da_tra" && prevStatus !== "da_tra") {
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "Trả máy & kết sổ phải qua giỏ Bán nhanh: bấm Trả máy & kết sổ để đưa phiếu vào giỏ rồi thanh toán tại giỏ. Hãy cập nhật app nếu chưa thấy giỏ thanh toán phiếu.",
    });
  } else if (prevStatus === "da_tra" && nextStatus !== "da_tra") {

    // Hoàn tác trạng thái từ Đã trả về trạng thái trước → cộng lại kho linh kiện đã trừ
    for (const pid of [...(ticket.pinUsedIds ?? []), ...(ticket.partUsedIds ?? [])]) {
      const prod = state.products.find((p) => p.id === pid);
      if (!prod) continue;
      prod.qty = Math.max(0, toIntVnd(prod.qty)) + 1;
      prod.status = "trong_kho";
      prod.rev += 1;
    }
    ticket.pinUsedIds = null;
    ticket.partUsedIds = null;
    ticket.returnDate = null;
    ticket.warrantyUntil = null;
  }

  ticket.status = nextStatus;
  ticket.rev += 1;

  const saved = await saveStoreState(state);
  return { state: saved, ticket };
  });
}

export async function addTicketPayment(
  input: {
    ticketId: string;
    amount: number;
    method: PaymentMethod;
    date?: string;
    note?: string;
    /** L1 (13/12, N2): khóa chống thu trùng — retry cùng key trong 10 phút trả nguyên trạng. */
    idempotencyKey?: string;
    /** Người thao tác (router lấy từ tài khoản đăng nhập, không nhận từ client). */
    operator?: string;
  },
  // Thu nợ 3 màn (08/12): SALES được thu nợ phiếu ĐÃ TRẢ MÁY, không được
  // nhận trả trước phiếu chưa trả (giữ ADMIN). Router truyền role từ token;
  // gọi trực tiếp không kèm role = đường nội bộ cũ, giữ nguyên hành vi.
  actorRole?: string,
): Promise<{ state: StoreDataset; ticket: RepairTicket }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  const ticket = state.tickets.find((t) => t.id === input.ticketId);
  if (!ticket) throw new Error("Không tìm thấy phiếu sửa.");
  if (ticket.status === "cancelled") {
    throw new TRPCError({ code: "CONFLICT", message: `Phiếu đã hủy lúc ${ticket.cancelledAt ? new Date(ticket.cancelledAt).toLocaleString("vi-VN") : "trước đó"} vì ${ticket.cancelReason || "không rõ lý do"}, không thể thu thêm.` });
  }
  if (actorRole && actorRole !== "ADMIN" && ticket.status !== "da_tra") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được nhận trả trước; nhân viên chỉ thu nợ phiếu đã trả máy." });
  }

  // 13/12 (N2): retry cùng key trong 10 phút → trả nguyên trạng. Kiểm
  // TRƯỚC chặn thu vượt: sau lần thu đầu, dư nợ đã giảm nên retry thu đủ
  // lần đầu sẽ bị chặn oan nếu kiểm sau.
  const explicitKey = input.idempotencyKey?.trim() || "";
  if (explicitKey && hasRecentIdemKeyEvent(ticket.paymentEvents ?? [], explicitKey)) {
    return { state, ticket };
  }

  const linkMap = buildTicketOrderLinks(state.orders, state.tickets);
  const linkedOrderId = linkMap.get(ticket.id);
  if (linkedOrderId) {
    const linkedOrder = state.orders.find((o) => o.id === linkedOrderId);
    const linkedDisplayDebt = linkedOrder
      ? buildOrderDisplayPaymentStates(state.orders, state.tickets, state.cash).get(linkedOrder.id)
          ?.balanceDue ?? 0
      : 0;
    if (linkedOrder && linkedOrder.status === "partial" && linkedDisplayDebt > 0) {
      throw new Error(
        `Phiếu này đang gắn với đơn trả một phần ${linkedOrder.ref}. Vui lòng thu nốt công nợ tại tab Đơn hàng để không lệch sổ.`,
      );
    }
  }
  const sum = summarizeTicketPayment(ticket, state.orders, state.cash, linkMap);
  const amt = toIntVnd(input.amount);
  if (amt <= 0) throw new Error("Số tiền thu phải lớn hơn 0.");
  if (amt > sum.balanceDue) {
    throw new Error(`Số tiền thu vượt quá số còn thiếu (${sum.balanceDue.toLocaleString("vi-VN")}đ).`);
  }

  const ymd = isYmd(input.date) ? input.date : todayYmd();
  // 13/12: thu phiếu ghi event nguồn repair_ticket (1 event = 1 dòng cash),
  // không còn dòng cash thô.
  recordTicketPayment(state, ticket, {
    amount: amt,
    method: input.method,
    ymd,
    note:
      input.note?.trim() ||
      `${ticket.status === "da_tra" ? "Thu nợ phiếu" : "Trả trước phiếu"} · ${ticket.model}`,
    operator: input.operator,
    idempotencyKey: explicitKey || undefined,
    linkedOrderId: linkedOrderId ?? null,
  });

  if (sum.balanceDue - amt === 0) {
    ticket.paidAt = ymd;
    ticket.dueDate = null;
  }
  ticket.rev += 1;

  const saved = await saveStoreState(state);
  return { state: saved, ticket };
  });
}

/** Hủy phiếu nguyên tử: giữ dòng thu, hoàn một phần/toàn bộ, hoàn kho và ghi audit. */
export async function cancelTicket(input: {
  ticketId: string;
  refundAmount?: number;
  method?: PaymentMethod;
  reason: string;
  date?: string;
  actor?: string;
}): Promise<{ state: StoreDataset; ticket: RepairTicket }> {
  return withStoreLock(async () => {
    const state = structuredClone(await loadStoreState());
    const ticket = state.tickets.find((t) => t.id === input.ticketId);
    if (!ticket) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy phiếu sửa chữa." });
    if (ticket.status === "cancelled") {
      throw new TRPCError({ code: "CONFLICT", message: `Phiếu đã hủy lúc ${ticket.cancelledAt ? new Date(ticket.cancelledAt).toLocaleString("vi-VN") : "trước đó"} vì ${ticket.cancelReason || "không rõ lý do"}, không hủy lần hai.` });
    }

    const links = buildTicketOrderLinks(state.orders, state.tickets);
    const linkedOrderId = links.get(ticket.id);
    if (linkedOrderId) {
      const order = state.orders.find((o) => o.id === linkedOrderId);
      throw new TRPCError({
        code: "CONFLICT",
        message: `Phiếu đang gắn với đơn ${order?.ref || linkedOrderId} còn hiệu lực. Vui lòng hủy đơn trước. Sau khi hủy đơn, phiếu mới được hủy và chỉ tính phần tiền trả trực tiếp cho phiếu, không tính trùng tiền của đơn.`,
      });
    }

    const collected = summarizeTicketPayment(ticket, state.orders, state.cash, links).paidTotal;
    const refund = toIntVnd(input.refundAmount ?? (collected > 0 ? collected : 0));
    if (collected > 0 && refund <= 0) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Phiếu đã có tiền thu; số tiền hoàn phải lớn hơn 0." });
    }
    if (refund > collected) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `Không thể hoàn vượt quá số tiền khách đã trả (${collected.toLocaleString("vi-VN")}đ).` });
    }
    const reason = String(input.reason || "").trim();
    if (!reason) throw new TRPCError({ code: "BAD_REQUEST", message: "Lý do hủy phiếu là bắt buộc." });
    if (refund > 0 && input.method !== "tien_mat" && input.method !== "chuyen_khoan") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Phương thức hoàn tiền là bắt buộc khi phiếu đã có tiền." });
    }

    const ymd = isYmd(input.date) ? input.date : todayYmd();
    const refundCashId = refund > 0 ? makeId("cash_ref") : null;
    if (refundCashId) {
      state.cash.push({
        id: refundCashId,
        kind: "chi",
        amount: refund,
        method: input.method!,
        note: `Hoàn phiếu ${ticket.model} · ${reason}`,
        date: ymd,
        ticketId: ticket.id,
        createdAt: Date.now(),
      });
    }

    const refundedParts: NonNullable<RepairTicket["refundedParts"]> = [];
    const usedCounts = new Map<string, number>();
    const consumedIds = [...(ticket.pinUsedIds ?? []), ...(ticket.partUsedIds ?? [])];
    for (const productId of consumedIds) usedCounts.set(productId, (usedCounts.get(productId) ?? 0) + 1);
    for (const [productId, qty] of usedCounts) {
      const product = state.products.find((p) => p.id === productId);
      if (!product) continue;
      product.qty = Math.max(0, toIntVnd(product.qty)) + qty;
      product.status = "trong_kho";
      product.rev += 1;
      refundedParts.push({ productId, name: product.name, qty });
    }
    for (const part of ticket.parts) {
      if (!part.productId) {
        refundedParts.push({ productId: null, name: part.name, qty: 0, note: "không hoàn kho (hàng ngoài)" });
      }
    }

    ticket.priceBeforeCancel = toIntVnd(ticket.price);
    ticket.totalCollected = collected;
    ticket.totalRefunded = refund;
    ticket.remainingAmount = Math.max(0, collected - refund);
    ticket.retainedAmount = ticket.remainingAmount;
    ticket.refundedParts = refundedParts;
    ticket.status = "cancelled";
    ticket.cancelledAt = Date.now();
    ticket.cancelReason = reason;
    ticket.cancelledBy = input.actor || "admin";
    ticket.refundAmount = refund;
    ticket.refundMethod = refund > 0 ? input.method : undefined;
    ticket.refundDate = refund > 0 ? ymd : undefined;
    ticket.refundedAt = refund > 0 ? Date.now() : undefined;
    ticket.refundCashId = refundCashId;
    ticket.dueDate = null;
    ticket.paymentModel = "debt";
    ticket.rev += 1;

    // Chốt đối ứng trước khi ghi: phiếu hủy chỉ được có tiền thu thật và tối đa
    // một dòng chi hoàn; số dư tiền phải đúng bằng retainedAmount.
    const ticketEntries = buildJournalEntries(state.orders, state.tickets, state.cash).filter(
      (entry) => entry.sourceId === ticket.id && (entry.sourceType === "ticket_voided_in" || entry.sourceType === "ticket_refund"),
    );
    const journalThu = ticketEntries.reduce((sum, entry) => sum + entry.thu, 0);
    const journalChi = ticketEntries.reduce((sum, entry) => sum + entry.chi, 0);
    const refundRows = ticketEntries.filter((entry) => entry.sourceType === "ticket_refund" && entry.kind === "chi");
    if (ticketEntries.some((entry) => entry.thu < 0 || entry.chi < 0) || journalThu - journalChi !== ticket.retainedAmount || refundRows.length !== (refund > 0 ? 1 : 0)) {
      throw new TRPCError({ code: "CONFLICT", message: "Đối ứng thu/chi của phiếu không khớp; hệ thống đã hủy thao tác trước khi ghi dữ liệu." });
    }

    const saved = await saveStoreState(state);
    return { state: saved, ticket };
  });
}

// ============================================================================
// KHO HÀNG & SỔ QUỸ THỦ CÔNG
// ============================================================================

export async function upsertProduct(
  input: {
    id?: string;
    name: string;
    kind: ProductKind;
    sku?: string;
    model?: string;
    brand?: string;
    color?: string;
    imei?: string;
    // Sửa V1 (08/12, CHK-V1-01): loại cường lực ("thuong"/"cnt") — chỉ để
    // giữ lại khi sửa tay/backfill; form app không có ô nhập mới.
    type?: string;
    cost: number;
    price: number;
    qty: number;
    note?: string;
    /** 20/12 (lỗi nặng 3): rev lúc mở form — lệch là 409, không ghi đè form cũ. */
    expectedRev?: number;
  },
  // Quyền cũ (server.js:3259-3314): tạo/xóa món + sửa đủ trường chỉ app
  // Kho; scope ban PATCH chỉ được sửa GIÁ KHÁCH (M-8, để sửa giá món
  // "Chưa có giá" ngay trên màn Bán hàng) — mọi trường khác lược bỏ
  // trước khi ghi. Router truyền role từ token; gọi trực tiếp không kèm
  // role = đường nội bộ cũ, giữ nguyên hành vi (đủ quyền).
  actorRole?: string,
): Promise<{ state: StoreDataset; product: Product }> {
  return withStoreLock(async () => {
  const state = structuredClone(await loadStoreState());
  const name = String(input.name || "").trim();
  if (!name) throw new Error("Tên sản phẩm không được để trống.");

  const qty = isPhoneKind(input.kind) ? Math.min(1, Math.max(0, toIntVnd(input.qty, 1))) : Math.max(0, toIntVnd(input.qty));
  const status: Product["status"] =
    isTempQtyKind(input.kind) || input.kind === "dich_vu"
      ? "trong_kho"
      : qty > 0
        ? "trong_kho"
        : "het_hang";

  if (input.id) {
    const existing = state.products.find((p) => p.id === input.id);
    if (!existing) throw new Error("Không tìm thấy sản phẩm cần sửa.");
    // 20/12 (lỗi nặng 3): 2 tab sửa cùng lúc — form cũ (rev lệch) bị
    // chặn 409 tiếng Việt, không ghi đè qty/status/cost/price mới;
    // máy đã bán không hồi trong_kho qua form cũ để bán lại được.
    if (input.expectedRev !== undefined && input.expectedRev !== null && Number(input.expectedRev) !== existing.rev) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `Món "${existing.name}" đã bị sửa ở nơi khác. Hãy tải lại dữ liệu rồi sửa lại, không lưu form cũ.`,
      });
    }
    if (existing.status === "da_ban" && qty > 0) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `Máy "${existing.name}" đã bán, không đưa lại vào kho bằng sửa món. Hãy hủy/hoàn/trả hàng ở đơn để hồi tồn.`,
      });
    }
    // Đợt 20/12 (+ Thêm cường lực): cường lực chỉ ADMIN sửa (kể cả giá/
    // vốn qua API trực tiếp) — SALES chỉ bán món sẵn. Món khác giữ luật
    // cũ bên dưới (SALES sửa giá khách).
    const isCuongLuc = existing.kind === "cuong_luc" || input.kind === "cuong_luc";
    if (isCuongLuc && actorRole && actorRole !== "ADMIN") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được sửa cường lực." });
    }
    if (isCuongLuc && input.kind === "cuong_luc") {
      // Form cường lực luôn gửi type -> validate đủ 5 trường + trùng hệt
      // (kể cả trùng món cũ thiếu type). Vòng 2 (Nhẹ8) thu hẹp đường cũ
      // không gửi type: chỉ bỏ qua validate đầy đủ khi tên/model/kind
      // KHÔNG đổi (sửa giá món chưa có giá, backfill/xóa type món cũ) —
      // và khi đó vẫn kiểm tiền luôn (số nguyên, khách > 0, khách >=
      // gốc) để modal sửa giá cũ/API trực tiếp không đặt khách < gốc
      // hay giá lẻ thành 0đ. Đổi tên/model mà không gửi type thì
      // validate với type cũ (món chưa có type phải bổ sung loại mới
      // đổi tên/model được, câu lỗi tiếng Việt rõ).
      const nextModel = input.model?.trim() ?? existing.model;
      const identityChanged =
        existing.kind !== "cuong_luc" || name !== existing.name || nextModel !== (existing.model || "");
      const typeSent = input.type !== undefined && input.type !== "";
      if (typeSent || identityChanged) {
        const err = validateCuongLucInput(
          {
            name,
            model: nextModel,
            type: typeSent ? input.type : existing.type,
            cost: input.cost,
            price: input.price,
          },
          state.products,
          existing.id,
        );
        if (err) throw new Error(err);
      } else {
        if (!Number.isInteger(input.cost)) throw new Error("Giá gốc cường lực phải là số nguyên đồng.");
        if (input.cost < 0) throw new Error("Giá gốc cường lực không được âm.");
        if (!Number.isInteger(input.price)) throw new Error("Giá khách cường lực phải là số nguyên đồng.");
        if (input.price <= 0) throw new Error("Giá khách cường lực phải lớn hơn 0.");
        if (input.price < input.cost) throw new Error("Giá khách cường lực không được thấp hơn giá gốc.");
      }
      const nextSku = input.sku?.trim();
      if (nextSku && nextSku.toLowerCase() !== existing.sku.toLowerCase()) {
        const skuDup = state.products.find(
          (x) => x.id !== existing.id && x.sku.toLowerCase() === nextSku.toLowerCase(),
        );
        if (skuDup) throw new Error(`Mã SKU "${nextSku}" đã dùng cho món "${skuDup.name}", không dùng trùng được.`);
      }
    }
    if (actorRole && actorRole !== "ADMIN") {
      // Chỉ sửa giá khách, không đụng tên/kind/cost/tồn/mã — đúng luật cũ.
      existing.price = Math.max(0, toIntVnd(input.price));
      existing.rev += 1;
      existing.updatedAt = Date.now();
      const saved = await saveStoreState(state);
      return { state: saved, product: existing };
    }
    existing.name = name;
    existing.kind = input.kind;
    existing.sku = input.sku?.trim() || existing.sku;
    // Sửa V1 (08/12, CHK-V1-01): giữ `type` khi sửa món. Không gửi type
    // (input.type undefined, vd form app cũ) thì giữ nguyên type cũ;
    // gửi rỗng/lạ thì xóa type (về không có loại).
    if (input.type !== undefined) {
      const nt = normalizeCuongLucType(input.type);
      if (nt) existing.type = nt;
      else delete existing.type;
    }
    existing.model = input.model?.trim() ?? existing.model;
    existing.brand = input.brand?.trim() ?? existing.brand;
    existing.color = input.color?.trim() ?? existing.color;
    existing.imei = input.imei?.trim() ?? existing.imei;
    existing.cost = Math.max(0, toIntVnd(input.cost));
    existing.price = Math.max(0, toIntVnd(input.price));
    existing.qty = qty;
    existing.status = existing.status === "da_ban" && qty === 0 ? "da_ban" : status;
    // Đợt 3 tab Windows 14/12: không gửi note thì GIỮ ghi chú cũ như
    // brand/model/color/imei (trước đây gán undefined = xóa lặng).
    existing.note = input.note?.trim() ?? existing.note;
    existing.rev += 1;
    existing.updatedAt = Date.now();
    const saved = await saveStoreState(state);
    return { state: saved, product: existing };
  }

  if (actorRole && actorRole !== "ADMIN") {
    // Luật cũ POST /api/products chỉ app Kho — SALES không được tạo món mới.
    throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được thêm món mới." });
  }
  // Đợt 20/12: tạo cường lực validate đủ ở server (form + API trực tiếp
  // cùng luật validateCuongLucInput) + SKU không trùng toàn kho.
  if (input.kind === "cuong_luc") {
    const err = validateCuongLucInput(
      { name, model: input.model, type: input.type, cost: input.cost, price: input.price },
      state.products,
    );
    if (err) throw new Error(err);
    const wantedSku = input.sku?.trim();
    if (wantedSku) {
      const skuDup = state.products.find((x) => x.sku.toLowerCase() === wantedSku.toLowerCase());
      if (skuDup) throw new Error(`Mã SKU "${wantedSku}" đã dùng cho món "${skuDup.name}", không dùng trùng được.`);
    }
  }
  // Sửa V1 (08/12, CHK-V1-01): giữ `type` khi tạo món mới.
  const newType = normalizeCuongLucType(input.type);
  const product: Product = {
    id: makeId("prd"),
    // Đợt 20/12: SKU tự sinh chống trùng ở server (generateUniqueShortSku
    // sẵn có) — form đã sinh unique, server là chốt cuối khi 2 máy cùng thêm.
    sku:
      input.sku?.trim() ||
      generateUniqueShortSku(
        { kind: input.kind, name, model: input.model, brand: input.brand },
        state.products.map((x) => x.sku).filter(Boolean),
      ),
    name,
    kind: input.kind,
    ...(newType ? { type: newType } : {}),
    model: String(input.model || "").trim(),
    brand: String(input.brand || "").trim(),
    color: String(input.color || "").trim(),
    imei: String(input.imei || "").trim(),
    cost: Math.max(0, toIntVnd(input.cost)),
    price: Math.max(0, toIntVnd(input.price)),
    qty: isTempQtyKind(input.kind) ? 1 : qty,
    status,
    note: input.note?.trim(),
    rev: 1,
    createdAt: Date.now(),
  };
  state.products.unshift(product);
  const saved = await saveStoreState(state);
  return { state: saved, product };
  });
}

// Xóa hẳn món hàng (08/12, đợt xóa món test "TEST SP SALES 0812").
// Luật cũ DELETE /api/products/:id (server.js:3292-3314):
//  - chỉ app Kho (requireKho) -> 403 với scope ban; ở app mới vai trò
//    ADMIN/SALES thay scope kho/ban nên cổng ADMIN ở router
//    (internalAdminProcedure) + chặn lại ở đây khi có actorRole.
//  - không tìm thấy món -> 404.
//  - KHÔNG chặn món còn trong đơn/phiếu sống (Nhẹ 20, 23/11, quyết có
//    lý do): đơn/phiếu giữ snapshot tên/giá/vốn nên xóa món không mất dữ
//    liệu; parseParts giữ snapshot, consumePin chỉ cảnh báo rồi bỏ qua,
//    restore giữ id tombstone để đối soát. Chặn cứng từng vỡ 2 luồng
//    thật (P0 #12, Nhẹ 16) nên đã bỏ. Món đã xóa thì không bán lại được:
//    checkout món mất khỏi kho báo "Sản phẩm không tồn tại trong kho."
//  - tombstone theo mẫu deleteOrder/deleteRepairTicket (chỉ để
//    backup/đối soát, không hiện UI); đơn/phiếu/dòng tiền không đụng.
export async function deleteProduct(
  input: { productId: string },
  actorRole?: string,
): Promise<{ state: StoreDataset; productId: string }> {
  return withStoreLock(async () => {
  if (actorRole && actorRole !== "ADMIN") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được xóa món hàng." });
  }
  const state = structuredClone(await loadStoreState());
  const product = state.products.find((p) => p.id === input.productId);
  if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy món hàng." });
  state.products = state.products.filter((p) => p.id !== input.productId);
  state.tomb = {
    ...(state.tomb ?? {}),
    [`deleted_product:${product.id}`]: JSON.stringify({
      deletedAt: Date.now(),
      name: product.name,
      sku: product.sku,
      reason: "Admin xóa hẳn món hàng — xóa hẳn, không khôi phục",
    }),
  };
  const saved = await saveStoreState(state);
  return { state: saved, productId: product.id };
  });
}

export async function addManualCashEntry(
  input: {
    kind: "thu" | "chi";
    amount: number;
    method: PaymentMethod;
    category: CashCategory;
    note: string;
    date?: string;
  },
  // 30/12: dòng quỹ tay chỉ ADMIN (SALES ghi tiền khách trả thật qua
  // đơn/phiếu). Không truyền role = nội bộ/test cũ như deleteProduct.
  actorRole?: string,
): Promise<{ state: StoreDataset; entry: CashEntry }> {
  return withStoreLock(async () => {
  if (actorRole && actorRole !== "ADMIN") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được ghi dòng sổ quỹ thủ công." });
  }
  const state = structuredClone(await loadStoreState());
  const amount = toIntVnd(input.amount);
  if (amount <= 0) throw new Error("Số tiền phải lớn hơn 0.");

  const entry: CashEntry = {
    id: makeId("cash_m"),
    kind: input.kind,
    amount,
    method: input.method,
    category: input.category,
    note: String(input.note || "").trim() || (input.kind === "thu" ? "Thu thủ công" : "Chi thủ công"),
    date: isYmd(input.date) ? input.date : todayYmd(),
    createdAt: Date.now(),
  };
  state.cash.push(entry);
  const saved = await saveStoreState(state);
  return { state: saved, entry };
  });
}

export async function deleteManualCashEntry(cashId: string, actorRole?: string): Promise<StoreDataset> {
  return withStoreLock(async () => {
  // 30/12: SALES không xóa dòng quỹ tay/lịch sử quỹ.
  if (actorRole && actorRole !== "ADMIN") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ ADMIN được xóa dòng sổ quỹ. Nhân viên bán hàng không xóa lịch sử thanh toán." });
  }
  const state = structuredClone(await loadStoreState());
  const target = state.cash.find((c) => c.id === cashId);
  if (!target) throw new Error("Không tìm thấy dòng sổ quỹ.");
  if (
    target.orderId ||
    target.ticketId ||
    target.orderPaymentId ||
    target.ticketPaymentId ||
    target.idemKey?.startsWith("pe:") ||
    target.idemKey?.startsWith("re:")
  ) {
    throw new Error("Không được xóa tay dòng sổ quỹ gắn với đơn hàng hoặc phiếu sửa.");
  }
  state.cash = state.cash.filter((c) => c.id !== cashId);
  return saveStoreState(state);
  });
}

// ============================================================================
// STK NHẬN CHUYỂN KHOẢN (14/12 — STK thật mất khi chuyển máy chủ 07/12 vì
// sao lưu không mang bank + app không có đường sửa; ADMIN nhập 1 lần ở
// màn Tài khoản, QR/chép STK chỉ hiện khi đã cấu hình thật)
// ============================================================================

export async function updateStoreBank(input: {
  bin: string;
  account: string;
  name: string;
}): Promise<{ state: StoreDataset; bank: StoreBankInfo }> {
  return withStoreLock(async () => {
    const bin = String(input.bin || "").trim();
    const account = String(input.account || "").replace(/\s+/g, "");
    const name = String(input.name || "").trim();
    if (!/^\d{6}$/.test(bin)) {
      throw new Error("Mã ngân hàng (BIN) phải gồm đúng 6 chữ số.");
    }
    if (!/^\d{6,20}$/.test(account)) {
      throw new Error("Số tài khoản chỉ gồm chữ số, dài từ 6 đến 20 số.");
    }
    if (!name) {
      throw new Error("Tên chủ tài khoản không được để trống.");
    }
    if (name.length > 100) {
      throw new Error("Tên chủ tài khoản quá dài (tối đa 100 ký tự).");
    }
    const bank: StoreBankInfo = { bin, account, name };
    if (!isConfiguredStoreBank(bank)) {
      throw new Error("Đây là STK mẫu của bản dùng thử, hãy nhập STK thật của cửa hàng.");
    }
    const state = structuredClone(await loadStoreState());
    state.bank = bank;
    const saved = await saveStoreState(state);
    return { state: saved, bank: saved.bank };
  });
}

// ============================================================================
// SAO LƯU, ĐỐI CHIẾU & KHÔI PHỤC KHÔNG ĐÈ DỮ LIỆU
// ============================================================================

export async function exportStoreBackupPayload(role?: string): Promise<HqBackupPayload> {
  const state = await loadStoreState();
  // Luật cũ GET /api/backup (server.js:3525 + backupView :2070): scope ban
  // vẫn xuất được sao lưu, nhưng dữ liệu đã lược vốn theo đúng luật lọc
  // (pin/linh_kien giữ cost, còn lại ẩn) và file ghi scope "ban".
  if (role === "ADMIN" || !role) return createHqBackupPayload(state, "kho");
  return createHqBackupPayload(filterStateForRole(state, role), "ban");
}

export async function previewStoreBackup(payload: HqBackupPayload): Promise<BackupReconciliationPreview> {
  const current = await loadStoreState();
  return previewBackupReconciliation(current, payload);
}

export async function applyStoreBackup(input: {
  payload: HqBackupPayload;
  mode: "merge_safe" | "replace";
  forceReplace?: boolean;
}): Promise<{
  state: StoreDataset;
  snapshotId: string;
  mode: "merge_safe" | "replace";
  added: { products: number; orders: number; tickets: number; cash: number; botDrafts: number; botTicketDrafts: number };
  skippedExisting: { products: number; orders: number; tickets: number; cash: number; botDrafts: number; botTicketDrafts: number };
}> {
  const current = await loadStoreState();
  const incoming = normalizeBackupToDataset(input.payload);

  if (input.mode === "replace") {
    if (isRestoreBlocked(current.orders.length, incoming.orders.length) && !input.forceReplace) {
      throw new Error(
        `Chốt chặn bảo vệ: Tệp sao lưu chỉ có ${incoming.orders.length} đơn (< 1/2 số đơn hiện tại là ${current.orders.length}). Vui lòng dùng chế độ Gộp an toàn không đè dữ liệu hoặc xác nhận mạnh.`,
      );
    }
    const snap = await createPreRestoreSnapshot(
      current,
      `Trước khi thay toàn bộ từ bản sao lưu ${input.payload.exportedAt.slice(0, 10)}`,
    );
    // 30/12: file mới mang ảnh SKU + nháp Bot -> dùng đúng file;
    // file cũ thiếu trường image/botDrafts -> GIỮ ảnh/nháp hiện tại
    // (như bank 14/12), không để Thay toàn bộ xóa mất.
    const curImageById = new Map(current.products.filter((x) => x.image).map((x) => [x.id, x.image]));
    const replaced: StoreDataset = {
      ...current,
      // 14/12: file sao lưu có bank thật thì nhận theo file; file cũ
      // không có bank (hoặc bank mẫu) thì GIỮ bank hiện tại, không đè seed.
      bank: incoming.bankFromBackup ?? current.bank,
      products: incoming.products.map((prod) =>
        prod.image === undefined && curImageById.has(prod.id)
          ? { ...prod, image: curImageById.get(prod.id) }
          : prod,
      ),
      orders: incoming.orders,
      tickets: incoming.tickets,
      cash: incoming.cash,
      tomb: incoming.tomb,
      botDrafts: incoming.botDrafts ?? current.botDrafts ?? [],
      botTicketDrafts: incoming.botTicketDrafts ?? current.botTicketDrafts ?? [],
    };
    const saved = await saveStoreState(replaced);
    return {
      state: saved,
      snapshotId: snap.id,
      mode: "replace",
      added: {
        products: incoming.products.length,
        orders: incoming.orders.length,
        tickets: incoming.tickets.length,
        cash: incoming.cash.length,
        botDrafts: replaced.botDrafts?.length ?? 0,
        botTicketDrafts: replaced.botTicketDrafts?.length ?? 0,
      },
      skippedExisting: { products: 0, orders: 0, tickets: 0, cash: 0, botDrafts: 0, botTicketDrafts: 0 },
    };
  }

  // CHẾ ĐỘ MẶC ĐỊNH: GỘP AN TOÀN — KHÔNG ĐÈ BẤT KỲ DỮ LIỆU NÀO HIỆN CÓ
  const snap = await createPreRestoreSnapshot(
    current,
    `Trước khi gộp không đè từ bản sao lưu ${input.payload.exportedAt.slice(0, 10)}`,
  );
  const merged = mergeDatasetsNonDestructive(current, incoming);
  const next: StoreDataset = {
    ...current,
    // Gộp không đè (14/12): bank hiện tại đã cấu hình thật thì giữ;
    // đang là số mẫu mà file có bank thật thì nhận bank từ file.
    bank: isConfiguredStoreBank(current.bank)
      ? current.bank
      : (incoming.bankFromBackup ?? current.bank),
    products: merged.products,
    orders: merged.orders,
    tickets: merged.tickets,
    cash: merged.cash,
    tomb: merged.tomb,
    botDrafts: merged.botDrafts,
    botTicketDrafts: merged.botTicketDrafts,
  };
  const saved = await saveStoreState(next);
  return {
    state: saved,
    snapshotId: snap.id,
    mode: "merge_safe",
    added: merged.added,
    skippedExisting: merged.skippedExisting,
  };
}
