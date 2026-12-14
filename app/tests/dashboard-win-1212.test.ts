/**
 * dashboard-win-1212.test.ts — Dashboard bản Windows (web) theo mẫu Finance
 * 5.0 anh gửi 12/12 (HQ-Apple-Dashboard-Mau-2-Finance-Redesign.html).
 *
 * Phạm vi: source-level (như gop-giao-dich-1212.test.ts — repo không có
 * @testing-library/react-native). Hành vi render + số thật được kiểm bằng
 * probe Chrome trên dist mới (xem BAO-CAO-BUILDER-DASHBOARD.md).
 *
 * Đối chứng âm: các assert về web gate + DashboardWeb FAIL trên index.tsx
 * cũ (không có DashboardWeb, không có Platform.OS === "web").
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const INDEX_SRC = fs.readFileSync(path.join(APP_DIR, "app/(tabs)/index.tsx"), "utf8");
const WEB_SRC = fs.readFileSync(path.join(APP_DIR, "components/dashboard-web.tsx"), "utf8");

// Số mock trong mẫu — tuyệt đối không được hardcode vào code thật.
const MOCK_NUMBERS = [
  "3.590.000",
  "14.500.000",
  "1.700.000",
  "6.627.000",
  "19.080.000",
  "1.913.500",
  "1.476.500",
  "3.390.000",
];

describe("Dashboard Windows (web) — Finance 5.0", () => {
  it("chỉ đổi bản web: index.tsx gate Platform.OS === 'web' sang DashboardWeb; Android dùng DashboardAndroid (mẫu 2, 12/12)", () => {
    expect(INDEX_SRC).toContain('Platform.OS === "web"');
    expect(INDEX_SRC).toContain("DashboardWeb");
    expect(INDEX_SRC).toContain('from "@/components/dashboard-web"');
    // Android (native) KHÔNG còn layout cũ inline trong index.tsx — đã
    // chuyển sang component riêng DashboardAndroid theo mẫu 2 Retail Flow
    // (đợt android-dashboard-mau2-1212, 12/12). Nhánh web không đụng.
    expect(INDEX_SRC).toContain("DashboardAndroid");
    expect(INDEX_SRC).toContain('from "@/components/dashboard-android"');
    expect(INDEX_SRC).not.toContain("BẢN MỚI NHẤT TỪ MÁY CHỦ");
    expect(INDEX_SRC).not.toContain("Chuỗi vận hành kỳ này");
    expect(INDEX_SRC).not.toContain("Tồn kho hiện tại");
    expect(INDEX_SRC).not.toContain("Giao dịch gần đây");
    expect(INDEX_SRC).not.toContain("ScreenContainer");
    // Web nhận đúng dữ liệu đã tính (không tính lại, không công thức mới).
    expect(INDEX_SRC).toContain("dash={dash}");
    // Chart web luôn 12 cột tháng: index tính thêm yearChart bằng cùng hàm
    // với kỳ "Cả năm" (month "all") rồi truyền xuống, không tính lại ở web.
    expect(INDEX_SRC).toContain('month: "all"');
    expect(INDEX_SRC).toContain("yearChart={yearChart}");
    expect(INDEX_SRC).toContain("reconciled={cashbookCheck?.reconciled");
    expect(INDEX_SRC).toContain("lowStockCount={flow?.totals.lowStockCount");
    expect(INDEX_SRC).toContain("refundedTotal={flow?.totals.refundedTotal");
  });

  it("DashboardWeb có đủ mục mẫu: sidebar + hero + KPI + flow + chart + activity", () => {
    // Sidebar 3 nhóm, 9 mục (đúng mẫu HTML).
    expect(WEB_SRC).toContain("TỔNG QUAN");
    expect(WEB_SRC).toContain("QUẢN LÝ CỬA HÀNG");
    expect(WEB_SRC).toContain("HỆ THỐNG");
    expect(WEB_SRC).toContain("Dashboard tài chính");
    expect(WEB_SRC).toContain("Giao dịch (Đơn & Quỹ)");
    expect(WEB_SRC).toContain("Báo cáo tài chính");
    // Thứ tự đúng mẫu: Báo cáo tài chính là mục thứ 3 nhóm TỔNG QUAN,
    // sau Giao dịch (Đơn & Quỹ) (so trong khối NAV_GROUPS, không phải cả file
    // vì cụm này còn xuất hiện ở comment đầu file).
    const navStart = WEB_SRC.indexOf("const NAV_GROUPS");
    const navBlock = WEB_SRC.slice(navStart, WEB_SRC.indexOf("];", navStart));
    expect(navBlock.indexOf("Báo cáo tài chính")).toBeGreaterThan(
      navBlock.indexOf("Giao dịch (Đơn & Quỹ)"),
    );
    expect(WEB_SRC).toContain("Kho hàng");
    expect(WEB_SRC).toContain("Khách hàng & Công nợ");
    expect(WEB_SRC).toContain("Đơn hàng");
    expect(WEB_SRC).toContain("Sửa chữa");
    expect(WEB_SRC).toContain("Sao lưu & Khôi phục");
    expect(WEB_SRC).toContain("Tài khoản & Phân quyền");
    // Nội dung chính.
    expect(WEB_SRC).toContain("Trung tâm tài chính");
    expect(WEB_SRC).toContain("Đối soát lợi nhuận kỳ này");
    expect(WEB_SRC).toContain("Kiểm soát tồn kho");
    expect(WEB_SRC).toContain("Giao dịch gần đây");
    expect(WEB_SRC).toContain("Tiền đã thu thực tế");
    expect(WEB_SRC).toContain("Vốn nằm trong kho");
    expect(WEB_SRC).toContain("Giá trị bán dự kiến");
    // Biểu đồ theo đúng mẫu HTML: thẻ "Doanh thu theo tháng", LUÔN 12 cột
    // tháng T1–T12 của năm đang chọn (yearChart = nguồn số tháng của kỳ
    // "Cả năm"); không còn cột ngày, không còn tiêu đề theo ngày.
    expect(WEB_SRC).toContain("Doanh thu theo tháng");
    expect(WEB_SRC).toContain("yearChart");
    expect(WEB_SRC).not.toContain("Tiền thu theo ngày");
    expect(WEB_SRC).not.toContain("Tiền thu theo tháng");
  });

  it("mọi số nối dữ liệu thật từ dash/store, không hardcode số mock", () => {
    for (const n of MOCK_NUMBERS) {
      expect(WEB_SRC).not.toContain(n);
    }
    // Hero + KPI + flow + kho + activity đều đọc field dash thật.
    for (const field of [
      "dash.realizedRevenue",
      "dash.cashCollectedNet",
      "dash.netProfit",
      "dash.costOfGoods",
      "dash.expenses",
      "dash.cashBalance",
      "dash.debtTotal",
      "dash.stockValue",
      "dash.potentialValue",
      "dash.grossProfit",
      "dash.revenue",
      "dash.orderCount",
      "dash.repairCount",
      "dash.itemCount",
      "dash.outOfStockCount",
      "yearChart",
      "dash.recentTransactions",
    ]) {
      expect(WEB_SRC).toContain(field);
    }
    expect(WEB_SRC).toContain("lowStockCount");
    expect(WEB_SRC).toContain("refundedTotal");
    expect(WEB_SRC).toContain("reconciled");
    // Không tự tính công thức tiền mới trong component (chỉ đọc dash đã tính).
    expect(WEB_SRC).not.toContain("computeOperatingFlowSummary");
    expect(WEB_SRC).not.toContain("computeDashboardSummary");
    expect(WEB_SRC).not.toContain("summarizeOrderPayment");
  });

  it("sidebar: 'Báo cáo lợi nhuận' cuộn tới thẻ đối soát, không làm màn mới", () => {
    // Mục "Báo cáo tài chính" có trong sidebar nhưng KHÔNG phải màn mới:
    // action "profit" -> cuộn tới + làm nổi thẻ đối soát lợi nhuận ngay
    // trên màn này (báo cáo lợi nhuận chính là mục đó).
    expect(WEB_SRC).toContain("Báo cáo tài chính");
    expect(WEB_SRC).toContain('action: "profit"');
    expect(WEB_SRC).toContain("scrollToProfit");
    expect(WEB_SRC).toContain("profitFlash");
    expect(WEB_SRC).toContain("flowCardFlash");
    expect(WEB_SRC).toContain('testID="profit-card"');
    // Không route/màn báo cáo mới nào được tạo.
    expect(WEB_SRC).not.toContain("/profit");
    expect(WEB_SRC).not.toContain("bao-cao-loi-nhuan");
    expect(WEB_SRC).not.toContain("BaoCaoLoiNhuan");
    for (const route of [
      '"/(tabs)/transactions"',
      '"/inventory"',
      '"/customers"',
      '"/(tabs)/orders"',
      '"/(tabs)/repairs"',
      '"/backup"',
      '"/accounts"',
    ]) {
      expect(WEB_SRC).toContain(route);
    }
    // Dùng lại component sẵn có: nút Cập nhật + toast; lọc dùng chung logic
    // setPeriod/availableFilterYears của store (không sửa PeriodBar).
    expect(WEB_SRC).toContain("RefreshLatestButton");
    expect(WEB_SRC).toContain("ToastBanner");
    expect(WEB_SRC).toContain("setPeriod");
    expect(WEB_SRC).toContain("availableFilterYears");
    // Bảng màu bản web lấy y nguyên từ token theme (Sáng Coban).
    expect(WEB_SRC).toContain('import { SchemeColors } from "@/constants/theme"');
    expect(WEB_SRC).toContain("const _PL = SchemeColors.light;");
    for (const entry of [
      "bg: _PL.background",
      "side: _PL.surface",
      "card: _PL.surface",
      "lead: _PL.primarySoft",
      "line: _PL.border",
      "txt: _PL.foreground",
      "muted: _PL.muted",
      "lime: _PL.primary",
      "cyan: _PL.info",
      "orange: _PL.warning",
      "yellow: _PL.success",
      "red: _PL.error",
    ]) {
      expect(WEB_SRC).toContain(entry);
    }
    for (const hex of ["#0b1015", "#151f28", "#b6ed65", "#6dd5df", "#f3a65c", "#f3c86b", "#e64d37"]) {
      expect(WEB_SRC).not.toContain(hex);
    }
  });
});
