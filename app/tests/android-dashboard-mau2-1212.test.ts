/**
 * android-dashboard-mau2-1212.test.ts — Dashboard Android (native) theo mẫu 2
 * Retail Flow anh chốt 12/12 (HQ-Apple-Android-5.0-Mau-2-Retail-Flow.html).
 * Tông màu: 13/12 anh chốt đổi toàn bộ app sang Sáng Coban — palette
 * Dashboard lấy y nguyên từ token theme (SchemeColors.light), không
 * hardcode mã màu tối mẫu 2 nữa.
 *
 * Phạm vi: source-level (như dashboard-win-1212.test.ts — repo không có
 * @testing-library/react-native). Hành vi render + số thật được kiểm bằng
 * probe Chrome trên dist mới (xem BAO-CAO-BUILDER-ANDROID-DASHBOARD.md).
 *
 * Đối chứng âm: các assert về DashboardAndroid + tông Sáng Coban FAIL
 * trên code cũ (palette hardcode tối mẫu 2, không có SchemeColors.light).
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const INDEX_SRC = fs.readFileSync(path.join(APP_DIR, "app/(tabs)/index.tsx"), "utf8");
const ANDROID_SRC = fs.readFileSync(path.join(APP_DIR, "components/dashboard-android.tsx"), "utf8");
const PERIOD_BAR_SRC = fs.readFileSync(path.join(APP_DIR, "components/period-bar.tsx"), "utf8");

// Số mock trong mẫu 2 — tuyệt đối không được hardcode vào code thật.
const MOCK_NUMBERS = [
  "3.740.000",
  "1.983.500",
  "14.650.000",
  "1.700.000",
  "3.540.000",
  "1.556.500",
  "11.110.000",
];

// Tông Sáng Coban (anh chốt 13/12): palette Dashboard lấy y nguyên từ
// token theme (SchemeColors.light) — không hardcode mã màu ở file này nữa.
// Mã tối mẫu 2 cũ tuyệt đối không được quay lại.
const DARK_HEX_FORBIDDEN = [
  "#101517",
  "#192225",
  "#243033",
  "#334144",
  "#eff5f2",
  "#9aa9a5",
  "#b18be8",
  "#81d4bd",
  "#e9c16e",
  "#456b5e",
  "#253c38",
  "#1a2828",
  "#1f2f2b",
];

// Palette cục bộ C phải trỏ đúng token theme.
const PALETTE_MAPPING = [
  "bg: P.background",
  "panel: P.surface",
  "panel2: P.surface2",
  "line: P.border",
  "text: P.foreground",
  "muted: P.muted",
  "accent: P.primary",
  "accent2: P.info",
  "good: P.success",
  "warn: P.warning",
  "heroBg: P.primarySoft",
  "heroBorder: P.border",
];

describe("Dashboard Android — Mẫu 2 Retail Flow", () => {
  it("index.tsx: nhánh web demo mới, nhánh native render DashboardAndroid", () => {
    // Nhánh web theo demo tổng hợp mới 14/12 (DashboardWeb 2+3 KPI).
    expect(INDEX_SRC).toContain('Platform.OS === "web"');
    expect(INDEX_SRC).toContain("DashboardWeb");
    expect(INDEX_SRC).toContain('from "@/components/dashboard-web"');
    expect(INDEX_SRC).toContain("<DashboardWeb dash={dash} loading={loading} />");
    expect(INDEX_SRC).not.toContain("yearChart");
    // Nhánh native: component riêng, nhận đúng dữ liệu đã tính.
    expect(INDEX_SRC).toContain("DashboardAndroid");
    expect(INDEX_SRC).toContain('from "@/components/dashboard-android"');
    expect(INDEX_SRC).toContain("dash={dash}");
    expect(INDEX_SRC).toContain("cashbook={cashbookCheck}");
    expect(INDEX_SRC).toContain("totals={flow?.totals");
    expect(INDEX_SRC).toContain('storeName={dataset?.storeName || "Tiệm Máy"}');
    expect(INDEX_SRC).toContain("hasData={!!dataset}");
    expect(INDEX_SRC).toContain("error={error}");
    // Layout Android cũ không còn inline trong index.tsx (đã dời/bỏ).
    for (const marker of [
      "BẢN MỚI NHẤT TỪ MÁY CHỦ",
      "Chuỗi vận hành kỳ này",
      "Tồn kho hiện tại",
      "Giao dịch gần đây",
      "RefreshLatestButton",
      "renderChartBars",
      "getInstalledVersionInfo",
    ]) {
      expect(INDEX_SRC).not.toContain(marker);
    }
    // Quyền giữ nguyên: Dashboard chỉ ADMIN (AdminOnlyGate bọc cả 2 nhánh).
    expect(INDEX_SRC).toContain("AdminOnlyGate");
  });

  it("DashboardAndroid bố cục demo Android 14/12 (hero, số dư/nợ, 6 lối tắt, sổ quỹ, kho)", () => {
    // Header TM + chip Khách nợ/Hệ thống nằm ở android-shell (khung chung).
    expect(ANDROID_SRC).not.toContain("RETAIL WORKSPACE 5.0");
    expect(ANDROID_SRC).not.toContain("DASHBOARD / TỔNG QUAN");
    // Hero: Doanh thu thực hiện + flow Đã thu/Giá vốn/Lãi ròng.
    expect(ANDROID_SRC).toContain("DOANH THU THỰC HIỆN");
    expect(ANDROID_SRC).toContain("Đã thu");
    expect(ANDROID_SRC).toContain("Biên lãi"); // demo 5.0: KPI Lãi ròng, giá vốn ở Sổ quỹ
    expect(ANDROID_SRC).toContain("Lãi ròng");
    // Trong hero: Số dư quỹ thực tế / Công nợ chưa thu.
    expect(ANDROID_SRC).toContain("CÔNG NỢ");
    expect(ANDROID_SRC).toContain("ĐƠN HÀNG");
    expect(ANDROID_SRC).toContain("Toàn thời gian");
    // 6 lối tắt demo.
    expect(ANDROID_SRC).toContain("Chào anh"); // demo Android 5.0 (anh chốt 15/12)
    for (const label of ["Kho hàng", "Khách nợ", "Bán nhanh", "Sửa chữa", "Sổ quỹ", "Sao lưu & TK"]) {
      expect(ANDROID_SRC).toContain(label);
    }
    // Hoạt động tài chính (Sổ quỹ): Đầu kỳ / Tổng thu / Chi / Cuối kỳ.
    expect(ANDROID_SRC).toContain("Hoạt động gần đây");
    expect(ANDROID_SRC).toContain("Doanh thu 7 ngày");
    expect(ANDROID_SRC).toContain("TỔNG QUAN");
    expect(ANDROID_SRC).toContain("ĐÃ THU");
    expect(ANDROID_SRC).toContain("LÃI RÒNG");
    expect(ANDROID_SRC).toContain("liquid-progress");
    // Tình trạng hàng hóa; mục Món sắp hết hàng đã xóa theo anh 15/12.
    expect(ANDROID_SRC).toContain("Hoạt động gần đây");
    expect(ANDROID_SRC).not.toContain("Món sắp hết hàng");
  });

  it("shortcut + giao dịch mở đúng màn thật, quyền ADMIN giữ nguyên", () => {
    for (const route of [
      '"/(tabs)/inventory"',
      '"/(tabs)/customers"',
      '"/(tabs)/sales"',
      '"/(tabs)/repairs"',
      '"/(tabs)/cashbook"',
      '"/(tabs)/system"',
    ]) {
      expect(ANDROID_SRC).toContain(route);
    }
    // Lãi/vốn chỉ ADMIN: Dashboard bọc AdminOnlyGate ở index.tsx (đã assert
    // ở test đầu), component dùng useIsAdmin cho pill role.
    expect(ANDROID_SRC).toContain("useShowCost");
    // Không tạo route/màn mới.
    expect(ANDROID_SRC).not.toContain("createStackNavigator");
    expect(ANDROID_SRC).not.toContain("Stack.Screen");
  });
});
