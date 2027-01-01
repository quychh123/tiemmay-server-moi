// CHECKER ĐỘC LẬP VÒNG 47 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Chủ thể lân cận NGOÀI họ builder 47 đã liệt kê (chợ cóc/quê/huyện,
// quầy tạp hóa, tiệm bách hóa, siêu thị tổng hợp + EN farmers/street/
// mini/grocery market, outlet village, shopping district, wholesale
// depot, cash and carry) cả placeholder Excel + cột NCC/giá + tiền tố
// câu lệnh; phân phía wholesale (thượng nguồn=Giá gốc) vs supermarket/
// chợ lẻ (hạ nguồn=Giá khách); lặp nhãn giá dạng mới; Robot kỳ lân
// cận (nửa năm/tháng sau/tuần sau/ngày mai/quý sau) + số clone quý/
// tuần/hôm qua đối chiếu money-engine; catalog series mới; sort SE.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import { sortLinhKienInPlace, linhKienModelRank } from "../lib/linh-kien-sort";
import {
  computeCashbookSummary, computeDashboardSummary, currentWeekOfMonth, todayYmd,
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
  pin("pa80", "PIN-SSA80", "A80", 540000, 890000, 1),
  pin("preno40", "PIN-OPRENO40", "Reno 40", 510000, 0, 0),
  pin("pv100", "PIN-VVV100", "V100", 490000, 820000, 2),
  pin("pnote40", "PIN-XMNOTE40", "Note 40", 450000, 760000, 3),
  pin("ph1000", "PIN-HN1000", "1000", 460000, 780000, 1),
  P({ id: "mhreno40", sku: "MH-OPRENO40", name: "Reno 40", kind: "linh_kien", cost: 2050000, price: 2650000, qty: 1 }),
  P({ id: "opv100", sku: "OP-VVV100", name: "V100", kind: "phu_kien", cost: 43000, price: 115000, qty: 6 }),
  P({ id: "dayx99", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v47: catalog series mới khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A80, vốn 540k", "PIN-SSA80"],
    ["Nhập kho 2 pin Oppo Reno 40, vốn 510k", "PIN-OPRENO40"],
    ["Nhập kho 2 pin Vivo V100, vốn 490k", "PIN-VVV100"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 40, vốn 450k", "PIN-XMNOTE40"],
    ["Nhập kho 2 pin Honor 1000, vốn 460k", "PIN-HN1000"],
    ["Nhập kho 2 màn hình Oppo Reno 40, vốn 2,05 triệu, bán 2,65 triệu", "MH-OPRENO40"],
    ["Nhập kho 5 ốp lưng Vivo V100, vốn 43k, bán 115k", "OP-VVV100"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A8, vốn 540k", "PIN-SSA80"],
      ["Nhập kho 2 pin Oppo Reno 4, vốn 510k", "PIN-OPRENO40"],
      ["Nhập kho 2 pin Vivo V10, vốn 490k", "PIN-VVV100"],
      ["Nhập kho 2 pin Oppo V100, vốn 490k", "PIN-VVV100"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá màn hình Oppo Reno 40 bao nhiêu").answer).toContain("MH-OPRENO40");
    expect(run("Bán 1 ốp lưng Vivo V100").answer).toContain("OP-VVV100");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 40 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO40");
    const salesAsk = run("Giá pin Samsung Galaxy A80 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA80");
    expect(salesAsk.answer).not.toContain("540.000");
    expect(run("Nhập kho 2 pin Oppo Reno 40, vốn 510k", false).ok).toBe(false);
  });
});

describe("checker v47: lặp nhãn giá dạng mới", () => {
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ bán đơn giá bán niêm yết mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, lẻ bán giá bán chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá niêm yết bán đơn giá lẻ chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, bán giá lẻ bán giá chốt cuối mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá chốt cuối bán giá lẻ niêm yết mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá niêm yết bán đơn giá lẻ mỗi viên 300k",
  ])("lặp tính chất chặn rõ, không tạo nháp: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
  it.each([
    "Nhập kho 12 pin XS, giá lẻ niêm yết bán cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá bán lẻ niêm yết chốt cuối mỗi viên 300k, vốn 150k",
  ])("nhãn đúng/đuôi khách lẻ giữ nguyên: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.preview?.price).toBe(300000);
  });
});

describe("checker v47: Excel placeholder chủ thể lân cận ngoài họ builder", () => {
  it.each([
    "chợ cóc chưa báo giá",
    "chợ quê chờ báo giá",
    "chợ huyện chưa báo giá",
    "quầy tạp hóa chờ báo giá",
    "tiệm bách hóa chưa báo giá",
    "siêu thị tổng hợp chờ báo giá",
    "farmers market pending price",
    "street market awaiting price",
    "mini market pending quotation",
    "minimarket awaiting price",
    "grocery market pending price",
    "outlet village awaiting quotation",
    "shopping district pending price",
    "wholesale depot awaiting price",
    "cash and carry pending quotation",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ + placeholder chợ cóc giữ giá cũ; rác kèm đỏ", () => {
    const pv = buildExcelPreview(
      [head, ["A80", "Pin", "PIN-SSA80", 2, 540000, "chợ cóc chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(890000);
    for (const missing of ["chợ cóc chưa báo giá 123", "farmers market pending price abc", "mini market pending price đẹp"]) {
      const bad = buildExcelPreview(
        [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v47: Excel cột NCC/giá chủ thể lân cận + phân phía wholesale/supermarket", () => {
  it.each([
    "Chợ cóc", "Chợ quê", "Chợ huyện", "Quầy tạp hóa", "Tiệm bách hóa",
    "Siêu thị tổng hợp", "Farmers market", "Street market", "Mini market",
    "Minimarket", "Grocery market", "Outlet village", "Shopping district",
    "Wholesale depot", "Cash and carry",
  ])("cột NCC %s mapping đối chiếu chưa lưu, không bỏ lặng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Wholesale depot price", "Farmers market price"],
    ["Cash and carry price", "Mini market price"],
    ["Wholesale market price", "Street market price"],
    ["Giá chợ sỉ", "Giá chợ cóc"],
  ])("cột giá %s (thượng nguồn) / %s (hạ nguồn) đúng vốn 210k/giá 450k không đảo", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Giá quầy tạp hóa", "Grocery market price", "Outlet village price", "Shopping district price"])(
    "cột giá hạ nguồn %s không bỏ lặng: mapping Giá khách hoặc mơ hồ đối chiếu", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" "), col)
        .toMatch(/Giá khách|mơ hồ|đối chiếu|không dùng/);
    });
  it("chặn duy nhất + 3 đường Reno 40 cùng SKU", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 40, vốn 510k, giá bán lẻ niêm yết chốt cuối mỗi viên 840k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO40", currentQty: 0, importQty: 2, afterQty: 2, cost: 510000, price: 840000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ cóc"],
       ["Oppo Reno 40", "Pin", "PIN-OPRENO40", 2, 510000, "chợ cóc chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 40", kind: "pin", sku: "PIN-OPRENO40", existingId: "preno40", importQty: 2, cost: 510000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO40", currentQty: 0, importQty: 2, afterQty: 2, cost: 510000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v47: tiền tố NCC chủ thể lân cận ngoài họ builder", () => {
  it.each([
    "Nhập kho 10 dây X99, lấy từ chợ cóc Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của chợ quê Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, do quầy tạp hóa Tuấn Anh giao, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ tiệm bách hóa Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của siêu thị tổng hợp Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ farmers market Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của mini market Tuấn Anh, đầu vào 39k, bán ra 75k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X99", 10);
  });
  it("nợ NCC chợ cóc + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền chợ cóc Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X99, lấy từ chợ cóc Tuấn Anh, đầu vào 39k, bán ra 75k", false).ok).toBe(false);
  });
});

describe("checker v47 G: sort SE năm tương lai", () => {
  it("SE2032 sau 23 Pro Max trước 24 (quy ước SE năm Y trước flagship Y-2008); SE2033 hợp lệ", () => {
    const items = [
      pin("a", "PIN-IP24", "24"),
      pin("b", "PIN-IPSE2032", "SE 2032"),
      pin("c", "PIN-IP23PRM", "23 Pro Max"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP23PRM", "PIN-IPSE2032", "PIN-IP24",
    ]);
    expect(linhKienModelRank(pin("d", "PIN-IPSE2033", "SE 2033"))).not.toBe(900);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v47 F: Robot kỳ lân cận + số clone quý/tuần/hôm qua khớp money-engine", () => {
  const shiftYmd = (base: string, n: number) => {
    const d = new Date(`${base}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const cash = (id: string, date: string, amount: number, kind: "thu" | "chi" = "thu") =>
    ({ id, kind, amount, method: "tien_mat", date, note: "", category: "khac", rev: 1, createdAt: 1 } as any);
  const today = todayYmd();
  const dsCash: StoreDataset = { ...ds, cash: [
    cash("c0", today, 1000000),
    cash("c1", shiftYmd(today, -1), 2000000),
    cash("c2", shiftYmd(today, -1), 500000, "chi"),
    cash("c3", `${Number(today.slice(0, 4))}-10-15`, 3000000),
    cash("c4", `${Number(today.slice(0, 4))}-11-15`, 4000000),
    cash("c5", `${Number(today.slice(0, 4))}-11-15`, 700000, "chi"),
    cash("c6", `${Number(today.slice(0, 4))}-09-15`, 9000000),
  ] };
  // Vòng 51 động hóa fixture ngày: ca quý 4 dùng dataset riêng
  // không lẫn tiền hôm nay/hôm qua (qua giao thừa hôm qua thuộc
  // quý 4 năm trước làm tổng trùng số tháng 9), số giữ 7tr/700k.
  const Y47 = Number(today.slice(0, 4));
  const dsQ4: StoreDataset = { ...ds, cash: dsCash.cash.slice(3) };
  const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;

  it("quý 4 năm hiện tại = cộng 3 tháng làm việc 10+11+12, tiền vào két khớp từng đồng, không lấy tháng 9", () => {
    let thu = 0, chi = 0;
    for (const m of [10, 11, 12]) {
      const c = computeCashbookSummary(dsQ4.orders, dsQ4.tickets, dsQ4.cash, { year: Y47, month: m }, "collect");
      thu += c.thu; chi += c.chiCash;
    }
    expect(thu).toBe(7000000);
    const r = run(`quý 4 năm ${Y47} thu bao nhiêu`, true, dsQ4);
    expect(r.answer).toContain(`Quý 4/${Y47}`);
    expect(r.answer).toContain(`tiền vào két thu ${vnd(thu)}`);
    expect(r.answer).toContain(`chi ${vnd(chi)}`);
    expect(r.answer).not.toContain("9.000.000đ");
    expect(r.answer).not.toContain("Ngày gốc");
  });
  it("tuần này = mode tuần Dashboard/Sổ quỹ Thứ 2–CN cắt trong tháng, số khớp từng đồng", () => {
    const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
    const wr = currentWeekOfMonth(y, m, today);
    expect(wr).toBeTruthy();
    const period = { year: y, month: m, mode: "week" as const, weekStart: wr!.start, weekEnd: wr!.end };
    const dash = computeDashboardSummary(dsCash.products, dsCash.orders, dsCash.tickets, dsCash.cash, period);
    const cb = computeCashbookSummary(dsCash.orders, dsCash.tickets, dsCash.cash, period, "collect");
    const r = run("tuần này thu bao nhiêu", true, dsCash);
    expect(r.answer).toContain(`doanh thu theo tháng làm việc ${vnd(dash.realizedRevenue)}`);
    expect(r.answer).toContain(`tiền vào két thu ${vnd(cb.thu)}`);
    expect(r.answer).toContain(`chi ${vnd(cb.chiCash)}`);
    expect(r.answer).not.toContain("Ngày gốc");
  });
  it("hôm qua = tiền vào két đúng ngày hôm qua, không lẫn hôm nay", () => {
    const r = run("hôm qua thu bao nhiêu", true, dsCash);
    expect(r.answer).toContain("tiền vào két");
    expect(r.answer).toContain("thu 2.000.000đ");
    expect(r.answer).toContain("chi 500.000đ");
  });
  it.each([
    "quý sau thu bao nhiêu",
    "tuần sau thu bao nhiêu",
    "ngày mai thu bao nhiêu",
    "tháng sau thu bao nhiêu",
    "nửa năm này thu bao nhiêu",
    "6 tháng đầu năm thu bao nhiêu",
    "quý 3 năm ngoái lời bao nhiêu",
    "tuần trước thu bao nhiêu",
  ])("%s -> nhãn mới, không Ngày gốc, không unknown rỗng", (q) => {
    const r = run(q, true, dsCash);
    expect(r.answer, q).not.toContain("Ngày gốc");
    expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
  });
  it("SALES kỳ mới không lộ vốn/lời; ý hai + thu nợ không vào báo cáo", () => {
    for (const q of ["quý sau thu bao nhiêu", "tuần sau lời bao nhiêu", "nửa năm này lời bao nhiêu"]) {
      const r = run(q, false, dsCash);
      expect(r.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run("quý sau thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k", true, dsCash).ok).toBe(false);
    expect(run("tuần sau thu nợ bao nhiêu", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    expect(run("ngày mai thu tiền khách Lan 200k", true, dsCash).answer).not.toMatch(/tháng làm việc/);
  });
});
