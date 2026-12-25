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
    expect(GLASS).toContain("playedRef.current"); // phone chay lan dau, Windows replay khi active
  });

  it("phone không setStaggerActive(false) khi blur; Windows web >=700 mới tắt để replay (A6 vòng 4)", () => {
    for (const src of SCREENS) {
      expect(src).toContain("setStaggerActive(true)");
      if (src.includes("setStaggerActive(false)")) {
        // Tat khi blur CHI sau guard Windows web >=700, phone khong replay.
        expect(src).toMatch(/isWindowsWeb = Platform\.OS === "web" && Dimensions\.get\("window"\)\.width >= 700;[\s\S]{0,160}setStaggerActive\(false\)/);
      }
    }
  });

  it("CountUp bỏ hẳn đếm setState 60fps, số thật hiện ngay (đợt lag kỳ 18/12)", () => {
    expect(DASH).not.toContain("countedRef");
    expect(DASH).toContain("{format(value)}");
  });

  it("GlassPressable chỉ setState bề rộng khi row (cột không rerender sau layout)", () => {
    expect(GLASS).toMatch(/if \(flat\.flexDirection === "row"\) \{\s*\n\s*const w = e\.nativeEvent\.layout\.width;/);
  });

  it("giữ lens/panel transform + áo tối, không blur/backdrop mới", () => {
    const layout = read("app/(tabs)/_layout.tsx");
    expect(layout).toContain("glass-nav-lens");
    expect(layout).toContain("detachInactiveScreens");
    expect(GLASS).toContain("phoneDark && blur"); // blur dung 1 lop nho thanh ky (Obsidian 10%)
    expect(GLASS).not.toContain("BlurView");
  });
});
