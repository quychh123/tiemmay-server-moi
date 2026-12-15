import { usePathname, useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import { PeriodBar } from "@/components/period-bar";
import { useIsPhoneFrame } from "@/components/phone-frame";
export { useIsPhoneFrame } from "@/components/phone-frame";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Khung Android áp nguyên demo tổng hợp 14/12 (file
 * TongHopAppDemoChoAndroid-phieu-linh-kien-trong-ngo): header logo TM +
 * tên tiệm thật + trạng thái đồng bộ thật + chip Khách nợ / Hệ thống.
 * Chỉ điện thoại (native hoặc web màn hẹp < 700). SALES hiện header +
 * chip Hệ thống (nơi chứa Đổi tài khoản/Đăng xuất/Cập nhật sau dọn sót
 * cũ 14/12), không chip Khách nợ; Windows màn rộng giữ sidebar.
 */
/** Route Tổng quan (Dashboard) — giữ cho test/route, áo Liquid nay toàn app. */
export function isDashboardRoute(pathname: string): boolean {
  return pathname === "/" || pathname === "/index" || pathname === "/(tabs)" || pathname === "/(tabs)/index";
}

export function AndroidHeader() {
  const colors = useColors();
  const router = useRouter();
  const liquid = true; // Liquid Glass toàn app Android (23:05 14/12)
  const isPhone = useIsPhoneFrame();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const { dataset, syncing, error } = useStore();
  const insets = useSafeAreaInsets();

  if (!isPhone || !roleLoaded) return null;

  const meta = syncing
    ? "Đang đồng bộ máy chủ..."
    : error
      ? "Lỗi kết nối máy chủ"
      : dataset
        ? "Tổng hợp đầy đủ · Đã đồng bộ"
        : "Đang kết nối máy chủ...";

  return (
    <View
      testID="android-header"
      style={[
        styles.topbar,
        liquid
          ? { backgroundColor: "#2F3742", borderBottomColor: "rgba(255,255,255,0.20)", paddingTop: 6 + insets.top }
          : { backgroundColor: colors.surface, borderBottomColor: colors.border, paddingTop: 6 + insets.top },
      ]}
    >
      <View style={styles.brand}>
        <View style={[styles.logo, { backgroundColor: liquid ? "rgba(255,255,255,0.16)" : colors.primary, borderWidth: liquid ? 1 : 0, borderColor: "rgba(255,255,255,0.45)" }]}>
          <Text style={styles.logoText}>TM</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[styles.brandName, { color: liquid ? "#FFFFFF" : colors.foreground }]}>
            {dataset?.storeName || "Tiệm Máy Android"}
          </Text>
          <View style={styles.metaRow}>
            <View style={[styles.liveDot, { backgroundColor: error ? colors.error : colors.success }]} />
            <Text numberOfLines={1} style={[styles.brandMeta, { color: liquid ? "rgba(255,255,255,0.72)" : colors.muted }]}>
              {meta}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.chips}>
        {isAdmin ? (
        <Pressable
          testID="android-chip-khach-no"
          onPress={() => router.push("/customers")}
          style={({ pressed }) => [
            styles.chip,
            liquid
              ? { backgroundColor: "rgba(255,255,255,0.13)", borderColor: "rgba(255,255,255,0.34)", opacity: pressed ? 0.7 : 1 }
              : { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={[styles.chipText, { color: liquid ? "#FFFFFF" : colors.primary }]}>Khách nợ</Text>
        </Pressable>
        ) : null}
        <Pressable
          testID="android-chip-he-thong"
          onPress={() => router.push("/system")}
          style={({ pressed }) => [
            styles.chip,
            liquid
              ? { backgroundColor: "rgba(255,255,255,0.13)", borderColor: "rgba(255,255,255,0.34)", opacity: pressed ? 0.7 : 1 }
              : { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={[styles.chipText, { color: liquid ? "#FACC15" : colors.primary }]}>Hệ thống</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Thẻ Kỳ dữ liệu CHUNG của demo Android: nằm dưới header trên các tab
 * cần kỳ; Bán nhanh/POS ẩn thẻ này ở _layout để catalog rộng như demo.
 * Dọn sót cũ 14/12: bỏ thẻ lặp từng màn, lọc kỳ vẫn toàn cục trong store.
 */
export function AndroidPeriodBar() {
  const isPhone = useIsPhoneFrame();
  if (!isPhone) return null;
  return (
    <View style={[styles.periodWrap, styles.periodWrapLiquid]}>
      <PeriodBar variant="liquid" />
    </View>
  );
}

const styles = StyleSheet.create({
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 7,
    borderBottomWidth: 1,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 },
  logo: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  logoText: { color: "#FFFFFF", fontWeight: "800", fontSize: 12 },
  brandName: { fontSize: 13.5, fontWeight: "800", letterSpacing: -0.2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 1 },
  liveDot: { width: 6, height: 6, borderRadius: 999 },
  brandMeta: { fontSize: 10, flex: 1 },
  chips: { flexDirection: "row", alignItems: "center", gap: 6 },
  chip: { borderWidth: 1, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  chipText: { fontSize: 10.5, fontWeight: "700" },
  periodWrap: { paddingHorizontal: 10, paddingTop: 7 },
  periodWrapLiquid: { backgroundColor: "transparent", paddingHorizontal: 10, paddingTop: 7, paddingBottom: 0 },
});
