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
  it("index.tsx: nhánh web (VC42) giữ nguyên, nhánh native render DashboardAndroid", () => {
    // Nhánh web byte-identical (gate + DashboardWeb + yearChart 12 cột).
    expect(INDEX_SRC).toContain('Platform.OS === "web"');
    expect(INDEX_SRC).toContain("DashboardWeb");
    expect(INDEX_SRC).toContain('from "@/components/dashboard-web"');
    expect(INDEX_SRC).toContain("yearChart={yearChart}");
    expect(INDEX_SRC).toContain('month: "all"');
    expect(INDEX_SRC).toContain("reconciled={cashbookCheck?.reconciled");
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

  it("DashboardAndroid có đủ mục mẫu 2 (header, hero, số dư/nợ, shortcut, sổ quỹ, kho, giao dịch)", () => {
    // Header: logo HQ + tên cửa hàng thật + pill ADMIN + RETAIL WORKSPACE 5.0.
    expect(ANDROID_SRC).toContain("HQ");
    expect(ANDROID_SRC).toContain("RETAIL WORKSPACE 5.0");
    expect(ANDROID_SRC).toContain("ADMIN");
    expect(ANDROID_SRC).toContain("storeName");
    // Kicker + lời chào theo giờ + subtitle.
    expect(ANDROID_SRC).toContain("DASHBOARD / TỔNG QUAN");
    expect(ANDROID_SRC).toContain("Chào buổi sáng!");
    expect(ANDROID_SRC).toContain("Chào buổi chiều!");
    expect(ANDROID_SRC).toContain("Chào buổi tối!");
    expect(ANDROID_SRC).toContain("Tình hình hoạt động cửa hàng trong kỳ.");
    // Thẻ Đồng bộ máy chủ (trạng thái thật từ store) + nút Kiểm tra.
    expect(ANDROID_SRC).toContain("ĐỒNG BỘ MÁY CHỦ");
    expect(ANDROID_SRC).toContain("Đã đồng bộ · Máy chủ Render");
    expect(ANDROID_SRC).toContain("Đang đồng bộ...");
    expect(ANDROID_SRC).toContain("Kiểm tra");
    expect(ANDROID_SRC).toContain("refreshState");
    // Hero: Doanh thu thực hiện + flow Đã thu/Giá vốn/Lãi ròng.
    expect(ANDROID_SRC).toContain("DOANH THU THỰC HIỆN");
    expect(ANDROID_SRC).toContain("Đã thu");
    expect(ANDROID_SRC).toContain("Giá vốn");
    expect(ANDROID_SRC).toContain("Lãi ròng");
    expect(ANDROID_SRC).toContain("ghi nhận doanh thu");
    // Lưới 2 cột: Số dư thực kết / Công nợ chưa thu.
    expect(ANDROID_SRC).toContain("SỐ DƯ THỰC KẾT");
    expect(ANDROID_SRC).toContain("CÔNG NỢ CHƯA THU");
    expect(ANDROID_SRC).toContain("Toàn thời gian");
    // Đi đến nghiệp vụ: 4 shortcut.
    expect(ANDROID_SRC).toContain("Đi đến nghiệp vụ");
    expect(ANDROID_SRC).toContain("CHẠM ĐỂ MỞ");
    for (const label of ["Kho hàng", "Khách hàng", "Bán nhanh", "Sửa chữa"]) {
      expect(ANDROID_SRC).toContain(label);
    }
    // Hoạt động tài chính (Sổ quỹ): Đầu kỳ / Tổng thu / Chi / Cuối kỳ.
    expect(ANDROID_SRC).toContain("Hoạt động tài chính");
    expect(ANDROID_SRC).toContain("SỔ QUỸ");
    expect(ANDROID_SRC).toContain("Đầu kỳ");
    expect(ANDROID_SRC).toContain("Tổng thu");
    expect(ANDROID_SRC).toContain("Chi tiền / chuyển khoản");
    expect(ANDROID_SRC).toContain("Cuối kỳ thực kết");
    // Tình trạng hàng hóa 2×2.
    expect(ANDROID_SRC).toContain("Tình trạng hàng hóa");
    expect(ANDROID_SRC).toContain("THỐNG KÊ KHO");
    expect(ANDROID_SRC).toContain("MÃ HÀNG QUẢN TỒN");
    expect(ANDROID_SRC).toContain("MÃ HẾT TỒN");
    expect(ANDROID_SRC).toContain("SẮP HẾT HÀNG");
    expect(ANDROID_SRC).toContain("TIỀN HOÀN KỲ NÀY");
    // Hoạt động gần đây (đợt v2.0 đổi tên từ "Giao dịch mới nhất" theo demo;
    // hiện 4, bấm "Mở Sổ quỹ ›" mở màn Giao dịch).
    expect(ANDROID_SRC).toContain("Hoạt động gần đây");
    expect(ANDROID_SRC).toContain("MỞ SỔ QUỸ");
    expect(ANDROID_SRC).toContain("slice(0, 4)");
    expect(ANDROID_SRC).toContain("Chưa có giao dịch nào trong kỳ.");
    // Loading giữ nguyên.
    expect(ANDROID_SRC).toContain("Đang tính toán sổ cái...");
    // Bottom nav KHÔNG build trong component (tab bar app đã có sẵn).
    expect(ANDROID_SRC).not.toContain("tabBar");
    expect(ANDROID_SRC).not.toContain("BottomNav");
  });

  it("tông màu Sáng Coban lấy từ token theme, không hardcode màu tối mẫu 2", () => {
    expect(ANDROID_SRC).toContain('import { SchemeColors } from "@/constants/theme"');
    expect(ANDROID_SRC).toContain("const P = SchemeColors.light;");
    for (const entry of PALETTE_MAPPING) {
      expect(ANDROID_SRC).toContain(entry);
    }
    for (const hex of DARK_HEX_FORBIDDEN) {
      expect(ANDROID_SRC).not.toContain(hex);
    }
    expect(ANDROID_SRC).not.toContain("expo-linear-gradient");
    expect(ANDROID_SRC).not.toContain("LinearGradient");
    // Không dùng tông cam hiện tại của app cho bề mặt chính.
    expect(ANDROID_SRC).not.toContain("#EA580C");
    // Lọc dùng lại PeriodBar với màu nút đang chọn theo token + màu chip
    // không chọn theo token (không phụ thuộc theme sáng/tối của máy).
    expect(ANDROID_SRC).toContain("activeColor={C.accent}");
    expect(ANDROID_SRC).toContain("inactiveBg={C.panel}");
    expect(ANDROID_SRC).toContain("inactiveText={C.muted}");
    expect(ANDROID_SRC).toContain("inactiveBorder={C.line}");
    expect(PERIOD_BAR_SRC).toContain("activeColor");
    expect(PERIOD_BAR_SRC).toContain("inactiveBg");
    expect(PERIOD_BAR_SRC).toContain("inactiveText");
    expect(PERIOD_BAR_SRC).toContain("inactiveBorder");
  });

  it("mọi số nối dữ liệu thật từ dash/cashbook/totals, không hardcode số mock", () => {
    for (const n of MOCK_NUMBERS) {
      expect(ANDROID_SRC).not.toContain(n);
      expect(INDEX_SRC).not.toContain(n);
    }
    for (const field of [
      "dash.realizedRevenue",
      "dash.revenue",
      "dash.costOfGoods",
      "dash.netProfit",
      "dash.orderCount",
      "dash.repairCount",
      "dash.cashBalance",
      "dash.debtTotal",
      "dash.itemCount",
      "dash.outOfStockCount",
      "dash.recentTransactions",
      "cashbook.openingBalance",
      "cashbook.thu",
      "cashbook.chiCash",
      "cashbook.endBalance",
      "totals?.lowStockCount",
      "totals?.refundedTotal",
      "LOW_STOCK_THRESHOLD",
    ]) {
      expect(ANDROID_SRC).toContain(field);
    }
    // Không tự tính công thức tiền mới trong component (chỉ đọc đã tính).
    expect(ANDROID_SRC).not.toContain("computeOperatingFlowSummary");
    expect(ANDROID_SRC).not.toContain("computeDashboardSummary");
    expect(ANDROID_SRC).not.toContain("summarizeOrderPayment");
    // Dải cập nhật (refresh strip "BẢN MỚI NHẤT TỪ MÁY CHỦ") không có
    // trong mẫu 2 nên không còn trên Dashboard Android.
    expect(ANDROID_SRC).not.toContain("RefreshLatestButton");
    expect(ANDROID_SRC).not.toContain("BẢN MỚI NHẤT TỪ MÁY CHỦ");
  });

  it("shortcut + giao dịch mở đúng màn thật, quyền ADMIN giữ nguyên", () => {
    for (const route of [
      '"/inventory"',
      '"/customers"',
      '"/(tabs)/sales"',
      '"/(tabs)/repairs"',
      '"/(tabs)/transactions"',
      '"/accounts"',
    ]) {
      expect(ANDROID_SRC).toContain(route);
    }
    // Lãi/vốn chỉ ADMIN: Dashboard bọc AdminOnlyGate ở index.tsx (đã assert
    // ở test đầu), component dùng useIsAdmin cho pill role.
    expect(ANDROID_SRC).toContain("useIsAdmin");
    // Không tạo route/màn mới.
    expect(ANDROID_SRC).not.toContain("createStackNavigator");
    expect(ANDROID_SRC).not.toContain("Stack.Screen");
  });
});
