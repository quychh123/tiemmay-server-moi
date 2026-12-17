import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const TAB = read("app/(tabs)/_layout.tsx");
const ROOT = read("app/_layout.tsx");
const DASH = read("components/dashboard-android.tsx");
const GLASS = read("components/liquid-glass.tsx");
const THEME = read("lib/theme-provider.tsx");
const CONFIRM = read("components/confirm-modal.tsx");
const CSS = read("global.css");
const PERIOD = read("components/period-bar.tsx");

// Kinh trong suot 17/12: ban 1149 nen dac #f7f9fc o scene/wrapper/native
// che aurora ThemeProvider, the/nav/seg composite dac #fcfdfe/#fdfdfe +
// elevation 10/12/5, icon active trang tren lens indigo dac khong hien
// tren may that -> icon/nhan mat. Demo chuan demo-android-trang.html:
// kinh the rgba(255,255,255,.68->.46) vien trang .82, nav .78 bo26,
// sheet rgba(252,253,255,.97), input .62, muc #172033, accent #3157d5.
describe("kinh trong suot Android 17/12 (demo trang cao cap)", () => {
  it("aurora xuyen qua: scene/wrapper/Stack/nav-theme trong suot, khong nen dac native", () => {
    expect(TAB).toContain('sceneStyle: { backgroundColor: "transparent" }');
    const wrap = TAB.slice(TAB.indexOf('testID="screen-enter"'), TAB.indexOf("<Tabs"));
    expect(wrap).toContain('backgroundColor: "transparent"');
    expect(TAB).not.toContain('backgroundColor: "#f7f9fc"');
    expect(ROOT).toContain('background: "transparent"');
    expect(ROOT).toContain('contentStyle: { backgroundColor: "transparent" }');
    expect(ROOT).not.toContain('"#f7f9fc"');
    // Man khong active van an that native (display none khi
    // detachInactiveScreens=false) nen trong suot khong chong hinh.
    expect(TAB).toContain('detachInactiveScreens={Platform.OS === "web"}');
    // Aurora demo con nguyen o ThemeProvider.
    expect(THEME).toContain('stopColor="#93c5fd"');
    expect(THEME).toContain('stopColor="#c4b5fd"');
    expect(THEME).toContain('stopColor="#a5f3fc"');
  });

  it("nav pill kinh .78 bo26 elevation 0, lens indigo nhat, icon+nhan active indigo ro", () => {
    const pill = TAB.slice(TAB.indexOf('testID="glass-nav-pill"'), TAB.indexOf('testID="glass-nav-lens"'));
    expect(pill).toContain('backgroundColor: "rgba(255,255,255,0.78)"');
    expect(pill).toContain("borderRadius: 26");
    expect(pill).toContain("elevation: 0");
    expect(pill).not.toContain("#fdfdfe");
    const lens = TAB.slice(TAB.indexOf('testID="glass-nav-lens"'), TAB.indexOf('testID="screen-enter"'));
    expect(lens).toContain('backgroundColor: "rgba(49,87,213,0.14)"');
    expect(lens).toContain("elevation: 0");
    expect(TAB).toContain('tabBarActiveTintColor: liquid ? "#3157d5"');
    expect(TAB).not.toContain('tabBarActiveTintColor: liquid ? "#FFFFFF"');
    expect(TAB).toContain('tabBarInactiveTintColor: liquid ? "rgba(55,65,85,0.64)"');
    // tabBar trong suot elevation 0 (khong dai trang/ghost), xep lop
    // theo thu tu ve pill < lens < tabBar.
    expect(TAB).not.toContain("elevation: 14");
    expect(pill).not.toContain("elevation: 12");
    expect(TAB).not.toContain("elevation: 13");
  });

  it("the dashboard kinh rgba demo + vien trang .82, elevation 0", () => {
    expect(DASH).toContain('panel: "rgba(255,255,255,0.62)"');
    expect(DASH).toContain('panel2: "rgba(255,255,255,0.46)"');
    expect(DASH).not.toContain("#fcfdfe");
    expect(DASH).not.toContain('Platform.OS === "android" ? "#2447a8"');
    expect(DASH).toContain("elevation: 0");
    expect(DASH).not.toContain("elevation: 10");
    expect(DASH).toContain('borderColor: "rgba(255,255,255,0.82)"');
  });

  it("segmented kinh .62 elevation 0 Android, lens indigo nhat, chu active indigo", () => {
    expect(GLASS).not.toContain("#fcfdfe");
    expect(GLASS).toContain('"rgba(255,255,255,0.62)"');
    expect(GLASS).toMatch(/Platform\?\.OS === "android" && liquid \? \{ elevation: 0 \}/);
    expect(GLASS).toContain('backgroundColor: liquid ? (phoneWhite ? "rgba(49,87,213,0.14)"');
    expect(GLASS).toContain('phoneWhite ? "#3157d5"');
    // GlassPressable: nen mo Android elevation 0 giu nguyen.
    expect(GLASS).toContain("isTranslucentBg");
  });

  it("sheet/modal/input rgba demo, toast trong suot elevation 0", () => {
    expect(THEME).toContain('modalSurface: "rgba(252,253,255,0.97)"');
    expect(THEME).toContain('surface: solid ? "rgba(255,255,255,0.90)" : "rgba(255,255,255,0.62)"');
    expect(CONFIRM).toContain('backgroundColor: isPhone ? "rgba(252,253,255,0.97)"');
    expect(CONFIRM).toContain('backgroundColor: "rgba(100,116,139,0.22)"');
    // Input phone web kinh .62 demo (khong .55 dac hon/lech demo).
    const phoneCss = CSS.slice(CSS.indexOf("@media (max-width: 699px)"));
    expect(phoneCss).toContain("background-color: rgba(255,255,255,0.62) !important");
    expect(PERIOD).not.toContain("elevation: 12");
  });
});
