import React, { useEffect, useState } from "react";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { Image, Linking, Modal, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { copyText } from "@/lib/clipboard";
import { useStoreData } from "@/lib/store-provider";
import {
  buildVietQrImageUrl,
  formatVnd,
  isConfiguredStoreBank,
  vietQrCloseGuard,
  type StoreBankInfo,
} from "@/shared/money-engine";
import { V45, V45_MODAL_OVERLAY, v45ModalCard } from "@/components/v45-ui";
import { GlassMaterialize } from "@/components/liquid-glass";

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
  const { notify } = useStoreData();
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
      <View style={[styles.backdrop, isPhone ? { justifyContent: "flex-end", padding: 10 } : { backgroundColor: V45_MODAL_OVERLAY, padding: 26 }]}>
        <GlassMaterialize style={[styles.card, isPhone ? { backgroundColor: OBSIDIAN.sheet, borderColor: OBSIDIAN.rim, borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap, maxWidth: 520 } : { ...v45ModalCard(460), alignItems: "center" }]}>
          {isPhone ? <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: "#C9D4E2" }} /> : null}
          <Text style={[styles.title, { color: isPhone ? colors.foreground : V45.text, fontSize: isPhone ? 19 : 18, letterSpacing: -0.4 }]}>Mã VietQR chuyển khoản</Text>
          <Text style={[styles.amount, { color: isPhone ? OBSIDIAN.secondary : V45.greenL }]}>{formatVnd(amount)}</Text>
          {shownQr ? (
            <View style={[styles.qrFrame, isPhone ? { borderRadius: 14, padding: 14 } : { borderRadius: 9, padding: 12, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.35)" }]}>
              <Image source={{ uri: shownQr }} style={styles.qrImg} resizeMode="contain" />
            </View>
          ) : (
            <Text testID="vietqr-not-configured" style={[styles.empty, { color: isPhone ? "#5F646E" : V45.muted }]}>
              {!bankConfigured && isAdmin
                ? "Chưa cài STK — vào Tài khoản để nhập STK thật của cửa hàng."
                : "Chưa cấu hình tài khoản ngân hàng hoặc số tiền bằng 0đ."}
            </Text>
          )}
          <View style={[styles.infoBox, { backgroundColor: isPhone ? OBSIDIAN.chip : V45.inputBg, borderColor: isPhone ? OBSIDIAN.rim : V45.line, borderRadius: isPhone ? 14 : 12, padding: 14 }]}>
            {bankConfigured ? (
              <>
                <Text style={[styles.infoLine, { color: isPhone ? "#5F646E" : V45.muted }]}>
                  Chủ TK: <Text style={{ color: isPhone ? colors.foreground : V45.text, fontWeight: "700" }}>{bank.name}</Text>
                </Text>
                <Text style={[styles.infoLine, { color: isPhone ? "#5F646E" : V45.muted }]}>
                  Số TK: <Text style={{ color: isPhone ? colors.foreground : V45.text, fontWeight: "700" }}>{bank.account}</Text>
                </Text>
              </>
            ) : isAdmin && !boaQrImageDataUrl ? (
              <Text style={[styles.infoLine, { color: colors.error, fontWeight: "700" }]}>
                Chưa cài STK — vào Tài khoản để nhập.
              </Text>
            ) : null}
            <Text style={[styles.infoLine, { color: isPhone ? "#5F646E" : V45.muted }]}>
              Nội dung: <Text style={{ color: isPhone ? colors.foreground : V45.text, fontWeight: "700" }}>{shownContent}</Text>
            </Text>
            {boaCode ? (
              <Text style={[styles.infoLine, { color: isPhone ? "#5F646E" : V45.muted }]}>
                Mã QR này chỉ dùng cho đơn này — tiền về sẽ tự khớp theo mã {boaCode}.
              </Text>
            ) : null}
          </View>
          {onCheckPayment ? (
            <>
              <Pressable
                disabled={checking}
                onPress={onCheckPayment}
                style={[styles.checkBtn, { borderColor: isPhone ? OBSIDIAN.fchipRim : "transparent", opacity: checking ? 0.6 : 1, borderRadius: 999, minHeight: isPhone ? 48 : 38, backgroundColor: isPhone ? OBSIDIAN.fchipOn : "rgba(255,255,255,0.07)", justifyContent: "center" }]}
              >
                <Text style={{ color: isPhone ? OBSIDIAN.secondary : V45.text, fontWeight: "700", fontSize: 13 }}>
                  {checking ? "Đang kiểm tra..." : "Đã chuyển khoản? Kiểm tra"}
                </Text>
              </Pressable>
              {checkMessage ? (
                <Text
                  style={[
                    styles.checkMsg,
                    { color: checkPaid ? (isPhone ? colors.success : V45.greenL) : isPhone ? colors.muted : V45.muted },
                  ]}
                >
                  {checkMessage}
                </Text>
              ) : null}
            </>
          ) : null}
          {boaHostedUrl ? (
            <Pressable onPress={() => void Linking.openURL(boaHostedUrl)}>
              <Text style={[styles.hostedLink, { color: isPhone ? OBSIDIAN.secondary : "#D0A2FF" }]}>Mở trang thanh toán</Text>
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
                style={[styles.copyBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : "transparent", backgroundColor: isPhone ? "#FFFFFF" : "rgba(255,255,255,0.07)", borderRadius: 999, minHeight: isPhone ? 48 : 38, justifyContent: "center" }]}
              >
                <Text style={{ color: isPhone ? colors.foreground : V45.text, fontWeight: "700", fontSize: 13 }}>Chép STK</Text>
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
              style={[styles.copyBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : "transparent", backgroundColor: isPhone ? "#FFFFFF" : "rgba(255,255,255,0.07)", borderRadius: 999, minHeight: isPhone ? 48 : 38, justifyContent: "center" }]}
            >
              <Text style={{ color: isPhone ? colors.foreground : V45.text, fontWeight: "700", fontSize: 13 }}>Chép nội dung</Text>
            </Pressable>
          </View>
          {copyFeedback ? (
            <Text testID="vietqr-copy-feedback" style={[styles.copyFeedback, { color: isPhone ? colors.success : V45.greenL }]}>
              {copyFeedback}
            </Text>
          ) : null}
          {onConfirmReceived ? (
            <Pressable
              onPress={onConfirmReceived}
              style={[styles.confirmBtn, { backgroundColor: isPhone ? "#0A7AFF" : V45.green, borderRadius: 999, paddingVertical: isPhone ? 14 : 10 }]}
            >
              <Text style={[styles.closeBtnText, isPhone && { color: colors.onAccent, fontWeight: "900" }]}>Đã nhận tiền &amp; Hoàn tất</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: isPhone ? (onConfirmReceived ? "#FFFFFF" : "#0A7AFF") : onConfirmReceived ? "rgba(255,255,255,0.07)" : "#7C3AED", borderRadius: 999, paddingVertical: isPhone ? 14 : 10, borderWidth: isPhone ? 1 : 0, borderColor: "rgba(255,255,255,0.28)" }]}>
            <Text style={[styles.closeBtnText, isPhone && { color: onConfirmReceived ? colors.foreground : colors.onAccent, fontWeight: "900" }]}>{vietQrCloseGuard(checkPaid).closeLabel}</Text>
          </Pressable>
        </GlassMaterialize>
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
  card: { width: "100%", maxWidth: 380, borderRadius: 16, borderWidth: 1, padding: 20, alignItems: "center", gap: 12 },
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
  closeBtn: { width: "100%", paddingVertical: 12, borderRadius: 10, alignItems: "center" },
  // Đợt v2.0 (Bán nhanh): hàng chép STK/nội dung + nút hoàn tất xanh.
  copyRow: { flexDirection: "row", gap: 8, width: "100%" },
  copyBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: "center" },
  confirmBtn: { width: "100%", paddingVertical: 12, borderRadius: 10, alignItems: "center" },
  checkBtn: { width: "100%", paddingVertical: 12, borderRadius: 10, alignItems: "center", borderWidth: 1 },
  checkMsg: { fontSize: 13, textAlign: "center" },
  copyFeedback: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  paidWarning: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  hostedLink: { fontSize: 13, fontWeight: "600" },
  closeBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});
