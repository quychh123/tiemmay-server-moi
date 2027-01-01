// CHECKER ĐỘC LẬP VÒNG 51 — probe ĐỐI KHÁNG MỚI ngoài builder 51.
// Chủ thể địa lý lân cận NGOÀI họ builder 51 (chợ bán đảo/đồng quê/
// miền đông/miền tây/trung du/duyên hải/ven rừng/ven đồi/thung lũng/
// ven cảng/bến xe/ga tàu/ven kênh + EN seaside/coastal/border/
// mountain/riverside/lakeside/harbor/port/valley/highland/lowland/
// peninsula/delta/frontier/remote/island/countryside market-store-
// shop) cả placeholder Excel + cột NCC/giá + tiền tố câu lệnh; thượng
// nguồn lân cận (membership depot/outlet, supply depot, logistics
// hub, distribution outlet, wholesale outlet, trade depot, cargo
// hub, freight terminal, import depot, bonded warehouse) = Giá gốc
// vs hạ nguồn = Giá khách; catalog series mới; sort SE2040; nhãn đuôi.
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
  pin("pa120", "PIN-SSA120", "A120", 690000, 1090000, 1),
  pin("preno80", "PIN-OPRENO80", "Reno 80", 640000, 0, 0),
  pin("pv140", "PIN-VVV140", "V140", 620000, 990000, 2),
  P({ id: "dayx100", sku: "PK-X100", name: "Dây X100", kind: "phu_kien", cost: 42000, price: 82000, qty: 10 }),
];
const ds: StoreDataset = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
const run = (cmd: string, admin = true, d: StoreDataset = ds) =>
  parseRobotCommand(cmd, { dataset: d, isAdmin: admin, period: { year: Number(todayYmd().slice(0, 4)), month: Number(todayYmd().slice(5, 7)) } }) as any;
const head = ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách"];

describe("checker v51: catalog series mới + SALES", () => {
  it.each([
    ["Nhập kho 2 pin Samsung Galaxy A120, vốn 690k", "PIN-SSA120"],
    ["Nhập kho 2 pin Oppo Reno 80, vốn 640k", "PIN-OPRENO80"],
    ["Nhập kho 2 pin Vivo V140, vốn 620k", "PIN-VVV140"],
  ])("%s -> %s không tự sinh trùng", (cmd, sku) => {
    const r = run(cmd);
    expect(r.ok, `${cmd} :: ${r.answer}`).toBe(true);
    expect(r.draft?.sku).toBe(sku);
    expect(r.draft?.existingProductId).toBeTruthy();
  });
  it("subset không lặng; SALES không vốn/không nhập", () => {
    const r = run("Nhập kho 2 pin Samsung Galaxy A12, vốn 690k");
    expect(r.draft?.existingProductId ? r.draft.sku : "").not.toBe("PIN-SSA120");
    const s = run("Giá pin Samsung Galaxy A120 bao nhiêu", false);
    expect(s.answer).toContain("PIN-SSA120");
    expect(s.answer).not.toContain("690.000");
    expect(run("Nhập kho 2 pin Oppo Reno 80, vốn 640k", false).ok).toBe(false);
  });
});

describe("checker v51: Excel placeholder chủ thể địa lý lân cận ngoài họ builder 51", () => {
  it.each([
    "chợ bán đảo chưa báo giá",
    "chợ đồng quê chờ báo giá",
    "chợ miền đông chưa báo giá",
    "chợ miền tây chờ báo giá",
    "chợ trung du chưa báo giá",
    "chợ duyên hải chờ báo giá",
    "chợ ven rừng chưa báo giá",
    "chợ thung lũng chờ báo giá",
    "chợ ven cảng chưa báo giá",
    "chợ bến xe chờ báo giá",
    "chợ ga tàu chưa báo giá",
    "chợ ven kênh chờ báo giá",
    "seaside market pending price",
    "coastal market awaiting price",
    "border market pending quotation",
    "mountain market awaiting quotation",
    "riverside store pending price",
    "lakeside shop awaiting price",
    "harbor store pending price",
    "port shop awaiting price",
    "valley market pending price",
    "highland market awaiting price",
    "peninsula shop pending price",
    "delta market awaiting price",
    "frontier store pending price",
    "remote market awaiting price",
    "island shop pending price",
    "countryside store awaiting price",
    "membership depot pending price",
    "supply depot awaiting price",
    "logistics hub pending quotation",
    "wholesale outlet awaiting price",
  ])("giá khách %s = thiếu giá vàng đúng câu, mã mới trống", (missing) => {
    const pv = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
    expect(pv.rows[0].status, `${missing} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(0);
  });
  it("SKU cũ giữ giá; rác kèm số/chữ lạ đỏ plan rỗng", () => {
    const pv = buildExcelPreview([head, ["A120", "Pin", "PIN-SSA120", 2, 690000, "chợ bán đảo chưa báo giá"]], products);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(planExcelImport(pv, products, { updatePrice: true })[0]?.price).toBe(1090000);
    for (const missing of ["chợ bán đảo chưa báo giá 0901234567", "seaside market pending price đẹp", "supply depot pending 450k"]) {
      const bad = buildExcelPreview([head, ["Pin 16", "Pin", "PIN-IP16", 2, 320000, missing]], products);
      expect(bad.rows[0].status, `${missing} :: ${bad.rows[0].issues.join(";")}`).toBe("error");
      expect(planExcelImport(bad, products, { updatePrice: true })).toHaveLength(0);
    }
  });
});

describe("checker v51: Excel cột NCC chủ thể lân cận không bỏ lặng", () => {
  it.each([
    "Chợ bán đảo", "Chợ đồng quê", "Chợ miền đông", "Chợ trung du",
    "Chợ duyên hải", "Chợ ven rừng", "Chợ thung lũng", "Chợ ven cảng",
    "Chợ bến xe", "Chợ ga tàu", "Seaside market", "Coastal market",
    "Border market", "Mountain market", "Riverside store", "Lakeside shop",
    "Harbor store", "Port shop", "Valley market", "Highland market",
    "Delta market", "Frontier store", "Remote market", "Island shop",
    "Membership depot", "Membership outlet", "Supply depot", "Logistics hub",
    "Distribution outlet", "Wholesale outlet", "Trade depot", "Cargo hub",
    "Freight terminal", "Import depot", "Bonded warehouse",
  ])("cột NCC %s mapping đối chiếu chưa lưu", (nccCol) => {
    const pv = expectSupplierCol([["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", nccCol],
       ["XS", "Pin", "PIN-IPXS", 2, 210000, 450000, "Tuấn Anh"]], products, nccCol);
    expect(pv.rows[0].status, `${nccCol} :: ${pv.rows[0].issues.join(";")}`).toBe("valid");
    expect(JSON.stringify(pv.mapping), nccCol).toContain(nccCol);
    expect(JSON.stringify(pv.mapping) + pv.rows[0].issues.join(" ")).toMatch(/chưa lưu|đối chiếu/);
  });
});

describe("checker v51: Excel cột giá phân phía thượng/hạ nguồn lân cận", () => {
  it.each([
    ["Membership depot price", "Seaside market price"],
    ["Supply depot price", "Coastal market price"],
    ["Logistics hub price", "Border market price"],
    ["Distribution outlet price", "Mountain market price"],
    ["Wholesale outlet price", "Riverside store price"],
    ["Trade depot price", "Harbor store price"],
    ["Cargo hub price", "Valley market price"],
    ["Freight terminal price", "Highland market price"],
    ["Import depot price", "Delta market price"],
    ["Bonded warehouse price", "Frontier store price"],
    ["Giá membership depot", "Giá chợ bán đảo"],
    ["Giá supply depot", "Giá chợ đồng quê"],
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

describe("checker v51: tiền tố NCC chủ thể lân cận + nợ/SALES chặn", () => {
  it.each([
    "Nhập kho 10 dây X100, lấy từ chợ bán đảo Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của chợ đồng quê Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do chợ ven cảng Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ seaside market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của coastal market Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, lấy từ membership depot Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, hàng của supply depot Tuấn Anh, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, do logistics hub Tuấn Anh giao, đầu vào 42k, bán ra 82k",
    "Nhập kho 10 dây X100, mua từ wholesale outlet Tuấn Anh, đầu vào 42k, bán ra 82k",
  ])("%s -> đúng SKU/SL, NCC ghi nhận chưa lưu", (cmd) => {
    const r = run(cmd);
    expectSubjectCmd(r, cmd, "PK-X100", 10);
  });
  it("nợ chủ thể lân cận + SALES + ý hai chặn", () => {
    expect(run("Nhập kho 10 dây X100 đầu vào 42k bán ra 82k, còn thiếu tiền chợ bán đảo Tuấn Anh").ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ bán đảo Tuấn Anh, đầu vào 42k, bán ra 82k", false).ok).toBe(false);
    expect(run("Nhập kho 10 dây X100, lấy từ chợ bán đảo Tuấn Anh, đầu vào 42k, bán ra 82k rồi bán 1 dây X100").ok).toBe(false);
  });
});

describe("checker v51: chặn duy nhất + 3 đường cùng SKU + sort SE2040", () => {
  it("chặn duy nhất B; 3 đường Reno 80", () => {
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
    const cmd = run("Nhập kho 2 pin Oppo Reno 80, vốn 640k");
    expect(cmd.ok, cmd.answer).toBe(true);
    expect(cmd.draft?.preview).toMatchObject({ sku: "PIN-OPRENO80", importQty: 2, cost: 640000 });
    const pv = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá gốc", "Giá khách", "Chợ bán đảo"],
       ["Oppo Reno 80", "Pin", "PIN-OPRENO80", 2, 640000, "chợ bán đảo chưa báo giá", "Tuấn Anh"]], products, { 4: "cost", 5: "price", 6: "supplier" } as any);
    expect(pv.rows[0].status, pv.rows[0].issues.join(";")).toBe("valid");
    expect(pv.rows[0].warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    const form = validateImportRow({ name: "Oppo Reno 80", kind: "pin", sku: "PIN-OPRENO80", existingId: "preno80", importQty: 2, cost: 640000, price: null } as any, products);
    expect(form).toMatchObject({ sku: "PIN-OPRENO80", importQty: 2, cost: 640000 });
    expect(form.warnings).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(JSON.stringify(products)).toBe(before);
  });
  it("SE2040 sau 31 Pro Max trước 32; SE2041 hợp lệ", () => {
    const items = [pin("a", "PIN-IP32", "32"), pin("b", "PIN-IPSE2040", "SE 2040"), pin("c", "PIN-IP31PRM", "31 Pro Max")];
    expect(sortLinhKienInPlace(items.slice()).map((p) => p.sku)).toEqual(["PIN-IP31PRM", "PIN-IPSE2040", "PIN-IP32"]);
    expect(linhKienModelRank(pin("d", "PIN-IPSE2041", "SE 2041"))).not.toBe(900);
  });
});
