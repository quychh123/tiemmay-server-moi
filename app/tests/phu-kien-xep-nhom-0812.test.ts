import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { accessoryGroupOf, compareAccessories, sortAccessoriesInPlace, type Product } from "../shared/money-engine";

// Việc 2 (08/12): phụ kiện xếp dây theo dây, bộ theo bộ — luật theo TÊN,
// không thêm trường nhóm, không đổi dữ liệu, không đổi 3 nhóm kho lớn.
// Thứ tự nhóm: 1 Dây/Cáp -> 2 Bộ sạc -> 3 Tai nghe -> 4 Sạc dự phòng -> 5 Khác;
// trong nhóm sort theo tên (localeCompare vi, numeric) rồi SKU.
// 5 món chưa rõ (HB-T35, HB-T34, Hoco X102, BJ56, KX-02) xếp Khác theo
// suy luận tốt nhất từ tên (không rõ là dây/bộ/tai nghe/sạc dự phòng).
// Probe FAIL trên code cũ (chưa có helper/sort), PASS trên code mới.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const salesSrc = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
const invSrc = readFileSync(join(root, "app/(tabs)/inventory.tsx"), "utf8");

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

  it("V2-1: khong phan biet hoa/thuong, bo dau; sac du phong; cu sac/adapter tach khoi bo sac (17/12)", () => {
    expect(accessoryGroupOf(prod("DÂY SẠC NHANH"))).toBe("Dây/Cáp");
    expect(accessoryGroupOf(prod("Củ sạc nhanh Apple 20W PD"))).toBe("Củ sạc");
    expect(accessoryGroupOf(prod("Sạc dự phòng 10000mAh"))).toBe("Sạc dự phòng");
    expect(accessoryGroupOf(prod("Pin dự phòng Baseus"))).toBe("Sạc dự phòng");
    expect(accessoryGroupOf(prod("Power Bank Anker"))).toBe("Sạc dự phòng");
    expect(accessoryGroupOf(prod("Adapter sạc 20W"))).toBe("Củ sạc");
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
  it("V2-3: Ban nhanh sort cuong luc theo model + phu kien bang helper giu vi tri", () => {
    expect(salesSrc).toContain("sortAccessoriesInPlace");
    expect(salesSrc).toContain('a.kind === "cuong_luc" && b.kind === "cuong_luc"');
    // Comparator cap-doi cu (tra 0 cho cap khac loai) da bo: khong con
    // nhanh phu kien trong .sort() — sort phu kien qua helper giu vi tri.
    expect(salesSrc).not.toContain('a.kind === "phu_kien" && b.kind === "phu_kien"');
  });

  it("V2-4: Kho sort phu kien bang cung helper (kindFilter all hoac phu_kien)", () => {
    expect(invSrc).toContain("sortAccessoriesInPlace");
    expect(invSrc).toMatch(/kindFilter === "phu_kien"/);
    expect(invSrc).not.toContain('a.kind === "phu_kien" && b.kind === "phu_kien"');
  });
});

describe("V2-5 (09/12, sua OTA 2228 khong doi thu tu): sort giu vi tri xac dinh", () => {
  function prodKind(name: string, kind: string, sku = "SKU"): Product {
    return {
      id: `test_${sku}`, sku, name, kind: kind as Product["kind"], model: "", brand: "",
      color: "", imei: "", cost: 0, price: 1000, qty: 1, status: "trong_kho",
      rev: 1, createdAt: 0,
    };
  }
  // Comparator CU (08/12) tai hien trong test lam doi chung am: tra 0 cho
  // cap khac loai nen khong phai thu tu toan phan.
  function oldSort(list: Product[]): Product[] {
    return [...list].sort((a, b) => {
      if (a.kind === "phu_kien" && b.kind === "phu_kien") return compareAccessories(a, b);
      return 0;
    });
  }

  it("V2-5a: danh sach xen ke (pin + phu kien) — code cu KHONG doi thu tu, code moi xep dung nhom", () => {
    const input = [
      prodKind("Pin 11", "pin", "PIN11"),
      prodKind("HB-T35", "phu_kien", "PK-T35"),
      prodKind("Pin 12", "pin", "PIN12"),
      prodKind("Dây X89", "phu_kien", "PK-X89"),
      prodKind("Bộ sạc CS82A", "phu_kien", "PK-CS82A"),
      prodKind("Pin 13", "pin", "PIN13"),
      prodKind("Tai nghe BT", "phu_kien", "PK-TN"),
    ];
    // Doi chung am: code cu giu nguyen thu tu (HB-T35 van truoc Day) — dung
    // trieu chung anh bao "sap xep khong doi" tren du lieu xen ke.
    expect(oldSort(input).map((p) => p.name)).toEqual(input.map((p) => p.name));
    // Code moi: phu kien xep Day -> Bo -> Tai nghe -> Khac, pin giu dung vi tri.
    const sorted = sortAccessoriesInPlace([...input]);
    expect(sorted.map((p) => p.name)).toEqual([
      "Pin 11", "Dây X89", "Pin 12", "Bộ sạc CS82A", "Tai nghe BT", "Pin 13", "HB-T35",
    ]);
  });

  it("V2-5b: du lieu that 07/12 + 08/12 (35 mon, phu kien lien tuc o dau) — code moi cho dung thu tu checker da do", () => {
    const backup = JSON.parse(
      readFileSync(join(root, "..", "..", "..", "lam-1-den-6-0812", "sao-luu-moi-2026-12-07.json"), "utf8"),
    ) as { data: { products: Product[] } };
    const list = backup.data.products.filter((p) => p.kind !== "cuong_luc");
    const sorted = sortAccessoriesInPlace([...list]);
    // Khac loai giu dung vi tri tuyet doi; phu kien xep nhom 1->5.
    expect(sorted.filter((p) => p.kind !== "phu_kien").map((p) => p.name)).toEqual(
      list.filter((p) => p.kind !== "phu_kien").map((p) => p.name),
    );
    expect(sorted.filter((p) => p.kind === "phu_kien").map((p) => p.name)).toEqual([
      "Dây Du 35", "Dây micro X89", "Dây SX-27", "Dây X89", "USB lightning", "USB-C", "USB-C lightning",
      "Bộ sạc CS82A",
      "Tai nghe Bluetooth maxittech",
      "BJ56", "HB-T34", "HB-T35", "Hoco X102", "KX-02",
    ]);
    // Tren du lieu nay code cu tinh co cho cung ket qua (khong doi hanh vi
    // tren du lieu cu) — sua chi lam ket qua xac dinh tren moi du lieu.
    expect(oldSort(list).map((p) => p.name)).toEqual(sorted.map((p) => p.name));
  });
});
