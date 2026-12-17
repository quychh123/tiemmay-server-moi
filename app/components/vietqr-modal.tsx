import React, { useEffect, useState } from "react";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { Image, Linking, Modal, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { copyText } from "@/lib/clipboard";
import { useStore } from "@/lib/store-provider";
import {
  buildVietQrImageUrl,
  formatVnd,
  isConfiguredStoreBank,
  vietQrCloseGuard,
  type StoreBankInfo,
} from "@/shared/money-engine";

interface VietQrModalProps {
  visible: boolean;
  bank: StoreBankInfo | undefined;
  amount: number;
  content: string;
  onClose: () => void;
  /** --- Bank Open API (mã QR động theo đơn) — khi có thì ưu tiên hiển thị --- */
  /** Ảnh QR vẽ từ qr.payload do Bank Open API trả (data URL). */
  boaQrImageDataUrl?: string | null;
  /** Mã chuyển khoản TT... do Bank Open API cấp cho đơn này. */
  boaCode?: string | null;
  /** Trang thanh toán có sẵn của Bank Open API. */
  boaHostedUrl?: string | null;
  /** Bấm để đối soát: đã chuyển khoản chưa? */
  onCheckPayment?: () => void;
  checking?: boolean;
  checkMessage?: string | null;
  checkPaid?: boolean;
  /**
   * Đợt v2.0 (Bán nhanh): nút "Đã nhận tiền & Hoàn tất" — gọi đúng đường
   * checkout của màn hình (L7: không tự checkout khi tiền về, chỉ khi người
   * bán bấm xác nhận).
   */
  onConfirmReceived?: () => void;
}

/**
 * L7 (09/12) — chốt chặn VietQR: xem vietQrCloseGuard trong shared/money-engine.
 * KHÔNG tự checkout khi tiền về; chỉ nhắc rõ khi đóng modal chưa ghi sổ.
 */
export function VietQrModal({
  visible,
  bank,
  amount,
  content,
  onClose,
  boaQrImageDataUrl,
  boaCode,
  boaHostedUrl,
  onCheckPayment,
  checking,
  checkMessage,
  checkPaid,
  onConfirmReceived,
}: VietQrModalProps) {
  const colors = useColors();
  const isPhone = useIsPhoneFrame();
  const { isAdmin } = useIsAdmin();
  const { notify } = useStore();
  // Phản hồi chép hiện NGAY trong modal (toast ngoài màn bị modal che).
  const [copyFeedback, setCopyFeedback] = useState("");
  useEffect(() => {
    if (visible) setCopyFeedback("");
  }, [visible]);
  const qrUrl = buildVietQrImageUrl(bank, amount, content);
  // Chặn QR số mẫu (14/12): bank seed/chưa cấu hình thật thì không hiện
  // QR tĩnh, Chủ TK/Số TK hay nút Chép STK — chỉ nhắc cài STK (ADMIN);
  // SALES không thấy dòng nhắc. QR động Bank Open API (boa*) là tài khoản
  // đã liên kết riêng trên server, không phụ thuộc dataset.bank.
  const bankConfigured = isConfiguredStoreBank(bank);
  // QR động Bank Open API ưu tiên; không có thì QR tĩnh sẵn có (img.vietqr.io).
  const shownQr = boaQrImageDataUrl ?? qrUrl;
  const shownContent = boaCode ?? content;

  return (
    <Modal statusBarTranslucent navigationBarTranslucent visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={[styles.backdrop, isPhone && { justifyContent: "flex-end", padding: 10 }]}>
        <View style={[styles.card, { backgroundColor: isPhone ? "rgba(252,253,255,0.97)" : colors.modalSurface, borderColor: isPhone ? "rgba(100,116,139,0.22)" : colors.border, ...(isPhone ? { borderRadius: 30, padding: 16, paddingTop: 12, maxWidth: 520 } : null) }]}>
          {isPhone ? <View style={{ width: 46, height: 5, borderRadius: 99, backgroundColor: "rgba(100,116,139,0.22)" }} /> : null}
          <Text style={[styles.title, { color: colors.foreground, ...(isPhone ? { fontSize: 22, letterSpacing: -0.5 } : null) }]}>Mã VietQR chuyển khoản</Text>
          <Text style={[styles.amount, { color: isPhone ? "#3157d5" : colors.primary }]}>{formatVnd(amount)}</Text>
          {shownQr ? (
            <View style={[styles.qrFrame, isPhone && { borderRadius: 22, padding: 14 }]}>
              <Image source={{ uri: shownQr }} style={styles.qrImg} resizeMode="contain" />
            </View>
          ) : (
            <Text testID="vietqr-not-configured" style={[styles.empty, { color: isPhone ? "rgba(55,65,85,0.64)" : colors.muted }]}>
              {!bankConfigured && isAdmin
                ? "Chưa cài STK — vào Tài khoản để nhập STK thật của cửa hàng."
                : "Chưa cấu hình tài khoản ngân hàng hoặc số tiền bằng 0đ."}
            </Text>
          )}
          <View style={[styles.infoBox, { backgroundColor: isPhone ? "rgba(255,255,255,0.46)" : colors.background, borderColor: isPhone ? "rgba(100,116,139,0.18)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 14 } : null) }]}>
            {bankConfigured ? (
              <>
                <Text style={[styles.infoLine, { color: isPhone ? "rgba(55,65,85,0.64)" : colors.muted }]}>
                  Chủ TK: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{bank.name}</Text>
                </Text>
                <Text style={[styles.infoLine, { color: isPhone ? "rgba(55,65,85,0.64)" : colors.muted }]}>
                  Số TK: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{bank.account}</Text>
                </Text>
              </>
            ) : isAdmin && !boaQrImageDataUrl ? (
              <Text style={[styles.infoLine, { color: colors.error, fontWeight: "700" }]}>
                Chưa cài STK — vào Tài khoản để nhập.
              </Text>
            ) : null}
            <Text style={[styles.infoLine, { color: isPhone ? "rgba(55,65,85,0.64)" : colors.muted }]}>
              Nội dung: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{shownContent}</Text>
            </Text>
            {boaCode ? (
              <Text style={[styles.infoLine, { color: isPhone ? "rgba(55,65,85,0.64)" : colors.muted }]}>
                Mã QR này chỉ dùng cho đơn này — tiền về sẽ tự khớp theo mã {boaCode}.
              </Text>
            ) : null}
          </View>
          {onCheckPayment ? (
            <>
              <Pressable
                disabled={checking}
                onPress={onCheckPayment}
                style={[styles.checkBtn, { borderColor: isPhone ? "rgba(255,223,107,0.8)" : colors.primary, opacity: checking ? 0.6 : 1, ...(isPhone ? { borderRadius: 17, paddingVertical: 13, backgroundColor: "rgba(245,197,24,0.17)" } : null) }]}
              >
                <Text style={{ color: isPhone ? "#5b7fe8" : colors.primary, fontWeight: "700", fontSize: 14 }}>
                  {checking ? "Đang kiểm tra..." : "Đã chuyển khoản? Kiểm tra"}
                </Text>
              </Pressable>
              {checkMessage ? (
                <Text
                  style={[
                    styles.checkMsg,
                    { color: checkPaid ? colors.success : colors.muted },
                  ]}
                >
                  {checkMessage}
                </Text>
              ) : null}
            </>
          ) : null}
          {boaHostedUrl ? (
            <Pressable onPress={() => void Linking.openURL(boaHostedUrl)}>
              <Text style={[styles.hostedLink, { color: isPhone ? "#3157d5" : colors.primary }]}>Mở trang thanh toán</Text>
            </Pressable>
          ) : null}
          {vietQrCloseGuard(checkPaid).showPaidWarning ? (
            <Text style={[styles.paidWarning, { color: colors.error }]}>
              Đã nhận tiền — bấm Thanh toán để ghi sổ, đừng đóng khi chưa ghi sổ.
            </Text>
          ) : null}
          {/* Đợt v2.0 (Bán nhanh): chép STK + chép nội dung + nút hoàn tất
              gọi đúng handleCheckout của màn hình (không tự checkout). */}
          <View style={styles.copyRow}>
            {bankConfigured ? (
              <Pressable
                onPress={async () => {
                  const copied = await copyText(bank.account);
                  const msg = copied
                    ? "Đã sao chép số tài khoản"
                    : `Chưa chép tự động được trên bản này — STK: ${bank.account}`;
                  setCopyFeedback(msg);
                  notify(copied ? "success" : "info", msg);
                }}
                style={[styles.copyBtn, { borderColor: isPhone ? "rgba(100,116,139,0.18)" : colors.border, backgroundColor: isPhone ? "rgba(255,255,255,0.62)" : colors.background, ...(isPhone ? { borderRadius: 17, paddingVertical: 13 } : null) }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>Chép STK</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={async () => {
                const copied = await copyText(shownContent);
                const msg = copied
                  ? "Đã sao chép nội dung chuyển khoản"
                  : `Chưa chép tự động được trên bản này — nội dung: ${shownContent}`;
                setCopyFeedback(msg);
                notify(copied ? "success" : "info", msg);
              }}
              style={[styles.copyBtn, { borderColor: isPhone ? "rgba(100,116,139,0.18)" : colors.border, backgroundColor: isPhone ? "rgba(255,255,255,0.62)" : colors.background, ...(isPhone ? { borderRadius: 17, paddingVertical: 13 } : null) }]}
            >
              <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>Chép nội dung</Text>
            </Pressable>
          </View>
          {copyFeedback ? (
            <Text testID="vietqr-copy-feedback" style={[styles.copyFeedback, { color: colors.success }]}>
              {copyFeedback}
            </Text>
          ) : null}
          {onConfirmReceived ? (
            <Pressable
              onPress={onConfirmReceived}
              style={[styles.confirmBtn, { backgroundColor: isPhone ? "#3157d5" : colors.success, ...(isPhone ? { borderRadius: 17, paddingVertical: 14 } : null) }]}
            >
              <Text style={[styles.closeBtnText, isPhone && { color: colors.onAccent, fontWeight: "900" }]}>Đã nhận tiền &amp; Hoàn tất</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: isPhone ? (onConfirmReceived ? "rgba(255,255,255,0.62)" : "#3157d5") : colors.primary, ...(isPhone ? { borderRadius: 17, paddingVertical: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.16)" } : null) }]}>
            <Text style={[styles.closeBtnText, isPhone && { color: onConfirmReceived ? colors.foreground : colors.onAccent, fontWeight: "900" }]}>{vietQrCloseGuard(checkPaid).closeLabel}</Text>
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
  // Đợt v2.0 (Bán nhanh): hàng chép STK/nội dung + nút hoàn tất xanh.
  copyRow: { flexDirection: "row", gap: 8, width: "100%" },
  copyBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  confirmBtn: {
    width: "100%",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  checkBtn: {
    width: "100%",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
  },
  checkMsg: { fontSize: 13, textAlign: "center" },
  copyFeedback: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  paidWarning: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  hostedLink: { fontSize: 13, fontWeight: "600" },
  closeBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});
