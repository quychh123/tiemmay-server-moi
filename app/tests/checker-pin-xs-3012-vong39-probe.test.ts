// CHECKER ĐỘC LẬP VÒNG 39 — probe ĐỐI KHÁNG MỚI ngoài builder
// Series/mẹ-con plausible kề tiếp (A61/Reno 21/V76/Note 22/X15/Honor 902/
// Note 75/Spark 65 + màn/ốp/cường lực) + subset/lệch hãng + hỏi/bán/phiếu/
// SALES; nhãn giá lẻ hoán vị mới + tổng lô; dịch vụ vốn 0 tên mới; Excel
// Buying-Customer unit/Wholesaler-Client unit, NCC wholesale distributor/
// distribution vendor/supplier company, placeholder đơn vị/bên/doanh nghiệp
// bán buôn sắp/chờ báo giá, vào-ra hàng về/nhận thực tế-dự kiến, đặt hàng-
// hàng nhận-hàng giao/purchase order-goods received-delivered; tiền tố hàng
// đó/cập bến + NCC xưởng máy/nhà máy sản xuất-chế tạo; sắp xếp Linh kiện
// SKU cụ thể thắng tên thiếu hậu tố/tên đầy đủ thắng SKU ngắn/17e/SKU 16e/
// keo-ron-vật tư dán pin-màn-camera-vỏ/substring/model mới/thêm-sửa-Excel/
// tải lại/hai SKU/không đổi dữ liệu; nhãn F. Không đồng nghĩa nhân tạo.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import { sortLinhKienInPlace, linhKienModelRank, linhKienGroupRank } from "../lib/linh-kien-sort";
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
  pin("pa61", "PIN-SSA61", "A61", 430000, 750000, 1),
  pin("preno21", "PIN-OPRENO21", "Reno 21", 410000, 0, 0),
  pin("pv76", "PIN-VVV76", "V76", 390000, 680000, 2),
  pin("pnote22", "PIN-XMNOTE22", "Note 22", 350000, 620000, 3),
  pin("px15", "PIN-XMX15", "X15", 370000, 0, 0),
  pin("ph902", "PIN-HN902", "902", 360000, 640000, 1),
  pin("pnote75", "PIN-IFNOTE75", "Note 75", 330000, 580000, 2),
  pin("pspark65", "PIN-TCSPARK65", "Spark 65", 310000, 0, 0),
  P({ id: "mhreno21", sku: "MH-OPRENO21", name: "Reno 21", kind: "linh_kien", cost: 1450000, price: 2050000, qty: 1 }),
  P({ id: "opv76", sku: "OP-VVV76", name: "V76", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla61", sku: "CL-SSA61", name: "A61", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx93", sku: "PK-X93", name: "Dây X93", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v39: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A61, vốn 430k", "PIN-SSA61"],
    ["Nhập kho 2 pin Oppo Reno 21, vốn 410k", "PIN-OPRENO21"],
    ["Nhập kho 2 pin Vivo V76, vốn 390k", "PIN-VVV76"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 22, vốn 350k", "PIN-XMNOTE22"],
    ["Nhập kho 2 pin Redmi Note 22, vốn 350k", "PIN-XMNOTE22"],
    ["Nhập kho 2 pin Xiaomi POCO X15, vốn 370k", "PIN-XMX15"],
    ["Nhập kho 2 pin Honor 902, vốn 360k", "PIN-HN902"],
    ["Nhập kho 2 pin Infinix Note 75, vốn 330k", "PIN-IFNOTE75"],
    ["Nhập kho 2 pin Tecno Spark 65, vốn 310k", "PIN-TCSPARK65"],
    ["Nhập kho 2 màn hình Oppo Reno 21, vốn 1,45 triệu, bán 2,05 triệu", "MH-OPRENO21"],
    ["Nhập kho 5 ốp lưng Vivo V76, vốn 35k, bán 90k", "OP-VVV76"],
    ["Nhập kho 10 cường lực Samsung A61, vốn 20k, bán 80k", "CL-SSA61"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 430k", "PIN-SSA61"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 410k", "PIN-OPRENO21"],
      ["Nhập kho 2 pin Vivo V7, vốn 390k", "PIN-VVV76"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 350k", "PIN-XMNOTE22"],
      ["Nhập kho 2 pin Honor 90, vốn 360k", "PIN-HN902"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 330k", "PIN-IFNOTE75"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 310k", "PIN-TCSPARK65"],
      ["Nhập kho 2 pin Oppo V76, vốn 390k", "PIN-VVV76"],
      ["Nhập kho 2 màn hình Oppo Reno 2, vốn 1,45 triệu, bán 2,05 triệu", "MH-OPRENO21"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 2 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 21 bao nhiêu").answer).toContain("MH-OPRENO21");
    expect(run("Bán 1 ốp lưng Vivo V76").answer).toContain("OP-VVV76");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 21 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO21");
    const salesAsk = run("Giá pin Samsung Galaxy A61 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA61");
    expect(salesAsk.answer).not.toContain("430.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 21, vốn 410k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 2 + SKU Reno 21 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 2", kind: "pin", sku: "PIN-OPRENO21", existingId: "preno21", importQty: 2, cost: 410000, price: 730000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 21", "Pin", "PIN-OPRENO21", 2, 410000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v39: nhãn giá lẻ hoán vị mới", () => {
  it.each([
    "Nhập kho 12 pin XS, giá lẻ chốt cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt lẻ sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ cố định sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết lẻ cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ niêm yết cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định lẻ sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá lẻ chốt cuối cùng mỗi viên 300k",
    "Nhập kho 10 dây X93, vốn từng sợi 35k, giá lẻ chốt cuối cùng từng sợi 65k",
  ])("%s -> đúng SKU/SL/vốn-món/giá", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X93" : "PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(isDay ? 10 : 12);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 35000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 65000 : 300000);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch/ý hai thật/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá lẻ chốt cuối cùng 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ chốt cuối cùng abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá lẻ chốt cuối cùng 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá lẻ chốt cuối cùng mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v39: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ kiểm tra máy, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ cài ứng dụng, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ chuyển dữ liệu, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v39: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Buying unit", "Customer unit"],
    ["Wholesaler unit", "Client unit"],
    ["Supplier unit", "Retail unit"],
    ["Import per unit", "Customer per unit"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Wholesale distributor", "Distribution vendor", "Supplier company", "Wholesaler dealer"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "đơn vị bán buôn chờ báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each([
    "nhà bán buôn sắp báo giá", "đơn vị bán buôn chờ báo giá",
    "bên bán buôn chưa báo giá", "doanh nghiệp bán buôn đang báo giá",
    "nhà bán sỉ sắp báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it.each([
    ["SL hàng về thực tế", "SL hàng về dự kiến"],
    ["Hàng nhận thực tế", "Hàng nhận dự kiến"],
    ["Qty received actual", "Qty received expected"],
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
  it("đặt hàng/hàng nhận/hàng giao + purchase order/goods received/delivered -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt hàng", "SL hàng nhận", "SL hàng giao"],
      ["Purchase order qty", "Goods received qty", "Goods delivered qty"],
    ]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...head, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
      expect(pv.rows[0].status, `${head.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, head.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
      expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|đặt|giao|xuất|ordered|delivered|purchase/i);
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "đơn vị bán buôn chờ báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v39: tiền tố/NCC mới + 3 đường Reno 21", () => {
  it.each([
    "Hàng đó mới cập kho, nhập thêm 10 dây X93, đầu vào 35k, bán ra 65k",
    "Hàng này vừa về kho, nhập thêm 10 dây X93, đầu vào 35k, bán ra 65k",
    "Hàng này mới cập bến, nhập thêm 10 dây X93, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X93, lấy từ xưởng máy Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X93, hàng của nhà máy sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X93, do nhà máy chế tạo Tuấn Anh giao, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X93", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X93"); }
    if (/Tuấn Anh/.test(cmd)) {
      expect(r.answer + r.warnings.join(" ")).toMatch(/Tuấn Anh/);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("nợ NCC xưởng máy/nhà máy chặn; SALES tiền tố chặn; 3 đường Reno 21 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X93 đầu vào 35k bán ra 65k, còn thiếu tiền xưởng máy Tuấn Anh").ok).toBe(false);
    expect(run("Hàng đó mới cập kho, nhập thêm 10 dây X93, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 21, vốn 410k, giá lẻ chốt cuối cùng mỗi viên 730k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO21", currentQty: 0, importQty: 2, afterQty: 2, cost: 410000, price: 730000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL hàng về thực tế", "SL hàng về dự kiến", "Buying unit", "Customer unit", "Wholesale distributor"],
       ["Oppo Reno 21", "Pin", "PIN-OPRENO21", 2, 5, 410000, "đơn vị bán buôn chờ báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO21", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 21", kind: "pin", sku: "PIN-OPRENO21", existingId: "preno21", importQty: 2, cost: 410000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO21", currentQty: 0, importQty: 2, afterQty: 2, cost: 410000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

// ---------- G: sắp xếp tab Linh kiện theo file anh gửi ----------
const lk = (id: string, sku: string, name: string, kind: Product["kind"] = "linh_kien", o: Partial<Product> = {}) =>
  P({ id, sku, name, kind, cost: 111000, price: 222000, qty: 3, ...o });
const names = (list: Product[]) => list.map((p) => p.name);
const skus = (list: Product[]) => list.map((p) => p.sku);

describe("checker v39 G: sắp xếp Linh kiện — đời/nhóm/loại", () => {
  it("toàn đời pin theo file + Galaxy/Reno/đa model, xáo trộn -> đúng thứ tự, tải lại giữ", () => {
    const models = ["7 Plus", "8 Plus", "X", "XS", "XS Max", "XR", "11", "11 Pro", "11 Pro Max",
      "12", "12 Pro", "12 Pro Max", "13", "13 Pro", "13 Pro Max", "14", "14 Plus", "14 Pro",
      "14 Pro Max", "15", "15 Plus", "15 Pro", "15 Pro Max", "16", "16 Plus", "16 Pro",
      "16 Pro Max", "17", "17 Pro", "17 Pro Max", "Galaxy S22", "Galaxy S23", "Galaxy S23 Ultra",
      "Galaxy S24", "Galaxy S24 Ultra", "Oppo Reno 11"];
    const items = models.map((m, i) => pin(`m${i}`, `PIN-M${i}`, m));
    const keo = lk("keo", "KEO-DM", "Keo ron đa model");
    const sorted = sortLinhKienInPlace([...items].reverse().concat(keo));
    expect(names(sorted)).toEqual([...models, "Keo ron đa model"]);
    const reloaded = sortLinhKienInPlace(JSON.parse(JSON.stringify([...items].reverse().concat(keo))) as Product[]);
    expect(names(reloaded)).toEqual([...models, "Keo ron đa model"]);
  });
  it("nhóm Pin→Màn→Camera→Cổng sạc→Loa/Mic→Vỏ/Lưng→Keo/Vật tư→khác", () => {
    const items = [
      lk("a", "LK-RUNG14", "Rung 14"),
      lk("b", "KEO-14", "Keo dán 14"),
      lk("c", "VO-14", "Vỏ lưng 14"),
      lk("d", "LOA-14", "Loa trong 14"),
      lk("e", "MIC-14", "Mic 14"),
      lk("f", "CS-14", "Cổng sạc 14"),
      lk("g", "CS2-14", "Chân sạc 14"),
      lk("h", "CAM-14", "Camera sau 14"),
      lk("i", "MH-14", "Màn hình 14"),
      pin("j", "PIN-IP14", "14"),
    ];
    expect(names(sortLinhKienInPlace(items.slice()))).toEqual([
      "14", "Màn hình 14", "Camera sau 14", "Chân sạc 14", "Cổng sạc 14",
      "Loa trong 14", "Mic 14", "Vỏ lưng 14", "Keo dán 14", "Rung 14",
    ]);
  });
  it("cùng model Zin→Chính hãng→Pisen→Linh kiện→Incell; hai SKU hai dòng riêng", () => {
    const items = [
      lk("a", "MH-14-INCELL", "Màn hình 14 Incell"),
      lk("b", "MH-14-LK", "Màn hình 14 Linh kiện"),
      lk("c", "MH-14-PISEN", "Màn hình 14 Pisen"),
      lk("d", "MH-14-CH", "Màn hình 14 Chính hãng"),
      lk("e", "MH-14-ZIN2", "Màn hình 14 Zin"),
      lk("f", "MH-14-ZIN1", "Màn hình 14 Zin"),
    ];
    const sorted = sortLinhKienInPlace(items.slice());
    expect(skus(sorted)).toEqual(["MH-14-ZIN1", "MH-14-ZIN2", "MH-14-CH", "MH-14-PISEN", "MH-14-LK", "MH-14-INCELL"]);
    expect(sorted).toHaveLength(6);
  });
  it("SKU cụ thể thắng tên thiếu hậu tố; tên đầy đủ thắng SKU ngắn; prm/XSM/IP13P/IP13PM", () => {
    const items = [
      pin("a", "PIN-IP12PM", "12"),
      pin("b", "PIN-IP12P", "12 Pro"),
      pin("c", "PIN-IP11PRM", "11"),
      pin("d", "PIN-IP11P", "11 Pro"),
      pin("e", "PIN-IPXSM", "XS"),
      pin("f", "PIN-IPXS", "XS"),
      pin("g", "PIN-IP13", "13 Pro Max"),
      pin("h", "PIN-IP13P", "13 Pro"),
      pin("i", "PIN-IP13PM", "13 prm"),
      pin("j", "PIN-IP13PX", "IP13P"),
    ];
    // 13 Pro Max (tên đầy đủ, SKU ngắn) cùng hạng 13 prm; IP13P cùng hạng 13 Pro
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPXS", "PIN-IPXSM"]);
    expect(sortedSkus.indexOf("PIN-IP11P")).toBeLessThan(sortedSkus.indexOf("PIN-IP11PRM"));
    expect(sortedSkus.indexOf("PIN-IP12P")).toBeLessThan(sortedSkus.indexOf("PIN-IP12PM"));
    expect(sortedSkus.indexOf("PIN-IP13P")).toBeLessThan(sortedSkus.indexOf("PIN-IP13"));
    expect(sortedSkus.indexOf("PIN-IP13PX")).toBeLessThan(sortedSkus.indexOf("PIN-IP13PM"));
  });
  it("token nguyên vẹn không substring nhầm: Pisen/X93/1100mAh/Note 13/13C", () => {
    expect(linhKienGroupRank(lk("a", "MH-13-PISEN", "Màn hình 13 Pisen"))).toBe(2);
    expect(linhKienModelRank(pin("b", "PIN-X93", "X93"))).toBe(900);
    expect(linhKienModelRank(pin("c", "PIN-SDP", "1100mAh"))).toBe(900);
    expect(linhKienModelRank(pin("d", "PIN-XMNOTE13", "Note 13"))).toBe(900);
    expect(linhKienModelRank(pin("e", "PIN-XM13C", "13C"))).toBe(900);
    const items = [
      pin("f", "PIN-XM13C", "13C"),
      pin("g", "PIN-IP13", "13"),
      pin("h", "PIN-IPX", "X"),
      pin("i", "PIN-X93", "X93"),
    ];
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPX", "PIN-IP13"]);
    expect(sortedSkus.slice(2).sort()).toEqual(["PIN-X93", "PIN-XM13C"]);
  });
  it("model mới đúng vị trí: 16e SKU-only/17e/18/S25/Reno 12/12 mini/SE 2022/17 Plus", () => {
    const items = [
      pin("a", "PIN-OPRENO12", "Oppo Reno 12"),
      pin("b", "PIN-SSS25ULTRA", "Galaxy S25 Ultra"),
      pin("c", "PIN-SSS25", "Galaxy S25"),
      pin("d", "PIN-IP18PRM", "18 Pro Max"),
      pin("e", "PIN-IP18", "18"),
      pin("f", "PIN-IP17PRM", "17 Pro Max"),
      pin("g", "PIN-IP17P", "17 Pro"),
      pin("h", "PIN-IP17PLUS", "17 Plus"),
      pin("i", "PIN-IP17E", "17e"),
      pin("j", "PIN-IP17", "17"),
      pin("k", "PIN-IP16E", "16"),
      pin("l", "PIN-IP16", "16"),
      pin("m", "PIN-IP16PLUS", "16 Plus"),
      pin("n", "PIN-IP12MINI", "12 mini"),
      pin("o", "PIN-IP12", "12"),
      pin("p", "PIN-IP12P", "12 Pro"),
      pin("q", "PIN-IPSE2022", "SE 2022"),
      pin("r", "PIN-IP13", "13"),
      pin("s", "PIN-OPRENO11", "Oppo Reno 11"),
      pin("t", "PIN-SSS24ULTRA", "Galaxy S24 Ultra"),
    ];
    expect(skus(sortLinhKienInPlace(items.slice()))).toEqual([
      "PIN-IP12", "PIN-IP12MINI", "PIN-IP12P", "PIN-IP13", "PIN-IPSE2022",
      "PIN-IP16", "PIN-IP16E", "PIN-IP16PLUS",
      "PIN-IP17", "PIN-IP17E", "PIN-IP17PLUS", "PIN-IP17P", "PIN-IP17PRM",
      "PIN-IP18", "PIN-IP18PRM",
      "PIN-SSS24ULTRA", "PIN-SSS25", "PIN-SSS25ULTRA",
      "PIN-OPRENO11", "PIN-OPRENO12",
    ]);
  });
  it("keo/ron/vật tư dán pin/màn/camera/vỏ đúng nhóm Keo sau Vỏ", () => {
    const items = [
      lk("a", "KEO-PIN", "Keo dán pin đa model"),
      lk("b", "RON-MH", "Ron dán màn hình đa model"),
      lk("c", "VT-PIN", "Vật tư dán pin đa model"),
      lk("d", "KEO-CAM", "Keo dán camera đa model"),
      lk("e", "KEO-VO", "Keo dán vỏ lưng đa model"),
      lk("f", "CAM-13", "Camera sau 13"),
      lk("g", "MH-13", "Màn hình 13"),
      lk("h", "VO-13", "Vỏ lưng 13"),
      pin("i", "PIN-IP13", "13"),
    ];
    const sortedNames = names(sortLinhKienInPlace(items.slice()));
    expect(sortedNames.slice(0, 4)).toEqual(["13", "Màn hình 13", "Camera sau 13", "Vỏ lưng 13"]);
    expect(sortedNames.slice(4).sort()).toEqual([
      "Keo dán camera đa model", "Keo dán pin đa model", "Keo dán vỏ lưng đa model",
      "Ron dán màn hình đa model", "Vật tư dán pin đa model",
    ].sort());
  });
  it("thêm/sửa/Excel render lại đúng; không đổi tên/SKU/tồn/giá/vốn; phụ kiện giữ vị trí", () => {
    const base: Product[] = [
      P({ id: "op", sku: "OP-13", name: "Ốp 13", kind: "phu_kien" }),
      pin("p13", "PIN-IP13", "13"),
      pin("p16", "PIN-IP16", "16"),
    ];
    const snapshot = JSON.stringify(base);
    const added = sortLinhKienInPlace([...base, pin("p16e", "PIN-IP16E", "16e")]);
    expect(skus(added)).toEqual(["OP-13", "PIN-IP13", "PIN-IP16", "PIN-IP16E"]);
    const edited = sortLinhKienInPlace(base.map((p) => p.id === "p16" ? { ...p, name: "14", sku: "PIN-IP14" } : p));
    expect(skus(edited)).toEqual(["OP-13", "PIN-IP13", "PIN-IP14"]);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["16e", "Pin", "PIN-IP16E", 2, 260000, 480000]], base);
    const plan = planExcelImport(pv, base, { updatePrice: true });
    const afterExcel = sortLinhKienInPlace([...base,
      pin("p16e", plan[0].sku, "16e", plan[0].cost, plan[0].price, plan[0].qty)]);
    expect(skus(afterExcel)).toEqual(["OP-13", "PIN-IP13", "PIN-IP16", "PIN-IP16E"]);
    expect(JSON.stringify(base)).toBe(snapshot);
    for (const p of added) {
      const orig = [...base, pin("p16e", "PIN-IP16E", "16e")].find((x) => x.id === p.id)!;
      expect([p.name, p.sku, p.qty, p.cost, p.price]).toEqual([orig.name, orig.sku, orig.qty, orig.cost, orig.price]);
    }
  });
  it("một implementation duy nhất dùng chung inventory Android+Windows", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    const sortSrc = readFileSync("lib/linh-kien-sort.ts", "utf8");
    expect(sortSrc).not.toMatch(/from "(expo|react-native)/);
    expect(sortSrc).toContain('import type { Product }');
  });
});

describe("checker v39 F: nhãn tháng làm việc/Tiền vào két, số không đổi", () => {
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
  it("số clone khớp từng đồng + nhãn mới/dynamic/SALES gate", () => {
    const nov = computeDashboardSummary([], orders, tickets, cash, { year: 2026, month: 11 });
    expect([nov.realizedRevenue, nov.cashCollectedNet, nov.grossProfit, nov.debtTotal])
      .toEqual([3200000, 3000000, 901176, 200000]);
    expect(computeCashbookSummary(orders, tickets, cash, { year: 2026, month: 12 }, "collect").thu).toBe(2150000);
    expect(computeCashbookSummary(orders, tickets, cash, { year: 2026, month: 12 }, "order").thu).toBe(650000);
    const cashbook = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    expect(cashbook).toContain("Tiền vào két");
    expect(cashbook).toContain("Theo tháng làm việc");
    expect(cashbook).toContain("Ngày làm việc:");
    expect(cashbook).toContain('period.month === "all" ? "Đối soát toàn năm" : "Đối soát kỳ"');
    expect(cashbook).toContain("<AdminOnlyGate>");
    for (const q of ["doanh thu cả năm", "doanh thu năm nay"]) {
      const r = parseRobotCommand(q,
        { dataset: ds, isAdmin: true, period: { year: 2026, month: "all" } }) as any;
      expect(r.answer, q).toContain("toàn năm");
      expect(r.answer, q).not.toContain("cả năm");
      expect(r.answer, q).toContain("tháng làm việc");
      expect(r.answer, q).toContain("tiền vào két");
    }
  });
});
