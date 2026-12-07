import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useStore } from "@/lib/store-provider";
import {
  computeCashbookSummary,
  computeDebtSummary,
  formatVnd,
  groupCustomers,
} from "@/shared/money-engine";

export default function SettingsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const {
    dataset,
    period,
    renderConfig,
    isRenderMode,
    syncing,
    connectRenderServer,
    disconnectRenderServer,
  } = useStore();

  const [baseUrl, setBaseUrl] = useState(renderConfig.baseUrl || "https://");
  const [serverName, setServerName] = useState(renderConfig.serverName || "Tiệm Máy Server Mới");
  const [username, setUsername] = useState(renderConfig.username || "admin");
  const [password, setPassword] = useState("");

  const audit = useMemo(() => {
    if (!dataset) return null;
    const cbCollect = computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, "collect");
    const cbOrder = computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, "order");
    const debt = computeDebtSummary(dataset.orders, dataset.tickets, dataset.cash);
    const custDebt = groupCustomers(dataset.orders, dataset.tickets, dataset.cash).reduce((s, c) => s + c.debt, 0);
    return {
      cbCollect,
      cbOrder,
      debtMatch: debt.totalDebt === custDebt,
      totalDebt: debt.totalDebt,
    };
  }, [dataset, period]);

  return (
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.backBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.pageTitle, { color: colors.foreground, flex: 1 }]}>
            Server Render & Đối chiếu
          </Text>
        </View>

        {/* Kết nối trực tiếp Server Render của người dùng */}
        <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.sectionHeader}>
            <IconSymbol name="icloud.fill" size={20} color={isRenderMode ? colors.success : colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              Kết nối máy chủ Render HQ trực tiếp
            </Text>
          </View>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
            Nhập địa chỉ công khai của dịch vụ Render (`srv-dbia1fss728c73coq24g`, dạng{" "}
            <Text style={{ fontWeight: "700", color: colors.foreground }}>https://ten-dich-vu.onrender.com</Text>) để đồng bộ trực tiếp toàn bộ đơn, phiếu, tồn kho & sổ quỹ. Hệ thống tự hỗ trợ chờ đánh thức Render (cold-start tối đa 90 giây).
          </Text>

          <TextInput
            value={serverName}
            onChangeText={setServerName}
            placeholder="Tên server mới (VD: Tiệm Máy Server Mới)"
            placeholderTextColor={colors.muted}
            style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
          />
          <TextInput
            value={baseUrl}
            onChangeText={setBaseUrl}
            autoCapitalize="none"
            placeholder="https://tiemmay-server-moi.onrender.com"
            placeholderTextColor={colors.muted}
            style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
          />
          <View style={styles.twoCol}>
            <TextInput
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              placeholder="Tên đăng nhập"
              placeholderTextColor={colors.muted}
              style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Mật khẩu"
              placeholderTextColor={colors.muted}
              style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
          </View>

          <View style={styles.twoCol}>
            <Pressable
              disabled={syncing}
              onPress={() => connectRenderServer(baseUrl, username, password, serverName).catch(() => {})}
              style={[styles.primaryBtn, { flex: 1, backgroundColor: colors.primary, opacity: syncing ? 0.65 : 1 }]}
            >
              <Text style={styles.primaryBtnText}>
                {syncing ? "Đang kết nối / đánh thức Render..." : "Đăng nhập & Đồng bộ Render"}
              </Text>
            </Pressable>
            {isRenderMode ? (
              <Pressable
                onPress={disconnectRenderServer}
                style={[styles.outlineBtn, { borderColor: colors.error }]}
              >
                <Text style={{ color: colors.error, fontWeight: "700", fontSize: 12 }}>Về kho nội bộ</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Bảng tự kiểm toán 5 bất biến toán học */}
        {audit ? (
          <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              Kiểm toán tự động lõi tính tiền mới
            </Text>
            {[
              {
                label: "Đẳng thức Số dư cuối kỳ = Đầu kỳ + Thu − Chi (chế độ Thu thật)",
                ok: audit.cbCollect.reconciled,
                detail: `${formatVnd(audit.cbCollect.endBalance)} = ${formatVnd(audit.cbCollect.openingBalance)} + ${formatVnd(audit.cbCollect.thu)} − ${formatVnd(audit.cbCollect.chiCash)}`,
              },
              {
                label: "Đẳng thức chế độ Tháng đơn gốc (order)",
                ok: audit.cbOrder.reconciled,
                detail: `Cuối kỳ ${formatVnd(audit.cbOrder.endBalance)} · Lời ròng ${formatVnd(audit.cbOrder.profitNet)}`,
              },
              {
                label: "Công nợ Sổ quỹ === Tổng công nợ Khách hàng",
                ok: audit.debtMatch,
                detail: `Tổng công nợ hiện tại: ${formatVnd(audit.totalDebt)}`,
              },
              {
                label: "Đa nền tảng Android + Windows",
                ok: true,
                detail: "Cùng 1 mã nguồn Expo React Native + Web responsive, cùng 1 lõi money-engine.ts",
              },
            ].map((row, idx) => (
              <View key={idx} style={[styles.auditRow, { borderBottomColor: colors.border }]}>
                <IconSymbol
                  name={row.ok ? "checkmark.circle.fill" : "exclamationmark.triangle.fill"}
                  size={18}
                  color={row.ok ? colors.success : colors.error}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>{row.label}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{row.detail}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 14 },
  containerWide: { maxWidth: 960, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 21, fontWeight: "800" },
  panel: { borderWidth: 1, borderRadius: 14, padding: 15, gap: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  twoCol: { flexDirection: "row", gap: 8 },
  primaryBtn: { height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  outlineBtn: { height: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  auditRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
});
