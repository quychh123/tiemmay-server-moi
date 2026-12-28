/**
 * ghi-chu-2-che-do-1012.test.ts — Dòng ghi chú khi 2 chế độ Sổ quỹ cho số
 * giống nhau (10/12, PLAN ~/workspace/build/them-ghi-chu-2-che-do-1012/).
 *
 * Ghi chú (Y NGUYÊN): "Tháng này 2 chế độ giống nhau vì chưa có khoản thu lệch tháng."
 * Chỉ hiện ngay dưới thanh 2 nút chuyển chế độ, khi kỳ là 1 tháng cụ thể và
 * 6 số thẻ tóm tắt (đầu kỳ / thu / chi / cuối kỳ / vốn / lời) của 2 mode
 * (collect + order) giống hệt nhau. Kỳ "Cả năm" không hiện dù 2 mode bằng nhau.
 *
 * Fixture: TỔNG HỢP, neo đúng 6 số màn hình thật T12/2026 (PLAN §4: đầu kỳ
 * 11.110.000đ, Thu 1.990.000đ, Chi 0đ, Cuối kỳ 13.100.000đ, Vốn 846.500đ,
 * Lời 1.143.500đ, 6 dòng) + ca Ron lệch tháng (collect Thu T12 3.490.000đ,
 * order Thu T12 1.990.000đ, order Đầu kỳ 12.610.000đ, Cuối kỳ 2 bên
 * 14.600.000đ). KHÔNG phải bản sao byte của file sao lưu 09:08 (file đó
 * chưa có DH0121 120.000đ 10/12 và còn cặp thu gốc/chi hoàn DHMX mà màn
 * hình 22:16 không còn hiện); vốn 2 đơn dựng theo số cần neo (đơn 80k
 * vốn 13.000đ, DHMX4B27 vốn 50.000đ). debtTotal không nằm trong 6 số so
 * nên không assert (fixture tổng hợp cho 200.000đ, số thật 1.700.000đ).
 *
 * Đối chứng âm (T4): test import helper thật từ cashbook.tsx — code cũ
 * không export cashbookModeSummariesEqual/shouldShowModesEqualNote và
 * source chưa có chữ ghi chú → import/assert FAIL trên code cũ.
 */
import { describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  computeCashbookSummary,
  type CashEntry,
  type CashbookSummary,
  type Order,
  type PeriodFilter,
  type RepairTicket,
} from "../shared/money-engine";

// cashbook.tsx là màn React Native — mock mọi import UI/hook, chỉ giữ
// money-engine thật (helper thuần cần kiểm nằm cùng file màn).
// Đợt v2.0: orders.tsx/cashbook.tsx chép mã bằng expo-clipboard — không mock thì chuỗi expo kéo __DEV__ vào test.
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
vi.mock("@/components/confirm-modal", () => ({ ConfirmModal: () => null }));
vi.mock("@/components/counter-mode-toggle", () => ({ CounterModeToggle: () => null }));
vi.mock("@/components/money-input", () => ({ MoneyInput: () => null }));
vi.mock("@/components/period-bar", () => ({ PeriodBar: () => null, ToastBanner: () => null }));
vi.mock("@/components/screen-container", () => ({
  ScreenContainer: () => null,
  useBottomInset: () => 0,
}));
vi.mock("@/components/liquid-glass", () => ({ GlassPressable: () => null, GlassSegmented: () => null }));
vi.mock("@/components/phone-frame", () => ({ useIsPhoneFrame: () => true }));
vi.mock("@/lib/clipboard", () => ({ copyText: vi.fn(async () => true) }));
vi.mock("@/lib/floating-nav", () => ({ contentBottomPadding: () => 0 }));
vi.mock("@/components/admin-only-gate", () => ({ AdminOnlyGate: () => null }));
vi.mock("@/components/ui/icon-symbol", () => ({ IconSymbol: () => null }));
vi.mock("@/components/squircle-icon", () => ({ SquircleIcon: () => null }));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/hooks/use-is-admin", () => ({ useIsAdmin: () => ({ isAdmin: true, roleLoaded: true }) }));
vi.mock("@/lib/counter-mode", () => ({ useShowCost: () => true }));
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


import {
  cashbookModeSummariesEqual,
  shouldShowModesEqualNote,
} from "../app/(tabs)/cashbook";

const TS = 1796774400000; // 2026-12-09
const DEC: PeriodFilter = { year: 2026, month: 12 };
const ALL_YEAR: PeriodFilter = { year: 2026, month: "all" };
const NOTE = "Tháng này 2 chế độ giống nhau vì chưa có khoản thu lệch tháng.";

function mkOrder(id: string, ref: string, date: string, price: number, cost: number, name = "Món"): Order {
  return {
    id,
    ref,
    date,
    createdAt: TS,
    customerName: "Khách mẫu",
    customerPhone: "0900000001",
    items: [{ productId: `p_${id}`, sku: ref, name, kind: "phu_kien", price, cost, qty: 1, imei: "", color: "" }],
    total: price,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status: "paid",
    rev: 1,
  };
}

function mkCash(id: string, amount: number, date: string, note: string, extra: Partial<CashEntry> = {}): CashEntry {
  return { id, kind: "thu", amount, method: "tien_mat", note, date, createdAt: TS, ...extra };
}

function mkTicket(id: string, returnDate: string, price: number, costTotal: number, customerName: string): RepairTicket {
  return {
    id,
    date: returnDate,
    createdAt: TS,
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName,
    customerPhone: "0900000002",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [{ id: "tp1", name: "Màn hình GX + Pin", cost: costTotal, sale: price, productId: null, src: "manual" }],
    laborFee: 0,
    costTotal,
    price,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate,
    paidAt: null,
    method: "tien_mat",
    rev: 1,
  };
}

/** Dataset T12/2026: đầu kỳ 11.110.000đ (1 đơn tháng 11) + 6 dòng T12. */
function decDataset(): { orders: Order[]; tickets: RepairTicket[]; cash: CashEntry[] } {
  const orders = [
    mkOrder("o_pre", "DH-PRE", "2026-11-30", 11_110_000, 0, "Hàng tháng 11"),
    mkOrder("o_dh0121", "DH0121", "2026-12-10", 120_000, 47_000),
    mkOrder("o_dh0120", "DH0120", "2026-12-09", 40_000, 6_500, "IP 6 - XR"),
    mkOrder("o_80k", "DHMXCXWR", "2026-12-07", 80_000, 13_000, "IP 6 - XR"),
    mkOrder("o_dhmx", "DHMX", "2026-12-01", 100_000, 30_000, "USB-C lightning"),
    mkOrder("o_dhmx4b27", "DHMX4B27", "2026-12-01", 150_000, 50_000, "Sim Viettel"),
  ];
  const tickets = [mkTicket("tk_544952db60c3", "2026-12-07", 1_700_000, 700_000, "Bé Nhung")];
  const cash = [
    mkCash("c_pre", 11_110_000, "2026-11-30", "Bán hàng tháng 11", { orderId: "o_pre" }),
    mkCash("c_dh0121", 120_000, "2026-12-10", "Bán hàng · DH0121", { orderId: "o_dh0121" }),
    mkCash("c_dh0120", 40_000, "2026-12-09", "Bán hàng · DH0120", { orderId: "o_dh0120" }),
    mkCash("c_nhung", 1_500_000, "2026-12-07", "Thu công nợ phiếu Iphone 12", {
      ticketId: "tk_544952db60c3",
      ticketPaymentId: "tp_nhung",
    }),
    mkCash("c_80k", 80_000, "2026-12-07", "Đơn DHMXCXWR", { orderId: "o_80k" }),
    mkCash("c_dhmx", 100_000, "2026-12-01", "Đơn DHMX", { orderId: "o_dhmx" }),
    mkCash("c_dhmx4b27", 150_000, "2026-12-01", "Đơn DHMX4B27", { orderId: "o_dhmx4b27" }),
  ];
  return { orders, tickets, cash };
}

function sixNumbers(s: CashbookSummary) {
  return {
    openingBalance: s.openingBalance,
    thu: s.thu,
    chiCash: s.chiCash,
    endBalance: s.endBalance,
    vonBan: s.vonBan,
    profitNet: s.profitNet,
  };
}

describe("ghi chú 2 chế độ Sổ quỹ giống nhau (10/12)", () => {
  it("T1 — T12 hiện tại: 2 mode cho cùng 6 số thật → helper giống nhau → ghi chú HIỆN", () => {
    const { orders, tickets, cash } = decDataset();
    const collect = computeCashbookSummary(orders, tickets, cash, DEC, "collect");
    const order = computeCashbookSummary(orders, tickets, cash, DEC, "order");

    // 6 số khớp màn hình thật T12/2026 (PLAN §4), cả 2 mode.
    const expected = {
      openingBalance: 11_110_000,
      thu: 1_990_000,
      chiCash: 0,
      endBalance: 13_100_000,
      // Luật lãi tỷ lệ 17/12: vốn phiếu Nhung 700.000×1.500.000/1.700.000
      // ≈617.648 + vốn đơn 146.500 = 764.148; lời = thu − vốn.
      vonBan: 764_148,
      profitNet: 1_225_852,
    };
    expect(sixNumbers(collect)).toEqual(expected);
    expect(sixNumbers(order)).toEqual(expected);
    expect(collect.entries).toHaveLength(6);
    expect(order.entries).toHaveLength(6);

    expect(cashbookModeSummariesEqual(collect, order)).toBe(true);
    expect(shouldShowModesEqualNote(DEC, collect, order)).toBe(true);
  });

  it("T2 — Ca Ron lệch tháng: thu 15/12 cho phiếu trả máy 20/11 → 2 mode khác nhau → ghi chú ẨN", () => {
    const { orders, tickets, cash } = decDataset();
    const ron = mkTicket("tk_031852ec481b", "2026-11-20", 1_500_000, 1_040_000, "Ron");
    const cashRon = [
      ...cash,
      mkCash("c_ron", 1_500_000, "2026-12-15", "Thu công nợ phiếu Ron", {
        ticketId: "tk_031852ec481b",
        ticketPaymentId: "tp_ron",
      }),
    ];
    const collect = computeCashbookSummary(orders, [...tickets, ron], cashRon, DEC, "collect");
    const order = computeCashbookSummary(orders, [...tickets, ron], cashRon, DEC, "order");

    // Số tách đúng PLAN §4.
    expect(collect.thu).toBe(3_490_000);
    expect(order.thu).toBe(1_990_000);
    expect(order.openingBalance).toBe(12_610_000);
    expect(collect.openingBalance).toBe(11_110_000);
    expect(collect.endBalance).toBe(14_600_000);
    expect(order.endBalance).toBe(14_600_000);

    expect(cashbookModeSummariesEqual(collect, order)).toBe(false);
    expect(shouldShowModesEqualNote(DEC, collect, order)).toBe(false);
  });

  it("T3 — Kỳ Cả năm: dù 2 mode bằng nhau vẫn ẨN ghi chú (chữ nói Tháng này)", () => {
    const { orders, tickets, cash } = decDataset();
    const collect = computeCashbookSummary(orders, tickets, cash, ALL_YEAR, "collect");
    const order = computeCashbookSummary(orders, tickets, cash, ALL_YEAR, "order");

    // Đối chứng: cả năm 2 mode vốn đã bằng nhau theo luật (tổng toàn thời gian).
    expect(cashbookModeSummariesEqual(collect, order)).toBe(true);
    // Nhưng cổng kỳ chặn: không hiện ghi chú ở kỳ cả năm.
    expect(shouldShowModesEqualNote(ALL_YEAR, collect, order)).toBe(false);
  });

  it("T5 — Source thật: chữ ghi chú phụ đã xoá (MODES_EQUAL_NOTE rỗng) + testID + vị trí ngay dưới thanh mode, trước hero panel", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "app", "(tabs)", "cashbook.tsx"), "utf8");
    // Dòng chữ phụ giải thích đã bị xoá khỏi UI (luật xoá chữ phụ);
    // helper/testID giữ nguyên, render chuỗi rỗng.
    expect(src).not.toContain(NOTE);
    expect(src).toMatch(/MODES_EQUAL_NOTE =\s*"";/);
    expect(src).toContain('testID="modes-equal-note"');
    // Vị trí render: testID nằm sau nút "Theo ngày đơn / phiếu gốc", trước hero panel.
    // (Chuỗi NOTE chỉ xuất hiện 1 lần ở hằng MODES_EQUAL_NOTE đầu file; JSX
    // render qua hằng đó nên vị trí kiểm bằng testID.)
    const renderIdx = src.indexOf('testID="modes-equal-note"');
    const modeBtnIdx = src.indexOf("Theo ngày đơn / phiếu gốc");
    const heroIdx = src.indexOf("{summary ? (");
    expect(modeBtnIdx).toBeGreaterThan(-1);
    expect(heroIdx).toBeGreaterThan(-1);
    expect(renderIdx).toBeGreaterThan(modeBtnIdx);
    expect(renderIdx).toBeLessThan(heroIdx);
    // Không đụng money-engine / luật tiền: file test này không import gì khác.
    expect(src).toContain("cashbookModeSummariesEqual");
    expect(src).toContain("shouldShowModesEqualNote");
  });
});
