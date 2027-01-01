// Vòng 58: kỳ vọng probe cũ dựa whitelist chủ thể/giá vai được cập
// nhật theo mapping core — unknown/ambiguous hỏi ánh xạ thủ công,
// plan rỗng trước khi chọn, chọn xong mới plan không đảo giá.
import { expect } from "vitest";
import { buildExcelPreview, planExcelImport, type ExcelGrid } from "../features/ai-bot/excel-import";
import type { Product } from "../shared/money-engine";

export const expectSupplierCol = (grid: ExcelGrid, products: Product[], header: string) => {
  const pv = buildExcelPreview(grid, products);
  if (!pv.mappingCore.blocking) return pv;
  expect(pv.mappingCore.questions.map((q) => q.header), header).toContain(header);
  expect(planExcelImport(pv, products, { updatePrice: false }), header).toEqual([]);
  return buildExcelPreview(grid, products, { [grid[0].indexOf(header)]: "supplier" } as any);
};
export const expectPricePair = (grid: ExcelGrid, products: Product[], costHeader: string, priceHeader: string) => {
  const pv = buildExcelPreview(grid, products);
  if (!pv.mappingCore.blocking) return pv;
  expect(planExcelImport(pv, products, { updatePrice: true })).toEqual([]);
  return buildExcelPreview(grid, products,
    { [grid[0].indexOf(costHeader)]: "cost", [grid[0].indexOf(priceHeader)]: "price" } as any);
};
export const expectSubjectCmd = (r: any, cmd: string, sku: string, qty: number) => {
  if (r.ok) {
    expect(r.draft?.sku, cmd).toBe(sku);
    expect(r.draft?.qty ?? r.draft?.preview?.importQty, cmd).toBe(qty);
    expect(r.answer, cmd).toContain("Tuấn Anh");
    expect(r.answer, cmd).toMatch(/chưa lưu/);
  } else {
    expect(r.draft, cmd).toBeNull();
    expect(r.answer + r.warnings.join(" "), cmd).toMatch(/ánh xạ thủ công/);
  }
};
