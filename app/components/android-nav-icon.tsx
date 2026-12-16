import React from "react";
import Svg, { Circle, Path } from "react-native-svg";

// Icon Android he demo trang: net stroke 1.9 nhu glyph demo, ve bang
// react-native-svg san trong APK — khong font/native module moi.
const PATHS: Record<string, string> = {
  home: "M4 11 12 4l8 7v9h-6v-6H10v6H4z",
  bolt: "M13 2 4 14h6l-1 8 9-12h-6z",
  repair: "M14 6a4 4 0 0 1 5-4l-3 3 2 2 3-3a4 4 0 0 1-5 5L7 18a2 2 0 0 1-3-3l9-9z",
  swap: "M4 7h13l-3-3M20 17H7l3 3",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  // Vong 3 (A4): icon trong the cung he demo trang (emoji demo -> net
  // stroke 1.9): cap sac/pin/cuong luc/tai nghe/dien thoai/SIM + KPI/quick.
  plug: "M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5",
  battery: "M3 8h15a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H3zM21 11v2M7 11v2",
  shield: "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z",
  headphones: "M4 15v-2a8 8 0 0 1 16 0v2M4 15h3v5H4zM17 15h3v5h-3z",
  phone: "M7 3h10v18H7zM11 18h2",
  sim: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h4v5h-4z",
  chart: "M5 20V10M12 20V4M19 20v-7",
  cash: "M3 7h18v10H3zM3 10h18M7 15h3",
  user: "M4 21c1-4 4-6 8-6s7 2 8 6",
  doc: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  cart: "M3 4h2l2.5 12h10L20 8H7M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  check: "M5 13l4 4L19 7",
  card: "M3 6h18v12H3zM3 10h18M7 15h4",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5 21 21",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15zM10 21a2 2 0 0 0 4 0",
  x: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  alert: "M12 4v10M12 18h.01",
  undo: "M9 7 4 12l5 5M4 12h9a7 7 0 0 1 7 7v1",
};
export type AndroidNavIconName = keyof typeof PATHS;
export function AndroidNavIcon({ name, size = 21, color }: { name: AndroidNavIconName; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "user" ? <Circle cx={12} cy={8} r={4} fill="none" stroke={color} strokeWidth={1.9} /> : null}
      <Path d={PATHS[name]} fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Icon the mon theo kind, dung chung Ban nhanh + Kho (demo trang). */
export function productKindIcon(kind: string): AndroidNavIconName {
  if (kind === "may_iphone" || kind === "may_android") return "phone";
  if (kind === "pin") return "battery";
  if (kind === "cuong_luc") return "shield";
  if (kind === "sim") return "sim";
  if (kind === "linh_kien") return "repair";
  if (kind === "dich_vu") return "bolt";
  return "plug";
}
