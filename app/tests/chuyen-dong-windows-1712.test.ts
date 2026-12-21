// Anh báo 17/12: Windows bật chuyển động không thấy chuyển động.
// Demo Lumelle: lens .32s, panel .26s/14px, rise .42s delay i*45ms/12px,
// chart stack .5s, sidebar .28s; reduced thì tắt hết. Công tắc trong app
// là chuẩn — không để prefers-reduced-motion của hệ điều hành chặn khi
// anh đã bật "Đầy đủ" trong app.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WIN_MOTION } from "../lib/motion";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Chuyển động Windows Lumelle 17/12", () => {
  it("WIN_MOTION đủ thông số demo", () => {
    expect(WIN_MOTION.lensMs).toBe(320);
    expect(WIN_MOTION.panelMs).toBe(260);
    expect(WIN_MOTION.panelShiftPx).toBe(14);
    expect(WIN_MOTION.riseMs).toBe(420);
    expect(WIN_MOTION.riseStepMs).toBe(45);
    expect(WIN_MOTION.riseShiftPx).toBe(12);
    expect(WIN_MOTION.chartMs).toBe(500);
    expect(WIN_MOTION.sidebarMs).toBe(280);
  });

  it("lens/panel/sidebar chạy theo công tắc app, không bị hệ điều hành chặn", () => {
    const shell = read("../components/windows-main-tabs.tsx");
    expect(shell).not.toContain("prefers-reduced-motion");
    expect(shell).not.toContain("systemReducedMotion");
    expect(shell).toContain("WIN_MOTION.panelMs");
    expect(shell).toContain("WIN_MOTION.sidebarMs");
    expect(shell).toContain("theme?.reducedMotion");
  });

  it("thẻ + chart Dashboard Windows rise/chart animate, giảm thì tắt", () => {
    const dash = read("../components/dashboard-web.tsx");
    expect(dash).toContain("StaggerRise");
    expect(dash).toContain("WIN_MOTION.chartMs");
    expect(dash).toContain("reducedMotion");
  });

  it("segmented lens + press scale tôn trọng giảm chuyển động", () => {
    const glass = read("../components/liquid-glass.tsx");
    const seg = glass.slice(glass.indexOf("export function GlassSegmented"));
    expect(seg).toContain("reducedMotion");
    expect(glass).toContain("useThemeContextOptional()?.reducedMotion");
  });
});

describe("V-1/V-2 + Nhẹ vòng 3 (checker 17/12)", () => {
  const read2 = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

  it("V-1: StaggerRise deps theo số nguyên thủy, re-render object motion mới không rise lại", () => {
    const glass = read2("../components/liquid-glass.tsx");
    const rise = glass.slice(glass.indexOf("export function StaggerRise"), glass.indexOf("export type GlassSegmentOption"));
    // deps effect không được chứa object `motion` (identity đổi mỗi render)
    expect(rise).not.toMatch(/\}, \[active, enabled, index, motion, reduced, v\]\);/);
    expect(rise).toContain("motionMs");
    expect(rise).toContain("motionStepMs");
    // Dashboard truyền hằng số module-level, không object literal mỗi render
    const dash = read2("../components/dashboard-web.tsx");
    expect(dash).not.toContain("const riseMotion = {");
    expect(dash).toContain("WIN_RISE_MOTION");
    // Chart không chạy lại khi dữ liệu đồng bộ đổi chartKey, chỉ khi panel active
    expect(dash).not.toMatch(/\}, \[chartKey, chartProgress, reducedMotion, riseActive\]\);/);
  });

  it("Nhẹ: press scale không kẹt khi bật Giảm giữa lúc đang nhấn", () => {
    const glass = read2("../components/liquid-glass.tsx");
    const press = glass.slice(glass.indexOf("export function GlassPressable"), glass.indexOf("export function GlassMaterialize"));
    expect(press).toMatch(/useEffect\(\(\) => \{\s*if \(!reducedMotion\) return;\s*scale\.setValue\(1\);/);
    expect(press).not.toContain("glass-specular"); // bo specular ao kinh cu
  });

  it("Nhẹ: 5 thẻ KPI Sổ quỹ co flexBasis, không rớt thẻ Lời ròng xuống hàng riêng", () => {
    const ui = read2("../components/lumelle-ui.tsx");
    expect(ui).toContain("items.length >= 5");
    expect(ui).toMatch(/flexBasis: items\.length >= 5 \? 180 : 220/);
    // Co ca padding/font de so tien khong bi cat "..." o the hep.
    expect(ui).toMatch(/fontSize: items\.length >= 5 \? 24 : 30/);
  });
});
