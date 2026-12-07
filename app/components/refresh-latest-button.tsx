import React from "react";
import { Alert, Linking, Platform, Pressable, StyleSheet, Text } from "react-native";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { applyAvailableExpoUpdate, checkRenderAppVersion } from "@/lib/app-updates";

interface RefreshLatestButtonProps {
  color: string;
  borderColor: string;
  backgroundColor: string;
  syncing?: boolean;
  serverUrl?: string;
  onNativeRefresh: () => Promise<void> | void;
}

/**
 * Web/server preview: reload the document so the client receives the newest bundle.
 * Native: refresh the current store data without restarting the app process.
 */
export function RefreshLatestButton({
  color,
  borderColor,
  backgroundColor,
  syncing = false,
  serverUrl = "",
  onNativeRefresh,
}: RefreshLatestButtonProps) {
  async function handleRefresh() {
    try {
      const checked = await checkRenderAppVersion(serverUrl);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.location.reload();
        return;
      }
      const ota = await applyAvailableExpoUpdate();
      if (ota === "updated") return;
      await onNativeRefresh();
      if (checked.newer) {
        const apkUrl = checked.server?.url;
        const buttons = apkUrl
          ? [
              { text: "Để sau", style: "cancel" as const },
              { text: "Tải APK", onPress: () => void Linking.openURL(apkUrl).catch(() => undefined) },
            ]
          : [{ text: "Đóng", style: "cancel" as const }];
        Alert.alert(
          "Có bản cập nhật mới",
          apkUrl
            ? `Server đã có bản ${checked.server?.display || checked.server?.version}. OTA chưa sẵn sàng; bạn có thể tải APK native mới.`
            : `Server đã có bản ${checked.server?.display || checked.server?.version}. OTA chưa sẵn sàng và server chưa cung cấp link APK.`,
          buttons,
        );
      } else {
        Alert.alert("Đã kiểm tra cập nhật", "Bạn đang dùng bản mới nhất.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không xác định";
      try {
        await onNativeRefresh();
      } catch {
        // Giữ lỗi kiểm tra ban đầu làm thông báo chính; không tạo rejection.
      }
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.location.reload();
        return;
      }
      Alert.alert("Không kiểm tra được cập nhật", `${message}. Dữ liệu hiện tại đã được làm mới nếu có thể.`);
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Cập nhật — Kiểm tra và nhận bản mới nhất từ máy chủ"
      disabled={syncing}
      onPress={() => void handleRefresh()}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor, borderColor, opacity: pressed || syncing ? 0.65 : 1 },
      ]}
    >
      <IconSymbol name="arrow.clockwise" size={16} color={color} />
      <Text style={[styles.title, { color }]}>{syncing ? "Đang cập nhật..." : "Cập nhật"}</Text>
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
