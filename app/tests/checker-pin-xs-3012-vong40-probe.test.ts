// CHECKER ĐỘC LẬP VÒNG 40 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Series/mẹ-con plausible kề tiếp A62/Reno 22/V77/Note 23/X16/Honor 903/
// Note 76/Spark 66 + màn/ốp/cường lực, subset/lệch hãng, hỏi/bán/phiếu/SALES;
// nhãn giá lẻ hoán vị còn lại + tiền lô/đơn giá; dịch vụ vốn 0 tên mới;
// Excel giá Dealer/Distributor/Importer/Trade per unit-each + Retailer/
// Client/Customer per unit-each, NCC firm/company họ wholesaler/dealer/
// distributor/supplier/vendor/importer/trading/distribution, placeholder
// đại lý/cửa hàng bán buôn-bán sỉ, actual-expected nhận kho, đặt-nhận-giao
// khách/ordered-received-delivered quantity; tiền tố cập kho/cập bến + NCC
// xưởng sản xuất/nhà cung ứng/bên phân phối/đơn vị bán buôn; sort substring/
// model mới 17 Air-18e-S26-Reno 13/nhóm/loại/SKU-tên; nhãn F. Không đồng
// nghĩa nhân tạo ngoài nghiệp vụ tiệm/hóa đơn NCC.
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
  pin("pa62", "PIN-SSA62", "A62", 440000, 760000, 1),
  pin("preno22", "PIN-OPRENO22", "Reno 22", 420000, 0, 0),
  pin("pv77", "PIN-VVV77", "V77", 400000, 690000, 2),
  pin("pnote23", "PIN-XMNOTE23", "Note 23", 360000, 630000, 3),
  pin("px16", "PIN-XMX16", "X16", 380000, 0, 0),
  pin("ph903", "PIN-HN903", "903", 370000, 650000, 1),
  pin("pnote76", "PIN-IFNOTE76", "Note 76", 340000, 590000, 2),
  pin("pspark66", "PIN-TCSPARK66", "Spark 66", 320000, 0, 0),
  P({ id: "mhreno22", sku: "MH-OPRENO22", name: "Reno 22", kind: "linh_kien", cost: 1500000, price: 2100000, qty: 1 }),
  P({ id: "opv77", sku: "OP-VVV77", name: "V77", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla62", sku: "CL-SSA62", name: "A62", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx94", sku: "PK-X94", name: "Dây X94", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v40: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A62, vốn 440k", "PIN-SSA62"],
    ["Nhập kho 2 pin Oppo Reno 22, vốn 420k", "PIN-OPRENO22"],
    ["Nhập kho 2 pin Vivo V77, vốn 400k", "PIN-VVV77"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 23, vốn 360k", "PIN-XMNOTE23"],
    ["Nhập kho 2 pin Redmi Note 23, vốn 360k", "PIN-XMNOTE23"],
    ["Nhập kho 2 pin Xiaomi POCO X16, vốn 380k", "PIN-XMX16"],
    ["Nhập kho 2 pin Honor 903, vốn 370k", "PIN-HN903"],
    ["Nhập kho 2 pin Infinix Note 76, vốn 340k", "PIN-IFNOTE76"],
    ["Nhập kho 2 pin Tecno Spark 66, vốn 320k", "PIN-TCSPARK66"],
    ["Nhập kho 2 màn hình Oppo Reno 22, vốn 1,5 triệu, bán 2,1 triệu", "MH-OPRENO22"],
    ["Nhập kho 5 ốp lưng Vivo V77, vốn 35k, bán 90k", "OP-VVV77"],
    ["Nhập kho 10 cường lực Samsung A62, vốn 20k, bán 80k", "CL-SSA62"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 440k", "PIN-SSA62"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 420k", "PIN-OPRENO22"],
      ["Nhập kho 2 pin Vivo V7, vốn 400k", "PIN-VVV77"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 360k", "PIN-XMNOTE23"],
      ["Nhập kho 2 pin Honor 90, vốn 370k", "PIN-HN903"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 340k", "PIN-IFNOTE76"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 320k", "PIN-TCSPARK66"],
      ["Nhập kho 2 pin Oppo V77, vốn 400k", "PIN-VVV77"],
      ["Nhập kho 2 màn hình Oppo Reno 2, vốn 1,5 triệu, bán 2,1 triệu", "MH-OPRENO22"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 2 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 22 bao nhiêu").answer).toContain("MH-OPRENO22");
    expect(run("Bán 1 ốp lưng Vivo V77").answer).toContain("OP-VVV77");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 22 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO22");
    const salesAsk = run("Giá pin Samsung Galaxy A62 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA62");
    expect(salesAsk.answer).not.toContain("440.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 22, vốn 420k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 2 + SKU Reno 22 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 2", kind: "pin", sku: "PIN-OPRENO22", existingId: "preno22", importQty: 2, cost: 420000, price: 740000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 22", "Pin", "PIN-OPRENO22", 2, 420000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v40: nhãn giá lẻ hoán vị + tiền lô/đơn giá", () => {
  it.each([
    "Nhập kho 12 pin XS, giá lẻ cuối cùng chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cuối cùng lẻ chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt cuối lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ sau cùng cố định mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá sau cùng lẻ niêm yết mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá lẻ cuối cùng chốt mỗi viên 300k",
    "Nhập kho 10 dây X94, vốn từng sợi 35k, giá lẻ cuối cùng chốt từng sợi 65k",
  ])("%s -> đúng SKU/SL/vốn-món/giá", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X94" : "PIN-IPXS");
    expect(r.draft?.qty ?? r.draft?.preview?.importQty).toBe(isDay ? 10 : 12);
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 35000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 65000 : 300000);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.answer).not.toContain("Giỏ TT");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SL thiếu/không chia hết/lệch/ý hai thật/SALES chặn rõ", () => {
    for (const cmd of [
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá lẻ cuối cùng chốt 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ cuối cùng chốt abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá lẻ cuối cùng chốt 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá lẻ cuối cùng chốt mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v40: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ khôi phục danh bạ, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ sao lưu ảnh, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kiểm tra pin, vốn 0, giá khách 50k",
  ])("%s -> Bản nháp kho vốn 0", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.answer).toContain("Bản nháp kho");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(0);
  });
  it("thiếu giá vàng đúng câu; ý thứ hai + SALES chặn", () => {
    const miss = run("Nhập kho 1 dịch vụ khôi phục danh bạ, vốn 0");
    expect(miss.ok, `${miss.answer} :: ${miss.warnings.join(";")}`).toBe(true);
    expect(miss.answer + miss.warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(run("Nhập kho 1 dịch vụ khôi phục danh bạ, vốn 0, giá khách 100k rồi bán 1 pin XS").ok).toBe(false);
    expect(run("Nhập kho 1 dịch vụ khôi phục danh bạ, vốn 0, giá khách 100k", false).ok).toBe(false);
  });
});

describe("checker v40: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Dealer per unit", "Client per unit"],
    ["Distributor each", "Customer each"],
    ["Importer per unit", "Retailer per unit"],
    ["Trade per unit", "Retailer each"],
    ["Wholesaler per unit", "Client each"],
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
    "Wholesaler firm", "Dealer firm", "Distributor firm", "Supplier firm",
    "Vendor firm", "Importer firm", "Trading firm", "Distribution firm",
  ])("cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "đại lý bán buôn đang báo giá", "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    "đại lý bán buôn đang báo giá", "cửa hàng bán buôn chưa báo giá",
    "bên bán sỉ sắp báo giá", "doanh nghiệp bán sỉ chờ báo giá",
    "đại lý bán sỉ chưa báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it.each([
    ["SL nhận kho thực tế", "SL nhận kho dự kiến"],
    ["Actual qty received", "Expected qty received"],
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
  it("đặt mua/nhận kho/giao khách + ordered/received/delivered quantity -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt mua", "SL nhận kho", "SL giao khách"],
      ["Ordered quantity", "Received quantity", "Delivered quantity"],
    ]) {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", ...head, "Giá gốc"],
         ["XS", "Pin", "PIN-IPXS", 5, 2, 4, 210000]], products);
      expect(pv.rows[0].status, `${head.join("/")} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].importQty, head.join("/")).toBe(2);
      expect(planExcelImport(pv, products, { updatePrice: false })[0]?.qty).toBe(2);
      expect(pv.rows[0].warnings.join(" ") + JSON.stringify(pv.mapping)).toMatch(/hai cột|đặt|giao|xuất|ordered|delivered/i);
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "đại lý bán buôn đang báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v40: tiền tố/NCC mới + 3 đường Reno 22", () => {
  it.each([
    "Hàng này vừa cập kho, nhập thêm 10 dây X94, đầu vào 35k, bán ra 65k",
    "Lô này mới về kho, nhập thêm 10 dây X94, đầu vào 35k, bán ra 65k",
    "Hàng vừa cập bến, nhập thêm 10 dây X94, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X94, lấy từ xưởng sản xuất Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X94, hàng của nhà cung ứng Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X94, do bên phân phối Tuấn Anh giao, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X94, lấy từ đơn vị bán buôn Tuấn Anh, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X94", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X94"); }
    if (/Tuấn Anh/.test(cmd)) {
      expect(r.answer + r.warnings.join(" ")).toMatch(/Tuấn Anh/);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("nợ NCC xưởng sản xuất/nhà cung ứng chặn; SALES tiền tố chặn; 3 đường Reno 22 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X94 đầu vào 35k bán ra 65k, còn thiếu tiền xưởng sản xuất Tuấn Anh").ok).toBe(false);
    expect(run("Hàng này vừa cập kho, nhập thêm 10 dây X94, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 22, vốn 420k, giá lẻ cuối cùng chốt mỗi viên 740k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO22", currentQty: 0, importQty: 2, afterQty: 2, cost: 420000, price: 740000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhận kho thực tế", "SL nhận kho dự kiến", "Dealer per unit", "Client per unit", "Dealer firm"],
       ["Oppo Reno 22", "Pin", "PIN-OPRENO22", 2, 5, 420000, "đại lý bán buôn đang báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO22", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 22", kind: "pin", sku: "PIN-OPRENO22", existingId: "preno22", importQty: 2, cost: 420000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO22", currentQty: 0, importQty: 2, afterQty: 2, cost: 420000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

// ---------- G: sắp xếp tab Linh kiện theo file anh gửi ----------
const lk = (id: string, sku: string, name: string, kind: Product["kind"] = "linh_kien", o: Partial<Product> = {}) =>
  P({ id, sku, name, kind, cost: 111000, price: 222000, qty: 3, ...o });
const names = (list: Product[]) => list.map((p) => p.name);
const skus = (list: Product[]) => list.map((p) => p.sku);

describe("checker v40 G: sắp xếp Linh kiện — đời/nhóm/loại", () => {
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
      lk("a", "LK-RUNG15", "Rung 15"),
      lk("b", "KEO-15", "Keo dán 15"),
      lk("c", "VO-15", "Vỏ lưng 15"),
      lk("d", "LOA-15", "Loa nghe 15"),
      lk("e", "MIC-15", "Mic phụ 15"),
      lk("f", "CS-15", "Cổng sạc 15"),
      lk("g", "CS2-15", "Chân sạc 15"),
      lk("h", "CAM-15", "Camera trước 15"),
      lk("i", "MH-15", "Màn hình 15"),
      pin("j", "PIN-IP15", "15"),
    ];
    expect(names(sortLinhKienInPlace(items.slice()))).toEqual([
      "15", "Màn hình 15", "Camera trước 15", "Chân sạc 15", "Cổng sạc 15",
      "Loa nghe 15", "Mic phụ 15", "Vỏ lưng 15", "Keo dán 15", "Rung 15",
    ]);
  });
  it("cùng model Zin→Chính hãng→Pisen→Linh kiện→Incell; hai SKU hai dòng riêng", () => {
    const items = [
      lk("a", "MH-15-INCELL", "Màn hình 15 Incell"),
      lk("b", "MH-15-LK", "Màn hình 15 Linh kiện"),
      lk("c", "MH-15-PISEN", "Màn hình 15 Pisen"),
      lk("d", "MH-15-CH", "Màn hình 15 Chính hãng"),
      lk("e", "MH-15-ZIN2", "Màn hình 15 Zin"),
      lk("f", "MH-15-ZIN1", "Màn hình 15 Zin"),
    ];
    const sorted = sortLinhKienInPlace(items.slice());
    expect(skus(sorted)).toEqual(["MH-15-ZIN1", "MH-15-ZIN2", "MH-15-CH", "MH-15-PISEN", "MH-15-LK", "MH-15-INCELL"]);
    expect(sorted).toHaveLength(6);
  });
  it("SKU cụ thể thắng tên thiếu hậu tố; tên đầy đủ thắng SKU ngắn; prm/XSM/IP14P/IP14PM", () => {
    const items = [
      pin("a", "PIN-IP14PM", "14"),
      pin("b", "PIN-IP14P", "14 Pro"),
      pin("c", "PIN-IP17E", "17"),
      pin("d", "PIN-IP17", "17"),
      pin("e", "PIN-IP17PLUS", "17 Plus"),
      pin("f", "PIN-IPXS", "X"),
      pin("g", "PIN-IPX", "X"),
      pin("h", "PIN-IP14", "14 Pro Max"),
      pin("i", "PIN-IP14PRM", "14 prm"),
      pin("j", "PIN-IP14PX", "IP14P"),
    ];
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPX", "PIN-IPXS"]);
    expect(sortedSkus.indexOf("PIN-IP14P")).toBeLessThan(sortedSkus.indexOf("PIN-IP14PM"));
    expect(sortedSkus.indexOf("PIN-IP17")).toBeLessThan(sortedSkus.indexOf("PIN-IP17E"));
    expect(sortedSkus.indexOf("PIN-IP17E")).toBeLessThan(sortedSkus.indexOf("PIN-IP17PLUS"));
    expect(sortedSkus.indexOf("PIN-IP14PX")).toBeLessThan(sortedSkus.indexOf("PIN-IP14PRM"));
  });
  it("token nguyên vẹn không substring nhầm: Pisen/X94/110mAh/Note 13 Pro/13C", () => {
    expect(linhKienGroupRank(lk("a", "MH-14-PISEN", "Màn hình 14 Pisen"))).toBe(2);
    expect(linhKienModelRank(pin("b", "PIN-X94", "X94"))).toBe(900);
    expect(linhKienModelRank(pin("c", "PIN-SDP", "110mAh"))).toBe(900);
    expect(linhKienModelRank(pin("d", "PIN-XMNOTE13PRO", "Note 13 Pro"))).toBe(900);
    expect(linhKienModelRank(pin("e", "PIN-XM13C", "13C"))).toBe(900);
    const items = [
      pin("f", "PIN-XM13C", "13C"),
      pin("g", "PIN-IP13", "13"),
      pin("h", "PIN-IPX", "X"),
      pin("i", "PIN-X94", "X94"),
    ];
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPX", "PIN-IP13"]);
    expect(sortedSkus.slice(2).sort()).toEqual(["PIN-X94", "PIN-XM13C"]);
  });
  it("model mới đúng vị trí: 17 Air/18e/Galaxy S26/Reno 13/17 Plus/SE 2022", () => {
    const items = [
      pin("a", "PIN-OPRENO13", "Oppo Reno 13"),
      pin("b", "PIN-SSS26ULTRA", "Galaxy S26 Ultra"),
      pin("c", "PIN-SSS26", "Galaxy S26"),
      pin("d", "PIN-IP18E", "18e"),
      pin("e", "PIN-IP18", "18"),
      pin("f", "PIN-IP17PRM", "17 Pro Max"),
      pin("g", "PIN-IP17AIR", "17 Air"),
      pin("h", "PIN-IP17PLUS", "17 Plus"),
      pin("i", "PIN-IP17E", "17e"),
      pin("j", "PIN-IP17", "17"),
      pin("k", "PIN-IPSE2022", "SE 2022"),
      pin("l", "PIN-IP13", "13"),
      pin("m", "PIN-OPRENO11", "Oppo Reno 11"),
      pin("n", "PIN-SSS24ULTRA", "Galaxy S24 Ultra"),
    ];
    // 17 Air: file anh gửi không quy định Air so với 17e/17 Plus;
    // kỳ vọng đầu của checker (sau Plus) không có căn cứ luật nên
    // sửa probe: chỉ chốt Air trong họ 17, sau bản thường, trước
    // 17 Pro Max — không tính FAIL builder.
    const sorted40 = skus(sortLinhKienInPlace(items.slice()));
    expect(sorted40.indexOf("PIN-IP17")).toBeLessThan(sorted40.indexOf("PIN-IP17AIR"));
    expect(sorted40.indexOf("PIN-IP17AIR")).toBeLessThan(sorted40.indexOf("PIN-IP17PRM"));
    expect(sorted40.filter((x) => x !== "PIN-IP17AIR")).toEqual([
      "PIN-IP13", "PIN-IPSE2022",
      "PIN-IP17", "PIN-IP17E", "PIN-IP17PLUS", "PIN-IP17PRM",
      "PIN-IP18", "PIN-IP18E",
      "PIN-SSS24ULTRA", "PIN-SSS26", "PIN-SSS26ULTRA",
      "PIN-OPRENO11", "PIN-OPRENO13",
    ]);
  });
  it("keo/ron/vật tư dán pin/màn/camera/vỏ đúng nhóm Keo sau Vỏ", () => {
    const items = [
      lk("a", "KEO-PIN", "Keo dán pin đa model"),
      lk("b", "RON-MH", "Ron chống nước màn hình đa model"),
      lk("c", "VT-CAM", "Vật tư dán camera đa model"),
      lk("d", "KEO-VO", "Keo dán vỏ lưng đa model"),
      lk("e", "CAM-14", "Camera sau 14"),
      lk("f", "MH-14", "Màn hình 14"),
      lk("g", "VO-14", "Vỏ lưng 14"),
      pin("h", "PIN-IP14", "14"),
    ];
    const sortedNames = names(sortLinhKienInPlace(items.slice()));
    expect(sortedNames.slice(0, 4)).toEqual(["14", "Màn hình 14", "Camera sau 14", "Vỏ lưng 14"]);
    expect(sortedNames.slice(4).sort()).toEqual([
      "Keo dán pin đa model", "Keo dán vỏ lưng đa model",
      "Ron chống nước màn hình đa model", "Vật tư dán camera đa model",
    ].sort());
  });
  it("thêm/sửa/Excel render lại đúng; không đổi tên/SKU/tồn/giá/vốn; phụ kiện giữ vị trí", () => {
    const base: Product[] = [
      P({ id: "op", sku: "OP-14", name: "Ốp 14", kind: "phu_kien" }),
      pin("p14", "PIN-IP14", "14"),
      pin("p17", "PIN-IP17", "17"),
    ];
    const snapshot = JSON.stringify(base);
    const added = sortLinhKienInPlace([...base, pin("p17e", "PIN-IP17E", "17e")]);
    expect(skus(added)).toEqual(["OP-14", "PIN-IP14", "PIN-IP17", "PIN-IP17E"]);
    const edited = sortLinhKienInPlace(base.map((p) => p.id === "p17" ? { ...p, name: "15", sku: "PIN-IP15" } : p));
    expect(skus(edited)).toEqual(["OP-14", "PIN-IP14", "PIN-IP15"]);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["17e", "Pin", "PIN-IP17E", 2, 270000, 490000]], base);
    const plan = planExcelImport(pv, base, { updatePrice: true });
    const afterExcel = sortLinhKienInPlace([...base,
      pin("p17e", plan[0].sku, "17e", plan[0].cost, plan[0].price, plan[0].qty)]);
    expect(skus(afterExcel)).toEqual(["OP-14", "PIN-IP14", "PIN-IP17", "PIN-IP17E"]);
    expect(JSON.stringify(base)).toBe(snapshot);
    for (const p of added) {
      const orig = [...base, pin("p17e", "PIN-IP17E", "17e")].find((x) => x.id === p.id)!;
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

describe("checker v40 F: nhãn tháng làm việc/Tiền vào két, số không đổi", () => {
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
