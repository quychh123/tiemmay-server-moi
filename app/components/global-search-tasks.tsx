import { useRouter } from "expo-router";
import { OBSIDIAN } from "@/lib/obsidian";
import React, { useMemo, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { GlassMaterialize, GlassPressable as Pressable } from "@/components/liquid-glass";
import { SquircleIcon } from "@/components/squircle-icon";
import { useColors } from "@/hooks/use-colors";
import { useStoreData } from "@/lib/store-provider";
import { buildDebtTaskRows, formatVnd, isInventoryVisible } from "@/shared/money-engine";

/** Tìm kiếm toàn cục + Việc cần làm (demo Android 5.0 / Vitrea bổ sung
 * 15/12): dữ liệu thật từ dataset, bấm kết quả đi đúng màn thật. */
export function GlobalSearchTasks({ compact = false, hideSearchButton = false }: { compact?: boolean; hideSearchButton?: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const { dataset } = useStoreData();
  const [mode, setMode] = useState<null | "search" | "tasks">(null);
  const [query, setQuery] = useState("");

  const tasks = useMemo(() => {
    if (!dataset) return [];
    const out: Array<{ id: string; title: string; sub: string; route: string }> = [];
    // Chờ lấy máy chưa phải nợ (luật 11/12) — chỉ là việc cần làm.
    for (const t of dataset.tickets) {
      if (t.status === "sua_xong") out.push({ id: `w-${t.id}`, title: `${t.customerName} · ${t.model}`, sub: "Sửa xong, chờ khách lấy máy", route: "/(tabs)/repairs" });
    }
    // Nợ thật: logic chung money-engine (cùng Dashboard/Sổ quỹ/Khách nợ) —
    // không tự tính price − cash ở đây (lỗi nợ giả ảnh 15/12: phiếu thu đủ
    // ở đơn link / data cũ đã thu vẫn hiện nợ đủ giá, trùng phiếu↔đơn).
    for (const r of buildDebtTaskRows(dataset.orders, dataset.tickets, dataset.cash)) {
      out.push({
        id: r.id,
        title: `${r.customerName} · còn nợ ${formatVnd(r.amount)}`,
        sub: r.kind === "ticket" ? r.sub : `Đơn ${r.sub}`,
        route: r.kind === "ticket" ? "/(tabs)/customers" : "/(tabs)/transactions",
      });
    }
    return out.slice(0, 20);
  }, [dataset]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !dataset) return [];
    const out: Array<{ id: string; title: string; sub: string; route: string }> = [];
    for (const p of dataset.products.filter(isInventoryVisible)) {
      if (`${p.name} ${p.sku} ${p.model ?? ""} ${p.imei ?? ""}`.toLowerCase().includes(q))
        out.push({ id: `p-${p.id}`, title: p.name, sub: `Kho · ${p.sku} · tồn ${p.qty}`, route: "/(tabs)/inventory" });
      if (out.length >= 12) return out;
    }
    for (const t of dataset.tickets) {
      if (`${t.customerName} ${t.model} ${t.customerPhone} ${t.imei}`.toLowerCase().includes(q))
        out.push({ id: `t-${t.id}`, title: `${t.customerName} · ${t.model}`, sub: "Phiếu sửa chữa", route: "/(tabs)/repairs" });
      if (out.length >= 12) return out;
    }
    for (const o of dataset.orders) {
      if (`${o.customerName} ${o.ref} ${o.customerPhone}`.toLowerCase().includes(q))
        out.push({ id: `o-${o.id}`, title: o.customerName || o.ref, sub: `Đơn ${o.ref}`, route: "/(tabs)/transactions" });
      if (out.length >= 12) return out;
    }
    return out;
  }, [dataset, query]);

  const go = (route: string) => { setMode(null); setQuery(""); router.navigate(route as never); };
  const rows = mode === "tasks" ? tasks : results;

  return (
    <>
      {hideSearchButton ? (
        <Pressable testID="global-search-open" accessibilityRole="button" accessibilityLabel="Tìm kiếm toàn cục"
          onPress={() => setMode("search")} style={{ width: 0, height: 0, opacity: 0, position: "absolute" }} />
      ) : (
      <Pressable testID="global-search-open" accessibilityRole="button" accessibilityLabel="Tìm kiếm toàn cục"
        onPress={() => setMode("search")} style={[styles.iconBtn, compact && styles.iconBtnPhone, { backgroundColor: compact ? "rgba(255,255,255,0.06)" : colors.glassClear, borderColor: compact ? "rgba(255,255,255,0.12)" : colors.border }]}>
        <SquircleIcon name="search" size={compact ? 32 : 28} />
      </Pressable>
      )}
      <Pressable testID="tasks-open" accessibilityRole="button" accessibilityLabel={tasks.length > 0 ? `Việc cần làm, ${tasks.length} việc` : "Việc cần làm"}
        onPress={() => setMode("tasks")} style={[styles.iconBtn, compact && styles.iconBtnPhone, { backgroundColor: compact ? "rgba(255,255,255,0.06)" : colors.glassClear, borderColor: compact ? "rgba(255,255,255,0.12)" : colors.border }]}>
        <SquircleIcon name="bell" size={compact ? 32 : 28} />
      </Pressable>
      <Modal statusBarTranslucent navigationBarTranslucent visible={mode !== null} transparent animationType="none" onRequestClose={() => setMode(null)}>
        <View style={styles.backdrop}>
          <GlassMaterialize testID={mode === "tasks" ? "tasks-sheet" : "global-search-sheet"}
            style={[styles.sheet, compact ? { backgroundColor: OBSIDIAN.sheet, borderColor: OBSIDIAN.rim, borderRadius: 24, padding: 20, gap: 14 } : { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: colors.foreground }]}>{mode === "tasks" ? "Việc cần làm" : "Tìm kiếm toàn cục"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={() => setMode(null)} style={styles.close}>
                <SquircleIcon name="x" size={28} />
              </Pressable>
            </View>
            {mode === "search" ? (
              <TextInput testID="global-search-input" autoFocus value={query} onChangeText={setQuery}
                placeholder="Gõ tên khách, máy, SKU, đơn..." placeholderTextColor={colors.muted}
                style={[styles.input, compact ? { color: OBSIDIAN.ink, borderColor: OBSIDIAN.inputRim, backgroundColor: OBSIDIAN.inputBg, borderRadius: 14, height: 50, fontSize: 15 } : { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]} />
            ) : null}
            <ScrollView style={styles.list}>
              {rows.length === 0 ? (
                <Text style={[styles.empty, { color: colors.muted }]}>
                  {mode === "tasks" ? "Không có việc cần làm lúc này." : query.trim() ? "Không tìm thấy kết quả khớp." : "Gõ để tìm món, khách, phiếu, đơn."}
                </Text>
              ) : rows.map((r) => (
                <Pressable key={r.id} onPress={() => go(r.route)} style={[styles.row, compact ? { borderWidth: 0, borderBottomWidth: 1, borderBottomColor: OBSIDIAN.divider, borderRadius: 0, paddingHorizontal: 0, paddingVertical: 8, minHeight: 50, justifyContent: "center", marginBottom: 0 } : { borderColor: colors.border }]}>
                  <Text numberOfLines={2} style={[styles.rowTitle, { color: compact ? OBSIDIAN.ink : colors.foreground }, compact && { fontSize: 15, fontWeight: "600" }]}>{r.title}</Text>
                  <Text numberOfLines={2} style={[styles.rowSub, { color: compact ? OBSIDIAN.secondary : colors.muted }, compact && { fontSize: 12 }]}>{r.sub}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </GlassMaterialize>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  iconBtn: { width: 34, height: 34, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  // Demo Android 5.0 .iconbtn: kính 40 bo14 (màn 360 header vẫn vừa nhờ
  // brand flex co; nút giữ 40 đúng demo ở 412/393/360).
  iconBtnPhone: { width: 48, height: 48, borderRadius: 999, backgroundColor: OBSIDIAN.tile, borderColor: OBSIDIAN.rim },
  badgeDot: { position: "absolute", top: -2, right: -2, width: 10, height: 10, borderRadius: 999, backgroundColor: OBSIDIAN.negative, borderWidth: 2, borderColor: "#FFFFFF" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end", padding: 14 },
  sheet: { borderWidth: 1, borderRadius: 22, padding: 16, gap: 10, maxHeight: "82%", width: "100%", maxWidth: 560, alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 17, fontWeight: "800" },
  close: { width: 32, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 42, fontSize: 13.5 },
  list: { flexGrow: 0 },
  row: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 7 },
  rowTitle: { fontSize: 13.5, fontWeight: "700" },
  rowSub: { fontSize: 11.5, marginTop: 1 },
  empty: { fontSize: 13, paddingVertical: 18, textAlign: "center" },
});
