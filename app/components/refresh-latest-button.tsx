import React, { useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import {
  formatApkSize,
  getInstalledVersionInfo,
  getWindowsUpdateBridge,
  performAutomaticUpdate,
  type ServerAppVersion,
  type WindowsUpdateProgress,
} from "@/lib/app-updates";

interface RefreshLatestButtonProps {
  color: string;
  borderColor: string;
  backgroundColor: string;
  syncing?: boolean;
  onNativeRefresh: () => Promise<void> | void;
}

/**
 * Nút "Cập nhật" — luồng TỰ ĐỘNG như app cũ:
 *  bấm -> kiểm tra OTA (EAS Updates) -> có bản mới thì TỰ tải + áp bản mới
 *  -> app tự reload ra MÀN HÌNH MÃ PIN (đăng nhập + PIN 4 số, màn
 *  InternalAuthGate đã có sẵn) -> nhập PIN -> thấy bản mới. KHÔNG tải APK,
 *  KHÔNG mở trình cài đặt Android, KHÔNG bắt người dùng bấm "Cài đặt".
 *
 *  Chỉ 1 ngoại lệ (hiếm): manifest báo versionCode native mới hơn — tức
 *  bản mới đổi code native/SDK, OTA không chở được. Khi đó app chỉ hiện
 *  thông báo + link tải gói mới để cài 1 lần duy nhất; từ lần sau cập nhật
 *  lại tự động trong app. Trên web thì tải lại trang là có bản mới.
 *
 *  LƯU Ý: `serverUrl` (máy chủ dữ liệu cũ) đã bỏ khỏi props — manifest
 *  cập nhật chỉ nằm trên máy chủ mới, kiểm tra ở đó luôn, không theo
 *  máy chủ dữ liệu nữa.
 */
export function RefreshLatestButton({
  color,
  borderColor,
  backgroundColor,
  syncing = false,
  onNativeRefresh,
}: RefreshLatestButtonProps) {
  const [phase, setPhase] = useState<"idle" | "checking" | "downloading">("idle");
  const [progress, setProgress] = useState<WindowsUpdateProgress | null>(null);
  const [cancelRequested, setCancelRequested] = useState(false);
  const busy = syncing || phase !== "idle";

  function updateInfoText(server: {
    display?: string;
    version: string;
    notes?: string;
    size?: number | null;
    versionCode?: number | null;
  }): string {
    const installed = getInstalledVersionInfo();
    const lines = [
      `Bản mới: ${server.display || server.version}${typeof server.versionCode === "number" ? ` (VC${server.versionCode})` : ""}`,
      `Bản đang dùng: ${installed.display}`,
      `Dung lượng: ${formatApkSize(server.size)}`,
    ];
    if (server.notes) lines.push(`Ghi chú: ${server.notes}`);
    return lines.join("\n");
  }

  function nativeRequiredAlert(server: ServerAppVersion): void {
    Alert.alert(
      "Có bản cập nhật mới",
      `${updateInfoText(server)}\n\nBản này thay đổi phần hệ thống nên cần cài gói mới 1 lần duy nhất. Từ lần sau, bấm Cập nhật là app tự cập nhật, không cần cài lại.`,
      [
        { text: "Để sau", style: "cancel" as const },
        {
          text: "Mở link tải",
          onPress: () => {
            if (server.url) void Linking.openURL(server.url).catch(() => undefined);
          },
        },
      ],
    );
  }

  async function handleRefresh() {
    if (busy) return;
    setPhase("checking");
    setProgress(null);
    setCancelRequested(false);
    try {
      const result = await performAutomaticUpdate(
        (p) => setPhase(p),
        (p) => setProgress(p),
      );
      // OTA đã cập nhật: app tự reload -> màn PIN -> bản mới. Dòng dưới chỉ
      // chạy được trong môi trường test khi reload bị mock.
      if (result.status === "updated") return;
      // Windows: vỏ đã chạy bộ cài lặng lẽ + sẽ tự tắt app để mở lại bản
      // mới (dòng dưới chỉ chạy được trong test khi app.quit bị mock).
      if (result.status === "windows-updating") {
        Alert.alert(
          "Đang cài đặt bản mới",
          "Windows đang tự cài bản mới. App sẽ tự tắt rồi mở lại bản mới, không cần bấm thêm gì.",
        );
        return;
      }
      // Hủy tải là hành động của user, KHÔNG phải lỗi: chỉ về "Cập nhật",
      // không hiện Alert lỗi, không làm mới dữ liệu.
      if (result.status === "windows-cancelled") return;
      await onNativeRefresh();
      if (result.status === "up-to-date") {
        Alert.alert(
          "Đã kiểm tra cập nhật",
          `Bạn đang dùng bản mới nhất (${result.installed.display}).`,
        );
        return;
      }
      if (result.status === "native-required") {
        nativeRequiredAlert(result.server);
        return;
      }
      // Web: tải lại trang là có bản mới.
      if (result.newer && result.server) {
        Alert.alert(
          "Có bản cập nhật mới",
          `${updateInfoText(result.server)}\n\nTải lại trang web để nhận bản mới.`,
          [{ text: "Đóng", style: "cancel" as const }],
        );
      } else {
        Alert.alert(
          "Đã kiểm tra cập nhật",
          `Bạn đang dùng bản mới nhất (${getInstalledVersionInfo().display}).`,
        );
      }
    } catch (error) {
      const message = toVietnameseErrorMessage(error, "Không xác định");
      try {
        await onNativeRefresh();
      } catch {
        // Giữ lỗi kiểm tra ban đầu làm thông báo chính; không tạo rejection.
      }
      Alert.alert("Không kiểm tra được cập nhật", `${message}. Dữ liệu hiện tại đã được làm mới nếu có thể.`);
    } finally {
      setPhase("idle");
      setProgress(null);
    }
  }

  // Nút Hủy lúc đang tải (11/12): main đã hỗ trợ hq-update-cancel từ trước
  // (dọn file dở) nhưng renderer chưa bao giờ gọi. Bấm Hủy -> install trả
  // reason "cancelled" -> nút về "Cập nhật", bấm lại được ngay.
  async function handleCancel() {
    if (phase !== "downloading" || cancelRequested) return;
    setCancelRequested(true);
    const bridge = getWindowsUpdateBridge();
    if (!bridge) return;
    try {
      await bridge.cancel();
    } catch {
      // Main đã nhận cờ hủy trước khi install trả về; lỗi gọi cầu ở đây
      // không đổi được gì nên nuốt lặng, nút vẫn về "Cập nhật" ở finally.
    }
  }

  // %/MB lúc tải (11/12): "Đang tải... 45% · 50,1 MB / 111,3 MB" (dùng lại
  // formatApkSize). Chưa có tiến độ nào (mới bắt đầu) thì giữ nhãn cũ.
  const label =
    phase === "downloading"
      ? progress && progress.total
        ? `Đang tải... ${Math.round((progress.received / progress.total) * 100)}% · ${formatApkSize(progress.received)} / ${formatApkSize(progress.total)}`
        : progress
          ? `Đang tải... ${formatApkSize(progress.received)}`
          : "Đang tải bản mới..."
      : phase === "checking"
        ? "Đang kiểm tra..."
        : syncing
          ? "Đang cập nhật..."
          : "Cập nhật";

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cập nhật — Kiểm tra và nhận bản mới nhất từ máy chủ"
        disabled={busy}
        onPress={() => void handleRefresh()}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor, borderColor, opacity: pressed || busy ? 0.65 : 1 },
        ]}
      >
        <IconSymbol name="arrow.clockwise" size={16} color={color} />
        <Text style={[styles.title, { color }]}>{label}</Text>
        <Text style={[styles.hint, { color }]}>{"Kiểm tra bản mới từ máy chủ"}</Text>
      </Pressable>
      {phase === "downloading" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hủy tải bản mới"
          disabled={cancelRequested}
          onPress={() => void handleCancel()}
          style={({ pressed }) => [
            styles.cancelButton,
            { borderColor, opacity: pressed || cancelRequested ? 0.65 : 1 },
          ]}
        >
          <Text style={[styles.cancelTitle, { color }]}>{cancelRequested ? "Đang hủy..." : "Hủy"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  button: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  cancelButton: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  cancelTitle: { fontSize: 12, fontWeight: "800" },
  title: { fontSize: 12, fontWeight: "800" },
  hint: { fontSize: 9, opacity: 0.72, maxWidth: 118 },
});
