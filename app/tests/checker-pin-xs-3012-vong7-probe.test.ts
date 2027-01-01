// CHECKER ĐỘC LẬP VÒNG 7 (30/12) — probe ĐỐI KHÁNG MỚI ngoài danh
// sách builder 7 vòng + checker 6 vòng: hãng/model 2025 khác
// (Galaxy A17/A26/A36/A56/S25 Ultra/Z Flip 7, Reno 14/Find X8,
// Vivo V50/X200, Realme 14/C75, Xiaomi 15/Redmi Note 14 Pro/POCO
// X7 Pro, Honor 400/Magic 7 Pro, Huawei Mate 70/Pura 70, Tecno
// Camon 40, Infinix Note 50, OnePlus 13, Pixel 10, Moto Edge 50,
// ROG Phone 9, iQOO 13, Nothing Phone 3a), SL dấu phân đoạn khác
// (: ; / | phẩy-segment/nhãn =/ngoặc chữ), Excel cột SL yêu cầu/
// cần nhập/bổ sung/nhận/về/đặt mua + HAI cột SL rõ khác số (đặt
// vs nhập thật), nhóm/giá/tên/SKU biến thể mới, dịch vụ vốn 0/rác,
// 3 đường, SALES, hủy không đổi. Kỳ vọng spec: món đã có khớp SKU
// thật không tự sinh trùng; lặng sai SKU/SL/tiền/tồn, đỏ oan =
// FAIL; mơ hồ thật đúng hoặc chặn hỏi rõ đều đạt. Đồng nghĩa nhân
// tạo ngoài nghiệp vụ không đưa vào probe (ghi rõ: không bỏ qua
// ca nghiệp vụ thật nào trong probe).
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
  pin("pa17", "PIN-SSA17", "A17", 140000), pin("pa26", "PIN-SSA26", "A26", 160000),
  pin("pa36", "PIN-SSA36", "A36", 180000), pin("pa56", "PIN-SSA56", "A56", 220000),
  pin("ps25u", "PIN-SSS25ULTRA", "S25 Ultra", 450000),
  pin("pzflip7", "PIN-SSZFLIP7", "Z Flip 7", 370000),
  pin("preno14", "PIN-OPRENO14", "Reno 14", 280000), pin("pfindx8", "PIN-OPFINDX8", "Find X8", 400000),
  pin("pv50", "PIN-VVV50", "V50", 260000), pin("px200", "PIN-VVX200", "X200", 420000),
  pin("prm14", "PIN-REALME14", "14", 230000), pin("pc75", "PIN-REALMEC75", "C75", 170000),
  pin("pxm15", "PIN-XM15", "15", 430000), pin("pnote14pro", "PIN-XMNOTE14PRO", "Note 14 Pro", 300000),
  pin("px7pro", "PIN-XMX7PRO", "X7 Pro", 310000),
  pin("ph400", "PIN-HN400", "400", 290000), pin("pmagic7pro", "PIN-HNMAGIC7PRO", "Magic 7 Pro", 440000),
  pin("pmate70", "PIN-HWMATE70", "Mate 70", 460000), pin("ppura70", "PIN-HWPURA70", "Pura 70", 440000),
  pin("pcamon40", "PIN-TCCAMON40", "Camon 40", 240000),
  pin("pnote50", "PIN-INFINIXNOTE50", "Note 50", 250000),
  pin("pop13", "PIN-ONEPLUS13", "13", 450000),
  pin("ppix10", "PIN-PIXEL10", "10", 400000),
  pin("pedge50", "PIN-MOTOEDGE50", "Edge 50", 270000),
  pin("prog9", "PIN-ASUSROG9", "ROG Phone 9", 480000),
  pin("piqoo13", "PIN-IQOO13", "13", 440000),
  pin("pnothing3a", "PIN-NOTHING3A", "Phone 3a", 260000),
  P({ id: "mhx7pro", sku: "MH-XMX7PRO", name: "X7 Pro", kind: "linh_kien", cost: 1800000, price: 2600000, qty: 1 }),
  P({ id: "opa56", sku: "OP-SSA56", name: "A56", kind: "phu_kien", cost: 40000, price: 100000, qty: 5 }),
  P({ id: "clpix10", sku: "CL-PIXEL10", name: "10", kind: "cuong_luc", cost: 25000, price: 70000, qty: 9 }),
  P({ id: "cap", sku: "CAP-TC", name: "Type-C", cost: 35000, price: 89000, qty: 10 }),
  P({ id: "vs", sku: "DV-VS", name: "Vệ sinh máy", kind: "dich_vu", cost: 0, price: 100000, qty: 1 }),
  P({ id: "phone1", sku: "350000000000077", imei: "350000000000077", name: "iPhone 17 256GB", kind: "may_iphone", cost: 21000000, price: 24000000, qty: 1 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const H = ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"];

describe("checker v7: hãng/model 2025 ngoài danh sách cũ", () => {
  it.each([
    ["Nhập kho 2 pin Samsung A17, vốn 140k", "PIN-SSA17"],
    ["Nhập kho 2 pin Samsung Galaxy A26, vốn 160k", "PIN-SSA26"],
    ["Nhập kho 2 pin Galaxy A36, vốn 180k", "PIN-SSA36"],
    ["Nhập kho 2 pin Samsung A56, vốn 220k", "PIN-SSA56"],
    ["Nhập kho 2 pin Samsung S25 Ultra, vốn 450k", "PIN-SSS25ULTRA"],
    ["Nhập kho 2 pin Galaxy Z Flip 7, vốn 370k", "PIN-SSZFLIP7"],
    ["Nhập kho 2 pin Z Flip 7, vốn 370k", "PIN-SSZFLIP7"],
    ["Nhập kho 2 pin Oppo Reno 14, vốn 280k", "PIN-OPRENO14"],
    ["Nhập kho 2 pin Oppo Find X8, vốn 400k", "PIN-OPFINDX8"],
    ["Nhập kho 2 pin Vivo V50, vốn 260k", "PIN-VVV50"],
    ["Nhập kho 2 pin Vivo X200, vốn 420k", "PIN-VVX200"],
    ["Nhập kho 2 pin Realme 14, vốn 230k", "PIN-REALME14"],
    ["Nhập kho 2 pin Realme C75, vốn 170k", "PIN-REALMEC75"],
    ["Nhập kho 2 pin Xiaomi 15, vốn 430k", "PIN-XM15"],
    ["Nhập kho 2 pin Redmi Note 14 Pro, vốn 300k", "PIN-XMNOTE14PRO"],
    ["Nhập kho 2 pin Xiaomi Note 14 Pro, vốn 300k", "PIN-XMNOTE14PRO"],
    ["Nhập kho 2 pin POCO X7 Pro, vốn 310k", "PIN-XMX7PRO"],
    ["Nhập kho 2 pin POCO (X7 Pro), vốn 310k", "PIN-XMX7PRO"],
    ["Nhập kho 2 pin Honor 400, vốn 290k", "PIN-HN400"],
    ["Nhập kho 2 pin Honor Magic 7 Pro, vốn 440k", "PIN-HNMAGIC7PRO"],
    ["Nhập kho 2 pin Huawei Mate 70, vốn 460k", "PIN-HWMATE70"],
    ["Nhập kho 2 pin Huawei Pura 70, vốn 440k", "PIN-HWPURA70"],
    ["Nhập kho 2 pin Tecno Camon 40, vốn 240k", "PIN-TCCAMON40"],
    ["Nhập kho 2 pin Infinix Note 50, vốn 250k", "PIN-INFINIXNOTE50"],
    ["Nhập kho 2 pin OnePlus 13, vốn 450k", "PIN-ONEPLUS13"],
    ["Nhập kho 2 pin Pixel 10, vốn 400k", "PIN-PIXEL10"],
    ["Nhập kho 2 pin Google Pixel 10, vốn 400k", "PIN-PIXEL10"],
    ["Nhập kho 2 pin Moto Edge 50, vốn 270k", "PIN-MOTOEDGE50"],
    ["Nhập kho 2 pin Motorola Edge 50, vốn 270k", "PIN-MOTOEDGE50"],
    ["Nhập kho 2 pin Asus ROG Phone 9, vốn 480k", "PIN-ASUSROG9"],
    ["Nhập kho 2 pin iQOO 13, vốn 440k", "PIN-IQOO13"],
    ["Nhập kho 2 pin Nothing Phone 3a, vốn 260k", "PIN-NOTHING3A"],
    ["Nhập kho 1 màn hình POCO X7 Pro, vốn 1800k", "MH-XMX7PRO"],
    ["Nhập kho 5 ốp lưng Samsung A56, vốn 40k", "OP-SSA56"],
    ["Nhập kho 10 cường lực Pixel 10, vốn 25k", "CL-PIXEL10"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung S25, vốn 450k", "PIN-SSS25ULTRA"],
      ["Nhập kho 2 pin POCO X7, vốn 310k", "PIN-XMX7PRO"],
      ["Nhập kho 2 pin Redmi Note 14, vốn 300k", "PIN-XMNOTE14PRO"],
      ["Nhập kho 2 pin Honor Magic 7, vốn 440k", "PIN-HNMAGIC7PRO"],
      ["Nhập kho 2 pin Oppo A56, vốn 220k", "PIN-SSA56"],
      ["Nhập kho 2 pin Samsung A57, vốn 220k", "PIN-SSA56"],
      ["Nhập kho 2 pin Pixel 10 Pro, vốn 400k", "PIN-PIXEL10"],
    ] as const) {
      const r = run(cmd);
      if (r.ok) {
        expect(r.draft?.sku, cmd).not.toBe(badSku);
        expect(r.draft?.existingProductId, cmd).toBeFalsy();
      }
    }
  });
  it("hỏi giá/bán/phiếu model mới đúng SKU; SALES không lộ vốn, nhập chặn ADMIN", () => {
    expect(run("Giá pin Samsung S25 Ultra bao nhiêu").answer).toContain("PIN-SSS25ULTRA");
    expect(run("Giá pin POCO X7 Pro bao nhiêu").answer).toContain("PIN-XMX7PRO");
    expect(run("Giá pin Pixel 10 bao nhiêu").answer).toContain("PIN-PIXEL10");
    const sell = run("Bán 1 pin POCO X7 Pro");
    expect(sell.warnings.join(" ")).toContain("PIN-XMX7PRO");
    const ticket = run("Tạo phiếu thay pin Samsung A56 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" ")).toContain("PIN-SSA56");
    const s = run("Giá pin Samsung S25 Ultra bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSS25ULTRA");
    expect(s.answer).not.toContain("450.000");
    expect(run("Nhập kho 2 pin Samsung A56, vốn 220k", false).ok).toBe(false);
  });
});

describe("checker v7: SL dấu phân đoạn/nhãn/ngoặc dạng khác", () => {
  it.each([
    ["Nhập kho pin XS: hai viên, vốn 210k", 2],
    ["Nhập kho pin XS; hai viên, vốn 210k", 2],
    ["Nhập kho pin XS, hai viên, vốn 210k", 2],
    ["Nhập thêm pin XS, hai viên, vốn 210k", 2],
    ["Nhập kho pin XS, SL = hai, vốn 210k", 2],
    ["Nhập kho pin XS, số lượng = hai viên, vốn 210k", 2],
    ["Nhập kho pin XS [2 viên], vốn 210k", 2],
    ["Nhập kho pin XS {x2}, vốn 210k", 2],
    ["Nhập kho pin XS (SL hai), vốn 210k", 2],
    ["Nhập kho pin XS (số lượng: hai), vốn 210k", 2],
    ["Nhập kho (hai viên) pin XS, vốn 210k", 2],
    ["Nhập kho pin XS — ba viên, vốn 210k", 3],
    ["Nhập kho ốp lưng Samsung A56 – hai cái, vốn 40k", 2],
  ])("%s -> qty %i đúng SKU đã có", (cmd, qty) => {
    const r = run(cmd);
    const sku = cmd.includes("ốp") ? "OP-SSA56" : "PIN-IPXS";
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.draft?.qty).toBe(qty);
  });
  it("dấu / ngăn SL: đúng qty+SKU hoặc chặn hỏi rõ, cấm lặng sai", () => {
    const r = run("Nhập kho pin XS / hai viên, vốn 210k");
    if (r.ok) {
      expect(r.draft?.sku).toBe("PIN-IPXS");
      expect(r.draft?.qty).toBe(2);
    }
  });
});

describe("checker v7: Excel cột SL họ đặt/mua/nhận + hai cột SL", () => {
  it("cột SL yêu cầu/cần nhập/bổ sung/nhận/về/đặt mua ưu tiên hơn Tồn mọi thứ tự", () => {
    for (const col of ["SL yêu cầu", "Số lượng yêu cầu", "SL cần nhập", "SL bổ sung",
      "SL nhận hàng", "SL hàng về", "Đặt mua SL", "SL mua thêm", "Qty to order",
      "Quantity ordered", "SL nhập về", "Số lượng đặt mua"]) {
      for (const hdr of [
        ["Hàng hóa", "Nhóm", "SKU", col, "Tồn hiện tại", "Giá gốc", "Giá khách"],
        ["Hàng hóa", "Nhóm", "SKU", "Tồn hiện tại", col, "Giá gốc", "Giá khách"],
      ]) {
        const row = hdr[3] === col
          ? ["XS", "Pin", "PIN-IPXS", 2, 99, 210000, ""]
          : ["XS", "Pin", "PIN-IPXS", 99, 2, 210000, ""];
        const pv = buildExcelPreview([hdr, row], products);
        expect(pv.rows[0].status, col + " :: " + JSON.stringify(pv.rows[0])).toBe("valid");
        expect(pv.rows[0].importQty, col).toBe(2);
        expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty, col).toBe(2);
      }
    }
  });
  it("HAI cột SL rõ khác số: SL nhập thật thắng SL đặt, hoặc chặn/cảnh báo — cấm lặng lấy SL đặt", () => {
    for (const [hdr, row] of [
      [["Hàng hóa", "Nhóm", "SKU", "SL đặt hàng", "SL nhập kho", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập kho", "SL đặt hàng", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 2, 5, 210000, ""]],
      [["Hàng hóa", "Nhóm", "SKU", "SL mua", "SL nhận hàng", "Giá gốc", "Giá khách"],
       ["XS", "Pin", "PIN-IPXS", 5, 2, 210000, ""]],
    ] as any[]) {
      const pv = buildExcelPreview([hdr, row], products);
      const plan = planExcelImport(pv, products, { updatePrice: false });
      const warned = JSON.stringify(pv.rows[0]).match(/đặt|mua|nhận|nhập/i) &&
        (pv.rows[0].warnings?.length || pv.rows[0].info?.length || pv.rows[0].status === "error");
      // Đạt: plan qty = 2 (SL nhập/nhận thật) hoặc dòng đỏ/cảnh báo rõ hai cột.
      expect(plan[0]?.qty === 2 || pv.rows[0].status === "error" || !!warned,
        hdr.join("/") + " :: " + JSON.stringify(pv.rows[0]) + " plan=" + JSON.stringify(plan)).toBe(true);
      expect(plan[0]?.qty, hdr.join("/")).not.toBe(5);
    }
  });
  it.each([
    ["nhóm Pin thay thế", ["XS", "Pin thay thế", "PIN-IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["nhóm Linh kiện pin", ["XS", "Linh kiện pin", "PIN-IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["giá gốc 210.000 VND", ["XS", "Pin", "PIN-IPXS", 2, "210.000 VND", ""], "PIN-IPXS"],
    ["giá gốc 210,000đ", ["XS", "Pin", "PIN-IPXS", 2, "210,000đ", ""], "PIN-IPXS"],
    ["tên thừa khoảng trắng", ["  XS  ", "Pin", "PIN-IPXS", 2, 210000, ""], "PIN-IPXS"],
    ["tên đầy đủ Pin POCO X7 Pro", ["Pin POCO X7 Pro", "Pin", "PIN-XMX7PRO", 2, 310000, ""], "PIN-XMX7PRO"],
    ["dịch vụ thay lưng vốn 0", ["Thay lưng máy", "Dịch vụ", "DV-TL", 1, 0, 250000], "DV-TL"],
  ])("hợp lệ: %s", (_l, row, sku) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: false })[0]?.sku).toBe(sku);
  });
  it.each([
    ["tên S25 lệch SKU S25 Ultra", ["S25", "Pin", "PIN-SSS25ULTRA", 2, 450000, ""]],
    ["tên X7 lệch SKU X7 Pro", ["X7", "Pin", "PIN-XMX7PRO", 2, 310000, ""]],
    ["nhóm Ốp lưng lệch SKU pin A56", ["A56", "Ốp lưng", "PIN-SSA56", 2, 220000, ""]],
    ["SL 0 dạng 0.0", ["XS", "Pin", "PIN-IPXS", "0.0", 210000, ""]],
    ["giá khách rác 450k5", ["XS", "Pin", "PIN-IPXS", 2, 210000, "450k5"]],
  ])("đỏ: %s — plan rỗng", (_l, row) => {
    const pv = buildExcelPreview([H, row], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
  it("IMEI trùng máy đã có ghi dấu gạch: đỏ, plan rỗng", () => {
    const pv = buildExcelPreview([H,
      ["iPhone 17 256GB", "Điện thoại", "3500-0000-0000-077", 1, 21000000, 24000000]], products);
    expect(pv.rows[0].status, JSON.stringify(pv.rows[0])).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: false })).toHaveLength(0);
  });
});

describe("checker v7: dịch vụ/3 đường/hủy/SALES", () => {
  it("dịch vụ mới thay lưng vốn 0 câu lệnh + form; rác đỏ; SALES chặn", () => {
    const a = run("Nhập kho 1 dịch vụ thay lưng, vốn 0, giá khách 250k");
    expect(a.ok, a.answer + a.warnings.join(";")).toBe(true);
    expect(validateImportRow({ name: "Thay lưng máy", kind: "dich_vu", sku: "DV-TL", importQty: 1, cost: 0, price: 250000 }, products).checkStatus).toBe("green");
    expect(validateImportRow({ name: "Thay lưng máy", kind: "dich_vu", sku: "DV-TL", importQty: 1, cost: null, price: null }, products).checkStatus).not.toBe("red");
    expect(validateImportRow({ name: "Thay lưng máy", kind: "dich_vu", sku: "DV-TL", importQty: 1, cost: -5, price: 250000 }, products).checkStatus).toBe("red");
    expect(run("Nhập kho 1 dịch vụ thay lưng, vốn 0, giá khách 250k", false).ok).toBe(false);
  });
  it("3 đường POCO X7 Pro cùng SKU/tồn 0->2 vàng thiếu giá khách; hủy không đổi; plan không tiền/quỹ", () => {
    const before = JSON.stringify(ds);
    const cmd = run("Nhập kho 2 pin POCO X7 Pro, vốn 310k");
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-XMX7PRO", currentQty: 0, importQty: 2, afterQty: 2, cost: 310000, checkStatus: "yellow" });
    expect(cmd.draft?.preview.price ?? 0).toBe(0);
    expect(cmd.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(cmd.answer).toContain("Bản nháp kho");
    expect(cmd.answer).toContain("không đưa vào Giỏ thanh toán");
    expect(cmd.answer).not.toContain("Giỏ TT");
    expect(cmd.answer).not.toContain("Tổng giỏ nhập kho");
    const pv = buildExcelPreview([H, ["X7 Pro", "Pin", "PIN-XMX7PRO", 2, 310000, ""]], products);
    expect(pv.rows[0]).toMatchObject({ sku: "PIN-XMX7PRO", currentQty: 0, afterQty: 2, status: "valid", checkStatus: "yellow" });
    const form = validateImportRow({ name: "X7 Pro", kind: "pin", sku: "PIN-XMX7PRO", existingId: "px7pro", importQty: 2, cost: 310000, price: null }, products);
    expect(form).toMatchObject({ sku: "PIN-XMX7PRO", afterQty: 2, checkStatus: "yellow" });
    expect(form.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(ds)).toBe(before);
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(Object.keys(plan[0]).sort()).toEqual(["cost", "id", "kind", "name", "price", "qty", "sku"]);
    expect(plan[0].price).toBe(0);
  });
});
