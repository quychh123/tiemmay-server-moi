// Excel giá khách thiếu 30/12 (anh báo 10 dòng pin đỏ giá khách):
// SKU đã có trong kho thì lấy giá khách/gốc hiện tại điền preview,
// không đỏ oan; thiếu thật (mã mới) sửa giá ngay trong preview từng
// dòng, không sửa file quét lại; sửa xong dòng hợp lệ nhập được.
// Ánh xạ cột: Giá khách/Giá bán/Đơn giá/Giá bán lẻ (VNĐ)/cột lệch vị
// trí đều nhận. FAIL trên cây live 2026.12.30.1008.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildExcelPreview, editExcelGridCell, planExcelImport, type ExcelGrid,
} from "../features/ai-bot/excel-import";

const product = (o: any) => ({
  id: "x", sku: "X", name: "M", kind: "pin", model: "", brand: "", color: "",
  imei: "", cost: 300000, price: 650000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
// 10 pin đã có trong kho như ảnh anh báo.
const pins = Array.from({ length: 10 }, (_, i) => product({
  id: `pin${i}`, sku: `PIN-IP${11 + i}`, name: `Pin iPhone ${11 + i}`,
  model: `iPhone ${11 + i}`, cost: 200000 + i * 10000, price: 500000 + i * 20000, qty: 2,
}));

describe("Excel 10 dòng pin giá khách thiếu", () => {
  it("thiếu cột giá khách hẳn: 10/10 hợp lệ, giá khách+gốc lấy hiện tại, không đỏ oan", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "IMEI/SKU", "Tồn"],
      ...pins.map((p) => [p.name, "Pin", p.sku, 2]),
    ];
    const prev = buildExcelPreview(grid, pins);
    expect(prev.summary).toMatchObject({ totalRows: 10, validRows: 10, errorRows: 0 });
    for (const [i, row] of prev.rows.entries()) {
      expect(row.status).toBe("valid");
      expect(row.price).toBe(pins[i].price);
      expect(row.cost).toBe(pins[i].cost);
      expect(row.afterQty).toBe(4);
      expect(row.issues.join(" ")).toMatch(/giá khách hiện tại/);
    }
    const plan = planExcelImport(prev, pins, { updatePrice: false });
    expect(plan).toHaveLength(10);
    expect(plan[0]).toMatchObject({ id: "pin0", qty: 4, price: pins[0].price, cost: pins[0].cost });
  });

  it("cột giá khách trống/0 từng dòng + cột lệch vị trí: vẫn điền giá hiện tại", () => {
    const grid: ExcelGrid = [
      ["IMEI/SKU", "Giá khách", "Tồn", "Hàng hóa", "Nhóm", "Giá gốc"],
      ...pins.map((p, i) => [p.sku, i % 2 ? "" : 0, 1, p.name, "Pin", p.cost]),
    ];
    const prev = buildExcelPreview(grid, pins);
    expect(prev.summary.validRows).toBe(10);
    expect(prev.rows.map((r) => r.price)).toEqual(pins.map((p) => p.price));
  });

  it.each(["Giá khách", "Giá bán", "Đơn giá", "Giá bán lẻ (VNĐ)", "Giá khách hàng", "Đơn giá bán"])(
    "ánh xạ cột giá %s có số: đọc đúng giá file", (header) => {
      const grid: ExcelGrid = [
        ["Hàng hóa", "Nhóm", "SKU", "SL nhập", "Giá vốn", header],
        ["Pin iPhone 11", "Pin", "PIN-IP11", 2, 210000, 510000],
      ];
      const prev = header === "Đơn giá"
        ? buildExcelPreview(grid, pins, { 5: "price" } as any)
        : buildExcelPreview(grid, pins);
      expect(prev.rows[0]).toMatchObject({ status: "valid", cost: 210000, price: 510000 });
      expect(prev.mapping.map((m) => m.header)).toContain(header);
    });

  it("Đơn giá nhập = giá gốc, không cướp cột giá khách", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Đơn giá nhập", "Đơn giá"],
      ["Pin iPhone 11", "Pin", "PIN-IP11", 2, 210000, 510000],
    ];
    const prev = buildExcelPreview(grid, pins, { 5: "price" } as any);
    expect(prev.rows[0]).toMatchObject({ status: "valid", cost: 210000, price: 510000 });
  });

  it("mã mới thiếu giá khách: vẫn hợp lệ + cảnh báo vàng rút gọn, sửa preview điền giá, không quét lại file", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["Pin iPhone 16 Pro Max", "Pin", "PIN-IP16PM", 2, 400000, ""],
      ["Pin iPhone 11", "Pin", "PIN-IP11", 1, 200000, ""],
    ];
    const before = buildExcelPreview(grid, pins);
    expect(before.rows[0].status).toBe("valid");
    expect(before.summary).toMatchObject({ validRows: 2, warningRows: 2, errorRows: 0 }); // vòng58 vàng cả SKU cũ
    expect(before.rows[0].warnings).toEqual(["Thiếu giá khách — vẫn có thể nhập kho"]);
    expect(planExcelImport(before, pins, { updatePrice: false }).find((x) => x.sku === "PIN-IP16PM"))
      .toMatchObject({ qty: 2, price: 0 });
    expect(before.rows[1].status).toBe("valid"); // SKU cũ tự điền giá
    const edited = editExcelGridCell(grid, before, before.rows[0].line, "price", "900000");
    const after = buildExcelPreview(edited, pins);
    expect(after.rows[0]).toMatchObject({ status: "valid", price: 900000, cost: 400000 });
    expect(after.summary).toMatchObject({ validRows: 2, errorRows: 0 });
    const plan = planExcelImport(after, pins, { updatePrice: false });
    expect(plan.find((p) => p.sku === "PIN-IP16PM")).toMatchObject({ qty: 2, price: 900000 });
    // Grid gốc không bị sửa (hủy preview = kho/file nguyên vẹn).
    expect(grid[1][5]).toBe("");
  });

  it("mã mới thiếu cả cột giá: sửa preview tự thêm cột giá khách/gốc", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn"],
      ["Pin iPhone 17 Pro Max", "Pin", "PIN-IP17PM", 3],
    ];
    const before = buildExcelPreview(grid, pins);
    expect(before.rows[0].status).toBe("error");
    let g = editExcelGridCell(grid, before, 2, "cost", "350000");
    g = editExcelGridCell(g, buildExcelPreview(g, pins), 2, "price", "700000");
    const after = buildExcelPreview(g, pins);
    expect(after.rows[0]).toMatchObject({ status: "valid", cost: 350000, price: 700000, importQty: 3 });
  });

  it("sửa giá SKU đã có trong preview: plan dùng giá đã sửa dù không bật Cập nhật giá toàn file", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["Pin iPhone 11", "Pin", "PIN-IP11", 2, "", ""],
      ["Pin iPhone 12", "Pin", "PIN-IP12", 2, 220000, 999000],
    ];
    const before = buildExcelPreview(grid, pins);
    expect(before.summary.validRows).toBe(2);
    const edited = editExcelGridCell(grid, before, 2, "price", "600000");
    const after = buildExcelPreview(edited, pins);
    const plan = planExcelImport(after, pins, { updatePrice: false, editedLines: [2] });
    expect(plan.find((p) => p.sku === "PIN-IP11")?.price).toBe(600000);
    // Dòng không sửa vẫn giữ giá hiện tại (không cập nhật giá file lặng).
    expect(plan.find((p) => p.sku === "PIN-IP12")?.price).toBe(pins[1].price);
  });

  it("trùng SKU trong file cùng thiếu giá: điền giá hiện tại rồi gộp cộng tồn", () => {
    const grid: ExcelGrid = [
      ["Hàng hóa", "Nhóm", "SKU", "Tồn"],
      ["Pin iPhone 11", "Pin", "PIN-IP11", 2],
      ["Pin iPhone 11", "Pin", "PIN-IP11", 3],
    ];
    const prev = buildExcelPreview(grid, pins);
    expect(prev.rows).toHaveLength(1);
    expect(prev.rows[0]).toMatchObject({ status: "valid", importQty: 5, afterQty: 7, price: pins[0].price });
    expect(prev.rows[0].mergedFrom).toEqual([2, 3]);
  });

  it("UI preview có ô sửa giá từng dòng (testID) và không bắt sửa file quét lại", () => {
    const ui = readFileSync(join(__dirname, "..", "components/robot-excel-import.tsx"), "utf8");
    expect(ui).toContain("robot-excel-edit-price-");
    expect(ui).toContain("robot-excel-edit-cost-");
    expect(ui).toContain("editExcelGridCell");
    expect(ui).not.toContain("sửa file rồi quét lại");
  });
});
