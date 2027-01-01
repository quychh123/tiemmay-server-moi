// CHECKER ĐỘC LẬP vòng 59 — probe đối kháng MỚI (input QWERTY/bến/sạp
// ngoài ca builder): unknown/ambiguous hỏi chọn-ánh xạ, SL ghép chữ
// lạ/xuất, trùng SKU/IMEI, cột giá unknown đỏ phương án A, thiếu cột
// thật lấy giá hiện tại, manual không đảo giá, SALES không lộ vốn.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport, type ExcelGrid } from "../features/ai-bot/excel-import";
import { classifyHeader, classifySubjectPhrase } from "../lib/robot-inventory-mapping-core";
import { validateImportRow } from "../lib/import-validator";
import type { Product, StoreDataset } from "../shared/money-engine";

const product = (over: Partial<Product>): Product => ({
  id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 5, status: "trong_kho", rev: 1, createdAt: 1,
  ...over,
});
const products = [
  product({ id: "x100", sku: "PK-X100", name: "Dây X100", cost: 42000, price: 82000, qty: 3 }),
  product({ id: "xs", sku: "PIN-IPXS", name: "XS", kind: "pin", cost: 200000, price: 450000, qty: 4 }),
  product({ id: "new0", sku: "PIN-IP16", name: "16", kind: "pin", cost: 300000, price: 0, qty: 0 }),
];
const dataset: StoreDataset = {
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
};
const admin: RobotContext = { dataset, isAdmin: true, period: { year: 2027, month: 1 } };
const sales: RobotContext = { dataset, isAdmin: false, period: { year: 2027, month: 1 } };
const grid = (headers: string[], ...rows: (string | number)[][]): ExcelGrid => [headers, ...rows];
const BASE = ["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá khách"];
const ROW: (string | number)[] = ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000];

describe("checker59 unknown SL/cột lạ QWERTY hỏi ánh xạ plan []", () => {
  it.each([
    "SL bến QWERTY", "Số lượng sạp QWERTY", "Qty dock QWERTY", "SL nhập bến QWERTY",
    "SL giao QWERTY", "Số lượng thực nhận QWERTY", "Qty received QWERTY dock",
    "SL xuất bến QWERTY", "SL nhập xuất QWERTY", "SL Minh Khang", "Qty QWERTY",
    "Giá quầy QWERTY", "NCC sạp QWERTY", "Cột QWERTY 77", "Wharf QWERTY price",
  ])("cột lạ %j unknown blocking plan []", (h) => {
    expect(classifyHeader(h).state).toBe("unknown");
    const prev = buildExcelPreview(grid([...BASE, h], [...ROW, 7]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.mappingCore.questions.map((q) => q.question).join(" "))
      .toMatch(/ánh xạ thủ công|trường nào|bỏ qua/);
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });
  it("manual SL lạ -> qty khi thiếu SL; qtyAlt/ignore không đổi SL nhập", () => {
    const g = grid(["Hàng hóa", "SKU", "SL bến QWERTY", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 3, 210000, 450000]);
    expect(buildExcelPreview(g, products).mappingCore.blocking).toBe(true);
    const asQty = buildExcelPreview(g, products, { 2: "qty" });
    expect(asQty.rows[0].importQty).toBe(3);
    expect(planExcelImport(asQty, products, { updatePrice: false })).toHaveLength(1);
    for (const m of ["qtyAlt", "ignore"] as const) {
      const p = buildExcelPreview(grid([...BASE, "SL xuất bến QWERTY"], [...ROW, 9]), products, { 5: m });
      expect(p.mappingCore.blocking).toBe(false);
      expect(p.rows[0].importQty).toBe(2);
    }
  });
  it.each(["SL xuất", "SL thực xuất", "SL xuất bán"])("%s qtyAlt đối chiếu không làm SL nhập", (h) => {
    const c = classifyHeader(h);
    expect(c.state).toBe("recognized"); expect(c.field).toBe("qtyAlt");
    const p = buildExcelPreview(grid([...BASE, h], [...ROW, 9]), products);
    expect(p.rows[0].importQty).toBe(2);
  });
});

describe("checker59 ambiguous không tự chọn", () => {
  it.each([
    [["Hàng hóa", "SKU", "Số lượng", "Giá vốn", "Giá gốc", "Giá khách"], ["Pin iPhone XS", "PIN-IPXS", 2, 205000, 210000, 450000]],
    [["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá bán lẻ", "Giá khách"], ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 455000, 450000]],
    [["Hàng hóa", "Tên sản phẩm", "SKU", "Số lượng", "Giá gốc"], ["Pin iPhone XS", "XS", "PIN-IPXS", 2, 210000]],
    [["Hàng hóa", "SKU", "Mã hàng", "Số lượng", "Giá gốc"], ["Pin iPhone XS", "PIN-IPXS", "PIN-IPXS", 2, 210000]],
  ])("trùng trường %j ambiguous blocking plan []", (headers, row) => {
    const prev = buildExcelPreview(grid(headers as string[], row as (string | number)[]), products);
    expect(prev.mappingCore.state).toBe("ambiguous");
    expect(prev.mappingCore.blocking).toBe(true);
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });
  it("cột Giá mơ hồ thay Giá gốc: đỏ, cost null, không lấy giá cũ", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Đơn giá", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(prev.rows[0].cost).toBeNull();
    expect(prev.rows[0].info.join(" ")).not.toContain("file thiếu giá gốc");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });
});

describe("checker59 phương án A cột giá unknown vs thiếu cột thật", () => {
  it.each(["Giá đầu mối QWERTY", "Giá sạp QWERTY", "Quay QWERTY amount", "Tiền bến QWERTY"])(
    "cột giá gốc lạ %j có mặt: đỏ đúng câu, cost null, không lặng giá cũ, plan []", (h) => {
      const prev = buildExcelPreview(grid(
        ["Hàng hóa", "SKU", "Số lượng", h, "Giá khách"],
        ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]), products);
      expect(prev.mappingCore.blocking).toBe(true);
      expect(prev.rows[0].checkStatus).toBe("red");
      expect(prev.rows[0].cost).toBeNull();
      expect(prev.rows[0].errors.join(" ")).toContain("cột giá chưa nhận diện — anh ánh xạ thủ công");
      expect(prev.rows[0].info.join(" ")).not.toContain("file thiếu giá gốc");
      expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
    });
  it("cả hai cột giá lạ: đỏ chặn plan []", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá bến QWERTY", "Giá sạp QWERTY"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]), products);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
    const after = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá bến QWERTY", "Giá sạp QWERTY"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]), products, { 3: "cost", 4: "price" });
    expect(after.rows[0].cost).toBe(210000);
    expect(after.rows[0].price).toBe(450000);
  });
  it("chỉ cột Giá khách lạ: vàng thiếu giá khách + blocking, plan [] (không lặng)", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá sạp QWERTY"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.rows[0].checkStatus).toBe("yellow");
    expect(prev.rows[0].warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });
  it("đủ giá rõ + cột giá lạ thừa: blocking plan []; manual ignore mới plan giá rõ", () => {
    const g = grid([...BASE, "Giá quầy QWERTY"], [...ROW, 999000]);
    expect(buildExcelPreview(g, products).mappingCore.blocking).toBe(true);
    expect(planExcelImport(buildExcelPreview(g, products), products, { updatePrice: true })).toEqual([]);
    const after = buildExcelPreview(g, products, { 5: "ignore" });
    expect(after.mappingCore.blocking).toBe(false);
    expect(planExcelImport(after, products, { updatePrice: false })).toHaveLength(1);
  });
  it("thiếu cột Giá gốc THẬT + SKU cũ: lấy giá hiện tại + info, plan được", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(false);
    expect(prev.rows[0].cost).toBe(200000);
    expect(prev.rows[0].info.join(" ")).toContain("file thiếu giá gốc");
    expect(planExcelImport(prev, products, { updatePrice: false })).toHaveLength(1);
  });
  it("thiếu cột Giá khách THẬT: SKU cũ giữ giá, mã chưa giá vàng trống, plan được", () => {
    const old = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá gốc"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000]), products);
    expect(old.rows[0].price).toBe(450000);
    expect(old.rows[0].checkStatus).toBe("yellow");
    const fresh = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá gốc"],
      ["Pin iPhone 16", "PIN-IP16", 2, 310000]), products);
    expect(fresh.rows[0].checkStatus).toBe("yellow");
    expect(fresh.rows[0].price ?? 0).toBe(0);
    expect(planExcelImport(fresh, products, { updatePrice: false })).toHaveLength(1);
  });
  it("manual ignore cột giá gốc lạ: anh chọn bỏ qua -> lấy giá hiện tại valid", () => {
    const g = grid(["Hàng hóa", "SKU", "Số lượng", "Giá bến QWERTY", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]);
    const after = buildExcelPreview(g, products, { 3: "ignore" });
    expect(after.mappingCore.blocking).toBe(false);
    expect(after.rows[0].cost).toBe(200000);
    expect(planExcelImport(after, products, { updatePrice: false })).toHaveLength(1);
  });
});

describe("checker59 trùng SKU/IMEI + SL/giá chặn", () => {
  it("3 món trùng SKU: validator + Excel đỏ không duy nhất plan []", () => {
    const dup = [1, 9, 4].map((qty, i) => product({ id: `d${i}`, sku: "PK-QWERTY", name: "Dây Q", qty, cost: 10000, price: 20000 }));
    const v = validateImportRow({ name: "Dây Q", sku: "PK-QWERTY", kind: "phu_kien", importQty: 2, cost: 10000, price: 20000 }, dup);
    expect(v.checkStatus).toBe("red");
    expect(v.errors.join(" ")).toMatch(/không duy nhất/);
    const prev = buildExcelPreview(grid(BASE, ["Dây Q", "PK-QWERTY", 2, 10000, 20000]), dup);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(planExcelImport(prev, dup, { updatePrice: false })).toEqual([]);
    expect(dup.map((p) => p.qty)).toEqual([1, 9, 4]);
  });
  it("trùng IMEI hai máy + SKU chéo IMEI: đỏ không duy nhất", () => {
    const dupImei = [
      product({ id: "a", sku: "DT-A", name: "Máy A", kind: "may_iphone", imei: "353456789012399", qty: 1 }),
      product({ id: "b", sku: "DT-B", name: "Máy B", kind: "may_iphone", imei: "353456789012399", qty: 1 }),
    ];
    const v = validateImportRow({ name: "Máy A", sku: "DT-A", kind: "may_iphone", importQty: 1, cost: 8000000, price: 9500000 }, dupImei);
    expect(v.checkStatus).toBe("red");
    expect(v.errors.join(" ")).toMatch(/không duy nhất|không nhập trùng IMEI/);
  });
  it.each([
    [["Pin iPhone XS", "PIN-IPXS", 0, 210000, 450000], "SL 0"],
    [["Pin iPhone XS", "PIN-IPXS", -3, 210000, 450000], "SL âm"],
    [["Pin iPhone XS", "PIN-IPXS", "hai", 210000, 450000], "SL chữ"],
    [["Dây Q mới", "PK-QNEW", 2, "", 50000], "mã mới thiếu Giá gốc"],
    [["Dây Q mới", "PK-QNEW", 2, -1000, 50000], "Giá gốc âm"],
    [["", "PIN-IPXS", 2, 210000, 450000], "thiếu hàng"],
    [["Pin iPhone XS", "", 2, 210000, 450000], "thiếu SKU"],
  ])("đỏ chặn %s", (row) => {
    const prev = buildExcelPreview(grid(BASE, row as (string | number)[]), products);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(planExcelImport(prev, products, { updatePrice: true })).toEqual([]);
  });
});

describe("checker59 câu lệnh chủ thể + SALES", () => {
  it.each(["sạp QWERTY Minh Khang", "bến QWERTY", "quầy QWERTY Minh Khang"])(
    "chủ thể lạ %s unknown draft null yêu cầu nhà cung cấp <tên>", (subject) => {
      expect(classifySubjectPhrase(subject).state).toBe("unknown");
      const r = parseRobotCommand(`Nhập kho 10 dây X100, hàng của ${subject}, vốn 42k, bán ra 82k`, admin);
      expect(r.ok).toBe(false);
      expect(r.draft).toBeNull();
      expect(r.answer).toMatch(/ánh xạ thủ công|nhà cung cấp <tên>/);
    });
  it("ghi rõ nhà cung cấp + tên riêng: recognized nháp đúng SKU Bản nháp kho", () => {
    const r = parseRobotCommand("Nhập kho 2 pin iPhone XS, hàng của nhà cung cấp Minh Khang, vốn 210k", admin);
    expect(r.ok).toBe(true);
    expect(r.answer).toContain("PIN-IPXS");
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });
  it("SALES chủ thể lạ + rõ: chặn không lộ vốn", () => {
    for (const s of ["sạp QWERTY Minh Khang", "nhà cung cấp Minh Khang"]) {
      const r = parseRobotCommand(`Nhập kho 10 dây X100, hàng của ${s}, vốn 42k, bán ra 82k`, sales);
      expect(r.ok).toBe(false);
      expect(r.draft).toBeNull();
      expect(r.answer).not.toContain("42.000");
    }
  });
});
