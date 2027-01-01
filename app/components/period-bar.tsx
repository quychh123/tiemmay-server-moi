import React, { useEffect, useRef, useState } from "react";
import { GlassPressable as Pressable, GlassSegmented } from "@/components/liquid-glass";
import { OBSIDIAN } from "@/lib/obsidian";
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore, useStoreData } from "@/lib/store-provider";
import { DEMO_MOTION } from "@/lib/motion";
import { useThemeContextOptional } from "@/lib/theme-context";
import {
  availableFilterYears,
  currentWeekOfMonth,
  todayYmd,
  weeksOfMonth,
  type PeriodFilter,
  type WeekRange,
} from "@/shared/money-engine";

/** Tuần mặc định cho (năm, tháng): tuần chứa hôm nay, không thì tuần đầu tháng. */
function defaultWeekFor(year: number, month: number): WeekRange {
  return currentWeekOfMonth(year, month, todayYmd()) ?? weeksOfMonth(year, month)[0];
}

/**
 * Đổi kỳ giữ đúng mode tuần (đợt v2.0): "Toàn năm" thì bỏ mode tuần; đang ở
 * mode tuần mà đổi năm/tháng thì tính lại tuần mặc định của (năm, tháng)
 * mới; còn lại giữ nguyên kỳ mới. Dùng chung PeriodBar + WebFilter.
 */
export function changePeriodKeepingWeek(current: PeriodFilter, next: PeriodFilter): PeriodFilter {
  if (next.month === "all") return { year: next.year, month: "all" };
  if (current.mode === "week") {
    const w = defaultWeekFor(next.year, next.month);
    return { year: next.year, month: next.month, mode: "week", weekStart: w.start, weekEnd: w.end };
  }
  return next;
}

/**
 * Hàng toggle [Tháng | Tuần] + chip tuần (đợt v2.0, lọc Tháng/Tuần 13/12).
 * Dùng chung cho PeriodBar (Android/Sổ quỹ/Tổng quan Android) và Dashboard
 * web (WebFilter có hàng năm/tháng riêng). Tuần = Thứ 2–CN trong tháng đang
 * chọn, cắt gọn trong tháng; "Toàn năm" thì không có chế độ tuần.
 */
export function WeekModeRow({
  activeColor,
  inactiveBg,
  inactiveText,
  inactiveBorder,
  variant,
  compact,
  weekChipsVisible = true,
}: {
  activeColor?: string;
  inactiveBg?: string;
  inactiveText?: string;
  inactiveBorder?: string;
  /** "liquid": áo Liquid Glass toàn app Android (segmented vàng, kính trong). */
  variant?: "liquid";
  /** Gọn trong hàng đầu thẻ kỳ (2 hàng chính), tuần hiện hàng chip dưới. */
  compact?: boolean;
  /** PeriodBar thu gọn: chip tuần chỉ hiện khi mở Đổi kỳ (mặc định hiện). */
  weekChipsVisible?: boolean;
}) {
  const colors = useColors();
  const { period, setPeriod } = useStore();
  const isWeek = period.mode === "week";
  const monthIsAll = period.month === "all";
  const weeks = period.month === "all" ? [] : weeksOfMonth(period.year, period.month);
  // Đợt 3 tab Windows 14/12: chọn = xanh nhạt #EFF6FF, chữ #1D4ED8 (activeColor giữ tương thích, không còn nền đặc/gần đen).
  const liquid = variant === "liquid";
  const activeBg = liquid ? OBSIDIAN.fchipOn : colors.selectedBg;
  const activeText = liquid ? OBSIDIAN.ink : colors.primary;
  const activeBorder = liquid ? "transparent" : colors.selectedBorder;
  const inactiveBgColor = liquid ? "transparent" : (inactiveBg ?? colors.surface);
  const inactiveTextColor = liquid ? OBSIDIAN.secondary : (inactiveText ?? colors.foreground);
  const inactiveBorderColor = liquid ? OBSIDIAN.fchipRim : (inactiveBorder ?? colors.border);

  const toWeek = () => {
    if (period.month === "all") return;
    const w = defaultWeekFor(period.year, period.month);
    setPeriod({ year: period.year, month: period.month, mode: "week", weekStart: w.start, weekEnd: w.end });
  };
  const toMonth = () => setPeriod({ year: period.year, month: period.month });

  return (
    <View style={[styles.modeWrap, compact && styles.modeWrapCompact]}>
      {liquid ? (
        <GlassSegmented
          glassLens
          style={{ flex: 1, minHeight: 48 }}
          testID="period-mode-segmented"
          value={isWeek ? "week" : "month"}
          onChange={(key) => (key === "week" ? toWeek() : toMonth())}
          options={[
            { key: "month", label: "Tháng này", testID: "period-mode-month" },
            { key: "week", label: "Tuần này", disabled: monthIsAll, testID: "period-mode-week" },
          ]}
        />
      ) : (
      <View style={styles.modeRow}>
        <Pressable onPress={toMonth} style={[styles.modeChip, { backgroundColor: !isWeek ? activeBg : inactiveBgColor, borderColor: !isWeek ? activeBorder : inactiveBorderColor }]}>
          <Text style={[styles.modeChipText, { color: !isWeek ? activeText : inactiveTextColor }]}>Tháng</Text>
        </Pressable>
        <Pressable onPress={toWeek} disabled={monthIsAll} style={[styles.modeChip, { backgroundColor: isWeek ? activeBg : inactiveBgColor, borderColor: isWeek ? activeBorder : inactiveBorderColor, opacity: monthIsAll ? 0.45 : 1 }]}>
          <Text style={[styles.modeChipText, { color: isWeek ? activeText : inactiveTextColor }]}>Tuần</Text>
        </Pressable>
      </View>
      )}
        {isWeek && !monthIsAll && !compact ? (
          <Text style={[styles.modeHint, { color: liquid ? OBSIDIAN.secondary : colors.muted }]}>Tuần Thứ 2 – Chủ nhật trong tháng</Text>
        ) : null}
      {isWeek && !monthIsAll && weekChipsVisible ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {weeks.map((w) => {
            const active = period.weekStart === w.start;
            return (
              <Pressable
                key={w.start}
                onPress={() =>
                  setPeriod({
                    year: period.year,
                    month: period.month,
                    mode: "week",
                    weekStart: w.start,
                    weekEnd: w.end,
                  })
                }
                style={[
                  styles.chip,
                  liquid && styles.chipLiquid,
                  {
                    backgroundColor: active ? activeBg : inactiveBgColor,
                    borderColor: active ? activeBorder : inactiveBorderColor,
                  },
                ]}
              >
                <Text style={[styles.chipText, liquid && styles.chipTextLiquid, { color: active ? activeText : inactiveTextColor }]}>
                  {w.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

// activeColor: màu nút đang chọn — mặc định tông app (chip năm dùng
// colors.foreground, chip tháng dùng colors.primary); Dashboard Android
// truyền colors.primary để khớp tông demo (chữ trắng trên nền V45).
// inactiveBg/inactiveText/inactiveBorder: màu chip KHÔNG chọn — mặc định
// tông app (colors.surface/foreground/border). Dashboard Android truyền
// màu theo token theme (nền surface, chữ muted, viền border).
// (Trước đợt đồng đều tông 12/12: theme theo máy nên máy ở theme sáng
// chip mặc định sẽ trắng chói trên nền tối của Dashboard — bắt được ở
// probe Chrome headless 12/12; nay theme đã là 1 tông duy nhất nên
// không còn trường hợp đó.)
export function PeriodBar({
  activeColor,
  inactiveBg,
  inactiveText,
  inactiveBorder,
  variant,
}: {
  activeColor?: string;
  inactiveBg?: string;
  inactiveText?: string;
  inactiveBorder?: string;
  /** "liquid": áo Liquid Glass Dashboard Android, chỉ route Tổng quan. */
  variant?: "liquid";
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const { dataset, period, setPeriod } = useStore();
  const years = availableFilterYears(dataset?.orders ?? [], dataset?.cash ?? []);
  const liquid = variant === "liquid";
  // Checker 15/12: kỳ gọn như demo — mặc định 1 hàng (seg Tháng/Tuần +
  // badge kỳ), hàng chips Năm/Toàn năm/Thg thu trong badge, bấm badge mới
  // mở để đổi năm/tháng. Không mất chức năng chọn kỳ.
  const [expanded, setExpanded] = useState(false);
  const chipsRef = useRef<any>(null);
  useEffect(() => {
    if (expanded && period.month !== "all") {
      const x = Math.max(0, (period.month + 1) * 62 - 120);
      const id = setTimeout(() => chipsRef.current?.scrollTo({ x, animated: false }), 50);
      return () => clearTimeout(id);
    }
  }, [expanded, period.month]);
  const activeBg = liquid ? OBSIDIAN.fchipOn : colors.selectedBg;
  const activeText = liquid ? OBSIDIAN.ink : colors.primary;
  const activeBorder = liquid ? "transparent" : colors.selectedBorder;
  const inactiveBgColor = liquid ? "transparent" : (inactiveBg ?? colors.surface);
  const inactiveTextColor = liquid ? OBSIDIAN.secondary : (inactiveText ?? colors.foreground);
  const inactiveBorderColor = liquid ? OBSIDIAN.fchipRim : (inactiveBorder ?? colors.border);

  // Đợt v2.0 (lọc Tháng/Tuần): đang ở mode tuần mà đổi năm/tháng thì tính
  // lại tuần mặc định của (năm, tháng) mới; "Toàn năm" thì bỏ mode tuần.
  const changePeriod = (next: PeriodFilter) => setPeriod(changePeriodKeepingWeek(period, next));

  // Windows ADMIN màn rộng đã có thẻ lọc kỳ trong WindowsShell theo demo
  // mới; PeriodBar này chỉ còn cho Android/SALES/màn hẹp, tránh 2 bộ lọc.
  if (Platform.OS === "web" && width >= 700 && roleLoaded && isAdmin) return null;

  // Demo Android 14/12: thẻ lọc kỳ gọn "Kỳ dữ liệu" + badge kỳ đang chọn,
  // pill tháng; giữ Năm/Toàn năm/12 tháng/Tuần thật bên trong thẻ.
  const periodBadge =
    period.month === "all"
      ? `Toàn năm ${period.year}`
      : `Tháng ${period.month} / ${period.year}${period.mode === "week" ? " · Tuần" : ""}`;

  return (
    <View
      testID="period-bar"
      style={[
        styles.wrap,
        liquid
          ? { backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0, paddingVertical: 0 }
          : { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={[styles.periodHead, liquid && styles.liquidHeadRow]}>
        {liquid ? null : (
          <Text style={[styles.periodEyebrow, { color: colors.muted }]}>Kỳ dữ liệu</Text>
        )}
        {liquid ? (
          <WeekModeRow variant="liquid" compact weekChipsVisible={expanded} />
        ) : (
          <WeekModeRow
            compact
            weekChipsVisible={expanded}
            variant={variant}
            activeColor={activeColor}
            inactiveBg={inactiveBg}
            inactiveText={inactiveText}
            inactiveBorder={inactiveBorder}
          />
        )}
        <Pressable
          testID="period-toggle"
          accessibilityRole="button"
          accessibilityLabel={`Kỳ đang chọn ${periodBadge}. Bấm để ${expanded ? "thu gọn" : "đổi năm tháng"}`}
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((v) => !v)}
          style={[
            styles.periodBadge,
            liquid
              ? { backgroundColor: OBSIDIAN.chip, borderColor: OBSIDIAN.rim, alignSelf: "flex-end", marginTop: 0, minHeight: 48, justifyContent: "center", paddingHorizontal: 14 }
              : { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder, flexShrink: 0 },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[styles.periodBadgeText, { color: liquid ? OBSIDIAN.secondary : colors.primary }]}
          >
            {periodBadge} {expanded ? "▴" : "▾"}
          </Text>
        </Pressable>
      </View>
      {expanded ? (
      <ScrollView ref={chipsRef} testID="period-chips" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {years.map((y) => {
          const active = period.year === y;
          return (
            <Pressable
              key={y}
              onPress={() => changePeriod({ ...period, year: y })}
              style={[
                styles.chip,
                liquid && styles.chipLiquid,
                {
                  backgroundColor: active ? activeBg : inactiveBgColor,
                  borderColor: active ? activeBorder : inactiveBorderColor,
                },
              ]}
            >
              <Text style={[styles.chipText, liquid && styles.chipTextLiquid, { color: active ? activeText : inactiveTextColor }]}>
                Năm {y}
              </Text>
            </Pressable>
          );
        })}

        <View style={[styles.sep, { backgroundColor: inactiveBorderColor }]} />

        <Pressable
          onPress={() => changePeriod({ ...period, month: "all" })}
          style={[
            styles.chip,
            liquid && styles.chipLiquid,
            {
              backgroundColor: period.month === "all" ? activeBg : inactiveBgColor,
              borderColor: period.month === "all" ? activeBorder : inactiveBorderColor,
            },
          ]}
        >
          <Text
            style={[
              styles.chipText,
              liquid && styles.chipTextLiquid,
              { color: period.month === "all" ? activeText : inactiveTextColor },
            ]}
          >
            Toàn năm
          </Text>
        </Pressable>

        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
          const active = period.month === m;
          return (
            <Pressable
              key={m}
              onPress={() => changePeriod({ ...period, month: m })}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? activeBg : inactiveBgColor,
                  borderColor: active ? activeBorder : inactiveBorderColor,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? activeText : inactiveTextColor }]}>
                Thg {m}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      ) : null}
    </View>
  );
}

export function ToastBanner() {
  const colors = useColors();
  const { toast, clearToast } = useStoreData();
  const reducedMotion = useThemeContextOptional()?.reducedMotion ?? false;
  // Demo toast: trượt translateY(-12px)->0 + opacity .35s. Toast nổi
  // absolute nên transform không đẩy layout màn dưới (checker 16/12).
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!toast) return;
    if (reducedMotion) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: DEMO_MOTION.toastMs,
      easing: Easing.bezier(...DEMO_MOTION.easeOut),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [toast, progress, reducedMotion]);
  const { width } = useWindowDimensions();
  if (!toast) return null;

  const bg =
    toast.type === "success"
      ? colors.success
      : toast.type === "error"
        ? colors.error
         : colors.primary;
  const phoneDark = colors.foreground === "#0A0B0F";
  const isWindows = Platform.OS === "web" && width >= 700;
  // Windows V45 toast demo: goc phai-duoi tren dock, nen #262733 bo 14,
  // vien trai 4px theo loai, truot tu phai .25s. Phone giu nguyen.
  const toastEdge = toast.type === "success" ? "#2ECC85" : toast.type === "error" ? "#FF5C5C" : "#F6A21E";
  return (
    <Animated.View
      testID="toast-banner"
      style={[
        styles.toastWrap,
        isWindows ? ({ position: "fixed", left: "auto", right: 26, bottom: 104, top: "auto", alignItems: "flex-end" } as never) : null,
        {
          opacity: progress,
          transform: [
            isWindows
              ? { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }
              : { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [DEMO_MOTION.toastShiftPx, 0] }) },
          ],
        },
      ]}
    >
      <Pressable onPress={clearToast} style={[styles.toast, isWindows
        ? { backgroundColor: "#262733", borderWidth: 1, borderColor: "rgba(255,255,255,0.16)", borderLeftWidth: 4, borderLeftColor: toastEdge, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 12, maxWidth: 380 }
        : { backgroundColor: phoneDark ? OBSIDIAN.toast : bg, ...(phoneDark ? { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10, alignSelf: "center" } : null) }]}>
        <Text style={[styles.toastText, phoneDark && !isWindows && { color: OBSIDIAN.onCta }, isWindows && { color: "#F5F5F7", fontSize: 13, lineHeight: 19 }]}>{toast.text}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Khong margin doc: container cua cac man da co gap rieng (Dashboard 14,
  // So quy 12); margin 6 lam khoang cach quanh chip thanh 20/18, lech voi
  // cac hang khac trong cung man.
  wrap: { marginVertical: 0, borderWidth: 1, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 7 },
  periodHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 5 },
  liquidHeadRow: { marginBottom: 6, alignItems: "stretch", flexDirection: "column", gap: 8 },
  modeWrapCompact: { marginTop: 0, gap: 6, flex: 1, minWidth: 0 },
  periodEyebrow: { fontSize: 10, fontWeight: "500", textTransform: "uppercase", letterSpacing: 0.8 },
  periodBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  periodBadgeText: { fontSize: 11, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 11, fontWeight: "600" },
  // Hàng năm/tháng/tuần gọn demo 5.0: chip thấp, không thẻ dày 2 hàng.
  chipLiquid: { paddingHorizontal: 14, minHeight: 48, justifyContent: "center" },
  chipTextLiquid: { fontSize: 13, fontWeight: "600" },
  sep: { width: 1, height: 18, marginHorizontal: 4 },
  // Hàng toggle Tháng/Tuần (đợt v2.0).
  modeWrap: { marginTop: 6, gap: 5 },
  modeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  modeChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  modeChipText: { fontSize: 11, fontWeight: "700" },
  modeHint: { fontSize: 11, marginLeft: 2 },
  toastWrap: {
    // Đợt 3 tab Windows 14/12: toast NỔI trên nội dung (không nằm đầu trang
    // ngoài tầm nhìn khi đang cuộn ở giỏ/modal như trước).
    position: "absolute",
    top: 8,
    left: 16,
    right: 16,
    zIndex: 9999,
    // Wrapper trong suot: elevation 0 (nen mo + elevation = khoi
    // trang/ghost), xep lop bang zIndex 9999 o tren.
    shadowColor: "rgba(0,0,0,0)",
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  toast: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  toastText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
});
