import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Ap lai Obsidian vao RUOT tung tab Android 21/12 (anh che 1119/1155:
// "Khong giong demo luon / Te thay nen giao dien / May tab ben trong
// khong thay a" + "Da dua ra demo lam te le vay"): mot dot duy nhat,
// checklist demo do duoc phai dung trong tung tab, khong chi nen.
// Demo: stringers-demo-2112 (Obsidian) + stringers-phieu-2112 (form).
// Windows giu Lumelle: file lumelle/dashboard-web/windows-*/repairs-
// form-web khong chua token Obsidian ruot tab.
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const has = (p: string) => existsSync(new URL(`../${p}`, import.meta.url));

const TABS = [
  "components/dashboard-android.tsx", // Tong quan + Viec can lam
  "app/(tabs)/sales.tsx", // Ban nhanh + gio/thanh toan
  "app/(tabs)/repairs.tsx", // Sua chua + chi tiet
  "components/repairs-form-native.tsx", // form phieu
  "app/(tabs)/orders.tsx", // Don hang
  "app/(tabs)/transactions.tsx", // Giao dich
  "app/(tabs)/inventory.tsx", // Kho
  "app/(tabs)/cashbook.tsx", // So quy + Doi soat
  "app/(tabs)/customers.tsx", // Khach + cong no
  "app/(tabs)/system.tsx", // He thong
  "app/(tabs)/settings.tsx", // Cai dat / Doi chieu
  "app/(tabs)/accounts.tsx", // Tai khoan
  "app/(tabs)/backup.tsx", // Sao luu (trong He thong)
  "components/internal-auth-gate.tsx", // PIN/login
];

describe("ap Obsidian ruot tung tab Android 21/12", () => {
  it("token dung chung lib/obsidian.ts dung thong so demo do duoc", () => {
    expect(has("lib/obsidian.ts")).toBe(true);
    const t = read("lib/obsidian.ts");
    for (const s of [
      'panel: "#FFFFFF"', // card trang 6%
      'rim: "rgba(110,155,200,0.45)"', // rim trang 12%
      'divider: "#DFE1E6"',
      'chip: "#E4EFFD"',
      'fchipOn: "#E4EFFD"',
      'fchipRim: "rgba(110,155,200,0.45)"',
      'cta: "#0A7AFF"', 'onCta: "#FFFFFF"',
      'addBtn: "#E4EFFD"',
      'nav: "#FFFFFF"',
      'navLens: "#E4EFFD"',
      'sheet: "#FFFFFF"', // #FFFFFF 90% de suong xuyen
      'qty: "#E4EFFD"',
      'tertiary: "#70747E"', 'secondary: "#5F646E"', 'ink: "#0A0B0F"',
      'glow: "#4F86B0"', 'positive: "#14663F"',
      'negative: "#C2493E"', 'amber: "#8A5A00"',
      "radiusPanel: 18", "radiusHero: 14", "radiusTile: 12",
      "padding: 16", "gap: 12", "margin: 18", "section: 12",
      "rowHeight: 56",
      "fontSize: 36", // hero figure
      "fontSize: 27", // figure
      "fontSize: 30", // headline token
      "fontSize: 10", // micro-label
      "letterSpacing: 0.8",
      'textTransform: "uppercase"',
      "borderRadius: 999", // CTA/chip/nav pill
      "minHeight: 48",
    ]) expect(t, s).toContain(s);
  });

  it("moi tab Android dung token Obsidian (khong tab nao con ao cu)", () => {
    for (const f of TABS) {
      const s = read(f);
      expect(s, f).toMatch(/from "@\/lib\/obsidian"|OBSIDIAN|obsidian/);
      // Ao cu: chon vang Name Pill / lens vang khong con trong tab phone.
      expect(s, f).not.toContain("rgba(245,197,24");
      expect(s, f).not.toContain("rgba(255,223,107");
      // vang 250,204,21 con lai chi o nhanh Windows (customers focus/active
      // khi !isPhone) — phone khong duoc dung: cam mau nay dung sau isPhone ?.
      expect(s, f).not.toMatch(/isPhone \?[^:\n]*rgba\(250,204,21/);
    }
  });

  it("segmented/fchip on trang 14% chu ink, khong lens trang dac chu den", () => {
    const lg = read("components/liquid-glass.tsx");
    expect(lg).toContain('phoneDark ? "#FFFFFF"');
    expect(lg).not.toContain('phoneDark ? "#ffffff"');
    expect(lg).not.toContain('phoneDark ? "#0B0C0E" : glassLens');
    // Nhan nhan scale .98 / 120ms, reduced-motion ton trong.
    expect(read("lib/motion.ts")).toContain("pressMs: 120");
    expect(lg).toContain("0.98");
    // Khong bong do phone: shadowOpacity phone = 0, khong specular shine.
    expect(lg).not.toContain("glass-specular");
  });

  it("nav pill noi margin 14, lens pill tron trang 14%, nhan 10/500", () => {
    const l = read("app/(tabs)/_layout.tsx");
    expect(l).toContain("const navSide = 22");
    expect(l).toContain("OBSIDIAN.nav");
    expect(l).toContain("OBSIDIAN.navLens");
    expect(l).toContain("borderRadius: 999");
    expect(l).not.toContain('fontWeight: focused ? "850"');
  });

  it("Tong quan: hero 44, arc glacier mong 1 glow, khong progress glacier", () => {
    const d = read("components/dashboard-android.tsx");
    expect(d).toContain("fontSize: 36");
    expect(d).toContain("strokeWidth={2}");
    expect(d).toContain("OBSIDIAN.glow");
    expect(d).not.toContain("dash-toi-progress");
    expect(d).not.toContain("dash-toi-kpi-");
    expect(d).toContain("paddingHorizontal: 14"); // gon 24/12
    expect(d).toContain("borderRadius: 14");
    expect(d).toContain("borderRadius: 18");
  });

  it("sheet/modal/toast/banner: sheet #FFFFFF bo26, toast trang chu den", () => {
    const pb = read("components/period-bar.tsx");
    expect(pb).toContain("OBSIDIAN.toast");
    expect(pb).toContain("OBSIDIAN.onCta");
    for (const f of [
      "components/confirm-modal.tsx", "components/vietqr-modal.tsx",
      "components/auto-update-banner.tsx", "components/global-search-tasks.tsx",
    ]) {
      const s = read(f);
      expect(s, f).toMatch(/OBSIDIAN|obsidian/);
      // vang 250,204,21 con lai chi o nhanh Windows (customers focus/active
      // khi !isPhone) — phone khong duoc dung: cam mau nay dung sau isPhone ?.
      expect(s, f).not.toMatch(/isPhone \?[^:\n]*rgba\(250,204,21/);
    }
    expect(read("components/repairs-form-native.tsx")).toContain("borderTopLeftRadius: OBSIDIAN_FORM.sheetRadius"); // 22/12 gon sheet r20
  });

  it("theme phone: primary/soft khong con glacier/vang fill, chip trang 10%", () => {
    const tp = read("lib/theme-provider.tsx");
    const phone = tp.slice(tp.indexOf("if (isPhone && colorScheme"), tp.indexOf("if (!isPhone)"));
    expect(phone).toContain('primary: "#0A7AFF"');
    expect(phone).toContain('successSoft: "#D9F2E4"');
    expect(phone).toContain('errorSoft: "#FBE7E3"');
    expect(phone).toContain('selectedBg: "#E4EFFD"');
    expect(phone).not.toContain('primary: "#4F86B0"');
    // Windows Lumelle nguyen token.
    expect(tp).toContain("#0E0F13");
    expect(tp).toContain("#0E0F13");
  });

  // Vong sua NO-GO checker 21/12: 3 loi (1 Vua cat so KPI/tieu de Khach,
  // 2 Nhe modal Khach lech sheet + avatar So quy cam soft-fill).
  it("Khach: KPI tong cong no full-width 2 cot demo, tieu de xuong dong khong ellipsis", () => {
    const c = read("app/(tabs)/customers.tsx");
    // Bo cuc: hang 2 the (tong khach/khach dang no) + the tong cong no
    // full-width rieng (demo kpi-grid 2 cot; so tien dai that khong bi
    // ep vao the 1/3 ~84px long o 412, ~67px o 360 nhu ban NO-GO).
    // 23/12 Manus: KPI 1 dai gon Tong khach | Dang no | Tong cong no.
    expect(c).toContain('testID="customers-kpi-strip"');
    expect(c).toContain("flexBasis: 0, flex: 1.6");
    expect(c).toContain("Khách nợ");
    expect(c).not.toMatch(/numberOfLines=\{1\} adjustsFontSizeToFit minimumFontScale=\{0\.8\}[^>]*Khách hàng/);
    // Vong 2 Manus: bo adjustsFontSizeToFit (web ellipsis cat so), o cong
    // no flex 1.6 + font 18 + nhan gon, so tron khong cat @360/393/412.
    expect(c).toContain('testID="customers-kpi-debt-total"');
    expect(c).not.toContain("minimumFontScale={0.55}");
  });

  it("Khach: modal thu no/tao khach chuan sheet demo r26 tren pad20 grab40x5 trang25%", () => {
    const c = read("app/(tabs)/customers.tsx");
    expect(c).toContain("borderRadius: OBSIDIAN_FORM.sheetRadius"); // 22/12 gon sheet r20
    expect(c).not.toContain("borderTopRightRadius: 26"); // 22/12 gon r20 token
    expect(c).toContain("padding: OBSIDIAN_FORM.sheetPadding"); // 22/12 gon sheet pad16
    expect(c).not.toContain("borderRadius: 30");
    expect(c).not.toContain("paddingTop: 12");
    const grabs = c.match(/width: 40, height: 5, borderRadius: 99, backgroundColor: "#C9D4E2"/g) ?? [];
    expect(grabs.length).toBe(2); // thu no + tao khach
    expect(c).not.toContain("width: 46, height: 5");
    expect(c).toContain('backgroundColor: "rgba(255,255,255,0.07)"'); // Windows V45 ghost, phone sheet giu Obsidian
  });

  it("So quy: avatar hoan chip trang Obsidian nhu tab khac, het soft-fill cam", () => {
    const cb = read("app/(tabs)/cashbook.tsx");
    expect(cb).toContain('orange: { bg: "#FBEED3", fg: "#8A5A00" }');
    expect(cb).not.toContain("rgba(251,146,60,0.12)");
  });

  it("Windows file Lumelle khong chua token ruot tab Obsidian", () => {
    for (const f of [
      "components/v45-ui.tsx", "components/dashboard-web.tsx",
      "components/windows-main-tabs.tsx", "components/repairs-form-web.tsx",
    ]) {
      expect(read(f), f).not.toContain("@/lib/obsidian");
    }
  });
});
