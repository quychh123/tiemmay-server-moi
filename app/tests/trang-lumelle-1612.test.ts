import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_MOTION, WIN_MOTION } from "@/lib/motion";
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
// Anh chot 16/12: Android trang cao cap + Windows Lumelle day du.
describe("Trang cao cap Android + Lumelle Windows 16/12", () => {
  it("palette trang phone: muc #172033, indigo #3157d5, kinh trang .62, modal .96", () => {
    const s = read("lib/theme-provider.tsx");
    for (const x of ['foreground: "#172033"', 'primary: "#3157d5"', 'surface: solid ? "rgba(255,255,255,0.90)" : "rgba(255,255,255,0.62)"', 'modalSurface: "rgba(255,255,255,0.96)"', "#f7f9fc"]) expect(s).toContain(x);
  });
  it("motion lens .32 panel .26 ease (.22,1,.36,1) ca 2 nen tang", () => {
    expect(DEMO_MOTION.navLensMs).toBe(320); expect(DEMO_MOTION.screenMs).toBe(180);
    expect(WIN_MOTION.lensMs).toBe(320); expect(WIN_MOTION.easeLens).toEqual([0.22, 1, 0.36, 1]);
  });
  it("Windows sidebar Lumelle 11 muc 3 nhom, xoa top pill + rail Vitrea", () => {
    const s = read("components/windows-main-tabs.tsx");
    for (const x of ["windows-sidebar", "windows-topbar", "windows-collapse", "BÁN HÀNG", "VẬN HÀNH", "HỆ THỐNG", "colors.primary", "colors.accent2", "strokeWidth={1.9}", "collapsed ? 78 : 258"]) expect(s).toContain(x);
    for (const x of ["windows-top-nav", "windows-rail", "backdropFilter"]) expect(s).not.toContain(x);
    for (const label of ["Tổng quan","Bán nhanh","Đơn hàng","Sổ quỹ","Sửa chữa","Kho hàng","Khách & Công nợ","Sao lưu","Tài khoản","Hệ thống","Cài đặt"]) expect(s).toContain(`label: "${label}"`);
  });
  it("khong hard-import native module moi trong shell/theme", () => {
    const s = read("components/windows-main-tabs.tsx") + read("lib/theme-provider.tsx");
    expect(s).not.toContain("expo-clipboard"); expect(s).toContain("react-native-svg");
  });
});
