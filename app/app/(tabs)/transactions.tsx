import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";

// Màn vào chung "Giao dịch" (12/12, đợt gop-giao-dich-1212) — CHỈ điều hướng
// + giao diện, KHÔNG gộp dữ liệu, KHÔNG viết lại lõi nghiệp vụ (PROMPT gộp
// an toàn). Bấm nút là mở lại đúng route/component orders/cashbook hiện tại.
// KHÔNG làm 4 số tổng + panel gộp của mockup: tính 4 số đó cần công thức
// tiền mới, PROMPT cấm sao chép công thức tiền sang màn mới — chỉ lấy ngôn
// ngữ hình ảnh của mockup (tiêu đề, phụ đề, tab pill, thẻ chú thích).
// Quyền: dùng useIsAdmin (1 luật = 1 implementation, 08/12), không tự đọc
// lại Auth.getLocalUserInfo. Chưa đọc xong role thì chỉ hiện nút Đơn hàng;
// nút Sổ quỹ chỉ hiện khi roleLoaded && isAdmin (không lóe, không lộ SALES).
// Sổ quỹ còn được AdminOnlyGate chặn ở chính cashbook.tsx nên SALES gõ
// thẳng route vẫn không thấy số ADMIN; backend chặn vốn/lãi/số dư SALES.
// Nút "Cập nhật" đọc store (syncing/refreshState) — tách thành component
// con để lỗi store chỉ làm mất nút này (boundary fallback null), không làm
// trắng cả màn. Trước đây useStore() nằm ngay thân TransactionsScreen nên
// lỗi ở bất kỳ phần con phụ thuộc store nào cũng unmount cả màn (app chưa
// có error boundary nào). (12/12, màn Giao dịch trắng trên Android thật
// sau OTA VC40.)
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

export default function TransactionsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const showCashbook = roleLoaded && isAdmin;

  return (
    <ScreenContainer>
      <ErrorBoundary fallback={null}>
        <ToastBanner />
      </ErrorBoundary>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.foreground }]}>Giao dịch</Text>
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
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 25, fontWeight: "900" },
  subtitle: { fontSize: 13, marginTop: 3 },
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
});
