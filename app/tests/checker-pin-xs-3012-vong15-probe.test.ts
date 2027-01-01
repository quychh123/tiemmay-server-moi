// CHECKER ĐỘC LẬP VÒNG 15 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 15 vòng + checker 14 vòng, nghiệp vụ thật: model
// Magic8 Lite/A56/M56/Reno15/Redmi 15C/POCO C85/Honor X7d/Nokia G22
// chưa từng test, SL hai mươi lăm/SL=hai/x hai, Excel cột Qty
// received-dispatched/Hàng đến-rời/In-Out qty/Đến-Đi kho + chỉ cột
// ra, placeholder DM for price/price in inbox/contact shop/giá
// trong inbox/nhắn shop báo giá, dịch vụ bảo trì định kỳ/sàng
// main/đo nguồn/dán keo trong/câu dây/vệ sinh chân sạc + gói gia
// hạn bảo hành 12 tháng, 3 đường, SALES, hủy/xác nhận.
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
  pin("pmagic8lite", "PIN-HNMAGIC8LITE", "Magic8 Lite", 380000),
  pin("pa56", "PIN-SSA56", "A56", 320000),
  pin("pm56", "PIN-SSM56", "M56", 300000),
  pin("preno15", "PIN-OPRENO15", "Reno15", 340000),
  pin("p15c", "PIN-XM15C", "15C", 190000),
  pin("pc85", "PIN-XMC85", "C85", 170000),
  pin("px7d", "PIN-HNX7D", "X7d", 210000),
  pin("pg22", "PIN-NKG22", "G22", 160000),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "ghbh", sku: "DV-GHBH", name: "Gia hạn bảo hành", kind: "dich_vu", cost: 0, price: 400000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const qtyOf = (r: any) => r.draft?.qty ?? r.draft?.preview?.importQty;

describe("checker v15: model mới chưa từng test", () => {
  it.each([
    ["Nhập kho 2 pin Honor Magic8 Lite, vốn 380k", "PIN-HNMAGIC8LITE"],
    ["Nhập kho 2 pin Samsung Galaxy A56, vốn 320k", "PIN-SSA56"],
    ["Nhập kho 2 pin Samsung Galaxy M56, vốn 300k", "PIN-SSM56"],
    ["Nhập kho 2 pin Oppo Reno15, vốn 340k", "PIN-OPRENO15"],
    ["Nhập kho 2 pin Redmi 15C, vốn 190k", "PIN-XM15C"],
    ["Nhập kho 2 pin POCO C85, vốn 170k", "PIN-XMC85"],
    ["Nhập kho 2 pin Honor X7d, vốn 210k", "PIN-HNX7D"],
    ["Nhập kho 2 pin Nokia G22, vốn 160k", "PIN-NKG22"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng model mới không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Honor Magic8, vốn 380k", "PIN-HNMAGIC8LITE"],
      ["Nhập kho 2 pin Samsung Galaxy A55, vốn 320k", "PIN-SSA56"],
      ["Nhập kho 2 pin Oppo Reno14, vốn 340k", "PIN-OPRENO15"],
      ["Nhập kho 2 pin Vivo Magic8 Lite, vốn 380k", "PIN-HNMAGIC8LITE"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin Honor Magic8 Lite bao nhiêu").answer).toContain("PIN-HNMAGIC8LITE");
    const sales = run("Giá pin Samsung Galaxy A56 bao nhiêu", false);
    expect(sales.answer).toContain("PIN-SSA56");
    expect(sales.answer).not.toContain("320.000");
    expect(run("Nhập kho 2 pin Honor Magic8 Lite, vốn 380k", false).ok).toBe(false);
  });
});

describe("checker v15: SL dạng mới", () => {
  it.each([
    ["Nhập kho pin XS, SL=hai, vốn 210k", 2],
    ["Nhập kho pin XS x hai, vốn 210k", 2],
    ["Nhập kho hai mươi lăm viên pin XS, vốn 210k", 25],
  ])("SL %s: qty đúng SKU thật hoặc chặn rõ, cấm qty lặng sai/tự sinh", (cmd, want) => {
    const r = run(cmd);
    if (r.ok) {
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
      expect(r.draft?.existingProductId, `${cmd} :: ${r.answer}`).toBeTruthy();
      expect(qtyOf(r), `${cmd} :: ${r.answer}`).toBe(want);
    }
  });
});

describe("checker v15: Excel cột vào/ra họ mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Qty received", "Qty dispatched"],
    ["Hàng đến", "Hàng rời"],
    ["In qty", "Out qty"],
    ["Đến kho", "Đi kho"],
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
  it("chỉ có cột Hàng rời/Đi kho: chặn chưa nhập gì", () => {
    for (const col of ["Hàng rời", "Đi kho"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
  });
});

describe("checker v15: Excel placeholder giá họ mới", () => {
  it.each(["DM for price", "price in inbox", "contact shop", "giá trong inbox", "nhắn shop báo giá"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("giá rác kèm số/chữ lạ vẫn đỏ, plan rỗng", () => {
    for (const bad of ["DM 450k5", "contact shop xyz", "giá trong inbox 123"]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, bad]], products);
      expect(pv.rows[0].status, `${bad} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
    }
  });
});

describe("checker v15: dịch vụ mới + bảo hành + 3 đường + SALES + hủy", () => {
  it.each([
    "Nhập kho 1 dịch vụ bảo trì định kỳ, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ sàng main, vốn 0, giá khách 800k",
    "Nhập kho 1 dịch vụ đo nguồn, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ dán keo trong, vốn 0, giá khách 80k",
    "Nhập kho 1 dịch vụ câu dây, vốn 0, giá khách 300k",
    "Nhập kho 1 dịch vụ vệ sinh chân sạc, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ gói gia hạn bảo hành 12 tháng, vốn 0, giá khách 400k",
    "Nhập kho 1 gói bảo hành mở rộng, vốn 0, giá khách 500k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/ốp", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ vốn rác đỏ Excel+form; vốn 0 hợp lệ; SALES nhập dịch vụ chặn", () => {
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Bảo trì định kỳ", "Dịch vụ", "DV-BTDK", 1, "abc", 200000]], products);
    expect(pvBad.rows[0].status).toBe("error");
    const form = validateImportRow({ name: "Bảo trì định kỳ", kind: "dich_vu", sku: "DV-BTDK", importQty: 1, cost: 0, price: null }, products);
    expect(form.checkStatus).not.toBe("red");
    const formBad = validateImportRow({ name: "Bảo trì định kỳ", kind: "dich_vu", sku: "DV-BTDK", importQty: 1, cost: -5, price: null }, products);
    expect(formBad.checkStatus).toBe("red");
    expect(run("Nhập kho 1 dịch vụ bảo trì định kỳ, vốn 0, giá khách 200k", false).ok).toBe(false);
  });
  it("3 đường cùng Magic8 Lite vốn 380k: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run("Nhập kho 2 pin Honor Magic8 Lite, vốn 380k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-HNMAGIC8LITE", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Qty received", "Qty dispatched", "Giá gốc", "Giá khách"],
      ["Magic8 Lite", "Pin", "PIN-HNMAGIC8LITE", 2, 5, 380000, "DM for price"]], products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-HNMAGIC8LITE", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Magic8 Lite", kind: "pin", sku: "PIN-HNMAGIC8LITE", existingId: "pmagic8lite", importQty: 2, cost: 380000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-HNMAGIC8LITE", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("Bản nháp kho");
  });
  it("SALES nhập Magic8 Lite chặn ADMIN; hủy/parse không đổi dataset; plan không trường tiền/quỹ/đơn/nợ", () => {
    expect(run("Nhập kho 2 pin Honor Magic8 Lite, vốn 380k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    run("Nhập kho 2 pin Honor Magic8 Lite, vốn 380k");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Qty received", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(products)).toBe(before);
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});
