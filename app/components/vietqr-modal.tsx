import React from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { buildVietQrImageUrl, formatVnd, type StoreBankInfo } from "@/shared/money-engine";

interface VietQrModalProps {
  visible: boolean;
  bank: StoreBankInfo | undefined;
  amount: number;
  content: string;
  onClose: () => void;
}

export function VietQrModal({ visible, bank, amount, content, onClose }: VietQrModalProps) {
  const colors = useColors();
  const qrUrl = buildVietQrImageUrl(bank, amount, content);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.foreground }]}>Mã VietQR chuyển khoản</Text>
          <Text style={[styles.amount, { color: colors.primary }]}>{formatVnd(amount)}</Text>
          {qrUrl ? (
            <View style={styles.qrFrame}>
              <Image source={{ uri: qrUrl }} style={styles.qrImg} resizeMode="contain" />
            </View>
          ) : (
            <Text style={[styles.empty, { color: colors.muted }]}>
              Chưa cấu hình tài khoản ngân hàng hoặc số tiền bằng 0đ.
            </Text>
          )}
          <View style={[styles.infoBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Text style={[styles.infoLine, { color: colors.muted }]}>
              Chủ TK: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{bank?.name || "—"}</Text>
            </Text>
            <Text style={[styles.infoLine, { color: colors.muted }]}>
              Số TK: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{bank?.account || "—"}</Text>
            </Text>
            <Text style={[styles.infoLine, { color: colors.muted }]}>
              Nội dung: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{content}</Text>
            </Text>
          </View>
          <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.primary }]}>
            <Text style={styles.closeBtnText}>Đóng mã QR</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 12,
  },
  title: { fontSize: 17, fontWeight: "700" },
  amount: { fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },
  qrFrame: {
    backgroundColor: "#FFFFFF",
    padding: 10,
    borderRadius: 12,
  },
  qrImg: { width: 230, height: 260 },
  empty: { fontSize: 13, textAlign: "center", paddingVertical: 16 },
  infoBox: {
    width: "100%",
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  infoLine: { fontSize: 13 },
  closeBtn: {
    width: "100%",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  closeBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});
