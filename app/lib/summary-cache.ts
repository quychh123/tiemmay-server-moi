import type { PeriodFilter, StoreDataset } from "@/shared/money-engine";

/**
 * Cache summary theo (dataset, kỳ, chế độ) — fix lag kỳ 18/12.
 * Anh chuyển Tháng/Tuần/Toàn năm qua lại: mỗi lần đổi kỳ trước đây tính lại
 * computeOperatingFlowSummary + Sổ quỹ 2 mode + Giao dịch hub + Đối chiếu
 * trên JS thread, lens đứng im ~0,5s (probe throttle 4x). Hàm compute là
 * thuần (cùng dataset + cùng kỳ = cùng số) nên cache theo identity của
 * dataset: dataset mới từ server = object mới = cache tự hết hạn, không
 * bao giờ hiện số cũ. WeakMap để dataset cũ được GC.
 */
const cache = new WeakMap<StoreDataset, Map<string, unknown>>();

export function periodCacheKey(period: PeriodFilter): string {
  return period.month === "all"
    ? `${period.year}-all`
    : period.mode === "week"
      ? `${period.year}-${period.month}-w${period.weekStart ?? ""}`
      : `${period.year}-${period.month}`;
}

export function cachedSummary<T>(dataset: StoreDataset, key: string, compute: () => T): T {
  let byKey = cache.get(dataset);
  if (!byKey) {
    byKey = new Map();
    cache.set(dataset, byKey);
  }
  const hit = byKey.get(key);
  if (hit !== undefined) return hit as T;
  const value = compute();
  // Chặn phình: kỳ/mode hữu hạn, nhưng đổi năm nhiều vẫn gọn.
  if (byKey.size > 64) byKey.clear();
  byKey.set(key, value);
  return value;
}
