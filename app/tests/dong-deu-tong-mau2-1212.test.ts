/**
 * dong-deu-tong-mau2-1212.test.ts — Đồng đều 1 tông duy nhất cho toàn app.
 *
 * Lịch sử: 12/12 đồng đều tông tối mẫu 2 (video anh gửi 19:01 12/12:
 * Dashboard mẫu 2 tối nhưng Bán nhanh / Giao dịch vẫn sáng theo chế độ
 * sáng của máy). 13/12 anh chốt đổi toàn bộ app sang tông SÁNG Coban
 * (demo "Demo Đổi Tông Màu App Quản Lý", "Đổi toàn bộ app, APK luôn") —
 * file test này cập nhật theo tông mới, giữ nguyên cấu trúc kiểm:
 * theme.config.js + ThemeProvider ép light + hook web trả light +
 * màn đăng nhập + Dashboard Android + splash native đều theo token
 * Sáng Coban, không còn mã màu tối mẫu 2 trong code UI.
 *
 * Phạm vi: source-level (như android-dashboard-mau2-1212.test.ts).
 * Render thật + đo màu từng tab được kiểm bằng probe Chrome trên dist
 * mới (xem BAO-CAO-BUILDER-DOI-TONG-MAU.md).
 *
 * Đối chứng âm: các assert về theme Sáng Coban FAIL trên code cũ
 * (theme.config.js tối mẫu 2, ThemeProvider ép dark, hook web trả dark,
 * LOGIN_* tối, splash #101517).
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(APP_DIR, rel), "utf8");

const THEME_CONFIG_SRC = read("theme.config.js");
const THEME_PROVIDER_SRC = read("lib/theme-provider.tsx");
const COLOR_SCHEME_WEB_SRC = read("hooks/use-color-scheme.web.ts");
const AUTH_GATE_SRC = read("components/internal-auth-gate.tsx");
const ANDROID_SRC = read("components/dashboard-android.tsx");
const APP_CONFIG_SRC = read("app.config.ts");
const TAB_LAYOUT_SRC = read("app/(tabs)/_layout.tsx");

// Tông Sáng Coban (anh chốt 13/12, theo đúng demo anh gửi).
const COBALT_TOKENS: Array<[string, string]> = [
  ["primary", "#1D4ED8"],
  ["background", "#F1F5F9"],
  ["surface", "#FFFFFF"],
  ["surface2", "#F8FAFC"],
  ["foreground", "#0F172A"],
  ["muted", "#64748B"],
  ["border", "#E2E8F0"],
  ["success", "#15803D"],
  ["warning", "#B45309"],
  ["error", "#DC2626"],
  ["info", "#0369A1"],
];

// Nền nhạt (soft) đúng rgba trong demo.
const COBALT_SOFT: Array<[string, string]> = [
  ["primarySoft", "rgba(29, 78, 216, 0.11)"],
  ["successSoft", "rgba(21, 128, 61, 0.12)"],
  ["errorSoft", "rgba(220, 38, 38, 0.11)"],
  ["warningSoft", "rgba(180, 83, 9, 0.12)"],
  ["infoSoft", "rgba(3, 105, 161, 0.11)"],
];

// Màu tối mẫu 2 + màu cam cũ — không còn trong theme.config.js.
const OLD_THEME_HEX = [
  "#101517",
  "#192225",
  "#243033",
  "#334144",
  "#b18be8",
  "#81d4bd",
  "#e9c16e",
  "#eff5f2",
  "#9aa9a5",
  "#F6F5F2",
  "#C2410C",
  "#EA580C",
  "#111317",
  "#1A1E24",
  "#94A3B8",
  "#E2E0DA",
  "#2B313B",
  "#22C55E",
  "#F59E0B",
  "#B91C1C",
  "#18181B",
  "#F4F4F5",
];

describe("Đồng đều tông Sáng Coban — 1 theme duy nhất", () => {
  it("theme.config.js: light và dark đều là palette Sáng Coban", () => {
    for (const [name, hex] of [...COBALT_TOKENS, ...COBALT_SOFT]) {
      // Giá trị coban nằm trong object cobalt.
      expect(THEME_CONFIG_SRC).toContain(`${name}: "${hex}"`);
      // Cả 2 scheme đều trỏ cùng 1 giá trị coban.
      expect(THEME_CONFIG_SRC).toContain(
        `{ light: cobalt.${name}, dark: cobalt.${name} }`,
      );
    }
    // Không còn màu cũ nào trong file theme.
    for (const hex of OLD_THEME_HEX) {
      expect(THEME_CONFIG_SRC).not.toContain(hex);
    }
    expect(THEME_CONFIG_SRC).toContain("module.exports = { themeColors }");
  });

  it("ThemeProvider luôn ép scheme light, không theo hệ thống", () => {
    expect(THEME_PROVIDER_SRC).toContain('useState<ColorScheme>("light")');
    expect(THEME_PROVIDER_SRC).not.toContain('useState<ColorScheme>("dark")');
    expect(THEME_PROVIDER_SRC).not.toContain("useSystemColorScheme");
    expect(THEME_PROVIDER_SRC).not.toContain("systemScheme");
    // Vẫn giữ setColorScheme cho theme-lab (dev); applyScheme vẫn set
    // Appearance + dataset.theme + var CSS theo palette.
    expect(THEME_PROVIDER_SRC).toContain("setColorScheme");
    expect(THEME_PROVIDER_SRC).toContain("Appearance.setColorScheme");
    expect(THEME_PROVIDER_SRC).toContain('root.dataset.theme = scheme');
  });

  it("hook web luôn trả light (không đọc scheme hệ thống nữa)", () => {
    expect(COLOR_SCHEME_WEB_SRC).toContain('return "light"');
    expect(COLOR_SCHEME_WEB_SRC).not.toContain('return "dark"');
    expect(COLOR_SCHEME_WEB_SRC).not.toContain("useRNColorScheme");
    expect(COLOR_SCHEME_WEB_SRC).not.toContain("useSystemColorScheme");
    expect(COLOR_SCHEME_WEB_SRC).not.toContain("hasHydrated");
  });

  it("màn đăng nhập/PIN/đổi tài khoản sáng theo Sáng Coban", () => {
    // Hằng LOGIN_* lấy từ token theme (SchemeColors.light), không hardcode
    // mã màu tối nữa.
    expect(AUTH_GATE_SRC).toContain('import { SchemeColors } from "@/constants/theme"');
    expect(AUTH_GATE_SRC).toContain("const _L = SchemeColors.light;");
    expect(AUTH_GATE_SRC).toContain("const LOGIN_BG = _L.background;");
    expect(AUTH_GATE_SRC).toContain("const LOGIN_TEXT = _L.foreground;");
    expect(AUTH_GATE_SRC).toContain("const LOGIN_MUTED = _L.muted;");
    expect(AUTH_GATE_SRC).toContain("const LOGIN_SURFACE = _L.surface;");
    expect(AUTH_GATE_SRC).toContain("const LOGIN_INPUT = _L.surface;");
    expect(AUTH_GATE_SRC).toContain("const LOGIN_BORDER = _L.border;");
    // Không còn mã màu tối mẫu 2 trong file.
    for (const hex of ["#101517", "#192225", "#243033", "#334144", "#b18be8", "#81d4bd", "#e9c16e", "#9aa9a5", "#eff5f2"]) {
      expect(AUTH_GATE_SRC).not.toContain(hex);
    }
    // Banner cảnh báo dùng tông cảnh báo sáng (nền mờ + chữ warning),
    // thẻ máy chủ đang chọn dùng nền xanh nhạt selectedBg (demo 14/12), thông báo dùng success.
    expect(AUTH_GATE_SRC).toContain("colors.warningSoft");
    expect(AUTH_GATE_SRC).toContain("colors.warning");
    expect(AUTH_GATE_SRC).toContain("colors.selectedBg");
    expect(AUTH_GATE_SRC).toContain("colors.success");
    expect(AUTH_GATE_SRC).not.toContain("rgba(233,193,110,0.12)");
  });

  it("palette Dashboard Android khớp đúng token theme (không lệch nhau)", () => {
    // Dashboard lấy hằng C cục bộ từ SchemeColors.light; các giá trị
    // phải trỏ đúng token theme để 2 nguồn không lệch nhau.
    const pairs: Array<[string, string]> = [
      ['bg: P.background', "background"],
      ['panel: P.surface', "surface"],
      ['panel2: P.surface2', "surface2"],
      ['text: P.foreground', "foreground"],
      ['muted: P.muted', "muted"],
      ['line: P.border', "border"],
      ['accent: P.primary', "primary"],
      ['accent2: P.info', "info"],
      ['good: P.success', "success"],
      ['warn: P.warning', "warning"],
      ['heroBg: P.primarySoft', "primarySoft"],
      ['heroBorder: P.border', "border"],
    ];
    for (const [dashEntry] of pairs) {
      expect(ANDROID_SRC).toContain(dashEntry);
    }
    expect(ANDROID_SRC).toContain('import { SchemeColors } from "@/constants/theme"');
    expect(ANDROID_SRC).toContain("const P = SchemeColors.light;");
    // Không còn mã màu tối mẫu 2 trong file.
    for (const hex of ["#101517", "#192225", "#243033", "#334144", "#b18be8", "#81d4bd", "#e9c16e", "#9aa9a5", "#eff5f2"]) {
      expect(ANDROID_SRC).not.toContain(hex);
    }
  });

  it("không còn nền tối hardcode ở các màn chính; QR VietQR giữ nền trắng", () => {
    // Các màn chính dùng ScreenContainer + useColors() nên nền theo
    // theme; không màn nào hardcode nền tối nữa, cũng không hardcode
    // nền trắng (dùng colors.surface thay vì "#FFFFFF").
    // Bán nhanh màn hẹp theo demo 6.67" 14/12 dùng thẻ trắng/nền
    // #F1F5F9/thanh giỏ #0F172A có chủ đích; các màn còn lại giữ theme.
    const sales = read("app/(tabs)/sales.tsx");
    expect(sales).toContain('backgroundColor: "#F1F5F9"');
    expect(sales).toContain('backgroundColor: "#0F172A"');
    expect(sales).not.toContain('backgroundColor: "#1C2026"');
    expect(sales).not.toContain('backgroundColor: "#101517"');
    for (const rel of [
      "app/(tabs)/repairs.tsx",
      "app/(tabs)/transactions.tsx",
      "app/(tabs)/orders.tsx",
      "app/(tabs)/cashbook.tsx",
      "app/(tabs)/inventory.tsx",
      "app/customers.tsx",
      "app/accounts.tsx",
      "app/backup.tsx",
      "app/settings.tsx",
    ]) {
      const src = read(rel);
      expect(src).not.toContain('backgroundColor: "#FFFFFF"');
      expect(src).not.toContain('backgroundColor: "#F6F5F2"');
      expect(src).not.toContain('backgroundColor: "#1C2026"');
      expect(src).not.toContain('backgroundColor: "#101517"');
    }
    // Ngoại lệ duy nhất có chủ đích: khung QR phải trắng mới quét được.
    const vietqr = read("components/vietqr-modal.tsx");
    expect(vietqr).toContain('backgroundColor: "#FFFFFF"');
  });

  it("tab bar theo theme (nền surface sáng, tab chọn coban, tab thường mờ)", () => {
    expect(TAB_LAYOUT_SRC).toContain("tabBarActiveTintColor: colors.primary");
    expect(TAB_LAYOUT_SRC).toContain("tabBarInactiveTintColor: colors.muted");
    expect(TAB_LAYOUT_SRC).toContain("backgroundColor: colors.surface");
    expect(TAB_LAYOUT_SRC).toContain("borderTopColor: colors.border");
  });

  it("splash native sáng theo Sáng Coban (có hiệu lực ở bản APK sau, không qua OTA)", () => {
    expect(APP_CONFIG_SRC).toContain('backgroundColor: "#F1F5F9"');
    expect(APP_CONFIG_SRC).not.toContain("#101517");
    expect(APP_CONFIG_SRC).not.toContain('userInterfaceStyle: "automatic"');
    expect(APP_CONFIG_SRC).toContain('userInterfaceStyle: "light"');
  });
});
