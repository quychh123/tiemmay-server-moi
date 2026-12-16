import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WIN_MOTION } from "@/lib/motion";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const SHELL = read("components/windows-main-tabs.tsx");
const DASH = read("components/dashboard-web.tsx");
const HERO = read("components/windows-hero.tsx");

// Đợt 1 bỏ leave/blur/count-lại nhưng máy thật vẫn lag. Đợt 2 đo thật
// (CPU throttle 4x, 3 vòng 7 tab): router.push tích lũy instance —
// DOM 5.961 -> 55.163, shell 1 -> 22, hero 132, longtask tới 3,3s.
// Anh ra lệnh: xóa hẳn hệ chuyển động cũ chồng lớp, một hệ duy nhất
// theo demo HTML (lens transform + panel active).
describe("Sửa lag Windows đợt 2 16/12", () => {
  it("panel active: navigate, không push tích lũy stack", () => {
    expect(SHELL).toContain("if (targetIndex >= 0 && targetIndex !== activeIndex) moveLensTo(targetIndex);");
    expect(SHELL).toContain("router.navigate(route as never);");
    expect(SHELL).not.toContain("router.push(route as never);");
    expect(WIN_MOTION.lensMs).toBe(550);
  });

  it("lens chỉ transform (translateX + scaleX), không animate width/layout", () => {
    expect(SHELL).toContain("lensScaleX");
    expect(SHELL).toContain('transformOrigin: "left center"');
    expect(SHELL).not.toContain("const lensW");
    expect(SHELL).toContain("const shellLensState = { x: 0, w: 0, railY: 0, index: 0, has: false };");
  });

  it("xóa hẳn hệ cũ: không enter/leave/blur/fade/rise/count/chart/bar animate", () => {
    for (const src of [SHELL, DASH, HERO]) {
      expect(src).not.toContain("WinRise");
      expect(src).not.toContain("WinCount");
      expect(src).not.toContain("WinBar");
      expect(src).not.toContain("winIntro");
      expect(src).not.toContain("backdropFilter");
      expect(src).not.toContain("leaveTimer");
    }
    expect(Object.keys(WIN_MOTION).sort()).toEqual(["easeLens", "hoverLiftPx", "hoverMs", "lensMs"]);
  });

  it("KPI/chart/bar hiện số cuối ngay (tĩnh)", () => {
    expect(DASH).toContain("const offset = 0;");
    expect(DASH).toContain("{k.value}");
    expect(HERO).toContain("{k.format(k.raw)}");
    expect(HERO).toContain("{spec.bigFormat(spec.big)}");
  });

  it("không native module mới; guard Hermes Cmd+K giữ nguyên", () => {
    for (const src of [SHELL, DASH, HERO]) {
      expect(src).not.toContain("expo-blur");
      expect(src).not.toContain("expo-clipboard");
    }
    expect(SHELL).toContain('typeof window.addEventListener !== "function"');
  });
});
