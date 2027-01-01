// CHECKER ĐỘC LẬP VÒNG 14 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 14 vòng + checker 13 vòng, nghiệp vụ thật: model
// Z Flip7/Honor Magic8 Pro chưa từng test, SL dấu hai chấm/gạch
// đứng/cái, Excel cột Vào kho-Ra kho/Hàng nhập về-Xuất đi/SL nhận
// kho-Shipped quantity + chỉ cột ra kho, cột giá Giá cho khách,
// placeholder chưa định giá/định giá sau/giá sẽ cập nhật/POA/TBA/
// price on application/inbox giá, giá gốc placeholder đỏ, SL chữ/
// thập phân Excel, IMEI trùng 2 dòng, dịch vụ mở mạng/phá mật
// khẩu/cắt SIM/cài tiếng Việt/đóng IC/đánh bóng/gia hạn bảo hành/
// gỡ iCloud/cài CH Play, 3 đường, SALES, hủy/xác nhận.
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
  pin("pzflip7", "PIN-SSZFLIP7", "Z Flip7", 420000),
  pin("pmagic8pro", "PIN-HNMAGIC8PRO", "Magic8 Pro", 460000),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "dt128", sku: "350000000000128", name: "iPhone 13 128GB", kind: "may_iphone", imei: "350000000000128", cost: 9000000, price: 11000000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const qtyOf = (r: any) => r.draft?.qty ?? r.draft?.preview?.importQty;

describe("checker v14: model mới chưa từng test", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy Z Flip7, vốn 420k", "PIN-SSZFLIP7"],
    ["Nhập kho 2 pin Honor Magic8 Pro, vốn 460k", "PIN-HNMAGIC8PRO"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng model mới không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy Z Flip6, vốn 420k", "PIN-SSZFLIP7"],
      ["Nhập kho 2 pin Honor Magic8, vốn 460k", "PIN-HNMAGIC8PRO"],
      ["Nhập kho 2 pin Oppo Magic8 Pro, vốn 460k", "PIN-HNMAGIC8PRO"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin Samsung Galaxy Z Flip7 bao nhiêu").answer).toContain("PIN-SSZFLIP7");
    const sales = run("Giá pin Honor Magic8 Pro bao nhiêu", false);
    expect(sales.answer).toContain("PIN-HNMAGIC8PRO");
    expect(sales.answer).not.toContain("460.000");
    expect(run("Nhập kho 2 pin Samsung Galaxy Z Flip7, vốn 420k", false).ok).toBe(false);
  });
});

describe("checker v14: SL dấu phân đoạn/cái biến thể", () => {
  it.each([
    "Nhập kho pin XS: 2, vốn 210k",
    "Nhập kho pin XS | 2 viên, vốn 210k",
    "Nhập kho pin XS số lượng 2 cái, vốn 210k",
    "Nhập kho pin XS, 2 cái, vốn 210k",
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

describe("checker v14: Excel cột vào/ra kho họ mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["Vào kho", "Ra kho"],
    ["Hàng nhập về", "Xuất đi"],
    ["SL nhận kho", "Shipped quantity"],
    ["Nhập về", "Ra kho"],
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
  it("chỉ có cột Ra kho/Xuất đi: chặn chưa nhập gì (Shipped một mình = giao tới, luật vòng 9-14)", () => {
    for (const col of ["Ra kho", "Xuất đi"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col)
        .toThrow(/thiếu cột|Chưa nhập gì/);
    }
  });
});

describe("checker v14: Excel cột giá/placeholder biến thể mới", () => {
  it("cột Giá gốc + Giá cho khách: vốn/giá đúng, giữ giá cũ khi chưa Cập nhật", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá cho khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].cost).toBe(210000);
    expect(planExcelImport(pv, products, { updatePrice: true })[0]).toMatchObject({ cost: 210000, price: 450000 });
  });
  it.each(["chưa định giá", "định giá sau", "giá sẽ cập nhật", "POA", "TBA", "price on application", "inbox giá"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it("giá gốc placeholder mã mới đỏ chặn; SKU cũ lấy giá gốc hiện tại + info rõ (luật vòng 1-13)", () => {
    for (const badCost of ["chưa định giá", "POA", ""]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["16", "Pin", "PIN-IP16", 2, badCost, 450000]], products);
      expect(pv.rows[0].status, `${badCost} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
    }
    const old = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, "chưa định giá", 450000]], products);
    expect(old.rows[0].status, old.rows[0].issues.join(";")).toBe("valid");
    expect(old.rows[0].info.join(" ")).toContain("lấy giá gốc hiện tại");
    expect(planExcelImport(old, products, { updatePrice: false })[0]?.cost).toBe(200000);
  });
  it("SL chữ/thập phân Excel: đúng qty hoặc đỏ rõ, cấm lặng sai tồn", () => {
    for (const [sl, want] of [["hai", 2], ["2.5", null], ["2,5", null]] as const) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", sl, 210000]], products);
      if (want === null) {
        expect(pv.rows[0].status, `${sl} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      } else if (pv.rows[0].status === "valid") {
        expect(pv.rows[0].importQty, sl).toBe(want);
      }
    }
  });
  it("IMEI máy trùng 2 dòng Excel: đỏ/cảnh báo rõ, cấm cộng tồn lặng 2 lần", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["iPhone 13 128GB", "Điện thoại", "350000000000128", 1, 9000000],
       ["iPhone 13 128GB", "Điện thoại", "350000000000128", 1, 9000000]], products);
    const flagged = pv.rows.some((r: any) => r.status === "error" || /trùng|IMEI|kiểm tra/i.test(r.warnings.join(" ") + r.issues.join(" ")));
    expect(flagged, pv.rows.map((r: any) => `${r.status}:${r.issues.join(";")}`).join(" | ")).toBe(true);
  });
});

describe("checker v14: dịch vụ mới + 3 đường + SALES + hủy", () => {
  it.each([
    "Nhập kho 1 dịch vụ mở mạng, vốn 0, giá khách 300k",
    "Nhập kho 1 dịch vụ phá mật khẩu, vốn 0, giá khách 200k",
    "Nhập kho 1 dịch vụ cắt SIM, vốn 0, giá khách 20k",
    "Nhập kho 1 dịch vụ cài tiếng Việt, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ đóng IC, vốn 0, giá khách 500k",
    "Nhập kho 1 dịch vụ đánh bóng máy, vốn 0, giá khách 150k",
    "Nhập kho 1 dịch vụ gia hạn bảo hành, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ gỡ iCloud, vốn 0, giá khách 600k",
    "Nhập kho 1 dịch vụ cài CH Play, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/ốp", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ vốn rác đỏ Excel+form; vốn 0 hợp lệ", () => {
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Mở mạng", "Dịch vụ", "DV-MOMANG", 1, "abc", 300000]], products);
    expect(pvBad.rows[0].status).toBe("error");
    const form = validateImportRow({ name: "Mở mạng", kind: "dich_vu", sku: "DV-MOMANG", importQty: 1, cost: 0, price: null }, products);
    expect(form.checkStatus).not.toBe("red");
    const formBad = validateImportRow({ name: "Mở mạng", kind: "dich_vu", sku: "DV-MOMANG", importQty: 1, cost: -5, price: null }, products);
    expect(formBad.checkStatus).toBe("red");
  });
  it("3 đường cùng Z Flip7 vốn 420k: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run("Nhập kho 2 pin Samsung Galaxy Z Flip7, vốn 420k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-SSZFLIP7", currentQty: 0, importQty: 2, afterQty: 2, cost: 420000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Vào kho", "Ra kho", "Giá gốc", "Giá khách"],
      ["Z Flip7", "Pin", "PIN-SSZFLIP7", 2, 5, 420000, "chưa định giá"]], products);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ sku: "PIN-SSZFLIP7", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Z Flip7", kind: "pin", sku: "PIN-SSZFLIP7", existingId: "pzflip7", importQty: 2, cost: 420000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-SSZFLIP7", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("Bản nháp kho");
  });
  it("SALES nhập Z Flip7 chặn ADMIN; hủy/parse không đổi dataset; plan không trường tiền/quỹ/đơn/nợ", () => {
    expect(run("Nhập kho 2 pin Samsung Galaxy Z Flip7, vốn 420k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    run("Nhập kho 2 pin Samsung Galaxy Z Flip7, vốn 420k");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Vào kho", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(products)).toBe(before);
    expect(plan[0]?.qty).toBe(2);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});
