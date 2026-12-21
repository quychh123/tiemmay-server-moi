import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Áp tổng Obsidian Mist Android 21/12 (anh chốt "tổng luôn đi", "win giữ"):
// token demo stringers, thay hẳn Glass Lens vàng/aurora Android,
// Windows giữ nguyên Lumelle, APK VC20 chuẩn bị (chưa build).
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("áp tổng Obsidian Mist Android 21/12", () => {
  it("token phone: canvas/haze/mép/ink/secondary/glacier/positive/negative/amber", () => {
    const tp = read("lib/theme-provider.tsx");
    for (const t of [
      "#0B0C0E", "#1B1D20", "#445664", "#F4F7FA", "#A9B4BE",
      "#F4F7FA", "#8FD3A6", "#E8948A", "#F0A93B",
      "rgba(255,255,255,0.06)", "rgba(255,255,255,0.10)", "rgba(255,255,255,0.12)",
      "obsidian-mist",
    ]) expect(tp).toContain(t);
    // Áo cũ Android đã xóa: không aurora màu, không lens vàng chanh.
    for (const old of ["#d9e64a", "#070b12", "#38bdf8", "#8b5cf6", "trongsuot-aurora"]) {
      expect(tp).not.toContain(old);
    }
  });

  it("nav pill tròn cao 60, lens trắng .14, nhấn .98/120ms", () => {
    expect(read("lib/floating-nav.ts")).toContain("FLOATING_NAV_HEIGHT = 60");
    const layout = read("app/(tabs)/_layout.tsx");
    expect(layout).toContain("OBSIDIAN.navLens");
    expect(layout).toContain("OBSIDIAN.nav");
    expect(layout).not.toContain("rgba(217,230,74");
    const motion = read("lib/motion.ts");
    expect(motion).toContain("pressMs: 120");
    expect(motion).toContain("navPressScale: 0.98");
    // Windows motion giữ nguyên.
    expect(motion).toContain("lensMs: 320");
  });

  it("Windows giữ Lumelle: palette nhánh rộng + file Windows còn nguyên dấu Lumelle", () => {
    const tp = read("lib/theme-provider.tsx");
    expect(tp).toContain("#160D16");
    expect(tp).toContain("#FFF4EC");
    expect(read("components/windows-main-tabs.tsx")).toContain("lumelle-lens");
    expect(read("components/lumelle-ui.tsx").length).toBeGreaterThan(0);
    const css = read("global.css");
    expect(css).toContain("@media (min-width: 700px)");
    expect(css).toContain("rgba(255,255,255,0.65)");
    // Input phone Obsidian chỉ trong khối max-width 699.
    const phoneBlock = css.slice(css.indexOf("@media (max-width: 699px)"), css.indexOf("@media (min-width: 700px)"));
    expect(phoneBlock).toContain("#20262D"); // input demo phieu
    expect(phoneBlock).toContain("#9AA7B2"); // placeholder demo phieu
  });

  it("APK VC20 chuẩn bị: versionCode 20, splash/icon tối, clipboard guard giữ nguyên", () => {
    const cfg = read("app.config.ts");
    expect(cfg).toContain("versionCode: 20");
    expect(cfg).toContain('userInterfaceStyle: "dark"');
    expect(cfg).toContain('backgroundColor: "#0B0C0E"');
    const clip = read("lib/clipboard.ts");
    expect(clip).toContain('await import("expo-clipboard")');
    expect(clip).toContain("catch");
    // Không hard-import native module mới ở màn nào.
    for (const f of ["app/(tabs)/sales.tsx", "app/(tabs)/repairs.tsx", "components/dashboard-android.tsx"]) {
      expect(read(f)).not.toContain('from "expo-clipboard"');
    }
  });

  it("Squircle giữ nguyên, dashboard Android không glow/bóng", () => {
    expect(read("components/squircle-icon.tsx")).toContain("shadowOpacity: 0.4");
    const dash = read("components/dashboard-android.tsx");
    expect(dash).toContain('bg: "#0B0C0E"');
    expect(dash).not.toContain("#d9e64a");
    expect(dash).toContain("shadowOpacity: 0,");
  });
});
