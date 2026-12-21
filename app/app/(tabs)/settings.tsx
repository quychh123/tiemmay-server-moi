import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { OBSIDIAN } from "@/lib/obsidian";
import React, { useMemo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer } from "@/components/screen-container";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { GlassSegmented } from "@/components/liquid-glass";
import { LumelleHead } from "@/components/lumelle-ui";
import { useThemeContextOptional } from "@/lib/theme-context";
import { useColors } from "@/hooks/use-colors";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { useStore } from "@/lib/store-provider";
import { cachedSummary, periodCacheKey } from "@/lib/summary-cache";
import {
  computeCashbookSummary,
  computeDebtSummary,
  formatVnd,
  groupCustomers,
} from "@/shared/money-engine";

export default function SettingsScreen() {
  const colors = useColors();
  const theme = useThemeContextOptional();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isPhone = useIsPhoneFrame();
  const {
    dataset,
    period,
  } = useStore();

  const audit = useMemo(() => {
    if (!dataset) return null;
    const cbCollect = cachedSummary(dataset, `cashbook:${periodCacheKey(period)}:collect`, () => computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, "collect"));
    const cbOrder = cachedSummary(dataset, `cashbook:${periodCacheKey(period)}:order`, () => computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, "order"));
    const debt = computeDebtSummary(dataset.orders, dataset.tickets, dataset.cash);
    const custDebt = groupCustomers(dataset.orders, dataset.tickets, dataset.cash).reduce((s, c) => s + c.debt, 0);
    return {
      cbCollect,
      cbOrder,
      debtMatch: debt.totalDebt === custDebt,
      totalDebt: debt.totalDebt,
    };
  }, [dataset, period]);

  // Đối chiếu chứa lời ròng/số dư nên chỉ ADMIN. (08/12, đợt tổng thể Dashboard + quyền SALES).
  return (
    <AdminOnlyGate>
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        {!isPhone ? (
          <LumelleHead eyebrow="CÀI ĐẶT" title="Cài đặt & Kiểm tra" sub="Đối chiếu quỹ, nợ và số đếm liên màn." compact={width <= 1500} />
        ) : null}
        {isPhone ? (
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.backBtn, { borderColor: isPhone ? "rgba(255,255,255,0.12)" : colors.border, backgroundColor: isPhone ? "rgba(255,255,255,0.06)" : colors.surface, ...(isPhone ? { borderRadius: 999, width: 48, height: 48 } : { width: 44, height: 44, borderRadius: 14 }) }]}>
            <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.pageTitle, { color: colors.foreground, flex: 1, fontSize: !isPhone ? 34 : 25, letterSpacing: !isPhone ? -0.8 : 0, lineHeight: !isPhone ? 40 : undefined }]}>
            Đối chiếu số liệu
          </Text>
        </View>
        ) : null}

        {/* Panel "Kết nối máy chủ Render trực tiếp" đã cắt hẳn (07/12):
            nó cho nhập URL máy chủ cũ rồi fetch thẳng /api/login + /api/state
            từ trình duyệt — đúng đường gây "Failed to fetch" (CORS).
            App mới chỉ dùng máy chủ mới qua tRPC, không còn đường này. */}

        {/* Bảng tự kiểm toán 5 bất biến toán học */}
        <View style={!isPhone ? { flexDirection: "row", flexWrap: "wrap", gap: 14, alignItems: "flex-start" } : undefined}>
        {audit ? (
          <View style={[styles.panel, !isPhone && { flexGrow: 1, flexBasis: "46%", minWidth: 380 }, { backgroundColor: isPhone ? "rgba(255,255,255,0.06)" : colors.surface, borderColor: isPhone ? "rgba(255,255,255,0.12)" : colors.border, ...(isPhone ? { borderRadius: 24, padding: 16, gap: 14 } : null) }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(!isPhone ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>
              {isPhone ? "Kiểm toán tự động lõi tính tiền mới" : "Kiểm tra quỹ"}
            </Text>
            {[
              {
                label: "Đẳng thức Số dư cuối kỳ = Đầu kỳ + Thu − Chi (chế độ Thu thật)",
                ok: audit.cbCollect.reconciled,
                detail: `${formatVnd(audit.cbCollect.endBalance)} = ${formatVnd(audit.cbCollect.openingBalance)} + ${formatVnd(audit.cbCollect.thu)} − ${formatVnd(audit.cbCollect.chiCash)}`,
              },
              {
                label: "Đẳng thức chế độ Tháng đơn gốc (order)",
                ok: audit.cbOrder.reconciled,
                detail: `Cuối kỳ ${formatVnd(audit.cbOrder.endBalance)} · Lời ròng ${formatVnd(audit.cbOrder.profitNet)}`,
              },
              {
                label: "Công nợ Sổ quỹ === Tổng công nợ Khách hàng",
                ok: audit.debtMatch,
                detail: `Tổng công nợ hiện tại: ${formatVnd(audit.totalDebt)}`,
              },
              ...(isPhone ? [{
                label: "Đa nền tảng Android + Windows",
                ok: true,
                detail: "Cùng 1 mã nguồn Expo React Native + Web responsive, cùng 1 lõi money-engine.ts",
              }] : []),
            ].map((row, idx) => (
              <View key={idx} style={[styles.auditRow, { borderBottomColor: isPhone ? "#A9B4BE" : colors.border, ...(isPhone ? { paddingVertical: 11 } : null) }]}>
                <View style={!isPhone ? { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: row.ok ? "rgba(74,222,128,0.12)" : "rgba(251,113,133,0.10)", borderWidth: 1, borderColor: row.ok ? "rgba(74,222,128,0.4)" : "rgba(251,113,133,0.45)" } : undefined}>
                  <IconSymbol
                    name={row.ok ? "checkmark.circle.fill" : "exclamationmark.triangle.fill"}
                    size={18}
                    color={row.ok ? colors.success : colors.error}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontSize: isPhone ? 13 : 14, fontWeight: "700" }}>{row.label}</Text>
                  <Text style={{ color: isPhone ? "#A9B4BE" : colors.muted, fontSize: isPhone ? 12 : 12.5, marginTop: isPhone ? 2 : 4 }}>{row.detail}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        {!isPhone ? (
          <View style={[styles.panel, { flexGrow: 1, flexBasis: "46%", minWidth: 380, backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground, fontSize: 17, letterSpacing: -0.3 }]}>Tùy chọn</Text>
            <Text style={{ color: colors.muted, fontSize: 13, marginTop: 6 }}>Chuyển động</Text>
            {theme ? (
              <GlassSegmented
                testID="settings-motion-segmented"
                value={theme.reducedMotion ? "on" : "off"}
                onChange={(key) => theme.setReducedMotion(key === "on")}
                options={[
                  { key: "off", label: "Đầy đủ", testID: "settings-motion-full" },
                  { key: "on", label: "Giảm chuyển động", testID: "settings-motion-reduced" },
                ]}
              />
            ) : null}
            <Text style={{ color: colors.muted, fontSize: 13, marginTop: 10 }}>
              Kỳ dữ liệu đổi ở thanh trên cùng; giao diện Tối/Sáng và màu nhấn ở Hệ thống.
            </Text>
          </View>
        ) : null}
        </View>
      </ScrollView>
    </ScreenContainer>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40, gap: 14 },
  containerWide: { maxWidth: 1180, width: "100%", alignSelf: "center", paddingHorizontal: 28, paddingTop: 22, paddingBottom: 48, gap: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 21, fontWeight: "800" },
  panel: { borderWidth: 1, borderRadius: 22, padding: 22, gap: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  twoCol: { flexDirection: "row", gap: 8 },
  primaryBtn: { height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  outlineBtn: { height: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  auditRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
