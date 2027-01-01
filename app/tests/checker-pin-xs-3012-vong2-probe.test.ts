// CHECKER ĐỘC LẬP VÒNG 2 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder vòng 1+2: SE2/SE3 + đời SE, plus dính/tách (6s+/ip8+),
// viết tắt tách chữ, x2 có dấu phẩy, dịch vụ vốn 0 ghi rõ 3 đường,
// Excel nhóm ghi lệch dạng lạ/cột-giá rác/trùng IMEI khác định dạng/
// tên lệch SKU, 3 đường cùng dữ liệu, SALES, hủy không đổi, xác nhận
// chỉ cộng tồn. Kỳ vọng theo spec anh chốt; FAIL = NO-GO vòng 2.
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
  pin("p6", "PIN-IP6", "6"), pin("p6s", "PIN-IP6S", "6s"),
  pin("p6p", "PIN-IP6PLUS", "6 plus"), pin("p6sp", "PIN-IP6SPLUS", "6s plus"),
  pin("p7p", "PIN-IP7PLUS", "7 plus"), pin("p8p", "PIN-IP8PLUS", "8 plus"),
  pin("pxr", "PIN-IPXR", "XR"), pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("pxsm", "PIN-IPXSM", "XSM"),
  pin("pse", "PIN-IPSE", "SE", 140000),
  pin("pse20", "PIN-IPSE2020", "SE 2020", 150000),
  pin("pse22", "PIN-IPSE2022", "SE 2022", 160000),
  pin("p12m", "PIN-IP12MINI", "12 mini"),
  pin("p13prm", "PIN-IP13PRM", "13 prm", 325000, 650000, 3),
  P({ id: "opse", sku: "OP-IPSE", name: "SE", cost: 25000, price: 79000, qty: 5 }),
  P({ id: "cl12m", sku: "CL-IP12MINI", name: "12 mini", kind: "cuong_luc", cost: 30000, price: 99000, qty: 5 }),
  P({ id: "mhse22", sku: "MH-IPSE2022", name: "SE 2022", kind: "linh_kien", cost: 700000, price: 1200000, qty: 1 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const H = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

describe("checker v2: model/viết tắt lạ ngoài danh sách builder", () => {
  it.each([
    ["Nhập kho 2 pin iPhone 6s Plus, vốn 110k", "PIN-IP6SPLUS"],
    ["Nhập kho 2 pin 6s+, vốn 110k", "PIN-IP6SPLUS"],
    ["Nhập kho 2 pin ip6splus, vốn 110k", "PIN-IP6SPLUS"],
    ["Nhập kho 2 pin ip8+, vốn 155k", "PIN-IP8PLUS"],
    ["Nhập kho 2 pin iPhone XR, vốn 180k", "PIN-IPXR"],
    ["Nhập kho 2 pin ip xr, vốn 180k", "PIN-IPXR"],
    ["Nhập kho 2 pin iPhone SE 2020, vốn 150k", "PIN-IPSE2020"],
    ["Nhập kho 2 pin SE2, vốn 150k", "PIN-IPSE2020"],
    ["Nhập kho 2 pin SE3, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin ipse2022, vốn 160k", "PIN-IPSE2022"],
    ["Nhập kho 2 pin 13pm, vốn 325k", "PIN-IP13PRM"],
    ["Nhập kho 2 pin xs m, vốn 220k", "PIN-IPXSM"],
    ["Nhập kho 5 ốp lưng iPhone SE, vốn 25k", "OP-IPSE"],
    ["Nhập kho 5 cường lực iPhone 12 mini, vốn 30k", "CL-IP12MINI"],
    ["Nhập kho 1 màn hình iPhone SE 2022, vốn 700k", "MH-IPSE2022"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("x2 có dấu phẩy: SL đúng 2, không lặng nhập 1", () => {
    const r = run("Nhập kho pin XS x2, vốn 210k");
    expect(r.ok, r.answer).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.qty).toBe(2);
  });
  it("hai món trong 1 câu: chặn hỏi rõ, không lặng nhập 1 món", () => {
    const r = run("Nhập kho 2 pin XS vốn 210k và 3 pin 11prm vốn 285k");
    expect(r.ok).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
  it("SALES: nhập dịch vụ chặn ADMIN, hỏi giá SE 2022 không lộ vốn", () => {
    expect(run("Nhập kho 1 vệ sinh máy, giá khách 100k", false).ok).toBe(false);
    const q = run("Giá pin iPhone SE 2022 bao nhiêu", false);
    expect(q.answer).toContain("PIN-IPSE2022");
    expect(q.answer).not.toContain("160.000");
  });
});

describe("checker v2: dịch vụ vốn 0/trống/âm — 3 đường", () => {
  it("câu lệnh dịch vụ đã có vốn 0 ghi rõ 0: vào Bản nháp kho", () => {
    const r = run("Nhập kho 1 vệ sinh máy, vốn 0, giá khách 100k");
    expect(r.ok, `${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("DV-VS");
    expect(r.draft?.cost).toBe(0);
  });
  it("câu lệnh dịch vụ MỚI vốn 0: nháp dịch vụ, không chặn residual", () => {
    const r = run("Nhập kho dịch vụ vệ sinh loa, giá khách 80k");
    expect(r.ok, `${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.kind ?? r.draft?.preview?.kind).toBe("dich_vu");
    expect(r.draft?.cost ?? r.draft?.preview?.cost).toBe(0);
  });
  it("Excel + form dịch vụ vốn 0/trống hợp lệ, vốn âm đỏ", () => {
    const pv = buildExcelPreview([H, ["Vệ sinh loa", "Dịch vụ", "DV-VSL", 1, 0, 80000]], products);
    expect(pv.rows[0].status).toBe("valid");
    expect(validateImportRow({ name: "Vệ sinh loa", kind: "dich_vu", sku: "DV-VSL", importQty: 1, cost: null, price: 80000, skuAutoGenerate: true }, products).checkStatus).not.toBe("red");
    expect(validateImportRow({ name: "Vệ sinh máy", kind: "dich_vu", sku: "DV-VS", existingId: "vs", importQty: 1, cost: -10000, price: 100000 }, products).checkStatus).toBe("red");
    const neg = buildExcelPreview([H, ["Vệ sinh máy", "Dịch vụ", "DV-VS", 1, -10000, 100000]], products);
    expect(neg.rows[0].status).toBe("error");
  });
  it("hàng hóa thường vốn 0/trống vẫn đỏ (pin/cường lực/SIM mã mới)", () => {
    for (const v of [
      { name: "Pin 16", kind: "pin" as const, sku: "PIN-IP16", importQty: 2, cost: 0, price: null },
      { name: "13 prm", kind: "cuong_luc" as const, sku: "CL-X", importQty: 5, cost: 0, price: 99000 },
      { name: "SIM Viettel", kind: "sim" as const, sku: "SIM-VT", importQty: 5, cost: null, price: 50000 },
    ]) expect(validateImportRow(v, products).checkStatus).toBe("red");
  });
});

describe("checker v2: Excel nhóm/tên/giá/IMEI biến thể", () => {
  it.each([
    ["nhóm Ốp lưng lệch SKU pin", ["XS", "Ốp lưng", "PIN-IPXS", 2, 210000, ""]],
    ["nhóm Máy lệch SKU pin", ["XS", "Máy", "PIN-IPXS", 2, 210000, ""]],
    ["giá khách ghi chữ rác", ["XS", "Pin", "PIN-IPXS", 2, 210000, "abc"]],
    ["giá gốc ghi chữ rác (SKU đã có)", ["XS", "Pin", "PIN-IPXS", 2, "abc", ""]],
  ])("đỏ: %s — không cộng tồn lặng", (_l, row) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
  it("nhóm Pin iPhone mã mới: nhận diện được, thiếu giá khách vàng nhập được", () => {
    const pv = buildExcelPreview([H, ["Pin 16", "Pin iPhone", "PIN-IP16", 2, 400000, ""]], products);
    expect(pv.rows[0].status).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
  it("tên 13 prm lệch SKU pin XS: đỏ hoặc cảnh báo lệch tên, không lặng cộng tồn XS", () => {
    const pv = buildExcelPreview([H, ["13 prm", "Pin", "PIN-IPXS", 2, 210000, ""]], products);
    const flagged = pv.rows[0].status === "error"
      || pv.rows[0].warnings.join(" ").match(/lệch|không khớp|kiểm tra/i);
    expect(flagged, JSON.stringify(pv.rows[0])).toBeTruthy();
  });
  it("trùng IMEI khác định dạng (có khoảng trắng): đỏ, plan không 2 máy cùng IMEI", () => {
    const pv = buildExcelPreview([H,
      ["iPhone 16 128GB", "Điện thoại", "3500 0000 0000 099", 1, 16000000, 19000000],
      ["iPhone 16 128GB", "Điện thoại", "350000000000099", 1, 16000000, 19000000],
    ], products);
    expect(pv.summary.errorRows).toBeGreaterThan(0);
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(1);
  });
  it("3 đường cùng dữ liệu XS vốn 210k giá khách 450k: cùng SKU/tồn, cảnh báo giữ-áp giá rõ", () => {
    const cmd = run("Nhập kho 2 pin XS, vốn 210k, giá khách 450k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-IPXS", currentQty: 0, importQty: 2, afterQty: 2, cost: 210000, price: 450000 });
    expect(cmd.warnings.join(" ")).toMatch(/áp giá gốc mới/);
    const pv = buildExcelPreview([H, ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(pv.rows[0].warnings.join(" ")).toMatch(/GIỮ giá gốc đang lưu/);
    expect(pv.rows[0].warnings.join(" ")).toMatch(/GIỮ giá khách đang lưu/);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]).toMatchObject({ cost: 200000, price: 0, qty: 2 });
    expect(planExcelImport(pv, products, { updatePrice: true })[0]).toMatchObject({ cost: 210000, price: 450000, qty: 2 });
    const form = validateImportRow({ name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs", importQty: 2, cost: 210000, price: 450000 }, products);
    expect(form).toMatchObject({ sku: "PIN-IPXS", afterQty: 2, cost: 210000, price: 450000 });
    expect(form.warnings.join(" ")).toMatch(/áp giá gốc mới/);
  });
  it("hủy/không xác nhận không đổi dataset; plan chỉ cộng tồn + lịch sử, không tiền/quỹ/đơn/nợ", () => {
    const before = JSON.stringify(ds);
    run("Nhập kho 2 pin XS, vốn 210k");
    const pv = buildExcelPreview([H, ["XS", "Pin", "PIN-IPXS", 2, 210000, ""]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(ds)).toBe(before);
    expect(plan[0]).toMatchObject({ id: "pxs", qty: 2 });
    expect(Object.keys(plan[0]).some((k) => /cash|order|debt|payment/i.test(k))).toBe(false);
  });
});
