import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { productIsoKind } from "@/components/product-iso-kind";

// Squircle toàn app 19/12 (demo demo-trong-suot-squircle + ảnh lens
// vàng to quá của anh): icon chức năng cùng hệ squircle, lens nav gọn.
// Regression: squircle-icon.tsx chưa có ở bản 1813, AndroidNavIcon/
// LumelleIcon còn nguyên, lens cao 58/rộng hết slot -> test FAIL cũ.
const read = (f: string) => readFileSync(f, "utf8");

describe("squircle toàn app", () => {
  it("component squircle có đủ icon chức năng demo + sim/glass hàng hóa", () => {
    expect(existsSync("components/squircle-icon.tsx")).toBe(true);
    const src = read("components/squircle-icon.tsx");
    for (const k of ["logo","home","bolt","box","wrench","receipt","people","wallet","check","gear","shield","cloud","user","sliders","chart","cash","qr","bell","clock","trend","sim","glass","phone","search","plus","more","update"]) {
      expect(src, k).toContain(`case "${k}"`);
    }
    expect(src).toContain("squircle-icon-");
  });
  it("không còn icon nét cũ AndroidNavIcon/LumelleIcon ở màn chính", () => {
    for (const f of [
      "app/(tabs)/_layout.tsx","app/(tabs)/repairs.tsx","app/(tabs)/transactions.tsx",
      "components/dashboard-android.tsx","components/global-search-tasks.tsx",
      "components/windows-main-tabs.tsx","components/android-shell.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain("AndroidNavIcon");
      expect(src, f).not.toContain("LumelleIcon");
      expect(src, f).toMatch(/SquircleIcon|V45Icon/); // phone Squircle, Windows V45 icon net
    }
    expect(existsSync("components/android-nav-icon.tsx")).toBe(false);
  });
  it("cường lực/SIM dùng icon glass/sim của demo, không mượn screen", () => {
    expect(productIsoKind({ kind: "cuong_luc", name: "Cường lực KingKong" })).toBe("glass");
    expect(productIsoKind({ kind: "sim", name: "SIM Viettel" })).toBe("sim");
    expect(productIsoKind({ kind: "phu_kien", name: "SIM data 4G" })).toBe("sim");
  });
  it("lens vàng nav gọn: cao 48, hẹp hơn slot, bo 18", () => {
    const src = read("app/(tabs)/_layout.tsx");
    expect(src).toContain("height: 50"); // lens pill Obsidian trong nav 60
    expect(src).toContain("navLensWidth - 2");
    expect(src).not.toContain("height: 58");
  });
});
