// CHECKER ĐỘC LẬP VÒNG 5 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 5 vòng + checker 4 vòng: hãng/dòng con/model khác
// (Galaxy M/A55/Z Flip, Find/Reno kề, Vivo V, Realme Pro+, Xiaomi
// 14T/Redmi 14C/POCO M6 Pro/Mi Lite, Honor Magic/X9b, Huawei
// P/Mate, Tecno Pova/Camon, Infinix Note/Zero, OnePlus R/Nord CE,
// Pixel a/Pro, Moto Edge/G, Xperia, Zenfone, iQOO Neo, Nothing a,
// ZTE Blade/Nubia, iPhone 15 Plus/17/Air), SL dạng khác (SL=/SL:2v/
// ngoặc/SL hai/mười hai/ba mươi/năm viên/quả/cục/pcs/*2), Excel
// cột Tồn+SL nhập biến thể tiêu đề/không dấu/Thành tiền/Tồn sau
// nhập/Đơn vị tính, nhóm dạng lạ, tên lệch hãng mới, dịch vụ vốn
// 0/rác, 3 đường, SALES, hủy không đổi. Kỳ vọng spec anh chốt:
// món đã có khớp SKU thật không tự sinh trùng; lặng sai
// SKU/SL/tiền/tồn, đỏ oan = FAIL; mơ hồ thật (quả/cục/pcs/cặp)
// đúng hoặc chặn hỏi rõ đều đạt, cấm lặng sai. Đồng nghĩa nhân
// tạo ngoài nghiệp vụ không đưa vào probe.
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pin = (id: string, sku: string, name: string, cost = 150000, price = 0, qty = 0) =>
  P({ id, sku, name, kind: "pin", cost, price, qty });
const products: Product[] = [
  pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("p15plus", "PIN-IP15PLUS", "15 Plus", 380000),
  pin("p17", "PIN-IP17", "17", 450000), pin("p17pro", "PIN-IP17PRO", "17 Pro", 520000),
  pin("pair", "PIN-IPAIR", "Air", 500000),
  pin("pm15", "PIN-SSM15", "M15", 190000), pin("pa55", "PIN-SSA55", "A55", 260000),
  pin("pzflip", "PIN-SSZFLIP5", "Z Flip 5", 340000),
  pin("pfind", "PIN-OPFINDX7", "Find X7", 360000), pin("pa79", "PIN-OPA79", "A79", 180000),
  pin("pv30", "PIN-VVV30", "V30", 240000), pin("py100", "PIN-VVY100", "Y100", 200000),
  pin("prm12p", "PIN-REALME12PROPLUS", "12 Pro+", 270000),
  pin("p14t", "PIN-XM14T", "14T", 280000), pin("p14c", "PIN-XM14C", "14C", 175000),
  pin("pm6pro", "PIN-XMM6PRO", "M6 Pro", 230000), pin("p11lite", "PIN-XM11LITE", "11 Lite", 210000),
  pin("pmagic", "PIN-HNMAGIC6LITE", "Magic 6 Lite", 250000), pin("px9b", "PIN-HNX9B", "X9b", 220000),
  pin("pp60", "PIN-HWP60", "P60", 330000), pin("pmate", "PIN-HWMATE50", "Mate 50", 350000),
  pin("pc32", "PIN-NKC32", "C32", 120000),
  pin("ppova", "PIN-TCPOVA6", "Pova 6", 185000), pin("pcamon", "PIN-TCCAMON30", "Camon 30", 195000),
  pin("pnote40", "PIN-INFINIXNOTE40", "Note 40", 215000), pin("pzero", "PIN-INFINIXZERO30", "Zero 30", 225000),
  pin("p12r", "PIN-ONEPLUS12R", "12R", 320000), pin("pnordce", "PIN-ONEPLUSNORDCE4", "Nord CE4", 235000),
  pin("ppix8a", "PIN-PIXEL8A", "8a", 310000), pin("ppix9p", "PIN-PIXEL9PRO", "9 Pro", 430000),
  pin("pedge", "PIN-MOTOEDGE40", "Edge 40", 245000), pin("pg84", "PIN-MOTOG84", "G84", 205000),
  pin("pxp1", "PIN-SONYXPERIA1", "Xperia 1", 380000),
  pin("pzen", "PIN-ASUSZENFONE10", "Zenfone 10", 300000),
  pin("pneo9", "PIN-IQOONEO9", "Neo 9", 255000),
  pin("p2a", "PIN-NOTHING2A", "Phone 2a", 265000),
  pin("pblade", "PIN-ZTEBLADEA55", "Blade A55", 140000), pin("pnubia", "PIN-ZTENUBIANEO", "Nubia Neo", 275000),
  P({ id: "mhm6", sku: "MH-XMM6PRO", name: "M6 Pro", kind: "linh_kien", cost: 900000, price: 1400000, qty: 1 }),
  P({ id: "oppoco", sku: "OP-XMM6PRO", name: "M6 Pro", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "clv30", sku: "CL-VVV30", name: "V30", kind: "cuong_luc", cost: 15000, price: 50000, qty: 9 }),
  P({ id: "cu45", sku: "CU-SS45W", name: "45W", cost: 180000, price: 350000, qty: 3 }),
  P({ id: "tnbuds", sku: "TN-XMBUDS", name: "Redmi Buds", cost: 250000, price: 450000, qty: 2 }),
  P({ id: "sdp10", sku: "SDP-XM10000", name: "10000mAh", cost: 180000, price: 320000, qty: 2 }),
  P({ id: "cap", sku: "CAP-TC", name: "Type-C", cost: 35000, price: 89000, qty: 10 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  P({ id: "phone1", sku: "350000000000077", imei: "350000000000077", name: "iPhone 16 128GB", kind: "may_iphone", cost: 16000000, price: 19000000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const H = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

describe("checker v5: hãng/dòng con/model ngoài danh sách cũ", () => {
  it.each([
    ["Nhập kho 2 pin iPhone 15 Plus, vốn 380k", "PIN-IP15PLUS"],
    ["Nhập kho 2 pin iPhone 17, vốn 450k", "PIN-IP17"],
    ["Nhập kho 2 pin iPhone 17 Pro, vốn 520k", "PIN-IP17PRO"],
    ["Nhập kho 2 pin iPhone Air, vốn 500k", "PIN-IPAIR"],
    ["Nhập kho 2 pin Samsung Galaxy M15, vốn 190k", "PIN-SSM15"],
    ["Nhập kho 2 pin Samsung A55, vốn 260k", "PIN-SSA55"],
    ["Nhập kho 2 pin Samsung Z Flip 5, vốn 340k", "PIN-SSZFLIP5"],
    ["Nhập kho 2 pin Oppo Find X7, vốn 360k", "PIN-OPFINDX7"],
    ["Nhập kho 2 pin Oppo A79, vốn 180k", "PIN-OPA79"],
    ["Nhập kho 2 pin Vivo V30, vốn 240k", "PIN-VVV30"],
    ["Nhập kho 2 pin Vivo Y100, vốn 200k", "PIN-VVY100"],
    ["Nhập kho 2 pin Realme 12 Pro+, vốn 270k", "PIN-REALME12PROPLUS"],
    ["Nhập kho 2 pin Xiaomi 14T, vốn 280k", "PIN-XM14T"],
    ["Nhập kho 2 pin Redmi 14C, vốn 175k", "PIN-XM14C"],
    ["Nhập kho 2 pin POCO M6 Pro, vốn 230k", "PIN-XMM6PRO"],
    ["Nhập kho 2 pin Mi 11 Lite, vốn 210k", "PIN-XM11LITE"],
    ["Nhập kho 2 pin Honor Magic 6 Lite, vốn 250k", "PIN-HNMAGIC6LITE"],
    ["Nhập kho 2 pin Honor X9b, vốn 220k", "PIN-HNX9B"],
    ["Nhập kho 2 pin Huawei P60, vốn 330k", "PIN-HWP60"],
    ["Nhập kho 2 pin Huawei Mate 50, vốn 350k", "PIN-HWMATE50"],
    ["Nhập kho 2 pin Nokia C32, vốn 120k", "PIN-NKC32"],
    ["Nhập kho 2 pin Tecno Pova 6, vốn 185k", "PIN-TCPOVA6"],
    ["Nhập kho 2 pin Tecno Camon 30, vốn 195k", "PIN-TCCAMON30"],
    ["Nhập kho 2 pin Infinix Note 40, vốn 215k", "PIN-INFINIXNOTE40"],
    ["Nhập kho 2 pin Infinix Zero 30, vốn 225k", "PIN-INFINIXZERO30"],
    ["Nhập kho 2 pin OnePlus 12R, vốn 320k", "PIN-ONEPLUS12R"],
    ["Nhập kho 2 pin OnePlus Nord CE4, vốn 235k", "PIN-ONEPLUSNORDCE4"],
    ["Nhập kho 2 pin Google Pixel 8a, vốn 310k", "PIN-PIXEL8A"],
    ["Nhập kho 2 pin Pixel 9 Pro, vốn 430k", "PIN-PIXEL9PRO"],
    ["Nhập kho 2 pin Motorola Edge 40, vốn 245k", "PIN-MOTOEDGE40"],
    ["Nhập kho 2 pin Moto G84, vốn 205k", "PIN-MOTOG84"],
    ["Nhập kho 2 pin Sony Xperia 1, vốn 380k", "PIN-SONYXPERIA1"],
    ["Nhập kho 2 pin Asus Zenfone 10, vốn 300k", "PIN-ASUSZENFONE10"],
    ["Nhập kho 2 pin iQOO Neo 9, vốn 255k", "PIN-IQOONEO9"],
    ["Nhập kho 2 pin Nothing Phone 2a, vốn 265k", "PIN-NOTHING2A"],
    ["Nhập kho 2 pin ZTE Blade A55, vốn 140k", "PIN-ZTEBLADEA55"],
    ["Nhập kho 2 pin Nubia Neo, vốn 275k", "PIN-ZTENUBIANEO"],
    ["Nhập kho 1 màn hình POCO M6 Pro, vốn 900k", "MH-XMM6PRO"],
    ["Nhập kho 5 ốp lưng POCO M6 Pro, vốn 30k", "OP-XMM6PRO"],
    ["Nhập kho 10 cường lực Vivo V30, vốn 15k", "CL-VVV30"],
    ["Nhập kho 2 củ sạc Samsung 45W, vốn 180k", "CU-SS45W"],
    ["Nhập kho 2 tai nghe Redmi Buds, vốn 250k", "TN-XMBUDS"],
    ["Nhập kho 2 sạc dự phòng Redmi 10000mAh, vốn 180k", "SDP-XM10000"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("hỏi giá/bán/phiếu dòng con mới đúng SKU; lệch hãng/model không vào SKU đã có; SALES", () => {
    expect(run("Giá pin POCO M6 Pro bao nhiêu").answer).toContain("PIN-XMM6PRO");
    expect(run("Giá pin Honor Magic 6 Lite bao nhiêu").answer).toContain("PIN-HNMAGIC6LITE");
    expect(run("Giá pin iPhone 17 Pro bao nhiêu").answer).toContain("PIN-IP17PRO");
    const sell = run("Bán 1 pin POCO M6 Pro");
    expect(sell.warnings.join(" ")).toContain("PIN-XMM6PRO");
    const ticket = run("Tạo phiếu thay pin POCO M6 Pro cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-XMM6PRO");
    for (const cmd of [
      "Nhập kho 2 pin Oppo M6 Pro, vốn 230k",
      "Nhập kho 2 pin POCO M6, vốn 230k",
      "Nhập kho 2 pin Samsung M16, vốn 190k",
      "Nhập kho 2 pin iPhone 17 Pro Max, vốn 520k",
    ]) {
      const r = run(cmd);
      if (r.ok) expect(r.draft?.existingProductId, cmd).toBeFalsy();
    }
    const s = run("Giá pin POCO M6 Pro bao nhiêu", false);
    expect(s.answer).toContain("PIN-XMM6PRO");
    expect(s.answer).not.toContain("230.000");
    expect(run("Nhập kho 2 pin POCO M6 Pro, vốn 230k", false).ok).toBe(false);
  });
});

describe("checker v5: SL dạng khác", () => {
  it.each([
    ["Nhập kho pin XS, SL=2, vốn 210k", 2],
    ["Nhập kho pin XS, SL:2v, vốn 210k", 2],
    ["Nhập kho pin XS (SL 2), vốn 210k", 2],
    ["Nhập kho pin XS, số lượng nhập 2, vốn 210k", 2],
    ["Nhập kho pin XS, SL hai, vốn 210k", 2],
    ["Nhập kho năm viên pin XS, vốn 210k", 5],
    ["Nhập kho pin XS năm viên, vốn 210k", 5],
    ["Nhập kho pin XS - 2 viên, vốn 210k", 2],
  ])("%s -> PIN-IPXS qty %i", (cmd, qty) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
  });
  it.each([
    ["Nhập kho mười hai cáp Type-C, vốn 35k", "CAP-TC", 12],
    ["Nhập kho ba mươi cáp Type-C, vốn 35k", "CAP-TC", 30],
  ])("%s -> %s qty %i", (cmd, sku, qty) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.qty).toBe(qty);
  });
  it("quả/cục/pcs/*2/cặp: đúng qty+SKU hoặc chặn hỏi rõ, cấm lặng sai/tự sinh", () => {
    for (const [cmd, qty] of [
      ["Nhập kho 2 quả pin XS, vốn 210k", 2],
      ["Nhập kho 2 cục pin XS, vốn 210k", 2],
      ["Nhập kho 2pcs pin XS, vốn 210k", 2],
      ["Nhập kho pin XS *2, vốn 210k", 2],
      ["Nhập kho một cặp pin XS, vốn 210k", 2],
    ] as const) {
      const r = run(cmd);
      if (r.ok) {
        expect(r.draft?.sku, cmd).toBe("PIN-IPXS");
        expect(r.draft?.qty, cmd).toBe(qty);
        expect(r.draft?.existingProductId, cmd).toBeTruthy();
      }
    }
  });
});

describe("checker v5: Excel cột/nhóm/tên/SKU/IMEI/dịch vụ", () => {
  it("Tồn + SL nhập mọi biến thể tiêu đề/thứ tự: lấy SL nhập, cấm lấy tồn", () => {
    for (const [hdr, row] of [
      [["Hàng hóa", "Nhóm", "SKU", "Tồn kho hiện tại", "Số lượng nhập thêm", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "SL tồn", "SL mua vào", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "Tồn đầu kỳ", "Nhập thêm", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "SL tồn", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 2, 99, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "Tồn sau nhập", "SL nhập", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 101, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "Tồn cuối kỳ", "Nhập kho", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 101, 2, 210000, ""]],
      [["Hang hoa", "Nhom", "SKU", "Ton hien tai", "SL nhap", "Gia goc", "Gia khach"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["HÀNG HÓA", "NHÓM", "SKU", "TỒN HIỆN TẠI", "SL NHẬP", "GIÁ GỐC", "GIÁ KHÁCH"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "Đơn vị tính", "Tồn hiện tại", "SL nhập", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", "viên", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Thành tiền", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 2, 210000, 420000, ""]],
    ] as any[]) {
      const pv = buildExcelPreview([hdr, row], products,
        Object.fromEntries(hdr.map((h: string, i: number) => [i, "ignore"]).filter(([i]: any) =>
          /Tồn sau nhập|Tồn cuối kỳ|Thành tiền/.test(hdr[i]))) as any);
      expect(pv.rows[0].status, hdr.join("/") + " :: " + JSON.stringify(pv.rows[0])).toBe("valid");
      expect(pv.rows[0].importQty, hdr.join("/")).toBe(2);
      const plan = planExcelImport(pv, products, { updatePrice: false });
      expect(plan[0]?.qty, hdr.join("/")).toBe(2);
      expect(plan[0]?.cost, hdr.join("/")).toBe(200000); // giữ giá gốc cũ, không lấy Thành tiền
    }
  });
  it.each([
    ["tên M6 lệch SKU M6 Pro", ["M6", "Pin", "PIN-XMM6PRO", 2, 230000, ""]],
    ["tên POCO M6 Pro lệch SKU Redmi 14C", ["POCO M6 Pro", "Pin", "PIN-XM14C", 2, 230000, ""]],
    ["tên 17 lệch SKU 17 Pro", ["17", "Pin", "PIN-IP17PRO", 2, 450000, ""]],
    ["tên Magic 6 lệch SKU Magic 6 Lite", ["Magic 6", "Pin", "PIN-HNMAGIC6LITE", 2, 250000, ""]],
    ["nhóm Ốp lưng lệch SKU pin M6 Pro", ["M6 Pro", "Ốp lưng", "PIN-XMM6PRO", 2, 230000, ""]],
    ["dịch vụ giá gốc rác", ["Vệ sinh loa", "Dịch vụ", "DV-VSL", 1, "abc", 80000]],
    ["SL 2,5 lẻ", ["XS", "Pin", "PIN-IPXS", "2,5", 210000, ""]],
    ["giá khách rác 450k5", ["XS", "Pin", "PIN-IPXS", 2, 210000, "450k5"]],
  ])("đỏ: %s — plan rỗng", (_l, row) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
  it.each([
    ["tên đầy đủ Pin POCO M6 Pro", ["Pin POCO M6 Pro", "Pin", "PIN-XMM6PRO", 2, 230000, ""], "PIN-XMM6PRO"],
    ["nhóm Pin điện thoại mã mới thiếu giá khách", ["Pin 18", "Pin điện thoại", "PIN-IP18", 2, 480000, ""], "PIN-IP18"],
    ["nhóm Linh kiện sửa chữa", ["M6 Pro", "Linh kiện sửa chữa", "MH-XMM6PRO", 1, 900000, 1400000], "MH-XMM6PRO"],
    ["nhóm Phụ kiện điện thoại", ["M6 Pro", "Phụ kiện điện thoại", "OP-XMM6PRO", 5, 30000, 80000], "OP-XMM6PRO"],
    ["nhóm Dịch vụ sửa chữa vốn 0", ["Vệ sinh loa", "Dịch vụ sửa chữa", "DV-VSL", 1, 0, 80000], "DV-VSL"],
    ["dịch vụ trống vốn+giá khách vàng", ["Vệ sinh loa", "Dịch vụ", "DV-VSL", 1, "", ""], "DV-VSL"],
    ["SL 2.0", ["XS", "Pin", "PIN-IPXS", "2.0", 210000, ""] , "PIN-IPXS"],
    ["giá 210.000,00", ["XS", "Pin", "PIN-IPXS", 2, "210.000,00", ""], "PIN-IPXS"],
  ])("hợp lệ: %s", (_l, row, sku) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.sku).toBe(sku);
  });
  it("trùng SKU một dòng thiếu giá khách một dòng có giá: đỏ hoặc cảnh báo + giữ giá cũ, cấm lặng áp/bỏ", () => {
    const pv = buildExcelPreview([H,
      ["XS", "Pin", "PIN-IPXS", 2, 210000, ""],
      ["XS", "Pin", "PIN-IPXS", 3, 210000, 450000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    // Đạt nếu: gộp 5 giữ giá cũ + cảnh báo, HOẶC dòng lệch đỏ rõ
    // ràng và plan chỉ gồm dòng hợp lệ (không lặng bỏ/áp giá).
    if (pv.rows.some((r: any) => r.status === "error")) {
      expect(pv.rows[1].errors.join(" ")).toMatch(/trùng|lệch/);
      expect(plan[0]?.qty).toBe(2);
      expect(plan[0]?.price).toBe(0);
    } else if (plan.length) {
      expect(plan[0].qty).toBe(5);
      expect(plan[0].price).toBe(0); // giữ giá cũ khi chưa Cập nhật giá
      expect(pv.rows.map((r: any) => [...(r.warnings || []), ...(r.errors || []), ...(r.info || [])].join(" ")).join(" "))
        .toMatch(/450|giá khách|GIỮ|giữ/i);
    }
  });
  it("IMEI trùng định dạng dấu chấm + máy đã có: đỏ, plan không máy trùng", () => {
    const pv = buildExcelPreview([H,
      ["iPhone 16 128GB", "Điện thoại", "3500.0000.0000.077", 1, 16000000, 19000000]], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
});

describe("checker v5: dịch vụ/3 đường/hủy/SALES", () => {
  it("dịch vụ câu lệnh vốn 0 + mới; form dịch vụ vốn 0 xanh, rác đỏ; SALES chặn", () => {
    const a = run("Nhập kho 1 dịch vụ vệ sinh loa, vốn 0, giá khách 80k");
    expect(a.ok, a.answer + a.warnings.join(";")).toBe(true);
    expect(validateImportRow({ name: "Vệ sinh loa", kind: "dich_vu", sku: "DV-VSL", importQty: 1, cost: 0, price: 80000 }, products).checkStatus).toBe("green");
    expect(validateImportRow({ name: "Vệ sinh loa", kind: "dich_vu", sku: "DV-VSL", importQty: 1, cost: null, price: null, costUnreadable: true } as any, products).checkStatus).toBe("red");
    expect(run("Nhập kho 1 dịch vụ vệ sinh loa, vốn 0, giá khách 80k", false).ok).toBe(false);
  });
  it("3 đường POCO M6 Pro cùng SKU/tồn 0->2 vàng thiếu giá khách; hủy không đổi; plan không tiền/quỹ", () => {
    const before = JSON.stringify(ds);
    const cmd = run("Nhập kho 2 pin POCO M6 Pro, vốn 230k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-XMM6PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 230000, checkStatus: "yellow" });
    expect(cmd.draft?.preview.price ?? 0).toBe(0); // để trống (null) hoặc 0 đều đúng spec
    expect(cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).toContain("không đưa vào Giỏ thanh toán");
    const pv = buildExcelPreview([H, ["M6 Pro", "Pin", "PIN-XMM6PRO", 2, 230000, ""]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-XMM6PRO", currentQty: 0, afterQty: 2, status: "valid", checkStatus: "yellow" });
    const form = validateImportRow({ name: "M6 Pro", kind: "pin", sku: "PIN-XMM6PRO", existingId: "pm6pro", importQty: 2, cost: 230000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-XMM6PRO", afterQty: 2, checkStatus: "yellow" });
    expect(form.price ?? 0).toBe(0);
    expect(form.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(ds)).toBe(before);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});
