// CHECKER ĐỘC LẬP VÒNG 9 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 9 vòng + checker 8 vòng: model 2026/dòng mới, dấu
// phân đoạn copy/dán (tab/xuống dòng/->/=>/.../;;/||/bullet đầu
// câu), SL đếm thật (đôi/tá/chục), Excel cột giao-nhận-kiểm đếm
// thắng hẹn-sắp-chờ-báo giá + cột trả NCC/xuất không làm SL nhập,
// cột giá mua/bán lẻ/khuyến mãi, nhóm vật tư/phụ tùng, SKU dính,
// dịch vụ thay vỏ/khung/IC, hai món một câu, mơ hồ pin 15 ba hãng,
// 3 đường, SALES, hủy không đổi. Kỳ vọng spec: món đã có khớp SKU
// thật không tự sinh trùng; lặng sai SKU/SL/tiền/tồn, đỏ oan =
// FAIL; mơ hồ thật đúng hoặc chặn hỏi rõ/liệt kê ứng viên đều đạt.
// Đồng nghĩa nhân tạo ngoài nghiệp vụ không đưa vào probe (ghi rõ:
// không bỏ qua ca nghiệp vụ thật nào trong probe).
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
  pin("ps26u", "PIN-SSS26ULTRA", "S26 Ultra", 520000),
  pin("pa07", "PIN-SSA07", "A07", 160000),
  pin("pzflip8", "PIN-SSZFLIP8", "Z Flip 8", 440000),
  pin("preno15", "PIN-OPRENO15", "Reno 15", 300000),
  pin("pv60", "PIN-VVV60", "V60", 320000),
  pin("prm16pro", "PIN-REALME16PRO", "16 Pro", 290000),
  pin("pnote15pp", "PIN-XMNOTE15PROPLUS", "Note 15 Pro+", 310000),
  pin("px8pro", "PIN-XMX8PRO", "X8 Pro", 360000),
  pin("pmagic8pro", "PIN-HNMAGIC8PRO", "Magic 8 Pro", 500000),
  pin("ppix10a", "PIN-PIXEL10A", "10a", 400000),
  pin("pxm17", "PIN-XM17", "17", 480000),
  pin("pop15r", "PIN-ONEPLUS15R", "15R", 420000),
  pin("pnothing4a", "PIN-NOTHING4A", "Phone 4a", 330000),
  pin("piqoo15r", "PIN-IQOO15R", "15R", 430000),
  pin("pcamon50", "PIN-TCCAMON50", "Camon 50", 240000),
  pin("p17e", "PIN-IP17E", "17e", 450000),
  pin("prm15", "PIN-REALME15", "15", 250000),
  pin("pop15", "PIN-ONEPLUS15", "15", 470000),
  pin("piqoo15", "PIN-IQOO15", "15", 460000),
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

describe("checker v9: hãng/model 2026 ngoài danh sách cũ", () => {
  it.each([
    ["Nhập kho 2 pin Samsung S26 Ultra, vốn 520k", "PIN-SSS26ULTRA"],
    ["Nhập kho 2 pin Samsung Galaxy A07, vốn 160k", "PIN-SSA07"],
    ["Nhập kho 2 pin Galaxy Z Flip 8, vốn 440k", "PIN-SSZFLIP8"],
    ["Nhập kho 2 pin Z Flip 8, vốn 440k", "PIN-SSZFLIP8"],
    ["Nhập kho 2 pin Oppo Reno 15, vốn 300k", "PIN-OPRENO15"],
    ["Nhập kho 2 pin Vivo V60, vốn 320k", "PIN-VVV60"],
    ["Nhập kho 2 pin Realme 16 Pro, vốn 290k", "PIN-REALME16PRO"],
    ["Nhập kho 2 pin Redmi Note 15 Pro+, vốn 310k", "PIN-XMNOTE15PROPLUS"],
    ["Nhập kho 2 pin Redmi Note 15 Pro Plus, vốn 310k", "PIN-XMNOTE15PROPLUS"],
    ["Nhập kho 2 pin POCO X8 Pro, vốn 360k", "PIN-XMX8PRO"],
    ["Nhập kho 2 pin Honor Magic 8 Pro, vốn 500k", "PIN-HNMAGIC8PRO"],
    ["Nhập kho 2 pin Pixel 10a, vốn 400k", "PIN-PIXEL10A"],
    ["Nhập kho 2 pin Google Pixel 10a, vốn 400k", "PIN-PIXEL10A"],
    ["Nhập kho 2 pin Xiaomi 17, vốn 480k", "PIN-XM17"],
    ["Nhập kho 2 pin OnePlus 15R, vốn 420k", "PIN-ONEPLUS15R"],
    ["Nhập kho 2 pin Nothing Phone 4a, vốn 330k", "PIN-NOTHING4A"],
    ["Nhập kho 2 pin iQOO 15R, vốn 430k", "PIN-IQOO15R"],
    ["Nhập kho 2 pin Tecno Camon 50, vốn 240k", "PIN-TCCAMON50"],
    ["Nhập kho 2 pin iPhone 17e, vốn 450k", "PIN-IP17E"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung S26, vốn 520k", "PIN-SSS26ULTRA"],
      ["Nhập kho 2 pin Redmi Note 15 Pro, vốn 310k", "PIN-XMNOTE15PROPLUS"],
      ["Nhập kho 2 pin POCO X8, vốn 360k", "PIN-XMX8PRO"],
      ["Nhập kho 2 pin Honor Magic 8, vốn 500k", "PIN-HNMAGIC8PRO"],
      ["Nhập kho 2 pin Pixel 10, vốn 400k", "PIN-PIXEL10A"],
      ["Nhập kho 2 pin Oppo V60, vốn 320k", "PIN-VVV60"],
      ["Nhập kho 2 pin iPhone 17, vốn 450k", "PIN-IP17E"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
  });
  it("pin 15 mơ hồ ba hãng: liệt kê ứng viên/chặn, không tự chọn một SKU", () => {
    const r = run("Nhập kho 2 pin 15, vốn 300k");
    const silentPick = r.ok && r.draft?.existingProductId && ["PIN-REALME15", "PIN-ONEPLUS15", "PIN-IQOO15"].includes(r.draft.sku);
    expect(silentPick, `${r.answer} :: ${r.warnings.join(";")}`).toBeFalsy();
  });
  it("hỏi giá/bán/phiếu model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin POCO X8 Pro bao nhiêu").answer).toContain("PIN-XMX8PRO");
    expect(run("Giá pin Pixel 10a bao nhiêu").answer).toContain("PIN-PIXEL10A");
    const sales = run("Giá pin POCO X8 Pro bao nhiêu", false);
    expect(sales.answer).toContain("PIN-XMX8PRO");
    expect(sales.answer).not.toContain("360.000");
    expect(run("Nhập kho 2 pin POCO X8 Pro, vốn 360k", false).ok).toBe(false);
    const ticket = run("Tạo phiếu thay pin POCO X8 Pro cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-XMX8PRO");
  });
});

describe("checker v9: dấu phân đoạn copy/dán + SL đếm thật", () => {
  it.each([
    "Nhập kho pin XS\t hai viên, vốn 210k",
    "Nhập kho pin XS\nhai viên\nvốn 210k",
    "Nhập kho pin XS... hai viên, vốn 210k",
    "Nhập kho pin XS;; hai viên, vốn 210k",
    "Nhập kho pin XS || hai viên, vốn 210k",
    "• Nhập kho pin XS • hai viên • vốn 210k",
    "Nhập kho pin XS | hai viên | vốn: 210k | giá khách: 450k",
    "Nhập kho 2 pin XS | vốn 210k",
  ])("%s -> PIN-IPXS qty 2", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(qtyOf(r)).toBe(2);
    expect(r.answer).not.toContain("tự sinh");
  });
  it.each([
    ["Nhập kho một đôi pin XS, vốn 210k", 2],
    ["Nhập kho hai đôi pin XS, vốn 210k", 4],
    ["Nhập kho một tá pin XS, vốn 210k", 12],
    ["Nhập kho nửa tá pin XS, vốn 210k", 6],
    ["Nhập kho một chục pin XS, vốn 210k", 10],
    ["Nhập kho pin XS, một đôi, vốn 210k", 2],
  ])("%s -> qty %s đúng hoặc chặn hỏi rõ, cấm lặng sai", (cmd, q) => {
    const r = run(cmd);
    if (r.ok) {
      expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe("PIN-IPXS");
      expect(qtyOf(r), `${cmd} :: ${r.answer}`).toBe(q);
    }
  });
  it("hai món một câu: chặn/liệt kê, không lặng nhập một món", () => {
    const r = run("Nhập kho 2 pin XS và 3 ốp lưng XS, vốn 210k");
    const silentOne = r.ok && r.draft?.sku === "PIN-IPXS" && qtyOf(r) === 2;
    expect(silentOne, `${r.answer} :: ${r.warnings.join(";")}`).toBeFalsy();
  });
  it.each([
    "Nhập kho pin XS => hai viên, vốn 210k",
    "Nhập kho pin XS ==> hai viên, vốn 210k",
  ])("%s -> qty 2 đúng hoặc chặn hỏi rõ, cấm qty 1 lặng", (cmd) => {
    const r = run(cmd);
    if (r.ok) { expect(r.draft?.sku).toBe("PIN-IPXS"); expect(qtyOf(r), `${cmd} :: ${r.answer}`).toBe(2); }
  });
  it("dấu -> chặn hỏi rõ là đạt fail-safe (không lặng sai)", () => {
    const r = run("Nhập kho pin XS -> hai viên, vốn 210k");
    if (r.ok) expect(qtyOf(r)).toBe(2);
  });
  it.each([
    "Nhập kho pin XS | không viên, vốn 210k",
    "Nhập kho pin XS, không viên, vốn 210k",
    "Nhập kho không viên pin XS, vốn 210k",
    "Nhập kho pin XS, SL: không, vốn 210k",
  ])("SL 0 chữ %s chặn, không qty 1/tự sinh lặng", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
  });
});

describe("checker v9: Excel cột giao-nhận-kiểm đếm thắng hẹn-sắp-báo giá", () => {
  const H = (cols: string[]) => ["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"];
  it.each([
    ["SL giao", "SL hẹn giao"],
    ["Giao hàng SL", "SL sắp giao"],
    ["SL kiểm đếm", "SL chờ giao"],
    ["SL thực đếm", "SL sắp giao"],
    ["SL đếm được", "SL chờ giao"],
    ["SL nhận thực tế", "SL sẽ nhận"],
    ["Received Qty", "SL đặt hàng"],
    ["Delivered Qty", "PO Qty"],
    ["SL hàng về kho", "SL hợp đồng"],
    ["SL giao đủ", "SL dự giao"],
  ])("cột %s=2 thắng %s=5, cảnh báo hai cột, plan cộng 2", (realCol, planCol) => {
    const pv = buildExcelPreview([H([planCol, realCol]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].status, `${realCol}/${planCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].importQty, `${realCol}/${planCol}`).toBe(2);
    expect(pv.rows[0].warnings.join(" ")).toContain("hai cột số lượng lệch nhau");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
  it("chỉ có cột trả nhà cung cấp/xuất kho/hỏng/thiếu: thiếu cột SL nhập, chặn chưa nhập gì", () => {
    for (const col of ["SL trả nhà cung cấp", "SL xuất kho", "SL hỏng", "SL thiếu hàng"]) {
      expect(() => buildExcelPreview([H([col]), ["XS", "Pin", "PIN-IPXS", 2, 210000]], products), col).toThrow(/thiếu cột|Chưa nhập gì/);
    }
  });
  it("cột SL báo giá là số lượng báo giá, không lặng thành Giá khách 5đ", () => {
    const pv = buildExcelPreview([H(["SL báo giá", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.mapping.find((m: any) => m.header === "SL báo giá")?.field, JSON.stringify(pv.mapping)).not.toBe("Giá khách");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).not.toBe(5);
  });
  it("cột giao + cột trả NCC: lấy giao 2, trả chỉ đối chiếu/cảnh báo", () => {
    const pv = buildExcelPreview([H(["SL trả nhà cung cấp", "SL giao hàng"]), ["XS", "Pin", "PIN-IPXS", 5, 2, 210000]], products);
    expect(pv.rows[0].importQty).toBe(2);
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
  });
});

describe("checker v9: Excel cột giá/nhóm/SKU/IMEI biến thể", () => {
  it("cột Giá mua vào + Giá bán lẻ: vốn/giá khách đúng, giữ giá cũ khi chưa Cập nhật", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL giao hàng", "Giá mua vào", "Giá bán lẻ"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].cost).toBe(210000);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-IPXS", qty: 2, cost: 200000, price: 0 });
    const planUpd = planExcelImport(pv, products, { updatePrice: true });
    expect(planUpd[0]).toMatchObject({ cost: 210000, price: 450000 });
  });
  it("cột Giá khuyến mãi không lặng thành giá khách giữ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khuyến mãi"],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 399000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: true });
    // đạt nếu: không áp 399k lặng (giữ 0 + vàng thiếu giá khách) hoặc cảnh báo rõ cột khuyến mãi
    const silentPromo = plan[0]?.price === 399000 && pv.rows[0].warnings.length === 0;
    expect(silentPromo, JSON.stringify(pv.rows[0])).toBe(false);
  });
  it.each([
    ["XS", "Vật tư sửa chữa", "PIN-IPXS", 210000],
    ["XS", "Phụ tùng pin", "PIN-IPXS", 210000],
    ["XS", "Hàng hóa", "PIN-IPXS", 210000],
  ])("nhóm %s + %s: hợp lệ hoặc đỏ rõ, cấm cộng tồn lặng sai nhóm", (name, group, sku, cost) => {
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], [name, group, sku, 2, cost]], products);
    if (pv.rows[0].status === "valid") {
      expect(pv.rows[0].sku).toBe(sku);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    } else {
      expect(planExcelImport(pv, products, { updatePrice: false })).toEqual([]);
    }
  });
  it("SKU dính PINIPXS / PIN IPXS khớp mã đã có hoặc đỏ rõ, không tạo mã mới lặng", () => {
    for (const sku of ["PINIPXS", "PIN IPXS"]) {
      const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"], ["XS", "Pin", sku, 2, 210000]], products);
      const silentNew = pv.rows[0].status === "valid" && pv.rows[0].sku !== "PIN-IPXS";
      expect(silentNew, `${sku} :: ${JSON.stringify(pv.rows[0])}`).toBe(false);
    }
  });
  it("IMEI trùng máy đã có ghi dấu chấm đỏ; giá khách N/A vàng nhập được", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["iPhone 13", "Điện thoại", "3500.0000.0000.099", 1, 9000000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("error");
    for (const missing of ["N/A", "n/a", "không có", "chưa cập nhật"]) {
      const pv2 = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, missing]], products);
      expect(pv2.rows[0].status, `${missing} :: ${pv2.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv2.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    }
  });
  it("tiêu đề kèm đơn vị + cột phụ STT/NCC/Ngày: ánh xạ đúng", () => {
    const pv = buildExcelPreview(
      [["STT", "Nhà cung cấp", "Hàng hóa", "Nhóm", "Mã SKU", "SL giao hàng (cái)", "Giá gốc (VNĐ/cái)", "Ngày nhập"],
       [1, "NCC A", "XS", "Pin", "PIN-IPXS", 2, 210000, "30/12/2026"]], products, { 0: "ignore" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].importQty).toBe(2);
    expect(pv.rows[0].cost).toBe(210000);
  });
});

describe("checker v9: dịch vụ + 3 đường + SALES + hủy", () => {
  it.each([
    "Nhập kho 1 dịch vụ thay vỏ, vốn 0, giá khách 350k",
    "Nhập kho 1 dịch vụ thay khung máy, vốn 0, giá khách 600k",
    "Nhập kho 1 dịch vụ sửa nguồn, vốn 0, giá khách 400k",
    "Nhập kho 1 dịch vụ thay IC sạc, vốn 50k, giá khách 300k",
  ])("%s -> Bản nháp kho dịch vụ, không cướp SKU linh kiện/ốp/pin", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(["PIN-IPXS", "OP-IPXS", "MH-IPXS", "CL-IPXS"]).not.toContain(r.draft?.sku);
  });
  it("dịch vụ vốn rác/âm chặn cả câu lệnh + Excel + form; vốn 0 hợp lệ 3 đường", () => {
    expect(run("Nhập kho 1 dịch vụ thay vỏ, vốn abc, giá khách 350k").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ thay vỏ, vốn -10k, giá khách 350k").ok).toBe(false);
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
      ["Thay vỏ", "Dịch vụ", "DV-TV", 1, 0, 350000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    const form = validateImportRow({ name: "Thay vỏ", kind: "dich_vu", sku: "DV-TV", importQty: 1, cost: 0, price: 350000 }, products);
    expect(form.checkStatus).not.toBe("red");
    const formBad = validateImportRow({ name: "Thay vỏ", kind: "dich_vu", sku: "DV-TV", importQty: 1, cost: -1, price: 350000 }, products);
    expect(formBad.checkStatus).toBe("red");
  });
  it("3 đường cùng POCO X8 Pro vốn 360k dấu |: cùng SKU tồn 0->2 vàng đúng câu spec", () => {
    const cmd = run("Nhập kho pin POCO X8 Pro | hai viên, vốn 360k");
    expect(cmd.ok, `${cmd.answer} :: ${cmd.warnings.join(";")}`).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-XMX8PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 360000, checkStatus: "yellow" });
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL giao hàng", "Giá gốc"],
      ["X8 Pro", "Pin", "PIN-XMX8PRO", 2, 360000]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-XMX8PRO", importQty: 2, checkStatus: "yellow" });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "X8 Pro", kind: "pin", sku: "PIN-XMX8PRO", existingId: "px8pro", importQty: 2, cost: 360000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-XMX8PRO", currentQty: 0, importQty: 2, afterQty: 2, checkStatus: "yellow" });
    expect(cmd.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
    expect(cmd.answer).toContain("Bản nháp kho");
  });
  it("SALES nhập dấu | chặn ADMIN; hủy/parse không đổi dataset; plan không trường tiền/quỹ/đơn/nợ", () => {
    expect(run("Nhập kho pin XS | hai viên, vốn 210k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    run("Nhập kho pin XS | hai viên, vốn 210k");
    const pv = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "SL giao hàng", "Giá gốc"], ["XS", "Pin", "PIN-IPXS", 2, 210000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(JSON.stringify(products)).toBe(before);
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|order|debt|quy/i);
  });
});
