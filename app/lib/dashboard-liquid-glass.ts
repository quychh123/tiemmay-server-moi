/**
 * Helper hiển thị Liquid Glass Dashboard Android (14/12, Demo 8 anh chốt).
 * Chỉ biến đổi số THẬT đã tính sẵn (dash.revenue / realizedRevenue /
 * dash.chart / đếm phiếu-món) thành tỉ lệ vẽ pill/cột/vòng — không đổi
 * công thức tiền, không bịa chuỗi ngày hay tỉ lệ cảnh báo.
 */

export interface CollectedProgress {
  /** Phần trăm đã thu 0..100, 1 số lẻ. */
  percent: number;
  /** Còn lại = max(realized − revenue, 0). */
  remaining: number;
  /** Tỉ lệ lấp pill 0..1. */
  fillRatio: number;
}

export function collectedProgress(revenue: number, realizedRevenue: number): CollectedProgress {
  const remaining = Math.max(realizedRevenue - revenue, 0);
  if (!(realizedRevenue > 0) || !(revenue > 0)) {
    return { percent: 0, remaining, fillRatio: 0 };
  }
  const ratio = Math.min(revenue / realizedRevenue, 1);
  return {
    percent: Math.round(ratio * 1000) / 10,
    remaining,
    fillRatio: Math.round(ratio * 1000) / 1000,
  };
}

export interface ChartBar {
  label: string;
  revenue: number;
  /** Chiều cao cột px, chuẩn hoá theo cột thu cao nhất trong kỳ. */
  height: number;
}

/** Cột vàng hero: nguồn dash.chart (tiền thu từng mốc trong kỳ, money-engine). */
export function chartBarHeights(
  chart: ReadonlyArray<{ label: string; revenue: number }>,
  maxHeight = 30,
): ChartBar[] {
  const max = chart.reduce((m, b) => Math.max(m, b.revenue), 0);
  return chart.map((b) => ({
    label: b.label,
    revenue: b.revenue,
    height: max > 0 && b.revenue > 0 ? Math.max(3, Math.round((b.revenue / max) * maxHeight)) : 2,
  }));
}

/** Vòng cảnh báo: chỉ vẽ theo mẫu số thật; không có mẫu số thì 0. */
export function ringFraction(count: number, total: number): number {
  if (!(total > 0) || !(count > 0)) return 0;
  return Math.min(count / total, 1);
}
