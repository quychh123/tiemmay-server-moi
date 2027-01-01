// CHECKER ĐỘC LẬP VÒNG 8 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 8 vòng + checker 7 vòng: biến thể kề 4 họ vòng 7
// (hai chấm ngăn SL mọi vị trí + dấu |/•, Excel hai/ba cột SL
// giao-thực nhận-đã nhận-thực nhập + cột nhập trống/0, nhóm chứa
// danh từ đúng món mọi nhóm + lệch ngược, dịch vụ thay/sửa mọi
// linh kiện kể cả thay pin iPhone XS không cướp SKU pin), hãng/
// model mới (S25 FE/Z Fold 7/Find X9/X300/Redmi Note 15/POCO F7/
// Magic 8/Pixel 10 Pro/Xiaomi 15T/OnePlus 15/Nothing 3/iQOO 15),
// Excel tên/SKU/nhóm/giá biến thể, 3 đường, SALES, hủy không đổi.
// Kỳ vọng spec: món đã có khớp SKU thật không tự sinh trùng; lặng
// sai SKU/SL/tiền/tồn, đỏ oan = FAIL; mơ hồ thật đúng hoặc chặn
// hỏi rõ đều đạt. Đồng nghĩa nhân tạo ngoài nghiệp vụ không đưa
// vào probe (ghi rõ: không bỏ qua ca nghiệp vụ thật nào).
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
  pin("ps25fe", "PIN-SSS25FE", "S25 FE", 380000),
  pin("pzfold7", "PIN-SSZFOLD7", "Z Fold 7", 420000),
  pin("pfindx9", "PIN-OPFINDX9", "Find X9", 430000),
  pin("px300", "PIN-VVX300", "X300", 450000),
  pin("prm15", "PIN-REALME15", "15", 250000),
  pin("pnote15", "PIN-XMNOTE15", "Note 15", 260000),
  pin("pf7", "PIN-XMF7", "F7", 340000),
  pin("pmagic8", "PIN-HNMAGIC8", "Magic 8", 460000),
  pin("ppix10pro", "PIN-PIXEL10PRO", "10 Pro", 480000),
  pin("pxm15t", "PIN-XM15T", "15T", 390000),
  pin("pop15", "PIN-ONEPLUS15", "15", 470000),
  pin("pnothing3", "PIN-NOTHING3", "Phone 3", 400000),
  pin("piqoo15", "PIN-IQOO15", "15", 460000),
  pin("pspark40", "PIN-TCSPARK40", "Spark 40", 180000),
  pin("phot60", "PIN-INFINIXHOT60", "Hot 60", 190000),
  pin("pg86", "PIN-MOTOG86", "G86", 240000),
  P({ id: "mhxs", sku: "MH-IPXS", name: "Màn XS", kind: "linh_kien", cost: 1200000, price: 1800000, qty: 1 }),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "clxs", sku: "CL-IPXS", name: "XS", kind: "cuong_luc", cost: 20000, price: 60000, qty: 9 }),
  P({ id: "cap", sku: "CAP-TC", name: "Type-C", cost: 35000, price: 89000, qty: 10 }),
  P({ id: "loa", sku: "LOA-IPXS", name: "Loa XS", kind: "linh_kien", cost: 90000, price: 180000, qty: 2 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v8: hãng/model mới ngoài danh sách cũ", () => {
  it.each([
    ["Nhập kho 2 pin Samsung S25 FE, vốn 380k", "PIN-SSS25FE"],
    ["Nhập kho 2 pin Galaxy Z Fold 7, vốn 420k", "PIN-SSZFOLD7"],
    ["Nhập kho 2 pin Z Fold 7, vốn 420k", "PIN-SSZFOLD7"],
    ["Nhập kho 2 pin Oppo Find X9, vốn 430k", "PIN-OPFINDX9"],
    ["Nhập kho 2 pin Vivo X300, vốn 450k", "PIN-VVX300"],
    ["Nhập kho 2 pin Realme 15, vốn 250k", "PIN-REALME15"],
    ["Nhập kho 2 pin Redmi Note 15, vốn 260k", "PIN-XMNOTE15"],
    ["Nhập kho 2 pin Xiaomi Note 15, vốn 260k", "PIN-XMNOTE15"],
    ["Nhập kho 2 pin POCO F7, vốn 340k", "PIN-XMF7"],
    ["Nhập kho 2 pin Honor Magic 8, vốn 460k", "PIN-HNMAGIC8"],
    ["Nhập kho 2 pin Pixel 10 Pro, vốn 480k", "PIN-PIXEL10PRO"],
    ["Nhập kho 2 pin Google Pixel 10 Pro, vốn 480k", "PIN-PIXEL10PRO"],
    ["Nhập kho 2 pin Xiaomi 15T, vốn 390k", "PIN-XM15T"],
    ["Nhập kho 2 pin OnePlus 15, vốn 470k", "PIN-ONEPLUS15"],
    ["Nhập kho 2 pin Nothing Phone 3, vốn 400k", "PIN-NOTHING3"],
    ["Nhập kho 2 pin iQOO 15, vốn 460k", "PIN-IQOO15"],
    ["Nhập kho 2 pin Tecno Spark 40, vốn 180k", "PIN-TCSPARK40"],
    ["Nhập kho 2 pin Infinix Hot 60, vốn 190k", "PIN-INFINIXHOT60"],
    ["Nhập kho 2 pin Moto G86, vốn 240k", "PIN-MOTOG86"],
    ["Nhập kho 2 pin Motorola G86, vốn 240k", "PIN-MOTOG86"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung S25, vốn 380k", "PIN-SSS25FE"],
      ["Nhập kho 2 pin Pixel 10, vốn 480k", "PIN-PIXEL10PRO"],
      ["Nhập kho 2 pin Redmi Note 15 Pro, vốn 260k", "PIN-XMNOTE15"],
      ["Nhập kho 2 pin Oppo F7, vốn 340k", "PIN-XMF7"],
      ["Nhập kho 2 pin Xiaomi 15, vốn 390k", "PIN-XM15T"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá/bán/phiếu model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin POCO F7 bao nhiêu").answer).toContain("PIN-XMF7");
    expect(run("Giá pin Pixel 10 Pro bao nhiêu").answer).toContain("PIN-PIXEL10PRO");
    const sales = run("Giá pin POCO F7 bao nhiêu", false);
    expect(sales.answer).toContain("PIN-XMF7");
    expect(sales.answer).not.toContain("340.000");
    expect(run("Nhập kho 2 pin POCO F7, vốn 340k", false).ok).toBe(false);
  });
});

describe("checker v8: hai chấm ngăn SL + dấu phân đoạn kề", () => {
  it.each([
    "Nhập kho pin XS : hai viên, vốn 210k",
    "Nhập kho pin XS:hai viên, vốn 210k",
    "Nhập kho: pin XS: hai viên, vốn: 210k",
    "Nhập kho pin XS: SL hai viên, vốn 210k",
    "Nhập kho pin XS: số lượng hai, vốn 210k",
    "Nhập kho hai viên: pin XS, vốn 210k",
    "Nhập kho pin XS: một cặp, vốn 210k",
    "Nhập kho pin XS | hai viên, vốn 210k",
    "Nhập kho pin XS • hai viên, vốn 210k",
    "Nhập kho pin XS · hai viên, vốn 210k",
  ])("%s -> PIN-IPXS qty 2 tổng 420.000", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(2);
    expect(r.answer).toContain("420.000");
    expect(r.answer).not.toContain("tự sinh");
  });
});

describe("checker v8: Excel hai/ba cột SL + cột nhập trống/0", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["SL giao hàng", "SL đặt hàng"],
    ["SL thực nhận", "SL đặt hàng"],
    ["SL đã nhận", "SL mua"],
    ["Số lượng thực nhập", "SL đặt hàng"],
    ["SL nhập thực tế", "SL kế hoạch"],
    ["SL hàng giao", "SL đặt mua"],
  ])("cột %s=2 thắng %s=5, cảnh báo hai cột, plan cộng 2", (realCol, planCol) => {
    const pv = buildExcelPreview([H([planCol, realCol]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].status, `${realCol}/${planCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("ba cột đặt 5 + nhập 2 + tồn 99 -> nhập 2, cảnh báo, tồn chỉ đối chiếu", () => {
    const pv = buildExcelPreview([H(["SL đặt hàng", "Tồn hiện tại", "SL nhập kho"]), ["XS", "Pin", "PIN-IPXS", 5, 99, 2, 210000]], products);
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("hai cột nhập thật lệch nhau (nhập kho 2 + nhận hàng 3) cảnh báo vàng, không lặng", () => {
    const pv = buildExcelPreview([H(["SL nhập kho", "SL nhận hàng"]), ["XS", "Pin", "PIN-IPXS", 2, 3, 210000]], products);
    expect(pv.rows[0].status).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
  });
  it("cột SL nhập trống + SL đặt 5: không lặng valid cộng 5 không cảnh báo", () => {
    const pv = buildExcelPreview([H(["SL đặt hàng", "SL nhập kho"]), ["XS", "Pin", "PIN-IPXS", 5, "", 210000]], products);
    const silent = pv.rows[0].status === "valid" && pv.rows[0].importQty === 5 && pv.rows[0].warnings.length === 0;
    expect(silent, JSON.stringify(pv.rows[0])).toBe(false);
  });
  it("cột SL nhập 0 + SL đặt 5: đỏ SL 0, không lặng lấy 5", () => {
    const pv = buildExcelPreview([H(["SL đặt hàng", "SL nhập kho"]), ["XS", "Pin", "PIN-IPXS", 5, 0, 210000]], products);
    expect(pv.rows[0].status).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toEqual([]);
  });
});

describe("checker v8: nhóm chứa danh từ đúng món mọi nhóm + lệch ngược", () => {
  const H = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"];
  it.each([
    ["XS", "Linh kiện pin", "PIN-IPXS", 210000],
    ["XS", "Phụ kiện pin", "PIN-IPXS", 210000],
    ["Màn XS", "Linh kiện màn hình", "MH-IPXS", 1200000],
    ["XS", "Phụ kiện cường lực", "CL-IPXS", 20000],
    ["XS", "Linh kiện cường lực", "CL-IPXS", 20000],
    ["XS", "Phụ kiện ốp lưng", "OP-IPXS", 30000],
    ["Type-C", "Phụ kiện cáp sạc", "CAP-TC", 35000],
    ["Loa XS", "Linh kiện loa", "LOA-IPXS", 90000],
  ])("nhóm %s + %s hợp lệ không đỏ oan", (name, group, sku, cost) => {
    const pv = buildExcelPreview([H, [name, group, sku, 2, cost]], products);
    expect(pv.rows[0].status, `${group}/${sku} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
  });
  it.each([
    ["Màn XS", "Linh kiện pin", "MH-IPXS", 1200000],
    ["XS", "Phụ kiện pin", "OP-IPXS", 30000],
    ["XS", "Linh kiện cường lực", "PIN-IPXS", 210000],
    ["XS", "Linh kiện màn hình", "PIN-IPXS", 210000],
  ])("nhóm lệch thật %s + %s đỏ plan rỗng", (name, group, sku, cost) => {
    const pv = buildExcelPreview([H, [name, group, sku, 2, cost]], products);
    expect(pv.rows[0].status, `${group}/${sku} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toEqual([]);
  });
});

describe("checker v8: dịch vụ thay/sửa mọi linh kiện vốn 0", () => {
  it.each([
    "Nhập kho 1 dịch vụ thay màn hình, vốn 0, giá khách 300k",
    "Nhập kho 1 dịch vụ thay loa trong, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ thay chân sạc, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ sửa Face ID, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ thay lưng, vốn 50k, giá khách 250k",
    "Nhập kho dịch vụ sửa main, giá khách 500k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU linh kiện/ốp", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS", "MH-IPXS", "LOA-IPXS", "CL-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ thay pin iPhone XS không cướp PIN-IPXS cộng tồn lặng", () => {
    const r = run("Nhập kho 1 dịch vụ thay pin iPhone XS, vốn 0, giá khách 450k");
    const silentPin = r.ok && r.draft?.sku === "PIN-IPXS" && r.draft?.existingProductId;
    expect(silentPin, `${r.answer} :: ${r.warnings.join(";")}`).toBeFalsy();
    if (r.ok) expect(r.answer).toContain("Bản nháp kho");
  });
  it("dịch vụ vốn âm/rác chặn; SALES nhập dịch vụ chặn ADMIN", () => {
    expect(run("Nhập kho 1 dịch vụ thay lưng, vốn -50k, giá khách 250k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ thay lưng, vốn abc, giá khách 250k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ thay lưng, vốn 0, giá khách 250k", false).ok).toBe(false);
  });
});

describe("checker v8: Excel biến thể + 3 đường + hủy", () => {
  it("SKU thường khoảng trắng + giá VNĐ + thiếu giá khách vàng đúng câu", () => {
    const pv = buildExcelPreview(
      [["Tên hàng", "Nhóm", "Mã hàng", "SL nhập kho", "Đơn giá nhập"],
       ["Pin iPhone XS", "Pin", " pin ipxs ", 2, "210.000 VNĐ"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].checkStatus).toBe("yellow");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
  it("3 đường cùng XS vốn 210k: câu lệnh/Excel/form cùng SKU tồn 0->2 vàng", () => {
    const cmd = run("Nhập kho pin XS: hai viên, vốn 210k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000, checkStatus: "yellow" });
    const form = validateImportRow({ name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs", importQty: 2, cost: 210000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("không đưa vào Giỏ thanh toán");
  });
  it("hủy/parse không đổi dataset", () => {
    const before = JSON.stringify(products);
    run("Nhập kho pin XS: hai viên, vốn 210k");
    run("Nhập kho 1 dịch vụ thay lưng, vốn 0, giá khách 250k");
    buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    expect(JSON.stringify(products)).toBe(before);
  });
});
