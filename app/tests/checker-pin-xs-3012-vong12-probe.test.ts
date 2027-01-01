// CHECKER ĐỘC LẬP VÒNG 12 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 12 vòng + checker 11 vòng, nghiệp vụ thật: model chữ
// Play/Civi/Power + model chưa từng test (A6/S30 Pro/P3 Ultra/M36/
// Note 15 Pro+/Nord 5/Hot 60 Pro+/Spark 40 Pro+), SL nhãn nhập/
// ngoặc vuông/dấu cộng/gạch chéo, Excel cột received/issued/nhập
// vào-xuất ra/hàng nhập-xuất + chỉ cột xuất/bán/hao hụt/hư hỏng,
// cột giá Purchase cost/List price/Wholesale/MSRP/giá sỉ-lẻ/mua
// vào-niêm yết, placeholder đang cập nhật/sẽ báo giá/theo thị
// trường, nhóm linh kiện chính hãng/phụ tùng zin/bóc máy, tên
// XS zin/clone lệch SKU, dịch vụ chạy lại phần mềm/nâng cấp iOS/
// ép cổ cáp/cài eSIM/kích hoạt máy + vốn rác, 3 đường, SALES, hủy.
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
  pin("pplay", "PIN-HNPLAY", "Play", 240000),
  pin("pcivi", "PIN-XMCIVI", "Civi", 310000),
  pin("pa6", "PIN-OPA6", "A6", 190000),
  pin("ps30pro", "PIN-VVS30PRO", "S30 Pro", 360000),
  pin("pp3ultra", "PIN-REALMEP3ULTRA", "P3 Ultra", 330000),
  pin("pm36", "PIN-SSM36", "M36", 270000),
  pin("pnote15pp", "PIN-XMNOTE15PROPLUS", "Note 15 Pro+", 420000),
  pin("pnord5", "PIN-ONEPLUSNORD5", "Nord 5", 350000),
  pin("phot60pp", "PIN-INFINIXHOT60PROPLUS", "Hot 60 Pro+", 290000),
  pin("pspark40pp", "PIN-TECNOSPARK40PROPLUS", "Spark 40 Pro+", 250000),
  pin("pg86power", "PIN-MOTOG86POWER", "G86 Power", 300000),
  P({ id: "mhxs", sku: "MH-IPXS", name: "Màn XS", kind: "linh_kien", cost: 1200000, price: 1800000, qty: 1 }),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "dt1", sku: "350000000000099", name: "iPhone 13", kind: "may_iphone", imei: "350000000000099", cost: 9000000, price: 11000000, qty: 1 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const qtyOf = (r: any) => r.draft?.qty ?? r.draft?.preview?.importQty;

describe("checker v12: model chữ Play/Civi/Power + model chưa từng test", () => {
  it.each([
    ["Nhập kho 2 pin Honor Play, vốn 240k", "PIN-HNPLAY"],
    ["Nhập kho 2 pin Xiaomi Civi, vốn 310k", "PIN-XMCIVI"],
    ["Nhập kho 2 pin Oppo A6, vốn 190k", "PIN-OPA6"],
    ["Nhập kho 2 pin Vivo S30 Pro, vốn 360k", "PIN-VVS30PRO"],
    ["Nhập kho 2 pin Realme P3 Ultra, vốn 330k", "PIN-REALMEP3ULTRA"],
    ["Nhập kho 2 pin Samsung Galaxy M36, vốn 270k", "PIN-SSM36"],
    ["Nhập kho 2 pin Redmi Note 15 Pro+, vốn 420k", "PIN-XMNOTE15PROPLUS"],
    ["Nhập kho 2 pin OnePlus Nord 5, vốn 350k", "PIN-ONEPLUSNORD5"],
    ["Nhập kho 2 pin Infinix Hot 60 Pro+, vốn 290k", "PIN-INFINIXHOT60PROPLUS"],
    ["Nhập kho 2 pin Tecno Spark 40 Pro+, vốn 250k", "PIN-TECNOSPARK40PROPLUS"],
    ["Nhập kho 2 pin Motorola Moto G86 Power, vốn 300k", "PIN-MOTOG86POWER"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it.each([
    ["Nhập kho pin Honor Play => hai viên, vốn 240k", "PIN-HNPLAY", 2, "480.000"],
    ["Nhập kho pin Xiaomi Civi, hai viên, vốn 310k", "PIN-XMCIVI", 2, "620.000"],
    ["Nhập kho pin Moto G86 Power x2, vốn 300k", "PIN-MOTOG86POWER", 2, "600.000"],
    ["Nhập kho pin Redmi Note 15 Pro+ ba viên, vốn 420k", "PIN-XMNOTE15PROPLUS", 3, "1.260.000"],
    ["Nhập kho pin Infinix Hot 60 Pro+ | 2 viên, vốn 290k", "PIN-INFINIXHOT60PROPLUS", 2, "580.000"],
  ])("SL sau món model chữ/hậu tố + %s -> qty đúng tổng đúng", (cmd, sku, q, total) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(qtyOf(r)).toBe(q);
    expect(r.answer).toContain(total);
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Vivo S30, vốn 360k", "PIN-VVS30PRO"],
      ["Nhập kho 2 pin Realme P3, vốn 330k", "PIN-REALMEP3ULTRA"],
      ["Nhập kho 2 pin Redmi Note 15 Pro, vốn 420k", "PIN-XMNOTE15PROPLUS"],
      ["Nhập kho 2 pin Moto G86, vốn 300k", "PIN-MOTOG86POWER"],
      ["Nhập kho 2 pin Samsung A6, vốn 190k", "PIN-OPA6"],
      ["Nhập kho 2 pin Oppo M36, vốn 270k", "PIN-SSM36"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá/phiếu model chữ đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin Honor Play bao nhiêu").answer).toContain("PIN-HNPLAY");
    expect(run("Giá pin Xiaomi Civi bao nhiêu").answer).toContain("PIN-XMCIVI");
    const sales = run("Giá pin Honor Play bao nhiêu", false);
    expect(sales.answer).toContain("PIN-HNPLAY");
    expect(sales.answer).not.toContain("240.000");
    expect(run("Nhập kho 2 pin Honor Play, vốn 240k", false).ok).toBe(false);
    const ticket = run("Tạo phiếu thay pin Honor Play cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-HNPLAY");
  });
});

describe("checker v12: SL nhãn nhập/ngoặc/dấu ngăn biến thể", () => {
  it.each([
    "Nhập kho pin XS, SL nhập: 2, vốn 210k",
    "Nhập kho pin XS, số lượng hai viên, vốn 210k",
    "Nhập kho pin XS [2 viên], vốn 210k",
    "Nhập kho pin XS / 2 viên, vốn 210k",
    "Nhập kho pin XS +2 viên, vốn 210k",
    "Nhập kho pin XS, nhập 2 viên, vốn 210k",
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

describe("checker v12: Excel cột vào/ra + chỉ cột đối chiếu mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Quantity received", "Quantity ordered"],
    ["Stock received", "Stock issued"],
    ["Hàng nhập", "Hàng xuất"],
    ["Nhập vào", "Xuất ra"],
    ["SL nhập kho", "SL xuất kho"],
    ["Goods received", "Goods dispatched"],
  ])("cột %s=2 thắng %s=5, cảnh báo hai cột, plan cộng 2", (realCol, altCol) => {
    const pv = buildExcelPreview([H([altCol, realCol]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].status, `${realCol}/${altCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty, `${realCol}/${altCol}`).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("chỉ có cột xuất/bán/hao hụt/hư hỏng: thiếu cột SL nhập, chặn chưa nhập gì", () => {
    for (const col of ["SL xuất kho", "SL bán ra", "SL hao hụt", "SL hư hỏng", "Stock issued", "Hàng xuất"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col).toThrow(/thiếu cột|Chưa nhập gì/);
    }
  });
});

describe("checker v12: Excel cột giá/nhóm/tên/placeholder biến thể", () => {
  it.each([
    ["Purchase cost", "List price"],
    ["Wholesale price", "MSRP"],
    ["Giá sỉ", "Giá lẻ"],
    ["Giá mua vào", "Giá niêm yết"],
  ])("cột %s + %s: vốn/giá khách đúng, giữ giá cũ khi chưa Cập nhật", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].cost, `${costCol} :: ${pv.rows[0].issues.join(";")}`).toBe(210000);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    expect(planExcelImport(pv, products, { updatePrice: true })[0]).toMatchObject({ cost: 210000, price: 450000 });
  });
  it.each(["đang cập nhật", "sẽ báo giá", "giá tốt liên hệ", "chưa có giá bán", "theo thị trường", "báo giá khi nhập"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["XS", "Linh kiện chính hãng", "PIN-IPXS"],
    ["XS", "Phụ tùng zin", "PIN-IPXS"],
    ["XS", "Linh kiện bóc máy", "PIN-IPXS"],
    ["XS", "Phụ tùng sửa chữa", "PIN-IPXS"],
    ["XS", "Hàng linh kiện", "PIN-IPXS"],
  ])("nhóm %s + %s hợp lệ đúng SKU, không đỏ oan", (name, group, sku) => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, group, sku, 1, 210000]], products);
    expect(pv.rows[0].status, `${group} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].sku).toBe(sku);
  });
  it("nhóm Phụ kiện + SKU pin vẫn đỏ; tên XS clone lệch SKU đỏ plan rỗng", () => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      ["XS", "Phụ kiện", "PIN-IPXS", 2, 210000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("error");
    const clone = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      ["XS clone", "Pin", "PIN-IPXS", 2, 210000]], products);
    if (clone.rows[0].status === "valid") {
      // Chỉ đạt nếu có cảnh báo rõ lệch biến thể, cấm cộng tồn lặng.
      expect(clone.rows[0].warnings.join(" "), clone.rows[0].issues.join(";")).toMatch(/clone|lệch|kiểm tra/i);
    }
  });
  it("SKU ghi cách khoảng 'pin - ipxs' khớp mã đã có hoặc đỏ rõ, cấm tạo trùng lặng", () => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      ["XS", "Pin", "pin - ipxs", 2, 210000]], products);
    if (pv.rows[0].status === "valid") {
      expect(pv.rows[0].sku).toBe("PIN-IPXS");
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.sku).toBe("PIN-IPXS");
    }
  });
});

describe("checker v12: dịch vụ mới + 3 đường + SALES + hủy", () => {
  it.each([
    "Nhập kho 1 dịch vụ chạy lại phần mềm, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ nâng cấp iOS, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ ép cổ cáp, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ cài đặt eSIM, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kích hoạt máy, vốn 0, giá khách 80k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/ốp/màn", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS", "MH-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ vốn rác đỏ Excel+form; vốn 0/trống hợp lệ", () => {
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Chạy lại phần mềm", "Dịch vụ", "DV-CLPM", 1, "abc", 150000]], products);
    expect(pvBad.rows[0].status).toBe("error");
    const form = validateImportRow({ name: "Chạy lại phần mềm", kind: "dich_vu", sku: "DV-CLPM", importQty: 1, cost: 0, price: null }, products);
    expect(form.checkStatus).not.toBe("red");
    const formBad = validateImportRow({ name: "Chạy lại phần mềm", kind: "dich_vu", sku: "DV-CLPM", importQty: 1, cost: -5, price: null }, products);
    expect(formBad.checkStatus).toBe("red");
  });
  it("3 đường cùng Honor Play vốn 240k: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run("Nhập kho pin Honor Play => hai viên, vốn 240k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-HNPLAY", currentQty: 0, importQty: 2, afterQty: 2, cost: 240000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Quantity received", "Purchase cost", "List price"],
      ["Play", "Linh kiện chính hãng", "PIN-HNPLAY", 2, 240000, "đang cập nhật"]], products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-HNPLAY", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Play", kind: "pin", sku: "PIN-HNPLAY", existingId: "pplay", importQty: 2, cost: 240000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-HNPLAY", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("Bản nháp kho");
  });
  it("SALES nhập Play chặn ADMIN; hủy/parse không đổi dataset; plan không trường tiền/quỹ/đơn/nợ", () => {
    expect(run("Nhập kho pin Honor Play => hai viên, vốn 240k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    run("Nhập kho pin Honor Play => hai viên, vốn 240k");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Quantity received", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(products)).toBe(before);
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});
