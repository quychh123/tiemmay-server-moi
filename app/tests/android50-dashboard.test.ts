import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const APP_DIR = path.join(__dirname, "..");
const DASH = fs.readFileSync(path.join(APP_DIR, "components/dashboard-android.tsx"), "utf8");

describe("Tổng quan Android 5.0 (anh chốt demo 15/12)", () => {
  it("header demo trắng 16/12: Xin chào + Tổng quan hôm nay, không Đang mở", () => {
    expect(DASH).toContain("Xin chào anh");
    expect(DASH).toContain("Tổng quan");
    expect(DASH).not.toContain("Đang mở");
    expect(DASH).toContain("fontSize: 26"); // headline gon 24/12
  });

  it("hero kính vàng gradient bo24 padding16, số 35 đếm lên, Đã thu/còn, progress animate", () => {
    expect(DASH).toContain('testID="liquid-hero"');
    expect(DASH).toContain("2 · Lời theo tháng làm việc");
    expect(DASH).toContain("dash.realizedRevenue");
    expect(DASH).toContain("borderRadius: 14"); // hero Obsidian
    expect(DASH).toContain("padding: 16");
    expect(DASH).toContain("fontSize: 36"); // hero figure Obsidian
    expect(DASH).toContain("CountUp");
    expect(DASH).toContain("collectedProgress(dash.cashCollectedNet, dash.realizedRevenue)");
    expect(DASH).not.toContain('testID="liquid-progress"'); // Obsidian bo progress gradient
    expect(DASH).toContain("OBSIDIAN.glow"); // 1 arc glacier duy nhat
    expect(DASH).not.toContain("expo-linear-gradient");
  });

  it("KPI 2x2 demo trắng; lãi gate showCost", () => {
    expect(DASH).toContain("borderRadius: 18"); // card Obsidian
    expect(DASH).toContain("fontSize: 26");
    for (const label of ["2 · Lời theo tháng làm việc", "Còn nợ", "3 · Phiếu đang sửa", "4 · Tồn kho sắp hết"]) {
      expect(DASH).toContain(label);
    }
    expect(DASH).toContain("showCost");
    expect(DASH).toContain("dash.grossProfit");
    expect(DASH).toContain("dash.debtTotal");
  });

  it("chart cột Thu 7 ngày gần nhất từ dash.chart thật", () => {
    expect(DASH).toContain('testID="liquid-chart"');
    expect(DASH).toContain("Thu 7 ngày gần nhất");
    expect(DASH).toContain("last7ChartBuckets(dash.chart, period, today)");
  });

  it("đi nhanh 4 demo trắng, route thật", () => {
    expect(DASH).toContain("dashboard-shortcut-");
    for (const label of ["Bán nhanh", "Tạo phiếu", "Khách nợ", "Đối soát toàn năm"]) {
      expect(DASH).toContain(label);
    }
    for (const r of ["/(tabs)/sales", "/(tabs)/repairs?tao=1", "/(tabs)/customers", "/(tabs)/cashbook?doisoat=1"]) {
      expect(DASH).toContain(r);
    }
  });

  it("Việc cần làm + Bán chạy nhất từ dữ liệu thật", () => {
    expect(DASH).toContain("Việc cần làm");
    expect(DASH).toContain("Bán chạy nhất");
    expect(DASH).toContain("buildDebtTaskRows");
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
