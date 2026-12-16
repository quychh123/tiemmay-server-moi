import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WIN_MOTION } from "@/lib/motion";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const SHELL = read("components/windows-main-tabs.tsx");
const DASH = read("components/dashboard-web.tsx");
const HERO = read("components/windows-hero.tsx");

// Sửa lag Windows 0952 (video anh 10:09 16/12): mỗi lần qua tab hero/KPI
// đếm lại, vùng dưới tối trống ~0,5-1s, ghost màn cũ, thẻ màu hiện muộn.
// Nguyên nhân: leave chờ 240ms + enter opacity 0/blur 7 toàn màn 580ms +
// rise delay tới 455ms/620ms + count 780/chart 1170 nối tiếp + lens reset
// về 0 khi shell remount ở tab stack + backdrop blur 18px thẻ lớn.
describe("Sửa lag Windows 16/12", () => {
  it("bấm tab: lens trượt ngay + đi ngay, không chờ leave/render", () => {
    expect(SHELL).toContain("if (targetIndex >= 0 && targetIndex !== activeIndex) moveLensTo(targetIndex);");
    expect(SHELL).toContain("router.push(route as never);");
    expect(SHELL).not.toContain("leaveTimer");
    expect(SHELL).not.toContain("leaveWaitMs");
    expect(WIN_MOTION.lensMs).toBe(550); // nhịp lens demo giữ nguyên
  });

  it("lens/rail giữ vị trí qua shell remount (tab stack), không trượt lại từ 0", () => {
    expect(SHELL).toContain("const shellLensState = { x: 0, w: 0, railY: 0, index: 0, has: false };");
    expect(SHELL).toContain("new Animated.Value(shellLensState.x)");
    expect(SHELL).toContain("new Animated.Value(shellLensState.railY)");
    expect(SHELL).toContain("if (value > 0) shellLensState.x = value");
    expect(SHELL).toContain("if (w <= 0) return;");
  });

  it("nội dung hiện ngay: enter opacity 1, không filter blur, trượt 28px/300ms", () => {
    expect(SHELL).toContain("opacity: 1,");
    expect(SHELL).not.toContain("filter:");
    expect(SHELL).not.toContain("enterBlur");
    expect(WIN_MOTION.enterMs).toBe(300);
    expect(WIN_MOTION.enterShiftPx).toBe(28);
  });

  it("thẻ/rise không fade từ 0, delay ngắn (thẻ cuối xong < 650ms)", () => {
    expect(DASH).toContain("opacity: 1,");
    expect(DASH).not.toContain("opacity: v,");
    expect(WIN_MOTION.cardDelayMs + 5 * WIN_MOTION.cardStepMs + WIN_MOTION.cardMs).toBeLessThan(650);
    for (const src of [DASH, HERO]) {
      expect(src).toContain("delay={40}");
      expect(src).toContain("delay={80}");
      expect(src).not.toContain("180 + qi * 55");
    }
  });

  it("KPI/chart/bar chỉ animate intro đầu phiên, tab sau số cuối ngay", () => {
    expect(DASH).toContain("export function winIntroShouldAnimate");
    expect(DASH).toContain("now - winIntroStart < 400");
    // Cả 3 component đều qua cửa intro-once.
    expect(DASH.match(/winIntroShouldAnimate\(\)/g)?.length).toBeGreaterThanOrEqual(6);
    expect(DASH).toContain("if (reducedMotion || !winIntroShouldAnimate()) { setShown(value); return; }");
  });

  it("thẻ lớn bỏ backdrop blur đắt, nav/rail giữ kính demo; không native module mới", () => {
    expect(DASH).not.toContain("backdropFilter");
    expect(HERO).not.toContain("backdropFilter");
    expect(SHELL).toContain('backdropFilter: "blur(16px)"');
    for (const src of [SHELL, DASH, HERO]) {
      expect(src).not.toContain("expo-blur");
      expect(src).not.toContain("expo-clipboard");
    }
    // Guard Hermes Cmd+K giữ nguyên.
    expect(SHELL).toContain('typeof window.addEventListener !== "function"');
  });
});
