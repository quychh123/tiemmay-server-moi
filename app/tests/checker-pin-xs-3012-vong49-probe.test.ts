// CHECKER ĐỘC LẬP VÒNG 49 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Chủ thể lân cận NGOÀI họ builder 49 (chợ xóm/phường/khu phố/dân cư/
// đầu ngõ + EN residential market, village/local/community/town/rural/
// suburban store-shop, bulk/membership warehouse) cả placeholder Excel
// + cột NCC/giá + tiền tố câu lệnh; phân phía thượng nguồn (bulk/
// membership warehouse=Giá gốc) vs hạ nguồn (chợ xóm/local shop=Giá
// khách); nhãn đuôi dành/đến/tới người tiêu dùng dạng mới + lặp thật;
// Robot kỳ ghép quý biến thể + số clone hai quý cuối đối chiếu
// money-engine; catalog series mới; sort SE.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import { sortLinhKienInPlace, linhKienModelRank } from "../lib/linh-kien-sort";
import {
  computeCashbookSummary, todayYmd,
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
  pin("pa100", "PIN-SSA100", "A100", 620000, 990000, 1),
  pin("preno60", "PIN-OPRENO60", "Reno 60", 590000, 0, 0),
  pin("pv120", "PIN-VVV120", "V120", 570000, 920000, 2),
  pin("pnote60", "PIN-XMNOTE60", "Note 60", 520000, 860000, 3),
  pin("ph1200", "PIN-HN1200", "1200", 540000, 890000, 1),
  P({ id: "mhreno60", sku: "MH-OPRENO60", name: "Reno 60", kind: "linh_kien", cost: 2350000, price: 2950000, qty: 1 }),
  P({ id: "opv120", sku: "OP-VVV120", name: "V120", kind: "phu_kien", cost: 48000, price: 135000, qty: 6 }),
  P({ id: "dayx99", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v49: catalog series mới khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A100, vốn 620k", "PIN-SSA100"],
    ["Nhập kho 2 pin Oppo Reno 60, vốn 590k", "PIN-OPRENO60"],
    ["Nhập kho 2 pin Vivo V120, vốn 570k", "PIN-VVV120"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 60, vốn 520k", "PIN-XMNOTE60"],
    ["Nhập kho 2 pin Honor 1200, vốn 540k", "PIN-HN1200"],
    ["Nhập kho 2 màn hình Oppo Reno 60, vốn 2,35 triệu, bán 2,95 triệu", "MH-OPRENO60"],
    ["Nhập kho 5 ốp lưng Vivo V120, vốn 48k, bán 135k", "OP-VVV120"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A10, vốn 620k", "PIN-SSA100"],
      ["Nhập kho 2 pin Oppo Reno 6, vốn 590k", "PIN-OPRENO60"],
      ["Nhập kho 2 pin Vivo V12, vốn 570k", "PIN-VVV120"],
      ["Nhập kho 2 pin Oppo V120, vốn 570k", "PIN-VVV120"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá màn hình Oppo Reno 60 bao nhiêu").answer).toContain("MH-OPRENO60");
    expect(run("Bán 1 ốp lưng Vivo V120").answer).toContain("OP-VVV120");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 60 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO60");
    const salesAsk = run("Giá pin Samsung Galaxy A100 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA100");
    expect(salesAsk.answer).not.toContain("620.000");
    expect(run("Nhập kho 2 pin Oppo Reno 60, vốn 590k", false).ok).toBe(false);
  });
});

describe("checker v49: nhãn đuôi người tiêu dùng dạng mới + lặp thật", () => {
  it.each([
    "Nhập kho 12 pin XS, giá lẻ niêm yết dành cho người tiêu dùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ niêm yết đến tay khách hàng lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá lẻ chốt cuối tới tay người mua lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cố định bán tới tay khách lẻ mỗi viên 300k, vốn 150k",
  ])("nhãn đúng đuôi mới: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.preview?.price).toBe(300000);
  });
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết bán giá lẻ dành cho người tiêu dùng mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ niêm yết bán giá chốt cuối đến tay khách hàng lẻ mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá lẻ bán đơn giá niêm yết tới tay người mua lẻ mỗi viên 300k",
  ])("lặp thật kèm đuôi mới chặn rõ, không tạo nháp: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
});

describe("checker v49: Excel placeholder chủ thể lân cận ngoài họ builder", () => {
  it.each([
    "chợ xóm chưa báo giá",
    "chợ phường chờ báo giá",
    "chợ khu phố chưa báo giá",
    "chợ dân cư chờ báo giá",
    "chợ đầu ngõ chưa báo giá",
    "bulk warehouse chờ báo giá",
    "residential market pending price",
    "village store awaiting price",
    "local shop pending quotation",
    "community store awaiting price",
    "town shop pending price",
    "rural store awaiting quotation",
    "suburban shop pending price",
    "membership warehouse awaiting price",
    "bulk store pending quotation",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ + placeholder chợ xóm giữ giá cũ; rác kèm đỏ", () => {
    const pv = buildExcelPreview(
      [head, ["A100", "Pin", "PIN-SSA100", 2, 620000, "chợ xóm chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(990000);
    for (const missing of ["chợ xóm chưa báo giá 123", "local shop pending price abc", "bulk warehouse pending quotation đẹp"]) {
      const bad = buildExcelPreview(
        [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v49: Excel cột NCC/giá chủ thể lân cận + phân phía bulk/chợ xóm", () => {
  it.each([
    "Chợ xóm", "Chợ phường", "Chợ khu phố", "Chợ dân cư", "Chợ đầu ngõ",
    "Bulk warehouse", "Residential market", "Village store", "Local shop",
    "Community store", "Town shop", "Rural store", "Suburban shop",
    "Membership warehouse", "Bulk store",
  ])("cột NCC %s mapping đối chiếu chưa lưu, không bỏ lặng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Bulk warehouse price", "Local shop price"],
    ["Membership warehouse price", "Village store price"],
    ["Giá bulk warehouse", "Giá chợ xóm"],
    ["Bulk store price", "Residential market price"],
  ])("cột giá %s (thượng nguồn) / %s (hạ nguồn) đúng vốn 210k/giá 450k không đảo", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Giá chợ phường", "Community store price", "Town shop price", "Rural store price"])(
    "cột giá hạ nguồn %s không bỏ lặng: mapping Giá khách hoặc mơ hồ đối chiếu", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" "), col)
        .toMatch(/Giá khách|mơ hồ|đối chiếu|không dùng/);
    });
  it("chặn duy nhất + 3 đường Reno 60 cùng SKU", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 60, vốn 590k, giá bán lẻ niêm yết chốt cuối mỗi viên 930k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO60", currentQty: 0, importQty: 2, afterQty: 2, cost: 590000, price: 930000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ xóm"],
       ["Oppo Reno 60", "Pin", "PIN-OPRENO60", 2, 590000, "chợ xóm chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 60", kind: "pin", sku: "PIN-OPRENO60", existingId: "preno60", importQty: 2, cost: 590000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO60", currentQty: 0, importQty: 2, afterQty: 2, cost: 590000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v49: tiền tố NCC chủ thể lân cận ngoài họ builder", () => {
  it.each([
    "Nhập kho 10 dây X99, lấy từ chợ xóm Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của chợ phường Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, do chợ khu phố Tuấn Anh giao, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ bulk warehouse Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của local shop Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ village store Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của membership warehouse Tuấn Anh, đầu vào 39k, bán ra 75k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X99", 10);
  });
  it("nợ NCC chợ xóm + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền chợ xóm Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X99, lấy từ chợ xóm Tuấn Anh, đầu vào 39k, bán ra 75k", false).ok).toBe(false);
  });
});

describe("checker v49 G: sort SE năm tương lai", () => {
  it("SE2036 sau 27 Pro Max trước 28 (quy ước SE năm Y trước flagship Y-2008); SE2037 hợp lệ", () => {
    const items = [
      pin("a", "PIN-IP28", "28"),
      pin("b", "PIN-IPSE2036", "SE 2036"),
      pin("c", "PIN-IP27PRM", "27 Pro Max"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP27PRM", "PIN-IPSE2036", "PIN-IP28",
    ]);
    expect(linhKienModelRank(pin("d", "PIN-IPSE2037", "SE 2037"))).not.toBe(900);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v49 F: Robot kỳ ghép quý biến thể + số clone khớp money-engine", () => {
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
    cash("c6", `${Number(today.slice(0, 4))}-06-15`, 9000000),
    cash("c7", `${Number(today.slice(0, 4)) - 1}-11-15`, 8000000),
  ] };
  // Vòng 51 động hóa fixture ngày: năm hiện tại, dataset riêng
  // không lẫn hôm nay/hôm qua, số giữ 7tr/700k.
  const Y49 = Number(today.slice(0, 4));
  const dsLast: StoreDataset = { ...ds, cash: dsCash.cash.slice(3) };
  const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;

  it("hai quý cuối năm = cộng quý 3+4 (07–12 năm hiện tại), tiền vào két khớp từng đồng, không lấy tháng 06 hay 11 năm ngoái", () => {
    let thu = 0, chi = 0;
    for (let m = 7; m <= 12; m++) {
      const c = computeCashbookSummary(dsLast.orders, dsLast.tickets, dsLast.cash, { year: Y49, month: m }, "collect");
      thu += c.thu; chi += c.chiCash;
    }
    expect(thu).toBe(7000000);
    const r = run("hai quý cuối năm thu bao nhiêu", true, dsLast);
    expect(r.answer).toMatch(/tháng làm việc|tiền vào két/i);
    expect(r.answer).toContain(`tiền vào két thu ${vnd(thu)}`);
    expect(r.answer).toContain(`chi ${vnd(chi)}`);
    expect(r.answer).not.toContain("9.000.000đ");
    expect(r.answer).not.toContain("8.000.000đ");
    expect(r.answer).not.toContain("Ngày gốc");
  });
  it.each([
    "hai quý đầu năm thu bao nhiêu",
    "ba quý cuối năm thu bao nhiêu",
    "bốn quý năm nay thu bao nhiêu",
    "quý đầu năm thu bao nhiêu",
    "quý cuối năm ngoái thu bao nhiêu",
    "hai quý đầu năm ngoái lời bao nhiêu",
    "quý 2 đến quý 4 năm nay thu bao nhiêu",
    "quý 3 đến quý 4 thu bao nhiêu",
  ])("%s -> nhãn mới, không Ngày gốc, không unknown rỗng", (q) => {
    const r = run(q, true, dsCash);
    expect(r.answer, q).not.toContain("Ngày gốc");
    expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
  });
  it("SALES kỳ ghép quý không lộ vốn/lời; ý hai + thu nợ + quý gần nhất không vào báo cáo lặng", () => {
    for (const q of ["hai quý cuối năm lời bao nhiêu", "quý 3 đến quý 4 lời bao nhiêu"]) {
      const r = run(q, false, dsCash);
      expect(r.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run("hai quý cuối năm thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k", true, dsCash).ok).toBe(false);
    expect(run("hai quý cuối năm thu nợ bao nhiêu", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    expect(run("hai quý cuối năm thu tiền khách Lan 200k", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    const near = run("hai quý gần nhất thu bao nhiêu", true, dsCash);
    expect(near.answer).not.toMatch(/tiền vào két thu \d/);
  });
});
