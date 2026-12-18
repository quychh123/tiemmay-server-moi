import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as engine from "../shared/money-engine";
import {
  computeDebtSummary,
  isProductSellable,
  summarizeOrderPayment,
  type CashEntry,
  type Order,
  type Product,
} from "../shared/money-engine";

// Đợt an-may-da-ban-1812 (anh báo 18/12): máy đã bán, khách còn nợ mà
// Kho hàng vẫn hiện máy đó. Luật: máy đã bán / tồn 0 ẩn khỏi Kho hàng
// VÀ Bán nhanh (Android + Windows, ADMIN + SALES) kể cả còn nợ; nợ giữ
// nguyên ở Đơn/Khách/Dashboard/Sổ quỹ/Việc cần làm. Phụ kiện/linh kiện/
// pin tồn 0 vẫn hiện ở Kho để nhập thêm (luật cũ), ẩn ở Bán nhanh;
// cường lực ẩn Kho + SIM/dịch vụ không quản tồn (luật cũ); pin không
// bán lẻ (luật cũ).

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const inv = readFileSync(join(root, "app/(tabs)/inventory.tsx"), "utf8");
const sales = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
const search = readFileSync(join(root, "components/global-search-tasks.tsx"), "utf8");
const winTabs = readFileSync(join(root, "components/windows-main-tabs.tsx"), "utf8");
const shared = readFileSync(join(root, "shared/money-engine.ts"), "utf8");
const server = readFileSync(join(root, "server/money-engine.ts"), "utf8");

// Helper mới dùng chung 1 implementation; code cũ chưa có -> undefined
// -> các assert dưới FAIL trên code cũ (regression trước sửa).
const isInventoryVisible = (
  engine as unknown as { isInventoryVisible?: (p: Product) => boolean }
).isInventoryVisible;

function prod(partial: Partial<Product>): Product {
  return {
    id: "p1",
    sku: "MAY-TEST",
    name: "iPhone 13 128GB",
    kind: "may_iphone",
    model: "iPhone 13",
    brand: "Apple",
    color: "",
    imei: "356789000000001",
    cost: 5_580_000,
    price: 5_700_000,
    qty: 1,
    status: "trong_kho",
    rev: 1,
    createdAt: 1,
    ...partial,
  };
}

describe("an-may-da-ban-1812: may da ban / ton 0 an khoi Kho + Ban nhanh", () => {
  it("helper dung chung ton tai, shared == server", () => {
    expect(typeof isInventoryVisible).toBe("function");
    expect(server).toBe(shared);
  });

  it("may da ban (qty 0) an Kho + Ban nhanh ke ca con no", () => {
    const sold = prod({ status: "da_ban", qty: 0 });
    expect(isInventoryVisible?.(sold)).toBe(false);
    expect(isProductSellable(sold)).toBe(false);
  });

  it("du lieu cu lech: may da_ban con qty 1 / het_hang / trong_kho qty 0 deu an", () => {
    for (const p of [
      prod({ status: "da_ban", qty: 1 }),
      prod({ status: "het_hang", qty: 0 }),
      prod({ kind: "may_android", status: "trong_kho", qty: 0 }),
    ]) {
      expect(isInventoryVisible?.(p)).toBe(false);
      expect(isProductSellable(p)).toBe(false);
    }
  });

  it("may trong kho qty 1 hien Kho + Ban nhanh (hoi ton sau huy/tra hang)", () => {
    const back = prod({ status: "trong_kho", qty: 1 });
    expect(isInventoryVisible?.(back)).toBe(true);
    expect(isProductSellable(back)).toBe(true);
  });

  it("phu kien/linh kien/pin ton 0: hien Kho de nhap them, an Ban nhanh; pin khong ban le", () => {
    for (const kind of ["phu_kien", "linh_kien", "pin"] as const) {
      const p = prod({ kind, status: "het_hang", qty: 0, price: 200_000, imei: "" });
      expect(isInventoryVisible?.(p)).toBe(true);
      expect(isProductSellable(p)).toBe(false);
    }
    const pin = prod({ kind: "pin", status: "trong_kho", qty: 5, price: 550_000, imei: "" });
    expect(isInventoryVisible?.(pin)).toBe(true);
    expect(isProductSellable(pin)).toBe(false);
  });

  it("cuong luc an Kho, SIM/dich vu khong quan ton van hien Kho + Ban nhanh", () => {
    const cl = prod({ kind: "cuong_luc", status: "trong_kho", qty: 0, price: 100_000, imei: "" });
    expect(isInventoryVisible?.(cl)).toBe(false);
    expect(isProductSellable(cl)).toBe(true);
    for (const kind of ["sim", "dich_vu"] as const) {
      const p = prod({ kind, status: "trong_kho", qty: 0, price: 100_000, imei: "" });
      expect(isInventoryVisible?.(p)).toBe(true);
      expect(isProductSellable(p)).toBe(true);
    }
  });

  // Vong 2 (checker NO-GO Vua-1): da_ban chi an dien thoai. Mon khac
  // da_ban ton 0 (du lieu cu/import) van hien Kho de Nhap them nhu
  // het_hang; Ban nhanh giu luat cu.
  it("vong2: phu kien/pin/linh kien da_ban ton 0 hien Kho de Nhap them, an Ban nhanh", () => {
    for (const kind of ["phu_kien", "pin", "linh_kien"] as const) {
      const p = prod({ kind, status: "da_ban", qty: 0, price: 200_000, imei: "" });
      expect(isInventoryVisible?.(p)).toBe(true);
      expect(isProductSellable(p)).toBe(false);
    }
    // Duong Nhap them con trong man Kho cho mon hien o Kho.
    expect(inv).toContain("Nhập thêm");
  });

  it("vong2: SIM/dich vu da_ban ton 0 hien Kho va van ban Ban nhanh", () => {
    for (const kind of ["sim", "dich_vu"] as const) {
      const p = prod({ kind, status: "da_ban", qty: 0, price: 100_000, imei: "" });
      expect(isInventoryVisible?.(p)).toBe(true);
      expect(isProductSellable(p)).toBe(true);
    }
  });

  it("vong2: dien thoai het_hang qty 1 hien Kho, Ban nhanh giu luat cu (an)", () => {
    const p = prod({ status: "het_hang", qty: 1 });
    expect(isInventoryVisible?.(p)).toBe(true);
    expect(isProductSellable(p)).toBe(false);
    const android = prod({ kind: "may_android", status: "het_hang", qty: 1 });
    expect(isInventoryVisible?.(android)).toBe(true);
  });

  it("vong2: dien thoai da_ban qty 1 / ton 0 van an Kho + Ban nhanh", () => {
    for (const p of [
      prod({ status: "da_ban", qty: 1 }),
      prod({ status: "da_ban", qty: 0 }),
      prod({ status: "trong_kho", qty: 0 }),
      prod({ status: "het_hang", qty: 0 }),
    ]) {
      expect(isInventoryVisible?.(p)).toBe(false);
      expect(isProductSellable(p)).toBe(false);
    }
  });

  it("no may ban tra mot phan giu nguyen: tong 5.700k thu 4.000k con no 1.700k", () => {
    const order: Order = {
      id: "ord_no_may",
      ref: "DH-NO-MAY",
      date: "2026-12-18",
      createdAt: 1,
      customerName: "Khach No May",
      customerPhone: "0900000001",
      items: [
        {
          productId: "p1",
          sku: "MAY-TEST",
          name: "iPhone 13 128GB",
          kind: "may_iphone",
          price: 5_700_000,
          cost: 5_580_000,
          qty: 1,
          imei: "356789000000001",
          color: "",
        },
      ],
      total: 5_700_000,
      method: "tien_mat",
      note: "",
      warrantyMonths: 0,
      touchWarranty: false,
      status: "partial",
      paymentEvents: [
        { paymentId: "pay1", orderId: "ord_no_may", amount: 4_000_000, paymentMethod: "tien_mat", timestamp: 1 },
      ],
      rev: 1,
    };
    const cash: CashEntry[] = [];
    expect(computeDebtSummary([order], [], cash).totalDebt).toBe(1_700_000);
    const summary = summarizeOrderPayment(order, cash);
    expect(summary.totalDue).toBe(5_700_000);
    expect(summary.paidTotal).toBe(4_000_000);
    expect(summary.balanceDue).toBe(1_700_000);
  });

  it("Kho + tim kiem toan cuc + badge Kho Windows dung chung helper, Ban nhanh dung isProductSellable", () => {
    expect(inv).toContain("isInventoryVisible");
    expect(search).toContain("isInventoryVisible");
    expect(winTabs).toContain("isInventoryVisible");
    expect(sales).toContain("isProductSellable(p)");
  });
});
