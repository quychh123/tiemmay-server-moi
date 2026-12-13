import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { CounterModeToggle } from "@/components/counter-mode-toggle";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useShowCost } from "@/lib/counter-mode";
import type {
  CashbookSummary,
  DashboardSummary,
  LowStockItem,
  OperatingFlowSummary,
} from "@/shared/money-engine";
import {
  formatDisplayDate,
  formatVnd,
  LOW_STOCK_THRESHOLD,
  percentFromAmount,
} from "@/shared/money-engine";

// Dashboard Android theo mẫu 2 Retail Flow
// (HQ-Apple-Android-5.0-Mau-2-Retail-Flow.html, anh chốt 12/12:
// "Áp vào hết, kể cả tông màu app demo").
// Chỉ đổi giao diện + nối dữ liệu thật; không đổi công thức tiền, logic
// store, quyền, route. Dashboard Windows (web, VC42 Finance 5.0) giữ
// nguyên — component này chỉ render ở nhánh native (Platform.OS !== "web").
//
// Tông màu (13/12, Sáng Coban): palette cục bộ C lấy Y NGUYÊN từ token
// theme (SchemeColors.light) để 2 nguồn không lệch nhau — không hardcode
// mã màu ở đây nữa. Trước đây C hardcode tông tối mẫu 2.
import { SchemeColors } from "@/constants/theme";

const P = SchemeColors.light;
const C = {
  bg: P.background,
  panel: P.surface,
  panel2: P.surface2,
  line: P.border,
  text: P.foreground,
  muted: P.muted,
  accent: P.primary,
  accent2: P.info,
  good: P.success,
  warn: P.warning,
  // Hero: thẻ nhấn bằng nền nhạt coban + viền thường (không dùng màu
  // gradient tối như bản tối nữa).
  heroBg: P.primarySoft,
  heroBorder: P.border,
};

function greetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return "Chào buổi sáng!";
  if (hour >= 12 && hour < 18) return "Chào buổi chiều!";
  return "Chào buổi tối!";
}

export interface DashboardAndroidProps {
  dash: DashboardSummary | null;
  cashbook: CashbookSummary | null;
  totals: OperatingFlowSummary["totals"] | null;
  /** Món quản tồn sắp hết (đợt v2.0, thẻ "Món sắp hết") — tính ở index.tsx từ dataset.products. */
  lowStockItems: LowStockItem[];
  storeName: string;
  loading: boolean;
  syncing: boolean;
  hasData: boolean;
  error: string | null;
  refreshState: () => Promise<void>;
}

export function DashboardAndroid({
  dash,
  cashbook,
  totals,
  lowStockItems,
  storeName,
  loading,
  syncing,
  hasData,
  error,
  refreshState,
}: DashboardAndroidProps) {
  const router = useRouter();
  const { isAdmin } = useIsAdmin();
  // Đợt v2.0 (chế độ quầy): ô Giá vốn/Lãi ròng hero gate bằng showCost.
  const showCost = useShowCost();
  const greeting = useMemo(() => greetingForHour(new Date().getHours()), []);

  // Trạng thái máy chủ thật từ store (syncing/error/dataset) — không bịa.
  const serverStatus = syncing
    ? "Đang đồng bộ..."
    : error
      ? "Lỗi kết nối — bấm Kiểm tra để thử lại"
      : hasData
        ? "Đã đồng bộ · Máy chủ Render"
        : "Đang kết nối...";

  const ready = !loading && dash && cashbook;

  const shortcuts: Array<{
    label: string;
    sub: string;
    icon: IconSymbolName;
    iconColor: string;
    route: "/inventory" | "/customers" | "/(tabs)/sales" | "/(tabs)/repairs";
  }> = [
    { label: "Kho hàng", sub: "Tồn kho", icon: "shippingbox.fill", iconColor: C.accent2, route: "/inventory" },
    { label: "Khách hàng", sub: "Hồ sơ", icon: "person.2.fill", iconColor: C.accent2, route: "/customers" },
    { label: "Bán nhanh", sub: "Tạo đơn", icon: "cart.fill", iconColor: C.good, route: "/(tabs)/sales" },
    { label: "Sửa chữa", sub: "Tiếp nhận", icon: "wrench.and.screwdriver.fill", iconColor: C.warn, route: "/(tabs)/repairs" },
  ];

  return (
    <ScreenContainer>
      <ToastBanner />
      <ScrollView
        style={{ backgroundColor: C.bg }}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={refreshState} tintColor={C.accent2} />}
      >
        {/* Header: logo HQ + tên cửa hàng thật + pill ADMIN */}
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <View style={styles.logoBadge}>
              <Text style={styles.logoText}>HQ</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.brandName} numberOfLines={1}>{storeName}</Text>
              <Text style={styles.brandSub}>RETAIL WORKSPACE 5.0</Text>
            </View>
          </View>
          <CounterModeToggle />
          <Pressable
            onPress={() => router.push("/accounts")}
            style={({ pressed }) => [styles.adminPill, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={styles.adminPillText}>{isAdmin ? "ADMIN" : "Bán hàng"} ⌄</Text>
          </Pressable>
        </View>

        <Text style={styles.kicker}>DASHBOARD / TỔNG QUAN</Text>
        <Text style={styles.h1}>{greeting}</Text>
        <Text style={styles.subtitle}>Tình hình hoạt động cửa hàng trong kỳ.</Text>

        {/* Thẻ Đồng bộ máy chủ */}
        <View style={styles.serverCard}>
          <View style={styles.syncIcon}>
            <IconSymbol name="arrow.counterclockwise" size={17} color={C.accent2} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.serverTitle}>ĐỒNG BỘ MÁY CHỦ</Text>
            <Text style={styles.serverSub} numberOfLines={2}>{serverStatus}</Text>
          </View>
          <Pressable
            onPress={refreshState}
            disabled={syncing}
            style={({ pressed }) => [styles.checkBtn, { opacity: syncing ? 0.6 : pressed ? 0.7 : 1 }]}
          >
            <Text style={styles.checkBtnText}>Kiểm tra</Text>
          </Pressable>
        </View>

        {/* Lọc dùng lại PeriodBar; màu chip lấy theo token theme
            (active primary, không active surface/muted/border) để không
            phụ thuộc theme sáng/tối của máy. */}
        <PeriodBar
          activeColor={C.accent}
          inactiveBg={C.panel}
          inactiveText={C.muted}
          inactiveBorder={C.line}
        />

        {!ready ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={C.accent2} />
            <Text style={styles.loadingText}>Đang tính toán sổ cái...</Text>
          </View>
        ) : (
          <>
            {/* Hero: Doanh thu thực hiện + flow Đã thu/Giá vốn/Lãi ròng.
                "Đã thu" = dash.revenue (tiền thu thật trong kỳ, cùng tập
                với Giá vốn/Lãi ròng để flow cộng trừ khớp — như chuỗi vận
                hành cũ và flow 5 bước của Dashboard web VC42). */}
            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>DOANH THU THỰC HIỆN</Text>
              <Text style={styles.heroValue}>{formatVnd(dash.realizedRevenue)}</Text>
              <Text style={styles.heroSub}>
                {dash.orderCount} đơn · {dash.repairCount} phiếu ghi nhận doanh thu
              </Text>
              <View style={styles.flowRow}>
                <View style={styles.flowCell}>
                  <Text style={styles.flowLabel}>Đã thu</Text>
                  <Text style={styles.flowValue}>{formatVnd(dash.revenue)}</Text>
                </View>
                {showCost ? (
                  <View style={styles.flowCell}>
                    <Text style={styles.flowLabel}>Giá vốn</Text>
                    <Text style={styles.flowValue}>{formatVnd(dash.costOfGoods)}</Text>
                  </View>
                ) : null}
                {showCost ? (
                  <View style={styles.flowCell}>
                    <Text style={styles.flowLabel}>Lãi ròng</Text>
                    <Text style={[styles.flowValue, { color: C.good }]}>{formatVnd(dash.netProfit)}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* Số dư + Công nợ */}
            <View style={styles.grid2}>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>SỐ DƯ THỰC KẾT</Text>
                <Text style={styles.metricValue}>{formatVnd(dash.cashBalance)}</Text>
                <Text style={styles.metricSub}>Đầu kỳ {formatVnd(cashbook.openingBalance)}</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>CÔNG NỢ CHƯA THU</Text>
                <Text style={[styles.metricValue, { color: dash.debtTotal > 0 ? C.warn : C.text }]}>
                  {formatVnd(dash.debtTotal)}
                </Text>
                <Text style={styles.metricSub}>Toàn thời gian</Text>
              </View>
            </View>

            {/* Đi đến nghiệp vụ */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Đi đến nghiệp vụ</Text>
              <Text style={styles.sectionTag}>CHẠM ĐỂ MỞ</Text>
            </View>
            <View style={styles.shortcutRow}>
              {shortcuts.map((s) => (
                <Pressable
                  key={s.route}
                  onPress={() => router.push(s.route)}
                  style={({ pressed }) => [styles.shortcutCard, { opacity: pressed ? 0.78 : 1 }]}
                >
                  <IconSymbol name={s.icon} size={19} color={s.iconColor} />
                  <Text style={styles.shortcutLabel} numberOfLines={1}>{s.label}</Text>
                  <Text style={styles.shortcutSub} numberOfLines={1}>{s.sub}</Text>
                </Pressable>
              ))}
            </View>

            {/* Hoạt động tài chính (Sổ quỹ, chế độ thu thật — cùng nguồn
                cashbook đã tính sẵn, không đổi chế độ). */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Hoạt động tài chính</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {cashbook.reconciled ? (
                  <Text testID="recon-badge" style={{ color: C.good, fontSize: 10, fontWeight: "800" }}>
                    ✓ Khớp sổ cái
                  </Text>
                ) : null}
                <Text style={styles.sectionTag}>SỔ QUỸ</Text>
              </View>
            </View>
            <View style={styles.panel}>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Đầu kỳ</Text>
                  <Text style={styles.finSub}>Số dư đầu kỳ</Text>
                </View>
                <Text style={styles.finValue}>{formatVnd(cashbook.openingBalance)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Tổng thu</Text>
                  <Text style={styles.finSub}>Tiền đã ghi nhận</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>+{formatVnd(cashbook.thu)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Thu tiền mặt</Text>
                  <Text style={styles.finSub}>Tiền mặt trong kỳ</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>+{formatVnd(cashbook.thuCash)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Thu chuyển khoản</Text>
                  <Text style={styles.finSub}>Chuyển khoản trong kỳ</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>+{formatVnd(cashbook.thuTransfer)}</Text>
              </View>
              <View style={styles.finRow}>
                <View>
                  <Text style={styles.finLabel}>Chi tiền / chuyển khoản</Text>
                  <Text style={styles.finSub}>Trong kỳ</Text>
                </View>
                <Text style={styles.finValue}>{formatVnd(cashbook.chiCash)}</Text>
              </View>
              <View style={[styles.finRow, styles.finRowLast]}>
                <View>
                  <Text style={styles.finLabel}>Cuối kỳ thực kết</Text>
                  <Text style={styles.finSub}>Đối soát số dư</Text>
                </View>
                <Text style={[styles.finValue, { color: C.good }]}>{formatVnd(cashbook.endBalance)}</Text>
              </View>
              <View style={[styles.finRow, styles.finRowLast, { borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }]}>
                <View>
                  <Text style={styles.finLabel}>Đầu kỳ + Thu − Chi = Cuối kỳ</Text>
                  <Text style={styles.finSub}>Công thức đối soát</Text>
                </View>
                {showCost ? (
                  <Text style={[styles.finValue, { color: C.good }]}>Lãi ròng {formatVnd(cashbook.profitNet)}</Text>
                ) : null}
              </View>
            </View>

            {/* Doanh thu theo mảng kinh doanh (đợt v2.0, demo): tỉ lệ %
                doanh thu thực hiện theo nhóm Sửa chữa/Phụ kiện/Bán máy. */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Doanh thu theo mảng kinh doanh</Text>
              <Text style={styles.sectionTag}>DOANH THU THỰC HIỆN</Text>
            </View>
            <View style={styles.panel}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={styles.finLabel}>Doanh thu thực hiện</Text>
                <Text style={styles.finValue}>{formatVnd(dash.revenueBreakdown.total)}</Text>
              </View>
              <View style={styles.segBar}>
                {dash.revenueBreakdown.total > 0 ? (
                  <>
                    <View style={{ flex: dash.revenueBreakdown.repair, backgroundColor: C.accent }} />
                    <View style={{ flex: dash.revenueBreakdown.accessory, backgroundColor: C.good }} />
                    <View style={{ flex: dash.revenueBreakdown.device, backgroundColor: C.warn }} />
                  </>
                ) : (
                  <View style={{ flex: 1, backgroundColor: C.line }} />
                )}
              </View>
              {[
                { label: "Sửa chữa", color: C.accent, value: dash.revenueBreakdown.repair },
                { label: "Phụ kiện", color: C.good, value: dash.revenueBreakdown.accessory },
                { label: "Bán máy", color: C.warn, value: dash.revenueBreakdown.device },
              ].map((g, idx) => (
                <View key={g.label} style={[styles.finRow, styles.segRow, idx === 2 && styles.finRowLast]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View style={[styles.segDot, { backgroundColor: g.color }]} />
                    <Text style={styles.finLabel}>{g.label}</Text>
                  </View>
                  <Text style={styles.finValue}>
                    {percentFromAmount(g.value, dash.revenueBreakdown.total)}% · {formatVnd(g.value)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Tình trạng hàng hóa */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Tình trạng hàng hóa</Text>
              <Text style={styles.sectionTag}>THỐNG KÊ KHO</Text>
            </View>
            <View style={styles.grid2}>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>MÃ HÀNG QUẢN TỒN</Text>
                <Text style={styles.metricValue}>{dash.itemCount} mã</Text>
                <Text style={styles.metricSub}>Trong danh mục đang quản lý</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>MÃ HẾT TỒN</Text>
                <Text style={[styles.metricValue, { color: dash.outOfStockCount > 0 ? C.warn : C.text }]}>
                  {dash.outOfStockCount} mã
                </Text>
                <Text style={styles.metricSub}>Cần kiểm tra nhập hàng</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>SẮP HẾT HÀNG (≤{LOW_STOCK_THRESHOLD})</Text>
                <Text style={[styles.metricValue, { color: (totals?.lowStockCount ?? 0) > 0 ? C.warn : C.text }]}>
                  {totals?.lowStockCount ?? 0} mã
                </Text>
                <Text style={styles.metricSub}>Cần theo dõi</Text>
              </View>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>TIỀN HOÀN KỲ NÀY</Text>
                <Text style={styles.metricValue}>{formatVnd(totals?.refundedTotal ?? 0)}</Text>
                <Text style={styles.metricSub}>
                  {(totals?.refundedTotal ?? 0) > 0 ? "Phát sinh hoàn tiền" : "Không phát sinh"}
                </Text>
              </View>
            </View>

            {/* Món sắp hết (đợt v2.0, demo): tên + số lượng còn, bấm → Kho hàng. */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Món sắp hết</Text>
              <Pressable onPress={() => router.push("/inventory")}>
                <Text style={styles.sectionTag}>KHO HÀNG →</Text>
              </Pressable>
            </View>
            <View style={styles.panel}>
              {lowStockItems.length === 0 ? (
                <Text style={styles.emptyText}>Không có món sắp hết.</Text>
              ) : (
                lowStockItems.map((p, idx, arr) => (
                  <Pressable
                    key={p.id}
                    onPress={() => router.push("/inventory")}
                    style={[styles.txRow, idx === arr.length - 1 && styles.txRowLast]}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.txTitle} numberOfLines={1}>{p.name}</Text>
                      <Text style={styles.txSub}>Mã quản tồn · sắp hết hàng</Text>
                    </View>
                    <Text style={[styles.txAmt, { color: C.warn }]}>Còn {p.qty}</Text>
                  </Pressable>
                ))
              )}
            </View>

            {/* Hoạt động gần đây */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Hoạt động gần đây</Text>
              <Pressable onPress={() => router.push("/(tabs)/transactions")}>
                <Text style={styles.sectionTag}>MỞ SỔ QUỸ ›</Text>
              </Pressable>
            </View>
            <View style={styles.panel}>
              {dash.recentTransactions.length === 0 ? (
                <Text style={styles.emptyText}>Chưa có giao dịch nào trong kỳ.</Text>
              ) : (
                dash.recentTransactions.slice(0, 4).map((tx, idx, arr) => (
                  <View key={tx.id} style={[styles.txRow, idx === arr.length - 1 && styles.txRowLast]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.txTitle} numberOfLines={1}>{tx.title}</Text>
                      <Text style={styles.txSub}>
                        {tx.person} · {formatDisplayDate(tx.dateYmd)} · {tx.statusLabel}
                      </Text>
                    </View>
                    <Text style={[styles.txAmt, { color: tx.amount > 0 ? C.good : C.muted }]}>
                      {tx.amount > 0 ? "+" : ""}{formatVnd(tx.amount)}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 14, maxWidth: 520, width: "100%", alignSelf: "center" },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  logoBadge: { width: 39, height: 39, borderRadius: 12, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  logoText: { color: "#FFFFFF", fontWeight: "900", fontSize: 14, letterSpacing: -1 },
  brandName: { color: C.text, fontSize: 14, fontWeight: "800", letterSpacing: 0.4 },
  brandSub: { color: C.muted, fontSize: 9, letterSpacing: 1, marginTop: 2 },
  adminPill: { borderWidth: 1, borderColor: C.line, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 8 },
  adminPillText: { color: C.muted, fontSize: 10, fontWeight: "600" },
  kicker: { color: C.accent2, fontSize: 9, fontWeight: "800", letterSpacing: 1.5 },
  h1: { color: C.text, fontSize: 25, fontWeight: "800", letterSpacing: -0.7 },
  subtitle: { color: C.muted, fontSize: 11 },
  serverCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  syncIcon: { width: 31, height: 31, borderRadius: 10, backgroundColor: C.panel2, alignItems: "center", justifyContent: "center" },
  serverTitle: { color: C.text, fontSize: 10, fontWeight: "800" },
  serverSub: { color: C.muted, fontSize: 9, marginTop: 2 },
  checkBtn: { backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7 },
  checkBtnText: { color: C.accent2, fontSize: 9, fontWeight: "700" },
  centerBox: { paddingVertical: 60, alignItems: "center", gap: 10 },
  loadingText: { color: C.muted, fontSize: 14 },
  heroCard: { backgroundColor: C.heroBg, borderWidth: 1, borderColor: C.heroBorder, borderRadius: 15, padding: 14, gap: 4 },
  heroLabel: { color: C.muted, fontSize: 9, fontWeight: "800", letterSpacing: 0.7 },
  heroValue: { color: C.accent2, fontSize: 30, fontWeight: "800", letterSpacing: -0.7, fontVariant: ["tabular-nums"] },
  heroSub: { color: C.muted, fontSize: 9 },
  flowRow: { flexDirection: "row", gap: 7, marginTop: 8 },
  flowCell: { flex: 1, backgroundColor: C.panel2, borderRadius: 10, padding: 10, gap: 5 },
  flowLabel: { color: C.muted, fontSize: 8 },
  flowValue: { color: C.text, fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  grid2: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  metricCard: { flexGrow: 1, flexBasis: "45%", flexShrink: 1, minWidth: 0, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 14, gap: 4, minHeight: 110 },
  metricLabel: { color: C.muted, fontSize: 9, fontWeight: "800", letterSpacing: 0.7 },
  metricValue: { color: C.text, fontSize: 22, fontWeight: "800", letterSpacing: -0.7, fontVariant: ["tabular-nums"] },
  metricSub: { color: C.muted, fontSize: 9 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 },
  sectionTitle: { color: C.text, fontSize: 12, fontWeight: "700" },
  sectionTag: { color: C.muted, fontSize: 9, fontWeight: "600" },
  shortcutRow: { flexDirection: "row", gap: 7 },
  shortcutCard: {
    flex: 1,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 4,
    alignItems: "center",
    gap: 6,
  },
  shortcutLabel: { color: C.text, fontSize: 9, fontWeight: "700", textAlign: "center" },
  shortcutSub: { color: C.muted, fontSize: 8, textAlign: "center" },
  panel: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 14 },
  finRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
  },
  finRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  finLabel: { color: C.text, fontSize: 10, fontWeight: "700" },
  finSub: { color: C.muted, fontSize: 8, marginTop: 3 },
  finValue: { color: C.text, fontSize: 10, fontWeight: "800", fontVariant: ["tabular-nums"] },
  // Thẻ tỉ lệ nhóm (đợt v2.0): thanh 3 đoạn + chấm màu mỗi nhóm.
  segBar: { flexDirection: "row", height: 10, borderRadius: 999, overflow: "hidden", marginTop: 10, backgroundColor: C.line },
  segRow: { paddingTop: 8, paddingBottom: 8 },
  segDot: { width: 8, height: 8, borderRadius: 999 },
  emptyText: { color: C.muted, fontSize: 13, paddingVertical: 8 },
  txRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
  },
  txRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  txTitle: { color: C.text, fontSize: 10, fontWeight: "700" },
  txSub: { color: C.muted, fontSize: 8, marginTop: 3 },
  txAmt: { fontSize: 10, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
