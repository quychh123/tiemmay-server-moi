import React from "react";
import { GlassMaterialize, GlassPressable as Pressable } from "@/components/liquid-glass";
import { Modal, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";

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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <GlassMaterialize style={[styles.card, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
          <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
          <View style={styles.actions}>
            {singleAction ? null : (
              <Pressable
                disabled={busy}
                onPress={onCancel}
                style={({ pressed }) => [
                  styles.btn,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.background,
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
                  borderColor: destructive ? colors.error : colors.primary,
                  backgroundColor: destructive ? colors.error : colors.primary,
                  opacity: pressed || busy ? 0.75 : 1,
                },
              ]}
            >
              <Text style={[styles.btnText, { color: "#FFFFFF" }]}>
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
  card: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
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
  btn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    minWidth: 100,
    alignItems: "center",
  },
  btnText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
