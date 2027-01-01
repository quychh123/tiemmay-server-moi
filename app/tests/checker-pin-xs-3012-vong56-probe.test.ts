// CHECKER ĐỘC LẬP VÒNG 56 — probe ĐỐI KHÁNG MỚI ngoài builder 56.
// Hạ nguồn VN chợ bến phà/ven bãi/đầu bến/ven đê/bờ bãi/xóm bãi/ven cồn/đầu cồn
// + EN dockside/portside/marina/inlet/lagoon/cove/bayou/soundside;
// thượng nguồn intermodal terminal/freight-cargo-container-logistics depot/
// transfer-transshipment-interchange terminal + VN kho-bãi-trung tâm luân
// chuyển/điểm-trạm-kho-bãi-trung tâm gom hàng = Giá gốc vs hạ nguồn = Giá
// khách; catalog A190/Reno 130/V190; SE2122/SE2100 không trần.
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
  pin("pa190", "PIN-SSA190", "A190", 780000, 1210000, 1),
  pin("preno130", "PIN-OPRENO130", "Reno 130", 730000, 0, 0),
  pin("pv190", "PIN-VVV190", "V190", 700000, 1100000, 2),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v56: catalog series mới + SALES", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A190, vốn 780k", "PIN-SSA190"],
    ["Nhập kho 2 pin Oppo Reno 130, vốn 730k", "PIN-OPRENO130"],
    ["Nhập kho 2 pin Vivo V190, vốn 700k", "PIN-VVV190"],
  ])("%s -> %s không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset không lặng; SALES không vốn/không nhập", () => {
    const r = run("Nhập kho 2 pin Samsung Galaxy A17, vốn 780k");
    expect(r.draft?.existingProductId ? r.draft.sku : "").not.toBe("PIN-SSA190");
    const s = run("Giá pin Samsung Galaxy A190 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSA190");
    expect(s.answer).not.toContain("780.000");
    expect(run("Nhập kho 2 pin Oppo Reno 130, vốn 730k", false).ok).toBe(false);
  });
});

describe("checker v56: Excel placeholder chủ thể lân cận ngoài họ builder 56", () => {
  it.each([
    "chợ bến phà chưa báo giá",
    "chợ ven bãi chờ báo giá",
    "chợ đầu bến chưa báo giá",
    "chợ ven đê chờ báo giá",
    "chợ bờ bãi chưa báo giá",
    "chợ xóm bãi chờ báo giá",
    "chợ ven cồn chưa báo giá",
    "chợ đầu cồn chờ báo giá",
    "dockside market pending price",
    "portside store awaiting price",
    "marina market pending quotation",
    "inlet store awaiting quotation",
    "lagoon market pending price",
    "cove store awaiting price",
    "bayou market pending quotation",
    "soundside store awaiting quotation",
    "intermodal terminal pending price",
    "freight depot awaiting price",
    "cargo depot pending quotation",
    "container depot awaiting quotation",
    "logistics depot pending price",
    "transfer terminal awaiting price",
    "transshipment terminal pending price",
    "interchange terminal awaiting price",
    "kho luân chuyển chờ báo giá",
    "bãi luân chuyển chưa báo giá",
    "trung tâm luân chuyển chờ báo giá",
    "điểm gom hàng chưa báo giá",
    "trạm gom hàng chờ báo giá",
    "kho gom hàng chưa báo giá",
    "bãi gom hàng chờ báo giá",
    "trung tâm gom hàng chưa báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giữ giá; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    const pv = buildExcelPreview([head, ["A190", "Pin", "PIN-SSA190", 2, 780000, "chợ bến phà chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1210000);
    for (const missing of ["chợ bến phà chưa báo giá 0901234567", "dockside market pending price đẹp", "intermodal terminal pending 450k"]) {
      const bad = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v56: Excel cột NCC chủ thể lân cận không bỏ lặng", () => {
  it.each([
    "Chợ bến phà",
    "Chợ ven bãi",
    "Chợ đầu bến",
    "Chợ ven đê",
    "Chợ bờ bãi",
    "Chợ xóm bãi",
    "Chợ ven cồn",
    "Chợ đầu cồn",
    "Dockside market",
    "Portside store",
    "Marina market",
    "Inlet store",
    "Lagoon market",
    "Cove store",
    "Bayou market",
    "Soundside store",
    "Intermodal terminal",
    "Freight depot",
    "Cargo depot",
    "Container depot",
    "Logistics depot",
    "Transfer terminal",
    "Transshipment terminal",
    "Interchange terminal",
    "Kho luân chuyển",
    "Bãi luân chuyển",
    "Trung tâm luân chuyển",
    "Điểm gom hàng",
    "Trạm gom hàng",
    "Kho gom hàng",
    "Bãi gom hàng",
    "Trung tâm gom hàng",
  ])("cột NCC %s mapping đối chiếu chưa lưu", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
});

describe("checker v56: Excel cột giá phân phía thượng/hạ nguồn lân cận", () => {
  it.each([
    ["Intermodal terminal price", "Dockside market price"],
    ["Freight depot price", "Portside store price"],
    ["Cargo depot price", "Marina market price"],
    ["Container depot price", "Inlet store price"],
    ["Logistics depot price", "Lagoon market price"],
    ["Transfer terminal price", "Cove store price"],
    ["Transshipment terminal price", "Bayou market price"],
    ["Interchange terminal price", "Soundside store price"],
    ["Giá kho luân chuyển", "Giá chợ bến phà"],
    ["Giá bãi luân chuyển", "Giá chợ ven bãi"],
    ["Giá trung tâm luân chuyển", "Giá chợ đầu bến"],
    ["Giá điểm gom hàng", "Giá chợ ven đê"],
    ["Giá kho gom hàng", "Giá chợ bờ bãi"],
    ["Giá trung tâm gom hàng", "Giá chợ xóm bãi"],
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

describe("checker v56: tiền tố NCC chủ thể lân cận + nợ/SALES chặn", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ bến phà Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ ven bãi Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ đầu bến Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ dockside market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của portside store Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ intermodal terminal Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của freight depot Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do kho luân chuyển Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, mua từ điểm gom hàng Tuấn Anh, đầu vào 42k, bán ra 82k",
  ])("%s -> đúng SKU/SL, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X100", 10);
  });
  it("nợ chủ thể lân cận + SALES + ý hai chặn", () => {
    expect(run("Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền chợ bến phà Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ bến phà Tuấn Anh, đầu vào 42k, bán ra 82k", false).ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ bến phà Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });
});

describe("checker v56: chặn duy nhất + 3 đường cùng SKU + sort SE năm xa", () => {
  it("chặn duy nhất B; 3 đường Reno 130", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 130, vốn 730k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO130", importQty: 2, cost: 730000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ bến phà"],
       ["Oppo Reno 130", "Pin", "PIN-OPRENO130", 2, 730000, "chợ bến phà chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 130", kind: "pin", sku: "PIN-OPRENO130", existingId: "preno130", importQty: 2, cost: 730000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO130", importQty: 2, cost: 730000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SE2122 sau 113 Pro Max trước 114; SE2100 không trần sau 91 Pro Max trước 92", () => {
    const items = [pin("a", "PIN-IP114", "114"), pin("b", "PIN-IPSE2122", "SE 2122"), pin("c", "PIN-IP113PRM", "113 Pro Max")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual(["PIN-IP113PRM", "PIN-IPSE2122", "PIN-IP114"]);
    const items2 = [pin("d", "PIN-IP92", "92"), pin("e", "PIN-IPSE2100", "SE 2100"), pin("f", "PIN-IP91PRM", "91 Pro Max")];
    expect(sortLinhKienInPlace(items2.slice()).map((p) => p.sku)).toEqual(["PIN-IP91PRM", "PIN-IPSE2100", "PIN-IP92"]);
    expect(linhKienModelRank(pin("g", "PIN-IPSE2122", "SE 2122"))).not.toBe(900);
  });
});
