import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Video máy thật 15/12/2026 bản 0927: cột vàng/olive full chiều cao ở Kho,
// Kho trống nội dung. Nguyên nhân: inner Animated.View của GlassPressable
// có flexGrow:1 — Yoga native trong ScrollView kéo nút/thẻ giãn hết chiều
// cao còn lại (nút "+ Nhập thêm" nền selectedBg vàng thành cột), nội dung
// trái bị căn giữa thẻ khổng lồ nên rơi khỏi màn. Web CSS không lộ lỗi này.
const root = join(__dirname, "..");
const read = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "");
const GLASS = read("components/liquid-glass.tsx");
const HAPTIC = read("components/haptic-tab.tsx");
const LAYOUT = read("app/(tabs)/_layout.tsx");
const INVENTORY = read("app/(tabs)/inventory.tsx");

function block(src: string, marker: string, len = 700) {
  const i = src.indexOf(marker);
  return i < 0 ? "" : src.slice(i, i + len);
}

describe("Sửa cột vàng máy thật 15/12", () => {
  it("inner GlassPressable grow/stretch chỉ theo trục ngang, không width %", () => {
    // Bản 1100 width:"100%" làm Kho giãn (xem sua-kho-gian-1512.test.ts):
    // luật đúng là outer row -> flexGrow ngang, outer column -> stretch ngang.
    const inner = block(GLASS, 'testID="glass-press-inner"');
    expect(inner).not.toContain('width: "100%"');
    expect(inner).toContain("isRow ? { flexGrow: 1, flexShrink: 1 }");
    expect(inner).toContain('isRow ? undefined : "stretch"');
  });

  it("inner HapticTab không flexGrow, bị giới hạn trong tab button", () => {
    const inner = block(HAPTIC, 'testID="glass-nav-press-inner"', 450);
    expect(inner).not.toContain("flexGrow");
    expect(inner).not.toContain('alignSelf: "stretch"');
    expect(inner).toContain('width: "100%"');
    expect(inner).toContain('height: "100%"');
  });

  it("lens nav/segmented + scroll-edge bị clip và giới hạn chiều cao", () => {
    const navLens = block(LAYOUT, 'testID="glass-nav-lens"', 650);
    expect(navLens).toContain("height: 50");
    expect(navLens).toContain("maxHeight: 50");
    expect(navLens).toContain('overflow: "hidden"');
    // Segmented container clip lens; lens top/bottom cố định trong container.
    expect(GLASS).toContain('overflow: "hidden"');
    const segLens = block(GLASS, "segmentLens: {", 260);
    expect(segLens).toContain("top: 3");
    expect(segLens).toContain("bottom: 3");
    const edge = block(GLASS, "scrollEdge: {", 260);
    expect(edge).toContain("height: 20");
    expect(edge).toContain('overflow: "hidden"');
    const specular = block(GLASS, "specular: {", 220);
    expect(specular).toContain("height: 2");
  });

  it("Kho giữ nút Nhập thêm selectedBg nhưng không còn cơ chế kéo cột", () => {
    expect(INVENTORY).toContain("+ Nhập thêm");
    expect(INVENTORY).toContain("backgroundColor: colors.selectedBg");
    // flexGrow chỉ có điều kiện theo trục ngang, không flexGrow dọc trần.
    expect(GLASS).toContain("isRow ? { flexGrow: 1, flexShrink: 1 }");
    expect(HAPTIC).not.toContain("flexGrow");
  });
});
