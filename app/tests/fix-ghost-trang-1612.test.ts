import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_MOTION } from "@/lib/motion";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Ghost trang 16/12 (video ban 1547): demo trang panel.active opacity:1
// ngay, transition CHI transform .18s; .rise chi transform .34s.
// Ban 1547 chong 2 lop fade opacity (screen 0->1 + stagger 0->1) tren
// nen su trang -> chu man cu/moi nhin nhu mang trang chong ghost.
describe("fix ghost trang khi chuyen tab (16/12)", () => {
  it("panel chuyen tab: opacity luon 1, chi truot 14px .18s nhu demo", () => {
    expect(DEMO_MOTION.screenMs).toBe(260);
    expect(DEMO_MOTION.screenShiftPx).toBe(26);
    expect("screenOpacityMs" in DEMO_MOTION).toBe(false);
    expect("screenScaleFrom" in DEMO_MOTION).toBe(false);
    const s = read("app/(tabs)/_layout.tsx");
    expect(s).not.toContain("screenOpacity");
    expect(s).toContain('testID="screen-enter"');
    expect(s).not.toContain("enterDir"); // 18/12 bo truot man
  });

  it("stagger rise: chi dich Y 8px .34s, khong fade opacity", () => {
    const g = read("components/liquid-glass.tsx");
    const rise = g.slice(g.indexOf("export function StaggerRise"), g.indexOf("export type GlassSegmentOption"));
    expect(rise).not.toContain("opacity: v");
    expect(rise).toContain("outputRange: [motion?.shiftPx ?? 8, 0]"); // mac dinh 8 Android, Windows 12
    expect(DEMO_MOTION.staggerMs).toBe(420);
    expect(DEMO_MOTION.staggerStepMs).toBe(30);
  });

  it("sheet/modal materialize: chi truot, khong fade trang .6->1", () => {
    const g = read("components/liquid-glass.tsx");
    const mat = g.slice(g.indexOf("export function GlassMaterialize"), g.indexOf("export function StaggerRise"));
    expect(mat).not.toContain("outputRange: [0.6, 1]");
    expect(mat).toContain("phoneDark"); // phone chi truot, Windows modalIn V45 co opacity
  });

  // Vong 2 (checker NO-GO 16/12): lop Modal ngoai con animationType="fade"
  // x22 fade toan sheet 0->1, chu man duoi xuyen qua frame giua — cung ho
  // ghost. Cam fade o MOI Modal trong app/components (ke ca nhanh
  // responsive/card doc/list Android); sheet chi truot GlassMaterialize .28s.
  it('khong Modal nao con animationType="fade" trong app + components', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx|ts)$/.test(e.name)) {
          const s = read(p);
          if (/animationType\s*=\s*(\{\s*)?["']fade["']/.test(s)) offenders.push(p);
        }
      }
    };
    walk("app");
    walk("components");
    expect(offenders).toEqual([]);
  });
});
