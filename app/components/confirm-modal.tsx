import React from "react";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import { GlassMaterialize, GlassPressable as Pressable } from "@/components/liquid-glass";
import { Modal, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsPhoneFrame } from "@/components/phone-frame";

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
      <View style={[styles.backdrop, isPhone && { justifyContent: "flex-end", padding: 10, backgroundColor: "rgba(4,7,14,0.66)" }]}>
        <GlassMaterialize style={[styles.card, { backgroundColor: isPhone ? OBSIDIAN.sheet : colors.modalSurface, borderColor: isPhone ? OBSIDIAN.rim : colors.border, ...(isPhone ? { borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap, maxWidth: 520 } : null) }]}>
          {isPhone ? <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.25)", alignSelf: "center" }} /> : null}
          <Text style={[styles.title, { color: colors.foreground, ...(isPhone ? { fontSize: 19, letterSpacing: -0.4 } : null) }]}>{title}</Text>
          <Text style={[styles.message, { color: isPhone ? "#A9B4BE" : colors.muted }]}>{message}</Text>
          <View style={[styles.actions, isPhone && { gap: 10 }]}>
            {singleAction ? null : (
              <Pressable
                disabled={busy}
                onPress={onCancel}
                style={({ pressed }) => [
                  styles.btn,
                  {
                    borderColor: isPhone ? OBSIDIAN.rim : colors.border,
                    backgroundColor: isPhone ? "rgba(255,255,255,0.06)" : colors.background,
                    ...(isPhone ? { flex: 1, borderRadius: 999, paddingVertical: 10, minHeight: OBSIDIAN_FORM.btnHeight, justifyContent: "center" } : null),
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
                  borderColor: destructive ? colors.error : isPhone ? "#F4F7FA" : colors.primary,
                  backgroundColor: destructive ? colors.error : isPhone ? OBSIDIAN.cta : colors.primary,
                  ...(isPhone ? { flex: 1, borderRadius: 999, paddingVertical: 10, minHeight: OBSIDIAN_FORM.btnHeight, justifyContent: "center" } : null),
                  opacity: pressed || busy ? 0.75 : 1,
                },
              ]}
            >
              <Text style={[styles.btnText, { color: isPhone && !destructive ? "#0B0C0E" : "#FFFFFF", ...(isPhone ? { fontWeight: "900" } : null) }]}>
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
