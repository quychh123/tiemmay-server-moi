import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const APP_DIR = path.join(__dirname, "..");
const DASH = fs.readFileSync(path.join(APP_DIR, "components/dashboard-android.tsx"), "utf8");

describe("Tổng quan Android 5.0 (anh chốt demo 15/12)", () => {
  it("header demo: eyebrow vàng, h1 27, pill Đang mở", () => {
    expect(DASH).toContain("TỔNG QUAN");
    expect(DASH).toContain("Chào anh,");
    expect(DASH).toContain("tiệm hôm nay ổn.");
    expect(DASH).toContain("Đang mở");
    expect(DASH).toContain("fontSize: 27");
  });

  it("hero kính vàng gradient bo24 padding16, số 35 đếm lên, Đã thu/còn, progress animate", () => {
    expect(DASH).toContain('testID="liquid-hero"');
    expect(DASH).toContain("DOANH THU THỰC HIỆN");
    expect(DASH).toContain("dash.realizedRevenue");
    expect(DASH).toContain("borderRadius: 24");
    expect(DASH).toContain("padding: 16");
    expect(DASH).toContain("fontSize: 35");
    expect(DASH).toContain("CountUp");
    expect(DASH).toContain("collectedProgress(dash.cashCollectedNet, dash.realizedRevenue)");
    expect(DASH).toContain('testID="liquid-progress"');
    expect(DASH).toContain("progressAnim.interpolate");
    expect(DASH).not.toContain("expo-linear-gradient");
  });

  it("KPI 2x2 bo21 icon màu số 19 đếm; lãi gate showCost, tắt thì Thu tiền mặt", () => {
    expect(DASH).toContain("borderRadius: 21");
    expect(DASH).toContain("fontSize: 19");
    for (const label of ["ĐÃ THU", "LÃI RÒNG", "THU TIỀN MẶT", "CÔNG NỢ", "ĐƠN HÀNG"]) {
      expect(DASH).toContain(label);
    }
    expect(DASH).toContain("showCost");
    expect(DASH).toContain("dash.netProfit");
    expect(DASH).toContain("dash.thuCash");
    expect(DASH).toContain("dash.debtTotal");
    expect(DASH).toContain("dash.orderCount");
    expect(DASH).toContain("dash.repairCount");
  });

  it("chart Doanh thu 7 ngày: đường SVG gradient dashoffset animate từ dash.chart thật + nhãn ngày", () => {
    expect(DASH).toContain('testID="liquid-chart"');
    expect(DASH).toContain("Doanh thu 7 ngày");
    expect(DASH).toContain("dash.chart");
    expect(DASH).toContain("strokeDashoffset");
    expect(DASH).toContain("dash50-line");
    expect(DASH).toContain("dayLabel");
  });

  it("actions 4+4 thẻ màu route thật, giữ testID dashboard-shortcut", () => {
    expect(DASH).toContain("dashboard-shortcut-");
    for (const label of ["Bán nhanh", "Sửa chữa", "Kho hàng", "Sổ quỹ", "Khách nợ", "Đơn hàng", "Sao lưu & TK", "Hệ thống"]) {
      expect(DASH).toContain(label);
    }
    for (const r of ["/(tabs)/sales", "/(tabs)/repairs", "/(tabs)/inventory", "/(tabs)/cashbook", "/(tabs)/customers", "/(tabs)/transactions", "/(tabs)/backup", "/(tabs)/system"]) {
      expect(DASH).toContain(r);
    }
  });

  it("Hoạt động gần đây thẻ item avatar từ recentTransactions thật", () => {
    expect(DASH).toContain("Hoạt động gần đây");
    expect(DASH).toContain("Xem tất cả");
    expect(DASH).toContain("dash.recentTransactions");
    expect(DASH).toContain("styles.avatar");
  });

  it("xóa áo cũ khỏi Tổng quan: panel tài chính dài, cảnh báo vòng, mảng, tình trạng hàng", () => {
    for (const gone of [
      "Hoạt động tài chính",
      "liquid-alert",
      "recon-badge",
      "Doanh thu theo mảng",
      "Tình trạng hàng hóa",
      "AlertRing",
    ]) {
      expect(DASH).not.toContain(gone);
    }
  });

  it("stagger rise i*55 + reducedMotion hook sẵn; số dài không tràn 360/393/412", () => {
    // Rise dùng chung StaggerRise (liquid-glass): delay index*55ms qua
    // DEMO_MOTION.staggerStepMs, chạy khi màn active.
    expect(DASH).toContain("StaggerRise as Rise");
    expect(DASH).toContain("active={staggerActive}");
    expect(DASH).toContain("useThemeContextOptional");
    expect(DASH).toContain("reducedMotion");
    expect(DASH).toContain("adjustsFontSizeToFit");
    expect(DASH).toContain("numberOfLines={1}");
    expect(DASH).toContain("minimumFontScale");
  });

  it("không số mẫu demo, không hard-import native module mới", () => {
    for (const sample of ["18.450.000", "16.900.000", "6.420.000", "1.550.000", "12,4%", "7,9 tr"]) {
      expect(DASH).not.toContain(sample);
    }
    expect(DASH).not.toContain("expo-blur");
  });
});
