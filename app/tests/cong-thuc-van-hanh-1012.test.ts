/**
 * cong-thuc-van-hanh-1012.test.ts — 10 test bắt buộc của prompt "Công thức vận
 * hành Tiệm Máy" (10/12), qua hàm mới computeOperatingFlowSummary.
 * CHỈ dùng dữ liệu mẫu (Nguyễn Văn Minh là tên mẫu trong ảnh mockup — KHÔNG
 * phải dữ liệu thật của khách). Test store chạy trên in-memory seed như
 * paymentevent-v6.test.ts (không đụng DB thật).
 */
import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  loadStoreState,
  refundOrder,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  computeDebtSummary,
  computeOperatingFlowSummary,
  computeOrderPaymentState,
  daysOverdue,
  lowStockCount,
  type CashEntry,
  type Order,
  type PaymentEvent,
  type RefundEvent,
  type RepairTicket,
} from "../shared/money-engine";
import {
  createHqBackupPayload,
  mergeDatasetsNonDestructive,
  normalizeBackupToDataset,
} from "../shared/backup-codec";

// Vòng 51 động hóa fixture ngày: năm hiện tại (Sài Gòn) —
// checkout hôm nay + fixture tháng 12 cùng năm, số giữ nguyên.
const Y51 = Number(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 4));
const PERIOD = { year: Y51, month: "all" as const };
const TS51 = Date.parse(`${Y51}-12-09T03:00:00.000Z`);

function mkOrder(over: Partial<Order> = {}): Order {
  return {
    id: "o_ctvh_1",
    ref: "DH-CTVH-0001",
    date: `${Y51}-12-09`,
    createdAt: TS51,
    customerName: "Nguyễn Văn Minh",
    customerPhone: "0900000001",
    items: [
      {
        productId: null,
        sku: "DV",
        name: "iPhone 12",
        // may_iphone: phụ kiện/dịch vụ không được bán nợ (luật 10/12,
        // thống nhất mọi màn 15/12) nên đơn nợ mẫu phải là đơn máy.
        kind: "may_iphone",
        price: 4_500_000,
        cost: 1_000_000,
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

function mkPay(paymentId: string, orderId: string, amount: number, timestamp = TS51): PaymentEvent {
  return { paymentId, orderId, amount, paymentMethod: "tien_mat", timestamp };
}

function mkRefund(
  refundId: string,
  orderId: string,
  amount: number,
  kind: "cash" | "return" = "cash",
  timestamp = TS51,
): RefundEvent {
  return { refundId, orderId, amount, timestamp, kind, linkedReturnedItemId: null };
}

function mkCash(
  id: string,
  orderId: string,
  amount: number,
  kind: "thu" | "chi" = "thu",
  date = `${Y51}-12-09`,
): CashEntry {
  return {
    id,
    kind,
    amount,
    method: "tien_mat",
    note: "",
    date,
    orderId,
    createdAt: TS51,
    idemKey: kind === "thu" ? `pe:${id}` : `re:${id}`,
  };
}

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_ctvh_1",
    date: `${Y51}-12-09`,
    createdAt: TS51,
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
    parts: [{ id: "tp1", name: "Màn hình", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }],
    laborFee: 0,
    costTotal: 700_000,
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

describe("công thức vận hành 10/12 — 10 test bắt buộc của prompt", () => {
  it("1. đơn 4.500.000đ chưa thu: đã thu 0%, còn nợ 100%", () => {
    const o = mkOrder();
    const flow = computeOperatingFlowSummary([], [o], [], [], PERIOD);
    const row = flow.orders[0];
    expect(row.totalDue).toBe(4_500_000);
    expect(row.paidTotal).toBe(0);
    expect(row.balanceDue).toBe(4_500_000);
    expect(row.paidPercent).toBe(0);
    expect(row.debtPercent).toBe(100);
    expect(computeOrderPaymentState(o, []).paymentStatus).toBe("unpaid");
    expect(flow.totals.debtTotal).toBe(4_500_000);
    // Đơn chưa thu đồng nào: doanh thu thực hiện chỉ tính ở kỳ "all".
    expect(row.realizedRevenue).toBe(4_500_000);
  });

  it("2. thu 2.700.000đ → đã thu 60%, còn nợ 40% (nợ 1.800.000đ)", () => {
    const o = mkOrder({ paymentEvents: [mkPay("pe1", "o_ctvh_1", 2_700_000)] });
    const cash = [mkCash("c1", "o_ctvh_1", 2_700_000)];
    const flow = computeOperatingFlowSummary([], [o], [], cash, PERIOD);
    const row = flow.orders[0];
    expect(row.paidGross).toBe(2_700_000);
    expect(row.paidTotal).toBe(2_700_000);
    expect(row.balanceDue).toBe(1_800_000);
    expect(row.paidPercent).toBe(60);
    expect(row.debtPercent).toBe(40);
    expect(row.status).toBe("partial");
    // Luật tỷ lệ 17/12: thu 60% → vốn 60% × 1tr, lãi 60% × 3,5tr.
    expect(row.realizedCost).toBe(600_000);
    expect(row.realizedProfit).toBe(2_100_000);
  });

  it("3. thu tiếp 1.800.000đ qua store → 100%, nợ 0đ, tự sang Đã thu đủ", async () => {
    const prod = await upsertProduct({
      name: `TEST-CTVH-PROD-3-${Date.now()}`,
      kind: "may_iphone",
      cost: 1_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 2_700_000,
    });
    expect(order.status).toBe("partial");
    const after = await addOrderPayment({ orderId: order.id, amount: 1_800_000, method: "tien_mat" });
    expect(after.order.status).toBe("paid");
    expect(after.order.paymentEvents).toHaveLength(2);
    const flow = computeOperatingFlowSummary([], [after.order], [], after.state.cash, PERIOD);
    const row = flow.orders.find((r) => r.id === order.id)!;
    expect(row.paidTotal).toBe(4_500_000);
    expect(row.balanceDue).toBe(0);
    expect(row.paidPercent).toBe(100);
    expect(row.debtPercent).toBe(0);
    expect(row.status).toBe("paid");
  });

  it("4. trả 0đ: nợ nguyên 4.500.000đ, không tạo dòng thu 0đ", async () => {
    const prod = await upsertProduct({
      name: `TEST-CTVH-PROD-4-${Date.now()}`,
      kind: "may_iphone",
      cost: 1_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order, state } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    expect(order.status).toBe("partial");
    expect(order.paymentEvents ?? []).toHaveLength(0);
    expect(state.cash.filter((c) => c.orderId === order.id)).toHaveLength(0);
    const flow = computeOperatingFlowSummary([], [order], [], state.cash, PERIOD);
    const row = flow.orders.find((r) => r.id === order.id)!;
    expect(row.balanceDue).toBe(4_500_000);
    expect(row.paidPercent).toBe(0);
    // Thu thêm 0đ qua addOrderPayment cũng bị chặn cứng.
    await expect(addOrderPayment({ orderId: order.id, amount: 0, method: "tien_mat" })).rejects.toThrow(
      "lớn hơn 0",
    );
  });

  it("5. chặn Payment làm tổng đã thu vượt tổng tiền", async () => {
    const prod = await upsertProduct({
      name: `TEST-CTVH-PROD-5-${Date.now()}`,
      kind: "may_iphone",
      cost: 1_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order, state } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 2_700_000,
    });
    const flow = computeOperatingFlowSummary([], [order], [], state.cash, PERIOD);
    expect(flow.orders.find((r) => r.id === order.id)!.balanceDue).toBe(1_800_000);
    await expect(
      addOrderPayment({ orderId: order.id, amount: 2_000_000, method: "tien_mat" }),
    ).rejects.toThrow("vượt quá công nợ");
    // Đúng số còn nợ thì được thu.
    const after = await addOrderPayment({ orderId: order.id, amount: 1_800_000, method: "tien_mat" });
    expect(after.order.status).toBe("paid");
  });

  it("6. phiếu có linh kiện trong kho + ngoài kho: chỉ trong kho bị trừ tồn", async () => {
    const pin = await upsertProduct({
      name: `TEST-CTVH-PIN-6-${Date.now()}`,
      kind: "pin",
      cost: 150_000,
      price: 350_000,
      qty: 5,
    });
    const lk = await upsertProduct({
      name: `TEST-CTVH-LK-6-${Date.now()}`,
      kind: "linh_kien",
      cost: 400_000,
      price: 700_000,
      qty: 5,
    });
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
    // 22/12 vong 2: tra may ghi no qua gio checkout (duong cu da chan).
    const returned = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: ticket.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 0,
    });
    expect(returned.state.tickets.find((x) => x.id === ticket.id)?.status).toBe("da_tra");
    const state = await loadStoreState();
    const pinAfter = state.products.find((p) => p.id === pin.product.id)!;
    const lkAfter = state.products.find((p) => p.id === lk.product.id)!;
    expect(pinAfter.qty).toBe(4);
    expect(lkAfter.qty).toBe(4);
    // Linh kiện ngoài kho (productId null) không trừ tồn kho nào.
    expect(ticket.parts.filter((p) => !p.productId)).toHaveLength(1);
  });

  it("7. hủy/hoàn đơn: hoàn kho đúng, giữ audit, loại khỏi doanh thu/lợi nhuận thực hiện", async () => {
    const prod = await upsertProduct({
      name: `TEST-CTVH-PROD-7-${Date.now()}`,
      kind: "phu_kien",
      cost: 1_000_000,
      price: 4_500_000,
      qty: 10,
    });
    const { order, state: st0 } = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 4_500_000,
    });
    expect(order.status).toBe("paid");
    const beforeCancel = await loadStoreState();
    expect(beforeCancel.products.find((p) => p.id === prod.product.id)!.qty).toBe(9);

    const cancelled = await cancelOrder({ orderId: order.id, reason: "Khách đổi ý" });
    expect(cancelled.order.status).toBe("cancelled");
    // Hoàn kho đúng số lượng.
    expect(cancelled.state.products.find((p) => p.id === prod.product.id)!.qty).toBe(10);
    // Giữ audit: PaymentEvent gốc còn nguyên.
    expect(cancelled.order.paymentEvents).toHaveLength(1);
    expect(cancelled.order.paymentEvents?.[0].amount).toBe(4_500_000);
    // Loại khỏi doanh thu / lợi nhuận thực hiện.
    const flowCancel = computeOperatingFlowSummary([], [cancelled.order], [], cancelled.state.cash, PERIOD);
    const rowCancel = flowCancel.orders.find((r) => r.id === order.id)!;
    expect(rowCancel.realizedRevenue).toBe(0);
    expect(rowCancel.realizedCost).toBe(0);
    expect(rowCancel.realizedProfit).toBe(0);
    expect(rowCancel.balanceDue).toBe(0);

    const refundedBefore = flowCancel.totals.refundedTotal;
    const refunded = await refundOrder({ orderId: order.id, amount: 4_500_000, method: "tien_mat" });
    expect(refunded.order.status).toBe("refunded");
    expect(refunded.order.refundEvents).toHaveLength(1);
    const flowRefund = computeOperatingFlowSummary([], [refunded.order], [], refunded.state.cash, PERIOD);
    expect(flowRefund.totals.refundedTotal - refundedBefore).toBe(4_500_000);
    const rowRefund = flowRefund.orders.find((r) => r.id === order.id)!;
    expect(rowRefund.refundedAmount).toBe(4_500_000);
    expect(rowRefund.realizedRevenue).toBe(0);
    expect(rowRefund.balanceDue).toBe(0);
    expect(st0).toBeTruthy();
  });

  it("8. phiếu liên kết đơn: không đếm trùng thu, vốn hoặc lợi nhuận", () => {
    const ticket = mkTicket({
      linkedOrderId: "o_ctvh_1",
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
          ticketId: "t_ctvh_1",
        },
      ],
      total: 1_500_000,
      status: "paid",
      paymentEvents: [mkPay("pe1", "o_ctvh_1", 1_500_000)],
      linkedTicketId: "t_ctvh_1",
    });
    const cash = [mkCash("c1", "o_ctvh_1", 1_500_000)];
    const flow = computeOperatingFlowSummary([], [order], [ticket], cash, PERIOD);
    // Tiền/vốn chỉ tính 1 lần ở đơn (journal), không cộng gộp đơn + phiếu.
    expect(flow.dashboard.realizedRevenue).toBe(1_500_000);
    expect(flow.orders[0].realizedCost).toBe(700_000);
    expect(flow.orders[0].realizedProfit).toBe(800_000);
    expect(flow.tickets[0].realizedCost).toBe(0);
    expect(flow.tickets[0].realizedProfit).toBe(0);
    expect(flow.totals.debtTotal).toBe(0);
    expect(computeDebtSummary([order], [ticket], cash).totalDebt).toBe(0);
  });

  it("9. tới ngày hẹn chưa nhập Payment: nợ không tự giảm, chỉ quá hạn hiển thị", () => {
    const o = mkOrder({
      dueDate: `${Y51}-12-01`,
      paymentEvents: [mkPay("pe1", "o_ctvh_1", 2_700_000)],
    });
    const cash = [mkCash("c1", "o_ctvh_1", 2_700_000)];
    const cashBefore = cash.length;
    const flow = computeOperatingFlowSummary([], [o], [], cash, PERIOD);
    const row = flow.orders[0];
    expect(daysOverdue(`${Y51}-12-01`, `${Y51}-12-10`)).toBe(9);
    expect(row.daysOverdue).toBeGreaterThanOrEqual(0);
    expect(row.balanceDue).toBe(1_800_000);
    expect(row.status).toBe("partial");
    // Không có dòng thu nào tự sinh thêm.
    expect(cash.length).toBe(cashBefore);
    expect(flow.cashbook.entries.filter((e) => e.sourceId === "o_ctvh_1").length).toBe(1);
    // Biên: chưa hẹn / chưa tới hạn → 0 ngày quá hạn.
    expect(daysOverdue(null)).toBe(0);
    expect(daysOverdue(`${Y51}-12-31`, `${Y51}-12-10`)).toBe(0);
    expect(daysOverdue(`${Y51}-12-10`, `${Y51}-12-10`)).toBe(0);
  });

  it("10. backup/restore không nhân đôi Payment/Refund/đơn/phiếu/dòng sổ quỹ", () => {
    const o = mkOrder({
      paymentEvents: [mkPay("pe1", "o_ctvh_1", 2_000_000)],
      refundEvents: [mkRefund("re1", "o_ctvh_1", 500_000)],
    });
    const cash = [mkCash("c1", "o_ctvh_1", 2_000_000), mkCash("c2", "o_ctvh_1", 500_000, "chi")];
    const ds = {
      rev: 1,
      storeId: "tiemmay",
      storeName: "T",
      bank: { bin: "", account: "", name: "" },
      products: [],
      orders: [o],
      tickets: [],
      cash,
      tomb: {},
    };
    const once = normalizeBackupToDataset(createHqBackupPayload(ds));
    const twice = normalizeBackupToDataset(createHqBackupPayload({ ...ds, ...once }));
    expect(twice.orders).toHaveLength(1);
    expect(twice.orders[0].paymentEvents).toHaveLength(1);
    expect(twice.orders[0].refundEvents).toHaveLength(1);
    expect(twice.cash).toHaveLength(2);
    const merged = mergeDatasetsNonDestructive(
      { products: [], orders: once.orders, tickets: [], cash: once.cash, tomb: {} },
      twice,
    );
    expect(merged.orders[0].paymentEvents).toHaveLength(1);
    expect(merged.orders[0].refundEvents).toHaveLength(1);
    expect(merged.cash).toHaveLength(2);
    const flow = computeOperatingFlowSummary([], merged.orders, [], merged.cash, PERIOD);
    expect(flow.orders[0].paidTotal).toBe(1_500_000);
    expect(flow.orders[0].refundedAmount).toBe(500_000);
    expect(flow.totals.refundedTotal).toBe(500_000);
  });

  it("phụ: lowStockCount — món quản tồn còn 1–5 cái là sắp hết; hết hàng không tính", () => {
    const products = [
      { id: "p1", name: "A", kind: "phu_kien", price: 100, cost: 50, qty: 5, status: "trong_kho" },
      { id: "p2", name: "B", kind: "phu_kien", price: 100, cost: 50, qty: 6, status: "trong_kho" },
      { id: "p3", name: "C", kind: "phu_kien", price: 100, cost: 50, qty: 0, status: "het_hang" },
      { id: "p4", name: "D", kind: "cuong_luc", price: 100, cost: 50, qty: 2, status: "trong_kho" },
    ] as never;
    expect(lowStockCount(products)).toBe(1);
  });
});
