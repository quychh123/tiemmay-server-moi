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
import { SchemeColors } from "@/constants/theme";
import { useStore } from "@/lib/store-provider";
import {
  computeDebtSummary,
  formatDisplayDate,
  formatVnd,
  groupCustomers,
  matchesSearch,
} from "@/shared/money-engine";

export default function CustomersScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const { dataset } = useStore();

  const [query, setQuery] = useState("");
  const [onlyDebt, setOnlyDebt] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const allCustomers = useMemo(() => {
    if (!dataset) return [];
    return groupCustomers(dataset.orders, dataset.tickets, dataset.cash);
  }, [dataset]);

  const debtCheck = useMemo(() => {
    if (!dataset) return { engineDebt: 0, customerDebt: 0, match: true };
    const engineDebt = computeDebtSummary(dataset.orders, dataset.tickets, dataset.cash).totalDebt;
    const customerDebt = allCustomers.reduce((s, c) => s + c.debt, 0);
    return { engineDebt, customerDebt, match: engineDebt === customerDebt };
  }, [allCustomers, dataset]);

  const filtered = useMemo(() => {
    return allCustomers
      .filter((c) => (onlyDebt ? c.debt > 0 : true))
      .filter((c) => matchesSearch(`${c.name} ${c.phone} ${c.note}`, query));
  }, [allCustomers, onlyDebt, query]);

  return (
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={[styles.backBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.pageTitle, { color: colors.foreground, flex: 1 }]}>Khách hàng & Công nợ</Text>
        </View>

        <View style={[styles.heroBox, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLbl}>TỔNG KHÁCH HÀNG</Text>
            <Text style={styles.heroVal}>{allCustomers.length} khách</Text>
          </View>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <Text style={styles.heroLbl}>TỔNG CÔNG NỢ ({debtCheck.match ? "KHỚP SỔ QUỸ" : "LỆCH"})</Text>
            <Text style={[styles.heroVal, { color: debtCheck.customerDebt > 0 ? colors.warning : colors.success }]}>
              {formatVnd(debtCheck.customerDebt)}
            </Text>
          </View>
        </View>

        <View style={styles.filterRow}>
          <View style={[styles.searchBox, { flex: 1, backgroundColor: colors.surface, borderColor: colors.border }]}>
            <IconSymbol name="magnifyingglass" size={18} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm tên khách, SĐT (09xx / +84)..."
              placeholderTextColor={colors.muted}
              style={[styles.searchInput, { color: colors.foreground }]}
            />
          </View>
          <Pressable
            onPress={() => setOnlyDebt((v) => !v)}
            style={[
              styles.debtToggle,
              {
                backgroundColor: onlyDebt ? colors.warning : colors.surface,
                borderColor: onlyDebt ? colors.warning : colors.border,
              },
            ]}
          >
            <Text style={{ color: onlyDebt ? "#FFFFFF" : colors.foreground, fontSize: 12, fontWeight: "700" }}>
              Đang nợ
            </Text>
          </Pressable>
        </View>

        <View style={styles.list}>
          {filtered.map((c) => {
            const open = expandedKey === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => setExpandedKey(open ? null : c.key)}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: colors.foreground }]}>{c.name}</Text>
                    <Text style={[styles.meta, { color: colors.muted }]}>
                      {c.phone || "Không có SĐT"} · {c.purchaseCount} giao dịch · Gần nhất {formatDisplayDate(c.lastDate)}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={[styles.paidAmt, { color: colors.success }]}>{formatVnd(c.totalPaid)}</Text>
                    {c.debt > 0 ? (
                      <Text style={{ color: colors.warning, fontSize: 12, fontWeight: "700" }}>
                        Nợ {formatVnd(c.debt)}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {open && c.lines.length > 0 ? (
                  <View style={[styles.historyBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    {c.lines.map((line) => (
                      <View key={line.id} style={styles.historyRow}>
                        <Text style={[styles.historyText, { color: colors.foreground }]}>
                          {formatDisplayDate(line.date)} · {line.label}
                        </Text>
                        <Text style={[styles.historyAmt, { color: colors.foreground }]}>
                          {formatVnd(line.amount)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 12 },
  containerWide: { maxWidth: 1120, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 21, fontWeight: "800" },
  heroBox: { flexDirection: "row", borderRadius: 14, padding: 16 },
  heroLbl: { color: SchemeColors.light.muted, fontSize: 10, fontWeight: "700" },
  heroVal: { color: SchemeColors.light.foreground, fontSize: 19, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  filterRow: { flexDirection: "row", gap: 8 },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 42, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  debtToggle: { paddingHorizontal: 14, height: 42, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  list: { gap: 10 },
  card: { borderWidth: 1, borderRadius: 12, padding: 13, gap: 10 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  name: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 12, marginTop: 3 },
  paidAmt: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  historyBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
  historyRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  historyText: { fontSize: 12, flex: 1 },
  historyAmt: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
