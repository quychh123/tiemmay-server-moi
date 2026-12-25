import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Builder vong 3 (25/12): sua FULL 8 ho loi NO-GO checker vong 2
// (Converge 22/37) + bang chung motion/toast/banner/modal.
describe("Sot cu vong 3 Windows V45", () => {
  it("1. Ban nhanh: o SDT khong tran the gio, mui ten cung hang, bo chu phu gio trong", () => {
    const sales = read("app/(tabs)/sales.tsx");
    // Hai o ten/SDT flex:1 phai co minWidth:0 (input web mac dinh min-width
    // auto -> tran the gio o 1280, checker vong 2 do SDT r1262 > the 1245).
    expect(sales).toContain('testID="cart-customer-name"');
    expect(sales).toContain('testID="cart-customer-phone"');
    expect(sales).toMatch(/cart-customer-phone[\s\S]{0,600}minWidth: 0/);
    // toggleRow phai la hang ngang de ▼ khong dung rieng mot dong.
    expect(sales).toMatch(/toggleRow: \{[^}]*flexDirection: "row"/);
    expect(sales).not.toContain("Giỏ trống. Bấm món bên trái để thêm.");
  });

  it("2. Kho: pill Khong quan ton khong wrap chong gia, tim phai + cuong luc cung hang, nut Luu gradient tim", () => {
    const inv = read("app/(tabs)/inventory.tsx");
    expect(inv).toContain('windows-inventory-toolbar');
    expect(inv).toMatch(/numberOfLines=\{1\}[\s\S]{0,220}Không quản tồn/);
    expect(inv).toContain("V45_PRIMARY_GRADIENT"); // vong 4 B4: gradient dung chieu demo
  });

  it("3. Sua chua: the pipeline 1 nut chinh + •••, tim gon cung hang chip", () => {
    const repairs = read("app/(tabs)/repairs.tsx");
    expect(repairs).toContain("repair-pipeline-more-");
    expect(repairs).toContain('windows-repairs-toolbar');
  });

  it("4. Don: chip Con no luon hien Windows, chip 1 hang cung tim, KPI 5", () => {
    const orders = read("app/(tabs)/orders.tsx");
    expect(orders).toContain('windows-orders-toolbar');
    expect(orders).toContain("TỔNG GIÁ TRỊ ĐƠN");
    // Chip Con no khong con bi gate groupTab===2 tren Windows.
    expect(orders).toContain("windowsDebtChip");
  });

  it("5. Khach: cot Hen tra + o tien thu truc tiep, con no so cam", () => {
    const customers = read("app/(tabs)/customers.tsx");
    expect(customers).toContain("Hẹn trả");
    expect(customers).toContain("collect-amount-");
    expect(customers).toContain("dueByCustomer");
    expect(customers).not.toContain('sub: "Có lịch sử mua/sửa"');
    expect(customers).not.toContain('sub: "Từ 3 lần trở lên"');
  });

  it("6. Tai khoan: danh sach avatar/pill ADMIN-SALES + toggle xem nhu SALES + STK gon", () => {
    const accounts = read("app/(tabs)/accounts.tsx");
    expect(accounts).toContain('testID="windows-accounts-list"');
    expect(accounts).toContain('testID="accounts-view-as-sales"');
    expect(accounts).toContain("Xem thử như SALES");
    expect(accounts).toContain("Sửa STK");
  });

  it("7+8. Focus tim toan Windows, xoa chu phu form phieu/KPI", () => {
    const shell = read("components/windows-main-tabs.tsx");
    expect(read("global.css")).toContain("border-color: #8B5CF6 !important");
    expect(shell).toContain("windows-offline-banner");
    const form = read("components/repairs-form-web.tsx");
    expect(form).not.toContain("Tự sinh khi lưu");
    expect(form).not.toContain("Ngày ghi trên phiếu:");
    const inv = read("app/(tabs)/inventory.tsx");
    expect(inv).not.toContain('sub: "Mặt hàng trong kho"');
  });
});
