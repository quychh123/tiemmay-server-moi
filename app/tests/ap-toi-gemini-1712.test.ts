import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const THEME = read("lib/theme-provider.tsx");
const DASH = read("components/dashboard-android.tsx");
const TAB = read("app/(tabs)/_layout.tsx");
const GLASS = read("components/liquid-glass.tsx");
const CSS = read("global.css");
const MOTION = read("lib/motion.ts");
const SALES = read("app/(tabs)/sales.tsx");
const ACCOUNTS = read("app/(tabs)/accounts.tsx");
const BACKUP = read("app/(tabs)/backup.tsx");
const CUSTOMERS = read("app/(tabs)/customers.tsx");
const CHANGE_PIN = read("components/change-pin-card.tsx");
const TRANSACTIONS = read("app/(tabs)/transactions.tsx");
const REPAIRS_FORM = read("components/repairs-form-native.tsx");

// Ao toi Gemini+Magnific 17/12 (anh chot 15:46 "ao cu del di ao moi
// them vao"): Android/narrow toan app nen #070b12 aurora sky/slate,
// the rgba(255,255,255,.10) vien rgba(255,255,255,.09) bo18, chu #f4f7fb
// muted #9fb0c3 accent #38bdf8 ok #34d399 warn #fbbf24 danger
// #f87171, nav lens pill trang chu toi, sheet rgba(16,23,38,.97).
// Windows wide Lumelle giu nguyen.
describe("ap ao toi Gemini Android 17/12", () => {
  it("theme phone: palette toi demo, nen #070b12 aurora sky/slate, khong ao trang", () => {
    expect(THEME).toContain('primary: "#38bdf8"');
    expect(THEME).toContain('surface: solid ? "rgba(30,41,59,0.96)" : "rgba(255,255,255,0.045)"');
    expect(THEME).toContain('modalSurface: "rgba(13,20,33,0.88)"');
    expect(THEME).toContain('foreground: "#f4f7fb"');
    expect(THEME).toContain('muted: "#c3d0e2"');
    expect(THEME).toContain('border: "rgba(255,255,255,0.30)"');
    expect(THEME).toContain('success: "#34d399"');
    expect(THEME).toContain('warning: "#fbbf24"');
    expect(THEME).toContain('error: "#fb7185"');
    expect(THEME).toContain('"#070b12"');
    expect(THEME).toContain('stopColor="#38bdf8" stopOpacity={0.46}');
    expect(THEME).not.toContain("#f7f9fc");
    expect(THEME).not.toContain("#3157d5");
    expect(THEME).not.toContain("#172033");
    // Windows Lumelle nguyen token.
    expect(THEME).toContain('background: "#FFF4EC"');
    expect(THEME).toContain('foreground: "#FFF8F3"');
    expect(THEME).toContain('"#160D16"');
  });

  it("dashboard narrow: hero 30/700 + ring % da thu + pill, stats 2x2 progress, chart pill max24 cao140 active sky", () => {
    expect(DASH).toContain('panel: "rgba(255,255,255,0.045)"');
    expect(DASH).toContain('accent: "#38bdf8"');
    expect(DASH).toContain('testID="liquid-hero-ring"');
    expect(DASH).toContain("strokeDashoffset");
    expect(DASH).toContain("fontSize: 30");
    expect(DASH).toContain("borderRadius: 20");
    expect(DASH).toContain("maxWidth: 24");
    expect(DASH).toContain("height: 140");
    expect(DASH).toContain('backgroundColor: "#38bdf8"');
    expect(DASH).not.toContain("#3157d5");
    expect(DASH).not.toContain("#f7f9fc");
    expect(DASH).not.toContain("#172033");
    // Nhan pham vi + so that giu nguyen.
    expect(DASH).toContain("CÒN NỢ · TOÀN THỜI GIAN");
    expect(DASH).toContain("dash.cashCollectedNet");
  });

  it("nav narrow: pill toi blur, lens pill trang truot, active chu toi inactive muted, elevation 0", () => {
    const pill = TAB.slice(TAB.indexOf('testID="glass-nav-pill"'), TAB.indexOf('testID="glass-nav-lens"'));
    expect(pill).toContain('backgroundColor: "rgba(255,255,255,0.035)"');
    expect(pill).toContain("elevation: 0");
    const lens = TAB.slice(TAB.indexOf('testID="glass-nav-lens"'), TAB.indexOf('testID="screen-enter"'));
    expect(lens).toContain('backgroundColor: "rgba(217,230,74,0.22)"');
    expect(lens).toContain("borderRadius: 18"); // lens gon 19/12 theo anh anh
    expect(lens).toContain("elevation: 0");
    expect(TAB).toContain('tabBarActiveTintColor: liquid ? "#f2f8b8"');
    expect(TAB).toContain('tabBarInactiveTintColor: liquid ? "#c3d0e2"');
    expect(TAB).toContain('detachInactiveScreens={Platform.OS === "web"}');
    expect(TAB).not.toContain("#3157d5");
    expect(TAB).not.toContain("rgba(255,255,255,0.78)");
  });

  it("liquid-glass phoneDark: segmented lens trang chu toi, prominent trang, scroll-edge toi", () => {
    expect(GLASS).toContain('const phoneDark = colors.foreground === "#f4f7fb"');
    expect(GLASS).not.toContain("phoneWhite");
    expect(GLASS).toContain('phoneDark ? "#f4f7fb"');
    expect(GLASS).toContain("rgba(7,11,18,");
    expect(GLASS).not.toContain("#3157d5");
    expect(GLASS).not.toContain("#172033");
  });

  it("input narrow toi trong global.css, Windows rong giu input sang Lumelle", () => {
    const narrow = CSS.slice(CSS.indexOf("@media (max-width: 699px)"));
    expect(narrow).toContain("color: #f4f7fb !important");
    expect(narrow).toContain("caret-color: #38bdf8");
    expect(narrow).toContain("color-scheme: dark");
    expect(narrow).not.toContain("#3157d5");
    expect(narrow).not.toContain("#172033");
  });

  it("motion demo toi: panel .26s, lens .32s, rise stagger, KPI dem 950ms", () => {
    expect(MOTION).toContain("screenMs: 260");
    expect(MOTION).toContain("navLensMs: 300");
    expect(DASH).not.toContain("duration: 950"); // fix lag 18/12: bo countup, so hien ngay
  });

  it("grep sot ao trang cu = 0 o nhanh narrow (app/components/lib, tru file wide Lumelle)", () => {
    const wideOnly = new Set([
      "components/dashboard-web.tsx",
      "components/lumelle-ui.tsx",
      "components/windows-main-tabs.tsx",
      // theme-provider chua ca palette Windows Lumelle (surface .62
      // light) — nhanh phone da assert rieng o test dau.
      "lib/theme-provider.tsx",
    ]);
    const oldTokens = ["#f7f9fc", "#3157d5", "#172033", "rgba(252,253,255,0.97)", "rgba(55,65,85,0.64)", "rgba(55,65,85,0.72)", "rgba(100,116,139,0.18)", "rgba(100,116,139,0.28)", "rgba(49,87,213", "rgba(255,255,255,0.62)", "rgba(255,255,255,0.46)", 'backgroundColor: isPhone ? "rgba(255,255,255,0.55)"', 'backgroundColor: "rgba(255,255,255,0.92)"', 'backgroundColor: "rgba(255,255,255,0.97)"', 'backgroundColor: isPhone ? "rgba(255,255,255,0.97)"'];
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(join(process.cwd(), dir))) {
        const rel = `${dir}/${name}`;
        if (statSync(join(process.cwd(), rel)).isDirectory()) walk(rel);
        else if (/\.(tsx|ts)$/.test(name) && !wideOnly.has(rel)) {
          const src = read(rel);
          for (const t of oldTokens) if (src.includes(t)) hits.push(`${rel}: ${t}`);
          // Nen trang alpha cao (>=.40) moi dang ternary/thang deu la ao
          // trang sot (N1 footer .92, N2 input .55); vien trang .55 o
          // liquid-glass khong phai nen nen khong bat.
          for (const m of src.matchAll(/backgroundColor:\s*(?:isPhone \? )?"rgba\(255,255,255,0\.([4-9]\d)\)"/g)) hits.push(`${rel}: backgroundColor white .${m[1]}`);
        }
      }
    };
    walk("app"); walk("components"); walk("lib");
    expect(hits).toEqual([]);
  });

  // Vong 2 (checker NO-GO N1/N2 + 4 Nhe 17/12): footer sheet gio toi,
  // 9 input phone toi native (khong dua global.css), badge/demoSub/
  // nut Xem gio/tay keo theo spec muted.
  it("N1 footer sheet gio toi .97, tong sang + nut checkout trang chu toi doc ro", () => {
    const footer = SALES.slice(SALES.indexOf("mobileSheetFooter50: {"), SALES.indexOf("mobileCheckoutBtnText50: {"));
    expect(footer).toContain('backgroundColor: "rgba(13,20,33,0.88)"');
    expect(footer).not.toContain("rgba(255,255,255,0.92)");
    expect(footer).toContain('mobileSheetFooterAmount50: { color: "#f4f7fb" }');
    expect(footer).toContain('mobileCheckoutBtn50: { minHeight: 48, borderRadius: 14, backgroundColor: "#ffffff" }'); // demo btn-main 48/14 (Kho/Ban nhanh 17/12)
    // Nut Xem gio phan biet cartbar trang .97: nen toi + vien + chu sang.
    const view = SALES.slice(SALES.indexOf("mobileCartView50: {"), SALES.indexOf("mobileCartCountPill50: {"));
    expect(view).toContain('backgroundColor: "#d9e64a"');
    expect(view).toContain("borderWidth: 1");
    expect(view).toContain('mobileCartViewText50: { color: "#1c2405", fontWeight: "800" }');
  });

  it("N2 9 input phone nen soft .05 chu #f4f7fb placeholder muted, native doc duoc", () => {
    const soft = 'backgroundColor: isPhone ? "rgba(255,255,255,0.03)"';
    const count = (src: string, t: string) => src.split(t).length - 1;
    expect(count(ACCOUNTS, soft)).toBe(1);
    expect(count(BACKUP, soft)).toBe(4);
    expect(count(CUSTOMERS, soft)).toBe(3);
    expect(count(CHANGE_PIN, soft)).toBe(1);
    for (const src of [ACCOUNTS, BACKUP, CUSTOMERS, CHANGE_PIN]) {
      expect(src).not.toContain('backgroundColor: isPhone ? "rgba(255,255,255,0.55)"');
      expect(src).toContain('color: isPhone ? "#f4f7fb" : colors.foreground');
      expect(src).toContain('placeholderTextColor={isPhone ? "#c3d0e2" : colors.muted}');
    }
  });

  it("4 Nhe: badge neutral + demoSub muted #9fb0c3, tay keo sheet trang .14", () => {
    expect(SALES).toContain('neutral: { backgroundColor: "rgba(255,255,255,0.07)", color: "#c3d0e2" }');
    expect(SALES).not.toContain("rgba(55,65,85,0.72)");
    expect(TRANSACTIONS).toContain('demoSub: { color: "#c3d0e2"');
    expect(TRANSACTIONS).not.toContain("#64748b");
    expect(REPAIRS_FORM).not.toContain("rgba(100,116,139,0.28)");
    expect(REPAIRS_FORM).toContain('width: 46, height: 5, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.07)"');
  });
});
