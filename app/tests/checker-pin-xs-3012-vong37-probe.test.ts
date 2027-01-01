// CHECKER ĐỘC LẬP VÒNG 37 — probe ĐỐI KHÁNG MỚI ngoài builder
// Series/mẹ-con plausible kề tiếp (A59/Reno 19/V74/Note 20/X13/Honor 900/
// Note 73/Spark 63 + màn/ốp/cường lực) + subset/lệch hãng + hỏi/bán/
// phiếu/SALES; nhãn giá kề họ vòng 37 (chốt bán lẻ cuối cùng/bán lẻ cố
// định cuối cùng/niêm yết bán lẻ cuối cùng/cố định bán lẻ sau cùng/chốt
// sau cùng cho khách lẻ/cuối cùng cố định/sau cùng niêm yết); dịch vụ
// vốn 0 tên mới; Excel Wholesale-Retail unit price/Purchase-Selling unit/
// Buy-Sell per unit/Supplier-Customer unit price, NCC distributing
// supplier/wholesale distributor/distribution vendor/wholesale firm/
// distribution partner, placeholder nhà bán sỉ/đơn vị phân phối/công ty
// bán sỉ/nhà phân phối chính thức, vào-ra nhận thực tế-dự kiến, đặt hàng-
// nhận hàng-giao hàng; tiền tố cập bến/về tiệm + NCC hãng/xưởng/công ty
// sản xuất, nhà chế tạo, không dấu; nhãn tháng làm việc/Tiền vào két mọi
// màn + số clone nợ T11 thu T12. Không đồng nghĩa nhân tạo.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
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
  pin("pa59", "PIN-SSA59", "A59", 410000, 720000, 1),
  pin("preno19", "PIN-OPRENO19", "Reno 19", 390000, 0, 0),
  pin("pv74", "PIN-VVV74", "V74", 370000, 650000, 2),
  pin("pnote20", "PIN-XMNOTE20", "Note 20", 330000, 590000, 3),
  pin("px13", "PIN-XMX13", "X13", 350000, 0, 0),
  pin("ph900", "PIN-HN900", "900", 340000, 610000, 1),
  pin("pnote73", "PIN-IFNOTE73", "Note 73", 310000, 550000, 2),
  pin("pspark63", "PIN-TCSPARK63", "Spark 63", 290000, 0, 0),
  P({ id: "mhreno19", sku: "MH-OPRENO19", name: "Reno 19", kind: "linh_kien", cost: 1350000, price: 1950000, qty: 1 }),
  P({ id: "opv74", sku: "OP-VVV74", name: "V74", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla59", sku: "CL-SSA59", name: "A59", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx92", sku: "PK-X92", name: "Dây X92", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v37: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A59, vốn 410k", "PIN-SSA59"],
    ["Nhập kho 2 pin Oppo Reno 19, vốn 390k", "PIN-OPRENO19"],
    ["Nhập kho 2 pin Vivo V74, vốn 370k", "PIN-VVV74"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 20, vốn 330k", "PIN-XMNOTE20"],
    ["Nhập kho 2 pin Redmi Note 20, vốn 330k", "PIN-XMNOTE20"],
    ["Nhập kho 2 pin Xiaomi POCO X13, vốn 350k", "PIN-XMX13"],
    ["Nhập kho 2 pin Honor 900, vốn 340k", "PIN-HN900"],
    ["Nhập kho 2 pin Infinix Note 73, vốn 310k", "PIN-IFNOTE73"],
    ["Nhập kho 2 pin Tecno Spark 63, vốn 290k", "PIN-TCSPARK63"],
    ["Nhập kho 2 màn hình Oppo Reno 19, vốn 1,35 triệu, bán 1,95 triệu", "MH-OPRENO19"],
    ["Nhập kho 5 ốp lưng Vivo V74, vốn 35k, bán 90k", "OP-VVV74"],
    ["Nhập kho 10 cường lực Samsung A59, vốn 20k, bán 80k", "CL-SSA59"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A5, vốn 410k", "PIN-SSA59"],
      ["Nhập kho 2 pin Oppo Reno 1, vốn 390k", "PIN-OPRENO19"],
      ["Nhập kho 2 pin Vivo V7, vốn 370k", "PIN-VVV74"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 330k", "PIN-XMNOTE20"],
      ["Nhập kho 2 pin Honor 90, vốn 340k", "PIN-HN900"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 310k", "PIN-IFNOTE73"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 290k", "PIN-TCSPARK63"],
      ["Nhập kho 2 pin Oppo V74, vốn 370k", "PIN-VVV74"],
      ["Nhập kho 2 màn hình Oppo Reno 1, vốn 1,35 triệu, bán 1,95 triệu", "MH-OPRENO19"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 1 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 19 bao nhiêu").answer).toContain("MH-OPRENO19");
    expect(run("Bán 1 ốp lưng Vivo V74").answer).toContain("OP-VVV74");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 19 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO19");
    const salesAsk = run("Giá pin Samsung Galaxy A59 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA59");
    expect(salesAsk.answer).not.toContain("410.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 19, vốn 390k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 1 + SKU Reno 19 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 1", kind: "pin", sku: "PIN-OPRENO19", existingId: "preno19", importQty: 2, cost: 390000, price: 700000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 19", "Pin", "PIN-OPRENO19", 2, 390000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v37: nhãn giá kề họ vòng 37", () => {
  it.each([
    "Nhập kho 12 pin XS, giá chốt bán lẻ cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ cố định cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết bán lẻ cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định bán lẻ sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt sau cùng cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng cố định mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá sau cùng niêm yết mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá bán lẻ cố định cuối cùng mỗi viên 300k",
    "Nhập kho 10 dây X92, vốn từng sợi 35k, giá chốt bán lẻ cuối cùng từng sợi 65k",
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
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá chốt bán lẻ cuối cùng 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ cố định cuối cùng abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá chốt bán lẻ cuối cùng 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá chốt bán lẻ cuối cùng mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v37: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ chuyển danh bạ, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ kiểm tra loa, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ vệ sinh chân sạc, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ chuyển danh bạ, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ chuyển danh bạ, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ chuyển danh bạ, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v37: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Wholesale unit price", "Retail unit price"],
    ["Purchase unit", "Selling unit"],
    ["Buy per unit", "Sell per unit"],
    ["Supplier unit price", "Customer unit price"],
    ["Distribution price", "Retail price"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Distributing supplier", "Wholesale distributor", "Distribution vendor", "Wholesale firm", "Distribution partner"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["nhà bán sỉ chưa báo giá", "đơn vị phân phối đang báo giá", "công ty bán sỉ chờ báo giá", "nhà phân phối chính thức chưa báo giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["SL nhận thực tế", "SL nhận dự kiến"],
    ["Hàng nhận thực tế", "Hàng nhận dự kiến"],
    ["Received actual qty", "Received expected qty"],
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
  it("đặt hàng/nhận hàng/giao hàng -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt hàng", "SL nhận hàng", "SL giao hàng"],
      ["Số lượng đặt", "Số lượng nhận", "Số lượng giao"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "nhà bán sỉ chưa báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v37: tiền tố/NCC mới + 3 đường Reno 19", () => {
  it.each([
    "Chuyến hàng này mới cập bến, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Đợt hàng này vừa về tiệm, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lấy từ hãng sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, hàng của xưởng sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, do nhà chế tạo Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lấy từ công ty sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lay tu nha san xuat Tuan Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X92", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X92"); }
    if (/Tuấn Anh|Tuan Anh/.test(cmd)) {
      expect(r.answer + r.warnings.join(" ")).toMatch(/Tuấn Anh|Tuan Anh/);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("nợ NCC nhà sản xuất chặn; SALES tiền tố chặn; 3 đường Reno 19 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X92 đầu vào 35k bán ra 65k, còn thiếu tiền nhà sản xuất Tuấn Anh").ok).toBe(false);
    expect(run("Chuyến hàng này mới cập bến, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 19, vốn 390k, giá chốt bán lẻ cuối cùng mỗi viên 700k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO19", currentQty: 0, importQty: 2, afterQty: 2, cost: 390000, price: 700000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhận thực tế", "SL nhận dự kiến", "Wholesale unit price", "Retail unit price", "Distributing supplier"],
       ["Oppo Reno 19", "Pin", "PIN-OPRENO19", 2, 5, 390000, "nhà bán sỉ chưa báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO19", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 19", kind: "pin", sku: "PIN-OPRENO19", existingId: "preno19", importQty: 2, cost: 390000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO19", currentQty: 0, importQty: 2, afterQty: 2, cost: 390000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v37 F: nhãn tháng làm việc/Tiền vào két mọi màn, số không đổi", () => {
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
    expect(cashbook).toContain("Ngày làm việc:");
    expect(cashbook).toContain("Ngày tiền vào két:");
    expect(cashbook).toContain('period.month === "all" ? "Đối soát toàn năm" : "Đối soát kỳ"');
    expect(cashbook).toContain('cashbookMode === "collect"');
    expect(cashbook).toContain('testID: "cashbook-thu"');
    expect(cashbook).toContain('testID: "cashbook-profit"');
    expect(cashbook).toContain("<AdminOnlyGate>");
    expect(android).toContain("{showCost ? (");
    expect(robot).toContain("doanh thu theo tháng làm việc");
    expect(robot).toContain("Sổ quỹ tiền vào két");
    expect(robot).toContain("(toàn năm)");
    expect(robot).toContain("lời ròng sau chi");
  });
  it("Robot đầu vào 'cả năm' hiểu kỳ toàn năm, nhãn trả toàn năm/tháng làm việc/tiền vào két", () => {
    const r = parseRobotCommand("doanh thu cả năm",
      { dataset: ds, isAdmin: true, period: { year: 2026, month: "all" } }) as any;
    expect(r.answer, r.answer).toContain("toàn năm");
    expect(r.answer).not.toContain("cả năm");
    expect(r.answer).toContain("tháng làm việc");
    expect(r.answer).toContain("tiền vào két");
    expect(r.answer).toContain("lời ròng sau chi");
  });
  it("không còn nhãn cũ trên UI mọi màn app/components/features (trừ comment)", () => {
    const roots = ["app", "components", "features"];
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d)) {
        const p = join(d, e);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e)) files.push(p);
      }
    };
    roots.forEach(walk);
    expect(files.length).toBeGreaterThan(50);
    const olds = ["Ngày gốc:", "Cả năm", "(cả năm)", "Đã thu thật", "Lợi nhuận thực hiện",
      "Doanh thu thực hiện", "Thu thật trong kỳ", "Theo ngày đơn", "Lãi ròng",
      "Sổ quỹ thu thật", "tháng gốc", "Theo đơn gốc"];
    for (const f of files) {
      const lines = readFileSync(f, "utf8").split("\n")
        .filter((l) => !/^\s*(\/\/|\*|\{\/\*)/.test(l));
      const src = lines.join("\n");
      for (const old of olds) {
        expect(src, `${f} còn nhãn cũ "${old}"`).not.toContain(old);
      }
    }
  });
});
