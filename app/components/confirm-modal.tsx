import React from "react";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import { GlassMaterialize, GlassPressable as Pressable } from "@/components/liquid-glass";
import { Modal, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { V45, V45_MODAL_OVERLAY, V45_PRIMARY_GRADIENT, v45ModalCard } from "@/components/v45-ui";

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  // Chỉ 1 nút hành động (thông báo): ẩn nút Hủy. Dùng cho các Alert.alert
  // 1 nút trên web — Alert.alert là no-op trên web nên phải hiện Modal thật.
  singleAction?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy bỏ",
  destructive = false,
  busy = false,
  singleAction = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const colors = useColors();
  const isPhone = useIsPhoneFrame();

  return (
    // statusBarTranslucent + navigationBarTranslucent o MOI Modal
    // (ghost trang vong 2): dialog Android edge-to-edge, backdrop toi
    // phu kin thanh he thong nhu overlay demo — thieu thi thanh trang
    // thai/dieu huong loe trang khi mo sheet tren MIUI. Web bo qua.
    <Modal statusBarTranslucent navigationBarTranslucent visible={visible} transparent animationType="none" onRequestClose={onCancel}>
      <View style={[styles.backdrop, isPhone ? { justifyContent: "flex-end", padding: 10, backgroundColor: "rgba(4,7,14,0.66)" } : { backgroundColor: V45_MODAL_OVERLAY, padding: 26 }]}>
        <GlassMaterialize style={[styles.card, isPhone ? { backgroundColor: OBSIDIAN.sheet, borderColor: OBSIDIAN.rim, borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap, maxWidth: 520 } : v45ModalCard(520)]}>
          {isPhone ? <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: "#C9D4E2", alignSelf: "center" }} /> : null}
          <Text style={[styles.title, { color: colors.foreground, ...(isPhone ? { fontSize: 19, letterSpacing: -0.4 } : { fontSize: 18 }) }]}>{title}</Text>
          <Text style={[styles.message, { color: isPhone ? "#5F646E" : colors.muted }]}>{message}</Text>
          <View style={[styles.actions, isPhone && { gap: 10 }]}>
            {singleAction ? null : (
              <Pressable
                disabled={busy}
                onPress={onCancel}
                style={({ pressed }) => [
                  styles.btn,
                  {
                    borderColor: isPhone ? OBSIDIAN.rim : "transparent",
                    backgroundColor: isPhone ? "#FFFFFF" : "rgba(255,255,255,0.06)",
                    ...(isPhone ? { flex: 1, borderRadius: 999, paddingVertical: 10, minHeight: OBSIDIAN_FORM.btnHeight, justifyContent: "center" } : { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, minWidth: 0 }),
                    opacity: pressed || busy ? 0.65 : 1,
                  },
                ]}
              >
                <Text style={[styles.btnText, { color: colors.foreground }]}>{cancelLabel}</Text>
              </Pressable>
            )}
            <Pressable
              glassVariant={destructive ? "regular" : "prominent"}
              disabled={busy}
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.btn,
                {
                  borderColor: "transparent",
                  backgroundColor: isPhone ? (destructive ? colors.error : OBSIDIAN.cta) : destructive ? "rgba(255,92,92,0.18)" : "#7C3AED",
                  ...(!isPhone && !destructive ? ({ backgroundImage: V45_PRIMARY_GRADIENT } as never) : {}),
                  ...(isPhone ? { flex: 1, borderRadius: 999, paddingVertical: 10, minHeight: OBSIDIAN_FORM.btnHeight, justifyContent: "center" } : { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, minWidth: 0 }),
                  opacity: pressed || busy ? 0.75 : 1,
                },
              ]}
            >
              <Text style={[styles.btnText, { color: !isPhone && destructive ? "#FFB3B3" : "#FFFFFF", ...(isPhone ? { fontWeight: "900" } : { fontSize: 13, fontWeight: "600" }) }]}>
                {busy ? "Đang xử lý..." : confirmLabel}
              </Text>
            </Pressable>
          </View>
        </GlassMaterialize>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.58)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: { width: "100%", maxWidth: 440, borderRadius: 16, borderWidth: 1, padding: 20, gap: 12 },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 6,
  },
  btn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, minWidth: 100, alignItems: "center" },
  btnText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
