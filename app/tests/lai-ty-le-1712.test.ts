// Đợt lai-ty-le-1712 (17/12): anh ra lệnh đổi phân bổ lãi sang TỶ LỆ tiền
// đã thu thật trên toàn app, xóa luật cũ lần thu đầu ôm trọn vốn.
// Ví dụ bắt buộc:
// - Đơn 5.700.000đ, vốn 5.580.000đ, lãi 120.000đ, thu 4.000.000đ
//   → lời 84.210đ, còn nợ 1.700.000đ, thu nốt lời 35.790đ, tổng 120.000đ.
// - Đơn 6.000.000đ, vốn 4.500.000đ, lãi 1.500.000đ, trả trước 3.500.000đ
//   → lời 875.000đ, còn nợ 2.500.000đ, thu nốt lời 625.000đ.
// Hoàn tiền mặt trừ lời theo tỷ lệ (nợ tăng lại, thu đủ thì tổng khớp);
// trả hàng một phần: vốn món trả rời giá vốn, hoàn gắn hàng trả trừ đủ
// số hoàn, tổng cuối = tổng sau trả − vốn còn lại.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  allocateCostAcrossPayments,
  buildDebtTaskRows,
  buildJournalEntries,
  buildOrderDisplayPaymentStates,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  computeOperatingFlowSummary,
  computeOrderPaymentState,
  orderDisplayStatus,
  orderRefundableAmount,
  summarizeOrderPayment,
  summarizeTicketPayment,
  summarizeTransactionsHub,
  expectedProfitWhenPaidInFull,
  paymentProfitTimeline,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const DEC = { year: 2026, month: 12 };
const NOV = { year: 2026, month: 11 };

const mkOrder = (o: Partial<Order> = {}): Order =>
  ({
    id: "o57", ref: "DH57", date: "2026-12-17", createdAt: ts(2026, 12, 17),
    customerName: "Khách", customerPhone: "",
    items: [{ productId: "p1", sku: "M1", name: "Máy", kind: "dien_thoai", price: 5_700_000, cost: 5_580_000, qty: 1, imei: "", color: "" }],
    total: 5_700_000, method: "tien_mat", note: "", warrantyMonths: 0,
    touchWarranty: false, linkedTicketId: null, status: "partial", rev: 1, ...o,
  }) as Order;
const mkCash = (o: Partial<CashEntry> = {}): CashEntry =>
  ({
    id: "c", kind: "thu", amount: 0, method: "tien_mat", note: "",
    date: "2026-12-17", createdAt: ts(2026, 12, 17), ...o,
  }) as CashEntry;
const mkTicket = (o: Partial<RepairTicket> = {}): RepairTicket =>
  ({
    id: "t57", status: "da_tra", model: "iPhone", imei: "", color: "",
    price: 5_700_000,
    parts: [{ id: "pp", name: "LK", cost: 5_580_000, sale: 5_700_000, productId: null, src: "ngoai" }],
    laborFee: 0, costTotal: 5_580_000, date: "2026-12-10",
    createdAt: ts(2026, 12, 10), customerName: "Khách", customerPhone: "",
    intake: "", note: "", partsNote: "", unlockPassword: "", conditionTags: [],
    accessories: [], warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
    returnDate: "2026-12-17", paidAt: null, method: "tien_mat", rev: 1, ...o,
  }) as RepairTicket;

describe("lai-ty-le-1712 — phân bổ lãi theo tỷ lệ tiền đã thu thật", () => {
  it("ví dụ 1: đơn 5,7tr/vốn 5,58tr thu 4tr → lời 84.210đ, nợ 1,7tr, thu nốt lời 35.790đ", () => {
    const order = mkOrder({
      paymentEvents: [{ paymentId: "pe1", orderId: "o57", amount: 4_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
    } as Partial<Order>);
    const cash = [mkCash({ id: "c1", amount: 4_000_000, orderId: "o57" })];
    const st = computeOrderPaymentState(order, cash);
    expect(st.debtAmount).toBe(1_700_000);
    const tl = paymentProfitTimeline("o57", buildJournalEntries([order], [], cash));
    expect(tl.latestProfitThisPayment).toBe(84_210);
    expect(tl.cumulativeProfit).toBe(84_210);
    expect(tl.lines[0].cost).toBe(3_915_790);
    expect(expectedProfitWhenPaidInFull(tl, st.debtAmount)).toBe(120_000);
    // Liên màn: Dashboard tháng làm việc = Sổ quỹ 2 chế độ = lũy kế thẻ đơn.
    expect(computeDashboardSummary([], [order], [], cash, DEC).netProfit).toBe(84_210);
    for (const mode of ["collect", "order"] as const) {
      expect(computeCashbookSummary([order], [], cash, DEC, mode).profitNet).toBe(84_210);
    }
    expect(computeDashboardSummary([], [order], [], cash, NOV).netProfit).toBe(0);

    const orderFull = mkOrder({
      status: "paid",
      paymentEvents: [
        { paymentId: "pe1", orderId: "o57", amount: 4_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) },
        { paymentId: "pe2", orderId: "o57", amount: 1_700_000, paymentMethod: "tien_mat", timestamp: ts(2027, 1, 5) },
      ],
    } as Partial<Order>);
    const cashFull = [...cash, mkCash({ id: "c2", amount: 1_700_000, orderId: "o57", date: "2027-01-05", createdAt: ts(2027, 1, 5) })];
    const tlFull = paymentProfitTimeline("o57", buildJournalEntries([orderFull], [], cashFull));
    expect(tlFull.latestProfitThisPayment).toBe(35_790);
    expect(tlFull.cumulativeProfit).toBe(120_000);
    expect(tlFull.lines.reduce((s, l) => s + l.cost, 0)).toBe(5_580_000);
    // Thu nốt tháng 1: Dashboard/Sổ quỹ Theo đơn gốc vẫn chốt T12 đủ 120k;
    // Tiền vào két T12 = 84.210, T1 = 35.790 (so giữa các kỳ phải khác nhau).
    expect(computeDashboardSummary([], [orderFull], [], cashFull, DEC).netProfit).toBe(120_000);
    expect(computeCashbookSummary([orderFull], [], cashFull, DEC, "order").profitNet).toBe(120_000);
    expect(computeCashbookSummary([orderFull], [], cashFull, DEC, "collect").profitNet).toBe(84_210);
    expect(computeCashbookSummary([orderFull], [], cashFull, { year: 2027, month: 1 }, "collect").profitNet).toBe(35_790);
  });

  it("ví dụ 2: đơn 6tr/vốn 4,5tr trả trước 3,5tr → lời 875.000đ, nợ 2,5tr, thu nốt 625.000đ", () => {
    const order = mkOrder({
      id: "o6", total: 6_000_000,
      items: [{ productId: "p1", sku: "M1", name: "Máy", kind: "dien_thoai", price: 6_000_000, cost: 4_500_000, qty: 1, imei: "", color: "" }],
      paymentEvents: [{ paymentId: "pe1", orderId: "o6", amount: 3_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
    } as Partial<Order>);
    const cash = [mkCash({ id: "c1", amount: 3_500_000, orderId: "o6" })];
    const tl = paymentProfitTimeline("o6", buildJournalEntries([order], [], cash));
    expect(tl.latestProfitThisPayment).toBe(875_000);
    expect(tl.cumulativeProfit).toBe(875_000);
    expect(computeOrderPaymentState(order, cash).debtAmount).toBe(2_500_000);
    expect(expectedProfitWhenPaidInFull(tl, 2_500_000)).toBe(1_500_000);
    expect(computeDashboardSummary([], [order], [], cash, DEC).netProfit).toBe(875_000);

    const cashFull = [...cash, mkCash({ id: "c2", amount: 2_500_000, orderId: "o6", date: "2026-12-20", createdAt: ts(2026, 12, 20) })];
    const tlFull = paymentProfitTimeline("o6", buildJournalEntries([{ ...order, status: "paid" }], [], cashFull));
    expect(tlFull.latestProfitThisPayment).toBe(625_000);
    expect(tlFull.cumulativeProfit).toBe(1_500_000);
  });

  it("allocateCostAcrossPayments: vốn chia tỷ lệ, tổng khớp từng đồng, dòng 0đ vốn 0", () => {
    const alloc = allocateCostAcrossPayments(
      [{ amount: 300_000 }, { amount: 300_000 }, { amount: 400_000 }],
      1_000_000,
      333_333,
    );
    // Lãi tổng 666.667: lũy kế trunc(666.667×0,3)=200.000; ×0,6=400.000; đủ=666.667.
    expect(alloc).toEqual([100_000, 100_000, 133_333]);
    expect(alloc.reduce((s, x) => s + x, 0)).toBe(333_333);
    expect(allocateCostAcrossPayments([{ amount: 0 }, { amount: 2_700_000 }], 4_500_000, 3_000_000)).toEqual([0, 1_800_000]);
    expect(allocateCostAcrossPayments([{ amount: 4_000_000 }, { amount: 1_700_000 }], 5_700_000, 5_580_000)).toEqual([3_915_790, 1_664_210]);
  });

  it("thu nhiều lần lẻ: lũy kế luôn = trunc(lãi tổng × đã thu/tổng), không âm kì, cuối khớp", () => {
    const amounts = [1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_700_000];
    const cash = amounts.map((amount, i) =>
      mkCash({ id: `c${i}`, amount, orderId: "o57", date: `2026-12-${17 + i}`, createdAt: ts(2026, 12, 17 + i) }),
    );
    const tl = paymentProfitTimeline("o57", buildJournalEntries([mkOrder({ status: "paid" })], [], cash));
    expect(tl.lines.map((l) => l.cumulativeProfit)).toEqual([21_052, 42_105, 63_157, 84_210, 120_000]);
    expect(tl.lines.every((l) => l.profitThisPayment > 0)).toBe(true);
  });

  it("hoàn tiền mặt một phần: trừ lời theo tỷ lệ, nợ tăng lại, thu đủ tổng khớp", () => {
    // Đơn 6tr/vốn 4,5tr thu đủ (lời 1,5tr) → hoàn 1tr: lời còn 1,25tr
    // (trừ 250k = 1tr × 25%), nợ lại 1tr; thu lại 1tr lời +250k → 1,5tr.
    const order = mkOrder({
      id: "o6", total: 6_000_000, status: "partial",
      items: [{ productId: "p1", sku: "M1", name: "Máy", kind: "dien_thoai", price: 6_000_000, cost: 4_500_000, qty: 1, imei: "", color: "" }],
      refundAmount: 1_000_000,
      refundEvents: [{ refundId: "rf1", orderId: "o6", amount: 1_000_000, timestamp: ts(2026, 12, 18), kind: "cash" }],
      paymentEvents: [{ paymentId: "pe1", orderId: "o6", amount: 6_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c1", amount: 6_000_000, orderId: "o6" }),
      mkCash({ id: "cr", kind: "chi", amount: 1_000_000, orderId: "o6", date: "2026-12-18", createdAt: ts(2026, 12, 18) }),
    ];
    const journal = buildJournalEntries([order], [], cash);
    expect(journal.find((e) => e.sourceType === "order_refund")?.profit).toBe(-250_000);
    const tl = paymentProfitTimeline("o6", journal);
    expect(tl.cumulativeProfit).toBe(1_250_000);
    expect(computeOrderPaymentState(order, cash).debtAmount).toBe(1_000_000);
    expect(expectedProfitWhenPaidInFull(tl, 1_000_000)).toBe(1_500_000);
    expect(computeDashboardSummary([], [order], [], cash, DEC).netProfit).toBe(1_250_000);
    expect(computeCashbookSummary([order], [], cash, DEC, "collect").profitNet).toBe(1_250_000);

    const cashRepaid = [...cash, mkCash({ id: "c2", amount: 1_000_000, orderId: "o6", date: "2026-12-20", createdAt: ts(2026, 12, 20) })];
    const tl2 = paymentProfitTimeline("o6", buildJournalEntries([{ ...order, status: "paid" }], [], cashRepaid));
    expect(tl2.latestProfitThisPayment).toBe(250_000);
    expect(tl2.cumulativeProfit).toBe(1_500_000);
  });

  it("hoàn sau trả trước: thu 3,5tr lời 875k → hoàn 1tr lời còn 625k, nợ 3,5tr, dự kiến 1,5tr", () => {
    const order = mkOrder({
      id: "o6", total: 6_000_000,
      items: [{ productId: "p1", sku: "M1", name: "Máy", kind: "dien_thoai", price: 6_000_000, cost: 4_500_000, qty: 1, imei: "", color: "" }],
      refundAmount: 1_000_000,
      refundEvents: [{ refundId: "rf1", orderId: "o6", amount: 1_000_000, timestamp: ts(2026, 12, 18), kind: "cash" }],
      paymentEvents: [{ paymentId: "pe1", orderId: "o6", amount: 3_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c1", amount: 3_500_000, orderId: "o6" }),
      mkCash({ id: "cr", kind: "chi", amount: 1_000_000, orderId: "o6", date: "2026-12-18", createdAt: ts(2026, 12, 18) }),
    ];
    const tl = paymentProfitTimeline("o6", buildJournalEntries([order], [], cash));
    expect(tl.cumulativeProfit).toBe(625_000);
    expect(computeOrderPaymentState(order, cash).debtAmount).toBe(3_500_000);
    expect(expectedProfitWhenPaidInFull(tl, 3_500_000)).toBe(1_500_000);
  });

  it("trả hàng một phần: tổng cuối = tổng sau trả − vốn còn lại, không lệch tỷ lệ", () => {
    // Đơn 6tr: máy A 5tr/vốn 4,5tr + phụ kiện B 1tr/vốn 750k. Thu đủ,
    // trả B hoàn 1tr → còn A: lời cuối 500k. Thu lời tỷ lệ trên vốn còn
    // lại: 6tr − 4,5tr = 1,5tr; hoàn gắn hàng trả trừ đủ 1tr → 500k.
    const order = mkOrder({
      id: "oRet", total: 6_000_000, status: "paid",
      items: [
        { productId: "pa", sku: "A", name: "Máy A", kind: "dien_thoai", price: 5_000_000, cost: 4_500_000, qty: 1, imei: "", color: "" },
        { productId: "pb", sku: "B", name: "PK B", kind: "phu_kien", price: 1_000_000, cost: 750_000, qty: 1, imei: "", color: "" },
      ],
      returnedItemAmount: 1_000_000,
      returnedItems: [{ productId: "pb", qty: 1 }],
      refundAmount: 1_000_000,
      refundEvents: [{ refundId: "rf1", orderId: "oRet", amount: 1_000_000, timestamp: ts(2026, 12, 18), kind: "return" }],
      paymentEvents: [{ paymentId: "pe1", orderId: "oRet", amount: 6_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c1", amount: 6_000_000, orderId: "oRet" }),
      mkCash({ id: "cr", kind: "chi", amount: 1_000_000, orderId: "oRet", date: "2026-12-18", createdAt: ts(2026, 12, 18), idemKey: "re:rf1" } as Partial<CashEntry>),
    ];
    const journal = buildJournalEntries([order], [], cash);
    expect(journal.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(500_000);
    expect(computeDashboardSummary([], [order], [], cash, DEC).netProfit).toBe(500_000);
    expect(computeOrderPaymentState(order, cash).debtAmount).toBe(0);
  });

  it("phiếu đã trả thu một phần + hoàn một phần: cùng luật tỷ lệ như đơn", () => {
    const ticket = mkTicket();
    const cash = [
      mkCash({ id: "ct1", amount: 4_000_000, ticketId: "t57" }),
    ];
    const tl = paymentProfitTimeline("t57", buildJournalEntries([], [ticket], cash));
    expect(tl.cumulativeProfit).toBe(84_210);
    expect(expectedProfitWhenPaidInFull(tl, 1_700_000)).toBe(120_000);
    const cashRefund = [
      ...cash,
      mkCash({ id: "ctr", kind: "chi", amount: 1_000_000, ticketId: "t57", date: "2026-12-18", createdAt: ts(2026, 12, 18) }),
    ];
    const journal = buildJournalEntries([], [ticket], cashRefund);
    // Đã thu ròng 3tr → lũy kế trunc(120.000×3/5,7) = 63.157.
    expect(paymentProfitTimeline("t57", journal).cumulativeProfit).toBe(63_157);
    expect(computeDashboardSummary([], [], [ticket], cashRefund, DEC).netProfit).toBe(63_157);
  });

  it("đơn lỗ thật (vốn > giá): lãi âm theo tỷ lệ, thu đủ đúng lỗ tổng", () => {
    const order = mkOrder({
      id: "oLoss", total: 5_000_000,
      items: [{ productId: "p1", sku: "M1", name: "Máy", kind: "dien_thoai", price: 5_000_000, cost: 5_500_000, qty: 1, imei: "", color: "" }],
    });
    const cash = [mkCash({ id: "c1", amount: 2_500_000, orderId: "oLoss" })];
    const tl = paymentProfitTimeline("oLoss", buildJournalEntries([order], [], cash));
    expect(tl.cumulativeProfit).toBe(-250_000);
    expect(expectedProfitWhenPaidInFull(tl, 2_500_000)).toBe(-500_000);
    const cashFull = [...cash, mkCash({ id: "c2", amount: 2_500_000, orderId: "oLoss", date: "2026-12-20", createdAt: ts(2026, 12, 20) })];
    expect(paymentProfitTimeline("oLoss", buildJournalEntries([{ ...order, status: "paid" }], [], cashFull)).cumulativeProfit).toBe(-500_000);
  });

  it("dữ liệu cũ: đơn legacy không PaymentEvent, chỉ dòng cash cũ → tự tính lại tỷ lệ", () => {
    const order = mkOrder({ date: "2026-11-15", createdAt: ts(2026, 11, 15) });
    const cash = [mkCash({ id: "cold", amount: 4_000_000, orderId: "o57", date: "2026-11-15", createdAt: ts(2026, 11, 15) })];
    const tl = paymentProfitTimeline("o57", buildJournalEntries([order], [], cash));
    expect(tl.cumulativeProfit).toBe(84_210);
    expect(computeDashboardSummary([], [order], [], cash, NOV).netProfit).toBe(84_210);
    expect(computeDashboardSummary([], [order], [], cash, DEC).netProfit).toBe(0);
  });

  it("hủy/hoàn đủ: lãi 0, không âm khống (giữ nguyên cặp bút toán kép)", () => {
    const order = mkOrder({ status: "refunded", refundAmount: 4_000_000 });
    const cash = [
      mkCash({ id: "c1", amount: 4_000_000, orderId: "o57" }),
      mkCash({ id: "cr", kind: "chi", amount: 4_000_000, orderId: "o57", date: "2026-12-18", createdAt: ts(2026, 12, 18) }),
    ];
    expect(computeCashbookSummary([order], [], cash, { year: 2026, month: "all" }, "collect").profitNet).toBe(0);
    expect(paymentProfitTimeline("o57", buildJournalEntries([order], [], cash)).hasRealizedProfit).toBe(false);
  });

  it("trả hàng + hoàn tiền mặt hỗn hợp: tổng cuối khớp, thu đủ nợ thì đúng lãi sau trả", () => {
    // Đơn 6tr (A 5tr/vốn 4,5tr + B 1tr/vốn 750k) thu đủ, trả B hoàn 1tr
    // (gắn hàng trả) + hoàn tiền mặt 500k → đã thu ròng 4,5tr, nợ 500k
    // (tổng sau trả 5tr). 20/12 (lỗi nặng 1): lãi tỷ lệ trên tổng SAU
    // trả = 500k × 4,5/5 = 450k (trước đây basis gốc cho 375k, sai khi
    // trả món lúc còn nợ); thu nốt 500k → lãi 500k.
    const order = mkOrder({
      id: "oMix", total: 6_000_000, status: "partial",
      items: [
        { productId: "pa", sku: "A", name: "Máy A", kind: "dien_thoai", price: 5_000_000, cost: 4_500_000, qty: 1, imei: "", color: "" },
        { productId: "pb", sku: "B", name: "PK B", kind: "phu_kien", price: 1_000_000, cost: 750_000, qty: 1, imei: "", color: "" },
      ],
      returnedItemAmount: 1_000_000,
      returnedItems: [{ productId: "pb", qty: 1 }],
      refundAmount: 1_500_000,
      refundEvents: [
        { refundId: "rf1", orderId: "oMix", amount: 1_000_000, timestamp: ts(2026, 12, 18), kind: "return" },
        { refundId: "rf2", orderId: "oMix", amount: 500_000, timestamp: ts(2026, 12, 19), kind: "cash" },
      ],
      paymentEvents: [{ paymentId: "pe1", orderId: "oMix", amount: 6_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c1", amount: 6_000_000, orderId: "oMix" }),
      mkCash({ id: "cr1", kind: "chi", amount: 1_000_000, orderId: "oMix", date: "2026-12-18", createdAt: ts(2026, 12, 18), idemKey: "re:rf1" } as Partial<CashEntry>),
      mkCash({ id: "cr2", kind: "chi", amount: 500_000, orderId: "oMix", date: "2026-12-19", createdAt: ts(2026, 12, 19), idemKey: "re:rf2" } as Partial<CashEntry>),
    ];
    const tl = paymentProfitTimeline("oMix", buildJournalEntries([order], [], cash));
    expect(tl.cumulativeProfit).toBe(450_000);
    expect(computeOrderPaymentState(order, cash).debtAmount).toBe(500_000);
    expect(expectedProfitWhenPaidInFull(tl, 500_000)).toBe(500_000);
    const cashFull = [...cash, mkCash({ id: "c2", amount: 500_000, orderId: "oMix", date: "2026-12-20", createdAt: ts(2026, 12, 20) })];
    const tlFull = paymentProfitTimeline("oMix", buildJournalEntries([{ ...order, status: "paid" }], [], cashFull));
    expect(tlFull.latestProfitThisPayment).toBe(50_000);
    expect(tlFull.cumulativeProfit).toBe(500_000);
  });

  it("thu vượt tổng: phần vượt lời 0; hoàn phần vượt không trừ lãi", () => {
    const order = mkOrder({
      id: "o6", total: 6_000_000, status: "paid",
      items: [{ productId: "p1", sku: "M1", name: "Máy", kind: "dien_thoai", price: 6_000_000, cost: 4_500_000, qty: 1, imei: "", color: "" }],
    });
    const cash = [
      mkCash({ id: "c1", amount: 6_500_000, orderId: "o6" }),
      mkCash({ id: "cr", kind: "chi", amount: 500_000, orderId: "o6", date: "2026-12-18", createdAt: ts(2026, 12, 18) }),
    ];
    const journal = buildJournalEntries([order], [], cash);
    expect(journal.find((e) => e.kind === "thu")?.profit).toBe(1_500_000);
    expect(journal.find((e) => e.kind === "chi")?.profit).toBe(0);
    expect(paymentProfitTimeline("o6", journal).cumulativeProfit).toBe(1_500_000);
  });

  it("nhãn UI không còn chữ luật cũ; shared + server money-engine giống hệt", () => {
    for (const f of ["app/(tabs)/orders.tsx", "app/(tabs)/cashbook.tsx", "shared/money-engine.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toContain("ôm trọn vốn");
      expect(src, f).not.toContain("trừ hết vốn");
    }
    expect(readFileSync("shared/money-engine.ts", "utf8")).toBe(readFileSync("server/money-engine.ts", "utf8"));
    expect(readFileSync("app/(tabs)/cashbook.tsx", "utf8")).not.toContain("Lời mỗi dòng");
  });
});

// ---------------------------------------------------------------------------
// Vòng 2 (checker NO-GO 17/12): phiếu đã link đơn + chi hoàn chỉ gắn
// ticketId + thu lại → tổng lãi không khớp, nợ kẹt. Sửa FULL họ: mọi tổ
// hợp hoàn gắn ticketId/orderId/cả hai × thu lại qua phiếu/đơn/giỏ mới,
// trả trước qua giỏ, hoàn nhiều lần khác nhánh. Chuẩn: thu lại đủ thì
// tổng lãi khớp từng đồng, nợ phiếu + tổng nợ về 0, Dashboard = Sổ quỹ
// 2 chế độ = journal, két = tiền giữ ròng, không trùng tiền 2 nhánh.
// ---------------------------------------------------------------------------
describe("lai-ty-le-1712 vòng 2 — hoàn/thu lại chéo nhánh phiếu↔đơn link", () => {
  const D = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;
  // Phiếu 1,5tr vốn 700k lãi 800k, đơn link mang nguyên giá phiếu thu đủ.
  const linkedTicket = (o: Partial<RepairTicket> = {}) =>
    mkTicket({
      id: "tL", price: 1_500_000, costTotal: 700_000,
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }],
      linkedOrderId: "oL", date: D(10), createdAt: ts(2026, 12, 10), returnDate: D(10), ...o,
    } as Partial<RepairTicket>);
  const linkedOrder = (o: Partial<Order> = {}) =>
    mkOrder({
      id: "oL", ref: "DHL", total: 1_500_000, status: "paid", linkedTicketId: "tL",
      date: D(10), createdAt: ts(2026, 12, 10),
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_500_000, cost: 700_000, qty: 1, imei: "", color: "", ticketId: "tL", paidTicketPrice: 1_500_000 }],
      paymentEvents: [{ paymentId: "peL", orderId: "oL", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
      ...o,
    } as Partial<Order>);
  const thuOrder = mkCash({ id: "c-thu-o", amount: 1_500_000, orderId: "oL", date: D(10), createdAt: ts(2026, 12, 10) });
  const chiT = (id: string, amount: number, d: number) =>
    mkCash({ id, kind: "chi", amount, ticketId: "tL", date: D(d), createdAt: ts(2026, 12, d) });
  const chiO = (id: string, amount: number, d: number, both = false) =>
    mkCash({ id, kind: "chi", amount, orderId: "oL", ...(both ? { ticketId: "tL" } : {}), date: D(d), createdAt: ts(2026, 12, d), idemKey: `re:${id}` } as Partial<CashEntry>);
  const reT = (id: string, amount: number, d: number) =>
    mkCash({ id, amount, ticketId: "tL", ticketPaymentId: `tp-${id}`, date: D(d), createdAt: ts(2026, 12, d) });
  const reO = (id: string, amount: number, d: number) =>
    mkCash({ id, amount, orderId: "oL", date: D(d), createdAt: ts(2026, 12, d) });
  const orderRefund = (amount: number, id = "c-chi-o") =>
    ({
      refundAmount: amount,
      refundEvents: [{ refundId: id, orderId: "oL", amount, timestamp: ts(2026, 12, 11), kind: "cash" }],
    }) as Partial<Order>;

  const expectFull = (
    orders: Order[], tickets: RepairTicket[], cash: CashEntry[],
    profit: number, netCash: number,
  ) => {
    const journal = buildJournalEntries(orders, tickets, cash);
    expect(journal.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(profit);
    expect(journal.reduce((s, e) => s + e.thu - e.chi, 0)).toBe(netCash);
    for (const t of tickets) {
      expect(summarizeTicketPayment(t, orders, cash).balanceDue).toBe(0);
      expect(summarizeTicketPayment(t, orders, cash).paidTotal).toBe(t.price);
    }
    expect(computeDebtSummary(orders, tickets, cash).totalDebt).toBe(0);
    expect(buildDebtTaskRows(orders, tickets, cash).reduce((s, r) => s + r.amount, 0)).toBe(0);
    const dash = computeDashboardSummary([], orders, tickets, cash, DEC);
    expect(dash.grossProfit).toBe(profit);
    expect(dash.cashCollectedNet).toBe(netCash);
    expect(dash.debtTotal).toBe(0);
    for (const mode of ["collect", "order"] as const) {
      const cb = computeCashbookSummary(orders, tickets, cash, DEC, mode);
      expect(cb.profitGross).toBe(profit);
      expect(cb.allTimeBalance).toBe(netCash);
      expect(cb.debtTotal).toBe(0);
    }
    return journal;
  };

  it("ca checker 1: hoàn ticketId 500k → thu lại qua phiếu 500k: lãi 800.000đ, nợ 0", () => {
    const cash = [thuOrder, chiT("c-chi-t", 500_000, 11), reT("c-re-t", 500_000, 12)];
    const journal = expectFull([linkedOrder()], [linkedTicket()], cash, 800_000, 1_500_000);
    // Từng dòng đúng tỷ lệ theo thời gian (Sổ quỹ Tiền vào két tách kỳ đúng):
    expect(journal.find((e) => e.cashEntryId === "c-chi-t")?.profit).toBe(-266_667);
    expect(journal.find((e) => e.cashEntryId === "c-re-t")?.profit).toBe(266_667);
    // Trước khi thu lại: lãi lũy kế 533.333đ, nợ 500.000đ mọi màn.
    const cashMid = cash.slice(0, 2);
    const jMid = buildJournalEntries([linkedOrder()], [linkedTicket()], cashMid);
    expect(jMid.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(533_333);
    expect(summarizeTicketPayment(linkedTicket(), [linkedOrder()], cashMid).balanceDue).toBe(500_000);
    expect(computeDebtSummary([linkedOrder()], [linkedTicket()], cashMid).totalDebt).toBe(500_000);
    expect(buildDebtTaskRows([linkedOrder()], [linkedTicket()], cashMid).reduce((s, r) => s + r.amount, 0)).toBe(500_000);
    const dashMid = computeDashboardSummary([], [linkedOrder()], [linkedTicket()], cashMid, DEC);
    expect(dashMid.cashCollectedNet).toBe(1_000_000);
    expect(dashMid.netProfit).toBe(533_333);
    expect(dashMid.debtTotal).toBe(500_000);
  });

  it("hoàn ticketId → thu lại qua ĐƠN: lãi 800.000đ, nợ 0, không trùng tiền", () => {
    const order = linkedOrder({
      paymentEvents: [
        { paymentId: "peL", orderId: "oL", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) },
        { paymentId: "peRe", orderId: "oL", amount: 500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 12) },
      ],
    } as Partial<Order>);
    const cash = [thuOrder, chiT("c-chi-t", 500_000, 11), reO("c-re-o", 500_000, 12)];
    const journal = expectFull([order], [linkedTicket()], cash, 800_000, 1_500_000);
    expect(journal.find((e) => e.cashEntryId === "c-re-o")?.profit).toBe(266_667);
  });

  it("hoàn orderId / cả hai id → thu lại qua PHIẾU: lãi 800.000đ, nợ tổng 0", () => {
    for (const both of [false, true]) {
      const order = linkedOrder(orderRefund(500_000));
      const ticket = linkedTicket(both ? ({ refundAmount: 500_000 } as Partial<RepairTicket>) : {});
      const cash = [thuOrder, chiO("c-chi-o", 500_000, 11, both), reT("c-re-t", 500_000, 12)];
      const journal = expectFull([order], [ticket], cash, 800_000, 1_500_000);
      expect(journal.filter((e) => e.cashEntryId === "c-chi-o")).toHaveLength(1);
      expect(journal.find((e) => e.cashEntryId === "c-re-t")?.profit).toBe(266_667);
    }
  });

  it("hoàn orderId / cả hai id → thu lại qua ĐƠN: lãi 800.000đ, nợ 0", () => {
    for (const both of [false, true]) {
      const order = linkedOrder({
        ...orderRefund(500_000),
        paymentEvents: [
          { paymentId: "peL", orderId: "oL", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) },
          { paymentId: "peRe", orderId: "oL", amount: 500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 12) },
        ],
      } as Partial<Order>);
      const ticket = linkedTicket(both ? ({ refundAmount: 500_000 } as Partial<RepairTicket>) : {});
      const cash = [thuOrder, chiO("c-chi-o", 500_000, 11, both), reO("c-re-o", 500_000, 12)];
      expectFull([order], [ticket], cash, 800_000, 1_500_000);
    }
  });

  it("hoàn nhiều lần khác nhánh (phiếu 300k + đơn 200k) → thu lại tách phiếu/đơn: khớp từng đồng", () => {
    const order = linkedOrder({
      ...orderRefund(200_000, "c-chi-o2"),
      paymentEvents: [
        { paymentId: "peL", orderId: "oL", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) },
        { paymentId: "peRe", orderId: "oL", amount: 200_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 13) },
      ],
    } as Partial<Order>);
    const cash = [
      thuOrder,
      chiT("c-chi-t1", 300_000, 11),
      chiO("c-chi-o2", 200_000, 11),
      reT("c-re-t1", 300_000, 12),
      reO("c-re-o1", 200_000, 13),
    ];
    expectFull([order], [linkedTicket()], cash, 800_000, 1_500_000);
    // Giữa chừng (hoàn đủ 500k chưa thu lại): lãi 533.333đ, nợ 500.000đ.
    const cashMid = cash.slice(0, 3);
    const orderMid = linkedOrder(orderRefund(200_000, "c-chi-o2"));
    const jMid = buildJournalEntries([orderMid], [linkedTicket()], cashMid);
    expect(jMid.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(533_333);
    expect(computeDebtSummary([orderMid], [linkedTicket()], cashMid).totalDebt).toBe(500_000);
    expect(computeDashboardSummary([], [orderMid], [linkedTicket()], cashMid, DEC).cashCollectedNet).toBe(1_000_000);
  });

  // Ca checker 2: phiếu 1,7tr vốn 0,7tr lãi 1tr, trả trước 0,5tr, giỏ 1,2tr
  // thu đủ (line cost 494.118 đúng checkout server), hoàn 0,2tr, thu lại đủ.
  const prepayFixture = () => {
    const ticket = linkedTicket({
      price: 1_700_000,
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_700_000, productId: null, src: "ngoai" }],
    });
    const order = linkedOrder({
      total: 1_200_000,
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_200_000, cost: 494_118, qty: 1, imei: "", color: "", ticketId: "tL", paidTicketPrice: 1_200_000 }],
      paymentEvents: [{ paymentId: "peL", orderId: "oL", amount: 1_200_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c-pre", amount: 500_000, ticketId: "tL", ticketPaymentId: "tp-pre", date: D(9), createdAt: ts(2026, 12, 9) }),
      mkCash({ id: "c-cart", amount: 1_200_000, orderId: "oL", date: D(10), createdAt: ts(2026, 12, 10) }),
    ];
    return { ticket, order, cash };
  };

  it("ca checker 2: trả trước qua giỏ, hoàn ticketId 0,2tr (lãi 882.352đ) → thu lại phiếu đủ 1.000.000đ", () => {
    const { ticket, order, cash } = prepayFixture();
    const cashMid = [...cash, chiT("c-chi-t", 200_000, 11)];
    const jMid = buildJournalEntries([order], [ticket], cashMid);
    // Hết lệch 1đ 2 nhánh trunc: trunc(1.000.000 × 1,5/1,7) = 882.352.
    expect(jMid.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(882_352);
    expect(summarizeTicketPayment(ticket, [order], cashMid).balanceDue).toBe(200_000);
    expect(computeDashboardSummary([], [order], [ticket], cashMid, DEC).netProfit).toBe(882_352);
    const cashFull = [...cashMid, reT("c-re-t", 200_000, 12)];
    expectFull([order], [ticket], cashFull, 1_000_000, 1_700_000);
  });

  it("trả trước qua giỏ: hoàn ticketId → thu lại qua đơn; hoàn orderId/cả hai → thu lại qua phiếu", () => {
    {
      const { ticket, order, cash } = prepayFixture();
      const order2 = {
        ...order,
        paymentEvents: [
          ...(order.paymentEvents ?? []),
          { paymentId: "peRe", orderId: "oL", amount: 200_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 12) },
        ],
      } as Order;
      expectFull([order2], [ticket], [...cash, chiT("c-chi-t", 200_000, 11), reO("c-re-o", 200_000, 12)], 1_000_000, 1_700_000);
    }
    for (const both of [false, true]) {
      const { ticket, order, cash } = prepayFixture();
      const order2 = { ...order, ...orderRefund(200_000) } as Order;
      const ticket2 = both ? ({ ...ticket, refundAmount: 200_000 } as RepairTicket) : ticket;
      const cashMid = [...cash, chiO("c-chi-o", 200_000, 11, both)];
      const jMid = buildJournalEntries([order2], [ticket2], cashMid);
      expect(jMid.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(882_352);
      expectFull([order2], [ticket2], [...cashMid, reT("c-re-t", 200_000, 12)], 1_000_000, 1_700_000);
    }
  });

  it("thu lại qua GIỎ MỚI (đơn 2 mang phần còn lại 0,2tr): lãi đủ 1.000.000đ, nợ 0", () => {
    const { ticket, order, cash } = prepayFixture();
    const cart2 = linkedOrder({
      id: "oL2", ref: "DHL2", total: 200_000, date: D(12), createdAt: ts(2026, 12, 12),
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 200_000, cost: 82_353, qty: 1, imei: "", color: "", ticketId: "tL", paidTicketPrice: 200_000 }],
      paymentEvents: [{ paymentId: "peL2", orderId: "oL2", amount: 200_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 12) }],
    } as Partial<Order>);
    const cashFull = [
      ...cash,
      chiT("c-chi-t", 200_000, 11),
      mkCash({ id: "c-cart2", amount: 200_000, orderId: "oL2", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    expectFull([order, cart2], [ticket], cashFull, 1_000_000, 1_700_000);
  });

  it("phiếu không link: thu đủ → hoàn → thu lại đủ: lãi/nợ khớp (trần gộp không kẹp trước hoàn)", () => {
    const ticket = linkedTicket({ linkedOrderId: null } as Partial<RepairTicket>);
    const cash = [
      mkCash({ id: "c-thu-t", amount: 1_500_000, ticketId: "tL", ticketPaymentId: "tp1", date: D(10), createdAt: ts(2026, 12, 10) }),
      chiT("c-chi-t", 500_000, 11),
      reT("c-re-t", 500_000, 12),
    ];
    expectFull([], [ticket], cash, 800_000, 1_500_000);
  });

  it("dữ liệu cũ legacy: đơn mang nguyên giá + trả trước trùng, hoàn ticketId → thu lại phiếu", () => {
    const ticket = linkedTicket({
      price: 1_700_000,
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_700_000, productId: null, src: "ngoai" }],
    });
    const order = linkedOrder({
      total: 1_700_000,
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_700_000, cost: 700_000, qty: 1, imei: "", color: "", ticketId: "tL", paidTicketPrice: 1_700_000 }],
      paymentEvents: [{ paymentId: "peL", orderId: "oL", amount: 1_700_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c-pre", amount: 500_000, ticketId: "tL", ticketPaymentId: "tp-pre", date: D(9), createdAt: ts(2026, 12, 9) }),
      mkCash({ id: "c-cart", amount: 1_700_000, orderId: "oL", date: D(10), createdAt: ts(2026, 12, 10) }),
      chiT("c-chi-t", 200_000, 11),
      reT("c-re-t", 200_000, 12),
    ];
    // Tiền trùng trả trước không đếm đôi: két ròng 1,7tr, lãi đúng 1tr.
    expectFull([order], [ticket], cash, 1_000_000, 1_700_000);
  });
});

describe("lai-ty-le-1712 vòng 2 — giỏ hỗn hợp / nhiều phiếu / giảm giá / legacy thiếu chi", () => {
  const D = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;
  const expectTotals = (
    orders: Order[], tickets: RepairTicket[], cash: CashEntry[], profit: number, netCash: number,
  ) => {
    const journal = buildJournalEntries(orders, tickets, cash);
    expect(journal.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(profit);
    expect(journal.reduce((s, e) => s + e.thu - e.chi, 0)).toBe(netCash);
    expect(computeDebtSummary(orders, tickets, cash).totalDebt).toBe(0);
    const dash = computeDashboardSummary([], orders, tickets, cash, DEC);
    expect(dash.grossProfit).toBe(profit);
    expect(dash.cashCollectedNet).toBe(netCash);
    expect(dash.debtTotal).toBe(0);
    for (const mode of ["collect", "order"] as const) {
      const cb = computeCashbookSummary(orders, tickets, cash, DEC, mode);
      expect(cb.profitGross).toBe(profit);
      expect(cb.allTimeBalance).toBe(netCash);
    }
  };
  const ticket17 = (o: Partial<RepairTicket> = {}) =>
    mkTicket({
      id: "tM", price: 1_700_000, costTotal: 700_000,
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_700_000, productId: null, src: "ngoai" }],
      linkedOrderId: "oM", date: D(10), createdAt: ts(2026, 12, 10), returnDate: D(10), ...o,
    } as Partial<RepairTicket>);

  it("giỏ hỗn hợp máy 10tr + phiếu trả trước: hoàn phiếu → thu lại phiếu, lãi máy+phiếu khớp", () => {
    const order = mkOrder({
      id: "oM", total: 11_200_000, status: "paid", linkedTicketId: "tM", date: D(10), createdAt: ts(2026, 12, 10),
      items: [
        { productId: "pm", sku: "M", name: "Máy", kind: "dien_thoai", price: 10_000_000, cost: 9_000_000, qty: 1, imei: "", color: "" },
        { productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_200_000, cost: 494_118, qty: 1, imei: "", color: "", ticketId: "tM", paidTicketPrice: 1_200_000 },
      ],
      paymentEvents: [{ paymentId: "peM", orderId: "oM", amount: 11_200_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c-pre", amount: 500_000, ticketId: "tM", ticketPaymentId: "tp-pre", date: D(9), createdAt: ts(2026, 12, 9) }),
      mkCash({ id: "c-cart", amount: 11_200_000, orderId: "oM", date: D(10), createdAt: ts(2026, 12, 10) }),
      mkCash({ id: "c-chi", kind: "chi", amount: 200_000, ticketId: "tM", date: D(11), createdAt: ts(2026, 12, 11) }),
    ];
    const jMid = buildJournalEntries([order], [ticket17()], cash);
    expect(jMid.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(1_882_352);
    expect(computeDebtSummary([order], [ticket17()], cash).totalDebt).toBe(200_000);
    const cashFull = [...cash, mkCash({ id: "c-re", amount: 200_000, ticketId: "tM", ticketPaymentId: "tp-re", date: D(12), createdAt: ts(2026, 12, 12) })];
    expectTotals([order], [ticket17()], cashFull, 2_000_000, 11_700_000);
    expect(computeDashboardSummary([], [order], [ticket17()], cashFull, DEC).realizedRevenue).toBe(11_700_000);
  });

  it("giỏ nhiều phiếu: hoàn phiếu 2 gắn phiếu → thu lại qua đơn, tổng lãi 2 phiếu khớp", () => {
    const t1 = ticket17({ id: "t1", price: 1_500_000, parts: [{ id: "p1", name: "LK", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }] } as Partial<RepairTicket>);
    const t2 = ticket17({ id: "t2", price: 1_000_000, costTotal: 400_000, parts: [{ id: "p2", name: "LK", cost: 400_000, sale: 1_000_000, productId: null, src: "ngoai" }] } as Partial<RepairTicket>);
    const order = mkOrder({
      id: "oM", total: 2_000_000, status: "paid", linkedTicketId: "t1", date: D(10), createdAt: ts(2026, 12, 10),
      items: [
        { productId: null, sku: "SC1", name: "SC1", kind: "dich_vu", price: 1_000_000, cost: 466_667, qty: 1, imei: "", color: "", ticketId: "t1", paidTicketPrice: 1_000_000 },
        { productId: null, sku: "SC2", name: "SC2", kind: "dich_vu", price: 1_000_000, cost: 400_000, qty: 1, imei: "", color: "", ticketId: "t2", paidTicketPrice: 1_000_000 },
      ],
      paymentEvents: [
        { paymentId: "peM", orderId: "oM", amount: 2_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) },
        { paymentId: "peRe", orderId: "oM", amount: 200_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 12) },
      ],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c-pre1", amount: 500_000, ticketId: "t1", ticketPaymentId: "tp1", date: D(9), createdAt: ts(2026, 12, 9) }),
      mkCash({ id: "c-cart", amount: 2_000_000, orderId: "oM", date: D(10), createdAt: ts(2026, 12, 10) }),
      mkCash({ id: "c-chi2", kind: "chi", amount: 200_000, ticketId: "t2", date: D(11), createdAt: ts(2026, 12, 11) }),
      mkCash({ id: "c-re-o", amount: 200_000, orderId: "oM", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    expectTotals([order], [t1, t2], cash, 1_400_000, 2_500_000);
  });

  it("giỏ giảm giá dòng phiếu: hoàn → thu lại đủ, lãi = lãi phiếu − giảm giá", () => {
    const order = mkOrder({
      id: "oM", total: 1_000_000, status: "paid", linkedTicketId: "tM", date: D(10), createdAt: ts(2026, 12, 10),
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_200_000, cost: 494_118, qty: 1, imei: "", color: "", ticketId: "tM", paidTicketPrice: 1_200_000 }],
      paymentEvents: [{ paymentId: "peM", orderId: "oM", amount: 1_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c-pre", amount: 500_000, ticketId: "tM", ticketPaymentId: "tp-pre", date: D(9), createdAt: ts(2026, 12, 9) }),
      mkCash({ id: "c-cart", amount: 1_000_000, orderId: "oM", date: D(10), createdAt: ts(2026, 12, 10) }),
      mkCash({ id: "c-chi", kind: "chi", amount: 200_000, ticketId: "tM", date: D(11), createdAt: ts(2026, 12, 11) }),
      mkCash({ id: "c-re", amount: 200_000, ticketId: "tM", ticketPaymentId: "tp-re", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    expectTotals([order], [ticket17()], cash, 800_000, 1_500_000);
  });

  it("legacy refundAmount thiếu dòng chi: phiếu link + phiếu không link + đơn, thu lại đủ khớp", () => {
    // Phiếu link đơn thu đủ, refundAmount 500k không chi → thu lại phiếu.
    const tLink = ticket17({
      id: "tL2", price: 1_500_000, linkedOrderId: "oL2", refundAmount: 500_000, refundDate: D(11),
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }],
    } as Partial<RepairTicket>);
    const oLink = mkOrder({
      id: "oL2", total: 1_500_000, status: "paid", linkedTicketId: "tL2", date: D(10), createdAt: ts(2026, 12, 10),
      items: [{ productId: null, sku: "SC", name: "SC", kind: "dich_vu", price: 1_500_000, cost: 700_000, qty: 1, imei: "", color: "", ticketId: "tL2", paidTicketPrice: 1_500_000 }],
      paymentEvents: [{ paymentId: "peL2", orderId: "oL2", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
    } as Partial<Order>);
    const cashLink = [
      mkCash({ id: "c-thu-o", amount: 1_500_000, orderId: "oL2", date: D(10), createdAt: ts(2026, 12, 10) }),
      mkCash({ id: "c-re-t", amount: 500_000, ticketId: "tL2", ticketPaymentId: "tp-re", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    expectTotals([oLink], [tLink], cashLink, 800_000, 1_500_000);

    // Phiếu không link legacy đã trả đủ (không dòng thu gốc),
    // refundAmount 500k thiếu chi → thu lại phiếu 500k.
    const tSolo = ticket17({
      id: "tS", price: 1_500_000, linkedOrderId: null, refundAmount: 500_000, refundDate: D(11),
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }],
    } as Partial<RepairTicket>);
    const cashSolo = [
      mkCash({ id: "c-re-s", amount: 500_000, ticketId: "tS", ticketPaymentId: "tp-res", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    expectTotals([], [tSolo], cashSolo, 800_000, 1_500_000);

    // Đơn legacy paid refundAmount 500k thiếu chi/thu gốc → thu lại đơn.
    const oSolo = mkOrder({
      id: "oS", total: 1_500_000, status: "paid", date: D(10), createdAt: ts(2026, 12, 10),
      items: [{ productId: "pm", sku: "M", name: "Máy", kind: "dien_thoai", price: 1_500_000, cost: 700_000, qty: 1, imei: "", color: "" }],
      refundAmount: 500_000, refundDate: D(11),
    } as Partial<Order>);
    const cashOrder = [
      mkCash({ id: "c-re-os", amount: 500_000, orderId: "oS", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    expectTotals([oSolo], [], cashOrder, 800_000, 1_500_000);
  });
});

// ---------------------------------------------------------------------------
// VÒNG 3 (17/12, checker vòng 2 NO-GO): tầng HIỂN THỊ thẻ đơn theo vị thế
// thành phần phiếu↔đơn. Hoàn orderId/cả hai → thu lại qua phiếu/giỏ mới
// (4/9 ô) trước đây thẻ đơn còn "Đã thu 1.000.000 · Còn nợ 500.000 ·
// 33,3% · Chưa thu đủ" + nút Thu thêm thu trùng, dù tổng nợ thành phần = 0.
// Chuẩn: buildOrderDisplayPaymentStates (thẻ/status/%/chip/tổng nhóm/modal/
// hóa đơn đọc từ đây), hub Giao dịch, OperatingFlow đều theo thành phần;
// gross/refundable riêng đơn (computeOrderPaymentState) GIỮ NGUYÊN luật
// PaymentEvent cho server hoàn tiền/checkout.
// ---------------------------------------------------------------------------
describe("lai-ty-le-1712 vòng 3 — thẻ đơn theo vị thế thành phần phiếu↔đơn", () => {
  const D = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;
  const ticket = (o: Partial<RepairTicket> = {}) =>
    mkTicket({
      id: "tL", price: 1_500_000, costTotal: 700_000,
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_500_000, productId: null, src: "ngoai" }],
      linkedOrderId: "oL", date: D(10), createdAt: ts(2026, 12, 10), returnDate: D(10), ...o,
    } as Partial<RepairTicket>);
  const order = (o: Partial<Order> = {}) =>
    mkOrder({
      id: "oL", ref: "DHL", total: 1_500_000, status: "paid", linkedTicketId: "tL",
      date: D(10), createdAt: ts(2026, 12, 10),
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_500_000, cost: 700_000, qty: 1, imei: "", color: "", ticketId: "tL", paidTicketPrice: 1_500_000 }],
      paymentEvents: [{ paymentId: "peL", orderId: "oL", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
      ...o,
    } as Partial<Order>);
  const thuO = mkCash({ id: "c-thu-o", amount: 1_500_000, orderId: "oL", date: D(10), createdAt: ts(2026, 12, 10) });

  // Ma trận 3 hoàn (ticketId/orderId/cả hai) × 3 thu lại (phiếu/đơn/giỏ mới),
  // thu lại ĐỦ: mọi thẻ đơn nợ 0, đã thu đủ tổng thẻ, 100%/0%, status paid
  // (không chip Còn nợ, không nút Thu thêm), Σ nợ thẻ = tổng nợ = 0,
  // lãi lũy kế thẻ đại diện = 800.000đ, hub + OperatingFlow khớp.
  for (const attach of ["ticket", "order", "both"] as const) {
    for (const re of ["ticket", "order", "cart"] as const) {
      it(`ma trận thẻ đơn: hoàn ${attach} → thu lại ${re} đủ`, () => {
        const oExtra = (attach === "ticket"
          ? {}
          : {
              refundAmount: 500_000,
              refundEvents: [{ refundId: "rf1", orderId: "oL", amount: 500_000, timestamp: ts(2026, 12, 11), kind: "cash" }],
            }) as Partial<Order>;
        const t = ticket(attach === "both" ? ({ refundAmount: 500_000 } as Partial<RepairTicket>) : {});
        const chi = mkCash({
          id: "c-chi", kind: "chi", amount: 500_000, date: D(11), createdAt: ts(2026, 12, 11),
          ...(attach !== "order" ? { ticketId: "tL" } : {}),
          ...(attach !== "ticket" ? { orderId: "oL", idemKey: "re:rf1" } : {}),
        } as Partial<CashEntry>);
        let orders = [order(oExtra)];
        const cash = [thuO, chi];
        if (re === "ticket") {
          cash.push(mkCash({ id: "c-re", amount: 500_000, ticketId: "tL", ticketPaymentId: "tp-re", date: D(12), createdAt: ts(2026, 12, 12) }));
        } else if (re === "order") {
          orders = [order({
            ...oExtra,
            paymentEvents: [
              { paymentId: "peL", orderId: "oL", amount: 1_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) },
              { paymentId: "peRe", orderId: "oL", amount: 500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 12) },
            ],
          } as Partial<Order>)];
          cash.push(mkCash({ id: "c-re", amount: 500_000, orderId: "oL", date: D(12), createdAt: ts(2026, 12, 12) }));
        } else {
          orders.push(order({
            id: "oL2", ref: "DHL2", total: 500_000, date: D(12), createdAt: ts(2026, 12, 12),
            items: [{ productId: null, sku: "SC", name: "SC", kind: "dich_vu", price: 500_000, cost: 233_333, qty: 1, imei: "", color: "", ticketId: "tL", paidTicketPrice: 500_000 }],
            paymentEvents: [{ paymentId: "pe2", orderId: "oL2", amount: 500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 12) }],
          } as Partial<Order>));
          cash.push(mkCash({ id: "c-re", amount: 500_000, orderId: "oL2", date: D(12), createdAt: ts(2026, 12, 12) }));
        }

        const display = buildOrderDisplayPaymentStates(orders, [t], cash);
        let cardDebtSum = 0;
        for (const o of orders) {
          const d = display.get(o.id)!;
          cardDebtSum += d.balanceDue;
          expect(d.balanceDue, `thẻ ${o.id} còn nợ`).toBe(0);
          expect(d.paidTotal, `thẻ ${o.id} đã thu`).toBe(d.totalDue);
          expect(d.paidPercent).toBe(100);
          expect(d.debtPercent).toBe(0);
          expect(d.status).toBe("paid");
          expect(d.paymentStatus).toBe("paid");
          // summarize/orderDisplayStatus có ngữ cảnh thành phần cùng số:
          expect(summarizeOrderPayment(o, cash, { orders, tickets: [t] }).balanceDue).toBe(0);
          expect(summarizeOrderPayment(o, cash, { orders, tickets: [t] }).paidTotal).toBe(d.totalDue);
          expect(orderDisplayStatus(o, cash, { orders, tickets: [t] })).toBe("paid");
        }
        expect(cardDebtSum).toBe(computeDebtSummary(orders, [t], cash).totalDebt);
        expect(cardDebtSum).toBe(0);

        // Lãi lũy kế trên thẻ đại diện = lãi thành phần 800.000đ.
        const journal = buildJournalEntries(orders, [t], cash);
        const rep = display.get("oL")!;
        const tl = paymentProfitTimeline("oL", journal, {
          sourceIds: rep.profitSourceIds,
          expectedProfitTotal: rep.expectedProfitTotal,
        });
        expect(tl.cumulativeProfit).toBe(800_000);
        expect(tl.expectedProfitTotal).toBe(800_000);

        // Hub Giao dịch: nợ 0 + status không partial + đã thu đủ.
        const hub = summarizeTransactionsHub(orders, [t], cash, DEC);
        expect(hub.debt).toBe(0);
        for (const r of hub.rows) {
          expect(r.debt, `hub ${r.key}`).toBe(0);
          expect(r.status, `hub ${r.key}`).toBe("paid");
          expect(r.paid).toBe(r.total);
        }

        // OperatingFlow: dòng đơn nợ 0/paid, lãi thực hiện Σ đơn+phiếu =
        // 800.000đ (đại diện mang lãi thành phần, không đếm đôi), totals khớp.
        const op = computeOperatingFlowSummary([], orders, [t], cash, DEC);
        expect(op.totals.debtTotal).toBe(0);
        for (const r of op.orders) {
          expect(r.balanceDue, `opflow ${r.id}`).toBe(0);
          expect(r.status).toBe("paid");
          expect(r.paidTotal).toBe(r.totalDue);
          expect(r.paidPercent).toBe(100);
          expect(r.debtPercent).toBe(0);
        }
        expect(op.orders.find((r) => r.id === "oL")!.realizedProfit).toBe(800_000);
        expect(
          op.orders.reduce((s, r) => s + r.realizedProfit, 0) +
            op.tickets.reduce((s, r) => s + r.realizedProfit, 0),
        ).toBe(800_000);
      });
    }
  }

  it("giữa chừng hoàn chưa thu lại: thẻ đơn nợ 500.000đ mọi đường gắn hoàn", () => {
    for (const attach of ["ticket", "order", "both"] as const) {
      const oExtra = (attach === "ticket"
        ? {}
        : {
            refundAmount: 500_000,
            refundEvents: [{ refundId: "rf1", orderId: "oL", amount: 500_000, timestamp: ts(2026, 12, 11), kind: "cash" }],
          }) as Partial<Order>;
      const t = ticket(attach === "both" ? ({ refundAmount: 500_000 } as Partial<RepairTicket>) : {});
      const chi = mkCash({
        id: "c-chi", kind: "chi", amount: 500_000, date: D(11), createdAt: ts(2026, 12, 11),
        ...(attach !== "order" ? { ticketId: "tL" } : {}),
        ...(attach !== "ticket" ? { orderId: "oL", idemKey: "re:rf1" } : {}),
      } as Partial<CashEntry>);
      const orders = [order(oExtra)];
      const cash = [thuO, chi];
      const d = buildOrderDisplayPaymentStates(orders, [t], cash).get("oL")!;
      expect(d.balanceDue, attach).toBe(500_000);
      expect(d.paidTotal, attach).toBe(1_000_000);
      expect(d.debtPercent, attach).toBe(33.3);
      expect(d.status, attach).toBe("partial");
      expect(d.refundAmount, attach).toBe(500_000);
      const tl = paymentProfitTimeline("oL", buildJournalEntries(orders, [t], cash), {
        sourceIds: d.profitSourceIds,
        expectedProfitTotal: d.expectedProfitTotal,
      });
      expect(tl.cumulativeProfit, attach).toBe(533_333);
      expect(expectedProfitWhenPaidInFull(tl, d.balanceDue), attach).toBe(800_000);
      const hub = summarizeTransactionsHub(orders, [t], cash, DEC);
      expect(hub.debt, attach).toBe(500_000);
      expect(hub.rows[0].status, attach).toBe("partial");
      const op = computeOperatingFlowSummary([], orders, [t], cash, DEC);
      expect(op.orders[0].balanceDue, attach).toBe(500_000);
      expect(op.orders[0].realizedProfit, attach).toBe(533_333);
      expect(op.totals.debtTotal, attach).toBe(500_000);
    }
  });

  it("thu lại một phần 200.000đ qua phiếu sau hoàn orderId: thẻ nợ 300.000đ", () => {
    const o = order({
      refundAmount: 500_000,
      refundEvents: [{ refundId: "rf1", orderId: "oL", amount: 500_000, timestamp: ts(2026, 12, 11), kind: "cash" }],
    } as Partial<Order>);
    const cash = [
      thuO,
      mkCash({ id: "c-chi", kind: "chi", amount: 500_000, orderId: "oL", idemKey: "re:rf1", date: D(11), createdAt: ts(2026, 12, 11) } as Partial<CashEntry>),
      mkCash({ id: "c-re", amount: 200_000, ticketId: "tL", ticketPaymentId: "tp-re", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    const d = buildOrderDisplayPaymentStates([o], [ticket()], cash).get("oL")!;
    expect(d.balanceDue).toBe(300_000);
    expect(d.paidTotal).toBe(1_200_000);
    expect(d.status).toBe("partial");
    expect(computeDebtSummary([o], [ticket()], cash).totalDebt).toBe(300_000);
  });

  it("gross/refundable riêng đơn giữ nguyên luật PaymentEvent (server hoàn tiền)", () => {
    // Ô lỗi gốc: hoàn orderId → thu lại qua phiếu. Tầng hiển thị nợ 0
    // nhưng tiền riêng đơn không đổi: gross 1,5tr, giữ ròng 1,0tr,
    // refundable 1,0tr — không cộng tiền phiếu vào gross đơn.
    const o = order({
      refundAmount: 500_000,
      refundEvents: [{ refundId: "rf1", orderId: "oL", amount: 500_000, timestamp: ts(2026, 12, 11), kind: "cash" }],
    } as Partial<Order>);
    const cash = [
      thuO,
      mkCash({ id: "c-chi", kind: "chi", amount: 500_000, orderId: "oL", idemKey: "re:rf1", date: D(11), createdAt: ts(2026, 12, 11) } as Partial<CashEntry>),
      mkCash({ id: "c-re", amount: 500_000, ticketId: "tL", ticketPaymentId: "tp-re", date: D(12), createdAt: ts(2026, 12, 12) }),
    ];
    const own = computeOrderPaymentState(o, cash);
    expect(own.grossPaidAmount).toBe(1_500_000);
    expect(own.refundedAmount).toBe(500_000);
    expect(own.netCashHeld).toBe(1_000_000);
    expect(orderRefundableAmount(o, cash)).toBe(1_000_000);
    expect(buildOrderDisplayPaymentStates([o], [ticket()], cash).get("oL")!.balanceDue).toBe(0);
  });

  it("trả trước qua giỏ chưa thu phần còn lại: thẻ đơn giữ nguyên nợ giỏ", () => {
    // Phiếu 1,7tr trả trước 500k, giỏ 1,2tr chưa thu: thẻ giỏ đã thu 0,
    // còn nợ 1,2tr (tiền trả trước nằm ở phiếu, không lấp thẻ giỏ).
    const t = ticket({
      price: 1_700_000,
      parts: [{ id: "pp", name: "LK", cost: 700_000, sale: 1_700_000, productId: null, src: "ngoai" }],
    });
    const o = order({
      total: 1_200_000, status: "partial",
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_200_000, cost: 494_118, qty: 1, imei: "", color: "", ticketId: "tL", paidTicketPrice: 1_200_000 }],
      paymentEvents: [],
    } as Partial<Order>);
    const cash = [mkCash({ id: "c-pre", amount: 500_000, ticketId: "tL", ticketPaymentId: "tp-pre", date: D(9), createdAt: ts(2026, 12, 9) })];
    const d = buildOrderDisplayPaymentStates([o], [t], cash).get("oL")!;
    expect(d.paidTotal).toBe(0);
    expect(d.balanceDue).toBe(1_200_000);
    expect(d.status).toBe("partial");
    expect(computeDebtSummary([o], [t], cash).totalDebt).toBe(1_200_000);
  });

  it("hoàn vượt tiền giữ (hoàn ticketId 2tr trên phiếu 1,5tr): nợ kẹp basis 1,5tr mọi màn", () => {
    const cash = [
      thuO,
      mkCash({ id: "c-chi", kind: "chi", amount: 2_000_000, ticketId: "tL", date: D(11), createdAt: ts(2026, 12, 11) }),
    ];
    // Nợ không vượt tổng phải thu của thành phần (phần hoàn vượt là tiền
    // tiệm chi thừa, không phải nợ khách thêm): tổng nợ/Việc cần làm/thẻ
    // đơn/hub/OperatingFlow cùng 1.500.000đ, lãi về 0, két journal −500k
    // là tiền mặt thật đã chi (giữ nguyên), Dashboard tiền giữ kẹp 0.
    expect(computeDebtSummary([order()], [ticket()], cash).totalDebt).toBe(1_500_000);
    expect(buildDebtTaskRows([order()], [ticket()], cash).reduce((s, r) => s + r.amount, 0)).toBe(1_500_000);
    const d = buildOrderDisplayPaymentStates([order()], [ticket()], cash).get("oL")!;
    expect(d.balanceDue).toBe(1_500_000);
    expect(d.paidTotal).toBe(0);
    expect(d.status).toBe("partial");
    const hub = summarizeTransactionsHub([order()], [ticket()], cash, DEC);
    expect(hub.debt).toBe(1_500_000);
    const op = computeOperatingFlowSummary([], [order()], [ticket()], cash, DEC);
    expect(op.orders[0].balanceDue).toBe(1_500_000);
    expect(op.totals.debtTotal).toBe(1_500_000);
    const journal = buildJournalEntries([order()], [ticket()], cash);
    expect(journal.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(0);
    expect(journal.reduce((s, e) => s + e.thu - e.chi, 0)).toBe(-500_000);
    expect(computeDashboardSummary([], [order()], [ticket()], cash, DEC).cashCollectedNet).toBe(0);
    expect(summarizeTicketPayment(ticket(), [order()], cash).balanceDue).toBe(1_500_000);
  });
});
