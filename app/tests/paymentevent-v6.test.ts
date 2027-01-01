/**
 * paymentevent-v6.test.ts — Test cho spec PaymentEvent/RefundEvent v6 (09/12).
 * Dữ liệu mẫu trong file prompt (Nguyễn Văn Minh là tên mẫu trong ảnh mockup —
 * KHÔNG phải dữ liệu thật của khách).
 */
import { describe, expect, it } from "vitest";
import {
  addOrderPayment,
  cancelOrder,
  checkoutOrder,
  refundOrder,
  returnOrderItems,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  computeOrderPaymentState,
  computeRealizedRevenueTotals,
  deriveLegacyPaymentEvents,
  ensureOrderPaymentEventsForDataset,
  isOrderPartialRefund,
  mergeOrderPaymentEvents,
  orderFirstCollectionYmd,
  orderFullyPaidWithoutCollectionDate,
  orderRefundableAmount,
  summarizeOrderPayment,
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

function mkOrder(over: Partial<Order> = {}): Order {
  return {
    id: "o_test_1",
    ref: "DH-0001",
    date: "2026-12-09",
    createdAt: 1765248000000,
    customerName: "Nguyễn Văn Minh",
    customerPhone: "0900000001",
    items: [{ productId: null, sku: "IP12", name: "iPhone 12", kind: "may_iphone", price: 4_500_000, cost: 0, qty: 1, imei: "", color: "" }], // may_iphone: dịch vụ không bán nợ (10/12)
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

function mkPay(paymentId: string, orderId: string, amount: number, timestamp = 1796774400000): PaymentEvent {
  return { paymentId, orderId, amount, paymentMethod: "tien_mat", timestamp };
}

function mkRefund(refundId: string, orderId: string, amount: number, kind: "cash" | "return" = "cash", linkedReturnedItemId: string | null = null, timestamp = 1796774400000): RefundEvent {
  return { refundId, orderId, amount, timestamp, kind, linkedReturnedItemId };
}

function mkTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t_test_1",
    date: "2026-12-09",
    createdAt: 1765248000000,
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
    returnDate: "2026-12-09",
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...over,
  };
}

function mkCash(id: string, orderId: string, amount: number, kind: "thu" | "chi" = "thu", date = "2026-12-09"): CashEntry {
  return { id, kind, amount, method: "tien_mat", note: "", date, orderId, createdAt: 1796774400000 };
}

const PERIOD = { year: 2026, month: "all" as const };

describe("v6 — công thức chuẩn (thuần money-engine)", () => {
  it("đơn 4.500.000đ thu trước 2.000.000đ → còn nợ 2.500.000đ (44,4% / 55,6%)", () => {
    const o = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)] });
    const st = computeOrderPaymentState(o, []);
    expect(st.totalAmount).toBe(4_500_000);
    expect(st.grossPaidAmount).toBe(2_000_000);
    expect(st.netCashHeld).toBe(2_000_000);
    expect(st.normalizedNetCashHeld).toBe(2_000_000);
    expect(st.debtAmount).toBe(2_500_000);
    expect(st.paidPercent).toBe(44.4);
    expect(st.debtPercent).toBe(55.6);
    expect(st.overpaymentAmount).toBe(0);
    expect(st.realizedRevenue).toBe(4_500_000);
    expect(st.paymentStatus).toBe("partial");
    // Đẳng thức kiểm tra luôn đúng.
    expect(Math.min(st.netCashHeld, st.adjustedTotal) + st.debtAmount).toBe(st.adjustedTotal);
    const sum = summarizeOrderPayment(o, []);
    expect(sum.paidTotal).toBe(2_000_000);
    expect(sum.balanceDue).toBe(2_500_000);
  });

  it("thu thêm nhiều lần đến khi đủ tiền → còn nợ 0, trạng thái paid", () => {
    const o = mkOrder({
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000), mkPay("pe2", "o_test_1", 1_500_000), mkPay("pe3", "o_test_1", 1_000_000)],
    });
    const st = computeOrderPaymentState(o, []);
    expect(st.grossPaidAmount).toBe(4_500_000);
    expect(st.debtAmount).toBe(0);
    expect(st.paidPercent).toBe(100);
    expect(st.paymentStatus).toBe("paid");
  });

  it("dữ liệu cũ thu 5.000.000đ trên đơn 4.500.000đ → normalized 4.500.000đ, vượt 500.000đ, % tối đa 100%, nợ 0", () => {
    const o = mkOrder({ status: "paid" });
    const cash = [mkCash("c1", "o_test_1", 3_000_000), mkCash("c2", "o_test_1", 2_000_000)];
    const st = computeOrderPaymentState(o, cash);
    expect(st.grossPaidAmount).toBe(5_000_000);
    expect(st.netCashHeld).toBe(5_000_000);
    expect(st.normalizedNetCashHeld).toBe(4_500_000);
    expect(st.overpaymentAmount).toBe(500_000);
    expect(st.paidPercent).toBe(100);
    expect(st.debtAmount).toBe(0);
    expect(st.overpaymentAmount).toBeGreaterThan(0); // có cảnh báo Quản trị viên
    // Legacy derive 1 lần: 1 event duy nhất, gắn vào thì số không đổi (không nhân đôi).
    const legacy = deriveLegacyPaymentEvents(o, cash);
    expect(legacy).toHaveLength(1);
    expect(legacy[0].amount).toBe(5_000_000);
    expect(legacy[0].legacy).toBe(true);
    const withLegacy = mkOrder({ status: "paid", paymentEvents: legacy });
    expect(computeOrderPaymentState(withLegacy, cash).grossPaidAmount).toBe(5_000_000);
    expect(deriveLegacyPaymentEvents(withLegacy, cash)).toHaveLength(0); // không suy lại
  });

  it("hoàn một phần sau khi đã thu một phần → không đổi trạng thái thanh toán", () => {
    const o = mkOrder({
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)],
      refundEvents: [mkRefund("re1", "o_test_1", 500_000, "cash")],
    });
    const st = computeOrderPaymentState(o, []);
    expect(st.netCashHeld).toBe(1_500_000);
    expect(st.debtAmount).toBe(3_000_000);
    // L3 (09/12): đơn đang còn nợ chỉ ở chip "Còn nợ", không ở chip "Hoàn 1 phần"
    // dù đã hoàn 1 phần — isPartialRefund false khi debtAmount > 0.
    expect(st.isPartialRefund).toBe(false);
    expect(st.paymentStatus).toBe("partial"); // vẫn Còn nợ, không đổi vì hoàn tiền
    expect(st.realizedRevenue).toBe(4_000_000); // 4.500.000 − 500.000 hoàn không trả hàng
    expect(orderRefundableAmount(o, [])).toBe(1_500_000); // chỉ hoàn tối đa phần tiệm giữ
  });

  it("hủy đơn có công nợ → doanh thu thực hiện = 0", () => {
    const o = mkOrder({
      status: "cancelled",
      statusBeforeCancel: "partial",
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)],
    });
    expect(computeOrderPaymentState(o, []).realizedRevenue).toBe(0);
  });

  it("trả hàng 1.000.000đ, hoàn 0đ → tổng sau trả 3.500.000đ, còn nợ 1.500.000đ", () => {
    const o = mkOrder({
      returnedItemAmount: 1_000_000,
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)],
    });
    const st = computeOrderPaymentState(o, []);
    expect(st.adjustedTotal).toBe(3_500_000);
    expect(st.netCashHeld).toBe(2_000_000);
    expect(st.debtAmount).toBe(1_500_000);
    expect(st.realizedRevenue).toBe(3_500_000);
  });

  it("thu 2.000.000đ, trả hàng 1.000.000đ, hoàn 1.000.000đ → tiệm giữ 1.000.000đ, còn nợ 2.500.000đ, không giảm 2 lần", () => {
    const o = mkOrder({
      returnedItemAmount: 1_000_000,
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)],
      refundEvents: [mkRefund("re1", "o_test_1", 1_000_000, "return", "ret_o_test_1_x")],
    });
    const st = computeOrderPaymentState(o, []);
    expect(st.adjustedTotal).toBe(3_500_000);
    expect(st.netCashHeld).toBe(1_000_000);
    expect(st.debtAmount).toBe(2_500_000);
    // Hoàn gắn hàng trả chỉ trừ tiền giữ — doanh thu thực hiện vẫn 3.500.000đ (không trừ thêm 1tr nữa).
    expect(st.refundedCashAmount).toBe(0);
    expect(st.refundedReturnAmount).toBe(1_000_000);
    expect(st.realizedRevenue).toBe(3_500_000);
  });

  it("đơn hoàn đủ toàn bộ phần phải thu → doanh thu thực hiện = 0", () => {
    const o = mkOrder({
      status: "refunded",
      refundAmount: 4_500_000,
      paymentEvents: [mkPay("pe1", "o_test_1", 4_500_000)],
      refundEvents: [mkRefund("re1", "o_test_1", 4_500_000, "cash")],
    });
    const st = computeOrderPaymentState(o, []);
    expect(st.netCashHeld).toBe(0);
    expect(st.realizedRevenue).toBe(0);
    expect(st.isPartialRefund).toBe(false);
  });

  it("hoàn tiền một phần không trả hàng → realized = adjustedTotal − refundedCash", () => {
    const o = mkOrder({
      paymentEvents: [mkPay("pe1", "o_test_1", 4_500_000)],
      refundEvents: [mkRefund("re1", "o_test_1", 1_000_000, "cash")],
    });
    expect(computeOrderPaymentState(o, []).realizedRevenue).toBe(3_500_000);
  });

  it("mỗi RefundEvent chỉ thuộc một loại (kind duy nhất, không vừa cash vừa return)", () => {
    const o = mkOrder({
      paymentEvents: [mkPay("pe1", "o_test_1", 4_500_000)],
      refundEvents: [
        mkRefund("re1", "o_test_1", 500_000, "cash"),
        mkRefund("re2", "o_test_1", 1_000_000, "return", "ret_x"),
      ],
    });
    const st = computeOrderPaymentState(o, []);
    expect(st.refundedCashAmount).toBe(500_000);
    expect(st.refundedReturnAmount).toBe(1_000_000);
    expect(st.refundedCashAmount + st.refundedReturnAmount).toBe(st.refundedAmount);
    expect(st.realizedRevenue).toBe(4_000_000); // chỉ trừ hoàn cash
  });

  it("PaymentEvent là nguồn duy nhất — vừa có event vừa có dòng cash cũ không cộng trùng", () => {
    const o = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)] });
    const cash = [mkCash("c1", "o_test_1", 2_000_000)]; // dòng cash sinh TỪ event pe1
    expect(computeOrderPaymentState(o, cash).grossPaidAmount).toBe(2_000_000);
  });

  it("đơn legacy status paid không có dòng cash → vẫn tính đã thu đủ (fallback cũ)", () => {
    const o = mkOrder({ status: "paid" });
    const st = computeOrderPaymentState(o, []);
    expect(st.grossPaidAmount).toBe(4_500_000);
    expect(st.debtAmount).toBe(0);
    expect(deriveLegacyPaymentEvents(o, [])).toHaveLength(1);
  });

  it("isOrderPartialRefund: hoàn 1 phần → true; chưa hoàn / hoàn đủ → false", () => {
    expect(isOrderPartialRefund(mkOrder({}), [])).toBe(false);
    expect(
      isOrderPartialRefund(
        mkOrder({ status: "cancelled", refundEvents: [mkRefund("re1", "o_test_1", 500_000, "cash")] }),
        [],
      ),
    ).toBe(true);
    expect(
      isOrderPartialRefund(
        mkOrder({ status: "refunded", refundEvents: [mkRefund("re1", "o_test_1", 4_500_000, "cash")] }),
        [],
      ),
    ).toBe(false);
  });
});

describe("v6 — dashboard / sổ quỹ khớp nhau", () => {
  it("Dashboard hiện doanh thu thực hiện đủ dù khách chưa trả đủ; Đã thu theo netCashHeld", () => {
    const o = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)] });
    const cash = [mkCash("c1", "o_test_1", 2_000_000)];
    const dash = computeDashboardSummary([], [o], [], cash, PERIOD);
    expect(dash.realizedRevenue).toBe(4_500_000); // đủ doanh thu dù mới thu 2tr
    expect(dash.cashCollectedNet).toBe(2_000_000); // tiền thực giữ
    expect(dash.revenue).toBe(2_000_000); // tiền thu thật (journal) — khác realizedRevenue
    expect(computeRealizedRevenueTotals([o], [], cash).realizedRevenue).toBe(dash.realizedRevenue);
  });

  it("Sổ quỹ: số dư = Σ INCOME − Σ REFUND − Σ EXPENSE; nợ đơn khớp nợ tổng", () => {
    const o = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)] });
    const cash = [mkCash("c1", "o_test_1", 2_000_000)];
    const cb = computeCashbookSummary([o], [], cash, PERIOD, "collect");
    expect(cb.reconciled).toBe(true);
    expect(cb.allTimeBalance).toBe(2_000_000);
    expect(cb.thu).toBe(2_000_000);
    expect(cb.chiCash).toBe(0);
    const debt = computeDebtSummary([o], [], cash);
    expect(debt.orderDebt).toBe(2_500_000);
    expect(debt.totalDebt).toBe(2_500_000);
  });

  it("đơn 5.500.000đ thu 2.000.000đ → nợ 3.500.000đ; đơn 6.000.000đ thu 3.000.000đ → nợ 3.000.000đ", () => {
    const a = mkOrder({ id: "oa", total: 5_500_000, paymentEvents: [mkPay("pa", "oa", 2_000_000)] });
    const b = mkOrder({ id: "ob", total: 6_000_000, paymentEvents: [mkPay("pb", "ob", 3_000_000)] });
    expect(computeOrderPaymentState(a, []).debtAmount).toBe(3_500_000);
    expect(computeOrderPaymentState(b, []).debtAmount).toBe(3_000_000);
  });

  it("đợt 3 — Dashboard lọc theo kỳ theo THÁNG THU THẬT (làm lại D1, bỏ luật tháng làm việc đợt 2)", () => {
    // Đơn T11 4,5tr thu 2tr ngày 15/11 + phiếu T11 1,5tr (trả máy 20/11, chưa
    // link đơn, không dòng cash riêng) + đơn T12 6tr thu 3tr ngày 09/12.
    // Tháng thu thật = tháng của PaymentEvent đầu tiên (đơn) / collectYmd
    // của journal (phiếu: dòng thu phái sinh, collectYmd = 20/11).
    // Số kỳ vọng tính lại từ code thật — test đợt 2 đã SAI 3 assert vì
    // không chạy: phiếu suy paidTotal 1,5tr nên cash T11 = 3,5tr (không phải
    // 2tr) và cash "all" = 6,5tr (không phải 5tr).
    const TS_NOV15 = 1794700800000; // 2026-11-15 00:00 UTC = 15/11 giờ VN
    const TS_DEC09 = 1796774400000; // 2026-12-09 00:00 UTC = 09/12 giờ VN
    const novOrder = mkOrder({
      id: "o_nov",
      ref: "DH-NOV",
      date: "2026-11-15",
      createdAt: 1794700800000,
      total: 4_500_000,
      paymentEvents: [mkPay("pe_nov", "o_nov", 2_000_000, TS_NOV15)],
    });
    const decOrder = mkOrder({
      id: "o_dec",
      ref: "DH-DEC",
      date: "2026-12-09",
      total: 6_000_000,
      paymentEvents: [mkPay("pe_dec", "o_dec", 3_000_000, TS_DEC09)],
    });
    const novTicket = mkTicket({ id: "t_nov", date: "2026-11-20", returnDate: "2026-11-20", price: 1_500_000 });
    const cash = [
      mkCash("c1", "o_nov", 2_000_000, "thu", "2026-11-15"),
      mkCash("c2", "o_dec", 3_000_000, "thu", "2026-12-09"),
    ];
    const dec = { year: 2026, month: 12 as const };
    const nov = { year: 2026, month: 11 as const };

    // Kỳ T12: chỉ đơn T12 (thu đầu tiên T12); đơn/phiếu T11 không vào.
    const totalsDec = computeRealizedRevenueTotals([novOrder, decOrder], [novTicket], cash, dec);
    expect(totalsDec.realizedRevenue).toBe(6_000_000);
    expect(totalsDec.cashCollectedNet).toBe(3_000_000);
    expect(totalsDec.orderCount).toBe(1);
    expect(totalsDec.repairCount).toBe(0);
    // Kỳ T11: đơn T11 4,5tr + phiếu T11 1,5tr; cash = 2tr đơn + 1,5tr phiếu
    // (phiếu suy paidTotal = giá phiếu, ghi vào tháng làm việc của dòng phái sinh).
    const totalsNov = computeRealizedRevenueTotals([novOrder, decOrder], [novTicket], cash, nov);
    expect(totalsNov.realizedRevenue).toBe(6_000_000);
    expect(totalsNov.cashCollectedNet).toBe(3_500_000);
    expect(totalsNov.orderCount).toBe(1);
    expect(totalsNov.repairCount).toBe(1);
    // Kỳ "all" = tổng các tháng (bất biến a): 12tr realized, 6,5tr cash.
    const totalsAll = computeRealizedRevenueTotals([novOrder, decOrder], [novTicket], cash, PERIOD);
    expect(totalsAll.realizedRevenue).toBe(12_000_000);
    expect(totalsAll.cashCollectedNet).toBe(6_500_000);
    expect(totalsAll.orderCount).toBe(2);
    expect(totalsAll.repairCount).toBe(1);
    expect(totalsDec.realizedRevenue + totalsNov.realizedRevenue).toBe(totalsAll.realizedRevenue);
    expect(totalsDec.cashCollectedNet + totalsNov.cashCollectedNet).toBe(totalsAll.cashCollectedNet);

    const dashDec = computeDashboardSummary([], [novOrder, decOrder], [novTicket], cash, dec);
    expect(dashDec.realizedRevenue).toBe(6_000_000);
    expect(dashDec.cashCollectedNet).toBe(3_000_000);
    expect(dashDec.orderCount).toBe(1);
    expect(dashDec.repairCount).toBe(0);
    // revenue cash-based cũng theo tháng thu thật: chỉ dòng cash 09/12.
    expect(dashDec.revenue).toBe(3_000_000);
    const dashNov = computeDashboardSummary([], [novOrder, decOrder], [novTicket], cash, nov);
    expect(dashNov.realizedRevenue).toBe(6_000_000);
    expect(dashNov.cashCollectedNet).toBe(3_500_000);
    expect(dashNov.orderCount).toBe(1);
    expect(dashNov.repairCount).toBe(1);
    // revenue T11 = dòng cash 15/11 (2tr) + dòng thu phái sinh của phiếu
    // (1,5tr, collectYmd = 20/11) → khớp cashCollectedNet T11.
    expect(dashNov.revenue).toBe(3_500_000);
  });

  it("luật 15/12 — đơn thu 2 tháng: realized + cash gán tháng làm việc đơn", () => {
    const TS_NOV15 = 1794700800000;
    const TS_DEC09 = 1796774400000;
    const o = mkOrder({
      id: "o_2m",
      ref: "DH-2M",
      date: "2026-11-15",
      createdAt: 1794700800000,
      paymentEvents: [
        mkPay("pe1", "o_2m", 2_000_000, TS_NOV15),
        mkPay("pe2", "o_2m", 2_500_000, TS_DEC09),
      ],
    });
    const cash = [
      mkCash("c1", "o_2m", 2_000_000, "thu", "2026-11-15"),
      mkCash("c2", "o_2m", 2_500_000, "thu", "2026-12-09"),
    ];
    const nov = { year: 2026, month: 11 as const };
    const dec = { year: 2026, month: 12 as const };
    const tNov = computeRealizedRevenueTotals([o], [], cash, nov);
    expect(tNov.realizedRevenue).toBe(4_500_000); // đủ doanh thu ngay tháng thu đầu
    expect(tNov.cashCollectedNet).toBe(4_500_000); // thu nốt T12 vẫn gán T11
    expect(tNov.orderCount).toBe(1);
    const tDec = computeRealizedRevenueTotals([o], [], cash, dec);
    expect(tDec.realizedRevenue).toBe(0);
    expect(tDec.cashCollectedNet).toBe(0); // Dashboard không tính tháng thu
    expect(tDec.orderCount).toBe(0);
    const tAll = computeRealizedRevenueTotals([o], [], cash, PERIOD);
    expect(tAll.realizedRevenue).toBe(4_500_000);
    expect(tAll.cashCollectedNet).toBe(4_500_000);
    expect(tNov.realizedRevenue + tDec.realizedRevenue).toBe(tAll.realizedRevenue);
    expect(tNov.cashCollectedNet + tDec.cashCollectedNet).toBe(tAll.cashCollectedNet);
  });

  it("đợt 3 — đơn chưa thu đồng nào: realized chỉ ở kỳ all, không ở tháng riêng lẻ", () => {
    const o = mkOrder({ id: "o_nopay", ref: "DH-NOPAY", date: "2026-12-09", paymentEvents: [] });
    const dec = { year: 2026, month: 12 as const };
    const tDec = computeRealizedRevenueTotals([o], [], [], dec);
    expect(tDec.realizedRevenue).toBe(0);
    expect(tDec.cashCollectedNet).toBe(0);
    expect(tDec.orderCount).toBe(0);
    const tAll = computeRealizedRevenueTotals([o], [], [], PERIOD);
    expect(tAll.realizedRevenue).toBe(4_500_000); // bán rồi vẫn tính đủ doanh thu
    expect(tAll.cashCollectedNet).toBe(0);
    expect(tAll.orderCount).toBe(1);
  });

  it("đợt 4 (A) — đơn legacy đã thu đủ không ngày thu → cash + realized về tháng làm việc (3 đơn T11 clone thật)", () => {
    // Đúng 3 đơn legacy trên dữ liệu clone rev 39 (checker đợt 3 §2.4):
    // HQ-1794818006099 330k 16/11, HQ-1794713627431 70k 15/11,
    // HQ-1793860754087 120k 05/11 — đều status paid, 0 PaymentEvent,
    // 0 dòng cash. Tiền đã thu thật rồi, chỉ thiếu ngày thu → tháng làm việc
    // (T11/2026) là proxy, khớp fallback năm gốc của kỳ "all".
    const legacy = [
      mkOrder({ id: "HQ-1794818006099", ref: "DH-L1", date: "2026-11-16", createdAt: 1794787200000, total: 330_000, status: "paid", paymentEvents: [] }),
      mkOrder({ id: "HQ-1794713627431", ref: "DH-L2", date: "2026-11-15", createdAt: 1794700800000, total: 70_000, status: "paid", paymentEvents: [] }),
      mkOrder({ id: "HQ-1793860754087", ref: "DH-L3", date: "2026-11-05", createdAt: 1793836800000, total: 120_000, status: "paid", paymentEvents: [] }),
    ];
    for (const o of legacy) {
      expect(orderFirstCollectionYmd(o, [])).toBeNull();
      expect(orderFullyPaidWithoutCollectionDate(o, [])).toBe(true);
      expect(computeOrderPaymentState(o, []).normalizedNetCashHeld).toBe(o.total);
      expect(computeOrderPaymentState(o, []).debtAmount).toBe(0);
    }
    const nov = { year: 2026, month: 11 as const };
    const dec = { year: 2026, month: 12 as const };
    const tNov = computeRealizedRevenueTotals(legacy, [], [], nov);
    expect(tNov.realizedRevenue).toBe(520_000);
    expect(tNov.cashCollectedNet).toBe(520_000);
    expect(tNov.orderCount).toBe(3);
    const tDec = computeRealizedRevenueTotals(legacy, [], [], dec);
    expect(tDec.realizedRevenue).toBe(0);
    expect(tDec.cashCollectedNet).toBe(0);
    expect(tDec.orderCount).toBe(0);
    const tAll = computeRealizedRevenueTotals(legacy, [], [], PERIOD);
    expect(tAll.realizedRevenue).toBe(520_000);
    expect(tAll.cashCollectedNet).toBe(520_000);
    expect(tAll.orderCount).toBe(3);
    expect(tNov.realizedRevenue + tDec.realizedRevenue).toBe(tAll.realizedRevenue);
    expect(tNov.cashCollectedNet + tDec.cashCollectedNet).toBe(tAll.cashCollectedNet);
  });

  it("đợt 4 (A) — phiếu nợ chưa thu đồng nào → realized chỉ ở kỳ all, không ở tháng riêng lẻ (phiếu Ron clone thật)", () => {
    // Phiếu tk_031852ec481b (12 Pro Max, 1.500.000đ, paymentModel "debt",
    // trả máy 20/11/2026, 0 dòng cash, chưa thu đồng nào): hệ quả ĐÚNG
    // của luật đã chốt (tiền chỉ tính khi thu thật) — KHÔNG sửa code cho
    // phiếu này, chỉ khóa hành vi bằng test.
    const debtTicket = mkTicket({ id: "tk_031852ec481b", date: "2026-11-20", returnDate: "2026-11-20", price: 1_500_000, paymentModel: "debt" });
    const nov = { year: 2026, month: 11 as const };
    const dec = { year: 2026, month: 12 as const };
    const tNov = computeRealizedRevenueTotals([], [debtTicket], [], nov);
    expect(tNov.realizedRevenue).toBe(0);
    expect(tNov.cashCollectedNet).toBe(0);
    expect(tNov.repairCount).toBe(0);
    const tDec = computeRealizedRevenueTotals([], [debtTicket], [], dec);
    expect(tDec.realizedRevenue).toBe(0);
    expect(tDec.cashCollectedNet).toBe(0);
    expect(tDec.repairCount).toBe(0);
    const tAll = computeRealizedRevenueTotals([], [debtTicket], [], PERIOD);
    expect(tAll.realizedRevenue).toBe(1_500_000);
    expect(tAll.cashCollectedNet).toBe(0);
    expect(tAll.repairCount).toBe(1);
  });

  it("đợt 4 (A) — bất biến trên dữ liệu mẫu: Σ tháng cash = all; Σ tháng realized = all − khoản nợ chưa thu", () => {
    // Dữ liệu mẫu: 3 đơn legacy T11 (520k) + phiếu nợ Ron 1,5tr (chỉ all)
    // + đơn T12 6tr thu 3tr ngày 09/12. Kỳ vọng sau hướng (A):
    // Σ12 cash = all (bất biến khôi phục hoàn toàn cho tiền thực giữ);
    // Σ12 realized = all − 1,5tr (chỉ còn phiếu nợ, đúng luật).
    const TS_DEC09 = 1796774400000;
    const legacy = [
      mkOrder({ id: "HQ-1794818006099", ref: "DH-L1", date: "2026-11-16", createdAt: 1794787200000, total: 330_000, status: "paid", paymentEvents: [] }),
      mkOrder({ id: "HQ-1794713627431", ref: "DH-L2", date: "2026-11-15", createdAt: 1794700800000, total: 70_000, status: "paid", paymentEvents: [] }),
      mkOrder({ id: "HQ-1793860754087", ref: "DH-L3", date: "2026-11-05", createdAt: 1793836800000, total: 120_000, status: "paid", paymentEvents: [] }),
    ];
    const decOrder = mkOrder({
      id: "o_dec",
      ref: "DH-DEC",
      date: "2026-12-09",
      total: 6_000_000,
      paymentEvents: [mkPay("pe_dec", "o_dec", 3_000_000, TS_DEC09)],
    });
    const debtTicket = mkTicket({ id: "tk_031852ec481b", date: "2026-11-20", returnDate: "2026-11-20", price: 1_500_000, paymentModel: "debt" });
    const orders = [...legacy, decOrder];
    const cash = [mkCash("c1", "o_dec", 3_000_000, "thu", "2026-12-09")];
    let sumRealized = 0;
    let sumCash = 0;
    let sumOrders = 0;
    let sumRepairs = 0;
    for (let m = 1; m <= 12; m++) {
      const t = computeRealizedRevenueTotals(orders, [debtTicket], cash, { year: 2026, month: m as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 });
      sumRealized += t.realizedRevenue;
      sumCash += t.cashCollectedNet;
      sumOrders += t.orderCount;
      sumRepairs += t.repairCount;
    }
    const tAll = computeRealizedRevenueTotals(orders, [debtTicket], cash, PERIOD);
    expect(tAll.realizedRevenue).toBe(8_020_000); // 520k + 6tr + 1,5tr
    expect(tAll.cashCollectedNet).toBe(3_520_000); // 520k + 3tr
    expect(tAll.orderCount).toBe(4);
    expect(tAll.repairCount).toBe(1);
    expect(sumCash).toBe(tAll.cashCollectedNet); // bất biến (a) cho cash: lệch 0
    expect(sumRealized).toBe(tAll.realizedRevenue - 1_500_000); // chỉ lệch phiếu nợ
    expect(sumOrders).toBe(tAll.orderCount);
    expect(sumRepairs).toBe(tAll.repairCount - 1); // phiếu nợ chỉ đếm ở "all"
  });

  it("luật 15/12 — hoàn tiền tháng sau: realized NET + cash gán tháng làm việc", () => {
    const TS_NOV15 = 1794700800000;
    const TS_DEC09 = 1796774400000;
    const o = mkOrder({
      id: "o_ref",
      ref: "DH-REF",
      date: "2026-11-15",
      createdAt: 1794700800000,
      paymentEvents: [mkPay("pe1", "o_ref", 2_000_000, TS_NOV15)],
      refundEvents: [mkRefund("re1", "o_ref", 500_000, "cash", null, TS_DEC09)],
    });
    const cash = [
      mkCash("c1", "o_ref", 2_000_000, "thu", "2026-11-15"),
      mkCash("c2", "o_ref", 500_000, "chi", "2026-12-09"),
    ];
    const nov = { year: 2026, month: 11 as const };
    const dec = { year: 2026, month: 12 as const };
    const tNov = computeRealizedRevenueTotals([o], [], cash, nov);
    expect(tNov.realizedRevenue).toBe(4_000_000); // NET 4,5tr − 500k hoàn cash
    expect(tNov.cashCollectedNet).toBe(1_500_000); // 2tr thu − 500k hoàn, gán T11
    const tDec = computeRealizedRevenueTotals([o], [], cash, dec);
    expect(tDec.realizedRevenue).toBe(0);
    expect(tDec.cashCollectedNet).toBe(0);
    const tAll = computeRealizedRevenueTotals([o], [], cash, PERIOD);
    expect(tAll.realizedRevenue).toBe(4_000_000);
    expect(tAll.cashCollectedNet).toBe(1_500_000);
    expect(tNov.cashCollectedNet + tDec.cashCollectedNet).toBe(tAll.cashCollectedNet);
  });

  it("luật 15/12 — vượt thu rồi hoàn sau: cash kẹp trần gán tháng làm việc, tổng = normalized", () => {
    const TS_NOV15 = 1794700800000;
    const TS_DEC09 = 1796774400000;
    const o = mkOrder({
      id: "o_over",
      ref: "DH-OVER",
      date: "2026-11-15",
      createdAt: 1794700800000,
      paymentEvents: [mkPay("pe1", "o_over", 5_000_000, TS_NOV15)],
      refundEvents: [mkRefund("re1", "o_over", 1_000_000, "cash", null, TS_DEC09)],
    });
    const cash = [
      mkCash("c1", "o_over", 5_000_000, "thu", "2026-11-15"),
      mkCash("c2", "o_over", 1_000_000, "chi", "2026-12-09"),
    ];
    const nov = { year: 2026, month: 11 as const };
    const dec = { year: 2026, month: 12 as const };
    // Gán tháng làm việc: thu 5tr kẹp trần 4,5tr, hoàn 1tr ăn phần vượt trước
    // → cash T11 = 4tr, T12 = 0.
    const tNov = computeRealizedRevenueTotals([o], [], cash, nov);
    expect(tNov.cashCollectedNet).toBe(4_000_000);
    expect(tNov.realizedRevenue).toBe(3_500_000); // NET 4,5tr − 1tr hoàn cash
    const tDec = computeRealizedRevenueTotals([o], [], cash, dec);
    expect(tDec.cashCollectedNet).toBe(0);
    const tAll = computeRealizedRevenueTotals([o], [], cash, PERIOD);
    expect(tAll.cashCollectedNet).toBe(4_000_000); // = normalizedNetCashHeld
    expect(tAll.realizedRevenue).toBe(3_500_000);
    expect(tNov.cashCollectedNet + tDec.cashCollectedNet).toBe(tAll.cashCollectedNet);
  });

  it("luật 15/12 — phiếu thu 2 tháng: realized + cash gán tháng làm việc phiếu", () => {
    const t = mkTicket({ id: "t_2m", date: "2026-11-20", returnDate: "2026-11-20", price: 1_500_000 });
    const cash: CashEntry[] = [
      { id: "ct1", kind: "thu", amount: 1_000_000, method: "tien_mat", note: "", date: "2026-11-20", ticketId: "t_2m", createdAt: 1794700800000 },
      { id: "ct2", kind: "thu", amount: 500_000, method: "tien_mat", note: "", date: "2026-12-09", ticketId: "t_2m", createdAt: 1796774400000 },
    ];
    const nov = { year: 2026, month: 11 as const };
    const dec = { year: 2026, month: 12 as const };
    const tNov = computeRealizedRevenueTotals([], [t], cash, nov);
    expect(tNov.realizedRevenue).toBe(1_500_000);
    expect(tNov.cashCollectedNet).toBe(1_500_000);
    expect(tNov.repairCount).toBe(1);
    const tDec = computeRealizedRevenueTotals([], [t], cash, dec);
    expect(tDec.realizedRevenue).toBe(0);
    expect(tDec.cashCollectedNet).toBe(0);
    expect(tDec.repairCount).toBe(0);
    const tAll = computeRealizedRevenueTotals([], [t], cash, PERIOD);
    expect(tAll.realizedRevenue).toBe(1_500_000);
    expect(tAll.cashCollectedNet).toBe(1_500_000);
  });
});

describe("v6 — backup/restore + merge không nhân đôi", () => {
  it("export → import → export không tăng số PaymentEvent (legacy suy đúng 1 lần)", () => {
    const o = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)] });
    const cash = [mkCash("c1", "o_test_1", 2_000_000)];
    const ds = { rev: 1, storeId: "tiemmay", storeName: "T", bank: { bin: "", account: "", name: "" }, products: [], orders: [o], tickets: [], cash, tomb: {} };
    const payload = createHqBackupPayload(ds);
    const once = normalizeBackupToDataset(payload);
    expect(once.orders[0].paymentEvents).toHaveLength(1);
    const payload2 = createHqBackupPayload({ ...ds, ...once });
    const twice = normalizeBackupToDataset(payload2);
    expect(twice.orders[0].paymentEvents).toHaveLength(1);
    expect(computeOrderPaymentState(twice.orders[0], twice.cash).grossPaidAmount).toBe(2_000_000);
  });

  it("dữ liệu cũ không event → import suy 1 legacy event; import lại không nhân đôi", () => {
    const o = mkOrder({});
    const cash = [mkCash("c1", "o_test_1", 2_000_000)];
    const payload = createHqBackupPayload({ rev: 1, storeId: "tiemmay", storeName: "T", bank: { bin: "", account: "", name: "" }, products: [], orders: [o], tickets: [], cash, tomb: {} });
    const imported = normalizeBackupToDataset(payload);
    expect(imported.orders[0].paymentEvents).toHaveLength(1);
    expect(imported.orders[0].paymentEvents?.[0].legacy).toBe(true);
    const merged = mergeDatasetsNonDestructive(
      { products: [], orders: imported.orders, tickets: [], cash: imported.cash, tomb: {} },
      imported,
    );
    expect(merged.orders[0].paymentEvents).toHaveLength(1);
  });

  it("merge 2 máy: cùng đơn, máy kia thu thêm 1 lần → gộp đủ 2 event, không trùng event chung", () => {
    const cur = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)] });
    const inc = mkOrder({
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000), mkPay("pe2", "o_test_1", 1_000_000)],
    });
    const merged = mergeOrderPaymentEvents(cur, inc);
    expect(merged.paymentEvents).toHaveLength(2);
    expect(computeOrderPaymentState(merged, []).grossPaidAmount).toBe(3_000_000);
  });

  it("ensureOrderPaymentEventsForDataset không ghi đè event đã có", () => {
    const orders = [mkOrder({ paymentEvents: [mkPay("pe9", "o_test_1", 2_000_000)] })];
    ensureOrderPaymentEventsForDataset(orders, [mkCash("c1", "o_test_1", 2_000_000)]);
    expect(orders[0].paymentEvents).toHaveLength(1);
    expect(orders[0].paymentEvents?.[0].paymentId).toBe("pe9");
  });

  it("đợt 2 — merge trùng id: bản mới hơn (timestamp lớn hơn) thắng; bằng nhau giữ bản hiện có", () => {
    const cur = mkOrder({
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000, 1000)],
      refundEvents: [mkRefund("re1", "o_test_1", 500_000, "cash", null, 1000)],
    });
    const incNewer = mkOrder({
      paymentEvents: [mkPay("pe1", "o_test_1", 2_500_000, 2000)],
      refundEvents: [mkRefund("re1", "o_test_1", 800_000, "cash", null, 2000)],
    });
    const mergedNewer = mergeOrderPaymentEvents(cur, incNewer);
    expect(mergedNewer.paymentEvents).toHaveLength(1);
    expect(mergedNewer.paymentEvents?.[0].amount).toBe(2_500_000);
    expect(mergedNewer.refundEvents?.[0].amount).toBe(800_000);

    const incOlder = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 9_000_000, 500)] });
    expect(mergeOrderPaymentEvents(cur, incOlder).paymentEvents?.[0].amount).toBe(2_000_000);

    const incTie = mkOrder({ paymentEvents: [mkPay("pe1", "o_test_1", 9_000_000, 1000)] });
    expect(mergeOrderPaymentEvents(cur, incTie).paymentEvents?.[0].amount).toBe(2_000_000);
  });

  it("đợt 2 — dữ liệu cũ không refundEvents: toàn bộ hoàn tính là hoàn cash (không phải lỗi)", () => {
    // Trước v6 chỉ có hoàn tiền mặt cho đơn đã hủy (refundOrder cũ) — chưa
    // từng có trả hàng / RefundEvent kind="return" — nên với dữ liệu cũ,
    // mọi khoản hoàn đều là hoàn cash: phân loại này là đúng duy nhất.
    const cancelled = mkOrder({
      status: "cancelled",
      statusBeforeCancel: "partial",
      refundAmount: 1_000_000,
      paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)],
    });
    const st = computeOrderPaymentState(cancelled, []);
    expect(st.refundedAmount).toBe(1_000_000);
    expect(st.refundedCashAmount).toBe(1_000_000);
    expect(st.refundedReturnAmount).toBe(0);
    expect(st.netCashHeld).toBe(1_000_000);
    // Đơn sống hoàn 500k không trả hàng, không refundEvents → realized trừ đúng 500k.
    const live = mkOrder({ refundAmount: 500_000, paymentEvents: [mkPay("pe1", "o_test_1", 2_000_000)] });
    expect(computeOrderPaymentState(live, []).realizedRevenue).toBe(4_000_000);
  });
});

describe("v6 — store: checkout / thu thêm / hoàn / trả hàng", () => {
  async function makePartialOrder(total = 4_500_000, paid = 2_000_000) {
    // Fixture dùng máy (may_iphone): phụ kiện/dịch vụ không được bán nợ
    // (luật giảm giá giỏ hàng 11/12) nên đơn trả một phần phải là đơn máy.
    const prod = await upsertProduct({
      name: `TEST-PE-PROD-${total}-${paid}-${Date.now()}`,
      kind: "may_iphone",
      cost: 1_000_000,
      price: total,
      qty: 10,
    });
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: paid,
    });
    return res.order;
  }

  it("checkout trả 1 phần tạo 1 PaymentEvent + 1 dòng INCOME (idemKey pe:)", async () => {
    const order = await makePartialOrder();
    expect(order.status).toBe("partial");
    expect(order.paymentEvents).toHaveLength(1);
    expect(order.paymentEvents?.[0].amount).toBe(2_000_000);
    const st = computeOrderPaymentState(order, []);
    expect(st.debtAmount).toBe(2_500_000);
  });

  it("thu thêm nhiều lần: không đè khoản cũ; đủ tiền tự chuyển Đã thu đủ", async () => {
    const order = await makePartialOrder();
    const after1 = await addOrderPayment({ orderId: order.id, amount: 1_500_000, method: "tien_mat" });
    expect(after1.order.paymentEvents).toHaveLength(2);
    expect(after1.order.status).toBe("partial");
    const after2 = await addOrderPayment({ orderId: order.id, amount: 1_000_000, method: "tien_mat" });
    expect(after2.order.paymentEvents).toHaveLength(3);
    expect(after2.order.status).toBe("paid");
    expect(computeOrderPaymentState(after2.order, []).debtAmount).toBe(0);
  });

  it("không cho thu vượt tổng tiền đơn khi không có quyền admin / ghi chú", async () => {
    const order = await makePartialOrder();
    await expect(
      addOrderPayment({ orderId: order.id, amount: 3_000_000, method: "tien_mat" }),
    ).rejects.toThrow("vượt quá công nợ");
  });

  it("admin + ghi chú điều chỉnh được thu vượt; phần vượt tách riêng overpaymentAmount", async () => {
    const order = await makePartialOrder();
    const after = await addOrderPayment({
      orderId: order.id,
      amount: 3_000_000,
      method: "tien_mat",
      isAdmin: true,
      adjustmentNote: "Khách chuyển thừa, chờ đối soát",
    });
    expect(after.order.status).toBe("paid");
    const st = computeOrderPaymentState(after.order, []);
    expect(st.normalizedNetCashHeld).toBe(4_500_000);
    expect(st.overpaymentAmount).toBe(500_000);
    expect(st.paidPercent).toBe(100);
    expect(st.debtAmount).toBe(0);
  });

  it("hoàn 1 phần sau khi hủy: giữ status cancelled, cộng dồn; hoàn đủ mới thành refunded", async () => {
    const order = await makePartialOrder(4_500_000, 4_500_000);
    await cancelOrder({ orderId: order.id, reason: "Test hoàn 1 phần" });
    const r1 = await refundOrder({ orderId: order.id, amount: 1_500_000, method: "tien_mat" });
    expect(r1.order.status).toBe("cancelled");
    expect(r1.order.refundAmount).toBe(1_500_000);
    expect(r1.order.refundEvents).toHaveLength(1);
    expect(r1.order.refundEvents?.[0].kind).toBe("cash");
    expect(isOrderPartialRefund(r1.order, [])).toBe(true);
    const r2 = await refundOrder({ orderId: order.id, amount: 3_000_000, method: "tien_mat" });
    expect(r2.order.status).toBe("refunded");
    expect(r2.order.refundAmount).toBe(4_500_000);
    expect(r2.order.refundEvents).toHaveLength(2);
    expect(computeOrderPaymentState(r2.order, []).realizedRevenue).toBe(0);
  });

  it("không cho hoàn vượt số tiền tiệm thực giữ", async () => {
    const order = await makePartialOrder(4_500_000, 2_000_000);
    await cancelOrder({ orderId: order.id, reason: "Test hoàn vượt" });
    await expect(refundOrder({ orderId: order.id, amount: 2_000_001, method: "tien_mat" })).rejects.toThrow(
      "vượt quá số tiền khách đã trả",
    );
  });

  it("trả hàng 1.000.000đ → tổng sau trả 3.500.000đ, còn nợ 1.500.000đ", async () => {
    const order = await makePartialOrder();
    const after = await returnOrderItems({
      orderId: order.id,
      returnedAmount: 1_000_000,
      reason: "Khách trả 1 món",
      items: [{ productId: order.items[0].productId!, qty: 1 }],
    });
    const st = computeOrderPaymentState(after.order, []);
    expect(st.adjustedTotal).toBe(3_500_000);
    expect(st.debtAmount).toBe(1_500_000);
    expect(st.realizedRevenue).toBe(3_500_000);
  });

  it("trả hàng 1.000.000đ + hoàn 1.000.000đ → tiệm giữ 1.000.000đ, còn nợ 2.500.000đ", async () => {
    const order = await makePartialOrder();
    const after = await returnOrderItems({
      orderId: order.id,
      returnedAmount: 1_000_000,
      refundAmount: 1_000_000,
      method: "tien_mat",
      reason: "Trả hàng + hoàn tiền",
      items: [{ productId: order.items[0].productId!, qty: 1 }],
    });
    const st = computeOrderPaymentState(after.order, []);
    expect(st.adjustedTotal).toBe(3_500_000);
    expect(st.netCashHeld).toBe(1_000_000);
    expect(st.debtAmount).toBe(2_500_000);
    expect(st.realizedRevenue).toBe(3_500_000); // không trừ 2 lần
    expect(after.order.refundEvents?.[0].kind).toBe("return");
    expect(after.order.refundEvents?.[0].linkedReturnedItemId).toBeTruthy();
  });

  it("trả hàng hoàn kho đúng 1 lần (không cộng trùng)", async () => {
    const prod = await upsertProduct({
      name: `TEST-PE-STOCK-${Date.now()}`,
      kind: "phu_kien",
      cost: 100_000,
      price: 500_000,
      qty: 5,
    });
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.product.id, qty: 1 }],
      method: "tien_mat",
      paidAmount: 500_000,
    });
    expect(res.state.products.find((p) => p.id === prod.product.id)?.qty).toBe(4);
    const after = await returnOrderItems({
      orderId: res.order.id,
      returnedAmount: 500_000,
      items: [{ productId: prod.product.id, qty: 1 }],
    });
    expect(after.state.products.find((p) => p.id === prod.product.id)?.qty).toBe(5);
  });
});
