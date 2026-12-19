import React, { useId } from "react";
import { View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

// Squircle 3D Vật Thể toàn app (anh chốt 19/12, demo
// demo-trong-suot-squircle-1912): MỘT khung .iso duy nhất cho icon
// hàng hóa (nguyên ISO_SVG mẫu 2 anh gửi, đã live 1813) + icon chức
// năng mở rộng cùng hệ trong demo (suy luận đã khai ở báo cáo demo).
// Khung .iso: bo 18/50, nền radial 30%/25% sáng hơn bản gốc theo anh
// dặn đợt 1813 (.18->.30, đáy rgba(30,41,59,.80), viền .35), vật thể
// 36/50, vệt sáng inset ellipse, bóng ngoài co theo size.
// Chỉnh tối thiểu so demo (khai rõ): cờ lê Phiếu bỏ máy nền, cờ lê
// amber to giữa cho rõ cỡ nhỏ; bánh răng Hệ thống đổi xám slate bệt
// -> gradient indigo + vòng trắng; ví Sổ quỹ đổi xanh lá -> indigo
// để không nhầm tiền mặt (cash giữ xanh lá). Xám demo -> #a8b6c8
// như đợt sáng 1813. react-native-svg sẵn trong APK VC19, không
// native module mới.
export type SquircleIconName =
  | "battery" | "screen" | "camera" | "cable" | "charger" | "ear" | "sim" | "glass"
  | "logo" | "home" | "bolt" | "box" | "wrench" | "receipt" | "people" | "wallet"
  | "check" | "gear" | "shield" | "cloud" | "user" | "sliders" | "chart" | "cash"
  | "qr" | "bell" | "clock" | "trend" | "phone" | "search" | "plus" | "more"
  | "update" | "x" | "alert";

const GRADS: Record<string, [string, string]> = {
  gb: ["#34d399", "#059669"], gs: ["#38bdf8", "#2563eb"], gcb: ["#22d3ee", "#0284c7"],
  gch: ["#fbbf24", "#ea580c"], ge: ["#f472b6", "#8b5cf6"], glime: ["#e7fb8a", "#84cc16"],
  gamber: ["#fde68a", "#f59e0b"], grose: ["#fda4af", "#e11d48"], gteal: ["#5eead4", "#0d9488"],
  gindigo: ["#a5b4fc", "#4f46e5"],
};

function IsoObject({ name, size, uid }: { name: SquircleIconName; size: number; uid: string }) {
  const g = (n: string) => `url(#${uid}${n})`;
  let body: React.ReactNode = null;
  switch (name) {
    case "battery":
      body = (<><Rect x="14" y="3" width="8" height="3" rx="1.5" fill="#a8b6c8" /><Rect x="9" y="6" width="18" height="26" rx="5" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" /><Rect x="11.5" y="13" width="13" height="16.5" rx="3" fill={g("gb")} /><Path d="M18 16v7M14.5 19.5h7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></>); break;
    case "screen":
      body = (<><Rect x="9" y="4" width="18" height="28" rx="4.5" fill="#0f172a" stroke="#a8b6c8" strokeWidth="1.5" /><Rect x="11" y="6" width="14" height="24" rx="3" fill={g("gs")} /><Path d="M13 24L23 11" stroke="rgba(255,255,255,.65)" strokeWidth="2.5" strokeLinecap="round" /></>); break;
    case "camera":
      body = (<><Rect x="5" y="7" width="26" height="22" rx="7" fill="#334155" stroke="#a8b6c8" strokeWidth="1.4" /><Circle cx="18" cy="18" r="7.5" fill={g("gc")} stroke="#cbd5e1" strokeWidth="1.5" /><Circle cx="15.5" cy="15.5" r="2" fill="rgba(255,255,255,.7)" /></>); break;
    case "cable":
      body = (<><Rect x="11" y="5" width="6" height="5" rx="1" fill="#ffffff" /><Rect x="9.5" y="10" width="9" height="7" rx="2.5" fill={g("gcb")} /><Path d="M14 17v6a5.5 5.5 0 0 0 11 0v-7" fill="none" stroke="#38bdf8" strokeWidth="3.6" strokeLinecap="round" /><Rect x="22" y="11" width="6" height="5" rx="1.5" fill="#ffffff" /></>); break;
    case "charger":
      body = (<><Path d="M14 5v5M22 5v5" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" /><Rect x="9" y="10" width="18" height="20" rx="5" fill={g("gch")} /><Path d="M19 14l-4 6h4.5l-2 6 5-6.5H18L19 14z" fill="#fff" /></>); break;
    case "ear":
      body = (<><Path d="M7 20v-2a11 11 0 0 1 22 0v2" fill="none" stroke="#cbd5e1" strokeWidth="2.8" strokeLinecap="round" /><Rect x="5" y="18" width="6" height="10" rx="3" fill={g("ge")} /><Rect x="25" y="18" width="6" height="10" rx="3" fill={g("ge")} /></>); break;
    case "sim":
      body = (<><Path d="M11 4h11l7 7v21H11z" fill={g("gamber")} /><Rect x="15" y="15" width="10" height="12" rx="2" fill="rgba(255,255,255,.9)" /><Path d="M15 21h10M20 15v12" stroke="#d97706" strokeWidth="1.8" /></>); break;
    case "glass":
      body = (<><Rect x="10" y="4" width="16" height="28" rx="4.5" fill="rgba(125,211,252,.28)" stroke="#7dd3fc" strokeWidth="1.8" /><Path d="M13 26L23 10" stroke="rgba(255,255,255,.85)" strokeWidth="2.6" strokeLinecap="round" /><Path d="M14 30h8" stroke="#7dd3fc" strokeWidth="2.2" strokeLinecap="round" /></>); break;
    case "logo":
      body = (<><Rect x="10" y="5" width="16" height="26" rx="4.5" fill={g("glime")} /><Rect x="12.5" y="8.5" width="11" height="19" rx="2.5" fill="#16210a" opacity=".85" /><Path d="M15 22l4-6 3 3.5" stroke="#d7f75b" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>); break;
    case "home":
      body = (<><Path d="M18 5l12 11h-3.5v12a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V16H6z" fill={g("glime")} /><Rect x="14.5" y="20" width="7" height="10" rx="2" fill="#16210a" opacity=".8" /></>); break;
    case "bolt":
      body = (<><Rect x="6" y="8" width="24" height="21" rx="6" fill={g("gamber")} /><Path d="M19.5 12l-6 8h4.5l-2 7 7-8.5h-4.8z" fill="#fff" /></>); break;
    case "box":
      body = (<><Path d="M18 4l12 6v16l-12 6-12-6V10z" fill={g("gteal")} /><Path d="M6 10l12 6 12-6M18 16v16" stroke="rgba(255,255,255,.75)" strokeWidth="2.2" fill="none" strokeLinejoin="round" /></>); break;
    case "wrench":
      // Chỉnh khai rõ: bỏ máy nền demo (rối cỡ nhỏ), cờ lê amber to giữa.
      body = (<><Path d="M28.5 6.5a8.5 8.5 0 0 1-10.8 10.8L7 28a3.4 3.4 0 0 1-4.8-4.8l10.7-10.7A8.5 8.5 0 0 1 23.7 1.7L18.2 7.2l3.9 3.9z" fill={g("gamber")} stroke="rgba(255,255,255,.55)" strokeWidth="1" transform="translate(2 2) scale(.92)" /></>); break;
    case "receipt":
      body = (<><Path d="M9 4h18v28l-3-2.2L21 32l-3-2.2L15 32l-3-2.2L9 32z" fill={g("gs")} /><Path d="M13.5 11h9M13.5 16h9M13.5 21h5.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /></>); break;
    case "people":
      body = (<><Circle cx="14" cy="12" r="6" fill={g("ge")} /><Path d="M3 31a11 9 0 0 1 22 0z" fill={g("ge")} /><Circle cx="26" cy="14" r="4.6" fill="#cbd5e1" /><Path d="M24 22.5A9.5 8 0 0 1 34 31h-7a10 8.5 0 0 0-3-8.5z" fill="#a8b6c8" /></>); break;
    case "wallet":
      // Chỉnh khai rõ: indigo thay xanh lá demo, tránh nhầm cash.
      body = (<><Rect x="4" y="9" width="28" height="20" rx="6" fill={g("gindigo")} /><Rect x="4" y="9" width="28" height="6" rx="3" fill="rgba(255,255,255,.35)" /><Circle cx="26" cy="21" r="3" fill="#fff" /></>); break;
    case "check":
      body = (<><Rect x="7" y="5" width="22" height="27" rx="5" fill={g("gindigo")} /><Path d="M12.5 14l3 3 5.5-6M12.5 24l3 3 5.5-6" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>); break;
    case "gear":
      // Chỉnh khai rõ: indigo thay slate bệt demo + vòng trắng rõ.
      body = (<><Path d="M18 4l2.6 4.6 5.2-1.2 1 5.2 5 1.8-2 4.9 3.4 4-4.6 2.6.6 5.3-5.3-.8L21 35h-6l-2.9-4.6-5.3.8.6-5.3L2.8 23.3l3.4-4-2-4.9 5-1.8 1-5.2 5.2 1.2z" fill={g("gindigo")} transform="scale(.92) translate(1.5 1)" /><Circle cx="18" cy="18" r="5.5" fill="#1e293b" stroke="#ffffff" strokeWidth="1.8" /></>); break;
    case "shield":
      body = (<><Path d="M18 3l12 4v10c0 8-5 13.5-12 16C11 30.5 6 25 6 17V7z" fill={g("gteal")} /><Path d="M12.5 18l4 4 7-8" stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>); break;
    case "cloud":
      body = (<><Path d="M11 28a7 7 0 0 1-.8-13.9A10 10 0 0 1 29.6 17 6.5 6.5 0 0 1 28 28z" fill={g("gs")} /><Path d="M18 14v9M14.5 19.5L18 23l3.5-3.5" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>); break;
    case "user":
      body = (<><Circle cx="18" cy="12" r="7" fill={g("gamber")} /><Path d="M5 32a13 10.5 0 0 1 26 0z" fill={g("gamber")} /></>); break;
    case "sliders":
      body = (<><Rect x="6" y="6" width="24" height="24" rx="7" fill={g("gindigo")} /><Path d="M11 13h14M11 18h14M11 23h14" stroke="rgba(255,255,255,.65)" strokeWidth="2.4" strokeLinecap="round" /><Circle cx="16" cy="13" r="3" fill="#fff" /><Circle cx="22" cy="18" r="3" fill="#fff" /><Circle cx="14" cy="23" r="3" fill="#fff" /></>); break;
    case "chart":
      body = (<><Rect x="5" y="5" width="26" height="26" rx="7" fill={g("gb")} /><Path d="M11 25V17M18 25V11M25 25v-6" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" /></>); break;
    case "cash":
      body = (<><Rect x="3" y="10" width="30" height="17" rx="4" fill={g("gb")} /><Circle cx="18" cy="18.5" r="5" fill="rgba(255,255,255,.9)" /><Circle cx="8.5" cy="15" r="1.8" fill="rgba(255,255,255,.8)" /><Circle cx="27.5" cy="22" r="1.8" fill="rgba(255,255,255,.8)" /></>); break;
    case "qr":
      body = (<><Rect x="6" y="6" width="24" height="24" rx="6" fill="#f1f5f9" /><Path d="M11 11h6v6h-6zM19 11h6v6h-6zM11 19h6v6h-6z" fill="#0f172a" /><Path d="M20 20h2.6v2.6H20zM24 24h2.6v2.6H24z" fill="#0f172a" /></>); break;
    case "bell":
      body = (<><Path d="M18 4a10 10 0 0 1 10 10c0 7 2.5 9.5 4 11H4c1.5-1.5 4-4 4-11A10 10 0 0 1 18 4z" fill={g("gamber")} /><Circle cx="18" cy="29.5" r="3.2" fill="#fbbf24" /><Circle cx="27" cy="8" r="4" fill={g("grose")} stroke="#fff" strokeWidth="1.4" /></>); break;
    case "clock":
      body = (<><Circle cx="18" cy="18" r="14" fill={g("grose")} /><Path d="M18 10v8l6 4" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>); break;
    case "trend":
      body = (<><Rect x="5" y="5" width="26" height="26" rx="7" fill={g("glime")} /><Path d="M10 24l6-7 4.5 4L27 13" stroke="#16210a" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /><Path d="M21.5 13H27v5.5" stroke="#16210a" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>); break;
    case "phone":
      body = (<><Rect x="10" y="3" width="16" height="30" rx="4.5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.6" /><Rect x="12.5" y="6" width="11" height="21" rx="2.5" fill={g("ge")} /><Circle cx="18" cy="30" r="1.6" fill="#cbd5e1" /></>); break;
    case "search":
      body = (<><Circle cx="16" cy="16" r="10" fill="rgba(125,211,252,.30)" stroke="#7dd3fc" strokeWidth="3" /><Path d="M23.5 23.5L31 31" stroke="#e2e8f0" strokeWidth="4" strokeLinecap="round" /></>); break;
    case "plus":
      body = (<><Rect x="6" y="6" width="24" height="24" rx="8" fill={g("glime")} /><Path d="M18 12v12M12 18h12" stroke="#16210a" strokeWidth="3.4" strokeLinecap="round" /></>); break;
    case "more":
      body = (<><Rect x="5" y="5" width="11" height="11" rx="3.5" fill={g("gs")} /><Rect x="20" y="5" width="11" height="11" rx="3.5" fill={g("ge")} /><Rect x="5" y="20" width="11" height="11" rx="3.5" fill={g("gamber")} /><Rect x="20" y="20" width="11" height="11" rx="3.5" fill={g("gb")} /></>); break;
    case "update":
      body = (<><Path d="M29 18a11 11 0 1 1-3.2-7.8" fill="none" stroke={g("gteal")} strokeWidth="4" strokeLinecap="round" /><Path d="M30 4v8h-8" fill="none" stroke="#2dd4bf" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></>); break;
    case "x":
      body = (<><Circle cx="18" cy="18" r="14" fill={g("grose")} /><Path d="M12.5 12.5l11 11M23.5 12.5l-11 11" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" /></>); break;
    case "alert":
      body = (<><Path d="M18 4l15 27H3z" fill={g("gamber")} /><Path d="M18 14v8" stroke="#16210a" strokeWidth="3.2" strokeLinecap="round" /><Circle cx="18" cy="26.5" r="2" fill="#16210a" /></>); break;
  }
  return (
    <Svg viewBox="0 0 36 36" width={size} height={size}>
      <Defs>
        {Object.entries(GRADS).map(([n, [a, b]]) => (
          <LinearGradient key={n} id={`${uid}${n}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={a} />
            <Stop offset="100%" stopColor={b} />
          </LinearGradient>
        ))}
        <RadialGradient id={`${uid}gc`}>
          <Stop offset="20%" stopColor="#c084fc" />
          <Stop offset="70%" stopColor="#312e81" />
          <Stop offset="100%" stopColor="#0f172a" />
        </RadialGradient>
      </Defs>
      {body}
    </Svg>
  );
}

export function SquircleIcon({
  name,
  size = 36,
  testID,
}: {
  name: SquircleIconName;
  size?: number;
  testID?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const radius = (size * 18) / 50;
  const objectSize = (size * 36) / 50;
  return (
    <View
      testID={testID ?? `squircle-icon-${name}`}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.35)",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 10 * (size / 50) },
        shadowOpacity: 0.4,
        shadowRadius: 20 * (size / 50),
        elevation: 6,
      }}
    >
      <Svg width={size} height={size} style={{ position: "absolute", left: 0, top: 0 }}>
        <Defs>
          <RadialGradient id={`${uid}bg`} cx="30%" cy="25%" r="90%">
            <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.30" />
            <Stop offset="100%" stopColor="#1e293b" stopOpacity="0.80" />
          </RadialGradient>
        </Defs>
        <ClipPath id={`${uid}clip`}>
          <Rect x="0" y="0" width={size} height={size} rx={radius} />
        </ClipPath>
        <Rect x="0" y="0" width={size} height={size} rx={radius} fill={`url(#${uid}bg)`} />
        <Ellipse cx={size * 0.5} cy={size * 0.01} rx={size * 0.38} ry={size * 0.09} fill="#ffffff" opacity={0.35} clipPath={`url(#${uid}clip)`} />
      </Svg>
      <IsoObject name={name} size={objectSize} uid={uid} />
    </View>
  );
}
