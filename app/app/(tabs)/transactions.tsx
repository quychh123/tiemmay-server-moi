import React, { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import {
  computeCashbookSummary,
  formatDisplayDate,
  formatVnd,
  summarizeTransactionsHub,
  type OrderStatus,
} from "@/shared/money-engine";

const STATUS_LABEL: Record<OrderStatus, string> = {
  paid: "Đã thu đủ",
  partial: "Còn nợ",
  cancelled: "Đã hủy",
  refunded: "Đã hoàn đủ",
};

// Màn Giao dịch: Windows màn rộng áp nguyên demo tổng hợp mới 14/12
// (2 thẻ số đếm thật + KPI đơn/Sổ quỹ + bảng đơn). Số lấy từ
// summarizeTransactionsHub/computeCashbookSummary — cùng lõi Đơn hàng/Sổ
// quỹ, không công thức demo. Android/màn hẹp giữ hub hiện tại. Component
// đọc store tách riêng + ErrorBoundary để lỗi dữ liệu không trắng cả màn
// (bài học 12/12 màn Giao dịch trắng trên Android thật).
function TransactionsRefreshButton() {
  const colors = useColors();
  const { syncing, refreshState } = useStore();
  return (
    <RefreshLatestButton
      color={colors.foreground}
      borderColor={colors.border}
      backgroundColor={colors.surface}
      syncing={syncing}
      onNativeRefresh={refreshState}
    />
  );
}

function TransactionsCashButton() {
  const colors = useColors();
  const router = useRouter();
  const { setManualCashAddRequested } = useStore();
  return (
    <Pressable
      testID="transactions-create-cash"
      onPress={() => {
        setManualCashAddRequested(true);
        router.push("/(tabs)/cashbook");
      }}
      style={[styles.actionBtn, { backgroundColor: colors.selectedBg, borderWidth: 1, borderColor: colors.selectedBorder }]}
    >
      <Text style={[styles.actionBtnText, { color: colors.primary }]}>+ Thu / Chi sổ quỹ</Text>
    </Pressable>
  );
}

function TransactionsHubSummary({ showCashbook }: { showCashbook: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const { dataset, period, cashbookMode } = useStore();
  const [search, setSearch] = useState("");

  const hub = useMemo(
    () =>
      dataset
        ? summarizeTransactionsHub(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode)
        : null,
    [cashbookMode, dataset, period],
  );
  const cashSummary = useMemo(
    () =>
      dataset && showCashbook
        ? computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode)
        : null,
    [cashbookMode, dataset, period, showCashbook],
  );
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!hub || !q) return hub?.rows ?? [];
    return hub.rows.filter((r) =>
      `${r.ref} ${r.customerName} ${r.customerPhone} ${r.content}`.toLowerCase().includes(q),
    );
  }, [hub, search]);
  const kpi = useMemo(
    () => ({
      total: rows.reduce((s, r) => s + r.total, 0),
      paid: rows.reduce((s, r) => s + r.paid, 0),
      debt: rows.reduce((s, r) => s + r.debt, 0),
    }),
    [rows],
  );

  const kpiCard = (label: string, value: string, color: string, testID: string) => (
    <View key={label} style={[styles.kpiCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.kpiLabel, { color: colors.muted }]}>{label}</Text>
      <Text testID={testID} style={[styles.kpiVal, { color }]}>
        {value}
      </Text>
    </View>
  );

  return (
    <>
      <View style={styles.hubGrid}>
        <Pressable
          testID="transactions-open-orders"
          onPress={() => router.push("/(tabs)/orders")}
          style={[styles.hubCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={styles.hubTop}>
            <Text style={[styles.hubTitle, { color: colors.foreground }]}>Mở Đơn hàng</Text>
            <Text style={[styles.openBadge, { color: colors.primary, backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}>
              Đang mở
            </Text>
          </View>
          <Text testID="transactions-order-count" style={[styles.hubCount, { color: colors.primary }]}>
            {hub?.orderCount ?? 0} đơn
          </Text>
          <Text style={[styles.hubText, { color: colors.muted }]}>Phụ kiện, dịch vụ, điện thoại và phiếu tiếp nhận</Text>
        </Pressable>
        {showCashbook ? (
          <Pressable
            testID="transactions-open-cashbook"
            onPress={() => router.push("/(tabs)/cashbook")}
            style={[styles.hubCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.hubTitle, { color: colors.foreground }]}>Mở Sổ quỹ</Text>
            <Text testID="transactions-cash-count" style={[styles.hubCount, { color: colors.success }]}>
              {hub?.cashCount ?? 0} dòng
            </Text>
            <Text style={[styles.hubText, { color: colors.muted }]}>Thu, chi, hoàn tiền và hai chế độ ngày lọc</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.kpiRow}>
        {kpiCard("Tổng giá trị đơn", formatVnd(kpi.total), colors.foreground, "transactions-kpi-total")}
        {kpiCard("Đã thu", formatVnd(kpi.paid), colors.success, "transactions-kpi-paid")}
        {kpiCard("Còn nợ", formatVnd(kpi.debt), colors.error, "transactions-kpi-debt")}
      </View>

      {showCashbook && cashSummary ? (
        <View style={styles.kpiRow}>
          {kpiCard("Tổng thu sổ quỹ", formatVnd(cashSummary.thu), colors.success, "transactions-cash-thu")}
          {kpiCard("Chi tiền / CK", formatVnd(cashSummary.chiCash), colors.error, "transactions-cash-chi")}
          {kpiCard("Chi tiền lẻ", formatVnd(cashSummary.chiTienLe), colors.error, "transactions-chi-tien-le")}
          {kpiCard("Cuối kỳ (thực két)", formatVnd(cashSummary.endBalance), colors.foreground, "transactions-cash-end")}
        </View>
      ) : null}

      <View style={[styles.searchCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TextInput
          testID="transactions-search"
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm theo mã đơn, khách hàng, nội dung..."
          placeholderTextColor={colors.muted}
          style={[styles.searchInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: "100%" }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={[styles.tableCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.tableHead, { backgroundColor: colors.surface2 }]}>
            <Text style={[styles.th, styles.colRef, { color: colors.muted }]}>ĐƠN HÀNG</Text>
            <Text style={[styles.th, styles.colCustomer, { color: colors.muted }]}>KHÁCH HÀNG</Text>
            <Text style={[styles.th, styles.colContent, { color: colors.muted }]}>NỘI DUNG</Text>
            <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>TỔNG ĐƠN</Text>
            <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>ĐÃ THU</Text>
            <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>CÒN NỢ</Text>
            <Text style={[styles.th, styles.colAction, { color: colors.muted }]}>THAO TÁC</Text>
          </View>
          {rows.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>Chưa có đơn nào trong kỳ này.</Text>
          ) : (
            rows.map((r) => (
              <View key={r.key} style={[styles.tableRow, { borderTopColor: colors.border }]}>
                <View style={styles.colRef}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.ref}</Text>
                  <Text style={[styles.cellSub, { color: colors.muted }]}>{formatDisplayDate(r.originYmd)}</Text>
                </View>
                <View style={styles.colCustomer}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.customerName || "Khách lẻ"}</Text>
                  {r.customerPhone ? <Text style={[styles.cellSub, { color: colors.muted }]}>{r.customerPhone}</Text> : null}
                </View>
                <Text numberOfLines={2} style={[styles.cell, styles.colContent, { color: colors.foreground }]}>
                  {r.content}
                </Text>
                <Text style={[styles.cellMoney, styles.colMoney, { color: colors.foreground }]}>{formatVnd(r.total)}</Text>
                <Text style={[styles.cellMoney, styles.colMoney, { color: colors.success }]}>{formatVnd(r.paid)}</Text>
                <Text style={[styles.cellMoney, styles.colMoney, { color: r.debt > 0 ? colors.error : colors.muted }]}>
                  {formatVnd(r.debt)}
                </Text>
                <View style={styles.colAction}>
                  {r.debt > 0 ? (
                    <Pressable
                      testID={`transactions-collect-${r.ref}`}
                      onPress={() => router.push("/(tabs)/orders")}
                      style={[styles.smallBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
                    >
                      <Text style={[styles.smallBtnText, { color: colors.primary }]}>Thu</Text>
                    </Pressable>
                  ) : (
                    <Text style={[styles.doneText, { color: colors.success }]}>Hoàn tất</Text>
                  )}
                  <Text style={[styles.cellSub, { color: colors.muted }]}>{STATUS_LABEL[r.status]}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </>
  );
}

export default function TransactionsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const showCashbook = roleLoaded && isAdmin;
  const isWindows = Platform.OS === "web" && width >= 700;

  return (
    <ScreenContainer>
      <ErrorBoundary fallback={null}>
        <ToastBanner />
      </ErrorBoundary>
      <ScrollView contentContainerStyle={[styles.container, isWindows && styles.containerWindows]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[isWindows ? styles.titleWindows : styles.title, { color: colors.foreground }]}>Giao dịch</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>Đơn hàng và dòng tiền trong cùng một khu vực</Text>
          </View>
          <ErrorBoundary fallback={null}>
            <TransactionsRefreshButton />
          </ErrorBoundary>
          <Pressable testID="transactions-create-order" onPress={() => router.push("/(tabs)/sales")} style={[styles.actionBtn, { backgroundColor: colors.primary }]}>
            <Text style={styles.actionBtnText}>+ Tạo đơn</Text>
          </Pressable>
          {showCashbook ? (
            <ErrorBoundary fallback={null}>
              <TransactionsCashButton />
            </ErrorBoundary>
          ) : null}
        </View>

        <ErrorBoundary fallback={null}>
          <PeriodBar />
        </ErrorBoundary>

        {isWindows ? (
          <ErrorBoundary fallback={null}>
            <TransactionsHubSummary showCashbook={showCashbook} />
          </ErrorBoundary>
        ) : (
          <>
            <View style={[styles.tabBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Pressable
                onPress={() => router.push("/(tabs)/orders")}
                style={[styles.tab, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
              >
                <IconSymbol name="doc.text.fill" size={20} color={colors.primary} />
                <Text style={styles.activeTabText}>Đơn hàng</Text>
              </Pressable>
              {showCashbook ? (
                <Pressable
                  onPress={() => router.push("/(tabs)/cashbook")}
                  style={[styles.tab, { backgroundColor: colors.background, borderColor: colors.border }]}
                >
                  <IconSymbol name="banknote.fill" size={20} color={colors.foreground} />
                  <Text style={[styles.tabText, { color: colors.foreground }]}>Sổ quỹ</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={[styles.infoCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.infoTitle, { color: colors.foreground }]}>Dữ liệu vẫn dùng chung một lõi</Text>
              <Text style={[styles.infoText, { color: colors.muted }]}>Đơn hàng và Sổ quỹ chỉ được gộp ở giao diện. Payment, Refund, journal, kho, công nợ, giá vốn, lợi nhuận và audit vẫn chạy bằng các hàm hiện tại.</Text>
            </View>

            <View style={styles.quickGrid}>
              <Pressable onPress={() => router.push("/(tabs)/orders")} style={[styles.quickCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <IconSymbol name="doc.text.fill" size={28} color={colors.primary} />
                <Text style={[styles.quickTitle, { color: colors.foreground }]}>Mở Đơn hàng</Text>
                <Text style={[styles.quickText, { color: colors.muted }]}>Phụ kiện, dịch vụ, điện thoại và phiếu tiếp nhận</Text>
              </Pressable>
              {showCashbook ? (
                <Pressable onPress={() => router.push("/(tabs)/cashbook")} style={[styles.quickCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <IconSymbol name="banknote.fill" size={28} color={colors.success} />
                  <Text style={[styles.quickTitle, { color: colors.foreground }]}>Mở Sổ quỹ</Text>
                  <Text style={[styles.quickText, { color: colors.muted }]}>Thu, chi, hoàn tiền và hai chế độ ngày lọc</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14 },
  containerWindows: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48, gap: 12 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  title: { fontSize: 25, fontWeight: "900" },
  titleWindows: { fontSize: 17, fontWeight: "800" },
  subtitle: { fontSize: 12, marginTop: 2 },
  tabBar: { flexDirection: "row", gap: 8, padding: 6, borderWidth: 1, borderRadius: 16 },
  tab: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  activeTabText: { color: "#1D4ED8", fontSize: 14, fontWeight: "800" },
  tabText: { fontSize: 14, fontWeight: "800" },
  infoCard: { borderWidth: 1, borderRadius: 15, padding: 16, gap: 7 },
  infoTitle: { fontSize: 15, fontWeight: "800" },
  infoText: { fontSize: 13, lineHeight: 19 },
  quickGrid: { flexDirection: "row", gap: 12 },
  quickCard: { flex: 1, borderWidth: 1, borderRadius: 15, padding: 16, gap: 8, minHeight: 150 },
  quickTitle: { fontSize: 15, fontWeight: "800" },
  quickText: { fontSize: 12, lineHeight: 17 },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 },
  actionBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  hubGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  hubCard: { flex: 1, minWidth: 260, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15, gap: 4 },
  hubTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  hubTitle: { fontSize: 14, fontWeight: "800" },
  openBadge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  hubCount: { fontSize: 19, fontWeight: "800", fontVariant: ["tabular-nums"] },
  hubText: { fontSize: 12 },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  kpiCard: { flex: 1, minWidth: 180, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15 },
  kpiLabel: { fontSize: 12, fontWeight: "600" },
  kpiVal: { fontSize: 16, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  searchCard: { borderWidth: 1, borderRadius: 16, padding: 12 },
  searchInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  tableCard: { flex: 1, minWidth: 860, borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  tableHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10 },
  tableRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
  th: { fontSize: 10.5, fontWeight: "800", textTransform: "uppercase" },
  cell: { fontSize: 13 },
  cellStrong: { fontSize: 13, fontWeight: "700" },
  cellSub: { fontSize: 11, marginTop: 2 },
  cellMoney: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  empty: { fontSize: 13, padding: 16 },
  colRef: { width: 110 },
  colCustomer: { width: 150 },
  colContent: { flex: 1, minWidth: 180 },
  colMoney: { width: 110 },
  colAction: { width: 90, alignItems: "flex-start", gap: 3 },
  smallBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  smallBtnText: { fontSize: 12, fontWeight: "700" },
  doneText: { fontSize: 12, fontWeight: "700" },
});
