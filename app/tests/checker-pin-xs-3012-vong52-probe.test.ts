// CHECKER ĐỘC LẬP VÒNG 52 — probe ĐỐI KHÁNG MỚI ngoài builder 52.
// Chủ thể địa lý lân cận NGOÀI họ builder 52 (chợ ven suối/ven đầm/
// cửa sông/nổi/vùng sâu/vùng xa/hải đảo/ven phá + EN creekside/
// streamside/hillside/woodland/marshland/wetland/estuary/plateau/
// canyon/oasis/upland/fjord market-store-shop) cả placeholder Excel
// + cột NCC/giá + tiền tố câu lệnh; thượng nguồn lân cận (inland
// port, dry port, container yard, logistics park, distribution
// park, bonded zone, free trade zone, kho ngoại quan, cảng cạn,
// bãi container) = Giá gốc vs hạ nguồn = Giá khách; catalog series
// mới; sort SE2042/SE2052.
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport } from "../features/ai-bot/excel-import";
import { expectSupplierCol, expectPricePair, expectSubjectCmd } from "./probe-v58-helpers";
import { validateImportRow } from "../lib/import-validator";
import { sortLinhKienInPlace, linhKienModelRank } from "../lib/linh-kien-sort";
import { todayYmd, type Product, type StoreDataset } from "../shared/money-engine";

const P = (o: Partial<Product>): Product => ({
  id: "x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 2, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pin = (id: string, sku: string, name: string, cost = 150000, price = 0, qty = 0) =>
  P({ id, sku, name, kind: "pin", cost, price, qty });
const products: Product[] = [
  pin("pxs", "PIN-IPXS", "XS", 200000),
  pin("pa130", "PIN-SSA130", "A130", 710000, 1110000, 1),
  pin("preno90", "PIN-OPRENO90", "Reno 90", 660000, 0, 0),
  pin("pv150", "PIN-VVV150", "V150", 640000, 1010000, 2),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v52: catalog series mới + SALES", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A130, vốn 710k", "PIN-SSA130"],
    ["Nhập kho 2 pin Oppo Reno 90, vốn 660k", "PIN-OPRENO90"],
    ["Nhập kho 2 pin Vivo V150, vốn 640k", "PIN-VVV150"],
  ])("%s -> %s không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset không lặng; SALES không vốn/không nhập", () => {
    const r = run("Nhập kho 2 pin Samsung Galaxy A13, vốn 710k");
    expect(r.draft?.existingProductId ? r.draft.sku : "").not.toBe("PIN-SSA130");
    const s = run("Giá pin Samsung Galaxy A130 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSA130");
    expect(s.answer).not.toContain("710.000");
    expect(run("Nhập kho 2 pin Oppo Reno 90, vốn 660k", false).ok).toBe(false);
  });
});

describe("checker v52: Excel placeholder chủ thể địa lý/hậu cần lân cận ngoài họ builder 52", () => {
  it.each([
    "chợ ven suối chưa báo giá",
    "chợ ven đầm chờ báo giá",
    "chợ cửa sông chưa báo giá",
    "chợ nổi chờ báo giá",
    "chợ vùng sâu chưa báo giá",
    "chợ vùng xa chờ báo giá",
    "chợ hải đảo chưa báo giá",
    "chợ ven phá chờ báo giá",
    "creekside market pending price",
    "streamside store awaiting price",
    "hillside shop pending quotation",
    "woodland market awaiting quotation",
    "marshland store pending price",
    "wetland shop awaiting price",
    "estuary market pending price",
    "plateau store awaiting price",
    "canyon shop pending price",
    "oasis market awaiting price",
    "upland store pending price",
    "fjord shop awaiting price",
    "inland port pending price",
    "dry port awaiting price",
    "container yard pending quotation",
    "logistics park awaiting quotation",
    "distribution park pending price",
    "bonded zone awaiting price",
    "free trade zone pending price",
    "kho ngoại quan chờ báo giá",
    "cảng cạn chưa báo giá",
    "bãi container chờ báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giữ giá; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    const pv = buildExcelPreview([head, ["A130", "Pin", "PIN-SSA130", 2, 710000, "chợ ven suối chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1110000);
    for (const missing of ["chợ ven suối chưa báo giá 0901234567", "creekside market pending price đẹp", "inland port pending 450k"]) {
      const bad = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v52: Excel cột NCC chủ thể lân cận không bỏ lặng", () => {
  it.each([
    "Chợ ven suối", "Chợ ven đầm", "Chợ cửa sông", "Chợ nổi",
    "Chợ vùng sâu", "Chợ vùng xa", "Chợ hải đảo", "Chợ ven phá",
    "Creekside market", "Streamside store", "Hillside shop", "Woodland market",
    "Marshland store", "Wetland shop", "Estuary market", "Plateau store",
    "Canyon shop", "Oasis market", "Upland store", "Fjord shop",
    "Inland port", "Dry port", "Container yard", "Logistics park",
    "Distribution park", "Bonded zone", "Free trade zone", "Kho ngoại quan",
    "Cảng cạn", "Bãi container",
  ])("cột NCC %s mapping đối chiếu chưa lưu", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
});

describe("checker v52: Excel cột giá phân phía thượng/hạ nguồn lân cận", () => {
  it.each([
    ["Inland port price", "Creekside market price"],
    ["Dry port price", "Hillside shop price"],
    ["Container yard price", "Woodland market price"],
    ["Logistics park price", "Estuary market price"],
    ["Distribution park price", "Plateau store price"],
    ["Bonded zone price", "Oasis market price"],
    ["Free trade zone price", "Upland store price"],
    ["Giá kho ngoại quan", "Giá chợ ven suối"],
    ["Giá cảng cạn", "Giá chợ nổi"],
    ["Giá bãi container", "Giá chợ hải đảo"],
  ])("cột giá %s (thượng) / %s (hạ) đúng vốn 210k/giá 450k không đảo", (costCol, priceCol) => {
    const pv = expectPricePair([["Hàng hóa", "Nhóm", "SKU", "SL nhập", costCol, priceCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000]], products, costCol, priceCol);
    expect(pv.rows[0].status, `${costCol}/${priceCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0])
      .toMatchObject({ qty: 2, cost: 210000, price: 450000 });
    expect(JSON.stringify(pv.mapping)).toContain(costCol);
    expect(JSON.stringify(pv.mapping)).toContain(priceCol);
  });
});

describe("checker v52: tiền tố NCC chủ thể lân cận + nợ/SALES chặn", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ ven suối Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ nổi Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ hải đảo Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ creekside market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của hillside shop Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ inland port Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của logistics park Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do kho ngoại quan Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, mua từ cảng cạn Tuấn Anh, đầu vào 42k, bán ra 82k",
  ])("%s -> đúng SKU/SL, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X100", 10);
  });
  it("nợ chủ thể lân cận + SALES + ý hai chặn", () => {
    expect(run("Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền chợ ven suối Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ ven suối Tuấn Anh, đầu vào 42k, bán ra 82k", false).ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ ven suối Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });
});

describe("checker v52: chặn duy nhất + 3 đường cùng SKU + sort SE năm xa", () => {
  it("chặn duy nhất B; 3 đường Reno 90", () => {
    for (const row of [
      ["", "Pin", "PIN-IPXS", 2, 210000, 450000],
      ["XS", "Pin", "", 2, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", 0, 210000, 450000],
      ["XS", "Pin", "PIN-IPXS", -2, 210000, 450000],
      ["Pin 16", "Pin", "PIN-IP16", 2, "", 450000],
    ]) {
      const pv = buildExcelPreview([head, row], products);
      expect(pv.rows[0].status, row.join("/")).toBe("error");
      expect(planExcelImport(pv, products, { updatePrice: true })).toHaveLength(0);
    }
    const before = JSON.stringify(products);
    const cmd = run("Nhập kho 2 pin Oppo Reno 90, vốn 660k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO90", importQty: 2, cost: 660000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ ven suối"],
       ["Oppo Reno 90", "Pin", "PIN-OPRENO90", 2, 660000, "chợ ven suối chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 90", kind: "pin", sku: "PIN-OPRENO90", existingId: "preno90", importQty: 2, cost: 660000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO90", importQty: 2, cost: 660000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SE2042 sau 33 Pro Max trước 34; SE2052 sau 43 Pro Max trước 44", () => {
    const items = [pin("a", "PIN-IP34", "34"), pin("b", "PIN-IPSE2042", "SE 2042"), pin("c", "PIN-IP33PRM", "33 Pro Max")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual(["PIN-IP33PRM", "PIN-IPSE2042", "PIN-IP34"]);
    const items2 = [pin("d", "PIN-IP44", "44"), pin("e", "PIN-IPSE2052", "SE 2052"), pin("f", "PIN-IP43PRM", "43 Pro Max")];
    expect(sortLinhKienInPlace(items2.slice()).map((p) => p.sku)).toEqual(["PIN-IP43PRM", "PIN-IPSE2052", "PIN-IP44"]);
    expect(linhKienModelRank(pin("g", "PIN-IPSE2052", "SE 2052"))).not.toBe(900);
  });
});
