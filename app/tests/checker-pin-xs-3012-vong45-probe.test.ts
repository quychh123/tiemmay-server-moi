// CHECKER ĐỘC LẬP VÒNG 45 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Chủ thể lân cận ngoài danh sách builder 45 (nhà kho/kho tổng/quầy
// hàng/hội chợ/chợ phiên/sàn giao dịch/trung tâm mua sắm/khu thương
// mại + EN merchant/hypermarket/storefront/convenience store/corner
// shop/flagship store/pop-up shop/distribution centre/department
// store) cả placeholder Excel + cột NCC/giá + tiền tố câu lệnh; lặp
// nhãn giá chốt/niêm yết/cố định/giá không kề; Robot thu/lời kỳ hôm
// nay/năm/tháng cụ thể; catalog series lân cận; sort SE năm biên.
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
  pin("pa68", "PIN-SSA68", "A68", 500000, 840000, 1),
  pin("preno28", "PIN-OPRENO28", "Reno 28", 480000, 0, 0),
  pin("pv83", "PIN-VVV83", "V83", 460000, 770000, 2),
  pin("pnote28", "PIN-XMNOTE28", "Note 28", 420000, 710000, 3),
  pin("px21", "PIN-XMX21", "X21", 440000, 0, 0),
  pin("ph908", "PIN-HN908", "908", 430000, 730000, 1),
  P({ id: "mhreno28", sku: "MH-OPRENO28", name: "Reno 28", kind: "linh_kien", cost: 1900000, price: 2500000, qty: 1 }),
  P({ id: "opv83", sku: "OP-VVV83", name: "V83", kind: "phu_kien", cost: 40000, price: 105000, qty: 6 }),
  P({ id: "dayx99", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v45: catalog series lân cận khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A68, vốn 500k", "PIN-SSA68"],
    ["Nhập kho 2 pin Oppo Reno 28, vốn 480k", "PIN-OPRENO28"],
    ["Nhập kho 2 pin Vivo V83, vốn 460k", "PIN-VVV83"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 28, vốn 420k", "PIN-XMNOTE28"],
    ["Nhập kho 2 pin Xiaomi POCO X21, vốn 440k", "PIN-XMX21"],
    ["Nhập kho 2 pin Honor 908, vốn 430k", "PIN-HN908"],
    ["Nhập kho 2 màn hình Oppo Reno 28, vốn 1,9 triệu, bán 2,5 triệu", "MH-OPRENO28"],
    ["Nhập kho 5 ốp lưng Vivo V83, vốn 40k, bán 105k", "OP-VVV83"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A6, vốn 500k", "PIN-SSA68"],
      ["Nhập kho 2 pin Oppo Reno 2, vốn 480k", "PIN-OPRENO28"],
      ["Nhập kho 2 pin Vivo V8, vốn 460k", "PIN-VVV83"],
      ["Nhập kho 2 pin Honor 90, vốn 430k", "PIN-HN908"],
      ["Nhập kho 2 pin Oppo V83, vốn 460k", "PIN-VVV83"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá màn hình Oppo Reno 28 bao nhiêu").answer).toContain("MH-OPRENO28");
    expect(run("Bán 1 ốp lưng Vivo V83").answer).toContain("OP-VVV83");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 28 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO28");
    const salesAsk = run("Giá pin Samsung Galaxy A68 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA68");
    expect(salesAsk.answer).not.toContain("500.000");
    expect(run("Nhập kho 2 pin Oppo Reno 28, vốn 480k", false).ok).toBe(false);
  });
});

describe("checker v45: lặp nhãn giá không kề họ chốt/niêm yết/cố định/giá", () => {
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ chốt niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá niêm yết lẻ niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá cố định lẻ cố định chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ giá niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá cuối lẻ cuối cùng niêm yết chốt mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ niêm yết bán chốt cuối mỗi viên 300k",
  ])("lặp tính chất không kề chặn rõ, không tạo nháp: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
  it.each([
    "Nhập kho 12 pin XS, giá bán lẻ niêm yết chốt cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết bán lẻ chốt cuối mỗi viên 300k, vốn 150k",
  ])("nhãn đúng giữ nguyên: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.preview?.price).toBe(300000);
  });
});

describe("checker v45: Excel placeholder chủ thể lân cận", () => {
  it.each([
    "nhà kho chờ báo giá",
    "kho tổng chưa báo giá",
    "quầy hàng chờ báo giá",
    "hội chợ chưa báo giá",
    "chợ phiên chờ báo giá",
    "sàn giao dịch chưa báo giá",
    "trung tâm mua sắm chờ báo giá",
    "khu thương mại chưa báo giá",
    "merchant pending price",
    "hypermarket awaiting quotation",
    "storefront price pending",
    "convenience store awaiting price",
    "corner shop pending quotation",
    "flagship store awaiting price",
    "pop-up shop pending price",
    "distribution centre awaiting quotation",
    "department store pending price",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ + placeholder chủ thể lân cận giữ giá cũ; rác kèm đỏ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["A68", "Pin", "PIN-SSA68", 2, 500000, "nhà kho chờ báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(840000);
    for (const missing of ["nhà kho chờ báo giá 123", "merchant pending price abc", "hội chợ chưa báo giá đẹp"]) {
      const bad = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v45: Excel cột NCC/giá chủ thể lân cận + mơ hồ", () => {
  it.each([
    "Nhà kho", "Kho tổng", "Quầy hàng", "Hội chợ", "Chợ phiên",
    "Sàn giao dịch", "Trung tâm mua sắm", "Khu thương mại",
    "Merchant", "Hypermarket", "Storefront", "Convenience store",
    "Corner shop", "Flagship store", "Pop-up shop",
    "Distribution centre", "Department store",
  ])("cột NCC %s mapping đối chiếu chưa lưu, không bỏ lặng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Distribution centre price", "Convenience store price"],
    ["Giá nhà kho", "Giá quầy hàng"],
    ["Giá kho tổng", "Giá hội chợ"],
    ["Merchant price", "Flagship store price"],
  ])("cột giá %s/%s đúng vốn 210k/giá 450k, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Giá sàn giao dịch", "Giá trung tâm mua sắm", "Giá khu thương mại", "Hypermarket price", "Department store price"])(
    "cột giá chủ thể lân cận %s không bỏ lặng: mapping + phía rõ hoặc mơ hồ đối chiếu", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" "), col)
        .toMatch(/Giá khách|mơ hồ|đối chiếu|không dùng/);
    });
  it("chặn duy nhất + 3 đường Reno 28 cùng SKU", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 28, vốn 480k, giá bán lẻ niêm yết chốt cuối mỗi viên 810k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO28", currentQty: 0, importQty: 2, afterQty: 2, cost: 480000, price: 810000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Nhà kho"],
       ["Oppo Reno 28", "Pin", "PIN-OPRENO28", 2, 480000, "nhà kho chờ báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 28", kind: "pin", sku: "PIN-OPRENO28", existingId: "preno28", importQty: 2, cost: 480000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO28", currentQty: 0, importQty: 2, afterQty: 2, cost: 480000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v45: tiền tố NCC chủ thể lân cận", () => {
  it.each([
    "Nhập kho 10 dây X99, lấy từ nhà kho Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của kho tổng Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, do quầy hàng Tuấn Anh giao, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ hội chợ Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của sàn giao dịch Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ trung tâm mua sắm Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của khu thương mại Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ chợ phiên Tuấn Anh, đầu vào 39k, bán ra 75k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X99", 10);
  });
  it("nợ NCC nhà kho + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền nhà kho Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X99, lấy từ nhà kho Tuấn Anh, đầu vào 39k, bán ra 75k", false).ok).toBe(false);
  });
});

describe("checker v45 G: sort SE năm biên/model mới", () => {
  it("SE2029 sau 20 Pro Max trước 21; SE2016/SE2099/SE2100 hợp lệ không trần (checker56 bỏ trần 2099: spec G model mới tự đúng vị trí, nhất quán checker55 SE2102 sau 93 Pro Max); SE2015 hạng 900", () => {
    const items = [
      pin("a", "PIN-IP21", "21"),
      pin("b", "PIN-IPSE2029", "SE 2029"),
      pin("c", "PIN-IP20PRM", "20 Pro Max"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP20PRM", "PIN-IPSE2029", "PIN-IP21",
    ]);
    expect(linhKienModelRank(pin("d", "PIN-IPSE2016", "SE 2016"))).not.toBe(900);
    expect(linhKienModelRank(pin("e", "PIN-IPSE2099", "SE 2099"))).not.toBe(900);
    // Checker56: bỏ trần 2099 — SE2100 hạng 326.5 (sau 92 Pro Max, trước 93), không còn 900.
    expect(linhKienModelRank(pin("f", "PIN-IPSE2100", "SE 2100"))).toBe(326.5);
    expect(linhKienModelRank(pin("g", "PIN-IPSE2015", "SE 2015"))).toBe(900);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v45 F: Robot thu/lời kỳ lân cận", () => {
  it.each([
    "thu hôm nay", "tiền thu hôm nay", "đã thu hôm nay",
    "đã thu năm nay", "tiền thu năm nay", "thu vào tháng này",
    "tiền vào tháng này", "tháng này thu bao nhiêu",
    "năm nay đã thu bao nhiêu", "thu tháng 11", "tiền thu tháng 11",
    "lời tháng này bao nhiêu", "thu theo tháng làm việc",
    "tiền vào két năm nay",
  ])("%s -> nhãn mới, không Ngày gốc", (q) => {
    const r = run(q);
    expect(r.answer, q).not.toContain("Ngày gốc");
    expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
  });
  it("SALES thu/lời kỳ lân cận không lộ vốn/lời; ý hai + thu nợ không vào báo cáo", () => {
    for (const q of ["thu hôm nay", "đã thu năm nay", "lời tháng này bao nhiêu"]) {
      const r = run(q, false);
      expect(r.answer, q).not.toMatch(/vốn|giá gốc|lời ròng/i);
    }
    expect(run("thu tháng này rồi nhập kho 2 pin XS, vốn 210k").ok).toBe(false);
    const debt = run("thu nợ tháng này");
    expect(debt.answer).not.toMatch(/lời ròng sau chi/i);
  });
  it("nhãn F source UI giữ nguyên", () => {
    const dash = readFileSync("components/dashboard-android.tsx", "utf8") + readFileSync("components/dashboard-web.tsx", "utf8");
    const cash = readFileSync("app/(tabs)/cashbook.tsx", "utf8");
    expect(dash + cash).toMatch(/tháng làm việc|Tháng làm việc/);
    expect(cash).toContain("Tiền vào két");
    expect(dash + cash).not.toContain("Ngày gốc");
  });
});
