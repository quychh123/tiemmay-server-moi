import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cachedSummary, periodCacheKey } from "@/lib/summary-cache";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const GLASS = read("components/liquid-glass.tsx");
const DASH = read("components/dashboard-android.tsx");
const STORE = read("lib/store-provider.tsx");
const LAYOUT = read("app/(tabs)/_layout.tsx");
const TX = read("app/(tabs)/transactions.tsx");

describe("fix lag kỳ + toàn app Android 18/12", () => {
  it("segmented: lens lạc quan ngay khi chạm, onChange hoãn sau 1 frame", () => {
    expect(GLASS).toContain("pendingKey");
    expect(GLASS).toContain("requestAnimationFrame(fire)");
    expect(GLASS).toContain("changeDelayMs");
    // lens vẫn chỉ transform native driver
    expect(GLASS).toMatch(/transform: \[\{ translateX: lensX \}\]/);
  });

  it("V1 vòng 2: pending segmented không tự xóa 700ms khi đổi kỳ commit chậm", () => {
    // Đổi kỳ/cài đặt/theme (changeDelayMs=0): pending CHỈ xóa khi value
    // khớp (effect sẵn có) — commit >700ms (checker đo hero 767ms
    // throttle 4x) không làm lens bật ngược về ô cũ.
    expect(GLASS).toMatch(
      /if \(changeDelayMs > 0\) \{\s*pendingTimer\.current = setTimeout\(\(\) => setPendingKey\(null\), 700\);/,
    );
    expect(GLASS).not.toMatch(
      /setPendingKey\(key\);\s*if \(pendingTimer\.current\) clearTimeout\(pendingTimer\.current\);\s*pendingTimer\.current = setTimeout/,
    );
    expect(GLASS).toContain("if (pendingKey !== null && pendingKey === value) setPendingKey(null);");
    // N2 cùng họ timer hub: bấm qua lại trong 160ms hủy timer điều
    // hướng trước, không nhấp nháy màn trung gian.
    expect(GLASS).toContain("if (fireTimer.current) clearTimeout(fireTimer.current);");
    expect(GLASS).toContain("fireTimer.current = setTimeout(fire, changeDelayMs);");
  });

  it("V1 vòng 2: pendingNav không bật ngược khi màn đích render chậm", () => {
    // Cùng họ race: 700ms quá ngắn; 2000ms vẫn tự gỡ lens nếu chạm
    // tab bị hủy (pressIn không thành press) mà không cắt commit thật.
    expect(LAYOUT).toContain("setTimeout(() => setPendingNav(null), 2000)");
    expect(LAYOUT).not.toContain("setTimeout(() => setPendingNav(null), 700)");
    expect(LAYOUT).toContain("if (pendingNav !== null && pendingNav === navIndex) setPendingNav(null);");
  });

  it("hub Đơn/Sổ quỹ/Khách nợ: lens trượt tới rồi mới điều hướng (160ms)", () => {
    for (const f of ["app/(tabs)/cashbook.tsx", "app/(tabs)/customers.tsx", "app/(tabs)/transactions.tsx"]) {
      expect(read(f)).toContain("changeDelayMs={160}");
    }
  });

  it("tách context kỳ: màn không dùng kỳ không rerender khi đổi kỳ", () => {
    expect(STORE).toContain("PeriodContext");
    expect(STORE).toContain("export function useStoreData");
    for (const f of [
      "app/(tabs)/sales.tsx",
      "app/(tabs)/inventory.tsx",
      "app/(tabs)/customers.tsx",
      "app/(tabs)/system.tsx",
      "app/(tabs)/accounts.tsx",
      "app/(tabs)/backup.tsx",
    ]) {
      expect(read(f)).toContain("useStoreData()");
      expect(read(f)).not.toContain("= useStore();");
    }
  });

  it("nav dưới: lens lạc quan khi chạm tab, panel hiện ngay (ghost 1626 giữ)", () => {
    expect(LAYOUT).toContain("pendingNav");
    expect(LAYOUT).toContain("effectiveNavIndex");
    expect(LAYOUT).toContain("detachInactiveScreens");
    expect(LAYOUT).not.toContain("screenShiftPx");
  });

  it("không còn JS-driver layout animation trên Android (width/height %)", () => {
    expect(DASH).not.toContain("useNativeDriver: false");
    expect(TX).not.toContain("useNativeDriver: false");
    expect(DASH).not.toContain("progressAnim"); // bo progress Obsidian
    expect(TX).not.toContain("scaleX: anim"); // bar trang tinh Obsidian
    expect(DASH).not.toContain("DEMO_MOTION.progressMs"); // bo progress
  });

  it("bỏ countup setState từng frame: số thật hiện ngay", () => {
    expect(DASH).not.toContain("countedRef");
    expect(DASH).toContain("{format(value)}");
  });

  it("modal kho linh kiện: bỏ animationType slide, dùng GlassMaterialize chung", () => {
    const form = read("components/repairs-form-native.tsx");
    expect(form).not.toContain('animationType="slide"');
    expect(form).toContain("GlassMaterialize");
  });

  it("cache summary: cùng dataset+kỳ không tính lại, dataset mới tính lại", () => {
    const ds1 = { orders: [] } as any;
    const ds2 = { orders: [] } as any;
    let calls = 0;
    const compute = () => ++calls;
    expect(cachedSummary(ds1, "flow:2026-12", compute)).toBe(1);
    expect(cachedSummary(ds1, "flow:2026-12", compute)).toBe(1);
    expect(cachedSummary(ds1, "flow:2026-12-w2026-12-14", compute)).toBe(2);
    expect(cachedSummary(ds2, "flow:2026-12", compute)).toBe(3);
    expect(periodCacheKey({ year: 2026, month: "all" })).toBe("2026-all");
    expect(periodCacheKey({ year: 2026, month: 12 })).toBe("2026-12");
    expect(
      periodCacheKey({ year: 2026, month: 12, mode: "week", weekStart: "2026-12-14", weekEnd: "2026-12-20" }),
    ).toBe("2026-12-w2026-12-14");
  });

  it("giữ kính 1727 + không blur/native module mới", () => {
    expect(GLASS).toContain("phoneDark && blur"); // blur dung 1 lop nho thanh ky (Obsidian 10%)
    expect(GLASS).not.toContain("BlurView");
    expect(DASH).toContain("rgba(255,255,255,0.93)"); // taper bac 2
  });
});
