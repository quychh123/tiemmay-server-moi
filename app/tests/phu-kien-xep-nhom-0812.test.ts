import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { accessoryGroupOf, compareAccessories, type Product } from "../shared/money-engine";

// Việc 2 (08/12): phụ kiện xếp dây theo dây, bộ theo bộ — luật theo TÊN,
// không thêm trường nhóm, không đổi dữ liệu, không đổi 3 nhóm kho lớn.
// Thứ tự nhóm: 1 Dây/Cáp -> 2 Bộ sạc -> 3 Tai nghe -> 4 Sạc dự phòng -> 5 Khác;
// trong nhóm sort theo tên (localeCompare vi, numeric) rồi SKU.
// 5 món chưa rõ (HB-T35, HB-T34, Hoco X102, BJ56, KX-02) xếp Khác theo
// suy luận tốt nhất từ tên (không rõ là dây/bộ/tai nghe/sạc dự phòng).
// Probe FAIL trên code cũ (chưa có helper/sort), PASS trên code mới.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const salesSrc = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
const invSrc = readFileSync(join(root, "app/inventory.tsx"), "utf8");

function prod(name: string, sku = "SKU"): Product {
  return {
    id: `test_${sku}`, sku, name, kind: "phu_kien", model: "", brand: "",
    color: "", imei: "", cost: 0, price: 1000, qty: 1, status: "trong_kho",
    rev: 1, createdAt: 0,
  };
}

// 14 món phụ kiện thật (sao lưu 07/12) + nhóm kỳ vọng để anh soát.
const REAL_14: Array<[string, string]> = [
  ["Dây Du 35", "Dây/Cáp"],
  ["Dây X89", "Dây/Cáp"],
  ["Dây micro X89", "Dây/Cáp"],
  ["Dây SX-27", "Dây/Cáp"],
  ["USB-C lightning", "Dây/Cáp"],
  ["USB-C", "Dây/Cáp"],
  ["USB lightning", "Dây/Cáp"],
  ["Bộ sạc CS82A", "Bộ sạc"],
  ["Tai nghe Bluetooth maxittech", "Tai nghe"],
  ["HB-T35", "Khác"],
  ["HB-T34", "Khác"],
  ["Hoco X102", "Khác"],
  ["BJ56", "Khác"],
  ["KX-02", "Khác"],
];

describe("V2 helper accessoryGroupOf", () => {
  it("V2-0: 14 mon that xep dung nhom", () => {
    for (const [name, group] of REAL_14) {
      expect(accessoryGroupOf(prod(name)), `${name} phai la ${group}`).toBe(group);
    }
  });

  it("V2-1: khong phan biet hoa/thuong, bo dau; sac du phong; bo sac dang cu/adapter", () => {
    expect(accessoryGroupOf(prod("DÂY SẠC NHANH"))).toBe("Dây/Cáp");
    expect(accessoryGroupOf(prod("Củ sạc nhanh Apple 20W PD"))).toBe("Bộ sạc");
    expect(accessoryGroupOf(prod("Sạc dự phòng 10000mAh"))).toBe("Sạc dự phòng");
    expect(accessoryGroupOf(prod("Pin dự phòng Baseus"))).toBe("Sạc dự phòng");
    expect(accessoryGroupOf(prod("Power Bank Anker"))).toBe("Sạc dự phòng");
    expect(accessoryGroupOf(prod("Adapter sạc 20W"))).toBe("Bộ sạc");
    expect(accessoryGroupOf(prod("Cáp Type-C 1m"))).toBe("Dây/Cáp");
    expect(accessoryGroupOf(prod("Ốp lưng iPhone"))).toBe("Khác");
  });

  it("V2-2: sort chung — nhom 1->5, trong nhom theo ten roi SKU", () => {
    const shuffled = [
      prod("Tai nghe Bluetooth maxittech", "PK-TN-BT"),
      prod("HB-T35", "PK-T35"),
      prod("Bộ sạc CS82A", "PK-CS82A"),
      prod("USB-C", "PK-USBC"),
      prod("Dây X89", "PK-X89"),
      prod("KX-02", "PK-KX02"),
      prod("Dây Du 35", "PK-DU35"),
    ];
    const sorted = [...shuffled].sort(compareAccessories);
    const names = sorted.map((p) => p.name);
    expect(names).toEqual([
      "Dây Du 35", "Dây X89", "USB-C",
      "Bộ sạc CS82A",
      "Tai nghe Bluetooth maxittech",
      "HB-T35", "KX-02",
    ]);
  });
});

describe("V2 khoa tinh: sort dung chung 2 man", () => {
  it("V2-3: Ban nhanh mo rong comparator — giu sort cuong luc theo model, them nhanh phu kien", () => {
    expect(salesSrc).toContain("compareAccessories");
    expect(salesSrc).toContain('a.kind === "phu_kien" && b.kind === "phu_kien"');
    expect(salesSrc).toContain('a.kind === "cuong_luc" && b.kind === "cuong_luc"');
  });

  it("V2-4: Kho sort phu kien bang cung helper (kindFilter all hoac phu_kien)", () => {
    expect(invSrc).toContain("compareAccessories");
    expect(invSrc).toMatch(/kindFilter === "phu_kien"/);
  });
});
