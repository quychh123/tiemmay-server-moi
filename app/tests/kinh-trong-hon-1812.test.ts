import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Anh uy quyen 18/12: chinh do trong suot nhu anh dashboard kinh
// (the kinh toi trong, aurora violet/teal xuyen qua, vien sang manh,
// highlight tren). Ban 1626 the .08/.10, modal/sheet .92/.97 con dac,
// nhieu mat phone (accounts/backup/customers/settings/system/PIN/
// vietqr/banner/cart/toast) chua theo he token 1626.
// He token moi (phone clear): the .045, lop trong/input .03, chip .04,
// nav pill .035, modal/sheet/toast toi .88, vien .30-.36, aurora
// violet/sky .46, muted sang hon #c3d0e2 de giu tuong phan.
// Windows Lumelle wide + kinh dac (regular) + nut prominent trang
// chu toi + fix ghost 1626 giu nguyen.
const read = (p: string) => readFileSync(p, "utf8");
const PHONE_FILES = [
  "app/(tabs)/accounts.tsx", "app/(tabs)/backup.tsx", "app/(tabs)/cashbook.tsx",
  "app/(tabs)/customers.tsx", "app/(tabs)/inventory.tsx", "app/(tabs)/orders.tsx",
  "app/(tabs)/repairs.tsx", "app/(tabs)/sales.tsx", "app/(tabs)/settings.tsx",
  "app/(tabs)/system.tsx", "app/(tabs)/transactions.tsx", "app/(tabs)/_layout.tsx",
  "app/_layout.tsx", "components/android-shell.tsx", "components/auto-update-banner.tsx",
  "components/change-pin-card.tsx", "components/confirm-modal.tsx",
  "components/dashboard-android.tsx", "components/global-search-tasks.tsx",
  "components/internal-auth-gate.tsx", "components/liquid-glass.tsx",
  "components/period-bar.tsx", "components/repairs-form-native.tsx",
  "components/vietqr-modal.tsx",
];

describe("kinh trong hon 18/12 — he token phone", () => {
  const THEME = read("lib/theme-provider.tsx");
  it("theme phone: the/lop trong/modal/vien/aurora/muted moi", () => {
    expect(THEME).toContain('surface: solid ? "rgba(30,41,59,0.96)" : "rgba(255,255,255,0.045)"');
    expect(THEME).toContain('surface2: solid ? "rgba(30,41,59,0.92)" : "rgba(255,255,255,0.03)"');
    expect(THEME).toContain('modalSurface: "rgba(13,20,33,0.88)"');
    expect(THEME).toContain('border: "rgba(255,255,255,0.30)"');
    expect(THEME).toContain('glassRegular: solid ? "rgba(30,41,59,0.96)" : "rgba(255,255,255,0.045)"');
    expect(THEME).toContain('glassClear: solid ? "rgba(30,41,59,0.92)" : "rgba(255,255,255,0.03)"');
    expect(THEME).toContain('muted: "#c3d0e2"');
    expect(THEME).toContain('stopColor="#8b5cf6" stopOpacity={0.46}');
    expect(THEME).toContain('stopColor="#38bdf8" stopOpacity={0.46}');
    expect(THEME).not.toContain("BlurView");
    expect(THEME).not.toContain("backdropFilter");
  });

  it("Windows Lumelle wide giu nguyen token", () => {
    expect(THEME).toContain('surface: solid ? "rgba(255,255,255,0.11)" : "rgba(255,255,255,0.07)"');
    expect(THEME).toContain('modalSurface: "rgba(32,18,32,0.97)"');
    expect(THEME).toContain('modalSurface: "rgba(255,251,247,0.98)"');
  });

  it("khong mat phone nao con alpha cu dac (.10/.17/.08 the, .92/.97 modal)", () => {
    for (const f of PHONE_FILES) {
      const t = read(f);
      // windowsSales branch chet trong _layout (display none truoc) la
      // Windows, khong tinh; chi kiem nhanh phone.
      const body = f.endsWith("(tabs)/_layout.tsx")
        ? t.replace('backgroundColor: "rgba(47,55,66,0.92)"', "")
        : t;
      expect(body, f).not.toContain("rgba(255,255,255,0.10)");
      expect(body, f).not.toContain("rgba(255,255,255,0.17)");
      expect(body, f).not.toContain("rgba(13,20,33,0.97)");
      expect(body, f).not.toContain("rgba(13,20,33,0.92)");
      expect(body, f).not.toContain("rgba(47,55,66,0.97)");
      expect(body, f).not.toContain("#9fb0c3");
    }
  });

  it("nav pill/segmented/chip/cart/toast/input theo he moi", () => {
    const tab = read("app/(tabs)/_layout.tsx");
    const pill = tab.slice(tab.indexOf('testID="glass-nav-pill"'), tab.indexOf('testID="glass-nav-lens"'));
    expect(pill).toContain('backgroundColor: "rgba(255,255,255,0.035)"');
    expect(pill).toContain('borderColor: "rgba(255,255,255,0.36)"');
    const lens = tab.slice(tab.indexOf('testID="glass-nav-lens"'), tab.indexOf('testID="screen-enter"'));
    expect(lens).toContain('backgroundColor: "rgba(217,230,74,0.22)"');
    const liquid = read("components/liquid-glass.tsx");
    expect(liquid).toContain('? "rgba(255,255,255,0.04)"');
    expect(liquid).toContain('phoneDark ? "rgba(255,255,255,0.30)"');
    const sales = read("app/(tabs)/sales.tsx");
    expect(sales).toContain('backgroundColor: "rgba(255,255,255,0.07)"'); // cart bar 50
    expect(sales).toContain('backgroundColor: "rgba(13,20,33,0.88)"'); // sheet 50
    const period = read("components/period-bar.tsx");
    expect(period).toContain('backgroundColor: phoneDark ? "rgba(13,20,33,0.88)"');
    expect(period).not.toContain("rgba(248,250,252,0.97)");
    const css = read("global.css");
    const phoneCss = css.slice(css.indexOf("@media (max-width: 699px)"), css.indexOf("@media (min-width: 700px)"));
    expect(phoneCss).toContain("background-color: rgba(255,255,255,0.03) !important");
    expect(phoneCss).toContain("background-color: rgba(255,255,255,0.055) !important");
    expect(phoneCss).toContain("color: #c3d0e2 !important");
  });

  it("prominent trang chu toi + ghost fix 1626 giu nguyen", () => {
    const liquid = read("components/liquid-glass.tsx");
    expect(liquid).toContain('backgroundColor: phoneDark ? "#ffffff"');
    expect(liquid).toContain('phoneDark ? "#0b1220"');
    const tab = read("app/(tabs)/_layout.tsx");
    expect(tab).not.toContain("screenEnter");
    expect(tab).toContain("lazy: false");
    expect(tab).toContain('sceneStyle: { backgroundColor: "transparent" }');
  });

  it("tuong phan muted moi tren dinh aurora violet/sky + the .045 >= 4", () => {
    const lum = (rgb: number[]) => {
      const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
    };
    const comp = (fg: number[], a: number, bg: number[]) => fg.map((v, i) => v * a + bg[i] * (1 - a));
    const cr = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const base = [7, 11, 18];
    for (const peak of [[139, 92, 246], [56, 189, 248]]) {
      const card = comp([255, 255, 255], 0.045, comp(peak, 0.46, base));
      expect(cr([195, 208, 226], card)).toBeGreaterThanOrEqual(4);
      expect(cr([244, 247, 251], card)).toBeGreaterThanOrEqual(5.5);
    }
    // modal .88 tren scrim .55 + dinh violet: chu trang/muted doc tot
    const modal = comp([13, 20, 33], 0.88, comp([0, 0, 0], 0.55, comp([139, 92, 246], 0.46, base)));
    expect(cr([244, 247, 251], modal)).toBeGreaterThanOrEqual(10);
    expect(cr([195, 208, 226], modal)).toBeGreaterThanOrEqual(6);
  });
});
