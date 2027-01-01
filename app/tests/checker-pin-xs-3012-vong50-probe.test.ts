// CHECKER ĐỘC LẬP VÒNG 50 — probe ĐỐI KHÁNG MỚI ngoài builder 50.
// Chủ thể lân cận NGOÀI họ builder 50 (chợ làng/xã/tỉnh/ven đô/ngoại ô/
// nội thành/ven biển/biên giới/miền núi + EN rural/suburban/neighborhood
// market, downtown/uptown store-shop, bulk depot/outlet, membership
// store/shop, warehouse store/shop/outlet) cả placeholder Excel + cột
// NCC/giá + tiền tố câu lệnh; phân phía thượng nguồn (bulk depot/
// membership store/warehouse outlet=Giá gốc) vs hạ nguồn (chợ làng/
// rural market/downtown shop=Giá khách); kỳ 2027 động theo todayYmd
// (tháng/quý/nửa năm/năm qua năm, đối soát toàn quanh năm) số clone đối
// chiếu money-engine từng đồng; catalog series mới; sort SE; nhãn đuôi.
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
  pin("pa110", "PIN-SSA110", "A110", 660000, 1050000, 1),
  pin("preno70", "PIN-OPRENO70", "Reno 70", 630000, 0, 0),
  pin("pv130", "PIN-VVV130", "V130", 610000, 980000, 2),
  pin("pnote70", "PIN-XMNOTE70", "Note 70", 560000, 920000, 3),
  pin("ph1300", "PIN-HN1300", "1300", 580000, 950000, 1),
  P({ id: "mhreno70", sku: "MH-OPRENO70", name: "Reno 70", kind: "linh_kien", cost: 2550000, price: 3150000, qty: 1 }),
  P({ id: "opv130", sku: "OP-VVV130", name: "V130", kind: "phu_kien", cost: 52000, price: 145000, qty: 6 }),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: 2027, month: 1 } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v50: catalog series mới khớp SKU thật", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A110, vốn 660k", "PIN-SSA110"],
    ["Nhập kho 2 pin Oppo Reno 70, vốn 630k", "PIN-OPRENO70"],
    ["Nhập kho 2 pin Vivo V130, vốn 610k", "PIN-VVV130"],
    ["Nhập kho 2 pin Xiaomi Redmi Note 70, vốn 560k", "PIN-XMNOTE70"],
    ["Nhập kho 2 pin Honor 1300, vốn 580k", "PIN-HN1300"],
    ["Nhập kho 2 màn hình Oppo Reno 70, vốn 2,55 triệu, bán 3,15 triệu", "MH-OPRENO70"],
    ["Nhập kho 5 ốp lưng Vivo V130, vốn 52k, bán 145k", "OP-VVV130"],
  ])("%s -> %s, không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku, `${cmd} :: ${r.answer}`).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset/lệch hãng không lặng; hỏi/bán/phiếu/SALES", () => {
    for (const [cmd, badSku] of [
      ["Nhập kho 2 pin Samsung Galaxy A11, vốn 660k", "PIN-SSA110"],
      ["Nhập kho 2 pin Oppo Reno 7, vốn 630k", "PIN-OPRENO70"],
      ["Nhập kho 2 pin Vivo V13, vốn 610k", "PIN-VVV130"],
      ["Nhập kho 2 pin Oppo V130, vốn 610k", "PIN-VVV130"],
    ] as const) {
      const r = run(cmd);
      expect(r.draft?.existingProductId ? r.draft.sku : "", `${cmd} :: ${r.answer}`).not.toBe(badSku);
    }
    expect(run("Giá màn hình Oppo Reno 70 bao nhiêu").answer).toContain("MH-OPRENO70");
    expect(run("Bán 1 ốp lưng Vivo V130").answer).toContain("OP-VVV130");
    const ticket = run("Tạo phiếu thay màn hình Oppo Reno 70 cho khách Lan, SĐT 0901234567");
    expect(ticket.answer + ticket.warnings.join(" "), ticket.answer).toContain("MH-OPRENO70");
    const salesAsk = run("Giá pin Samsung Galaxy A110 bao nhiêu", false);
    expect(salesAsk.answer).toContain("PIN-SSA110");
    expect(salesAsk.answer).not.toContain("660.000");
    expect(run("Nhập kho 2 pin Oppo Reno 70, vốn 630k", false).ok).toBe(false);
  });
});

describe("checker v50: nhãn đuôi người tiêu dùng dạng mới + lặp thật", () => {
  it.each([
    "Nhập kho 12 pin XS, giá lẻ niêm yết dành cho người mua mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá bán lẻ niêm yết đến tay người tiêu dùng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, đơn giá lẻ chốt cuối tới tay khách hàng mỗi viên 300k, vốn 150k",
    "Nhập kho 12 pin XS, giá niêm yết cố định bán đến tay người mua lẻ mỗi viên 300k, vốn 150k",
  ])("nhãn đúng đuôi mới: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer} :: ${r.warnings.join(";")}`).toBe(true);
    expect(r.draft?.sku).toBe("PIN-IPXS");
    expect(r.draft?.preview?.price).toBe(300000);
  });
  it.each([
    "Nhập kho 12 pin XS, vốn 150k, giá lẻ niêm yết bán giá lẻ dành cho người mua mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, giá bán lẻ niêm yết bán giá chốt cuối đến tay người tiêu dùng mỗi viên 300k",
    "Nhập kho 12 pin XS, vốn 150k, đơn giá lẻ bán đơn giá niêm yết tới tay khách hàng mỗi viên 300k",
  ])("lặp thật kèm đuôi mới chặn rõ, không tạo nháp: %s", (cmd) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(false);
    expect(r.draft ?? null).toBeNull();
  });
});

describe("checker v50: Excel placeholder chủ thể lân cận ngoài họ builder 50", () => {
  it.each([
    "chợ làng chưa báo giá",
    "chợ xã chờ báo giá",
    "chợ tỉnh chưa báo giá",
    "chợ ven đô chờ báo giá",
    "chợ ngoại ô chưa báo giá",
    "chợ nội thành chờ báo giá",
    "chợ ven biển chưa báo giá",
    "chợ biên giới chờ báo giá",
    "chợ miền núi chưa báo giá",
    "bulk depot chờ báo giá",
    "rural market pending price",
    "suburban market awaiting price",
    "neighborhood market pending quotation",
    "downtown store awaiting price",
    "uptown shop pending price",
    "membership store awaiting quotation",
    "warehouse outlet pending price",
    "bulk outlet awaiting price",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview(
      [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ + placeholder chợ làng giữ giá cũ; rác kèm đỏ", () => {
    const pv = buildExcelPreview(
      [head, ["A110", "Pin", "PIN-SSA110", 2, 660000, "chợ làng chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1050000);
    for (const missing of ["chợ làng chưa báo giá 123", "rural market pending price abc", "bulk depot pending quotation đẹp"]) {
      const bad = buildExcelPreview(
        [head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v50: Excel cột NCC/giá chủ thể lân cận + phân phía bulk depot/chợ làng", () => {
  it.each([
    "Chợ làng", "Chợ xã", "Chợ tỉnh", "Chợ ven đô", "Chợ ngoại ô",
    "Chợ nội thành", "Chợ ven biển", "Chợ biên giới", "Chợ miền núi",
    "Bulk depot", "Rural market", "Suburban market", "Neighborhood market",
    "Downtown store", "Uptown shop", "Membership store", "Warehouse outlet",
    "Bulk outlet",
  ])("cột NCC %s mapping đối chiếu chưa lưu, không bỏ lặng", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
  it.each([
    ["Bulk depot price", "Rural market price"],
    ["Membership store price", "Downtown shop price"],
    ["Giá bulk depot", "Giá chợ làng"],
    ["Warehouse outlet price", "Suburban market price"],
  ])("cột giá %s (thượng nguồn) / %s (hạ nguồn) đúng vốn 210k/giá 450k không đảo", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
  it.each(["Giá chợ xã", "Neighborhood market price", "Uptown store price", "Chợ ven đô price"])(
    "cột giá hạ nguồn %s không bỏ lặng: mapping Giá khách hoặc mơ hồ đối chiếu", (col) => {
      const pv = buildExcelPreview(
        [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", col],
         ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products);
      expect(JSON.stringify(pv.mapping), col).toContain(col);
      expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" "), col)
        .toMatch(/Giá khách|mơ hồ|đối chiếu|không dùng/);
    });
  it("chặn duy nhất + 3 đường Reno 70 cùng SKU", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 70, vốn 630k, giá bán lẻ niêm yết chốt cuối mỗi viên 990k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO70", currentQty: 0, importQty: 2, afterQty: 2, cost: 630000, price: 990000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ làng"],
       ["Oppo Reno 70", "Pin", "PIN-OPRENO70", 2, 630000, "chợ làng chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0], pv.rows[0].issues.join(";")).toMatchObject({ status: "valid", importQty: 2 });
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 70", kind: "pin", sku: "PIN-OPRENO70", existingId: "preno70", importQty: 2, cost: 630000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO70", currentQty: 0, importQty: 2, afterQty: 2, cost: 630000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("checker v50: tiền tố NCC chủ thể lân cận ngoài họ builder 50", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ làng Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ xã Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ ven đô Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ bulk depot Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của rural market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ downtown store Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của membership store Tuấn Anh, đầu vào 42k, bán ra 82k",
  ])("%s -> đúng SKU/SL/tiền, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X100", 10);
  });
  it("nợ NCC chợ làng + SALES tiền tố chặn", () => {
    expect(run("Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền chợ làng Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ làng Tuấn Anh, đầu vào 42k, bán ra 82k", false).ok).toBe(false);
  });
});

describe("checker v50 G: sort SE năm tương lai", () => {
  it("SE2038 sau 29 Pro Max trước 30 (quy ước SE năm Y trước flagship Y-2008); SE2039 hợp lệ", () => {
    const items = [
      pin("a", "PIN-IP30", "30"),
      pin("b", "PIN-IPSE2038", "SE 2038"),
      pin("c", "PIN-IP29PRM", "29 Pro Max"),
    ];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual([
      "PIN-IP29PRM", "PIN-IPSE2038", "PIN-IP30",
    ]);
    expect(linhKienModelRank(pin("d", "PIN-IPSE2039", "SE 2039"))).not.toBe(900);
  });
  it("một implementation + không native import", () => {
    const inv = readFileSync("app/(tabs)/inventory.tsx", "utf8");
    expect(inv).toContain('from "@/lib/linh-kien-sort"');
    expect(inv).toContain("sortLinhKienInPlace(list.slice())");
    expect(readFileSync("lib/linh-kien-sort.ts", "utf8")).not.toMatch(/from "(expo|react-native)/);
  });
});

describe("checker v50 F: kỳ 2027 qua năm động theo todayYmd, số clone khớp money-engine", () => {
  const today = todayYmd();
  const Y = Number(today.slice(0, 4));
  const M = Number(today.slice(5, 7));
  const cash = (id: string, date: string, amount: number, kind: "thu" | "chi" = "thu") =>
    ({ id, kind, amount, method: "tien_mat", date, note: "", category: "khac", rev: 1, createdAt: 1 } as any);
  // Fixture quanh giao thừa: mỗi tháng một số riêng để đối chiếu kỳ.
  const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-15`;
  const dsCash: StoreDataset = { ...ds, cash: [
    cash("t0", today, 1000000),
    cash("d26", ym(Y - 1, 12), 2000000),
    cash("d26c", ym(Y - 1, 12), 300000, "chi"),
    cash("n26", ym(Y - 1, 11), 4000000),
    cash("o26", ym(Y - 1, 10), 8000000),
    cash("j26", ym(Y - 1, 6), 16000000),
    cash("j25", ym(Y - 2, 12), 32000000),
  ] };
  const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;
  const sumMonths = (months: Array<[number, number]>) => {
    let thu = 0, chi = 0;
    for (const [y, m] of months) {
      const c = computeCashbookSummary(dsCash.orders, dsCash.tickets, dsCash.cash, { year: y, month: m }, "collect");
      thu += c.thu; chi += c.chiCash;
    }
    return { thu, chi };
  };
  const range = (y: number, m1: number, m2: number): Array<[number, number]> =>
    Array.from({ length: m2 - m1 + 1 }, (_, i) => [y, m1 + i] as [number, number]);

  it("tháng này / tháng trước qua năm đúng tháng lịch, tiền vào két khớp từng đồng", () => {
    const cur = sumMonths([[Y, M]]);
    const r = run("tháng này thu bao nhiêu", true, dsCash);
    expect(r.answer, r.answer).toMatch(/tháng làm việc|tiền vào két/i);
    expect(r.answer).toContain(`tiền vào két thu ${vnd(cur.thu)}`);
    expect(r.answer).not.toContain("Ngày gốc");
    const prevY = M === 1 ? Y - 1 : Y;
    const prevM = M === 1 ? 12 : M - 1;
    const prev = sumMonths([[prevY, prevM]]);
    const rp = run("tháng trước thu bao nhiêu", true, dsCash);
    expect(rp.answer, rp.answer).toContain(`tiền vào két thu ${vnd(prev.thu)}`);
    expect(rp.answer).toContain(`chi ${vnd(prev.chi)}`);
  });
  it("quý này / quý trước qua năm cộng đúng 3 tháng quý lịch", () => {
    const q = Math.floor((M - 1) / 3);
    const cur = sumMonths(range(Y, q * 3 + 1, q * 3 + 3));
    const r = run("quý này thu bao nhiêu", true, dsCash);
    expect(r.answer, r.answer).toContain(`tiền vào két thu ${vnd(cur.thu)}`);
    const pq = q === 0 ? 3 : q - 1;
    const py = q === 0 ? Y - 1 : Y;
    const prev = sumMonths(range(py, pq * 3 + 1, pq * 3 + 3));
    const rp = run("quý trước thu bao nhiêu", true, dsCash);
    expect(rp.answer, rp.answer).toContain(`tiền vào két thu ${vnd(prev.thu)}`);
    expect(rp.answer).toContain(`chi ${vnd(prev.chi)}`);
  });
  it("nửa năm này / nửa năm trước qua năm cộng đúng 6 tháng", () => {
    const h = M <= 6 ? 0 : 1;
    const cur = sumMonths(range(Y, h * 6 + 1, h * 6 + 6));
    const r = run("nửa năm này thu bao nhiêu", true, dsCash);
    expect(r.answer, r.answer).toContain(`tiền vào két thu ${vnd(cur.thu)}`);
    const prev = h === 0 ? sumMonths(range(Y - 1, 7, 12)) : sumMonths(range(Y, 1, 6));
    const rp = run("nửa năm trước thu bao nhiêu", true, dsCash);
    expect(rp.answer, rp.answer).toContain(`tiền vào két thu ${vnd(prev.thu)}`);
    expect(rp.answer).toContain(`chi ${vnd(prev.chi)}`);
  });
  it("hai quý cuối năm ngoái = 07–12 năm ngoái; hai quý đầu năm nay = 01–06 năm nay; năm ngoái/năm nay", () => {
    const last = sumMonths(range(Y - 1, 7, 12));
    const r = run("hai quý cuối năm ngoái thu bao nhiêu", true, dsCash);
    expect(r.answer, r.answer).toContain(`tiền vào két thu ${vnd(last.thu)}`);
    expect(r.answer).toContain(`chi ${vnd(last.chi)}`);
    expect(r.answer).not.toContain(vnd(32000000));
    const first = sumMonths(range(Y, 1, 6));
    const rf = run("hai quý đầu năm nay thu bao nhiêu", true, dsCash);
    expect(rf.answer, rf.answer).toContain(`tiền vào két thu ${vnd(first.thu)}`);
    const yLast = sumMonths(range(Y - 1, 1, 12));
    const ry = run("năm ngoái thu bao nhiêu", true, dsCash);
    expect(ry.answer, ry.answer).toContain(`tiền vào két thu ${vnd(yLast.thu)}`);
    const yCur = sumMonths(range(Y, 1, 12));
    const rc = run("năm nay thu bao nhiêu", true, dsCash);
    expect(rc.answer, rc.answer).toContain(`tiền vào két thu ${vnd(yCur.thu)}`);
  });
  it("từ đầu năm đến nay = 01/năm nay đến tháng này, không unknown rỗng qua năm", () => {
    const cur = sumMonths(range(Y, 1, M));
    const r = run("doanh thu từ đầu năm đến nay", true, dsCash);
    expect(r.answer, r.answer).toContain(`01/${Y}`);
    expect(r.answer).toMatch(/tháng làm việc|tiền vào két/i);
    expect(r.answer).toContain(`tiền vào két thu ${vnd(cur.thu)}`);
  });
  it.each([
    "tháng này lời bao nhiêu",
    "quý này lời bao nhiêu",
    "nửa năm này lời bao nhiêu",
    "hai quý cuối năm ngoái lời bao nhiêu",
    "năm nay lời bao nhiêu",
  ])("%s -> nhãn mới, không Ngày gốc, không unknown rỗng", (q) => {
    const r = run(q, true, dsCash);
    expect(r.answer, q).not.toContain("Ngày gốc");
    expect(r.answer, q).toMatch(/tháng làm việc|tiền vào két|lời ròng sau chi/i);
  });
  it("SALES kỳ 2027 không lộ vốn/lời; ý hai + thu nợ + quý gần nhất không vào báo cáo lặng", () => {
    for (const q of ["tháng này lời bao nhiêu", "quý này lời bao nhiêu", "nửa năm trước lời bao nhiêu"]) {
      const r = run(q, false, dsCash);
      expect(r.answer, q).not.toMatch(/vốn|giá gốc|lời ròng sau chi \d/i);
    }
    expect(run("tháng này thu bao nhiêu rồi nhập kho 2 pin XS, vốn 210k", true, dsCash).ok).toBe(false);
    expect(run("tháng này thu nợ bao nhiêu", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    expect(run("tháng này thu tiền khách Lan 200k", true, dsCash).answer).not.toMatch(/tháng làm việc/);
    const near = run("hai quý gần nhất thu bao nhiêu", true, dsCash);
    expect(near.answer).not.toMatch(/tiền vào két thu \d/);
  });
});
