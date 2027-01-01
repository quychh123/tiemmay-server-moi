// CHECKER ĐỘC LẬP VÒNG 41 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Series/mẹ-con plausible kề tiếp A63/Reno 23/V78/Note 24/X17/Honor 904/
// Note 77/Spark 67 + màn/ốp/cường lực, subset/lệch hãng, hỏi/bán/phiếu/SALES;
// nhãn giá lẻ hoán vị còn lại + tiền lô/đơn giá; dịch vụ vốn 0 tên mới;
// Excel giá Reseller/Exporter/Manufacturer/Factory per unit-each (vốn) +
// Retail store/Shop/Outlet/End user per unit-each (giá khách), NCC outlet/
// store/shop họ wholesale/retail, placeholder cửa tiệm/tiệm buôn/cửa hàng
// sỉ/đại lý sỉ/shop sỉ, hàng nhận thực tế-dự kiến/received qty actual-
// expected, đặt hàng-hàng nhận-hàng giao/order-received-delivered qty;
// tiền tố cập kho/về kho + NCC cơ sở sản xuất/hộ kinh doanh/cửa hàng bán
// buôn; sort substring/model mới 18-19-S27-Reno 14/nhóm/loại/SKU-tên;
// nhãn F. Không đồng nghĩa nhân tạo ngoài nghiệp vụ tiệm/hóa đơn NCC.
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
  pin("pa63", "PIN-SSA63", "A63", 450000, 770000, 1),
  pin("preno23", "PIN-OPRENO23", "Reno 23", 430000, 0, 0),
  pin("pv78", "PIN-VVV78", "V78", 410000, 700000, 2),
  pin("pnote24", "PIN-XMNOTE24", "Note 24", 370000, 640000, 3),
  pin("px17", "PIN-XMX17", "X17", 390000, 0, 0),
  pin("ph904", "PIN-HN904", "904", 380000, 660000, 1),
  pin("pnote77", "PIN-IFNOTE77", "Note 77", 350000, 600000, 2),
  pin("pspark67", "PIN-TCSPARK67", "Spark 67", 330000, 0, 0),
  P({ id: "mhreno23", sku: "MH-OPRENO23", name: "Reno 23", kind: "linh_kien", cost: 1600000, price: 2200000, qty: 1 }),
  P({ id: "opv78", sku: "OP-VVV78", name: "V78", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla63", sku: "CL-SSA63", name: "A63", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx95", sku: "PK-X95", name: "Dây X95", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v41: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A63, vốn 450k", "PIN-SSA63"],
    ["Nhập kho 2 pin Oppo Reno 23, vốn 430k", "PIN-OPRENO23"],
    ["Nhập kho 2 pin Vivo V78, vốn 410k", "PIN-VVV78"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 24, vốn 370k", "PIN-XMNOTE24"],
    ["Nhập kho 2 pin Redmi Note 24, vốn 370k", "PIN-XMNOTE24"],
    ["Nhập kho 2 pin Xiaomi POCO X17, vốn 390k", "PIN-XMX17"],
    ["Nhập kho 2 pin Honor 904, vốn 380k", "PIN-HN904"],
    ["Nhập kho 2 pin Infinix Note 77, vốn 350k", "PIN-IFNOTE77"],
    ["Nhập kho 2 pin Tecno Spark 67, vốn 330k", "PIN-TCSPARK67"],
    ["Nhập kho 2 màn hình Oppo Reno 23, vốn 1,6 triệu, bán 2,2 triệu", "MH-OPRENO23"],
    ["Nhập kho 5 ốp lưng Vivo V78, vốn 35k, bán 90k", "OP-VVV78"],
    ["Nhập kho 10 cường lực Samsung A63, vốn 20k, bán 80k", "CL-SSA63"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 450k", "PIN-SSA63"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 430k", "PIN-OPRENO23"],
      ["Nhập kho 2 pin Vivo V7, vốn 410k", "PIN-VVV78"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 370k", "PIN-XMNOTE24"],
      ["Nhập kho 2 pin Honor 90, vốn 380k", "PIN-HN904"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 350k", "PIN-IFNOTE77"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 330k", "PIN-TCSPARK67"],
      ["Nhập kho 2 pin Oppo V78, vốn 410k", "PIN-VVV78"],
      ["Nhập kho 2 màn hình Oppo Reno 2, vốn 1,6 triệu, bán 2,2 triệu", "MH-OPRENO23"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 2 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 23 bao nhiêu").answer).toContain("MH-OPRENO23");
    expect(run("Bán 1 ốp lưng Vivo V78").answer).toContain("OP-VVV78");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 23 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO23");
    const salesAsk = run("Giá pin Samsung Galaxy A63 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA63");
    expect(salesAsk.answer).not.toContain("450.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 23, vốn 430k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 2 + SKU Reno 23 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 2", kind: "pin", sku: "PIN-OPRENO23", existingId: "preno23", importQty: 2, cost: 430000, price: 750000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 23", "Pin", "PIN-OPRENO23", 2, 430000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v41: nhãn giá lẻ hoán vị + tiền lô/đơn giá", () => {
  it.each([
    "Nhập kho 12 pin XS, giá chốt lẻ cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ chốt sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ niêm yết chốt cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối lẻ cố định chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá sau cùng chốt lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, giá chốt lẻ cuối cùng mỗi viên 300k",
    "Nhập kho 10 dây X95, vốn từng sợi 35k, giá chốt lẻ cuối cùng từng sợi 65k",
  ])("%s -> đúng SKU/SL/vốn-món/giá", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X95" : "PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(isDay ? 10 : 12);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 35000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 65000 : 300000);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch/ý hai thật/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng vốn cả lô này 300k, giá chốt lẻ cuối cùng 450k",
      "Nhập kho 7 pin XS, tổng vốn cả lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá chốt lẻ cuối cùng abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá chốt lẻ cuối cùng 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá chốt lẻ cuối cùng mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v41: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ chuyển danh bạ, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ khôi phục ảnh, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ kiểm tra loa, vốn 0, giá khách 50k",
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

describe("checker v41: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Reseller per unit", "Retail store per unit"],
    ["Exporter per unit", "Shop per unit"],
    ["Manufacturer per unit", "Outlet per unit"],
    ["Factory per unit", "End user each"],
    ["Reseller each", "Retail store each"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each([
    "Wholesale outlet", "Retail outlet", "Wholesale store", "Retail store",
    "Wholesale shop", "Supplier outlet", "Dealer outlet", "Importer outlet",
  ])("cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "cửa tiệm bán sỉ chờ báo giá", "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    "cửa tiệm bán sỉ chờ báo giá", "tiệm buôn chưa báo giá",
    "cửa hàng sỉ chưa báo giá", "đại lý sỉ chưa báo giá",
    "shop sỉ đang báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it.each([
    ["SL hàng nhận thực tế", "SL hàng nhận dự kiến"],
    ["Received qty actual", "Received qty expected"],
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
  it("đặt hàng/hàng nhận/hàng giao + order/received/delivered qty -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt hàng", "SL hàng nhận", "SL hàng giao"],
      ["Order qty", "Received qty", "Delivered qty"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "cửa tiệm bán sỉ chờ báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v41: tiền tố/NCC mới + 3 đường Reno 23", () => {
  it.each([
    "Hàng mới cập kho, nhập thêm 10 dây X95, đầu vào 35k, bán ra 65k",
    "Lô hàng vừa về kho, nhập thêm 10 dây X95, đầu vào 35k, bán ra 65k",
    "Hàng vừa về thêm, nhập thêm 10 dây X95, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X95, lấy từ cơ sở sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X95, hàng của hộ kinh doanh Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X95, do cửa hàng bán buôn Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X95, lấy từ tiệm bán sỉ Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X95", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X95"); }
    if (/Tuấn Anh/.test(cmd)) {
      expect(r.answer + r.warnings.join(" ")).toMatch(/Tuấn Anh/);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("nợ NCC cơ sở sản xuất/cửa hàng bán buôn chặn; SALES tiền tố chặn; 3 đường Reno 23 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X95 đầu vào 35k bán ra 65k, còn thiếu tiền cơ sở sản xuất Tuấn Anh").ok).toBe(false);
    expect(run("Hàng mới cập kho, nhập thêm 10 dây X95, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 23, vốn 430k, giá chốt lẻ cuối cùng mỗi viên 750k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO23", currentQty: 0, importQty: 2, afterQty: 2, cost: 430000, price: 750000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL hàng nhận thực tế", "SL hàng nhận dự kiến", "Reseller per unit", "Retail store per unit", "Wholesale outlet"],
       ["Oppo Reno 23", "Pin", "PIN-OPRENO23", 2, 5, 430000, "cửa tiệm bán sỉ chờ báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO23", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 23", kind: "pin", sku: "PIN-OPRENO23", existingId: "preno23", importQty: 2, cost: 430000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO23", currentQty: 0, importQty: 2, afterQty: 2, cost: 430000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

// ---------- G: sắp xếp tab Linh kiện theo file anh gửi ----------
const lk = (id: string, sku: string, name: string, kind: Product["kind"] = "linh_kien", o: Partial<Product> = {}) =>
  P({ id, sku, name, kind, cost: 111000, price: 222000, qty: 3, ...o });
const names = (list: Product[]) => list.map((p) => p.name);
const skus = (list: Product[]) => list.map((p) => p.sku);

describe("checker v41 G: sắp xếp Linh kiện — đời/nhóm/loại", () => {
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
      lk("a", "LK-RUNG16", "Rung 16"),
      lk("b", "KEO-16", "Keo dán 16"),
      lk("c", "VO-16", "Vỏ lưng 16"),
      lk("d", "LOA-16", "Loa nghe 16"),
      lk("e", "MIC-16", "Mic phụ 16"),
      lk("f", "CS-16", "Cổng sạc 16"),
      lk("g", "CS2-16", "Chân sạc 16"),
      lk("h", "CAM-16", "Camera trước 16"),
      lk("i", "MH-16", "Màn hình 16"),
      pin("j", "PIN-IP16", "16"),
    ];
    expect(names(sortLinhKienInPlace(items.slice()))).toEqual([
      "16", "Màn hình 16", "Camera trước 16", "Chân sạc 16", "Cổng sạc 16",
      "Loa nghe 16", "Mic phụ 16", "Vỏ lưng 16", "Keo dán 16", "Rung 16",
    ]);
  });
  it("cùng model Zin→Chính hãng→Pisen→Linh kiện→Incell; hai SKU hai dòng riêng", () => {
    const items = [
      lk("a", "MH-16-INCELL", "Màn hình 16 Incell"),
      lk("b", "MH-16-LK", "Màn hình 16 Linh kiện"),
      lk("c", "MH-16-PISEN", "Màn hình 16 Pisen"),
      lk("d", "MH-16-CH", "Màn hình 16 Chính hãng"),
      lk("e", "MH-16-ZIN2", "Màn hình 16 Zin"),
      lk("f", "MH-16-ZIN1", "Màn hình 16 Zin"),
    ];
    const sorted = sortLinhKienInPlace(items.slice());
    expect(skus(sorted)).toEqual(["MH-16-ZIN1", "MH-16-ZIN2", "MH-16-CH", "MH-16-PISEN", "MH-16-LK", "MH-16-INCELL"]);
    expect(sorted).toHaveLength(6);
  });
  it("SKU cụ thể thắng tên thiếu hậu tố; tên đầy đủ thắng SKU ngắn; prm/XSM/IP15P/IP15PM", () => {
    const items = [
      pin("a", "PIN-IP15PM", "15"),
      pin("b", "PIN-IP15P", "15 Pro"),
      pin("c", "PIN-IP18E", "18"),
      pin("d", "PIN-IP18", "18"),
      pin("e", "PIN-IP18PLUS", "18 Plus"),
      pin("f", "PIN-IPXSM", "XS"),
      pin("g", "PIN-IPXS", "XS"),
      pin("h", "PIN-IP15", "15 Pro Max"),
      pin("i", "PIN-IP15PRM", "15 prm"),
      pin("j", "PIN-IP15PX", "IP15P"),
    ];
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPXS", "PIN-IPXSM"]);
    expect(sortedSkus.indexOf("PIN-IP15P")).toBeLessThan(sortedSkus.indexOf("PIN-IP15PM"));
    expect(sortedSkus.indexOf("PIN-IP18")).toBeLessThan(sortedSkus.indexOf("PIN-IP18E"));
    expect(sortedSkus.indexOf("PIN-IP18E")).toBeLessThan(sortedSkus.indexOf("PIN-IP18PLUS"));
    expect(sortedSkus.indexOf("PIN-IP15PX")).toBeLessThan(sortedSkus.indexOf("PIN-IP15PRM"));
  });
  it("token nguyên vẹn không substring nhầm: Pisen/X95/120mAh/Note 14 Pro/14C", () => {
    expect(linhKienGroupRank(lk("a", "MH-15-PISEN", "Màn hình 15 Pisen"))).toBe(2);
    expect(linhKienModelRank(pin("b", "PIN-X95", "X95"))).toBe(900);
    expect(linhKienModelRank(pin("c", "PIN-SDP", "120mAh"))).toBe(900);
    expect(linhKienModelRank(pin("d", "PIN-XMNOTE14PRO", "Note 14 Pro"))).toBe(900);
    expect(linhKienModelRank(pin("e", "PIN-XM14C", "14C"))).toBe(900);
    const items = [
      pin("f", "PIN-XM14C", "14C"),
      pin("g", "PIN-IP14", "14"),
      pin("h", "PIN-IPX", "X"),
      pin("i", "PIN-X95", "X95"),
    ];
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPX", "PIN-IP14"]);
    expect(sortedSkus.slice(2).sort()).toEqual(["PIN-X95", "PIN-XM14C"]);
  });
  it("model mới đúng vị trí: 18 Pro/19/Galaxy S27/Reno 14/18 Plus/SE 2024", () => {
    const items = [
      pin("a", "PIN-OPRENO14", "Oppo Reno 14"),
      pin("b", "PIN-SSS27ULTRA", "Galaxy S27 Ultra"),
      pin("c", "PIN-SSS27", "Galaxy S27"),
      pin("d", "PIN-IP19", "19"),
      pin("e", "PIN-IP18PRM", "18 Pro Max"),
      pin("f", "PIN-IP18PRO", "18 Pro"),
      pin("g", "PIN-IP18PLUS", "18 Plus"),
      pin("h", "PIN-IP18E", "18e"),
      pin("i", "PIN-IP18", "18"),
      pin("j", "PIN-IP17PRM", "17 Pro Max"),
      pin("k", "PIN-IPSE2024", "SE 2024"),
      pin("l", "PIN-IP14", "14"),
      pin("m", "PIN-OPRENO11", "Oppo Reno 11"),
      pin("n", "PIN-SSS24ULTRA", "Galaxy S24 Ultra"),
    ];
    expect(skus(sortLinhKienInPlace(items.slice()))).toEqual([
      "PIN-IP14", "PIN-IPSE2024",
      "PIN-IP17PRM",
      "PIN-IP18", "PIN-IP18E", "PIN-IP18PLUS", "PIN-IP18PRO", "PIN-IP18PRM",
      "PIN-IP19",
      "PIN-SSS24ULTRA", "PIN-SSS27", "PIN-SSS27ULTRA",
      "PIN-OPRENO11", "PIN-OPRENO14",
    ]);
  });
  it("keo/ron/vật tư dán pin/màn/camera/lưng đúng nhóm Keo sau Vỏ", () => {
    const items = [
      lk("a", "KEO-PIN", "Keo dán pin đa model"),
      lk("b", "RON-MH", "Ron chống nước màn hình đa model"),
      lk("c", "VT-CAM", "Vật tư dán camera đa model"),
      lk("d", "KEO-LUNG", "Keo dán lưng đa model"),
      lk("e", "CAM-15", "Camera sau 15"),
      lk("f", "MH-15", "Màn hình 15"),
      lk("g", "VO-15", "Vỏ lưng 15"),
      pin("h", "PIN-IP15", "15"),
    ];
    const sortedNames = names(sortLinhKienInPlace(items.slice()));
    expect(sortedNames.slice(0, 4)).toEqual(["15", "Màn hình 15", "Camera sau 15", "Vỏ lưng 15"]);
    expect(sortedNames.slice(4).sort()).toEqual([
      "Keo dán lưng đa model", "Keo dán pin đa model",
      "Ron chống nước màn hình đa model", "Vật tư dán camera đa model",
    ].sort());
  });
  it("thêm/sửa/Excel render lại đúng; không đổi tên/SKU/tồn/giá/vốn; phụ kiện giữ vị trí", () => {
    const base: Product[] = [
      P({ id: "op", sku: "OP-15", name: "Ốp 15", kind: "phu_kien" }),
      pin("p15", "PIN-IP15", "15"),
      pin("p18", "PIN-IP18", "18"),
    ];
    const snapshot = JSON.stringify(base);
    const added = sortLinhKienInPlace([...base, pin("p18e", "PIN-IP18E", "18e")]);
    expect(skus(added)).toEqual(["OP-15", "PIN-IP15", "PIN-IP18", "PIN-IP18E"]);
    const edited = sortLinhKienInPlace(base.map((p) => p.id === "p18" ? { ...p, name: "16", sku: "PIN-IP16" } : p));
    expect(skus(edited)).toEqual(["OP-15", "PIN-IP15", "PIN-IP16"]);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["18e", "Pin", "PIN-IP18E", 2, 280000, 500000]], base);
    const plan = planExcelImport(pv, base, { updatePrice: true });
    const afterExcel = sortLinhKienInPlace([...base,
      pin("p18e", plan[0].sku, "18e", plan[0].cost, plan[0].price, plan[0].qty)]);
    expect(skus(afterExcel)).toEqual(["OP-15", "PIN-IP15", "PIN-IP18", "PIN-IP18E"]);
    expect(JSON.stringify(base)).toBe(snapshot);
    for (const p of added) {
      const orig = [...base, pin("p18e", "PIN-IP18E", "18e")].find((x) => x.id === p.id)!;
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

describe("checker v41 F: nhãn tháng làm việc/Tiền vào két, số không đổi", () => {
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
