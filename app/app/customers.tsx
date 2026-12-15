import { useLocalSearchParams, useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { AndroidHeader, AndroidPeriodBar } from "@/components/android-shell";
import { MoneyInput } from "@/components/money-input";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { WindowsShell } from "@/components/windows-main-tabs";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { newIdemKey, useStore } from "@/lib/store-provider";
import {
  buildTicketOrderLinks,
  computeDebtSummary,
  customerKeyOf,
  formatDisplayDate,
  formatVnd,
  groupCustomers,
  matchesSearch,
  summarizeOrderPayment,
  summarizeTicketPayment,
  type CustomerGroup,
  type PaymentMethod,
} from "@/shared/money-engine";

interface DebtItem {
  key: string;
  kind: "order" | "ticket";
  id: string;
  label: string;
  balance: number;
}

type CustomerFilter = "all" | "debt" | "regular";

export default function CustomersScreen() {
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ action?: string }>();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isWindows = Platform.OS === "web" && width >= 700;
  const { dataset, addOrderPayment, addTicketPayment, notify, syncing } = useStore();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [addNote, setAddNote] = useState("");
  const [addError, setAddError] = useState("");
  const addActionRef = useRef(false);
  useEffect(() => {
    if (params.action === "add" && !addActionRef.current) {
      addActionRef.current = true;
      setAddError("");
      setAddOpen(true);
    }
  }, [params.action]);

  const [collectCustomer, setCollectCustomer] = useState<CustomerGroup | null>(null);
  const [collectItemKey, setCollectItemKey] = useState<string | null>(null);
  const [collectAmount, setCollectAmount] = useState(0);
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>("tien_mat");
  const [collectError, setCollectError] = useState("");
  const collectKeyRef = useRef<string>("");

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

  // Khoản nợ từng đơn/phiếu của 1 khách — đúng cách groupCustomers cộng nợ:
  // đơn sống còn balance; phiếu đã trả máy còn balance và KHÔNG link đơn sống
  // (phiếu link đơn thì nợ nằm ở đơn, thu qua addOrderPayment, không đếm đôi).
  const debtItemsByCustomer = useMemo(() => {
    const map = new Map<string, DebtItem[]>();
    if (!dataset) return map;
    const linkMap = buildTicketOrderLinks(dataset.orders, dataset.tickets);
    const push = (customerKey: string, item: DebtItem) => {
      const list = map.get(customerKey) ?? [];
      list.push(item);
      map.set(customerKey, list);
    };
    for (const o of dataset.orders) {
      const sum = summarizeOrderPayment(o, dataset.cash);
      if (sum.balanceDue > 0) {
        push(customerKeyOf(o.customerPhone, o.customerName), {
          key: `order:${o.id}`,
          kind: "order",
          id: o.id,
          label: `Đơn ${o.ref} · ${(o.items ?? []).map((i) => i.name).join(", ") || "Đơn hàng"}`,
          balance: sum.balanceDue,
        });
      }
    }
    for (const t of dataset.tickets) {
      if (t.status !== "da_tra" || linkMap.has(t.id)) continue;
      const sum = summarizeTicketPayment(t, dataset.orders, dataset.cash, linkMap);
      if (sum.balanceDue > 0) {
        push(customerKeyOf(t.customerPhone, t.customerName), {
          key: `ticket:${t.id}`,
          kind: "ticket",
          id: t.id,
          label: `Phiếu sửa chữa · ${t.model}`,
          balance: sum.balanceDue,
        });
      }
    }
    return map;
  }, [dataset]);

  const filtered = useMemo(() => {
    return [...allCustomers]
      // Demo tổng hợp: khách đang nợ ưu tiên lên đầu.
      .sort((a, b) => b.debt - a.debt || b.totalPaid - a.totalPaid)
      .filter((c) =>
        filter === "debt" ? c.debt > 0 : filter === "regular" ? c.purchaseCount >= 3 : true,
      )
      .filter((c) => matchesSearch(`${c.name} ${c.phone} ${c.note}`, query));
  }, [allCustomers, filter, query]);

  const debtCustomerCount = allCustomers.filter((c) => c.debt > 0).length;

  function openCollect(c: CustomerGroup) {
    const items = debtItemsByCustomer.get(c.key) ?? [];
    setCollectCustomer(c);
    setCollectItemKey(items[0]?.key ?? null);
    setCollectAmount(items[0]?.balance ?? 0);
    setCollectMethod("tien_mat");
    setCollectError("");
    collectKeyRef.current = newIdemKey();
  }

  async function handleCollect() {
    if (!collectCustomer) return;
    const items = debtItemsByCustomer.get(collectCustomer.key) ?? [];
    const item = items.find((i) => i.key === collectItemKey) ?? items[0];
    if (!item) {
      setCollectError("Khách này không còn khoản nợ nào để thu.");
      return;
    }
    if (!(collectAmount > 0)) {
      setCollectError("Số tiền thu phải lớn hơn 0đ.");
      return;
    }
    if (collectAmount > item.balance) {
      setCollectError(`Số tiền thu vượt khoản nợ còn lại ${formatVnd(item.balance)}.`);
      return;
    }
    try {
      // Thu nợ tại màn Khách đi đúng đường tiền hiện có (PaymentEvent,
      // đồng bộ Sổ quỹ/Đơn hàng/Phiếu/Dashboard), không ghi tiền tay.
      if (item.kind === "order") {
        await addOrderPayment({
          orderId: item.id,
          amount: collectAmount,
          method: collectMethod,
          idempotencyKey: collectKeyRef.current,
        });
      } else {
        await addTicketPayment({
          ticketId: item.id,
          amount: collectAmount,
          method: collectMethod,
          idempotencyKey: collectKeyRef.current,
        });
      }
    } catch (e) {
      setCollectError(toVietnameseErrorMessage(e, "Thu nợ thất bại, hãy thử lại."));
      return;
    }
    setCollectCustomer(null);
    notify("success", `Đã thu nợ ${formatVnd(collectAmount)} của ${collectCustomer.name}`);
  }

  function handleAddCustomer() {
    const name = addName.trim();
    const phone = addPhone.trim();
    if (!name && !phone) {
      setAddError("Nhập tên khách hoặc số điện thoại.");
      return;
    }
    const existing = allCustomers.find(
      (c) => c.key === customerKeyOf(phone, name) && c.key !== "KHACH_LE",
    );
    if (existing) {
      setAddOpen(false);
      setQuery(existing.phone || existing.name);
      setExpandedKey(existing.key);
      notify("info", `Khách ${existing.name} đã có trong danh sách.`);
      return;
    }
    // App không có bảng khách riêng: khách được tạo qua đơn thật ở Bán nhanh
    // (điền sẵn tên/SĐT), không bịa bản ghi khách rỗng.
    setAddOpen(false);
    router.push(
      `/(tabs)/sales?customerName=${encodeURIComponent(name)}&customerPhone=${encodeURIComponent(phone)}` as never,
    );
  }

  const collectItems = collectCustomer ? (debtItemsByCustomer.get(collectCustomer.key) ?? []) : [];

  return (
    <WindowsShell active="khach">
    <AndroidHeader />
    <AndroidPeriodBar />
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={styles.headerRow}>
          {!isWindows ? (
            <Pressable onPress={() => router.back()} style={[styles.backBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={[isWindows ? styles.pageTitleWindows : styles.pageTitle, { color: colors.foreground }]}>Khách hàng &amp; Công nợ</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
              Ưu tiên khách đang nợ lên đầu
            </Text>
          </View>
          <Pressable
            testID="customers-add"
            onPress={() => { setAddError(""); setAddOpen(true); }}
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.primaryBtnText}>{isWindows ? "+ Thêm khách" : "+ Khách"}</Text>
          </Pressable>
        </View>

        {!isWindows ? (
          <>
        <View style={styles.kpiRow}>
          <View style={[styles.kpiCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.heroLbl, { color: colors.muted }]}>TỔNG KHÁCH HÀNG</Text>
            <Text style={[styles.heroVal, { color: colors.foreground }]}>{allCustomers.length} khách</Text>
          </View>
          <View style={[styles.kpiCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.heroLbl, { color: colors.muted }]}>KHÁCH ĐANG NỢ</Text>
            <Text style={[styles.heroVal, { color: colors.error }]}>{debtCustomerCount}</Text>
          </View>
          <View style={[styles.kpiCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.heroLbl, { color: colors.muted }]}>TỔNG CÔNG NỢ ({debtCheck.match ? "KHỚP SỔ QUỸ" : "LỆCH"})</Text>
            <Text style={[styles.heroVal, { color: debtCheck.customerDebt > 0 ? colors.error : colors.success }]}>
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
              placeholder="Tìm tên khách, SĐT..."
              placeholderTextColor={colors.muted}
              style={[styles.searchInput, { color: colors.foreground }]}
            />
          </View>
          {(
            [
              { key: "all", label: "Tất cả" },
              { key: "debt", label: "Đang nợ" },
              { key: "regular", label: "Khách quen (≥ 3 lần)" },
            ] as Array<{ key: CustomerFilter; label: string }>
          ).map((chip) => {
            const active = filter === chip.key;
            return (
              <Pressable
                key={chip.key}
                testID={`customers-filter-${chip.key}`}
                onPress={() => setFilter(chip.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.selectedBg : colors.surface,
                    borderColor: active ? colors.selectedBorder : colors.border,
                  },
                ]}
              >
                <Text style={{ color: active ? colors.primary : colors.foreground, fontSize: 12, fontWeight: "700" }}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

          </>
        ) : null}

        {isWide ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: "100%" }} contentContainerStyle={{ flexGrow: 1 }}>
            <View style={[styles.tableCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.tableHead, { backgroundColor: colors.surface2 }]}>
                <Text style={[styles.th, styles.colCustomer, { color: colors.muted }]}>KHÁCH HÀNG</Text>
                <Text style={[styles.th, styles.colTx, { color: colors.muted }]}>GIAO DỊCH</Text>
                <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>TỔNG CHI</Text>
                <Text style={[styles.th, styles.colMoney, { color: colors.muted }]}>CÒN NỢ</Text>
                <Text style={[styles.th, styles.colAction, { color: colors.muted }]}>THAO TÁC</Text>
              </View>
              {filtered.length === 0 ? (
                <Text style={[styles.empty, { color: colors.muted }]}>Không tìm thấy khách hàng.</Text>
              ) : (
                filtered.map((c) => {
                  const open = expandedKey === c.key;
                  return (
                    <View key={c.key}>
                      <Pressable onPress={() => setExpandedKey(open ? null : c.key)} style={[styles.tableRow, { borderTopColor: colors.border }]}>
                        <View style={styles.colCustomer}>
                          <Text style={[styles.cellStrong, { color: colors.foreground }]}>{c.name}</Text>
                          <Text style={[styles.cellSub, { color: colors.muted }]}>{c.phone || "Không có SĐT"}</Text>
                        </View>
                        <View style={styles.colTx}>
                          <Text style={[styles.cell, { color: colors.foreground }]}>{c.purchaseCount} giao dịch</Text>
                          <Text style={[styles.cellSub, { color: colors.muted }]}>Gần nhất {formatDisplayDate(c.lastDate)}</Text>
                        </View>
                        <Text style={[styles.cellMoney, styles.colMoney, { color: colors.success }]}>{formatVnd(c.totalPaid)}</Text>
                        <Text style={[styles.cellMoney, styles.colMoney, { color: c.debt > 0 ? colors.error : colors.muted }]}>{formatVnd(c.debt)}</Text>
                        <View style={styles.colAction}>
                          {c.debt > 0 ? (
                            <Pressable testID={`collect-debt-${c.key}`} onPress={() => openCollect(c)} style={[styles.collectBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}>
                              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "800" }}>Thu nợ</Text>
                            </Pressable>
                          ) : (
                            <Text style={[styles.cellSub, { color: colors.muted }]}>Không nợ</Text>
                          )}
                        </View>
                      </Pressable>
                      {open && c.lines.length > 0 ? (
                        <View style={[styles.historyBox, { backgroundColor: colors.background, borderColor: colors.border, marginHorizontal: 14, marginBottom: 10 }]}>
                          {c.lines.map((line) => (
                            <View key={line.id} style={styles.historyRow}>
                              <Text style={[styles.historyText, { color: colors.foreground }]}>{formatDisplayDate(line.date)} · {line.label}</Text>
                              <Text style={[styles.historyAmt, { color: colors.foreground }]}>{formatVnd(line.amount)}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
        ) : (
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
                      <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>
                        Còn nợ {formatVnd(c.debt)}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {c.debt > 0 ? (
                  <Pressable
                    testID={`collect-debt-${c.key}`}
                    onPress={() => openCollect(c)}
                    style={[styles.collectBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
                  >
                    <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "800" }}>Thu nợ</Text>
                  </Pressable>
                ) : null}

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
          {filtered.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: 13, paddingVertical: 16 }}>
              {filter === "regular"
                ? "Chưa có khách quen nào từ 3 lần mua."
                : filter === "debt"
                  ? "Không có khách nào đang nợ."
                  : "Không tìm thấy khách hàng."}
            </Text>
          ) : null}
        </View>
        )}
      </ScrollView>

      {/* Modal thu nợ tại màn Khách */}
      <Modal visible={collectCustomer !== null} transparent animationType="fade" onRequestClose={() => setCollectCustomer(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Thu nợ — {collectCustomer?.name}
            </Text>
            {collectItems.map((item) => {
              const active = collectItemKey === item.key;
              return (
                <Pressable
                  key={item.key}
                  testID={`collect-item-${item.id}`}
                  onPress={() => { setCollectItemKey(item.key); setCollectAmount(item.balance); }}
                  style={[
                    styles.debtItem,
                    {
                      backgroundColor: active ? colors.selectedBg : colors.background,
                      borderColor: active ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ flex: 1, color: active ? colors.primary : colors.foreground, fontSize: 13, fontWeight: "700" }}>
                    {item.label}
                  </Text>
                  <Text style={{ color: colors.error, fontSize: 13, fontWeight: "800" }}>{formatVnd(item.balance)}</Text>
                </Pressable>
              );
            })}
            <MoneyInput label="Số tiền thu" value={collectAmount} onChangeValue={setCollectAmount} />
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setCollectMethod(m)}
                  style={[
                    styles.methodBtn,
                    {
                      backgroundColor: collectMethod === m ? colors.selectedBg : colors.background,
                      borderColor: collectMethod === m ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: collectMethod === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {collectError ? (
              <Text testID="collect-debt-error" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                {collectError}
              </Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setCollectCustomer(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
              </Pressable>
              <Pressable
                testID="collect-debt-confirm"
                disabled={syncing}
                onPress={handleCollect}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary, opacity: syncing ? 0.65 : 1 }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Thu {formatVnd(collectAmount)}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal thêm khách: điền sẵn vào Bán nhanh, khách sinh từ đơn thật */}
      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Thêm khách hàng</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              Khách được lưu khi tạo đơn thật ở Bán nhanh — tên/SĐT sẽ điền sẵn vào giỏ.
            </Text>
            <TextInput
              testID="add-customer-name"
              value={addName}
              onChangeText={setAddName}
              placeholder="Tên khách"
              placeholderTextColor={colors.muted}
              style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <TextInput
              testID="add-customer-phone"
              value={addPhone}
              onChangeText={setAddPhone}
              placeholder="Số điện thoại"
              placeholderTextColor={colors.muted}
              keyboardType="phone-pad"
              style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <TextInput
              value={addNote}
              onChangeText={setAddNote}
              placeholder="Ghi chú (không bắt buộc)"
              placeholderTextColor={colors.muted}
              style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            {addError ? (
              <Text testID="add-customer-error" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                {addError}
              </Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setAddOpen(false)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
              </Pressable>
              <Pressable
                testID="add-customer-confirm"
                onPress={handleAddCustomer}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Tạo đơn cho khách này</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
    </WindowsShell>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, paddingBottom: 128, gap: 10 },
  containerWide: { width: "100%", paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  primaryBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  kpiRow: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  kpiCard: { flex: 1, minWidth: 100, borderRadius: 14, borderWidth: 1, padding: 12 },
  heroLbl: { fontSize: 10, fontWeight: "700" },
  heroVal: { fontSize: 19, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  filterRow: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 42, gap: 8, minWidth: 220 },
  searchInput: { flex: 1, fontSize: 14 },
  filterChip: { paddingHorizontal: 12, height: 42, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  list: { gap: 10 },
  pageTitleWindows: { fontSize: 17, fontWeight: "800" },
  tableCard: { flex: 1, minWidth: 860, borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  tableHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10 },
  tableRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
  th: { fontSize: 10.5, fontWeight: "800", textTransform: "uppercase" },
  cell: { fontSize: 13 },
  cellStrong: { fontSize: 13, fontWeight: "700" },
  cellSub: { fontSize: 11, marginTop: 2 },
  cellMoney: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  empty: { fontSize: 13, padding: 16 },
  colCustomer: { flex: 1, minWidth: 220 },
  colTx: { width: 170 },
  colMoney: { width: 140 },
  colAction: { width: 110, alignItems: "flex-start" },
  card: { borderWidth: 1, borderRadius: 12, padding: 13, gap: 10 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  name: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 12, marginTop: 3 },
  paidAmt: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  collectBtn: { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9, borderWidth: 1 },
  historyBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
  historyRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  historyText: { fontSize: 12, flex: 1 },
  historyAmt: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.6)", justifyContent: "center", padding: 16 },
  modalCard: { width: "100%", maxWidth: 480, alignSelf: "center", borderWidth: 1, borderRadius: 16, padding: 18, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  debtItem: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  twoCol: { flexDirection: "row", gap: 8 },
  methodBtn: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
});
