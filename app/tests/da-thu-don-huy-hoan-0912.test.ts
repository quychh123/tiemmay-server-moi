// Sửa "Đã thu" thẻ đơn hủy/hoàn 09/12/2026 (đợt sua-da-thu-don-huy-hoan-0912).
// TDD: viết TRƯỚC, chạy trên code cũ phải FAIL đúng assert "Đã thu" rồi mới sửa.
// Anh chủ chốt 19:48 09/12: "Đã thu" trên thẻ đơn hủy/hoàn là tiền khách ĐÃ TRẢ
// (tổng thu), KHÔNG phải tiền giữ ròng. Đơn DHMX4Q4C9Q3955168863C0 (tổng 100.000đ,
// đã thu đủ 100.000đ, hủy 04/12, hoàn đủ 100.000đ 05/12, status "refunded") hiện
// "Đã thu 0đ" là SAI — phải hiện "Đã thu 100.000đ", tiền hoàn 100.000đ hiện riêng
// ở dòng "Đã hoàn". Đơn KHÔNG hủy/hoàn giữ nguyên "Đã thu" = tiền giữ ròng (v6).
// Dashboard/Sổ quỹ (tiền thực giữ: normalizedNetCashHeld / netCashHeld /
// cashCollectedNet) KHÔNG đổi nghĩa — chỉ thêm trường hiển thị riêng cardPaidAmount.
import { describe, expect, it } from "vitest";
import {
  buildTicketOnlyOrderRows,
  computeOrderPaymentState,
  orderDisplayStatus,
  type CashEntry,
  type Order,
  type PaymentEvent,
  type RefundEvent,
  type RepairTicket,
} from "../shared/money-engine";

let n = 0;
const uid = (p: string) => `${p}_dt_${Date.now()}_${++n}`;

function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: uid("o"),
    ref: "DH-DT",
    date: "2026-12-01",
    createdAt: Date.now(),
    customerName: "Khách lẻ",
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
  return { id: uid("cs"), kind: "thu", amount: 0, method: "tien_mat", note: "", date: "2026-12-01", createdAt: Date.now(), ...o };
}
function mkTicket(o: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: uid("t"),
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    price: 0,
    parts: [],
    laborFee: 0,
    costTotal: 0,
    date: "2026-12-01",
    createdAt: Date.now(),
    customerName: "Khách lẻ",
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

describe("da-thu-don-huy-hoan-0912 — đơn hủy/hoàn: 'Đã thu' = tổng thu (tiền khách đã trả)", () => {
  it("đơn báo lỗi DHMX4Q4C9Q3955168863C0: refunded, tổng 100k, thu đủ, hoàn đủ tiền mặt → 'Đã thu' 100.000đ, % 100%/0%, Còn nợ 0đ, tiền giữ ròng vẫn 0đ", () => {
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000, returnedItemAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(100_000);
    expect(st.grossPaidAmount).toBe(100_000);
    expect(st.refundedAmount).toBe(100_000); // "Đã hoàn 100.000đ" hiện riêng
    expect(st.netCashHeld).toBe(0); // tiền thực giữ KHÔNG đổi nghĩa
    expect(st.normalizedNetCashHeld).toBe(0); // Dashboard/Sổ quỹ vẫn đọc 0đ
    expect(st.cardPaidAmount).toBe(100_000); // "Đã thu" trên thẻ = tổng thu
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
    expect(st.paymentStatus).toBe("not_due");
  });

  it("đơn hủy đã thu đủ nhưng mới hoàn 1 phần (chưa hoàn hết) → 'Đã thu' = tổng thu 1.700.000đ, % 100%/0%", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 1_500_000, returnedItemAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 1_500_000, kind: "cash" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.cardPaidAmount).toBe(1_700_000);
    expect(st.netCashHeld).toBe(200_000); // tiền tiệm đang cầm, không phải nợ
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("đơn hủy chưa thu đồng nào → 'Đã thu' 0đ, % 100%/0%", () => {
    const order = mkOrder({ total: 500_000, status: "cancelled" });
    const st = computeOrderPaymentState(order, []);
    expect(st.cardPaidAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("đơn hủy thu vượt tổng (gross 5.000.000đ / tổng 4.500.000đ) → 'Đã thu' chặn ở tổng 4.500.000đ", () => {
    const order = mkOrder({ total: 4_500_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 5_000_000 })];
    const st = computeOrderPaymentState(order, []);
    expect(st.cardPaidAmount).toBe(4_500_000); // min(gross, adjustedTotal)
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("hồi quy P6: đơn trả HẾT + hoàn đủ (adjustedTotal 0, gross 120k) → 'Đã thu' 0đ theo min(gross, 0), % 100%/0%", () => {
    const order = mkOrder({ total: 120_000, status: "paid", refundAmount: 120_000, returnedItemAmount: 120_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 120_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 120_000, kind: "return" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(0);
    expect(st.cardPaidAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("ca bình thường KHÔNG đổi: đơn 4.500.000đ thu 2.000.000đ → 'Đã thu' 2.000.000đ, 44,4%/55,6%", () => {
    const order = mkOrder({ total: 4_500_000, status: "partial" });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 2_000_000 })];
    const st = computeOrderPaymentState(order, []);
    expect(st.cardPaidAmount).toBe(2_000_000);
    expect(st.normalizedNetCashHeld).toBe(2_000_000);
    expect(st.debtAmount).toBe(2_500_000);
    expect(st.paidPercent).toBe(44.4);
    expect(st.debtPercent).toBe(55.6);
    expect(st.paymentStatus).toBe("partial");
  });

  it("đơn SỐNG hoàn 1 phần KHÔNG đổi: thu đủ 1.700.000đ, hoàn 500.000đ → 'Đã thu' = tiền giữ ròng 1.200.000đ", () => {
    const order = mkOrder({ total: 1_700_000, status: "paid", refundAmount: 500_000, returnedItemAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 500_000, kind: "cash" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.cardPaidAmount).toBe(1_200_000); // giữ nguyên luật v6 cho đơn sống
    expect(st.netCashHeld).toBe(1_200_000);
    // L3: đơn còn nợ (debtAmount 500k > 0) chỉ ở chip "Còn nợ", không ở chip
    // "Hoàn 1 phần" dù đã hoàn 1 phần — isPartialRefund false là ĐÚNG.
    expect(st.debtAmount).toBe(500_000);
    expect(st.isPartialRefund).toBe(false);
    expect(st.paymentStatus).toBe("partial");
  });
});

describe("da-thu-don-huy-hoan-0912 — chip/badge: đơn KHÔNG NỢ tính HÀNG TRÊN (luật đúng 20:04 09/12)", () => {
  // Anh chủ bác hướng cũ "đơn hủy/hoàn CHỈ thuộc hàng dưới" ("Bị sai", 20:04):
  // "Đơn k nợ tính hàng trên chứ / Chứ sao tính hàng dưới" — trạng thái hiển
  // thị (chip/badge) suy từ THỰC TẾ THANH TOÁN (thu đủ → "paid"), tiền hoàn
  // chỉ là dòng tiền ("Đã hoàn"), không đổi trạng thái đơn. Migration A đổi
  // stored status sang "refunded" làm đơn rơi xuống hàng dưới — sửa ở
  // orderDisplayStatus, KHÔNG đụng stored status / RefundEvent / dòng chi hoàn.
  it("đơn báo lỗi DHMX4Q4C9Q3955168863C0: stored refunded, thu đủ 100k/100k → display 'paid' (hàng trên 'Đã thu đủ', KHÔNG ở 'Đã hoàn đủ')", () => {
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000, returnedItemAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
  });

  it("đơn hủy thu đủ, chưa hoàn đồng nào (cancelled, gross 1.700.000đ = tổng) → display 'paid'", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
  });

  it("đơn hủy thu VƯỢT tổng (gross 5.000.000đ / tổng 4.500.000đ) → display 'paid'", () => {
    const order = mkOrder({ total: 4_500_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 5_000_000 })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
  });

  it("đơn hoàn đủ nhưng CHƯA thu đủ (refunded, gross 500k / tổng 1.700.000đ) → giữ 'refunded' (hàng dưới)", () => {
    const order = mkOrder({ total: 1_700_000, status: "refunded", refundAmount: 500_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 500_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 500_000, kind: "cash" })];
    expect(orderDisplayStatus(order, [])).toBe("refunded");
  });

  it("đơn hủy thu 1 phần, chưa hoàn (cancelled, gross 500k / tổng 1.700.000đ) → giữ 'cancelled' (hàng dưới)", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 500_000 })];
    expect(orderDisplayStatus(order, [])).toBe("cancelled");
  });

  it("đơn hủy chưa thu đồng nào (cancelled, gross 0) → giữ 'cancelled'", () => {
    const order = mkOrder({ total: 500_000, status: "cancelled" });
    expect(orderDisplayStatus(order, [])).toBe("cancelled");
  });

  it("đơn hủy tổng 0đ, chưa thu đồng nào (gross 0 / tổng 0) → giữ 'cancelled' (không suy 'paid' từ 0 >= 0)", () => {
    const order = mkOrder({ total: 0, status: "cancelled" });
    expect(orderDisplayStatus(order, [])).toBe("cancelled");
  });

  it("đơn hủy trả HẾT + hoàn đủ (adjustedTotal 0, gross 120k) → display 'paid' (đã thu đủ trước khi trả)", () => {
    const order = mkOrder({ total: 120_000, status: "cancelled", refundAmount: 120_000, returnedItemAmount: 120_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 120_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 120_000, kind: "return" })];
    expect(orderDisplayStatus(order, [])).toBe("paid");
  });

  it("đơn SỐNG không đổi: còn nợ thật → 'partial'; thu đủ → 'paid'; thu đủ rồi hoàn 1 phần (còn nợ theo v6) → 'partial'", () => {
    const owing = mkOrder({ total: 4_500_000, status: "partial" });
    owing.paymentEvents = [mkPay({ orderId: owing.id, amount: 2_000_000 })];
    expect(orderDisplayStatus(owing, [])).toBe("partial");

    const paid = mkOrder({ total: 1_700_000, status: "paid" });
    paid.paymentEvents = [mkPay({ orderId: paid.id, amount: 1_700_000 })];
    expect(orderDisplayStatus(paid, [])).toBe("paid");

    const partialRefund = mkOrder({ total: 1_700_000, status: "paid", refundAmount: 500_000 });
    partialRefund.paymentEvents = [mkPay({ orderId: partialRefund.id, amount: 1_700_000 })];
    partialRefund.refundEvents = [mkRefund({ orderId: partialRefund.id, amount: 500_000, kind: "cash" })];
    expect(orderDisplayStatus(partialRefund, [])).toBe("partial"); // v6: debt = tổng − tiền giữ
  });
});

describe("da-thu-don-huy-hoan-0912 — dòng phiếu: phiếu hủy đã hiện tổng thu, KHÔNG cần sửa", () => {
  it("phiếu hủy + hoàn đủ (thu trực tiếp 1.500.000đ / tổng 1.700.000đ) → dòng phiếu 'Đã thu' 1.500.000đ (tổng thu, đã đúng từ trước)", () => {
    // summarizeTicketPayment nhánh cancelled chỉ cộng dòng thu, KHÔNG trừ hoàn
    // → paidTotal đã là tổng thu. Khóa lại để đợt này không làm lệch phiếu.
    const ticket = mkTicket({ status: "cancelled", price: 1_700_000, refundAmount: 1_500_000 });
    const cash = [mkCash({ ticketId: ticket.id, kind: "thu", amount: 1_500_000 })];
    const rows = buildTicketOnlyOrderRows([], [ticket], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("refunded");
    expect(rows[0].paidTotal).toBe(1_500_000);
    expect(rows[0].balanceDue).toBe(0);
  });

  it("phiếu đã trả còn nợ thật KHÔNG đổi: thu 500k/1.500.000đ → 'Đã thu' 500.000đ, còn nợ 1.000.000đ", () => {
    const ticket = mkTicket({ status: "da_tra", price: 1_500_000 });
    const cash = [mkCash({ ticketId: ticket.id, kind: "thu", amount: 500_000 })];
    const rows = buildTicketOnlyOrderRows([], [ticket], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("partial");
    expect(rows[0].paidTotal).toBe(500_000);
    expect(rows[0].balanceDue).toBe(1_000_000);
  });
});
