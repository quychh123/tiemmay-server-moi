// CHECKER ĐỘC LẬP vòng 58 — probe đối kháng MỚI theo mapping core
// anh gửi 01/01/2027: cột lạ bất kỳ unknown hỏi ánh xạ (không bỏ
// lặng/suy luận chủ thể), ambiguous không tự chọn, recognized
// chuẩn không hỏi thừa, manual đúng trường theo chỉ số cột,
// không đảo Giá gốc/Giá khách, SKU trùng/không duy nhất chặn,
// thiếu Giá khách vàng, thiếu Giá gốc/SL/hàng chặn, SALES không
// lộ vốn. Input mới ngoài ca builder (ZQX/chủ thể bịa).
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport, type ExcelGrid } from "../features/ai-bot/excel-import";
import {
  buildInventoryMapping, classifyHeader, classifySubjectPhrase, confirmInventoryImport,
} from "../lib/robot-inventory-mapping-core";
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
const BASE_ROW: (string | number)[] = ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000];

describe("checker58 unknown: cột lạ bất kỳ hỏi ánh xạ, plan rỗng", () => {
  it.each([
    "Giá bãi ZQX", "NCC ZQX", "Cột 123 lạ", "Wholesaler price", "Dealer price",
    "Retailer price", "Exporter price", "Shop price", "Outlet price",
    "Supplier price", "Giá chợ ZQX", "Tên ZQX", "Giá kho ven sông", "ZQX amount",
    "NCC Tuấn Anh", "Chủ kho ZQX", "Bên ZQX", "",
    "SL chợ ZQX", "Số lượng bãi ZQX", "Qty warehouse ZQX", "SL Tuấn Anh", "SL xuất ZQX",
  ])("cột lạ %j unknown + blocking + plan []", (h) => {
    const prev = buildExcelPreview(grid([...BASE, h], [...BASE_ROW, "Tuấn Anh"]), products);
    expect(prev.mappingCore.state).toBe("unknown");
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.mappingCore.questions.map((q) => q.question).join(" "))
      .toMatch(/ánh xạ thủ công|trường nào|bỏ qua/);
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
    expect(classifyHeader(h).state).toBe("unknown");
  });
  it("unknown khi thiếu cột bắt buộc: vẫn hỏi ánh xạ thay vì throw/đoán vị trí", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "Số lượng", "Giá gốc", "Cột ZQX"],
      ["Dây X100", 1, 42000, "PK-X100"]), products);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.mappingCore.missingRequired).toContain("sku");
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
    // Anh ánh xạ cột lạ thành SKU thì mới plan đúng mã.
    const after = buildExcelPreview(grid(
      ["Hàng hóa", "Số lượng", "Giá gốc", "Cột ZQX"],
      ["Dây X100", 1, 42000, "PK-X100"]), products, { 3: "sku" });
    expect(after.mappingCore.blocking).toBe(false);
    expect(planExcelImport(after, products, { updatePrice: false })).toHaveLength(1);
  });
});

describe("checker58 ambiguous: không tự chọn", () => {
  it.each(["Giá", "Đơn giá", "Price", "Amount", "Nguồn", "Tên", "Mã", "Tồn sau nhập", "Tồn cuối kỳ"])(
    "cột mơ hồ %s ambiguous có candidates", (h) => {
      const c = classifyHeader(h);
      expect(c.state).toBe("ambiguous");
      expect(c.candidates?.length).toBeGreaterThan(1);
      expect(c.field).toBeUndefined();
    });
  it.each([
    [["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá đầu vào"], [...BASE_ROW.slice(0, 4), 999000]],
    [["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá khách", "Giá bán"], [...BASE_ROW, 999000]],
    [["Hàng hóa", "Tên hàng", "SKU", "Số lượng", "Giá gốc"], ["Pin iPhone XS", "XS", "PIN-IPXS", 2, 210000]],
    [["Hàng hóa", "SKU", "Mã kho", "Số lượng", "Giá gốc"], ["Pin iPhone XS", "PIN-IPXS", "PIN-IPXS", 2, 210000]],
    [["Hàng hóa", "SKU", "SL", "Số lượng", "Giá gốc"], ["Pin iPhone XS", "PIN-IPXS", 2, 9, 210000]],
  ])("trùng trường %j ambiguous blocking plan []", (headers, row) => {
    const prev = buildExcelPreview(grid(headers as string[], row as (string | number)[]), products);
    expect(prev.mappingCore.state).toBe("ambiguous");
    expect(prev.mappingCore.blocking).toBe(true);
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
  });
  it("manual ánh xạ cột lạ vào trường đã có vẫn ambiguous trùng, không ghi đè lặng", () => {
    const g = grid([...BASE, "Cột ZQX"], [...BASE_ROW, 999000]);
    const prev = buildExcelPreview(g, products, { 5: "cost" });
    expect(prev.mappingCore.blocking).toBe(true);
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
  });
});

describe("checker58 recognized + manual đúng trường, không đảo giá", () => {
  it("chuẩn đủ trường đảo thứ tự: recognized, không hỏi thừa, giá đúng phía", () => {
    const prev = buildExcelPreview(grid(
      ["Giá khách", "Nhà cung cấp", "SL nhập", "SKU", "Hàng hóa", "Giá gốc", "Nhóm"],
      [450000, "Tuấn Anh", 2, "PIN-IPXS", "Pin iPhone XS", 210000, "Pin"]), products);
    expect(prev.mappingCore.state).toBe("recognized");
    expect(prev.mappingCore.questions).toEqual([]);
    expect(prev.rows[0].cost).toBe(210000);
    expect(prev.rows[0].price).toBe(450000);
    expect(planExcelImport(prev, products, { updatePrice: false })).toHaveLength(1);
  });
  it("manual hai cột giá lạ: A→Giá gốc B→Giá khách đúng số, không đảo", () => {
    const g = grid(["Hàng hóa", "SKU", "Số lượng", "Giá phía ZQX A", "Giá phía ZQX B"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]);
    expect(buildExcelPreview(g, products).mappingCore.blocking).toBe(true);
    const after = buildExcelPreview(g, products, { 3: "cost", 4: "price" });
    expect(after.mappingCore.blocking).toBe(false);
    expect(after.rows[0].cost).toBe(210000);
    expect(after.rows[0].price).toBe(450000);
  });
  it("manual khóa theo chỉ số: hai cột trùng tên, một supplier một ignore", () => {
    const g = grid([...BASE, "Cột ZQX", "Cột ZQX"], [...BASE_ROW, "Tuấn Anh", "rác"]);
    expect(buildExcelPreview(g, products).mappingCore.blocking).toBe(true);
    const after = buildExcelPreview(g, products, { 5: "supplier", 6: "ignore" });
    expect(after.mappingCore.blocking).toBe(false);
    expect(after.rows[0].info.join(" ")).toContain("Tuấn Anh");
    expect(planExcelImport(after, products, { updatePrice: false })).toHaveLength(1);
  });
  it("manual trường không hợp lệ: unknown, không recognized", () => {
    const c = classifyHeader("Cột ZQX", 0, "khong_co" as never);
    expect(c.state).toBe("unknown");
  });
  it("giá khách thấp hơn giá gốc: vàng cảnh báo, không đảo hai giá", () => {
    const prev = buildExcelPreview(grid(BASE, ["Pin iPhone XS", "PIN-IPXS", 2, 450000, 210000]), products);
    expect(prev.rows[0].cost).toBe(450000);
    expect(prev.rows[0].price).toBe(210000);
    expect(prev.rows[0].checkStatus).toBe("yellow");
  });
});

describe("checker58 chặn dữ liệu + thiếu giá khách vàng", () => {
  it("SKU cũ thiếu Giá khách: vàng đúng câu, giữ giá cũ, plan được", () => {
    const prev = buildExcelPreview(grid(BASE, ["Pin iPhone XS", "PIN-IPXS", 2, 210000, ""]), products);
    expect(prev.rows[0].checkStatus).toBe("yellow");
    expect(prev.rows[0].price).toBe(450000);
    expect(prev.rows[0].warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(planExcelImport(prev, products, { updatePrice: false })).toHaveLength(1);
  });
  it("mã mới thiếu Giá khách: vàng, giá trống/0 không bịa, plan được", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Dây ZQX mới", "Phụ kiện", "PK-ZQX9", 3, 30000, ""]), products);
    expect(prev.rows[0].checkStatus).toBe("yellow");
    expect(prev.rows[0].price ?? 0).toBe(0);
    const plan = planExcelImport(prev, products, { updatePrice: false });
    expect(plan).toHaveLength(1);
    expect(plan[0].price ?? 0).toBe(0);
  });
  it.each([
    [["Dây ZQX mới", "PK-ZQX9", 3, "", 50000], "mã mới thiếu Giá gốc"],
    [["Dây ZQX mới", "PK-ZQX9", 3, -5, 50000], "Giá gốc âm"],
    [["Pin iPhone XS", "PIN-IPXS", 0, 210000, 450000], "SL 0"],
    [["Pin iPhone XS", "PIN-IPXS", -2, 210000, 450000], "SL âm"],
    [["", "PIN-IPXS", 2, 210000, 450000], "thiếu Hàng hóa"],
    [["Pin iPhone XS", "", 2, 210000, 450000], "thiếu SKU"],
    [["Pin iPhone XS", "PIN-IPXS", 2, "abcZQX", 450000], "Giá gốc rác"],
  ])("đỏ chặn plan: %s", (row) => {
    const prev = buildExcelPreview(grid(BASE, row as (string | number)[]), products);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
  });
  it("SKU cũ thiếu Giá gốc trong file: lấy giá lưu + info rõ (luật cũ, không bịa)", () => {
    const prev = buildExcelPreview(grid(BASE, ["Pin iPhone XS", "PIN-IPXS", 2, "", 450000]), products);
    expect(prev.rows[0].cost).toBe(200000);
    expect(prev.rows[0].checkStatus).not.toBe("red");
    expect(prev.rows[0].info.join(" ")).toMatch(/giá gốc|Giá gốc/);
  });
  it("placeholder chờ báo giá vàng; giá rác trailing đỏ", () => {
    const ph = buildExcelPreview(grid(BASE,
      ["Dây X100", "PK-X100", 1, 42000, "kho ZQX chờ báo giá"]), products);
    expect(ph.rows[0].checkStatus).toBe("yellow");
    expect(ph.rows[0].price).toBe(82000);
    const rac = buildExcelPreview(grid(BASE,
      ["Dây X100", "PK-X100", 1, 42000, "82kZQX"]), products);
    expect(rac.rows[0].checkStatus).toBe("red");
    expect(planExcelImport(rac, products, { updatePrice: false })).toEqual([]);
  });
});

describe("checker58 SKU trùng/không duy nhất", () => {
  it("catalog hai món trùng SKU: validator/Excel không cộng tồn lặng vào một món", () => {
    const dupCatalog = [
      product({ id: "a", sku: "PK-DUP", name: "Dây Dup", cost: 10000, price: 20000, qty: 1 }),
      product({ id: "b", sku: "PK-DUP", name: "Dây Dup", cost: 10000, price: 20000, qty: 9 }),
    ];
    const v = validateImportRow(
      { name: "Dây Dup", sku: "PK-DUP", kind: "phu_kien", importQty: 2, cost: 10000, price: 20000 }, dupCatalog);
    expect(v.checkStatus).toBe("red");
    const prev = buildExcelPreview(grid(BASE, ["Dây Dup", "PK-DUP", 2, 10000, 20000]), dupCatalog);
    expect(planExcelImport(prev, dupCatalog, { updatePrice: false })).toEqual([]);
  });
  it("hai dòng trùng SKU lệch giá: đỏ, plan không ghi dòng lệch", () => {
    const prev = buildExcelPreview(grid(BASE,
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000],
      ["Pin iPhone XS", "PIN-IPXS", 3, 999000, 450000]), products);
    expect(prev.rows.some((r) => r.checkStatus === "red")).toBe(true);
    const plan = planExcelImport(prev, products, { updatePrice: false });
    expect(plan.every((p) => p.cost !== 999000)).toBe(true);
  });
});

describe("checker58 câu lệnh chủ thể + SALES + xác nhận", () => {
  it.each(["chợ ZQX Tuấn Anh", "kho ven sông Tuấn Anh", "bãi ZQX", "market ZQX", "warehouse ZQX"])(
    "cụm địa điểm %s unknown hỏi ánh xạ, draft null", (subject) => {
      expect(classifySubjectPhrase(subject).state).toBe("unknown");
      const r = parseRobotCommand(
        `Nhập kho 10 dây X100, hàng của ${subject}, vốn 42k, bán ra 82k`, admin);
      expect(r.ok).toBe(false);
      expect(r.draft).toBeNull();
      expect(r.answer).toMatch(/ánh xạ thủ công|nhà cung cấp <tên>/);
    });
  it("tên riêng + vai chuẩn recognized, nháp Bản nháp kho không Giỏ TT", () => {
    expect(classifySubjectPhrase("Tuấn Anh").state).toBe("recognized");
    expect(classifySubjectPhrase("đại lý Tuấn Anh").state).toBe("recognized");
    const r = parseRobotCommand(
      "Nhập kho 2 pin iPhone XS, hàng của Tuấn Anh, vốn 210k", admin);
    expect(r.ok).toBe(true);
    expect(r.answer).toContain("PIN-IPXS");
    expect(r.answer).not.toMatch(/Giỏ TT|Tổng giỏ nhập kho/);
  });
  it("SALES nhập kho cụm lạ + cụm rõ: chặn, không lộ vốn", () => {
    for (const subject of ["chợ ZQX Tuấn Anh", "Tuấn Anh"]) {
      const r = parseRobotCommand(
        `Nhập kho 10 dây X100, hàng của ${subject}, vốn 42k, bán ra 82k`, sales);
      expect(r.ok).toBe(false);
      expect(r.draft).toBeNull();
      expect(r.answer).not.toContain("42.000");
    }
  });
  it("chưa xác nhận không ghi; xác nhận chỉ INVENTORY_DRAFT", () => {
    expect(confirmInventoryImport({ blocking: false, canWrite: true }, false).ok).toBe(false);
    expect(confirmInventoryImport({ blocking: true, canWrite: false }, true).ok).toBe(false);
    const ok = confirmInventoryImport({ blocking: false, canWrite: true }, true);
    expect(ok.operation).toBe("INVENTORY_DRAFT");
    expect(ok.forbiddenWrites).toEqual(
      expect.arrayContaining(["Giỏ thanh toán", "Thu/chi", "Công nợ", "Sổ quỹ"]));
  });
  it("SL thực nhận thắng SL đặt + Tồn hiện tại chỉ đối chiếu", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Tồn hiện tại", "SL đặt hàng", "SL thực nhận", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 99, 50, 2, 210000, 450000]), products);
    expect(prev.mappingCore.blocking).toBe(false);
    expect(prev.rows[0].importQty).toBe(2);
    expect(prev.rows[0].currentQty).toBe(4);
    expect(prev.rows[0].afterQty).toBe(6);
  });
});
