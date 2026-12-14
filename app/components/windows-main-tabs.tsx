import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import { groupCustomers } from "@/shared/money-engine";

export type WindowsMainTab = "kho" | "giaodich" | "khach";
export type WindowsShellActive =
  | "dashboard"
  | "baocao"
  | "kho"
  | "giaodich"
  | "khach"
  | "donhang"
  | "suachua"
  | "saoluu"
  | "taikhoan"
  | null;

const TABS: Array<{ key: WindowsMainTab; label: string; route: string }> = [
  { key: "kho", label: "Kho hàng", route: "/inventory" },
  { key: "giaodich", label: "Giao dịch", route: "/(tabs)/transactions" },
  { key: "khach", label: "Khách hàng", route: "/customers" },
];

const DEFAULT_ACTION: Record<WindowsMainTab, { label: string; route: string }> = {
  kho: { label: "+ Nhập hàng", route: "/inventory?action=import" },
  giaodich: { label: "+ Tạo đơn", route: "/(tabs)/sales" },
  khach: { label: "+ Thêm khách", route: "/customers?action=add" },
};

function mainTabOf(active: WindowsShellActive): WindowsMainTab | null {
  if (active === "kho") return "kho";
  if (active === "khach") return "khach";
  if (active === "giaodich" || active === "donhang") return "giaodich";
  return null;
}

/**
 * Khung Windows theo demo tổng hợp 14/12: thanh trên (brand + 3 tab nhanh
 * Kho/Giao dịch/Khách + ADMIN + nút hành động theo tab) và sidebar trái
 * 3 nhóm Tổng quan / Quản lý cửa hàng / Hệ thống.
 * Chỉ web màn rộng + ADMIN. SALES giữ nguyên tab của họ, Android giữ nguyên.
 * View Sửa chữa trong demo KHÔNG áp: mục sidebar chỉ dẫn vào màn Sửa chữa
 * hiện tại; Bán nhanh không có trong demo nên shell không hiện sidebar ở đó.
 */
export function WindowsShell({
  active,
  actionLabel,
  onAction,
  showSidebar = true,
  children,
}: {
  active: WindowsShellActive;
  actionLabel?: string;
  onAction?: () => void;
  showSidebar?: boolean;
  children: React.ReactNode;
}) {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const { dataset } = useStore();

  const counts = useMemo(() => {
    if (!dataset) return { giaoDich: 0, kho: 0, khach: 0, suaChua: 0 };
    return {
      giaoDich: dataset.orders.length,
      kho: dataset.products.length,
      khach: groupCustomers(dataset.orders, dataset.tickets, dataset.cash).length,
      suaChua: dataset.tickets.filter((t) => t.status !== "da_tra" && t.status !== "cancelled").length,
    };
  }, [dataset]);

  if (Platform.OS !== "web" || width < 700 || !roleLoaded || !isAdmin) {
    return <>{children}</>;
  }

  const mainTab = mainTabOf(active);
  const fallback = DEFAULT_ACTION[mainTab ?? "giaodich"];
  const label = actionLabel ?? fallback.label;
  const handleAction = onAction ?? (() => router.push(fallback.route as never));

  const groups: Array<{
    title: string;
    items: Array<{ key: Exclude<WindowsShellActive, null>; label: string; route: string; badge?: string }>;
  }> = [
    {
      title: "Tổng quan",
      items: [
        { key: "dashboard", label: "Dashboard tài chính", route: "/(tabs)", badge: "Tổng" },
        { key: "giaodich", label: "Giao dịch (Đơn & Quỹ)", route: "/(tabs)/transactions", badge: String(counts.giaoDich) },
        { key: "baocao", label: "Báo cáo tài chính", route: "/(tabs)?report=profit" },
      ],
    },
    {
      title: "Quản lý cửa hàng",
      items: [
        { key: "kho", label: "Kho hàng", route: "/inventory", badge: String(counts.kho) },
        { key: "khach", label: "Khách hàng & Công nợ", route: "/customers", badge: String(counts.khach) },
        { key: "donhang", label: "Đơn hàng", route: "/(tabs)/orders" },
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
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        testID="windows-main-tabs"
        style={[styles.bar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}
      >
        <View style={styles.brandRow}>
          <View style={[styles.logoBadge, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}>
            <Text style={[styles.logoText, { color: colors.primary }]}>TM</Text>
          </View>
          <View>
            <Text style={[styles.brandTitle, { color: colors.foreground }]}>Tiệm Máy — Quản Lý Tổng Hợp</Text>
            <Text style={[styles.brandSub, { color: colors.muted }]}>
              Dashboard · Giao dịch (Đơn hàng &amp; Sổ quỹ) · Kho hàng · Khách hàng &amp; Công nợ · Sửa chữa · Sao lưu &amp; Tài khoản
            </Text>
          </View>
        </View>
        <View style={styles.barRight}>
          <View style={[styles.tabGroup, { backgroundColor: colors.surface2, borderColor: colors.border }]}>
            {TABS.map((t) => {
              const selected = mainTab === t.key;
              return (
                <Pressable
                  key={t.key}
                  testID={`windows-main-tab-${t.key}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => router.push(t.route as never)}
                  style={[
                    styles.tab,
                    selected
                      ? { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }
                      : { backgroundColor: colors.surface, borderColor: "transparent" },
                  ]}
                >
                  <Text style={[styles.tabText, { color: selected ? colors.primary : colors.foreground }]}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.adminText, { color: colors.muted }]}>
            Quản trị viên: <Text style={{ color: colors.foreground, fontWeight: "800" }}>ADMIN</Text>
          </Text>
          <Pressable
            testID="windows-main-action"
            onPress={handleAction}
            style={[styles.actionBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.actionText}>{label}</Text>
          </Pressable>
        </View>
      </View>

      <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
        {showSidebar ? (
          <View
            testID="windows-sidebar"
            style={[styles.sidebar, { backgroundColor: colors.surface2, borderRightColor: colors.border }]}
          >
            <ScrollView contentContainerStyle={styles.sidebarContent}>
              {groups.map((g) => (
                <View key={g.title} style={{ gap: 4 }}>
                  <Text style={[styles.groupTitle, { color: colors.muted }]}>{g.title.toUpperCase()}</Text>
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
                        <Text
                          numberOfLines={1}
                          style={[styles.sideLabel, { color: selected ? colors.primary : colors.foreground }]}
                        >
                          {item.label}
                        </Text>
                        {item.badge ? (
                          <Text
                            style={[
                              styles.sideBadge,
                              {
                                color: selected ? colors.primary : colors.muted,
                                backgroundColor: colors.surface,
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
            <View style={[styles.sideFoot, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.sideFootRow}>
                <Text style={[styles.sideFootTitle, { color: colors.foreground }]}>Trạng thái dữ liệu</Text>
                <Text style={[styles.okBadge, { color: colors.success, backgroundColor: colors.successSoft, borderColor: colors.success }]}>
                  Ổn định
                </Text>
              </View>
              <Text style={[styles.sideFootText, { color: colors.muted }]}>Dữ liệu thật từ máy chủ cửa hàng</Text>
              <Text style={[styles.sideFootText, { color: colors.success }]}>Tự động đồng bộ toàn app</Text>
            </View>
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      </View>
    </View>
  );
}

/** Tương thích ngược: header 3 tab cũ nay là khung Windows đầy đủ. */
export function WindowsMainTabs({
  active,
  actionLabel,
  onAction,
}: {
  active: WindowsMainTab | null;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <WindowsShell active={active} actionLabel={actionLabel} onAction={onAction} showSidebar={false}>
      <View />
    </WindowsShell>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1, minWidth: 280 },
  logoBadge: { width: 34, height: 34, borderRadius: 9, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  logoText: { fontSize: 12, fontWeight: "900" },
  brandTitle: { fontSize: 14, fontWeight: "800" },
  brandSub: { fontSize: 11, marginTop: 1 },
  barRight: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  tabGroup: { flexDirection: "row", gap: 4, padding: 4, borderWidth: 1, borderRadius: 12 },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 9, borderWidth: 1 },
  tabText: { fontSize: 12, fontWeight: "700" },
  adminText: { fontSize: 12 },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  actionText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  sidebar: { width: 240, borderRightWidth: 1, padding: 12, gap: 12 },
  sidebarContent: { gap: 18, paddingBottom: 8 },
  groupTitle: { fontSize: 10, fontWeight: "800", letterSpacing: 1, paddingHorizontal: 8, paddingBottom: 4 },
  sideItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
  },
  sideLabel: { fontSize: 12, fontWeight: "700", flex: 1 },
  sideBadge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  sideFoot: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  sideFootRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sideFootTitle: { fontSize: 11, fontWeight: "800" },
  okBadge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, borderWidth: 1, overflow: "hidden" },
  sideFootText: { fontSize: 11 },
});
