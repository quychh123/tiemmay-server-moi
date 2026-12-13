/**
 * repairs-form-summary.ts — Helper thuần cho phần tổng tiền của form phiếu
 * tiếp nhận Android (13/12 fix cuộn §5: ẩn dòng tổng = 0đ).
 *
 * File thuần TypeScript, KHÔNG import react-native — để test Vitest import
 * được trực tiếp (test của repo không import file .tsx component).
 * Công thức tiền/lời/vốn vẫn nằm ở helper shared (money-engine); đây chỉ
 * là luật HIỂN THỊ: dòng nào khác 0đ thì hiện, dòng nào = 0đ thì ẩn.
 * Dòng tổng (TỔNG TIỀN MÁY NÀY / TỔNG GIÁ TRỊ PHIẾU / LỜI DỰ KIẾN) luôn hiện,
 * component render riêng, không qua helper này.
 */
export interface SummaryRow {
  key: string;
  label: string;
  value: number;
  profit?: boolean;
}

/** Dòng chi tiết của "Tổng tiền máy này" — chỉ dòng khác 0đ. */
export function machineSummaryDetailRows(t: {
  partsCost: number;
  partsSale: number;
  laborFee: number;
  total: number;
}): SummaryRow[] {
  const rows: SummaryRow[] = [];
  if (t.partsCost !== 0) rows.push({ key: "partsCost", label: "Tổng giá gốc linh kiện:", value: t.partsCost });
  if (t.partsSale !== 0) rows.push({ key: "partsSale", label: "Tổng giá thay linh kiện:", value: t.partsSale });
  if (t.laborFee !== 0) rows.push({ key: "laborFee", label: "Tiền công thợ:", value: t.laborFee });
  const profit = t.total - t.partsCost;
  if (profit !== 0) rows.push({ key: "profit", label: "Lời máy này:", value: profit, profit: true });
  return rows;
}

/** Dòng chi tiết của "Tổng hợp toàn phiếu" — chỉ dòng khác 0đ. */
export function grandSummaryDetailRows(g: {
  partsCost: number;
  partsSale: number;
  laborFee: number;
}): SummaryRow[] {
  const rows: SummaryRow[] = [];
  if (g.partsCost !== 0) rows.push({ key: "partsCost", label: "Tổng giá gốc linh kiện:", value: g.partsCost });
  if (g.partsSale !== 0) rows.push({ key: "partsSale", label: "Tổng giá thay linh kiện:", value: g.partsSale });
  if (g.laborFee !== 0) rows.push({ key: "laborFee", label: "Tiền công thợ:", value: g.laborFee });
  return rows;
}
