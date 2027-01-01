// CHECKER ĐỘC LẬP VÒNG 48 — probe ĐỐI KHÁNG MỚI ngoài builder.
// Chủ thể lân cận NGOÀI họ builder 48 đã liệt kê (chợ tự phát/vùng cao,
// cửa hàng tiện ích, tiệm/quầy tạp phẩm, kho sỉ + EN local/village/town/
// central/public/municipal/community/country market, warehouse club,
// superstore, thrift/dollar store) cả placeholder Excel + cột NCC/giá +
// tiền tố câu lệnh; phân phía thượng nguồn (kho sỉ/warehouse club/chợ
// đầu mối=Giá gốc) vs hạ nguồn (tiện ích/tạp phẩm/local market=Giá
// khách); nhãn đuôi bán cho khách lẻ dạng mới + lặp thật; Robot kỳ nửa
// năm biến thể + số clone nửa năm đối chiếu money-engine; catalog series
// mới; sort SE.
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
  pin("pa90", "PIN-SSA90", "A90", 580000, 940000, 1),
  pin("preno50", "PIN-OPRENO50", "Reno 50", 550000, 0, 0),
  pin("pv110", "PIN-VVV110", "V110", 530000, 880000, 2),
  pin("pnote50", "PIN-XMNOTE50", "Note 50", 490000, 820000, 3),
  pin("ph1100", "PIN-HN1100", "1100", 500000, 840000, 1),
  P({ id: "mhreno50", sku: "MH-OPRENO50", name: "Reno 50", kind: "linh_kien", cost: 2150000, price: 2750000, qty: 1 }),
  P({ id: "opv110", sku: "OP-VVV110", name: "V110", kind: "phu_kien", cost: 46000, price: 125000, qty: 6 }),
  P({ id: "dayx99", sku: "PK-X99", name: "Dây X99", kind: "phu_kien", cost: 39000, price: 75000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: 2026, month: 12 } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v48: catalog series mới khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A90, vốn 580k", "PIN-SSA90"],
    ["Nhập kho 2 pin Oppo Reno 50, vốn 550k", "PIN-OPRENO50"],
    ["Nhập kho 2 pin Vivo V110, vốn 530k", "PIN-VVV110"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 50, vốn 490k", "PIN-XMNOTE50"],
    ["Nhập kho 2 pin Honor 1100, vốn 500k", "PIN-HN1100"],
    ["Nhập kho 2 màn hình Oppo Reno 50, vốn 2,15 triệu, bán 2,75 triệu", "MH-OPRENO50"],
    ["Nhập kho 5 ốp lưng Vivo V110, vốn 46k, bán 125k", "OP-VVV110"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A9, vốn 580k", "PIN-SSA90"],
      ["Nhập kho 2 pin Oppo Reno 5, vốn 550k", "PIN-OPRENO50"],
      ["Nhập kho 2 pin Vivo V11, vốn 530k", "PIN-VVV110"],
      ["Nhập kho 2 pin Oppo V110, vốn 530k", "PIN-VVV110"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá màn hình Oppo Reno 50 bao nhiêu").answer).toContain("MH-OPRENO50");
    expect(run("Bán 1 ốp lưng Vivo V110").answer).toContain("OP-VVV110");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 50 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO50");
    const salesAsk = run("Giá pin Samsung Galaxy A90 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA90");
    expect(salesAsk.answer).not.toContain("580.000");
    expect(run("Nhập kho 2 pin Oppo Reno 50, vốn 550k", false).ok).toBe(false);
  });
});

describe("checker v48: nhãn đuôi bán cho khách lẻ dạng mới + lặp thật", () => {
  it.each([
    "Nhập kho 12 pin XS, giá lẻ niêm yết dành cho khách lẻ mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ niêm yết tới tay người dùng cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá lẻ chốt cuối bán cho người tiêu dùng cuối mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cố định bán cho khách hàng lẻ mỗi viên 300k, vốn 150k",
  ])("nhãn đúng đuôi mới: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.preview?.price).toBe(300000);
  });
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết bán giá lẻ cho khách lẻ mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ niêm yết bán giá chốt cuối cho khách lẻ mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá lẻ bán đơn giá niêm yết dành cho khách lẻ mỗi viên 300k",
  ])("lặp thật kèm đuôi khách lẻ chặn rõ, không tạo nháp: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
});

describe("checker v48: Excel placeholder chủ thể lân cận ngoài họ builder", () => {
  it.each([
    "chợ tự phát chưa báo giá",
    "chợ vùng cao chờ báo giá",
    "cửa hàng tiện ích chưa báo giá",
    "tiệm tạp phẩm chờ báo giá",
    "quầy tạp phẩm chưa báo giá",
    "kho sỉ chờ báo giá",
    "local market pending price",
    "village market awaiting price",
    "town market pending quotation",
    "central market awaiting price",
    "public market pending price",
    "municipal market awaiting quotation",
    "community market pending price",
    "country market awaiting price",
    "warehouse club pending quotation",
    "superstore awaiting price",
    "thrift store pending price",
    "dollar store awaiting quotation",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ + placeholder chợ tự phát giữ giá cũ; rác kèm đỏ", () => {
    const pv = buildExcelPreview(
      [head, ["A90", "Pin", "PIN-SSA90", 2, 580000, "chợ tự phát chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(940000);
    for (const missing of ["chợ tự phát chưa báo giá 123", "local market pending price abc", "warehouse club pending quotation đẹp"]) {
      const bad = buildExcelPreview(
        [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v48: Excel cột NCC/giá chủ thể lân cận + phân phía kho sỉ/tiện ích", () => {
  it.each([
    "Chợ tự phát", "Chợ vùng cao", "Cửa hàng tiện ích", "Tiệm tạp phẩm",
    "Quầy tạp phẩm", "Kho sỉ", "Local market", "Village market",
    "Town market", "Central market", "Public market", "Municipal market",
    "Community market", "Country market", "Warehouse club", "Superstore",
    "Thrift store", "Dollar store",
  ])("cột NCC %s mapping đối chiếu chưa lưu, không bỏ lặng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Warehouse club price", "Local market price"],
    ["Giá kho sỉ", "Giá cửa hàng tiện ích"],
    ["Giá chợ đầu mối", "Giá chợ tự phát"],
    ["Wholesale warehouse price", "Superstore price"],
  ])("cột giá %s (thượng nguồn) / %s (hạ nguồn) đúng vốn 210k/giá 450k không đảo", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Giá tiệm tạp phẩm", "Village market price", "Town market price", "Thrift store price"])(
    "cột giá hạ nguồn %s không bỏ lặng: mapping Giá khách hoặc mơ hồ đối chiếu", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" "), col)
        .toMatch(/Giá khách|mơ hồ|đối chiếu|không dùng/);
    });
  it("chặn duy nhất + 3 đường Reno 50 cùng SKU", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 50, vốn 550k, giá bán lẻ niêm yết chốt cuối mỗi viên 890k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO50", currentQty: 0, importQty: 2, afterQty: 2, cost: 550000, price: 890000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ tự phát"],
       ["Oppo Reno 50", "Pin", "PIN-OPRENO50", 2, 550000, "chợ tự phát chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 50", kind: "pin", sku: "PIN-OPRENO50", existingId: "preno50", importQty: 2, cost: 550000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO50", currentQty: 0, importQty: 2, afterQty: 2, cost: 550000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v48: tiền tố NCC chủ thể lân cận ngoài họ builder", () => {
  it.each([
    "Nhập kho 10 dây X99, lấy từ chợ tự phát Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của cửa hàng tiện ích Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, do tiệm tạp phẩm Tuấn Anh giao, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ kho sỉ Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của local market Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, lấy từ warehouse club Tuấn Anh, đầu vào 39k, bán ra 75k",
    "Nhập kho 10 dây X99, hàng của superstore Tuấn Anh, đầu vào 39k, bán ra 75k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X99", 10);
  });
  it("nợ NCC chợ tự phát + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X99 đầu vào 39k bán ra 75k, còn thiếu tiền chợ tự phát Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X99, lấy từ chợ tự phát Tuấn Anh, đầu vào 39k, bán ra 75k", false).ok).toBe(false);
  });
});

describe("checker v48 G: sort SE năm tương lai", () => {
  it("SE2034 sau 25 Pro Max trước 26 (quy ước SE năm Y trước flagship Y-2008); SE2035 hợp lệ", () => {
    const items = [
      pin("a", "PIN-IP26", "26"),
      pin("b", "PIN-IPSE2034", "SE 2034"),
      pin("c", "PIN-IP25PRM", "25 Pro Max"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP25PRM", "PIN-IPSE2034", "PIN-IP26",
    ]);
    expect(linhKienModelRank(pin("d", "PIN-IPSE2035", "SE 2035"))).not.toBe(900);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v48 F: Robot kỳ nửa năm biến thể + số clone khớp money-engine", () => {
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
    cash("c3", "2026-10-15", 3000000),
    cash("c4", "2026-11-15", 4000000),
    cash("c5", "2026-11-15", 700000, "chi"),
    cash("c6", "2026-06-15", 9000000),
    cash("c7", "2025-11-15", 8000000),
  ] };
  // Vòng 51 động hóa fixture ngày: nửa năm chứa tháng hiện
  // tại, dataset riêng không lẫn hôm nay/hôm qua, số giữ 7tr/700k,
  // ngoài nửa 9tr + cùng nửa năm ngoái 8tr không được lấy.
  const Y48 = Number(today.slice(0, 4)), M48 = Number(today.slice(5, 7));
  const half48 = M48 <= 6 ? 1 : 7;
  const ym48 = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-15`;
  const prevHalf48: [number, number] = half48 === 1 ? [Y48 - 1, 12] : [Y48, 6];
  const dsHalf: StoreDataset = { ...ds, cash: [
    cash("h1", ym48(Y48, half48 + 3), 3000000),
    cash("h2", ym48(Y48, half48 + 4), 4000000),
    cash("h3", ym48(Y48, half48 + 4), 700000, "chi"),
    cash("h4", ym48(prevHalf48[0], prevHalf48[1]), 9000000),
    cash("h5", ym48(Y48 - 1, half48 + 4), 8000000),
  ] };
  const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;

  it("nửa năm này = cộng 6 tháng làm việc nửa chứa tháng hiện tại, tiền vào két khớp từng đồng, không lấy ngoài nửa hay cùng nửa năm ngoái", () => {
    let thu = 0, chi = 0;
    for (let m = half48; m <= half48 + 5; m++) {
      const c = computeCashbookSummary(dsHalf.orders, dsHalf.tickets, dsHalf.cash, { year: Y48, month: m }, "collect");
      thu += c.thu; chi += c.chiCash;
    }
    expect(thu).toBe(7000000);
    const r = run("nửa năm này thu bao nhiêu", true, dsHalf);
    expect(r.answer).toMatch(/tháng làm việc|tiền vào két/i);
    expect(r.answer).toContain(`tiền vào két thu ${vnd(thu)}`);
    expect(r.answer).toContain(`chi ${vnd(chi)}`);
    expect(r.answer).not.toContain("9.000.000đ");
    expect(r.answer).not.toContain("8.000.000đ");
    expect(r.answer).not.toContain("Ngày gốc");
  });
  it.each([
    "nửa năm trước thu bao nhiêu",
    "nửa năm sau thu bao nhiêu",
    "nửa năm ngoái lời bao nhiêu",
    "nửa đầu năm nay thu bao nhiêu",
    "nửa cuối năm nay thu bao nhiêu",
    "6 tháng cuối năm thu bao nhiêu",
    "nửa năm tới thu bao nhiêu",
    "hai quý cuối năm thu bao nhiêu",
  ])("%s -> nhãn mới, không Ngày gốc, không unknown rỗng", (q) => {
    const r = run(q, true, dsCash);
    expect(r.answer, q).not.toContain("Ngày gốc");
    expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
  });
  it("SALES kỳ nửa năm không lộ vốn/lời; ý hai + thu nợ không vào báo cáo", () => {
    for (const q of ["nửa năm này lời bao nhiêu", "nửa cuối năm nay lời bao nhiêu"]) {
      const r = run(q, false, dsCash);
      expect(r.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run("nửa năm này thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k", true, dsCash).ok).toBe(false);
    expect(run("nửa năm này thu nợ bao nhiêu", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    expect(run("nửa năm này thu tiền khách Lan 200k", true, dsCash).answer).not.toMatch(/tháng làm việc/);
  });
});
