// CHECKER ĐỘC LẬP VÒNG 44 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Placeholder/NCC/cột giá chủ thể MỚI EN/VN (terminal/hub/gallery/plaza/
// mart/kiosk/boutique/franchise + cửa hiệu/gian hàng/sạp/ki ốt/chợ đầu
// mối/trạm phân phối/hệ thống/chuỗi) + cột giá mơ hồ location/site/venue;
// tiền tố NCC chủ thể mới; lặp nhãn giá bán/lẻ/niêm yết/chốt/cố định
// ba lần/không kề; SE token lạ SE2024A/SE02024/SE-2024; Robot lời/thu/
// tiền vào két tháng/năm; catalog series kề A67/Reno 27/V82/Note 27/X20/
// Honor 907/Note 80/Spark 70 + subset/hỏi/bán/phiếu/SALES/3 đường; sort
// SE2028/Reno 14/S26; nhãn F source.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import { sortLinhKienInPlace, linhKienModelRank } from "../lib/linh-kien-sort";
import type { Product, StoreDataset } from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pin = (id: string, sku: string, name: string, cost = 150000, price = 0, qty = 0) =>
  P({ id, sku, name, kind: "pin", cost, price, qty });
const products: Product[] = [
  pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("pa67", "PIN-SSA67", "A67", 490000, 820000, 1),
  pin("preno27", "PIN-OPRENO27", "Reno 27", 470000, 0, 0),
  pin("pv82", "PIN-VVV82", "V82", 450000, 750000, 2),
  pin("pnote27", "PIN-XMNOTE27", "Note 27", 410000, 690000, 3),
  pin("px20", "PIN-XMX20", "X20", 430000, 0, 0),
  pin("ph907", "PIN-HN907", "907", 420000, 710000, 1),
  pin("pnote80", "PIN-IFNOTE80", "Note 80", 390000, 650000, 2),
  pin("pspark70", "PIN-TCSPARK70", "Spark 70", 370000, 0, 0),
  P({ id: "mhreno27", sku: "MH-OPRENO27", name: "Reno 27", kind: "linh_kien", cost: 1800000, price: 2400000, qty: 1 }),
  P({ id: "opv82", sku: "OP-VVV82", name: "V82", kind: "phu_kien", cost: 39000, price: 99000, qty: 6 }),
  P({ id: "cla67", sku: "CL-SSA67", name: "A67", kind: "cuong_luc", cost: 23000, price: 89000, qty: 9 }),
  P({ id: "dayx98", sku: "PK-X98", name: "Dây X98", kind: "phu_kien", cost: 38000, price: 72000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v44: catalog series kề tiếp khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A67, vốn 490k", "PIN-SSA67"],
    ["Nhập kho 2 pin Oppo Reno 27, vốn 470k", "PIN-OPRENO27"],
    ["Nhập kho 2 pin Vivo V82, vốn 450k", "PIN-VVV82"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 27, vốn 410k", "PIN-XMNOTE27"],
    ["Nhập kho 2 pin Xiaomi POCO X20, vốn 430k", "PIN-XMX20"],
    ["Nhập kho 2 pin Honor 907, vốn 420k", "PIN-HN907"],
    ["Nhập kho 2 pin Infinix Note 80, vốn 390k", "PIN-IFNOTE80"],
    ["Nhập kho 2 pin Tecno Spark 70, vốn 370k", "PIN-TCSPARK70"],
    ["Nhập kho 2 màn hình Oppo Reno 27, vốn 1,8 triệu, bán 2,4 triệu", "MH-OPRENO27"],
    ["Nhập kho 5 ốp lưng Vivo V82, vốn 39k, bán 99k", "OP-VVV82"],
    ["Nhập kho 10 cường lực Samsung A67, vốn 23k, bán 89k", "CL-SSA67"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 490k", "PIN-SSA67"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 470k", "PIN-OPRENO27"],
      ["Nhập kho 2 pin Vivo V8, vốn 450k", "PIN-VVV82"],
      ["Nhập kho 2 pin Xiaomi Redmi Note 2, vốn 410k", "PIN-XMNOTE27"],
      ["Nhập kho 2 pin Honor 90, vốn 420k", "PIN-HN907"],
      ["Nhập kho 2 pin Infinix Note 8, vốn 390k", "PIN-IFNOTE80"],
      ["Nhập kho 2 pin Tecno Spark 7, vốn 370k", "PIN-TCSPARK70"],
      ["Nhập kho 2 pin Oppo V82, vốn 450k", "PIN-VVV82"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá pin Oppo Reno 2 bao nhiêu").ok).toBe(false);
    expect(run("Giá màn hình Oppo Reno 27 bao nhiêu").answer).toContain("MH-OPRENO27");
    expect(run("Bán 1 ốp lưng Vivo V82").answer).toContain("OP-VVV82");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 27 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO27");
    const salesAsk = run("Giá pin Samsung Galaxy A67 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA67");
    expect(salesAsk.answer).not.toContain("490.000");
    expect(run("Nhập kho 2 pin Oppo Reno 27, vốn 470k", false).ok).toBe(false);
  });
});

describe("checker v44: nhãn giá đúng hoán vị + lặp ba lần/không kề", () => {
  it.each([
    "Nhập kho 12 pin XS, giá bán lẻ cuối cùng cố định niêm yết chốt mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá chốt cố định sau cùng bán lẻ niêm yết mỗi viên 300k, vốn 150k",
    "Nhập kho 10 dây X98, vốn từng sợi 38k, giá bán lẻ cuối cùng cố định niêm yết chốt từng sợi 72k",
  ])("nhãn đúng: %s", (cmd) => {
    const before = JSON.stringify(products);
    const r = run(cmd);
    const isDay = cmd.includes("dây");
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(isDay ? "PK-X98" : "PIN-IPXS");
    expect(r.draft?.preview?.cost ?? r.draft?.cost).toBe(isDay ? 38000 : 150000);
    expect(r.draft?.preview?.price).toBe(isDay ? 72000 : 300000);
    expect(JSON.stringify(products)).toBe(before);
  });
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, giá bán bán bán lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ bán bán niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá bán bán lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ lẻ lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá niêm yết niêm yết lẻ chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá chốt chốt lẻ niêm yết cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá cố định cố định lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán niêm yết bán lẻ chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ bán niêm yết bán chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn vốn vốn 150k, giá lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá giá giá lẻ niêm yết chốt cuối mỗi viên 300k",
  ])("lặp tính chất chặn rõ, không tạo nháp: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
  it("SALES nhãn đúng vẫn chặn nhập; ý hai chặn", () => {
    expect(run("Nhập kho 12 pin XS, giá bán lẻ cuối cùng cố định niêm yết chốt mỗi viên 300k, vốn 150k", false).ok).toBe(false);
    expect(run("Nhập kho 12 pin XS, vốn từng viên 150k, giá bán lẻ cuối cùng cố định niêm yết chốt mỗi viên 300k rồi thu nợ khách Lan 500k").ok).toBe(false);
  });
});

describe("checker v44: Excel placeholder chủ thể mới EN/VN + rác kèm", () => {
  it.each([
    "cửa hiệu bán lẻ chưa báo giá",
    "hiệu buôn phân phối chờ báo giá",
    "sạp bán buôn chưa báo giá",
    "gian hàng bán lẻ chờ báo giá",
    "ki ốt điện máy chưa báo giá",
    "chợ đầu mối chờ báo giá",
    "trạm phân phối chưa báo giá",
    "hệ thống bán lẻ chờ báo giá",
    "chuỗi cửa hàng chưa báo giá",
    "terminal pending quotation",
    "hub awaiting price quote",
    "gallery price pending",
    "kiosk awaiting quotation",
    "plaza pending price",
    "mart awaiting price",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ + placeholder chủ thể mới giữ giá cũ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["A67", "Pin", "PIN-SSA67", 2, 490000, "gian hàng bán lẻ chờ báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(820000);
  });
  it.each([
    "cửa hiệu bán lẻ chưa báo giá 123",
    "gian hàng bán lẻ chờ báo giá đẹp",
    "terminal pending quotation abc",
    "kiosk awaiting quotation 450k",
    "chợ đầu mối chờ báo giá liên hệ 0901234567",
  ])("rác kèm %s đỏ, plan rỗng", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("error");
    expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
  });
});

describe("checker v44: Excel NCC/cột giá chủ thể mới + mơ hồ", () => {
  it.each([
    "Terminal outlet", "Hub store", "Gallery shop", "Plaza outlet",
    "Mart shop", "Kiosk outlet", "Boutique store", "Franchise shop",
    "Cửa hiệu", "Gian hàng", "Sạp hàng", "Ki ốt", "Chợ đầu mối",
    "Trạm phân phối", "Hệ thống bán lẻ", "Chuỗi cửa hàng",
  ])("cột NCC %s mapping đối chiếu chưa lưu, thiếu giá vàng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, "gian hàng bán lẻ chờ báo giá", "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Terminal price", "Gallery price"],
    ["Hub per unit", "Plaza per unit"],
    ["Terminal per unit", "Mart per unit"],
    ["Hub price", "Kiosk price"],
    ["Giá trạm phân phối", "Giá gian hàng"],
    ["Giá chợ đầu mối", "Giá cửa hiệu"],
  ])("cột giá %s/%s đúng vốn 210k/giá 450k, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Location price", "Site price", "Venue price", "Giá địa điểm"])(
    "cột giá mơ hồ %s mapping đối chiếu không dùng, không lặng chọn phía/bỏ lặng", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" "), col).toMatch(/mơ hồ|đối chiếu|không dùng/);
      const plan = planExcelImport(pv, products, { updatePrice: true })[0];
      expect(plan?.price, col).not.toBe(450000);
    });
  it("chặn duy nhất giữ nguyên + 3 đường Reno 27 cùng SKU", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 27, vốn 470k, giá bán lẻ cuối cùng cố định niêm yết chốt mỗi viên 800k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO27", currentQty: 0, importQty: 2, afterQty: 2, cost: 470000, price: 800000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Gian hàng"],
       ["Oppo Reno 27", "Pin", "PIN-OPRENO27", 2, 470000, "gian hàng bán lẻ chờ báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 27", kind: "pin", sku: "PIN-OPRENO27", existingId: "preno27", importQty: 2, cost: 470000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO27", currentQty: 0, importQty: 2, afterQty: 2, cost: 470000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v44: tiền tố NCC chủ thể mới", () => {
  it.each([
    "Nhập kho 10 dây X98, lấy từ cửa hiệu bán lẻ Tuấn Anh, đầu vào 38k, bán ra 72k",
    "Nhập kho 10 dây X98, hàng của gian hàng bán lẻ Tuấn Anh, đầu vào 38k, bán ra 72k",
    "Nhập kho 10 dây X98, do sạp bán buôn Tuấn Anh giao, đầu vào 38k, bán ra 72k",
    "Nhập kho 10 dây X98, lấy từ ki ốt điện máy Tuấn Anh, đầu vào 38k, bán ra 72k",
    "Nhập kho 10 dây X98, lấy từ chợ đầu mối Tuấn Anh, đầu vào 38k, bán ra 72k",
    "Nhập kho 10 dây X98, hàng của trạm phân phối Tuấn Anh, đầu vào 38k, bán ra 72k",
    "Nhập kho 10 dây X98, lấy từ hệ thống bán lẻ Tuấn Anh, đầu vào 38k, bán ra 72k",
    "Nhập kho 10 dây X98, hàng của chuỗi cửa hàng Tuấn Anh, đầu vào 38k, bán ra 72k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X98", 10);
  });
  it("nợ NCC gian hàng + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X98 đầu vào 38k bán ra 72k, còn thiếu tiền gian hàng Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X98, lấy từ gian hàng bán lẻ Tuấn Anh, đầu vào 38k, bán ra 72k", false).ok).toBe(false);
  });
});

describe("checker v44 G: sort SE lạ/model mới/token", () => {
  it("SE2028 sau 19 Pro Max trước 20; S26 sau S25 Ultra; Reno 14 sau Reno 13", () => {
    const items = [
      pin("a", "PIN-OPRENO14", "Oppo Reno 14"),
      pin("b", "PIN-OPRENO13", "Oppo Reno 13"),
      pin("c", "PIN-SSS26", "Galaxy S26"),
      pin("d", "PIN-SSS25ULTRA", "Galaxy S25 Ultra"),
      pin("e", "PIN-IP20", "20"),
      pin("f", "PIN-IPSE2028", "SE 2028"),
      pin("g", "PIN-IP19PRM", "19 Pro Max"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP19PRM", "PIN-IPSE2028", "PIN-IP20",
      "PIN-SSS25ULTRA", "PIN-SSS26",
      "PIN-OPRENO13", "PIN-OPRENO14",
    ]);
  });
  it("token SE lạ nguyên vẹn: SE2024A/SE 2024A/SE02024 hạng 900; SE-2024 không thành SE trần", () => {
    expect(linhKienModelRank(pin("a", "PIN-IPSE2024A", "SE2024A"))).toBe(900);
    expect(linhKienModelRank(pin("b", "PIN-IPSE2024A", "SE 2024A"))).toBe(900);
    expect(linhKienModelRank(pin("c", "PIN-IPSE02024", "SE02024"))).toBe(900);
    const hyphen = linhKienModelRank(pin("d", "PIN-IPSE-2024", "SE-2024"));
    expect(hyphen).not.toBe(0.2);
    expect([900, linhKienModelRank(pin("e", "PIN-IPSE2024", "SE 2024"))]).toContain(hyphen);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v44 F: Robot lời/thu/tiền vào két tháng/năm", () => {
  it.each([
    "thu tháng này", "tiền thu tháng này", "đã thu tháng này",
    "thu vào két tháng này", "lãi tháng này", "lời tháng 11",
    "tiền vào két tháng 11", "lời năm nay", "thu năm nay",
    "lời ròng tháng này", "doanh thu tháng làm việc này",
  ])("%s -> nhãn mới, không Ngày gốc", (q) => {
    const r = run(q);
    expect(r.answer, q).not.toContain("Ngày gốc");
    expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
  });
  it("SALES hỏi lời/thu không lộ vốn/lời; ý hai chặn", () => {
    for (const q of ["lời tháng này", "thu tháng này", "tiền vào két tháng này"]) {
      const r = run(q, false);
      expect(r.answer, q).not.toMatch(/vốn|giá gốc/i);
    }
    expect(run("doanh thu tháng này rồi bán 1 ốp lưng Vivo V82").ok).toBe(false);
  });
  it("nhãn F source UI: tháng làm việc/Tiền vào két/Đối soát toàn năm, không Ngày gốc", () => {
    const dash = readFileSync("components/dashboard-android.tsx", "utf8") + readFileSync("components/dashboard-web.tsx", "utf8");
    const cash = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    expect(dash + cash).toMatch(/tháng làm việc|Tháng làm việc/);
    expect(cash).toContain("Tiền vào két");
    expect(dash + cash).not.toContain("Ngày gốc");
  });
});
