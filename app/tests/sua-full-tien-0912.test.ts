// Sửa full tiền Tiệm Máy 09/12/2026 — test bắt lỗi cho 25 lỗi + A+B.
// TDD: viết TRƯỚC, chạy trên code cũ phải FAIL rồi mới sửa.
// Helper mk* theo mẫu tests/paymentevent-v6.test.ts; test store chạy trên
// memory state (không DB), test replace (applyStoreBackup) đặt CUỐI file.
// Mọi hàm store đều async → test store phải await.
import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
  applyStoreBackup,
  cancelOrder,
  checkoutOrder,
  loadStoreState,
  refundOrder,
  returnOrderItems,
  unrefundOrder,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  buildJournalEntries,
  computeDashboardSummary,
  computeDebtSummary,
  computeOrderPaymentState,
  computeRealizedRevenueTotals,
  hasRecentIdemKeyEvent,
  inferTicketPaymentTab,
  isOrderPartialRefund,
  mergeOrderPaymentEvents,
  orderDisplayStatus,
  summarizeOrderPayment,
  summarizeTicketPayment,
  ticketPaymentBadge,
  type CashEntry,
  type Order,
  type PaymentEvent,
  type Product,
  type ProductKind,
  type RefundEvent,
  type RepairTicket,
  type StoreDataset,
} from "../shared/money-engine";
import {
  mergeDatasetsNonDestructive,
  normalizeBackupToDataset,
  type HqBackupPayload,
} from "../shared/backup-codec";
import { vietQrCloseGuard } from "../shared/money-engine";

// ---------------------------------------------------------------- helpers
const D = "2026-12-09";
let n = 0;
const uid = (p: string) => `${p}_sf_${Date.now()}_${++n}`;

function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: uid("o"),
    ref: "DH-SF",
    date: D,
    createdAt: Date.now(),
    customerName: "Khách SF",
    customerPhone: "",
    items: [],
    total: 0,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    linkedTicketId: null,
    status: "paid",
    rev: 1,
    ...o,
  };
}
function mkPay(o: Partial<PaymentEvent> = {}): PaymentEvent {
  return { paymentId: uid("pe"), orderId: "", amount: 0, paymentMethod: "tien_mat", timestamp: Date.now(), ...o };
}
function mkRefund(o: Partial<RefundEvent> = {}): RefundEvent {
  return { refundId: uid("re"), orderId: "", amount: 0, kind: "cash", timestamp: Date.now(), ...o };
}
function mkCash(o: Partial<CashEntry> = {}): CashEntry {
  return {
    id: uid("cs"),
    kind: "thu",
    amount: 0,
    method: "tien_mat",
    note: "",
    date: D,
    createdAt: Date.now(),
    ...o,
  };
}
function mkTicket(o: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: uid("t"),
    status: "sua_xong",
    model: "iPhone 12",
    imei: "",
    color: "",
    price: 0,
    parts: [],
    laborFee: 0,
    costTotal: 0,
    date: D,
    createdAt: Date.now(),
    customerName: "Khách SF",
    customerPhone: "",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: null,
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...o,
  };
}
function mkDataset(o: Partial<StoreDataset> = {}): StoreDataset {
  return {
    rev: 1,
    storeId: "sf",
    storeName: "Tiệm SF",
    bank: { bin: "", account: "", name: "" },
    products: [],
    orders: [],
    tickets: [],
    cash: [],
    tomb: {},
    ...o,
  };
}
function mkProduct(o: Partial<Product> = {}): Product {
  return {
    id: uid("p"),
    sku: uid("SKU"),
    name: "Phụ kiện SF",
    kind: "phu_kien",
    model: "",
    brand: "",
    color: "",
    imei: "",
    cost: 0,
    price: 0,
    qty: 0,
    status: "trong_kho",
    rev: 1,
    createdAt: Date.now(),
    ...o,
  };
}
async function prodQty(id: string) {
  return (await loadStoreState()).products.find((p) => p.id === id)?.qty;
}

/** Đơn đã thu đủ qua checkout thật: 1 món phu_kien quản tồn. */
async function makeFullOrder(total: number, qty = 1, kind: ProductKind = "phu_kien") {
  const { product: prod } = await upsertProduct({ name: "Cáp SF", kind, cost: Math.round(total / 4), price: total, qty: 10 });
  const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
    items: [{ productId: prod.id, qty, price: total, cost: prod.cost }],
    method: "tien_mat",
    paidAmount: total * qty,
    date: D,
  });
  return { prod, order };
}

/** Đơn partial: tổng total, đã thu paid (qua checkout payNow).
 *  Fixture dùng máy (may_iphone): phụ kiện/dịch vụ không được bán nợ
 *  (luật giảm giá giỏ hàng 11/12) nên đơn trả một phần phải là đơn máy. */
async function makePartialOrder(total: number, paid: number) {
  const { product: prod } = await upsertProduct({ name: "Cáp SF", kind: "may_iphone", cost: Math.round(total / 4), price: total, qty: 10 });
  const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
    items: [{ productId: prod.id, qty: 1, price: total, cost: prod.cost }],
    method: "tien_mat",
    paidAmount: paid,
    date: D,
  });
  return { prod, order };
}

// ================================================================ N1
describe("N1 — returnOrderItems phải set status theo debtAmount", () => {
  it("trả 1 phần giá trị → partial; thu thêm đủ nợ → paid; nợ thấy ở computeDebtSummary", async () => {
    const { prod, order } = await makeFullOrder(4_500_000, 1, "may_iphone");
    expect(order.status).toBe("paid");
    const after = await returnOrderItems({
      orderId: order.id,
      returnedAmount: 500_000,
      refundAmount: 2_000_000,
      items: [{ productId: prod.id, qty: 1 }],
      reason: "Trả 1 phần",
    });
    // adjusted 4tr, đã thu 4,5tr − hoàn 2tr = giữ 2,5tr → nợ 1,5tr
    expect(after.order.status).toBe("partial");
    const st = computeOrderPaymentState(after.order, after.state.cash);
    expect(st.debtAmount).toBe(1_500_000);
    const debt = computeDebtSummary([after.order], [], after.state.cash, { year: 2026, month: "all" });
    expect(debt.totalDebt).toBe(1_500_000);
    // nút thu thêm phải mở được: thu đủ 1,5tr → paid
    const paid = await addOrderPayment({ orderId: order.id, amount: 1_500_000, method: "tien_mat", date: D });
    expect(paid.order.status).toBe("paid");
    expect(computeOrderPaymentState(paid.order, paid.state.cash).debtAmount).toBe(0);
  });
});

// ================================================================ V2
describe("V2 — lưu món đã trả; hoàn kho chỉ phần chưa trả; unrefund reset", () => {
  it("bán 2 cáp → trả 1 → hủy (hoàn 1) → hoàn tiền đủ → hoàn tác (trừ lại 2, returnedItemAmount 0)", async () => {
    const { product: prod } = await upsertProduct({ name: "Cáp SF V2", kind: "phu_kien", cost: 100_000, price: 500_000, qty: 10 });
    const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 2, price: 500_000, cost: 100_000 }],
      method: "tien_mat",
      paidAmount: 1_000_000,
      date: D,
    });
    expect(await prodQty(prod.id)).toBe(8);
    const ret = await returnOrderItems({
      orderId: order.id,
      returnedAmount: 500_000,
      refundAmount: 500_000,
      items: [{ productId: prod.id, qty: 1 }],
      reason: "Trả 1 cáp",
    });
    expect(await prodQty(prod.id)).toBe(9);
    expect(ret.order.returnedItems).toEqual([{ productId: prod.id, qty: 1 }]);
    const cancelled = await cancelOrder({ orderId: order.id, reason: "Khách hủy" });
    expect(cancelled.order.status).toBe("cancelled");
    // chỉ hoàn phần chưa trả: 9 → 10 (hiện tại sai: 11)
    expect(await prodQty(prod.id)).toBe(10);
    const refunded = await refundOrder({ orderId: order.id, amount: 500_000, kind: "cash", method: "tien_mat", date: D });
    expect(refunded.order.status).toBe("refunded");
    const restored = await unrefundOrder({ orderId: order.id });
    // trừ lại đủ 2 món đã bán: 10 → 8; returnedItemAmount reset 0 (không còn overpayment)
    expect(await prodQty(prod.id)).toBe(8);
    expect(restored.order.returnedItemAmount ?? 0).toBe(0);
    expect(computeOrderPaymentState(restored.order, restored.state.cash).overpaymentAmount).toBe(0);
    expect(restored.order.status).toBe("paid");
  });
});

// ================================================================ V1
describe("V1 — unrefund đơn hoàn 2 lần không 409 AMBIGUOUS", () => {
  it("hoàn 1tr + hoàn 3,5tr (đủ) → unrefund thành công, status về paid", async () => {
    const { order } = await makePartialOrder(4_500_000, 4_500_000);
    const c = await cancelOrder({ orderId: order.id, reason: "Khách hủy" });
    expect(c.order.status).toBe("cancelled");
    await refundOrder({ orderId: order.id, amount: 1_000_000, kind: "cash", method: "tien_mat", date: D });
    const r2 = await refundOrder({ orderId: order.id, amount: 3_500_000, kind: "cash", method: "tien_mat", date: D });
    expect(r2.order.status).toBe("refunded");
    expect((r2.order.refundEvents ?? []).length).toBe(2);
    const restored = await unrefundOrder({ orderId: order.id });
    expect(restored.order.status).toBe("paid");
    expect(restored.order.refundEvents ?? []).toEqual([]);
    expect(restored.state.cash.filter((x) => x.orderId === order.id && x.kind === "chi").length).toBe(0);
  });

  it("B1(a): hoàn 1tr × 2 cùng method/ngày (ca gốc báo cáo rà tổng) → 2 RefundEvents + 2 dòng chi, refundAmount = 2tr", async () => {
    const { order } = await makePartialOrder(4_500_000, 4_500_000);
    await cancelOrder({ orderId: order.id, reason: "Khách hủy" });
    await refundOrder({ orderId: order.id, amount: 1_000_000, kind: "cash", method: "tien_mat", date: D });
    const r2 = await refundOrder({ orderId: order.id, amount: 1_000_000, kind: "cash", method: "tien_mat", date: D });
    expect((r2.order.refundEvents ?? []).length).toBe(2);
    expect((await loadStoreState()).cash.filter((x) => x.orderId === order.id && x.kind === "chi").length).toBe(2);
    expect(r2.order.refundAmount).toBe(2_000_000);
    expect(computeOrderPaymentState(r2.order, r2.state.cash).normalizedNetCashHeld).toBe(2_500_000);
  });
});

// ================================================================ B1(d)
describe("B1(d) — trả hàng hoàn kèm 2 lần cùng số tiền → cả 2 lần đều ghi đúng", () => {
  it("returnOrderItems 500k × 2 (cùng món, cùng số tiền) → 2 RefundEvents kind return + 2 dòng chi, kho về đủ", async () => {
    const { prod, order } = await makeFullOrder(1_000_000, 2);
    expect(await prodQty(prod.id)).toBe(8);
    await returnOrderItems({ orderId: order.id, returnedAmount: 500_000, refundAmount: 500_000, items: [{ productId: prod.id, qty: 1 }], reason: "Trả 1" });
    const r2 = await returnOrderItems({ orderId: order.id, returnedAmount: 500_000, refundAmount: 500_000, items: [{ productId: prod.id, qty: 1 }], reason: "Trả 1 nữa" });
    expect((r2.order.refundEvents ?? []).length).toBe(2);
    expect((r2.order.refundEvents ?? []).every((e) => e.kind === "return")).toBe(true);
    expect((await loadStoreState()).cash.filter((x) => x.orderId === order.id && x.kind === "chi").length).toBe(2);
    expect(r2.order.refundAmount).toBe(1_000_000);
    expect(await prodQty(prod.id)).toBe(10);
  });
});

// ================================================================ V3
describe("V3 — returnOrderItems chặn server khi items sai (3 nhánh guard)", () => {
  it("đơn có món quản tồn mà không gửi items → throw, tồn không đổi", async () => {
    const { prod, order } = await makeFullOrder(1_000_000);
    await expect(returnOrderItems({ orderId: order.id, returnedAmount: 500_000, refundAmount: 500_000, reason: "Trả chung chung" })).rejects.toThrow(/cần chọn món/);
    expect(await prodQty(prod.id)).toBe(9);
  });

  it("món trả không thuộc đơn → throw, tồn không đổi", async () => {
    const { prod, order } = await makeFullOrder(1_000_000);
    const { product: other } = await upsertProduct({ name: "Cáp ngoài đơn", kind: "phu_kien", cost: 100_000, price: 500_000, qty: 5 });
    await expect(
      returnOrderItems({ orderId: order.id, returnedAmount: 500_000, refundAmount: 500_000, items: [{ productId: other.id, qty: 1 }], reason: "Trả món lạ" }),
    ).rejects.toThrow(/không thuộc đơn/);
    expect(await prodQty(prod.id)).toBe(9);
  });

  it("số lượng trả vượt số lượng đặt → throw, tồn không đổi", async () => {
    const { prod, order } = await makeFullOrder(1_000_000);
    await expect(
      returnOrderItems({ orderId: order.id, returnedAmount: 500_000, refundAmount: 500_000, items: [{ productId: prod.id, qty: 5 }], reason: "Trả quá số lượng" }),
    ).rejects.toThrow(/vượt quá số lượng còn lại/);
    expect(await prodQty(prod.id)).toBe(9);
  });
});

// ================================================================ L2
describe("L2 — refundOrder kind return chỉ khi đơn đã có hàng trả thật", () => {
  it("kind return + linkedReturnedItemId bịa trên đơn hủy chưa từng trả hàng → throw", async () => {
    const { order } = await makePartialOrder(4_500_000, 4_500_000);
    await cancelOrder({ orderId: order.id, reason: "Khách hủy" });
    await expect(
      refundOrder({ orderId: order.id, amount: 500_000, kind: "return", linkedReturnedItemId: "ret_bia", method: "tien_mat", date: D }),
    ).rejects.toThrow(/returnedItemAmount/);
    expect((await loadStoreState()).orders.find((o) => o.id === order.id)?.refundEvents ?? []).toEqual([]);
  });
});

// ================================================================ L1
// VÒNG 2 (10/12, sửa B1): test cũ khóa sai hành vi đã viết lại — 2 lần
// thu/hoàn hợp lệ liên tiếp cùng số tiền (không key hoặc key khác nhau)
// PHẢI ghi 2 event; chỉ retry cùng idempotencyKey tường minh mới dedup.
describe("L1 — chống thu trùng (idempotency)", () => {
  it("thu 500k 2 lần cùng nội dung, không key → 2 event + 2 dòng cash mới", async () => {
    const { order } = await makePartialOrder(4_500_000, 2_000_000);
    const beforeEvents = (order.paymentEvents ?? []).length;
    const beforeCash = (await loadStoreState()).cash.filter((x) => x.orderId === order.id && x.kind === "thu").length;
    await addOrderPayment({ orderId: order.id, amount: 500_000, method: "tien_mat", date: D });
    const second = await addOrderPayment({ orderId: order.id, amount: 500_000, method: "tien_mat", date: D });
    expect(second.order.id).toBe(order.id);
    expect((second.order.paymentEvents ?? []).length).toBe(beforeEvents + 2);
    expect((await loadStoreState()).cash.filter((x) => x.orderId === order.id && x.kind === "thu").length).toBe(beforeCash + 2);
    expect(computeOrderPaymentState(second.order, second.state.cash).debtAmount).toBe(1_500_000);
  });

  it("2 lần thu cùng idempotencyKey tường minh → chỉ 1 event", async () => {
    const { order } = await makePartialOrder(4_500_000, 2_000_000);
    const before = (order.paymentEvents ?? []).length;
    const key = `idem_sf_${uid("k")}`;
    await addOrderPayment({ orderId: order.id, amount: 500_000, method: "tien_mat", date: D, idempotencyKey: key });
    const second = await addOrderPayment({ orderId: order.id, amount: 500_000, method: "tien_mat", date: D, idempotencyKey: key });
    expect((second.order.paymentEvents ?? []).length).toBe(before + 1);
  });

  it("B1(c): retry hoàn cùng idempotencyKey tường minh → 1 event + 1 dòng chi, refundAmount không nhân đôi", async () => {
    const { order } = await makePartialOrder(4_500_000, 4_500_000);
    await cancelOrder({ orderId: order.id, reason: "Khách hủy" });
    const key = `idem_sf_${uid("rk")}`;
    await refundOrder({ orderId: order.id, amount: 1_000_000, kind: "cash", method: "tien_mat", date: D, idempotencyKey: key });
    const second = await refundOrder({ orderId: order.id, amount: 1_000_000, kind: "cash", method: "tien_mat", date: D, idempotencyKey: key });
    expect((second.order.refundEvents ?? []).length).toBe(1);
    expect((await loadStoreState()).cash.filter((x) => x.orderId === order.id && x.kind === "chi").length).toBe(1);
    expect(second.order.refundAmount).toBe(1_000_000);
  });
});

// ================================================================ N2
describe("N2 — merge_safe không nhân đôi tiền khi file suy ra legacy", () => {
  it("đơn đã có PaymentEvent thật 2tr + 1 dòng cash; file pre-v6 cùng dòng cash → gộp xong vẫn nợ 2,5tr", () => {
    const orderId = "o_n2_sf";
    const cs1 = mkCash({ id: "cs_n2_1", kind: "thu", amount: 2_000_000, orderId, orderPaymentId: "pe_n2_real", date: "2026-12-01" });
    const current: StoreDataset = mkDataset({
      orders: [
        mkOrder({
          id: orderId,
          ref: "DH-N2",
          total: 4_500_000,
          status: "partial",
          paymentEvents: [mkPay({ paymentId: "pe_n2_real", amount: 2_000_000, timestamp: 1796000000000 })],
        }),
      ],
      tickets: [],
      cash: [cs1],
    });
    // file pre-v6: cùng đơn (không event), cùng dòng cash cs1
    const payload: HqBackupPayload = {
      format: "HQ-BACKUP",
      version: 1,
      exportedAt: new Date().toISOString(),
      storeId: "sf",
      scope: "kho",
      data: {
        products: [],
        orders: [{ id: orderId, ref: "DH-N2", total: 4_500_000, status: "partial", date: "2026-12-01" }],
        tickets: [],
        cash: [{ id: "cs_n2_1", kind: "thu", amount: 2_000_000, orderId, date: "2026-12-01" }],
        tomb: {},
      },
    };
    const incoming = normalizeBackupToDataset(payload);
    // file suy ra legacy event 2tr (đúng luật v6)
    expect(incoming.orders[0].paymentEvents?.length).toBe(1);
    const merged = mergeDatasetsNonDestructive(current, incoming);
    const mo = merged.orders.find((o) => o.id === orderId)!;
    const st = computeOrderPaymentState(mo, merged.cash);
    expect(st.grossPaidAmount).toBe(2_000_000);
    expect(st.debtAmount).toBe(2_500_000);
    expect(mo.status).toBe("partial");
  });
});

// ================================================================ V5
describe("V5 — merge recompute status, trạng thái kết thúc thắng", () => {
  it("incoming cancelled+refund thắng current partial", () => {
    const orderId = "o_v5a_sf";
    const cur: StoreDataset = mkDataset({
      orders: [
        mkOrder({
          id: orderId,
          total: 4_500_000,
          status: "partial",
          rev: 2,
          paymentEvents: [mkPay({ paymentId: "pe_v5a_1", amount: 2_000_000, timestamp: 1796000000000 })],
        }),
      ],
      tickets: [],
      cash: [],
    });
    const inc: StoreDataset = mkDataset({
      orders: [
        mkOrder({
          id: orderId,
          total: 4_500_000,
          status: "cancelled",
          rev: 5,
          paymentEvents: [
            mkPay({ paymentId: "pe_v5a_1", amount: 2_000_000, timestamp: 1796000000000 }),
            mkPay({ paymentId: "pe_v5a_2", amount: 2_500_000, timestamp: 1796100000000 }),
          ],
          refundEvents: [mkRefund({ refundId: "re_v5a_1", amount: 1_000_000, kind: "cash", timestamp: 1796200000000 })],
          refundAmount: 1_000_000,
        }),
      ],
      tickets: [],
      cash: [],
    });
    const merged = mergeDatasetsNonDestructive(cur, inc);
    const mo = merged.orders.find((o) => o.id === orderId)!;
    expect(mo.status).toBe("cancelled");
    expect(computeOrderPaymentState(mo, merged.cash).realizedRevenue).toBe(0);
  });

  it("cả 2 sống: incoming paid (đủ tiền) thắng current partial", () => {
    const orderId = "o_v5b_sf";
    const cur: StoreDataset = mkDataset({
      orders: [
        mkOrder({
          id: orderId,
          total: 4_500_000,
          status: "partial",
          rev: 2,
          paymentEvents: [mkPay({ paymentId: "pe_v5b_1", amount: 2_000_000, timestamp: 1796000000000 })],
        }),
      ],
      tickets: [],
      cash: [],
    });
    const inc: StoreDataset = mkDataset({
      orders: [
        mkOrder({
          id: orderId,
          total: 4_500_000,
          status: "paid",
          rev: 3,
          paymentEvents: [
            mkPay({ paymentId: "pe_v5b_1", amount: 2_000_000, timestamp: 1796000000000 }),
            mkPay({ paymentId: "pe_v5b_2", amount: 2_500_000, timestamp: 1796100000000 }),
          ],
        }),
      ],
      tickets: [],
      cash: [],
    });
    const merged = mergeDatasetsNonDestructive(cur, inc);
    const mo = merged.orders.find((o) => o.id === orderId)!;
    expect(mo.status).toBe("paid");
    expect(computeOrderPaymentState(mo, merged.cash).debtAmount).toBe(0);
  });
});

// ================================================================ V7
describe("V7 — nợ khách hiện đủ mọi tháng (không lọc theo tháng làm việc)", () => {
  it("đơn partial gốc T11, nợ 2,5tr → Sổ quỹ T12 vẫn thấy đủ 2,5tr", () => {
    const order = mkOrder({
      date: "2026-11-20",
      total: 4_500_000,
      status: "partial",
      paymentEvents: [mkPay({ amount: 2_000_000, timestamp: 1795000000000 })],
    });
    const debtDec = computeDebtSummary([order], [], [], { year: 2026, month: 12 });
    expect(debtDec.totalDebt).toBe(2_500_000);
    const debtNov = computeDebtSummary([order], [], [], { year: 2026, month: 11 });
    expect(debtNov.totalDebt).toBe(2_500_000);
  });
});

// ================================================================ V4
describe("V4 — phiếu cancelled đóng góp cashCollectedNet = retainedAmount", () => {
  it("phiếu hủy: thu 1,5tr, hoàn 500k → cashCollectedNet 1tr, realizedRevenue 0, repairCount 0", () => {
    const t = mkTicket({
      status: "cancelled",
      price: 1_500_000,
      // Vòng 51: createdAt neo đúng ngày fixture (trước lấy
      // Date.now nên qua năm origin phiếu sang năm mới, kỳ
      // 2026 loại phiếu dù date/cash đều 12/2026).
      createdAt: Date.parse("2026-12-15T03:00:00.000Z"),
      date: "2026-12-15",
      totalCollected: 1_500_000,
      totalRefunded: 500_000,
      retainedAmount: 1_000_000,
      refundAmount: 500_000,
    });
    const cash = [
      mkCash({ kind: "thu", amount: 1_500_000, ticketId: t.id, date: "2026-12-15", createdAt: Date.parse("2026-12-15T03:00:00.000Z") }),
      mkCash({ kind: "chi", amount: 500_000, ticketId: t.id, date: "2026-12-20", createdAt: Date.parse("2026-12-20T03:00:00.000Z") }),
    ];
    const r = computeRealizedRevenueTotals([], [t], cash, { year: 2026, month: "all" });
    expect(r.cashCollectedNet).toBe(1_000_000);
    expect(r.realizedRevenue).toBe(0);
    expect(r.repairCount).toBe(0);
  });
});

// ================================================================ V8
describe("V8 — Dashboard: tiền và số đếm cùng 1 tập (realized)", () => {
  it("luật 15/12 đơn thu 2tr T11 + 2,5tr T12: T12 cash 0, doanh thu+cash ghi tháng làm việc T11", () => {
    const order = mkOrder({
      date: "2026-11-20",
      total: 4_500_000,
      status: "paid",
      paymentEvents: [
        mkPay({ amount: 2_000_000, timestamp: Date.parse("2026-11-20T10:00:00+07:00") }),
        mkPay({ amount: 2_500_000, timestamp: Date.parse("2026-12-05T10:00:00+07:00") }),
      ],
    });
    const rDec = computeRealizedRevenueTotals([order], [], [], { year: 2026, month: 12 });
    expect(rDec.cashCollectedNet).toBe(0);
    expect(rDec.orderCount).toBe(0);
    const rNov = computeRealizedRevenueTotals([order], [], [], { year: 2026, month: 11 });
    expect(rNov.realizedRevenue).toBe(4_500_000);
    expect(rNov.cashCollectedNet).toBe(4_500_000);
    expect(rNov.orderCount).toBe(1);
  });
});

// ================================================================ V9
describe("V9 — journal: vốn trừ món đã trả; chi hoàn đơn sống là order_refund", () => {
  it("đơn 2 món (A 3,5tr vốn 0 + B 1tr vốn 1tr): trả B → cost journal 1tr → 0", () => {
    const order = mkOrder({
      total: 4_500_000,
      status: "paid",
      paymentEvents: [mkPay({ amount: 4_500_000 })],
      items: [
        { productId: "p_v9_a", sku: "SKU-A", imei: "", color: "", price: 3_500_000, cost: 0, qty: 1, name: "Dịch vụ A", kind: "dich_vu" },
        { productId: "p_v9_b", sku: "SKU-B", imei: "", color: "", price: 1_000_000, cost: 1_000_000, qty: 1, name: "Phụ kiện B", kind: "phu_kien" },
      ],
    });
    const cash = [mkCash({ kind: "thu", amount: 4_500_000, orderId: order.id, date: D })];
    const before = buildJournalEntries([order], [], cash);
    const profitBefore = before.reduce((s, e) => s + (e.profit ?? 0), 0);
    expect(profitBefore).toBe(3_500_000);
    const after = buildJournalEntries(
      [{ ...order, returnedItemAmount: 1_000_000, returnedItems: [{ productId: "p_v9_b", qty: 1 }] }],
      [],
      cash,
    );
    const profitAfter = after.reduce((s, e) => s + (e.profit ?? 0), 0);
    const costAfter = after.reduce((s, e) => s + (e.cost ?? 0), 0);
    expect(costAfter).toBe(0);
    // 20/12 (lỗi nặng 1): trả B chưa hoàn tiền thì 1tr giữ thừa chờ
    // hoàn không phải lãi — lãi chỉ của A còn lại 3,5tr (trước đây
    // basis gốc tính cả 1tr món đã trả thành lãi 4,5tr).
    expect(profitAfter).toBe(3_500_000);
  });

  it("chi hoàn đơn sống (không hủy) emit order_refund, không phải manual, không tính chi phí HĐ", () => {
    const order = mkOrder({
      total: 4_500_000,
      status: "paid",
      paymentEvents: [mkPay({ amount: 4_500_000 })],
      refundEvents: [mkRefund({ amount: 1_000_000, kind: "cash" })],
      refundAmount: 1_000_000,
    });
    const cash = [
      mkCash({ kind: "thu", amount: 4_500_000, orderId: order.id, date: D }),
      mkCash({ kind: "chi", amount: 1_000_000, orderId: order.id, idemKey: `re:${order.refundEvents![0].refundId}`, date: D }),
    ];
    const j = buildJournalEntries([order], [], cash);
    const chi = j.filter((e) => e.sourceType === "order_refund" && e.sourceId === order.id);
    expect(chi.length).toBe(1);
    expect(chi[0].isOperatingExpense).toBe(false);
    expect(chi[0].cost).toBeNull();
    expect(chi[0].profit).toBe(-1_000_000); // fix 15/12: hoàn một phần trừ lãi gộp
    expect(j.some((e) => e.sourceType === "manual" && e.sourceId === order.id)).toBe(false);
  });
});

// ================================================================ V11
describe("V11 — journal nhánh A trừ thuOverlap (không đếm trùng tiền phiếu)", () => {
  it("phiếu 1,7tr: trả trước 500k + đơn thu 1,7tr → Σ thu journal = 1,7tr (không 2,2tr)", () => {
    const ticketId = "t_v11_sf";
    const orderId = "o_v11_sf";
    const ticket = mkTicket({
      id: ticketId,
      status: "da_tra",
      price: 1_700_000,
      parts: [{ id: "part_v11", name: "Pin", cost: 700_000, sale: 1_700_000, productId: null }],
      costTotal: 700_000,
      linkedOrderId: orderId,
    });
    const order = mkOrder({
      id: orderId,
      total: 1_700_000,
      status: "paid",
      linkedTicketId: ticketId,
      paymentEvents: [mkPay({ amount: 1_700_000 })],
      items: [{ productId: null, ticketId, sku: "SC-V11", imei: "", color: "", name: "Sửa chữa: iPhone", kind: "dich_vu", price: 1_700_000, cost: 700_000, qty: 1, paidTicketPrice: 1_700_000 }],
    });
    const cash = [
      mkCash({ kind: "thu", amount: 1_700_000, orderId, date: D }),
      mkCash({ kind: "thu", amount: 500_000, ticketId, ticketPaymentId: "tp_v11", date: D }),
    ];
    const j = buildJournalEntries([order], [ticket], cash);
    const thuSum = j.reduce((s, e) => s + (e.thu ?? 0), 0);
    expect(thuSum).toBe(1_700_000);
    const profitSum = j.reduce((s, e) => s + (e.profit ?? 0), 0);
    expect(profitSum).toBe(1_000_000);
  });
});

// ================================================================ L4 + L9
describe("L9/L4 — summarize voided = normalizedNetCashHeld; Giao dịch gần đây không trừ 2 lần", () => {
  it("đơn refunded: thu 4,5tr, hoàn 2tr (2 event 1tr) → paidTotal 2,5tr; recent amount 2,5tr", () => {
    const order = mkOrder({
      total: 4_500_000,
      status: "refunded",
      refundAmount: 2_000_000,
      paymentEvents: [mkPay({ paymentId: "pe_l9_1", amount: 4_500_000 })],
      refundEvents: [
        mkRefund({ refundId: "re_l9_1", amount: 1_000_000, kind: "cash" }),
        mkRefund({ refundId: "re_l9_2", amount: 1_000_000, kind: "cash" }),
      ],
    });
    const cash = [
      mkCash({ kind: "thu", amount: 4_500_000, orderId: order.id, orderPaymentId: "pe_l9_1", date: D }),
      mkCash({ kind: "chi", amount: 1_000_000, orderId: order.id, idemKey: "re:re_l9_1", date: D }),
      mkCash({ kind: "chi", amount: 1_000_000, orderId: order.id, idemKey: "re:re_l9_2", date: D }),
    ];
    const sum = summarizeOrderPayment(order, cash);
    expect(sum.paidTotal).toBe(2_500_000);
    const dash = computeDashboardSummary([], [order], [], cash, { year: 2026, month: "all" });
    const row = dash.recentTransactions.find((r) => r.id === `o:${order.id}`);
    expect(row).toBeDefined();
    expect(row!.amount).toBe(2_500_000);
  });

  it("L9: refundEvents 2tr nhưng chỉ 1 dòng chi 1tr → paidTotal vẫn 2,5tr (nguồn event, không lệch cash)", () => {
    const order = mkOrder({
      total: 4_500_000,
      status: "refunded",
      refundAmount: 2_000_000,
      paymentEvents: [mkPay({ paymentId: "pe_l9b_1", amount: 4_500_000 })],
      refundEvents: [
        mkRefund({ refundId: "re_l9b_1", amount: 1_000_000, kind: "cash" }),
        mkRefund({ refundId: "re_l9b_2", amount: 1_000_000, kind: "cash" }),
      ],
    });
    const cash = [
      mkCash({ kind: "thu", amount: 4_500_000, orderId: order.id, orderPaymentId: "pe_l9b_1", date: D }),
      mkCash({ kind: "chi", amount: 1_000_000, orderId: order.id, idemKey: "re:re_l9b_1", date: D }),
    ];
    expect(summarizeOrderPayment(order, cash).paidTotal).toBe(2_500_000);
    expect(computeOrderPaymentState(order, cash).normalizedNetCashHeld).toBe(2_500_000);
  });
});

// ================================================================ V10
// (replace-based: đặt CUỐI file — replace thay toàn bộ memory state)
describe("V10 — trả phiếu có đơn sống: tiền ghi vào đơn qua recordOrderPayment", () => {
  it("phiếu sua_xong 1,5tr, đã trả trước 500k, đơn sống nợ 1tr → trả máy thu 1tr: đơn về paid, event 1tr", async () => {
    const orderId = "o_v10_sf";
    const ticketId = "t_v10_sf";
    const payload: HqBackupPayload = {
      format: "HQ-BACKUP",
      version: 1,
      exportedAt: new Date().toISOString(),
      storeId: "sf",
      scope: "kho",
      data: {
        products: [],
        orders: [
          {
            id: orderId,
            ref: "DH-V10",
            date: D,
            createdAt: Date.now(),
            customerName: "Khách V10",
            items: [
              {
                productId: null,
                ticketId,
                sku: "SC-V10",
                name: "Sửa chữa: iPhone 12",
                kind: "dich_vu",
                price: 1_000_000,
                cost: 0,
                qty: 1,
                imei: "",
                color: "",
                paidTicketPrice: 1_000_000,
              },
            ],
            total: 1_000_000,
            method: "tien_mat",
            note: "",
            warrantyMonths: 0,
            touchWarranty: false,
            linkedTicketId: ticketId,
            status: "partial",
            rev: 1,
          },
        ],
        tickets: [
          {
            id: ticketId,
            status: "sua_xong",
            model: "iPhone 12",
            price: 1_500_000,
            parts: [],
            laborFee: 0,
            costTotal: 0,
            date: D,
            createdAt: Date.now(),
            customerName: "Khách V10",
            customerPhone: "",
            intake: "",
            note: "",
            partsNote: "",
            unlockPassword: "",
            conditionTags: [],
            accessories: [],
            warrantyMonths: 0,
            warrantyTest7: false,
            warrantyUntil: null,
            returnDate: null,
            paidAt: null,
            method: "tien_mat",
            rev: 1,
            linkedOrderId: orderId,
          },
        ],
        cash: [
          { id: "cs_v10_pre", kind: "thu", amount: 500_000, method: "tien_mat", note: "Trả trước", date: D, ticketId, ticketPaymentId: "tp_v10" },
        ],
        tomb: {},
      },
    };
    await applyStoreBackup({ payload, mode: "replace", forceReplace: true });
    // 22/12 vong 2: phieu don song chua tra thu con no qua gio checkout.
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId, qty: 1 }],
      method: "tien_mat",
      paidAmount: 1_000_000,
    });
    expect(res.state.tickets.find((t) => t.id === ticketId)?.status).toBe("da_tra");
    expect(res.order.id).toBe(orderId);
    const order = res.state.orders.find((o) => o.id === orderId)!;
    expect(order.status).toBe("paid");
    const peTotal = (order.paymentEvents ?? []).reduce((s, e) => s + e.amount, 0);
    expect(peTotal).toBe(1_000_000);
    const orderCash = res.state.cash.filter((c) => c.orderId === orderId && c.kind === "thu");
    expect(orderCash.reduce((s, c) => s + c.amount, 0)).toBe(1_000_000);
    // phiếu đủ tiền: 500k trả trước + 1tr qua đơn
    const tSum = summarizeTicketPayment(
      res.state.tickets.find((t) => t.id === ticketId)!,
      res.state.orders,
      res.state.cash,
    );
    expect(tSum.paidTotal).toBe(1_500_000);
    expect(tSum.balanceDue).toBe(0);
  });
});

// ================================================================ Migration A
describe("Migration A — đơn legacy hoàn đủ nhưng kẹt paid (DHMX)", () => {
  function dhmxPayload(): HqBackupPayload {
    const orderId = "od_a0206305469c";
    return {
      format: "HQ-BACKUP",
      version: 1,
      exportedAt: new Date().toISOString(),
      storeId: "sf",
      scope: "kho",
      data: {
        products: [],
        orders: [
          {
            id: orderId,
            ref: "DHMX4Q4C9Q3955168863C0",
            date: "2026-12-01",
            createdAt: 1796000000000,
            customerName: "Khách DHMX",
            items: [{ productId: null, sku: "SC-DHMX", name: "Sửa chữa", kind: "dich_vu", price: 100_000, cost: 0, qty: 1 }],
            total: 100_000,
            method: "tien_mat",
            note: "",
            warrantyMonths: 0,
            touchWarranty: false,
            linkedTicketId: null,
            status: "paid",
            statusBeforeCancel: "paid",
            refundAmount: 100_000,
            refundedAt: 1796434274793,
            rev: 1,
          },
        ],
        tickets: [],
        cash: [
          { id: "cs_0bb9b5d20c6d", kind: "thu", amount: 100_000, method: "tien_mat", note: "", date: "2026-12-01", orderId },
        ],
        tomb: {},
      },
    };
  }

  it("import file có đơn paid, refundAmount 100k, refundedAt, không event, không chi → status refunded + RefundEvent + dòng chi 100k", () => {
    const orderId = "od_a0206305469c";
    const ds = normalizeBackupToDataset(dhmxPayload());
    const o = ds.orders.find((x) => x.id === orderId)!;
    expect(o.status).toBe("refunded");
    expect((o.refundEvents ?? []).length).toBe(1);
    expect((o.refundEvents ?? [])[0].amount).toBe(100_000);
    const chi = ds.cash.filter((c) => c.orderId === orderId && c.kind === "chi");
    expect(chi.length).toBe(1);
    expect(chi[0].amount).toBe(100_000);
    expect(computeOrderPaymentState(o, ds.cash).debtAmount).toBe(0);
    // idempotent: chạy lại trên dataset đã sửa không nhân đôi
    const again = normalizeBackupToDataset({
      ...dhmxPayload(),
      data: { ...dhmxPayload().data, orders: [JSON.parse(JSON.stringify(o))], cash: JSON.parse(JSON.stringify(ds.cash)) },
    });
    const o2 = again.orders.find((x) => x.id === orderId)!;
    expect((o2.refundEvents ?? []).length).toBe(1);
    expect(again.cash.filter((c) => c.orderId === orderId && c.kind === "chi").length).toBe(1);
  });

  it("unrefund gỡ được cả dòng chi suy ra từ migration A", async () => {
    const orderId = "od_a0206305469c";
    const st = await loadStoreState();
    const o = st.orders.find((x) => x.id === orderId);
    if (!o || o.status !== "refunded") {
      await applyStoreBackup({ payload: dhmxPayload(), mode: "replace", forceReplace: true });
    }
    const restored = await unrefundOrder({ orderId });
    expect(restored.order.status).toBe("paid");
    expect(restored.order.refundEvents ?? []).toEqual([]);
    expect(restored.state.cash.filter((c) => c.orderId === orderId && c.kind === "chi").length).toBe(0);
    expect(computeOrderPaymentState(restored.order, restored.state.cash).debtAmount).toBe(0);
  });
});

// ================================================================ L3 + V12 + V13 + L1-unit
describe("L3 — bất biến 'Còn nợ' vs 'Hoàn 1 phần' không dùng chung", () => {
  it("đơn N1 (còn nợ + hoàn 1 phần) chỉ ở 'Còn nợ', không ở 'Hoàn 1 phần'", () => {
    const order = mkOrder({
      total: 4_500_000,
      status: "partial",
      paymentEvents: [mkPay({ amount: 4_500_000 })],
      refundEvents: [mkRefund({ amount: 2_000_000, kind: "return" })],
      refundAmount: 2_000_000,
      returnedItemAmount: 500_000,
    });
    const cash = [
      mkCash({ kind: "thu", amount: 4_500_000, orderId: order.id, date: D }),
      mkCash({ kind: "chi", amount: 2_000_000, orderId: order.id, date: D }),
    ];
    expect(orderDisplayStatus(order, cash)).toBe("partial");
    expect(isOrderPartialRefund(order, cash)).toBe(false);
  });

  it("đơn paid có hoàn 1 phần ở cả 2 hàng; đơn refunded không ở 'Hoàn 1 phần'", () => {
    // Hoàn GẮN HÀNG TRẢ: adjustedTotal giảm theo hàng trả nên hết nợ → paid
    // + vẫn ở chip "Hoàn 1 phần". (Hoàn cash thuần không trả hàng thì nợ
    // tăng theo tiền hoàn — khách giữ đủ hàng nhưng tiệm trả lại 1tr — nên
    // đơn đó ở "Còn nợ", không ở "Hoàn 1 phần": đúng bất biến L3.)
    const paid = mkOrder({
      total: 4_500_000,
      status: "paid",
      paymentEvents: [mkPay({ amount: 4_500_000 })],
      refundEvents: [mkRefund({ amount: 1_000_000, kind: "return" })],
      refundAmount: 1_000_000,
      returnedItemAmount: 1_000_000,
    });
    const cashPaid = [
      mkCash({ kind: "thu", amount: 4_500_000, orderId: paid.id, date: D }),
      mkCash({ kind: "chi", amount: 1_000_000, orderId: paid.id, date: D }),
    ];
    expect(orderDisplayStatus(paid, cashPaid)).toBe("paid");
    expect(isOrderPartialRefund(paid, cashPaid)).toBe(true);

    const refunded = mkOrder({
      total: 4_500_000,
      status: "refunded",
      paymentEvents: [mkPay({ amount: 4_500_000 })],
      refundEvents: [mkRefund({ amount: 4_500_000, kind: "cash" })],
      refundAmount: 4_500_000,
    });
    expect(isOrderPartialRefund(refunded, [])).toBe(false);
    // 09/12 (chip 20:04, luật đúng — anh bác hướng cũ): đơn hoàn đủ mà THU
    // ĐỦ (4.500.000đ/4.500.000đ, không nợ) thì display "paid" (hàng trên
    // "Đã thu đủ"), không còn "refunded" (hàng dưới) nữa.
    expect(orderDisplayStatus(refunded, [])).toBe("paid");
  });

  it("đơn voided không bao giờ có nợ (B)", () => {
    const cancelled = mkOrder({
      total: 4_500_000,
      status: "cancelled",
      paymentEvents: [mkPay({ amount: 4_500_000 })],
    });
    expect(computeOrderPaymentState(cancelled, []).debtAmount).toBe(0);
    expect(computeOrderPaymentState(cancelled, []).paymentStatus).toBe("not_due");
    // 09/12 (chip 20:04, luật đúng — anh bác hướng cũ): đơn hủy mà THU ĐỦ
    // (4.500.000đ/4.500.000đ, không nợ) thì display "paid" (hàng trên),
    // không còn "cancelled" (hàng dưới) nữa. Tiền (debt 0 / not_due) không đổi.
    expect(orderDisplayStatus(cancelled, [])).toBe("paid");
  });
});

describe("V12 — inferTicketPaymentTab (luật 01/12)", () => {
  it("phiếu mới → paid; sua_xong → paid; chưa sửa xong + chưa thu → unpaid; trả trước 1 phần → unpaid", () => {
    expect(inferTicketPaymentTab(null, { paidTotal: 0 })).toBe("paid");
    expect(inferTicketPaymentTab(mkTicket({ status: "sua_xong" }), { paidTotal: 0 })).toBe("paid");
    expect(inferTicketPaymentTab(mkTicket({ status: "nhan_may" }), { paidTotal: 0 })).toBe("unpaid");
    expect(inferTicketPaymentTab(mkTicket({ status: "dang_sua" }), { paidTotal: 0 })).toBe("unpaid");
    expect(inferTicketPaymentTab(mkTicket({ status: "cho_linh_kien" }), { paidTotal: 0 })).toBe("unpaid");
    expect(inferTicketPaymentTab(mkTicket({ status: "dang_kiem_tra" }), { paidTotal: 0 })).toBe("unpaid");
    expect(inferTicketPaymentTab(mkTicket({ status: "nhan_may" }), { paidTotal: 500_000 })).toBe("unpaid");
    expect(inferTicketPaymentTab(mkTicket({ status: "sua_xong" }), { paidTotal: 500_000 })).toBe("paid");
  });
});

describe("V13 — ticketPaymentBadge", () => {
  it("0đ → null; chưa thu → unpaid; thu 1 phần → partial; thu đủ → paid", () => {
    expect(ticketPaymentBadge({ totalDue: 0, paidTotal: 0, balanceDue: 0 })).toBeNull();
    expect(ticketPaymentBadge({ totalDue: 1_500_000, paidTotal: 0, balanceDue: 1_500_000 })).toBe("unpaid");
    expect(ticketPaymentBadge({ totalDue: 1_500_000, paidTotal: 500_000, balanceDue: 1_000_000 })).toBe("partial");
    expect(ticketPaymentBadge({ totalDue: 1_500_000, paidTotal: 1_500_000, balanceDue: 0 })).toBe("paid");
  });
});

describe("L1-unit — hasRecentIdemKeyEvent", () => {
  it("key trùng trong cửa sổ → true; ngoài cửa sổ → false; key khác → false", () => {
    const now = 1796500000000;
    const events = [{ idemKey: "k1", timestamp: now - 30_000 }];
    expect(hasRecentIdemKeyEvent(events, "k1", now, 60_000)).toBe(true);
    expect(hasRecentIdemKeyEvent(events, "k1", now, 10_000)).toBe(false);
    expect(hasRecentIdemKeyEvent(events, "k2", now, 60_000)).toBe(false);
    expect(hasRecentIdemKeyEvent([], "k1", now, 60_000)).toBe(false);
  });
});


describe("L7 — vietQrCloseGuard (không tự checkout, chỉ nhắc/chặn)", () => {
  it("checkPaid true → cảnh báo + nút 'Đã hiểu — đóng QR'; false/undefined → nút thường, không cảnh báo", () => {
    expect(vietQrCloseGuard(true)).toEqual({ closeLabel: "Đã hiểu — đóng QR", showPaidWarning: true });
    expect(vietQrCloseGuard(false)).toEqual({ closeLabel: "Đóng mã QR", showPaidWarning: false });
    expect(vietQrCloseGuard(undefined)).toEqual({ closeLabel: "Đóng mã QR", showPaidWarning: false });
  });
});

describe("P6 — đơn/phiếu tổng 0đ: tiến độ 100% / còn nợ 0% (không 0%/100%)", () => {
  it("đơn trả HẾT + hoàn đủ (adjustedTotal 0, đã thu 0, còn nợ 0) → paidPercent 100, debtPercent 0", () => {
    // Đơn 120k đã thu đủ, trả hết 120k + hoàn đủ 120k (đúng ca checker V3: Dây X89).
    const order = mkOrder({ total: 120_000, status: "paid", refundAmount: 120_000, returnedItemAmount: 120_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 120_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 120_000, kind: "return" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(0);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });
  it("đơn gốc 0đ, chưa thu đồng nào → paidPercent 100, debtPercent 0 (không còn gì phải trả)", () => {
    const order = mkOrder({ total: 0, status: "paid" });
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(0);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });
});
