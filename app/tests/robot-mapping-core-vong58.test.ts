// Vòng 58 — mapping core anh gửi 01/01/2027 tích hợp adapter duy
// nhất: 44 nhóm fail vòng 57 (nguyên văn file test anh gửi) chạy
// trên cây thật + đối kháng unknown/ambiguous mới. Không whitelist
// đồng nghĩa chủ thể: cột/cụm lạ hỏi ánh xạ thủ công, không bỏ
// lặng/đỏ oan/tự chọn/đảo giá.
import { describe, expect, it } from "vitest";
import { parseRobotCommand, type RobotContext } from "../features/ai-bot/robot-intent";
import { buildExcelPreview, planExcelImport, type ExcelGrid } from "../features/ai-bot/excel-import";
import {
  buildInventoryMapping, classifyHeader, classifySubjectPhrase, confirmInventoryImport,
} from "../lib/robot-inventory-mapping-core";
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
const grid = (headers: string[], row: (string | number)[]): ExcelGrid => [headers, row];

describe("44 nhóm fail vòng 57 nguyên văn — unknown hỏi ánh xạ", () => {
  it.each(["NCC Bãi điều vận", "NCC Trung tâm điều vận", "NCC Dispatch terminal", "NCC Chợ ven rạch"])(
    "cột NCC/chủ thể lạ %s: unknown, chặn plan, hỏi ánh xạ thủ công", (h) => {
      const prev = buildExcelPreview(grid(
        ["Hàng hóa", "Số lượng", "Giá gốc", h],
        ["Dây X100", 1, 42000, "Tuấn Anh"]), products);
      expect(prev.mappingCore.state).toBe("unknown");
      expect(prev.mappingCore.blocking).toBe(true);
      expect(prev.mappingCore.questions.map((q) => q.question).join(" "))
        .toMatch(/ánh xạ thủ công|trường nào/);
      expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
    });
  it.each(["Chủ thể", "Bên kia", "Nguồn gần", "Tên đơn vị?", "???"])(
    "placeholder/chủ thể lân cận %s: unknown hỏi ánh xạ", (h) => {
      const prev = buildExcelPreview(grid(
        ["Hàng hóa", "Số lượng", "Giá gốc", h],
        ["Dây X100", 1, 42000, "x"]), products);
      expect(prev.mappingCore.blocking).toBe(true);
      expect(prev.mappingCore.questions.map((q) => q.question).join(" "))
        .toMatch(/ánh xạ thủ công|trường nào/);
      expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
    });
  it.each([
    [["Hàng hóa", "Số lượng", "Giá bãi phân loại", "Giá chợ ven rạch"]],
    [["Hàng hóa", "Số lượng", "Giá nguồn A", "Giá nguồn B"]],
    [["Hàng hóa", "Số lượng", "Input amount", "Output amount"]],
    [["Hàng hóa", "Số lượng", "Giá trước", "Giá sau"]],
    [["Hàng hóa", "Số lượng", "Price upstream", "Price downstream"]],
  ])("cột giá thượng/hạ nguồn %j: unknown, không đoán/đảo giá", (headers) => {
    const m = buildInventoryMapping(headers);
    expect(m.blocking).toBe(true);
    expect(m.questions.map((q) => q.question).join(" ")).toMatch(/ánh xạ thủ công|trường nào/);
    expect(m.columnOf.cost).toBeUndefined();
    expect(m.columnOf.price).toBeUndefined();
  });
  it.each(["chợ ven rạch Tuấn Anh", "NCC Bãi điều vận", "Dispatch terminal", "Trung tâm điều vận"])(
    "câu lệnh tiền tố NCC/chủ thể %s: hỏi ánh xạ, không tạo nháp", (subject) => {
      const r = parseRobotCommand(
        `Nhập kho 10 dây X100, hàng của ${subject}, vốn 42k, bán ra 82k`, admin);
      expect(r.ok).toBe(false);
      expect(r.draft).toBeNull();
      expect(r.answer).toMatch(/ánh xạ thủ công|nhà cung cấp <tên>/);
    });
  it("thiếu Giá khách vàng đúng câu, SKU cũ giữ giá cũ, xác nhận mới ghi nháp kho", () => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Pin iPhone XS", "Pin", "PIN-IPXS", 2, 210000, ""]), products);
    expect(prev.mappingCore.state).toBe("recognized");
    expect(prev.mappingCore.blocking).toBe(false);
    expect(prev.rows[0].price).toBe(450000);
    expect(prev.rows[0].warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
    expect(confirmInventoryImport({ blocking: false, canWrite: true }, false).ok).toBe(false);
    const confirmed = confirmInventoryImport({ blocking: false, canWrite: true }, true);
    expect(confirmed.operation).toBe("INVENTORY_DRAFT");
    expect(confirmed.forbiddenWrites).toContain("Giỏ thanh toán");
    expect(planExcelImport(prev, products, { updatePrice: false })).toHaveLength(1);
  });
  it.each([
    ["Dây X100", 0, 42000], ["Dây X100", -1, 42000],
    ["Dây X999 mới", 1, ""], ["", 1, 42000],
  ])("SL 0/âm, thiếu Giá gốc, hàng rỗng %j: đỏ chặn plan", (name, qty, cost) => {
    const prev = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá gốc"],
      [name, name.includes("mới") ? "PK-X999" : "PK-X100", qty, cost]), products);
    expect(prev.rows[0].checkStatus).toBe("red");
    expect(planExcelImport(prev, products, { updatePrice: false })).toEqual([]);
  });
});

describe("Đối kháng mapping core vòng 58", () => {
  it("cột lạ bất kỳ hỏi ánh xạ, ánh xạ thủ công xong mới recognized + plan", () => {
    const g = grid(["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Cột ZQX lạ"],
      ["Dây X100", "PK-X100", 2, 42000, "Tuấn Anh"]);
    const before = buildExcelPreview(g, products);
    expect(before.mappingCore.state).toBe("unknown");
    expect(planExcelImport(before, products, { updatePrice: false })).toEqual([]);
    const after = buildExcelPreview(g, products, { 4: "supplier" });
    expect(after.mappingCore.state).toBe("recognized");
    expect(after.mapping).toContainEqual({ field: "Nhà cung cấp (đối chiếu, chưa lưu)", header: "Cột ZQX lạ" });
    expect(after.rows[0].info.join(" ")).toContain("Tuấn Anh");
    expect(planExcelImport(after, products, { updatePrice: false })).toHaveLength(1);
    const ignored = buildExcelPreview(g, products, { 4: "ignore" });
    expect(ignored.mappingCore.blocking).toBe(false);
  });
  it.each(["Giá", "Đơn giá", "Price", "Nguồn", "Tên", "Tồn sau nhập"])(
    "cột mơ hồ %s: ambiguous hỏi chọn, không tự chọn", (h) => {
      const c = classifyHeader(h);
      expect(c.state).toBe("ambiguous");
      expect(c.candidates?.length).toBeGreaterThan(1);
      expect(c.question).toMatch(/hay|chọn rõ/);
    });
  it("ambiguous chọn thủ công Giá gốc thì đúng vốn, không đảo Giá khách", () => {
    const g = grid(["Hàng hóa", "SKU", "Số lượng", "Giá", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 450000]);
    const before = buildExcelPreview(g, products);
    expect(before.mappingCore.state).toBe("ambiguous");
    expect(planExcelImport(before, products, { updatePrice: false })).toEqual([]);
    const after = buildExcelPreview(g, products, { 3: "cost" });
    expect(after.rows[0].cost).toBe(210000);
    expect(after.rows[0].price).toBe(450000);
  });
  it("nhiều cột cùng Giá gốc: ambiguous trùng trường, bỏ qua một cột mới plan", () => {
    const g = grid(["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá đầu vào", "Giá khách"],
      ["Pin iPhone XS", "PIN-IPXS", 2, 210000, 999000, 450000]);
    const before = buildExcelPreview(g, products);
    expect(before.mappingCore.state).toBe("ambiguous");
    expect(before.mappingCore.questions.map((q) => q.question).join(" "))
      .toContain("nhiều cột cùng ánh xạ vào Giá gốc");
    expect(planExcelImport(before, products, { updatePrice: false })).toEqual([]);
    const after = buildExcelPreview(g, products, { 4: "ignore" });
    expect(after.rows[0].cost).toBe(210000);
    expect(planExcelImport(after, products, { updatePrice: false })).toHaveLength(1);
  });
  it("recognized chuẩn không hỏi thừa; đảo cột Giá khách/Giá gốc vẫn đúng phía", () => {
    const prev = buildExcelPreview(grid(
      ["Giá khách", "Hàng hóa", "SKU", "SL nhập", "Giá gốc"],
      [450000, "Pin iPhone XS", "PIN-IPXS", 2, 210000]), products);
    expect(prev.mappingCore.questions).toEqual([]);
    expect(prev.rows[0].cost).toBe(210000);
    expect(prev.rows[0].price).toBe(450000);
  });
  it("SKU không đối chiếu/thiếu SKU đỏ; placeholder chờ báo giá chủ thể lạ vàng cấu trúc", () => {
    const noSku = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá gốc"], ["Dây X100", "", 1, 42000]), products);
    expect(noSku.rows[0].checkStatus).toBe("red");
    const placeholder = buildExcelPreview(grid(
      ["Hàng hóa", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Dây X100", "PK-X100", 1, 42000, "bãi điều vận ZQX chờ báo giá"]), products);
    expect(placeholder.rows[0].checkStatus).toBe("yellow");
    expect(placeholder.rows[0].price).toBe(82000);
    expect(placeholder.rows[0].warnings.join(" ")).toContain("Thiếu giá khách — vẫn có thể nhập kho");
  });
  it("Tồn trần recognized SL nhập theo mẫu Tiệm Máy; Tồn + SL nhập trùng trường ambiguous", () => {
    expect(classifyHeader("Tồn").field).toBe("qty");
    const dup = buildInventoryMapping(["Hàng hóa", "SKU", "Tồn", "SL nhập", "Giá gốc"]);
    expect(dup.state).toBe("ambiguous");
    expect(dup.questions.map((q) => q.question).join(" ")).toContain("nhiều cột cùng ánh xạ vào SL nhập");
  });
  it("câu lệnh tên riêng recognized, SALES cụm lạ không lộ vốn/không nhập", () => {
    const ok = parseRobotCommand(
      "Nhập kho 10 dây X100, hàng của Tuấn Anh, vốn 42k, bán ra 82k", admin);
    expect(ok.ok).toBe(true);
    expect(ok.answer).toContain("Nhà cung cấp anh ghi: Tuấn Anh");
    const blocked = parseRobotCommand(
      "Nhập kho 10 dây X100, hàng của chợ ven rạch Tuấn Anh, vốn 42k, bán ra 82k", sales);
    expect(blocked.ok).toBe(false);
    expect(blocked.draft).toBeNull();
    expect(blocked.answer).not.toContain("42.000");
    expect(classifySubjectPhrase("Tuấn Anh").state).toBe("recognized");
    expect(classifySubjectPhrase("chợ ven rạch Tuấn Anh").state).toBe("unknown");
  });
});
