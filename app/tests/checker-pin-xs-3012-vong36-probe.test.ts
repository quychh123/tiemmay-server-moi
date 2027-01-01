// CHECKER ĐỘC LẬP VÒNG 36 — probe ĐỐI KHÁNG MỚI ngoài builder
// Series/mẹ-con plausible kề (A58/Reno 18/V73/Note 19/X12/Honor 800/
// Note 72/Spark 62 + màn/ốp/cường lực) + subset/lệch hãng + hỏi/bán/
// phiếu/SALES; nhãn giá kề họ vòng 36 (chốt cuối cùng bán lẻ/khách lẻ
// phải thanh toán tiền/người mua lẻ phải trả tiền/cố định cuối cùng/
// niêm yết cuối cùng/đến tay khách lẻ); dịch vụ vốn 0; Excel Buy-Sell
// each/Purchase-Selling per item/Wholesale-Retail, NCC trade-import
// distributor/wholesale supplier/distribution company, placeholder
// đại lý chính thức/hãng sản xuất/tổng đại lý, vào-ra vào kho thực
// tế-dự kiến, đặt trước-nhận kho-giao khách; tiền tố về tiệm/cập bến
// + NCC tổng đại lý phân phối/đại lý chính thức/nhà sản xuất; nhãn
// tháng làm việc/Tiền vào két mọi màn + số clone nợ T11 thu T12.
// Không đồng nghĩa nhân tạo.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import {
  computeCashbookSummary, computeDashboardSummary,
  type Product, type StoreDataset,
} from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pin = (id: string, sku: string, name: string, cost = 150000, price = 0, qty = 0) =>
  P({ id, sku, name, kind: "pin", cost, price, qty });
const products: Product[] = [
  pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("pa58", "PIN-SSA58", "A58", 400000, 700000, 1),
  pin("preno18", "PIN-OPRENO18", "Reno 18", 380000, 0, 0),
  pin("pv73", "PIN-VVV73", "V73", 360000, 630000, 2),
  pin("pnote19", "PIN-XMNOTE19", "Note 19", 320000, 570000, 3),
  pin("px12", "PIN-XMX12", "X12", 340000, 0, 0),
  pin("ph800", "PIN-HN800", "800", 330000, 590000, 1),
  pin("pnote72", "PIN-IFNOTE72", "Note 72", 300000, 530000, 2),
  pin("pspark62", "PIN-TCSPARK62", "Spark 62", 280000, 0, 0),
  P({ id: "mhreno18", sku: "MH-OPRENO18", name: "Reno 18", kind: "linh_kien", cost: 1300000, price: 1880000, qty: 1 }),
  P({ id: "opv73", sku: "OP-VVV73", name: "V73", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla58", sku: "CL-SSA58", name: "A58", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx92", sku: "PK-X92", name: "Dây X92", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v36: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A58, vốn 400k", "PIN-SSA58"],
    ["Nhập kho 2 pin Oppo Reno 18, vốn 380k", "PIN-OPRENO18"],
    ["Nhập kho 2 pin Vivo V73, vốn 360k", "PIN-VVV73"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 19, vốn 320k", "PIN-XMNOTE19"],
    ["Nhập kho 2 pin Redmi Note 19, vốn 320k", "PIN-XMNOTE19"],
    ["Nhập kho 2 pin Xiaomi POCO X12, vốn 340k", "PIN-XMX12"],
    ["Nhập kho 2 pin Honor 800, vốn 330k", "PIN-HN800"],
    ["Nhập kho 2 pin Infinix Note 72, vốn 300k", "PIN-IFNOTE72"],
    ["Nhập kho 2 pin Tecno Spark 62, vốn 280k", "PIN-TCSPARK62"],
    ["Nhập kho 2 màn hình Oppo Reno 18, vốn 1,3 triệu, bán 1,88 triệu", "MH-OPRENO18"],
    ["Nhập kho 5 ốp lưng Vivo V73, vốn 35k, bán 90k", "OP-VVV73"],
    ["Nhập kho 10 cường lực Samsung A58, vốn 20k, bán 80k", "CL-SSA58"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A5, vốn 400k", "PIN-SSA58"],
      ["Nhập kho 2 pin Oppo Reno 1, vốn 380k", "PIN-OPRENO18"],
      ["Nhập kho 2 pin Vivo V7, vốn 360k", "PIN-VVV73"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 1, vốn 320k", "PIN-XMNOTE19"],
      ["Nhập kho 2 pin Honor 80, vốn 330k", "PIN-HN800"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 300k", "PIN-IFNOTE72"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 280k", "PIN-TCSPARK62"],
      ["Nhập kho 2 pin Oppo V73, vốn 360k", "PIN-VVV73"],
      ["Nhập kho 2 màn hình Oppo Reno 1, vốn 1,3 triệu, bán 1,88 triệu", "MH-OPRENO18"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 1 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 18 bao nhiêu").answer).toContain("MH-OPRENO18");
    expect(run("Bán 1 ốp lưng Vivo V73").answer).toContain("OP-VVV73");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 18 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO18");
    const salesAsk = run("Giá pin Samsung Galaxy A58 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA58");
    expect(salesAsk.answer).not.toContain("400.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 18, vốn 380k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 1 + SKU Reno 18 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 1", kind: "pin", sku: "PIN-OPRENO18", existingId: "preno18", importQty: 2, cost: 380000, price: 680000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 18", "Pin", "PIN-OPRENO18", 2, 380000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v36: nhãn giá kề họ vòng 36", () => {
  it.each([
    "Nhập kho 12 pin XS, giá chốt cuối cùng bán lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách lẻ phải thanh toán tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, người mua lẻ phải trả tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cuối cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, khách hàng lẻ phải thanh toán mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá đến tay khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, người dùng cuối phải trả tiền mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá chốt cuối cùng bán lẻ mỗi viên 300k",
    "Nhập kho 10 dây X92, vốn từng sợi 35k, giá chốt cuối cùng bán lẻ từng sợi 65k",
  ])("%s -> đúng SKU/SL/vốn-món/giá", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X92" : "PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(isDay ? 10 : 12);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 35000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 65000 : 300000);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch/ý hai thật/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá chốt cuối cùng bán lẻ 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá chốt cuối cùng bán lẻ abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá chốt cuối cùng bán lẻ 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá chốt cuối cùng bán lẻ mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v36: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ kiểm tra vân tay, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ sao lưu danh bạ, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ vệ sinh mic, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ kiểm tra vân tay, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ kiểm tra vân tay, vốn 0, giá khách 50k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ kiểm tra vân tay, vốn 0, giá khách 50k", false).ok).toBe(false);
  });
});

describe("checker v36: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Buy each", "Sell each"],
    ["Purchase per item", "Selling per item"],
    ["Wholesale each", "Retail per unit"],
    ["Supplier per unit", "Customer per unit"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Trade distributor", "Import distributor", "Wholesale supplier", "Distribution company", "Wholesale company"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["đại lý chính thức chưa báo giá", "hãng sản xuất chưa báo giá", "tổng đại lý chờ báo giá", "nhà sản xuất đang báo giá", "đại lý phân phối chính thức chờ báo giá", "hãng phân phối chưa báo giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL vào kho thực tế", "SL vào kho dự kiến"],
    ["Hàng vào thực tế", "Hàng vào dự kiến"],
    ["Actual in qty", "Expected in qty"],
    ["Qty in actual", "Qty in expected"],
  ])("cột %s=2 thắng %s=5 mọi thứ tự, plan 2", (realCol, altCol) => {
    for (const cols of [[altCol, realCol], [realCol, altCol]]) {
      const row = cols[0] === altCol ? [5, 2] : [2, 5];
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...cols, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", ...row, 210000]], products);
      expect(pv.rows[0].status, `${cols.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, cols.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
    }
  });
  it("đặt trước/nhận kho/giao khách -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt trước", "SL nhận kho", "SL giao khách"],
      ["Số lượng đặt trước", "Số lượng nhận kho", "Số lượng giao khách"],
    ]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...head, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
      expect(pv.rows[0].status, `${head.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, head.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
      expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|đặt|giao/i);
    }
  });
  it("chặn duy nhất + rác placeholder kèm số đỏ, plan rỗng", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "đại lý chính thức chưa báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v36: tiền tố/NCC mới + 3 đường Reno 18", () => {
  it.each([
    "Lô hàng mới về tiệm, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Chuyến này hàng mới về kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Đợt này hàng mới cập bến, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, hàng của tổng đại lý phân phối Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, hàng do đại lý chính thức Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lấy từ nhà sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X92", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X92"); }
  });
  it("nợ NCC tổng đại lý phân phối chặn; SALES tiền tố chặn; 3 đường Reno 18 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X92 đầu vào 35k bán ra 65k, còn thiếu tiền tổng đại lý phân phối Tuấn Anh").ok).toBe(false);
    expect(run("Lô hàng mới về tiệm, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 18, vốn 380k, giá chốt cuối cùng bán lẻ mỗi viên 680k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO18", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000, price: 680000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL vào kho thực tế", "SL vào kho dự kiến", "Purchase per item", "Selling per item", "Trade distributor"],
       ["Oppo Reno 18", "Pin", "PIN-OPRENO18", 2, 5, 380000, "đại lý chính thức chưa báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO18", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 18", kind: "pin", sku: "PIN-OPRENO18", existingId: "preno18", importQty: 2, cost: 380000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO18", currentQty: 0, importQty: 2, afterQty: 2, cost: 380000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v36 F: nhãn tháng làm việc/Tiền vào két mọi màn, số không đổi", () => {
  const ts = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
  const ticket = (o: any) => ({
    id: "t", status: "da_tra", model: "iPhone 12", imei: "", color: "", price: 0,
    parts: [], laborFee: 0, costTotal: 0, date: "2026-11-28", createdAt: ts(2026, 11, 28),
    customerName: "Khách clone", customerPhone: "", intake: "", note: "", partsNote: "",
    unlockPassword: "", conditionTags: [], accessories: [], warrantyMonths: 0,
    warrantyTest7: false, warrantyUntil: null, returnDate: "2026-11-30", paidAt: null,
    method: "chuyen_khoan", rev: 1, paymentModel: "debt", ...o,
  });
  const tickets: any[] = [
    ticket({ id: "t-a", price: 1500000, costTotal: 1040000, parts: [{ id: "p-a", name: "LK", cost: 1040000, sale: 1500000, productId: null, src: "ngoai" }] }),
    ticket({ id: "t-b", price: 1700000, costTotal: 1200000, parts: [{ id: "p-b", name: "LK", cost: 1200000, sale: 1700000, productId: null, src: "ngoai" }] }),
  ];
  const orders: any[] = [{
    id: "o-dec", ref: "DH", date: "2026-12-15", createdAt: ts(2026, 12, 15),
    customerName: "Khách clone", customerPhone: "", total: 650000, method: "tien_mat",
    note: "", warrantyMonths: 0, touchWarranty: false, linkedTicketId: null, status: "paid", rev: 1,
    items: [{ productId: null, sku: "PK", name: "Phụ kiện", kind: "phu_kien", price: 650000, cost: 400000, qty: 1, imei: "", color: "" }],
    paymentEvents: [{ paymentId: "pe-dec", orderId: "o-dec", amount: 650000, paymentMethod: "tien_mat", timestamp: ts(2026, 12, 15) }],
  }];
  const cash: any[] = [
    { id: "c-a", kind: "thu", amount: 1500000, method: "chuyen_khoan", note: "", date: "2026-12-15", createdAt: ts(2026, 12, 15), ticketId: "t-a", ticketPaymentId: "tp-a" },
    { id: "c-b", kind: "thu", amount: 1500000, method: "chuyen_khoan", note: "", date: "2026-11-20", createdAt: ts(2026, 11, 20), ticketId: "t-b", ticketPaymentId: "tp-b" },
    { id: "c-dec", kind: "thu", amount: 650000, method: "tien_mat", note: "", date: "2026-12-15", createdAt: ts(2026, 12, 15), orderId: "o-dec", orderPaymentId: "pe-dec" },
  ];
  it("số clone nợ T11 thu T12 + thu một phần khớp từng đồng Dashboard/Sổ quỹ/toàn năm", () => {
    const nov = computeDashboardSummary([], orders, tickets, cash, { year: 2026, month: 11 });
    expect([nov.realizedRevenue, nov.cashCollectedNet, nov.grossProfit, nov.debtTotal])
      .toEqual([3200000, 3000000, 901176, 200000]);
    expect(computeCashbookSummary(orders, tickets, cash, { year: 2026, month: 12 }, "collect").thu).toBe(2150000);
    expect(computeCashbookSummary(orders, tickets, cash, { year: 2026, month: 12 }, "order").thu).toBe(650000);
    for (const mode of ["collect", "order"] as const) {
      const all = computeCashbookSummary(orders, tickets, cash, { year: 2026, month: "all" }, mode);
      expect([all.thu, all.endBalance, all.profitGross, all.profitNet, all.debtTotal])
        .toEqual([3650000, 3650000, 1151176, 1151176, 200000]);
    }
  });
  it("nhãn mới đồng nhất Dashboard/Sổ quỹ/Robot, Đối soát dynamic, mode/testID/SALES gate giữ nguyên", () => {
    const android = readFileSync("components/dashboard-android.tsx", "utf8");
    const web = readFileSync("components/dashboard-web.tsx", "utf8");
    const cashbook = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    const robot = readFileSync("features/ai-bot/robot-intent.ts", "utf8");
    for (const src of [android, web]) {
      expect(src).toContain("Đã thu theo tháng làm việc");
      expect(src).toContain("Lời theo tháng làm việc");
      expect(src).toContain("Doanh thu theo tháng làm việc");
      expect(src).toContain("Lời ròng sau chi");
    }
    expect(cashbook).toContain("Tiền vào két");
    expect(cashbook).toContain("Theo tháng làm việc");
    expect(cashbook).toContain('period.month === "all" ? "Đối soát toàn năm" : "Đối soát kỳ"');
    expect(cashbook).toContain('cashbookMode === "collect"');
    expect(cashbook).toContain('testID: "cashbook-thu"');
    expect(cashbook).toContain('testID: "cashbook-profit"');
    expect(cashbook).toContain("<AdminOnlyGate>");
    expect(android).toContain("{showCost ? (");
    expect(robot).toContain("doanh thu theo tháng làm việc");
    expect(robot).toContain("Sổ quỹ tiền vào két");
  });
  it("không còn nhãn cũ gây rối trên UI: Ngày gốc/Cả năm/Đã thu thật/Thu thật/Lãi ròng", () => {
    const files = [
      "components/dashboard-android.tsx", "components/dashboard-web.tsx",
      "components/period-bar.tsx", "components/windows-main-tabs.tsx",
      "app/(tabs)/cashbook.tsx", "app/(tabs)/transactions.tsx",
      "app/(tabs)/orders.tsx", "app/(tabs)/settings.tsx", "app/(tabs)/backup.tsx",
    ];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const old of ["Ngày gốc:", "Cả năm", "Đã thu thật", "Lợi nhuận thực hiện",
        "Doanh thu thực hiện", "Thu thật trong kỳ", "Theo ngày đơn", "Lãi ròng"]) {
        expect(src, `${f} còn nhãn cũ "${old}"`).not.toContain(old);
      }
    }
  });
  it("Robot không còn nhãn kỳ (cả năm)/Sổ quỹ thu thật, dùng (toàn năm)/Tiền vào két", () => {
    const robot = readFileSync("features/ai-bot/robot-intent.ts", "utf8");
    expect(robot, "Robot còn nhãn kỳ (cả năm) thay vì (toàn năm)").not.toContain("(cả năm)");
    expect(robot).not.toContain("Sổ quỹ thu thật");
  });
});
