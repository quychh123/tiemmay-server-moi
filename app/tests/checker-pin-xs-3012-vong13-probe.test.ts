// CHECKER ĐỘC LẬP VÒNG 13 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 13 vòng + checker 12 vòng, nghiệp vụ thật: model
// gập/dòng mới (Z Fold7/Mix Flip/Find N5/Magic V5/Turbo 4/POCO F7/
// iQOO 13/Nothing Phone 3/A07/Reno 14), SL ngoặc tròn/chiếc/SL chữ,
// Excel cột Units/Items/Hàng về-đi/Nhận-Giao/Stock in-out/Inward-
// Outward + chỉ cột hàng lỗi/hỏng/defective/damaged/mất mát, cột
// giá RRP/SRP/Retail/Suggested/Giá đề xuất-khuyến nghị, placeholder
// chưa niêm yết/chưa xác định/đang chờ báo giá/giá thỏa thuận/call
// for price/TBD, biến thể zin-vs-clone hai chiều/OEM/copy/hàng lô/
// nhóm Pin clone/câu lệnh clone mã rõ, dung lượng máy lệch, dịch vụ
// sao lưu-chuyển dữ liệu/mở khóa, 3 đường, SALES, hủy/xác nhận.
// Kỳ vọng spec: món đã có khớp SKU thật không tự sinh trùng; lặng
// sai SKU/SL/tiền/tồn, đỏ oan = FAIL; mơ hồ thật đúng hoặc chặn
// hỏi rõ/liệt kê ứng viên đều đạt. Đồng nghĩa nhân tạo ngoài
// nghiệp vụ không đưa vào probe (ghi rõ: không bỏ qua ca nghiệp
// vụ thật nào trong probe).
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
  pin("pxszin", "PIN-IP12-ZIN", "12 zin", 280000, 550000, 2),
  pin("pzfold7", "PIN-SSZFOLD7", "Z Fold7", 450000),
  pin("pmixflip", "PIN-XMMIXFLIP", "Mix Flip", 380000),
  pin("pfindn5", "PIN-OPFINDN5", "Find N5", 420000),
  pin("pmagicv5", "PIN-HNMAGICV5", "Magic V5", 440000),
  pin("pturbo4", "PIN-XMTURBO4", "Turbo 4", 260000),
  pin("ppocof7", "PIN-XMF7", "F7", 300000),
  pin("piqoo13", "PIN-IQOO13", "13", 340000),
  pin("pnothing3", "PIN-NOTHING3", "Phone 3", 320000),
  pin("pa07", "PIN-SSA07", "A07", 130000),
  pin("preno14", "PIN-OPRENO14", "Reno 14", 290000),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "dt128", sku: "350000000000128", name: "iPhone 13 128GB", kind: "may_iphone", imei: "350000000000128", cost: 9000000, price: 11000000, qty: 1 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const qtyOf = (r: any) => r.draft?.qty ?? r.draft?.preview?.importQty;

describe("checker v13: model gập/dòng mới chưa từng test", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy Z Fold7, vốn 450k", "PIN-SSZFOLD7"],
    ["Nhập kho 2 pin Xiaomi Mix Flip, vốn 380k", "PIN-XMMIXFLIP"],
    ["Nhập kho 2 pin Oppo Find N5, vốn 420k", "PIN-OPFINDN5"],
    ["Nhập kho 2 pin Honor Magic V5, vốn 440k", "PIN-HNMAGICV5"],
    ["Nhập kho 2 pin Redmi Turbo 4, vốn 260k", "PIN-XMTURBO4"],
    ["Nhập kho 2 pin POCO F7, vốn 300k", "PIN-XMF7"],
    ["Nhập kho 2 pin iQOO 13, vốn 340k", "PIN-IQOO13"],
    ["Nhập kho 2 pin Nothing Phone 3, vốn 320k", "PIN-NOTHING3"],
    ["Nhập kho 2 pin Samsung Galaxy A07, vốn 130k", "PIN-SSA07"],
    ["Nhập kho 2 pin Oppo Reno 14, vốn 290k", "PIN-OPRENO14"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it.each([
    ["Nhập kho pin Samsung Galaxy Z Fold7 hai viên, vốn 450k", "PIN-SSZFOLD7", 2, "900.000"],
    ["Nhập kho pin POCO F7 x2, vốn 300k", "PIN-XMF7", 2, "600.000"],
    ["Nhập kho pin Oppo Reno 14 ba viên, vốn 290k", "PIN-OPRENO14", 3, "870.000"],
  ])("SL sau món model mới %s -> qty/tổng đúng", (cmd, sku, q, total) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(qtyOf(r)).toBe(q);
    expect(r.answer).toContain(total);
  });
  it("subset/lệch hãng model mới không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy Z Fold6, vốn 450k", "PIN-SSZFOLD7"],
      ["Nhập kho 2 pin POCO F6, vốn 300k", "PIN-XMF7"],
      ["Nhập kho 2 pin Oppo Reno 13, vốn 290k", "PIN-OPRENO14"],
      ["Nhập kho 2 pin Vivo Reno 14, vốn 290k", "PIN-OPRENO14"],
      ["Nhập kho 2 pin Samsung A17, vốn 130k", "PIN-SSA07"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá/phiếu model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin POCO F7 bao nhiêu").answer).toContain("PIN-XMF7");
    expect(run("Giá pin Oppo Reno 14 bao nhiêu").answer).toContain("PIN-OPRENO14");
    const sales = run("Giá pin POCO F7 bao nhiêu", false);
    expect(sales.answer).toContain("PIN-XMF7");
    expect(sales.answer).not.toContain("300.000");
    expect(run("Nhập kho 2 pin POCO F7, vốn 300k", false).ok).toBe(false);
    const ticket = run("Tạo phiếu thay pin POCO F7 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-XMF7");
  });
});

describe("checker v13: SL ngoặc/chiếc/chữ biến thể", () => {
  it.each([
    "Nhập kho pin XS (2 viên), vốn 210k",
    "Nhập kho pin XS, SL hai viên, vốn 210k",
    "Nhập kho hai chiếc pin XS, vốn 210k",
    "Nhập kho pin XS hai chiếc, vốn 210k",
    "Nhập kho pin XS, số lượng: hai, vốn 210k",
    "Nhập kho 2 chiếc pin XS, vốn 210k",
  ])("SL %s: qty 2 SKU thật hoặc chặn rõ, cấm qty lặng sai/tự sinh", (cmd) => {
    const r = run(cmd);
    if (r.ok) {
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
      expect(r.draft?.existingProductId, `${cmd} :: ${r.answer}`).toBeTruthy();
      expect(qtyOf(r), `${cmd} :: ${r.answer}`).toBe(2);
      expect(r.answer, `${cmd} :: ${r.answer}`).toContain("420.000");
    }
  });
});

describe("checker v13: Excel cột vào/ra họ mới + chỉ cột lỗi/hỏng", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Units received", "Units issued"],
    ["Items in", "Items out"],
    ["Hàng về", "Hàng đi"],
    ["Nhận hàng", "Giao hàng"],
    ["Stock in", "Stock out"],
    ["Inward quantity", "Outward quantity"],
    ["Goods in", "Goods out"],
    ["Nhập hàng", "Xuất hàng"],
  ])("cột %s=2 thắng %s=5, cảnh báo hai cột, plan cộng 2", (realCol, altCol) => {
    const pv = buildExcelPreview([H([altCol, realCol]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].status, `${realCol}/${altCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty, `${realCol}/${altCol}`).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("chỉ có cột hàng lỗi/hỏng/defective/damaged/mất mát: chặn chưa nhập gì", () => {
    for (const col of ["SL hàng lỗi", "Hàng hỏng", "Defective quantity", "Damaged quantity", "SL mất mát", "SL hàng hỏng"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col).toThrow(/thiếu cột|Chưa nhập gì/);
    }
  });
});

describe("checker v13: Excel cột giá/placeholder biến thể mới", () => {
  it.each([
    ["Giá gốc", "RRP"],
    ["Giá gốc", "SRP"],
    ["Giá gốc", "Retail price"],
    ["Giá gốc", "Suggested retail price"],
    ["Giá gốc", "Giá đề xuất"],
    ["Giá gốc", "Giá khuyến nghị"],
    ["Giá gốc", "Retail amount"],
  ])("cột %s + %s: vốn/giá khách đúng, giữ giá cũ khi chưa Cập nhật", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].cost, `${costCol} :: ${pv.rows[0].issues.join(";")}`).toBe(210000);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    expect(planExcelImport(pv, products, { updatePrice: true })[0]).toMatchObject({ cost: 210000, price: 450000 });
  });
  it.each(["chưa niêm yết", "chưa xác định", "đang chờ báo giá", "giá thỏa thuận", "call for price", "TBD", "liên hệ báo giá", "giá theo thời điểm"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("giá rác thật vẫn đỏ", () => {
    for (const bad of ["abc", "giá tốt 450k5", "theo thị trường 123"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
    }
  });
});

describe("checker v13: biến thể zin/clone/OEM/lô lệch SKU hai chiều", () => {
  const row = (name: string, group: string, sku: string) =>
    buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, group, sku, 2, 210000]], products).rows[0];
  it.each([
    ["XS clone", "Pin", "PIN-IPXS"],
    ["XS zin", "Pin", "PIN-IPXS"],
    ["12 clone", "Pin", "PIN-IP12-ZIN"],
    ["XS OEM", "Pin", "PIN-IPXS"],
    ["XS copy", "Pin", "PIN-IPXS"],
    ["XS hàng lô", "Pin", "PIN-IPXS"],
    ["XS", "Pin clone", "PIN-IPXS"],
  ])("tên/nhóm %s/%s + %s: đỏ hoặc cảnh báo biến thể rõ, cấm cộng tồn lặng", (name, group, sku) => {
    const r = row(name, group, sku);
    if (r.status === "valid") {
      expect(r.warnings.join(" "), `${name}/${group}/${sku} :: ${r.issues.join(";")}`).toMatch(/clone|zin|biến thể|lệch|kiểm tra/i);
    }
  });
  it("đúng biến thể zin + SKU zin không đỏ oan", () => {
    const r = row("12 zin", "Pin", "PIN-IP12-ZIN");
    expect(r.status, r.issues.join(";")).toBe("valid");
    expect(r.sku).toBe("PIN-IP12-ZIN");
  });
  it("câu lệnh ghi rõ mã + clone lệch: chặn/cảnh báo, cấm ok lặng", () => {
    const r = run("Nhập kho 2 pin XS clone mã PIN-IPXS, vốn 150k");
    if (r.ok) {
      expect((r.warnings.join(" ") + r.answer), r.answer).toMatch(/clone|biến thể|lệch|kiểm tra/i);
    }
  });
  it("dung lượng máy lệch tên/SKU không cộng lặng", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["iPhone 13 256GB", "Điện thoại", "350000000000128", 1, 9500000]], products);
    if (pv.rows[0].status === "valid") {
      expect(pv.rows[0].warnings.join(" "), pv.rows[0].issues.join(";")).toMatch(/256|128|lệch|kiểm tra/i);
    }
  });
});

describe("checker v13: dịch vụ mới + 3 đường + SALES + hủy", () => {
  it.each([
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ mở khóa máy, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ dán PPF mặt sau, vốn 0, giá khách 120k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/ốp", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ vốn rác đỏ Excel+form; vốn 0 hợp lệ", () => {
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Sao lưu dữ liệu", "Dịch vụ", "DV-SLDL", 1, "abc", 100000]], products);
    expect(pvBad.rows[0].status).toBe("error");
    const form = validateImportRow({ name: "Sao lưu dữ liệu", kind: "dich_vu", sku: "DV-SLDL", importQty: 1, cost: 0, price: null }, products);
    expect(form.checkStatus).not.toBe("red");
    const formBad = validateImportRow({ name: "Sao lưu dữ liệu", kind: "dich_vu", sku: "DV-SLDL", importQty: 1, cost: -5, price: null }, products);
    expect(formBad.checkStatus).toBe("red");
  });
  it("3 đường cùng POCO F7 vốn 300k: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run("Nhập kho pin POCO F7 x2, vốn 300k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-XMF7", currentQty: 0, importQty: 2, afterQty: 2, cost: 300000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Units received", "Giá gốc", "RRP"],
      ["F7", "Pin", "PIN-XMF7", 2, 300000, "chưa niêm yết"]], products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-XMF7", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "F7", kind: "pin", sku: "PIN-XMF7", existingId: "ppocof7", importQty: 2, cost: 300000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-XMF7", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("Bản nháp kho");
  });
  it("SALES nhập F7 chặn ADMIN; hủy/parse không đổi dataset; plan không trường tiền/quỹ/đơn/nợ", () => {
    expect(run("Nhập kho pin POCO F7 x2, vốn 300k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    run("Nhập kho pin POCO F7 x2, vốn 300k");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Units received", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(products)).toBe(before);
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});
