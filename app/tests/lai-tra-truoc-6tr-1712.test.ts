// Vụ anh thắc mắc 17/12: đơn 6.000.000đ, vốn 4.500.000đ, lãi tổng
// 1.500.000đ, khách trả trước 3.500.000đ → còn nợ phải 2.500.000đ.
// Luật phân bổ lãi anh chốt 10/12 GIỮ NGUYÊN: lần thu thật đầu ôm trọn
// vốn (lãi tạm 3,5−4,5 = −1,0tr), thu nốt lãi lần đó +2,5tr, lũy kế
// 1,5tr. Lỗi là cách HIỆN: thẻ Đơn hàng chỉ hiện −1tr đỏ, không hiện
// lãi tổng dự kiến khi thu đủ nên đọc thành "lỗ 1tr"; phiếu hiện
// "Lời: 1,5tr" (dự kiến) cùng chữ "Lời" với lãi lũy kế −1tr ở Đơn
// hàng; dòng giải thích Sổ quỹ chỉ có trên điện thoại, Windows không.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildJournalEntries,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  computeOrderPaymentState,
  expectedProfitWhenPaidInFull,
  paymentProfitTimeline,
  summarizeTicketPayment,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const DEC = { year: 2026, month: 12 };
const NOV = { year: 2026, month: 11 };

const mkOrder = (o: Partial<Order> = {}): Order =>
  ({
    id: "o6", ref: "DH6", date: "2026-12-17", createdAt: ts(2026, 12, 17),
    customerName: "Khách", customerPhone: "",
    items: [{ productId: "p1", sku: "M1", name: "Máy", kind: "dien_thoai", price: 6_000_000, cost: 4_500_000, qty: 1, imei: "", color: "" }],
    total: 6_000_000, method: "tien_mat", note: "", warrantyMonths: 0,
    touchWarranty: false, linkedTicketId: null, status: "partial", rev: 1, ...o,
  }) as Order;
const mkCash = (o: Partial<CashEntry> = {}): CashEntry =>
  ({
    id: "c", kind: "thu", amount: 0, method: "tien_mat", note: "",
    date: "2026-12-17", createdAt: ts(2026, 12, 17), ...o,
  }) as CashEntry;
const mkTicket = (o: Partial<RepairTicket> = {}): RepairTicket =>
  ({
    id: "t6", status: "da_tra", model: "iPhone", imei: "", color: "",
    price: 6_000_000,
    parts: [{ id: "pp", name: "LK", cost: 4_500_000, sale: 6_000_000, productId: null, src: "ngoai" }],
    laborFee: 0, costTotal: 4_500_000, date: "2026-12-10",
    createdAt: ts(2026, 12, 10), customerName: "Khách", customerPhone: "",
    intake: "", note: "", partsNote: "", unlockPassword: "", conditionTags: [],
    accessories: [], warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
    returnDate: "2026-12-17", paidAt: null, method: "tien_mat", rev: 1, ...o,
  }) as RepairTicket;

const orderPrepaid = mkOrder({
  paymentEvents: [{ paymentId: "pe1", orderId: "o6", amount: 3_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
} as Partial<Order>);
const cashPrepaid = [mkCash({ id: "c1", amount: 3_500_000, orderId: "o6", orderPaymentId: "pe1" })];

describe("vụ 6tr/vốn 4,5tr/trả trước 3,5tr — số đúng luật, hiện không gây hiểu sai", () => {
  it("Đơn hàng: Đã thu 3,5tr, Còn nợ 2,5tr (không phải 3,5tr)", () => {
    const s = computeOrderPaymentState(orderPrepaid, cashPrepaid);
    expect(s.cardPaidAmount).toBe(3_500_000);
    expect(s.debtAmount).toBe(2_500_000);
    expect(computeDebtSummary([orderPrepaid], [], cashPrepaid).totalDebt).toBe(2_500_000);
  });

  it("lãi lần thu này −1tr, lũy kế −1tr, NHƯNG lãi dự kiến khi thu đủ = 1,5tr", () => {
    const journal = buildJournalEntries([orderPrepaid], [], cashPrepaid);
    const tl = paymentProfitTimeline("o6", journal);
    expect(tl.latestProfitThisPayment).toBe(-1_000_000);
    expect(tl.cumulativeProfit).toBe(-1_000_000);
    expect(expectedProfitWhenPaidInFull(tl, 2_500_000)).toBe(1_500_000);
  });

  it("thu nốt 2,5tr: lãi lần đó +2,5tr, lũy kế 1,5tr, không còn dòng dự kiến", () => {
    const orderFull = mkOrder({
      status: "paid",
      paymentEvents: [
        { paymentId: "pe1", orderId: "o6", amount: 3_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) },
        { paymentId: "pe2", orderId: "o6", amount: 2_500_000, paymentMethod: "tien_mat", timestamp: ts(2027, 1, 5) },
      ],
    } as Partial<Order>);
    const cashFull = [
      ...cashPrepaid,
      mkCash({ id: "c2", amount: 2_500_000, orderId: "o6", orderPaymentId: "pe2", date: "2027-01-05", createdAt: ts(2027, 1, 5) }),
    ];
    const tl = paymentProfitTimeline("o6", buildJournalEntries([orderFull], [], cashFull));
    expect(tl.latestProfitThisPayment).toBe(2_500_000);
    expect(tl.cumulativeProfit).toBe(1_500_000);
    expect(expectedProfitWhenPaidInFull(tl, 0)).toBeNull();
    // Dashboard tháng gốc T12 chốt đủ 1,5tr dù thu nốt tháng 1.
    const dash = computeDashboardSummary([], [orderFull], [], cashFull, DEC);
    expect(dash.netProfit).toBe(1_500_000);
    expect(dash.debtTotal).toBe(0);
    // Sổ quỹ Thu thật: T12 lãi −1tr, Theo đơn gốc T12 lãi 1,5tr.
    expect(computeCashbookSummary([orderFull], [], cashFull, DEC, "collect").profitNet).toBe(-1_000_000);
    expect(computeCashbookSummary([orderFull], [], cashFull, DEC, "order").profitNet).toBe(1_500_000);
  });

  it("Dashboard/Sổ quỹ lúc trả trước: lãi kỳ −1tr khớp nhau, nợ 2,5tr mọi màn", () => {
    const dash = computeDashboardSummary([], [orderPrepaid], [], cashPrepaid, DEC);
    expect(dash.cashCollectedNet).toBe(3_500_000);
    expect(dash.netProfit).toBe(-1_000_000);
    expect(dash.debtTotal).toBe(2_500_000);
    for (const mode of ["collect", "order"] as const) {
      const cb = computeCashbookSummary([orderPrepaid], [], cashPrepaid, DEC, mode);
      expect(cb.thu).toBe(3_500_000);
      expect(cb.profitNet).toBe(-1_000_000);
      expect(cb.debtTotal).toBe(2_500_000);
    }
    expect(computeDashboardSummary([], [orderPrepaid], [], cashPrepaid, NOV).netProfit).toBe(0);
  });

  it("phiếu trả trước chưa trả máy: chưa kết chuyển lãi, không hiện dự kiến ở dòng lãi", () => {
    const ticket = mkTicket({ status: "dang_sua", returnDate: null, paymentModel: "debt" } as Partial<RepairTicket>);
    const cash = [mkCash({ id: "ct1", amount: 3_500_000, ticketId: "t6", ticketPaymentId: "tp1" })];
    const sum = summarizeTicketPayment(ticket, [], cash);
    expect(sum.paidTotal).toBe(3_500_000);
    expect(sum.balanceDue).toBe(2_500_000);
    const tl = paymentProfitTimeline("t6", buildJournalEntries([], [ticket], cash));
    expect(tl.hasRealizedProfit).toBe(false);
    expect(expectedProfitWhenPaidInFull(tl, sum.balanceDue)).toBeNull();
    expect(computeDebtSummary([], [ticket], cash).totalDebt).toBe(0); // chưa trả máy chưa phải nợ
  });

  it("phiếu đã trả máy thu 3,5tr: nợ 2,5tr, lãi dự kiến khi thu đủ 1,5tr", () => {
    const ticket = mkTicket({ paymentModel: "debt" } as Partial<RepairTicket>);
    const cash = [mkCash({ id: "ct1", amount: 3_500_000, ticketId: "t6", ticketPaymentId: "tp1" })];
    const sum = summarizeTicketPayment(ticket, [], cash);
    expect(sum.balanceDue).toBe(2_500_000);
    const tl = paymentProfitTimeline("t6", buildJournalEntries([], [ticket], cash));
    expect(tl.cumulativeProfit).toBe(-1_000_000);
    expect(expectedProfitWhenPaidInFull(tl, sum.balanceDue)).toBe(1_500_000);
  });

  it("hoàn 1tr sau trả trước: đã thu ròng 2,5tr, nợ 3,5tr, dự kiến khi thu đủ vẫn 1,5tr", () => {
    const order = mkOrder({
      refundAmount: 1_000_000,
      refundEvents: [{ refundId: "rf1", orderId: "o6", amount: 1_000_000, timestamp: ts(2026, 12, 18), kind: "cash" }],
      paymentEvents: [{ paymentId: "pe1", orderId: "o6", amount: 3_500_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 17) }],
    } as Partial<Order>);
    const cash = [
      ...cashPrepaid,
      mkCash({ id: "cr", kind: "chi", amount: 1_000_000, orderId: "o6", date: "2026-12-18", createdAt: ts(2026, 12, 18) }),
    ];
    const s = computeOrderPaymentState(order, cash);
    expect(s.cardPaidAmount).toBe(2_500_000);
    expect(s.debtAmount).toBe(3_500_000);
    const tl = paymentProfitTimeline("o6", buildJournalEntries([order], [], cash));
    expect(tl.cumulativeProfit).toBe(-2_000_000);
    expect(expectedProfitWhenPaidInFull(tl, s.debtAmount)).toBe(1_500_000);
  });

  it("legacy paid không dòng thu: lãi 1,5tr, không dòng dự kiến", () => {
    const order = mkOrder({ status: "paid" });
    const tl = paymentProfitTimeline("o6", buildJournalEntries([order], [], []));
    expect(tl.cumulativeProfit).toBe(1_500_000);
    expect(expectedProfitWhenPaidInFull(tl, 0)).toBeNull();
  });

  it("nhãn UI: thẻ Đơn hiện lãi dự kiến khi thu đủ; phiếu ghi 'Lời dự kiến'; Sổ quỹ giải thích cả Windows", () => {
    const orders = readFileSync("app/(tabs)/orders.tsx", "utf8");
    expect(orders).toContain("Lời dự kiến khi thu đủ");
    expect(orders).toContain("expectedProfitWhenPaidInFull");
    const repairs = readFileSync("app/(tabs)/repairs.tsx", "utf8");
    expect(repairs).not.toContain("· Lời: {formatVnd(expectedProfit)}");
    expect(repairs.match(/Lời dự kiến: \{formatVnd\(expectedProfit\)\}/g)?.length).toBe(2);
    const cashbook = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    expect(cashbook).not.toContain("isPhone && showCost ? (\n                <Text style={{ color: DEMO.muted");
    expect(cashbook).toContain("Lời mỗi dòng = lãi của lần thu đó");
  });
});
