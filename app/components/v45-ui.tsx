import React from "react";
import { Text, View, type ViewStyle } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { useColors } from "@/hooks/use-colors";

/**
 * V45 Windows dùng chung (demo Windows V45 24/12, anh chốt lấy toàn bộ
 * thay đổi bản Windows 25/12): token demo --bg #0e0f13 --win #17181e
 * --panel #1e1f27 --panel2 #24252f --card #22232d --line trắng .08
 * --text #f5f5f7 --muted #a9acb8 --muted2 #7e8190, radius 18, thẻ
 * gradient panel2->panel (bản phẳng panel + viền + bóng demo), KPI
 * không icon, chip pill, nút pill. Chỉ gắn nhánh Windows rộng
 * (web >=700); phone/Android không import file này.
 */
export const V45 = {
  bg: "#0E0F13", win: "#17181E", side: "#131419", panel: "#1E1F27",
  panel2: "#24252F", card: "#22232D", line: "rgba(255,255,255,0.08)",
  text: "#F5F5F7", muted: "#A9ACB8", muted2: "#7E8190",
  purple1: "#6D1660", purple2: "#A31D7E", violet: "#7C3AED",
  blue: "#A9D7F7", blueD: "#173A56", green: "#164C39", greenL: "#7FE3B1",
  orange1: "#F6A21E", orange2: "#F2760A", pink: "#EC2C6D", red: "#FF5C5C",
  inputBg: "#17181F", focus: "#8B5CF6", radius: 18,
} as const;

/** Icon nét mảnh demo V45 (ICONS trong demo.html, viewBox 24, stroke 1.8). */
export type V45IconName =
  | "grid" | "bolt" | "wrench" | "file" | "swap" | "box" | "users"
  | "save" | "user" | "gear" | "lock" | "chart" | "phone" | "shield"
  | "search" | "bell" | "sliders" | "wallet" | "receipt" | "clock"
  | "trend" | "cash" | "update" | "battery" | "cable" | "charger"
  | "ear" | "sim" | "glass" | "screen" | "camera" | "plus" | "x"
  | "check" | "alert" | "cloud" | "qr" | "download" | "upload";

const PATHS: Record<V45IconName, React.ReactNode> = {
  grid: (<><Rect x="3" y="3" width="7" height="7" rx="1.5" /><Rect x="14" y="3" width="7" height="7" rx="1.5" /><Rect x="3" y="14" width="7" height="7" rx="1.5" /><Rect x="14" y="14" width="7" height="7" rx="1.5" /></>),
  bolt: <Path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />,
  wrench: <Path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7z" />,
  file: (<><Path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6z" /><Path d="M14 3v6h6M9 14h6M9 17h4" /></>),
  swap: <Path d="M7 4 3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8" />,
  box: (<><Path d="M21 8 12 3 3 8v8l9 5 9-5V8z" /><Path d="M3 8l9 5 9-5M12 13v8" /></>),
  users: (<><Circle cx="9" cy="8" r="3.5" /><Path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 15.3c1.6.7 2.7 2.2 3 4.7" /></>),
  save: (<><Path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><Path d="M17 21v-8H7v8M7 3v5h8" /></>),
  user: (<><Circle cx="12" cy="8" r="4" /><Path d="M4 21c.9-4 4.2-6 8-6s7.1 2 8 6" /></>),
  gear: (<><Circle cx="12" cy="12" r="3.2" /><Path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>),
  lock: (<><Rect x="4" y="11" width="16" height="10" rx="2" /><Path d="M8 11V7a4 4 0 0 1 8 0v4" /></>),
  chart: <Path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  phone: <Path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.25a2 2 0 0 1 2.1-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.9z" />,
  shield: (<><Path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z" /><Path d="m9 11.5 2 2 4-4.5" /></>),
  search: (<><Circle cx="11" cy="11" r="7" /><Path d="m21 21-4.3-4.3" /></>),
  bell: (<><Path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><Path d="M13.7 21a2 2 0 0 1-3.4 0" /></>),
  sliders: <Path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h13M21 18h-1M14 4v4M8 10v4M17 16v4" />,
  wallet: (<><Rect x="3" y="6" width="18" height="14" rx="3" /><Path d="M3 10h18M16 15h2" /></>),
  receipt: <Path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  clock: (<><Circle cx="12" cy="12" r="9" /><Path d="M12 7v5l3 2" /></>),
  trend: <Path d="m3 17 6-6 4 4 8-8M15 7h6v6" />,
  cash: (<><Rect x="2" y="6" width="20" height="12" rx="2" /><Circle cx="12" cy="12" r="3" /></>),
  update: <Path d="M21 12a9 9 0 1 1-2.6-6.3M21 4v5h-5" />,
  battery: (<><Rect x="2" y="8" width="17" height="9" rx="2" /><Path d="M22 11v3M6 11v3M10 11v3" /></>),
  cable: <Path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5" />,
  charger: (<><Path d="M9 2v5M15 2v5M7 7h10v4a5 5 0 0 1-10 0zM12 16v6" /></>),
  ear: <Path d="M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z" />,
  sim: (<><Path d="M7 3h7l5 5v13H7z" /><Rect x="10" y="12" width="5" height="6" rx="1" /></>),
  glass: (<><Rect x="7" y="2" width="10" height="20" rx="2.5" /><Path d="m9 18 6-12" /></>),
  screen: (<><Rect x="7" y="2" width="10" height="20" rx="2.5" /><Path d="M11 18h2" /></>),
  camera: (<><Rect x="3" y="7" width="18" height="13" rx="2" /><Circle cx="12" cy="13" r="3.5" /><Path d="M8 7l1.5-3h5L16 7" /></>),
  plus: <Path d="M12 5v14M5 12h14" />,
  x: <Path d="M6 6l12 12M18 6 6 18" />,
  check: <Path d="m4 12.5 5 5L20 6.5" />,
  alert: (<><Path d="M12 3 2.5 20h19z" /><Path d="M12 10v4M12 17.5h.01" /></>),
  cloud: <Path d="M17.5 18a4.5 4.5 0 0 0 .4-9A7 7 0 0 0 4.3 11 4 4 0 0 0 6 18z" />,
  qr: (<><Rect x="3" y="3" width="7" height="7" rx="1" /><Rect x="14" y="3" width="7" height="7" rx="1" /><Rect x="3" y="14" width="7" height="7" rx="1" /><Path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M18 18h3v3h-3z" /></>),
  download: <Path d="M12 3v12m0 0 5-5m-5 5-5-5M4 21h16" />,
  upload: <Path d="M12 15V3m0 0 5 5m-5-5-5 5M4 21h16" />,
};

export function V45Icon({ name, size = 17, color = "#E8E9EE", strokeWidth = 1.8 }: {
  name: V45IconName; size?: number; color?: string; strokeWidth?: number;
}) {
  return (
    <Svg testID={`v45-icon-${name}`} width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </Svg>
  );
}

/** Thẻ demo .card: gradient panel2->panel, viền line, bo 18, bóng .28. */
export function v45Card(colors: ReturnType<typeof useColors>): ViewStyle {
  return {
    borderWidth: 1, borderColor: colors.border, borderRadius: V45.radius,
    backgroundColor: colors.surface, padding: 16,
    shadowColor: "#000000", shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28, shadowRadius: 26,
  };
}

/** Input demo: nền #17181f, viền line, bo 10, padding 9x11, chữ 13.5. */
export function v45Input(focused = false): ViewStyle {
  return {
    borderWidth: 1, borderColor: focused ? V45.focus : V45.line,
    borderRadius: 10, paddingHorizontal: 11, paddingVertical: 9,
    backgroundColor: V45.inputBg,
  };
}

/** Modal demo .modal-box: gradient #262733->#1c1d26, bo 22, pad 22x24. */
export function v45ModalCard(maxWidth = 640): ViewStyle {
  return {
    width: "100%", maxWidth, alignSelf: "center", borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)", borderRadius: 22,
    paddingVertical: 22, paddingHorizontal: 24, gap: 12,
    backgroundColor: "#1C1D26",
    shadowColor: "#000000", shadowOffset: { width: 0, height: 30 },
    shadowOpacity: 0.6, shadowRadius: 80,
  };
}
export const V45_MODAL_OVERLAY = "rgba(5,6,9,0.66)";

/**
 * Đầu màn Windows: demo KHÔNG có eyebrow/tiêu đề trùng topbar — chỉ
 * hàng toolbar chứa nút hành động bên phải (nếu màn có). Props cũ giữ
 * để caller không vỡ; eyebrow/title/sub không render nữa.
 */
export function V45Head(props: {
  eyebrow: string; title: string; sub: string; compact?: boolean;
  right?: React.ReactNode;
}) {
  if (!props.right) return null;
  return (
    <View testID="v45-toolbar" style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 10, flexWrap: "wrap", marginBottom: 13 }}>
      {props.right}
    </View>
  );
}

export type V45KpiItem = { label: string; value: string; sub?: string; testID?: string; tone?: string };

/** KPI demo .kpi-row/.kpi: không icon, nhãn 11.5 muted, số 21. */
export function V45Kpis({ items }: { items: V45KpiItem[] }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
      {items.map((k) => (
        <View key={k.label} style={[v45Card(colors), { flexGrow: 1, flexBasis: items.length >= 5 ? 180 : 220, minWidth: items.length >= 5 ? 170 : 200 }]}>
          <Text style={{ color: V45.muted, fontSize: 11.5 }}>{k.label}</Text>
          <Text testID={k.testID} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.62}
            style={{ color: k.tone ?? V45.text, fontSize: 21, lineHeight: 26, fontWeight: "800", letterSpacing: -0.3, marginTop: 3, fontVariant: ["tabular-nums"] }}>
            {k.value}
          </Text>
          {k.sub ? <Text style={{ color: V45.muted, fontSize: 11.5, marginTop: 2 }}>{k.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Chip demo .chip: pill trắng .07, active trắng chữ #17181e. */
export function V45Chip(props: { label: string; active: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={props.testID} accessibilityRole="button" accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }} onPress={props.onPress}
      style={{ borderWidth: 1, borderColor: "transparent", backgroundColor: props.active ? "#FFFFFF" : "rgba(255,255,255,0.07)", borderRadius: 999, paddingHorizontal: 15, paddingVertical: 8 }}>
      <Text style={{ color: props.active ? "#17181E" : "#D7D9E0", fontSize: 12.5, fontWeight: "600" }}>{props.label}</Text>
    </Pressable>
  );
}

/** Gradient nut chinh demo .btn.primary: linear-gradient(90deg,
 * var(--purple2) #A31D7E, #7C3AED) — vong 4 B4: ban cu dao chieu
 * 135deg violet->magenta nhin magenta lech demo. Mot implementation
 * cho toan ho modal/nut chinh Windows. */
export const V45_PRIMARY_GRADIENT = "linear-gradient(90deg,#A31D7E,#7C3AED)";

/** Nút chính demo .btn.primary: gradient tím demo (V45_PRIMARY_GRADIENT). */
export function V45PrimaryButton(props: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={props.testID} accessibilityRole="button" accessibilityLabel={props.label} onPress={props.onPress}
      style={{ minHeight: 38, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#7C3AED", backgroundImage: V45_PRIMARY_GRADIENT as any }}>
      <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "600" }}>{props.label}</Text>
    </Pressable>
  );
}

/** Toggle demo .toggle: 48x27, bật xanh lá #1d9d63, núm trắng 21. */
export function V45Toggle(props: { on: boolean; onToggle: () => void; testID?: string; label?: string }) {
  return (
    <Pressable testID={props.testID} accessibilityRole="switch" accessibilityLabel={props.label}
      accessibilityState={{ checked: props.on }} onPress={props.onToggle}
      style={{ width: 48, height: 27, borderRadius: 999, backgroundColor: props.on ? "#1D9D63" : "rgba(255,255,255,0.14)", justifyContent: "center", paddingHorizontal: 3, flexShrink: 0 }}>
      <View style={{ width: 21, height: 21, borderRadius: 999, backgroundColor: "#FFFFFF", alignSelf: props.on ? "flex-end" : "flex-start" }} />
    </Pressable>
  );
}

/** Pill trạng thái demo .pill (pink/green/amber/blue/gray/purple). */
export function V45Pill({ label, tone = "gray" }: { label: string; tone?: "pink" | "green" | "amber" | "blue" | "gray" | "purple" }) {
  const map = {
    pink: ["rgba(236,44,109,0.18)", "#FF8FB4"], green: ["rgba(46,204,133,0.16)", "#6FE3AE"],
    amber: ["rgba(246,162,30,0.18)", "#FFC46B"], blue: ["rgba(96,165,250,0.18)", "#93C5FD"],
    gray: ["rgba(255,255,255,0.10)", "#CFD1DA"], purple: ["rgba(168,85,247,0.20)", "#D0A2FF"],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: bg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 }}>
      <Text style={{ color: fg, fontSize: 11, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}


const PRODUCT_TILE: Record<string, { bg: string; fg: string }> = {
  battery: { bg: "rgba(46,204,133,0.18)", fg: "#6FE3AE" },
  screen: { bg: "rgba(96,165,250,0.18)", fg: "#93C5FD" },
  camera: { bg: "rgba(168,85,247,0.20)", fg: "#D0A2FF" },
  cable: { bg: "rgba(246,162,30,0.18)", fg: "#FFC46B" },
  charger: { bg: "rgba(242,118,10,0.20)", fg: "#FFB37A" },
  ear: { bg: "rgba(236,44,109,0.18)", fg: "#FF8FB4" },
  sim: { bg: "rgba(45,212,191,0.18)", fg: "#5EEAD4" },
  glass: { bg: "rgba(169,215,247,0.18)", fg: "#A9D7F7" },
};

/** Tile món hàng Windows demo: ô màu 42 bo 13, icon nét mảnh. */
export function V45ProductTile({ kind, size = 42 }: { kind: V45IconName; size?: number }) {
  const tone = PRODUCT_TILE[kind] ?? PRODUCT_TILE.charger;
  const box = Math.max(34, Math.min(42, size));
  return (
    <View testID={`v45-product-tile-${kind}`} style={{ width: box, height: box, borderRadius: 13, backgroundColor: tone.bg, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <V45Icon name={kind} size={Math.round(box * 0.52)} color={tone.fg} />
    </View>
  );
}

export const v45GhostButton: ViewStyle = {
  minHeight: 38, borderRadius: 999, paddingHorizontal: 16,
  alignItems: "center", justifyContent: "center",
  backgroundColor: "rgba(255,255,255,0.07)",
};
export const v45DangerButton: ViewStyle = {
  ...v45GhostButton, backgroundColor: "rgba(255,92,92,0.16)",
};
export const v45GreenButton: ViewStyle = {
  ...v45GhostButton, backgroundColor: "#164C39",
};
