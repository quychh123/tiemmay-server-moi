// Đợt tim-phieu-khong-an-ky-2012 (20/12): anh duyệt “Sửa để tìm phiếu
// không bị ẩn theo kỳ”. Ca thật: phiếu O Sen iPhone 11 nhận 30/11/2026,
// Đang sửa, 0đ, chưa trả máy; kỳ tháng 12 tìm không thấy vì repairs.tsx
// lọc kỳ trước query. Luật mới: query có nội dung → tìm toàn bộ dataset
// bất kể kỳ; query trống → giữ nguyên lọc kỳ; chip trạng thái vẫn lọc.
import { describe, expect, it, vi } from "vitest";
import type { PeriodFilter, RepairTicket } from "../shared/money-engine";

// repairs.tsx là màn React Native — mock import UI/hook, giữ money-engine
// thật (hàm lọc thuần nằm cùng file màn, mẫu orders.tsx).
vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
  useRouter: () => ({}),
}));
vi.mock("react-native", () => ({
  Modal: () => null,
  Platform: { OS: "web" },
  ScrollView: () => null,
  StyleSheet: { create: (s: unknown) => s },
  Text: () => null,
  TextInput: () => null,
  Dimensions: { get: () => ({ width: 412, height: 880 }) },
  useWindowDimensions: () => ({ width: 412, height: 880 }),
  View: () => null,
}));
vi.mock("@/components/liquid-glass", () => ({ GlassPressable: () => null, StaggerRise: () => null }));
vi.mock("@/components/dashboard-android", () => ({ CountUp: () => null }));
vi.mock("@/components/confirm-modal", () => ({ ConfirmModal: () => null }));
vi.mock("@/components/counter-mode-toggle", () => ({ CounterModeToggle: () => null }));
vi.mock("@/components/money-input", () => ({ MoneyInput: () => null }));
vi.mock("@/components/period-bar", () => ({ PeriodBar: () => null, ToastBanner: () => null }));
vi.mock("@/components/refresh-latest-button", () => ({ RefreshLatestButton: () => null }));
vi.mock("@/components/repairs-form-native", () => ({ RepairsFormNative: () => null, RepairsFormFooter: () => null }));
vi.mock("@/components/repairs-form-web", () => ({ RepairsFormWeb: () => null }));
vi.mock("@/components/repairs-form-summary", () => ({ validateTicketDraft: () => null }));
vi.mock("@/components/screen-container", () => ({ ScreenContainer: () => null, useBottomInset: () => 0 }));
vi.mock("@/lib/floating-nav", () => ({ contentBottomPadding: () => 0 }));
vi.mock("@/components/squircle-icon", () => ({ SquircleIcon: () => null }));
vi.mock("@/components/lumelle-ui", () => ({ LumelleHead: () => null, lumelleCard: () => ({}) }));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/hooks/use-is-admin", () => ({ useIsAdmin: () => ({ isAdmin: true }) }));
vi.mock("@/lib/counter-mode", () => ({ useShowCost: () => true }));
vi.mock("@/lib/error-message", () => ({ toVietnameseErrorMessage: () => "" }));
vi.mock("@/lib/store-provider", () => ({ useStore: () => ({}), newIdemKey: () => "k" }));

import { filterRepairTickets } from "../app/(tabs)/repairs";

const mk = (o: Partial<RepairTicket>): RepairTicket =>
  ({
    id: "t", date: "2026-12-10", createdAt: 1, status: "dang_sua",
    model: "iPhone 12", imei: "", color: "", customerName: "Khách Tháng 12",
    customerPhone: "", intake: "", note: "", partsNote: "", unlockPassword: "",
    conditionTags: [], accessories: [], parts: [], laborFee: 0, costTotal: 0,
    price: 0, warrantyMonths: 0, warrantyUntil: null, returnDate: null,
    paidAt: null, method: "tien_mat",
    ...o,
  }) as RepairTicket;

// Ca thật O Sen + phiếu tháng 12 + phiếu năm khác cùng tên gần giống.
const oSen = mk({
  id: "t-osen", date: "2026-11-30", createdAt: 10, status: "dang_sua",
  model: "iPhone 11", customerName: "O Sen", price: 0,
});
const thang12 = mk({ id: "t-t12", date: "2026-12-10", createdAt: 20 });
const namKhac = mk({
  id: "t-2025", date: "2025-06-15", createdAt: 5, status: "sua_xong",
  model: "iPhone 11", customerName: "O Sen Cũ",
});
const ALL = [oSen, thang12, namKhac];
const DEC: PeriodFilter = { year: 2026, month: 12 };
const WEEK_DEC: PeriodFilter = {
  year: 2026, month: 12, mode: "week", weekStart: "2026-12-14", weekEnd: "2026-12-20",
};
const ids = (rows: RepairTicket[]) => rows.map((t) => t.id);

describe("tìm phiếu không bị ẩn theo kỳ 20/12", () => {
  it("R1 kỳ tháng 12/2026 tìm “O Sen” hiện phiếu 30/11 (và phiếu cùng tên năm khác)", () => {
    expect(ids(filterRepairTickets(ALL, DEC, "O Sen", "all"))).toEqual(["t-osen", "t-2025"]);
  });

  it("R1 kỳ một tuần tháng 12 tìm “O Sen” vẫn hiện phiếu 30/11", () => {
    expect(ids(filterRepairTickets(ALL, WEEK_DEC, "O Sen", "all"))).toContain("t-osen");
  });

  it("R1 kỳ cả năm 2025 / tháng khác tìm “O Sen” vẫn hiện phiếu 30/11/2026", () => {
    expect(ids(filterRepairTickets(ALL, { year: 2025, month: "all" }, "O Sen", "all"))).toContain("t-osen");
    expect(ids(filterRepairTickets(ALL, { year: 2027, month: 1 }, "  O Sen  ", "all"))).toContain("t-osen");
  });

  it("R2 query trống: danh sách giữ nguyên theo kỳ tháng 12 (chỉ phiếu tháng 12)", () => {
    expect(ids(filterRepairTickets(ALL, DEC, "", "all"))).toEqual(["t-t12"]);
  });

  it("R2 query chỉ khoảng trắng = trống: vẫn theo kỳ, không bung toàn bộ", () => {
    expect(ids(filterRepairTickets(ALL, DEC, "   ", "all"))).toEqual(["t-t12"]);
    expect(ids(filterRepairTickets(ALL, WEEK_DEC, "", "all"))).toEqual([]);
  });

  it("R3 chip trạng thái lọc tường minh khi tìm vượt kỳ", () => {
    expect(ids(filterRepairTickets(ALL, DEC, "O Sen", "dang_sua"))).toEqual(["t-osen"]);
    expect(ids(filterRepairTickets(ALL, DEC, "O Sen", "sua_xong"))).toEqual(["t-2025"]);
    expect(ids(filterRepairTickets(ALL, DEC, "O Sen", "da_tra"))).toEqual([]);
  });

  it("R1/R3 tìm theo model vượt kỳ + chip khớp", () => {
    expect(ids(filterRepairTickets(ALL, DEC, "iPhone 11", "all"))).toEqual(["t-osen", "t-2025"]);
  });
});
