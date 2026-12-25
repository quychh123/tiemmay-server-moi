import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Anh chốt 15/12/2026: áp đầy đủ phần Liquid Glass SwiftUI làm được.
const root = join(__dirname, "..");
const read = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "");
const THEME = read("theme.config.js");
const PROVIDER = read("lib/theme-provider.tsx");
const GLASS = read("components/liquid-glass.tsx");
const LAYOUT = read("app/(tabs)/_layout.tsx");
const PERIOD = read("components/period-bar.tsx");
const SALES = read("app/(tabs)/sales.tsx");
const TRANS = read("app/(tabs)/transactions.tsx");
const SYSTEM = read("app/(tabs)/system.tsx");
const CONFIRM = read("components/confirm-modal.tsx");

describe("Liquid Glass SwiftUI toàn app Android", () => {
  it("token Regular/Clear/Identity/Prominent/specular tại gốc", () => {
    for (const token of ["glassRegular", "glassClear", "glassIdentity", "glassProminent", "glassBorderDark", "glassSpecular"]) {
      expect(THEME).toContain(token);
    }
    expect(THEME).toContain('glassRegular: "rgba(47,55,66,0.88)"');
    expect(THEME).toContain('glassClear: "rgba(255,255,255,0.13)"');
    expect(THEME).toContain('glassIdentity: "#FFFFFF"');
  });

  it("Kính trong/Kính đặc lưu local, mặc định clear như 2359", () => {
    expect(PROVIDER).toContain('useState<GlassDensity>("clear")');
    expect(PROVIDER).toContain("AsyncStorage.getItem(GLASS_DENSITY_KEY)");
    expect(PROVIDER).toContain("AsyncStorage.setItem(GLASS_DENSITY_KEY, density)");
    expect(SYSTEM).toContain("Giảm chuyển động"); // Windows V45 bo kinh trong, phone giu Kinh dac
    expect(SYSTEM).toContain("Kính đặc");
    expect(SYSTEM).toContain('testID="glass-density-segmented"');
  });

  it("interactive press một implementation: timing demo 180ms scale + specular", () => {
    expect(GLASS).toContain("Animated.timing(scale");
    expect(GLASS).toContain("DEMO_MOTION.pressMs");
    expect(GLASS).not.toContain('testID="glass-specular"'); // bo specular Obsidian
    expect(GLASS).toContain("glassVariant");
    for (const src of [SALES, PERIOD, TRANS, SYSTEM, CONFIRM]) {
      expect(src).toContain("GlassPressable as Pressable");
    }
  });

  it("union segmented lens trượt kỳ/Bán nhanh/Giao dịch", () => {
    expect(GLASS).toContain('testID="glass-segment-lens"');
    expect(PERIOD).toContain('testID="period-mode-segmented"');
    expect(SALES).toContain("mobile-sales-chip-"); // demo trắng: 1 hàng chip
    expect(TRANS).toContain('testID="transactions-segmented"');
  });

  it("morphing nav lens + giỏ/sheet/modal materialize", () => {
    expect(LAYOUT).toContain('testID="glass-nav-lens"');
    expect(LAYOUT).toContain("duration: DEMO_MOTION.navLensMs");
    expect(SALES).toContain("GlassMaterialize");
    expect(SALES).not.toContain("key={`cart-${cartQtyCount}`}"); // demo cartbar không remount theo số món
    expect(CONFIRM).toContain("<GlassMaterialize");
  });

  it("scroll edge fade + prominent + disabled rõ", () => {
    expect(GLASS).toContain("ScrollEdgeFade");
    expect(LAYOUT).toContain('<ScrollEdgeFade edge="top" />');
    expect(SALES).toContain('glassVariant={demo50 ? undefined : "prominent"}'); // Windows giữ prominent, phone demo 5.0 vàng đặc
    expect(GLASS).toContain("disabled ? { opacity: 0.45 }");
  });

  it("GlassPressable giữ flex/width caller: Pressable thường ngoài, Animated.View trong", () => {
    // NO-GO V1 15/12: AnimatedPressable + style-function làm mất flex:1,
    // nút segmented flex 0 0 auto, nhãn dồn trái chồng chữ, lens lệch.
    expect(GLASS).not.toContain("createAnimatedComponent(Pressable)");
    expect(GLASS).not.toContain("<AnimatedPressable");
    expect(GLASS).toContain("<Pressable");
    expect(GLASS).toContain('testID="glass-press-inner"');
    // layout caller (flex/width/align) nằm nguyên trên Pressable ngoài
    expect(GLASS).toContain("const outerStyle");
    // inner copy hướng trục/căn/gap của caller để row card không vỡ
    for (const prop of ["flexDirection", "alignItems", "justifyContent", "gap", "flexWrap"]) {
      expect(GLASS).toContain(`flat.${prop}`);
    }
  });

  it("segmented nút chia đều, nhãn giữa ô, lens khớp ô", () => {
    expect(GLASS).toContain("segmentButton: {\n    flex: 1,");
    expect(GLASS).toContain('alignItems: "center"');
    expect(GLASS).toContain('justifyContent: "center"');
    expect(GLASS).toContain("const segmentWidth = width > 0 ? (width - 6) / Math.max(options.length, 1) : 0;");
    expect(GLASS).toContain("toValue: index * segmentWidth");
    for (const tid of ["period-mode-segmented", "transactions-segmented", "glass-density-segmented"]) {
      expect(PERIOD + SALES + TRANS + SYSTEM).toContain(tid);
    }
  });

  it("không native module mới", () => {
    for (const src of [THEME, PROVIDER, GLASS, LAYOUT, SALES]) {
      expect(src).not.toContain("expo-blur");
      expect(src).not.toContain("expo-linear-gradient");
    }
    expect(THEME).toContain('background: "#F1F5F9"');
    expect(GLASS).toContain('colors.background === "transparent"');
  });
});
