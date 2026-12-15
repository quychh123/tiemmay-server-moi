import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import {
  availableFilterYears,
  groupCustomers,
  summarizeTransactionsHub,
  weeksOfMonth,
  type PeriodFilter,
} from "@/shared/money-engine";

export type WindowsShellActive =
  | "dashboard"
  | "kho"
  | "giaodich"
  | "khach"
  | "suachua"
  | "saoluu"
  | "taikhoan"
  | null;

function WindowsPeriodFilter() {
  const colors = useColors();
  const { dataset, period, setPeriod } = useStore();
  const [weekIntent, setWeekIntent] = useState(period.mode === "week");
  useEffect(() => {
    if (period.mode === "week") setWeekIntent(true);
  }, [period.mode]);

  const years = availableFilterYears(dataset?.orders ?? [], dataset?.cash ?? []);
  const weeks = period.month === "all" ? [] : weeksOfMonth(period.year, period.month);
  const selectedWeekIndex = period.mode === "week" ? weeks.findIndex((w) => w.start === period.weekStart) : -1;
  const periodLabel =
    period.month === "all"
      ? `Cả năm / ${period.year}`
      : `Tháng ${period.month} / ${period.year}${selectedWeekIndex >= 0 ? ` · Tuần W${selectedWeekIndex + 1}` : ""}`;

  const applyPeriod = (next: PeriodFilter) => {
    if (next.month === "all") {
      setPeriod({ year: next.year, month: "all" });
      return;
    }
    if (weekIntent && selectedWeekIndex >= 0) {
      const nextWeeks = weeksOfMonth(next.year, next.month);
      const w = nextWeeks[Math.min(selectedWeekIndex, nextWeeks.length - 1)];
      setPeriod({ year: next.year, month: next.month, mode: "week", weekStart: w.start, weekEnd: w.end });
      return;
    }
    setPeriod({ year: next.year, month: next.month });
  };

  const pill = (label: string, active: boolean, onPress: () => void, testID?: string, disabled = false) => (
    <Pressable
      key={label}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.pill,
        {
          backgroundColor: active ? colors.selectedBg : colors.surface,
          borderColor: active ? colors.selectedBorder : colors.border,
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      <Text style={[styles.pillText, { color: active ? colors.primary : colors.foreground }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View
      testID="windows-period-filter"
      style={[styles.periodCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.periodTop}>
        <View style={styles.periodControls}>
          <Text style={[styles.periodLabel, { color: colors.foreground }]}>Kỳ dữ liệu:</Text>
          {years.map((y) =>
            pill(`Năm ${y}`, period.year === y, () => applyPeriod({ ...period, year: y }), `windows-period-year-${y}`),
          )}
          {pill(
            "Tháng",
            !weekIntent,
            () => {
              setWeekIntent(false);
              if (period.month !== "all") setPeriod({ year: period.year, month: period.month });
            },
            "windows-period-month-mode",
          )}
          {pill(
            "Tuần",
            weekIntent,
            () => {
              if (period.month === "all") return;
              setWeekIntent(true);
            },
            "windows-period-week-mode",
            period.month === "all",
          )}
          {weekIntent && period.month !== "all" ? (
            <View style={styles.weekRow}>
              {pill(
                "Tất cả",
                selectedWeekIndex < 0,
                () => setPeriod({ year: period.year, month: period.month }),
                "windows-period-week-all",
              )}
              {weeks.map((w, i) =>
                pill(
                  `W${i + 1}`,
                  selectedWeekIndex === i,
                  () =>
                    setPeriod({
                      year: period.year,
                      month: period.month,
                      mode: "week",
                      weekStart: w.start,
                      weekEnd: w.end,
                    }),
                  `windows-period-week-${i + 1}`,
                ),
              )}
            </View>
          ) : null}
        </View>
        <Text
          style={[
            styles.periodBadge,
            { color: colors.primary, backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder },
          ]}
        >
          {periodLabel}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthRow}>
        {pill("Cả năm", period.month === "all", () => applyPeriod({ ...period, month: "all" }), "windows-period-all-year")}
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) =>
          pill(`T${m}`, period.month === m, () => applyPeriod({ ...period, month: m }), `windows-period-month-${m}`),
        )}
      </ScrollView>
    </View>
  );
}

/**
 * Khung Windows áp nguyên demo tổng hợp mới 14/12: sidebar 7 mục / 3 nhóm
 * + thẻ ADMIN dưới sidebar + thẻ lọc kỳ trên nội dung. Không thanh trên,
 * không tab nhanh, không nút hành động theo tab của bản 1356.
 * Chỉ web màn rộng + ADMIN; SALES/Android giữ điều hướng hiện tại.
 */
export function WindowsShell({
  active,
  showPeriod = true,
  children,
}: {
  active: WindowsShellActive;
  showPeriod?: boolean;
  children: React.ReactNode;
}) {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const { dataset, period, cashbookMode } = useStore();

  const counts = useMemo(() => {
    if (!dataset) return { giaoDich: 0, kho: 0, khach: 0, suaChua: 0 };
    const hub = summarizeTransactionsHub(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode);
    return {
      giaoDich: hub.orderCount + hub.cashCount,
      kho: dataset.products.filter((p) => p.kind !== "cuong_luc").length,
      khach: groupCustomers(dataset.orders, dataset.tickets, dataset.cash).length,
      suaChua: dataset.tickets.length,
    };
  }, [cashbookMode, dataset, period]);

  if (Platform.OS !== "web" || width < 700 || !roleLoaded || !isAdmin) {
    return <>{children}</>;
  }

  const groups: Array<{
    title: string;
    items: Array<{ key: Exclude<WindowsShellActive, null>; label: string; route: string; badge?: string }>;
  }> = [
    {
      title: "Tổng quan",
      items: [
        { key: "dashboard", label: "Dashboard tài chính", route: "/(tabs)", badge: "Tổng" },
        { key: "giaodich", label: "Giao dịch (Đơn & Quỹ)", route: "/(tabs)/transactions", badge: String(counts.giaoDich) },
      ],
    },
    {
      title: "Quản lý cửa hàng",
      items: [
        { key: "kho", label: "Kho hàng", route: "/inventory", badge: String(counts.kho) },
        { key: "khach", label: "Khách hàng & Công nợ", route: "/customers", badge: String(counts.khach) },
        { key: "suachua", label: "Sửa chữa & Phiếu", route: "/(tabs)/repairs", badge: String(counts.suaChua) },
      ],
    },
    {
      title: "Hệ thống",
      items: [
        { key: "saoluu", label: "Sao lưu & Khôi phục", route: "/backup" },
        { key: "taikhoan", label: "Tài khoản & Phân quyền", route: "/accounts" },
      ],
    },
  ];

  return (
    <View testID="windows-shell" style={[styles.shell, { backgroundColor: colors.background }]}>
      <View testID="windows-sidebar" style={[styles.sidebar, { backgroundColor: colors.surface, borderRightColor: colors.border }]}>
        <ScrollView contentContainerStyle={styles.sidebarContent}>
          {groups.map((g) => (
            <View key={g.title}>
              <Text style={[styles.groupTitle, { color: colors.muted }]}>{g.title}</Text>
              {g.items.map((item) => {
                const selected = active === item.key;
                return (
                  <Pressable
                    key={item.key}
                    testID={`windows-side-${item.key}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => router.push(item.route as never)}
                    style={[
                      styles.sideItem,
                      selected
                        ? { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }
                        : { backgroundColor: "transparent", borderColor: "transparent" },
                    ]}
                  >
                    <Text numberOfLines={1} style={[styles.sideLabel, { color: selected ? colors.primary : colors.foreground }]}>
                      {item.label}
                    </Text>
                    {item.badge ? (
                      <Text
                        style={[
                          styles.sideBadge,
                          {
                            color: selected ? colors.primary : colors.muted,
                            backgroundColor: selected ? colors.surface : colors.surface2,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        {item.badge}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
        <View style={[styles.adminCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.adminRow}>
            <Text style={[styles.adminTitle, { color: colors.foreground }]}>Quản trị viên: ADMIN</Text>
            <Text style={[styles.okBadge, { color: colors.success, backgroundColor: colors.successSoft, borderColor: colors.success }]}>
              Ổn định
            </Text>
          </View>
          <Text style={[styles.adminSub, { color: colors.muted }]}>Dữ liệu thật từ máy chủ cửa hàng</Text>
        </View>
      </View>
      <View style={styles.main}>
        {showPeriod ? (
          <View style={styles.periodWrap}>
            <WindowsPeriodFilter />
          </View>
        ) : null}
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, flexDirection: "row", minHeight: 0 },
  sidebar: { width: 242, flexShrink: 0, borderRightWidth: 1, padding: 12, justifyContent: "space-between", gap: 12 },
  sidebarContent: { paddingBottom: 8 },
  groupTitle: { fontSize: 10.5, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.5, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 5 },
  sideItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 11, borderWidth: 1, marginBottom: 3 },
  sideLabel: { fontSize: 13, fontWeight: "600", flex: 1 },
  sideBadge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, borderWidth: 1, overflow: "hidden", fontVariant: ["tabular-nums"] },
  adminCard: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, gap: 3 },
  adminRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  adminTitle: { fontSize: 12, fontWeight: "700" },
  okBadge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  adminSub: { fontSize: 12 },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  periodWrap: { paddingHorizontal: 22, paddingTop: 18 },
  periodCard: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15, gap: 10 },
  periodTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 },
  periodControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, flex: 1 },
  periodLabel: { fontSize: 12.5, fontWeight: "700" },
  weekRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
  pill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  pillText: { fontSize: 12, fontWeight: "600" },
  periodBadge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 },
});
