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

/**
 * Cột chart "7 ngày gần nhất" Tổng quan Android (fix 16/12, ảnh máy
 * thật 1812): kỳ Tháng dash.chart là bucket ngày 1..31 của tháng,
 * slice(-7) cũ lấy 25–31 (tương lai, 0đ) nên chart trống. Tháng hiện
 * tại kết thúc ở hôm nay, tháng cũ kết thúc cuối tháng, tháng tương
 * lai lấy 7 ngày đầu; kỳ Tuần chart đã đúng 7 cột; kỳ Toàn năm lấy tối
 * đa 7 tháng kết thúc ở tháng hiện tại (năm cũ: 7 tháng cuối năm).
 * Chỉ cắt bucket thật money-engine đã tính, không đổi công thức tiền.
 */
export function last7ChartBuckets<T extends { label: string; revenue: number }>(
  chart: ReadonlyArray<T>,
  period: { year: number; month: number | "all"; mode?: "month" | "week" },
  today: string,
): T[] {
  if (period.mode === "week" || chart.length <= 7) {
    return period.mode === "week" ? [...chart] : [...chart].slice(-7);
  }
  const todayYear = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7));
  const todayDay = Number(today.slice(8, 10));
  let end = chart.length;
  if (period.month === "all") {
    if (period.year === todayYear) end = Math.min(chart.length, todayMonth);
    else if (period.year > todayYear) end = Math.min(chart.length, 7);
  } else if (period.year === todayYear && period.month === todayMonth) {
    end = Math.min(chart.length, Math.max(todayDay, 1));
  } else if (period.year > todayYear || (period.year === todayYear && period.month > todayMonth)) {
    end = Math.min(chart.length, 7);
  }
  return chart.slice(Math.max(0, end - 7), end);
}

/** Vòng cảnh báo: chỉ vẽ theo mẫu số thật; không có mẫu số thì 0. */
export function ringFraction(count: number, total: number): number {
  if (!(total > 0) || !(count > 0)) return 0;
  return Math.min(count / total, 1);
}
