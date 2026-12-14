// dashboard-web.tsx — Dashboard bản Windows (web) theo mẫu Finance 5.0
// anh gửi 12/12 (HQ-Apple-Dashboard-Mau-2-Finance-Redesign.html).
//
// CHỈ bản web: index.tsx chỉ render component này khi Platform.OS ===
// "web"; Dashboard Android giữ nguyên layout cũ (không đụng).
// Mọi số nối dữ liệu thật từ store (dash + yearChart đã tính sẵn ở
// index.tsx), KHÔNG hardcode số mock trong mẫu.
// Chỉ thay áo + nối dữ liệu: không đổi công thức tiền, logic store, quyền
// (màn này đã bọc AdminOnlyGate ở index.tsx), route — sidebar chỉ push
// tới route đã có. "Báo cáo lợi nhuận" trong sidebar KHÔNG phải màn mới:
// bấm vào cuộn tới + làm nổi thẻ "Đối soát lợi nhuận kỳ này" ngay trên màn
// này (báo cáo lợi nhuận chính là mục đó).
// Biểu đồ theo đúng mẫu HTML: luôn 12 cột tháng T1–T12 của năm đang chọn
// (yearChart = nguồn số tháng của kỳ "Cả năm"), tháng đang chọn tô sáng,
// tiêu đề "Doanh thu theo tháng". Dữ liệu cột vẫn là tiền thu thật cộng
// theo tháng (L6 09/12) — nhãn theo đúng mẫu anh chốt.
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from "react-native";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { ToastBanner, WeekModeRow, changePeriodKeepingWeek } from "@/components/period-bar";
import { CounterModeToggle } from "@/components/counter-mode-toggle";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useShowCost } from "@/lib/counter-mode";
import { useStore } from "@/lib/store-provider";
import {
  availableFilterYears,
  formatDisplayDate,
  formatVnd,
  LOW_STOCK_THRESHOLD,
  percentFromAmount,
  type DashboardSummary,
  type LowStockItem,
} from "@/shared/money-engine";

// Bảng màu mẫu Finance 5.0 cho bản web — lấy Y NGUYÊN từ token theme
// (SchemeColors.light, tông Sáng Coban anh chốt 13/12) để không lệch
// với theme app. Trước đây PAL hardcode tông tối. Map:
//   bg→background, side/card→surface, lead→primarySoft, line→border,
//   txt→foreground, muted→muted, lime→primary (số chính + cột chart),
//   cyan→info, orange→warning, yellow→success (KPI "Giá trị bán dự kiến"),
//   red→error, navText/navGroup→muted, chipBg/tagBg→surface2,
//   chipText/tagText→muted, selBg→primarySoft, stepLine→border.
import { SchemeColors } from "@/constants/theme";

const _PL = SchemeColors.light;
const PAL = {
  bg: _PL.background,
  side: _PL.surface,
  card: _PL.surface,
  lead: _PL.primarySoft,
  line: _PL.border,
  txt: _PL.foreground,
  muted: _PL.muted,
  lime: _PL.primary,
  cyan: _PL.info,
  orange: _PL.warning,
  yellow: _PL.success,
  red: _PL.error,
  navText: _PL.muted,
  navGroup: _PL.muted,
  chipBg: _PL.surface2,
  chipText: _PL.muted,
  selBg: _PL.primarySoft,
  tagBg: _PL.surface2,
  tagText: _PL.muted,
  stepLine: _PL.border,
  // Cột tháng khác mờ đi (xám muted); vòng trang trí lead dùng nền nhạt coban.
  dimBar: _PL.muted,
  deco: _PL.primarySoft,
};

export interface DashboardWebProps {
  dash: DashboardSummary | null;
  // Chart theo mẫu: LUÔN 12 cột tháng T1–T12 của năm đang chọn (nguồn số
  // tháng của kỳ "Cả năm", đã tính sẵn ở index.tsx). Không dùng dash.chart
  // (31 cột ngày khi chọn tháng cụ thể).
  yearChart: Array<{ label: string; revenue: number }>;
  reconciled: boolean;
  lowStockCount: number;
  /** Món quản tồn sắp hết (đợt v2.0) — tính ở index.tsx từ dataset.products. */
  lowStockItems: LowStockItem[];
  refundedTotal: number;
  storeName: string;
  loading: boolean;
  syncing: boolean;
  refreshState: () => Promise<void>;
}

interface NavItemDef {
  label: string;
  icon: IconSymbolName;
  route?: string;
  // "profit": không phải route — bấm vào cuộn tới + làm nổi thẻ đối soát
  // lợi nhuận ngay trên màn này (không làm màn báo cáo mới).
  action?: "profit";
}

// Sidebar mẫu: 3 nhóm, 9 mục. "Báo cáo lợi nhuận" là mục thứ 3 nhóm
// TỔNG QUAN (đúng thứ tự mẫu: Dashboard tài chính / Sổ quỹ & giao dịch /
// Báo cáo lợi nhuận) — action cuộn tới thẻ đối soát, không phải route.
// "Cài đặt tài khoản" -> /accounts (màn "Tài khoản", ADMIN-only); /settings
// là màn "Đối chiếu số liệu", không phải cài đặt tài khoản.
const NAV_GROUPS: Array<{ group: string; items: NavItemDef[] }> = [
  {
    group: "TỔNG QUAN",
    items: [
      { label: "Dashboard tài chính", icon: "house.fill", route: "" },
      { label: "Giao dịch (Đơn & Quỹ)", icon: "banknote.fill", route: "/(tabs)/transactions" },
      { label: "Báo cáo tài chính", icon: "chart.bar.fill", action: "profit" },
    ],
  },
  {
    group: "QUẢN LÝ CỬA HÀNG",
    items: [
      { label: "Kho hàng", icon: "shippingbox.fill", route: "/inventory" },
      { label: "Khách hàng & Công nợ", icon: "person.2.fill", route: "/customers" },
      { label: "Đơn hàng", icon: "doc.text.fill", route: "/(tabs)/orders" },
      { label: "Sửa chữa & Phiếu", icon: "wrench.and.screwdriver.fill", route: "/(tabs)/repairs" },
    ],
  },
  {
    group: "HỆ THỐNG",
    items: [
      { label: "Sao lưu & Khôi phục", icon: "externaldrive.fill", route: "/backup" },
      { label: "Tài khoản & Phân quyền", icon: "gearshape.fill", route: "/accounts" },
    ],
  },
];

function NavItem({ label, icon, selected, onPress }: { label: string; icon: IconSymbolName; selected: boolean; onPress?: () => void }) {
  const inner = (
    <>
      <IconSymbol name={icon} size={15} color={selected ? PAL.lime : PAL.navText} />
      <Text style={[styles.navLabel, { color: selected ? PAL.lime : PAL.navText }]} numberOfLines={1}>
        {label}
      </Text>
    </>
  );
  if (selected) {
    // Mục đang chọn không bấm (đang ở đúng màn).
    return <View style={[styles.navItem, styles.navItemSel]}>{inner}</View>;
  }
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.navItem, { opacity: pressed ? 0.7 : 1 }]}>
      {inner}
    </Pressable>
  );
}

// Bấm mục sidebar/topbar: action "profit" -> cuộn tới thẻ đối soát lợi
// nhuận; route -> push route; route "" (màn hiện tại) -> không bấm.
function navItemPress(
  item: NavItemDef,
  router: ReturnType<typeof useRouter>,
  onProfitPress: () => void,
): (() => void) | undefined {
  if (item.action === "profit") return onProfitPress;
  const route = item.route;
  if (route) return () => router.push(route);
  return undefined;
}

function Sidebar({
  storeName,
  reconciled,
  onProfitPress,
}: {
  storeName: string;
  reconciled: boolean;
  onProfitPress: () => void;
}) {
  const router = useRouter();
  return (
    <View style={styles.sidebar}>
      <View style={styles.logoRow}>
        <View style={styles.logoBadge}>
          <Text style={styles.logoBadgeText}>TM</Text>
        </View>
        <Text style={styles.logoText} numberOfLines={1}>
          {storeName}
        </Text>
      </View>
      {NAV_GROUPS.map((g) => (
        <View key={g.group}>
          <Text style={styles.navGroup}>{g.group}</Text>
          {g.items.map((item) => (
            <NavItem
              key={item.label}
              label={item.label}
              icon={item.icon}
              selected={item.route === ""}
              onPress={navItemPress(item, router, onProfitPress)}
            />
          ))}
        </View>
      ))}
      <View style={styles.sideFoot}>
        <Text style={styles.sideFootText}>
          {storeName} · RETAIL SYSTEM 5.0
        </Text>
        <Text style={styles.sideFootText}>
          Server nội bộ · {reconciled ? "Sổ quỹ khớp 100%" : "Đang kiểm tra sổ quỹ"}
        </Text>
      </View>
    </View>
  );
}

// Hàng lọc Năm + Cả năm + T1–T12 (cùng logic PeriodBar: availableFilterYears
// + setPeriod; chỉ khác áo mẫu: chip vuông, active lime, nhãn T1–T12).
// Không sửa PeriodBar dùng chung (native + Sổ quỹ + Giao dịch giữ nguyên).
function WebFilter() {
  const { dataset, period, setPeriod } = useStore();
  const years = availableFilterYears(dataset?.orders ?? [], dataset?.cash ?? []);
  // Đợt v2.0 (lọc Tháng/Tuần): đổi năm/tháng giữ đúng mode tuần qua helper
  // dùng chung với PeriodBar; hàng toggle + chip tuần ở dưới.
  const changePeriod = (next: typeof period) => setPeriod(changePeriodKeepingWeek(period, next));
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
      {years.map((y) => (
        <Pressable
          key={y}
          onPress={() => changePeriod({ ...period, year: y })}
          style={[styles.filterChip, period.year === y && styles.filterChipActive]}
        >
          <Text style={[styles.filterText, period.year === y && styles.filterTextDark]}>Năm {y}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={() => changePeriod({ ...period, month: "all" })}
        style={[styles.filterChip, period.month === "all" && styles.filterChipActive]}
      >
        <Text style={[styles.filterText, period.month === "all" && styles.filterTextDark]}>Cả năm</Text>
      </Pressable>
      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
        <Pressable
          key={m}
          onPress={() => changePeriod({ ...period, month: m })}
          style={[styles.filterChip, period.month === m && styles.filterChipActive]}
        >
          <Text style={[styles.filterText, period.month === m && styles.filterTextDark]}>T{m}</Text>
        </Pressable>
      ))}
      </ScrollView>
      <WeekModeRow activeColor={PAL.lime} inactiveBg={PAL.chipBg} inactiveText={PAL.chipText} inactiveBorder={PAL.line} />
    </View>
  );
}

export function DashboardWeb({ dash, yearChart, reconciled, lowStockCount, lowStockItems, refundedTotal, storeName, loading, syncing, refreshState }: DashboardWebProps) {
  const router = useRouter();
  const params = useLocalSearchParams<{ report?: string }>();
  const { width } = useWindowDimensions();
  const { isAdmin } = useIsAdmin();
  // Đợt v2.0 (chế độ quầy): leadFoot + flow steps vốn/lãi gate bằng showCost.
  const showCost = useShowCost();
  const { period } = useStore();
  const narrow = width < 850;
  const kpiNarrow = width < 560;
  // Chart mẫu: luôn 12 cột tháng (yearChart), không phụ thuộc kỳ đang chọn.
  const maxChart = useMemo(() => Math.max(1, ...yearChart.map((c) => c.revenue)), [yearChart]);
  // Đợt v2.0 (lọc Tháng/Tuần): nhãn kỳ hiện tuần đang chọn khi ở mode tuần.
  const weekLabel =
    period.mode === "week" && period.weekStart && period.weekEnd
      ? `${period.weekStart.slice(8)}–${period.weekEnd.slice(8)}/${String(period.month).padStart(2, "0")}`
      : null;
  const heroLabel = `Doanh thu thực hiện · ${weekLabel ? `tuần ${weekLabel}` : period.month === "all" ? `cả năm ${period.year}` : `tháng ${period.month}`}`;
  // Tiêu đề thẻ theo đúng mẫu HTML.
  const chartTitle = "Doanh thu theo tháng";
  const selectedLabel = weekLabel
    ? `Tuần ${weekLabel} / ${period.year}`
    : period.month === "all" ? `Cả năm ${period.year}` : `Tháng ${period.month} / ${period.year}`;
  const mainPad = narrow ? 14 : 28;

  // "Báo cáo lợi nhuận": cuộn tới + làm nổi thẻ đối soát lợi nhuận.
  // Vị trí thẻ = tổng Y qua 3 lớp lồng nhau (inner trong ScrollView,
  // lower trong inner, thẻ trong lower) đo bằng onLayout — không phụ thuộc
  // vị trí cuộn hiện tại, chạy được cả RN web.
  const mainScrollRef = useRef<ScrollViewInstance | null>(null);
  // Chỉ cần biết thẻ đối soát đã mount chưa (để chặn bấm khi đang loading);
  // không gọi method nào trên thẻ nên dùng callback ref đặt cờ, tránh kiểu
  // ref View (ReactNativeElement) không export công khai ở RN 0.88.
  const flowCardMountedRef = useRef(false);
  const innerYRef = useRef(0);
  const lowerYRef = useRef(0);
  const cardYRef = useRef(0);
  const [profitFlash, setProfitFlash] = useState(false);
  const profitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (profitTimerRef.current) clearTimeout(profitTimerRef.current);
    };
  }, []);
  const scrollToProfit = useCallback(() => {
    if (!flowCardMountedRef.current) return;
    setProfitFlash(true);
    if (profitTimerRef.current) clearTimeout(profitTimerRef.current);
    profitTimerRef.current = setTimeout(() => setProfitFlash(false), 2500);
    const y = innerYRef.current + lowerYRef.current + cardYRef.current;
    mainScrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
  }, []);

  // Sidebar khung Windows: "Báo cáo tài chính" dẫn về Dashboard kèm
  // ?report=profit -> cuộn tới thẻ đối soát lợi nhuận như mục cũ.
  useEffect(() => {
    if (params.report === "profit" && dash) {
      const t = setTimeout(scrollToProfit, 350);
      return () => clearTimeout(t);
    }
  }, [params.report, dash, scrollToProfit]);

  return (
    <View style={[styles.root, narrow && styles.rootNarrow]}>
      {width >= 700 ? null : narrow ? (
        // Mẫu ≤850px: sidebar thành thanh ngang trên cùng (logo + nav cuộn
        // ngang, ẩn nhóm + footer). Xếp dọc: logo 1 hàng, nav 1 hàng full
        // width — xếp ngang (row) làm logoText flex:1 ăn hết width, nav chỉ
        // còn ~60px, bấm không được (soi 390: chỉ thấy "Da..." cắt dở).
        <View style={[styles.topbar, styles.topbarNarrow]}>
          <View style={styles.logoRow}>
            <View style={styles.logoBadge}>
              <Text style={styles.logoBadgeText}>TM</Text>
            </View>
            <Text style={styles.logoText} numberOfLines={1}>
              {storeName}
            </Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topbarNav}>
            {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
              <NavItem
                key={item.label}
                label={item.label}
                icon={item.icon}
                selected={item.route === ""}
                onPress={navItemPress(item, router, scrollToProfit)}
              />
            ))}
          </ScrollView>
        </View>
      ) : (
        <Sidebar storeName={storeName} reconciled={reconciled} onProfitPress={scrollToProfit} />
      )}

      <ScrollView
        ref={mainScrollRef}
        style={styles.main}
        contentContainerStyle={[styles.mainContent, { padding: mainPad, paddingBottom: 60 }]}
      >
        <ToastBanner />
        {/* Header: hẹp thì xếp dọc (tiêu đề full width, nút xuống hàng dưới)
            — xếp ngang làm topRight ăn ~250px, tiêu đề chỉ còn ~100px, h1 vỡ
            từng âm tiết (soi 390: "Tru / ng / tâ / m tài / chí / nh"). */}
        <View style={[styles.top, narrow && styles.topNarrow]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.eyebrow}>FINANCE WORKSPACE / {period.year}</Text>
            <Text style={styles.h1}>Trung tâm tài chính</Text>
            <Text style={styles.desc}>Theo dõi dòng tiền, lợi nhuận và tình trạng tài sản cửa hàng.</Text>
          </View>
          <View style={[styles.topRight, narrow && styles.topRightNarrow]}>
            <RefreshLatestButton
              color={PAL.chipText}
              borderColor={PAL.line}
              backgroundColor={PAL.chipBg}
              syncing={syncing}
              onNativeRefresh={refreshState}
            />
            <CounterModeToggle />
            <Pressable
              onPress={() => router.push("/accounts")}
              style={({ pressed }) => [styles.rolePill, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={styles.rolePillText}>{isAdmin ? "Quản trị viên" : "Bán hàng"} ▾</Text>
            </Pressable>
          </View>
        </View>

        <WebFilter />

        {loading || !dash ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={PAL.lime} />
            <Text style={styles.loadingText}>Đang tính toán sổ cái...</Text>
          </View>
        ) : (
          <View
            style={styles.inner}
            onLayout={(e) => {
              innerYRef.current = e.nativeEvent.layout.y;
            }}
          >
            {/* Hero: doanh thu thực hiện + số dư thực kết */}
            <View style={[styles.hero, narrow && styles.heroNarrow]}>
              <View style={[styles.card, styles.leadCard]}>
                <View style={styles.leadDeco1} />
                <View style={styles.leadDeco2} />
                <Text style={styles.label}>{heroLabel}</Text>
                <Text style={[styles.big, { color: PAL.lime }]}>{formatVnd(dash.realizedRevenue)}</Text>
                <Text style={styles.micro}>
                  {dash.orderCount} đơn hàng · {dash.repairCount} phiếu ghi nhận doanh thu · Đã thu{" "}
                  {formatVnd(dash.cashCollectedNet)}
                </Text>
                <View style={styles.leadFoot}>
                  <View>
                    <Text style={styles.muted}>Lãi ròng kỳ này</Text>
                    <Text style={styles.leadFootVal}>{showCost ? formatVnd(dash.netProfit) : "—"}</Text>
                  </View>
                  <View>
                    <Text style={styles.muted}>Giá vốn</Text>
                    <Text style={styles.leadFootVal}>{showCost ? formatVnd(dash.costOfGoods) : "—"}</Text>
                  </View>
                  <View>
                    <Text style={styles.muted}>Chi phí</Text>
                    <Text style={styles.leadFootVal}>{showCost ? formatVnd(dash.expenses) : "—"}</Text>
                  </View>
                </View>
              </View>
              <View style={[styles.card, styles.balanceCard]}>
                <View>
                  <Text style={styles.label}>Số dư thực kết</Text>
                  <Text style={[styles.big, styles.balanceBig]}>{formatVnd(dash.cashBalance)}</Text>
                  <View style={styles.statusRow}>
                    <View style={[styles.dot, { backgroundColor: reconciled ? PAL.lime : PAL.orange }]} />
                    <Text style={[styles.statusText, { color: reconciled ? PAL.lime : PAL.muted }]}>
                      {reconciled ? "Khớp bút toán kép 100%" : "Đang kiểm tra sổ quỹ"}
                    </Text>
                  </View>
                </View>
                <View style={styles.balanceMicro}>
                  <Text style={styles.muted}>Công nợ chưa thu</Text>
                  <Text style={[styles.debtVal, { color: PAL.orange }]}>{formatVnd(dash.debtTotal)}</Text>
                  <Text style={styles.muted}>Giá trị toàn thời gian</Text>
                </View>
              </View>
            </View>

            {/* 3 KPI */}
            <View style={[styles.kpis, kpiNarrow && styles.kpisNarrow]}>
              <View style={[styles.card, styles.kpi, kpiNarrow && styles.kpiHalf]}>
                <Text style={styles.label}>Tiền đã thu thực tế</Text>
                <Text style={[styles.kpiNum, { color: PAL.cyan }]}>{formatVnd(dash.cashCollectedNet)}</Text>
                <Text style={styles.micro}>Tiền đã ghi nhận trong kỳ</Text>
              </View>
              <View style={[styles.card, styles.kpi, kpiNarrow && styles.kpiHalf]}>
                <Text style={styles.label}>Vốn nằm trong kho</Text>
                <Text style={[styles.kpiNum, { color: PAL.orange }]}>{formatVnd(dash.stockValue)}</Text>
                <Text style={styles.micro}>Giá trị vốn hàng hiện tại</Text>
              </View>
              <View style={[styles.card, styles.kpi, kpiNarrow && styles.kpiFull]}>
                <Text style={styles.label}>Giá trị bán dự kiến</Text>
                <Text style={[styles.kpiNum, { color: PAL.yellow }]}>{formatVnd(dash.potentialValue)}</Text>
                <Text style={styles.micro}>Theo tồn kho đang quản lý</Text>
              </View>
            </View>

            {/* Đối soát lợi nhuận + biểu đồ */}
            <View
              style={[styles.lower, narrow && styles.lowerNarrow]}
              onLayout={(e) => {
                lowerYRef.current = e.nativeEvent.layout.y;
              }}
            >
              <View
                ref={(el) => {
                  flowCardMountedRef.current = el !== null;
                }}
                testID="profit-card"
                onLayout={(e) => {
                  cardYRef.current = e.nativeEvent.layout.y;
                }}
                style={[styles.card, styles.flowCard, profitFlash && styles.flowCardFlash]}
              >
                <View style={styles.cardHead}>
                  <Text style={styles.h2}>Đối soát lợi nhuận kỳ này</Text>
                  <Text style={styles.tag}>LÃI KỲ</Text>
                </View>
                <Text style={styles.muted}>
                  Dòng tiền được tách rõ từng bước, tránh nhầm doanh thu với tiền đã thu.
                </Text>
                <View style={styles.flow}>
                  {[
                    { label: "Thực thu", value: formatVnd(dash.revenue) },
                    { label: "Giá vốn", value: showCost ? formatVnd(dash.costOfGoods) : "—" },
                    { label: "Lãi gộp", value: showCost ? formatVnd(dash.grossProfit) : "—" },
                    { label: "Chi phí", value: showCost ? formatVnd(dash.expenses) : "—" },
                    { label: "Lãi ròng", value: showCost ? formatVnd(dash.netProfit) : "—" },
                  ].map((step, idx, arr) => (
                    <View key={step.label} style={[styles.step, idx === arr.length - 1 && styles.stepLast]}>
                      <Text style={styles.stepLabel}>{step.label}</Text>
                      <Text style={[styles.stepVal, idx === arr.length - 1 && { color: PAL.lime }]}>{step.value}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.stockHead}>
                  <Text style={styles.h2}>Kiểm soát tồn kho</Text>
                </View>
                <View style={styles.stockLine}>
                  <Text style={styles.muted}>Mã hàng quản tồn</Text>
                  <Text style={styles.stockVal}>{dash.itemCount} mã</Text>
                </View>
                <View style={styles.stockLine}>
                  <Text style={styles.muted}>Mã hết tồn</Text>
                  <Text style={[styles.stockVal, { color: dash.outOfStockCount > 0 ? PAL.orange : PAL.txt }]}>
                    {dash.outOfStockCount} mã
                  </Text>
                </View>
                <View style={styles.stockLine}>
                  <Text style={styles.muted}>Sắp hết hàng (≤{LOW_STOCK_THRESHOLD})</Text>
                  <Text style={styles.stockVal}>{lowStockCount} mã</Text>
                </View>
                <View style={[styles.stockLine, styles.stockLineLast]}>
                  <Text style={styles.muted}>Tiền hoàn kỳ này</Text>
                  <Text style={styles.stockVal}>{formatVnd(refundedTotal)}</Text>
                </View>
                <View style={styles.stockHead}>
                  <Text style={styles.h2}>Món sắp hết</Text>
                </View>
                {lowStockItems.length === 0 ? (
                  <Text style={styles.emptyText}>Không có món sắp hết.</Text>
                ) : (
                  lowStockItems.map((p, idx, arr) => (
                    <View key={p.id} style={[styles.stockLine, idx === arr.length - 1 && styles.stockLineLast]}>
                      <Text style={styles.muted} numberOfLines={1}>{p.name}</Text>
                      <Text style={[styles.stockVal, { color: PAL.orange }]}>Còn {p.qty}</Text>
                    </View>
                  ))
                )}
              </View>

              <View style={[styles.card, styles.chartCard]}>
                <View style={styles.cardHead}>
                  <Text style={styles.h2}>{chartTitle}</Text>
                  <Text style={styles.tag}>{period.year}</Text>
                </View>
                <Text style={styles.muted}>Biểu đồ tổng quan theo kỳ</Text>
                <View style={styles.bars}>
                  {yearChart.map((bar, idx) => {
                    // Tháng đang chọn tô sáng (cột primary + nhãn primary đậm);
                    // các tháng khác mờ đi (xám muted). Khi chọn "Cả năm":
                    // không tháng nào được chọn, cả 12 cột đều primary như mẫu.
                    const isSelectedMonth = period.month !== "all" && bar.label === `T${period.month}`;
                    const dimmed = period.month !== "all" && !isSelectedMonth;
                    const ratio = bar.revenue / maxChart;
                    const h = Math.max(4, Math.round(ratio * 118));
                    return (
                      <View key={`${bar.label}-${idx}`} style={styles.barCol}>
                        <View
                          style={[styles.bar, { height: h, backgroundColor: dimmed ? PAL.dimBar : PAL.lime }]}
                        />
                        <Text
                          style={[styles.barLabel, isSelectedMonth && { color: PAL.lime, fontWeight: "800" }]}
                        >
                          {bar.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <View style={styles.stockLine}>
                  <Text style={styles.muted}>Tháng đang chọn</Text>
                  <Text style={[styles.stockVal, { color: PAL.lime }]}>{selectedLabel}</Text>
                </View>
              </View>
            </View>

            {/* Doanh thu theo mảng kinh doanh (đợt v2.0, demo): tỉ lệ %
                doanh thu thực hiện theo nhóm Sửa chữa/Phụ kiện/Bán máy. */}
            <View style={[styles.card, styles.activityCard]}>
              <View style={styles.cardHead}>
                <Text style={styles.h2}>Doanh thu theo mảng kinh doanh</Text>
                <Text style={styles.muted}>Doanh thu thực hiện · {formatVnd(dash.revenueBreakdown.total)}</Text>
              </View>
              <View style={styles.segBar}>
                {dash.revenueBreakdown.total > 0 ? (
                  <>
                    <View style={{ flex: dash.revenueBreakdown.repair, backgroundColor: PAL.lime }} />
                    <View style={{ flex: dash.revenueBreakdown.accessory, backgroundColor: PAL.yellow }} />
                    <View style={{ flex: dash.revenueBreakdown.device, backgroundColor: PAL.orange }} />
                  </>
                ) : (
                  <View style={{ flex: 1, backgroundColor: PAL.line }} />
                )}
              </View>
              {[
                { label: "Sửa chữa & Phiếu", value: dash.revenueBreakdown.repair },
                { label: "Phụ kiện", value: dash.revenueBreakdown.accessory },
                { label: "Bán máy", value: dash.revenueBreakdown.device },
              ].map((g, idx) => (
                <View key={g.label} style={[styles.stockLine, idx === 2 && styles.stockLineLast]}>
                  <Text style={styles.muted}>{g.label}</Text>
                  <Text style={styles.stockVal}>
                    {percentFromAmount(g.value, dash.revenueBreakdown.total)}% · {formatVnd(g.value)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Giao dịch gần đây */}
            <View style={[styles.card, styles.activityCard]}>
              <View style={styles.cardHead}>
                <Text style={styles.h2}>Giao dịch gần đây</Text>
                <Text style={styles.muted}>Lịch sử thu tiền mới nhất</Text>
              </View>
              {dash.recentTransactions.length === 0 ? (
                <Text style={styles.emptyText}>Chưa có giao dịch nào trong kỳ.</Text>
              ) : (
                dash.recentTransactions.slice(0, 6).map((tx) => (
                  <View key={tx.id} style={styles.txRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.txTitle} numberOfLines={1}>
                        {tx.title}
                      </Text>
                      <Text style={styles.txSub}>
                        {tx.person} · {formatDisplayDate(tx.dateYmd)} · {tx.statusLabel}
                      </Text>
                    </View>
                    <Text style={styles.tag}>{tx.kind === "sale" ? "BÁN HÀNG" : "SỬA CHỮA"}</Text>
                    <Text style={[styles.txAmt, { color: tx.amount > 0 ? PAL.lime : PAL.muted }]}>
                      {formatVnd(tx.amount)}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: "row", backgroundColor: PAL.bg },
  rootNarrow: { flexDirection: "column" },
  sidebar: {
    width: 224,
    backgroundColor: PAL.side,
    borderRightWidth: 1,
    borderRightColor: PAL.line,
    paddingTop: 22,
    paddingHorizontal: 15,
  },
  topbar: {
    backgroundColor: PAL.side,
    borderBottomWidth: 1,
    borderBottomColor: PAL.line,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  topbarNarrow: { flexDirection: "column", alignItems: "stretch", gap: 8 },
  topbarNav: { flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 8 },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 2 },
  logoBadge: { backgroundColor: PAL.red, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 11 },
  logoBadgeText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  logoText: { color: PAL.txt, fontWeight: "800", fontSize: 15, flex: 1 },
  navGroup: { color: PAL.navGroup, fontSize: 10, letterSpacing: 1.3, fontWeight: "800", paddingHorizontal: 11, marginTop: 23, marginBottom: 9 },
  navItem: { flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 9, marginVertical: 3 },
  navItemSel: { backgroundColor: PAL.selBg, borderLeftWidth: 3, borderLeftColor: PAL.lime, paddingLeft: 9 },
  navLabel: { fontSize: 12, flex: 1 },
  sideFoot: { position: "absolute", bottom: 20, left: 18, right: 18, borderTopWidth: 1, borderTopColor: PAL.line, paddingTop: 14 },
  sideFootText: { color: PAL.muted, fontSize: 10, lineHeight: 17 },
  main: { flex: 1 },
  mainContent: { flexGrow: 1 },
  inner: { maxWidth: 1500, width: "100%", alignSelf: "center", gap: 14 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 26 },
  topNarrow: { flexDirection: "column", alignItems: "flex-start", gap: 14 },
  topRightNarrow: { flexWrap: "wrap" },
  eyebrow: { color: PAL.lime, fontSize: 10, letterSpacing: 1.5, fontWeight: "800" },
  h1: { color: PAL.txt, fontSize: 27, letterSpacing: -0.8, fontWeight: "800", marginVertical: 6 },
  desc: { color: PAL.muted, fontSize: 12 },
  topRight: { flexDirection: "row", gap: 9, alignItems: "center" },
  rolePill: { borderWidth: 1, borderColor: PAL.line, backgroundColor: PAL.selBg, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  rolePillText: { color: PAL.lime, fontSize: 11, fontWeight: "700" },
  filters: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 2, marginBottom: 18, paddingRight: 8 },
  filterChip: { borderWidth: 1, borderColor: PAL.line, backgroundColor: PAL.chipBg, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  filterChipActive: { backgroundColor: _PL.selectedBg, borderColor: _PL.selectedBorder },
  filterText: { color: PAL.chipText, fontSize: 11, fontWeight: "600" },
  filterTextDark: { color: PAL.lime, fontWeight: "800" },
  centerBox: { paddingVertical: 60, alignItems: "center", gap: 10 },
  loadingText: { color: PAL.muted, fontSize: 14 },
  hero: { flexDirection: "row", gap: 14 },
  heroNarrow: { flexDirection: "column" },
  card: { backgroundColor: PAL.card, borderWidth: 1, borderColor: PAL.line, borderRadius: 15, padding: 19 },
  leadCard: { flex: 1.7, backgroundColor: PAL.lead, overflow: "hidden", position: "relative" },
  leadDeco1: { position: "absolute", width: 230, height: 230, borderWidth: 1, borderColor: PAL.deco, borderRadius: 115, right: -80, top: -100 },
  leadDeco2: { position: "absolute", width: 286, height: 286, borderWidth: 1, borderColor: PAL.line, borderRadius: 143, right: -108, top: -128 },
  balanceCard: { flex: 1, justifyContent: "space-between", gap: 10 },
  label: { color: PAL.muted, fontSize: 10, letterSpacing: 1, fontWeight: "800", textTransform: "uppercase" },
  big: { fontSize: 36, fontWeight: "800", letterSpacing: -1.5, marginVertical: 13 },
  balanceBig: { fontSize: 29, color: PAL.txt },
  balanceMicro: { gap: 2 },
  micro: { color: PAL.muted, fontSize: 11, lineHeight: 16 },
  muted: { color: PAL.muted, fontSize: 11 },
  leadFoot: { flexDirection: "row", gap: 25, marginTop: 24 },
  leadFootVal: { color: PAL.txt, fontSize: 13, fontWeight: "700", marginTop: 4 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 10 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 10, fontWeight: "600" },
  debtVal: { fontSize: 17, fontWeight: "800", marginTop: 5 },
  kpis: { flexDirection: "row", gap: 12 },
  kpisNarrow: { flexWrap: "wrap" },
  kpi: { flex: 1, padding: 15 },
  kpiHalf: { flexBasis: "46%", flexGrow: 1 },
  kpiFull: { flexBasis: "100%", flexGrow: 1 },
  kpiNum: { fontSize: 21, fontWeight: "800", marginVertical: 9 },
  lower: { flexDirection: "row", gap: 14 },
  lowerNarrow: { flexDirection: "column" },
  flowCard: { flex: 1.2, gap: 10 },
  // Làm nổi thẻ đối soát khi bấm "Báo cáo lợi nhuận" ở sidebar (tắt sau 2,5s).
  flowCardFlash: { borderColor: PAL.lime, borderWidth: 2 },
  chartCard: { flex: 0.8, gap: 10 },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  h2: { color: PAL.txt, fontSize: 14, fontWeight: "700" },
  tag: { color: PAL.tagText, backgroundColor: PAL.tagBg, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4, fontSize: 9, fontWeight: "700", overflow: "hidden" },
  flow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  step: { flex: 1, minWidth: 100, borderLeftWidth: 2, borderLeftColor: PAL.stepLine, paddingLeft: 10, gap: 7 },
  stepLast: { borderLeftColor: PAL.lime },
  stepLabel: { color: PAL.muted, fontSize: 9 },
  stepVal: { color: PAL.txt, fontSize: 12, fontWeight: "700" },
  stockHead: { marginTop: 4 },
  // Thẻ tỉ lệ nhóm (đợt v2.0): thanh 3 đoạn.
  segBar: { flexDirection: "row", height: 10, borderRadius: 999, overflow: "hidden", backgroundColor: PAL.line, marginTop: 4 },
  stockLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: PAL.line },
  stockLineLast: { borderBottomWidth: 0 },
  stockVal: { color: PAL.txt, fontSize: 12, fontWeight: "700" },
  bars: { height: 150, flexDirection: "row", alignItems: "flex-end", gap: 12, paddingTop: 10, borderBottomWidth: 1, borderBottomColor: PAL.line },
  barCol: { flex: 1, height: "100%", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: 8 },
  bar: { width: "100%", maxWidth: 24, backgroundColor: PAL.lime, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderBottomLeftRadius: 1, borderBottomRightRadius: 1 },
  barLabel: { color: PAL.muted, fontSize: 9 },
  activityCard: { gap: 0 },
  emptyText: { color: PAL.muted, fontSize: 13, paddingVertical: 8 },
  txRow: { flexDirection: "row", alignItems: "center", gap: 20, borderTopWidth: 1, borderTopColor: PAL.line, paddingVertical: 12 },
  txTitle: { color: PAL.txt, fontSize: 11, fontWeight: "700" },
  txSub: { color: PAL.muted, fontSize: 11, marginTop: 4 },
  txAmt: { fontSize: 11, fontWeight: "800" },
});
