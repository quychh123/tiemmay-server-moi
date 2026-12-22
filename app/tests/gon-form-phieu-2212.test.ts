import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Thu gon form phieu 22/12 (anh gui anh 18:31: o/card/chu qua to, moi toi
// Linh kien trong kho da het man Xiaomi 11T 393x873, thanh Tong/Luu de nut
// dieu huong he thong). Chuan da luu: Full HD+ 1080x2400 6.67", khung chinh
// 412x880, may anh 393x873, kiem them 360. Mot he token gon OBSIDIAN_FORM,
// giu bo cuc Obsidian + luat cu, Windows Lumelle khong doi.
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("gon form phieu 22/12 — token", () => {
  it("OBSIDIAN_FORM: input 44, chip/add 44, save 48, card padding 12 radius 18, margin 14", () => {
    const t = read("lib/obsidian.ts");
    expect(t).toContain("OBSIDIAN_FORM");
    expect(t).toMatch(/inputHeight:\s*44/);
    expect(t).toMatch(/chipHeight:\s*44/);
    expect(t).toMatch(/addBtnHeight:\s*44/);
    expect(t).toMatch(/saveHeight:\s*48/);
    expect(t).toMatch(/cardPadding:\s*12/);
    expect(t).toMatch(/cardRadius:\s*18/);
    expect(t).toMatch(/margin:\s*14/);
    expect(t).toMatch(/sheetPadding:\s*16/);
    expect(t).toMatch(/sheetGap:\s*10/);
  });

  it("form phieu dung token, khong con input 50 / add 52 / save 56 / card padding 16", () => {
    const f = read("components/repairs-form-native.tsx");
    expect(f).toContain("OBSIDIAN_FORM");
    expect(f).not.toContain("height: 50");
    expect(f).not.toContain("minHeight: 52");
    expect(f).not.toContain("minHeight: 56");
    expect(f).not.toMatch(/card:\s*\{[^}]*padding:\s*16/);
    // bo nut trung: o "Tim linh kien trong kho..." + nut Them cung mo 1 modal
    expect(f).not.toContain("Tìm linh kiện trong kho…");
    expect(f).toContain("+ Thêm linh kiện trong kho");
    expect(f).toContain("+ Thêm linh kiện ngoài kho");
    expect(f).toContain("+ Thêm máy khác");
  });

  it("giu bo cuc + luat: doi may trong, BH Khong BH, SDT/IMEI khong bat buoc, khong thanh toan trong form", () => {
    const f = read("components/repairs-form-native.tsx");
    expect(f).toContain('placeholder="Nhập tên/mã máy"');
    expect(f).not.toContain("iPhone 13 Pro Max");
    expect(f).toContain('opt="(không bắt buộc)">Số điện thoại');
    expect(f).toContain('opt="(không bắt buộc)">IMEI');
    expect(f).toContain("Bảo hành");
    expect(f).not.toContain("THANH TOÁN");
    expect(f).toContain("showCost");
  });

  it("thanh Luu + tieu de theo safe-area that, ban phim khong che o cuoi", () => {
    const f = read("components/repairs-form-native.tsx");
    expect(f).toContain("useBottomInset");
    const r = read("app/(tabs)/repairs.tsx");
    expect(r).toContain("useTopInset");
    expect(r).toContain("KeyboardAvoidingView");
    // tieu de gon hon 30
    expect(r).not.toMatch(/Phiếu tiếp nhận[\s\S]{0,200}fontSize:\s*30/);
  });

  it("MoneyInput phone gon 44 (ho form), Windows khong doi", () => {
    const m = read("components/money-input.tsx");
    expect(m).toContain("OBSIDIAN_FORM");
    expect(m).not.toContain("height: 50");
    const web = read("components/repairs-form-web.tsx");
    expect(web).not.toContain("OBSIDIAN_FORM");
  });

  it("ho form/sheet phone cung token: them hang, cuong luc, thu no, tao khach, gio/thanh toan", () => {
    for (const p of [
      "app/(tabs)/inventory.tsx",
      "app/(tabs)/sales.tsx",
      "app/(tabs)/customers.tsx",
      "app/(tabs)/cashbook.tsx",
      "app/(tabs)/orders.tsx",
      "app/(tabs)/repairs.tsx",
    ]) {
      const s = read(p);
      expect(s, p).toContain("OBSIDIAN_FORM");
      expect(s, p).not.toMatch(/obsidianModalPhone:\s*\{[^}]*padding:\s*20/);
      expect(s, p).not.toMatch(/obsidianInputPhone:\s*\{[^}]*height:\s*50/);
    }
    const sales = read("app/(tabs)/sales.tsx");
    expect(sales).not.toMatch(/mobileCheckoutBtn50:\s*\{[^}]*minHeight:\s*56/);
    expect(sales).not.toMatch(/mobileSheetContent50:\s*\{[^}]*padding:\s*20/);
  });
});
