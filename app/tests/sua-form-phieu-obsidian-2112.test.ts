import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Sua form + Phieu tiep nhan Android giong demo Obsidian 21/12 (anh chup
// app 1331 vs demo stringers-phieu-2112): sheet/modal nen DAC khong xuyen
// chu, tieu de lon "+ Phieu tiep nhan", the KHACH HANG xep doc full-width,
// the MAY 1 + chip tong, ngay dd/mm/yyyy, thanh day chi TONG PHIEU + Luu
// phieu pill trang glow. Windows giu Lumelle (gate phone).
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("sua form phieu Obsidian 21/12", () => {
  it("sheet/modal phone nen dac #FFFFFF, khong alpha .90 xuyen chu", () => {
    const t = read("lib/obsidian.ts");
    expect(t).toContain('sheet: "#FFFFFF"');
    expect(t).not.toContain("rgba(21,24,28,0.90)");
    const theme = read("lib/theme-provider.tsx");
    expect(theme).not.toContain('modalSurface: "rgba(21,24,28,0.90)"');
    expect(theme).toContain('modalSurface: "#FFFFFF"');
    // Windows Lumelle modal giu nguyen
    expect(theme).toContain('modalSurface: "rgba(32,18,32,0.97)"');
    expect(theme).toContain('modalSurface: "rgba(255,251,247,0.98)"');
  });

  it("form: bo so 1 tron + 1 khach nhieu may + thanh May # pill + 2. MAY TIEP NHAN", () => {
    const f = read("components/repairs-form-native.tsx");
    expect(f).not.toContain("1 khách · nhiều máy");
    expect(f).not.toContain("numBadge");
    expect(f).not.toContain("metaBar");
    expect(f).not.toContain("2. MÁY TIẾP NHẬN");
    expect(f).not.toContain("1. KHÁCH HÀNG");
    expect(f).toContain("KHÁCH HÀNG");
    expect(f).toContain("Số điện thoại");
    expect(f).toContain('opt="(không bắt buộc)">Số điện thoại');
    expect(f).toContain("Đời máy *");
    expect(f).toContain('opt="(không bắt buộc)">IMEI');
    expect(f).toContain("Mật khẩu máy");
    expect(f).toContain("Lỗi khách báo *");
  });

  it("ngay hien dd/mm/yyyy, khong placeholder YYYY-MM-DD trong form phone", () => {
    const f = read("components/repairs-form-native.tsx");
    expect(f).toContain("dd/mm/yyyy");
    expect(f).not.toContain("(YYYY-MM-DD)");
    expect(f).toContain("formatDateDmy");
    expect(f).toContain("parseDateDmy");
  });

  it("thanh day chi TONG PHIEU + Luu phieu, khong Huy + menu ...", () => {
    const f = read("components/repairs-form-native.tsx");
    expect(f).toContain("Tổng phiếu");
    expect(f).not.toContain("Tổng dự kiến");
    expect(f).not.toContain("footerCancel");
    expect(f).not.toContain("footerMenu");
    // chuc nang phu con: Luu & + phieu khac dat trong form, dong bang X
    expect(f).toContain("Lưu &amp; + phiếu khác");
  });

  it("tieu de lon + Phieu tiep nhan + scroll khong thanh xam o nhanh phone", () => {
    const r = read("app/(tabs)/repairs.tsx");
    expect(r).toContain('"+ Phiếu tiếp nhận"');
    expect(r).toContain("showsVerticalScrollIndicator={false}");
    const css = read("global.css");
    expect(css).toContain("scrollbar-width: none");
  });

  it("the may dac demo: card #FFFFFF vien rgba(110,155,200,0.45) radius24, savebar #0E1114 glow", () => {
    const t = read("lib/obsidian.ts");
    expect(t).toContain('cardSolid: "#FFFFFF"');
    expect(t).toContain('saveBar: "#FFFFFF"');
    const f = read("components/repairs-form-native.tsx");
    expect(f).toContain("OBSIDIAN.cardSolid");
    expect(f).toContain("OBSIDIAN.saveBar");
    expect(f).toContain("110,155,200"); // vien Obsidian 10%
  });
});
