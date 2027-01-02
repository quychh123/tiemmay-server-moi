// CHECKER ĐỘC LẬP VÒNG 3 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 3 vòng + checker 2 vòng: model pm/promax dính, 5s,
// hãng Samsung/Oppo + tên ngắn (gốc vòng 1 chỉ sửa iPhone?), SL
// chữ/SL: xN/×N, model "thường", dịch vụ mới/vốn rác, Excel
// nhóm/cột/giá/tên lệch subset-superset/SKU định dạng/IMEI đã có,
// SL âm dạng chuỗi, 3 đường cùng dữ liệu, SALES, hủy không đổi.
// Kỳ vọng theo spec anh chốt; FAIL = NO-GO vòng 3. Ca mơ hồ thật
// (pin pro max/pin iPhone không số) phải liệt kê ứng viên.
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
  pin("p5s", "PIN-IP5S", "5s", 90000),
  pin("p11", "PIN-IP11", "11", 240000), pin("p11p", "PIN-IP11PRO", "11 pro", 270000),
  pin("p11prm", "PIN-IP11PRM", "11 prm", 285000),
  pin("p12", "PIN-IP12", "12", 280000), pin("p12p", "PIN-IP12PRO", "12 pro", 300000),
  pin("p13", "PIN-IP13", "13", 320000, 600000, 2), pin("p13prm", "PIN-IP13PRM", "13 prm", 325000, 650000, 3),
  pin("p14", "PIN-IP14", "14", 350000), pin("p14plus", "PIN-IP14PLUS", "14 plus", 360000),
  pin("p14prm", "PIN-IP14PRM", "14 prm", 380000, 700000, 1), pin("p15prm", "PIN-IP15PRM", "15 prm", 420000),
  pin("pxs", "PIN-IPXS", "XS", 200000), pin("pxsm", "PIN-IPXSM", "XSM", 220000),
  pin("pse22", "PIN-IPSE2022", "SE 2022", 160000),
  pin("pa04", "PIN-SSA04", "A04", 170000, 330000, 1),
  pin("pa16", "PIN-OPA16", "A16", 160000),
  P({ id: "mha04", sku: "MH-SSA04", name: "A04", kind: "linh_kien", cost: 500000, price: 900000, qty: 1 }),
  P({ id: "opa04", sku: "OP-SSA04", name: "A04", cost: 20000, price: 60000, qty: 5 }),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", cost: 25000, price: 79000, qty: 5 }),
  P({ id: "clxs", sku: "CL-IPXS", name: "XS", kind: "cuong_luc", cost: 30000, price: 99000, qty: 5 }),
  P({ id: "cap", sku: "CAP-TC", name: "Type-C", cost: 35000, price: 89000, qty: 10 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  P({ id: "phone1", sku: "350000000000077", imei: "350000000000077", name: "iPhone 16 128GB", kind: "may_iphone", cost: 16000000, price: 19000000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const H = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

describe("checker v3: model/viết tắt/hãng ngoài danh sách cũ", () => {
  it.each([
    ["Nhập kho 2 pin 14pm, vốn 380k", "PIN-IP14PRM"],
    ["Nhập kho 2 pin ip14pm, vốn 380k", "PIN-IP14PRM"],
    ["Nhập kho 2 pin 14promax, vốn 380k", "PIN-IP14PRM"],
    ["Nhập kho 2 pin 13promax, vốn 325k", "PIN-IP13PRM"],
    ["Nhập kho 2 pin 12pro, vốn 300k", "PIN-IP12PRO"],
    ["Nhập kho 2 pin 11pro, vốn 270k", "PIN-IP11PRO"],
    ["Nhập kho 2 pin xsmax, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 2 pin ipxsmax, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 2 pin ip se 2022, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin se 3, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin iPhone 5s, vốn 90k", "PIN-IP5S"],
    ["Nhập kho 2 pin ip5s, vốn 90k", "PIN-IP5S"],
    ["Nhập kho 2 pin 15pm, vốn 420k", "PIN-IP15PRM"],
    ["Nhập kho 2 pin iphone14prm, vốn 380k", "PIN-IP14PRM"],
    // Hãng khác iPhone + tên kho ngắn: cùng gốc vòng 1 (XS), không
    // được tự sinh SKU trùng khi món đã có (pin Samsung A04 là ca
    // thật của tiệm).
    ["Nhập kho 2 pin Samsung A04, vốn 170k", "PIN-SSA04"],
    ["Nhập kho 2 pin Samsung Galaxy A04, vốn 170k", "PIN-SSA04"],
    ["Nhập kho 2 pin Oppo A16, vốn 160k", "PIN-OPA16"],
    ["Nhập kho 1 màn hình Samsung A04, vốn 500k", "MH-SSA04"],
    ["Nhập kho 5 ốp lưng Samsung A04, vốn 20k", "OP-SSA04"],
    // Model thường = bản base, phân biệt Pro/Pro Max/Plus.
    ["Nhập kho 2 pin 11 thường, vốn 240k", "PIN-IP11"],
    ["Nhập kho 2 pin 12 thường, vốn 280k", "PIN-IP12"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("hỏi giá/bán pin 14pm + hỏi giá pin Samsung A04 đúng SKU; SALES không lộ vốn", () => {
    expect(run("Giá pin 14pm bao nhiêu").answer).toContain("PIN-IP14PRM");
    const sell = run("Bán 1 pin 14pm");
    expect(sell.ok).toBe(false);
    expect(sell.warnings.join(" ")).toContain("PIN-IP14PRM");
    expect(run("Giá pin Samsung A04 bao nhiêu").answer).toContain("PIN-SSA04");
    const s = run("Giá pin 14pm bao nhiêu", false);
    expect(s.answer).toContain("PIN-IP14PRM");
    expect(s.answer).not.toContain("380.000");
    expect(run("Nhập kho 2 pin Samsung A04, vốn 170k", false).ok).toBe(false);
  });
  it("mơ hồ thật (không số model): liệt kê ứng viên, không tự chọn/tạo nháp", () => {
    for (const cmd of ["Nhập kho 2 pin pro max, vốn 300k", "Nhập kho 2 pin iPhone, vốn 300k"]) {
      const r = run(cmd);
      expect(r.ok, cmd).toBe(false);
      expect(r.draft ?? null).toBeNull();
      expect(r.answer + r.warnings.join(" ")).toMatch(/ứng viên|chọn/);
    }
  });
});

describe("checker v3: SL dạng khác", () => {
  it.each([
    ["Nhập kho 2x pin XS, vốn 210k", 2],
    ["Nhập kho pin XS x 2, vốn 210k", 2],
    ["Nhập kho 02 pin XS, vốn 210k", 2],
    ["Nhập kho pin XS, số lượng 2 viên, vốn 210k", 2],
    ["Nhập kho pin XS X2, vốn 210k", 2],
    ["Nhập kho pin XS x02, vốn 210k", 2],
    ["Nhập kho pin XS ×2, vốn 210k", 2],
    ["Nhập kho pin XS, SL: x2, vốn 210k", 2],
    ["Nhập kho hai viên pin XS, vốn 210k", 2],
    ["Nhập kho một viên pin XS, vốn 210k", 1],
    ["Nhập kho ba viên pin XS, vốn 210k", 3],
  ])("%s -> PIN-IPXS qty %i", (cmd, qty) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.qty).toBe(qty);
  });
  it("SL chữ mười cáp Type-C qty 10 đúng SKU (kề bên phải giữ)", () => {
    const r = run("Nhập kho mười cáp Type-C, vốn 35k");
    expect(r.draft?.sku).toBe("CAP-TC");
    expect(r.draft?.qty).toBe(10);
  });
});

describe("checker v3: dịch vụ/hàng hóa vốn 0-trống-âm-rác câu lệnh", () => {
  it("dịch vụ mới chạy phần mềm vốn 0; dịch vụ đã có không ghi giá giữ giá cũ", () => {
    const a = run("Nhập kho dịch vụ chạy phần mềm, giá khách 150k");
    expect(a.ok, a.answer).toBe(true);
    expect(a.draft?.kind ?? a.draft?.preview?.kind).toBe("dich_vu");
    expect(a.draft?.cost ?? a.draft?.preview?.cost).toBe(0);
    const b = run("Nhập kho 1 vệ sinh máy");
    expect(b.ok, b.answer).toBe(true);
    expect(b.draft?.sku).toBe("DV-VS");
    expect(b.draft?.preview?.price ?? b.draft?.price).toBe(100000);
  });
  it("pin vốn 0/âm/rác + dịch vụ vốn rác: chặn, không nháp áp giá sai", () => {
    expect(run("Nhập kho 2 pin XS, vốn 0").ok).toBe(false);
    expect(run("Nhập kho 2 pin XS, vốn -210k").ok).toBe(false);
    expect(run("Nhập kho 2 pin XS, vốn abc").ok).toBe(false);
    expect(run("Nhập kho dịch vụ vệ sinh máy, vốn abc, giá khách 100k").ok).toBe(false);
    expect(run("Nhập kho -2 pin XS, vốn 210k").ok).toBe(false);
  });
});

describe("checker v3: Excel nhóm/cột/giá/tên/SKU/IMEI biến thể", () => {
  it.each([
    ["SL âm dạng chuỗi -2", ["XS", "Pin", "PIN-IPXS", "-2", 210000, ""]],
    ["tên XS Max lệch SKU XS (cả hai món đều có trong kho)", ["XS Max", "Pin", "PIN-IPXS", 2, 210000, ""]],
    ["tên Pin iPhone XS Max lệch SKU XS", ["Pin iPhone XS Max", "Pin", "PIN-IPXS", 2, 210000, ""]],
    ["tên XS lệch SKU XSM (cả hai món đều có)", ["XS", "Pin", "PIN-IPXSM", 2, 220000, ""]],
    ["tên 11 lệch SKU 11PRM (cả hai món đều có)", ["11", "Pin", "PIN-IP11PRM", 2, 285000, ""]],
    ["tên 11 Pro lệch SKU 11 (cả hai món đều có)", ["11 Pro", "Pin", "PIN-IP11", 2, 240000, ""]],
    ["nhóm Điện thoại lệch SKU pin", ["XS", "Điện thoại", "PIN-IPXS", 2, 210000, ""]],
    ["nhóm Khác + SKU đã có", ["XS", "Khác", "PIN-IPXS", 2, 210000, ""]],
    ["nhóm trống + mã mới", ["Pin 16", "", "PIN-IP16", 2, 400000, ""]],
    // Vòng 11: "liên hệ" là placeholder thiếu giá vàng theo chốt
    // checker vòng 10, không còn giá rác đỏ — ca đỏ giữ bằng rác thật.
    ["giá khách abc123 (rác thật, không phải trống)", ["XS", "Pin", "PIN-IPXS", 2, 210000, "abc123"]],
    ["dịch vụ giá khách rác", ["Vệ sinh loa", "Dịch vụ", "DV-VSL", 1, "-", "abc"]],
    ["IMEI đã có trong kho ghi có khoảng trắng", ["iPhone 16 128GB", "Điện thoại", "3500 0000 0000 077", 1, 16000000, 19000000]],
    ["SL lẻ 2,5", ["XS", "Pin", "PIN-IPXS", "2,5", 210000, ""]],
  ])("đỏ: %s — plan rỗng, không cộng tồn lặng", (_l, row) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
  it.each([
    ["nhóm Kính cường lực + CL đã có", ["XS", "Kính cường lực", "CL-IPXS", 5, 30000, 99000], "CL-IPXS"],
    ["nhóm Sửa chữa + dịch vụ đã có", ["Vệ sinh máy", "Sửa chữa", "DV-VS", 1, 0, 100000], "DV-VS"],
    ["nhóm trống + SKU đã có suy nhóm thật", ["XS", "", "PIN-IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["SKU gạch dưới PIN_IPXS khớp mã đã có", ["XS", "Pin", "PIN_IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["SKU dấu chấm PIN.IPXS khớp mã đã có", ["XS", "Pin", "PIN.IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["tên đầy đủ Pin iPhone XS + SKU XS không đỏ oan", ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["giá khách chưa có = trống vàng nhập được", ["XS", "Pin", "PIN-IPXS", 2, 210000, "chưa có"], "PIN-IPXS"],
  ])("hợp lệ: %s", (_l, row, sku) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.sku).toBe(sku);
  });
  it("cột biến thể 3 bộ tiêu đề + giá 210,000 + giá khách < giá gốc vàng", () => {
    for (const hdr of [
      ["Tên sản phẩm", "Danh mục", "Mã hàng", "Số lượng nhập", "Giá vốn", "Giá niêm yết"],
      ["Tên hàng", "Loại", "Mã SKU", "SL nhập", "Đơn giá nhập", "Đơn giá"],
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá mua vào", "Giá bán ra"],
    ]) {
      const pv = buildExcelPreview([hdr, ["XS", "Pin", "PIN-IPXS", 2, "210,000", 450000]], products,
        hdr.includes("Đơn giá") ? { 5: "price" } as any : {});
      expect(pv.rows[0].status, hdr.join("/")).toBe("valid");
      expect(pv.rows[0]).toMatchObject({ cost: 210000, price: 450000 });
    }
    const low = buildExcelPreview([H, ["XS", "Pin", "PIN-IPXS", 2, 210000, 150000]], products);
    expect(low.rows[0].status).toBe("valid");
    expect(low.rows[0].warnings.join(" ")).toMatch(/thấp hơn giá gốc/);
  });
  it("dòng trống giữa file bỏ qua; dòng tựa đề trên header thật được bỏ qua (luật mới 01/01/2027)", () => {
    const pv = buildExcelPreview([H, ["XS", "Pin", "PIN-IPXS", 2, 210000, ""], ["", "", "", "", "", ""], ["13 prm", "Pin", "PIN-IP13PRM", 1, 325000, 650000]], products);
    expect(pv.summary).toMatchObject({ totalRows: 2, validRows: 2, errorRows: 0 });
    // Anh chốt 01/01/2027 (file Danh-muc-pin-v2): dòng tiêu đề phía
    // trên header thật bị bỏ qua, không còn blocking/throw.
    const titled = buildExcelPreview([["BẢNG GIÁ NHẬP KHO", "", "", "", "", ""], H, ["XS", "Pin", "PIN-IPXS", 2, 210000, ""]], products);
    expect(titled.mappingCore.blocking).toBe(false);
    expect(titled.summary).toMatchObject({ totalRows: 1, validRows: 1 });
    expect(titled.skippedTitleLines).toEqual(["BẢNG GIÁ NHẬP KHO"]);
  });
});

describe("checker v3: 3 đường cùng dữ liệu + hủy/xác nhận", () => {
  it("Samsung A04 vốn 170k: câu lệnh/Excel/form cùng SKU PIN-SSA04 tồn 1->3", () => {
    const cmd = run("Nhập kho 2 pin Samsung A04, vốn 170k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-SSA04", currentQty: 1, importQty: 2, afterQty: 3, cost: 170000 });
    const pv = buildExcelPreview([H, ["A04", "Pin", "PIN-SSA04", 2, 170000, 330000]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-SSA04", currentQty: 1, afterQty: 3, status: "valid" });
    const form = validateImportRow({ name: "A04", kind: "pin", sku: "PIN-SSA04", existingId: "pa04", importQty: 2, cost: 170000, price: 330000 }, products);
    expect(form).toMatchObject({ sku: "PIN-SSA04", afterQty: 3, checkStatus: "green" });
  });
  it("mã mới thiếu giá khách 3 đường cùng vàng đúng câu spec", () => {
    const pv = buildExcelPreview([H, ["Pin 16", "Pin iPhone", "PIN-IP16", 2, 400000, ""]], products);
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Pin 16", kind: "pin", sku: "PIN-IP16", importQty: 2, cost: 400000, price: null }, products);
    expect(form.checkStatus).toBe("yellow");
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
  it("hủy/không xác nhận không đổi dataset; plan chỉ cộng tồn, không tiền/quỹ/đơn/nợ", () => {
    const before = JSON.stringify(ds);
    run("Nhập kho 2 pin Samsung A04, vốn 170k");
    const pv = buildExcelPreview([H, ["XS", "Pin", "PIN-IPXS", 2, 210000, ""]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(ds)).toBe(before);
    expect(plan).toHaveLength(1);
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
    expect(plan[0].qty).toBe(2);
  });
});
