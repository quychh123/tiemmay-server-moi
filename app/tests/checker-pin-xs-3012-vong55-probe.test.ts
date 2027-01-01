// CHECKER ĐỘC LẬP VÒNG 55 — probe ĐỐI KHÁNG MỚI ngoài builder 55.
// Chủ thể lân cận NGOÀI họ builder 55: hạ nguồn VN chợ cầu treo/ven hồ/
// bờ đê/xóm chài/ven phá/cửa biển/bãi ngang/gò cao/đồi cát/thung sâu/
// ven vịnh/bờ kênh + EN harborside/bayside/seafront/riverfront/lakefront/
// oceanfront/beachfront/cliffside/hillside/mountainside/roadside/trackside;
// thượng nguồn rail freight terminal/container terminal/bulk terminal/
// logistics terminal/freight yard/cargo yard/distribution terminal/
// consolidation centre/cross-docking facility/bonded terminal/customs
// warehouse/bonded depot + VN bãi tập kết/kho tập kết/điểm tập kết/
// trạm tập kết/kho trung gian/bãi điều phối/trung tâm điều phối/kho điều
// phối = Giá gốc vs hạ nguồn = Giá khách; catalog A170/Reno 120/V180;
// SE2102/2112.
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
  pin("pa170", "PIN-SSA170", "A170", 760000, 1180000, 1),
  pin("preno120", "PIN-OPRENO120", "Reno 120", 710000, 0, 0),
  pin("pv180", "PIN-VVV180", "V180", 690000, 1080000, 2),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v55: catalog series mới + SALES", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A170, vốn 760k", "PIN-SSA170"],
    ["Nhập kho 2 pin Oppo Reno 120, vốn 710k", "PIN-OPRENO120"],
    ["Nhập kho 2 pin Vivo V180, vốn 690k", "PIN-VVV180"],
  ])("%s -> %s không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset không lặng; SALES không vốn/không nhập", () => {
    const r = run("Nhập kho 2 pin Samsung Galaxy A17, vốn 760k");
    expect(r.draft?.existingProductId ? r.draft.sku : "").not.toBe("PIN-SSA170");
    const s = run("Giá pin Samsung Galaxy A170 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSA170");
    expect(s.answer).not.toContain("760.000");
    expect(run("Nhập kho 2 pin Oppo Reno 120, vốn 710k", false).ok).toBe(false);
  });
});

describe("checker v55: Excel placeholder chủ thể lân cận ngoài họ builder 55", () => {
  it.each([
    "chợ cầu treo chưa báo giá",
    "chợ ven hồ chờ báo giá",
    "chợ bờ đê chưa báo giá",
    "chợ xóm chài chờ báo giá",
    "chợ ven phá chưa báo giá",
    "chợ cửa biển chờ báo giá",
    "chợ bãi ngang chưa báo giá",
    "chợ gò cao chờ báo giá",
    "chợ đồi cát chưa báo giá",
    "chợ thung sâu chờ báo giá",
    "chợ ven vịnh chưa báo giá",
    "chợ bờ kênh chờ báo giá",
    "harborside market pending price",
    "bayside store awaiting price",
    "seafront shop pending quotation",
    "riverfront market awaiting quotation",
    "lakefront store pending price",
    "oceanfront shop awaiting price",
    "beachfront market pending price",
    "cliffside store awaiting price",
    "hillside market pending price",
    "mountainside shop awaiting price",
    "roadside market pending quotation",
    "trackside store awaiting quotation",
    "rail freight terminal pending price",
    "container terminal awaiting price",
    "bulk terminal pending quotation",
    "logistics terminal awaiting quotation",
    "freight yard pending price",
    "cargo yard awaiting price",
    "distribution terminal pending price",
    "consolidation centre awaiting price",
    "cross-docking facility pending price",
    "bonded terminal awaiting price",
    "customs warehouse pending price",
    "bonded depot awaiting price",
    "bãi tập kết chờ báo giá",
    "kho tập kết chưa báo giá",
    "điểm tập kết chờ báo giá",
    "trạm tập kết chưa báo giá",
    "kho trung gian chờ báo giá",
    "bãi điều phối chưa báo giá",
    "trung tâm điều phối chờ báo giá",
    "kho điều phối chưa báo giá",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giữ giá; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    const pv = buildExcelPreview([head, ["A170", "Pin", "PIN-SSA170", 2, 760000, "chợ cầu treo chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1180000);
    for (const missing of ["chợ cầu treo chưa báo giá 0901234567", "harborside market pending price đẹp", "rail freight terminal pending 450k"]) {
      const bad = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v55: Excel cột NCC chủ thể lân cận không bỏ lặng", () => {
  it.each([
    "Chợ cầu treo",
    "Chợ ven hồ",
    "Chợ bờ đê",
    "Chợ xóm chài",
    "Chợ ven phá",
    "Chợ cửa biển",
    "Chợ bãi ngang",
    "Chợ gò cao",
    "Harborside market",
    "Bayside store",
    "Seafront shop",
    "Riverfront market",
    "Lakefront store",
    "Oceanfront shop",
    "Beachfront market",
    "Cliffside store",
    "Hillside market",
    "Mountainside shop",
    "Roadside market",
    "Trackside store",
    "Rail freight terminal",
    "Container terminal",
    "Bulk terminal",
    "Logistics terminal",
    "Freight yard",
    "Cargo yard",
    "Distribution terminal",
    "Consolidation centre",
    "Cross-docking facility",
    "Bonded terminal",
    "Customs warehouse",
    "Bonded depot",
    "Bãi tập kết",
    "Kho tập kết",
    "Điểm tập kết",
    "Trạm tập kết",
    "Kho trung gian",
    "Bãi điều phối",
    "Trung tâm điều phối",
    "Kho điều phối",
  ])("cột NCC %s mapping đối chiếu chưa lưu", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
});

describe("checker v55: Excel cột giá phân phía thượng/hạ nguồn lân cận", () => {
  it.each([
    ["Rail freight terminal price", "Harborside market price"],
    ["Container terminal price", "Bayside store price"],
    ["Bulk terminal price", "Seafront shop price"],
    ["Logistics terminal price", "Riverfront market price"],
    ["Freight yard price", "Lakefront store price"],
    ["Cargo yard price", "Oceanfront shop price"],
    ["Distribution terminal price", "Beachfront market price"],
    ["Consolidation centre price", "Cliffside store price"],
    ["Cross-docking facility price", "Hillside market price"],
    ["Bonded terminal price", "Mountainside shop price"],
    ["Customs warehouse price", "Roadside market price"],
    ["Bonded depot price", "Trackside store price"],
    ["Giá bãi tập kết", "Giá chợ cầu treo"],
    ["Giá kho tập kết", "Giá chợ ven hồ"],
    ["Giá kho trung gian", "Giá chợ bờ đê"],
    ["Giá trung tâm điều phối", "Giá chợ xóm chài"],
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

describe("checker v55: tiền tố NCC chủ thể lân cận + nợ/SALES chặn", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ cầu treo Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ ven hồ Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ bờ đê Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ harborside market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của bayside store Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ rail freight terminal Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của container terminal Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do bãi tập kết Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, mua từ kho trung gian Tuấn Anh, đầu vào 42k, bán ra 82k",
  ])("%s -> đúng SKU/SL, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X100", 10);
  });
  it("nợ chủ thể lân cận + SALES + ý hai chặn", () => {
    expect(run("Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền chợ cầu treo Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ cầu treo Tuấn Anh, đầu vào 42k, bán ra 82k", false).ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ cầu treo Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });
});

describe("checker v55: chặn duy nhất + 3 đường cùng SKU + sort SE năm xa", () => {
  it("chặn duy nhất B; 3 đường Reno 120", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 120, vốn 710k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO120", importQty: 2, cost: 710000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ cầu treo"],
       ["Oppo Reno 120", "Pin", "PIN-OPRENO120", 2, 710000, "chợ cầu treo chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 120", kind: "pin", sku: "PIN-OPRENO120", existingId: "preno120", importQty: 2, cost: 710000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO120", importQty: 2, cost: 710000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SE2102 sau 93 Pro Max trước 94; SE2112 sau 103 Pro Max trước 104", () => {
    const items = [pin("a", "PIN-IP94", "94"), pin("b", "PIN-IPSE2102", "SE 2102"), pin("c", "PIN-IP93PRM", "93 Pro Max")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual(["PIN-IP93PRM", "PIN-IPSE2102", "PIN-IP94"]);
    const items2 = [pin("d", "PIN-IP104", "104"), pin("e", "PIN-IPSE2112", "SE 2112"), pin("f", "PIN-IP103PRM", "103 Pro Max")];
    expect(sortLinhKienInPlace(items2.slice()).map((p) => p.sku)).toEqual(["PIN-IP103PRM", "PIN-IPSE2112", "PIN-IP104"]);
    expect(linhKienModelRank(pin("g", "PIN-IPSE2112", "SE 2112"))).not.toBe(900);
  });
});
