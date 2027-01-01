// CHECKER ĐỘC LẬP VÒNG 42 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Series/mẹ-con plausible kề tiếp A64/Reno 24/V79/Note 25/X18/Honor 905/
// Note 78/Spark 68 + màn/ốp/cường lực, subset/lệch hãng, hỏi/bán/phiếu/SALES;
// nhãn giá nhiều tính chất hoán vị mới + lặp tính chất/chữ lạ + tiền lô;
// dịch vụ vốn 0 tên mới; Excel Exporter/Manufacturer/Factory × price/unit/
// each/per piece/per item (vốn) + Shop/Outlet/End user (giá khách), NCC
// outlet/store/shop họ distributor/vendor/wholesaler/retailer/reseller/
// trading/distribution/importing, placeholder cơ sở/hộ/cửa hàng/tiệm/xưởng,
// nhận hàng thực tế-dự kiến/actual-expected, đặt-nhận-giao/order-received-
// delivered; tiền tố/NCC cơ sở chế tạo/hộ bán buôn/cửa hàng bán sỉ/tiệm
// nhập khẩu...; sort SE theo năm quy ước builder (SE2020 sau 11ProMax
// trước 12, SE2022 sau 13ProMax trước 14, SE2024 sau 15ProMax trước 16,
// SE2025/2026 tương ứng) + substring/model mới/nhóm/loại/SKU-tên; nhãn F.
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
  pin("pa64", "PIN-SSA64", "A64", 460000, 780000, 1),
  pin("preno24", "PIN-OPRENO24", "Reno 24", 440000, 0, 0),
  pin("pv79", "PIN-VVV79", "V79", 420000, 710000, 2),
  pin("pnote25", "PIN-XMNOTE25", "Note 25", 380000, 650000, 3),
  pin("px18", "PIN-XMX18", "X18", 400000, 0, 0),
  pin("ph905", "PIN-HN905", "905", 390000, 670000, 1),
  pin("pnote78", "PIN-IFNOTE78", "Note 78", 360000, 610000, 2),
  pin("pspark68", "PIN-TCSPARK68", "Spark 68", 340000, 0, 0),
  P({ id: "mhreno24", sku: "MH-OPRENO24", name: "Reno 24", kind: "linh_kien", cost: 1650000, price: 2250000, qty: 1 }),
  P({ id: "opv79", sku: "OP-VVV79", name: "V79", kind: "phu_kien", cost: 36000, price: 95000, qty: 6 }),
  P({ id: "cla64", sku: "CL-SSA64", name: "A64", kind: "cuong_luc", cost: 21000, price: 85000, qty: 9 }),
  P({ id: "dayx96", sku: "PK-X96", name: "Dây X96", kind: "phu_kien", cost: 36000, price: 68000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v42: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A64, vốn 460k", "PIN-SSA64"],
    ["Nhập kho 2 pin Oppo Reno 24, vốn 440k", "PIN-OPRENO24"],
    ["Nhập kho 2 pin Vivo V79, vốn 420k", "PIN-VVV79"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 25, vốn 380k", "PIN-XMNOTE25"],
    ["Nhập kho 2 pin Redmi Note 25, vốn 380k", "PIN-XMNOTE25"],
    ["Nhập kho 2 pin Xiaomi POCO X18, vốn 400k", "PIN-XMX18"],
    ["Nhập kho 2 pin Honor 905, vốn 390k", "PIN-HN905"],
    ["Nhập kho 2 pin Infinix Note 78, vốn 360k", "PIN-IFNOTE78"],
    ["Nhập kho 2 pin Tecno Spark 68, vốn 340k", "PIN-TCSPARK68"],
    ["Nhập kho 2 màn hình Oppo Reno 24, vốn 1,65 triệu, bán 2,25 triệu", "MH-OPRENO24"],
    ["Nhập kho 5 ốp lưng Vivo V79, vốn 36k, bán 95k", "OP-VVV79"],
    ["Nhập kho 10 cường lực Samsung A64, vốn 21k, bán 85k", "CL-SSA64"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 460k", "PIN-SSA64"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 440k", "PIN-OPRENO24"],
      ["Nhập kho 2 pin Vivo V7, vốn 420k", "PIN-VVV79"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 380k", "PIN-XMNOTE25"],
      ["Nhập kho 2 pin Honor 90, vốn 390k", "PIN-HN905"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 360k", "PIN-IFNOTE78"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 340k", "PIN-TCSPARK68"],
      ["Nhập kho 2 pin Oppo V79, vốn 420k", "PIN-VVV79"],
      ["Nhập kho 2 màn hình Oppo Reno 2, vốn 1,65 triệu, bán 2,25 triệu", "MH-OPRENO24"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 2 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 24 bao nhiêu").answer).toContain("MH-OPRENO24");
    expect(run("Bán 1 ốp lưng Vivo V79").answer).toContain("OP-VVV79");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 24 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO24");
    const salesAsk = run("Giá pin Samsung Galaxy A64 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA64");
    expect(salesAsk.answer).not.toContain("460.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 24, vốn 440k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 2 + SKU Reno 24 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 2", kind: "pin", sku: "PIN-OPRENO24", existingId: "preno24", importQty: 2, cost: 440000, price: 760000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 24", "Pin", "PIN-OPRENO24", 2, 440000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v42: nhãn giá nhiều tính chất + lặp/chữ lạ + tiền lô", () => {
  it.each([
    "Nhập kho 12 pin XS, giá niêm yết lẻ cuối chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định chốt lẻ sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt niêm yết bán lẻ cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng bán lẻ niêm yết chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ cố định niêm yết chốt sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, giá niêm yết lẻ cuối chốt mỗi viên 300k",
    "Nhập kho 10 dây X96, vốn từng sợi 36k, giá niêm yết lẻ cuối chốt từng sợi 68k",
  ])("%s -> đúng SKU/SL/vốn-món/giá", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X96" : "PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(isDay ? 10 : 12);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 36000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 68000 : 300000);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it.each([
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ lẻ niêm yết chốt cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết niêm yết chốt cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt chốt cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt cuối cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ cố định cố định chốt cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ bán lẻ niêm yết chốt cuối mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt cuối đẹp mỗi viên 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt cuối cho khách quen mỗi viên 300k",
  ])("lặp tính chất/chữ lạ chặn rõ: %s", (cmd) => {
    expect(run(cmd).ok, `${cmd} :: ${run(cmd).answer}`).toBe(false);
  });
  it("SL thiếu/không chia hết/lệch/ý hai/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng vốn cả lô này 300k, giá niêm yết lẻ cuối chốt 450k",
      "Nhập kho 7 pin XS, tổng vốn cả lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá niêm yết lẻ cuối chốt mỗi viên 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, `${cmd} :: ${run(cmd).answer}`).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá niêm yết lẻ cuối chốt mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v42: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ cập nhật phần mềm, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ vệ sinh cổng sạc, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v42: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Exporter price", "Shop price"],
    ["Exporter unit price", "Shop unit price"],
    ["Exporter each", "Shop each"],
    ["Exporter per piece", "Shop per piece"],
    ["Manufacturer price", "Outlet price"],
    ["Manufacturer each", "Outlet each"],
    ["Manufacturer per item", "Outlet per item"],
    ["Factory price", "End user price"],
    ["Factory each", "End user per unit"],
    ["Factory per piece", "End user per piece"],
    ["Unit exporter", "Unit shop"],
  ])("cột giá %s/%s đúng vốn 210k/giá 450k, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each([
    "Distributor outlet", "Vendor store", "Wholesaler shop", "Retailer outlet",
    "Reseller store", "Trading shop", "Distribution outlet", "Importing store",
    "Exporter outlet", "Manufacturer store",
  ])("cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "cơ sở sản xuất chưa báo giá", "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    "cơ sở sản xuất chưa báo giá", "hộ kinh doanh chờ báo giá",
    "cửa hàng bán buôn chưa báo giá", "tiệm bán sỉ chờ báo giá",
    "xưởng sản xuất chưa báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it.each([
    ["SL nhận hàng thực tế", "SL nhận hàng dự kiến"],
    ["Actual received qty", "Expected received qty"],
    ["Qty actual received", "Qty expected received"],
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
  it("đặt mua/nhận hàng/giao hàng + ordered/received/delivered -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt mua", "SL nhận hàng", "SL giao hàng"],
      ["Ordered qty", "Received qty", "Delivered qty"],
      ["Purchase order qty", "Goods received qty", "Goods delivered qty"],
    ]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...head, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
      expect(pv.rows[0].status, `${head.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, head.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
      expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|đặt|giao|xuất|order|delivered/i);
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "cơ sở sản xuất chưa báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v42: tiền tố/NCC mới + 3 đường Reno 24", () => {
  it.each([
    "Nhập kho 10 dây X96, lấy từ cơ sở chế tạo Tuấn Anh, đầu vào 36k, bán ra 68k",
    "Nhập kho 10 dây X96, hàng của hộ bán buôn Tuấn Anh, đầu vào 36k, bán ra 68k",
    "Nhập kho 10 dây X96, do cửa hàng bán sỉ Tuấn Anh giao, đầu vào 36k, bán ra 68k",
    "Nhập kho 10 dây X96, lấy từ tiệm nhập khẩu Tuấn Anh, đầu vào 36k, bán ra 68k",
    "Nhập kho 10 dây X96, lấy từ cơ sở kinh doanh Tuấn Anh, đầu vào 36k, bán ra 68k",
    "Nhập kho 10 dây X96, hàng của hộ sản xuất Tuấn Anh, đầu vào 36k, bán ra 68k",
    "Nhập kho 10 dây X96, do cửa hàng phân phối Tuấn Anh giao, đầu vào 36k, bán ra 68k",
    "Nhập kho 10 dây X96, lấy từ tiệm bán buôn Tuấn Anh, đầu vào 36k, bán ra 68k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X96", 10);
  });
  it("nợ NCC cơ sở chế tạo/cửa hàng bán sỉ chặn; SALES tiền tố chặn; 3 đường Reno 24 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X96 đầu vào 36k bán ra 68k, còn thiếu tiền cơ sở chế tạo Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X96, lấy từ cơ sở chế tạo Tuấn Anh, đầu vào 36k, bán ra 68k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 24, vốn 440k, giá niêm yết lẻ cuối chốt mỗi viên 760k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO24", currentQty: 0, importQty: 2, afterQty: 2, cost: 440000, price: 760000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhận hàng thực tế", "SL nhận hàng dự kiến", "Exporter per unit", "Shop per unit", "Distributor outlet"],
       ["Oppo Reno 24", "Pin", "PIN-OPRENO24", 2, 5, 440000, "cơ sở sản xuất chưa báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO24", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 24", kind: "pin", sku: "PIN-OPRENO24", existingId: "preno24", importQty: 2, cost: 440000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO24", currentQty: 0, importQty: 2, afterQty: 2, cost: 440000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

// ---------- G: sắp xếp tab Linh kiện theo file anh gửi + SE theo năm ----------
const lk = (id: string, sku: string, name: string, kind: Product["kind"] = "linh_kien", o: Partial<Product> = {}) =>
  P({ id, sku, name, kind, cost: 111000, price: 222000, qty: 3, ...o });
const names = (list: Product[]) => list.map((p) => p.name);
const skus = (list: Product[]) => list.map((p) => p.sku);

describe("checker v42 G: sắp xếp Linh kiện — SE theo năm/đời/nhóm/loại", () => {
  it("SE theo năm quy ước builder: trần/SE2/SE3/SE2020/2022/2024/2025/2026 đúng vị trí", () => {
    const items = [
      pin("a", "PIN-IP18", "18"),
      pin("b", "PIN-IPSE2026", "SE 2026"),
      pin("c", "PIN-IP17PRM", "17 Pro Max"),
      pin("d", "PIN-IPSE2025", "SE 2025"),
      pin("e", "PIN-IP17", "17"),
      pin("f", "PIN-IP16", "16"),
      pin("g", "PIN-IPSE2024", "SE 2024"),
      pin("h", "PIN-IP15PRM", "15 Pro Max"),
      pin("i", "PIN-IP14", "14"),
      pin("j", "PIN-IPSE2022", "SE 2022"),
      pin("k", "PIN-IP13PRM", "13 Pro Max"),
      pin("l", "PIN-IP12", "12"),
      pin("m", "PIN-IPSE2020", "SE 2020"),
      pin("n", "PIN-IP11PRM", "11 Pro Max"),
      pin("o", "PIN-IP7PLUS", "7 Plus"),
      pin("p", "PIN-IPSE", "SE"),
      pin("q", "PIN-IPSE2X", "SE2"),
      pin("r", "PIN-IPSE3X", "SE3"),
    ];
    // SE2=SE2020 cùng hạng SE2020, SE3=SE2022 cùng hạng SE2022: kiểm vị trí tương đối
    const sorted = skus(sortLinhKienInPlace(items.slice()));
    const at = (s: string) => sorted.indexOf(s);
    expect(at("PIN-IPSE")).toBeLessThan(at("PIN-IP7PLUS"));
    expect(at("PIN-IP11PRM")).toBeLessThan(at("PIN-IPSE2020"));
    expect(at("PIN-IP11PRM")).toBeLessThan(at("PIN-IPSE2X"));
    expect(at("PIN-IPSE2020")).toBeLessThan(at("PIN-IP12"));
    expect(at("PIN-IPSE2X")).toBeLessThan(at("PIN-IP12"));
    expect(at("PIN-IP13PRM")).toBeLessThan(at("PIN-IPSE2022"));
    expect(at("PIN-IP13PRM")).toBeLessThan(at("PIN-IPSE3X"));
    expect(at("PIN-IPSE2022")).toBeLessThan(at("PIN-IP14"));
    expect(at("PIN-IPSE3X")).toBeLessThan(at("PIN-IP14"));
    expect(at("PIN-IP15PRM")).toBeLessThan(at("PIN-IPSE2024"));
    expect(at("PIN-IPSE2024")).toBeLessThan(at("PIN-IP16"));
    expect(at("PIN-IP16")).toBeLessThan(at("PIN-IPSE2025"));
    expect(at("PIN-IPSE2025")).toBeLessThan(at("PIN-IP17"));
    expect(at("PIN-IP17PRM")).toBeLessThan(at("PIN-IPSE2026"));
    expect(at("PIN-IPSE2026")).toBeLessThan(at("PIN-IP18"));
  });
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
      lk("a", "LK-RUNG17", "Rung 17"),
      lk("b", "KEO-17", "Keo dán 17"),
      lk("c", "VO-17", "Vỏ lưng 17"),
      lk("d", "LOA-17", "Loa nghe 17"),
      lk("e", "MIC-17", "Mic phụ 17"),
      lk("f", "CS-17", "Cổng sạc 17"),
      lk("g", "CS2-17", "Chân sạc 17"),
      lk("h", "CAM-17", "Camera trước 17"),
      lk("i", "MH-17", "Màn hình 17"),
      pin("j", "PIN-IP17", "17"),
    ];
    expect(names(sortLinhKienInPlace(items.slice()))).toEqual([
      "17", "Màn hình 17", "Camera trước 17", "Chân sạc 17", "Cổng sạc 17",
      "Loa nghe 17", "Mic phụ 17", "Vỏ lưng 17", "Keo dán 17", "Rung 17",
    ]);
  });
  it("cùng model Zin→Chính hãng→Pisen→Linh kiện→Incell; hai SKU hai dòng riêng", () => {
    const items = [
      lk("a", "MH-17-INCELL", "Màn hình 17 Incell"),
      lk("b", "MH-17-LK", "Màn hình 17 Linh kiện"),
      lk("c", "MH-17-PISEN", "Màn hình 17 Pisen"),
      lk("d", "MH-17-CH", "Màn hình 17 Chính hãng"),
      lk("e", "MH-17-ZIN2", "Màn hình 17 Zin"),
      lk("f", "MH-17-ZIN1", "Màn hình 17 Zin"),
    ];
    const sorted = sortLinhKienInPlace(items.slice());
    expect(skus(sorted)).toEqual(["MH-17-ZIN1", "MH-17-ZIN2", "MH-17-CH", "MH-17-PISEN", "MH-17-LK", "MH-17-INCELL"]);
    expect(sorted).toHaveLength(6);
  });
  it("SKU cụ thể thắng tên thiếu hậu tố/năm; tên đầy đủ thắng SKU ngắn; prm/XSM/IP16P/IP16PM", () => {
    const items = [
      pin("a", "PIN-IP16PM", "16"),
      pin("b", "PIN-IP16P", "16 Pro"),
      pin("c", "PIN-IPSE2024", "SE"),
      pin("d", "PIN-IP15PRM", "15 Pro Max"),
      pin("e", "PIN-IP16X", "16"),
      pin("f", "PIN-IPXSM", "XS"),
      pin("g", "PIN-IPXS", "XS"),
      pin("h", "PIN-IP16", "16 Pro Max"),
      pin("i", "PIN-IP16PRM", "16 prm"),
      pin("j", "PIN-IP16PX", "IP16P"),
    ];
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPXS", "PIN-IPXSM"]);
    expect(sortedSkus.indexOf("PIN-IP15PRM")).toBeLessThan(sortedSkus.indexOf("PIN-IPSE2024"));
    expect(sortedSkus.indexOf("PIN-IPSE2024")).toBeLessThan(sortedSkus.indexOf("PIN-IP16X"));
    expect(sortedSkus.indexOf("PIN-IP16P")).toBeLessThan(sortedSkus.indexOf("PIN-IP16PM"));
    expect(sortedSkus.indexOf("PIN-IP16PX")).toBeLessThan(sortedSkus.indexOf("PIN-IP16PRM"));
  });
  it("token nguyên vẹn không substring nhầm: Pisen/X96/130mAh/Note 15 Pro/15C/SE20245", () => {
    expect(linhKienGroupRank(lk("a", "MH-16-PISEN", "Màn hình 16 Pisen"))).toBe(2);
    expect(linhKienModelRank(pin("b", "PIN-X96", "X96"))).toBe(900);
    expect(linhKienModelRank(pin("c", "PIN-SDP", "130mAh"))).toBe(900);
    expect(linhKienModelRank(pin("d", "PIN-XMNOTE15PRO", "Note 15 Pro"))).toBe(900);
    expect(linhKienModelRank(pin("e", "PIN-XM15C", "15C"))).toBe(900);
    const items = [
      pin("f", "PIN-XM15C", "15C"),
      pin("g", "PIN-IP15", "15"),
      pin("h", "PIN-IPX", "X"),
      pin("i", "PIN-X96", "X96"),
    ];
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPX", "PIN-IP15"]);
    expect(sortedSkus.slice(2).sort()).toEqual(["PIN-X96", "PIN-XM15C"]);
  });
  it("model mới đúng vị trí: 18 Pro/19/20/Galaxy S28/Reno 15/18 Plus", () => {
    const items = [
      pin("a", "PIN-OPRENO15", "Oppo Reno 15"),
      pin("b", "PIN-SSS28ULTRA", "Galaxy S28 Ultra"),
      pin("c", "PIN-SSS28", "Galaxy S28"),
      pin("d", "PIN-IP20", "20"),
      pin("e", "PIN-IP19", "19"),
      pin("f", "PIN-IP18PRM", "18 Pro Max"),
      pin("g", "PIN-IP18PRO", "18 Pro"),
      pin("h", "PIN-IP18PLUS", "18 Plus"),
      pin("i", "PIN-IP18E", "18e"),
      pin("j", "PIN-IP18", "18"),
      pin("k", "PIN-IP17PRM", "17 Pro Max"),
      pin("l", "PIN-OPRENO11", "Oppo Reno 11"),
      pin("m", "PIN-SSS24ULTRA", "Galaxy S24 Ultra"),
    ];
    expect(skus(sortLinhKienInPlace(items.slice()))).toEqual([
      "PIN-IP17PRM",
      "PIN-IP18", "PIN-IP18E", "PIN-IP18PLUS", "PIN-IP18PRO", "PIN-IP18PRM",
      "PIN-IP19", "PIN-IP20",
      "PIN-SSS24ULTRA", "PIN-SSS28", "PIN-SSS28ULTRA",
      "PIN-OPRENO11", "PIN-OPRENO15",
    ]);
  });
  it("keo/ron/vật tư dán pin/màn/camera/lưng đúng nhóm Keo sau Vỏ", () => {
    const items = [
      lk("a", "KEO-PIN", "Keo dán pin đa model"),
      lk("b", "RON-MH", "Ron chống nước màn hình đa model"),
      lk("c", "VT-CAM", "Vật tư dán camera đa model"),
      lk("d", "KEO-LUNG", "Keo dán lưng đa model"),
      lk("e", "CAM-16", "Camera sau 16"),
      lk("f", "MH-16", "Màn hình 16"),
      lk("g", "VO-16", "Vỏ lưng 16"),
      pin("h", "PIN-IP16", "16"),
    ];
    const sortedNames = names(sortLinhKienInPlace(items.slice()));
    expect(sortedNames.slice(0, 4)).toEqual(["16", "Màn hình 16", "Camera sau 16", "Vỏ lưng 16"]);
    expect(sortedNames.slice(4).sort()).toEqual([
      "Keo dán lưng đa model", "Keo dán pin đa model",
      "Ron chống nước màn hình đa model", "Vật tư dán camera đa model",
    ].sort());
  });
  it("thêm/sửa/Excel render lại đúng; không đổi tên/SKU/tồn/giá/vốn; phụ kiện giữ vị trí", () => {
    const base: Product[] = [
      P({ id: "op", sku: "OP-16", name: "Ốp 16", kind: "phu_kien" }),
      pin("p16", "PIN-IP16", "16"),
      pin("p19", "PIN-IP19", "19"),
    ];
    const snapshot = JSON.stringify(base);
    const added = sortLinhKienInPlace([...base, pin("p18", "PIN-IP18", "18")]);
    expect(skus(added)).toEqual(["OP-16", "PIN-IP16", "PIN-IP18", "PIN-IP19"]);
    const edited = sortLinhKienInPlace(base.map((p) => p.id === "p19" ? { ...p, name: "17", sku: "PIN-IP17" } : p));
    expect(skus(edited)).toEqual(["OP-16", "PIN-IP16", "PIN-IP17"]);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["SE 2024", "Pin", "PIN-IPSE2024", 2, 240000, 460000]], base);
    const plan = planExcelImport(pv, base, { updatePrice: true });
    const afterExcel = sortLinhKienInPlace([...base,
      pin("pse24", plan[0].sku, "SE 2024", plan[0].cost, plan[0].price, plan[0].qty)]);
    expect(skus(afterExcel)).toEqual(["OP-16", "PIN-IPSE2024", "PIN-IP16", "PIN-IP19"]);
    expect(JSON.stringify(base)).toBe(snapshot);
    for (const p of added) {
      const orig = [...base, pin("p18", "PIN-IP18", "18")].find((x) => x.id === p.id)!;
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

describe("checker v42 F: nhãn tháng làm việc/Tiền vào két, số không đổi", () => {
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
