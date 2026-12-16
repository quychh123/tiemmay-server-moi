import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_MOTION, WIN_MOTION, tabDirection } from "@/lib/motion";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("chuyển động giống demo Android 5.0 + Windows Vitrea (15/12)", () => {
  it("chuẩn demo Android: screen/lens/seg/stagger/count/chart/cart/sheet", () => {
    expect(DEMO_MOTION.screenMs).toBe(460);
    expect(DEMO_MOTION.screenOpacityMs).toBe(380);
    expect(DEMO_MOTION.screenShiftPx).toBe(26);
    expect(DEMO_MOTION.screenScaleFrom).toBe(0.992);
    expect(DEMO_MOTION.easeOut).toEqual([0.22, 1, 0.36, 1]);
    expect(DEMO_MOTION.navLensMs).toBe(500);
    expect(DEMO_MOTION.easeLens).toEqual([0.22, 1.25, 0.36, 1]);
    expect(DEMO_MOTION.segLensMs).toBe(420);
    expect(DEMO_MOTION.staggerMs).toBe(580);
    expect(DEMO_MOTION.staggerStepMs).toBe(55);
    expect(DEMO_MOTION.countMs).toBe(900);
    expect(DEMO_MOTION.chartMs).toBe(1150);
    expect(DEMO_MOTION.chartDelayMs).toBe(200);
    expect(DEMO_MOTION.chartAreaMs).toBe(800);
    expect(DEMO_MOTION.chartAreaDelayMs).toBe(750);
    expect(DEMO_MOTION.progressMs).toBe(1000);
    expect(DEMO_MOTION.cartMs).toBe(420);
    expect(DEMO_MOTION.sheetMs).toBe(500);
    expect(DEMO_MOTION.easeSheet).toEqual([0.22, 1.15, 0.36, 1]);
    expect(DEMO_MOTION.navPressScale).toBe(0.93);
  });

  it("nhịp Windows sau sửa lag 16/12: lens .55s như demo, enter/rise ngắn, count/chart intro đầu", () => {
    expect(WIN_MOTION.lensMs).toBe(550);
    expect(WIN_MOTION.easeLens).toEqual([0.22, 1.25, 0.32, 1]);
    // Video lag 0952: enter .58s opacity0/blur7 + leave chờ 240ms nối
    // tiếp rise/count làm tối/ghost 1,5-2,6s. Nhịp mới nội dung hiện
    // ngay, chỉ trượt 28px/300ms cùng lúc lens.
    expect(WIN_MOTION.enterMs).toBe(300);
    expect(WIN_MOTION.enterShiftPx).toBe(28);
    expect(WIN_MOTION.enterScaleFrom).toBe(0.995);
    expect(WIN_MOTION.riseMs).toBe(340);
    expect(WIN_MOTION.cardMs).toBe(340);
    expect(WIN_MOTION.cardDelayMs).toBe(90);
    expect(WIN_MOTION.cardStepMs).toBe(30);
    expect(WIN_MOTION.countMs).toBe(780);
    expect(WIN_MOTION.chartMs).toBe(1050);
    expect(WIN_MOTION.chartDelayMs).toBe(120);
    expect(WIN_MOTION.chartFillDelayMs).toBe(450);
    expect(WIN_MOTION.barMs).toBe(450);
  });

  it("hướng chuyển tab: sang phải +1, quay trái -1", () => {
    expect(tabDirection(0, 3)).toBe(1);
    expect(tabDirection(3, 0)).toBe(-1);
    expect(tabDirection(2, 2)).toBe(1);
  });

  it("Android _layout có chuyển cảnh theo hướng + lens timing, không spring lệch", () => {
    const s = read("app/(tabs)/_layout.tsx");
    expect(s).toContain('testID="screen-enter"');
    expect(s).toContain("DEMO_MOTION.screenMs");
    expect(s).toContain("enterDir.current * DEMO_MOTION.screenShiftPx");
    expect(s).toContain("duration: DEMO_MOTION.navLensMs");
    expect(s).not.toContain("Animated.spring(navLensX");
    expect(s).toContain("reducedMotion");
  });

  it("Windows shell lens/rail/enter đúng Vitrea, không spring/240ms cũ", () => {
    const s = read("components/windows-main-tabs.tsx");
    expect(s).toContain("WIN_MOTION.lensMs");
    expect(s).toContain("WIN_MOTION.enterMs");
    expect(s).toContain("direction * WIN_MOTION.enterShiftPx");
    expect(s).not.toContain("duration: 240");
    expect(s).not.toContain("Animated.spring(lensX");
    expect(s).not.toContain("Animated.spring(railY");
  });

  it("liquid-glass: seg lens 420, sheet materialize 500 + reduced-motion", () => {
    const s = read("components/liquid-glass.tsx");
    expect(s).toContain("duration: DEMO_MOTION.segLensMs");
    expect(s).toContain("duration: DEMO_MOTION.sheetMs");
    expect(s).toContain("outputRange: [0.6, 1]");
    expect(s).toContain("outputRange: [0.98, 1]");
    expect(s).not.toContain("speed: 30");
    expect(s).not.toContain("speed: 24,\n      bounciness: 4");
  });

  it("dashboard Android count 900 + chart area fade 800/750; Windows count 780/bar/rise", () => {
    const a = read("components/dashboard-android.tsx");
    expect(a).toContain("duration: 900");
    expect(a).toContain("duration: 800, delay: 750");
    // Rise dùng chung StaggerRise ở liquid-glass (một implementation)
    expect(a).toContain("StaggerRise as Rise");
    const g = read("components/liquid-glass.tsx");
    expect(g).toContain("duration: DEMO_MOTION.staggerMs");
    expect(g).toContain("delay: index * DEMO_MOTION.staggerStepMs");
    const w = read("components/dashboard-web.tsx");
    expect(w).toContain("duration: WIN_MOTION.countMs");
    expect(w).toContain("duration: WIN_MOTION.barMs, delay: WIN_MOTION.barDelayMs");
    expect(w).toContain("duration: WIN_MOTION.chartFillMs, delay: WIN_MOTION.chartFillDelayMs");
    expect(w).toContain("WIN_MOTION.cardDelayMs + qi * WIN_MOTION.cardStepMs");
  });

  it("cart pill không remount theo số món, sheet giỏ không slide+materialize chồng", () => {
    const s = read("app/(tabs)/sales.tsx");
    expect(s).not.toContain("key={`cart-${cartQtyCount}`}");
    expect(s).not.toContain('animationType="slide"');
  });

  it("sheet Việc cần làm/Tìm kiếm materialize như demo sheet", () => {
    const s = read("components/global-search-tasks.tsx");
    expect(s).toContain("<GlassMaterialize");
    expect(s).toContain("tasks-sheet");
  });

  it("stagger 4 màn Android Bán nhanh/Sửa chữa/Giao dịch/Kho (checker NO-GO 16/12)", () => {
    const sales = read("app/(tabs)/sales.tsx");
    for (const id of ["stagger-sales-0", "stagger-sales-1", "stagger-sales-2", "stagger-sales-3", "stagger-sales-group-"]) {
      expect(sales).toContain(id);
    }
    const repairs = read("app/(tabs)/repairs.tsx");
    for (const id of ["stagger-repairs-0", "stagger-repairs-status-", "stagger-repairs-4", "stagger-repairs-5", "stagger-repairs-ticket-"]) {
      expect(repairs).toContain(id);
    }
    expect(repairs).toContain("enabled={isPhone}");
    const trans = read("app/(tabs)/transactions.tsx");
    for (const id of ["stagger-transactions-0", "stagger-transactions-1", "stagger-transactions-2", "stagger-transactions-3", "stagger-transactions-5", "stagger-transactions-6", "stagger-transactions-order-"]) {
      expect(trans).toContain(id);
    }
    const inv = read("app/(tabs)/inventory.tsx");
    for (const id of ["stagger-inventory-0", "stagger-inventory-1", "stagger-inventory-2", "stagger-inventory-3", "stagger-inventory-4", "stagger-inventory-group-"]) {
      expect(inv).toContain(id);
    }
    expect(inv).toContain("enabled={phoneUi}");
    // Stagger chạy khi màn focus (tab mount ẩn), tôn trọng reduced-motion
    const g = read("components/liquid-glass.tsx");
    expect(g).not.toContain('from "expo-router"');
    expect(sales).toContain("useFocusEffect");
    expect(g).toContain("active");
    expect(g).toContain("outputRange: [16, 0]");
    expect(g).toContain("outputRange: [0.985, 1]");
  });

  it("hover qcard Windows lift -3px + specular theo chuột", () => {
    expect(WIN_MOTION.hoverLiftPx).toBe(-3);
    const w = read("components/dashboard-web.tsx");
    expect(w).toContain("hovered");
    expect(w).toContain("translateY: WIN_MOTION.hoverLiftPx");
    expect(w).toContain("radial-gradient(420px 180px at");
    expect(w).toContain("onPointerMove");
    expect(w).toContain("dashboard-quick-specular-");
  });

  it("toast trượt -12px .35s + opacity, reduced-motion tắt", () => {
    expect(DEMO_MOTION.toastMs).toBe(350);
    expect(DEMO_MOTION.toastShiftPx).toBe(-12);
    const s = read("components/period-bar.tsx");
    expect(s).toContain('testID="toast-banner"');
    expect(s).toContain("duration: DEMO_MOTION.toastMs");
    expect(s).toContain("outputRange: [DEMO_MOTION.toastShiftPx, 0]");
    expect(s).toContain("reducedMotion");
  });

  it("sửa lag 16/12: enter Windows không blur/opacity 0, không native module", () => {
    const s = read("components/windows-main-tabs.tsx");
    expect(s).toContain('Platform.OS === "web"');
    expect(s).not.toContain("enterBlur");
    expect(s).not.toContain("leaveWaitMs");
    expect(s).toContain("opacity: 1,");
  });

  it("liquid-glass/use-colors không kéo theme-provider/nativewind (8 file test vỡ nạp)", () => {
    for (const f of ["components/liquid-glass.tsx", "hooks/use-colors.ts", "hooks/use-color-scheme.ts",
      "components/dashboard-android.tsx", "components/dashboard-web.tsx", "components/windows-main-tabs.tsx",
      "app/(tabs)/_layout.tsx"]) {
      expect(read(f)).not.toContain('from "@/lib/theme-provider"');
    }
    const ctx = read("lib/theme-context.ts");
    expect(ctx).not.toContain("from \"nativewind\"");
    expect(ctx).toContain("export const ThemeContext");
    const provider = read("lib/theme-provider.tsx");
    expect(provider).toContain('from "@/lib/theme-context"');
    expect(provider).toContain("ThemeContext.Provider");
  });
});
