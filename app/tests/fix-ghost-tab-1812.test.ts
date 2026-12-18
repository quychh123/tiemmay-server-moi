import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Video app that 1408 (18/12 16:06): chuyen tab hoi giat, man cu chong
// man moi. Nguyen nhan: wrapper screen-enter truot +-26px boc TOAN BO
// Tabs — effect chay sau paint nen man moi hien o 0 roi nhay sang +-26
// truot ve (ghost/nhay), dong thoi keo tab bar lech khoi pill/lens dung
// yen, cay kinh alpha tren aurora raster lai moi frame -> rot frame.
// Sua: panel dung san opacity 1 hien ngay, khong transform wrapper;
// chi lens nav truot transform (useNativeDriver).
const TAB = readFileSync("app/(tabs)/_layout.tsx", "utf8");

describe("fix ghost/giat chuyen tab 18/12", () => {
  it("khong con animation truot man (screenEnter/enterDir/tabDirection)", () => {
    expect(TAB).not.toContain("screenEnter");
    expect(TAB).not.toContain("enterDir");
    expect(TAB).not.toContain("tabDirection");
    expect(TAB).not.toContain("DEMO_MOTION.screenMs");
    expect(TAB).not.toContain("DEMO_MOTION.screenShiftPx");
  });

  it("wrapper screen-enter la View tinh, khong transform/opacity", () => {
    const wrap = TAB.slice(TAB.lastIndexOf("<View", TAB.indexOf('testID="screen-enter"')), TAB.indexOf("<Tabs"));
    expect(wrap).toContain("<View");
    expect(wrap).not.toContain("Animated.View");
    expect(wrap).not.toContain("transform");
    expect(wrap).not.toContain("opacity:");
    expect(wrap).toContain('backgroundColor: "transparent"');
  });

  it("panel dung san: lazy false, khong detach native, khong freeze", () => {
    expect(TAB).toContain("lazy: false");
    expect(TAB).toContain('detachInactiveScreens={Platform.OS === "web"}');
    expect(TAB).toContain("freezeOnBlur: false");
    expect(TAB).toContain('sceneStyle: { backgroundColor: "transparent" }');
  });

  it("lens chi truot transform native, khong blur/elevation", () => {
    const lens = TAB.slice(TAB.indexOf('testID="glass-nav-lens"'), TAB.indexOf('testID="screen-enter"'));
    expect(lens).toContain("transform: [{ translateX: navLensX }]");
    expect(lens).toContain("elevation: 0");
    expect(TAB).toContain("useNativeDriver: true");
    expect(TAB).not.toContain("BlurView");
    expect(TAB).not.toContain("backdropFilter");
  });
});

describe("kinh trong suot theo anh dashboard anh gui 18/12 16:07", () => {
  const THEME = readFileSync("lib/theme-provider.tsx", "utf8");
  it("aurora xuyen ro hon, the/modal trong hon, vien sang hon, khong blur", () => {
    expect(THEME).toContain('stopColor="#8b5cf6" stopOpacity={0.46}');
    expect(THEME).toContain('stopColor="#38bdf8" stopOpacity={0.46}');
    expect(THEME).toContain('surface: solid ? "rgba(30,41,59,0.96)" : "rgba(255,255,255,0.045)"');
    expect(THEME).toContain('modalSurface: "rgba(13,20,33,0.88)"');
    expect(THEME).toContain('border: "rgba(255,255,255,0.30)"');
    expect(THEME).not.toContain("BlurView");
    expect(THEME).not.toContain("backdropFilter");
  });
  it("nav pill trong hon vien sang hon", () => {
    const pill = TAB.slice(TAB.indexOf('testID="glass-nav-pill"'), TAB.indexOf('testID="glass-nav-lens"'));
    expect(pill).toContain('backgroundColor: "rgba(255,255,255,0.035)"');
    expect(pill).toContain('borderColor: "rgba(255,255,255,0.36)"');
  });
});
