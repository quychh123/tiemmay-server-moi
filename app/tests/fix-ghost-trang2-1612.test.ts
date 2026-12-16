import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Ghost trang vong 2 (16/12, ban 1737 tren Xiaomi that van "trang trang"
// khi chuyen tab/mo sheet du web probe 0 ghost). Nguyen nhan native-only:
// 1) bottom-tabs mac dinh detachInactiveScreens=true tren Android: man
//    cu detach + man moi attach o 2 transaction Fabric rieng (comment
//    react-native-screens Screen.tsx), hierarchy moi re-raster (elevation/
//    shadow/SVG) -> frame trong trang su, lens da truot. Web swap DOM
//    nguyen tu nen probe web khong thay.
// 2) Moi lop nen trong suot (nav theme, Stack contentStyle, scene khong
//    sceneStyle, wrapper screen-enter khong nen): frame gap chi con nen
//    su trong, khong lop dac mau demo che man xep duoi.
// 3) freezeOnBlur:true la option chet o ban bottom-tabs nay (MaybeScreen
//    hardcode freezeOnBlur:false) — phai ghi ro false de ban sau khong
//    freeze gay man trang khi unfreeze.
// 4) Modal thieu statusBarTranslucent/navigationBarTranslucent: dialog
//    Android khong edge-to-edge, backdrop khong phu thanh he thong ->
//    thanh trang thai/dieu huong loe trang khi mo sheet (MIUI).
// 5) 2 sheet con nen toi ao cu (#141a26 cashbook reconcile,
//    rgba(24,31,46,.96) inventory editor) trong khi chu muc #172033.
describe("fix ghost trang vong 2 — native Android (16/12)", () => {
  it("Tabs native: khong detach man khong active, scene dac mau su demo", () => {
    const s = read("app/(tabs)/_layout.tsx");
    // Chi native doi hanh vi; web (Windows + hep) giu mac dinh cu.
    expect(s).toContain("detachInactiveScreens={Platform.OS === \"web\"}");
    expect(s).toContain("sceneStyle:");
    expect(s).toContain('backgroundColor: "#f7f9fc"');
    expect(s).toContain("freezeOnBlur: false");
    expect(s).not.toContain("freezeOnBlur: true");
    // Wrapper truot co nen dac mau su (dai 14px khi truot khong trong).
    const wrap = s.slice(s.indexOf('testID="screen-enter"'), s.indexOf("<Tabs"));
    expect(wrap).toContain('backgroundColor: Platform.OS === "web" ? "transparent" : "#f7f9fc"');
  });

  it("root native: Stack content + nav theme nen su dac, StatusBar chu toi", () => {
    const s = read("app/_layout.tsx");
    expect(s).toContain('background: Platform.OS === "web" ? "transparent" : "#f7f9fc"');
    expect(s).toContain('contentStyle: { backgroundColor: Platform.OS === "web" ? "transparent" : "#f7f9fc" }');
    expect(s).toContain('<StatusBar style={Platform.OS === "web" ? "auto" : "dark"} />');
  });

  it("moi Modal: backdrop phu thanh he thong (translucent ca 2 thanh)", () => {
    const offenders: string[] = [];
    let total = 0;
    const walk = (dir: string) => {
      for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/\.tsx$/.test(e.name)) {
          const s = read(p);
          for (const m of s.matchAll(/<Modal\b[^>]*>/gs)) {
            total++;
            if (!m[0].includes("statusBarTranslucent") || !m[0].includes("navigationBarTranslucent")) {
              offenders.push(`${p}: ${m[0].replace(/\s+/g, " ").slice(0, 120)}`);
            }
          }
        }
      }
    };
    walk("app");
    walk("components");
    expect(total).toBeGreaterThanOrEqual(23);
    expect(offenders).toEqual([]);
  });

  it("khong sheet nao con nen toi ao cu tren dien thoai", () => {
    const cash = read("app/(tabs)/cashbook.tsx");
    const inv = read("app/(tabs)/inventory.tsx");
    expect(cash).not.toContain('"#141a26"');
    expect(inv).not.toContain("rgba(24,31,46,0.96)");
    expect(cash).toContain('backgroundColor: isPhone ? "rgba(255,255,255,0.96)" : colors.modalSurface');
    expect(inv).toContain('backgroundColor: phoneUi ? "rgba(255,255,255,0.96)" : colors.modalSurface');
  });
});
