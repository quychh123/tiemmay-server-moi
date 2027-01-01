// CHECKER ĐỘC LẬP VÒNG 43 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Placeholder chủ thể kho/chi nhánh/showroom/siêu thị/trung tâm/điểm bán/
// quầy/nhà phân phối/tổng kho/văn phòng + biến thể báo giá + rác kèm;
// nhãn giá lặp tính chất thứ tự mới (không kề, đuôi, đơn giá/giá/bán lặp)
// + nhãn đúng hoán vị mới/đuôi khách lẻ; Excel NCC kho/branch/showroom/
// supermarket/depot/center + cột giá warehouse/branch/depot/showroom/
// supermarket; catalog series kề A65/Reno 25/V80/Note 26/X19/Honor 906/
// Note 79/Spark 69 + subset/hỏi/bán/phiếu/SALES/3 đường; tiền tố NCC
// kho/chi nhánh/showroom/trung tâm/siêu thị; sort SE2027/S25/Reno 12-13/
// token; nhãn F Robot tháng làm việc/tiền vào két/lời ròng.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import { sortLinhKienInPlace, linhKienModelRank, linhKienGroupRank } from "../lib/linh-kien-sort";
import type { Product, StoreDataset } from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pin = (id: string, sku: string, name: string, cost = 150000, price = 0, qty = 0) =>
  P({ id, sku, name, kind: "pin", cost, price, qty });
const products: Product[] = [
  pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("pa65", "PIN-SSA65", "A65", 470000, 790000, 1),
  pin("preno25", "PIN-OPRENO25", "Reno 25", 450000, 0, 0),
  pin("pv80", "PIN-VVV80", "V80", 430000, 720000, 2),
  pin("pnote26", "PIN-XMNOTE26", "Note 26", 390000, 660000, 3),
  pin("px19", "PIN-XMX19", "X19", 410000, 0, 0),
  pin("ph906", "PIN-HN906", "906", 400000, 680000, 1),
  pin("pnote79", "PIN-IFNOTE79", "Note 79", 370000, 620000, 2),
  pin("pspark69", "PIN-TCSPARK69", "Spark 69", 350000, 0, 0),
  P({ id: "mhreno25", sku: "MH-OPRENO25", name: "Reno 25", kind: "linh_kien", cost: 1700000, price: 2300000, qty: 1 }),
  P({ id: "opv80", sku: "OP-VVV80", name: "V80", kind: "phu_kien", cost: 37000, price: 96000, qty: 6 }),
  P({ id: "cla65", sku: "CL-SSA65", name: "A65", kind: "cuong_luc", cost: 22000, price: 86000, qty: 9 }),
  P({ id: "dayx97", sku: "PK-X97", name: "Dây X97", kind: "phu_kien", cost: 37000, price: 69000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v43: catalog series kề tiếp khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A65, vốn 470k", "PIN-SSA65"],
    ["Nhập kho 2 pin Oppo Reno 25, vốn 450k", "PIN-OPRENO25"],
    ["Nhập kho 2 pin Vivo V80, vốn 430k", "PIN-VVV80"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 26, vốn 390k", "PIN-XMNOTE26"],
    ["Nhập kho 2 pin Xiaomi POCO X19, vốn 410k", "PIN-XMX19"],
    ["Nhập kho 2 pin Honor 906, vốn 400k", "PIN-HN906"],
    ["Nhập kho 2 pin Infinix Note 79, vốn 370k", "PIN-IFNOTE79"],
    ["Nhập kho 2 pin Tecno Spark 69, vốn 350k", "PIN-TCSPARK69"],
    ["Nhập kho 2 màn hình Oppo Reno 25, vốn 1,7 triệu, bán 2,3 triệu", "MH-OPRENO25"],
    ["Nhập kho 5 ốp lưng Vivo V80, vốn 37k, bán 96k", "OP-VVV80"],
    ["Nhập kho 10 cường lực Samsung A65, vốn 22k, bán 86k", "CL-SSA65"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 470k", "PIN-SSA65"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 450k", "PIN-OPRENO25"],
      ["Nhập kho 2 pin Vivo V8, vốn 430k", "PIN-VVV80"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 390k", "PIN-XMNOTE26"],
      ["Nhập kho 2 pin Honor 90, vốn 400k", "PIN-HN906"],
      ["Nhập kho 2 pin Infinix Note 7, vốn 370k", "PIN-IFNOTE79"],
      ["Nhập kho 2 pin Tecno Spark 6, vốn 350k", "PIN-TCSPARK69"],
      ["Nhập kho 2 pin Oppo V80, vốn 430k", "PIN-VVV80"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 2 bao nhiêu").ok).toBe(false);
    expect(run("Giá màn hình Oppo Reno 25 bao nhiêu").answer).toContain("MH-OPRENO25");
    expect(run("Bán 1 ốp lưng Vivo V80").answer).toContain("OP-VVV80");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 25 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO25");
    const salesAsk = run("Giá pin Samsung Galaxy A65 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA65");
    expect(salesAsk.answer).not.toContain("470.000");
    expect(run("Nhập kho 2 pin Oppo Reno 25, vốn 450k", false).ok).toBe(false);
  });
});

describe("checker v43: nhãn giá hoán vị mới + lặp thứ tự mới", () => {
  it.each([
    "Nhập kho 12 pin XS, giá cuối cùng cố định bán lẻ niêm yết chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt sau cùng cố định niêm yết lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cố định cuối cùng lẻ chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá lẻ niêm yết chốt cuối cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ niêm yết chốt cuối cho người mua lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, tổng vốn cả lô này 1,8 triệu, giá cuối cùng cố định bán lẻ niêm yết chốt mỗi viên 300k",
    "Nhập kho 10 dây X97, vốn từng sợi 37k, giá cuối cùng cố định bán lẻ niêm yết chốt từng sợi 69k",
  ])("nhãn đúng: %s", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X97" : "PIN-IPXS");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 37000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 69000 : 300000);
    expect(JSON.stringify(products)).toBe(before);
  });
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết lẻ chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ niêm yết bán lẻ chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá niêm yết lẻ chốt lẻ cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết chốt cuối lẻ mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá niêm yết chốt cuối bán lẻ lẻ mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ bán lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá lẻ lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán bán lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá giá lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá đơn giá lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá cuối cuối cùng niêm yết lẻ chốt mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá sau cùng cuối niêm yết lẻ chốt mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn vốn 150k, giá lẻ niêm yết chốt cuối mỗi viên 300k",
  ])("lặp tính chất thứ tự mới chặn rõ: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
  it("SALES nhãn đúng vẫn chặn nhập; ý hai chặn", () => {
    expect(run("Nhập kho 12 pin XS, giá cuối cùng cố định bán lẻ niêm yết chốt mỗi viên 300k, vốn 150k", false).ok).toBe(false);
    expect(run("Nhập kho 12 pin XS, vốn từng viên 150k, giá cuối cùng cố định bán lẻ niêm yết chốt mỗi viên 300k rồi thu nợ khách Lan 500k").ok).toBe(false);
  });
});

describe("checker v43: Excel placeholder chủ thể mới + rác kèm", () => {
  it.each([
    "kho hàng phân phối chưa báo giá",
    "chi nhánh bán buôn chờ báo giá",
    "showroom bán lẻ chưa báo giá",
    "siêu thị điện máy chờ báo giá",
    "trung tâm phân phối chưa báo giá",
    "điểm bán lẻ chờ báo giá",
    "quầy bán buôn chưa báo giá",
    "nhà phân phối chưa báo giá",
    "tổng kho chưa báo giá",
    "văn phòng đại diện chưa báo giá",
    "cơ sở sản xuất sẽ gửi báo giá sau",
    "hộ kinh doanh báo giá vào ngày mai",
    "xưởng chế tạo chưa gửi giá",
    "kho phân phối đang chờ báo giá",
    "chi nhánh nhập khẩu sắp báo giá",
    "trung tâm bán sỉ đang báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giá hiện tại + placeholder chủ thể mới giữ giá cũ, không cảnh báo thiếu", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["A65", "Pin", "PIN-SSA65", 2, 470000, "kho hàng phân phối chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(790000);
  });
  it.each([
    "kho hàng phân phối chưa báo giá 123",
    "chi nhánh bán buôn chờ báo giá đẹp",
    "showroom bán lẻ chưa báo giá abc",
    "trung tâm phân phối chưa báo giá xyz",
    "cơ sở sản xuất chưa báo giá liên hệ 0901234567",
    "hộ kinh doanh chờ báo giá 450k",
  ])("rác kèm %s đỏ, plan rỗng", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
  });
});

describe("checker v43: Excel NCC/cột giá họ lân cận", () => {
  it.each([
    "Warehouse outlet", "Branch store", "Showroom shop", "Supermarket outlet",
    "Depot shop", "Center outlet", "Kho phân phối", "Trung tâm phân phối",
    "Chi nhánh phân phối", "Tổng kho",
  ])("cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "kho hàng phân phối chưa báo giá", "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Warehouse price", "Showroom price"],
    ["Warehouse per unit", "Showroom per unit"],
    ["Branch price", "Supermarket price"],
    ["Depot per unit", "Supermarket per unit"],
    ["Warehouse unit price", "Showroom unit price"],
  ])("cột giá %s/%s đúng vốn 210k/giá 450k, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it("chặn duy nhất giữ nguyên + 3 đường Reno 25 cùng SKU", () => {
    const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -1, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, row.join("/")).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 25, vốn 450k, giá cuối cùng cố định bán lẻ niêm yết chốt mỗi viên 770k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO25", currentQty: 0, importQty: 2, afterQty: 2, cost: 450000, price: 770000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Kho phân phối"],
       ["Oppo Reno 25", "Pin", "PIN-OPRENO25", 2, 450000, "kho hàng phân phối chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 25", kind: "pin", sku: "PIN-OPRENO25", existingId: "preno25", importQty: 2, cost: 450000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO25", currentQty: 0, importQty: 2, afterQty: 2, cost: 450000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v43: tiền tố NCC chủ thể mới", () => {
  it.each([
    "Nhập kho 10 dây X97, lấy từ kho phân phối Tuấn Anh, đầu vào 37k, bán ra 69k",
    "Nhập kho 10 dây X97, hàng của chi nhánh bán buôn Tuấn Anh, đầu vào 37k, bán ra 69k",
    "Nhập kho 10 dây X97, do showroom bán lẻ Tuấn Anh giao, đầu vào 37k, bán ra 69k",
    "Nhập kho 10 dây X97, lấy từ trung tâm phân phối Tuấn Anh, đầu vào 37k, bán ra 69k",
    "Nhập kho 10 dây X97, lấy từ siêu thị điện máy Tuấn Anh, đầu vào 37k, bán ra 69k",
    "Nhập kho 10 dây X97, hàng của tổng kho Tuấn Anh, đầu vào 37k, bán ra 69k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X97", 10);
  });
  it("nợ NCC kho phân phối + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X97 đầu vào 37k bán ra 69k, còn thiếu tiền kho phân phối Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X97, lấy từ kho phân phối Tuấn Anh, đầu vào 37k, bán ra 69k", false).ok).toBe(false);
  });
});

const lk = (id: string, sku: string, name: string, kind: Product["kind"] = "linh_kien", o: Partial<Product> = {}) =>
  P({ id, sku, name, kind, cost: 111000, price: 222000, qty: 3, ...o });
const skus = (list: Product[]) => list.map((p) => p.sku);

describe("checker v43 G: sort model mới/token/nhóm", () => {
  it("SE2027 sau 18 Pro Max trước 19; S25/S25 Ultra sau S24 Ultra; Reno 12/13 sau Reno 11", () => {
    const items = [
      pin("a", "PIN-OPRENO13", "Oppo Reno 13"),
      pin("b", "PIN-OPRENO12", "Oppo Reno 12"),
      pin("c", "PIN-OPRENO11", "Oppo Reno 11"),
      pin("d", "PIN-SSS25ULTRA", "Galaxy S25 Ultra"),
      pin("e", "PIN-SSS25", "Galaxy S25"),
      pin("f", "PIN-SSS24ULTRA", "Galaxy S24 Ultra"),
      pin("g", "PIN-IP19", "19"),
      pin("h", "PIN-IPSE2027", "SE 2027"),
      pin("i", "PIN-IP18PRM", "18 Pro Max"),
      pin("j", "PIN-IP17PRM", "17 Pro Max"),
    ];
    expect(skus(sortLinhKienInPlace(items.slice()))).toEqual([
      "PIN-IP17PRM", "PIN-IP18PRM", "PIN-IPSE2027", "PIN-IP19",
      "PIN-SSS24ULTRA", "PIN-SSS25", "PIN-SSS25ULTRA",
      "PIN-OPRENO11", "PIN-OPRENO12", "PIN-OPRENO13",
    ]);
  });
  it("token nguyên vẹn: SE20245/Note 16 Pro/16C/X97 không phải đời iPhone; Pisen nhóm theo danh từ", () => {
    expect(linhKienModelRank(pin("a", "PIN-IPSE20245", "SE20245"))).toBe(900);
    expect(linhKienModelRank(pin("b", "PIN-XMNOTE16PRO", "Note 16 Pro"))).toBe(900);
    expect(linhKienModelRank(pin("c", "PIN-XM16C", "16C"))).toBe(900);
    expect(linhKienModelRank(pin("d", "PIN-X97", "X97"))).toBe(900);
    expect(linhKienGroupRank(lk("e", "CAM-17-PISEN", "Camera 17 Pisen"))).toBe(3);
    expect(linhKienGroupRank(pin("f", "PIN-IP17-PISEN", "17 Pisen"))).toBe(1);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v43 F: nhãn Robot tháng làm việc/tiền vào két", () => {
  it.each(["doanh thu tháng này", "lời tháng này", "tiền vào két tháng này", "lời ròng sau chi tháng này"])(
    "%s -> nhãn mới, không Ngày gốc", (q) => {
      const r = run(q);
      expect(r.answer, q).not.toContain("Ngày gốc");
      expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
    });
  it("SALES hỏi lời không lộ vốn/lời", () => {
    const r = run("lời tháng này", false);
    expect(r.answer).not.toMatch(/vốn|giá gốc/i);
  });
});
