// Sửa dòng % thẻ đơn hủy/hoàn 09/12/2026 (đợt sua-phan-tram-hoan-du-0912).
// TDD: viết TRƯỚC, chạy trên code cũ phải FAIL đúng assert % rồi mới sửa.
// Đơn DHMX4Q4C9Q3955168863C0 (anh chụp 18:44 09/12): tổng 100.000đ, đã thu đủ
// 100.000đ, hủy 04/12, hoàn đủ 100.000đ 05/12 (status "refunded", hoàn tiền
// mặt, KHÔNG trả hàng nên adjustedTotal vẫn 100.000đ) — thẻ hiện đúng badge
// "Đã hoàn đủ" + "Đã thu 0đ" + "Còn nợ 0đ" + "Đã hoàn 100.000đ" nhưng dòng %
// sai "Đã thanh toán 0% / Còn nợ 100%", phải là 100% / 0%.
// Luật: đơn/phiếu đã hủy/hoàn KHÔNG BAO GIỜ có nợ → % = 100%/0% (cùng luật
// nhánh adjustedTotal === 0 của P6, cùng luật debtAmount = 0 + paymentStatus
// "not_due" đã có cho đơn voided). "Đã thu" (tiền giữ ròng) KHÔNG đổi.
import { describe, expect, it } from "vitest";
import {
  buildTicketOnlyOrderRows,
  computeOrderPaymentState,
  paidDebtPercent,
  type CashEntry,
  type Order,
  type PaymentEvent,
  type RefundEvent,
  type RepairTicket,
} from "../shared/money-engine";

let n = 0;
const uid = (p: string) => `${p}_pd_${Date.now()}_${++n}`;

function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: uid("o"),
    ref: "DH-PD",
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

describe("phan-tram-hoan-du-0912 — đơn hủy/hoàn, tổng vẫn > 0 → 100%/0%", () => {
  it("đơn báo lỗi DHMX4Q4C9Q3955168863C0: refunded, tổng 100k, thu đủ, hoàn đủ tiền mặt, không trả hàng → 100%/0%, Đã thu 0đ, Còn nợ 0đ", () => {
    const order = mkOrder({ ref: "DHMX4Q4C9Q3955168863C0", total: 100_000, status: "refunded", refundAmount: 100_000, returnedItemAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 100_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 100_000, kind: "cash" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(100_000); // hoàn tiền mặt, không trả hàng
    expect(st.netCashHeld).toBe(0); // thu 100k − hoàn 100k: "Đã thu 0đ" là ĐÚNG luật v6, không đổi
    expect(st.debtAmount).toBe(0);
    expect(st.paymentStatus).toBe("not_due");
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("đơn hủy đã thu đủ nhưng mới hoàn 1 phần (chưa hoàn hết) → vẫn 100%/0% vì không còn nợ", () => {
    const order = mkOrder({ total: 1_700_000, status: "cancelled", refundAmount: 1_500_000, returnedItemAmount: 0 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 1_700_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 1_500_000, kind: "cash" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(1_700_000);
    expect(st.netCashHeld).toBe(200_000); // tiền tiệm đang cầm, không phải nợ khách
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("đơn hủy chưa thu đồng nào → 100%/0% (không còn gì phải trả)", () => {
    const order = mkOrder({ total: 500_000, status: "cancelled" });
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(500_000);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("hồi quy P6: đơn trả HẾT + hoàn đủ (adjustedTotal 0) → vẫn 100%/0%", () => {
    const order = mkOrder({ total: 120_000, status: "paid", refundAmount: 120_000, returnedItemAmount: 120_000 });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 120_000 })];
    order.refundEvents = [mkRefund({ orderId: order.id, amount: 120_000, kind: "return" })];
    const st = computeOrderPaymentState(order, []);
    expect(st.adjustedTotal).toBe(0);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.debtPercent).toBe(0);
  });

  it("ca bình thường KHÔNG đổi: đơn 4.500.000đ thu 2.000.000đ → 44,4%/55,6%", () => {
    const order = mkOrder({ total: 4_500_000, status: "partial" });
    order.paymentEvents = [mkPay({ orderId: order.id, amount: 2_000_000 })];
    const st = computeOrderPaymentState(order, []);
    expect(st.debtAmount).toBe(2_500_000);
    expect(st.paidPercent).toBe(44.4);
    expect(st.debtPercent).toBe(55.6);
    expect(st.paymentStatus).toBe("partial");
  });

  it("phiếu hủy + hoàn đủ nhưng chỉ thu 1 phần trước đó: dòng phiếu refunded, balanceDue 0, paidTotal < total (đầu vào của dòng % orders.tsx:165)", () => {
    // Phiếu 1.700.000đ, đã thu trực tiếp 1.500.000đ, hủy + hoàn đủ 1.500.000đ,
    // không link đơn sống → dòng phiếu status "refunded", paidTotal 1.500.000 < total.
    // Công thức cũ r.paidTotal/r.total cho 88,2%/11,8% trong khi balanceDue = 0.
    const ticket = mkTicket({ status: "cancelled", price: 1_700_000, refundAmount: 1_500_000 });
    const cash = [mkCash({ ticketId: ticket.id, kind: "thu", amount: 1_500_000 })];
    const rows = buildTicketOnlyOrderRows([], [ticket], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("refunded");
    expect(rows[0].total).toBe(1_700_000);
    expect(rows[0].paidTotal).toBe(1_500_000);
    expect(rows[0].balanceDue).toBe(0);
  });

  it("phiếu đã trả, còn nợ thật (da_tra, thu 1 phần) KHÔNG đổi: paidTotal/total giữ nguyên", () => {
    const ticket = mkTicket({ status: "da_tra", price: 1_500_000 });
    const cash = [mkCash({ ticketId: ticket.id, kind: "thu", amount: 500_000 })];
    const rows = buildTicketOnlyOrderRows([], [ticket], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("partial");
    expect(rows[0].total).toBe(1_500_000);
    expect(rows[0].paidTotal).toBe(500_000);
    expect(rows[0].balanceDue).toBe(1_000_000);
  });
});

describe("paidDebtPercent — 1 luật duy nhất cho đơn + dòng phiếu", () => {
  it("voided + tổng > 0 → 100%/0% (dù tiền giữ = 0 hay > 0)", () => {
    expect(paidDebtPercent({ isVoided: true, paidAmount: 0, total: 100_000 })).toEqual({ paidPercent: 100, debtPercent: 0 });
    expect(paidDebtPercent({ isVoided: true, paidAmount: 200_000, total: 1_700_000 })).toEqual({ paidPercent: 100, debtPercent: 0 });
  });
  it("không voided + tổng 0 → 100%/0% (P6)", () => {
    expect(paidDebtPercent({ isVoided: false, paidAmount: 0, total: 0 })).toEqual({ paidPercent: 100, debtPercent: 0 });
  });
  it("không voided: tính từ tiền giữ / tổng, làm tròn 1 chữ số, tối đa 100%", () => {
    expect(paidDebtPercent({ isVoided: false, paidAmount: 2_000_000, total: 4_500_000 })).toEqual({ paidPercent: 44.4, debtPercent: 55.6 });
    expect(paidDebtPercent({ isVoided: false, paidAmount: 500_000, total: 1_500_000 })).toEqual({ paidPercent: 33.3, debtPercent: 66.7 });
    expect(paidDebtPercent({ isVoided: false, paidAmount: 5_000_000, total: 4_500_000 })).toEqual({ paidPercent: 100, debtPercent: 0 });
  });
  it("dòng phiếu hủy/hoàn (buildTicketOnlyOrderRows → status refunded, paidTotal < total) qua helper → 100%/0%; dòng phiếu còn nợ thật → giữ nguyên %", () => {
    const cancelled = mkTicket({ status: "cancelled", price: 1_700_000, refundAmount: 1_500_000 });
    const cashC = [mkCash({ ticketId: cancelled.id, kind: "thu", amount: 1_500_000 })];
    const rowC = buildTicketOnlyOrderRows([], [cancelled], cashC)[0];
    // Gương của orders.tsx: % chốt theo STORED status (đợt doi-chieu 09/12,
    // V1) — rowC display vẫn "refunded" ở ca này nên 2 cách cùng ra 100/0.
    expect(
      paidDebtPercent({ isVoided: rowC.storedStatus === "cancelled" || rowC.storedStatus === "refunded", paidAmount: rowC.paidTotal, total: rowC.total }),
    ).toEqual({ paidPercent: 100, debtPercent: 0 });

    const owing = mkTicket({ status: "da_tra", price: 1_500_000 });
    const cashO = [mkCash({ ticketId: owing.id, kind: "thu", amount: 500_000 })];
    const rowO = buildTicketOnlyOrderRows([], [owing], cashO)[0];
    expect(
      paidDebtPercent({ isVoided: rowO.storedStatus === "cancelled" || rowO.storedStatus === "refunded", paidAmount: rowO.paidTotal, total: rowO.total }),
    ).toEqual({ paidPercent: 33.3, debtPercent: 66.7 });
  });
});
