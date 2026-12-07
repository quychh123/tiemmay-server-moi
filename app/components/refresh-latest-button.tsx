import React, { useState } from "react";
import { Alert, Linking, Platform, Pressable, StyleSheet, Text } from "react-native";
import { IconSymbol } from "@/components/ui/icon-symbol";
import {
  applyAvailableExpoUpdate,
  checkRenderAppVersion,
  downloadAndInstallApk,
  formatApkSize,
  getInstalledVersionInfo,
} from "@/lib/app-updates";

interface RefreshLatestButtonProps {
  color: string;
  borderColor: string;
  backgroundColor: string;
  syncing?: boolean;
  onNativeRefresh: () => Promise<void> | void;
}

/**
 * Nút "Cập nhật" — đúng luồng app cũ:
 *  bấm -> kiểm tra manifest trên MÁY CHỦ MỚI (/api/tiemmay/version) -> có
 *  bản mới thì hiện version + ghi chú + dung lượng -> tải APK về -> mở
 *  trình cài đặt Android -> cài xong mở app ra MÀN HÌNH MÃ PIN (đăng nhập
 *  + PIN 4 số, màn InternalAuthGate đã có sẵn) -> nhập PIN -> thấy bản mới.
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
  const [progress, setProgress] = useState(0);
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

  async function installApkFlow(server: {
    version: string;
    display?: string;
    notes?: string;
    url?: string | null;
    versionCode?: number | null;
    size?: number | null;
    sha256?: string | null;
  }): Promise<void> {
    if (Platform.OS === "web") {
      if (server.url) {
        Alert.alert("Có bản cập nhật mới", updateInfoText(server), [
          { text: "Để sau", style: "cancel" as const },
          { text: "Tải APK", onPress: () => void Linking.openURL(server.url as string).catch(() => undefined) },
        ]);
      } else {
        Alert.alert("Có bản cập nhật mới", `${updateInfoText(server)}\nMáy chủ chưa cung cấp link tải APK.`, [
          { text: "Đóng", style: "cancel" as const },
        ]);
      }
      return;
    }
    if (Platform.OS !== "android") {
      Alert.alert(
        "Có bản cập nhật mới",
        `${updateInfoText(server)}\nThiết bị này không cài được file APK Android.`,
        [{ text: "Đóng", style: "cancel" as const }],
      );
      return;
    }
    Alert.alert("Có bản cập nhật mới", updateInfoText(server), [
      { text: "Để sau", style: "cancel" as const },
      {
        text: "Tải & cài đặt",
        onPress: () => {
          void (async () => {
            setPhase("downloading");
            setProgress(0);
            try {
              await downloadAndInstallApk(server, (f) => setProgress(Math.round(f * 100)));
              // downloadAndInstallApk đã xóa phiên cục bộ TRƯỚC khi mở trình
              // cài đặt, nên app mở lại sẽ hiện màn hình mã PIN rồi mới thấy
              // bản mới. Tới đây là người dùng đã quay lại app (hủy cài hoặc
              // bấm Xong) — nhắc lại bước tiếp theo.
              Alert.alert(
                "Đã mở trình cài đặt",
                "Bấm Cài đặt trên màn hình hệ thống, cài xong mở app lại — app sẽ hiện màn hình mã PIN, nhập PIN xong sẽ thấy bản mới.",
              );
            } catch (error) {
              const message = error instanceof Error ? error.message : "Không tải được bản cập nhật.";
              Alert.alert("Không cập nhật được", message);
            } finally {
              setPhase("idle");
              setProgress(0);
            }
          })();
        },
      },
    ]);
  }

  async function handleRefresh() {
    if (busy) return;
    setPhase("checking");
    try {
      if (Platform.OS === "web") {
        const checked = await checkRenderAppVersion();
        await onNativeRefresh();
        if (checked.newer && checked.server) {
          await installApkFlow(checked.server);
        } else {
          Alert.alert(
            "Đã kiểm tra cập nhật",
            `Bạn đang dùng bản mới nhất (${getInstalledVersionInfo().display}).`,
          );
        }
        return;
      }
      // OTA lỗi (VD mất mạng, server OTA không tới được) thì BỎ QUA và đi
      // tiếp sang kiểm tra manifest — manifest sẽ báo lỗi tiếng Việt đúng
      // (C3) thay vì hiện lỗi thô của expo-updates. OTA chỉ là đường phụ;
      // đường chính là manifest + APK.
      let ota: "updated" | "none" | "disabled" = "none";
      try {
        ota = await applyAvailableExpoUpdate();
      } catch {
        ota = "none";
      }
      if (ota === "updated") return; // App tự reload -> màn PIN -> bản mới.
      const checked = await checkRenderAppVersion();
      await onNativeRefresh();
      if (checked.newer && checked.server) {
        await installApkFlow(checked.server);
      } else {
        Alert.alert(
          "Đã kiểm tra cập nhật",
          `Bạn đang dùng bản mới nhất (${getInstalledVersionInfo().display}).`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không xác định";
      try {
        await onNativeRefresh();
      } catch {
        // Giữ lỗi kiểm tra ban đầu làm thông báo chính; không tạo rejection.
      }
      Alert.alert("Không kiểm tra được cập nhật", `${message}. Dữ liệu hiện tại đã được làm mới nếu có thể.`);
    } finally {
      setPhase("idle");
      setProgress(0);
    }
  }

  const label =
    phase === "downloading"
      ? `Đang tải... ${progress}%`
      : phase === "checking"
        ? "Đang kiểm tra..."
        : syncing
          ? "Đang cập nhật..."
          : "Cập nhật";

  return (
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
  );
}

const styles = StyleSheet.create({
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
  title: { fontSize: 12, fontWeight: "800" },
  hint: { fontSize: 9, opacity: 0.72, maxWidth: 118 },
});
