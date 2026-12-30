// Vong 2 sua NO-GO checker dot Manus 3 tab (23/12/2026):
// Nang: SALES Android ban dien thoai ngoai danh sach Ban nhanh qua man
// chon may rieng -> gio/checkout san co, khong von/loi/Kho quan tri.
// 4 Vua: KPI Khach no khong cat so; Kho 4 the + chip Dien thoai/Dich vu
// tron mep; So quy phone gon 4 so + (i) + chip loc Thu/Chi/Hoan; o tien
// khach dua hien dung tong, khoa 0/thieu that. Kem nhom Nhe.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const SALES = read("app/(tabs)/sales.tsx");
const TX = read("app/(tabs)/transactions.tsx");
const CASH = read("app/(tabs)/cashbook.tsx");
const CUST = read("app/(tabs)/customers.tsx");
const INV = read("app/(tabs)/inventory.tsx");
const DASH = read("components/dashboard-android.tsx");

const section = (src: string, from: string, to: string) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return src.slice(a, b);
};

describe("Nang: SALES Android ban dien thoai ngoai danh sach Ban nhanh", () => {
  it("nut Ban dien thoai rieng SALES o header, mo man chon may", () => {
    expect(SALES).toContain('testID="sales-phone-open"');
    expect(SALES).toContain("demo50 && roleLoaded && !isAdmin");
    expect(SALES).toContain('testID="sales-phone-picker"');
    expect(SALES).toContain('testID="sales-phone-search"');
  });
  it("man chon may chi may con ton IMEI+gia ban, khong von/loi/nhap hang/sua gia", () => {
    expect(SALES).toContain(
      '.filter((p) => isPhoneKind(p.kind) && p.status === "trong_kho" && p.qty > 0)',
    );
    const picker = section(SALES, 'testID="sales-phone-picker"', "const mobileServiceSheet");
    expect(picker).toContain("IMEI {p.imei");
    expect(picker).toContain("Giá bán: ${formatVnd(p.price)}");
    expect(picker).not.toContain("Vốn");
    expect(picker).not.toContain("Lời");
    expect(picker).not.toContain("upsertProduct");
    expect(picker).not.toContain("Nhập hàng");
    expect(picker).toContain("Chưa có giá bán — ADMIN nhập giá ở Kho");
  });
  it("chon may vao gio/checkout san co (no/hen ngay o gio), khong modal thu tien rieng", () => {
    const picker = section(SALES, 'testID="sales-phone-picker"', "const mobileServiceSheet");
    expect(picker).toContain("addProductToCart(p)");
    expect(picker).toContain("setCartSheetOpen(true)");
    expect(picker).not.toContain("handleCheckout");
    expect(SALES).toContain("Checkout điện thoại / phiếu sửa");
    // ADMIN giu duong Kho Ban may
    expect(INV).toContain("sell-phone-");
    expect(INV).toContain("phoneProductId");
  });
});

describe("Vua 2: KPI Khach no khong cat so", () => {
  it("o cong no flex rong hon, font gon, nhan gon + dong phu khop quy", () => {
    expect(CUST).toContain('testID="customers-kpi-debt-total"');
    expect(CUST).toContain("flex: 1.6");
    expect(CUST).toContain("isPhone ? allCustomers.length");
    expect(CUST).toContain('"Khớp sổ quỹ" : "Lệch sổ quỹ — kiểm tra"');
    expect(CUST).not.toContain('>Tổng công nợ ({debtCheck.match ? "khớp sổ quỹ" : "lệch"})</Text>');
  });
});

describe("Vua 3: Kho 4 the tron + chip Dien thoai/Dich vu tron mep", () => {
  it("chip chinh dung truoc Linh kien + goi y cuon", () => {
    const may = INV.indexOf('["nhom_may", "Điện thoại"]');
    const dv = INV.indexOf('["nhom_phu_kien_dich_vu", "Phụ kiện · Dịch vụ"]');
    const lk = INV.indexOf('["nhom_linh_kien", "Linh kiện"]');
    expect(may).toBeGreaterThanOrEqual(0);
    expect(may).toBeLessThan(dv);
    expect(dv).toBeLessThan(lk);
    expect(INV).toContain('testID="inventory-chip-scroll-hint"');
    expect(INV).toContain("inventory-chip-${k}");
  });
  it("the Kho gon: hang Von/Loi + nut 1 hang, padding/title gon", () => {
    expect(INV).toContain("prodRightCol50"); // cum gia phai gon 24/12
    expect(INV).toContain("paddingVertical: 6");
    expect(INV).toContain("minHeight: 28"); // group title gon 24/12
    expect(INV).toContain('width < 380 ? "+ Nhập" : "+ Nhập thêm"');
  });
});

describe("Vua 4: So quy phone gon 4 so + (i) + chip loc Thu/Chi/Hoan", () => {
  it("card phone chi Thu that/Chi that/Hoan/So du, khong Loi/Can no/cong thuc", () => {
    const card = section(CASH, 'testID="cashbook-main-card"', "})()}");
    expect(card).toContain("Thu thật trong kỳ");
    expect(card).toContain("Chi thật trong kỳ");
    expect(card).toContain("Hoàn tiền thật");
    expect(card).toContain("SỐ DƯ HIỆN TẠI (làm tròn 100đ)");
    expect(card).not.toContain("LỜI RÒNG");
    expect(card).not.toContain("CÒN NỢ");
    expect(card).not.toContain("Số dư cuối kỳ =");
    expect(card).toContain('testID="cashbook-info-open"');
  });
  it("giai thich + Loi/Can no chinh xac trong (i); chip loc phone khoi phuc", () => {
    const info = section(CASH, 'testID="cashbook-info-sheet"', "Sheet Đối soát kỳ");
    expect(info).toContain("Số dư cuối kỳ = Đầu kỳ + Thu thật − Chi thật − Hoàn tiền thật");
    expect(info).toContain("Lợi nhuận thực hiện (số chính xác)"); // 30/12 nhãn lãi rõ gross/chi/ròng
    expect(info).toContain("Lãi ròng sau chi");
    expect(info).toContain("Còn nợ toàn thời gian (số chính xác)");
    expect(CASH).toContain("cashbook-filter-${chip.key}");
    expect(CASH).toContain("`Thu (${thuCount})`");
    expect(CASH).toContain("`Chi (${chiCount})`");
    expect(CASH).toContain("`Hoàn (${hoanCount})`");
  });
});

describe("Vua 5: o tien khach dua khong hien 0d kem nut mo", () => {
  it("o hien san dung tong; khoa khi 0/thieu that ca phone + Windows", () => {
    expect(SALES).toContain("value={cashGiven}");
    expect(SALES).not.toContain("value={cashInput}");
    expect(SALES).toContain(
      '(method === "tien_mat" && !partialMode && cashGiven < grandTotal)',
    );
    expect(SALES).not.toContain("cashEdited && cashGiven < grandTotal");
    expect(SALES).toContain('testID="wide-checkout"');
    expect(SALES).toContain("disabled={checkoutDisabled}");
  });
});

describe("Nhe: badge/placeholder/KPI Kho/nhan lam tron/thoi/phu de", () => {
  it("badge Con no khong lap dong Con no; ten/SDT don 2 dong", () => {
    expect(TX).not.toContain('{r.debt > 0 ? "Còn nợ" : STATUS_LABEL[r.status]}');
    expect(TX).toContain("r.debt > 0 ? null : (");
    expect(TX).toContain('r.status === "partial" ? "Đã thu đủ"');
    expect(TX).toContain("numberOfLines={2}");
  });
  it("placeholder ten khach khi ghi no khong ghi tuy chon", () => {
    expect(SALES).toContain('"Tên khách (bắt buộc khi ghi nợ)"');
    expect(SALES).toContain('"SĐT khách (bắt buộc nếu thiếu tên)"');
  });
  it("KPI Kho tinh toan kho, khong doi theo loc", () => {
    const kpi = section(INV, "const phoneOverview", "const phoneGroups");
    expect(kpi).toContain("filter(isInventoryVisible)");
    expect(kpi).not.toContain("products.length");
    expect(kpi).not.toContain("[products]");
  });
  it("Dashboard nhan lam tron 100d tai ca 3 the; thoi khong lap; phu de 1 dong", () => {
    expect(DASH.split("≈100đ").length - 1).toBeGreaterThanOrEqual(3); // meta gon 24/12
    expect(SALES.split("Tiền thối:").length - 1).toBeLessThanOrEqual(2);
    expect(SALES).toContain('numberOfLines={1} style={{ color: "#5F646E", fontSize: 11');
  });
});
