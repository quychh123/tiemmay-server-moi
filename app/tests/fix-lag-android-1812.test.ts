import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const GLASS = read("components/liquid-glass.tsx");
const DASH = read("components/dashboard-android.tsx");
const SCREENS = [
  "app/(tabs)/sales.tsx",
  "app/(tabs)/inventory.tsx",
  "app/(tabs)/repairs.tsx",
  "app/(tabs)/transactions.tsx",
  "components/dashboard-android.tsx",
].map(read);

describe("fix lag Android 18/12 — không replay/rerender mỗi lần chuyển tab", () => {
  it("StaggerRise chỉ chạy lần đầu, quay lại tab không replay", () => {
    expect(GLASS).toContain("playedRef");
    expect(GLASS).toMatch(/if \(!active \|\| playedRef\.current\)/);
  });

  it("màn không setStaggerActive(false) khi blur (hết rerender màn ẩn + replay)", () => {
    for (const src of SCREENS) {
      expect(src).not.toContain("setStaggerActive(false)");
      expect(src).toContain("setStaggerActive(true)");
    }
  });

  it("CountUp chỉ đếm lần đầu, đổi giá trị sau nhảy thẳng (không setState 60fps mỗi refresh)", () => {
    expect(DASH).toContain("countedRef");
    expect(DASH).toMatch(/if \(reduced \|\| countedRef\.current\)/);
  });

  it("GlassPressable chỉ setState bề rộng khi row (cột không rerender sau layout)", () => {
    expect(GLASS).toMatch(/if \(flat\.flexDirection === "row"\) \{\s*\n\s*const w = e\.nativeEvent\.layout\.width;/);
  });

  it("giữ lens/panel transform + áo tối, không blur/backdrop mới", () => {
    const layout = read("app/(tabs)/_layout.tsx");
    expect(layout).toContain("glass-nav-lens");
    expect(layout).toContain("detachInactiveScreens");
    expect(GLASS).not.toContain("backdropFilter");
    expect(GLASS).not.toContain("BlurView");
  });
});
