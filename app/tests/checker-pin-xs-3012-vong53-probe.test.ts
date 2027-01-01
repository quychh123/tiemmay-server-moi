// CHECKER ĐỘC LẬP VÒNG 53 — probe ĐỐI KHÁNG MỚI ngoài builder 53.
// Chủ thể lân cận NGOÀI họ builder 53: hạ nguồn VN chợ đầu cầu/cuối
// làng/ngã ba/bến đò/sân đình/gốc đa/triền đê/bãi bồi + EN quayside/
// wharfside/pierside/beachside/canalside/floodplain/meadow market-
// store-shop; thượng nguồn freight/rail yard, sortation centre,
// customs warehouse, container depot/terminal, seaport, river port,
// truck terminal, kho trung chuyển/gom hàng/phân loại/lạnh, cảng
// sông/biển, ga hàng hóa, trạm trung chuyển = Giá gốc vs hạ nguồn =
// Giá khách; catalog series mới; sort SE2062/SE2072.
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
  pin("pa150", "PIN-SSA150", "A150", 730000, 1130000, 1),
  pin("preno100", "PIN-OPRENO100", "Reno 100", 680000, 0, 0),
  pin("pv160", "PIN-VVV160", "V160", 660000, 1030000, 2),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v53: catalog series mới + SALES", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A150, vốn 730k", "PIN-SSA150"],
    ["Nhập kho 2 pin Oppo Reno 100, vốn 680k", "PIN-OPRENO100"],
    ["Nhập kho 2 pin Vivo V160, vốn 660k", "PIN-VVV160"],
  ])("%s -> %s không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset không lặng; SALES không vốn/không nhập", () => {
    const r = run("Nhập kho 2 pin Samsung Galaxy A15, vốn 730k");
    expect(r.draft?.existingProductId ? r.draft.sku : "").not.toBe("PIN-SSA150");
    const s = run("Giá pin Samsung Galaxy A150 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSA150");
    expect(s.answer).not.toContain("730.000");
    expect(run("Nhập kho 2 pin Oppo Reno 100, vốn 680k", false).ok).toBe(false);
  });
});

describe("checker v53: Excel placeholder chủ thể lân cận ngoài họ builder 53", () => {
  it.each([
    "chợ đầu cầu chưa báo giá",
    "chợ cuối làng chờ báo giá",
    "chợ ngã ba chưa báo giá",
    "chợ bến đò chờ báo giá",
    "chợ sân đình chưa báo giá",
    "chợ gốc đa chờ báo giá",
    "chợ triền đê chưa báo giá",
    "chợ bãi bồi chờ báo giá",
    "quayside market pending price",
    "wharfside store awaiting price",
    "pierside shop pending quotation",
    "beachside market awaiting quotation",
    "canalside store pending price",
    "floodplain shop awaiting price",
    "meadow market pending price",
    "bayside store awaiting price",
    "freight yard pending price",
    "rail yard awaiting price",
    "sortation centre pending quotation",
    "customs warehouse awaiting quotation",
    "container depot pending price",
    "container terminal awaiting price",
    "seaport pending price",
    "river port awaiting price",
    "truck terminal pending quotation",
    "kho trung chuyển chờ báo giá",
    "kho gom hàng chưa báo giá",
    "kho phân loại chờ báo giá",
    "kho lạnh chưa báo giá",
    "cảng sông chờ báo giá",
    "cảng biển chưa báo giá",
    "ga hàng hóa chờ báo giá",
    "trạm trung chuyển chưa báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giữ giá; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    const pv = buildExcelPreview([head, ["A150", "Pin", "PIN-SSA150", 2, 730000, "chợ đầu cầu chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1130000);
    for (const missing of ["chợ đầu cầu chưa báo giá 0901234567", "quayside market pending price đẹp", "freight yard pending 450k"]) {
      const bad = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v53: Excel cột NCC chủ thể lân cận không bỏ lặng", () => {
  it.each([
    "Chợ đầu cầu", "Chợ cuối làng", "Chợ ngã ba", "Chợ bến đò",
    "Chợ sân đình", "Chợ gốc đa", "Chợ triền đê", "Chợ bãi bồi",
    "Quayside market", "Wharfside store", "Pierside shop", "Beachside market",
    "Canalside store", "Floodplain shop", "Meadow market", "Bayside store",
    "Freight yard", "Rail yard", "Sortation centre", "Customs warehouse",
    "Container depot", "Container terminal", "Seaport", "River port",
    "Truck terminal", "Kho trung chuyển", "Kho gom hàng", "Kho phân loại",
    "Kho lạnh", "Cảng sông", "Cảng biển", "Ga hàng hóa", "Trạm trung chuyển",
  ])("cột NCC %s mapping đối chiếu chưa lưu", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
});

describe("checker v53: Excel cột giá phân phía thượng/hạ nguồn lân cận", () => {
  it.each([
    ["Freight yard price", "Quayside market price"],
    ["Rail yard price", "Wharfside store price"],
    ["Sortation centre price", "Pierside shop price"],
    ["Customs warehouse price", "Beachside market price"],
    ["Container depot price", "Canalside store price"],
    ["Container terminal price", "Floodplain shop price"],
    ["Seaport price", "Meadow market price"],
    ["River port price", "Bayside store price"],
    ["Giá kho trung chuyển", "Giá chợ đầu cầu"],
    ["Giá cảng sông", "Giá chợ cuối làng"],
    ["Giá ga hàng hóa", "Giá chợ bến đò"],
    ["Giá trạm trung chuyển", "Giá chợ triền đê"],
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

describe("checker v53: tiền tố NCC chủ thể lân cận + nợ/SALES chặn", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ đầu cầu Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ cuối làng Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ bến đò Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ quayside market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của beachside shop Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ freight yard Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của container depot Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do kho trung chuyển Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, mua từ cảng sông Tuấn Anh, đầu vào 42k, bán ra 82k",
  ])("%s -> đúng SKU/SL, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X100", 10);
  });
  it("nợ chủ thể lân cận + SALES + ý hai chặn", () => {
    expect(run("Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền chợ đầu cầu Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ đầu cầu Tuấn Anh, đầu vào 42k, bán ra 82k", false).ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ đầu cầu Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });
});

describe("checker v53: chặn duy nhất + 3 đường cùng SKU + sort SE năm xa", () => {
  it("chặn duy nhất B; 3 đường Reno 100", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 100, vốn 680k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO100", importQty: 2, cost: 680000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ đầu cầu"],
       ["Oppo Reno 100", "Pin", "PIN-OPRENO100", 2, 680000, "chợ đầu cầu chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 100", kind: "pin", sku: "PIN-OPRENO100", existingId: "preno100", importQty: 2, cost: 680000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO100", importQty: 2, cost: 680000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SE2062 sau 53 Pro Max trước 54; SE2072 sau 63 Pro Max trước 64", () => {
    const items = [pin("a", "PIN-IP54", "54"), pin("b", "PIN-IPSE2062", "SE 2062"), pin("c", "PIN-IP53PRM", "53 Pro Max")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual(["PIN-IP53PRM", "PIN-IPSE2062", "PIN-IP54"]);
    const items2 = [pin("d", "PIN-IP64", "64"), pin("e", "PIN-IPSE2072", "SE 2072"), pin("f", "PIN-IP63PRM", "63 Pro Max")];
    expect(sortLinhKienInPlace(items2.slice()).map((p) => p.sku)).toEqual(["PIN-IP63PRM", "PIN-IPSE2072", "PIN-IP64"]);
    expect(linhKienModelRank(pin("g", "PIN-IPSE2072", "SE 2072"))).not.toBe(900);
  });
});
