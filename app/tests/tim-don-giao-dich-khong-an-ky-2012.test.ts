// Đợt tim-don-giao-dich-khong-an-ky-2012 (20/12): anh lệnh "Sửa luôn tìm
// Đơn hàng/Giao dịch qua mọi kỳ" (nối đợt tìm phiếu 1200). Luật: query có
// nội dung → tìm toàn bộ dataset bất kể kỳ tháng/tuần/năm, nhóm + chip
// trạng thái vẫn lọc tường minh, tổng/KPI/đếm tính trên kết quả hiển thị
// với nhãn "Kết quả tìm kiếm · mọi kỳ"; query trống/trắng → lọc kỳ + tổng
// + nhãn y hệt 1200. Số mẫu tính tay trong từng ca. Dữ liệu mẫu, không thật.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  summarizeTransactionsHub,
  type CashEntry,
  type Order,
  type PeriodFilter,
} from "../shared/money-engine";

vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useRouter: () => ({}),
}));
vi.mock("react-native", () => ({
  Animated: { Value: class {}, timing: () => ({ start: () => undefined, stop: () => undefined }) },
  Dimensions: { get: () => ({ width: 412, height: 880 }) },
  Easing: { bezier: () => undefined },
  Modal: () => null,
  Platform: { OS: "web" },
  ScrollView: () => null,
  StyleSheet: { create: (s: unknown) => s },
  Text: () => null,
  TextInput: () => null,
  useWindowDimensions: () => ({ width: 412, height: 880 }),
  View: () => null,
}));
vi.mock("@/components/liquid-glass", () => ({
  GlassPressable: () => null,
  GlassSegmented: () => null,
  StaggerRise: () => null,
}));
vi.mock("@/components/dashboard-android", () => ({ CountUp: () => null }));
vi.mock("@/components/phone-frame", () => ({ useIsPhoneFrame: () => true }));
vi.mock("@/components/confirm-modal", () => ({ ConfirmModal: () => null }));
vi.mock("@/components/counter-mode-toggle", () => ({ CounterModeToggle: () => null }));
vi.mock("@/components/money-input", () => ({ MoneyInput: () => null }));
vi.mock("@/components/period-bar", () => ({ PeriodBar: () => null, ToastBanner: () => null }));
vi.mock("@/components/refresh-latest-button", () => ({ RefreshLatestButton: () => null }));
vi.mock("@/components/error-boundary", () => ({ ErrorBoundary: () => null }));
vi.mock("@/components/screen-container", () => ({
  ScreenContainer: () => null,
  useBottomInset: () => 0,
}));
vi.mock("@/lib/floating-nav", () => ({ contentBottomPadding: () => 0 }));
vi.mock("@/components/ui/icon-symbol", () => ({ IconSymbol: () => null }));
vi.mock("@/components/squircle-icon", () => ({ SquircleIcon: () => null }));
vi.mock("@/components/vietqr-modal", () => ({ VietQrModal: () => null }));
vi.mock("@/components/lumelle-ui", () => ({ LumelleHead: () => null, LumelleKpis: () => null }));
vi.mock("@/hooks/use-bank-payment-qr", () => ({ useBankPaymentQr: () => ({}) }));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/hooks/use-is-admin", () => ({ useIsAdmin: () => ({ isAdmin: true, roleLoaded: true }) }));
vi.mock("@/lib/clipboard", () => ({ copyText: async () => true }));
vi.mock("@/lib/counter-mode", () => ({ useShowCost: () => true }));
vi.mock("@/lib/store-provider", () => ({
  useStore: () => ({}),
  useStoreData: () => ({}),
  newIdemKey: () => "k",
}));

import {
  countRowsByGroup,
  filterOrderRows,
  orderSearchScopeRows,
  summarizeOrderGroups,
} from "../app/(tabs)/orders";
import { filterTransactionsHubRows } from "../app/(tabs)/transactions";

const DEC: PeriodFilter = { year: 2026, month: 12 };
const DEC_WEEK: PeriodFilter = {
  year: 2026, month: 12, mode: "week", weekStart: "2026-12-14", weekEnd: "2026-12-20",
};

// Dòng Đơn hàng mẫu (VM): A nợ T11 nhóm2, B thu đủ T12 nhóm2, C phụ kiện
// T11 nhóm1, D phụ kiện T12 tên khác, E thu đủ T11/2025 nhóm2, F hủy T11.
const mkRow = (o: Record<string, unknown>) => ({
  ref: "DH-X", customerName: "Khách Tìm Chung", customerPhone: "0900000001",
  originYmd: "2026-12-10", createdAt: 1, status: "paid", isPartialRefund: false,
  group: 2, total: 0, paidTotal: 0, balanceDue: 0, hasPhone: true,
  hasTicketLink: false, isTicketRow: false,
  kindCounts: { phu_kien: 0, cuong_luc: 0, sim: 0, dich_vu: 0 },
  items: [{ name: "iPhone 12" }],
  ...o,
});
const orderRows = [
  mkRow({ ref: "DH-NOV-DEBT", originYmd: "2026-11-15", status: "partial", total: 1_500_000, paidTotal: 1_000_000, balanceDue: 500_000 }),
  mkRow({ ref: "DH-DEC-PAID", originYmd: "2026-12-10", total: 2_000_000, paidTotal: 2_000_000 }),
  mkRow({ ref: "DH-NOV-ACC", originYmd: "2026-11-20", group: 1, hasPhone: false, total: 100_000, paidTotal: 100_000, items: [{ name: "Dây sạc" }], kindCounts: { phu_kien: 1, cuong_luc: 0, sim: 0, dich_vu: 0 } }),
  mkRow({ ref: "DH-DEC-OTHER", customerName: "Khách Khác", originYmd: "2026-12-11", group: 1, hasPhone: false, total: 200_000, paidTotal: 200_000, items: [{ name: "Dây sạc" }], kindCounts: { phu_kien: 1, cuong_luc: 0, sim: 0, dich_vu: 0 } }),
  mkRow({ ref: "DH-2025-PAID", originYmd: "2025-11-15", total: 700_000, paidTotal: 700_000 }),
  mkRow({ ref: "DH-NOV-CANCEL", originYmd: "2026-11-16", status: "cancelled", total: 900_000 }),
] as never[];

describe("R1/R3 Đơn hàng: tìm qua mọi kỳ, nhóm/chip lọc, tổng trên kết quả", () => {
  it("kỳ T12 + query → đơn T11 + T12 + năm 2025 nhóm 2, tổng tính tay", () => {
    const rows = filterOrderRows(orderRows, DEC, "Tìm Chung", "all", 2);
    expect(rows.map((r: { ref: string }) => r.ref)).toEqual([
      "DH-DEC-PAID", "DH-NOV-DEBT", "DH-2025-PAID",
    ]);
    const s = summarizeOrderGroups(rows as never[]);
    expect(s.g2.total).toBe(4_200_000);
    expect(s.g2.paid).toBe(3_700_000);
    expect(s.g2.debt).toBe(500_000);
    expect(s.total).toBe(4_200_000);
  });

  it("kỳ tuần T12 + query vẫn thấy đơn T11; nhóm 1 chỉ phụ kiện T11", () => {
    expect(
      filterOrderRows(orderRows, DEC_WEEK, "Tìm Chung", "all", 2).map((r: { ref: string }) => r.ref),
    ).toContain("DH-NOV-DEBT");
    const g1 = filterOrderRows(orderRows, DEC, "Tìm Chung", "all", 1);
    expect(g1.map((r: { ref: string }) => r.ref)).toEqual(["DH-NOV-ACC"]);
    expect(summarizeOrderGroups(g1 as never[]).g1.total).toBe(100_000);
    expect(summarizeOrderGroups(g1 as never[]).g1.debt).toBe(0);
  });

  it("chip trạng thái lọc tường minh khi tìm vượt kỳ", () => {
    expect(filterOrderRows(orderRows, DEC, "Tìm Chung", "paid", 2).map((r: { ref: string }) => r.ref))
      .toEqual(["DH-DEC-PAID", "DH-2025-PAID"]);
    expect(filterOrderRows(orderRows, DEC, "Tìm Chung", "partial", 2).map((r: { ref: string }) => r.ref))
      .toEqual(["DH-NOV-DEBT"]);
    expect(filterOrderRows(orderRows, DEC, "Tìm Chung", "cancelled", 2).map((r: { ref: string }) => r.ref))
      .toEqual(["DH-NOV-CANCEL"]);
  });

  it("số đếm chip theo phạm vi tìm kiếm + nhóm", () => {
    const scope = orderSearchScopeRows(orderRows, DEC, "Tìm Chung");
    expect(countRowsByGroup(scope as never[], 2)).toEqual({
      all: 3, paid: 2, partial: 1, partialRefund: 0, cancelled: 1, refunded: 0,
    });
    expect(countRowsByGroup(scope as never[], 1).all).toBe(1);
  });
});

describe("R4 Đơn hàng: query trống/trắng giữ kỳ y hệt 1200", () => {
  it("trống và chỉ khoảng trắng → chỉ đơn trong kỳ", () => {
    for (const q of ["", "   "]) {
      expect(filterOrderRows(orderRows, DEC, q, "all", 2).map((r: { ref: string }) => r.ref))
        .toEqual(["DH-DEC-PAID"]);
      expect(filterOrderRows(orderRows, DEC_WEEK, q, "all", 2)).toEqual([]);
      expect(countRowsByGroup(orderSearchScopeRows(orderRows, DEC, q) as never[], 2).all).toBe(1);
    }
  });
});

// Giao dịch: đơn thật qua summarizeTransactionsHub (lõi tiền thật).
const TS = 1796774400000;
const mkOrder = (o: Partial<Order>): Order => ({
  id: "o", ref: "DH", date: "2026-12-10", createdAt: TS,
  customerName: "Khách Tìm Chung", customerPhone: "0900000001",
  items: [{ productId: null, sku: "S", name: "iPhone 12", kind: "may_iphone", price: 0, cost: 0, qty: 1, imei: "", color: "" }],
  total: 0, method: "tien_mat", note: "", warrantyMonths: 0,
  touchWarranty: false, status: "paid", rev: 1, ...o,
} as Order);
const hubOrders = [
  mkOrder({ id: "o-nov", ref: "DH-NOV", date: "2026-11-15", status: "partial", total: 1_500_000,
    items: [{ productId: null, sku: "S", name: "iPhone 12", kind: "may_iphone", price: 1_500_000, cost: 900_000, qty: 1, imei: "", color: "" }] }),
  mkOrder({ id: "o-dec", ref: "DH-DEC", date: "2026-12-10", total: 2_000_000,
    items: [{ productId: null, sku: "S", name: "iPhone 13", kind: "may_iphone", price: 2_000_000, cost: 1_200_000, qty: 1, imei: "", color: "" }] }),
  mkOrder({ id: "o-acc", ref: "DH-ACC", date: "2026-11-20", customerName: "Khách Phụ Kiện", total: 100_000,
    items: [{ productId: null, sku: "S", name: "Dây sạc", kind: "phu_kien", price: 100_000, cost: 40_000, qty: 1, imei: "", color: "" }] }),
  mkOrder({ id: "o-cancel", ref: "DH-CANCEL", date: "2026-11-16", status: "cancelled", total: 900_000,
    items: [{ productId: null, sku: "S", name: "iPhone 11", kind: "may_iphone", price: 900_000, cost: 500_000, qty: 1, imei: "", color: "" }] }),
];
const hubCash: CashEntry[] = [
  { id: "c1", kind: "thu", amount: 1_000_000, method: "tien_mat", note: "", date: "2026-11-15", orderId: "o-nov", createdAt: TS },
  { id: "c2", kind: "thu", amount: 2_000_000, method: "tien_mat", note: "", date: "2026-12-10", orderId: "o-dec", createdAt: TS },
  { id: "c3", kind: "thu", amount: 100_000, method: "tien_mat", note: "", date: "2026-11-20", orderId: "o-acc", createdAt: TS },
];

describe("R2/R3 Giao dịch: hub mọi kỳ khi tìm, KPI trên kết quả, Sổ quỹ giữ kỳ", () => {
  it("không allPeriods (query trống) → hub kỳ T12 y hệt cũ", () => {
    const hub = summarizeTransactionsHub(hubOrders, [], hubCash, DEC, "collect");
    expect(hub.rows.map((r) => r.ref)).toEqual(["DH-DEC"]);
    expect(hub.total).toBe(2_000_000);
    expect(hub.cashCount).toBe(1);
  });

  it("allPeriods → đơn T11+T12 (bỏ hủy), cashCount Sổ quỹ vẫn theo kỳ T12", () => {
    const hub = summarizeTransactionsHub(hubOrders, [], hubCash, DEC, "collect", { allPeriods: true });
    expect(hub.rows.map((r) => r.ref).sort()).toEqual(["DH-ACC", "DH-DEC", "DH-NOV"]);
    expect(hub.total).toBe(3_600_000);
    expect(hub.paid).toBe(3_100_000);
    expect(hub.debt).toBe(500_000);
    expect(hub.cashCount).toBe(1);
  });

  it("lọc tìm + chip thu/nợ trên hub mọi kỳ, tổng KPI tính tay", () => {
    const hub = summarizeTransactionsHub(hubOrders, [], hubCash, DEC, "collect", { allPeriods: true });
    const found = filterTransactionsHubRows(hub.rows, "Tìm Chung", "all", true);
    expect(found.map((r) => r.ref).sort()).toEqual(["DH-DEC", "DH-NOV"]);
    expect(found.reduce((s, r) => s + r.total, 0)).toBe(3_500_000);
    expect(found.reduce((s, r) => s + r.paid, 0)).toBe(3_000_000);
    expect(found.reduce((s, r) => s + r.debt, 0)).toBe(500_000);
    expect(filterTransactionsHubRows(hub.rows, "Tìm Chung", "debt", true).map((r) => r.ref))
      .toEqual(["DH-NOV"]);
    expect(filterTransactionsHubRows(hub.rows, "Tìm Chung", "paid", true).map((r) => r.ref))
      .toEqual(["DH-DEC"]);
    // Màn rộng không chip thu/nợ: payFilter không lọc (hành vi cũ).
    expect(filterTransactionsHubRows(hub.rows, "Tìm Chung", "debt", false)).toHaveLength(2);
  });
});

describe("R3/R5 nhãn tìm kiếm + họ màn còn lại (source thật)", () => {
  const root = join(__dirname, "..");
  const read = (p: string) => readFileSync(join(root, p), "utf8");

  it("Đơn hàng + Giao dịch có nhãn mọi kỳ khi tìm, nhãn kỳ khi trống", () => {
    const orders = read("app/(tabs)/orders.tsx");
    const tx = read("app/(tabs)/transactions.tsx");
    expect(orders).toContain("Kết quả tìm kiếm · mọi kỳ");
    expect(orders).toContain("Tổng theo kỳ và bộ lọc đang hiển thị");
    expect(tx).toContain("Kết quả tìm kiếm · mọi kỳ");
    expect(tx).toContain("Theo kỳ và bộ lọc đang hiển thị");
    expect(tx).toContain("allPeriods: searching");
  });

  it("Khách hàng tìm toàn thời gian (allCustomers, không lọc kỳ)", () => {
    const customers = read("app/(tabs)/customers.tsx");
    expect(customers).toContain("matchesSearch(`${c.name} ${c.phone} ${c.note}`, query)");
    expect(customers).not.toContain("inPeriodYmd");
  });

  it("Sổ quỹ không có ô tìm danh sách (chỉ form ghi thu/chi tay)", () => {
    const cashbook = read("app/(tabs)/cashbook.tsx");
    expect(cashbook).not.toContain("matchesSearch");
    expect(cashbook).not.toContain("Tìm mã");
    expect(cashbook).toContain('testID="manual-cash-date"');
  });

  it("shared/server money-engine giống hệt nhau (một luật một implementation)", () => {
    expect(read("shared/money-engine.ts")).toBe(read("server/money-engine.ts"));
  });
});
