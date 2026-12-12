/**
 * dong-deu-tong-mau2-1212.test.ts — Đồng đều tông tối mẫu 2 cho toàn app.
 *
 * Lỗi anh báo bằng video 19:01 12/12 ("Máy tab khác không đồng điều"):
 * Dashboard mẫu 2 tối nhưng Bán nhanh / Giao dịch vẫn sáng theo chế độ
 * sáng của máy — Dashboard ép palette tối mẫu 2, các tab khác dùng
 * useColors() theo hệ thống. Sửa bằng cách đưa palette mẫu 2 thành
 * theme duy nhất của app (theme.config.js + ThemeProvider ép dark +
 * hook web trả dark) + màn đăng nhập hardcode sáng đổi sang tối.
 *
 * Phạm vi: source-level (như android-dashboard-mau2-1212.test.ts).
 * Render thật + đo màu từng tab được kiểm bằng probe Chrome trên dist
 * mới (xem BAO-CAO-BUILDER-DONG-DEU-TONG.md).
 *
 * Đối chứng âm: các assert về theme ép tối + màn đăng nhập tối FAIL
 * trên code cũ (theme.config.js light sáng, ThemeProvider lấy theo hệ
 * thống, hook web đọc scheme hệ thống, LOGIN_BG = "#F6F5F2").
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

// Tông mẫu 2 (DÙNG Y NGUYÊN, anh chốt "kể cả tông màu app demo").
const SAMPLE_TOKENS: Array<[string, string]> = [
  ["primary", "#b18be8"],
  ["background", "#101517"],
  ["surface", "#192225"],
  ["foreground", "#eff5f2"],
  ["muted", "#9aa9a5"],
  ["border", "#334144"],
  ["success", "#81d4bd"],
  ["warning", "#e9c16e"],
  ["error", "#EF4444"],
];

// Màu cũ của theme sáng/cam — không còn trong theme.config.js.
const OLD_THEME_HEX = [
  "#F6F5F2",
  "#C2410C",
  "#EA580C",
  "#111317",
  "#1A1E24",
  "#64748B",
  "#94A3B8",
  "#E2E0DA",
  "#2B313B",
  "#15803D",
  "#22C55E",
  "#B45309",
  "#F59E0B",
  "#B91C1C",
  "#18181B",
  "#F4F4F5",
  "#FFFFFF",
];

describe("Đồng đều tông tối mẫu 2 — 1 theme duy nhất", () => {
  it("theme.config.js: light và dark đều là palette mẫu 2", () => {
    for (const [name, hex] of SAMPLE_TOKENS) {
      // Giá trị mẫu nằm trong object sample2.
      expect(THEME_CONFIG_SRC).toContain(`${name}: "${hex}"`);
      // Cả 2 scheme đều trỏ cùng 1 giá trị mẫu.
      expect(THEME_CONFIG_SRC).toContain(
        `{ light: sample2.${name}, dark: sample2.${name} }`,
      );
    }
    // Không còn màu cũ nào trong file theme.
    for (const hex of OLD_THEME_HEX) {
      expect(THEME_CONFIG_SRC).not.toContain(hex);
    }
    expect(THEME_CONFIG_SRC).toContain("module.exports = { themeColors }");
  });

  it("ThemeProvider luôn ép scheme dark, không theo hệ thống", () => {
    expect(THEME_PROVIDER_SRC).toContain('useState<ColorScheme>("dark")');
    expect(THEME_PROVIDER_SRC).not.toContain("useSystemColorScheme");
    expect(THEME_PROVIDER_SRC).not.toContain("systemScheme");
    // Vẫn giữ setColorScheme cho theme-lab (dev); applyScheme vẫn set
    // Appearance + dataset.theme + var CSS theo palette.
    expect(THEME_PROVIDER_SRC).toContain("setColorScheme");
    expect(THEME_PROVIDER_SRC).toContain("Appearance.setColorScheme");
    expect(THEME_PROVIDER_SRC).toContain('root.dataset.theme = scheme');
  });

  it("hook web luôn trả dark (không đọc scheme hệ thống nữa)", () => {
    expect(COLOR_SCHEME_WEB_SRC).toContain('return "dark"');
    expect(COLOR_SCHEME_WEB_SRC).not.toContain("useRNColorScheme");
    expect(COLOR_SCHEME_WEB_SRC).not.toContain("useSystemColorScheme");
    expect(COLOR_SCHEME_WEB_SRC).not.toContain("hasHydrated");
  });

  it("màn đăng nhập/PIN/đổi tài khoản tối theo mẫu 2", () => {
    // Hằng LOGIN_* là tông tối mẫu 2 (không còn sáng).
    expect(AUTH_GATE_SRC).toContain('const LOGIN_BG = "#101517"');
    expect(AUTH_GATE_SRC).toContain('const LOGIN_TEXT = "#eff5f2"');
    expect(AUTH_GATE_SRC).toContain('const LOGIN_MUTED = "#9aa9a5"');
    expect(AUTH_GATE_SRC).toContain('const LOGIN_SURFACE = "#192225"');
    expect(AUTH_GATE_SRC).toContain('const LOGIN_INPUT = "#192225"');
    expect(AUTH_GATE_SRC).toContain('const LOGIN_BORDER = "#334144"');
    // Không còn màu sáng hardcode (trừ #F6F5F2/#FFFFFF chỉ còn trong
    // comment giải thích giá trị cũ — nên không assert absence cho 2
    // giá trị đó ở đây, hằng LOGIN_BG đã assert ở trên là đủ).
    for (const hex of ["#111827", "#475569", "#FFF7ED", "#FEF3C7", "#92400E", "#15803D"]) {
      expect(AUTH_GATE_SRC).not.toContain(hex);
    }
    // Banner cảnh báo dùng tông cảnh báo tối (nền mờ + chữ #e9c16e),
    // thẻ máy chủ đang chọn dùng panel2 #243033, thông báo dùng #81d4bd.
    expect(AUTH_GATE_SRC).toContain("rgba(233,193,110,0.12)");
    expect(AUTH_GATE_SRC).toContain('"#e9c16e"');
    expect(AUTH_GATE_SRC).toContain('"#243033"');
    expect(AUTH_GATE_SRC).toContain('"#81d4bd"');
  });

  it("palette Dashboard Android khớp đúng token theme (không lệch nhau)", () => {
    // Dashboard giữ hằng C cục bộ (đã kiểm độc lập đợt mẫu 2); các giá
    // trị phải trùng token theme để 2 nguồn không lệch nhau.
    const pairs: Array<[string, string]> = [
      ['bg: "#101517"', "background"],
      ['panel: "#192225"', "surface"],
      ['text: "#eff5f2"', "foreground"],
      ['muted: "#9aa9a5"', "muted"],
      ['line: "#334144"', "border"],
      ['accent: "#b18be8"', "primary"],
      ['accent2: "#81d4bd"', "success"],
      ['good: "#81d4bd"', "success"],
      ['warn: "#e9c16e"', "warning"],
    ];
    for (const [dashEntry] of pairs) {
      expect(ANDROID_SRC).toContain(dashEntry);
    }
    // Panel2 + hero là màu riêng của Dashboard (không phải token theme).
    expect(ANDROID_SRC).toContain('panel2: "#243033"');
    expect(ANDROID_SRC).toContain('heroBg: "#1f2f2b"');
  });

  it("không còn nền sáng hardcode ở các màn chính; QR VietQR giữ nền trắng", () => {
    // Các màn chính dùng ScreenContainer + useColors() nên nền theo
    // theme; không màn nào hardcode nền sáng nữa.
    for (const rel of [
      "app/(tabs)/sales.tsx",
      "app/(tabs)/repairs.tsx",
      "app/(tabs)/transactions.tsx",
      "app/(tabs)/orders.tsx",
      "app/(tabs)/cashbook.tsx",
      "app/inventory.tsx",
      "app/customers.tsx",
      "app/accounts.tsx",
      "app/backup.tsx",
      "app/settings.tsx",
    ]) {
      const src = read(rel);
      expect(src).not.toContain('backgroundColor: "#FFFFFF"');
      expect(src).not.toContain('backgroundColor: "#F6F5F2"');
    }
    // Ngoại lệ duy nhất có chủ đích: khung QR phải trắng mới quét được.
    const vietqr = read("components/vietqr-modal.tsx");
    expect(vietqr).toContain('backgroundColor: "#FFFFFF"');
  });

  it("tab bar theo theme (nền surface tối, tab chọn tím, tab thường mờ)", () => {
    expect(TAB_LAYOUT_SRC).toContain("tabBarActiveTintColor: colors.primary");
    expect(TAB_LAYOUT_SRC).toContain("tabBarInactiveTintColor: colors.muted");
    expect(TAB_LAYOUT_SRC).toContain("backgroundColor: colors.surface");
    expect(TAB_LAYOUT_SRC).toContain("borderTopColor: colors.border");
  });

  it("splash native tối theo mẫu 2 (có hiệu lực ở bản APK sau, không qua OTA)", () => {
    expect(APP_CONFIG_SRC).toContain('backgroundColor: "#101517"');
    expect(APP_CONFIG_SRC).not.toContain("#F6F5F2");
  });
});
