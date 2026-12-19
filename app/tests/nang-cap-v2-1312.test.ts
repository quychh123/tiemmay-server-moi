// Nâng cấp v2.0 — đợt nang-cap-v2-1312 (13/12).
// Test cho hàm mới Giai đoạn 0 (tỉ lệ nhóm, rút gọn mã, memo VietQR, món sắp
// hết, tách tiền mặt/CK) + Giai đoạn 7 (lọc Tháng/Tuần: tuần, đầu kỳ tuần,
// tổng tuần = tổng tháng). Dữ liệu giả, không dùng số demo.
import { describe, expect, it, vi } from "vitest";
import {
  buildTransferContent,
  classifyOrderGroup,
  computeCashbookSummary,
  computeDashboardSummary,
  computeRevenueBreakdown,
  currentWeekOfMonth,
  formatShortOrderCode,
  inPeriodYmd,
  lowStockItems,
  weeksOfMonth,
  type CashEntry,
  type Order,
  type PaymentEvent,
  type PeriodFilter,
  type Product,
  type RepairTicket,
} from "../shared/money-engine";

// orders.tsx là màn React Native — mock mọi import UI/hook, chỉ giữ
// money-engine thật (mẫu tests/bang-tong-hop-2-nhom-1012.test.ts; thêm
// mock counter-mode đợt v2.0; mock expo-clipboard vì orders.tsx chép mã
// bằng nó — không mock thì chuỗi expo kéo __DEV__ vào test).
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => undefined),
  getStringAsync: vi.fn(async () => ""),
}));
vi.mock("react-native", () => ({
  Modal: () => null,
  Pressable: () => null,
  ScrollView: () => null,
  StyleSheet: { create: (s: unknown) => s },
  Text: () => null,
  TextInput: () => null,
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  View: () => null,
}));
vi.mock("@/components/confirm-modal", () => ({ ConfirmModal: () => null }));
vi.mock("@/components/counter-mode-toggle", () => ({ CounterModeToggle: () => null }));
vi.mock("@/components/money-input", () => ({ MoneyInput: () => null }));
vi.mock("@/components/period-bar", () => ({ ToastBanner: () => null }));
vi.mock("@/components/refresh-latest-button", () => ({ RefreshLatestButton: () => null }));
vi.mock("@/components/screen-container", () => ({ ScreenContainer: () => null }));
vi.mock("@/components/ui/icon-symbol", () => ({ IconSymbol: () => null }));
vi.mock("@/components/squircle-icon", () => ({ SquircleIcon: () => null }));
vi.mock("@/components/vietqr-modal", () => ({ VietQrModal: () => null }));
vi.mock("@/hooks/use-bank-payment-qr", () => ({ useBankPaymentQr: () => ({}) }));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/hooks/use-is-admin", () => ({ useIsAdmin: () => ({ isAdmin: true }) }));
vi.mock("@/lib/counter-mode", () => ({ useShowCost: () => true }));
vi.mock("@/lib/store-provider", () => ({ useStore: () => ({}) }));

import { classifyOrderGroup as classifyFromOrders } from "../app/(tabs)/orders";

let n = 0;
const uid = (p: string) => `${p}_v2_${++n}`;
const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

function mkOrder(o: Partial<Order> = {}): Order {
  return {
    id: uid("o"),
    ref: "DH-V2",
    date: "2026-12-01",
    createdAt: ts(2026, 12, 1),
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
  return { paymentId: uid("pe"), orderId: "", amount: 0, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 1), ...o };
}
function mkCash(o: Partial<CashEntry> = {}): CashEntry {
  return { id: uid("cs"), kind: "thu", amount: 0, method: "tien_mat", note: "", date: "2026-12-01", createdAt: ts(2026, 12, 1), ...o };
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
    createdAt: ts(2026, 12, 1),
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
function mkProduct(o: Partial<Product> = {}): Product {
  return {
    id: uid("p"),
    sku: "PK-TEST",
    name: "Món test",
    kind: "phu_kien",
    model: "",
    brand: "",
    color: "",
    imei: "",
    cost: 0,
    price: 0,
    qty: 0,
    status: "con_hang",
    rev: 1,
    createdAt: ts(2026, 12, 1),
    ...o,
  } as Product;
}

const MONTH_DEC: PeriodFilter = { year: 2026, month: 12 };
const WEEK_0814: PeriodFilter = { year: 2026, month: 12, mode: "week", weekStart: "2026-12-07", weekEnd: "2026-12-13" };
const WEEK_0106: PeriodFilter = { year: 2026, month: 12, mode: "week", weekStart: "2026-12-01", weekEnd: "2026-12-06" };

// Dataset tháng 12/2026: đơn phụ kiện 500k (thu 08/12), đơn máy 5.000k
// (thu 10/12), phiếu không đơn 1.500k (thu 09/12), đơn link phiếu 800k
// (thu 11/12). Tổng doanh thu thực hiện = 7.800k.
function dataset() {
  const orderA = mkOrder({
    ref: "DH-V2A", total: 500_000, date: "2026-12-08",
    items: [{ name: "Dây sạc", qty: 1, price: 500_000, cost: 300_000, kind: "phu_kien" } as never],
  });
  orderA.paymentEvents = [mkPay({ orderId: orderA.id, amount: 500_000, timestamp: ts(2026, 12, 8) })];
  const orderB = mkOrder({
    ref: "DH-V2B", total: 5_000_000, date: "2026-12-10",
    items: [{ name: "iPhone 13", qty: 1, price: 5_000_000, cost: 4_000_000, kind: "may_iphone" } as never],
  });
  orderB.paymentEvents = [mkPay({ orderId: orderB.id, amount: 5_000_000, timestamp: ts(2026, 12, 10) })];
  const ticketT = mkTicket({
    id: "tk_v2_T", price: 1_500_000, date: "2026-12-09", returnDate: "2026-12-09",
    parts: [{ name: "Màn hình", cost: 700_000, sale: 1_500_000, productId: null }],
  });
  const ticketT2 = mkTicket({
    id: "tk_v2_T2", price: 800_000, date: "2026-12-11", returnDate: "2026-12-11",
    parts: [{ name: "Pin", cost: 300_000, sale: 800_000, productId: null }],
  });
  const orderC = mkOrder({
    ref: "DH-V2C", total: 800_000, date: "2026-12-11", linkedTicketId: ticketT2.id,
    items: [{ name: "iPhone 12", qty: 1, price: 800_000, cost: 300_000, kind: "may_iphone", ticketId: ticketT2.id } as never],
  });
  orderC.paymentEvents = [mkPay({ orderId: orderC.id, amount: 800_000, timestamp: ts(2026, 12, 11) })];
  const cash: CashEntry[] = [
    mkCash({ orderId: orderA.id, amount: 500_000, date: "2026-12-08" }),
    mkCash({ orderId: orderB.id, amount: 5_000_000, date: "2026-12-10", method: "chuyen_khoan" }),
    mkCash({ ticketId: ticketT.id, ticketPaymentId: "tp_T", amount: 1_500_000, date: "2026-12-09" }),
    mkCash({ orderId: orderC.id, amount: 800_000, date: "2026-12-11" }),
  ];
  return { orders: [orderA, orderB, orderC], tickets: [ticketT, ticketT2], cash };
}

describe("formatShortOrderCode", () => {
  it("mã ngắn giữ nguyên, mã dài rút gọn #... + 6 ký tự cuối", () => {
    expect(formatShortOrderCode("DH0120")).toBe("DH0120");
    expect(formatShortOrderCode("DH01234567")).toBe("DH01234567");
    expect(formatShortOrderCode("DH012345678")).toBe("#...345678");
    expect(formatShortOrderCode("")).toBe("");
  });
});

describe("buildTransferContent (cứng hóa đợt v2.0)", () => {
  it("phụ kiện: PK + tên không dấu in hoa + kèm tiền", () => {
    expect(buildTransferContent([{ kind: "phu_kien", name: "Dây Du 35" }], "DH001", 120_000)).toBe(
      "PK - DAY DU 35 - 120K",
    );
  });
  it("dịch vụ: tiền tố DV", () => {
    expect(buildTransferContent([{ kind: "dich_vu", name: "Dán cường lực" }], "DH001", 50_000)).toBe(
      "DV - DAN CUONG LUC - 50K",
    );
  });
  it("không có tiền thì không kèm hậu tố K", () => {
    expect(buildTransferContent([{ kind: "phu_kien", name: "Ốp lưng" }], "DH001")).toBe("PK - OP LUNG");
  });
  it("không có món nào thì trả về ref", () => {
    expect(buildTransferContent([], "DH001")).toBe("DH001");
    expect(buildTransferContent([], "")).toBe("TIEMMAY");
  });
  it("tên dài cắt 42 ký tự, không cắt dở từ", () => {
    const out = buildTransferContent(
      [{ kind: "phu_kien", name: "Dây sạc nhanh USB-C dài hai mét chính hãng Apple" }],
      "DH001",
    );
    expect(out.length).toBeLessThanOrEqual(42);
    expect(out).toBe("PK - DAY SAC NHANH USB-C DAI HAI MET CHINH");
  });
  it("lọc ký tự lạ, giữ chữ/số/khoảng trắng/gạch ngang", () => {
    expect(buildTransferContent([{ kind: "phu_kien", name: "Ốp (đẹp) #1!" }], "DH001")).toBe("PK - OP DEP 1");
  });
});

describe("tuần trong tháng (Giai đoạn 7)", () => {
  it("T12/2026 có 5 tuần, nhãn đúng, phủ kín tháng không trùng", () => {
    const weeks = weeksOfMonth(2026, 12);
    expect(weeks.map((w) => w.label)).toEqual(["01–06/12", "07–13/12", "14–20/12", "21–27/12", "28–31/12"]);
    expect(weeks[0].start).toBe("2026-12-01");
    expect(weeks[4].end).toBe("2026-12-31");
    const days = new Set<string>();
    for (const w of weeks) {
      const start = Date.parse(`${w.start}T00:00:00Z`);
      const end = Date.parse(`${w.end}T00:00:00Z`);
      for (let ms = start; ms <= end; ms += 86400000) {
        const ymd = new Date(ms).toISOString().slice(0, 10);
        expect(days.has(ymd)).toBe(false);
        days.add(ymd);
      }
    }
    expect(days.size).toBe(31);
  });
  it("tháng bắt đầu đúng Thứ 2 thì tuần đầu đủ 7 ngày", () => {
    // 01/02/2027 là Thứ 2.
    const weeks = weeksOfMonth(2027, 2);
    expect(weeks[0]).toEqual({ start: "2027-02-01", end: "2027-02-07", label: "01–07/02" });
  });
  it("currentWeekOfMonth: hôm nay trong tháng thì trúng tuần đó, ngoài tháng thì null", () => {
    expect(currentWeekOfMonth(2026, 12, "2026-12-13")).toEqual({
      start: "2026-12-07",
      end: "2026-12-13",
      label: "07–13/12",
    });
    expect(currentWeekOfMonth(2026, 12, "2026-11-30")).toBeNull();
  });
  it("inPeriodYmd tuần: trong/ngoài tuần; tháng 'all' thắng tuần", () => {
    expect(inPeriodYmd("2026-12-07", WEEK_0814)).toBe(true);
    expect(inPeriodYmd("2026-12-13", WEEK_0814)).toBe(true);
    expect(inPeriodYmd("2026-12-06", WEEK_0814)).toBe(false);
    expect(inPeriodYmd("2026-12-14", WEEK_0814)).toBe(false);
    expect(inPeriodYmd("2026-12-06", WEEK_0106)).toBe(true);
    expect(inPeriodYmd("2026-12-01", { year: 2026, month: "all", mode: "week", weekStart: "2026-12-07", weekEnd: "2026-12-13" })).toBe(true);
    expect(inPeriodYmd("2026-11-30", MONTH_DEC)).toBe(false);
    expect(inPeriodYmd("2026-12-31", MONTH_DEC)).toBe(true);
  });
});

describe("computeRevenueBreakdown", () => {
  it("chia đúng 3 nhóm, tổng = realizedRevenue, không đếm trùng phiếu ↔ đơn", () => {
    const { orders, tickets, cash } = dataset();
    const b = computeRevenueBreakdown(orders, tickets, cash, MONTH_DEC);
    expect(b).toEqual({ repair: 2_300_000, accessory: 500_000, device: 5_000_000, total: 7_800_000 });
  });
  it("tuần 08–14/12 chứa cả 4 khoản thu → giống tháng; tuần 01–06/12 = 0", () => {
    const { orders, tickets, cash } = dataset();
    expect(computeRevenueBreakdown(orders, tickets, cash, WEEK_0814)).toEqual({
      repair: 2_300_000,
      accessory: 500_000,
      device: 5_000_000,
      total: 7_800_000,
    });
    expect(computeRevenueBreakdown(orders, tickets, cash, WEEK_0106)).toEqual({
      repair: 0,
      accessory: 0,
      device: 0,
      total: 0,
    });
  });
  it("tổng các tuần trong tháng = tổng tháng (từng nhóm và tổng)", () => {
    const { orders, tickets, cash } = dataset();
    const month = computeRevenueBreakdown(orders, tickets, cash, MONTH_DEC);
    const sum = { repair: 0, accessory: 0, device: 0, total: 0 };
    for (const w of weeksOfMonth(2026, 12)) {
      const wb = computeRevenueBreakdown(orders, tickets, cash, {
        year: 2026,
        month: 12,
        mode: "week",
        weekStart: w.start,
        weekEnd: w.end,
      });
      sum.repair += wb.repair;
      sum.accessory += wb.accessory;
      sum.device += wb.device;
      sum.total += wb.total;
    }
    expect(sum).toEqual(month);
  });
  it("classifyOrderGroup dùng chung 1 implementation (money-engine = orders.tsx re-export)", () => {
        expect(classifyFromOrders).toBe(classifyOrderGroup);
    const { orders } = dataset();
    expect(classifyOrderGroup(orders[0])).toBe(1);
    expect(classifyOrderGroup(orders[1])).toBe(2);
    expect(classifyOrderGroup(orders[2])).toBe(2);
  });
});

describe("computeCashbookSummary theo tuần", () => {
  // Dòng tay: thu TM 1.000k (03/12), thu CK 2.000k (10/12), chi 500k (12/12).
  const cash: CashEntry[] = [
    mkCash({ amount: 1_000_000, method: "tien_mat", date: "2026-12-03" }),
    mkCash({ amount: 2_000_000, method: "chuyen_khoan", date: "2026-12-10" }),
    mkCash({ kind: "chi", amount: 500_000, method: "tien_mat", date: "2026-12-12" }),
  ];
  it("tháng: tách thu TM/CK, chiCash 500k", () => {
    const s = computeCashbookSummary([], [], cash, MONTH_DEC, "collect");
    expect(s.openingBalance).toBe(0);
    expect(s.thu).toBe(3_000_000);
    expect(s.thuCash).toBe(1_000_000);
    expect(s.thuTransfer).toBe(2_000_000);
    expect(s.thuCash + s.thuTransfer).toBe(s.thu);
    expect(s.chiCash).toBe(500_000);
    expect(s.endBalance).toBe(2_500_000);
  });
  it("tuần 01–06/12: chỉ thu TM 1.000k, chi 0 (mốc −0đ: chiCash = 0)", () => {
    const s = computeCashbookSummary([], [], cash, WEEK_0106, "collect");
    expect(s.openingBalance).toBe(0);
    expect(s.thu).toBe(1_000_000);
    expect(s.chiCash).toBe(0);
    expect(s.endBalance).toBe(1_000_000);
  });
  it("tuần 07–13/12: đầu kỳ = cuối tuần trước (1.000k), không phải 0", () => {
    const s = computeCashbookSummary([], [], cash, WEEK_0814, "collect");
    expect(s.openingBalance).toBe(1_000_000);
    expect(s.thu).toBe(2_000_000);
    expect(s.thuTransfer).toBe(2_000_000);
    expect(s.thuCash).toBe(0);
    expect(s.chiCash).toBe(500_000);
    expect(s.endBalance).toBe(2_500_000);
  });
  it("tổng thu/chi các tuần = tổng tháng; cuối tuần N = đầu tuần N+1", () => {
    const month = computeCashbookSummary([], [], cash, MONTH_DEC, "collect");
    let thuSum = 0;
    let chiSum = 0;
    let prevEnd: number | null = null;
    for (const w of weeksOfMonth(2026, 12)) {
      const s = computeCashbookSummary([], [], cash, {
        year: 2026,
        month: 12,
        mode: "week",
        weekStart: w.start,
        weekEnd: w.end,
      });
      if (prevEnd !== null) expect(s.openingBalance).toBe(prevEnd);
      prevEnd = s.endBalance;
      thuSum += s.thu;
      chiSum += s.chiCash;
    }
    expect(thuSum).toBe(month.thu);
    expect(chiSum).toBe(month.chiCash);
    expect(prevEnd).toBe(month.endBalance);
  });
});

describe("computeDashboardSummary theo tuần", () => {
  it("chart tuần có 7 cột T2..CN; chart tháng có 31 cột ngày", () => {
    const { orders, tickets, cash } = dataset();
    const week = computeDashboardSummary([], orders, tickets, cash, WEEK_0814);
    expect(week.chart.map((c) => c.label)).toEqual(["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
    expect(week.chart.length).toBe(7);
    const month = computeDashboardSummary([], orders, tickets, cash, MONTH_DEC);
    expect(month.chart.length).toBe(31);
    expect(month.chart[0].label).toBe("1");
  });
  it("doanh thu thực hiện + tỉ lệ nhóm theo tuần cộng lại khớp tháng; nợ toàn thời gian không đổi", () => {
    const { orders, tickets, cash } = dataset();
    const month = computeDashboardSummary([], orders, tickets, cash, MONTH_DEC);
    let realizedSum = 0;
    for (const w of weeksOfMonth(2026, 12)) {
      const s = computeDashboardSummary([], orders, tickets, cash, {
        year: 2026,
        month: 12,
        mode: "week",
        weekStart: w.start,
        weekEnd: w.end,
      });
      realizedSum += s.realizedRevenue;
      expect(s.debtTotal).toBe(month.debtTotal);
    }
    expect(realizedSum).toBe(month.realizedRevenue);
    expect(month.revenueBreakdown).toEqual({ repair: 2_300_000, accessory: 500_000, device: 5_000_000, total: 7_800_000 });
    expect(month.thuCash).toBe(2_800_000);
    expect(month.thuTransfer).toBe(5_000_000);
  });
});

describe("lowStockItems", () => {
  it("chỉ món quản tồn còn 1–5 cái, xếp qty tăng, loại hết hàng/không quản tồn/đã bán", () => {
    const products = [
      mkProduct({ name: "Củ sạc", qty: 2 }),
      mkProduct({ name: "Dây sạc", qty: 5 }),
      mkProduct({ name: "Tai nghe", qty: 6 }),
      mkProduct({ name: "Ốp lưng", qty: 0 }),
      mkProduct({ name: "Cường lực", kind: "cuong_luc", qty: 1 }),
      mkProduct({ name: "SIM", kind: "sim", qty: 1 }),
      mkProduct({ name: "Dịch vụ", kind: "dich_vu", qty: 1 }),
      mkProduct({ name: "Máy cũ", kind: "may_iphone", qty: 1, status: "da_ban" }),
      mkProduct({ name: "Sạc dự phòng", qty: 1 }),
    ];
    expect(lowStockItems(products).map((p) => `${p.name}:${p.qty}`)).toEqual([
      "Sạc dự phòng:1",
      "Củ sạc:2",
      "Dây sạc:5",
    ]);
  });
});
