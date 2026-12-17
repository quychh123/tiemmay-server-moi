import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const SHELL = read("components/windows-main-tabs.tsx");
const DASH = read("components/dashboard-web.tsx");
const PROVIDER = read("lib/theme-provider.tsx");
const WEB_SCHEME = read("hooks/use-color-scheme.web.ts");
describe("Áp Windows Vitrea (anh chốt demo 15/12)", () => {
  it("Windows rộng kính tối, Android hẹp giữ Liquid", () => {
    expect(PROVIDER).toContain('? "light" : "dark"');
    expect(WEB_SCHEME).toContain('hydrated ? "dark" : "light"');
  });
  it("top pill nav 7 mục lens trượt + rail lens + chuyển cảnh", () => {
    for (const id of ["windows-sidebar","windows-topbar","windows-nav-lens","windows-collapse","global-search-open","windows-create-order","windows-glass-density"]) expect(SHELL).toContain(id);
    // Checker 15/12: nhãn top pill đầy đủ như demo Vitrea.
    for (const label of ['label: "Tổng quan"','label: "Đơn hàng"','label: "Kho hàng"','label: "Khách & Công nợ"','label: "Sửa chữa"','label: "Sao lưu"','label: "Tài khoản"']) expect(SHELL).toContain(label);
    expect(SHELL).not.toContain("prefers-reduced-motion"); // 17/12: cong tac app la chuan, he thong khong chan
    expect(SHELL).toContain('router.navigate(route as never)'); // đợt 2: panel active, không push tích lũy
    expect(SHELL).toContain("WindowsPeriodFilter");
  });
  it("Dashboard chart/thẻ màu số thật, không số mẫu", () => {
    expect(DASH).toContain("dash?.chart");
    expect(DASH).toContain("dashboard-chart");
    expect(DASH).toContain("Đi nhanh");
    expect(DASH).not.toContain("24.680.000");
    expect(DASH).toContain("useShowCost");
    expect(DASH).toContain("money(dash?.cashCollectedNet)"); // fix 15/12: Đã thu ròng
    expect(DASH).toContain("dash.cashCollectedNet / dash.realizedRevenue");
    expect(DASH).not.toMatch(/dash\?\.revenue(?![A-Za-z])/);
  });
  it("không native module mới", () => {
    for (const src of [SHELL, DASH, PROVIDER]) { expect(src).not.toContain("expo-blur"); expect(src).not.toContain("expo-linear-gradient"); }
  });
});

describe("Android 5.0 + bổ sung Code&Chill", () => {
  const GST = read("components/global-search-tasks.tsx");
  const ANDROID_SHELL = read("components/android-shell.tsx");
  const SYSTEM = read("app/(tabs)/system.tsx");
  it("tìm toàn cục + việc cần làm dữ liệu thật, gắn Android + Windows", () => {
    for (const id of ["global-search-open","tasks-open","global-search-sheet","tasks-sheet"]) expect(GST).toContain(id);
    expect(ANDROID_SHELL).toContain("GlobalSearchTasks");
    expect(SHELL).toContain("GlobalSearchTasks");
    expect(SHELL).toContain('"k"');
    expect(GST).not.toContain("KH-104");
  });
  it("giảm chuyển động + kính trong/đặc trong Hệ thống", () => {
    expect(SYSTEM).toContain("reduced-motion-segmented");
    expect(SYSTEM).toContain("glass-density-segmented");
    expect(PROVIDER).toContain("tiemmay-reduced-motion");
  });
});

describe("Sửa checker 15/12: pill Windows / SALES rộng / header Android", () => {
  const TABS = read("app/(tabs)/_layout.tsx");
  const ANDROID_SHELL2 = read("components/android-shell.tsx");
  it("Windows top pill nhãn không shrink, co giãn theo bề rộng", () => {
    expect(SHELL).toContain("flexShrink: 0");
    expect(SHELL).toContain("collapsed ? 78 : 258"); // sidebar Lumelle 258->78 (16/12)
  });
  it("SALES rộng pill giữa màn trong flow, không khối vàng full-width", () => {
    expect(TABS).toContain("windowsSales");
    expect(TABS).toContain('alignSelf: "center"');
    expect(TABS).toContain("liquid || windowsSales");
  });
  it("header Android co theo 400/375, chip không shrink", () => {
    expect(ANDROID_SHELL2).toContain("width < 400");
    expect(ANDROID_SHELL2).toContain("width < 375");
    expect(ANDROID_SHELL2).toContain("Đã đồng bộ");
  });
});
