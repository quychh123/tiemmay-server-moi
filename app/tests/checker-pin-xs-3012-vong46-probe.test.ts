// CHECKER ĐỘC LẬP VÒNG 46 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Chủ thể lân cận ngoài danh sách builder 46 (siêu thị/tạp hóa/chợ đầu
// mối/chợ dân sinh/cửa hàng tổng hợp/siêu thị mini/bách hóa + EN
// supermarket/wholesale market/bazaar/flea market/night market/trade
// fair/shopping arcade/outlet mall/retail park) cả placeholder Excel
// + cột NCC/giá + tiền tố câu lệnh; lặp nhãn giá dạng mới; Robot
// thu/lời kỳ quý/tuần/tháng trước/năm ngoái; catalog series mới;
// sort SE năm tương lai.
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
  pin("pa70", "PIN-SSA70", "A70", 520000, 860000, 1),
  pin("preno30", "PIN-OPRENO30", "Reno 30", 490000, 0, 0),
  pin("pv90", "PIN-VVV90", "V90", 470000, 790000, 2),
  pin("pnote30", "PIN-XMNOTE30", "Note 30", 430000, 730000, 3),
  pin("px23", "PIN-XMX23", "X23", 450000, 0, 0),
  pin("ph910", "PIN-HN910", "910", 440000, 750000, 1),
  P({ id: "mhreno30", sku: "MH-OPRENO30", name: "Reno 30", kind: "linh_kien", cost: 1950000, price: 2550000, qty: 1 }),
  P({ id: "opv90", sku: "OP-VVV90", name: "V90", kind: "phu_kien", cost: 41000, price: 109000, qty: 6 }),
  P({ id: "dayx99", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true) =>
  parseRobotCommand(cmd, { dataset: ds, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;

describe("checker v46: catalog series mới khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A70, vốn 520k", "PIN-SSA70"],
    ["Nhập kho 2 pin Oppo Reno 30, vốn 490k", "PIN-OPRENO30"],
    ["Nhập kho 2 pin Vivo V90, vốn 470k", "PIN-VVV90"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 30, vốn 430k", "PIN-XMNOTE30"],
    ["Nhập kho 2 pin Xiaomi POCO X23, vốn 450k", "PIN-XMX23"],
    ["Nhập kho 2 pin Honor 910, vốn 440k", "PIN-HN910"],
    ["Nhập kho 2 màn hình Oppo Reno 30, vốn 1,95 triệu, bán 2,55 triệu", "MH-OPRENO30"],
    ["Nhập kho 5 ốp lưng Vivo V90, vốn 41k, bán 109k", "OP-VVV90"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A7, vốn 520k", "PIN-SSA70"],
      ["Nhập kho 2 pin Oppo Reno 3, vốn 490k", "PIN-OPRENO30"],
      ["Nhập kho 2 pin Vivo V9, vốn 470k", "PIN-VVV90"],
      ["Nhập kho 2 pin Oppo V90, vốn 470k", "PIN-VVV90"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá màn hình Oppo Reno 30 bao nhiêu").answer).toContain("MH-OPRENO30");
    expect(run("Bán 1 ốp lưng Vivo V90").answer).toContain("OP-VVV90");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 30 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO30");
    const salesAsk = run("Giá pin Samsung Galaxy A70 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA70");
    expect(salesAsk.answer).not.toContain("520.000");
    expect(run("Nhập kho 2 pin Oppo Reno 30, vốn 490k", false).ok).toBe(false);
  });
});

describe("checker v46: lặp nhãn giá dạng mới", () => {
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, đơn giá lẻ đơn giá niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ giá bán niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, lẻ niêm yết giá lẻ chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá chốt giá cuối niêm yết mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ bán giá niêm yết chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá bán lẻ đơn giá chốt cuối mỗi viên 300k",
  ])("lặp tính chất chặn rõ, không tạo nháp: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
  it.each([
    "Nhập kho 12 pin XS, giá bán lẻ niêm yết chốt cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá bán lẻ niêm yết chốt cuối mỗi viên 300k, vốn 150k",
  ])("nhãn đúng giữ nguyên: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.preview?.price).toBe(300000);
  });
});

describe("checker v46: Excel placeholder chủ thể lân cận mới", () => {
  it.each([
    "siêu thị chờ báo giá",
    "tạp hóa chưa báo giá",
    "chợ đầu mối chờ báo giá",
    "chợ dân sinh chưa báo giá",
    "cửa hàng tổng hợp chờ báo giá",
    "siêu thị mini chưa báo giá",
    "bách hóa chờ báo giá",
    "supermarket pending price",
    "wholesale market awaiting quotation",
    "bazaar pending price",
    "flea market awaiting price",
    "night market pending quotation",
    "trade fair awaiting price",
    "shopping arcade pending price",
    "outlet mall awaiting quotation",
    "retail park pending price",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ + placeholder siêu thị giữ giá cũ; rác kèm đỏ", () => {
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
       ["A70", "Pin", "PIN-SSA70", 2, 520000, "siêu thị chờ báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(860000);
    for (const missing of ["siêu thị chờ báo giá 123", "supermarket pending price abc", "tạp hóa chưa báo giá đẹp"]) {
      const bad = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"],
         ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v46: Excel cột NCC/giá chủ thể lân cận mới", () => {
  it.each([
    "Siêu thị", "Tạp hóa", "Chợ đầu mối", "Chợ dân sinh",
    "Cửa hàng tổng hợp", "Siêu thị mini", "Bách hóa",
    "Supermarket", "Wholesale market", "Bazaar", "Flea market",
    "Night market", "Trade fair", "Shopping arcade",
    "Outlet mall", "Retail park",
  ])("cột NCC %s mapping đối chiếu chưa lưu, không bỏ lặng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Wholesale market price", "Supermarket price"],
    ["Giá chợ đầu mối", "Giá siêu thị"],
  ])("cột giá %s/%s đúng vốn 210k/giá 450k, mapping đủ", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Giá tạp hóa", "Giá bách hóa", "Bazaar price", "Night market price", "Giá chợ dân sinh"])(
    "cột giá chủ thể lân cận %s không bỏ lặng: mapping + phía rõ hoặc mơ hồ đối chiếu", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" "), col)
        .toMatch(/Giá khách|mơ hồ|đối chiếu|không dùng/);
    });
  it("chặn duy nhất + 3 đường Reno 30 cùng SKU", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 30, vốn 490k, giá bán lẻ niêm yết chốt cuối mỗi viên 830k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO30", currentQty: 0, importQty: 2, afterQty: 2, cost: 490000, price: 830000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Siêu thị"],
       ["Oppo Reno 30", "Pin", "PIN-OPRENO30", 2, 490000, "siêu thị chờ báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 30", kind: "pin", sku: "PIN-OPRENO30", existingId: "preno30", importQty: 2, cost: 490000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO30", currentQty: 0, importQty: 2, afterQty: 2, cost: 490000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v46: tiền tố NCC chủ thể lân cận mới", () => {
  it.each([
    "Nhập kho 10 dây X99, lấy từ siêu thị Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của chợ đầu mối Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, do tạp hóa Tuấn Anh giao, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ cửa hàng tổng hợp Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của siêu thị mini Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ chợ dân sinh Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của bách hóa Tuấn Anh, đầu vào 39k, bán ra 75k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X99", 10);
  });
  it("nợ NCC siêu thị + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền siêu thị Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X99, lấy từ siêu thị Tuấn Anh, đầu vào 39k, bán ra 75k", false).ok).toBe(false);
  });
});

describe("checker v46 G: sort SE năm tương lai", () => {
  it("SE2030 sau 21 Pro Max trước 22; SE2031 hợp lệ", () => {
    const items = [
      pin("a", "PIN-IP22", "22"),
      pin("b", "PIN-IPSE2030", "SE 2030"),
      pin("c", "PIN-IP21PRM", "21 Pro Max"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP21PRM", "PIN-IPSE2030", "PIN-IP22",
    ]);
    expect(linhKienModelRank(pin("d", "PIN-IPSE2031", "SE 2031"))).not.toBe(900);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v46 F: Robot thu/lời kỳ lân cận mới", () => {
  it.each([
    "tháng này thu bao nhiêu",
    "quý này thu bao nhiêu",
    "tuần này thu bao nhiêu",
    "tháng trước thu bao nhiêu",
    "năm ngoái lời bao nhiêu",
    "hôm qua thu bao nhiêu",
    "tháng 12 năm 2026 thu bao nhiêu",
    "năm nay lời bao nhiêu",
  ])("%s -> nhãn mới, không Ngày gốc", (q) => {
    const r = run(q);
    expect(r.answer, q).not.toContain("Ngày gốc");
    expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
  });
  it("SALES thu/lời kỳ mới không lộ vốn/lời; ý hai + thu nợ không vào báo cáo", () => {
    for (const q of ["quý này thu bao nhiêu", "tháng trước lời bao nhiêu"]) {
      const r = run(q, false);
      expect(r.answer, q).not.toMatch(/vốn|giá gốc|lời ròng/i);
    }
    expect(run("thu tháng này rồi nhập kho 2 pin XS, vốn 210k").ok).toBe(false);
    const debt = run("thu nợ tháng này");
    expect(debt.answer).not.toMatch(/lời ròng sau chi/i);
  });
});
