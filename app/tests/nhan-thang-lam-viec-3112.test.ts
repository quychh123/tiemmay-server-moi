// Vòng 36 bổ sung (anh chốt 31/12): đổi NHÃN lời/thu theo tháng gốc
// đơn/phiếu -> "theo tháng làm việc", Sổ quỹ thu thật -> "Tiền vào
// két". Chỉ nhãn: số tiền/tháng gốc/lãi tỷ lệ đã thu giữ nguyên từng
// đồng ở Dashboard/Sổ quỹ 2 chế độ/Đối soát toàn năm (ca clone: nợ
// tháng 11 thu tháng 12 + thu một phần còn nợ).
import { readFileSync } from "node:fs";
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
const ALL: PeriodFilter = { year: 2026, month: "all" };

function mkTicket(o: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "t", status: "da_tra", model: "iPhone 12", imei: "", color: "",
    price: 0, parts: [], laborFee: 0, costTotal: 0, date: "2026-11-28",
    createdAt: ts(2026, 11, 28), customerName: "Khách clone", customerPhone: "",
    intake: "", note: "", partsNote: "", unlockPassword: "", conditionTags: [],
    accessories: [], warrantyMonths: 0, warrantyTest7: false, warrantyUntil: null,
    returnDate: "2026-11-30", paidAt: null, method: "chuyen_khoan", rev: 1, ...o,
  } as RepairTicket;
}
function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: "o", ref: "DH", date: "2026-12-15", createdAt: ts(2026, 12, 15),
    customerName: "Khách clone", customerPhone: "", items: [], total: 0,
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

// Clone: phiếu T11 1,5tr vốn 1,04tr thu đủ 15/12; phiếu T11 1,7tr
// vốn 1,2tr thu 1,5tr trong T11 còn nợ 200k; đơn T12 650k vốn 400k.
const tickets = [
  mkTicket({ id: "t-a", price: 1_500_000, costTotal: 1_040_000, parts: [{ id: "p-a", name: "LK", cost: 1_040_000, sale: 1_500_000, productId: null, src: "ngoai" }], paymentModel: "debt" } as Partial<RepairTicket>),
  mkTicket({ id: "t-b", price: 1_700_000, costTotal: 1_200_000, parts: [{ id: "p-b", name: "LK", cost: 1_200_000, sale: 1_700_000, productId: null, src: "ngoai" }], paymentModel: "debt" } as Partial<RepairTicket>),
];
const orders = [
  mkOrder({
    id: "o-dec", total: 650_000,
    items: [{ productId: null, sku: "PK", name: "Phụ kiện", kind: "phu_kien", price: 650_000, cost: 400_000, qty: 1, imei: "", color: "" }],
    paymentEvents: [{ paymentId: "pe-dec", orderId: "o-dec", amount: 650_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 15) }],
  } as Partial<Order>),
];
const cash = [
  mkCash({ id: "c-a", amount: 1_500_000, ticketId: "t-a", ticketPaymentId: "tp-a" }),
  mkCash({ id: "c-b", amount: 1_500_000, date: "2026-11-20", createdAt: ts(2026, 11, 20), ticketId: "t-b", ticketPaymentId: "tp-b" }),
  mkCash({ id: "c-dec", amount: 650_000, method: "tien_mat", orderId: "o-dec", orderPaymentId: "pe-dec" }),
];

describe("đổi nhãn tháng làm việc/tiền vào két — số không đổi", () => {
  it("Dashboard tháng làm việc: nợ T11 thu T12 tính T11, lãi tỷ lệ đã thu giữ nguyên", () => {
    const nov = computeDashboardSummary([], orders, tickets, cash, NOV);
    expect(nov.realizedRevenue).toBe(3_200_000);
    expect(nov.cashCollectedNet).toBe(3_000_000);
    expect(nov.grossProfit).toBe(460_000 + 441_176);
    expect(nov.netProfit).toBe(460_000 + 441_176);
    expect(nov.debtTotal).toBe(200_000);
    const dec = computeDashboardSummary([], orders, tickets, cash, DEC);
    expect(dec.realizedRevenue).toBe(650_000);
    expect(dec.cashCollectedNet).toBe(650_000);
    expect(dec.grossProfit).toBe(250_000);
    expect(dec.netProfit).toBe(250_000);
  });
  it("Sổ quỹ Tiền vào két vs Theo tháng làm việc + Đối soát toàn năm khớp từng đồng", () => {
    expect(computeCashbookSummary(orders, tickets, cash, DEC, "collect").thu).toBe(2_150_000);
    expect(computeCashbookSummary(orders, tickets, cash, DEC, "order").thu).toBe(650_000);
    expect(computeCashbookSummary(orders, tickets, cash, NOV, "collect").thu).toBe(1_500_000);
    expect(computeCashbookSummary(orders, tickets, cash, NOV, "order").thu).toBe(3_000_000);
    for (const mode of ["collect", "order"] as const) {
      const all = computeCashbookSummary(orders, tickets, cash, ALL, mode);
      expect(all.thu).toBe(3_650_000);
      expect(all.endBalance).toBe(3_650_000);
      expect(all.allTimeBalance).toBe(3_650_000);
      expect(all.profitGross).toBe(460_000 + 441_176 + 250_000);
      expect(all.profitNet).toBe(460_000 + 441_176 + 250_000);
      expect(all.debtTotal).toBe(200_000);
    }
    const dashAll = computeDashboardSummary([], orders, tickets, cash, ALL);
    expect(dashAll.realizedRevenue).toBe(3_850_000);
    expect(dashAll.cashCollectedNet).toBe(3_650_000);
    expect(dashAll.grossProfit).toBe(460_000 + 441_176 + 250_000);
  });
  it("nhãn mới một bộ đồng nhất Android/Windows/Sổ quỹ/Robot, nhãn cũ gây rối đã xóa", () => {
    const android = readFileSync("components/dashboard-android.tsx", "utf8");
    const web = readFileSync("components/dashboard-web.tsx", "utf8");
    const cashbook = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    const robot = readFileSync("features/ai-bot/robot-intent.ts", "utf8");
    for (const src of [android, web]) {
      expect(src).toContain("Đã thu theo tháng làm việc");
      expect(src).toContain("Lời theo tháng làm việc");
      expect(src).toContain("Doanh thu theo tháng làm việc");
      expect(src).not.toContain("Đã thu thật");
      expect(src).not.toContain("Lợi nhuận thực hiện");
      expect(src).not.toContain("Doanh thu thực hiện");
    }
    expect(cashbook).toContain("Tiền vào két");
    expect(cashbook).toContain("Theo tháng làm việc");
    expect(cashbook).toContain("Đối soát toàn năm");
    expect(cashbook).not.toContain("Theo ngày thu tiền thật");
    expect(cashbook).not.toContain("Theo ngày đơn / phiếu gốc");
    expect(cashbook).not.toContain("Thu thật trong kỳ");
    expect(robot).toContain("doanh thu theo tháng làm việc");
    expect(robot).toContain("đã thu theo tháng làm việc");
    expect(robot).toContain("Sổ quỹ tiền vào két");
    expect(robot).not.toContain("doanh thu thực hiện");
    expect(robot).not.toContain("Sổ quỹ thu thật");
  });
  it("SALES vẫn không thấy vốn/lời: Dashboard gate showCost, Sổ quỹ ADMIN-only", () => {
    const android = readFileSync("components/dashboard-android.tsx", "utf8");
    const web = readFileSync("components/dashboard-web.tsx", "utf8");
    const cashbook = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    expect(android).toContain("{showCost ? (");
    expect(android.indexOf("Lời theo tháng làm việc")).toBeGreaterThan(android.indexOf("{showCost ? ("));
    expect(web).toContain("showCost");
    expect(cashbook).toContain("<AdminOnlyGate>");
  });
});
