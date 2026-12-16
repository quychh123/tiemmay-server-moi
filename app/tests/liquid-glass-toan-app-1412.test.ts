import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Anh ra lệnh 23:05 14/12/2026: "Trong suốt toàn app mà / Sao chỉ có
// tổng quan không vậy / Mấy tab khác không có trong suốt à" + thu gọn
// vừa máy, nav không bị thanh Android che nhãn (ảnh máy thật 2253).
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const THEME = read("theme.config.js");
const PROVIDER = read("lib/theme-provider.tsx");
const WEB_SCHEME = read("hooks/use-color-scheme.web.ts");
const SHELL = read("components/android-shell.tsx");
const LAYOUT = read("app/(tabs)/_layout.tsx");
const PERIOD = read("components/period-bar.tsx");
const DASH = read("components/dashboard-android.tsx");
const SALES = read("app/(tabs)/sales.tsx");

describe("Liquid Glass toàn app Android/màn hẹp", () => {
  it("palette dark Liquid/Vitrea, light Coban dự phòng", () => {
    expect(THEME).toContain('background: "transparent"');
    expect(PROVIDER).toContain('surface: solid ? "rgba(255,255,255,0.90)" : "rgba(255,255,255,0.62)"'); // trang cao cap phone
    expect(THEME).toContain('foreground: "#FFFFFF"');
    expect(THEME).toContain('background: "#F1F5F9"');
    expect(THEME).toContain("dark: liquid");
    expect(THEME).toContain("light: cobalt");
  });

  it("provider + hook web dark Liquid/Vitrea", () => {
    expect(PROVIDER).toContain('? "light" : "dark"');
    expect(WEB_SCHEME).toContain("hydrated ? \"dark\"");
    expect(WEB_SCHEME).toContain('"dark"');
  });

  it("header/kỳ/nav Liquid mọi tab, bỏ scope riêng Tổng quan", () => {
    expect(SHELL).not.toContain("isDashboardRoute(pathname)");
    expect(SHELL).toContain('variant="liquid"');
    expect(LAYOUT).not.toContain("liquidDashboard");
    expect(LAYOUT).toContain("const liquid = isPhone && !windowsAdmin");
  });

  it("bottom nav cộng safe-area inset thật, nằm trên thanh hệ thống", () => {
    // Fix 15/12: offset nav suy từ insets.bottom thật qua helper chung
    // (trước đây assert "+ 8" chỉ khớp tình cờ vào "+ 84" của fade).
    expect(LAYOUT).toContain("bottom: insets.bottom + FLOATING_NAV_BOTTOM_GAP");
    expect(LAYOUT).toContain("height: FLOATING_NAV_HEIGHT");
  });

  it("Bán nhanh màn hẹp hết thẻ trắng/chữ đen sót", () => {
    const mobile = SALES.slice(SALES.indexOf("mobileRoot:"));
    expect(mobile).not.toContain('backgroundColor: "#FFFFFF"');
    expect(mobile).not.toContain('backgroundColor: "#F1F5F9"');
    expect(mobile).not.toContain('color: "#0F172A"');
    expect(mobile).toContain("rgba(255,255,255,0.62)");
  });

  it("kỳ dữ liệu gọn 2 hàng chính: badge + Tháng/Tuần cùng hàng đầu", () => {
    expect(PERIOD).toContain("liquidHeadRow");
    expect(PERIOD).toContain("paddingVertical: 4");
  });

  it("Dashboard thu gọn vừa máy", () => {
    expect(DASH).toContain("fontSize: 34"); // hero demo 5.0
    expect(DASH).toContain("padding: 16");
    expect(DASH).not.toContain("fontSize: 32");
  });

  it("không native module mới", () => {
    for (const src of [THEME, PROVIDER, SHELL, LAYOUT, PERIOD, DASH, SALES]) {
      expect(src).not.toContain("expo-blur");
      expect(src).not.toContain("expo-linear-gradient");
    }
  });
});

describe("Sửa NO-GO checker: modal đặc + hydration + backdrop", () => {
  const modalFiles = [
    "app/(tabs)/repairs.tsx",
    "app/(tabs)/sales.tsx",
    "app/(tabs)/orders.tsx",
    "app/(tabs)/cashbook.tsx",
    "app/(tabs)/inventory.tsx",
    "app/(tabs)/customers.tsx",
    "components/confirm-modal.tsx",
    "components/vietqr-modal.tsx",
    "components/repairs-form-native.tsx",
  ];
  it("V1: token modalSurface gần đặc, thẻ thường vẫn trong suốt", () => {
    expect(THEME).toContain('modalSurface: "rgba(47,55,66,0.96)"');
    expect(PROVIDER).toContain('surface: solid ? "rgba(255,255,255,0.90)" : "rgba(255,255,255,0.62)"'); // trang cao cap phone
    expect(THEME).toContain("modalSurface: { light: cobalt.modalSurface, dark: liquid.modalSurface }");
  });
  it("V1: mọi modal/sheet/form dùng modalSurface, không colors.surface trong suốt", () => {
    for (const f of modalFiles) {
      const src = read(f);
      expect(src, f).toMatch(/colors\.modalSurface|SHEET_BG/); // demo 5.0 sheet gần đặc
      expect(src, f).not.toMatch(/styles\.modalCard[^\n]*colors\.surface[,}]/);
    }
    expect(read("components/repairs-form-native.tsx")).toContain("SHEET_BG"); // sheet kính gần đặc demo 5.0
    for (const f of ["components/confirm-modal.tsx", "components/vietqr-modal.tsx"]) {
      expect(read(f), f).not.toContain("styles.card, { backgroundColor: colors.surface");
    }
  });
  it("V2: scheme web xác định lúc hydration, chỉ theo width sau mount", () => {
    expect(PROVIDER).toContain("hydrated");
    expect(PROVIDER).toContain('Platform.OS === "web" && !hydrated ? "light"');
    expect(WEB_SCHEME).toContain("hydrated");
    expect(WEB_SCHEME).toContain('return hydrated ? "dark" : "light"');
    expect(read("app/_layout.tsx")).toContain("hydrated");
  });
  it("N1: backdrop bọc overflow hidden, không tràn ngang tài liệu", () => {
    expect(PROVIDER).toContain('overflow: "hidden"');
    expect(PROVIDER).toContain("liquidBackdrop");
  });
});
