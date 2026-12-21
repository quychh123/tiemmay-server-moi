import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { customAccent, LUMELLE_ACCENTS, parseStoredAccent, serializeAccent } from "@/lib/theme-context";
import { computeDashboardSummary, type CashEntry, type Order, type RepairTicket } from "../shared/money-engine";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

describe("Trang Lumelle vong 3 (checker NO-GO W1)", () => {
  it("W1: 10 man trong Windows co LumelleHead demo, khong header an display none", () => {
    const heads: Array<[string, string, string]> = [
      ["app/(tabs)/sales.tsx", "QUẦY BÁN HÀNG", "Bán nhanh"],
      ["app/(tabs)/orders.tsx", "ĐƠN HÀNG", "Đơn hàng"],
      ["app/(tabs)/cashbook.tsx", "SỔ QUỸ", "Sổ quỹ thu / chi"],
      ["app/(tabs)/repairs.tsx", "PHIẾU TIẾP NHẬN", "Sửa chữa"],
      ["app/(tabs)/inventory.tsx", "PHỤ KIỆN · DỊCH VỤ · LINH KIỆN · ĐIỆN THOẠI", "Kho hàng"],
      ["app/(tabs)/customers.tsx", "KHÁCH HÀNG", "Khách & Công nợ"],
      ["app/(tabs)/backup.tsx", "DỮ LIỆU TIỆM", "Sao lưu & Khôi phục"],
      ["app/(tabs)/accounts.tsx", "CHỦ TIỆM & NHÂN VIÊN", "Tài khoản"],
      ["app/(tabs)/system.tsx", "HỆ THỐNG", "Hệ thống"],
      ["app/(tabs)/settings.tsx", "CÀI ĐẶT", "Cài đặt & Kiểm tra"],
    ];
    for (const [f, eyebrow, title] of heads) {
      const s = read(f);
      expect(s, f).toContain(`eyebrow="${eyebrow}"`);
      expect(s, f).toContain(`title="${title}"`);
    }
    for (const f of ["app/(tabs)/settings.tsx", "app/(tabs)/system.tsx", "app/(tabs)/repairs.tsx"])
      expect(read(f), f).not.toContain('!isPhone && { display: "none" }');
  });

  it("W1 token: khong vitreaColors/VITREA cuc bo, light/dark/accent o provider", () => {
    const files = ["app/(tabs)/cashbook.tsx", "app/(tabs)/orders.tsx", "app/(tabs)/repairs.tsx", "app/(tabs)/transactions.tsx", "app/(tabs)/sales.tsx", "app/(tabs)/inventory.tsx", "components/dashboard-web.tsx", "components/windows-main-tabs.tsx"];
    for (const f of files) {
      expect(read(f), f).not.toContain("vitreaColors");
      expect(read(f), f).not.toContain("VITREA");
    }
    const provider = read("lib/theme-provider.tsx");
    for (const x of ['background: "#FFF4EC"', 'foreground: "#2B1720"', 'muted: "#76545E"', 'foreground: "#FFF8F3"', 'muted: "#E3C3CA"', "primary: accent.accent", "accent2: accent.accent2"])
      expect(provider).toContain(x);
    expect(read("app/_layout.tsx")).toContain("NavigationThemeBridge");
    expect(read("app/_layout.tsx")).toContain("colors.modalSurface");
  });

  it("accent: 6 preset demo + custom hex luu/doc lai, hex sai bi chan", () => {
    expect(LUMELLE_ACCENTS).toEqual([
      { name: "Rose", accent: "#FF7A90", accent2: "#FFD166" },
      { name: "Coral", accent: "#FB7185", accent2: "#FDBA74" },
      { name: "Green", accent: "#34D399", accent2: "#A3E635" },
      { name: "Teal", accent: "#2DD4BF", accent2: "#67E8F9" },
      { name: "Ocean", accent: "#60A5FA", accent2: "#A78BFA" },
      { name: "Grape", accent: "#A78BFA", accent2: "#F0ABFC" },
    ]);
    const custom = customAccent("#123abc", "#fed321");
    expect(custom).toEqual({ name: "Custom", accent: "#123ABC", accent2: "#FED321" });
    expect(parseStoredAccent(serializeAccent(custom!))).toEqual(custom);
    expect(parseStoredAccent("Ocean")).toEqual(LUMELLE_ACCENTS[4]);
    expect(customAccent("red", "#FED321")).toBeNull();
    expect(parseStoredAccent('{"accent":"x","accent2":"#FED321"}')).toBeNull();
    const system = read("app/(tabs)/system.tsx");
    for (const x of ["win-theme-light", "win-theme-dark", "win-accent-custom-a", "win-accent-custom-b", "win-accent-custom-selected"])
      expect(system).toContain(x);
  });

  it("A1/A4/badge: chart Android khong ngoac kep, icon the he demo, chuong dot", () => {
    const dash = read("components/dashboard-android.tsx");
    expect(dash).toContain("Thu 7 ngày gần nhất");
    // Tieu de theo ky (7 ngay/7 thang) la chuoi ternary, khong hien
    // ngoac kep tren man nhu loi A1 cu (JSX text kem ngoac).
    expect(dash).not.toContain('>"Thu 7 ngày gần nhất"');
    expect(dash).not.toContain("IconSymbol");
    for (const f of ["app/(tabs)/repairs.tsx", "app/(tabs)/transactions.tsx", "components/global-search-tasks.tsx"]) {
      expect(read(f), f).toContain("SquircleIcon");
      expect(read(f), f).not.toContain("avatarGlyph");
    }
    const tasks = read("components/global-search-tasks.tsx");
    // Chuong squircle demo da co cham do trong icon; so viec o a11y label.
    expect(tasks).toContain("Việc cần làm, ${tasks.length} việc");
    expect(tasks).not.toContain('"9+"');
  });

  it("A2: 3 o Gia goc form SALES gate showCost (native linh kien + native/web von kho)", () => {
    const native = read("components/repairs-form-native.tsx");
    const web = read("components/repairs-form-web.tsx");
    expect(native).toMatch(/\{showCost \? \([\s\S]{0,220}label="Giá gốc"/);
    expect(native).toMatch(/\{showCost \? \([\s\S]{0,220}label="Giá gốc"/); // 21/12 demo
    expect(web).toMatch(/\{showCost \? \([\s\S]{0,220}label="Giá gốc \(vốn kho\)"/);
  });

  it("A5: thu tu nhom Kho + Ban nhanh dung demo/luat", () => {
    const inv = read("app/(tabs)/inventory.tsx");
    const order = ["phu_kien", "dich_vu", "linh_kien", "may"].map((k) => inv.indexOf(`{ key: "${k}"`));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const sales = read("components/sales-mobile-catalog.ts");
    const groupsAt = sales.indexOf("MOBILE_SALES_GROUPS");
    const keys = ["phu_kien", "cuong_luc", "sim", "dich_vu", "linh_kien", "may"].map((k) => sales.indexOf(`{ key: "${k}"`, groupsAt));
    expect(keys.every((x) => x >= 0)).toBe(true);
    expect([...keys].sort((a, b) => a - b)).toEqual(keys);
    expect(inv).toContain('testID="inventory-view-toggle"');
    expect(inv).toContain("Danh sách");
    expect(inv).toContain("Lưới");
  });

  it("A3: chart Windows tach nguon that, tong segment = revenue tung cot", () => {
    const ticket = {
      id: "t1", status: "da_tra", model: "iPhone 12", imei: "", color: "", price: 300_000,
      parts: [{ id: "p1", name: "LK", cost: 100_000, sale: 300_000, productId: null, src: "ngoai" }],
      laborFee: 0, costTotal: 100_000, date: "2026-12-10", createdAt: ts(2026, 12, 10),
      customerName: "Khách", customerPhone: "", intake: "", note: "", partsNote: "",
      unlockPassword: "", conditionTags: [], accessories: [], warrantyMonths: 0,
      warrantyTest7: false, warrantyUntil: null, returnDate: "2026-12-10", paidAt: null,
      method: "tien_mat", rev: 1, paymentModel: "debt",
    } as unknown as RepairTicket;
    const order = {
      id: "o1", ref: "DH1", date: "2026-12-10", createdAt: ts(2026, 12, 10),
      customerName: "Khách lẻ", customerPhone: "", total: 1_000_000, method: "tien_mat",
      note: "", warrantyMonths: 0, touchWarranty: false, linkedTicketId: null, status: "paid", rev: 1,
      items: [
        { productId: null, sku: "PK", name: "Cáp", kind: "phu_kien", price: 200_000, cost: 80_000, qty: 1, imei: "", color: "" },
        { productId: null, sku: "M", name: "Máy", kind: "may_iphone", price: 500_000, cost: 300_000, qty: 1, imei: "", color: "" },
        { productId: null, sku: "LK", name: "Màn", kind: "linh_kien", price: 300_000, cost: 100_000, qty: 1, imei: "", color: "", ticketId: "t1" },
      ],
      paymentEvents: [{ paymentId: "pe1", orderId: "o1", amount: 1_000_000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 10) }],
    } as unknown as Order;
    const cash = [
      { id: "c1", kind: "thu", amount: 300_000, method: "tien_mat", note: "", date: "2026-12-10", createdAt: ts(2026, 12, 10), ticketId: "t1", ticketPaymentId: "tp1" },
      { id: "c2", kind: "thu", amount: 1_000_000, method: "tien_mat", note: "", date: "2026-12-10", createdAt: ts(2026, 12, 10), orderId: "o1", orderPaymentId: "pe1" },
    ] as unknown as CashEntry[];
    const dash = computeDashboardSummary([], [order], [ticket], cash, { year: 2026, month: 12 });
    for (const c of dash.chart) expect(c.counter + c.repair + c.accessory).toBe(c.revenue);
    const day = dash.chart.find((c) => c.label === "10")!;
    // Phieu gan dong don duoc journal khu trung: tong thu that 1.000.000,
    // phan bo theo gia tri dong (may 350k / sua chua 510k / phu kien 140k).
    expect(day).toEqual({ label: "10", revenue: 1_000_000, counter: 350_000, repair: 510_000, accessory: 140_000 });
    const web = read("components/dashboard-web.tsx");
    expect(web).toContain("Thu theo nguồn");
    expect(web).toContain("backgroundColor: colors.accent2");
    expect(web).toContain("backgroundColor: colors.primary");
    expect(web).toContain('backgroundColor: "#0D9488"');
  });
});
