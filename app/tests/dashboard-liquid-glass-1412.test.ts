import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  chartBarHeights,
  collectedProgress,
  ringFraction,
} from "@/lib/dashboard-liquid-glass";

const APP_DIR = path.join(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(APP_DIR, p), "utf8");
const DASH = read("components/dashboard-android.tsx");
const SHELL = read("components/android-shell.tsx");
const PERIOD = read("components/period-bar.tsx");
const LAYOUT = read("app/(tabs)/_layout.tsx");
const INDEX = read("app/(tabs)/index.tsx");

describe("Liquid Glass Dashboard Android 14/12 — pill tiến độ từ số thật", () => {
  it("thu gần đủ: phần trăm 1 số lẻ, còn lại = realized − revenue", () => {
    expect(collectedProgress(23_305_000, 23_450_000)).toEqual({
      percent: 99.4,
      remaining: 145_000,
      fillRatio: 0.994,
    });
  });
  it("biên 0/âm: realized 0 hoặc âm thì 0%, còn lại không âm", () => {
    expect(collectedProgress(0, 0)).toEqual({ percent: 0, remaining: 0, fillRatio: 0 });
    expect(collectedProgress(500_000, 0).percent).toBe(0);
    expect(collectedProgress(-100_000, -50_000)).toEqual({
      percent: 0,
      remaining: 50_000,
      fillRatio: 0,
    });
  });
  it("thu vượt realized: kẹp 100%, còn lại 0", () => {
    expect(collectedProgress(2_000_000, 1_500_000)).toEqual({
      percent: 100,
      remaining: 0,
      fillRatio: 1,
    });
  });
});

describe("Liquid Glass — biểu đồ cột từ dash.chart thật", () => {
  it("chuẩn hoá theo cột cao nhất, giữ nhãn nguồn, âm kẹp về 0", () => {
    const bars = chartBarHeights([
      { label: "1", revenue: 0 },
      { label: "2", revenue: 500_000 },
      { label: "3", revenue: 1_000_000 },
      { label: "4", revenue: -200_000 },
    ]);
    expect(bars.map((b) => b.label)).toEqual(["1", "2", "3", "4"]);
    expect(bars[2].height).toBe(30);
    expect(bars[1].height).toBe(15);
    expect(bars[0].height).toBeLessThanOrEqual(3);
    expect(bars[3].height).toBeLessThanOrEqual(3);
  });
  it("toàn 0: không chia cho 0, cột phẳng thấp", () => {
    const bars = chartBarHeights([{ label: "T1", revenue: 0 }]);
    expect(bars[0].height).toBeLessThanOrEqual(3);
  });
});

describe("Liquid Glass — vòng cảnh báo chỉ theo mẫu số thật", () => {
  it("tỉ lệ thật, kẹp 0..1, mẫu số 0 thì 0", () => {
    expect(ringFraction(3, 12)).toBe(0.25);
    expect(ringFraction(5, 0)).toBe(0);
    expect(ringFraction(20, 10)).toBe(1);
    expect(ringFraction(-1, 10)).toBe(0);
  });
});

describe("Liquid Glass — áo Demo 8 scope Dashboard, không rò", () => {
  it("dashboard-android: nền tối, hero chart+pill, 4 KPI ↗, lối tắt vàng, specular chạm", () => {
    expect(DASH).toContain("liquid-chart");
    expect(DASH).toContain("liquid-progress");
    expect(DASH).toContain("dash.chart");
    expect(DASH).toContain("collectedProgress(dash.cashCollectedNet, dash.realizedRevenue)");
    expect(DASH).toContain("↗");
    expect(DASH).toContain("#FACC15");
    expect(DASH).toContain("onTouchMove");
    expect(DASH).not.toContain("SchemeColors.light");
  });
  it("giữ showCost: Lãi ròng/Giá vốn chỉ khi showCost, route lối tắt cũ nguyên", () => {
    expect(DASH).toContain("showCost");
    expect(DASH).toContain("dash.netProfit");
    expect(DASH).toContain("dash.netProfit"); // demo 5.0 bỏ panel giá vốn khỏi Tổng quan
    for (const r of ["/(tabs)/inventory", "/(tabs)/customers", "/(tabs)/sales", "/(tabs)/repairs", "/(tabs)/cashbook", "/(tabs)/system"]) {
      expect(DASH).toContain(r);
    }
  });
  it("header/kỳ/nav Liquid toàn app điện thoại (23:05 14/12), Windows không đổi", () => {
    expect(SHELL).toContain("isDashboardRoute");
    expect(PERIOD).toContain('variant === "liquid"');
    expect(LAYOUT).toContain("const liquid = isPhone && !windowsAdmin");
    expect(LAYOUT).toContain("windowsAdmin");
  });
  it("index truyền phiếu chờ trả thật (sua_xong) + mẫu số chưa hủy", () => {
    expect(INDEX).toContain('"sua_xong"');
    expect(INDEX).toContain("waitingTicketCount");
  });
  it("không hard-import native module mới", () => {
    for (const src of [DASH, SHELL, PERIOD, LAYOUT]) {
      expect(src).not.toContain("expo-blur");
      expect(src).not.toContain("expo-linear-gradient");
    }
  });
});
