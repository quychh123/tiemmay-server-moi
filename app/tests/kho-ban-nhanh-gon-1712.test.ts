import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Dot gon Kho + Ban nhanh Android 17/12 (anh bao 1806 "nhu cu"):
// doi CAU TRUC kieu dashboard, khong chi thap hang cu:
// - Dai tong quan tren cung: Tong mon / Tong ton / Sap het
//   (Kho them Von ton, ADMIN-only nhu ca man Kho).
// - Ban nhanh: luoi 2 cot the mon (icon+chip ton, ten 2 dong, meta 1 dong
//   SKU - Goc, thanh ton, gia + stepper duoi), >=8 mon/man 412x880.
// - Kho: hang gon <=72px (icon34, ten+chip+gia 1 dong, meta 1 dong
//   SKU - Von - Loi + pill Nhap them cung dong, thanh ton + badge Sap het).
// - Header nhom co tong that: "N mon - Ton X - K sap het".
// - Bo lap "SKU - Phu kien" (da co tieu de nhom), ton thap <=5 do ro.
// Giu: ao toi, thu du phu kien/dich vu, cuong luc/SIM khong quan ton,
// pin khong ban le, SALES khong von/goc/loi, thu tu nhom + phu kien.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sales = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
const inv = readFileSync(join(root, "app/(tabs)/inventory.tsx"), "utf8");

// Chi xet nhanh phone demo50/phoneUi: cat tu marker style50 dau tien.
const sales50 = sales.slice(sales.indexOf("mobileHeader50:"));
const inv50 = inv.slice(inv.indexOf("container50:"));

function styleNum(src: string, name: string, prop: string): number {
  const m = src.match(new RegExp(`${name}: \\{[^}]*${prop}: (\\d+(?:\\.\\d+)?)`));
  if (!m) throw new Error(`khong thay ${name}.${prop}`);
  return Number(m[1]);
}

describe("Ban nhanh luoi 2 cot + tong quan (phone)", () => {
  it("dai tong quan Tong mon/Tong ton/Sap het tu du lieu that (lowStockCount san co)", () => {
    expect(sales).toContain("Tổng món");
    expect(sales).toContain("Tổng tồn");
    expect(sales).toContain("Sắp hết");
    expect(sales).toContain("lowStockCount(");
    expect(sales).toContain('testID="mobile-sales-overview"');
  });

  it("luoi 2 cot: container wrap, the mon be ngang px tinh tu width, khong hang doc 1 cot", () => {
    expect(sales).toMatch(/mobileGrid50: \{[^}]*flexDirection: "row"[^}]*flexWrap: "wrap"/);
    expect(sales).toContain("cardWidth");
    expect(sales).toMatch(/mobileProductCard50: \{[^}]*padding: 6[^}]*borderRadius: 16/);
  });

  it("the mon: icon nho <=32, ten 2 dong, meta 2 dong khong lap nhom, thanh ton, stepper 25", () => {
    expect(styleNum(sales50, "mobileThumb50", "width")).toBeLessThanOrEqual(32);
    expect(styleNum(sales50, "mobileThumb50", "height")).toBeLessThanOrEqual(32);
    expect(sales).toMatch(/mobileProductName50[^>]*numberOfLines=\{2\}/);
    // Khong con meta "SKU - <nhom>" lap tieu de nhom o nhanh demo50.
    const rowFn = sales.slice(sales.indexOf("const MobileProductRow"), sales.indexOf("export default function SalesScreen"));
    expect(rowFn).not.toContain("PRODUCT_KIND_LABELS[product.kind]");
    expect(sales).toContain("mobileStockBar50");
    expect(sales).toContain("mobileStockFill50");
    expect(styleNum(sales50, "mobileStepBtn50", "width")).toBe(25);
    expect(styleNum(sales50, "mobileStepBtn50", "height")).toBe(25);
    // Chip ton + badge sap het do khi ton thap (nguong san co <=5 qua tone low/one).
    expect(sales).toContain("Sắp hết");
    expect(rowFn).toContain("stockBadge");
  });

  it("header nhom co tong: N mon - Ton X - K sap het; search40 chip>=32 (vong2 nen 8 mon)", () => {
    expect(sales).toContain("món · Tồn");
    expect(sales).toContain("sắp hết");
    expect(styleNum(sales50, "mobileSearchBox50", "height")).toBe(40);
    expect(styleNum(sales50, "mobilePill50", "minHeight")).toBeGreaterThanOrEqual(32);
  });

  it("giu luat: SALES an Goc (showCost), gia0 sua gia, thu du, pin loai o catalog", () => {
    expect(sales).toContain("showCost && product.price > 0");
    expect(sales).toContain('"Chưa có giá"');
    expect(sales).toContain("minimumCheckoutPaidAmount");
    expect(sales).toContain("testID={`mobile-plus-${product.id}`}");
    expect(sales).toContain("testID={`mobile-minus-${product.id}`}");
  });
});

describe("Kho hang gon + tong quan (phone)", () => {
  it("dai tong quan Tong mon/Tong ton/Sap het/Von ton", () => {
    expect(inv).toContain("Tổng món");
    expect(inv).toContain("Tổng tồn");
    expect(inv).toContain("Sắp hết");
    expect(inv).toContain("Vốn tồn");
    expect(inv).toContain("lowStockCount(");
    expect(inv).toContain('testID="inventory-overview"');
    expect(inv).toContain("AdminOnlyGate");
  });

  it("hang gon: icon34, padding doc <=8, meta dong rieng khong lap nhom, thanh ton + badge", () => {
    expect(styleNum(inv50, "thumb50", "width")).toBeLessThanOrEqual(36);
    expect(styleNum(inv50, "thumb50", "height")).toBeLessThanOrEqual(36);
    expect(styleNum(inv50, "card50", "paddingVertical")).toBeLessThanOrEqual(8);
    const phoneList = inv.slice(inv.indexOf("{phoneUi ? ("), inv.indexOf(") : isWide ? ("));
    // Meta phone khong con "{group.label}" lap sau SKU.
    expect(phoneList).not.toContain("{group.label}\n");
    expect(phoneList).not.toMatch(/\{p\.sku \? `\$\{p\.sku\} · ` : ""\}\s*\{group\.label\}/);
    expect(inv).toContain("stockBar50");
    expect(inv).toContain("stockFill50");
    expect(phoneList).toContain("Sắp hết");
    // Meta gon 1 dong: SKU - Von - Loi (khong "Loi du kien:" dai o phone).
    expect(phoneList).toContain("Lời ");
    expect(phoneList).not.toContain("Lời dự kiến:");
  });

  it("header nhom co tong that + pill Nhap them nho dong Von/Loi, search44 chip>=36", () => {
    expect(inv).toContain("món · Tồn");
    expect(styleNum(inv50, "searchBox50", "height")).toBe(44);
    expect(styleNum(inv50, "chip50", "minHeight")).toBeGreaterThanOrEqual(36);
    expect(styleNum(inv50, "restockBtn50", "minHeight")).toBeLessThanOrEqual(28);
    expect(inv).toContain("testID={`restock-${p.id}`}");
    expect(inv).toContain("+ Nhập thêm");
    expect(inv).toContain('testID="inventory-import-bottom"');
  });

  it("cuong luc an khoi Kho, dich vu/SIM khong quan ton", () => {
    expect(inv).toContain('p.kind !== "cuong_luc"');
    expect(inv).toContain("Không quản tồn");
  });
});

// Vong 2 (checker NO-GO V1-V3): gia the khong cat moi co, SKU tron,
// pill thu du ghi ro pham vi theo chip.
describe("vong2 V1-V3 gia/SKU tron + pill pham vi", () => {
  it("V1 gia the: flexShrink 0 + font tu co theo do dai gia/be ngang the, stepper thu gon 25", () => {
    expect(sales).toMatch(/mobileProductPrice50: \{[^}]*flexShrink: 0/);
    expect(sales).toContain("priceFontSize");
    expect(sales).toMatch(/fontSize: priceFontSize/);
    expect(styleNum(sales50, "mobileStepBtn50", "width")).toBe(25);
    expect(styleNum(sales50, "mobileStepBtn50", "height")).toBe(25);
  });

  it("V2 Ban nhanh meta 1 dong tron (vong2 8 mon): SKU/meta/Goc font tu co khong cat", () => {
    expect(sales).toContain("mobileMetaLine50");
    expect(sales).toContain("metaLineFontSize");
    expect(sales).toMatch(/mobileMetaLine50: \{[^}]*minHeight: 12/);
    // Mon chua gia van hien ton tren chip (N1), khong an ton sau chip canh bao.
    expect(sales).toContain("hasStockChip");
    expect(sales).toContain("Chưa có giá · Sửa giá");
  });

  it("V3 pill thu du ghi ro nhom theo chip, chip Dien thoai ghi duoc no", () => {
    expect(sales).toContain("Phụ kiện · Dịch vụ thu đủ 100%");
    expect(sales).toContain("Phụ kiện thu đủ 100%");
    expect(sales).toContain("Dịch vụ thu đủ 100%");
    expect(sales).toContain("Linh kiện thu đủ 100%");
    expect(sales).toContain("Điện thoại được nợ");
    // Khong con pill tran khong pham vi dung mot minh.
    expect(sales).not.toMatch(/mobileThuDuPillText50\}>Thu đủ 100%</);
  });

  it("V2 Kho: ten tu co font/2 dong khi dai, meta SKU-model-IMEI dong rieng font tu co", () => {
    expect(inv).toContain("nameFontSize");
    expect(inv).toContain("nameLines");
    expect(inv).toContain("metaFontSize");
    expect(inv).toMatch(/numberOfLines=\{nameLines\}/);
    // Hang van gon: padding doc nho de ten 2 dong khong vuot ~76px buoc hang.
    expect(styleNum(inv50, "card50", "paddingVertical")).toBeLessThanOrEqual(5);
  });
});

// Vong 3 (checker vong2 NO-GO V2 con sot): ten the Ban nhanh
// "Kinh cuong luc KingKong iPhone 14/15" o 360 can 3 dong, the chi chua
// 2 -> cat doc (scrollHeight 40 > clientHeight 26). Ten the tu co font
// theo xuong dong tung tu/be ngang the nhu gia/SKU, giu the <=118px.
describe("vong3 ten the tu co font khong cat doc", () => {
  it("Ban nhanh: nameFontSize uoc luong xuong dong theo tu, giam dan khi >2 dong, ap vao ten the", () => {
    expect(sales).toContain("nameFontSize");
    expect(sales).toContain("nameLinesAt");
    expect(sales).toMatch(/mobileProductName50, \{ fontSize: nameFontSize \}/);
    // Uoc luong theo tung tu tren be ngang trong the, he so than trong.
    expect(sales).toMatch(/product\.name\.split\(/);
    expect(sales).toContain("font * 0.56");
    expect(sales).toMatch(/while \(nameFontSize > 9 && nameLinesAt\(nameFontSize\) > 2\)/);
    // Giu nguyen khung ten 2 dong + the gon: minHeight 26, lineHeight 13.
    expect(styleNum(sales50, "mobileProductName50", "minHeight")).toBe(26);
    expect(styleNum(sales50, "mobileProductName50", "lineHeight")).toBe(13);
    expect(sales).toMatch(/mobileProductName50[^>]*numberOfLines=\{2\}/);
  });

  it("Kho: ten 2 dong cung tu co font khi uoc luong >2 dong (ten rat dai o 360)", () => {
    expect(inv).toContain("nameLinesAt");
    expect(inv).toContain("font * 0.56");
    expect(inv).toMatch(/while \(nameFontSize > 9 && nameLinesAt\(nameFontSize\) > 2\)/);
    expect(inv).toMatch(/numberOfLines=\{nameLines\}/);
  });
});
