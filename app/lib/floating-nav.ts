/**
 * Hình học nav nổi Liquid Glass màn hẹp (15/12, fix safe-area 2053).
 * Một nguồn sự thật cho _layout (nav), sales (cart pill + catalog) và mọi
 * màn tab (padding đáy nội dung): mọi offset suy từ insets.bottom THẬT của
 * máy, không hằng số cố định — máy 3 nút inset 48 trước đây thiếu ~4px,
 * cart pill chồng nav 8px.
 *
 * Nav Obsidian 21/12: bottom = inset + 12, height = 60 → đỉnh nav cách đáy màn inset + 72.
 */
export const FLOATING_NAV_HEIGHT = 62;
export const FLOATING_NAV_BOTTOM_GAP = 12;

/** Khoảng cách từ đáy màn tới ĐỈNH nav nổi. */
export function floatingNavTopOffset(bottomInset: number): number {
  return Math.max(0, bottomInset) + FLOATING_NAV_BOTTOM_GAP + FLOATING_NAV_HEIGHT;
}

/** Padding đáy nội dung cuộn: vượt đỉnh nav + 12 khoảng thở. */
export function contentBottomPadding(bottomInset: number): number {
  return floatingNavTopOffset(bottomInset) + 12;
}

/** Đáy cart pill: nằm trên đỉnh nav + 8 khoảng cách, không chồng nav. */
export function cartBarBottomOffset(bottomInset: number): number {
  return floatingNavTopOffset(bottomInset) + 8;
}
