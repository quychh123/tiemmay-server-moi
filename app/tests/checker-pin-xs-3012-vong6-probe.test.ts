// CHECKER ĐỘC LẬP VÒNG 6 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 6 vòng + checker 5 vòng: hãng/dòng con/model chữ/
// hậu tố khác (Galaxy Z Fold/Z Flip tự đứng, A06/M35/S24 FE, Reno
// 12/A3x, Vivo T3/Y28, Realme C65/13 Pro+, Redmi A3/POCO F6 Pro,
// Honor 200/X7b, Nova 12, Nokia G42, Spark 20, Hot 40, Nord 4,
// Pixel 9a/10 Pro XL, Moto G35, Xperia 10, Zenfone 11 Ultra,
// iQOO Z9x, Nothing Phone 2, Axon 60, iPhone 16 Plus), subset
// không lặng vào bản cao hơn (F6/F6 Pro, S24/S24 FE, 16/16 Plus,
// Pixel 9/9a, Magic 6/Magic 6 Pro), SL dạng khác (SL nhập kho/số
// lượng mua/nhập N viên/chiếc/đôi/x2pcs/(x2)/[SL 2]/nửa tá),
// Excel cột/nhóm tự nhiên/giá/tên/SKU/IMEI/SL biến thể mới, dịch
// vụ vốn 0/rác, 3 đường, SALES, hủy không đổi. Kỳ vọng spec: món
// đã có khớp SKU thật không tự sinh trùng; lặng sai SKU/SL/tiền/
// tồn, đỏ oan = FAIL; mơ hồ thật đúng hoặc chặn hỏi rõ đều đạt.
// Đồng nghĩa nhân tạo ngoài nghiệp vụ không đưa vào probe.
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
  pin("p16plus", "PIN-IP16PLUS", "16 Plus", 420000),
  pin("pzfold6", "PIN-SSZFOLD6", "Z Fold 6", 380000),
  pin("pzflip6", "PIN-SSZFLIP6", "Z Flip 6", 350000),
  pin("pa06", "PIN-SSA06", "A06", 130000), pin("pm35", "PIN-SSM35", "M35", 210000),
  pin("ps24fe", "PIN-SSS24FE", "S24 FE", 300000),
  pin("preno12", "PIN-OPRENO12", "Reno 12", 260000), pin("pa3x", "PIN-OPA3X", "A3x", 170000),
  pin("pt3", "PIN-VVT3", "T3", 190000), pin("py28", "PIN-VVY28", "Y28", 175000),
  pin("pc65", "PIN-REALMEC65", "C65", 165000), pin("prm13p", "PIN-REALME13PROPLUS", "13 Pro+", 290000),
  pin("predmia3", "PIN-XMREDMIA3", "Redmi A3", 140000), pin("pf6pro", "PIN-XMF6PRO", "F6 Pro", 280000),
  pin("ph200", "PIN-HN200", "200", 270000), pin("px7b", "PIN-HNX7B", "X7b", 185000),
  pin("pmagic6pro", "PIN-HNMAGIC6PRO", "Magic 6 Pro", 320000),
  pin("pnova12", "PIN-HWNOVA12", "Nova 12", 240000),
  pin("pg42", "PIN-NKG42", "G42", 135000),
  pin("pspark20", "PIN-TCSPARK20", "Spark 20", 145000),
  pin("phot40", "PIN-INFINIXHOT40", "Hot 40", 155000),
  pin("pnord4", "PIN-ONEPLUSNORD4", "Nord 4", 255000),
  pin("ppix9a", "PIN-PIXEL9A", "9a", 330000), pin("ppix10xl", "PIN-PIXEL10PROXL", "10 Pro XL", 480000),
  pin("pg35", "PIN-MOTOG35", "G35", 160000),
  pin("pxp10", "PIN-SONYXPERIA10", "Xperia 10", 290000),
  pin("pzen11u", "PIN-ASUSZENFONE11ULTRA", "Zenfone 11 Ultra", 340000),
  pin("pz9x", "PIN-IQOOZ9X", "Z9x", 195000),
  pin("pnothing2", "PIN-NOTHING2", "Phone 2", 275000),
  pin("paxon60", "PIN-ZTEAXON60", "Axon 60", 205000),
  P({ id: "mhfold6", sku: "MH-SSZFOLD6", name: "Z Fold 6", kind: "linh_kien", cost: 2500000, price: 3500000, qty: 1 }),
  P({ id: "opf6pro", sku: "OP-XMF6PRO", name: "F6 Pro", kind: "phu_kien", cost: 35000, price: 90000, qty: 5 }),
  P({ id: "cl9a", sku: "CL-PIXEL9A", name: "9a", kind: "cuong_luc", cost: 20000, price: 60000, qty: 9 }),
  P({ id: "sdp20", sku: "SDP-XM20000", name: "20000mAh", cost: 260000, price: 450000, qty: 2 }),
  P({ id: "cap", sku: "CAP-TC", name: "Type-C", cost: 35000, price: 89000, qty: 10 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  P({ id: "phone1", sku: "350000000000088", imei: "350000000000088", name: "iPhone 16 128GB", kind: "may_iphone", cost: 16000000, price: 19000000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const H = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

describe("checker v6: hãng/dòng con/model chữ/hậu tố ngoài danh sách cũ", () => {
  it.each([
    ["Nhập kho 2 pin iPhone 16 Plus, vốn 420k", "PIN-IP16PLUS"],
    ["Nhập kho 2 pin Samsung Galaxy Z Fold 6, vốn 380k", "PIN-SSZFOLD6"],
    ["Nhập kho 2 pin Galaxy Z Flip 6, vốn 350k", "PIN-SSZFLIP6"],
    ["Nhập kho 2 pin Z Fold 6, vốn 380k", "PIN-SSZFOLD6"],
    ["Nhập kho 2 pin Samsung A06, vốn 130k", "PIN-SSA06"],
    ["Nhập kho 2 pin Samsung M35, vốn 210k", "PIN-SSM35"],
    ["Nhập kho 2 pin Samsung S24 FE, vốn 300k", "PIN-SSS24FE"],
    ["Nhập kho 2 pin Oppo Reno 12, vốn 260k", "PIN-OPRENO12"],
    ["Nhập kho 2 pin Oppo A3x, vốn 170k", "PIN-OPA3X"],
    ["Nhập kho 2 pin Vivo T3, vốn 190k", "PIN-VVT3"],
    ["Nhập kho 2 pin Vivo Y28, vốn 175k", "PIN-VVY28"],
    ["Nhập kho 2 pin Realme C65, vốn 165k", "PIN-REALMEC65"],
    ["Nhập kho 2 pin Realme 13 Pro+, vốn 290k", "PIN-REALME13PROPLUS"],
    ["Nhập kho 2 pin Realme 13 Pro Plus, vốn 290k", "PIN-REALME13PROPLUS"],
    ["Nhập kho 2 pin Redmi A3, vốn 140k", "PIN-XMREDMIA3"],
    ["Nhập kho 2 pin Xiaomi Redmi A3, vốn 140k", "PIN-XMREDMIA3"],
    ["Nhập kho 2 pin POCO F6 Pro, vốn 280k", "PIN-XMF6PRO"],
    ["Nhập kho 2 pin Honor 200, vốn 270k", "PIN-HN200"],
    ["Nhập kho 2 pin Honor X7b, vốn 185k", "PIN-HNX7B"],
    ["Nhập kho 2 pin Honor Magic 6 Pro, vốn 320k", "PIN-HNMAGIC6PRO"],
    ["Nhập kho 2 pin Huawei Nova 12, vốn 240k", "PIN-HWNOVA12"],
    ["Nhập kho 2 pin Nokia G42, vốn 135k", "PIN-NKG42"],
    ["Nhập kho 2 pin Tecno Spark 20, vốn 145k", "PIN-TCSPARK20"],
    ["Nhập kho 2 pin Infinix Hot 40, vốn 155k", "PIN-INFINIXHOT40"],
    ["Nhập kho 2 pin OnePlus Nord 4, vốn 255k", "PIN-ONEPLUSNORD4"],
    ["Nhập kho 2 pin Pixel 9a, vốn 330k", "PIN-PIXEL9A"],
    ["Nhập kho 2 pin Google Pixel 10 Pro XL, vốn 480k", "PIN-PIXEL10PROXL"],
    ["Nhập kho 2 pin Pixel 10 Pro XL, vốn 480k", "PIN-PIXEL10PROXL"],
    ["Nhập kho 2 pin Moto G35, vốn 160k", "PIN-MOTOG35"],
    ["Nhập kho 2 pin Sony Xperia 10, vốn 290k", "PIN-SONYXPERIA10"],
    ["Nhập kho 2 pin Asus Zenfone 11 Ultra, vốn 340k", "PIN-ASUSZENFONE11ULTRA"],
    ["Nhập kho 2 pin iQOO Z9x, vốn 195k", "PIN-IQOOZ9X"],
    ["Nhập kho 2 pin Nothing Phone 2, vốn 275k", "PIN-NOTHING2"],
    ["Nhập kho 2 pin ZTE Axon 60, vốn 205k", "PIN-ZTEAXON60"],
    ["Nhập kho 1 màn hình Samsung Z Fold 6, vốn 2500k", "MH-SSZFOLD6"],
    ["Nhập kho 5 ốp lưng POCO F6 Pro, vốn 35k", "OP-XMF6PRO"],
    ["Nhập kho 10 cường lực Pixel 9a, vốn 20k", "CL-PIXEL9A"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset thiếu hậu tố không lặng vào bản cao hơn; lệch hãng không vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin POCO F6, vốn 280k", "PIN-XMF6PRO"],
      ["Nhập kho 2 pin Samsung S24, vốn 300k", "PIN-SSS24FE"],
      ["Nhập kho 2 pin iPhone 16, vốn 420k", "PIN-IP16PLUS"],
      ["Nhập kho 2 pin Pixel 9, vốn 330k", "PIN-PIXEL9A"],
      ["Nhập kho 2 pin Pixel 10 Pro, vốn 480k", "PIN-PIXEL10PROXL"],
      ["Nhập kho 2 pin Honor Magic 6, vốn 320k", "PIN-HNMAGIC6PRO"],
      ["Nhập kho 2 pin Realme 13 Pro, vốn 290k", "PIN-REALME13PROPLUS"],
      ["Nhập kho 2 pin Oppo F6 Pro, vốn 280k", "PIN-XMF6PRO"],
      ["Nhập kho 2 pin Samsung Z Fold 5, vốn 380k", "PIN-SSZFOLD6"],
    ] as const) {
      const r = run(cmd);
      if (r.ok) {
        expect(r.draft?.sku, cmd).not.toBe(badSku);
        expect(r.draft?.existingProductId, cmd).toBeFalsy();
      }
    }
  });
  it("hỏi giá/bán/phiếu model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin Samsung Z Fold 6 bao nhiêu").answer).toContain("PIN-SSZFOLD6");
    expect(run("Giá pin Pixel 9a bao nhiêu").answer).toContain("PIN-PIXEL9A");
    expect(run("Giá pin Realme 13 Pro+ bao nhiêu").answer).toContain("PIN-REALME13PROPLUS");
    const sell = run("Bán 1 pin POCO F6 Pro");
    expect(sell.warnings.join(" ")).toContain("PIN-XMF6PRO");
    const ticket = run("Tạo phiếu thay pin Samsung Z Fold 6 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-SSZFOLD6");
    const s = run("Giá pin Samsung Z Fold 6 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSZFOLD6");
    expect(s.answer).not.toContain("380.000");
    expect(run("Nhập kho 2 pin Samsung Z Fold 6, vốn 380k", false).ok).toBe(false);
  });
});

describe("checker v6: SL dạng khác", () => {
  it.each([
    ["Nhập kho pin XS, SL nhập kho 2, vốn 210k", 2],
    ["Nhập kho pin XS, số lượng mua 2, vốn 210k", 2],
    ["Nhập kho pin XS, số lượng: hai, vốn 210k", 2],
    ["Nhập 2 viên pin XS, vốn 210k", 2],
    ["Nhập kho 2 chiếc pin XS, vốn 210k", 2],
    ["Nhập kho pin XS 2 chiếc, vốn 210k", 2],
    ["Nhập kho hai chiếc pin XS, vốn 210k", 2],
    ["Nhập kho pin XS – hai viên, vốn 210k", 2],
    ["Nhập kho pin XS x2pcs, vốn 210k", 2],
    ["Nhập kho pin XS, SL: 2pcs, vốn 210k", 2],
    ["Nhập kho 2 pc pin XS, vốn 210k", 2],
  ])("%s -> PIN-IPXS qty %i", (cmd, qty) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
  });
  it("đôi/(x2)/[SL 2]/nửa tá: đúng qty+SKU hoặc chặn hỏi rõ, cấm lặng sai/tự sinh", () => {
    for (const [cmd, sku, qty] of [
      ["Nhập kho một đôi pin XS, vốn 210k", "PIN-IPXS", 2],
      ["Nhập kho 2 đôi pin XS, vốn 210k", "PIN-IPXS", 4],
      ["Nhập kho pin XS (x2), vốn 210k", "PIN-IPXS", 2],
      ["Nhập kho pin XS [SL 2], vốn 210k", "PIN-IPXS", 2],
      ["Nhập kho nửa tá cáp Type-C, vốn 35k", "CAP-TC", 6],
    ] as const) {
      const r = run(cmd);
      if (r.ok) {
        expect(r.draft?.sku, cmd).toBe(sku);
        expect(r.draft?.qty, cmd).toBe(qty);
        expect(r.draft?.existingProductId, cmd).toBeTruthy();
      }
    }
  });
});

describe("checker v6: Excel cột/nhóm/giá/tên/SKU/IMEI/SL biến thể", () => {
  it("cột biến thể mới: Mã hàng/Tên hàng/Đơn giá nhập/Giá bán lẻ/Tồn kho+Số lượng", () => {
    for (const [hdr, row] of [
      [["Tên hàng", "Nhóm", "Mã hàng", "Số lượng", "Đơn giá nhập", "Giá bán lẻ"], ["XS", "Pin", "PIN-IPXS", 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "Tồn kho", "Số lượng nhập kho", "Giá vốn", "Giá bán"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "SL đặt hàng", "Tồn hiện tại", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 2, 99, 210000, ""]],
    ] as any[]) {
      const pv = buildExcelPreview([hdr, row], products);
      expect(pv.rows[0].status, hdr.join("/") + " :: " + JSON.stringify(pv.rows[0])).toBe("valid");
      expect(pv.rows[0].importQty, hdr.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });
  it.each([
    ["nhóm Pin sửa chữa", ["XS", "Pin sửa chữa", "PIN-IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["nhóm Màn hình điện thoại", ["Z Fold 6", "Màn hình điện thoại", "MH-SSZFOLD6", 1, 2500000, 3500000], "MH-SSZFOLD6"],
    ["nhóm Linh kiện thay thế", ["Z Fold 6", "Linh kiện thay thế", "MH-SSZFOLD6", 1, 2500000, 3500000], "MH-SSZFOLD6"],
    ["nhóm Phụ kiện sửa chữa", ["F6 Pro", "Phụ kiện sửa chữa", "OP-XMF6PRO", 5, 35000, 90000], "OP-XMF6PRO"],
    ["nhóm Ốp lưng điện thoại", ["F6 Pro", "Ốp lưng điện thoại", "OP-XMF6PRO", 5, 35000, 90000], "OP-XMF6PRO"],
    ["nhóm Cường lực sửa chữa", ["9a", "Cường lực sửa chữa", "CL-PIXEL9A", 10, 20000, 60000], "CL-PIXEL9A"],
    ["nhóm Sạc dự phòng", ["20000mAh", "Sạc dự phòng", "SDP-XM20000", 2, 260000, ""], "SDP-XM20000"],
    ["nhóm Dịch vụ vệ sinh vốn 0", ["Vệ sinh loa", "Dịch vụ vệ sinh", "DV-VSL", 1, 0, 80000], "DV-VSL"],
    ["SL 2.00", ["XS", "Pin", "PIN-IPXS", "2.00", 210000, ""], "PIN-IPXS"],
    ["SL khoảng trắng 02", ["XS", "Pin", "PIN-IPXS", " 02 ", 210000, ""], "PIN-IPXS"],
    ["SL +2", ["XS", "Pin", "PIN-IPXS", "+2", 210000, ""], "PIN-IPXS"],
    ["giá gốc 210k", ["XS", "Pin", "PIN-IPXS", 2, "210k", ""], "PIN-IPXS"],
    ["giá gốc 210.000 đ", ["XS", "Pin", "PIN-IPXS", 2, "210.000 đ", ""], "PIN-IPXS"],
    ["giá khách 0 thiếu giá vàng", ["XS", "Pin", "PIN-IPXS", 2, 210000, 0], "PIN-IPXS"],
    ["SKU thường + khoảng trắng", ["XS", "Pin", " pin-ipxs ", 2, 210000, ""], "PIN-IPXS"],
    ["tên đầy đủ Pin Samsung Z Fold 6", ["Pin Samsung Z Fold 6", "Pin", "PIN-SSZFOLD6", 2, 380000, ""], "PIN-SSZFOLD6"],
  ])("hợp lệ: %s", (_l, row, sku) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.sku).toBe(sku);
  });
  it.each([
    ["tên F6 lệch SKU F6 Pro", ["F6", "Pin", "PIN-XMF6PRO", 2, 280000, ""]],
    ["tên Z Flip 6 lệch SKU Z Fold 6", ["Z Flip 6", "Pin", "PIN-SSZFOLD6", 2, 380000, ""]],
    ["tên 16 lệch SKU 16 Plus", ["16", "Pin", "PIN-IP16PLUS", 2, 420000, ""]],
    ["tên Pixel 9 lệch SKU 9a", ["Pixel 9", "Pin", "PIN-PIXEL9A", 2, 330000, ""]],
    ["nhóm Điện thoại lệch SKU pin XS", ["XS", "Điện thoại", "PIN-IPXS", 2, 210000, ""]],
    ["nhóm Dịch vụ lệch SKU màn Fold", ["Z Fold 6", "Dịch vụ", "MH-SSZFOLD6", 1, 2500000, 3500000]],
    ["SL 2.5 lẻ", ["XS", "Pin", "PIN-IPXS", "2.5", 210000, ""]],
    ["SL -2.0 âm", ["XS", "Pin", "PIN-IPXS", "-2.0", 210000, ""]],
    ["giá gốc rác 210k5", ["XS", "Pin", "PIN-IPXS", 2, "210k5", ""]],
    ["máy qty 2 một dòng", ["iPhone 17 256GB", "Điện thoại", "350000000000111", 2, 20000000, 23000000]],
  ])("đỏ: %s — plan rỗng", (_l, row) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
  it("IMEI trùng máy đã có ghi dấu gạch chéo/khoảng trắng: đỏ hoặc plan không máy trùng", () => {
    const pv = buildExcelPreview([H,
      ["iPhone 16 128GB", "Điện thoại", "3500 0000 0000 088", 1, 16000000, 19000000]], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
});

describe("checker v6: dịch vụ/3 đường/hủy/SALES", () => {
  it("dịch vụ mới ép kính vốn 0 câu lệnh + form; rác đỏ; SALES chặn", () => {
    const a = run("Nhập kho 1 dịch vụ ép kính, vốn 0, giá khách 300k");
    expect(a.ok, a.answer + a.warnings.join(";")).toBe(true);
    expect(validateImportRow({ name: "Ép kính", kind: "dich_vu", sku: "DV-EK", importQty: 1, cost: 0, price: 300000 }, products).checkStatus).toBe("green");
    expect(validateImportRow({ name: "Ép kính", kind: "dich_vu", sku: "DV-EK", importQty: 1, cost: null, price: null }, products).checkStatus).not.toBe("red");
    expect(validateImportRow({ name: "Ép kính", kind: "dich_vu", sku: "DV-EK", importQty: 1, cost: -1, price: 300000 }, products).checkStatus).toBe("red");
    expect(run("Nhập kho 1 dịch vụ ép kính, vốn 0, giá khách 300k", false).ok).toBe(false);
  });
  it("3 đường Z Fold 6 cùng SKU/tồn 0->2 vàng thiếu giá khách; hủy không đổi; plan không tiền/quỹ", () => {
    const before = JSON.stringify(ds);
    const cmd = run("Nhập kho 2 pin Samsung Z Fold 6, vốn 380k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-SSZFOLD6", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000, checkStatus: "yellow" });
    expect(cmd.draft?.preview.price ?? 0).toBe(0);
    expect(cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).toContain("không đưa vào Giỏ thanh toán");
    expect(cmd.answer).not.toContain("Giỏ TT");
    expect(cmd.answer).not.toContain("Tổng giỏ nhập kho");
    const pv = buildExcelPreview([H, ["Z Fold 6", "Pin", "PIN-SSZFOLD6", 2, 380000, ""]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-SSZFOLD6", currentQty: 0, afterQty: 2, status: "valid", checkStatus: "yellow" });
    const form = validateImportRow({ name: "Z Fold 6", kind: "pin", sku: "PIN-SSZFOLD6", existingId: "pzfold6", importQty: 2, cost: 380000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-SSZFOLD6", afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(ds)).toBe(before);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
    expect(plan[0].price).toBe(0);
  });
});
