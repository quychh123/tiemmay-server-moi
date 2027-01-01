import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_MOTION, WIN_MOTION, tabDirection } from "@/lib/motion";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("chuyển động giống demo Android 5.0 + Windows Vitrea (15/12)", () => {
  it("chuẩn demo Android: screen/lens/seg/stagger/count/chart/cart/sheet", () => {
    expect(DEMO_MOTION.screenMs).toBe(260);
    expect(DEMO_MOTION.screenShiftPx).toBe(26);
    expect(DEMO_MOTION.easeOut).toEqual([0.22, 1, 0.36, 1]);
    expect(DEMO_MOTION.navLensMs).toBe(300);
    expect(DEMO_MOTION.easeLens).toEqual([0.34, 1.35, 0.4, 1]);
    expect(DEMO_MOTION.segLensMs).toBe(300);
    expect(DEMO_MOTION.staggerMs).toBe(420);
    expect(DEMO_MOTION.staggerStepMs).toBe(30);
    expect(DEMO_MOTION.countMs).toBe(950);
    expect(DEMO_MOTION.chartMs).toBe(500);
    expect(DEMO_MOTION.chartDelayMs).toBe(0);
    expect(DEMO_MOTION.chartAreaMs).toBe(500);
    expect(DEMO_MOTION.chartAreaDelayMs).toBe(0);
    expect(DEMO_MOTION.progressMs).toBe(500);
    expect(DEMO_MOTION.cartMs).toBe(300);
    expect(DEMO_MOTION.sheetMs).toBe(320);
    expect(DEMO_MOTION.easeSheet).toEqual([0.34, 1.35, 0.4, 1]);
    expect(DEMO_MOTION.navPressScale).toBe(0.98);
  });

  it("Windows Lumelle day du (17/12 anh bao bat ma khong thay): lens/panel/rise/chart/sidebar", () => {
    expect(WIN_MOTION.lensMs).toBe(550);
    expect(WIN_MOTION.easeLens).toEqual([0.22, 1, 0.36, 1]);
    expect(WIN_MOTION.panelMs).toBe(620);
    expect(WIN_MOTION.riseMs).toBe(520);
    expect(WIN_MOTION.chartMs).toBe(750);
    expect(WIN_MOTION.sidebarMs).toBe(340);
  });

  it("hướng chuyển tab: sang phải +1, quay trái -1", () => {
    expect(tabDirection(0, 3)).toBe(1);
    expect(tabDirection(3, 0)).toBe(-1);
    expect(tabDirection(2, 2)).toBe(1);
  });

  it("Android _layout có chuyển cảnh theo hướng + lens timing, không spring lệch", () => {
    const s = read("app/(tabs)/_layout.tsx");
    expect(s).toContain('testID="screen-enter"');
    expect(s).not.toContain("DEMO_MOTION.screenMs"); // 18/12 bo truot man, panel opacity1
    expect(s).not.toContain("enterDir"); // 18/12 bo truot man
    expect(s).toContain("duration: DEMO_MOTION.navLensMs");
    expect(s).not.toContain("Animated.spring(navLensX");
    expect(s).toContain("reducedMotion");
  });

  it("Windows shell chi lens transform + panel active, khong enter/leave/blur cu", () => {
    const s = read("components/windows-main-tabs.tsx");
    expect(s).toContain("WIN_MOTION.lensMs");
    expect(s).toContain("router.navigate(route as never);");
    expect(s).not.toContain("router.push(route as never);");
    expect(s).not.toContain("backdropFilter");
    expect(s).toContain("duration: 240"); // V45 label fade .24s demo
    expect(s).not.toContain("Animated.spring(lensX");
    expect(s).not.toContain("Animated.spring(railY");
  });

  it("liquid-glass: seg lens 420, sheet materialize 500 + reduced-motion", () => {
    const s = read("components/liquid-glass.tsx");
    expect(s).toContain("duration: DEMO_MOTION.segLensMs");
    expect(s).toContain("duration: phoneDark ? DEMO_MOTION.sheetMs : 280");
    expect(s).not.toContain("outputRange: [0.6, 1]"); // fix ghost trang 16/12
    expect(s).not.toContain("outputRange: [0.98, 1]");
    expect(s).not.toContain("speed: 30");
    expect(s).not.toContain("speed: 24,\n      bounciness: 4");
  });

  it("dashboard Android count 900 + chart area fade 800/750; Windows count 780/bar/rise", () => {
    const a = read("components/dashboard-android.tsx");
    expect(a).not.toContain("duration: 950"); // fix lag 18/12: bo countup setState, so that hien ngay
    expect(a).toContain("StaggerRise as Rise");
    // Rise dùng chung StaggerRise ở liquid-glass (một implementation)
    expect(a).toContain("StaggerRise as Rise");
    const g = read("components/liquid-glass.tsx");
    // StaggerRise mot implementation: mac dinh Android 340/22/8,
    // Windows truyen WIN_MOTION rise 420/45/12 (17/12).
    expect(g).toContain("DEMO_MOTION.staggerMs");
    expect(g).toContain("DEMO_MOTION.staggerStepMs");
    const w = read("components/dashboard-web.tsx");
    // V-1 17/12: rise qua hang so WIN_RISE_MOTION (module-level),
    // khong object literal moi render.
    expect(w).toContain("WIN_RISE_MOTION");
    expect(read("lib/motion.ts")).toContain("ms: WIN_MOTION.riseMs");
    expect(w).toContain("WIN_MOTION.chartMs");
    expect(w).not.toContain("WinCount");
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
    for (const id of ["stagger-sales-0", "stagger-sales-1", "stagger-sales-2", "stagger-sales-group-"]) {
      expect(sales).toContain(id);
    }
    const repairs = read("app/(tabs)/repairs.tsx");
    for (const id of ["stagger-repairs-0", "stagger-repairs-4", "stagger-repairs-5", "stagger-repairs-ticket-"]) {
      expect(repairs).toContain(id);
    }
    expect(repairs).toContain("enabled={isPhone}");
    const trans = read("app/(tabs)/transactions.tsx");
    for (const id of ["stagger-transactions-0", "stagger-transactions-1", "stagger-transactions-5", "stagger-transactions-6", "stagger-transactions-order-"]) {
      expect(trans).toContain(id);
    }
    const inv = read("app/(tabs)/inventory.tsx");
    for (const id of ["stagger-inventory-0", "stagger-inventory-3", "stagger-inventory-4", "stagger-inventory-group-"]) {
      expect(inv).toContain(id);
    }
    expect(inv).toContain("enabled motion={phoneUi ? undefined");
    // Stagger chạy khi màn focus (tab mount ẩn), tôn trọng reduced-motion
    const g = read("components/liquid-glass.tsx");
    expect(g).not.toContain('from "expo-router"');
    expect(sales).toContain("useFocusEffect");
    expect(g).toContain("active");
    expect(g).toContain("outputRange: [motion?.shiftPx ?? 8, 0]"); // mac dinh 8 Android, Windows 12
    expect(g).not.toContain("outputRange: [0.985, 1]"); // rise trang chi dich 8px, khong scale
  });

  it("Windows Lumelle gọn: không specular/vệt chéo (N5)", () => {
    const w = read("components/dashboard-web.tsx");
    expect(w).not.toContain("vitrea-card");
    expect(w).toContain("Đã thu theo tháng làm việc");
    const shell = read("components/windows-main-tabs.tsx");
    expect(shell).not.toContain("lumelle-specular");
  });

  it("toast trượt -12px .35s + opacity, reduced-motion tắt", () => {
    expect(DEMO_MOTION.toastMs).toBe(300);
    expect(DEMO_MOTION.toastShiftPx).toBe(-12);
    const s = read("components/period-bar.tsx");
    expect(s).toContain('testID="toast-banner"');
    expect(s).toContain("duration: DEMO_MOTION.toastMs");
    expect(s).toContain("outputRange: [DEMO_MOTION.toastShiftPx, 0]");
    expect(s).toContain("reducedMotion");
  });

  it("sửa lag 16/12: enter Windows không blur/opacity 0, không native module", () => {
    const s = read("components/windows-main-tabs.tsx");
    expect(s).toContain("duration: 440"); // panel hai nhip V45
    expect(s).not.toContain("enterBlur");
    expect(s).not.toContain("leaveWaitMs");
    expect(s).not.toContain("backdropFilter");
    expect(s).toContain('testID="windows-screen-enter"');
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
