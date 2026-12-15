import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { ToastBanner } from "@/components/period-bar";
import { useColors } from "@/hooks/use-colors";
import { useShowCost } from "@/lib/counter-mode";
import { formatVnd, type DashboardSummary } from "@/shared/money-engine";

export interface DashboardWebProps {
  dash: DashboardSummary | null;
  loading: boolean;
}

/**
 * Dashboard Windows áp nguyên bố cục demo tổng hợp mới 14/12:
 * tiêu đề + nút Mở Giao dịch, 2 KPI lớn, 3 KPI nhỏ. Số thật từ
 * computeOperatingFlowSummary ở index.tsx, không công thức demo.
 */
export function DashboardWeb({ dash, loading }: DashboardWebProps) {
  const colors = useColors();
  const router = useRouter();
  const showCost = useShowCost();
  const money = (v: number | undefined) => formatVnd(v ?? 0);
  const costMoney = (v: number | undefined) => (showCost ? money(v) : "—");

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ToastBanner />
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.foreground }]}>Trung tâm tài chính</Text>
        <Pressable
          testID="dashboard-open-transactions"
          onPress={() => router.push("/(tabs)/transactions" as never)}
          style={[styles.iceBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
        >
          <Text style={[styles.iceBtnText, { color: colors.primary }]}>Mở Giao dịch &amp; Sổ quỹ</Text>
        </Pressable>
      </View>

      {loading && !dash ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.muted, fontSize: 13 }}>Đang tải dữ liệu...</Text>
        </View>
      ) : (
        <>
          <View style={styles.grid2}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>DOANH THU THỰC HIỆN</Text>
              <Text testID="dashboard-realized-revenue" style={[styles.kpiVal, { color: colors.foreground }]}>
                {money(dash?.realizedRevenue)}
              </Text>
              <Text style={[styles.sub, { color: colors.muted }]}>Tổng thu thực tế từ đơn hàng &amp; phiếu sửa chữa</Text>
            </View>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>SỐ DƯ QUỸ &amp; CÔNG NỢ</Text>
              <Text testID="dashboard-cash-balance" style={[styles.kpiVal, { color: colors.success }]}>
                {money(dash?.cashBalance)}
              </Text>
              <Text style={[styles.sub, { color: colors.muted }]}>
                Khách đang còn nợ:{" "}
                <Text testID="dashboard-debt" style={{ color: colors.error, fontWeight: "800" }}>
                  {money(dash?.debtTotal)}
                </Text>
              </Text>
            </View>
          </View>

          <View style={styles.grid3}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Vốn đơn hàng thực tế</Text>
              <Text testID="dashboard-order-cost" style={[styles.kpiValSmall, { color: colors.foreground }]}>
                {costMoney(dash?.costOfGoods)}
              </Text>
            </View>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Vốn tồn kho</Text>
              <Text testID="dashboard-stock-value" style={[styles.kpiValSmall, { color: colors.foreground }]}>
                {costMoney(dash?.stockValue)}
              </Text>
            </View>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Giá trị bán dự kiến</Text>
              <Text testID="dashboard-potential-value" style={[styles.kpiValSmall, { color: colors.primary }]}>
                {costMoney(dash?.potentialValue)}
              </Text>
            </View>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48, gap: 12 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  title: { fontSize: 17, fontWeight: "800" },
  iceBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 9 },
  iceBtnText: { fontSize: 13, fontWeight: "700" },
  loading: { alignItems: "center", gap: 10, paddingVertical: 40 },
  grid2: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  grid3: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: { flex: 1, minWidth: 220, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15 },
  kpiLabel: { fontSize: 12, fontWeight: "600" },
  kpiVal: { fontSize: 19, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  kpiValSmall: { fontSize: 16, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  sub: { fontSize: 12, marginTop: 2 },
});
