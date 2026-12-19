import React, { useId } from "react";
import { View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { productIsoKind, type ProductIsoKind } from "@/components/product-iso-kind";

// Icon món hàng mẫu 2 "Squircle 3D Vật Thể" (anh duyệt 19/12) — dùng
// NGUYÊN CSS .iso + SVG ISO_SVG trong
// Preview_Icon_HienDai_3PhongCach.html, chuyển sang react-native-svg
// (đã có sẵn trong APK VC19, không native module mới). Chỉ chỉnh theo
// anh dặn: sáng hơn (nền .18->.30, đáy rgba(15,23,42,.85)->
// rgba(30,41,59,.80), viền .22->.35), vật thể to hơn (SVG 32->36 trên
// khung 50), cáp dễ nhận (nét 3->3.6, đầu cắm #cbd5e1/#e2e8f0->#ffffff, chấu pin/viền xám demo (94a3b8)->#a8b6c8).
// Hình học/màu gradient 6 vật thể giữ nguyên demo.
//
// .iso gốc: width/height 50, border-radius 18, nền
// radial-gradient(circle at 30% 25%, rgba(255,255,255,.18),
// rgba(15,23,42,.85)), border 1px rgba(255,255,255,.22), bóng
// inset 0 2px 3px rgba(255,255,255,.35) + 0 10px 20px rgba(0,0,0,.4).
// Ở đây khung co theo `size` (tỷ lệ bo 18/50, vật thể 36/50 giữ
// nguyên), nền radial vẽ bằng Svg, viền + bóng ngoài bằng View,
// vệt sáng trong bằng ellipse trắng mờ góc trên-trái.

function IsoObject({ kind, size, uid }: { kind: ProductIsoKind; size: number; uid: string }) {
  // Nguyên ISO_SVG demo (viewBox 0 0 36 36), chỉ cáp chỉnh nét/đầu cắm.
  switch (kind) {
    case "battery":
      return (
        <Svg viewBox="0 0 36 36" width={size} height={size}>
          <Defs>
            <LinearGradient id={`${uid}gb`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#34d399" />
              <Stop offset="100%" stopColor="#059669" />
            </LinearGradient>
          </Defs>
          <Rect x="14" y="3" width="8" height="3" rx="1.5" fill="#a8b6c8" />
          <Rect x="9" y="6" width="18" height="26" rx="5" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
          <Rect x="11.5" y="13" width="13" height="16.5" rx="3" fill={`url(#${uid}gb)`} />
          <Path d="M18 16v7M14.5 19.5h7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        </Svg>
      );
    case "screen":
      return (
        <Svg viewBox="0 0 36 36" width={size} height={size}>
          <Defs>
            <LinearGradient id={`${uid}gs`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#38bdf8" />
              <Stop offset="100%" stopColor="#2563eb" />
            </LinearGradient>
          </Defs>
          <Rect x="9" y="4" width="18" height="28" rx="4.5" fill="#0f172a" stroke="#a8b6c8" strokeWidth="1.5" />
          <Rect x="11" y="6" width="14" height="24" rx="3" fill={`url(#${uid}gs)`} />
          <Path d="M13 24L23 11" stroke="rgba(255,255,255,.65)" strokeWidth="2.5" strokeLinecap="round" />
        </Svg>
      );
    case "camera":
      return (
        <Svg viewBox="0 0 36 36" width={size} height={size}>
          <Defs>
            <RadialGradient id={`${uid}gc`}>
              <Stop offset="20%" stopColor="#c084fc" />
              <Stop offset="70%" stopColor="#312e81" />
              <Stop offset="100%" stopColor="#0f172a" />
            </RadialGradient>
          </Defs>
          <Rect x="5" y="7" width="26" height="22" rx="7" fill="#334155" stroke="#a8b6c8" strokeWidth="1.4" />
          <Circle cx="18" cy="18" r="7.5" fill={`url(#${uid}gc)`} stroke="#cbd5e1" strokeWidth="1.5" />
          <Circle cx="15.5" cy="15.5" r="2" fill="rgba(255,255,255,.7)" />
        </Svg>
      );
    case "cable":
      return (
        <Svg viewBox="0 0 36 36" width={size} height={size}>
          <Defs>
            <LinearGradient id={`${uid}gcb`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#22d3ee" />
              <Stop offset="100%" stopColor="#0284c7" />
            </LinearGradient>
          </Defs>
          <Rect x="11" y="5" width="6" height="5" rx="1" fill="#ffffff" />
          <Rect x="9.5" y="10" width="9" height="7" rx="2.5" fill={`url(#${uid}gcb)`} />
          <Path d="M14 17v6a5.5 5.5 0 0 0 11 0v-7" fill="none" stroke="#38bdf8" strokeWidth="3.6" strokeLinecap="round" />
          <Rect x="22" y="11" width="6" height="5" rx="1.5" fill="#ffffff" />
        </Svg>
      );
    case "charger":
      return (
        <Svg viewBox="0 0 36 36" width={size} height={size}>
          <Defs>
            <LinearGradient id={`${uid}gch`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#fbbf24" />
              <Stop offset="100%" stopColor="#ea580c" />
            </LinearGradient>
          </Defs>
          <Path d="M14 5v5M22 5v5" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
          <Rect x="9" y="10" width="18" height="20" rx="5" fill={`url(#${uid}gch)`} />
          <Path d="M19 14l-4 6h4.5l-2 6 5-6.5H18L19 14z" fill="#fff" />
        </Svg>
      );
    case "ear":
      return (
        <Svg viewBox="0 0 36 36" width={size} height={size}>
          <Defs>
            <LinearGradient id={`${uid}ge`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#f472b6" />
              <Stop offset="100%" stopColor="#8b5cf6" />
            </LinearGradient>
          </Defs>
          <Path d="M7 20v-2a11 11 0 0 1 22 0v2" fill="none" stroke="#cbd5e1" strokeWidth="2.8" strokeLinecap="round" />
          <Rect x="5" y="18" width="6" height="10" rx="3" fill={`url(#${uid}ge)`} />
          <Rect x="25" y="18" width="6" height="10" rx="3" fill={`url(#${uid}ge)`} />
        </Svg>
      );
  }
}

export function ProductIsoIcon({
  product,
  size = 50,
}: {
  product: { kind: string; name: string };
  size?: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const kind = productIsoKind(product);
  const radius = (size * 18) / 50; // .iso border-radius 18 trên khung 50
  const objectSize = (size * 36) / 50; // vật thể 36 (demo 32, anh dặn to chút)
  return (
    <View
      testID={`product-iso-icon-${kind}`}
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
        {/* Bóng inset .iso: inset 0 2px 3px rgba(255,255,255,.35) */}
        <Ellipse cx={size * 0.5} cy={size * 0.01} rx={size * 0.38} ry={size * 0.09} fill="#ffffff" opacity={0.35} clipPath={`url(#${uid}clip)`} />
      </Svg>
      <IsoObject kind={kind} size={objectSize} uid={uid} />
    </View>
  );
}
