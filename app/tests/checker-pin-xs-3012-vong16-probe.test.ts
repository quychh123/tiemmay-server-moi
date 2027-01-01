// CHECKER ĐỘC LẬP VÒNG 16 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 16 vòng + checker 15 vòng, nghiệp vụ thật: model
// Magic7 Pro/A36/Reno13/Note14/POCO X7/V40/Realme14/16e/Spark30/
// Hot50 chưa từng test, Excel cột tới/về/arrived/departed/arrival/
// departure/đã-sắp đến/actual-expected arrival + chỉ cột rời,
// placeholder ib/dm/inbox để biết giá/price via inbox-hỏi giá qua
// inbox/zalo-messenger báo giá, câu lệnh ngẫu nhiên kiểu demo biến
// thể mới (tiền tố lấy thêm/mới lấy, đảo nhãn vào-ra, đơn vị hộp/
// cây/sợi/dây, tiền 8 triệu 2/2tr5, NCC đầu-giữa-cuối + nợ NCC,
// nhiều món một câu, hai tiền trần, xuất kho), dịch vụ mới vốn
// 0/rác, 3 đường, SALES, hủy/xác nhận.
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
  pin("p11", "PIN-IP11", "11", 220000, 450000, 2),
  pin("pmagic7pro", "PIN-HNMAGIC7PRO", "Magic7 Pro", 450000),
  pin("pa36", "PIN-SSA36", "A36", 300000),
  pin("preno13", "PIN-OPRENO13", "Reno13", 320000),
  pin("pnote14", "PIN-XMNOTE14", "Note 14", 210000),
  pin("px7", "PIN-XMPOCOX7", "POCO X7", 230000),
  pin("pv40", "PIN-VOV40", "V40", 340000),
  pin("prm14", "PIN-RM14", "Realme 14", 260000),
  pin("p16e", "PIN-IP16E", "16e", 380000),
  pin("pspark30", "PIN-TCSPARK30", "Spark 30", 150000),
  pin("phot50", "PIN-IFHOT50", "Hot 50", 140000),
  P({ id: "dayx89", sku: "PK-X89", name: "Dây X89", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
  P({ id: "cl11", sku: "CL-IP11", name: "Cường lực iPhone 11", kind: "cuong_luc", cost: 20000, price: 80000, qty: 20 }),
  P({ id: "dt13", sku: "DT-IP13-128X", name: "iPhone 13 128GB xanh", kind: "may_iphone", model: "iPhone 13", imei: "353456789012399", cost: 8000000, price: 9500000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v16: model mới chưa từng test", () => {
  it.each([
    ["Nhập kho 2 pin Honor Magic7 Pro, vốn 450k", "PIN-HNMAGIC7PRO"],
    ["Nhập kho 2 pin Samsung Galaxy A36, vốn 300k", "PIN-SSA36"],
    ["Nhập kho 2 pin Oppo Reno13, vốn 320k", "PIN-OPRENO13"],
    ["Nhập kho 2 pin Redmi Note 14, vốn 210k", "PIN-XMNOTE14"],
    ["Nhập kho 2 pin POCO X7, vốn 230k", "PIN-XMPOCOX7"],
    ["Nhập kho 2 pin Vivo V40, vốn 340k", "PIN-VOV40"],
    ["Nhập kho 2 pin Realme 14, vốn 260k", "PIN-RM14"],
    ["Nhập kho 2 pin iPhone 16e, vốn 380k", "PIN-IP16E"],
    ["Nhập kho 2 pin Tecno Spark 30, vốn 150k", "PIN-TCSPARK30"],
    ["Nhập kho 2 pin Infinix Hot 50, vốn 140k", "PIN-IFHOT50"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng model mới không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Honor Magic7, vốn 450k", "PIN-HNMAGIC7PRO"],
      ["Nhập kho 2 pin Samsung Galaxy A35, vốn 300k", "PIN-SSA36"],
      ["Nhập kho 2 pin Redmi Note 13, vốn 210k", "PIN-XMNOTE14"],
      ["Nhập kho 2 pin Oppo V40, vốn 340k", "PIN-VOV40"],
      ["Nhập kho 2 pin iPhone 16, vốn 380k", "PIN-IP16E"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
});

describe("checker v16: Excel cột đến/rời họ mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Hàng tới kho", "Hàng rời kho"],
    ["Hàng về kho", "Hàng đi kho"],
    ["Goods arrived", "Goods departed"],
    ["Arrived qty", "Departed qty"],
    ["Arrival qty", "Departure qty"],
    ["Đã đến kho", "Sắp đến kho"],
    ["Actual arrival", "Expected arrival"],
    ["Tới kho", "Rời kho"],
  ])("cột %s=2 thắng %s=5 mọi thứ tự, cảnh báo hai cột, plan cộng 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview([H(cols), ["XS", "Pin", "PIN-IPXS", ...row, 210000]], products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
      expect(pv.mapping).toContainEqual({ field: "SL đối chiếu (không dùng)", header: altCol });
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });
  it("chỉ có cột Rời kho/Goods departed: chặn chưa nhập gì; chỉ Tới kho nhập được", () => {
    for (const col of ["Rời kho", "Goods departed"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
    const pv = buildExcelPreview([H(["Tới kho"]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    expect(pv.rows[0].importQty).toBe(2);
  });
  it("Excel NCC/Ngày nhập đối chiếu không cướp giá; Supplier price là giá gốc", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Hàng đến", "Nhà cung cấp", "Ngày nhập", "Supplier price", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, "NCC A", "2026-12-30", 210000, 450000]], products, { 6: "cost" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0]).toMatchObject({ importQty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping) + pv.rows[0].warnings.join(" ")).toMatch(/Nhà cung cấp|Ngày nhập/);
  });
});

describe("checker v16: Excel placeholder DM/inbox họ mới", () => {
  it.each([
    "ib để biết giá", "dm để biết giá", "inbox để biết giá",
    "price via inbox", "price via dm", "hỏi giá qua inbox",
    "nhắn tin để biết giá", "zalo báo giá", "messenger báo giá",
    "chat để biết giá", "liên hệ inbox",
  ])("giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giá placeholder giữ giá cũ; rác kèm số/chữ lạ vẫn đỏ plan rỗng; giá gốc placeholder đỏ", () => {
    const pvOld = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["11", "Pin", "PIN-IP11", 2, 220000, "ib để biết giá"]], products);
    expect(planExcelImport(pvOld, products, { updatePrice: true })[0]?.price).toBe(450000);
    for (const bad of ["ib 450k5", "price via abc", "zalo báo giá 123", "dm xyz"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], products);
      expect(pv.rows[0].status, `BAD=${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true }), `BAD=${bad}`).toEqual([]);
    }
    const pvCost = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin mới XYZ", "Pin", "PIN-XYZ-MOI", 2, "DM for price", 450000]], products);
    expect(pvCost.rows[0].status).toBe("error");
  });
});

describe("checker v16: câu lệnh ngẫu nhiên kiểu demo biến thể mới", () => {
  it.each([
    ["Lấy thêm cho mình 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k", "PK-X89", 10, 35000, 65000],
    ["Mình mới lấy 10 dây X89, bán ra 65k, đầu vào 35k", "PK-X89", 10, 35000, 65000],
    ["Tôi vừa lấy 5 viên pin iPhone 11 giá 180 nghìn một viên, bán 350 nghìn", "PIN-IP11", 5, 180000, 350000],
    ["Bổ sung kho 5 hộp cường lực iPhone 11, giá vào 20k, giá ra 80k", "CL-IP11", 5, 20000, 80000],
    ["Nhập hàng 3 dây X89 mỗi sợi 35k bán 65k", "PK-X89", 3, 35000, 65000],
    ["Thêm kho 4 dây X89 35k/sợi, bán ra 65k", "PK-X89", 4, 35000, 65000],
  ])("%s -> đúng SKU/SL/vốn/giá không đảo", (cmd, sku, qty, cost, price) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId, `${cmd} :: ${r.answer}`).toBeTruthy();
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(qty);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(cost);
    expect(r.draft?.preview?.price).toBe(price);
  });
  it("2 cây điện thoại không IMEI: chặn hỏi rõ tách từng máy là đạt (fail-safe IMEI), cấm lặng nhập 1", () => {
    const r = run("Cho nhập 2 cây iPhone 13 128GB xanh, giá vốn 8 triệu 2, để giá bán 9tr5");
    if (r.ok) { expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(2); expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(8200000); }
    else expect(r.warnings.join(" ") + r.answer).toMatch(/IMEI|tách/i);
    const one = run("Cho nhập 1 cây iPhone 13 128GB xanh IMEI 353456789012399, giá vốn 8 triệu 2, để giá bán 9tr5");
    if (one.ok) { expect(one.draft?.preview?.cost ?? one.draft?.cost).toBe(8200000); expect(one.draft?.preview?.price).toBe(9500000); }
  });
  it("NCC đầu/giữa/cuối chỉ ghi nhận đúng tên, không tự thêm; nợ NCC chặn rõ", () => {
    for (const cmd of [
      "Nhà cung cấp: NCC A. Lấy thêm cho tôi 10 sợi dây X89, đầu vào 35k, bán ra 65k",
      "Lấy thêm cho tôi 10 sợi dây X89, nhà cung cấp NCC A, đầu vào 35k, bán ra 65k",
      "Lấy thêm cho tôi 10 sợi dây X89, đầu vào 35k, bán ra 65k. Nhà cung cấp: NCC A",
    ]) {
      const r = run(cmd);
      expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
      expect(r.draft?.sku).toBe("PK-X89");
      expect(r.answer + r.warnings.join(" ")).toContain("NCC A");
    }
    const debt = run("Lấy thêm cho tôi 10 sợi dây X89, đầu vào 35k, bán ra 65k, nhà cung cấp NCC A, chưa trả tiền nhà cung cấp");
    expect(debt.ok === false || /nợ|chưa trả/i.test(debt.answer + debt.warnings.join(" ")), debt.answer).toBe(true);
    if (debt.ok) expect(JSON.stringify(debt.draft)).not.toMatch(/debt|order|cash/i);
  });
  it("không áp demo trái luật: nhiều món một câu/hai tiền trần/xuất kho không lặng sai", () => {
    const multi = run("Cho nhập 10 dây X89 giá vốn 35 nghìn giá bán 65 nghìn; 5 pin iPhone 11 giá nhập 180k giá bán 350k");
    expect(multi.ok, multi.answer).toBe(false);
    const bare = run("Nhập kho 2 pin iPhone 11 180k 350k");
    if (bare.ok) {
      // nếu nhận thì cấm đảo vốn/giá lặng
      expect(bare.draft?.preview?.cost ?? bare.draft?.cost).toBe(180000);
      expect(bare.draft?.preview?.price).toBe(350000);
    }
    const out = run("Xuất kho 2 dây X89");
    expect(out.draft?.type === "import" && out.ok, out.answer).toBe(false);
  });
  it("ốp chưa có SKU nháp mới không cộng tồn lặng; SALES câu demo chặn không lộ vốn", () => {
    const r = run("Tôi mới lấy 4 ốp lưng iPhone 16 Pro màu đen, mỗi cái 40 nghìn, bán 90 nghìn");
    expect(r.ok, `${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.existingProductId ?? null).toBeNull();
    expect(r.answer).toContain("Bản nháp kho");
    const sales = run("Lấy thêm cho tôi 10 sợi dây X89 nhé, đầu vào 35k, bán ra 65k", false);
    expect(sales.ok).toBe(false);
    expect(sales.answer).not.toContain("35.000");
  });
});

describe("checker v16: dịch vụ mới + 3 đường + hủy/xác nhận", () => {
  it.each([
    "Nhập kho 1 dịch vụ thay loa trong, vốn 0, giá khách 250k",
    "Nhập kho 1 dịch vụ ép cổ cáp, vốn 0, giá khách 300k",
    "Nhập kho 1 dịch vụ unlock máy, vốn 0, giá khách 500k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "PK-X89"]).not.toContain(r.draft?.sku);
  });
  it("3 đường cùng Magic7 Pro vốn 450k: cùng SKU tồn 0->2 vàng đúng câu spec; hủy không đổi dataset", () => {
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Honor Magic7 Pro, vốn 450k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-HNMAGIC7PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 450000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Hàng tới kho", "Hàng rời kho", "Giá gốc", "Giá khách"],
      ["Magic7 Pro", "Pin", "PIN-HNMAGIC7PRO", 2, 5, 450000, "ib để biết giá"]], products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-HNMAGIC7PRO", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Magic7 Pro", kind: "pin", sku: "PIN-HNMAGIC7PRO", existingId: "pmagic7pro", importQty: 2, cost: 450000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-HNMAGIC7PRO", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(JSON.stringify(products)).toBe(before);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });
});
