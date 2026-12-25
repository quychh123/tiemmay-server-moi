import React, { useEffect, useRef, useState } from "react";
import { OBSIDIAN } from "@/lib/obsidian";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { Alert, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { ConfirmModal } from "@/components/confirm-modal";
import { SquircleIcon } from "@/components/squircle-icon";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { V45, V45Icon } from "@/components/v45-ui";
import {
  applyWebOtaUpdate,
  checkPendingWebUpdate,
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
  const isPhone = useIsPhoneFrame();
  const [phase, setPhase] = useState<"idle" | "checking" | "downloading">("idle");
  const [progress, setProgress] = useState<WindowsUpdateProgress | null>(null);
  const [cancelRequested, setCancelRequested] = useState(false);
  const busy = syncing || phase !== "idle";
  // Hộp thoại thay Alert.alert trên web (12/12): Alert.alert là no-op trên
  // web (react-native-web 0.21.4: `static alert() {}`) nên bấm Cập nhật
  // xong không hiện gì cả — đã bắt được bằng probe (flow chạy đủ, Alert
  // gọi rồi nhưng DOM không đổi). Trên web hiện ConfirmModal thật (Modal
  // chạy được trên web, mẫu đã dùng ở repairs/orders/accounts); trên
  // native giữ Alert.alert như cũ.
  type WebAlertButton = { text: string; style?: "cancel" | "default" | "destructive"; onPress?: () => void };
  type WebAlert = { title: string; message: string; buttons: WebAlertButton[] };
  const [webAlert, setWebAlert] = useState<WebAlert | null>(null);
  function showAlert(title: string, message: string, buttons?: WebAlertButton[]): void {
    if (Platform.OS !== "web") {
      Alert.alert(title, message, buttons);
      return;
    }
    setWebAlert({ title, message, buttons: buttons && buttons.length > 0 ? buttons : [{ text: "Đóng" }] });
  }
  // Kiểm lại sau reload (Web-OTA, 12/12): lần mount đầu đọc cờ chờ — khớp
  // stamp thì báo thành công, chưa khớp thì báo chưa nhận được bản mới.
  // Cờ đọc xong là xóa nên chỉ báo 1 lần (ref chống double-mount).
  const pendingCheckedRef = useRef(false);
  useEffect(() => {
    if (pendingCheckedRef.current) return;
    pendingCheckedRef.current = true;
    const pending = checkPendingWebUpdate();
    if (pending.status === "updated") {
      showAlert("Đã cập nhật thành công", `Đã cập nhật thành công lên phiên bản ${pending.version}.`);
    } else if (pending.status === "not-applied") {
      showAlert(
        "Chưa nhận được bản mới",
        `Bản mới (${pending.version}) chưa về tới máy. Bấm Cập nhật để thử lại.`,
      );
    }
  }, []);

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
    showAlert(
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

  function webUpdateInfoText(server: ServerAppVersion): string {
    const installed = getInstalledVersionInfo();
    return [
      `Phiên bản mới: ${server.jsVersion || server.version}`,
      `Bản đang dùng: ${installed.display}`,
    ].join("\n");
  }

  /** Bấm "Cập nhật ngay" sau khi đã hỏi: tải bundle mới rồi reload. Tải
   * lỗi thì báo rõ, bản đang dùng giữ nguyên (applyWebOtaUpdate không
   * reload khi lỗi). Reload thành công thì dòng sau không chạy được. */
  async function applyWebOtaUpdateNow(server: ServerAppVersion) {
    if (busy) return;
    setPhase("downloading");
    setProgress(null);
    try {
      await applyWebOtaUpdate(server, (p) => setPhase(p));
    } catch (error) {
      const message = toVietnameseErrorMessage(error, "Không xác định");
      showAlert("Không cập nhật được", `${message}. Bản đang dùng vẫn giữ nguyên.`);
    } finally {
      setPhase("idle");
      setProgress(null);
    }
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
        showAlert(
          "Đang cài đặt bản mới",
          "Windows đang tự cài bản mới. App sẽ tự tắt rồi mở lại bản mới, không cần bấm thêm gì.",
        );
        return;
      }
      // Hủy tải là hành động của user, KHÔNG phải lỗi: chỉ về "Cập nhật",
      // không hiện Alert lỗi, không làm mới dữ liệu.
      if (result.status === "windows-cancelled") return;
      // Vỏ Windows mới (hqApp): đã nạp bản mới, vỏ tự reload app.
      if (result.status === "windows-ota-applied") {
        showAlert(
          "Đã cập nhật thành công",
          `Đã cập nhật thành công${result.remoteVersion ? ` lên phiên bản ${result.remoteVersion}` : ""}. App sẽ tự mở lại bản mới.`,
        );
        return;
      }
      if (result.status === "windows-ota-busy") {
        showAlert("Đang kiểm tra cập nhật", "Windows đang kiểm tra/tải bản mới. Chờ một lát rồi bấm Cập nhật lại.");
        return;
      }
      // Vỏ Windows cũ (còn cầu hqUpdate): KHÔNG chạy installer cũ nữa
      // (bẫy cài lại VC42, shell vẫn cũ) — báo cần cài tay 1 lần bản
      // migration để chuyển sang cập nhật qua mạng.
      if (result.status === "windows-migration-required") {
        showAlert(
          "Cần cài đặt Windows 1 lần",
          "Windows đã chuyển sang cập nhật qua mạng (không dùng bộ cài nữa). Đóng hẳn app rồi chạy file cài đặt mới (bản migration) 1 lần. Từ lần sau, bấm Cập nhật là app tự cập nhật, không cần cài lại.",
        );
        return;
      }
      // Web-OTA: có stamp JS mới — hỏi trước rồi mới tải + reload.
      if (result.status === "web-update-available") {
        await onNativeRefresh();
        showAlert(
          "Đã có phiên bản mới",
          `${webUpdateInfoText(result.server)}\n\nBấm "Cập nhật ngay" để tải bản mới rồi mở lại app.`,
          [
            { text: "Để sau", style: "cancel" as const },
            {
              text: "Cập nhật ngay",
              onPress: () => void applyWebOtaUpdateNow(result.server),
            },
          ],
        );
        return;
      }
      await onNativeRefresh();
      if (result.status === "up-to-date") {
        showAlert(
          "Đã kiểm tra cập nhật",
          `Bạn đang dùng phiên bản mới nhất (${result.installed.display}).`,
        );
        return;
      }
      if (result.status === "native-required") {
        nativeRequiredAlert(result.server);
        return;
      }
      // Web: tải lại trang là có bản mới.
      if (result.newer && result.server) {
        showAlert(
          "Có bản cập nhật mới",
          `${updateInfoText(result.server)}\n\nTải lại trang web để nhận bản mới.`,
          [{ text: "Đóng", style: "cancel" as const }],
        );
      } else {
        showAlert(
          "Đã kiểm tra cập nhật",
          `Bạn đang dùng phiên bản mới nhất (${getInstalledVersionInfo().display}).`,
        );
      }
    } catch (error) {
      const message = toVietnameseErrorMessage(error, "Không xác định");
      try {
        await onNativeRefresh();
      } catch {
        // Giữ lỗi kiểm tra ban đầu làm thông báo chính; không tạo rejection.
      }
      showAlert("Không kiểm tra được cập nhật", `${message}. Dữ liệu hiện tại đã được làm mới nếu có thể.`);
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
          styles.button, isPhone ? { minHeight: 48, borderRadius: 999, borderColor: OBSIDIAN.fchipRim, backgroundColor } : { minHeight: 38, borderRadius: 999, borderColor: "transparent", backgroundColor: "rgba(255,255,255,0.07)", paddingHorizontal: 16 },
          { opacity: pressed || busy ? 0.65 : 1 },
        ]}
      >
        {isPhone ? <SquircleIcon name="update" size={32} /> : <V45Icon name="update" size={16} color={V45.text} />}
        <Text style={[styles.title, { color: isPhone ? color : V45.text }]}>{label}</Text>
        {isPhone ? <Text style={[styles.hint, { color, opacity: 0.92 }]}>{"Kiểm tra bản mới từ máy chủ"}</Text> : null}
      </Pressable>
      {phase === "downloading" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hủy tải bản mới"
          disabled={cancelRequested}
          onPress={() => void handleCancel()}
          style={({ pressed }) => [
            styles.cancelButton, isPhone ? { minHeight: 48, borderRadius: 999, borderColor } : { minHeight: 38, borderRadius: 999, borderColor: "transparent", backgroundColor: "rgba(255,92,92,0.16)" },
            { opacity: pressed || cancelRequested ? 0.65 : 1 },
          ]}
        >
          <Text style={[styles.cancelTitle, { color: isPhone ? color : "#FFB3B3" }]}>{cancelRequested ? "Đang hủy..." : "Hủy"}</Text>
        </Pressable>
      ) : null}
      {webAlert ? (
        <ConfirmModal
          visible
          title={webAlert.title}
          message={webAlert.message}
          singleAction={webAlert.buttons.length === 1}
          confirmLabel={(webAlert.buttons.find((b) => b.style !== "cancel") ?? webAlert.buttons[0]).text}
          cancelLabel={webAlert.buttons.find((b) => b.style === "cancel")?.text ?? "Đóng"}
          onConfirm={() => {
            const btn = webAlert.buttons.find((b) => b.style !== "cancel") ?? webAlert.buttons[0];
            setWebAlert(null);
            btn.onPress?.();
          }}
          onCancel={() => {
            const btn = webAlert.buttons.find((b) => b.style === "cancel");
            setWebAlert(null);
            btn?.onPress?.();
          }}
        />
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
    paddingHorizontal: 14,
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
  hint: { fontSize: 9, opacity: 0.72, maxWidth: 150 },
});
