// CHECKER ĐỘC LẬP VÒNG 54 — probe ĐỐI KHÁNG MỚI ngoài builder 54.
// Chủ thể lân cận NGOÀI họ builder 54: hạ nguồn VN chợ bến phà/cầu gỗ/
// bờ ruộng/ven đê/mé sông/lề đường/vỉa hè/gốc sung/triền đồi/bãi đá/
// chân đồi/đầu dốc + EN dockside/waterside/shoreline/boardwalk/
// promenade/esplanade/grassland/woodland; thượng nguồn intermodal
// terminal/transshipment hub/cross-dock/freight-goods-cargo station/
// inland terminal/air cargo terminal/kho bảo thuế-chuyển tải-hàng lẻ/
// bãi trung chuyển-sang hàng/cảng container/ga liên vận/trạm cân hàng
// = Giá gốc vs hạ nguồn = Giá khách; catalog A160/Reno 110/V170; SE2082/2092.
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
  pin("pa160", "PIN-SSA160", "A160", 740000, 1140000, 1),
  pin("preno110", "PIN-OPRENO110", "Reno 110", 690000, 0, 0),
  pin("pv170", "PIN-VVV170", "V170", 670000, 1040000, 2),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v54: catalog series mới + SALES", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A160, vốn 740k", "PIN-SSA160"],
    ["Nhập kho 2 pin Oppo Reno 110, vốn 690k", "PIN-OPRENO110"],
    ["Nhập kho 2 pin Vivo V170, vốn 670k", "PIN-VVV170"],
  ])("%s -> %s không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset không lặng; SALES không vốn/không nhập", () => {
    const r = run("Nhập kho 2 pin Samsung Galaxy A16, vốn 740k");
    expect(r.draft?.existingProductId ? r.draft.sku : "").not.toBe("PIN-SSA160");
    const s = run("Giá pin Samsung Galaxy A160 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSA160");
    expect(s.answer).not.toContain("740.000");
    expect(run("Nhập kho 2 pin Oppo Reno 110, vốn 690k", false).ok).toBe(false);
  });
});

describe("checker v54: Excel placeholder chủ thể lân cận ngoài họ builder 54", () => {
  it.each([
    "chợ bến phà chưa báo giá",
    "chợ cầu gỗ chờ báo giá",
    "chợ bờ ruộng chưa báo giá",
    "chợ ven đê chờ báo giá",
    "chợ mé sông chưa báo giá",
    "chợ lề đường chờ báo giá",
    "chợ vỉa hè chưa báo giá",
    "chợ gốc sung chờ báo giá",
    "chợ triền đồi chưa báo giá",
    "chợ bãi đá chờ báo giá",
    "chợ chân đồi chưa báo giá",
    "chợ đầu dốc chờ báo giá",
    "dockside market pending price",
    "waterside store awaiting price",
    "shoreline shop pending quotation",
    "boardwalk market awaiting quotation",
    "promenade store pending price",
    "esplanade shop awaiting price",
    "grassland market pending price",
    "woodland store awaiting price",
    "intermodal terminal pending price",
    "transshipment hub awaiting price",
    "cross-dock pending quotation",
    "freight station awaiting quotation",
    "goods station pending price",
    "cargo station awaiting price",
    "inland terminal pending price",
    "air cargo terminal awaiting price",
    "kho bảo thuế chờ báo giá",
    "kho chuyển tải chưa báo giá",
    "bãi trung chuyển chờ báo giá",
    "cảng container chưa báo giá",
    "ga liên vận chờ báo giá",
    "trạm cân hàng chưa báo giá",
    "kho hàng lẻ chờ báo giá",
    "bãi sang hàng chưa báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giữ giá; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    const pv = buildExcelPreview([head, ["A160", "Pin", "PIN-SSA160", 2, 740000, "chợ bến phà chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1140000);
    for (const missing of ["chợ bến phà chưa báo giá 0901234567", "dockside market pending price đẹp", "intermodal terminal pending 450k"]) {
      const bad = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v54: Excel cột NCC chủ thể lân cận không bỏ lặng", () => {
  it.each([
    "Chợ bến phà",
    "Chợ cầu gỗ",
    "Chợ bờ ruộng",
    "Chợ ven đê",
    "Chợ mé sông",
    "Chợ lề đường",
    "Chợ vỉa hè",
    "Chợ gốc sung",
    "Dockside market",
    "Waterside store",
    "Shoreline shop",
    "Boardwalk market",
    "Promenade store",
    "Esplanade shop",
    "Grassland market",
    "Woodland store",
    "Intermodal terminal",
    "Transshipment hub",
    "Cross-dock",
    "Freight station",
    "Goods station",
    "Cargo station",
    "Inland terminal",
    "Air cargo terminal",
    "Kho bảo thuế",
    "Kho chuyển tải",
    "Bãi trung chuyển",
    "Cảng container",
    "Ga liên vận",
    "Trạm cân hàng",
    "Kho hàng lẻ",
    "Bãi sang hàng",
  ])("cột NCC %s mapping đối chiếu chưa lưu", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
});

describe("checker v54: Excel cột giá phân phía thượng/hạ nguồn lân cận", () => {
  it.each([
    ["Intermodal terminal price", "Dockside market price"],
    ["Transshipment hub price", "Waterside store price"],
    ["Cross-dock price", "Shoreline shop price"],
    ["Freight station price", "Boardwalk market price"],
    ["Goods station price", "Promenade store price"],
    ["Cargo station price", "Esplanade shop price"],
    ["Inland terminal price", "Grassland market price"],
    ["Air cargo terminal price", "Woodland store price"],
    ["Giá kho bảo thuế", "Giá chợ bến phà"],
    ["Giá cảng container", "Giá chợ cầu gỗ"],
    ["Giá ga liên vận", "Giá chợ bờ ruộng"],
    ["Giá trạm cân hàng", "Giá chợ ven đê"],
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

describe("checker v54: tiền tố NCC chủ thể lân cận + nợ/SALES chặn", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ bến phà Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ cầu gỗ Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ bờ ruộng Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ dockside market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của waterside store Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ intermodal terminal Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của transshipment hub Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do kho bảo thuế Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, mua từ cảng container Tuấn Anh, đầu vào 42k, bán ra 82k",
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

describe("checker v54: chặn duy nhất + 3 đường cùng SKU + sort SE năm xa", () => {
  it("chặn duy nhất B; 3 đường Reno 110", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 110, vốn 690k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO110", importQty: 2, cost: 690000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ bến phà"],
       ["Oppo Reno 110", "Pin", "PIN-OPRENO110", 2, 690000, "chợ bến phà chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 110", kind: "pin", sku: "PIN-OPRENO110", existingId: "preno110", importQty: 2, cost: 690000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO110", importQty: 2, cost: 690000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SE2082 sau 73 Pro Max trước 74; SE2092 sau 83 Pro Max trước 84", () => {
    const items = [pin("a", "PIN-IP74", "74"), pin("b", "PIN-IPSE2082", "SE 2082"), pin("c", "PIN-IP73PRM", "73 Pro Max")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual(["PIN-IP73PRM", "PIN-IPSE2082", "PIN-IP74"]);
    const items2 = [pin("d", "PIN-IP84", "84"), pin("e", "PIN-IPSE2092", "SE 2092"), pin("f", "PIN-IP83PRM", "83 Pro Max")];
    expect(sortLinhKienInPlace(items2.slice()).map((p) => p.sku)).toEqual(["PIN-IP83PRM", "PIN-IPSE2092", "PIN-IP84"]);
    expect(linhKienModelRank(pin("g", "PIN-IPSE2092", "SE 2092"))).not.toBe(900);
  });
});
