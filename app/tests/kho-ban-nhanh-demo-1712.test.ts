import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  accessoryGroupOf,
  compareAccessories,
  type Product,
} from "../shared/money-engine";
import { buildMobileSalesCatalog, MOBILE_SALES_GROUPS } from "../components/sales-mobile-catalog";

// Kho hang + Ban nhanh Android theo demo toi Gemini 17/12:
// panel gap14 padding16, header20/700 sub12, search44 bo14 soft .05,
// chip 8x14 bo999 12/600 active trang chu toi, card .72 bo18 padding16,
// hang prod gap12 padding doc12 divider, icon42 bo13 sky.12/.25,
// ten13/600 ellipsis, sub11 muted, gia13/700, stepper30 bo10 gap8 so min16,
// cartbar trang .97 bo16 padding12x16, nut Nhap hang 48 bo14 trang chu toi.
// Nhom: Phu kien -> Dich vu (cuong luc/SIM/dich vu) -> Linh kien -> Dien thoai;
// trong Phu kien: Day sac -> Bo sac -> Cu sac -> Tai nghe -> Sac du phong
// -> SIM -> Khac theo ten that.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sales = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
const inv = readFileSync(join(root, "app/(tabs)/inventory.tsx"), "utf8");
const shared = readFileSync(join(root, "shared/money-engine.ts"), "utf8");
const server = readFileSync(join(root, "server/money-engine.ts"), "utf8");
const css = readFileSync(join(root, "global.css"), "utf8");

function prod(name: string, kind: Product["kind"] = "phu_kien", sku = "SKU"): Product {
  return {
    id: `test_${sku}`, sku, name, kind, model: "", brand: "",
    color: "", imei: "", cost: 1000, price: 2000, qty: 3, status: "trong_kho",
    rev: 1, createdAt: 0,
  };
}

describe("thu tu nhom phu kien theo ten that", () => {
  it("Day -> Bo -> Cu -> Tai nghe -> Sac du phong -> SIM -> Khac", () => {
    expect(accessoryGroupOf(prod("Dây sạc USB-C 1m"))).toBe("Dây/Cáp");
    expect(accessoryGroupOf(prod("Bộ sạc 20W"))).toBe("Bộ sạc");
    expect(accessoryGroupOf(prod("Củ sạc nhanh Apple 20W PD"))).toBe("Củ sạc");
    expect(accessoryGroupOf(prod("Adapter sạc 20W"))).toBe("Củ sạc");
    expect(accessoryGroupOf(prod("Tai nghe Bluetooth"))).toBe("Tai nghe");
    expect(accessoryGroupOf(prod("Sạc dự phòng 10000mAh"))).toBe("Sạc dự phòng");
    expect(accessoryGroupOf(prod("SIM 4G Viettel"))).toBe("SIM");
    expect(accessoryGroupOf(prod("Ốp lưng iPhone"))).toBe("Khác");
    const shuffled = [
      prod("Ốp lưng", "phu_kien", "A8"),
      prod("SIM 4G", "phu_kien", "A7"),
      prod("Sạc dự phòng", "phu_kien", "A6"),
      prod("Tai nghe BT", "phu_kien", "A5"),
      prod("Củ sạc 20W", "phu_kien", "A4"),
      prod("Bộ sạc CS82A", "phu_kien", "A3"),
      prod("Dây X89", "phu_kien", "A2"),
    ];
    expect([...shuffled].sort(compareAccessories).map((p) => p.sku)).toEqual([
      "A2", "A3", "A4", "A5", "A6", "A7", "A8",
    ]);
  });

  it("shared va server money-engine dong bo cung helper", () => {
    expect(server).toBe(shared);
  });

  it("Ban nhanh: nhom Phu kien -> Cuong luc/SIM/Dich vu -> Linh kien -> Dien thoai, pin khong ban le", () => {
    expect(MOBILE_SALES_GROUPS.map((g) => g.key)).toEqual([
      "phu_kien", "cuong_luc", "sim", "dich_vu", "linh_kien", "may",
    ]);
    expect(MOBILE_SALES_GROUPS.map((g) => g.label)).toEqual([
      "Phụ kiện", "Cường lực", "SIM", "Dịch vụ", "Linh kiện", "Điện thoại",
    ]);
    const cat = buildMobileSalesCatalog(
      [
        prod("iPhone 11", "may_iphone", "M1"),
        prod("Pin iPhone 13", "pin", "PIN1"),
        prod("Linh kiện màn", "linh_kien", "LK1"),
        prod("Dịch vụ vệ sinh", "dich_vu", "DV1"),
        prod("SIM 4G", "sim", "SIM1"),
        prod("Cường lực 13", "cuong_luc", "CL1"),
        prod("Củ sạc 20W", "phu_kien", "PK2"),
        prod("Dây X89", "phu_kien", "PK1"),
      ],
      { tab: "all", pill: "all", query: "" },
      (k) => k,
    );
    expect(cat.groups.map((g) => g.key)).toEqual([
      "phu_kien", "cuong_luc", "sim", "dich_vu", "linh_kien", "may",
    ]);
    expect(cat.visible.map((p) => p.sku)).not.toContain("PIN1");
    expect(cat.groups[0].products.map((p) => p.sku)).toEqual(["PK1", "PK2"]);
  });

  it("Kho: nhom Phu kien -> Dich vu -> Linh kien -> Dien thoai, cuong luc an", () => {
    const at = inv.indexOf("const INVENTORY_GROUPS");
    const seg = inv.slice(at, at + 400);
    const order = ["phu_kien", "dich_vu", "linh_kien", "may"].map((k) => seg.indexOf(`key: "${k}"`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(inv).toContain('p.kind !== "cuong_luc"');
  });
});

describe("bo cuc demo Ban nhanh (phone)", () => {
  it("header20/700 sub12, search44 bo14 soft, chip 8x14 active trang", () => {
    expect(sales).toMatch(/mobileH1_50: \{[^}]*fontSize: 20[^}]*fontWeight: "700"/);
    expect(sales).toMatch(/mobileEyebrow50: \{[^}]*color: "#94a3b8"[^}]*fontSize: 12/);
    expect(sales).not.toContain("Chạm + để thêm vào giỏ");
    expect(sales).toMatch(/mobileSearchBox50: \{[^}]*height: 44[^}]*borderRadius: 14[^}]*backgroundColor: "rgba\(255,255,255,0\.05\)"/);
    expect(sales).toContain('placeholder={demo50 ? "Tìm tên món, SKU…"');
    expect(sales).toMatch(/mobilePill50: \{[^}]*backgroundColor: "rgba\(255,255,255,0\.05\)"[^}]*paddingHorizontal: 14[^}]*paddingVertical: 8/);
    expect(sales).toMatch(/mobilePillActive50: \{ backgroundColor: "#f8fafc", borderColor: "#f8fafc" \}/);
    expect(sales).toMatch(/mobilePillText50: \{[^}]*fontSize: 12[^}]*fontWeight: "600"/);
    expect(sales).toMatch(/mobileHeader50: \{[^}]*paddingHorizontal: 16[^}]*gap: 14/);
    expect(sales).toMatch(/mobileCatalogContent50: \{[^}]*paddingHorizontal: 16[^}]*gap: 14/);
  });

  it("mot card nhom bo18 padding16, hang prod divider, icon42 bo13 sky, ten13/600 1 dong, sub11, gia13/700", () => {
    expect(sales).toMatch(/mobileGroupCard50: \{[^}]*backgroundColor: "rgba\(18,25,41,0\.72\)"[^}]*borderRadius: 18[^}]*padding: 16/);
    expect(sales).toMatch(/mobileGroupTitle50: \{[^}]*fontSize: 14[^}]*fontWeight: "600"/);
    expect(sales).toMatch(/mobileProductRow50: \{[^}]*gap: 12[^}]*paddingHorizontal: 0[^}]*paddingVertical: 12[^}]*backgroundColor: "transparent"/);
    expect(sales).not.toMatch(/mobileProductRow50: \{[^}]*borderRadius: 21/);
    expect(sales).toMatch(/mobileThumb50: \{[^}]*width: 42[^}]*height: 42[^}]*borderRadius: 13[^}]*backgroundColor: "rgba\(56,189,248,0\.12\)"[^}]*borderColor: "rgba\(56,189,248,0\.25\)"/);
    expect(sales).toMatch(/mobileProductName50: \{[^}]*fontSize: 13[^}]*fontWeight: "600"/);
    expect(sales).toContain("numberOfLines={demo50 ? 1 : 2}");
    expect(sales).toMatch(/mobileMeta50: \{[^}]*fontSize: 11/);
    expect(sales).toMatch(/mobileProductPrice50: \{[^}]*fontSize: 13[^}]*fontWeight: "700"/);
    expect(sales).not.toContain("DEMO50_THUMB");
  });

  it("stepper30 bo10 gap8 so min16, cartbar trang .97 bo16 padding12x16 cach nav", () => {
    expect(sales).toMatch(/mobileStepBtn50: \{ width: 30, height: 30, borderRadius: 10/);
    expect(sales).toMatch(/mobileStepper50: \{ gap: 8 \}/);
    expect(sales).toMatch(/mobileStepQty50: \{ minWidth: 16[^}]*fontSize: 13[^}]*fontWeight: "700"/);
    expect(sales).toMatch(/mobileCartBar50: \{[^}]*left: 14[^}]*right: 14[^}]*backgroundColor: "rgba\(248,250,252,0\.97\)"[^}]*borderRadius: 16[^}]*paddingLeft: 16[^}]*paddingRight: 16[^}]*paddingTop: 12[^}]*paddingBottom: 12/);
    expect(sales).toContain("cartBarBottomOffset(bottomInset)");
    expect(sales).toContain("floatingNavTopOffset(bottomInset)");
  });

  it("giu luat: showCost gate Goc, gia0 sua gia, het ton bao tieng Viet, thu du phu kien", () => {
    expect(sales).toContain("showCost && product.price > 0");
    expect(sales).toContain('"Chưa có giá"');
    expect(sales).toContain("Đã đạt giới hạn tồn kho");
    expect(sales).toContain("minimumCheckoutPaidAmount");
    expect(sales).toContain("Phụ kiện/dịch vụ phải thanh toán đủ");
  });
});

describe("bo cuc demo Kho hang (phone)", () => {
  it("header20/700 sub12 khong eyebrow, search44 bo14 soft, chip 8x14", () => {
    expect(inv).toMatch(/h1_50: \{[^}]*fontSize: 20[^}]*fontWeight: "700"/);
    expect(inv).not.toContain("eyebrow50");
    expect(inv).toContain("Phụ kiện → Dịch vụ → Linh kiện → Điện thoại");
    expect(inv).toMatch(/searchBox50: \{[^}]*height: 44[^}]*borderRadius: 14/);
    expect(inv).toContain('placeholder={phoneUi ? "Tìm SKU, IMEI, tên món…"');
    expect(inv).toMatch(/chip50: \{[^}]*paddingHorizontal: 14[^}]*paddingVertical: 8/);
    expect(inv).toMatch(/container50: \{[^}]*paddingHorizontal: 16[^}]*gap: 14/);
  });

  it("card nhom bo18 padding16, hang prod divider icon42, ten13/600, sub11, gia13/700, von-loi ADMIN", () => {
    expect(inv).toMatch(/group50: \{[^}]*backgroundColor: "rgba\(18,25,41,0\.72\)"[^}]*borderRadius: 18[^}]*padding: 16/);
    expect(inv).toMatch(/groupTitleText50: \{[^}]*fontSize: 14[^}]*fontWeight: "600"/);
    expect(inv).toMatch(/card50: \{[^}]*gap: 12[^}]*paddingVertical: 12[^}]*paddingHorizontal: 0[^}]*backgroundColor: "transparent"/);
    expect(inv).not.toMatch(/card50: \{[^}]*borderRadius: 21/);
    expect(inv).toMatch(/thumb50: \{[^}]*width: 42[^}]*height: 42[^}]*borderRadius: 13[^}]*backgroundColor: "rgba\(56,189,248,0\.12\)"[^}]*borderColor: "rgba\(56,189,248,0\.25\)"/);
    expect(inv).toMatch(/prodName50: \{[^}]*fontSize: 13[^}]*fontWeight: "600"/);
    expect(inv).toMatch(/prodMeta50: \{[^}]*fontSize: 11/);
    expect(inv).toMatch(/priceText50: \{[^}]*fontSize: 13[^}]*fontWeight: "700"/);
    expect(inv).toContain("AdminOnlyGate");
    expect(inv).toContain("Vốn:");
    expect(inv).toContain("Lời dự kiến:");
    expect(inv).not.toContain("DEMO50_THUMB");
  });

  it("nut + Nhap hang 48 bo14 trang chu toi o cuoi danh sach, Nhap them tung mon giu testID", () => {
    expect(inv).toMatch(/importBtn50: \{[^}]*minHeight: 48[^}]*borderRadius: 14[^}]*backgroundColor: "#f8fafc"/);
    expect(inv).toContain('testID="inventory-import-bottom"');
    expect(inv).toContain("+ Nhập hàng");
    expect(inv).toContain("testID={`restock-${p.id}`}");
    expect(inv).toContain("+ Nhập thêm");
    expect(inv).toContain("contentBottomPadding(bottomInset)");
    expect(inv).toContain('testID="inventory-search"');
    expect(css).toContain('input[data-testid="mobile-sales-search"]');
    expect(css).toContain('input[data-testid="inventory-search"]');
  });
});
