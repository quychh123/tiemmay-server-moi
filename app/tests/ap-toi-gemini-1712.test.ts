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
// them vao"): Android/narrow toan app nen #0B0C0E aurora sky/slate,
// the rgba(255,255,255,.10) vien rgba(255,255,255,.09) bo18, chu #F4F7FA
// muted #9fb0c3 accent #9DC5E3 ok #8FD3A6 warn #F0A93B danger
// #f87171, nav lens pill trang chu toi, sheet rgba(16,23,38,.97).
// Windows wide Lumelle giu nguyen.
describe("ap ao toi Gemini Android 17/12", () => {
  it("theme phone: palette toi demo, nen #0B0C0E aurora sky/slate, khong ao trang", () => {
    expect(THEME).toContain('primary: "#F4F7FA"'); // CTA trang Obsidian
    expect(THEME).toContain('surface: solid ? "rgba(27,29,32,0.96)" : "rgba(255,255,255,0.06)"');
    expect(THEME).toContain('modalSurface: "#15181C"');
    expect(THEME).toContain('foreground: "#F4F7FA"');
    expect(THEME).toContain('muted: "#A9B4BE"');
    expect(THEME).toContain('border: "rgba(255,255,255,0.12)"');
    expect(THEME).toContain('success: "#8FD3A6"');
    expect(THEME).toContain('warning: "#F0A93B"');
    expect(THEME).toContain('error: "#E8948A"');
    expect(THEME).toContain('"#0B0C0E"');
    expect(THEME).toContain('stopColor="#445664"'); // Obsidian mist 21/12
    expect(THEME).not.toContain("#f7f9fc");
    expect(THEME).not.toContain("#3157d5");
    expect(THEME).not.toContain("#172033");
    // Windows Lumelle nguyen token.
    expect(THEME).toContain('background: "#FFF4EC"');
    expect(THEME).toContain('foreground: "#FFF8F3"');
    expect(THEME).toContain('"#160D16"');
  });

  it("dashboard narrow: hero 30/700 + ring % da thu + pill, stats 2x2 progress, chart pill max24 cao140 active sky", () => {
    expect(DASH).toContain('panel: "rgba(255,255,255,0.06)"');
    expect(DASH).toContain('accent: OBSIDIAN.glow');
    expect(DASH).toContain('testID="liquid-hero-ring"');
    expect(DASH).toContain("strokeDashoffset");
    expect(DASH).toContain("fontSize: 44");
    expect(DASH).toContain("borderRadius: 28");
    expect(DASH).toContain("maxWidth: 24");
    expect(DASH).toContain("height: 140");
    expect(DASH).toContain('backgroundColor: OBSIDIAN.cta'); // CTA trang Obsidian
    expect(DASH).not.toContain("#3157d5");
    expect(DASH).not.toContain("#f7f9fc");
    expect(DASH).not.toContain("#172033");
    // Nhan pham vi + so that giu nguyen.
    expect(DASH).toContain("CÒN NỢ · TOÀN THỜI GIAN");
    expect(DASH).toContain("dash.cashCollectedNet");
  });

  it("nav narrow: pill toi blur, lens pill trang truot, active chu toi inactive muted, elevation 0", () => {
    const pill = TAB.slice(TAB.indexOf('testID="glass-nav-pill"'), TAB.indexOf('testID="glass-nav-lens"'));
    expect(pill).toContain('backgroundColor: OBSIDIAN.nav');
    expect(pill).toContain("elevation: 0");
    const lens = TAB.slice(TAB.indexOf('testID="glass-nav-lens"'), TAB.indexOf('testID="screen-enter"'));
    expect(lens).toContain('backgroundColor: OBSIDIAN.navLens');
    expect(lens).toContain("borderRadius: 999"); // lens pill Obsidian
    expect(lens).toContain("elevation: 0");
    expect(TAB).toContain('tabBarActiveTintColor: liquid ? OBSIDIAN.ink');
    expect(TAB).toContain('tabBarInactiveTintColor: liquid ? OBSIDIAN.secondary');
    expect(TAB).toContain('detachInactiveScreens={Platform.OS === "web"}');
    expect(TAB).not.toContain("#3157d5");
    expect(TAB).not.toContain("rgba(255,255,255,0.78)");
  });

  it("liquid-glass phoneDark: segmented lens trang chu toi, prominent trang, scroll-edge toi", () => {
    expect(GLASS).toContain('const phoneDark = colors.foreground === "#F4F7FA"');
    expect(GLASS).not.toContain("phoneWhite");
    expect(GLASS).toContain('phoneDark ? OBSIDIAN.fchipOn');
    expect(GLASS).toContain("rgba(11,12,14,");
    expect(GLASS).not.toContain("#3157d5");
    expect(GLASS).not.toContain("#172033");
  });

  it("input narrow toi trong global.css, Windows rong giu input sang Lumelle", () => {
    const narrow = CSS.slice(CSS.indexOf("@media (max-width: 699px)"));
    expect(narrow).toContain("color: #F4F7FA !important");
    expect(narrow).toContain("caret-color: #F4F7FA");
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
    expect(footer).toContain('backgroundColor: OBSIDIAN.sheet');
    expect(footer).not.toContain("rgba(255,255,255,0.92)");
    expect(footer).toContain('mobileSheetFooterAmount50: { color: "#F4F7FA" }');
    expect(footer).toContain('mobileCheckoutBtn50: { minHeight: OBSIDIAN_FORM.saveHeight, borderRadius: 999, backgroundColor: OBSIDIAN.cta }'); // 22/12 gon CTA 48
    // Nut Xem gio phan biet cartbar trang .97: nen toi + vien + chu sang.
    const view = SALES.slice(SALES.indexOf("mobileCartView50: {"), SALES.indexOf("mobileCartCountPill50: {"));
    expect(view).toContain('backgroundColor: OBSIDIAN.cta');
    expect(view).toContain("borderWidth: 1");
    expect(view).toContain('mobileCartViewText50: { color: "#0B0C0E", fontWeight: "800" }');
  });

  it("N2 9 input phone nen soft .05 chu #F4F7FA placeholder muted, native doc duoc", () => {
    const soft = 'backgroundColor: isPhone ? OBSIDIAN.inputBg'; // input demo phieu
    const count = (src: string, t: string) => src.split(t).length - 1;
    expect(count(ACCOUNTS, soft)).toBe(1);
    expect(count(BACKUP, soft)).toBe(4);
    expect(count(CUSTOMERS, soft)).toBe(3);
    expect(count(CHANGE_PIN, soft)).toBe(1);
    for (const src of [ACCOUNTS, BACKUP, CUSTOMERS, CHANGE_PIN]) {
      expect(src).not.toContain('backgroundColor: isPhone ? "rgba(255,255,255,0.55)"');
      expect(src).toContain('color: isPhone ? "#F4F7FA" : colors.foreground');
      expect(src).toContain('placeholderTextColor={isPhone ? "#A9B4BE" : colors.muted}');
    }
  });

  it("4 Nhe: badge neutral + demoSub muted #9fb0c3, tay keo sheet trang .14", () => {
    expect(SALES).toContain('neutral: { backgroundColor: "rgba(255,255,255,0.07)", color: "#A9B4BE" }');
    expect(SALES).not.toContain("rgba(55,65,85,0.72)");
    expect(TRANSACTIONS).toContain('demoSub: { color: OBSIDIAN.secondary');
    expect(TRANSACTIONS).not.toContain("#64748b");
    expect(REPAIRS_FORM).not.toContain("rgba(100,116,139,0.28)");
    expect(REPAIRS_FORM).toContain('width: 40, height: 5, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.25)"'); // grab demo
  });
});
