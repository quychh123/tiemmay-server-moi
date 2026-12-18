import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CounterModeToggle } from "@/components/counter-mode-toggle";
import { ChangePinCard } from "@/components/change-pin-card";
import { useAuthSession } from "@/components/internal-auth-gate";
import { ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { APP_CODE_VERSION } from "@/lib/app-updates";
import { useStoreData } from "@/lib/store-provider";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { GlassSegmented } from "@/components/liquid-glass";
import { customAccent, isHexColor, LUMELLE_ACCENTS, useThemeContext } from "@/lib/theme-context";
import { LumelleHead } from "@/components/lumelle-ui";
import { useIsPhoneFrame } from "@/components/phone-frame";

/**
 * Hệ thống (demo Android 14/12 + dọn sót cũ): hub dẫn vào Sao lưu mã hóa
 * / Tài khoản & STK / Đối chiếu số liệu thật (ADMIN), đồng thời là nơi
 * DUY NHẤT trên điện thoại chứa Đổi tài khoản / Đăng xuất / Cập nhật
 * phiên bản / Nhân viên quầy — các nút này trước rải ở thanh trên cùng
 * và từng màn, chồng áo demo. SALES vào được phần phiên + cập nhật +
 * sao lưu của mình, không thấy mục ADMIN.
 */
/** Switch demo .switch 52x31 thumb 23 truot .26s spring, on xanh la;
 *  Giam chuyen dong thi thumb dung yen (demo html.reduced). */
function GlassSwitch({
  on,
  onToggle,
  testID,
  label,
  reducedMotion,
}: {
  on: boolean;
  onToggle: () => void;
  testID: string;
  label: string;
  reducedMotion: boolean;
}) {
  const x = useRef(new Animated.Value(on ? 21 : 0)).current;
  useEffect(() => {
    if (reducedMotion) { x.setValue(on ? 21 : 0); return; }
    const a = Animated.timing(x, {
      toValue: on ? 21 : 0,
      duration: 260,
      easing: Easing.bezier(0.34, 1.35, 0.4, 1),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [on, reducedMotion, x]);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      aria-checked={on}
      onPress={onToggle}
      style={{
        width: 52,
        height: 31,
        borderRadius: 999,
        flexShrink: 0,
        backgroundColor: on ? "rgba(52,211,153,0.65)" : "rgba(255,255,255,0.07)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.30)",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={{
          width: 23,
          height: 23,
          borderRadius: 999,
          marginLeft: 3,
          backgroundColor: "#ffffff",
          shadowColor: "#000000",
          shadowOpacity: 0.4,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 4 },
          elevation: 0,
          transform: [{ translateX: x }],
        }}
      />
    </Pressable>
  );
}

export default function SystemScreen() {
  const colors = useColors();
  const { glassDensity, setGlassDensity, reducedMotion, setReducedMotion, winTheme, setWinTheme, accent, setAccent } = useThemeContext();
  const isPhone = useIsPhoneFrame();
  const router = useRouter();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const session = useAuthSession();
  const [customA, setCustomA] = useState(accent.accent);
  const [customB, setCustomB] = useState(accent.accent2);
  useEffect(() => { setCustomA(accent.accent); setCustomB(accent.accent2); }, [accent.accent, accent.accent2]);
  const applyCustom = (a: string, b: string) => { const next = customAccent(a, b); if (next) setAccent(next); };
  const { syncing, refreshState } = useStoreData();

  const items: Array<{
    key: string;
    title: string;
    sub: string;
    icon: IconSymbolName;
    route: "/(tabs)/backup" | "/(tabs)/accounts" | "/(tabs)/settings";
  }> = [
    {
      key: "saoluu",
      title: "Sao lưu & Khôi phục dữ liệu",
      sub: "Xuất file .hqbak mã hóa, khôi phục, snapshot thật",
      icon: "externaldrive.fill",
      route: "/(tabs)/backup",
    },
    {
      key: "taikhoan",
      title: "Tài khoản & Phân quyền",
      sub: "Tài khoản thật, vai trò ADMIN/SALES, STK VietQR",
      icon: "person.2.fill",
      route: "/(tabs)/accounts",
    },
    {
      key: "doichieu",
      title: "Đối chiếu số liệu",
      sub: "Kiểm toán lõi tiền: sổ quỹ, công nợ, số dư",
      icon: "checkmark.circle.fill",
      route: "/(tabs)/settings",
    },
  ];

  const visibleItems = isPhone ? items.filter((item) => isAdmin || item.key === "saoluu") : [];

  // Panel trong (tabs) (16/12 dot 2b): layout cap shell Windows +
  // header/ky Android, khong tu boc shell rieng (chong shell tich luy).
  return (
        <ScreenContainer edges={["left", "right"]}>
          <ToastBanner />
          <ScrollView contentContainerStyle={[styles.container, isPhone ? { padding: 16, gap: 11 } : styles.containerWide]}>
            {!isPhone ? (
              <View style={{ flexBasis: "100%" }}>
                <LumelleHead eyebrow="HỆ THỐNG" title="Hệ thống" sub="Cập nhật, giao diện, chuyển động và phiên đăng nhập." />
              </View>
            ) : null}
            {isPhone ? (
        <View style={styles.headerRow}>
              <Pressable
                onPress={() => router.back()}
                style={[styles.backBtn, { borderColor: isPhone ? "rgba(255,255,255,0.30)" : colors.border, backgroundColor: isPhone ? "rgba(255,255,255,0.045)" : colors.surface, ...(isPhone ? { borderRadius: 14 } : { width: 44, height: 44, borderRadius: 14 }) }]}>
                <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={[styles.pageTitle, { color: colors.foreground, ...(isPhone ? { fontSize: 22, letterSpacing: -0.5 } : { fontSize: 34, letterSpacing: -0.8, lineHeight: 40 }) }]}>Hệ thống</Text>
                <Text style={{ color: isPhone ? "#c3d0e2" : colors.muted, fontSize: isPhone ? 12 : 13.5, marginTop: isPhone ? 2 : 4 }}>
                  Sao lưu, tài khoản và đối chiếu số liệu
                </Text>
              </View>
            </View>
            ) : null}

            <View style={[styles.card, !isPhone && styles.cardWide, { backgroundColor: isPhone ? "rgba(255,255,255,0.045)" : colors.surface, borderColor: isPhone ? "rgba(255,255,255,0.30)" : colors.border, ...(isPhone ? { borderRadius: 21, padding: 16 } : null), flexDirection: "column", alignItems: "stretch" }]}>
              <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>
                {session.user ? `${session.user.displayName} · ${session.user.role}` : "Tài khoản"}
              </Text>
              <Text style={[styles.cardSub, { color: isPhone ? "#c3d0e2" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>
                {session.user ? session.user.username : ""}
              </Text>
              <View style={styles.sessionRow}>
                <Pressable
                  testID="system-switch-account"
                  onPress={session.switchAccount}
                  style={[styles.sessionBtn, { backgroundColor: isPhone ? "#ffffff" : colors.accent2, borderColor: isPhone ? "#38bdf8" : colors.accent2, ...(isPhone ? { borderRadius: 17, paddingVertical: 13 } : null) }]}>
                  <Text style={[styles.sessionBtnText, { color: isPhone ? "#0b1220" : colors.onAccent }]}>Đổi tài khoản</Text>
                </Pressable>
                <Pressable
                  testID="system-logout"
                  onPress={session.logout}
                  style={[styles.sessionBtn, { backgroundColor: isPhone ? "rgba(255,255,255,0.045)" : colors.surface, borderColor: isPhone ? "rgba(255,255,255,0.30)" : colors.border, ...(isPhone ? { borderRadius: 17, paddingVertical: 13 } : null) }]}
                >
                  <Text style={[styles.sessionBtnText, { color: colors.error }]}>Đăng xuất</Text>
                </Pressable>
              </View>
            </View>

            <View style={[styles.card, !isPhone && styles.cardWide, { backgroundColor: isPhone ? "rgba(255,255,255,0.045)" : colors.surface, borderColor: isPhone ? "rgba(255,255,255,0.30)" : colors.border, ...(isPhone ? { borderRadius: 21, padding: 16 } : null), flexDirection: "column", alignItems: "stretch" }]}>
              <View style={{ minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>{isPhone ? "Phiên bản ứng dụng" : "Cập nhật"}</Text>
                <Text style={[styles.cardSub, { color: isPhone ? "#c3d0e2" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>
                  Bản đang chạy {APP_CODE_VERSION} · Nhận bản mới nhất từ máy chủ
                </Text>
              </View>
              <RefreshLatestButton
                color={isPhone ? "#0b1220" : colors.onAccent}
                borderColor={isPhone ? "#38bdf8" : colors.accent2}
                backgroundColor={isPhone ? "#38bdf8" : colors.accent2}
                syncing={syncing}
                onNativeRefresh={refreshState}
              />
            </View>

            {!isPhone ? (
              <View testID="system-appearance" style={[styles.card, styles.cardWide, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: "column", alignItems: "stretch" }]}>
                <Text style={[styles.cardTitle, { color: colors.foreground, fontSize: 16, letterSpacing: -0.2 }]}>Giao diện</Text>
                <GlassSegmented
                  testID="win-theme-segmented"
                  value={winTheme}
                  onChange={(key) => setWinTheme(key as "dark" | "light")}
                  options={[
                    { key: "dark", label: "Tối", testID: "win-theme-dark" },
                    { key: "light", label: "Sáng", testID: "win-theme-light" },
                  ]}
                />
                <Text style={[styles.cardSub, { color: colors.muted, fontSize: 12.5, marginTop: 4 }]}>Màu nhấn</Text>
                <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
                  {LUMELLE_ACCENTS.map((a) => (
                    <Pressable
                      key={a.name}
                      testID={`win-accent-${a.name.toLowerCase()}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Màu nhấn ${a.name}`}
                      accessibilityState={{ selected: accent.name === a.name }}
                      onPress={() => setAccent(a)}
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 999,
                        backgroundColor: a.accent,
                        borderWidth: 3,
                        borderColor: accent.name === a.name ? colors.foreground : "transparent",
                      }}
                    />
                  ))}
                </View>
                <Text style={[styles.cardSub, { color: colors.muted, fontSize: 12.5, marginTop: 8 }]}>Màu tự chọn</Text>
                <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
                  {Platform.OS === "web" ? React.createElement("input", {
                    "data-testid": "win-accent-custom-a", type: "color", value: isHexColor(customA) ? customA : "#FF7A90",
                    onChange: (e: any) => { setCustomA(e.target.value); applyCustom(e.target.value, customB); },
                    style: { width: 52, height: 42, border: "none", background: "transparent", cursor: "pointer" },
                  }) : null}
                  <TextInput testID="win-accent-custom-a-text" value={customA} onChangeText={(v) => { setCustomA(v); applyCustom(v, customB); }} autoCapitalize="characters" style={{ width: 96, height: 42, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, color: colors.foreground, paddingHorizontal: 10 }} />
                  {Platform.OS === "web" ? React.createElement("input", {
                    "data-testid": "win-accent-custom-b", type: "color", value: isHexColor(customB) ? customB : "#FFD166",
                    onChange: (e: any) => { setCustomB(e.target.value); applyCustom(customA, e.target.value); },
                    style: { width: 52, height: 42, border: "none", background: "transparent", cursor: "pointer" },
                  }) : null}
                  <TextInput testID="win-accent-custom-b-text" value={customB} onChangeText={(v) => { setCustomB(v); applyCustom(customA, v); }} autoCapitalize="characters" style={{ width: 96, height: 42, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, color: colors.foreground, paddingHorizontal: 10 }} />
                  {accent.name === "Custom" ? <Text testID="win-accent-custom-selected" style={{ color: colors.muted, fontSize: 12.5, fontWeight: "700" }}>Đang dùng màu tự chọn</Text> : null}
                </View>
                <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
                  <Pressable
                    testID="system-glass-toggle"
                    accessibilityRole="button"
                    onPress={() => setGlassDensity(glassDensity === "clear" ? "regular" : "clear")}
                    style={{ minHeight: 44, borderRadius: 14, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 }}
                  >
                    <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "800" }}>
                      {glassDensity === "clear" ? "Kính trong" : "Kính đặc"}
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="system-motion-toggle"
                    accessibilityRole="button"
                    onPress={() => setReducedMotion(!reducedMotion)}
                    style={{ minHeight: 44, borderRadius: 14, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 }}
                  >
                    <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "800" }}>
                      {reducedMotion ? "Giảm chuyển động" : "Chuyển động đầy đủ"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {roleLoaded && isAdmin ? (
              <View style={[styles.card, !isPhone && styles.cardWide, { backgroundColor: isPhone ? "rgba(255,255,255,0.045)" : colors.surface, borderColor: isPhone ? "rgba(255,255,255,0.30)" : colors.border, ...(isPhone ? { borderRadius: 21, padding: 16 } : null) }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>Chế độ quầy</Text>
                  <Text style={[styles.cardSub, { color: isPhone ? "#c3d0e2" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>Ẩn vốn/lãi khi nhân viên xem máy</Text>
                </View>
                <CounterModeToggle />
              </View>
            ) : null}

            {isPhone ? (
              <View testID="glass-density-segmented" style={[styles.card, { backgroundColor: "rgba(255,255,255,0.045)", borderColor: "rgba(255,255,255,0.30)", borderRadius: 21, padding: 16 }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground }]}>Kính đặc</Text>
                  <Text style={[styles.cardSub, { color: "#c3d0e2" }]}>Tắt kính trong, nền đặc dễ đọc</Text>
                </View>
                <GlassSwitch
                  testID="glass-density-regular"
                  label="Kính đặc"
                  on={glassDensity === "regular"}
                  reducedMotion={reducedMotion}
                  onToggle={() => setGlassDensity(glassDensity === "regular" ? "clear" : "regular")}
                />
              </View>
            ) : null}

            {isPhone ? (
            <View testID="reduced-motion-segmented" style={[styles.card, { backgroundColor: "rgba(255,255,255,0.045)", borderColor: "rgba(255,255,255,0.30)", borderRadius: 21, padding: 16 }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: colors.foreground }]}>Giảm chuyển động</Text>
                <Text style={[styles.cardSub, { color: "#c3d0e2" }]}>Lens/panel đứng yên</Text>
              </View>
              <GlassSwitch
                testID="reduced-motion-on"
                label="Giảm chuyển động"
                on={reducedMotion}
                reducedMotion={reducedMotion}
                onToggle={() => setReducedMotion(!reducedMotion)}
              />
            </View>
            ) : null}

            <View style={!isPhone ? styles.cardWide : undefined}><ChangePinCard /></View>

            {visibleItems.map((item) => (
              <Pressable
                key={item.key}
                testID={`system-${item.key}`}
                onPress={() => router.navigate(item.route)}
                style={({ pressed }) => [
                  styles.card,
                  !isPhone && styles.cardWide,
                  { backgroundColor: isPhone ? "rgba(255,255,255,0.045)" : colors.surface, borderColor: isPhone ? "rgba(255,255,255,0.30)" : colors.border, ...(isPhone ? { borderRadius: 21, padding: 16 } : null), opacity: pressed ? 0.78 : 1 },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: isPhone ? "rgba(56,189,248,0.12)" : "rgba(250,204,21,0.10)", borderWidth: isPhone ? 0 : 1, borderColor: isPhone ? "rgba(56,189,248,0.35)" : "rgba(250,204,21,0.4)", ...(isPhone ? { width: 44, height: 44, borderRadius: 15 } : null) }]}>
                  <IconSymbol name={item.icon} size={19} color={isPhone ? "#38bdf8" : colors.accent2} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>{item.title}</Text>
                  <Text style={[styles.cardSub, { color: isPhone ? "#c3d0e2" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>{item.sub}</Text>
                </View>
                <IconSymbol name="chevron.right" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </ScrollView>
        </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, paddingBottom: 40, gap: 10, maxWidth: 560, width: "100%", alignSelf: "center" },
  containerWide: { maxWidth: 1180, padding: 28, paddingTop: 22, paddingBottom: 48, gap: 16, flexDirection: "row", flexWrap: "wrap", alignItems: "stretch" },
  cardWide: { flexGrow: 1, flexBasis: "47%", minWidth: 340 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 17, fontWeight: "800" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  iconBox: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 14, fontWeight: "800" },
  cardSub: { fontSize: 11.5, marginTop: 2 },
  sessionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  sessionBtn: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 12, alignItems: "center" },
  sessionBtnText: { fontSize: 12.5, fontWeight: "800" },
});
