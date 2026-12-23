// Ap prompt Manus 3 tab (23/12/2026, anh chot doi ca luat khac live):
// Ban nhanh chi phu kien/cuong luc/SIM/dich vu thu du; dien thoai ban tu
// Kho IMEI + phieu tra may checkout rieng; phuong thuc Ban nhanh sang san
// Tien mat; ghi no bat ten/SDT; lam tron chi hien thi So quy/tong quan.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildMobileSalesCatalog,
  MOBILE_SALES_PILLS,
  MOBILE_SALES_TABS,
} from "@/components/sales-mobile-catalog";
import {
  debtIdentityError,
  formatVnd,
  formatVndRoundedDisplay,
  type Product,
} from "@/shared/money-engine";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const SALES = read("app/(tabs)/sales.tsx");
const TX = read("app/(tabs)/transactions.tsx");
const CASH = read("app/(tabs)/cashbook.tsx");
const CUST = read("app/(tabs)/customers.tsx");
const INV = read("app/(tabs)/inventory.tsx");
const DASH = read("components/dashboard-android.tsx");
const STORE = read("server/tiemmay-store.ts");

const prod = (over: Partial<Product>): Product =>
  ({
    id: "p1", name: "Mon", kind: "phu_kien", sku: "PK-1", model: "", brand: "",
    type: "", color: "", imei: "", cost: 1000, price: 2000, qty: 5,
    status: "trong_kho", note: "", rev: 1, createdAt: 0, updatedAt: 0,
    ...over,
  }) as Product;

describe("1 Ban nhanh tach dien thoai/linh kien/phieu", () => {
  it("catalog mobile khong co may/linh kien/pin, chi PK/CL/SIM/DV", () => {
    const base = [
      prod({ id: "a", kind: "phu_kien" }),
      prod({ id: "b", kind: "cuong_luc", model: "iPhone 13 Pro Max / 14 Plus" }),
      prod({ id: "c", kind: "sim" }),
      prod({ id: "d", kind: "dich_vu" }),
      prod({ id: "e", kind: "may_iphone", imei: "123456789012345" }),
      prod({ id: "f", kind: "linh_kien" }),
      prod({ id: "g", kind: "pin" }),
    ];
    const cat = buildMobileSalesCatalog(base, { tab: "all", pill: "all", query: "" }, (k) => k);
    expect(cat.visible.map((p) => p.id).sort()).toEqual(["a", "b", "c", "d"]);
    expect(cat.groups.map((g) => g.key)).toEqual(["phu_kien", "cuong_luc", "sim", "dich_vu"]);
    expect(MOBILE_SALES_TABS.map((t) => t.label)).toEqual(["Tất cả", "Phụ kiện", "Cường lực", "SIM", "Dịch vụ"]);
    expect(MOBILE_SALES_PILLS.map((p) => p.key)).not.toContain("may");
    expect(MOBILE_SALES_PILLS.map((p) => p.key)).not.toContain("linh_kien");
  });
  it("header Gio hang, bo KPI, Xoa gio trong gio + confirm, khong Xoa canh Xem gio", () => {
    expect(SALES).toContain('testID="mobile-cart-header"');
    expect(SALES).not.toContain('testID="mobile-sales-overview"');
    expect(SALES).not.toContain('testID="mobile-cart-clear"');
    expect(SALES).toContain("clearCartConfirmOpen");
    expect(SALES).toContain("Xóa toàn bộ giỏ hàng?");
  });
  it("cuong luc 1 cot du model + gia 0 khoa ban", () => {
    expect(SALES).toContain("Tương thích:");
    expect(SALES).toContain("Giá 0đ — chưa bán được");
    expect(SALES).toContain("mobileCuongLucCard");
  });
  it("dien thoai tu Kho IMEI vao checkout rieng, phieu giu duong gio", () => {
    expect(INV).toContain("Bán máy");
    expect(INV).toContain("phoneProductId");
    expect(SALES).toContain("phoneProductId");
    expect(SALES).toContain("Checkout điện thoại / phiếu sửa");
    expect(SALES).toContain("returnTicketId");
  });
  it("tong ket phu kien: Tong thu du, khong Da thu lan nay/Can phai thu", () => {
    expect(SALES).toContain("Tổng thu đủ");
    expect(SALES).toContain("isAccessoryOnly ? (");
  });
});

describe("2 Phuong thuc mac dinh + khoa thanh toan", () => {
  it("Ban nhanh sang san Tien mat, doi duoc Chuyen khoan", () => {
    expect(SALES).toContain('useState<PaymentMethod | null>(demo50 ? "tien_mat" : null)');
    expect(SALES).toContain('setMethod(demo50 ? "tien_mat" : null)');
  });
  it("khoa gio trong/tong 0 phu kien/dua thieu", () => {
    expect(SALES).toContain("checkoutDisabled");
    expect(SALES).toContain("cashGiven < grandTotal");
  });
});

describe("3 Ghi no bat ten hoac SDT", () => {
  it("helper chung client+server", () => {
    expect(debtIdentityError("", "", 100000)).toContain("tên khách hoặc số điện thoại");
    expect(debtIdentityError("Anh A", "", 100000)).toBe("");
    expect(debtIdentityError("", "0900000000", 100000)).toBe("");
    expect(debtIdentityError("", "", 0)).toBe("");
  });
  it("client chan giu du lieu + server enforce checkout", () => {
    expect(SALES).toContain("debtIdentityError(customerName, customerPhone, remainingDebt)");
    expect(STORE).toContain("debtIdentityError(");
    expect(STORE).toContain("payableTotal - paidNow");
  });
});

describe("4 Lam tron chi hien thi So quy/tong quan", () => {
  it("9595 -> ~9.600, so tron giu nguyen, formatVnd chinh xac khong doi", () => {
    expect(formatVndRoundedDisplay(9595)).toBe("≈9.600đ");
    expect(formatVndRoundedDisplay(5200000)).toBe("5.200.000đ");
    expect(formatVndRoundedDisplay(-9595)).toBe("≈-9.600đ");
    expect(formatVnd(9595)).toBe("9.595đ");
  });
  it("So quy card + Dashboard tong quan dung ban lam tron, chi tiet chinh xac", () => {
    expect(CASH).toContain("formatVndRoundedDisplay(rec.currentBalance)");
    expect(CASH).toContain("Thu thật trong kỳ");
    expect(CASH).toContain("Số dư cuối kỳ = Đầu kỳ + Thu thật − Chi thật − Hoàn tiền thật");
    expect(DASH).toContain("formatVndRoundedDisplay");
  });
});

describe("Giao dich + Kho dung demo", () => {
  it("Don hang Tong/Da thu/Con no co nhan, badge 1 lan", () => {
    expect(TX).toContain("Tổng: {formatVnd(r.total)}");
    expect(TX).toContain("Đã thu: {formatVnd(r.paid)}");
    expect(TX).toContain("Còn nợ: {formatVnd(r.debt)}");
  });
  it("Khach no KPI gon + Da thu nhan + Thu no cung hang so no", () => {
    expect(CUST).toContain("Đã thu: {formatVnd(c.totalPaid)}");
    expect(CUST).toContain("customers-kpi-strip");
  });
  it("Kho KPI bam Sap het loc, chip day chu, phan biet 3 loai, gia 0 canh bao", () => {
    expect(INV).toContain('testID="inventory-kpi-low"');
    expect(INV).toContain("Giá 0đ cần kiểm tra");
    expect(INV).toContain("Hàng số lượng");
    expect(INV).toContain("+ Thêm máy / IMEI");
    expect(INV).toContain("inventory-import-header");
    expect(INV).not.toContain('testID="inventory-import-bottom"');
  });
});
