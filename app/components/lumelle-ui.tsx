import React from "react";
import { Text, View, type ViewStyle } from "react-native";

import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { useColors } from "@/hooks/use-colors";
import { SquircleIcon, type SquircleIconName } from "@/components/squircle-icon";

/**
 * V45 Windows dùng chung (anh chốt áp 25/12, thay Lumelle): thẻ tối
 * bo 18 padding 16, head gọn (tiêu đề màn ở topbar shell), KPI thẻ
 * tối, chip pill trắng khi active. Tên export giữ nguyên để không
 * vỡ caller/testID; chỉ gắn nhánh Windows rộng, phone không chạm.
 */
export function lumelleCard(colors: ReturnType<typeof useColors>): ViewStyle {
  return {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.surface,
    padding: 16,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 24 },
    shadowOpacity: 0.28,
    shadowRadius: 26,
  };
}

export function LumelleHead(props: {
  eyebrow: string;
  title: string;
  sub: string;
  compact?: boolean;
  right?: React.ReactNode;
}) {
  const colors = useColors();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 18,
        flexWrap: "wrap",
        marginHorizontal: 4,
        marginTop: 8,
        marginBottom: 17,
      }}
    >
      <View style={{ flex: 1, minWidth: 280 }}>
        <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.4 }}>
          {props.eyebrow}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
          style={{
            color: colors.foreground,
            fontSize: props.compact ? 20 : 22,
            lineHeight: props.compact ? 24 : 26,
            fontWeight: "800",
            letterSpacing: -0.4,
            marginTop: 4,
            marginBottom: 4,
          }}
        >
          {props.title}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 14 }}>{props.sub}</Text>
      </View>
      {props.right ?? null}
    </View>
  );
}

export type LumelleKpiItem = { label: string; value: string; sub?: string; testID?: string; icon?: SquircleIconName };

// Icon KPI Windows theo nhãn (demo KPI squircle 36): một map duy nhất.
function kpiIcon(label: string): SquircleIconName {
  const l = label.toUpperCase();
  if (l.includes("NỢ")) return "clock";
  if (l.includes("LỜI") || l.includes("LÃI")) return "trend";
  if (l.includes("DOANH THU")) return "chart";
  if (l.includes("DƯ") || l.includes("QUỸ")) return "wallet";
  if (l.includes("HOÀN")) return "update";
  if (l.includes("THU")) return "cash";
  if (l.includes("CHI")) return "receipt";
  if (l.includes("KHÁCH")) return "people";
  if (l.includes("PHIẾU") || l.includes("SỬA")) return "wrench";
  if (l.includes("KHO") || l.includes("TỒN")) return "box";
  if (l.includes("ĐƠN")) return "receipt";
  return "chart";
}

export function LumelleKpis({ items }: { items: LumelleKpiItem[] }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
      {items.map((k) => (
        <View
          key={k.label}
          // 5 the (So quy them Hoan 17/12): basis 220 lam the cuoi
          // rot hang full-width; co basis de 5 the can 1 hang 1440.
          style={[lumelleCard(colors), { flexGrow: 1, flexBasis: items.length >= 5 ? 180 : 220, minWidth: items.length >= 5 ? 170 : 200, padding: items.length >= 5 ? 14 : 20 }]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <SquircleIcon name={k.icon ?? kpiIcon(k.label)} size={36} />
            <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "700", letterSpacing: 0.4, flex: 1 }}>
              {k.label}
            </Text>
          </View>
          <Text
            testID={k.testID}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.62}
            style={{
              color: colors.foreground,
              fontSize: items.length >= 5 ? 20 : 24,
              lineHeight: items.length >= 5 ? 24 : 28,
              fontWeight: "800",
              letterSpacing: -0.8,
              marginTop: 9,
              marginBottom: 6,
              fontVariant: ["tabular-nums"],
            }}
          >
            {k.value}
          </Text>
          {k.sub ? <Text style={{ color: colors.muted, fontSize: 13 }}>{k.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

export function LumelleChip(props: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      onPress={props.onPress}
      style={{
        borderWidth: 1,
        borderColor: props.active ? "#FFFFFF" : colors.border,
        backgroundColor: props.active ? "#FFFFFF" : "rgba(255,255,255,0.07)",
        borderRadius: 999,
        paddingHorizontal: 14,
        paddingVertical: 8,
      }}
    >
      <Text
        style={{
          color: props.active ? "#17181E" : "#D7D9E0",
          fontSize: 13,
          fontWeight: "750",
        } as never}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

/** Nút chính gradient accent2→accent của demo (bản phẳng token). */
export function LumellePrimaryButton(props: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{
        minHeight: 42,
        borderRadius: 999,
        paddingHorizontal: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.primary,
      }}
    >
      <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>{props.label}</Text>
    </Pressable>
  );
}
