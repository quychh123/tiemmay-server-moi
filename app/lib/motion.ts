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
  easeLens: [0.34, 1.35, 0.4, 1] as const,
  /** cubic-bezier(.22,1.15,.36,1) — sheet trượt lên. */
  easeSheet: [0.34, 1.35, 0.4, 1] as const,
  /** cubic-bezier(.22,1.4,.36,1) — icon nav / thả nút nảy. */
  easeIcon: [0.34, 1.35, 0.4, 1] as const,
  /** CSS `ease` của demo (chart draw / area fade / ticket bar). */
  easeCss: [0.25, 0.1, 0.25, 1] as const,
  // Demo trang 16/12: .panel.active opacity:1 ngay, transition CHI
  // transform .18s tu 14px. Khong fade opacity (ghost trang tren nen su).
  screenMs: 260,
  screenShiftPx: 26,
  navLensMs: 300,
  segLensMs: 300,
  staggerMs: 420,
  staggerStepMs: 30,
  countMs: 950,
  chartMs: 500,
  chartDelayMs: 0,
  chartAreaMs: 500,
  chartAreaDelayMs: 0,
  progressMs: 500,
  progressDelayMs: 0,
  cartMs: 300,
  cartShiftPx: 26,
  sheetMs: 320,
  scrimMs: 180,
  pressMs: 120,
  navPressMs: 120,
  navPressScale: 0.98,
  toastMs: 300,
  toastShiftPx: -12,
} as const;

/** Hướng chuyển tab như demo go(): sang phải +1, quay trái -1. */
export function tabDirection(fromIndex: number, toIndex: number): 1 | -1 {
  return toIndex >= fromIndex ? 1 : -1;
}

/** Windows V45 (anh chot ap 25/12, demo motion v3 GO): chuyen tab
 * ~0,75-0,82s — rail icon no overlay .34s, panel truot theo huong
 * + mo, the stagger, dock indicator truot .55s + icon nay, so dem,
 * bieu do ve dan. Chi transform/opacity. Cong tac trong app la
 * chuan: reducedMotion=true tat het. */
export const WIN_MOTION = {
  easeLens: [0.22, 1, 0.36, 1] as const,
  lensMs: 550,
  panelMs: 620,
  panelShiftPx: 38,
  riseMs: 520,
  riseStepMs: 55,
  riseShiftPx: 14,
  chartMs: 750,
  sidebarMs: 340,
  hoverLiftPx: -4,
  hoverMs: 150,
  railHoldMs: 460,
  countMs: 750,
} as const;

/** Rise the Dashboard Windows: hang so module-level (V-1 17/12).
 * Object literal moi render lam StaggerRise chay lai moi re-render
 * (resize/dong bo du lieu deu giat the). */
export const WIN_RISE_MOTION = {
  ms: WIN_MOTION.riseMs,
  stepMs: WIN_MOTION.riseStepMs,
  shiftPx: WIN_MOTION.riseShiftPx,
} as const;
