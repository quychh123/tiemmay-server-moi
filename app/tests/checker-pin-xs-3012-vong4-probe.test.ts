// CHECKER ĐỘC LẬP VÒNG 4 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 4 vòng + checker 3 vòng: hãng/dòng con khác
// (Redmi/POCO/Mi/ZTE, S23 Ultra/FE, A04s, Reno 11F, Sony/Motorola/
// iQOO/Nothing/Asus, 16e), SL dạng khác (SL không hai chấm + viên,
// xN viên, 2v, chục, hai mươi), Excel cột Tồn hiện tại + SL nhập
// cùng file, tên subset hãng khác, SKU định dạng, dịch vụ vốn 0,
// 3 đường, SALES, hủy không đổi. Kỳ vọng theo spec anh chốt:
// món đã có phải khớp SKU thật không tự sinh trùng; lặng sai
// SKU/SL/tồn = FAIL; dạng viết tắt mơ hồ (chục/sam sung/ss) chỉ
// cần đúng hoặc chặn hỏi rõ, cấm lặng sai.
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
  pin("pxs", "PIN-IPXS", "XS", 200000), pin("pxsm", "PIN-IPXSM", "XSM", 220000),
  pin("p13mini", "PIN-IP13MINI", "13 mini", 300000),
  pin("p16e", "PIN-IP16E", "16e", 400000), pin("p16", "PIN-IP16", "16", 420000, 800000, 1),
  pin("pa04", "PIN-SSA04", "A04", 170000, 330000, 1), pin("pa04s", "PIN-SSA04S", "A04s", 175000),
  pin("ps23", "PIN-SSS23", "S23", 300000), pin("ps23u", "PIN-SSS23ULTRA", "S23 Ultra", 380000),
  pin("ps23fe", "PIN-SSS23FE", "S23 FE", 280000),
  pin("pn13", "PIN-XMNOTE13", "Note 13", 210000), pin("pn13p", "PIN-XMNOTE13PRO", "Note 13 Pro", 240000),
  pin("pr13c", "PIN-XM13C", "13C", 180000), pin("ppoco", "PIN-XMX6", "X6", 220000),
  pin("preno", "PIN-OPRENO11", "Reno 11", 230000), pin("prenoF", "PIN-OPRENO11F", "Reno 11F", 225000),
  pin("pson", "PIN-SONYX10", "Xperia 10", 260000), pin("pmoto", "PIN-MOTOG54", "G54", 190000),
  pin("piqoo", "PIN-IQOOZ9", "Z9", 210000), pin("pnoth", "PIN-NOTHING2", "Phone 2", 320000),
  pin("pasus", "PIN-ASUSROG8", "ROG 8", 400000), pin("pzte", "PIN-ZTEA75", "A75", 150000),
  P({ id: "mha04", sku: "MH-SSA04", name: "A04", kind: "linh_kien", cost: 500000, price: 900000, qty: 1 }),
  P({ id: "cla04", sku: "CL-SSA04", name: "A04", kind: "cuong_luc", cost: 15000, price: 50000, qty: 9 }),
  P({ id: "cu25", sku: "CU-SS25W", name: "25W", cost: 120000, price: 250000, qty: 4 }),
  P({ id: "tnapp", sku: "TN-APP2", name: "AirPods Pro 2", cost: 250000, price: 450000, qty: 3 }),
  P({ id: "sdp20", sku: "SDP-XM20000", name: "20000mAh", cost: 280000, price: 450000, qty: 2 }),
  P({ id: "simvina", sku: "SIM-VINA", name: "Vinaphone", kind: "sim", cost: 30000, price: 50000, qty: 20 }),
  P({ id: "cap", sku: "CAP-TC", name: "Type-C", cost: 35000, price: 89000, qty: 10 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  P({ id: "phone1", sku: "350000000000077", imei: "350000000000077", name: "iPhone 16 128GB", kind: "may_iphone", cost: 16000000, price: 19000000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const H = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

describe("checker v4: hãng/dòng con/model ngoài danh sách cũ", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A04s, vốn 175k", "PIN-SSA04S"],
    ["Nhập kho 2 pin Samsung S23 Ultra, vốn 380k", "PIN-SSS23ULTRA"],
    ["Nhập kho 2 pin Samsung S23 FE, vốn 280k", "PIN-SSS23FE"],
    ["Nhập kho 2 pin Oppo Reno 11F, vốn 225k", "PIN-OPRENO11F"],
    ["Nhập kho 2 pin Sony Xperia 10, vốn 260k", "PIN-SONYX10"],
    ["Nhập kho 2 pin Motorola G54, vốn 190k", "PIN-MOTOG54"],
    ["Nhập kho 2 pin iQOO Z9, vốn 210k", "PIN-IQOOZ9"],
    ["Nhập kho 2 pin Nothing Phone 2, vốn 320k", "PIN-NOTHING2"],
    ["Nhập kho 2 pin Asus ROG 8, vốn 400k", "PIN-ASUSROG8"],
    ["Nhập kho 2 pin iPhone 16e, vốn 400k", "PIN-IP16E"],
    ["Nhập kho 2 pin 13 mini, vốn 300k", "PIN-IP13MINI"],
    ["Nhập kho 2 củ sạc Samsung 25W, vốn 120k", "CU-SS25W"],
    ["Nhập kho 2 tai nghe AirPods Pro 2, vốn 250k", "TN-APP2"],
    ["Nhập kho 2 sạc dự phòng Xiaomi 20000mAh, vốn 280k", "SDP-XM20000"],
    ["Nhập kho 10 SIM Vinaphone, vốn 30k", "SIM-VINA"],
    ["Nhập kho 10 sim vina, vốn 30k", "SIM-VINA"],
    ["Nhập kho 5 cường lực Samsung A04, vốn 15k", "CL-SSA04"],
    // Dòng con/hãng thật của tiệm: Redmi/POCO là tên khách gọi,
    // kho tên ngắn + SKU mã XM; ZTE ghi đầy đủ trong SKU.
    ["Nhập kho 2 pin Xiaomi Redmi Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin Redmi Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin Xiaomi Note 13 Pro, vốn 240k", "PIN-XMNOTE13PRO"],
    ["Nhập kho 2 pin Redmi 13C, vốn 180k", "PIN-XM13C"],
    ["Nhập kho 2 pin Mi 13C, vốn 180k", "PIN-XM13C"],
    ["Nhập kho 2 pin POCO X6, vốn 220k", "PIN-XMX6"],
    ["Nhập kho 2 pin ZTE A75, vốn 150k", "PIN-ZTEA75"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("hỏi giá/bán/phiếu dòng con đúng SKU; SALES không lộ vốn", () => {
    expect(run("Giá pin Samsung S23 Ultra bao nhiêu").answer).toContain("PIN-SSS23ULTRA");
    expect(run("Giá củ sạc Samsung 25W bao nhiêu").answer).toContain("CU-SS25W");
    expect(run("Giá pin Redmi 13C bao nhiêu").answer).toContain("PIN-XM13C");
    expect(run("Giá pin POCO X6 bao nhiêu").answer).toContain("PIN-XMX6");
    expect(run("Giá pin ZTE A75 bao nhiêu").answer).toContain("PIN-ZTEA75");
    const sell = run("Bán 1 pin Redmi 13C");
    expect(sell.warnings.join(" ")).toContain("PIN-XM13C");
    const ticket = run("Tạo phiếu thay pin Redmi 13C cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-XM13C");
    const s = run("Giá củ sạc Samsung 25W bao nhiêu", false);
    expect(s.answer).toContain("CU-SS25W");
    expect(s.answer).not.toContain("120.000");
    expect(run("Nhập kho 2 pin Redmi 13C, vốn 180k", false).ok).toBe(false);
  });
  it("viết tắt mơ hồ (sam sung/ss/chục): đúng SKU/SL hoặc chặn hỏi rõ, cấm lặng sai", () => {
    for (const [cmd, sku, qty] of [
      ["Nhập kho 2 pin sam sung A04, vốn 170k", "PIN-SSA04", 2],
      ["Nhập kho 2 pin ss A04, vốn 170k", "PIN-SSA04", 2],
      ["Nhập kho 1 chục cáp Type-C, vốn 35k", "CAP-TC", 10],
      ["Nhập kho nửa chục cáp Type-C, vốn 35k", "CAP-TC", 5],
    ] as const) {
      const r = run(cmd);
      if (r.ok) {
        expect(r.draft?.sku, cmd).toBe(sku);
        expect(r.draft?.qty, cmd).toBe(qty);
        expect(r.draft?.existingProductId, cmd).toBeTruthy();
      }
    }
  });
});

describe("checker v4: SL dạng khác", () => {
  it.each([
    ["Nhập kho hai mươi cáp Type-C, vốn 35k", "CAP-TC", 20],
    ["Nhập kho 2 viên pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS 2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, số lượng: 2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS (2 viên), vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL:2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL 2, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho 2 cái pin XS, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS 2 cái, vốn 210k", "PIN-IPXS", 2],
    // Nhãn SL không hai chấm + đơn vị / xN + đơn vị: cùng họ
    // SL nhãn vòng 3, cấm tự sinh trùng hoặc qty lặng sai.
    ["Nhập kho pin XS, SL 2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS, SL x2 viên, vốn 210k", "PIN-IPXS", 2],
    ["Nhập kho pin XS x2 viên, vốn 210k", "PIN-IPXS", 2],
  ])("%s -> %s qty %i", (cmd, sku, qty) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
  });
  it("2v/x2 cái viết tắt: đúng qty+SKU hoặc chặn, cấm nháp qty 1 tự sinh", () => {
    for (const cmd of ["Nhập kho 2v pin XS, vốn 210k", "Nhập kho pin XS x2 cái, vốn 210k"]) {
      const r = run(cmd);
      if (r.ok) {
        expect(r.draft?.sku, cmd).toBe("PIN-IPXS");
        expect(r.draft?.qty, cmd).toBe(2);
      }
    }
  });
});

describe("checker v4: Excel cột/nhóm/tên/SKU/IMEI/dịch vụ", () => {
  it.each([
    ["tên A04s lệch SKU A04", ["A04s", "Pin Samsung", "PIN-SSA04", 2, 175000, ""]],
    ["tên S23 Ultra lệch SKU S23", ["S23 Ultra", "Pin", "PIN-SSS23", 2, 380000, ""]],
    ["tên S23 lệch SKU S23 Ultra", ["S23", "Pin", "PIN-SSS23ULTRA", 2, 300000, ""]],
    ["tên Note 13 Pro lệch SKU Note 13", ["Note 13 Pro", "Pin", "PIN-XMNOTE13", 2, 240000, ""]],
    ["tên Pin Oppo A04 lệch SKU Samsung", ["Pin Oppo A04", "Pin", "PIN-SSA04", 2, 170000, ""]],
    ["nhóm Ốp lệch SKU pin", ["XS", "Ốp", "PIN-IPXS", 2, 210000, ""]],
    ["nhóm Cáp sạc lệch SKU pin", ["XS", "Cáp sạc", "PIN-IPXS", 2, 210000, ""]],
  ])("đỏ: %s — plan rỗng", (_l, row) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
  it.each([
    ["tên đầy đủ Pin Samsung Galaxy A04", ["Pin Samsung Galaxy A04", "Pin", "PIN-SSA04", 2, 170000, 330000], "PIN-SSA04"],
    ["tên Redmi Note 13 Pro + SKU XM", ["Redmi Note 13 Pro", "Pin", "PIN-XMNOTE13PRO", 2, 240000, ""], "PIN-XMNOTE13PRO"],
    ["tên POCO X6 + SKU XM", ["POCO X6", "Pin", "PIN-XMX6", 2, 220000, ""], "PIN-XMX6"],
    ["tên ZTE A75 + SKU ZTE", ["ZTE A75", "Pin", "PIN-ZTEA75", 2, 150000, ""], "PIN-ZTEA75"],
    ["SKU khoảng trắng đầu cuối", ["XS", "Pin", " PIN-IPXS ", 2, 210000, ""], "PIN-IPXS"],
    ["SKU thường pin-ipxs", ["XS", "Pin", "pin-ipxs", 2, 210000, ""], "PIN-IPXS"],
    ["SL +2 cái, giá 210k", ["XS", "Pin", "PIN-IPXS", "+2 cái", "210k", ""], "PIN-IPXS"],
    ["giá 210.000 VNĐ", ["XS", "Pin", "PIN-IPXS", " 2 ", "210.000 VNĐ", ""], "PIN-IPXS"],
    ["dịch vụ vốn 0đ", ["Vệ sinh loa", "Dịch vụ", "DV-VSL", 1, "0đ", 80000], "DV-VSL"],
    ["dịch vụ trống vốn+giá khách vàng", ["Vệ sinh loa", "Dịch vụ", "DV-VSL", 1, "", ""], "DV-VSL"],
    ["nhóm Màn hình Samsung", ["A04", "Màn hình Samsung", "MH-SSA04", 1, 500000, 900000], "MH-SSA04"],
    ["nhóm Củ sạc", ["25W", "Củ sạc", "CU-SS25W", 2, 120000, 250000], "CU-SS25W"],
  ])("hợp lệ: %s", (_l, row, sku) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.sku).toBe(sku);
  });
  it("file có cả Tồn hiện tại + SL nhập: lấy SL nhập, cấm lấy tồn hiện tại làm SL", () => {
    for (const [hdr, row] of [
      [["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", "SL nhập", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Tồn hiện tại", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 2, 99, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "Tồn kho", "Số lượng nhập kho", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "Tồn", "SL nhập kho", "Giá gốc", "Giá khách"], ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""]],
    ] as any[]) {
      const pv = buildExcelPreview([hdr, row], products);
      expect(pv.rows[0].status, hdr.join("/")).toBe("valid");
      expect(pv.rows[0].importQty, hdr.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });
  it("2 máy khác IMEI cùng tên: plan đúng 2 máy qty 1", () => {
    const pv = buildExcelPreview([H,
      ["iPhone 16 128GB", "Điện thoại", "350000000000088", 1, 16000000, 19000000],
      ["iPhone 16 128GB", "Điện thoại", "350000000000099", 1, 16000000, 19000000]], products);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan).toHaveLength(2);
    expect(plan.every((p: any) => p.qty === 1)).toBe(true);
  });
});

describe("checker v4: dịch vụ/3 đường/hủy", () => {
  it("dịch vụ câu lệnh vốn 0đ + dịch vụ mới; form dịch vụ vốn 0 xanh, tên lệch đỏ, SL âm đỏ", () => {
    const a = run("Nhập kho 1 dịch vụ vệ sinh máy, vốn 0đ, giá khách 100k");
    expect(a.ok, a.answer).toBe(true);
    expect(a.draft?.sku).toBe("DV-VS");
    expect(validateImportRow({ name: "Vệ sinh loa", kind: "dich_vu", sku: "DV-VSL", importQty: 1, cost: 0, price: 80000 }, products).checkStatus).toBe("green");
    expect(validateImportRow({ name: "S23 Ultra", kind: "pin", sku: "PIN-SSS23", importQty: 2, cost: 380000, price: null }, products).checkStatus).toBe("red");
    expect(validateImportRow({ name: "XS", kind: "pin", sku: "PIN-IPXS", existingId: "pxs", importQty: -2, cost: 210000, price: null }, products).checkStatus).toBe("red");
  });
  it("3 đường A04 cùng SKU/tồn 1->3 giữ giá khách; hủy không đổi dataset; plan không tiền/quỹ", () => {
    const before = JSON.stringify(ds);
    const cmd = run("Nhập kho 2 pin Samsung A04, vốn 170k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-SSA04", currentQty: 1, importQty: 2, afterQty: 3, cost: 170000, price: 330000 });
    const pv = buildExcelPreview([H, ["A04", "Pin", "PIN-SSA04", 2, 170000, ""]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-SSA04", currentQty: 1, afterQty: 3, status: "valid" });
    const form = validateImportRow({ name: "A04", kind: "pin", sku: "PIN-SSA04", existingId: "pa04", importQty: 2, cost: 170000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-SSA04", afterQty: 3, price: 330000, checkStatus: "yellow" });
    expect(JSON.stringify(ds)).toBe(before);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
  });
});
