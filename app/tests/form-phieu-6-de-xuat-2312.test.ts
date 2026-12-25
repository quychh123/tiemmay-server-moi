import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 23/12: ap 6 de xuat phan tich form phieu (file anh gui 1_1_iv4k.md)
// vao form Phieu tiep nhan Android, nen live Taper Latch 1844.
// Windows giu Lumelle. Khong doi luat tien/quyen.
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const form = () => read("components/repairs-form-native.tsx");

describe("form phieu 6 de xuat 23/12", () => {
  it("1. hai nut linh kien ngang 2 cot duoi 1 nhan LINH KIEN, giu flow cu", () => {
    const f = form();
    expect(f).toContain("<FieldLabel>Linh kiện</FieldLabel>");
    expect(f).not.toContain("<FieldLabel>Linh kiện trong kho</FieldLabel>");
    expect(f).not.toContain("<FieldLabel>Linh kiện ngoài kho</FieldLabel>");
    expect(f).toContain(">+ Trong kho</Text>");
    expect(f).toContain(">+ Ngoài kho</Text>");
    // flow cu: Trong kho mo modal chon kho, Ngoai kho mo form nhap tay
    expect(f).toContain("setKhoModalOpen(true)");
    expect(f).toContain("setExtOpen(true)");
    expect(f).toContain("handleAddWarehousePart");
    expect(f).toContain("handleAddExternalPart");
  });

  it("2. hai nut cuoi ngang 2 cot, bo card boc ngoai", () => {
    const f = form();
    const tail = f.slice(f.indexOf("+ Thêm máy khác") - 400, f.indexOf("+ Thêm máy khác"));
    expect(tail).toContain("nativeStyles.row2");
    expect(tail).not.toContain("nativeStyles.card");
    expect(f).toContain("Lưu &amp; + phiếu khác");
  });

  it("3. bao hanh luoi deu 3 cot, chip cham >=48, Khong BH sang san", () => {
    const f = form();
    expect(f).toMatch(/chip:\s*\{[^}]*flexBasis:\s*"30%"/);
    expect(f).toMatch(/chip:\s*\{[^}]*minHeight:\s*48/);
    const r = read("app/(tabs)/repairs.tsx");
    expect(r).toContain('{ label: "Không BH", months: 0, test7: false }');
    expect(f).not.toContain("Chưa chốt BH");
  });

  it("4. label to/dam hon, dau * do, nhan khong bat buoc ro", () => {
    const t = read("lib/obsidian.ts");
    expect(t).toMatch(/labelFont:\s*11/);
    const f = form();
    expect(f).toMatch(/fieldLabel:\s*\{[^}]*fontWeight:\s*"800"/);
    expect(f).toContain("fieldRequired");
    expect(f).toMatch(/fieldRequired:\s*\{[^}]*color:\s*OBSIDIAN\.negative/);
    expect(f).toMatch(/fieldOpt:\s*\{[^}]*fontWeight:\s*"600"/);
  });

  it("5. header + textarea gon hon, input giu 44 chuan cham", () => {
    const t = read("lib/obsidian.ts");
    expect(t).toMatch(/titleFont:\s*22/);
    expect(t).toMatch(/textAreaMin:\s*48/);
    expect(t).toMatch(/inputHeight:\s*44/);
    const r = read("app/(tabs)/repairs.tsx");
    expect(r).toContain("paddingTop: topInset + 2");
  });

  it("6. nut X vung bam >=48, safe-area topInset, khong nut huy thap", () => {
    const r = read("app/(tabs)/repairs.tsx");
    const head = r.slice(r.lastIndexOf('accessibilityLabel="Đóng form phiếu"') - 300, r.lastIndexOf('accessibilityLabel="Đóng form phiếu"'));
    expect(head).toContain("minWidth: 48");
    expect(head).toContain("minHeight: 48");
    expect(form()).not.toContain("Hủy phiếu");
  });

  it("giu luat: model trong, SDT/IMEI khong bat buoc, pin gia khach, SALES khong von/loi", () => {
    const f = form();
    expect(f).toContain('placeholder="Nhập tên/mã máy"');
    expect(f).toContain('opt="(không bắt buộc)">Số điện thoại');
    expect(f).toContain('opt="(không bắt buộc)">IMEI');
    expect(f).toContain("Chưa có giá bán — không thêm được");
    expect(f).toContain("showCost");
    expect(f).toContain("Lời dự kiến · ADMIN");
  });
});
