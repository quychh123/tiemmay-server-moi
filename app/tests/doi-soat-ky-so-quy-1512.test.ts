/**
 * doi-soat-ky-so-quy-1512.test.ts — Mockup Manus "Sổ quỹ → Đối soát kỳ"
 * (anh chốt "Ok làm đi" tối 15/12, gộp đợt sửa nợ Việc cần làm).
 *
 * Thẻ chính Sổ quỹ gọn: Số dư hiện tại / Thu / Chi / Lời / Còn nợ, ẩn
 * Đầu kỳ/Cuối kỳ; nút "Đối soát kỳ" mở sheet Đầu kỳ + phát sinh
 * Thu/Chi/Hoàn + Cuối kỳ, công thức tự tính từ computeCashbookSummary
 * sẵn có ở cả 2 chế độ (Tiền vào két + Theo đơn gốc). Không chép số mẫu
 * mockup, không chốt kỳ/khóa/audit, không tách số dư tiền mặt-CK.
 *
 * Chi trong thẻ chính + sheet = chi KHÔNG gồm hoàn (Hoàn tách riêng như
 * mockup: Cuối kỳ = Đầu kỳ + Thu − Chi − Hoàn); chi + hoàn phải bằng
 * đúng summary.chiCash của engine, không trừ đôi.
 *
 * Đối chứng âm: helper cashbookReconcile/cashbookPeriodLabel + testID
 * thẻ chính/sheet chưa có trên cây trước bổ sung → FAIL; PASS sau.
 */
import { describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  computeCashbookSummary,
  type CashEntry,
  type Order,
  type PeriodFilter,
} from "../shared/money-engine";

vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => undefined),
  getStringAsync: vi.fn(async () => ""),
}));
vi.mock("react-native", () => ({
  Modal: () => null,
  Platform: { OS: "web", select: (spec: Record<string, unknown>) => spec.web ?? spec.default },
  Pressable: () => null,
  ScrollView: () => null,
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  Text: () => null,
  TextInput: () => null,
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  View: () => null,
}));
vi.mock("@/components/liquid-glass", () => ({ GlassPressable: () => null, GlassSegmented: () => null }));
vi.mock("@/components/phone-frame", () => ({ useIsPhoneFrame: () => true }));
vi.mock("@/components/confirm-modal", () => ({ ConfirmModal: () => null }));
vi.mock("@/components/counter-mode-toggle", () => ({ CounterModeToggle: () => null }));
vi.mock("@/components/money-input", () => ({ MoneyInput: () => null }));
vi.mock("@/components/period-bar", () => ({ PeriodBar: () => null, ToastBanner: () => null }));
vi.mock("@/components/screen-container", () => ({
  ScreenContainer: () => null,
  useBottomInset: () => 0,
}));
vi.mock("@/components/admin-only-gate", () => ({ AdminOnlyGate: () => null }));
vi.mock("@/components/ui/icon-symbol", () => ({ IconSymbol: () => null }));
vi.mock("@/components/squircle-icon", () => ({ SquircleIcon: () => null }));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/lib/clipboard", () => ({ copyText: vi.fn(async () => true) }));
vi.mock("@/lib/counter-mode", () => ({ useShowCost: () => true }));
vi.mock("@/lib/floating-nav", () => ({ contentBottomPadding: () => 0 }));
vi.mock("@/lib/store-provider", () => ({ useStore: () => ({}) }));
// Cashbook thêm import UI mới (expo-router/V45/Robot 25-28/12) — mock hết
// chuỗi UI để test chỉ nạp helper thuần + money-engine thật; không mock
// thì chuỗi expo-router thật kéo lỗi cú pháp 'typeof' vào suite.
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ navigate: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/components/v45-ui", () => ({
  V45: {},
  V45Head: () => null,
  V45Icon: () => null,
  V45Kpis: () => null,
  V45PrimaryButton: () => null,
  V45_PRIMARY_GRADIENT: ["#000", "#000"],
}));
vi.mock("@/lib/obsidian", () => ({
  OBSIDIAN: { secondary: "#000000" },
  OBSIDIAN_FORM: {},
}));
vi.mock("@/constants/theme", () => ({ SchemeColors: {} }));
vi.mock("@/lib/summary-cache", () => ({
  cachedSummary: (_k: string, fn: () => unknown) => fn(),
  periodCacheKey: () => "",
}));
vi.mock("@/features/ai-bot/robot-draft-store", () => ({
  subscribeRobotPendingAction: () => () => undefined,
  takeRobotPendingAction: () => null,
}));
vi.mock("@/features/ai-bot/robot-intent", () => ({
  buildRobotCashNote: () => "",
}));


import { cashbookPeriodLabel, cashbookReconcile } from "../app/(tabs)/cashbook";

const TS = 1796774400000; // 2026-12-09
const NOV: PeriodFilter = { year: 2026, month: 11 };
const DEC: PeriodFilter = { year: 2026, month: 12 };
const JAN: PeriodFilter = { year: 2027, month: 1 };

function mkOrder(id: string, date: string, price: number, cost: number, status: Order["status"]): Order {
  return {
    id,
    ref: id.toUpperCase(),
    date,
    createdAt: TS,
    customerName: "Khách mẫu",
    customerPhone: "0900000001",
    items: [
      { productId: `p_${id}`, sku: id, name: "Máy mẫu", kind: "may_iphone", price, cost, qty: 1, imei: "", color: "" },
    ],
    total: price,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status,
    rev: 1,
  };
}

function mkCash(id: string, kind: "thu" | "chi", amount: number, date: string, extra: Partial<CashEntry> = {}): CashEntry {
  return { id, kind, amount, method: "tien_mat", note: id, date, createdAt: TS, ...extra };
}

/**
 * Fixture lệch tháng + hoàn + chi tay + nợ:
 * - Đơn T11 3.000.000đ: thu 2.000.000đ T11, thu nợ 1.000.000đ T12.
 * - Đơn T12 1.000.000đ: thu 700.000đ → còn nợ 300.000đ.
 * - Đơn T11 500.000đ thu đủ T11, hoàn 1 phần 200.000đ T12.
 * - Chi tay 100.000đ T11 + 150.000đ T12; thu tay 50.000đ T01/2027
 *   (để Số dư hiện tại toàn thời gian khác Cuối kỳ T12).
 */
function dataset(): { orders: Order[]; cash: CashEntry[] } {
  const orders = [
    mkOrder("o_nov", "2026-11-10", 3_000_000, 1_000_000, "paid"),
    mkOrder("o_dec", "2026-12-05", 1_000_000, 400_000, "partial"),
    { ...mkOrder("o_hoan", "2026-11-20", 500_000, 200_000, "paid"), refundAmount: 200_000, returnedItemAmount: 200_000 },
  ];
  const cash = [
    mkCash("c_nov_1", "thu", 2_000_000, "2026-11-10", { orderId: "o_nov" }),
    mkCash("c_nov_2", "thu", 1_000_000, "2026-12-15", { orderId: "o_nov" }),
    mkCash("c_dec", "thu", 700_000, "2026-12-05", { orderId: "o_dec" }),
    mkCash("c_hoan_thu", "thu", 500_000, "2026-11-20", { orderId: "o_hoan" }),
    mkCash("c_hoan_chi", "chi", 200_000, "2026-12-08", { orderId: "o_hoan" }),
    mkCash("c_chi_nov", "chi", 100_000, "2026-11-25", { category: "operating" }),
    mkCash("c_chi_dec", "chi", 150_000, "2026-12-06", { category: "operating" }),
    mkCash("c_thu_jan", "thu", 50_000, "2027-01-03", { category: "other" }),
  ];
  return { orders, cash };
}

const src = fs.readFileSync(path.join(__dirname, "../app/(tabs)/cashbook.tsx"), "utf8");

describe("Đối soát kỳ Sổ quỹ (mockup Manus 15/12)", () => {
  it("Tiền vào két T12: Đầu + Thu − Chi − Hoàn = Cuối, Chi tách Hoàn không trừ đôi", () => {
    const { orders, cash } = dataset();
    const s = computeCashbookSummary(orders, [], cash, DEC, "collect");
    const r = cashbookReconcile(s);
    expect(r.openingBalance).toBe(2_400_000);
    expect(r.thu).toBe(1_700_000);
    expect(r.chi).toBe(150_000);
    expect(r.hoan).toBe(200_000);
    expect(r.chi + r.hoan).toBe(s.chiCash);
    expect(r.phatSinh).toBe(1_350_000);
    expect(r.endBalance).toBe(3_750_000);
    expect(r.openingBalance + r.thu - r.chi - r.hoan).toBe(r.endBalance);
    // Số dư hiện tại = toàn thời gian (gồm thu T01/2027), khác Cuối kỳ T12.
    expect(r.currentBalance).toBe(3_800_000);
    expect(r.currentBalance).toBe(s.allTimeBalance);
    expect(r.debtTotal).toBe(300_000);
    expect(r.profitNet).toBe(s.profitNet);
  });

  it("Theo đơn gốc T12: hoàn/thu nợ gán tháng làm việc, Cuối kỳ vẫn khớp Tiền vào két", () => {
    const { orders, cash } = dataset();
    const sOrder = computeCashbookSummary(orders, [], cash, DEC, "order");
    const r = cashbookReconcile(sOrder);
    expect(r.openingBalance).toBe(3_200_000);
    expect(r.thu).toBe(700_000);
    expect(r.chi).toBe(150_000);
    expect(r.hoan).toBe(0);
    expect(r.phatSinh).toBe(550_000);
    expect(r.endBalance).toBe(3_750_000);
    expect(r.openingBalance + r.thu - r.chi - r.hoan).toBe(r.endBalance);
    expect(r.currentBalance).toBe(3_800_000);
    expect(r.debtTotal).toBe(300_000);
  });

  it("chuyển tháng nối số: Cuối kỳ tháng trước = Đầu kỳ tháng sau, cả 2 chế độ", () => {
    const { orders, cash } = dataset();
    for (const mode of ["collect", "order"] as const) {
      const nov = cashbookReconcile(computeCashbookSummary(orders, [], cash, NOV, mode));
      const dec = cashbookReconcile(computeCashbookSummary(orders, [], cash, DEC, mode));
      const jan = cashbookReconcile(computeCashbookSummary(orders, [], cash, JAN, mode));
      expect(dec.openingBalance).toBe(nov.endBalance);
      expect(jan.openingBalance).toBe(dec.endBalance);
      // Số dư hiện tại không đổi theo kỳ đang xem.
      expect(nov.currentBalance).toBe(dec.currentBalance);
      expect(jan.currentBalance).toBe(dec.currentBalance);
    }
  });

  it("nhãn kỳ trong sheet đúng kỳ đang xem (tháng / toàn năm / tuần)", () => {
    expect(cashbookPeriodLabel(DEC)).toBe("Tháng 12/2026");
    expect(cashbookPeriodLabel({ year: 2026, month: "all" })).toBe("Toàn năm 2026");
    expect(
      cashbookPeriodLabel({ year: 2026, month: 12, mode: "week", weekStart: "2026-12-14", weekEnd: "2026-12-20" }),
    ).toBe("14/12/2026 – 20/12/2026");
  });

  it("thẻ chính gọn 5 số + nút Đối soát kỳ, không còn Đầu kỳ/Cuối kỳ", () => {
    // Thẻ chính nay 2 nhánh: Windows V45Kpis (testID dạng object) + phone
    // cashbook-main-card — slice từ hero {summary ? ( bao cả hai.
    const start = src.indexOf("{summary ? (");
    const end = src.indexOf("Chi tiết sổ cái");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const main = src.slice(start, end);
    for (const label of ["SỐ DƯ HIỆN TẠI", "THU TRONG KỲ", "CHI TRONG KỲ", "LỜI RÒNG SAU CHI", "CÒN NỢ", "Đối soát kỳ"]) {
      expect(main).toContain(label);
    }
    for (const tid of [
      "cashbook-current-balance",
      "cashbook-thu",
      "cashbook-chi",
      "cashbook-profit",
      "cashbook-debt",
      "cashbook-reconcile-open",
    ]) {
      // Phone: testID="..." ; Windows V45Kpis: testID: "..." trong items.
      expect(main).toContain(`"${tid}"`);
    }
    expect(main).not.toContain("ĐẦU KỲ");
    expect(main).not.toContain("CUỐI KỲ");
    expect(main).not.toContain("Đầu kỳ");
    expect(main).not.toContain("Cuối kỳ");
    // Không tách số dư tiền mặt/chuyển khoản trên thẻ chính (code chưa có).
    expect(main).not.toContain("THU TIỀN MẶT");
    expect(main).not.toContain("THU CHUYỂN KHOẢN");
  });

  it("sheet Đối soát kỳ đủ Đầu/phát sinh Thu-Chi-Hoàn/Cuối + công thức, giữ Chi tiền lẻ", () => {
    const start = src.indexOf('testID="cashbook-reconcile-sheet"');
    expect(start).toBeGreaterThan(-1);
    const sheet = src.slice(start, src.indexOf("const styles"));
    for (const label of [
      "Đối soát kỳ",
      "Số dư đầu kỳ",
      "Phát sinh trong kỳ",
      "Số dư cuối kỳ",
      "Cuối kỳ = Đầu kỳ + Thu − Chi − Hoàn",
      "CHI TIỀN LẺ",
    ]) {
      expect(sheet).toContain(label);
    }
    for (const tid of [
      "cashbook-reconcile-opening",
      "cashbook-reconcile-phatsinh",
      "cashbook-reconcile-thu",
      "cashbook-reconcile-chi",
      "cashbook-reconcile-hoan",
      "cashbook-reconcile-ending",
      "cashbook-reconcile-formula",
      "cashbook-reconcile-close",
      "cashbook-chi-tien-le",
    ]) {
      // stepRow/detailRow nhận testID qua tham số rồi gắn testID={testID}.
      expect(sheet).toContain(`"${tid}"`);
    }
    // Số trong sheet lấy từ helper đối soát của summary đang xem, không số mẫu.
    expect(sheet).toContain("cashbookReconcile(summary)");
  });

  it("không chép số mẫu mockup, không chốt kỳ/khóa/audit, SALES vẫn bị cổng ADMIN chặn", () => {
    for (const sample of ["26.750.000", "18.450.000", "12.000.000", "14.750.000", "18.250.000", "8.500.000"]) {
      expect(src).not.toContain(sample);
    }
    expect(src).not.toContain("Chốt kỳ");
    expect(src).not.toContain("Mở đối soát kỳ");
    // Toàn màn (thẻ chính + sheet + Lời) nằm trong AdminOnlyGate sẵn có.
    expect(src).toContain("<AdminOnlyGate>");
    expect(src.indexOf("<AdminOnlyGate>")).toBeLessThan(src.indexOf('testID="cashbook-main-card"'));
    expect(src.indexOf('testID="cashbook-reconcile-sheet"')).toBeLessThan(src.lastIndexOf("</AdminOnlyGate>"));
    // Lời vẫn gate showCost (chế độ quầy giấu vốn/lãi như cũ).
    const main = src.slice(src.indexOf("{summary ? ("), src.indexOf("Chi tiết sổ cái"));
    expect(main).toContain("showCost");
  });
});
