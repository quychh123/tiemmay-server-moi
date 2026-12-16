import { usePathname, useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import { PeriodBar } from "@/components/period-bar";
import { GlobalSearchTasks } from "@/components/global-search-tasks";
import { useIsPhoneFrame } from "@/components/phone-frame";
export { useIsPhoneFrame } from "@/components/phone-frame";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Khung Android áp demo Android 5.0 (15/12, anh đã chốt): header trong
 * suốt trên nền demo — logo TM vàng 42 bo14 chữ đen, brand 17 + meta nhỏ,
 * iconbtn kính 40 bo14 tìm kiếm + việc cần làm badge đỏ. Brand bấm vào
 * Hệ thống như demo (brand clickable); Khách nợ là chip kính gọn chỉ
 * ADMIN, SALES không có chip này nhưng vẫn vào Hệ thống qua brand
 * (Đổi tài khoản/Đăng xuất/Cập nhật). Chỉ điện thoại (native hoặc web
 * màn hẹp < 700); Windows màn rộng giữ sidebar Vitrea.
 */
/** Route Tổng quan (Dashboard) — giữ cho test/route, áo Liquid nay toàn app. */
export function isDashboardRoute(pathname: string): boolean {
  return pathname === "/" || pathname === "/index" || pathname === "/(tabs)" || pathname === "/(tabs)/index";
}

export function AndroidHeader() {
  const colors = useColors();
  const router = useRouter();
  const isPhone = useIsPhoneFrame();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const { dataset, syncing, error } = useStore();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Co theo máy để không tràn 412/393/360: logo/icon/chip nhỏ dần ở màn
  // hẹp, brand flex co + cắt 1 dòng, meta rút ngắn.
  const compact = width < 400;
  const tiny = width < 375;

  if (!isPhone || !roleLoaded) return null;

  const meta = syncing
    ? "Đang đồng bộ máy chủ..."
    : error
      ? "Lỗi kết nối máy chủ"
      : dataset
        ? width < 430
          ? "Đã đồng bộ"
          : "Tổng hợp đầy đủ · Đã đồng bộ"
        : "Đang kết nối máy chủ...";

  return (
    <View
      testID="android-header"
      style={[styles.topbar, { paddingTop: 8 + insets.top, paddingHorizontal: tiny ? 12 : 14, gap: tiny ? 6 : 8 }]}
    >
      <Pressable
        testID="android-chip-he-thong"
        accessibilityRole="button"
        accessibilityLabel="Hệ thống"
        onPress={() => router.navigate("/(tabs)/system")}
        style={[styles.brand, { gap: tiny ? 7 : 10 }]}
      >
        <View
          style={[
            styles.logo,
            tiny && { width: 38, height: 38, borderRadius: 12 },
          ]}
        >
          <Text style={styles.logoText}>TM</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={[styles.brandName, compact && { fontSize: 16 }, tiny && { fontSize: 15 }]}
          >
            {(dataset?.storeName || "Tiệm Máy").split("—")[0].trim()}
          </Text>
          <View style={styles.metaRow}>
            <View style={[styles.liveDot, { backgroundColor: error ? colors.error : colors.success }]} />
            <Text numberOfLines={1} style={styles.brandMeta}>
              {meta}
            </Text>
          </View>
        </View>
      </Pressable>
      <View style={[styles.chips, { gap: tiny ? 6 : 8 }]}>
        {isAdmin ? (
          <Pressable
            testID="android-chip-khach-no"
            accessibilityRole="button"
            accessibilityLabel="Khách nợ"
            onPress={() => router.navigate("/(tabs)/customers")}
            style={({ pressed }) => [
              styles.chip,
              { height: 40, paddingHorizontal: tiny ? 7 : 10, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text numberOfLines={1} style={[styles.chipText, tiny && { fontSize: 10 }]}>
              Khách nợ
            </Text>
          </Pressable>
        ) : null}
        <GlobalSearchTasks compact />
      </View>
    </View>
  );
}

/**
 * Kỳ dữ liệu CHUNG demo Android 5.0: seg pill Tháng/Tuần + badge kỳ +
 * hàng năm/tháng gọn dưới header; Bán nhanh/POS ẩn ở _layout để catalog
 * rộng như demo. Lọc kỳ vẫn toàn cục trong store.
 */
export function AndroidPeriodBar() {
  const isPhone = useIsPhoneFrame();
  if (!isPhone) return null;
  return (
    <View style={styles.periodWrap}>
      <PeriodBar variant="liquid" />
    </View>
  );
}

const styles = StyleSheet.create({
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 2,
    backgroundColor: "transparent",
  },
  brand: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0 },
  // Demo .logo: 42 bo14, gradient vàng (RN không gradient sẵn — vàng đặc
  // #F5C518 + bóng vàng + viền sáng trên như inset highlight của demo).
  logo: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    backgroundColor: "#F5C518",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.75)",
    shadowColor: "#F5C518",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 6,
  },
  logoText: { color: "#171106", fontWeight: "900", fontSize: 15, letterSpacing: -0.5 },
  brandName: { fontSize: 17, fontWeight: "800", letterSpacing: -0.2, color: "#FFFFFF" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 1 },
  liveDot: { width: 6, height: 6, borderRadius: 999, flexShrink: 0 },
  brandMeta: {
    fontSize: 10,
    flex: 1,
    color: "rgba(255,255,255,0.62)",
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  chips: { flexDirection: "row", alignItems: "center", flexShrink: 0 },
  chip: {
    borderWidth: 1,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    backgroundColor: "rgba(255,255,255,0.07)",
    borderColor: "rgba(255,255,255,0.16)",
  },
  chipText: { fontSize: 11, fontWeight: "700", color: "#FFFFFF" },
  periodWrap: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2, backgroundColor: "transparent" },
});
