// CHECKER ĐỘC LẬP VÒNG 11 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 11 vòng + checker 10 vòng, nghiệp vụ thật: model/hãng
// chưa từng test (Galaxy A57/Reno 17 Pro/Vivo X300 Pro/Realme GT 8
// Pro/Redmi Turbo 5/POCO F8 Ultra/Honor Win/Pixel 10 Pro Fold/
// Xiaomi 17 Ultra/OnePlus 15T/Moto Edge 70/Infinix GT 30 Pro/
// iPhone 17 Air), hậu tố Win/GT/Edge + SL sau món, giá mỗi/từng/1
// viên biến thể, Excel cột thực nhận/thực nhập/Qty in thắng dự
// nhập/dự kiến/Qty out, chỉ cột ký gửi/trưng bày/mượn/tặng/khuyến
// mãi không cộng tồn, cột giá Unit cost/Retail price/Đơn giá
// nhập-bán, placeholder giá thương lượng/báo sau/cập nhật sau,
// nhóm Linh kiện zin/Phụ tùng thay thế/Hàng phụ kiện/Máy cũ, tên
// lệch GT/Win, IMEI dấu cách kép, dịch vụ cập nhật phần mềm/cài
// ứng dụng/kiểm tra máy + vốn rác, 3 đường, SALES, hủy không đổi.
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
  pin("pa57", "PIN-SSA57", "A57", 280000),
  pin("preno17pro", "PIN-OPRENO17PRO", "Reno 17 Pro", 340000),
  pin("px300pro", "PIN-VVX300PRO", "X300 Pro", 520000),
  pin("pgt8pro", "PIN-REALMEGT8PRO", "GT 8 Pro", 410000),
  pin("pturbo5", "PIN-XMTURBO5", "Turbo 5", 260000),
  pin("pf8ultra", "PIN-XMF8ULTRA", "F8 Ultra", 450000),
  pin("pwin", "PIN-HNWIN", "Win", 390000),
  pin("ppix10fold", "PIN-PIXEL10PROFOLD", "10 Pro Fold", 720000),
  pin("pxm17ultra", "PIN-XM17ULTRA", "17 Ultra", 610000),
  pin("pop15t", "PIN-ONEPLUS15T", "15T", 440000),
  pin("pedge70", "PIN-MOTOEDGE70", "Edge 70", 330000),
  pin("pgt30pro", "PIN-INFINIXGT30PRO", "GT 30 Pro", 290000),
  pin("p17air", "PIN-IP17AIR", "17 Air", 560000),
  P({ id: "mhxs", sku: "MH-IPXS", name: "Màn XS", kind: "linh_kien", cost: 1200000, price: 1800000, qty: 1 }),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "dt1", sku: "350000000000099", name: "iPhone 13", kind: "may_iphone", imei: "350000000000099", cost: 9000000, price: 11000000, qty: 1 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const qtyOf = (r: any) => r.draft?.qty ?? r.draft?.preview?.importQty;

describe("checker v11: hãng/model chưa từng test + hậu tố Win/GT/Edge SL sau món", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A57, vốn 280k", "PIN-SSA57"],
    ["Nhập kho 2 pin Oppo Reno 17 Pro, vốn 340k", "PIN-OPRENO17PRO"],
    ["Nhập kho 2 pin Vivo X300 Pro, vốn 520k", "PIN-VVX300PRO"],
    ["Nhập kho 2 pin Realme GT 8 Pro, vốn 410k", "PIN-REALMEGT8PRO"],
    ["Nhập kho 2 pin Redmi Turbo 5, vốn 260k", "PIN-XMTURBO5"],
    ["Nhập kho 2 pin POCO F8 Ultra, vốn 450k", "PIN-XMF8ULTRA"],
    ["Nhập kho 2 pin Honor Win, vốn 390k", "PIN-HNWIN"],
    ["Nhập kho 2 pin Pixel 10 Pro Fold, vốn 720k", "PIN-PIXEL10PROFOLD"],
    ["Nhập kho 2 pin Google Pixel 10 Pro Fold, vốn 720k", "PIN-PIXEL10PROFOLD"],
    ["Nhập kho 2 pin Xiaomi 17 Ultra, vốn 610k", "PIN-XM17ULTRA"],
    ["Nhập kho 2 pin OnePlus 15T, vốn 440k", "PIN-ONEPLUS15T"],
    ["Nhập kho 2 pin Motorola Edge 70, vốn 330k", "PIN-MOTOEDGE70"],
    ["Nhập kho 2 pin Moto Edge 70, vốn 330k", "PIN-MOTOEDGE70"],
    ["Nhập kho 2 pin Infinix GT 30 Pro, vốn 290k", "PIN-INFINIXGT30PRO"],
    ["Nhập kho 2 pin iPhone 17 Air, vốn 560k", "PIN-IP17AIR"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it.each([
    ["Nhập kho pin Honor Win => hai viên, vốn 390k", "PIN-HNWIN", 2, "780.000"],
    ["Nhập kho pin Realme GT 8 Pro, hai viên, vốn 410k", "PIN-REALMEGT8PRO", 2, "820.000"],
    ["Nhập kho pin Moto Edge 70 x2, vốn 330k", "PIN-MOTOEDGE70", 2, "660.000"],
    ["Nhập kho pin Redmi Turbo 5 ba viên, vốn 260k", "PIN-XMTURBO5", 3, "780.000"],
    ["Nhập kho pin POCO F8 Ultra | 2 viên, vốn 450k", "PIN-XMF8ULTRA", 2, "900.000"],
  ])("SL sau món hậu tố lạ %s -> qty đúng tổng đúng", (cmd, sku, q, total) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(qtyOf(r)).toBe(q);
    expect(r.answer).toContain(total);
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Realme GT 8, vốn 410k", "PIN-REALMEGT8PRO"],
      ["Nhập kho 2 pin Pixel 10 Pro, vốn 720k", "PIN-PIXEL10PROFOLD"],
      ["Nhập kho 2 pin Xiaomi 17, vốn 610k", "PIN-XM17ULTRA"],
      ["Nhập kho 2 pin iPhone 17, vốn 560k", "PIN-IP17AIR"],
      ["Nhập kho 2 pin Samsung Reno 17 Pro, vốn 340k", "PIN-OPRENO17PRO"],
      ["Nhập kho 2 pin Oppo A57, vốn 280k", "PIN-SSA57"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("hỏi giá/phiếu model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin Honor Win bao nhiêu").answer).toContain("PIN-HNWIN");
    expect(run("Giá pin Realme GT 8 Pro bao nhiêu").answer).toContain("PIN-REALMEGT8PRO");
    const sales = run("Giá pin Honor Win bao nhiêu", false);
    expect(sales.answer).toContain("PIN-HNWIN");
    expect(sales.answer).not.toContain("390.000");
    expect(run("Nhập kho 2 pin Honor Win, vốn 390k", false).ok).toBe(false);
    const ticket = run("Tạo phiếu thay pin Honor Win cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-HNWIN");
  });
});

describe("checker v11: giá mỗi/từng/1 viên + SL khoảng/mơ hồ", () => {
  it.each([
    "Nhập kho 2 pin XS, vốn 210k/1 viên",
    "Nhập kho 2 pin XS, vốn 210k cho mỗi viên",
    "Nhập kho 2 pin XS, giá 210k từng viên",
    "Nhập kho 2 pin XS, vốn mỗi cái 210k",
    "Nhập kho 2 pin XS, mỗi viên vốn 210k",
    "Nhập kho 2 pin XS, giá mỗi viên 210k",
  ])("đơn giá %s: qty 2 tổng 420k hoặc chặn rõ, cấm nuốt SL", (cmd) => {
    const r = run(cmd);
    if (r.ok) {
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
      expect(qtyOf(r), `${cmd} :: ${r.answer}`).toBe(2);
      expect(r.answer, `${cmd} :: ${r.answer}`).toContain("420.000");
    }
  });
  it.each([
    "Nhập kho pin XS, SL 2-3 viên, vốn 210k",
    "Nhập kho pin XS, khoảng 2 viên, vốn 210k",
    "Nhập kho pin XS, tầm hai viên, vốn 210k",
  ])("SL mơ hồ %s: chặn hỏi rõ hoặc đúng, cấm lặng chọn một số", (cmd) => {
    const r = run(cmd);
    const silent = r.ok && r.draft?.sku === "PIN-IPXS" && r.warnings.length === 0;
    expect(silent, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(false);
  });
});

describe("checker v11: Excel cột thực thắng dự + chỉ cột đối chiếu mới", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["SL thực nhận", "SL dự nhập"],
    ["SL thực nhập", "SL dự kiến nhập"],
    ["Số lượng thực nhập", "Số lượng dự kiến"],
    ["Qty in", "Qty out"],
    ["Received quantity", "Ordered quantity"],
    ["Actual received qty", "Planned qty"],
    ["SL nhập kho thực tế", "SL nhập kho kế hoạch"],
  ])("cột %s=2 thắng %s=5, cảnh báo hai cột, plan cộng 2", (realCol, planCol) => {
    const pv = buildExcelPreview([H([planCol, realCol]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].status, `${realCol}/${planCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty, `${realCol}/${planCol}`).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("chỉ có cột ký gửi/trưng bày/mượn/tặng/khuyến mãi: thiếu cột SL nhập, chặn chưa nhập gì", () => {
    for (const col of ["SL ký gửi", "SL trưng bày", "SL cho mượn", "SL tặng khách", "SL khuyến mãi", "Qty out", "Return qty"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col).toThrow(/thiếu cột|Chưa nhập gì/);
    }
  });
  it("cột giao + cột ký gửi: lấy giao 2, ký gửi chỉ đối chiếu", () => {
    const pv = buildExcelPreview([H(["SL ký gửi", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
});

describe("checker v11: Excel cột giá/nhóm/tên/IMEI/placeholder biến thể", () => {
  it.each([
    ["Unit cost", "Retail price"],
    ["Cost price", "Selling price"],
    ["Đơn giá nhập", "Đơn giá bán"],
  ])("cột %s + %s: vốn/giá khách đúng, giữ giá cũ khi chưa Cập nhật", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].cost).toBe(210000);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    expect(planExcelImport(pv, products, { updatePrice: true })[0]).toMatchObject({ cost: 210000, price: 450000 });
  });
  it.each(["thương lượng", "giá thương lượng", "báo sau", "giá cập nhật sau", "chưa có giá", "tùy thời điểm"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["XS", "Linh kiện zin", "PIN-IPXS"],
    ["XS", "Phụ tùng thay thế", "PIN-IPXS"],
    ["XS", "Hàng phụ kiện", "OP-IPXS"],
    ["iPhone 13", "Máy cũ", "350000000000098"],
  ])("nhóm %s + %s hợp lệ đúng SKU, không đỏ oan", (name, group, sku) => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, group, sku, 1, 210000]], products);
    expect(pv.rows[0].status, `${group} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].sku).toBe(sku);
  });
  it("tên lệch subset GT 8/17 + SKU bản Pro/Air đỏ plan rỗng; tên đầy đủ hợp lệ", () => {
    for (const [name, sku] of [["GT 8", "PIN-REALMEGT8PRO"], ["17", "PIN-IP17AIR"], ["10 Pro", "PIN-PIXEL10PROFOLD"]] as const) {
      const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, "Pin", sku, 2, 410000]], products);
      expect(pv.rows[0].status, `${name}/${sku} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: false })).toEqual([]);
    }
    const ok = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      ["Pin Honor Win", "Pin", "PIN-HNWIN", 2, 390000]], products);
    expect(ok.rows[0].status, ok.rows[0].issues.join(";")).toBe("valid");
  });
  it("IMEI trùng máy đã có ghi dấu cách kép đỏ; giá rác thật vẫn đỏ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["iPhone 13", "Điện thoại", "3500  0000  0000  099", 1, 9000000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("error");
    const bad = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "thương lượng 210k5"]], products);
    expect(bad.rows[0].status).toBe("error");
  });
});

describe("checker v11: dịch vụ mới + 3 đường + SALES + hủy", () => {
  it.each([
    "Nhập kho 1 dịch vụ cập nhật phần mềm, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ cài đặt ứng dụng, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kiểm tra máy, vốn 0, giá khách 80k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/ốp/màn", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS", "MH-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ vốn rác đỏ Excel+form; vốn 0/trống hợp lệ", () => {
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Cập nhật phần mềm", "Dịch vụ", "DV-CNPM", 1, "abc", 100000]], products);
    expect(pvBad.rows[0].status).toBe("error");
    const form = validateImportRow({ name: "Cập nhật phần mềm", kind: "dich_vu", sku: "DV-CNPM", importQty: 1, cost: 0, price: null }, products);
    expect(form.checkStatus).not.toBe("red");
  });
  it("3 đường cùng Honor Win vốn 390k: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run("Nhập kho pin Honor Win => hai viên, vốn 390k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-HNWIN", currentQty: 0, importQty: 2, afterQty: 2, cost: 390000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL thực nhận", "Giá gốc", "Giá khách"],
      ["Win", "Pin", "PIN-HNWIN", 2, 390000, "thương lượng"]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-HNWIN", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Win", kind: "pin", sku: "PIN-HNWIN", existingId: "pwin", importQty: 2, cost: 390000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-HNWIN", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("Bản nháp kho");
  });
  it("SALES nhập Win chặn ADMIN; hủy/parse không đổi dataset; plan không trường tiền/quỹ/đơn/nợ", () => {
    expect(run("Nhập kho pin Honor Win => hai viên, vốn 390k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    run("Nhập kho pin Honor Win => hai viên, vốn 390k");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL thực nhận", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(products)).toBe(before);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});
