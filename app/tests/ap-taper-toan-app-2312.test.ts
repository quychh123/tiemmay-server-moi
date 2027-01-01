import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// Ap Taper Latch 90% + Obsidian 10% toan app Android 23/12/2026.
// Windows giu nguyen V45. Checklist demo dashboard-taper-obsidian-2312.
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
describe("ap Taper toan app Android 23/12", () => {
  it("token Taper sang + vien Obsidian 10%", () => {
    const o = read("lib/obsidian.ts");
    for (const x of ['canvas: "#F1F2F5"','ink: "#0A0B0F"','secondary: "#5F646E"','panel: "#FFFFFF"','cta: "#0A7AFF"','blueText: "#0A5FC2"','skyTop: "#9EC6F8"','skyMid: "#D3E4F8"','mintBg: "#D9F2E4"','amberBg: "#FBEED3"','rgba(110,155,200,0.45)','glow: "#4F86B0"','radiusPanel: 18','radiusHero: 14']) expect(o).toContain(x);
    expect(o).not.toContain('canvas: "#0B0C0E"');
  });
  it("dashboard thu tu 1-5 demo, 1 glow, taper inset, con no chi phieu/dien thoai", () => {
    const d = read("components/dashboard-android.tsx");
    const idx = ["1 · Đã thu theo tháng làm việc","2 · Lời theo tháng làm việc","3 · Phiếu đang sửa","4 · Tồn kho sắp hết","5 · Việc cần làm"].map((x) => d.indexOf(x));
    expect(idx.every((v) => v > 0)).toBe(true);
    expect([...idx].sort((a,b)=>a-b)).toEqual(idx);
    expect((d.match(/dashboard-glow-line/g) || []).length).toBe(1);
    expect(d).toContain("dash.debtTotal > 0");
    expect(d).toContain("Chỉ phiếu / điện thoại"); // meta gon 24/12
    expect(d).toContain("marginHorizontal: 10");
    expect(d).toContain("marginHorizontal: 20");
    expect(d).toContain("fontSize: 36");
    expect(d).toContain("lowStockCount");
  });
  it("blur dung 1 lop nho thanh ky, nav capsule margin22 cao62", () => {
    const g = read("components/liquid-glass.tsx");
    expect(g).toContain("phoneDark && blur");
    expect(g).toContain("blur(8px)");
    const d = read("components/dashboard-android.tsx");
    expect((d.match(/blur/g) || []).length).toBeGreaterThanOrEqual(1);
    expect(read("lib/floating-nav.ts")).toContain("FLOATING_NAV_HEIGHT = 62");
    expect(read("app/(tabs)/_layout.tsx")).toContain("navSide = 22");
  });
  it("form phieu gon 2122: model trong, Khong BH, vao gio", () => {
    const f = read("components/repairs-form-native.tsx");
    expect(f).toContain("Nhập tên/mã máy");
    expect(f).toContain("Không BH");
    expect(read("lib/obsidian.ts")).toContain("inputHeight: 44");
  });
  it("Windows V45 khong token Taper phone", () => {
    for (const f of ["components/dashboard-web.tsx","components/windows-main-tabs.tsx","components/v45-ui.tsx","components/repairs-form-web.tsx"]) {
      expect(read(f), f).not.toContain("@/lib/obsidian");
      expect(read(f), f).not.toContain("taper-sky");
    }
    expect(read("lib/theme-provider.tsx")).toContain("#0E0F13");
  });
  it("khong hard-import native module moi", () => {
    for (const f of ["components/dashboard-android.tsx","app/(tabs)/sales.tsx","app/(tabs)/repairs.tsx"]) {
      expect(read(f)).not.toContain('from "expo-clipboard"');
    }
  });
});
