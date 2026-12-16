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
  easeLens: [0.22, 1.25, 0.36, 1] as const,
  /** cubic-bezier(.22,1.15,.36,1) — sheet trượt lên. */
  easeSheet: [0.22, 1.15, 0.36, 1] as const,
  /** cubic-bezier(.22,1.4,.36,1) — icon nav / thả nút nảy. */
  easeIcon: [0.22, 1.4, 0.36, 1] as const,
  /** CSS `ease` của demo (chart draw / area fade / ticket bar). */
  easeCss: [0.25, 0.1, 0.25, 1] as const,
  screenMs: 460,
  screenOpacityMs: 380,
  screenShiftPx: 26,
  screenScaleFrom: 0.992,
  navLensMs: 500,
  segLensMs: 420,
  staggerMs: 580,
  staggerStepMs: 55,
  countMs: 900,
  chartMs: 1150,
  chartDelayMs: 200,
  chartAreaMs: 800,
  chartAreaDelayMs: 750,
  progressMs: 1000,
  progressDelayMs: 250,
  cartMs: 420,
  cartShiftPx: 18,
  sheetMs: 500,
  scrimMs: 350,
  pressMs: 180,
  navPressMs: 200,
  navPressScale: 0.93,
  toastMs: 350,
  toastShiftPx: -12,
} as const;

/** Hướng chuyển tab như demo go(): sang phải +1, quay trái -1. */
export function tabDirection(fromIndex: number, toIndex: number): 1 | -1 {
  return toIndex >= fromIndex ? 1 : -1;
}

/** Chuẩn demo Windows Vitrea (demo-windows-vitrea.html) — khác Android:
 * lens .55s, enter .58s/64px, rise .62s, qcard .62s, count 780ms,
 * chart draw 1.05s delay .12s, fill fade .8s delay .45s, bar .85s. */
export const WIN_MOTION = {
  easeOut: [0.22, 1, 0.32, 1] as const,
  easeLens: [0.22, 1.25, 0.32, 1] as const,
  easeCard: [0.22, 1.3, 0.32, 1] as const,
  easeChart: [0.4, 0, 0.2, 1] as const,
  lensMs: 550,
  enterMs: 580,
  enterShiftPx: 64,
  enterScaleFrom: 0.985,
  riseMs: 620,
  cardMs: 620,
  cardDelayMs: 180,
  cardStepMs: 55,
  countMs: 780,
  chartMs: 1050,
  chartDelayMs: 120,
  chartFillMs: 800,
  chartFillDelayMs: 450,
  barMs: 850,
  barDelayMs: 180,
  enterBlurPx: 7,
  /** Demo Vitrea leaveR/L: .28s ease ∓42px scale .99 blur 6, chờ 240ms. */
  leaveMs: 280,
  leaveWaitMs: 240,
  leaveShiftPx: 42,
  leaveScaleTo: 0.99,
  leaveBlurPx: 6,
  hoverLiftPx: -3,
  hoverMs: 250,
} as const;
