import { useRouter } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { AndroidHeader } from "@/components/android-shell";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { WindowsShell } from "@/components/windows-main-tabs";
import { useColors } from "@/hooks/use-colors";

/**
 * Hệ thống (demo Android 14/12): hub dẫn vào Sao lưu mã hóa / Tài khoản
 * & STK / Đối chiếu số liệu thật. Demo chỉ có snapshot giả + JSON trần +
 * tài khoản tĩnh — không chép, giữ nguyên từng màn và quyền ADMIN.
 */
export default function SystemScreen() {
  const colors = useColors();
  const router = useRouter();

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

  return (
    <AdminOnlyGate>
      <WindowsShell active={null} showPeriod={false}>
        <AndroidHeader />
        <ScreenContainer>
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

            {items.map((item) => (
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
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 32, gap: 11, maxWidth: 560, width: "100%", alignSelf: "center" },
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
});
