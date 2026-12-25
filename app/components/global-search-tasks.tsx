import { useRouter } from "expo-router";
import { OBSIDIAN } from "@/lib/obsidian";
import React, { useEffect, useMemo, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { GlassMaterialize, GlassPressable as Pressable } from "@/components/liquid-glass";
import { SquircleIcon } from "@/components/squircle-icon";
import { V45, V45Icon, V45_MODAL_OVERLAY, v45Input, v45ModalCard, type V45IconName } from "@/components/v45-ui";
import { useColors } from "@/hooks/use-colors";
import { useStoreData } from "@/lib/store-provider";
import { buildDebtTaskRows, formatVnd, isInventoryVisible } from "@/shared/money-engine";

/** Tìm kiếm toàn cục + Việc cần làm: phone demo Android 5.0, Windows
 * palette V45 (modal bo 22, ô tìm viền tím, dòng kết quả gọn). Dữ liệu
 * thật từ dataset, bấm kết quả đi đúng màn thật. */
export function GlobalSearchTasks({ compact = false, hideSearchButton = false }: { compact?: boolean; hideSearchButton?: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const { dataset } = useStoreData();
  const [mode, setMode] = useState<null | "search" | "tasks">(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const tasks = useMemo(() => {
    if (!dataset) return [];
    const out: Array<{ id: string; title: string; sub: string; route: string; icon: V45IconName }> = [];
    // Chờ lấy máy chưa phải nợ (luật 11/12) — chỉ là việc cần làm.
    for (const t of dataset.tickets) {
      if (t.status === "sua_xong") out.push({ id: `w-${t.id}`, title: `${t.customerName} · ${t.model}`, sub: "Sửa xong, chờ khách lấy máy", route: "/(tabs)/repairs", icon: "wrench" });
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
        icon: "cash",
      });
    }
    return out.slice(0, 20);
  }, [dataset]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !dataset) return [];
    const out: Array<{ id: string; title: string; sub: string; route: string; icon: V45IconName }> = [];
    for (const p of dataset.products.filter(isInventoryVisible)) {
      if (`${p.name} ${p.sku} ${p.model ?? ""} ${p.imei ?? ""}`.toLowerCase().includes(q))
        out.push({ id: `p-${p.id}`, title: p.name, sub: `Kho · ${p.sku} · tồn ${p.qty}`, route: "/(tabs)/inventory", icon: "box" });
      if (out.length >= 12) return out;
    }
    for (const t of dataset.tickets) {
      if (`${t.customerName} ${t.model} ${t.customerPhone} ${t.imei}`.toLowerCase().includes(q))
        out.push({ id: `t-${t.id}`, title: `${t.customerName} · ${t.model}`, sub: "Phiếu sửa chữa", route: "/(tabs)/repairs", icon: "wrench" });
      if (out.length >= 12) return out;
    }
    for (const o of dataset.orders) {
      if (`${o.customerName} ${o.ref} ${o.customerPhone}`.toLowerCase().includes(q))
        out.push({ id: `o-${o.id}`, title: o.customerName || o.ref, sub: `Đơn ${o.ref}`, route: "/(tabs)/transactions", icon: "receipt" });
      if (out.length >= 12) return out;
    }
    return out;
  }, [dataset, query]);

  const go = (route: string) => { setMode(null); setQuery(""); setSelected(0); router.navigate(route as never); };
  const rows = mode === "tasks" ? tasks : results;
  useEffect(() => { setSelected(0); }, [mode, query]);
  useEffect(() => {
    if (compact || mode === null || typeof document === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") { e.preventDefault(); setSelected((v) => Math.min(v + 1, Math.max(rows.length - 1, 0))); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setSelected((v) => Math.max(v - 1, 0)); }
      else if (e.key === "Enter" && rows[selected]) { e.preventDefault(); go(rows[selected].route); }
      else if (e.key === "Escape") { e.preventDefault(); setMode(null); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [compact, mode, rows, selected]);

  return (
    <>
      {hideSearchButton ? (
        <Pressable testID="global-search-open" accessibilityRole="button" accessibilityLabel="Tìm kiếm toàn cục"
          onPress={() => setMode("search")} style={{ width: 0, height: 0, opacity: 0, position: "absolute" }} />
      ) : (
      <Pressable testID="global-search-open" accessibilityRole="button" accessibilityLabel="Tìm kiếm toàn cục"
        onPress={() => setMode("search")} style={[styles.iconBtn, compact && styles.iconBtnPhone, compact ? { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)" } : { width: 36, height: 36, backgroundColor: "rgba(255,255,255,0.07)", borderColor: "transparent" }]}>
        {compact ? <SquircleIcon name="search" size={32} /> : <V45Icon name="search" size={17} />}
      </Pressable>
      )}
      <Pressable testID="tasks-open" accessibilityRole="button" accessibilityLabel={tasks.length > 0 ? `Việc cần làm, ${tasks.length} việc` : "Việc cần làm"}
        onPress={() => setMode("tasks")} style={[styles.iconBtn, compact && styles.iconBtnPhone, compact ? { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)" } : { width: 36, height: 36, backgroundColor: "rgba(255,255,255,0.07)", borderColor: "transparent" }]}>
        {compact ? <SquircleIcon name="bell" size={32} /> : <V45Icon name="bell" size={17} />}
        {!compact && tasks.length > 0 ? <View style={{ position: "absolute", top: 6, right: 7, width: 8, height: 8, borderRadius: 999, backgroundColor: V45.pink, borderWidth: 2, borderColor: "#1A1B22" }} /> : null}
      </Pressable>
      <Modal statusBarTranslucent navigationBarTranslucent visible={mode !== null} transparent animationType="none" onRequestClose={() => setMode(null)}>
        <View style={[styles.backdrop, compact ? null : { justifyContent: "center", backgroundColor: V45_MODAL_OVERLAY, padding: 26 }]}>
          <GlassMaterialize testID={mode === "tasks" ? "tasks-sheet" : "global-search-sheet"}
            style={[styles.sheet, compact ? { backgroundColor: OBSIDIAN.sheet, borderColor: OBSIDIAN.rim, borderRadius: 18, padding: 20, gap: 14 } : { ...v45ModalCard(640), maxHeight: "82%" }]}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: compact ? colors.foreground : V45.text, fontSize: compact ? 17 : 18 }]}>{mode === "tasks" ? "Việc cần làm" : "Tìm kiếm toàn cục"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={() => setMode(null)} style={[styles.close, compact ? null : { width: 36, height: 36, backgroundColor: "rgba(255,255,255,0.09)" }]}>
                {compact ? <SquircleIcon name="x" size={28} /> : <Text style={{ color: V45.text, fontSize: 15 }}>✕</Text>}
              </Pressable>
            </View>
            {mode === "search" ? (
              <TextInput testID="global-search-input" autoFocus value={query} onChangeText={setQuery}
                placeholder="Gõ tên khách, SĐT, mã phiếu, mã đơn, IMEI, SKU..." placeholderTextColor={colors.muted}
                style={[styles.input, compact ? { color: OBSIDIAN.ink, borderColor: OBSIDIAN.inputRim, backgroundColor: OBSIDIAN.inputBg, borderRadius: 14, height: 50, fontSize: 15 } : { ...v45Input(true), color: V45.text, height: 42, outlineStyle: "none" as any, outlineWidth: 0 as any }]} />
            ) : null}
            <ScrollView style={styles.list}>
              {rows.length === 0 ? (
                <Text style={[styles.empty, { color: compact ? colors.muted : V45.muted }]}>
                  {mode === "tasks" ? "Không có việc cần làm lúc này." : query.trim() ? "Không tìm thấy kết quả khớp." : "Gõ để tìm món, khách, phiếu, đơn."}
                </Text>
              ) : rows.map((r, ri) => (
                <Pressable key={r.id} testID={`global-search-row-${ri}`} onPress={() => go(r.route)} style={[styles.row, compact ? { borderWidth: 0, borderBottomWidth: 1, borderBottomColor: OBSIDIAN.divider, borderRadius: 0, paddingHorizontal: 0, paddingVertical: 8, minHeight: 50, justifyContent: "center", marginBottom: 0 } : { borderWidth: 0, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 4, flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: ri === selected ? "rgba(255,255,255,0.09)" : "transparent" }]}>
                  {compact ? null : <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.07)", alignItems: "center", justifyContent: "center" }}><V45Icon name={r.icon} size={16} /></View>}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={2} style={[styles.rowTitle, { color: compact ? OBSIDIAN.ink : V45.text }, compact && { fontSize: 15, fontWeight: "600" }]}>{r.title}</Text>
                    <Text numberOfLines={2} style={[styles.rowSub, { color: compact ? OBSIDIAN.secondary : V45.muted }, compact && { fontSize: 12 }]}>{r.sub}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
            {compact ? null : (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ color: V45.muted, fontSize: 12 }}>Tìm qua mọi kỳ · ↑↓ chọn · Enter mở · Esc đóng</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Đóng tìm kiếm" onPress={() => setMode(null)}
                  style={{ borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: "rgba(255,255,255,0.09)" }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "600" }}>Đóng</Text>
                </Pressable>
              </View>
            )}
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
