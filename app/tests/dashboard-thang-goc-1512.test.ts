// Luật mới anh chốt 12:09 15/12/2026: nợ tháng 11 thu đủ 15/12 thì
// Dashboard doanh thu/đã thu/lời tính tháng GỐC đơn/phiếu (tháng 11),
// không tính tháng thu (tháng 12). Sổ quỹ giữ 2 chế độ Tiền vào két/Theo đơn,
// số dư quỹ = tiền thật toàn thời gian, công nợ còn lại không đổi.
import { describe, expect, it } from "vitest";
import {
  computeCashbookSummary,
  computeDashboardSummary,
  type CashEntry,
  type Order,
  type PeriodFilter,
  type RepairTicket,
} from "../shared/money-engine";

const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const NOV: PeriodFilter = { year: 2026, month: 11 };
const DEC: PeriodFilter = { year: 2026, month: 12 };
const WEEK_1420: PeriodFilter = {
  year: 2026, month: 12, mode: "week", weekStart: "2026-12-14", weekEnd: "2026-12-20",
};

function mkTicket(o: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t", status: "da_tra", model: "iPhone 12", imei: "", color: "",
    price: 0, parts: [], laborFee: 0, costTotal: 0, date: "2026-11-28",
    createdAt: ts(2026, 11, 28), customerName: "Khách", customerPhone: "",
    intake: "", note: "", partsNote: "", unlockPassword: "", conditionTags: [],
    accessories: [], warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
    returnDate: "2026-11-30", paidAt: null, method: "chuyen_khoan", rev: 1, ...o,
  } as RepairTicket;
}
function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: "o", ref: "DH", date: "2026-12-15", createdAt: ts(2026, 12, 15),
    customerName: "Khách lẻ", customerPhone: "", items: [], total: 0,
    method: "tien_mat", note: "", warrantyMonths: 0, touchWarranty: false,
    linkedTicketId: null, status: "paid", rev: 1, ...o,
  } as Order;
}
function mkCash(o: Partial<CashEntry> = {}): CashEntry {
  return {
    id: "c", kind: "thu", amount: 0, method: "chuyen_khoan", note: "",
    date: "2026-12-15", createdAt: ts(2026, 12, 15), ...o,
  } as CashEntry;
}

// Ron: phiếu T11 giá 1.500.000, vốn 1.040.000 (lời 460.000), trả đủ CK 15/12.
// Nhung: phiếu T11 giá 1.700.000, đã thu 1.500.000 T11, còn nợ 200.000.
// Đơn T12: 650.000 thu đủ 15/12, vốn 400.000 (lời 250.000).
const tickets = [
  mkTicket({ id: "t-ron", price: 1_500_000, costTotal: 1_040_000, parts: [{ id: "p-ron", name: "LK", cost: 1_040_000, sale: 1_500_000, productId: null, src: "ngoai" }], paymentModel: "debt" } as Partial<RepairTicket>),
  mkTicket({ id: "t-nhung", price: 1_700_000, costTotal: 1_200_000, parts: [{ id: "p-nhung", name: "LK", cost: 1_200_000, sale: 1_700_000, productId: null, src: "ngoai" }], paymentModel: "debt" } as Partial<RepairTicket>),
];
const orders = [
  mkOrder({
    id: "o-dec", total: 650_000,
    items: [{ productId: null, sku: "PK", name: "Phụ kiện", kind: "phu_kien", price: 650_000, cost: 400_000, qty: 1, imei: "", color: "" }],
    paymentEvents: [{ paymentId: "pe-dec", orderId: "o-dec", amount: 650_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 15) }],
  } as Partial<Order>),
];
const cash = [
  mkCash({ id: "c-ron", amount: 1_500_000, ticketId: "t-ron", ticketPaymentId: "tp-ron" }),
  mkCash({ id: "c-nhung", amount: 1_500_000, date: "2026-11-20", createdAt: ts(2026, 11, 20), ticketId: "t-nhung", ticketPaymentId: "tp-nhung" }),
  mkCash({ id: "c-dec", amount: 650_000, method: "tien_mat", orderId: "o-dec", orderPaymentId: "pe-dec" }),
];

describe("Dashboard tháng làm việc 15/12 — nợ T11 thu T12", () => {
  it("tuần 14–20/12 không tính Ron; chỉ đơn T12", () => {
    const d = computeDashboardSummary([], orders, tickets, cash, WEEK_1420);
    expect(d.realizedRevenue).toBe(650_000);
    expect(d.cashCollectedNet).toBe(650_000);
    expect(d.revenue).toBe(650_000);
    expect(d.netProfit).toBe(250_000);
    expect(d.debtTotal).toBe(200_000);
  });
  it("tháng 12 không tính Ron, tháng 11 tính đủ Ron + Nhung", () => {
    const dec = computeDashboardSummary([], orders, tickets, cash, DEC);
    expect(dec.realizedRevenue).toBe(650_000);
    expect(dec.cashCollectedNet).toBe(650_000);
    expect(dec.netProfit).toBe(250_000);
    const nov = computeDashboardSummary([], orders, tickets, cash, NOV);
    expect(nov.realizedRevenue).toBe(3_200_000);
    expect(nov.cashCollectedNet).toBe(3_000_000);
    expect(nov.revenue).toBe(3_000_000);
    expect(nov.netProfit).toBe(460_000 + 441_176); // Nhung: lãi 500k × đã thu 1,5/1,7tr (tỷ lệ 17/12)
    expect(nov.debtTotal).toBe(200_000);
  });
  it("Sổ quỹ 2 chế độ giữ đúng, số dư toàn thời gian bằng nhau", () => {
    const collectDec = computeCashbookSummary(orders, tickets, cash, DEC, "collect");
    const orderDec = computeCashbookSummary(orders, tickets, cash, DEC, "order");
    const orderNov = computeCashbookSummary(orders, tickets, cash, NOV, "order");
    expect(collectDec.thu).toBe(2_150_000); // Ron 1,5tr + đơn 650k thu thật T12
    expect(orderDec.thu).toBe(650_000);
    expect(orderNov.thu).toBe(3_000_000);
    expect(collectDec.allTimeBalance).toBe(orderDec.allTimeBalance);
    expect(collectDec.allTimeBalance).toBe(3_650_000);
  });
  it("trả 1 phần + hoàn: Dashboard gán tháng làm việc, Sổ quỹ Tiền vào két giữ tháng thu/hoàn", () => {
    const o = mkOrder({
      id: "o-part", date: "2026-11-10", createdAt: ts(2026, 11, 10), total: 1_000_000, status: "partial",
      items: [{ productId: null, sku: "M", name: "Máy", kind: "dien_thoai", price: 1_000_000, cost: 600_000, qty: 1, imei: "", color: "" }],
      paymentEvents: [
        { paymentId: "pe1", orderId: "o-part", amount: 400_000, paymentMethod: "tien_mat", timestamp: ts(2026, 11, 10) },
        { paymentId: "pe2", orderId: "o-part", amount: 600_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 15) },
      ],
      refundEvents: [{ refundId: "rf1", orderId: "o-part", amount: 100_000, timestamp: ts(2026, 12, 16), kind: "cash" }],
      refundAmount: 100_000,
    } as Partial<Order>);
    const c = [
      mkCash({ id: "cp1", amount: 400_000, method: "tien_mat", date: "2026-11-10", createdAt: ts(2026, 11, 10), orderId: "o-part", orderPaymentId: "pe1" }),
      mkCash({ id: "cp2", amount: 600_000, method: "tien_mat", orderId: "o-part", orderPaymentId: "pe2" }),
      mkCash({ id: "cr1", kind: "chi", amount: 100_000, method: "tien_mat", date: "2026-12-16", createdAt: ts(2026, 12, 16), orderId: "o-part" }),
    ];
    const nov = computeDashboardSummary([], [o], [], c, NOV);
    const dec = computeDashboardSummary([], [o], [], c, DEC);
    expect(nov.realizedRevenue).toBe(900_000);
    expect(nov.cashCollectedNet).toBe(900_000);
    expect(dec.realizedRevenue).toBe(0);
    expect(dec.cashCollectedNet).toBe(0);
    expect(computeCashbookSummary([o], [], c, DEC, "collect").thu).toBe(600_000);
    expect(computeCashbookSummary([o], [], c, NOV, "order").thu).toBe(1_000_000);
  });
});
