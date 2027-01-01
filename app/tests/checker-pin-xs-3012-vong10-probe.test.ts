// CHECKER ĐỘC LẬP VÒNG 10 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 10 vòng + checker 9 vòng: model/hãng chưa từng test
// (S26 FE/Z Fold 8/Reno 16/V70/Realme 16 Pro+/Note 16 Pro/X8 Pro+/
// Magic 9 Pro/Pixel 11/Xiaomi 18/OnePlus 16/Nothing Phone 5/iQOO 16/
// Camon 60/iPhone 18 Pro), subset/lệch hãng/mơ hồ pin 16, phủ định/
// hủy/hỏi tồn không tạo nháp nhập, SL chữ ghép (mười lăm/hai mươi
// mốt/hai chục), mũi tên ghép dạng mới, giá theo viên, Excel cột
// thực giao/đã giao/kiểm nhận/bàn giao/Actual thắng kế hoạch, chỉ
// cột đổi trả/thanh lý/bán ra/bảo hành không cộng tồn, cột giá
// nhập kho/xuất bán/vốn/thành/sỉ/niêm yết, placeholder thiếu giá
// "liên hệ/chưa báo giá/chưa niêm yết", nhóm Pin zin/bóc máy/vỏ
// chung, tên lệch subset, IMEI gạch dưới, trùng SKU lệch giá khách,
// dịch vụ dán cường lực/khôi phục dữ liệu + vốn N/A, 3 đường, SALES,
// hủy không đổi. Kỳ vọng spec: món đã có khớp SKU thật không tự sinh
// trùng; lặng sai SKU/SL/tiền/tồn, đỏ oan = FAIL; mơ hồ thật đúng
// hoặc chặn hỏi rõ/liệt kê ứng viên đều đạt. Đồng nghĩa nhân tạo
// ngoài nghiệp vụ không đưa vào probe (ghi rõ: không bỏ qua ca
// nghiệp vụ thật nào trong probe).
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
  pin("ps26fe", "PIN-SSS26FE", "S26 FE", 430000),
  pin("pzfold8", "PIN-SSZFOLD8", "Z Fold 8", 680000),
  pin("preno16", "PIN-OPRENO16", "Reno 16", 310000),
  pin("pv70", "PIN-VVV70", "V70", 330000),
  pin("prm16pp", "PIN-REALME16PROPLUS", "16 Pro+", 320000),
  pin("pnote16pro", "PIN-XMNOTE16PRO", "Note 16 Pro", 300000),
  pin("px8pp", "PIN-XMX8PROPLUS", "X8 Pro+", 390000),
  pin("pmagic9pro", "PIN-HNMAGIC9PRO", "Magic 9 Pro", 540000),
  pin("ppix11", "PIN-PIXEL11", "11", 460000),
  pin("pxm18", "PIN-XM18", "18", 500000),
  pin("pop16", "PIN-ONEPLUS16", "16", 480000),
  pin("pnothing5", "PIN-NOTHING5", "Phone 5", 350000),
  pin("piqoo16", "PIN-IQOO16", "16", 470000),
  pin("pcamon60", "PIN-TCCAMON60", "Camon 60", 250000),
  pin("p18pro", "PIN-IP18PRO", "18 Pro", 620000),
  pin("prm16", "PIN-REALME16", "16", 260000),
  P({ id: "mhxs", sku: "MH-IPXS", name: "Màn XS", kind: "linh_kien", cost: 1200000, price: 1800000, qty: 1 }),
  P({ id: "opxs", sku: "OP-IPXS", name: "XS", kind: "phu_kien", cost: 30000, price: 80000, qty: 5 }),
  P({ id: "clxs", sku: "CL-IPXS", name: "XS", kind: "cuong_luc", cost: 20000, price: 60000, qty: 9 }),
  P({ id: "cap", sku: "CAP-TC", name: "Type-C", cost: 35000, price: 89000, qty: 10 }),
  P({ id: "dt1", sku: "350000000000099", name: "iPhone 13", kind: "may_iphone", imei: "350000000000099", cost: 9000000, price: 11000000, qty: 1 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const qtyOf = (r: any) => r.draft?.qty ?? r.draft?.preview?.importQty;

describe("checker v10: hãng/model chưa từng test", () => {
  it.each([
    ["Nhập kho 2 pin Samsung S26 FE, vốn 430k", "PIN-SSS26FE"],
    ["Nhập kho 2 pin Galaxy Z Fold 8, vốn 680k", "PIN-SSZFOLD8"],
    ["Nhập kho 2 pin Z Fold 8, vốn 680k", "PIN-SSZFOLD8"],
    ["Nhập kho 2 pin Oppo Reno 16, vốn 310k", "PIN-OPRENO16"],
    ["Nhập kho 2 pin Vivo V70, vốn 330k", "PIN-VVV70"],
    ["Nhập kho 2 pin Realme 16 Pro+, vốn 320k", "PIN-REALME16PROPLUS"],
    ["Nhập kho 2 pin Realme 16 Pro Plus, vốn 320k", "PIN-REALME16PROPLUS"],
    ["Nhập kho 2 pin Redmi Note 16 Pro, vốn 300k", "PIN-XMNOTE16PRO"],
    ["Nhập kho 2 pin POCO X8 Pro+, vốn 390k", "PIN-XMX8PROPLUS"],
    ["Nhập kho 2 pin Honor Magic 9 Pro, vốn 540k", "PIN-HNMAGIC9PRO"],
    ["Nhập kho 2 pin Pixel 11, vốn 460k", "PIN-PIXEL11"],
    ["Nhập kho 2 pin Google Pixel 11, vốn 460k", "PIN-PIXEL11"],
    ["Nhập kho 2 pin Xiaomi 18, vốn 500k", "PIN-XM18"],
    ["Nhập kho 2 pin OnePlus 16, vốn 480k", "PIN-ONEPLUS16"],
    ["Nhập kho 2 pin Nothing Phone 5, vốn 350k", "PIN-NOTHING5"],
    ["Nhập kho 2 pin iQOO 16, vốn 470k", "PIN-IQOO16"],
    ["Nhập kho 2 pin Tecno Camon 60, vốn 250k", "PIN-TCCAMON60"],
    ["Nhập kho 2 pin iPhone 18 Pro, vốn 620k", "PIN-IP18PRO"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung S26, vốn 430k", "PIN-SSS26FE"],
      ["Nhập kho 2 pin Redmi Note 16, vốn 300k", "PIN-XMNOTE16PRO"],
      ["Nhập kho 2 pin Honor Magic 9, vốn 540k", "PIN-HNMAGIC9PRO"],
      ["Nhập kho 2 pin POCO X8 Pro, vốn 390k", "PIN-XMX8PROPLUS"],
      ["Nhập kho 2 pin Realme 16 Pro, vốn 320k", "PIN-REALME16PROPLUS"],
      ["Nhập kho 2 pin iPhone 18, vốn 620k", "PIN-IP18PRO"],
      ["Nhập kho 2 pin Oppo V70, vốn 330k", "PIN-VVV70"],
      ["Nhập kho 2 pin Samsung Reno 16, vốn 310k", "PIN-OPRENO16"],
      ["Nhập kho 2 pin Vivo Camon 60, vốn 250k", "PIN-TCCAMON60"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("pin 16 mơ hồ nhiều hãng: liệt kê/chặn, không tự chọn một SKU", () => {
    const r = run("Nhập kho 2 pin 16, vốn 300k");
    const silentPick = r.ok && r.draft?.existingProductId &&
      ["PIN-ONEPLUS16", "PIN-IQOO16", "PIN-REALME16"].includes(r.draft.sku);
    expect(silentPick, `${r.answer} :: ${r.warnings.join(";")}`).toBeFalsy();
  });
  it("hỏi giá/bán/phiếu model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin Samsung S26 FE bao nhiêu").answer).toContain("PIN-SSS26FE");
    expect(run("Giá pin Pixel 11 bao nhiêu").answer).toContain("PIN-PIXEL11");
    const sales = run("Giá pin Samsung S26 FE bao nhiêu", false);
    expect(sales.answer).toContain("PIN-SSS26FE");
    expect(sales.answer).not.toContain("430.000");
    expect(run("Nhập kho 2 pin Samsung S26 FE, vốn 430k", false).ok).toBe(false);
    const ticket = run("Tạo phiếu thay pin Samsung S26 FE cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-SSS26FE");
  });
});

describe("checker v10: phủ định/hủy/hỏi tồn + SL chữ ghép + mũi tên mới", () => {
  it.each([
    "Đừng nhập kho pin XS nữa",
    "Không nhập kho 2 pin XS, vốn 210k",
    "Hủy nhập kho 2 pin XS, vốn 210k",
    "Pin XS còn mấy viên trong kho",
    "Kho còn pin XS không",
  ])("phủ định/hỏi %s: không tạo nháp nhập lặng", (cmd) => {
    const r = run(cmd);
    const silentImport = r.ok && r.draft?.sku === "PIN-IPXS" && (r.intent === "import" || r.draft?.preview);
    expect(silentImport, `${cmd} :: ${r.intent} :: ${r.answer}`).toBeFalsy();
  });
  it.each([
    ["Nhập kho mười lăm viên pin XS, vốn 210k", 15],
    ["Nhập kho hai mươi mốt viên pin XS, vốn 210k", 21],
    ["Nhập kho hai chục viên pin XS, vốn 210k", 20],
    ["Nhập kho pin XS, mười lăm viên, vốn 210k", 15],
    ["Nhập kho pin XS; SL = hai, vốn 210k", 2],
    ["Nhập kho pin XS (SL: hai), vốn 210k", 2],
  ])("%s -> PIN-IPXS qty %s đúng hoặc chặn hỏi rõ, cấm lặng sai/tự sinh", (cmd, q) => {
    const r = run(cmd);
    if (r.ok) {
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
      expect(qtyOf(r), `${cmd} :: ${r.answer}`).toBe(q);
      expect(r.answer).not.toContain("tự sinh");
    }
  });
  it.each([
    "Nhập kho pin XS =>> hai viên, vốn 210k",
    "Nhập kho pin XS <== hai viên, vốn 210k",
    "Nhập kho pin XS ⟶ hai viên, vốn 210k",
    "Nhập kho pin XS ➜ hai viên, vốn 210k",
    "Nhập kho pin XS →→ hai viên, vốn 210k",
    "Nhập kho pin XS — hai viên, vốn 210k",
  ])("mũi tên/gạch %s -> qty 2 đúng hoặc chặn hỏi rõ, cấm qty 1 lặng", (cmd) => {
    const r = run(cmd);
    if (r.ok) { expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS"); expect(qtyOf(r), `${cmd} :: ${r.answer}`).toBe(2); }
  });
  it.each([
    "Nhập kho 2 pin XS, vốn 210.000đ/cái",
    "Nhập kho 2 pin XS, giá nhập 210k một viên",
    "Nhập kho 2 pin XS, 210k/viên",
  ])("giá theo viên %s: vốn 210k tổng 420k hoặc chặn rõ, cấm nhân đôi/lặng sai", (cmd) => {
    const r = run(cmd);
    if (r.ok) {
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
      expect(qtyOf(r)).toBe(2);
      expect(r.answer, `${cmd} :: ${r.answer}`).toContain("420.000");
    }
  });
  it("nhập + bán luôn một câu: chặn/liệt kê, không lặng chỉ nhập", () => {
    const r = run("Nhập kho 2 pin XS, vốn 210k, bán luôn 1 viên cho khách");
    const silentImportOnly = r.ok && r.draft?.sku === "PIN-IPXS" && qtyOf(r) === 2 && !/bán/.test(r.warnings.join(" "));
    expect(silentImportOnly, `${r.answer} :: ${r.warnings.join(";")}`).toBeFalsy();
  });
});

describe("checker v10: Excel cột giao thật thắng kế hoạch + chỉ cột đối chiếu", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["SL thực giao", "SL dự kiến giao"],
    ["SL đã giao", "SL sẽ giao"],
    ["SL kiểm nhận", "SL báo giá"],
    ["SL bàn giao", "SL kế hoạch"],
    ["Qty received", "Qty ordered"],
    ["Actual qty", "Planned qty"],
    ["SL giao thực tế", "SL hẹn giao"],
    ["SL hàng về", "SL mua hàng"],
    ["SL nhập thực", "SL đặt mua"],
    ["SL nhận đủ", "SL chờ nhận"],
  ])("cột %s=2 thắng %s=5, cảnh báo hai cột, plan cộng 2", (realCol, planCol) => {
    const pv = buildExcelPreview([H([planCol, realCol]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].status, `${realCol}/${planCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty, `${realCol}/${planCol}`).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("chỉ có cột đổi trả/thanh lý/bán ra/bảo hành/dùng nội bộ: thiếu cột SL nhập, chặn chưa nhập gì", () => {
    for (const col of ["SL đổi trả", "SL thanh lý", "SL bán ra", "SL bảo hành", "SL dùng nội bộ"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col).toThrow(/thiếu cột|Chưa nhập gì/);
    }
  });
  it("cột giao + cột đổi trả: lấy giao 2, đổi trả chỉ đối chiếu", () => {
    const pv = buildExcelPreview([H(["SL đổi trả", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
});

describe("checker v10: Excel cột giá/nhóm/tên/IMEI/trùng biến thể", () => {
  it("cột Giá nhập kho + Giá xuất bán: vốn/giá khách đúng, giữ giá cũ khi chưa Cập nhật", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá nhập kho", "Giá xuất bán"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].cost).toBe(210000);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    expect(planExcelImport(pv, products, { updatePrice: true })[0]).toMatchObject({ cost: 210000, price: 450000 });
  });
  it.each(["Giá sỉ", "Giá niêm yết", "Giá bán buôn"])(
    "cột %s không lặng thành giá khách áp", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 399000]], products);
      const plan = planExcelImport(pv, products, { updatePrice: true });
      const silent = plan[0]?.price === 399000 && pv.rows[0].warnings.length === 0;
      expect(silent, `${col} :: ${JSON.stringify(pv.rows[0])}`).toBe(false);
    });
  it.each(["liên hệ", "chưa báo giá", "chưa niêm yết", "call"])(
    "giá khách ghi %s = thiếu giá: vàng đúng câu spec, vẫn nhập, giữ giá cũ/trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["XS", "Pin zin", "PIN-IPXS"],
    ["XS", "Pin bóc máy", "PIN-IPXS"],
    ["XS", "Linh kiện điện thoại", "PIN-IPXS"],
    ["XS", "Pin điện thoại di động", "PIN-IPXS"],
  ])("nhóm %s + %s hợp lệ đúng SKU, không đỏ oan", (name, group, sku) => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, group, sku, 2, 210000]], products);
    expect(pv.rows[0].status, `${group} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].sku).toBe(sku);
  });
  it("tên lệch subset S26/Note 16 + SKU bản FE/Pro đỏ plan rỗng; tên đầy đủ hợp lệ", () => {
    for (const [name, sku] of [["S26", "PIN-SSS26FE"], ["Note 16", "PIN-XMNOTE16PRO"], ["Magic 9", "PIN-HNMAGIC9PRO"]] as const) {
      const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, "Pin", sku, 2, 210000]], products);
      expect(pv.rows[0].status, `${name}/${sku} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: false })).toEqual([]);
    }
    const ok = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
      ["Pin Samsung Galaxy S26 FE", "Pin", "PIN-SSS26FE", 2, 430000]], products);
    expect(ok.rows[0].status, ok.rows[0].issues.join(";")).toBe("valid");
  });
  it("IMEI trùng máy đã có ghi gạch dưới đỏ; trùng SKU lệch giá khách không lặng áp một giá", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["iPhone 13", "Điện thoại", "3500_0000_0000_099", 1, 9000000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("error");
    const dup = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000],
       ["XS", "Pin", "PIN-IPXS", 3, 210000, 500000]], products);
    const plan = planExcelImport(dup, products, { updatePrice: true });
    const silentMerge = plan.length === 1 && plan[0].qty === 5 && dup.rows.every((r: any) => r.status === "valid" && r.warnings.length === 0);
    expect(silentMerge, JSON.stringify(dup.rows)).toBe(false);
  });
});

describe("checker v10: dịch vụ + 3 đường + SALES + hủy", () => {
  it.each([
    "Nhập kho 1 dịch vụ dán cường lực, vốn 5k, giá khách 50k",
    "Nhập kho 1 dịch vụ khôi phục dữ liệu, vốn 0, giá khách 300k",
    "Nhập kho 1 dịch vụ thay pin XS, vốn 0, giá khách 650k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU pin/cường lực/ốp/màn", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS", "MH-IPXS", "CL-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ vốn N/A/trống hợp lệ Excel+form; giá khách N/A vàng; vốn rác đỏ", () => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Khôi phục dữ liệu", "Dịch vụ", "DV-KPDL", 1, "N/A", "N/A"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Khôi phục dữ liệu", kind: "dich_vu", sku: "DV-KPDL", importQty: 1, cost: 0, price: null }, products);
    expect(form.checkStatus).not.toBe("red");
    const pvBad = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Khôi phục dữ liệu", "Dịch vụ", "DV-KPDL", 1, "abc", 300000]], products);
    expect(pvBad.rows[0].status).toBe("error");
  });
  it("3 đường cùng S26 FE vốn 430k mũi tên =>: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run("Nhập kho pin Samsung S26 FE => hai viên, vốn 430k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-SSS26FE", currentQty: 0, importQty: 2, afterQty: 2, cost: 430000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL đếm được", "Giá gốc", "Giá khách"],
      ["S26 FE", "Pin", "PIN-SSS26FE", 2, 430000, "N/A"]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-SSS26FE", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "S26 FE", kind: "pin", sku: "PIN-SSS26FE", existingId: "ps26fe", importQty: 2, cost: 430000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-SSS26FE", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("Bản nháp kho");
  });
  it("SALES nhập mũi tên chặn ADMIN; hủy/parse không đổi dataset; plan không trường tiền/quỹ/đơn/nợ", () => {
    expect(run("Nhập kho pin XS => hai viên, vốn 210k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    run("Nhập kho pin XS => hai viên, vốn 210k");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL đếm được", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(products)).toBe(before);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});
