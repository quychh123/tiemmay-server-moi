// CHECKER ĐỘC LẬP VÒNG 38 — probe ĐỐI KHÁNG MỚI ngoài builder
// Series/mẹ-con plausible kề tiếp (A60/Reno 20/V75/Note 21/X14/Honor 901/
// Note 74/Spark 64 + màn/ốp/cường lực) + subset/lệch hãng + hỏi/bán/phiếu/
// SALES; nhãn giá kề họ vòng 38 (lẻ cố định cuối cùng/bán cố định cuối
// cùng/niêm yết lẻ sau cùng/bán lẻ chốt cuối + tổng lô); dịch vụ vốn 0 tên
// mới; Excel Vendor-Client unit/Import-Retail unit/Wholesale-Retail unit/
// Purchase-Sale per unit, NCC distributing company/wholesale vendor/
// distribution dealer, placeholder nhà bán buôn/đại lý phân phối/công ty
// bán buôn, vào-ra hàng vào thực tế-dự kiến/actual-expected received,
// đặt mua-nhận kho-xuất kho/ordered-received-delivered; tiền tố mới về
// kho/cập kho + NCC nhà máy/xưởng chế tạo; sắp xếp Linh kiện theo file anh
// gửi (nhóm/đời/loại/viết tắt/SKU/substring/model mới/thêm-sửa-Excel/tải
// lại/hai SKU/không đổi dữ liệu); nhãn F. Không đồng nghĩa nhân tạo.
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
  pin("pa60", "PIN-SSA60", "A60", 420000, 740000, 1),
  pin("preno20", "PIN-OPRENO20", "Reno 20", 400000, 0, 0),
  pin("pv75", "PIN-VVV75", "V75", 380000, 670000, 2),
  pin("pnote21", "PIN-XMNOTE21", "Note 21", 340000, 610000, 3),
  pin("px14", "PIN-XMX14", "X14", 360000, 0, 0),
  pin("ph901", "PIN-HN901", "901", 350000, 630000, 1),
  pin("pnote74", "PIN-IFNOTE74", "Note 74", 320000, 570000, 2),
  pin("pspark64", "PIN-TCSPARK64", "Spark 64", 300000, 0, 0),
  P({ id: "mhreno20", sku: "MH-OPRENO20", name: "Reno 20", kind: "linh_kien", cost: 1400000, price: 2000000, qty: 1 }),
  P({ id: "opv75", sku: "OP-VVV75", name: "V75", kind: "phu_kien", cost: 35000, price: 90000, qty: 6 }),
  P({ id: "cla60", sku: "CL-SSA60", name: "A60", kind: "cuong_luc", cost: 20000, price: 80000, qty: 9 }),
  P({ id: "dayx92", sku: "PK-X92", name: "Dây X92", kind: "phu_kien", cost: 35000, price: 65000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v38: series/mẹ-con plausible khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A60, vốn 420k", "PIN-SSA60"],
    ["Nhập kho 2 pin Oppo Reno 20, vốn 400k", "PIN-OPRENO20"],
    ["Nhập kho 2 pin Vivo V75, vốn 380k", "PIN-VVV75"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 21, vốn 340k", "PIN-XMNOTE21"],
    ["Nhập kho 2 pin Redmi Note 21, vốn 340k", "PIN-XMNOTE21"],
    ["Nhập kho 2 pin Xiaomi POCO X14, vốn 360k", "PIN-XMX14"],
    ["Nhập kho 2 pin Honor 901, vốn 350k", "PIN-HN901"],
    ["Nhập kho 2 pin Infinix Note 74, vốn 320k", "PIN-IFNOTE74"],
    ["Nhập kho 2 pin Tecno Spark 64, vốn 300k", "PIN-TCSPARK64"],
    ["Nhập kho 2 màn hình Oppo Reno 20, vốn 1,4 triệu, bán 2 triệu", "MH-OPRENO20"],
    ["Nhập kho 5 ốp lưng Vivo V75, vốn 35k, bán 90k", "OP-VVV75"],
    ["Nhập kho 10 cường lực Samsung A60, vốn 20k, bán 80k", "CL-SSA60"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
    expect(r.answer).not.toContain("tự sinh");
  });
  it("subset/lệch hãng không lặng vào SKU đã có", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 420k", "PIN-SSA60"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 400k", "PIN-OPRENO20"],
      ["Nhập kho 2 pin Vivo V7, vốn 380k", "PIN-VVV75"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 340k", "PIN-XMNOTE21"],
      ["Nhập kho 2 pin Honor 90, vốn 350k", "PIN-HN901"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 320k", "PIN-IFNOTE74"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 300k", "PIN-TCSPARK64"],
      ["Nhập kho 2 pin Oppo V75, vốn 380k", "PIN-VVV75"],
      ["Nhập kho 2 màn hình Oppo Reno 2, vốn 1,4 triệu, bán 2 triệu", "MH-OPRENO20"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 2 bao nhiêu").ok).toBe(false);
    expect(run("Giá pin Tecno Spark 6 bao nhiêu").ok).toBe(false);
  });
  it("hỏi giá/bán/phiếu nhóm khác; SALES không lộ vốn + nhập chặn", () => {
    expect(run("Giá màn hình Oppo Reno 20 bao nhiêu").answer).toContain("MH-OPRENO20");
    expect(run("Bán 1 ốp lưng Vivo V75").answer).toContain("OP-VVV75");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 20 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO20");
    const salesAsk = run("Giá pin Samsung Galaxy A60 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA60");
    expect(salesAsk.answer).not.toContain("420.000");
    const salesImport = run("Nhập kho 2 pin Oppo Reno 20, vốn 400k", false);
    expect(salesImport.ok).toBe(false);
    expect(salesImport.answer + salesImport.warnings.join(" ")).toContain("ADMIN");
  });
  it("form subset Reno 2 + SKU Reno 20 đỏ, Excel tên đủ vàng đúng câu", () => {
    const formBad = validateImportRow({ name: "Reno 2", kind: "pin", sku: "PIN-OPRENO20", existingId: "preno20", importQty: 2, cost: 400000, price: 720000 } as any, products);
    expect(formBad.checkStatus).toBe("red");
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc"],
       ["Oppo Reno 20", "Pin", "PIN-OPRENO20", 2, 400000]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
});

describe("checker v38: nhãn giá kề họ vòng 38", () => {
  it.each([
    "Nhập kho 12 pin XS, giá lẻ cố định cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán cố định cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết lẻ sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ chốt cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá cố định lẻ cuối cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ niêm yết sau cùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, giá lẻ cố định cuối cùng mỗi viên 300k",
    "Nhập kho 10 dây X92, vốn từng sợi 35k, giá lẻ cố định cuối cùng từng sợi 65k",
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
      "Nhập kho pin XS, tổng tiền vốn lô này 300k, giá lẻ cố định cuối cùng 450k",
      "Nhập kho 7 pin XS, tổng tiền vốn lô này 1.000.000đ, bán 300k",
      "Nhập kho 12 pin XS, tổng tiền vốn lô này 1,8 triệu, vốn từng viên 160k, bán 300k",
      "Nhập kho 12 pin XS, vốn 150k, giá lẻ cố định cuối cùng abc",
      "Nhập kho 12 pin XS, vốn từng viên 150k, giá lẻ cố định cuối cùng 300k rồi thu nợ khách Lan 500k",
    ]) expect(run(cmd).ok, cmd).toBe(false);
    expect(run("Nhập kho 12 pin XS, giá lẻ cố định cuối cùng mỗi viên 300k, vốn 150k", false).ok).toBe(false);
  });
});

describe("checker v38: dịch vụ vốn 0 tên mới", () => {
  it.each([
    "Nhập kho 1 dịch vụ sao lưu dữ liệu, vốn 0, giá khách 100k",
    "Nhập kho 1 dịch vụ cập nhật phần mềm, vốn 0, giá khách 50k",
    "Nhập kho 1 dịch vụ kiểm tra pin, vốn 0, giá khách 50k",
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

describe("checker v38: Excel giá/NCC/placeholder/vào-ra mới", () => {
  it.each([
    ["Vendor unit", "Client unit"],
    ["Import unit", "Retail unit"],
    ["Wholesale unit", "Retail unit"],
    ["Purchase per unit", "Sale per unit"],
    ["Unit cost", "Unit price"],
  ])("cột giá %s/%s đúng vốn/giá, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Distributing company", "Wholesale vendor", "Distribution dealer", "Wholesaler company"])(
    "cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
      const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, "chờ nhà bán báo giá", "Tuấn Anh"]], products, nccCol);
      expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
    });
  it.each(["nhà bán buôn chưa báo giá", "đại lý phân phối chờ báo giá", "công ty bán buôn đang báo giá"])(
    "giá khách %s = thiếu giá vàng đúng câu spec, mã mới trống", (missing) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
      expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
      expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
    });
  it.each([
    ["Hàng vào thực tế", "Hàng vào dự kiến"],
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
  it("đặt mua/nhận kho/xuất kho + ordered/received/delivered -> nhận 2, không lặng bỏ cột", () => {
    for (const head of [
      ["SL đặt mua", "SL nhận kho", "SL xuất kho"],
      ["Ordered qty", "Received qty", "Delivered qty"],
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
      ["XS", "Pin", "PIN-IPXS", 2, 210000, "nhà bán buôn chưa báo giá 123"],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, `${row.join("/")} :: ${JSON.stringify(pv.rows[0].issues)}`).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v38: tiền tố/NCC mới + 3 đường Reno 20", () => {
  it.each([
    "Hàng này mới về kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Lô này vừa cập kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, lấy từ nhà máy Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, hàng của xưởng chế tạo Tuấn Anh, đầu vào 35k, bán ra 65k",
    "Nhập kho 10 dây X92, do hãng chế tạo Tuấn Anh giao, đầu vào 35k, bán ra 65k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu nếu có", (cmd) => {
    const r = run(cmd);
    if (cmd.includes("Tuấn Anh")) expectSubjectCmd(r, cmd, "PK-X92", 10); else { expect(r.ok, cmd).toBe(true); expect(r.draft?.sku, cmd).toBe("PK-X92"); }
    if (/Tuấn Anh/.test(cmd)) {
      expect(r.answer + r.warnings.join(" ")).toMatch(/Tuấn Anh/);
      expect(r.answer + r.warnings.join(" ")).toMatch(/chưa lưu|không tự thêm/);
    }
  });
  it("nợ NCC nhà máy chặn; SALES tiền tố chặn; 3 đường Reno 20 cùng SKU, hủy không đổi dataset", () => {
    expect(run("Nhập kho 10 dây X92 đầu vào 35k bán ra 65k, còn thiếu tiền nhà máy Tuấn Anh").ok).toBe(false);
    expect(run("Hàng này mới về kho, nhập thêm 10 dây X92, đầu vào 35k, bán ra 65k", false).ok).toBe(false);
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 20, vốn 400k, giá lẻ cố định cuối cùng mỗi viên 720k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO20", currentQty: 0, importQty: 2, afterQty: 2, cost: 400000, price: 720000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Hàng vào thực tế", "Hàng vào dự kiến", "Vendor unit", "Client unit", "Distributing company"],
       ["Oppo Reno 20", "Pin", "PIN-OPRENO20", 2, 5, 400000, "nhà bán buôn chưa báo giá", "Tuấn Anh"]], products, { 5: "cost", 6: "price", 7: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const plan = planExcelImport(pv, products, { updatePrice: false });
    expect(plan[0]).toMatchObject({ sku: "PIN-OPRENO20", qty: 2, price: 0 });
    expect(Object.keys(plan[0]).join(",")).not.toMatch(/cash|debt|order|fund|quy|no/i);
    const form = validateImportRow({ name: "Oppo Reno 20", kind: "pin", sku: "PIN-OPRENO20", existingId: "preno20", importQty: 2, cost: 400000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO20", currentQty: 0, importQty: 2, afterQty: 2, cost: 400000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

// ---------- G: sắp xếp tab Linh kiện theo file anh gửi ----------
const lk = (id: string, sku: string, name: string, kind: Product["kind"] = "linh_kien", o: Partial<Product> = {}) =>
  P({ id, sku, name, kind, cost: 111000, price: 222000, qty: 3, ...o });
const names = (list: Product[]) => list.map((p) => p.name);
const skus = (list: Product[]) => list.map((p) => p.sku);

describe("checker v38 G: sắp xếp Linh kiện — đời/nhóm/loại", () => {
  it("toàn đời pin theo file + Galaxy/Reno/đa model, xáo trộn -> đúng thứ tự, tải lại giữ", () => {
    const models = ["7 Plus", "8 Plus", "X", "XS", "XS Max", "XR", "11", "11 Pro", "11 Pro Max",
      "12", "12 Pro", "12 Pro Max", "13", "13 Pro", "13 Pro Max", "14", "14 Plus", "14 Pro",
      "14 Pro Max", "15", "15 Plus", "15 Pro", "15 Pro Max", "16", "16 Plus", "16 Pro",
      "16 Pro Max", "17", "17 Pro", "17 Pro Max", "Galaxy S22", "Galaxy S23", "Galaxy S23 Ultra",
      "Galaxy S24", "Galaxy S24 Ultra", "Oppo Reno 11"];
    const items = models.map((m, i) => pin(`m${i}`, `PIN-M${i}`, m));
    const keo = lk("keo", "KEO-DM", "Keo ron đa model");
    const shuffled = [...items].reverse().concat(keo);
    const sorted = sortLinhKienInPlace(shuffled.slice());
    expect(names(sorted)).toEqual([...models, "Keo ron đa model"]);
    const reloaded = sortLinhKienInPlace(JSON.parse(JSON.stringify([...items].reverse().concat(keo))) as Product[]);
    expect(names(reloaded)).toEqual([...models, "Keo ron đa model"]);
  });
  it("nhóm Pin→Màn→Camera→Cổng sạc→Loa/Mic→Vỏ/Lưng→Keo/Vật tư→khác", () => {
    const items = [
      lk("a", "LK-RUNG13", "Rung 13"),
      lk("b", "KEO-13", "Keo dán 13"),
      lk("c", "VO-13", "Vỏ lưng 13"),
      lk("d", "LOA-13", "Loa trong 13"),
      lk("e", "MIC-13", "Mic 13"),
      lk("f", "CS-13", "Cổng sạc 13"),
      lk("g", "CS2-13", "Chân sạc 13"),
      lk("h", "CAM-13", "Camera sau 13"),
      lk("i", "MH-13", "Màn hình 13"),
      pin("j", "PIN-IP13", "13"),
    ];
    expect(names(sortLinhKienInPlace(items.slice()))).toEqual([
      "13", "Màn hình 13", "Camera sau 13", "Chân sạc 13", "Cổng sạc 13",
      "Loa trong 13", "Mic 13", "Vỏ lưng 13", "Keo dán 13", "Rung 13",
    ]);
  });
  it("cùng model Zin→Chính hãng→Pisen→Linh kiện→Incell; hai SKU hai dòng riêng", () => {
    const items = [
      lk("a", "MH-13-INCELL", "Màn hình 13 Incell"),
      lk("b", "MH-13-LK", "Màn hình 13 Linh kiện"),
      lk("c", "MH-13-PISEN", "Màn hình 13 Pisen"),
      lk("d", "MH-13-CH", "Màn hình 13 Chính hãng"),
      lk("e", "MH-13-ZIN2", "Màn hình 13 Zin"),
      lk("f", "MH-13-ZIN1", "Màn hình 13 Zin"),
    ];
    const sorted = sortLinhKienInPlace(items.slice());
    expect(skus(sorted)).toEqual(["MH-13-ZIN1", "MH-13-ZIN2", "MH-13-CH", "MH-13-PISEN", "MH-13-LK", "MH-13-INCELL"]);
    expect(sorted).toHaveLength(6);
  });
  it("viết tắt prm/XSM/IP13P/IP13PM + SKU PIN-IP13PM/PIN-IP11PRM/PIN-IPXSM", () => {
    const items = [
      pin("a", "PIN-IP13PM", "13 prm"),
      pin("b", "PIN-IP13P", "IP13P"),
      pin("c", "PIN-IP11PRM", "11 prm"),
      pin("d", "PIN-IPXSM", "XSM"),
      pin("e", "PIN-IPXS", "XS"),
      pin("f", "PIN-IP12PRM", "12 prm"),
    ];
    expect(skus(sortLinhKienInPlace(items.slice()))).toEqual(
      ["PIN-IPXS", "PIN-IPXSM", "PIN-IP11PRM", "PIN-IP12PRM", "PIN-IP13P", "PIN-IP13PM"]);
    // Tên ngắn thiếu hậu tố nhưng SKU ghi rõ đời: SKU phải quyết định vị trí
    const skuOnly = [
      pin("g", "PIN-IP13PM", "13"),
      pin("h", "PIN-IP13P", "13 Pro"),
      pin("i", "PIN-IPXSM", "XS"),
      pin("j", "PIN-IPXS", "XS"),
    ];
    expect(skus(sortLinhKienInPlace(skuOnly.slice()))).toEqual(
      ["PIN-IPXS", "PIN-IPXSM", "PIN-IP13P", "PIN-IP13PM"]);
  });
  it("token nguyên vẹn không substring nhầm: Pisen/X92/1100mAh/Note 13", () => {
    expect(linhKienGroupRank(lk("a", "MH-13-PISEN", "Màn hình 13 Pisen"))).toBe(2);
    expect(linhKienModelRank(pin("b", "PIN-X92", "X92"))).toBe(900);
    expect(linhKienModelRank(pin("c", "PIN-SDP", "1100mAh"))).toBe(900);
    expect(linhKienModelRank(pin("d", "PIN-XMNOTE13", "Note 13"))).toBe(900);
    const items = [
      pin("e", "PIN-XMNOTE13", "Note 13"),
      pin("f", "PIN-IP13", "13"),
      pin("g", "PIN-IPX", "X"),
      pin("h", "PIN-X92", "X92"),
    ];
    // X92/Note 13 cùng ngoài bảng (900): luật chỉ đòi đứng sau đời iPhone
    // đã biết, thứ tự giữa hai món ngoài bảng theo tên — kỳ vọng cũ của
    // checker (X92 trước Note 13) không có luật, sửa probe ghi rõ.
    const sortedSkus = skus(sortLinhKienInPlace(items.slice()));
    expect(sortedSkus.slice(0, 2)).toEqual(["PIN-IPX", "PIN-IP13"]);
    expect(sortedSkus.slice(2).sort()).toEqual(["PIN-X92", "PIN-XMNOTE13"]);
  });
  it("model mới đúng vị trí không cuối: 18/18 Pro Max/S25/S25 Ultra/Reno 12/12 mini/SE 2022/16e/17 Plus", () => {
    const items = [
      pin("a", "PIN-OPRENO12", "Oppo Reno 12"),
      pin("b", "PIN-SSS25ULTRA", "Galaxy S25 Ultra"),
      pin("c", "PIN-SSS25", "Galaxy S25"),
      pin("d", "PIN-IP18PRM", "18 Pro Max"),
      pin("e", "PIN-IP18", "18"),
      pin("f", "PIN-IP17PRM", "17 Pro Max"),
      pin("g", "PIN-IP17P", "17 Pro"),
      pin("h", "PIN-IP17PLUS", "17 Plus"),
      pin("i", "PIN-IP17", "17"),
      pin("j", "PIN-IP16E", "16e"),
      pin("k", "PIN-IP16", "16"),
      pin("l", "PIN-IP16PLUS", "16 Plus"),
      pin("m", "PIN-IP12MINI", "12 mini"),
      pin("n", "PIN-IP12", "12"),
      pin("o", "PIN-IP12P", "12 Pro"),
      pin("p", "PIN-IPSE2022", "SE 2022"),
      pin("q", "PIN-IP13", "13"),
      pin("r", "PIN-OPRENO11", "Oppo Reno 11"),
      pin("s", "PIN-SSS24ULTRA", "Galaxy S24 Ultra"),
    ];
    expect(names(sortLinhKienInPlace(items.slice()))).toEqual([
      "12", "12 mini", "12 Pro", "13", "SE 2022", "16", "16e", "16 Plus",
      "17", "17 Plus", "17 Pro", "17 Pro Max", "18", "18 Pro Max",
      "Galaxy S24 Ultra", "Galaxy S25", "Galaxy S25 Ultra",
      "Oppo Reno 11", "Oppo Reno 12",
    ]);
  });
  it("nhóm tên thật kề: đuôi sạc/keo dán pin/keo dán màn hình đúng nhóm", () => {
    const items = [
      lk("a", "KEO-PIN", "Keo dán pin đa model"),
      lk("b", "KEO-MH", "Keo dán màn hình đa model"),
      lk("c", "CS-13", "Đuôi sạc 13"),
      lk("d", "CAM-13", "Camera sau 13"),
      lk("e", "LOA-13", "Loa trong 13"),
      lk("f", "VO-13", "Vỏ lưng 13"),
    ];
    expect(names(sortLinhKienInPlace(items.slice()))).toEqual([
      "Camera sau 13", "Đuôi sạc 13", "Loa trong 13", "Vỏ lưng 13",
      "Keo dán màn hình đa model", "Keo dán pin đa model",
    ]);
  });
  it("thêm/sửa/Excel render lại đúng; không đổi tên/SKU/tồn/giá/vốn; phụ kiện giữ vị trí", () => {
    const base: Product[] = [
      P({ id: "op", sku: "OP-13", name: "Ốp 13", kind: "phu_kien" }),
      pin("p13", "PIN-IP13", "13"),
      pin("p11", "PIN-IP11", "11"),
    ];
    const snapshot = JSON.stringify(base);
    const added = sortLinhKienInPlace([...base, pin("p12", "PIN-IP12", "12")]);
    expect(skus(added)).toEqual(["OP-13", "PIN-IP11", "PIN-IP12", "PIN-IP13"]);
    const edited = sortLinhKienInPlace(base.map((p) => p.id === "p11" ? { ...p, name: "14", sku: "PIN-IP14" } : p));
    expect(skus(edited)).toEqual(["OP-13", "PIN-IP13", "PIN-IP14"]);
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["12", "Pin", "PIN-IP12", 2, 210000, 450000]], base);
    const plan = planExcelImport(pv, base, { updatePrice: true });
    const afterExcel = sortLinhKienInPlace([...base,
      pin("p12", plan[0].sku, "12", plan[0].cost, plan[0].price, plan[0].qty)]);
    expect(skus(afterExcel)).toEqual(["OP-13", "PIN-IP11", "PIN-IP12", "PIN-IP13"]);
    expect(JSON.stringify(base)).toBe(snapshot);
    for (const p of added) {
      const orig = [...base, pin("p12", "PIN-IP12", "12")].find((x) => x.id === p.id)!;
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

describe("checker v38 F: nhãn tháng làm việc/Tiền vào két, số không đổi", () => {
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
    const r = parseRobotCommand("doanh thu cả năm",
      { dataset: ds, isAdmin: true, period: { year: 2026, month: "all" } }) as any;
    expect(r.answer).toContain("toàn năm");
    expect(r.answer).not.toContain("cả năm");
    expect(r.answer).toContain("tháng làm việc");
    expect(r.answer).toContain("tiền vào két");
  });
});
