import { useEffect, useRef, useState } from "react";
import { OBSIDIAN } from "@/lib/obsidian";
import { AppState, Platform, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { useColors } from "@/hooks/use-colors";

// Dynamic import (18/12): KHÔNG import tĩnh lib/app-updates ở đây —
// gate là cửa vào của mọi màn, import tĩnh kéo expo-updates/
// expo-application vào chuỗi import của gate (vỡ test gate trong
// vitest node vì __DEV__, và nặng đường khởi động). Nạp lười trong
// effect/nút bấm; nạp lỗi (module native vắng mặt) thì im lặng giữ
// bản cũ, đúng R5/R7.
async function loadAppUpdates() {
  return import("@/lib/app-updates");
}

// Style inline hết, không StyleSheet.create ở module level: test gate
// mock react-native tối thiểu (không có StyleSheet) mà vẫn import
// gate -> banner.

/**
 * Android tự kiểm tra OTA nền như Windows (18/12 — anh chốt "Android
 * tự kiểm tra và nhận update như Windows").
 *
 * Điểm mount: CHỈ trong nhánh đã mở khóa của InternalAuthGate (sau
 * PIN, đã vào được app) — không bao giờ hiện đè màn PIN/đăng nhập.
 * Mở app (mount) + quay lại foreground (AppState "active") đều gọi
 * runAutoUpdateCheck (throttle 3 phút + in-flight guard ở lib).
 * Có bản mới: lib tự tải nền, tải xong banner này hiện KHÔNG CHẶN
 * (không Alert/Modal đè form phiếu/giỏ đang mở — modal của app nằm
 * trên banner; giỏ/form giữ nguyên) với 2 nút: "Khởi động lại" (anh
 * bấm mới reload áp bản mới, về màn PIN) và "Để sau" (ẩn banner,
 * bản đang dùng chạy bình thường; bấm Hệ thống→Cập nhật sau vẫn áp
 * được bản đã tải). Không tự reload cắt ngang trong mọi trường hợp.
 * Lỗi mạng/không có bản mới: im lặng, banner không hiện (R5).
 * Web/Windows: runAutoUpdateCheck no-op "disabled", banner không
 * bao giờ hiện — Windows giữ nguyên đường tự OTA của vỏ.
 */
export function AutoUpdateBanner() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isPhone = useIsPhoneFrame();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dismissedRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let alive = true;
    const check = () => {
      void loadAppUpdates()
        .then((m) => m.runAutoUpdateCheck())
        .then((result) => {
          if (alive && result.status === "downloaded" && !dismissedRef.current) {
            setVisible(true);
          }
        })
        .catch(() => {
          // runAutoUpdateCheck đã nuốt lỗi thành "error" im lặng;
          // catch này chỉ là lưới cuối, không bao giờ hiện lỗi.
        });
    };
    check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  if (!visible) return null;

  const restart = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const m = await loadAppUpdates();
      await m.reloadDownloadedExpoUpdate();
      // Reload thành công thì dòng dưới không chạy (app khởi động
      // lại về màn PIN với bản mới).
    } catch {
      setError("Chưa khởi động lại được. Bấm Hệ thống → Cập nhật để áp bản mới.");
      setBusy(false);
    }
  };

  return (
    <View
      style={[
        { flexDirection: isPhone ? "column" : "row", alignItems: isPhone ? "stretch" : "center", gap: 8, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1 },
        {
          paddingTop: Math.max(insets.top, 8) + 4,
          backgroundColor: isPhone ? OBSIDIAN.sheet : colors.surface,
          borderBottomColor: isPhone ? OBSIDIAN.rim : colors.border,
        },
      ]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[{ fontSize: 13, fontWeight: "800" }, { color: colors.foreground }]}>
          Đã có bản cập nhật mới
        </Text>
        <Text style={[{ fontSize: 11, marginTop: 2, lineHeight: 15 }, { color: isPhone ? "#A9B4BE" : colors.muted }]}>
          {error ||
            "Bản mới đã tải xong. Khởi động lại app để áp dụng, hoặc để sau — bản đang dùng vẫn chạy bình thường."}
        </Text>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Để sau — chưa áp bản cập nhật mới"
        disabled={busy}
        onPress={() => {
          dismissedRef.current = true;
          setVisible(false);
        }}
        style={({ pressed }: any) => [
          { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: isPhone ? 48 : 36, justifyContent: "center", flexShrink: 0 },
          {
            borderColor: isPhone ? OBSIDIAN.fchipRim : colors.border,
            opacity: pressed || busy ? 0.65 : 1,
          },
        ]}
      >
        <Text style={[{ fontSize: 12, fontWeight: "800" }, { color: isPhone ? OBSIDIAN.secondary : colors.primary }]}>
          Để sau
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Khởi động lại để áp bản cập nhật mới"
        disabled={busy}
        onPress={() => void restart()}
        style={({ pressed }: any) => [
          { borderRadius: 999, paddingHorizontal: 14, minHeight: isPhone ? 48 : 36, justifyContent: "center", flexShrink: 0 },
          {
            backgroundColor: isPhone ? OBSIDIAN.cta : colors.primary,
            opacity: pressed || busy ? 0.65 : 1,
          },
        ]}
      >
        <Text style={[{ fontSize: 12, fontWeight: "900" }, { color: isPhone ? "#0B0C0E" : "#fff" }]}>
          {busy ? "Đang khởi động lại..." : "Khởi động lại"}
        </Text>
      </Pressable>
      </View>
    </View>
  );
}

