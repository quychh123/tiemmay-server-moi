/**
 * hoan-thien-cuoi-1012.test.ts — 12 fixture bắt buộc của PROMPT CUỐI (10/12).
 * CHỈ dùng dữ liệu mẫu (Nguyễn Văn Minh là tên mẫu trong ảnh mockup — KHÔNG
 * phải dữ liệu thật của khách; không SĐT/IMEI thật). Test store chạy trên
 * in-memory seed như paymentevent-v6.test.ts / cong-thuc-van-hanh-1012.test.ts
 * (không đụng DB thật). 7 hàm lõi là nguồn duy nhất — file này chỉ assert
 * qua chúng + store thật, không tính tiền riêng.
 *
 * Đối chứng âm: mỗi fixture then chốt có 1 assert "sai" đi kèm trong comment
 * (vd F2: luật cũ ghi trọn vốn 3.000.000đ lần đầu thì lãi lần thu =
 * −300.000đ, KHÁC +900.000đ của luật tỷ lệ 17/12) — xem
 * `tests/cong-thuc-van-hanh-1012.test.ts` và
 * `tests/hien-lai-lan-thu-1012.test.ts` đã chứng minh probe/test bắt được
 * lỗi thật bằng đối chứng âm dist cũ / filter tắt.
 */
import { describe, expect, it, vi } from "vitest";
import {
  addOrderPayment,
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  filterPreviewForRole,
  filterStateForRole,
  loadStoreState,
  refundOrder,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  buildJournalEntries,
  buildTicketOnlyOrderRows,
  computeDebtSummary,
  computeOperatingFlowSummary,
  computeOrderPaymentState,
  daysOverdue,
  orderDisplayStatus,
  paymentProfitTimeline,
  shouldShowProfitLine,
  type CashEntry,
  type Order,
  type PaymentEvent,
  type RefundEvent,
  type RepairTicket,
  type StoreDataset,
} from "../shared/money-engine";
import {
  createHqBackupPayload,
  mergeDatasetsNonDestructive,
  normalizeBackupToDataset,
  previewBackupReconciliation,
} from "../shared/backup-codec";

// Vòng 51 động hóa fixture ngày: năm hiện tại (Sài Gòn) —
// checkout hôm nay + fixture tháng 12 cùng năm, số giữ nguyên.
const Y51 = Number(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 4));
const PERIOD = { year: Y51, month: "all" as const };
const TS = Date.parse(`${Y51}-12-09T03:00:00.000Z`); // 09/12 năm hiện tại (mẫu)

function mkOrder(over: Partial<Order> = {}): Order {
  return {
    id: "o_htc_1",
    ref: "DH-HTC-0001",
    date: `${Y51}-12-09`,
    createdAt: TS,
    customerName: "Nguyễn Văn Minh",
    customerPhone: "0900000001",
    items: [
      {
        productId: null,
        sku: "DV",
        name: "iPhone 12",
        kind: "may_iphone",
        price: 4_500_000,
        cost: 3_000_000,
        qty: 1,
        imei: "",
        color: "",
      },
    ],
    total: 4_500_000,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status: "partial",
    rev: 1,
    ...over,
  };
}

function mkPay(paymentId: string, orderId: string, amount: number): PaymentEvent {
  return { paymentId, orderId, amount, paymentMethod: "tien_mat", timestamp: TS };
}

function mkRefund(refundId: string, orderId: string, amount: number): RefundEvent {
  return { refundId, orderId, amount, timestamp: TS, kind: "cash", linkedReturnedItemId: null };
}

function mkCash(id: string, orderId: string, amount: number, kind: "thu" | "chi" = "thu", date = `${Y51}-12-09`): CashEntry {
  return { id, kind, amount, method: "tien_mat", note: "", date, orderId, createdAt: TS };
}

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_htc_1",
    date: `${Y51}-12-09`,
    createdAt: TS,
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Nguyễn Văn Minh",
    customerPhone: "0900000001",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [],
    laborFee: 0,
    costTotal: 0,
    price: 1_500_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: `${Y51}-12-09`,
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...over,
  };
}

function emptyDataset(): StoreDataset {
  return {
    storeId: "tiemmay",
    rev: 1,
    products: [],
    orders: [],
    tickets: [],
    cash: [],
    tomb: {},
    users: [],
    sessions: [],
  } as unknown as StoreDataset;
}

/** Đếm chip Đơn hàng đúng cách chip-count-audit.ts (VC31): đơn + dòng phiếu-only. */
function chipCounts(orders: readonly Order[], tickets: readonly RepairTicket[], cash: readonly CashEntry[]) {
  const orderStatuses = orders.map((o) => orderDisplayStatus(o, cash));
  const ticketRows = buildTicketOnlyOrderRows(orders, tickets, cash);
  const combined = [...orderStatuses, ...ticketRows.map((r) => r.status)];
  return {
    all: combined.filter((s) => s !== "cancelled" && s !== "refunded").length,
    paid: combined.filter((s) => s === "paid").length,
    partial: combined.filter((s) => s === "partial").length,
    cancelled: combined.filter((s) => s === "cancelled").length,
    refunded: combined.filter((s) => s === "refunded").length,
  };
}

describe("PROMPT CUỐI — 12 fixture bắt buộc", () => {
  it("F1. đơn 4.500.000đ chưa thu: 0% đã thu, nợ 100%, trạng thái Chưa thanh toán", () => {
    const o = mkOrder();
    const st = computeOrderPaymentState(o, []);
    expect(st.totalAmount).toBe(4_500_000);
    expect(st.grossPaidAmount).toBe(0);
    expect(st.debtAmount).toBe(4_500_000);
    expect(st.paidPercent).toBe(0);
    expect(st.debtPercent).toBe(100);
    // Bảng trạng thái của prompt ở tầng tiền: 0đ → "unpaid" (= "Chưa thanh toán").
    expect(st.paymentStatus).toBe("unpaid");
    // Tầng badge thẻ đơn (luật v6 đã chốt 09/12): đơn sống còn nợ → "partial"
    // (= "Còn nợ"), kể cả khi chưa thu đồng nào — OrderStatus không có "unpaid".
    expect(orderDisplayStatus(o, [])).toBe("partial");
    const flow = computeOperatingFlowSummary([], [o], [], [], PERIOD);
    expect(flow.orders[0].balanceDue).toBe(4_500_000);
    expect(flow.orders[0].paidPercent).toBe(0);
    // Đối chứng âm: nếu cộng nhầm tiền chưa thu vào đã thu thì paidPercent ≠ 0.
    expect(flow.orders[0].paidTotal).toBe(0);
  });

  it("F2. trả 60% (2.700.000đ, vốn 3.000.000đ): nợ 1.800.000đ (40%), lãi lần thu tỷ lệ 900.000đ, lãi lũy kế 900.000đ", async () => {
    const prod = await upsertProduct({
      name: `TEST-HTC-F2-${Date.now()}`,
      kind: "may_iphone",
      cost: 3_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 2_700_000,
      dueDate: `${Y51}-12-20`,
    });
    expect(order.status).toBe("partial");
    const state = await loadStoreState();
    const st = computeOrderPaymentState(order, state.cash);
    expect(st.debtAmount).toBe(1_800_000);
    expect(st.paidPercent).toBe(60);
    expect(st.debtPercent).toBe(40);
    const journal = buildJournalEntries([order], [], state.cash);
    const tl = paymentProfitTimeline(order.id, journal);
    expect(tl.lines).toHaveLength(1);
    expect(tl.lines[0].thu).toBe(2_700_000);
    expect(tl.lines[0].cost).toBe(1_800_000); // vốn tỷ lệ 60% đã thu (17/12)
    expect(tl.lines[0].profitThisPayment).toBe(900_000);
    expect(tl.cumulativeProfit).toBe(900_000);
    expect(tl.latestProfitThisPayment).toBe(900_000);
    expect(shouldShowProfitLine(true, tl)).toBe(true);
    expect(shouldShowProfitLine(false, tl)).toBe(false); // SALES không thấy dòng lãi
    // Đối chứng âm (luật cũ ghi trọn vốn lần đầu): vốn 3.000.000đ thì lãi
    // lần thu = −300.000đ — KHÁC 900.000đ, nên test này FAIL nếu ai quay luật cũ.
    expect(tl.lines[0].cost).not.toBe(3_000_000);
  });

  it("F3. thu nốt 40% (1.800.000đ): nợ 0đ, lãi lần thu +600.000đ, lãi lũy kế +1.500.000đ", async () => {
    const prod = await upsertProduct({
      name: `TEST-HTC-F3-${Date.now()}`,
      kind: "may_iphone",
      cost: 3_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 2_700_000,
    });
    const paid = await addOrderPayment({ orderId: order.id, amount: 1_800_000, method: "tien_mat" });
    expect(paid.order.status).toBe("paid");
    expect(paid.order.dueDate).toBeNull();
    const st = computeOrderPaymentState(paid.order, paid.state.cash);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    const journal = buildJournalEntries([paid.order], [], paid.state.cash);
    const tl = paymentProfitTimeline(paid.order.id, journal);
    expect(tl.lines).toHaveLength(2);
    expect(tl.lines[1].thu).toBe(1_800_000);
    expect(tl.lines[1].cost).toBe(1_200_000); // vốn tỷ lệ phần thu nốt
    expect(tl.lines[1].profitThisPayment).toBe(600_000);
    expect(tl.cumulativeProfit).toBe(1_500_000);
    expect(tl.latestProfitThisPayment).toBe(600_000);
  });

  it("F4. tới ngày hẹn chưa trả: không Payment mới, nợ không giảm, quá hạn 9 ngày", () => {
    const o = mkOrder({
      dueDate: `${Y51}-12-01`,
      paymentEvents: [mkPay("pe1", "o_htc_1", 2_700_000)],
    });
    const cash = [mkCash("c1", "o_htc_1", 2_700_000)];
    expect(daysOverdue(o.dueDate, `${Y51}-12-10`)).toBe(9);
    expect(daysOverdue(o.dueDate, `${Y51}-11-30`)).toBe(0); // chưa tới hạn
    const st = computeOrderPaymentState(o, cash);
    expect(st.debtAmount).toBe(1_800_000);
    expect(st.grossPaidAmount).toBe(2_700_000);
    expect(orderDisplayStatus(o, cash)).toBe("partial");
    // Không có code nào sinh Payment theo ngày: số dòng cash giữ nguyên 1.
    expect(cash.filter((c) => c.kind === "thu")).toHaveLength(1);
    // computeOperatingFlowSummary tính quá hạn theo ngày chạy thật —
    // ghim đồng hồ 10/12/2026 (mốc fixture) để test không trôi theo ngày.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${Y51}-12-10T03:00:00.000Z`)); // 10:00 Sài Gòn
    try {
      const flow = computeOperatingFlowSummary([], [o], [], cash, PERIOD);
      expect(flow.orders[0].daysOverdue).toBe(9);
      expect(flow.orders[0].balanceDue).toBe(1_800_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("F5. chặn thu vượt + chặn Payment 0đ", async () => {
    const prod = await upsertProduct({
      name: `TEST-HTC-F5-${Date.now()}`,
      kind: "may_iphone",
      cost: 3_000_000,
      price: 4_500_000,
      qty: 10,
    });
    // Checkout thu 0đ: không sinh PaymentEvent, không dòng cash thu.
    const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    expect(order.status).toBe("partial");
    expect(order.paymentEvents ?? []).toHaveLength(0);
    const state0 = await loadStoreState();
    expect(state0.cash.filter((c) => c.orderId === order.id && c.kind === "thu")).toHaveLength(0);
    // Thu 0đ qua addOrderPayment → throw.
    await expect(addOrderPayment({ orderId: order.id, amount: 0, method: "tien_mat" })).rejects.toThrow();
    await expect(addOrderPayment({ orderId: order.id, amount: -100_000, method: "tien_mat" })).rejects.toThrow();
    // Thu 2.700.000đ rồi thu vượt 2.000.000đ khi chỉ còn nợ 1.800.000đ → throw.
    await addOrderPayment({ orderId: order.id, amount: 2_700_000, method: "tien_mat" });
    await expect(addOrderPayment({ orderId: order.id, amount: 2_000_000, method: "tien_mat" })).rejects.toThrow(/vượt quá công nợ/);
    const state1 = await loadStoreState();
    const st = computeOrderPaymentState(order, state1.cash);
    expect(st.grossPaidAmount).toBe(2_700_000); // lần thu vượt bị chặn, không ghi
    expect(st.debtAmount).toBe(1_800_000);
  });

  it("F6. phiếu linh kiện trong kho + ngoài kho: chỉ hàng trong kho bị trừ", async () => {
    const pin = await upsertProduct({ name: `TEST-HTC-PIN-${Date.now()}`, kind: "pin", cost: 150_000, price: 350_000, qty: 5 });
    const lk = await upsertProduct({ name: `TEST-HTC-LK-${Date.now()}`, kind: "linh_kien", cost: 400_000, price: 700_000, qty: 5 });
    const { ticket } = await createRepairTicket({
      model: "iPhone 12",
      customerName: "Nguyễn Văn Minh",
      laborFee: 450_000,
      parts: [
        { name: pin.product.name, cost: 150_000, sale: 350_000, productId: pin.product.id, src: "kho" },
        { name: lk.product.name, cost: 400_000, sale: 700_000, productId: lk.product.id, src: "kho" },
        { name: "Màn hình ngoài", cost: 100_000, sale: 200_000, productId: null, src: "ngoai" },
      ],
    });
    expect(ticket.price).toBe(1_700_000);
    const returned = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ ticketId: ticket.id, qty: 1 }], method: "tien_mat", paidAmount: 0 });
    expect(returned.state.tickets.find((x) => x.id === ticket.id)?.status).toBe("da_tra");
    const state = await loadStoreState();
    expect(state.products.find((p) => p.id === pin.product.id)!.qty).toBe(4);
    expect(state.products.find((p) => p.id === lk.product.id)!.qty).toBe(4);
    expect(ticket.parts.filter((p) => !p.productId)).toHaveLength(1); // ngoài kho: không đụng kho
  });

  it("F7. hủy đơn chưa thu: hoàn kho đúng, không hoàn tiền giả", async () => {
    const prod = await upsertProduct({
      name: `TEST-HTC-F7-${Date.now()}`,
      kind: "may_iphone",
      cost: 1_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    const before = await loadStoreState();
    expect(before.products.find((p) => p.id === prod.product.id)!.qty).toBe(0); // máy chỉ có 1 chiếc
    const cancelled = await cancelOrder({ orderId: order.id, reason: "Khách đổi ý" });
    expect(cancelled.order.status).toBe("cancelled");
    expect(cancelled.state.products.find((p) => p.id === prod.product.id)!.qty).toBe(1); // hoàn kho đúng
    expect(cancelled.order.refundEvents ?? []).toHaveLength(0); // không hoàn tiền giả
    expect(cancelled.state.cash.filter((c) => c.orderId === order.id && c.kind === "chi")).toHaveLength(0);
    const flow = computeOperatingFlowSummary([], [cancelled.order], [], cancelled.state.cash, PERIOD);
    const row = flow.orders.find((r) => r.id === order.id)!;
    expect(row.realizedRevenue).toBe(0);
    expect(row.realizedCost).toBe(0);
    expect(row.realizedProfit).toBe(0);
    expect(row.balanceDue).toBe(0);
  });

  it("F8. hoàn đơn đã thu: giữ audit, Refund đúng 1 lần, doanh thu/lợi nhuận thực hiện về 0", async () => {
    const prod = await upsertProduct({
      name: `TEST-HTC-F8-${Date.now()}`,
      kind: "phu_kien",
      cost: 1_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 4_500_000,
    });
    expect(order.status).toBe("paid");
    const cancelled = await cancelOrder({ orderId: order.id, reason: "Khách đổi ý" });
    const flowBefore = computeOperatingFlowSummary([], [cancelled.order], [], cancelled.state.cash, PERIOD);
    // Hoàn 1 phần 2.000.000đ với khóa chống trùng, gọi lại cùng khóa → dedup, vẫn 1 Refund.
    const r1 = await refundOrder({ orderId: order.id, amount: 2_000_000, method: "tien_mat", idempotencyKey: "htc-f8-k1" });
    expect(r1.order.status).toBe("cancelled"); // hoàn 1 phần chưa đổi trạng thái
    expect(r1.order.refundEvents).toHaveLength(1);
    expect(r1.order.refundAmount).toBe(2_000_000);
    const r1dup = await refundOrder({ orderId: order.id, amount: 2_000_000, method: "tien_mat", idempotencyKey: "htc-f8-k1" });
    expect(r1dup.order.refundEvents).toHaveLength(1);
    expect(r1dup.order.refundAmount).toBe(2_000_000);
    // Hoàn nốt 2.500.000đ → refunded; audit giữ Payment gốc + 2 RefundEvent.
    const r2 = await refundOrder({ orderId: order.id, amount: 2_500_000, method: "tien_mat", idempotencyKey: "htc-f8-k2" });
    expect(r2.order.status).toBe("refunded");
    expect(r2.order.refundEvents).toHaveLength(2);
    expect(r2.order.paymentEvents).toHaveLength(1);
    expect(r2.order.paymentEvents?.[0].amount).toBe(4_500_000);
    expect(r2.state.cash.filter((c) => c.orderId === order.id && c.kind === "chi")).toHaveLength(2);
    const flowAfter = computeOperatingFlowSummary([], [r2.order], [], r2.state.cash, PERIOD);
    expect(flowAfter.totals.refundedTotal - flowBefore.totals.refundedTotal).toBe(4_500_000);
    const row = flowAfter.orders.find((r) => r.id === order.id)!;
    expect(row.realizedRevenue).toBe(0);
    expect(row.realizedProfit).toBe(0);
    expect(row.balanceDue).toBe(0);
  });

  it("F9. phiếu liên kết đơn: không đếm trùng tiền, vốn và lợi nhuận", () => {
    const ticket = mkTicket({
      linkedOrderId: "o_htc_1",
      parts: [{ id: "tp1", name: "Màn hình", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }],
    });
    const order = mkOrder({
      items: [
        {
          productId: null,
          sku: "DV",
          name: "Sửa chữa: iPhone 12",
          kind: "dich_vu",
          price: 1_500_000,
          cost: 700_000,
          qty: 1,
          imei: "",
          color: "",
          ticketId: "t_htc_1",
        },
      ],
      total: 1_500_000,
      status: "paid",
      paymentEvents: [mkPay("pe1", "o_htc_1", 1_500_000)],
      linkedTicketId: "t_htc_1",
    });
    const cash = [mkCash("c1", "o_htc_1", 1_500_000)];
    const flow = computeOperatingFlowSummary([], [order], [ticket], cash, PERIOD);
    expect(flow.dashboard.realizedRevenue).toBe(1_500_000); // 1 lần, không 3.000.000đ
    expect(flow.orders[0].realizedCost).toBe(700_000);
    expect(flow.orders[0].realizedProfit).toBe(800_000);
    expect(flow.tickets[0].realizedCost).toBe(0);
    expect(flow.tickets[0].realizedProfit).toBe(0);
    expect(flow.totals.debtTotal).toBe(0);
    expect(computeDebtSummary([order], [ticket], cash).totalDebt).toBe(0);
    // Đối chứng âm: cộng gộp đơn + phiếu sẽ ra 3.000.000đ thu / 1.400.000đ vốn.
    const journal = buildJournalEntries([order], [ticket], cash);
    expect(journal.filter((e) => e.kind === "thu").reduce((s, e) => s + e.thu, 0)).toBe(1_500_000);
  });

  it("F10. ADMIN thấy lãi; SALES không nhận lãi từ API (filterStateForRole + filterPreviewForRole)", () => {
    const order = mkOrder({
      costBasisTotal: 3_000_000,
      status: "paid",
      paymentEvents: [mkPay("pe1", "o_htc_1", 4_500_000)],
    });
    const ticket = mkTicket({ costTotal: 700_000, costBasisTotal: 700_000 });
    const ds = { ...emptyDataset(), orders: [order], tickets: [ticket], cash: [mkCash("c1", "o_htc_1", 4_500_000)] };
    const admin = filterStateForRole(ds, "ADMIN");
    expect(admin.orders[0].items[0].cost).toBe(3_000_000);
    expect(admin.orders[0].costBasisTotal).toBe(3_000_000);
    expect(admin.tickets[0].costTotal).toBe(700_000);
    const sales = filterStateForRole(ds, "SALES");
    expect(sales.orders[0].items.every((it) => it.cost === 0)).toBe(true);
    expect(sales.orders[0].costBasisTotal).toBe(0);
    expect(sales.tickets[0].costTotal).toBe(0);
    expect(sales.tickets[0].costBasisTotal).toBe(0);
    // SALES vẫn thấy tiền thu/nợ (đã thấy giá/tiền) — chỉ lược vốn/lãi.
    const stSales = computeOrderPaymentState(sales.orders[0], sales.cash);
    expect(stSales.grossPaidAmount).toBe(4_500_000);
    expect(stSales.debtAmount).toBe(0);
    // Preview backup: SALES lãi/vốn = 0, ADMIN đủ số.
    const payload = createHqBackupPayload(ds, "kho");
    const preview = previewBackupReconciliation(emptyDataset(), payload);
    expect(preview.incomingFinancials.grossProfit).toBeGreaterThan(0);
    const salesPreview = filterPreviewForRole(preview, "SALES");
    expect(salesPreview.incomingFinancials.grossProfit).toBe(0);
    expect(salesPreview.incomingFinancials.netProfit).toBe(0);
    expect(salesPreview.incomingFinancials.vonBan).toBe(0);
    expect(salesPreview.incomingFinancials.stockValue).toBe(0);
    // Ghi nhận 2 ngoại lệ đã chốt 08/12 (không assert là lỗi): E1 vốn pin/
    // linh kiện và E2 tickets[].parts[].cost vẫn trả cho SALES vì form phiếu cần.
    const salesTicketPartsCost = sales.tickets[0].parts.map((p) => p.cost);
    expect(salesTicketPartsCost).toEqual(ticket.parts.map((p) => p.cost));
  });

  it("F11. backup/restore 2 lần không nhân đôi giao dịch", () => {
    const order = mkOrder({
      paymentEvents: [mkPay("pe1", "o_htc_1", 2_700_000)],
      refundEvents: [mkRefund("re1", "o_htc_1", 500_000)],
    });
    const ds = {
      ...emptyDataset(),
      orders: [order],
      tickets: [mkTicket()],
      cash: [mkCash("c1", "o_htc_1", 2_700_000), mkCash("c2", "o_htc_1", 500_000, "chi")],
    };
    const payload = createHqBackupPayload(ds, "kho");
    const incoming = normalizeBackupToDataset(payload);
    const empty = emptyDataset();
    const m1 = mergeDatasetsNonDestructive(empty, incoming);
    expect(m1.added.orders).toBe(1);
    expect(m1.added.cash).toBe(2);
    expect(m1.orders[0].paymentEvents).toHaveLength(1);
    expect(m1.orders[0].refundEvents).toHaveLength(1);
    const m2 = mergeDatasetsNonDestructive(m1, incoming); // restore cùng file lần 2
    expect(m2.added.orders).toBe(0);
    expect(m2.added.tickets).toBe(0);
    expect(m2.added.cash).toBe(0);
    expect(m2.orders).toHaveLength(1);
    expect(m2.cash).toHaveLength(2);
    expect(m2.orders[0].paymentEvents).toHaveLength(1);
    expect(m2.orders[0].refundEvents).toHaveLength(1);
    expect(m2.skippedExisting.orders).toBe(1);
    expect(m2.skippedExisting.cash).toBe(2);
    // Preview lần 2: 0 thêm.
    const preview2 = previewBackupReconciliation(m2 as unknown as StoreDataset, payload);
    expect(preview2.diffs.orders.toAddCount).toBe(0);
    expect(preview2.diffs.cash.toAddCount).toBe(0);
    expect(preview2.diffs.tickets.toAddCount).toBe(0);
  });

  it("F12. 2 tài khoản cùng tải dữ liệu: trạng thái + số lượng bộ lọc nhất quán", () => {
    const paidOrder = mkOrder({ id: "o_htc_paid", ref: "DH-HTC-PAID", status: "paid", paymentEvents: [mkPay("pe1", "o_htc_paid", 4_500_000)] });
    const partialOrder = mkOrder({ id: "o_htc_part", ref: "DH-HTC-PART", status: "partial", paymentEvents: [mkPay("pe2", "o_htc_part", 2_700_000)] });
    const ticketOnly = mkTicket({ id: "t_htc_ron", price: 1_500_000, status: "da_tra", paymentModel: "debt" }); // phiếu-only còn nợ: phải ghi paymentModel "debt", nếu không summarizeTicketPayment suy legacy đã trả máy = đã thu đủ
    const cash = [mkCash("c1", "o_htc_paid", 4_500_000), mkCash("c2", "o_htc_part", 2_700_000)];
    const ds = { ...emptyDataset(), orders: [paidOrder, partialOrder], tickets: [ticketOnly], cash };
    const admin = filterStateForRole(ds, "ADMIN");
    const sales = filterStateForRole(ds, "SALES");
    // filter chỉ lược vốn, không loại đơn/phiếu/tiền nào.
    expect(admin.orders).toHaveLength(sales.orders.length);
    expect(admin.tickets).toHaveLength(sales.tickets.length);
    expect(admin.cash).toHaveLength(sales.cash.length);
    expect(chipCounts(admin.orders, admin.tickets, admin.cash)).toEqual(chipCounts(sales.orders, sales.tickets, sales.cash));
    const counts = chipCounts(admin.orders, admin.tickets, admin.cash);
    expect(counts.all).toBe(3); // 2 đơn + 1 dòng phiếu-only
    expect(counts.paid).toBe(1);
    expect(counts.partial).toBe(2); // đơn còn nợ + phiếu còn nợ
    // Từng trạng thái hiển thị cũng giống nhau giữa 2 role.
    expect(admin.orders.map((o) => orderDisplayStatus(o, admin.cash))).toEqual(
      sales.orders.map((o) => orderDisplayStatus(o, sales.cash)),
    );
  });
});
