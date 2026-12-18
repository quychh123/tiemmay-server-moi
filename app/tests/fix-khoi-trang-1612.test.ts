import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-ignore helper moi dot fix khoi trang — chua co tren 1812 (FAIL dung)
import { last7ChartBuckets } from "@/lib/dashboard-liquid-glass";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const DASH = read("components/dashboard-android.tsx");
const GLASS = read("components/liquid-glass.tsx");
const LAYOUT = read("app/(tabs)/_layout.tsx");
const PERIOD = read("components/period-bar.tsx");

const bucket = (label: string, revenue = 0) => ({ label, revenue, counter: revenue, repair: 0, accessory: 0 });

describe("fix khoi trang + refresh + chart 16/12 (anh may that 1812)", () => {
  it("chart thang hien tai: 7 ngay gan nhat ket thuc hom nay, khong phai 25-31", () => {
    const chart = Array.from({ length: 31 }, (_, i) => bucket(String(i + 1), i + 1 === 15 ? 1500000 : 0));
    const cols = last7ChartBuckets(chart, { year: 2026, month: 12 }, "2026-12-16");
    expect(cols.map((c: any) => c.label)).toEqual(["10", "11", "12", "13", "14", "15", "16"]);
    expect(cols.reduce((s: number, c: any) => s + c.revenue, 0)).toBe(1500000);
  });

  it("chart thang cu ket thuc cuoi thang; tuan nguyen 7; nam 7 thang toi thang nay", () => {
    const nov = Array.from({ length: 30 }, (_, i) => bucket(String(i + 1)));
    expect(last7ChartBuckets(nov, { year: 2026, month: 11 }, "2026-12-16").map((c: any) => c.label))
      .toEqual(["24", "25", "26", "27", "28", "29", "30"]);
    const week = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((l) => bucket(l));
    expect(last7ChartBuckets(week, { year: 2026, month: 12, mode: "week" }, "2026-12-16")).toHaveLength(7);
    const year = Array.from({ length: 12 }, (_, i) => bucket(`T${i + 1}`));
    expect(last7ChartBuckets(year, { year: 2026, month: "all" }, "2026-12-16").map((c: any) => c.label))
      .toEqual(["T6", "T7", "T8", "T9", "T10", "T11", "T12"]);
    expect(last7ChartBuckets(year, { year: 2026, month: "all" }, "2026-03-16").map((c: any) => c.label))
      .toEqual(["T1", "T2", "T3"]);
  });

  it("dashboard khong con slice(-7) va badge cong dung cot dang hien", () => {
    expect(DASH).not.toContain("chart.slice(-7)");
    expect(DASH).toContain("last7ChartBuckets");
  });

  it("refresh spinner chi khi keo tay, khong theo syncing nen", () => {
    expect(DASH).not.toContain("refreshing={syncing}");
    expect(DASH).toContain("refreshing={pulling}");
    expect(DASH).toContain("colors={[C.accent]}");
  });

  it("GlassPressable Android: nen mo/trong suot thi elevation 0 (bong lo qua nen = khoi trang)", () => {
    expect(GLASS).toContain("isTranslucentBg");
    expect(GLASS).toMatch(/Platform\?\.OS === "android"[\s\S]{0,400}elevation: 0/);
  });

  it("the KPI/chart/seg/nav native nen dac composite, lens tren pill, tabBar khong bong chu nhat", () => {
    expect(DASH).toContain('panel: "rgba(255,255,255,0.045)"'); // ao toi Gemini 17/12
    expect(GLASS).not.toContain("#fcfdfe");
    expect(LAYOUT).toContain('backgroundColor: "rgba(255,255,255,0.035)"');
    expect(LAYOUT).toMatch(/glass-nav-lens[\s\S]{0,1200}elevation: 0/);
    expect(LAYOUT).toContain('shadowColor: "rgba(0,0,0,0)"');
    expect(PERIOD).toContain('shadowColor: "rgba(0,0,0,0)"');
  });
});
