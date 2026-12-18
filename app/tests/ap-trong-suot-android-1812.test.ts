import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Áp demo kính trong suốt 18/12: token/nav/motion demo, xóa áo cũ narrow.
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const THEME = read("lib/theme-provider.tsx");
const TAB = read("app/(tabs)/_layout.tsx");
const GLASS = read("components/liquid-glass.tsx");
const MOTION = read("lib/motion.ts");
const HEADER = read("components/android-shell.tsx");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else if (/\.(tsx|ts|css)$/.test(name)) out.push(rel);
  }
  return out;
}

describe("áp kính trong suốt Android 18/12", () => {
  it("token phone demo: bg #070b12, ink #f4f7fb, muted #9fb0c3, lens #d9e64a, thẻ trắng-alpha", () => {
    expect(THEME).toContain('foreground: "#f4f7fb"');
    expect(THEME).toContain('muted: "#c3d0e2"');
    expect(THEME).toContain('accent2: "#d9e64a"');
    expect(THEME).toContain('"#070b12"');
    expect(THEME).toContain('surface: solid ? "rgba(30,41,59,0.96)" : "rgba(255,255,255,0.045)"');
    expect(THEME).toContain('border: "rgba(255,255,255,0.30)"');
    expect(THEME).toContain('modalSurface: "rgba(13,20,33,0.88)"');
  });

  it("aurora 4 màu demo sky/violet/lens/ok, không aurora slate cũ", () => {
    for (const c of ["#38bdf8", "#a78bfa", "#d9e64a", "#34d399"]) expect(THEME).toContain(c);
    expect(THEME).not.toContain("toi-aurora-slate");
  });

  it("nav Glass Lens vàng chanh bo22 + pill kính bo28, active #f2f8b8", () => {
    expect(TAB).toContain('backgroundColor: "rgba(217,230,74,0.22)"');
    expect(TAB).toContain('borderColor: "rgba(238,246,160,0.65)"');
    expect(TAB).toContain('tabBarActiveTintColor: liquid ? "#f2f8b8"');
    expect(TAB).toContain('backgroundColor: "rgba(255,255,255,0.035)"');
  });

  it("motion demo: panel 260ms/26px, lens/seg 300ms spring, sheet 320ms, press 160ms", () => {
    expect(MOTION).toContain("screenShiftPx: 26");
    expect(MOTION).toContain("navLensMs: 300");
    expect(MOTION).toContain("segLensMs: 300");
    expect(MOTION).toContain("sheetMs: 320");
    expect(MOTION).toContain("pressMs: 160");
    expect(MOTION).toContain("easeLens: [0.34, 1.35, 0.4, 1]");
  });

  it("seg pill bo999 thumb trắng, phoneDark marker mới", () => {
    expect(GLASS).toContain('const phoneDark = colors.foreground === "#f4f7fb"');
    expect(GLASS).toContain("borderRadius: phoneDark ? 999 : 999");
  });

  it("header avatar kính tròn sky + tên ink mới", () => {
    expect(HEADER).toContain('backgroundColor: "rgba(255,255,255,0.045)"');
    expect(HEADER).toContain('color: "#f4f7fb"');
  });

  it("grep token áo cũ narrow = 0 (app/components/lib/hooks/global.css)", () => {
    const files = [...walk("app"), ...walk("components"), ...walk("lib"), ...walk("hooks"), "global.css"]
      .filter((f) => !f.includes("windows") && !f.includes("dashboard-web") && !f.includes("lumelle"));
    const bad: string[] = [];
    for (const f of files) {
      // global.css: chi nhanh narrow (placeholder base wide la baseline).
      const s = f === "global.css" ? read(f).slice(read(f).indexOf("@media (max-width: 699px)")) : read(f);
      for (const tok of ["#0b0f19", "rgba(18,25,41", "rgba(11,15,25", "#f8fafc", "#94a3b8"]) {
        if (s.includes(tok)) bad.push(`${f}:${tok}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("không native module mới / blur import", () => {
    const pkg = read("package.json");
    expect(pkg).not.toContain("expo-blur");
    expect(GLASS).not.toContain("expo-blur");
    expect(GLASS).not.toContain("expo-linear-gradient");
  });
});
