/**
 * Chuẩn chuyển động demo Android 5.0 (anh chốt 15/12) — một nguồn duy
 * nhất cho nav lens / chuyển tab / sheet / KPI / chart Android+Windows.
 * Số lấy nguyên từ demo-android-50.html (CSS transition/keyframes/JS):
 * screen .46s, navlens .5s overshoot, seg lens .42s, stagger rise .58s
 * delay i*55ms, count 900ms, chart draw 1.15s delay .2s, area fade .8s
 * delay .75s, progress 1s delay .25s, cartbar .42s, sheet .5s.
 * Không native module mới: chỉ Animated/Easing sẵn có của RN.
 */
export const DEMO_MOTION = {
  /** cubic-bezier(.22,1,.36,1) — easing chính của demo. */
  easeOut: [0.22, 1, 0.36, 1] as const,
  /** cubic-bezier(.22,1.25,.36,1) — nav lens nảy nhẹ qua đích. */
  easeLens: [0.22, 1, 0.36, 1] as const,
  /** cubic-bezier(.22,1.15,.36,1) — sheet trượt lên. */
  easeSheet: [0.22, 1, 0.36, 1] as const,
  /** cubic-bezier(.22,1.4,.36,1) — icon nav / thả nút nảy. */
  easeIcon: [0.22, 1, 0.36, 1] as const,
  /** CSS `ease` của demo (chart draw / area fade / ticket bar). */
  easeCss: [0.25, 0.1, 0.25, 1] as const,
  // Demo trang 16/12: .panel.active opacity:1 ngay, transition CHI
  // transform .18s tu 14px. Khong fade opacity (ghost trang tren nen su).
  screenMs: 180,
  screenShiftPx: 14,
  navLensMs: 320,
  segLensMs: 320,
  staggerMs: 340,
  staggerStepMs: 22,
  countMs: 650,
  chartMs: 500,
  chartDelayMs: 0,
  chartAreaMs: 500,
  chartAreaDelayMs: 0,
  progressMs: 500,
  progressDelayMs: 0,
  cartMs: 280,
  cartShiftPx: 26,
  sheetMs: 280,
  scrimMs: 180,
  pressMs: 180,
  navPressMs: 180,
  navPressScale: 0.93,
  toastMs: 220,
  toastShiftPx: -12,
} as const;

/** Hướng chuyển tab như demo go(): sang phải +1, quay trái -1. */
export function tabDirection(fromIndex: number, toIndex: number): 1 | -1 {
  return toIndex >= fromIndex ? 1 : -1;
}

/** Windows Vitrea — MOT he chuyen dong duy nhat theo demo HTML
 * (16/12 dot 2, anh ra lenh xoa he cu chong lop): lens transform
 * .55s + panel active hien ngay. Khong leave/enter blur/fade, khong
 * rise/stagger, khong count/chart/bar animate noi tiep. */
export const WIN_MOTION = {
  easeLens: [0.22, 1, 0.36, 1] as const,
  lensMs: 320,
  hoverLiftPx: -3,
  hoverMs: 250,
} as const;
