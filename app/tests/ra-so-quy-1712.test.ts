// Rà Sổ quỹ 17/12 vòng 2: trả trước phiếu qua giỏ vào Dashboard đúng tháng
// gốc; phiếu hoàn một phần Đã thu giữ ròng + còn nợ trừ hoàn mọi màn;
// nhãn/phạm vi Đơn hàng/Sổ quỹ/biểu đồ/Đối soát đúng số thật.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildJournalEntries,
  buildTicketOnlyOrderRows,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  summarizeTicketPayment,
  summarizeTransactionsHub,
  type CashEntry,
  type Order,
  type PeriodFilter,
  type RepairTicket,
} from "../shared/money-engine";

const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const OCT: PeriodFilter = { year: 2026, month: 10 };
const NOV: PeriodFilter = { year: 2026, month: 11 };
const DEC: PeriodFilter = { year: 2026, month: 12 };

function mkTicket(o: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t", status: "da_tra", model: "iPhone 12", imei: "", color: "",
    price: 0, parts: [], laborFee: 0, costTotal: 0, date: "2026-11-20",
    createdAt: ts(2026, 11, 20), customerName: "Khách", customerPhone: "",
    intake: "", note: "", partsNote: "", unlockPassword: "", conditionTags: [],
    accessories: [], warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
    returnDate: "2026-12-10", paidAt: null, method: "tien_mat", rev: 1, ...o,
  } as RepairTicket;
}
function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: "o", ref: "DH", date: "2026-12-10", createdAt: ts(2026, 12, 10),
    customerName: "Khách lẻ", customerPhone: "", items: [], total: 0,
    method: "tien_mat", note: "", warrantyMonths: 0, touchWarranty: false,
    linkedTicketId: null, status: "paid", rev: 1, ...o,
  } as Order;
}
function mkCash(o: Partial<CashEntry> = {}): CashEntry {
  return {
    id: "c", kind: "thu", amount: 0, method: "tien_mat", note: "",
    date: "2026-12-10", createdAt: ts(2026, 12, 10), ...o,
  } as CashEntry;
}
const part = (cost: number, sale: number) => [
  { id: "p", name: "LK", cost, sale, productId: null, src: "ngoai" },
] as RepairTicket["parts"];

// C: phiếu 1,7tr vốn 0,7tr, trả trước 0,5tr T11, trả máy qua giỏ T12 đơn
// chỉ mang phần còn lại 1,2tr (đúng checkout server: linePrice=balanceDue).
function fixtureC(orderPaid: number) {
  const ticket = mkTicket({
    id: "t-c", price: 1_700_000, costTotal: 700_000, parts: part(700_000, 1_700_000),
    linkedOrderId: "o-c",
  } as Partial<RepairTicket>);
  const order = mkOrder({
    id: "o-c", total: 1_200_000, linkedTicketId: "t-c",
    status: orderPaid >= 1_200_000 ? "paid" : "partial",
    items: [{ productId: null, sku: "SC", name: "Sửa chữa: iPhone 12", kind: "dich_vu", price: 1_200_000, cost: 494_118, qty: 1, imei: "", color: "", ticketId: "t-c", paidTicketPrice: 1_200_000 }],
    paymentEvents: orderPaid > 0
      ? [{ paymentId: "pe-c", orderId: "o-c", amount: orderPaid, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }]
      : [],
  } as Partial<Order>);
  const cash = [
    mkCash({ id: "c-pre", amount: 500_000, date: "2026-11-20", createdAt: ts(2026, 11, 20), ticketId: "t-c", ticketPaymentId: "tp-pre", note: "Trả trước phiếu" }),
    ...(orderPaid > 0
      ? [mkCash({ id: "c-cart", amount: orderPaid, orderId: "o-c", orderPaymentId: "pe-c" })]
      : []),
  ];
  return { ticket, order, cash };
}

describe("L-1 trả trước phiếu qua giỏ", () => {
  it("thu đủ ở giỏ: Dashboard T12 Đã thu/doanh thu/lời đủ 1,7tr, T11 = 0, Sổ quỹ không trùng", () => {
    const { ticket, order, cash } = fixtureC(1_200_000);
    const dec = computeDashboardSummary([], [order], [ticket], cash, DEC);
    expect(dec.cashCollectedNet).toBe(1_700_000);
    expect(dec.realizedRevenue).toBe(1_700_000);
    expect(dec.revenue).toBe(1_700_000);
    expect(dec.netProfit).toBe(1_000_000);
    expect(dec.debtTotal).toBe(0);
    expect(dec.chart.reduce((s, b) => s + b.revenue, 0)).toBe(1_700_000);
    const nov = computeDashboardSummary([], [order], [ticket], cash, NOV);
    expect(nov.cashCollectedNet).toBe(0);
    expect(nov.realizedRevenue).toBe(0);
    expect(nov.netProfit).toBe(0);
    // Sổ quỹ: thu thật T11 0,5 + T12 1,2; theo gốc T12 đủ 1,7; két 1,7.
    expect(computeCashbookSummary([order], [ticket], cash, NOV, "collect").thu).toBe(500_000);
    expect(computeCashbookSummary([order], [ticket], cash, DEC, "collect").thu).toBe(1_200_000);
    expect(computeCashbookSummary([order], [ticket], cash, DEC, "order").thu).toBe(1_700_000);
    expect(computeCashbookSummary([order], [ticket], cash, DEC, "collect").allTimeBalance).toBe(1_700_000);
    expect(summarizeTicketPayment(ticket, [order], cash).paidTotal).toBe(1_700_000);
  });

  it("giỏ chưa thu đồng nào (nợ phần còn lại): doanh thu đủ tháng làm việc, Đã thu = trả trước, nợ 1,2tr mọi màn", () => {
    const { ticket, order, cash } = fixtureC(0);
    const dec = computeDashboardSummary([], [order], [ticket], cash, DEC);
    expect(dec.realizedRevenue).toBe(1_700_000);
    expect(dec.cashCollectedNet).toBe(500_000);
    expect(dec.debtTotal).toBe(1_200_000);
    expect(computeDebtSummary([order], [ticket], cash).totalDebt).toBe(1_200_000);
    expect(summarizeTicketPayment(ticket, [order], cash).balanceDue).toBe(1_200_000);
  });

  it("dòng đơn legacy mang nguyên giá phiếu: không cộng đôi trả trước", () => {
    const ticket = mkTicket({
      id: "t-leg", price: 1_700_000, costTotal: 700_000, parts: part(700_000, 1_700_000),
      linkedOrderId: "o-leg",
    } as Partial<RepairTicket>);
    const order = mkOrder({
      id: "o-leg", total: 1_700_000, linkedTicketId: "t-leg",
      items: [{ productId: null, sku: "SC", name: "Sửa chữa", kind: "dich_vu", price: 1_700_000, cost: 700_000, qty: 1, imei: "", color: "", ticketId: "t-leg", paidTicketPrice: 1_700_000 }],
      paymentEvents: [{ paymentId: "pe-leg", orderId: "o-leg", amount: 1_700_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
    } as Partial<Order>);
    const cash = [
      mkCash({ id: "c-pre-leg", amount: 500_000, date: "2026-11-20", createdAt: ts(2026, 11, 20), ticketId: "t-leg", ticketPaymentId: "tp-leg" }),
      mkCash({ id: "c-leg", amount: 1_700_000, orderId: "o-leg", orderPaymentId: "pe-leg" }),
    ];
    const dec = computeDashboardSummary([], [order], [ticket], cash, DEC);
    expect(dec.cashCollectedNet).toBe(1_700_000);
    expect(dec.realizedRevenue).toBe(1_700_000);
  });

  it("thu trực tiếp phiếu vượt giá sau khi đơn đã thu đủ: kẹp trần giá phiếu", () => {
    const { ticket, order, cash } = fixtureC(1_200_000);
    const cash2 = [...cash, mkCash({ id: "c-extra", amount: 200_000, date: "2026-12-11", createdAt: ts(2026, 12, 11), ticketId: "t-c", ticketPaymentId: "tp-extra" })];
    const dec = computeDashboardSummary([], [order], [ticket], cash2, DEC);
    expect(dec.cashCollectedNet).toBe(1_700_000);
    expect(dec.realizedRevenue).toBe(1_700_000);
  });
});

describe("L-2 phiếu hoàn một phần giữ ròng", () => {
  const mkI = (thu: number, refund: Partial<RepairTicket>, chi?: CashEntry) => {
    const ticket = mkTicket({
      id: "t-i", price: 1_000_000, costTotal: 400_000, parts: part(400_000, 1_000_000),
      paymentModel: "debt", ...refund,
    } as Partial<RepairTicket>);
    const cash = [
      mkCash({ id: "c-i", amount: thu, ticketId: "t-i", ticketPaymentId: "tp-i" }),
      ...(chi ? [chi] : []),
    ];
    return { ticket, cash };
  };
  const chiI = mkCash({ id: "c-i-hoan", kind: "chi", amount: 200_000, date: "2026-12-12", createdAt: ts(2026, 12, 12), ticketId: "t-i" });

  it("thu đủ 1tr hoàn 0,2tr: Đã thu 0,8tr, còn nợ 0,2tr ở phiếu/Đơn hàng/Giao dịch/nợ/Dashboard", () => {
    const { ticket, cash } = mkI(1_000_000, { refundAmount: 200_000, refundDate: "2026-12-12" }, chiI);
    const sum = summarizeTicketPayment(ticket, [], cash);
    expect(sum.paidTotal).toBe(800_000);
    expect(sum.balanceDue).toBe(200_000);
    expect(sum.paymentStatus).toBe("partial");
    const rows = buildTicketOnlyOrderRows([], [ticket], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].paidTotal).toBe(800_000);
    expect(rows[0].balanceDue).toBe(200_000);
    expect(rows[0].refundAmount).toBe(200_000);
    expect(computeDebtSummary([], [ticket], cash).totalDebt).toBe(200_000);
    const hub = summarizeTransactionsHub([], [ticket], cash, DEC);
    expect(hub.paid).toBe(800_000);
    expect(hub.debt).toBe(200_000);
    const dec = computeDashboardSummary([], [], [ticket], cash, DEC);
    expect(dec.cashCollectedNet).toBe(800_000);
    expect(dec.realizedRevenue).toBe(800_000);
    expect(dec.debtTotal).toBe(200_000);
    const cb = computeCashbookSummary([], [ticket], cash, DEC, "collect");
    expect(cb.thu).toBe(1_000_000);
    expect(cb.chiCash).toBe(200_000);
    expect(cb.allTimeBalance).toBe(800_000);
  });

  it("thu 0,8tr hoàn 0,2tr: Đã thu 0,6tr, còn nợ 0,4tr", () => {
    const { ticket, cash } = mkI(800_000, { refundAmount: 200_000, refundDate: "2026-12-12" }, chiI);
    const sum = summarizeTicketPayment(ticket, [], cash);
    expect(sum.paidTotal).toBe(600_000);
    expect(sum.balanceDue).toBe(400_000);
    expect(computeDebtSummary([], [ticket], cash).totalDebt).toBe(400_000);
  });

  it("legacy refundAmount không dòng chi: vẫn trừ hoàn, journal suy chi, không âm két", () => {
    const { ticket, cash } = mkI(1_000_000, { refundAmount: 200_000, refundDate: "2026-12-12" });
    expect(summarizeTicketPayment(ticket, [], cash).paidTotal).toBe(800_000);
    expect(summarizeTicketPayment(ticket, [], cash).balanceDue).toBe(200_000);
    const journal = buildJournalEntries([], [ticket], cash);
    expect(journal.reduce((s, e) => s + e.thu - e.chi, 0)).toBe(800_000);
    expect(computeDashboardSummary([], [], [ticket], cash, DEC).cashCollectedNet).toBe(800_000);
  });

  it("hoàn gắn đơn link (chi cả orderId+ticketId): trừ đúng 1 lần", () => {
    const { ticket, order, cash } = fixtureC(1_200_000);
    const order2 = {
      ...order, status: "partial",
      refundEvents: [{ refundId: "rf-c", orderId: "o-c", amount: 200_000, timestamp: ts(2026, 12, 12), kind: "cash" }],
      refundAmount: 200_000,
    } as Order;
    const ticket2 = { ...ticket, refundAmount: 200_000, refundDate: "2026-12-12" } as RepairTicket;
    const cash2 = [...cash, mkCash({ id: "c-hoan-link", kind: "chi", amount: 200_000, date: "2026-12-12", createdAt: ts(2026, 12, 12), orderId: "o-c", ticketId: "t-c" })];
    const sum = summarizeTicketPayment(ticket2, [order2], cash2);
    expect(sum.paidTotal).toBe(1_500_000);
    expect(sum.balanceDue).toBe(200_000);
    const dec = computeDashboardSummary([], [order2], [ticket2], cash2, DEC);
    expect(dec.cashCollectedNet).toBe(1_500_000);
    expect(dec.realizedRevenue).toBe(1_500_000);
    expect(computeCashbookSummary([order2], [ticket2], cash2, DEC, "collect").allTimeBalance).toBe(1_500_000);
  });

  it("hoàn chi chỉ gắn phiếu khi đã link đơn: Đã thu/doanh thu trừ hoàn đúng 1 lần", () => {
    const { ticket, order, cash } = fixtureC(1_200_000);
    const ticket2 = { ...ticket, refundAmount: 200_000, refundDate: "2026-12-12" } as RepairTicket;
    const cash2 = [...cash, mkCash({ id: "c-hoan-ticket", kind: "chi", amount: 200_000, date: "2026-12-12", createdAt: ts(2026, 12, 12), ticketId: "t-c" })];
    const sum = summarizeTicketPayment(ticket2, [order], cash2);
    expect(sum.paidTotal).toBe(1_500_000);
    expect(sum.balanceDue).toBe(200_000);
    const dec = computeDashboardSummary([], [order], [ticket2], cash2, DEC);
    expect(dec.cashCollectedNet).toBe(1_500_000);
    expect(dec.realizedRevenue).toBe(1_500_000);
    expect(dec.debtTotal).toBe(200_000);
  });
});

describe("Đối chiếu liên màn/liên kỳ T10–T12", () => {
  it("nợ T11 thu T12 + trả trước qua giỏ + hoàn phiếu: số từng kỳ khớp định nghĩa", () => {
    // B: đơn máy T11 4,5tr vốn 3tr, thu 2,7 T11 + 1,8 T12.
    const orderB = mkOrder({
      id: "o-b", date: "2026-11-05", createdAt: ts(2026, 11, 5), total: 4_500_000,
      items: [{ productId: null, sku: "M", name: "Máy", kind: "dien_thoai", price: 4_500_000, cost: 3_000_000, qty: 1, imei: "", color: "" }],
      paymentEvents: [
        { paymentId: "pe-b1", orderId: "o-b", amount: 2_700_000, paymentMethod: "tien_mat", timestamp: ts(2026, 11, 5) },
        { paymentId: "pe-b2", orderId: "o-b", amount: 1_800_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 5) },
      ],
    } as Partial<Order>);
    const { ticket: ticketC, order: orderC, cash: cashC } = fixtureC(1_200_000);
    const ticketI = mkTicket({
      id: "t-i2", price: 1_000_000, costTotal: 400_000, parts: part(400_000, 1_000_000),
      paymentModel: "debt", refundAmount: 200_000, refundDate: "2026-12-12",
    } as Partial<RepairTicket>);
    const orders = [orderB, orderC];
    const tickets = [ticketC, ticketI];
    const cash = [
      mkCash({ id: "c-b1", amount: 2_700_000, date: "2026-11-05", createdAt: ts(2026, 11, 5), orderId: "o-b", orderPaymentId: "pe-b1" }),
      mkCash({ id: "c-b2", amount: 1_800_000, date: "2026-12-05", createdAt: ts(2026, 12, 5), orderId: "o-b", orderPaymentId: "pe-b2" }),
      ...cashC,
      mkCash({ id: "c-i2", amount: 1_000_000, ticketId: "t-i2", ticketPaymentId: "tp-i2" }),
      mkCash({ id: "c-i2-hoan", kind: "chi", amount: 200_000, date: "2026-12-12", createdAt: ts(2026, 12, 12), ticketId: "t-i2" }),
    ];
    const oct = computeDashboardSummary([], orders, tickets, cash, OCT);
    expect(oct.cashCollectedNet).toBe(0);
    expect(oct.realizedRevenue).toBe(0);
    const nov = computeDashboardSummary([], orders, tickets, cash, NOV);
    expect(nov.realizedRevenue).toBe(4_500_000);
    expect(nov.cashCollectedNet).toBe(4_500_000);
    expect(nov.netProfit).toBe(1_500_000);
    const dec = computeDashboardSummary([], orders, tickets, cash, DEC);
    expect(dec.realizedRevenue).toBe(1_700_000 + 800_000);
    expect(dec.cashCollectedNet).toBe(1_700_000 + 800_000);
    expect(dec.netProfit).toBe(1_000_000 + 480_000); // I: lãi 600k × đã thu ròng 800/1.000 (tỷ lệ 17/12)
    expect(dec.debtTotal).toBe(200_000);
    // Biểu đồ = thu gộp ngày làm việc: T12 gồm C 1,7 + I thu gộp 1,0.
    expect(dec.chart.reduce((s, b) => s + b.revenue, 0)).toBe(2_700_000);
    // Sổ quỹ thu thật nối kỳ; theo gốc đầu T12 không phải tiền trong két T11.
    const collectNov = computeCashbookSummary(orders, tickets, cash, NOV, "collect");
    const collectDec = computeCashbookSummary(orders, tickets, cash, DEC, "collect");
    const orderDec = computeCashbookSummary(orders, tickets, cash, DEC, "order");
    expect(collectNov.endBalance).toBe(collectDec.openingBalance);
    expect(collectDec.thu).toBe(1_800_000 + 1_200_000 + 1_000_000);
    expect(collectDec.chiCash).toBe(200_000);
    expect(orderDec.openingBalance).not.toBe(collectNov.endBalance);
    expect(orderDec.allTimeBalance).toBe(collectDec.allTimeBalance);
  });
});

describe("Nhãn/phạm vi đúng số thật", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  it("Đơn hàng: tổng theo kỳ lọc, KPI Còn nợ toàn thời gian thật", () => {
    const src = read("../app/(tabs)/orders.tsx");
    expect(src).not.toContain(">Toàn thời gian</Text>");
    expect(src).toContain("Tổng theo kỳ và bộ lọc đang hiển thị");
    expect(src).toContain("computeDebtSummary(dataset?.orders ?? [], dataset?.tickets ?? [], dataset?.cash ?? []).totalDebt");
    expect(src).not.toContain('sub: "Đã trừ hoàn"');
  });
  it("Sổ quỹ: Thu gộp / Chi chưa hoàn / Hoàn tách riêng; Đối soát theo gốc không phải tiền trong két", () => {
    const src = read("../app/(tabs)/cashbook.tsx");
    expect(src).toContain("THU TRONG KỲ · GỘP");
    expect(src).toContain("CHI TRONG KỲ · CHƯA HOÀN");
    expect(src).toContain("HOÀN TRONG KỲ");
    expect(src).toContain("không phải tiền trong két");
  });
  it("Biểu đồ: nhãn thu gộp ngày làm việc, không ghi doanh thu thực hiện", () => {
    const android = read("../components/dashboard-android.tsx");
    expect(android).toContain("Thu gộp theo tháng làm việc · chưa trừ hoàn");
    expect(android).toContain("Thu gộp theo ngày làm việc · chưa trừ hoàn");
    expect(android).not.toContain("Doanh thu thực hiện theo tháng");
    const web = read("../components/dashboard-web.tsx");
    expect(web).toContain("Thu gộp biểu đồ");
  });
  it("Giao dịch: KPI theo kỳ lọc, chi+hoàn và cuối kỳ theo gốc ghi rõ", () => {
    const src = read("../app/(tabs)/transactions.tsx");
    expect(src).toContain("Còn nợ (kỳ lọc)");
    expect(src).toContain("Thu gộp sổ quỹ (kỳ lọc)");
    expect(src).toContain("Chi + hoàn sổ quỹ");
    expect(src).toContain("Cuối kỳ tháng làm việc");
  });
});

describe("V-2 nhãn kỳ/phạm vi hub Giao dịch Android (checker 17/12)", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  it("nhánh phone hiện nhãn kỳ + bộ lọc cạnh Tổng đơn/số đơn (ADMIN + SALES)", () => {
    const src = read("../app/(tabs)/transactions.tsx");
    const phone = src.slice(src.indexOf("if (phone) {"), src.indexOf("styles.hubGrid"));
    expect(phone).toContain('testID="transactions-scope-label"');
    // 20/12 (tìm qua mọi kỳ): query trống giữ nhãn kỳ, đang tìm đổi nhãn
    // "Kết quả tìm kiếm · mọi kỳ" — số gồm tháng khác không ghi theo kỳ.
    expect(phone).toContain("Theo kỳ và bộ lọc đang hiển thị · ${periodLabel}");
    expect(phone).toContain("Kết quả tìm kiếm · mọi kỳ");
    // periodLabel tính từ period thật (tháng/toàn năm/tuần), không ghi cứng
    expect(src).toContain("period.month === \"all\"");
    expect(src).toContain("`Tháng ${period.month}/${period.year}`");
    // nhãn nằm trong nhánh phone (panel thật), không chỉ KPI bản rộng
    expect(phone.indexOf("transactions-scope-label")).toBeLessThan(phone.indexOf("rows.length === 0"));
  });
  it("orders.tsx không còn ký tự mojibake", () => {
    const src = read("../app/(tabs)/orders.tsx");
    expect(src).not.toContain("�");
  });
});
