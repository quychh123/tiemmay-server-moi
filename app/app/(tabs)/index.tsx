import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import {
  getInstalledVersionInfo,
} from "@/lib/app-updates";
import { ScreenContainer } from "@/components/screen-container";
import { DashboardWeb } from "@/components/dashboard-web";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useStore } from "@/lib/store-provider";
import {
  computeOperatingFlowSummary,
  formatDisplayDate,
  formatVnd,
  isStockTracked,
  LOW_STOCK_THRESHOLD,
} from "@/shared/money-engine";

export default function DashboardScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const { dataset, loading, syncing, period, refreshState } = useStore();

  // 10/12 (cong-thuc-van-hanh): 1 lần gọi computeOperatingFlowSummary thay
  // cho 2 lần gọi computeDashboardSummary + computeCashbookSummary riêng —
  // hàm mới chỉ đọc 2 hàm cũ nên số không đổi, chỉ khỏi tính 2 lần.
  const flow = useMemo(() => {
    if (!dataset) return null;
    return computeOperatingFlowSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, period);
  }, [dataset, period]);

  const dash = flow?.dashboard ?? null;
  const cashbookCheck = flow?.cashbook ?? null;

  // Chart Dashboard web (Finance 5.0, mẫu HTML 12/12): LUÔN 12 cột tháng
  // của năm đang chọn — dùng đúng nguồn số tháng của kỳ "Cả năm" (cùng hàm
  // computeOperatingFlowSummary, period month "all"), không dùng cột ngày
  // khi chọn tháng cụ thể. Chỉ Dashboard web dùng (prop yearChart); nhánh
  // native không đụng (không đọc yearChart).
  const yearFlow = useMemo(() => {
    if (!dataset) return null;
    return computeOperatingFlowSummary(dataset.products, dataset.orders, dataset.tickets, dataset.cash, {
      ...period,
      month: "all",
    });
  }, [dataset, period]);
  const yearChart = yearFlow?.dashboard?.chart ?? [];

  // Số mã quản tồn (cùng tập tính tiền Vốn/Giá trị bán: trừ cường lực +
  // SIM + dịch vụ). "60 mã" ở phím tắt là tổng mã trong kho.
  const trackedCount = useMemo(
    () => (dataset?.products ?? []).filter((p) => isStockTracked(p.kind)).length,
    [dataset?.products],
  );

  const shortcuts: Array<{
    label: string;
    sub: string;
    icon: IconSymbolName;
    route: "/inventory" | "/customers" | "/backup" | "/settings" | "/accounts";
    accent?: boolean;
  }> = [
    {
      label: "Kho hàng",
      sub: `${dataset?.products.length ?? 0} mã · ${trackedCount} quản tồn`,
      icon: "shippingbox.fill",
      route: "/inventory",
    },
    {
      label: "Khách hàng",
      sub: "Công nợ",
      icon: "person.2.fill",
      route: "/customers",
    },
    {
      label: "Sao lưu .hqbak",
      sub: "Không ghi đè dữ liệu",
      icon: "externaldrive.fill",
      route: "/backup",
    },
    {
      label: "Server Render",
      sub: "Kho nội bộ",
      icon: "gearshape.fill",
      route: "/settings",
    },
    {
      label: "Tài khoản",
      sub: "Tạo mới · Đổi vai trò",
      icon: "person.2.fill",
      route: "/accounts",
    },
  ];

  const maxChart = useMemo(() => {
    if (!dash?.chart.length) return 1;
    return Math.max(1, ...dash.chart.map((c) => c.revenue));
  }, [dash]);

  // Bieu do vua khung o man rong: moi cot can toi thieu ~11.5px thi hien
  // tron ca thang (khong cuon, khong cat nhan ngay); cot hep hon thi giu
  // cuon ngang nhu cu (man vua 860-1145 cot qua hep, nhan ngay se chong
  // len nhau). Cong thuc: container = min(width, 1180) tru padding 28x2,
  // panel chart = (content - gap 12) * 1.4/2.4 (flex 1 : 1.4), tru padding
  // panel 15x2 + vien 2.
  const chartCount = dash?.chart.length ?? 0;
  const chartInnerW = ((Math.min(width, 1180) - 56 - 12) * 1.4) / 2.4 - 32;
  const fitChart = isWide && chartCount > 0 && (chartInnerW - (chartCount - 1) * 8) / chartCount >= 11.5;

  // Cot bieu do: dung chung cho ca 2 cach hien (cuon ngang / vua khung).
  // Chi goi khi dash da co (nhanh chart chi render trong nhanh co dash).
  const renderChartBars = () =>
    (dash?.chart ?? []).map((bar, idx) => {
      const ratio = bar.revenue / maxChart;
      const barHeight = Math.max(4, Math.round(ratio * 82));
      return (
        <View key={`${bar.label}-${idx}`} style={[styles.barCol, fitChart && styles.barColWide]}>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                fitChart && styles.barFillWide,
                {
                  height: barHeight,
                  backgroundColor: bar.revenue > 0 ? colors.primary : colors.border,
                },
              ]}
            />
          </View>
          <Text style={[styles.barLabel, { color: colors.muted }]}>{bar.label}</Text>
        </View>
      );
    });

  // Web (Windows, Finance 5.0 — mẫu anh gửi 12/12): Dashboard mới có
  // sidebar + hero + KPI + flow + chart + activity, số thật từ store.
  // Đặt SAU mọi hook/memo để không đổi thứ tự hook; Android đi tiếp
  // layout cũ bên dưới, không đụng.
  if (Platform.OS === "web") {
    return (
      <AdminOnlyGate>
        <DashboardWeb
          dash={dash}
          yearChart={yearChart}
          reconciled={cashbookCheck?.reconciled ?? false}
          lowStockCount={flow?.totals.lowStockCount ?? 0}
          refundedTotal={flow?.totals.refundedTotal ?? 0}
          storeName={dataset?.storeName || "Tiệm Máy"}
          loading={loading}
          syncing={syncing}
          refreshState={refreshState}
        />
      </AdminOnlyGate>
    );
  }

  // Dashboard chứa lời/két/nợ/vốn kho nên chỉ ADMIN (AdminOnlyGate chặn
  // cả đường URL trực tiếp; tab Tổng quan cũng ẩn với SALES ở _layout).
  return (
    <AdminOnlyGate>
    <ScreenContainer>
      <ToastBanner />
      <ScrollView
        contentContainerStyle={[styles.container, isWide && styles.containerWide]}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={refreshState} tintColor={colors.primary} />}
      >
        {/* Header gọn gàng */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.brandRow}>
              <View style={[styles.brandBadge, { backgroundColor: colors.primary }]}>
                <Text style={styles.brandBadgeText}>TM</Text>
              </View>
              <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
                {dataset?.storeName || "Tiệm Máy"}
              </Text>
            </View>
            <View style={styles.statusLine}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: cashbookCheck?.reconciled ? colors.success : colors.warning },
                ]}
              />
              <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
                {cashbookCheck?.reconciled ? "Sổ quỹ khớp 100%" : "Đang kiểm tra sổ quỹ"}
                {" · "}
                {"Kho nội bộ"}
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.refreshStrip, !isWide && styles.refreshStripNarrow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "800" }}>BẢN MỚI NHẤT TỪ MÁY CHỦ</Text>
            <Text style={{ color: colors.muted, fontSize: 10, marginTop: 2 }} numberOfLines={1}>
              Bấm Cập nhật để kiểm tra và nhận bản mới từ máy chủ
            </Text>
            <Text style={{ color: colors.muted, fontSize: 10, marginTop: 2 }} numberOfLines={1}>
              Bản đang dùng: {getInstalledVersionInfo().display}
            </Text>
          </View>
          <RefreshLatestButton
            color={colors.primary}
            borderColor={colors.primary}
            backgroundColor={colors.primary + "12"}
            syncing={syncing}
            onNativeRefresh={refreshState}
          />
        </View>

        <PeriodBar />

        {loading || !dash || !cashbookCheck ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.muted }]}>Đang tính toán sổ cái...</Text>
          </View>
        ) : (
          <>
            {/* 4 thẻ KPI chính thoáng, dễ đọc ngay lập tức */}
            <View style={[styles.kpiGrid, isWide && styles.kpiGridWide]}>
              <View style={[styles.kpiCard, isWide && styles.kpiCardWide, { backgroundColor: "#1C2026", borderColor: "#2E3540" }]}>
                <Text style={styles.kpiLabelDark}>DOANH THU THỰC HIỆN</Text>
                <Text style={styles.kpiValLight}>{formatVnd(dash.realizedRevenue)}</Text>
                {/* V8 (09/12): số đếm và tiền cùng 1 tập (realized) — số đếm là
                    đơn/phiếu ghi nhận doanh thu trong kỳ, tiền là tiền thực
                    giữ của chính tập đó; không ghép tiền tập này với số đếm
                    tập khác trong 1 dòng. */}
                <Text style={styles.kpiSubDark}>
                  {dash.orderCount} đơn · {dash.repairCount} phiếu ghi nhận doanh thu · Đã thu thực giữ {formatVnd(dash.cashCollectedNet)}
                </Text>
              </View>

              <View style={[styles.kpiCard, isWide && styles.kpiCardWide, { backgroundColor: "#1C2026", borderColor: "#2E3540" }]}>
                <Text style={styles.kpiLabelDark}>LỜI RÒNG KỲ NÀY</Text>
                <Text style={[styles.kpiValLight, { color: dash.netProfit >= 0 ? "#4ADE80" : "#F87171" }]}>
                  {formatVnd(dash.netProfit)}
                </Text>
                <Text style={styles.kpiSubDark}>
                  Vốn {formatVnd(dash.costOfGoods)} · Chi tay {formatVnd(dash.expenses)} · Hôm nay{" "}
                  {formatVnd(dash.profitToday)} (lãi kỳ)
                </Text>
              </View>

              <View style={[styles.kpiCard, isWide && styles.kpiCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.kpiLabel, { color: colors.muted }]}>SỐ DƯ THỰC KÉT</Text>
                <Text style={[styles.kpiVal, { color: colors.foreground }]}>{formatVnd(dash.cashBalance)}</Text>
                <Text style={[styles.kpiSub, { color: colors.success }]}>Khớp bút toán kép 100%</Text>
              </View>

              <View style={[styles.kpiCard, isWide && styles.kpiCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.kpiLabel, { color: colors.muted }]}>CÔNG NỢ CHƯA THU</Text>
                <Text
                  style={[
                    styles.kpiVal,
                    { color: dash.debtTotal > 0 ? colors.warning : colors.foreground },
                  ]}
                >
                  {formatVnd(dash.debtTotal)}
                </Text>
                <Text style={[styles.kpiSub, { color: colors.muted }]}>Toàn thời gian</Text>
              </View>
            </View>

            {/* Chuỗi vận hành kỳ này (10/12, cong-thuc-van-hanh):
                Thu thực tế → Giá vốn → Lãi gộp → Chi phí → Lãi ròng.
                Ghi chú 10/12 (hien-lai-lan-thu-1012): lãi trên là lãi KỲ,
                không phải lãi cuối của từng đơn — lãi từng đơn xem ở Đơn hàng. */}
            <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Chuỗi vận hành kỳ này</Text>
              <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 8 }}>
                Lãi kỳ — không phải lãi cuối từng đơn (xem ở Đơn hàng).
              </Text>
              <View style={styles.chainRow}>
                {[
                  { label: "Thu thực tế", value: formatVnd(dash.revenue) },
                  { label: "Giá vốn", value: formatVnd(dash.costOfGoods) },
                  { label: "Lãi gộp", value: formatVnd(dash.grossProfit) },
                  { label: "Chi phí", value: formatVnd(dash.expenses) },
                  { label: "Lãi ròng", value: formatVnd(dash.netProfit) },
                ].map((step, idx, arr) => (
                  <React.Fragment key={step.label}>
                    <View style={styles.chainStep}>
                      <Text style={[styles.chainLabel, { color: colors.muted }]}>{step.label}</Text>
                      <Text style={[styles.chainValue, { color: colors.foreground }]}>{step.value}</Text>
                    </View>
                    {idx < arr.length - 1 ? (
                      <Text style={[styles.chainArrow, { color: colors.primary }]}>→</Text>
                    ) : null}
                  </React.Fragment>
                ))}
              </View>
            </View>

            {/* Thanh phím tắt 5 chức năng phụ trợ (08/12: thêm Tài khoản) */}
            <View style={[styles.shortcutGrid, isWide && styles.shortcutGridWide]}>
              {shortcuts.map((s) => (
                <Pressable
                  key={s.route}
                  onPress={() => router.push(s.route)}
                  style={({ pressed }) => [
                    styles.shortcutCard,
                    isWide && styles.shortcutCardWide,
                    {
                      backgroundColor: s.accent ? colors.primary + "12" : colors.surface,
                      borderColor: s.accent ? colors.primary : colors.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <IconSymbol name={s.icon} size={20} color={s.accent ? colors.primary : colors.foreground} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.shortcutTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {s.label}
                    </Text>
                    <Text style={[styles.shortcutSub, { color: colors.muted }]} numberOfLines={1}>
                      {s.sub}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>

            {/* Kho & Biểu đồ */}
            <View style={[styles.dualWrap, isWide && styles.dualWrapWide]}>
              <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, flex: 1 }]}>
                <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Tồn kho hiện tại</Text>
                <View style={styles.kvRow}>
                  <Text style={[styles.kvLabel, { color: colors.muted }]}>Vốn nằm trong kho</Text>
                  <Text style={[styles.kvValue, { color: colors.foreground }]}>{formatVnd(dash.stockValue)}</Text>
                </View>
                <View style={styles.kvRow}>
                  <Text style={[styles.kvLabel, { color: colors.muted }]}>Giá trị bán dự kiến</Text>
                  <Text style={[styles.kvValue, { color: colors.primary }]}>{formatVnd(dash.potentialValue)}</Text>
                </View>
                <View style={styles.kvRow}>
                  <Text style={[styles.kvLabel, { color: colors.muted }]}>Mã quản tồn / Hết tồn</Text>
                  <Text style={[styles.kvValue, { color: colors.foreground }]}>
                    {dash.itemCount} mã ·{" "}
                    <Text style={{ color: dash.outOfStockCount > 0 ? colors.warning : colors.success }}>
                      {dash.outOfStockCount} hết
                    </Text>
                  </Text>
                </View>
                {/* 10/12 (cong-thuc-van-hanh): sắp hết hàng (ngưỡng ≤{LOW_STOCK_THRESHOLD})
                    + tiền hoàn kỳ này — trước đây Dashboard không hiện 2 số này. */}
                <View style={styles.kvRow}>
                  <Text style={[styles.kvLabel, { color: colors.muted }]}>Sắp hết hàng (≤{LOW_STOCK_THRESHOLD})</Text>
                  <Text style={[styles.kvValue, { color: colors.foreground }]}>
                    {flow?.totals.lowStockCount ?? 0} mã
                  </Text>
                </View>
                <View style={styles.kvRow}>
                  <Text style={[styles.kvLabel, { color: colors.muted }]}>Tiền hoàn kỳ này</Text>
                  <Text style={[styles.kvValue, { color: colors.foreground }]}>
                    {formatVnd(flow?.totals.refundedTotal ?? 0)}
                  </Text>
                </View>
              </View>

              <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border, flex: 1.4 }]}>
                <View style={styles.sectionHeader}>
                  {/* L6 (09/12): chart cộng Σ tiền thu thật (cash-based) nên tiêu đề
                      phải nói "Tiền thu", không nói "Doanh thu" (doanh thu thực hiện
                      ghi theo tháng thu đầu tiên, khác tập số của chart). */}
                  <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                    Tiền thu theo {period.month === "all" ? `tháng · năm ${period.year}` : `ngày · tháng ${period.month}/${period.year}`}
                  </Text>
                  <IconSymbol name="chart.bar.fill" size={17} color={colors.primary} />
                </View>
                {fitChart ? (
                  <View style={styles.chartRow}>{renderChartBars()}</View>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.chartRow}>{renderChartBars()}</View>
                  </ScrollView>
                )}
              </View>
            </View>

            {/* Giao dịch gần đây */}
            <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Giao dịch gần đây</Text>
              {dash.recentTransactions.length === 0 ? (
                <Text style={[styles.emptyText, { color: colors.muted }]}>Chưa có giao dịch nào trong kỳ.</Text>
              ) : (
                dash.recentTransactions.slice(0, 6).map((tx) => (
                  <View key={tx.id} style={[styles.txRow, { borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.txTitle, { color: colors.foreground }]} numberOfLines={1}>
                        {tx.title}
                      </Text>
                      <Text style={[styles.txSub, { color: colors.muted }]}>
                        {tx.person} · {formatDisplayDate(tx.dateYmd)} · {tx.statusLabel}
                      </Text>
                    </View>
                    <Text style={[styles.txAmt, { color: tx.amount > 0 ? colors.success : colors.muted }]}>
                      {formatVnd(tx.amount)}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenContainer>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 14 },
  containerWide: { maxWidth: 1180, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandBadge: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  brandBadgeText: { color: "#FFFFFF", fontWeight: "800", fontSize: 12 },
  title: { fontSize: 19, fontWeight: "800", flex: 1 },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  subtitle: { fontSize: 12 },
  iconBtn: { width: 38, height: 38, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  centerBox: { paddingVertical: 60, alignItems: "center", gap: 10 },
  loadingText: { fontSize: 14 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpiGridWide: { flexWrap: "nowrap" },
  kpiCard: { flexGrow: 1, flexBasis: "45%", flexShrink: 1, minWidth: 0, borderRadius: 14, borderWidth: 1, padding: 13, gap: 4 },
  // Màn rộng: 4 thẻ chia đều 1 hàng (flexBasis 0 + co lại được). Trước đây
  // flexBasis 45% × 4 + nowrap + flexShrink 0 (mặc định RN) làm mỗi thẻ
  // rộng 506px, thẻ CÔNG NỢ rơi ngoài màn hình 1440 mà không cuộn tới được.
  kpiCardWide: { flexBasis: 0, flexShrink: 1 },
  kpiLabelDark: { color: "#9CA3AF", fontSize: 10, fontWeight: "700", letterSpacing: 0.6 },
  kpiValLight: { color: "#FFFFFF", fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
  kpiSubDark: { color: "#CBD5E1", fontSize: 11 },
  kpiLabel: { fontSize: 10, fontWeight: "700", letterSpacing: 0.6 },
  kpiVal: { fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
  kpiSub: { fontSize: 11, fontWeight: "600" },
  refreshStrip: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, padding: 9, minWidth: 0 },
  // Man hep: xep doc (chu o tren, nut o duoi) de khong cat chu "Ban dang
  // dung: ..." — nut 213px ep khoi chu con ~119px o man 390.
  refreshStripNarrow: { flexDirection: "column", alignItems: "stretch" },
  shortcutGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  shortcutGridWide: { flexWrap: "nowrap" },
  shortcutCard: {
    flexGrow: 1,
    flexBasis: "46%",
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 10,
  },
  // Man rong: 5 the chia deu 1 hang (giong kpiCardWide; 08/12 them the
  // Tai khoan). Truoc day thieu ban wide nen flexBasis 46% x 4 + nowrap
  // tran 974px: the Sao luu chi lo ~70px, the Server Render rot han ngoai
  // man hinh.
  shortcutCardWide: { flexBasis: 0, flexShrink: 1 },
  shortcutTitle: { fontSize: 13, fontWeight: "700" },
  shortcutSub: { fontSize: 11, marginTop: 1 },
  dualWrap: { gap: 12 },
  dualWrapWide: { flexDirection: "row" },
  panel: { borderRadius: 14, borderWidth: 1, padding: 15, gap: 10 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  kvRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 3 },
  kvLabel: { fontSize: 13 },
  kvValue: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  // Chuỗi vận hành (10/12): 5 bước + mũi tên, tự xuống dòng ở màn hẹp.
  chainRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  chainStep: { gap: 1, minWidth: 0 },
  chainLabel: { fontSize: 11, fontWeight: "600" },
  chainValue: { fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  chainArrow: { fontSize: 14, fontWeight: "800" },
  chartRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingTop: 8, paddingBottom: 4 },
  barCol: { alignItems: "center", width: 22, gap: 4 },
  // Man rong + du cho: cot co dan deu de hien tron ca thang (khong cuon,
  // khong cat nhan ngay). Chi ap khi fitChart (moi cot >= 11.5px).
  barColWide: { flex: 1, minWidth: 0 },
  barTrack: { height: 86, justifyContent: "flex-end" },
  barFill: { width: 14, borderRadius: 4 },
  barFillWide: { width: 10 },
  barLabel: { fontSize: 10, fontWeight: "600" },
  emptyText: { fontSize: 13, paddingVertical: 8 },
  txRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  txTitle: { fontSize: 13, fontWeight: "700" },
  txSub: { fontSize: 11, marginTop: 2 },
  txAmt: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
