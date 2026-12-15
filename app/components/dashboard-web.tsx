import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, ScrollView, StyleSheet, Text, View } from "react-native";
import { ToastBanner } from "@/components/period-bar";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useShowCost } from "@/lib/counter-mode";
import { formatVnd, type DashboardSummary } from "@/shared/money-engine";

export interface DashboardWebProps {
  dash: DashboardSummary | null;
  loading: boolean;
}

const QUICK: Array<{ label: string; sub: string; route: string; icon: IconSymbolName; bg: string }> = [
  { label: "Bán nhanh", sub: "Phụ kiện · cường lực · SIM", route: "/(tabs)/sales", icon: "cart.fill", bg: "rgba(37,84,140,0.55)" },
  { label: "Sửa chữa", sub: "Phiếu tiếp nhận · trả máy", route: "/(tabs)/repairs", icon: "wrench.and.screwdriver.fill", bg: "rgba(20,92,64,0.55)" },
  { label: "Kho hàng", sub: "Phụ kiện · dịch vụ · linh kiện", route: "/inventory", icon: "shippingbox.fill", bg: "rgba(122,84,20,0.55)" },
  { label: "Khách & Công nợ", sub: "Lịch sử mua · thu nợ", route: "/customers", icon: "person.2.fill", bg: "rgba(122,44,44,0.55)" },
  { label: "Giao dịch", sub: "Đơn hàng & sổ quỹ", route: "/(tabs)/transactions", icon: "doc.text.fill", bg: "rgba(18,92,72,0.55)" },
  { label: "Sao lưu", sub: "Xuất file · khôi phục", route: "/backup", icon: "externaldrive.fill", bg: "rgba(71,85,105,0.55)" },
];

/**
 * Dashboard Windows Vitrea (anh chốt demo 15/12): tiêu đề lớn + KPI,
 * thẻ biểu đồ kính từ dash.chart thật, thẻ tình trạng thu tiền, hàng
 * thẻ màu Đi nhanh. Số thật từ DashboardSummary, không số mẫu.
 */
export function DashboardWeb({ dash, loading }: DashboardWebProps) {
  const colors = useColors();
  const router = useRouter();
  const showCost = useShowCost();
  const money = (v: number | undefined) => formatVnd(v ?? 0);
  const costMoney = (v: number | undefined) => (showCost ? money(v) : "—");
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: 560, useNativeDriver: true }).start();
  }, [rise]);
  const chart = dash?.chart ?? [];
  const maxChart = Math.max(1, ...chart.map((c) => c.revenue));
  const collectedPct = dash && dash.realizedRevenue > 0
    ? Math.min(100, Math.round((dash.revenue / dash.realizedRevenue) * 1000) / 10)
    : 0;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ToastBanner />
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.title, { color: colors.foreground }]}>Dashboard{"\n"}tài chính</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>Trung tâm tài chính · số thật từ máy chủ cửa hàng</Text>
        </View>
        <View style={styles.kpiRow}>
          <View>
            <Text testID="dashboard-cash-collected" style={[styles.kpiTop, { color: colors.foreground }]}>{money(dash?.revenue)}</Text>
            <Text style={[styles.sub, { color: colors.muted }]}>Đã thu trong kỳ</Text>
          </View>
          <View>
            <Text testID="dashboard-net-profit" style={[styles.kpiTop, { color: colors.foreground }]}>{showCost ? money(dash?.netProfit) : "—"}</Text>
            <Text style={[styles.sub, { color: colors.muted }]}>Lãi ròng sau giá vốn</Text>
          </View>
          <View>
            <Text testID="dashboard-debt" style={[styles.kpiTop, { color: colors.error }]}>{money(dash?.debtTotal)}</Text>
            <Text style={[styles.sub, { color: colors.muted }]}>Công nợ chưa thu</Text>
          </View>
          <Pressable
            testID="dashboard-open-transactions"
            accessibilityRole="button"
            onPress={() => router.push("/(tabs)/transactions" as never)}
            style={[styles.iceBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
          >
            <Text style={[styles.iceBtnText, { color: colors.foreground }]}>Mở Giao dịch &amp; Sổ quỹ</Text>
          </Pressable>
        </View>
      </View>

      {loading && !dash ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.muted, fontSize: 13 }}>Đang tải dữ liệu...</Text>
        </View>
      ) : (
        <Animated.View style={{ gap: 12, opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
          <View style={styles.gridMain}>
            <View style={[styles.card, styles.chartCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>DOANH THU THỰC HIỆN</Text>
              <Text testID="dashboard-realized-revenue" style={[styles.kpiVal, { color: colors.foreground }]}>
                {money(dash?.realizedRevenue)}
              </Text>
              <Text style={[styles.sub, { color: colors.muted }]}>Tổng thu thực tế từ đơn hàng &amp; phiếu sửa chữa</Text>
              {chart.length === 0 ? (
                <Text style={[styles.empty, { color: colors.muted }]}>Chưa có dữ liệu biểu đồ trong kỳ.</Text>
              ) : (
                <View testID="dashboard-chart" style={styles.chart}>
                  {chart.map((c, i) => (
                    <View key={`${c.label}-${i}`} style={styles.chartCol}>
                      <View style={[styles.chartBar, { height: Math.max(4, Math.round((c.revenue / maxChart) * 120)), backgroundColor: colors.info }]} />
                      <Text numberOfLines={1} style={[styles.chartLabel, { color: colors.muted }]}>{c.label}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
            <View style={[styles.card, styles.sideCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>SỐ DƯ QUỸ &amp; CÔNG NỢ</Text>
              <Text testID="dashboard-cash-balance" style={[styles.kpiVal, { color: colors.success }]}>
                {money(dash?.cashBalance)}
              </Text>
              <Text style={[styles.sub, { color: colors.muted }]}>
                Khách đang còn nợ: {money(dash?.debtTotal)} · đã thu {String(collectedPct).replace(".", ",")}%
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${collectedPct}%`, backgroundColor: colors.success }]} />
              </View>
              <Text style={[styles.sub, { color: colors.muted }]}>
                {dash?.orderCount ?? 0} đơn · {dash?.repairCount ?? 0} phiếu trong kỳ
              </Text>
            </View>
          </View>

          <View style={styles.grid3}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Vốn đơn hàng thực tế</Text>
              <Text testID="dashboard-order-cost" style={[styles.kpiValSmall, { color: colors.foreground }]}>{costMoney(dash?.costOfGoods)}</Text>
            </View>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Vốn tồn kho</Text>
              <Text testID="dashboard-stock-value" style={[styles.kpiValSmall, { color: colors.foreground }]}>{costMoney(dash?.stockValue)}</Text>
            </View>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Giá trị bán dự kiến</Text>
              <Text testID="dashboard-potential-value" style={[styles.kpiValSmall, { color: colors.info }]}>{costMoney(dash?.potentialValue)}</Text>
            </View>
          </View>

          <Text style={[styles.quickTitle, { color: colors.foreground }]}>Đi nhanh</Text>
          <View style={styles.quickRow}>
            {QUICK.map((q) => (
              <Pressable
                key={q.label}
                testID={`dashboard-quick-${q.label}`}
                accessibilityRole="button"
                accessibilityLabel={q.label}
                onPress={() => router.push(q.route as never)}
                style={[styles.quickCard, { backgroundColor: q.bg, borderColor: colors.border }]}
              >
                <IconSymbol name={q.icon} size={20} color="#FFFFFF" />
                <Text style={styles.quickLabel}>{q.label}</Text>
                <Text style={styles.quickSub}>{q.sub}</Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 4, paddingTop: 10, paddingBottom: 48, gap: 12 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 16 },
  title: { fontSize: 34, lineHeight: 38, fontWeight: "800" },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 28 },
  kpiTop: { fontSize: 19, fontWeight: "800", fontVariant: ["tabular-nums"] },
  iceBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  iceBtnText: { fontSize: 13, fontWeight: "700" },
  loading: { alignItems: "center", gap: 10, paddingVertical: 40 },
  gridMain: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  chartCard: { flex: 2, minWidth: 420 },
  sideCard: { flex: 1, minWidth: 280 },
  grid3: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: { flex: 1, minWidth: 220, borderWidth: 1, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 16 },
  kpiLabel: { fontSize: 11.5, fontWeight: "700", letterSpacing: 0.4 },
  kpiVal: { fontSize: 30, fontWeight: "800", marginTop: 6, fontVariant: ["tabular-nums"] },
  kpiValSmall: { fontSize: 17, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  sub: { fontSize: 12, marginTop: 3 },
  empty: { fontSize: 12.5, paddingVertical: 24 },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 150, marginTop: 14 },
  chartCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 5, minWidth: 0 },
  chartBar: { width: "70%", borderRadius: 6, opacity: 0.85 },
  chartLabel: { fontSize: 10 },
  progressTrack: { height: 7, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.14)", marginTop: 14, overflow: "hidden" },
  progressFill: { height: 7, borderRadius: 999 },
  quickTitle: { fontSize: 15, fontWeight: "800", marginTop: 2 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  quickCard: { flex: 1, minWidth: 170, borderWidth: 1, borderRadius: 18, padding: 16, gap: 6, minHeight: 118 },
  quickLabel: { fontSize: 15, fontWeight: "800", color: "#FFFFFF", marginTop: 8 },
  quickSub: { fontSize: 11.5, color: "rgba(255,255,255,0.72)" },
});
