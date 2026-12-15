import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { AndroidHeader, AndroidPeriodBar } from "@/components/android-shell";
import { CounterModeToggle } from "@/components/counter-mode-toggle";
import { ChangePinCard } from "@/components/change-pin-card";
import { useAuthSession } from "@/components/internal-auth-gate";
import { ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { APP_CODE_VERSION } from "@/lib/app-updates";
import { useStore } from "@/lib/store-provider";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { WindowsShell } from "@/components/windows-main-tabs";
import { useColors } from "@/hooks/use-colors";
import { GlassSegmented } from "@/components/liquid-glass";
import { useThemeContext } from "@/lib/theme-provider";
import { useIsPhoneFrame } from "@/components/phone-frame";

/**
 * Hệ thống (demo Android 14/12 + dọn sót cũ): hub dẫn vào Sao lưu mã hóa
 * / Tài khoản & STK / Đối chiếu số liệu thật (ADMIN), đồng thời là nơi
 * DUY NHẤT trên điện thoại chứa Đổi tài khoản / Đăng xuất / Cập nhật
 * phiên bản / Nhân viên quầy — các nút này trước rải ở thanh trên cùng
 * và từng màn, chồng áo demo. SALES vào được phần phiên + cập nhật +
 * sao lưu của mình, không thấy mục ADMIN.
 */
export default function SystemScreen() {
  const colors = useColors();
  const { glassDensity, setGlassDensity, reducedMotion, setReducedMotion } = useThemeContext();
  const isPhone = useIsPhoneFrame();
  const router = useRouter();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const session = useAuthSession();
  const { syncing, refreshState } = useStore();

  const items: Array<{
    key: string;
    title: string;
    sub: string;
    icon: IconSymbolName;
    route: "/backup" | "/accounts" | "/settings";
  }> = [
    {
      key: "saoluu",
      title: "Sao lưu & Khôi phục dữ liệu",
      sub: "Xuất file .hqbak mã hóa, khôi phục, snapshot thật",
      icon: "externaldrive.fill",
      route: "/backup",
    },
    {
      key: "taikhoan",
      title: "Tài khoản & Phân quyền",
      sub: "Tài khoản thật, vai trò ADMIN/SALES, STK VietQR",
      icon: "person.2.fill",
      route: "/accounts",
    },
    {
      key: "doichieu",
      title: "Đối chiếu số liệu",
      sub: "Kiểm toán lõi tiền: sổ quỹ, công nợ, số dư",
      icon: "checkmark.circle.fill",
      route: "/settings",
    },
  ];

  const visibleItems = items.filter((item) => isAdmin || item.key === "saoluu");

  return (
      <WindowsShell active={null} showPeriod={false}>
        <AndroidHeader />
        <AndroidPeriodBar />
        <ScreenContainer edges={["left", "right"]}>
          <ToastBanner />
          <ScrollView contentContainerStyle={styles.container}>
            <View style={styles.headerRow}>
              <Pressable
                onPress={() => router.back()}
                style={[styles.backBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
              >
                <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={[styles.pageTitle, { color: colors.foreground }]}>Hệ thống</Text>
                <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
                  Sao lưu, tài khoản và đối chiếu số liệu
                </Text>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: "column", alignItems: "stretch" }]}>
              <Text style={[styles.cardTitle, { color: colors.foreground }]}>
                {session.user ? `${session.user.displayName} · ${session.user.role}` : "Tài khoản"}
              </Text>
              <Text style={[styles.cardSub, { color: colors.muted }]}>
                {session.user ? session.user.username : ""}
              </Text>
              <View style={styles.sessionRow}>
                <Pressable
                  testID="system-switch-account"
                  onPress={session.switchAccount}
                  style={[styles.sessionBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
                >
                  <Text style={[styles.sessionBtnText, { color: colors.primary }]}>Đổi tài khoản</Text>
                </Pressable>
                <Pressable
                  testID="system-logout"
                  onPress={session.logout}
                  style={[styles.sessionBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <Text style={[styles.sessionBtnText, { color: colors.error }]}>Đăng xuất</Text>
                </Pressable>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: "column", alignItems: "stretch" }]}>
              <View style={{ minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: colors.foreground }]}>Phiên bản ứng dụng</Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>
                  Bản đang chạy {APP_CODE_VERSION} · Nhận bản mới nhất từ máy chủ
                </Text>
              </View>
              <RefreshLatestButton
                color={colors.primary}
                borderColor={colors.primary}
                backgroundColor={colors.selectedBg}
                syncing={syncing}
                onNativeRefresh={refreshState}
              />
            </View>

            {roleLoaded && isAdmin ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground }]}>Chế độ quầy</Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>Ẩn vốn/lãi khi nhân viên xem máy</Text>
                </View>
                <CounterModeToggle />
              </View>
            ) : null}

            {isPhone ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: "column", alignItems: "stretch" }]}>
                <Text style={[styles.cardTitle, { color: colors.foreground }]}>Độ trong Liquid Glass</Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>Kính trong như bản 2359 hoặc Kính đặc dễ đọc chữ hơn</Text>
                <GlassSegmented
                  testID="glass-density-segmented"
                  value={glassDensity}
                  onChange={(key) => setGlassDensity(key as "clear" | "regular")}
                  options={[
                    { key: "clear", label: "Kính trong", testID: "glass-density-clear" },
                    { key: "regular", label: "Kính đặc", testID: "glass-density-regular" },
                  ]}
                />
              </View>
            ) : null}

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: "column", alignItems: "stretch" }]}>
              <Text style={[styles.cardTitle, { color: colors.foreground }]}>Giảm chuyển động</Text>
              <Text style={[styles.cardSub, { color: colors.muted }]}>Hạn chế trượt/nảy khi chuyển tab</Text>
              <GlassSegmented
                testID="reduced-motion-segmented"
                value={reducedMotion ? "on" : "off"}
                onChange={(key) => setReducedMotion(key === "on")}
                options={[
                  { key: "off", label: "Đầy đủ", testID: "reduced-motion-off" },
                  { key: "on", label: "Giảm", testID: "reduced-motion-on" },
                ]}
              />
            </View>

            <ChangePinCard />

            {visibleItems.map((item) => (
              <Pressable
                key={item.key}
                testID={`system-${item.key}`}
                onPress={() => router.push(item.route)}
                style={({ pressed }) => [
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.78 : 1 },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: colors.selectedBg }]}>
                  <IconSymbol name={item.icon} size={19} color={colors.primary} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground }]}>{item.title}</Text>
                  <Text style={[styles.cardSub, { color: colors.muted }]}>{item.sub}</Text>
                </View>
                <IconSymbol name="chevron.right" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </ScrollView>
        </ScreenContainer>
      </WindowsShell>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, paddingBottom: 40, gap: 10, maxWidth: 560, width: "100%", alignSelf: "center" },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 17, fontWeight: "800" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 14, fontWeight: "800" },
  cardSub: { fontSize: 11.5, marginTop: 2 },
  sessionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  sessionBtn: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 9, alignItems: "center" },
  sessionBtnText: { fontSize: 12.5, fontWeight: "800" },
});
