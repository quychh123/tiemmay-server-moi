import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Sua nen Obsidian 21/12 (anh bao sau BAN 1119: "Ap nen luon ma / Gio ra
// den"): nen suong/mist demo phai thay ro toan Android, khong den phang
// #0B0C0E. Demo: stringers-demo radial-gradient(120% 60% at 50% -10%,
// #445664 0%, #1B1D20 42%, #0B0C0E 78%); stringers-phieu radial-gradient(
// 120% 480px at 50% -60px, #22303C 0, #14181C 45%, #0B0C0E 75%).
// Windows giu Lumelle tuyet doi. Khong native module moi (react-native-svg
// da co trong APK VC19; expo-linear-gradient khong co trong package.json).
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("sua nen suong Obsidian Android 21/12", () => {
  it("backdrop phone: linear doc phieu + radial ellipse rong demo, dang %", () => {
    const tp = read("lib/theme-provider.tsx");
    // Lop nen doc toan chieu ngang (demo phieu) de goc dinh khong den.
    expect(tp).toContain('id="obsidian-base"');
    expect(tp).toContain('stopColor="#22303C"');
    expect(tp).toContain('stopColor="#14181C"');
    // Ellipse suong dung thong so demo 120% x 60% tai 50% -10%, dang %
    // nhu squircle-icon (native + web doc giong nhau), khong phai r tron
    // hep 0.85 lam hai ben den phang nhu ban 1119.
    expect(tp).toContain('cx="50%"');
    expect(tp).toContain('cy="-10%"');
    expect(tp).toContain('rx="120%"');
    expect(tp).toContain('ry="60%"');
    expect(tp).toContain('stopColor="#445664"');
    expect(tp).not.toContain('cx="0.5"');
    expect(tp).not.toContain('r="0.85"');
    // Gate phone: backdrop suong chi nhanh isPhone, Windows Lumelle nguyen.
    expect(tp).toContain("isPhone ? (");
    expect(tp).toContain("#160D16");
    expect(tp).toContain("#FFF4EC");
    // Khong hard-import native module chua co trong APK VC19.
    expect(tp).not.toContain("expo-linear-gradient");
    expect(read("package.json")).not.toContain("expo-linear-gradient");
    expect(read("package.json")).toContain('"react-native-svg"');
  });

  it("sheet/modal phone trong hon de suong xuyen, khong dac den .97", () => {
    const tp = read("lib/theme-provider.tsx");
    expect(tp).toContain('modalSurface: "rgba(21,24,28,0.90)"');
    for (const f of [
      "app/(tabs)/cashbook.tsx", "app/(tabs)/customers.tsx",
      "app/(tabs)/inventory.tsx", "app/(tabs)/sales.tsx",
      "components/auto-update-banner.tsx", "components/confirm-modal.tsx",
      "components/internal-auth-gate.tsx", "components/period-bar.tsx",
      "components/repairs-form-native.tsx", "components/vietqr-modal.tsx",
    ]) {
      expect(read(f), f).not.toContain("rgba(21,24,28,0.97)");
      expect(read(f), f).toMatch(/rgba\(21,24,28,0\.90\)|OBSIDIAN\.sheet|OBSIDIAN\.toast|OBSIDIAN\.panel/);
    }
  });

  it("mep cuon dinh khong phu den canvas len suong; css phone co gradient", () => {
    const lg = read("components/liquid-glass.tsx");
    expect(lg).toContain("rgba(27,29,32,");
    const css = read("global.css");
    const phoneBlock = css.slice(
      css.indexOf("@media (max-width: 699px)"),
      css.indexOf("@media (min-width: 700px)"),
    );
    expect(phoneBlock).toContain("radial-gradient(120% 60% at 50% -10%, #445664 0%, #1B1D20 42%, #0B0C0E 78%)");
    // Khoi Windows rong khong co gradient Obsidian.
    const winBlock = css.slice(css.indexOf("@media (min-width: 700px)"));
    expect(winBlock).not.toContain("#445664");
  });
});
