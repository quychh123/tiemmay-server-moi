import React from "react";
import { OBSIDIAN } from "@/lib/obsidian";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { StyleSheet, Text } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useCounterMode } from "@/lib/counter-mode";
import { V45 } from "@/components/v45-ui";

// Nút chuyển chế độ quầy (đợt v2.0, Q1/H1): chỉ ADMIN thấy — SALES trả null
// nên không bao giờ thấy nút hay bật được xem vốn. Bấm để GIẤU vốn/lãi
// (hiện "Nhân viên quầy") hoặc hiện lại (hiện "Chế độ Admin"). Toàn app:
// đặt ở header các màn có vốn/lãi.
export function CounterModeToggle() {
  const colors = useColors();
  const { isAdmin } = useIsAdmin();
  const { counterMode, toggleCounterMode } = useCounterMode();
  if (!isAdmin) return null;
  return (
    <Pressable
      testID="counter-mode-toggle"
      onPress={toggleCounterMode}
      style={[
        styles.pill,
        {
          backgroundColor: colors.foreground === OBSIDIAN.ink ? (counterMode ? OBSIDIAN.fchipOn : "transparent") : counterMode ? "rgba(168,85,247,0.20)" : "rgba(255,255,255,0.07)",
          borderColor: colors.foreground === OBSIDIAN.ink ? (counterMode ? "transparent" : OBSIDIAN.fchipRim) : "transparent",
          ...(colors.foreground === OBSIDIAN.ink ? { minHeight: 48, justifyContent: "center", paddingHorizontal: 14 } : { minHeight: 38, justifyContent: "center", paddingHorizontal: 16 }),
        },
      ]}
    >
      <Text style={[styles.pillText, { color: colors.foreground === OBSIDIAN.ink ? (counterMode ? colors.primary : colors.foreground) : counterMode ? "#D0A2FF" : V45.text }]}>
        {counterMode ? "Chế độ Admin" : "Nhân viên quầy"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 12, fontWeight: "700" },
});
