/**
 * dashboard-win-1212.test.ts — Dashboard Windows theo demo tổng hợp mới
 * 14/12 (anh chốt áp nguyên HTML, bỏ bố cục cũ chồng lên nhau):
 * tiêu đề Trung tâm tài chính + nút Mở Giao dịch & Sổ quỹ + 2 KPI lớn
 * + 3 KPI nhỏ, số thật từ DashboardSummary. Sidebar/lọc kỳ nằm ở
 * WindowsShell, không còn sidebar/biểu đồ/thẻ thừa trong DashboardWeb.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const INDEX_SRC = fs.readFileSync(path.join(APP_DIR, "app/(tabs)/index.tsx"), "utf8");
const WEB_SRC = fs.readFileSync(path.join(APP_DIR, "components/dashboard-web.tsx"), "utf8");
const SHELL_SRC = fs.readFileSync(path.join(APP_DIR, "components/windows-main-tabs.tsx"), "utf8");

describe("Dashboard Windows — demo tổng hợp mới 14/12", () => {
  it("web dùng DashboardWeb, Android giữ DashboardAndroid, không tính chart web thừa", () => {
    expect(INDEX_SRC).toContain('Platform.OS === "web"');
    expect(INDEX_SRC).toContain("<DashboardWeb dash={dash} loading={loading} />");
    expect(INDEX_SRC).toContain("DashboardAndroid");
    expect(INDEX_SRC).not.toContain("yearChart");
    expect(INDEX_SRC).not.toContain("yearFlow");
  });

  it("đúng bố cục demo: 2 KPI lớn + 3 KPI nhỏ + nút Mở Giao dịch", () => {
    for (const label of [
      "Trung tâm tài chính",
      "Mở Giao dịch và Sổ quỹ",
      "Doanh thu thực hiện", // demo Vitrea
      "Tình trạng thu tiền",
      "Đi nhanh",
      "Vốn đơn hàng thực tế",
      "Vốn tồn kho",
      "Giá trị bán dự kiến",
    ]) {
      expect(WEB_SRC).toContain(label);
    }
    for (const field of [
      "dash?.realizedRevenue",
      "dash?.cashBalance",
      "dash?.debtTotal",
      "dash?.costOfGoods",
      "dash?.stockValue",
      "dash?.potentialValue",
    ]) {
      expect(WEB_SRC).toContain(field);
    }
    expect(WEB_SRC).toContain('router.navigate("/(tabs)/transactions"'); // đợt 2 panel active
    // Chế độ quầy vẫn che vốn/giá trị tồn.
    expect(WEB_SRC).toContain("useShowCost");
  });

  it("không còn bố cục Dashboard cũ: sidebar riêng/biểu đồ/hoạt động/báo cáo", () => {
    for (const old of [
      "Báo cáo tài chính",
      "Doanh thu theo tháng",
      "Đối soát lợi nhuận kỳ này",
      "Kiểm soát tồn kho",
      "Giao dịch gần đây",
      "NAV_GROUPS",
      "yearChart",
      "scrollToProfit",
    ]) {
      expect(WEB_SRC).not.toContain(old);
    }
    expect(WEB_SRC).not.toContain("computeOperatingFlowSummary(");
    expect(WEB_SRC).not.toContain("computeDashboardSummary(");
  });

  it("sidebar 7 mục nằm ở WindowsShell, không có Báo cáo/Đơn hàng riêng", () => {
    // Checker 15/12: top pill nhãn đầy đủ như demo Vitrea, không badge rút.
    for (const label of [
      'label: "Dashboard"',
      'label: "Giao dịch"',
      'label: "Kho hàng"',
      'label: "Khách & Công nợ"',
      'label: "Sửa chữa"',
      'label: "Sao lưu"',
      'label: "Tài khoản"',
      "Quầy sửa chữa &amp; bán lẻ",
    ]) {
      expect(SHELL_SRC).toContain(label);
    }
    expect(SHELL_SRC).not.toContain("Báo cáo tài chính");
    expect(SHELL_SRC).not.toContain('short: "Khách nợ"');
    expect(SHELL_SRC).not.toContain('dashboard: "Tổng"');
    expect(SHELL_SRC).not.toContain('label: "Đơn hàng"');
  });
});
