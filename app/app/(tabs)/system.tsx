import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { OBSIDIAN } from "@/lib/obsidian";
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
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SquircleIcon, type SquircleIconName } from "@/components/squircle-icon";
import { useColors } from "@/hooks/use-colors";

import { useThemeContext } from "@/lib/theme-context";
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
        backgroundColor: on ? "#0A7AFF" : "#D8DEE6",
        borderWidth: 1,
        borderColor: "rgba(110,155,200,0.45)",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={{
          width: 23,
          height: 23,
          borderRadius: 999,
          marginLeft: 3,
          backgroundColor: "#FFFFFF",
          shadowColor: "#000000",
          shadowOpacity: 0,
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
  const { glassDensity, setGlassDensity, reducedMotion, setReducedMotion } = useThemeContext();
  const isPhone = useIsPhoneFrame();
  const router = useRouter();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const session = useAuthSession();
  const { syncing, refreshState } = useStoreData();
  // Stamp Windows rieng (25/12, vong 2): zip OTA co version.json stamp
  // moi, APP_CODE_VERSION Android giu nguyen. Vo Electron nap zip co the
  // o file://.../index.html, custom protocol hoac SPA route long nhau
  // (/(tabs)/system) nen thu nhieu duong dan tuong doi tu thu muc trang
  // len goc; chi nhan jsVersion dung dinh dang stamp (SPA fallback tra
  // HTML thi bo qua). Tat ca loi -> fallback APP_CODE_VERSION nhu cu.
  const [winStamp, setWinStamp] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof fetch !== "function") return;
    let live = true;
    const versionJsonCandidates = (): string[] => {
      const out = ["version.json"];
      try {
        const { pathname, origin, protocol } = window.location;
        const dirs = pathname.split("/").filter(Boolean);
        for (let up = 1; up <= dirs.length; up++)
          out.push(`${"../".repeat(up)}version.json`);
        if (protocol === "http:" || protocol === "https:")
          out.push(`${origin}/version.json`);
      } catch { /* giu duong tuong doi co ban */ }
      return [...new Set(out)];
    };
    (async () => {
      for (const url of versionJsonCandidates()) {
        try {
          const r = await fetch(url, { cache: "no-store" });
          if (!r.ok) continue;
          const j = await r.json().catch(() => null);
          if (j && typeof j.jsVersion === "string" && /^\d{4}\.\d{2}\.\d{2}\.\d{4}$/.test(j.jsVersion)) {
            if (live) setWinStamp(j.jsVersion);
            return;
          }
        } catch { /* thu duong tiep theo */ }
      }
    })();
    return () => { live = false; };
  }, []);

  const items: Array<{
    key: string;
    title: string;
    sub: string;
    icon: SquircleIconName;
    route: "/(tabs)/backup" | "/(tabs)/accounts" | "/(tabs)/settings";
  }> = [
    {
      key: "saoluu",
      title: "Sao lưu & Khôi phục dữ liệu",
      sub: "Xuất file .hqbak mã hóa, khôi phục, snapshot thật",
      icon: "cloud",
      route: "/(tabs)/backup",
    },
    {
      key: "taikhoan",
      title: "Tài khoản & Phân quyền",
      sub: "Tài khoản thật, vai trò ADMIN/SALES, STK VietQR",
      icon: "people",
      route: "/(tabs)/accounts",
    },
    {
      key: "doichieu",
      title: "Đối chiếu số liệu",
      sub: "Kiểm toán lõi tiền: sổ quỹ, công nợ, số dư",
      icon: "check",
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
                style={[styles.backBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, backgroundColor: isPhone ? "#FFFFFF" : colors.surface, ...(isPhone ? { borderRadius: 999, width: 48, height: 48 } : { width: 44, height: 44, borderRadius: 14 }) }]}>
                <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={[styles.pageTitle, { color: colors.foreground, ...(isPhone ? { fontSize: 30, letterSpacing: -0.5, fontWeight: "800" } : { fontSize: 34, letterSpacing: -0.8, lineHeight: 40 }) }]}>Hệ thống</Text>
                <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: isPhone ? 12 : 13.5, marginTop: isPhone ? 2 : 4 }}>
                  Sao lưu, tài khoản và đối chiếu số liệu
                </Text>
              </View>
            </View>
            ) : null}

            <View style={[styles.card, !isPhone && styles.cardWide, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : null), flexDirection: "column", alignItems: "stretch" }]}>
              <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>
                {session.user ? `${session.user.displayName} · ${session.user.role}` : "Tài khoản"}
              </Text>
              <Text style={[styles.cardSub, { color: isPhone ? "#5F646E" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>
                {session.user ? session.user.username : ""}
              </Text>
              <View style={styles.sessionRow}>
                <Pressable
                  testID="system-switch-account"
                  onPress={session.switchAccount}
                  style={[styles.sessionBtn, { backgroundColor: isPhone ? "#0A7AFF" : colors.accent2, borderColor: isPhone ? OBSIDIAN.secondary : colors.accent2, ...(isPhone ? { borderRadius: 999, paddingVertical: 13 } : null) }]}>
                  <Text style={[styles.sessionBtnText, { color: isPhone ? "#FFFFFF" : colors.onAccent }]}>Đổi tài khoản</Text>
                </Pressable>
                <Pressable
                  testID="system-logout"
                  onPress={session.logout}
                  style={[styles.sessionBtn, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 999, paddingVertical: 13 } : null) }]}
                >
                  <Text style={[styles.sessionBtnText, { color: colors.error }]}>Đăng xuất</Text>
                </Pressable>
              </View>
            </View>

            <View style={[styles.card, !isPhone && styles.cardWide, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : null), flexDirection: "column", alignItems: "stretch" }]}>
              <View style={{ minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>{isPhone ? "Phiên bản ứng dụng" : "Cập nhật"}</Text>
                <Text style={[styles.cardSub, { color: isPhone ? "#5F646E" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>
                  Bản đang chạy {!isPhone && winStamp ? winStamp : APP_CODE_VERSION} · Nhận bản mới nhất từ máy chủ
                </Text>
              </View>
              <RefreshLatestButton
                color={isPhone ? "#FFFFFF" : colors.onAccent}
                borderColor={isPhone ? "transparent" : colors.accent2}
                backgroundColor={isPhone ? OBSIDIAN.cta : colors.accent2}
                syncing={syncing}
                onNativeRefresh={refreshState}
              />
            </View>

            {!isPhone ? (
              <View testID="system-appearance" style={[styles.card, styles.cardWide, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: "column", alignItems: "stretch" }]}>
                <Text style={[styles.cardTitle, { color: colors.foreground, fontSize: 16, letterSpacing: -0.2 }]}>Giao diện V45</Text>
                <Text style={[styles.cardSub, { color: colors.muted, fontSize: 12.5, marginTop: 4 }]}>Windows tối cố định theo demo V45 (rail icon, dock, thẻ tối). Android giữ nguyên Taper.</Text>
                <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
                  <Pressable
                    testID="system-motion-toggle"
                    accessibilityRole="button"
                    onPress={() => setReducedMotion(!reducedMotion)}
                    style={{ minHeight: 44, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 }}
                  >
                    <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "800" }}>
                      {reducedMotion ? "Giảm chuyển động" : "Chuyển động đầy đủ"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {roleLoaded && isAdmin ? (
              <View style={[styles.card, !isPhone && styles.cardWide, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : null) }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>Chế độ quầy</Text>
                  <Text style={[styles.cardSub, { color: isPhone ? "#5F646E" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>Ẩn vốn/lãi khi nhân viên xem máy</Text>
                </View>
                <CounterModeToggle />
              </View>
            ) : null}

            {isPhone ? (
              <View testID="glass-density-segmented" style={[styles.card, { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)", borderRadius: 24, padding: 16 }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground }]}>Kính đặc</Text>
                  <Text style={[styles.cardSub, { color: "#5F646E" }]}>Tắt kính trong, nền đặc dễ đọc</Text>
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
            <View testID="reduced-motion-segmented" style={[styles.card, { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)", borderRadius: 24, padding: 16 }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: colors.foreground }]}>Giảm chuyển động</Text>
                <Text style={[styles.cardSub, { color: "#5F646E" }]}>Lens/panel đứng yên</Text>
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
                  { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : null), opacity: pressed ? 0.78 : 1 },
                ]}
              >
                <SquircleIcon name={item.icon} size={44} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.cardTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 16, letterSpacing: -0.2 } : null) }]}>{item.title}</Text>
                  <Text style={[styles.cardSub, { color: isPhone ? "#5F646E" : colors.muted, ...(!isPhone ? { fontSize: 12.5, marginTop: 4 } : null) }]}>{item.sub}</Text>
                </View>
                <IconSymbol name="chevron.right" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </ScrollView>
        </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 40, gap: 12, maxWidth: 560, width: "100%", alignSelf: "center" },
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
  iconBox: { width: 48, height: 48, borderRadius: 14, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 14, fontWeight: "800" },
  cardSub: { fontSize: 11.5, marginTop: 2 },
  sessionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  sessionBtn: { flex: 1, borderWidth: 1, borderRadius: 999, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  sessionBtnText: { fontSize: 12.5, fontWeight: "800" },
});
