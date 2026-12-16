import React, { useCallback, useMemo, useState } from "react";
import { WindowsHero } from "@/components/windows-hero";
import { GlassPressable as Pressable, GlassSegmented, StaggerRise } from "@/components/liquid-glass";
import { CountUp } from "@/components/dashboard-android";
import { Animated, Dimensions, Easing, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer, useBottomInset } from "@/components/screen-container";
import { contentBottomPadding } from "@/lib/floating-nav";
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

// Demo Android 5.0 (15/12, anh chốt): tông kính tối + vàng cho điện thoại/
// màn hẹp; Windows màn rộng giữ Sáng Coban qua useColors() như cũ.
const DEMO = {
  gold: "#f5c518",
  gold2: "#ffdf6b",
  text: "#f8fafc",
  muted: "#aeb8c8",
  card: "rgba(255,255,255,0.09)",
  line: "rgba(255,255,255,0.16)",
  dark: "#1b1403",
  green: "#6ee7b7",
  red: "#fda4af",
};

// Windows Vitrea redo W2 (15/12): áo kính demo Windows chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:
// vitreaColors trả base khi không wide, style *Wide chỉ gắn khi isWide.
const VITREA = {
  ink: "#f4f6f8",
  muted: "rgba(235,240,245,0.62)",
  card: "rgba(255,255,255,0.055)",
  card2: "rgba(255,255,255,0.09)",
  inset: "rgba(255,255,255,0.045)",
  line: "rgba(255,255,255,0.14)",
  lens: "rgba(255,255,255,0.15)",
  blue: "#5aa9f5",
  green: "#4ade80",
  yellow: "#facc15",
  red: "#fb7185",
  dark: "#1b1403",
} as const;
function vitreaColors<T extends object>(base: T, wide: boolean): T {
  if (!wide) return base;
  return {
    ...base,
    primary: VITREA.blue,
    background: VITREA.inset,
    surface: VITREA.card,
    surface2: VITREA.card2,
    modalSurface: "rgba(23,26,31,0.96)",
    foreground: VITREA.ink,
    muted: VITREA.muted,
    border: VITREA.line,
    success: VITREA.green,
    warning: VITREA.yellow,
    error: VITREA.red,
    info: VITREA.blue,
    primarySoft: "rgba(124,196,255,0.16)",
    selectedBg: VITREA.lens,
    selectedBorder: "rgba(255,255,255,0.22)",
    successSoft: "rgba(74,222,128,0.16)",
    errorSoft: "rgba(251,113,133,0.16)",
    warningSoft: "rgba(250,204,21,0.16)",
    infoSoft: "rgba(124,196,255,0.16)",
    glassRegular: VITREA.card2,
    glassClear: VITREA.card,
    glassProminent: VITREA.yellow,
  } as T;
}
const AVATAR_TONES = {
  green: { bg: "rgba(52,211,153,0.16)", fg: "#6ee7b7" },
  gold: { bg: "rgba(245,197,24,0.18)", fg: "#ffdf6b" },
  red: { bg: "rgba(251,113,133,0.16)", fg: "#fda4af" },
  violet: { bg: "rgba(167,139,250,0.18)", fg: "#c4b5fd" },
  orange: { bg: "rgba(251,146,60,0.17)", fg: "#fdba74" },
} as const;

// Thanh Số dư quỹ gradient demo (gold -> green): không thêm native module
// gradient (luật OTA 14/12) nên vẽ 16 đoạn màu nội suy, cắt theo % thật.
function GradientBar({ pct, height = 8 }: { pct: number; height?: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  // Demo .progress i: width 1s cubic-bezier(.22,1,.36,1) delay .25s.
  const anim = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    const t = Animated.timing(anim, { toValue: clamped, duration: 1000, delay: 250, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: false });
    t.start();
    return () => t.stop();
  }, [anim, clamped]);
  const from = [245, 197, 24];
  const to = [110, 231, 183];
  return (
    <View style={{ height, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.13)", overflow: "hidden" }}>
      <Animated.View style={{ width: anim.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }), height, flexDirection: "row" }}>
        {Array.from({ length: 16 }, (_, i) => {
          const t = i / 15;
          const c = from.map((v, k) => Math.round(v + (to[k] - v) * t));
          return <View key={i} style={{ flex: 1, backgroundColor: `rgb(${c[0]},${c[1]},${c[2]})` }} />;
        })}
      </Animated.View>
    </View>
  );
}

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
  const baseColors = useColors();
  const { width } = useWindowDimensions();
  const colors = vitreaColors(baseColors, width >= 860);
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
  const baseColors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const colors = vitreaColors(baseColors, isWide);
  const router = useRouter();
  const { setManualCashAddRequested } = useStore();
  return (
    <Pressable
      testID="transactions-create-cash"
      onPress={() => {
        setManualCashAddRequested(true);
        router.navigate("/(tabs)/cashbook");
      }}
      style={[styles.actionBtn, isWide && styles.actionBtnWide, { backgroundColor: colors.selectedBg, borderWidth: 1, borderColor: colors.selectedBorder }]}
    >
      <Text style={[styles.actionBtnText, { color: isWide ? "#FFFFFF" : colors.primary }]}>+ Thu / Chi sổ quỹ</Text>
    </Pressable>
  );
}

function TransactionsHubSummary({ showCashbook, phone = false }: { showCashbook: boolean; phone?: boolean }) {
  // Stagger demo chạy khi màn active (tab mount ẩn từ đầu).
  const [staggerActive, setStaggerActive] = useState(false);
  useFocusEffect(useCallback(() => {
    // Windows rong: stagger tat (enabled=false) — khong setState rerender
    // ca man moi lan doi tab (sua lag 16/12). Dien thoai giu nguyen.
    if (Platform.OS === "web" && Dimensions.get("window").width >= 700) return;
    setStaggerActive(true);
    return () => setStaggerActive(false);
  }, []));
  const baseColors = useColors();
  const { width } = useWindowDimensions();
  const isWide = !phone && width >= 860;
  const colors = vitreaColors(baseColors, isWide);
  const router = useRouter();
  const { dataset, period, cashbookMode } = useStore();
  const [search, setSearch] = useState("");
  const [payFilter, setPayFilter] = useState<"all" | "paid" | "debt">("all");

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
    return (hub?.rows ?? []).filter((r) => {
      if (phone && payFilter === "paid" && r.debt > 0) return false;
      if (phone && payFilter === "debt" && r.debt <= 0) return false;
      return !q || `${r.ref} ${r.customerName} ${r.customerPhone} ${r.content}`.toLowerCase().includes(q);
    });
  }, [hub, payFilter, phone, search]);
  const kpi = useMemo(
    () => ({
      total: rows.reduce((s, r) => s + r.total, 0),
      paid: rows.reduce((s, r) => s + r.paid, 0),
      debt: rows.reduce((s, r) => s + r.debt, 0),
    }),
    [rows],
  );

  const kpiCard = (label: string, value: string, color: string, testID: string) => (
    <View
      key={label}
      style={[
        styles.kpiCard,
        isWide && styles.kpiCardWide,
        phone
          ? { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21 }
          : { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.kpiLabel, { color: phone ? DEMO.muted : colors.muted }]}>{label}</Text>
      <Text testID={testID} style={[styles.kpiVal, isWide && styles.kpiValWide, { color }]}>
        {value}
      </Text>
    </View>
  );

  // Demo Android 14/12: segment Đơn hàng/Sổ quỹ kèm số đếm, KPI 3 ô,
  // tìm + lọc thu, thẻ đơn. Sổ quỹ vẫn màn riêng ADMIN (bấm segment qua),
  // thu nợ qua màn Đơn hàng thật (một phần/đủ), không thu đủ một chạm.
  if (phone) {
    // Demo 5.0 Giao dịch: seg Đơn/Sổ quỹ lens (GlassSegmented sẵn có) ->
    // summary 2 thẻ thu/chi -> thẻ Số dư quỹ -> tìm/lọc -> thẻ giao dịch.
    // Thu/chi/số dư là số Sổ quỹ (computeCashbookSummary) nên chỉ ADMIN;
    // SALES summary = Đã thu/Còn nợ của đơn, không hiện số dư quỹ.
    const balancePct =
      cashSummary && cashSummary.openingBalance + cashSummary.thu > 0
        ? (cashSummary.endBalance / (cashSummary.openingBalance + cashSummary.thu)) * 100
        : 0;
    return (
      <>
        <StaggerRise active={staggerActive} index={1} testID="stagger-transactions-1">
        <GlassSegmented
          testID="transactions-segmented"
          value="orders"
          onChange={(key) => { if (key === "cashbook") router.navigate("/(tabs)/cashbook"); }}
          options={[
            { key: "orders", label: `Đơn hàng (${hub?.orderCount ?? 0})`, testID: "transactions-seg-orders" },
            ...(showCashbook ? [{ key: "cashbook", label: `Sổ quỹ (${hub?.cashCount ?? 0})`, testID: "transactions-seg-cashbook" }] : []),
          ]}
        />
        </StaggerRise>

        {showCashbook && cashSummary ? (
          <>
            <StaggerRise active={staggerActive} index={2} testID="stagger-transactions-2" style={styles.demoSummaryRow}>
              <View style={[styles.demoSummaryCard, { backgroundColor: DEMO.card, borderColor: DEMO.line }]}>
                <Text style={[styles.demoSummaryLabel, { color: DEMO.muted }]}>Tổng thu thật</Text>
                <CountUp testID="transactions-cash-thu" value={cashSummary.thu} format={formatVnd} style={[styles.demoSummaryVal, { color: DEMO.green }]} />
                <Text style={[styles.demoSummarySub, { color: DEMO.muted }]}>Theo kỳ đang chọn</Text>
              </View>
              <View style={[styles.demoSummaryCard, { backgroundColor: DEMO.card, borderColor: DEMO.line }]}>
                <Text style={[styles.demoSummaryLabel, { color: DEMO.muted }]}>Tổng chi</Text>
                <CountUp testID="transactions-cash-chi" value={cashSummary.chiCash} format={formatVnd} style={[styles.demoSummaryVal, { color: DEMO.red }]} />
                <Text style={[styles.demoSummarySub, { color: DEMO.muted }]}>
                  Chi lẻ {formatVnd(cashSummary.chiTienLe)}
                </Text>
              </View>
            </StaggerRise>

            <StaggerRise active={staggerActive} index={3} testID="stagger-transactions-3" style={[styles.demoBalanceCard, { backgroundColor: DEMO.card, borderColor: DEMO.line }]}>
              <View style={styles.hubTop}>
                <View>
                  <Text style={{ color: DEMO.text, fontSize: 17, fontWeight: "800" }}>Số dư quỹ</Text>
                  <Text style={{ color: DEMO.muted, fontSize: 13, marginTop: 2 }}>Tiền mặt + chuyển khoản</Text>
                </View>
                <Text
                  style={[
                    styles.demoPill,
                    cashSummary.reconciled
                      ? { color: DEMO.green, backgroundColor: AVATAR_TONES.green.bg, borderColor: "rgba(52,211,153,0.25)" }
                      : { color: AVATAR_TONES.orange.fg, backgroundColor: AVATAR_TONES.orange.bg, borderColor: "rgba(251,146,60,0.3)" },
                  ]}
                >
                  {cashSummary.reconciled ? "Khớp quỹ" : "Kiểm tra quỹ"}
                </Text>
              </View>
              <CountUp testID="transactions-cash-end" value={cashSummary.endBalance} format={formatVnd} style={styles.demoBalanceVal} />
              <GradientBar pct={balancePct} />
            </StaggerRise>

            <StaggerRise active={staggerActive} index={4} testID="stagger-transactions-4" style={styles.kpiRowPhone}>
              {kpiCard("Tổng đơn", formatVnd(kpi.total), DEMO.text, "transactions-kpi-total")}
              {kpiCard("Đã thu", formatVnd(kpi.paid), DEMO.green, "transactions-kpi-paid")}
              {kpiCard("Còn nợ", formatVnd(kpi.debt), DEMO.red, "transactions-kpi-debt")}
            </StaggerRise>
          </>
        ) : (
          <StaggerRise active={staggerActive} index={2} testID="stagger-transactions-2" style={styles.demoSummaryRow}>
            <View style={[styles.demoSummaryCard, { backgroundColor: DEMO.card, borderColor: DEMO.line }]}>
              <Text style={[styles.demoSummaryLabel, { color: DEMO.muted }]}>Đã thu</Text>
              <Text testID="transactions-kpi-paid" style={[styles.demoSummaryVal, { color: DEMO.green }]} numberOfLines={1} adjustsFontSizeToFit>
                {formatVnd(kpi.paid)}
              </Text>
              <Text style={[styles.demoSummarySub, { color: DEMO.muted }]}>Theo kỳ đang chọn</Text>
            </View>
            <View style={[styles.demoSummaryCard, { backgroundColor: DEMO.card, borderColor: DEMO.line }]}>
              <Text style={[styles.demoSummaryLabel, { color: DEMO.muted }]}>Còn nợ</Text>
              <Text testID="transactions-kpi-debt" style={[styles.demoSummaryVal, { color: DEMO.red }]} numberOfLines={1} adjustsFontSizeToFit>
                {formatVnd(kpi.debt)}
              </Text>
              <Text style={[styles.demoSummarySub, { color: DEMO.muted }]}>Đơn chưa thu đủ</Text>
            </View>
          </StaggerRise>
        )}

        <StaggerRise active={staggerActive} index={5} testID="stagger-transactions-5" style={[styles.searchCard, { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21, padding: 12 }]}>
          <TextInput
            testID="transactions-search"
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm mã đơn, tên khách, sản phẩm..."
            placeholderTextColor="#8f9bb0"
            style={[styles.searchInput, { color: DEMO.text, borderColor: DEMO.line, backgroundColor: "rgba(255,255,255,0.07)", borderRadius: 17, height: 50, paddingHorizontal: 14 }]}
          />
          <View style={styles.payPillRow}>
            {(
              [
                { key: "all", label: "Tất cả" },
                { key: "paid", label: "Đã thu đủ" },
                { key: "debt", label: "Còn nợ" },
              ] as Array<{ key: "all" | "paid" | "debt"; label: string }>
            ).map((chip) => {
              const active = payFilter === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  testID={`transactions-pay-${chip.key}`}
                  onPress={() => setPayFilter(chip.key)}
                  style={[
                    styles.payPill,
                    active
                      ? { backgroundColor: DEMO.gold, borderColor: DEMO.gold }
                      : { backgroundColor: "rgba(255,255,255,0.07)", borderColor: DEMO.line },
                  ]}
                >
                  <Text style={{ color: active ? DEMO.dark : DEMO.muted, fontSize: 12, fontWeight: "700" }}>
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </StaggerRise>

        <StaggerRise active={staggerActive} index={6} testID="stagger-transactions-6" style={styles.demoGroupTitle}>
          <Text style={{ color: DEMO.text, fontSize: 17, fontWeight: "800" }}>Giao dịch gần đây</Text>
          {showCashbook && cashSummary ? (
            <Text style={{ color: DEMO.muted, fontSize: 12 }}>{rows.length} đơn</Text>
          ) : (
            <Text testID="transactions-kpi-total" style={{ color: DEMO.muted, fontSize: 12 }}>
              Tổng đơn {formatVnd(kpi.total)}
            </Text>
          )}
        </StaggerRise>

        {rows.length === 0 ? (
          <Text style={[styles.empty, { color: DEMO.muted }]}>Chưa có đơn nào trong kỳ này.</Text>
        ) : (
          rows.map((r, ri) => {
            const tone =
              r.debt > 0
                ? AVATAR_TONES.red
                : r.status === "cancelled"
                  ? AVATAR_TONES.violet
                  : r.status === "refunded"
                    ? AVATAR_TONES.orange
                    : AVATAR_TONES.green;
            const glyph = r.debt > 0 ? "!" : r.status === "cancelled" ? "✕" : r.status === "refunded" ? "↩" : "✓";
            return (
              <StaggerRise active={staggerActive} key={r.key} index={7 + Math.min(ri, 8)} testID={`stagger-transactions-order-${ri}`} style={[styles.orderCard, { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 21, padding: 14 }]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View style={[styles.demoAvatar, { backgroundColor: tone.bg }]}>
                    <Text style={{ color: tone.fg, fontSize: 16, fontWeight: "900" }}>{glyph}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: DEMO.text, fontSize: 14, fontWeight: "800" }}>
                      {r.customerName || "Khách lẻ"}
                    </Text>
                    <Text numberOfLines={1} style={{ color: DEMO.muted, fontSize: 12, marginTop: 2 }}>
                      {r.ref} · {r.content}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ color: r.debt > 0 ? DEMO.text : DEMO.green, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                      +{formatVnd(r.paid)}
                    </Text>
                    <Text style={{ color: DEMO.muted, fontSize: 11, marginTop: 2 }}>
                      {r.debt > 0 ? `Tổng ${formatVnd(r.total)}` : STATUS_LABEL[r.status]}
                    </Text>
                  </View>
                </View>
                <View style={styles.hubTop}>
                  {r.debt > 0 ? (
                    <Text style={[styles.debtBadge, { color: DEMO.red, backgroundColor: AVATAR_TONES.red.bg, borderColor: "transparent" }]}>
                      Nợ {formatVnd(r.debt)}
                    </Text>
                  ) : (
                    <Text style={[styles.debtBadge, { color: DEMO.green, backgroundColor: AVATAR_TONES.green.bg, borderColor: "transparent" }]}>
                      Đã thu đủ
                    </Text>
                  )}
                  {r.debt > 0 ? (
                    <Pressable
                      testID={`transactions-collect-${r.ref}`}
                      onPress={() => router.navigate("/(tabs)/orders")}
                      style={[styles.collectBtn, { backgroundColor: DEMO.gold, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }]}
                    >
                      <Text style={[styles.collectBtnText, { color: DEMO.dark }]}>+ Thu</Text>
                    </Pressable>
                  ) : (
                    <Text style={{ color: DEMO.muted, fontSize: 12 }}>Hoàn tất</Text>
                  )}
                </View>
              </StaggerRise>
            );
          })
        )}
      </>
    );
  }

  return (
    <>
      <View style={styles.hubGrid}>
        <Pressable
          testID="transactions-open-orders"
          onPress={() => router.navigate("/(tabs)/orders")}
          style={[styles.hubCard, isWide && styles.hubCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={styles.hubTop}>
            <Text style={[styles.hubTitle, isWide && styles.hubTitleWide, { color: colors.foreground }]}>Mở Đơn hàng</Text>
            <Text style={[styles.openBadge, { color: colors.primary, backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}>
              Đang mở
            </Text>
          </View>
          <Text testID="transactions-order-count" style={[styles.hubCount, isWide && styles.hubCountWide, { color: colors.primary }]}>
            {hub?.orderCount ?? 0} đơn
          </Text>
          <Text style={[styles.hubText, { color: colors.muted }]}>Phụ kiện, dịch vụ, điện thoại và phiếu tiếp nhận</Text>
        </Pressable>
        {showCashbook ? (
          <Pressable
            testID="transactions-open-cashbook"
            onPress={() => router.navigate("/(tabs)/cashbook")}
            style={[styles.hubCard, isWide && styles.hubCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.hubTitle, isWide && styles.hubTitleWide, { color: colors.foreground }]}>Mở Sổ quỹ</Text>
            <Text testID="transactions-cash-count" style={[styles.hubCount, isWide && styles.hubCountWide, { color: colors.success }]}>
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

      <View style={[styles.searchCard, isWide && styles.searchCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TextInput
          testID="transactions-search"
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm theo mã đơn, khách hàng, nội dung..."
          placeholderTextColor={colors.muted}
          style={[styles.searchInput, isWide && styles.searchInputWide, { color: colors.foreground, borderColor: colors.border, backgroundColor: isWide ? VITREA.inset : colors.surface }]}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: "100%" }} contentContainerStyle={isWide ? { flexGrow: 1, width: "100%" } : { flexGrow: 1 }}>
        <View style={[styles.tableCard, isWide && styles.tableCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.tableHead, isWide && styles.tableHeadWide, { backgroundColor: colors.surface2 }]}>
            <Text style={[styles.th, isWide && styles.thWide, styles.colRef, { color: colors.muted }]}>ĐƠN HÀNG</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colCustomer, { color: colors.muted }]}>KHÁCH HÀNG</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colContent, isWide && styles.colContentWide, { color: colors.muted }]}>NỘI DUNG</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colMoney, { color: colors.muted }]}>TỔNG ĐƠN</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colMoney, { color: colors.muted }]}>ĐÃ THU</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colMoney, { color: colors.muted }]}>CÒN NỢ</Text>
            <Text style={[styles.th, isWide && styles.thWide, styles.colAction, { color: colors.muted }]}>THAO TÁC</Text>
          </View>
          {rows.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>Chưa có đơn nào trong kỳ này.</Text>
          ) : (
            rows.map((r) => (
              <View key={r.key} style={[styles.tableRow, isWide && styles.tableRowWide, { borderTopColor: colors.border }]}>
                <View style={styles.colRef}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.ref}</Text>
                  <Text style={[styles.cellSub, { color: colors.muted }]}>{formatDisplayDate(r.originYmd)}</Text>
                </View>
                <View style={styles.colCustomer}>
                  <Text style={[styles.cellStrong, { color: colors.foreground }]}>{r.customerName || "Khách lẻ"}</Text>
                  {r.customerPhone ? <Text style={[styles.cellSub, { color: colors.muted }]}>{r.customerPhone}</Text> : null}
                </View>
                <Text numberOfLines={2} style={[styles.cell, styles.colContent, isWide && styles.colContentWide, { color: colors.foreground }]}>
                  {r.content}
                </Text>
                <Text style={[styles.cellMoney, isWide && styles.cellWide, styles.colMoney, { color: colors.foreground }]}>{formatVnd(r.total)}</Text>
                <Text style={[styles.cellMoney, isWide && styles.cellWide, styles.colMoney, { color: colors.success }]}>{formatVnd(r.paid)}</Text>
                <Text style={[styles.cellMoney, isWide && styles.cellWide, styles.colMoney, { color: r.debt > 0 ? colors.error : colors.muted }]}>
                  {formatVnd(r.debt)}
                </Text>
                <View style={styles.colAction}>
                  {r.debt > 0 ? (
                    <Pressable
                      testID={`transactions-collect-${r.ref}`}
                      onPress={() => router.navigate("/(tabs)/orders")}
                      style={[styles.smallBtn, isWide && styles.smallBtnWide, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
                    >
                      <Text style={[styles.smallBtnText, { color: isWide ? "#FFFFFF" : colors.primary }]}>Thu</Text>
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
  // Stagger demo chạy khi màn active (tab mount ẩn từ đầu).
  const [staggerActive, setStaggerActive] = useState(false);
  useFocusEffect(useCallback(() => {
    // Windows rong: stagger tat (enabled=false) — khong setState rerender
    // ca man moi lan doi tab (sua lag 16/12). Dien thoai giu nguyen.
    if (Platform.OS === "web" && Dimensions.get("window").width >= 700) return;
    setStaggerActive(true);
    return () => setStaggerActive(false);
  }, []));
  const baseColors = useColors();
  const bottomInset = useBottomInset();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const showCashbook = roleLoaded && isAdmin;
  const isWindows = Platform.OS === "web" && width >= 700;
  const isWide = width >= 860;
  const colors = vitreaColors(baseColors, isWide);

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ErrorBoundary fallback={null}>
        <ToastBanner />
      </ErrorBoundary>
      <ScrollView
        style={isWide ? styles.scrollWide : undefined}
        contentContainerStyle={[
          styles.container,
          isWindows && styles.containerWindows,
          isWide && styles.containerWide,
          !isWindows && { paddingHorizontal: 16, paddingTop: 4 },
          // Fix 15/12: padding đáy theo insets.bottom thật, vượt đỉnh nav nổi.
          !isWide && { paddingBottom: contentBottomPadding(bottomInset) },
        ]}
      >
        {/* Dọn sót cũ Android 14/12: điện thoại theo demo Giao dịch
            (segment Đơn/Sổ ngay đầu màn) — bỏ tiêu đề cũ + nút Cập
            nhật/+ Tạo đơn/+ Thu Chi rải ở đây (+ Tạo đơn = tab Bán
            nhanh, thu/chi = nút trong Sổ quỹ, Cập nhật ở Hệ thống).
            Windows giữ hàng cũ. */}
        <WindowsHero tab="giaodich" />
        {isWindows ? (
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.titleWindows, isWide && styles.pageTitleWide, { color: colors.foreground }]}>Giao dịch</Text>
            <Text style={[styles.subtitle, isWide && styles.subtitleWide, { color: colors.muted }]}>Đơn hàng và dòng tiền trong cùng một khu vực</Text>
          </View>
          <ErrorBoundary fallback={null}>
            <TransactionsRefreshButton />
          </ErrorBoundary>
          <Pressable testID="transactions-create-order" onPress={() => router.navigate("/(tabs)/sales")} style={[styles.actionBtn, isWide && styles.actionBtnWide, { backgroundColor: isWide ? VITREA.yellow : colors.primary }]}>
            <Text style={[styles.actionBtnText, isWide && { color: VITREA.dark }]}>+ Tạo đơn</Text>
          </Pressable>
          {showCashbook ? (
            <ErrorBoundary fallback={null}>
              <TransactionsCashButton />
            </ErrorBoundary>
          ) : null}
        </View>
        ) : (
          <StaggerRise active={staggerActive} index={0} testID="stagger-transactions-0">
            <Text style={styles.demoEyebrow}>Giao dịch</Text>
            <Text style={styles.demoH1}>Đơn hàng & sổ quỹ</Text>
          </StaggerRise>
        )}

        {isWindows ? (
          <ErrorBoundary fallback={null}>
            <PeriodBar />
          </ErrorBoundary>
        ) : null}

        <ErrorBoundary fallback={null}>
          <TransactionsHubSummary showCashbook={showCashbook} phone={!isWindows} />
        </ErrorBoundary>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 10 },
  containerWindows: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48, gap: 12 },
  containerWide: { paddingHorizontal: 4, paddingTop: 2, gap: 16 },
  // Windows Vitrea W2: chỉ gắn khi isWide (phone không chạm).
  scrollWide: { backgroundColor: "rgba(12,14,17,0.90)" },
  pageTitleWide: { fontSize: 34, lineHeight: 38, letterSpacing: -0.5, fontWeight: "800" },
  chipWide: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999 },
  chipTextWide: { fontSize: 13, fontWeight: "700" },
  searchBoxWide: { height: 48, borderRadius: 999, paddingHorizontal: 16 },
  cardWide: { borderRadius: 22, padding: 20 },
  badgeWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  primaryBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexShrink: 0 },
  subtitleWide: { fontSize: 13, marginTop: 6 },
  actionBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11 },
  hubCardWide: { borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, minHeight: 128, justifyContent: "space-between" },
  hubTitleWide: { fontSize: 16 },
  hubCountWide: { fontSize: 28 },
  kpiCardWide: { borderRadius: 22, paddingHorizontal: 18, paddingVertical: 16 },
  kpiValWide: { fontSize: 22 },
  searchCardWide: { borderRadius: 22, padding: 14 },
  searchInputWide: { borderRadius: 999, height: 48, paddingHorizontal: 16 },
  tableCardWide: { borderRadius: 22, minWidth: 0, width: "100%" },
  colContentWide: { flex: 1, minWidth: 120, flexBasis: 0 },
  tableHeadWide: { paddingHorizontal: 20, paddingVertical: 14 },
  tableRowWide: { paddingHorizontal: 20, paddingVertical: 15 },
  thWide: { letterSpacing: 0.6 },
  cellWide: { fontSize: 14 },
  smallBtnWide: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  title: { fontSize: 17, fontWeight: "900" },
  titleWindows: { fontSize: 17, fontWeight: "800" },
  subtitle: { fontSize: 12, marginTop: 2 },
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
  kpiCard: { flex: 1, minWidth: 100, borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 12 },
  kpiLabel: { fontSize: 12, fontWeight: "600" },
  kpiVal: { fontSize: 14, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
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
  seg: { flexDirection: "row", padding: 4, borderRadius: 14, gap: 4 },
  segBtn: { flex: 1, minHeight: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segBtnActive: { shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segText: { fontSize: 12.5, fontWeight: "700" },
  kpiRowPhone: { flexDirection: "row", gap: 8 },
  payPillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  payPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  orderCard: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 13, gap: 8 },
  debtBadge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden", fontVariant: ["tabular-nums"] },
  collectBtn: { borderRadius: 9, paddingHorizontal: 10, paddingVertical: 5 },
  collectBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  // Demo Android 5.0 điện thoại (15/12).
  demoEyebrow: { fontSize: 11, letterSpacing: 1.8, color: "#ffdf6b", fontWeight: "800", textTransform: "uppercase" },
  demoH1: { color: "#f8fafc", fontSize: 27, lineHeight: 30, letterSpacing: -0.8, fontWeight: "800", marginTop: 5 },
  demoSummaryRow: { flexDirection: "row", gap: 11 },
  demoSummaryCard: { flex: 1, borderWidth: 1, borderRadius: 21, padding: 15 },
  demoSummaryLabel: { fontSize: 13, fontWeight: "700" },
  demoSummaryVal: { fontSize: 20, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  demoSummarySub: { fontSize: 13, marginTop: 2 },
  demoBalanceCard: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 10 },
  demoBalanceVal: { color: "#f8fafc", fontSize: 32, fontWeight: "900", letterSpacing: -1, fontVariant: ["tabular-nums"] },
  demoPill: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  demoGroupTitle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, paddingHorizontal: 2 },
  demoAvatar: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
