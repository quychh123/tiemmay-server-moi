import { useLocalSearchParams, useRouter } from "expo-router";
import { GlassPressable as Pressable, GlassSegmented } from "@/components/liquid-glass";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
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
import { MoneyInput } from "@/components/money-input";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer, useBottomInset } from "@/components/screen-container";
import { contentBottomPadding } from "@/lib/floating-nav";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SquircleIcon } from "@/components/squircle-icon";
import { LumelleHead, LumelleKpis } from "@/components/lumelle-ui";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { SchemeColors } from "@/constants/theme";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { newIdemKey, useStoreData } from "@/lib/store-provider";
import {
  buildOrderDisplayPaymentStates,
  buildTicketOrderLinks,
  classifyOrderGroup,
  computeDebtSummary,
  customerKeyOf,
  formatDisplayDate,
  formatVnd,
  groupCustomers,
  matchesSearch,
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
  const bottomInset = useBottomInset();
  const router = useRouter();
  const params = useLocalSearchParams<{ action?: string }>();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isWindows = Platform.OS === "web" && width >= 700;
  const isPhone = !isWindows;
  const { dataset, addOrderPayment, addTicketPayment, notify, syncing } = useStoreData();
  const { isAdmin, roleLoaded } = useIsAdmin();

  const [query, setQuery] = useState("");
  const [focusedField, setFocusedField] = useState("");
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
  // 22/12 vong 2: khong mac dinh phuong thuc thu no.
  const [collectMethod, setCollectMethod] = useState<PaymentMethod | null>(null);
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
    // Nợ từng đơn theo vị thế thành phần (17/12 vòng 3) — khớp thẻ đơn/
    // tổng nợ khách, không thu trùng khoản đã thu lại qua phiếu/giỏ mới.
    const displayStates = buildOrderDisplayPaymentStates(dataset.orders, dataset.tickets, dataset.cash);
    const push = (customerKey: string, item: DebtItem) => {
      const list = map.get(customerKey) ?? [];
      list.push(item);
      map.set(customerKey, list);
    };
    for (const o of dataset.orders) {
      // Đơn Nhóm 1 phụ kiện/dịch vụ không nợ (15/12) — khớp groupCustomers.
      if (classifyOrderGroup(o) === 1) continue;
      const sum = { balanceDue: displayStates.get(o.id)?.balanceDue ?? 0 };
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
    setCollectMethod(null);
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
    if (!collectMethod) {
      setCollectError("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.");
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
    router.navigate(
      `/(tabs)/sales?customerName=${encodeURIComponent(name)}&customerPhone=${encodeURIComponent(phone)}` as never,
    );
  }

  const collectItems = collectCustomer ? (debtItemsByCustomer.get(collectCustomer.key) ?? []) : [];

  return (
    <>
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide, !isWide && { paddingBottom: isPhone ? contentBottomPadding(bottomInset) : 16 }]}>
        <View style={styles.headerRow}>
          {null}
          {isWindows ? (
            <View style={{ flex: 1 }}>
              <LumelleHead
                eyebrow="KHÁCH HÀNG"
                title="Khách & Công nợ"
                sub="Ai còn nợ hiện rõ, khách đã xong không bị ghi nợ giả."
                compact={width <= 1500}
              />
            </View>
          ) : (
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[styles.pageTitle, { color: colors.foreground, fontSize: isPhone ? 26 : 22, lineHeight: isPhone ? 29 : 26, letterSpacing: -0.3 }]}>Khách nợ</Text>
            <Text style={{ color: "#5F646E", fontSize: 12, marginTop: 2 }}>
              Ưu tiên khách đang nợ lên đầu
            </Text>
          </View>
          )}
          <Pressable
            testID="customers-add"
            onPress={() => { setAddError(""); setAddOpen(true); }}
            style={[styles.primaryBtn, { backgroundColor: isPhone ? "#0A7AFF" : colors.accent2, ...(isPhone ? { borderRadius: 999, paddingVertical: 12 } : null) }]}
          >
            <Text style={[styles.primaryBtnText, { color: isPhone ? "#FFFFFF" : colors.onAccent }]}>{isWindows ? "+ Thêm khách" : "+ Khách"}</Text>
          </Pressable>
        </View>

        {isPhone ? (
          <GlassSegmented
            testID="customers-segmented"
            changeDelayMs={160}
            value="debt"
            onChange={(key) => {
              if (key === "orders") router.navigate("/(tabs)/transactions");
              if (key === "cashbook") router.navigate("/(tabs)/cashbook");
            }}
            options={[
              { key: "orders", label: "Đơn hàng", testID: "customers-seg-orders" },
              ...(roleLoaded && isAdmin ? [{ key: "cashbook", label: "Sổ quỹ", testID: "customers-seg-cashbook" }] : []),
              { key: "debt", label: "Khách nợ", testID: "customers-seg-debt" },
            ]}
          />
        ) : null}

        {isWindows ? (
          <LumelleKpis
            items={[
              { label: "TỔNG KHÁCH", value: String(allCustomers.length), sub: "Có lịch sử mua/sửa" },
              { label: "KHÁCH QUEN", value: String(allCustomers.filter((c) => c.purchaseCount >= 3).length), sub: "Từ 3 lần trở lên" },
              { label: "CÒN NỢ", value: formatVnd(debtCheck.customerDebt), sub: debtCheck.match ? "Toàn thời gian · Khớp sổ quỹ" : "Toàn thời gian · Lệch sổ quỹ" },
              { label: "ĐÃ THU", value: formatVnd(allCustomers.reduce((sum, c) => sum + c.totalPaid, 0)), sub: `${debtCustomerCount} khách đang nợ` },
            ]}
          />
        ) : (
        <View testID="customers-kpi-strip" style={[styles.kpiRow, isPhone && { gap: 8 }]}>
          <View style={[styles.kpiCard, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 14, padding: 8, gap: 2, flex: 0.75 } : null) }]}>
            <Text numberOfLines={1} style={[styles.heroLbl, { color: isPhone ? "#5F646E" : colors.muted, ...(isPhone ? { fontSize: 9, letterSpacing: 0.3 } : null), ...(isWindows ? { fontSize: 11, letterSpacing: 0.8 } : null) }]}>Tổng khách</Text>
            <Text testID="customers-kpi-total" numberOfLines={1} style={[styles.heroVal, { color: colors.foreground, ...(isPhone ? { fontSize: 18, marginTop: 0 } : null), ...(isWindows ? { fontSize: 27, marginTop: 6 } : null) }]}>{isPhone ? allCustomers.length : `${allCustomers.length} khách`}</Text>
          </View>
          <View style={[styles.kpiCard, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 14, padding: 8, gap: 2, flex: 0.65 } : null) }]}>
            <Text numberOfLines={1} style={[styles.heroLbl, { color: isPhone ? "#5F646E" : colors.muted, ...(isPhone ? { fontSize: 9, letterSpacing: 0.3 } : null), ...(isWindows ? { fontSize: 11, letterSpacing: 0.8 } : null) }]}>Đang nợ</Text>
            <Text testID="customers-kpi-debt-count" numberOfLines={1} style={[styles.heroVal, { color: colors.error, ...(isPhone ? { fontSize: 18, marginTop: 0 } : null), ...(isWindows ? { fontSize: 27, marginTop: 6 } : null) }]}>{debtCustomerCount}</Text>
          </View>
          <View style={[styles.kpiCard, styles.kpiDebtCard, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 14, padding: 8, gap: 2, flexBasis: 0, flex: 1.6 } : null) }]}>
            <Text numberOfLines={1} style={[styles.heroLbl, { color: isPhone ? "#5F646E" : colors.muted, ...(isPhone ? { fontSize: 9, letterSpacing: 0.3 } : null), ...(isWindows ? { fontSize: 11, letterSpacing: 0.8 } : null) }]}>{isPhone ? "Tổng công nợ" : `Tổng công nợ (${debtCheck.match ? "khớp sổ quỹ" : "lệch"})`}</Text>
            <Text testID="customers-kpi-debt-total" numberOfLines={1} style={[styles.heroVal, { color: debtCheck.customerDebt > 0 ? colors.error : colors.success, ...(isPhone ? { fontSize: 18, marginTop: 0 } : null), ...(isWindows ? { fontSize: 27, marginTop: 6 } : null) }]}>
              {formatVnd(debtCheck.customerDebt)}
            </Text>
            {isPhone ? (
              <Text numberOfLines={1} style={{ color: debtCheck.match ? "#14663F" : "#C2493E", fontSize: 10, fontWeight: "700" }}>
                {debtCheck.match ? "Khớp sổ quỹ" : "Lệch sổ quỹ — kiểm tra"}
              </Text>
            ) : null}
          </View>
        </View>
        )}

        <View style={styles.filterRow}>
          <View style={[styles.searchBox, { flex: 1, backgroundColor: isPhone ? "#FFFFFF" : focusedField === "search" ? colors.surface : colors.surface2, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "search" ? "rgba(250,204,21,0.85)" : colors.border, ...(isPhone ? { borderRadius: 999, height: 50, paddingHorizontal: 14 } : null) }]}>
            <SquircleIcon name="search" size={32} />
            <TextInput onFocus={() => setFocusedField("search")} onBlur={() => setFocusedField("")}
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm tên / SĐT"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              style={[styles.searchInput, { color: colors.foreground }]}
            />
          </View>
          {(
            [
              { key: "all", label: "Tất cả" },
              { key: "debt", label: "Đang nợ" },
              { key: "regular", label: isWindows ? "Khách quen" : "Khách quen (≥ 3 lần)" },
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
                    backgroundColor: isPhone ? (active ? OBSIDIAN.fchipOn : "transparent") : active ? colors.accent2 : colors.surface,
                    borderColor: isPhone ? (active ? "transparent" : OBSIDIAN.fchipRim) : active ? colors.accent2 : colors.border,
                    ...(isWindows ? { height: 48, paddingHorizontal: 18 } : isPhone ? { minHeight: 48, paddingHorizontal: 14 } : null),
                  },
                ]}
              >
                <Text style={{ color: isPhone ? (active ? OBSIDIAN.ink : OBSIDIAN.secondary) : active ? colors.onAccent : colors.foreground, fontSize: isWindows ? 13 : 12, fontWeight: "700" }}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>


        {isWide ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: "100%" }} contentContainerStyle={{ flexGrow: 1 }}>
            <View style={[styles.tableCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.tableHead, { backgroundColor: colors.surface2 }]}>
                <Text style={[styles.th, styles.colCustomer, { color: isPhone ? "#5F646E" : colors.muted }]}>KHÁCH HÀNG</Text>
                <Text style={[styles.th, styles.colTx, { color: isPhone ? "#5F646E" : colors.muted }]}>GIAO DỊCH</Text>
                <Text style={[styles.th, styles.colMoney, { color: isPhone ? "#5F646E" : colors.muted }]}>TỔNG CHI</Text>
                <Text style={[styles.th, styles.colMoney, { color: isPhone ? "#5F646E" : colors.muted }]}>CÒN NỢ</Text>
                <Text style={[styles.th, styles.colAction, { color: isPhone ? "#5F646E" : colors.muted }]}>THAO TÁC</Text>
              </View>
              {filtered.length === 0 ? (
                <Text style={[styles.empty, { color: isPhone ? "#5F646E" : colors.muted }]}>Không tìm thấy khách hàng.</Text>
              ) : (
                filtered.map((c) => {
                  const open = expandedKey === c.key;
                  return (
                    <View key={c.key}>
                      <Pressable onPress={() => setExpandedKey(open ? null : c.key)} style={[styles.tableRow, { borderTopColor: colors.border }]}>
                        <View style={[styles.colCustomer, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
                          <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.debt > 0 ? "rgba(251,113,133,0.11)" : "rgba(124,196,255,0.10)", borderWidth: 1, borderColor: c.debt > 0 ? "rgba(251,113,133,0.45)" : "rgba(124,196,255,0.4)" }}>
                            <Text style={{ color: c.debt > 0 ? colors.error : colors.primary, fontSize: 15, fontWeight: "800" }}>{(c.name.trim()[0] ?? "?").toUpperCase()}</Text>
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[styles.cellStrong, { color: colors.foreground }]}>{c.name}</Text>
                            <Text style={[styles.cellSub, { color: isPhone ? "#5F646E" : colors.muted }]}>{c.phone || "Không có SĐT"}</Text>
                          </View>
                        </View>
                        <View style={styles.colTx}>
                          <Text style={[styles.cell, { color: colors.foreground }]}>{c.purchaseCount} giao dịch</Text>
                          <Text style={[styles.cellSub, { color: isPhone ? "#5F646E" : colors.muted }]}>Gần nhất {formatDisplayDate(c.lastDate)}</Text>
                        </View>
                        <Text style={[styles.cellMoney, styles.colMoney, { color: colors.success }]}>{formatVnd(c.totalPaid)}</Text>
                        <View style={styles.colMoney}>
                          {c.debt > 0 ? (
                            <View style={{ alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(251,113,133,0.10)", borderWidth: 1, borderColor: "rgba(251,113,133,0.45)" }}>
                              <Text style={[styles.cellMoney, { color: colors.error }]}>{formatVnd(c.debt)}</Text>
                            </View>
                          ) : (
                            <Text style={[styles.cellMoney, { color: colors.muted }]}>{formatVnd(c.debt)}</Text>
                          )}
                        </View>
                        <View style={styles.colAction}>
                          {c.debt > 0 ? (
                            <Pressable testID={`collect-debt-${c.key}`} onPress={() => openCollect(c)} style={[styles.collectBtn, { backgroundColor: isPhone && !isWide ? "#0A7AFF" : "rgba(124,196,255,0.10)", borderColor: isPhone && !isWide ? "#0A7AFF" : "rgba(124,196,255,0.45)", ...(isPhone && !isWide ? { borderRadius: 999, paddingHorizontal: 14, minHeight: 48, justifyContent: "center" } : null) }]}>
                              <Text style={{ color: isPhone && !isWide ? "#FFFFFF" : colors.primary, fontSize: 12, fontWeight: "800" }}>Thu nợ</Text>
                            </Pressable>
                          ) : (
                            <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(74,222,128,0.12)", borderWidth: 1, borderColor: "rgba(74,222,128,0.4)" }}><Text style={{ color: colors.success, fontSize: 11.5, fontWeight: "700" }}>Đã xong</Text></View>
                          )}
                        </View>
                      </Pressable>
                      {open && c.lines.length > 0 ? (
                        <View style={[styles.historyBox, { backgroundColor: colors.surface2, borderColor: colors.border, marginHorizontal: 20, marginBottom: 12, padding: 14 }]}>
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
                style={[styles.card, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 14, padding: 10, gap: 4 } : null) }]}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: colors.foreground }]}>{c.name}</Text>
                    <Text style={[styles.meta, { color: isPhone ? "#5F646E" : colors.muted }]}>
                      {c.phone || "Không có SĐT"} · {c.purchaseCount} giao dịch · Gần nhất {formatDisplayDate(c.lastDate)}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={[styles.paidAmt, { color: colors.success }]}>Đã thu: {formatVnd(c.totalPaid)}</Text>
                  </View>
                </View>

                {c.debt > 0 ? (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <Text style={{ color: colors.error, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                      Còn nợ: {formatVnd(c.debt)}
                    </Text>
                    <Pressable
                      testID={`collect-debt-${c.key}`}
                      onPress={() => openCollect(c)}
                      style={[styles.collectBtn, { backgroundColor: isPhone && !isWide ? "#0A7AFF" : "rgba(124,196,255,0.10)", borderColor: isPhone && !isWide ? "#0A7AFF" : "rgba(124,196,255,0.45)", ...(isPhone && !isWide ? { borderRadius: 999, paddingHorizontal: 16, minHeight: 48, justifyContent: "center" } : null) }]}>
                      <Text style={{ color: isPhone && !isWide ? "#FFFFFF" : colors.primary, fontSize: 12, fontWeight: "800" }}>Thu nợ</Text>
                    </Pressable>
                  </View>
                ) : null}

                {open && c.lines.length > 0 ? (
                  <View style={[styles.historyBox, { backgroundColor: isPhone ? "transparent" : colors.surface2, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18 } : null) }]}>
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
            <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 13, paddingVertical: 16, ...(isPhone ? { textAlign: "center", padding: 28, borderWidth: 1, borderColor: "rgba(255,255,255,0.28)", borderRadius: 18, backgroundColor: colors.surface, overflow: "hidden" } : null) }}>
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
      <Modal statusBarTranslucent navigationBarTranslucent visible={collectCustomer !== null} transparent animationType="none" onRequestClose={() => setCollectCustomer(null)}>
        <View style={[styles.modalBackdrop, isPhone && { justifyContent: "flex-end", padding: 10 }]}>
          <View style={[styles.modalCard, isPhone && styles.obsidianModalPhone, { backgroundColor: isPhone ? "#FFFFFF" : colors.modalSurface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { maxWidth: 520 } : null) }]}>{isPhone ? <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: "#C9D4E2", alignSelf: "center" }} /> : null}
            <Text style={[styles.modalTitle, { color: colors.foreground, ...(isPhone ? { fontSize: 19, letterSpacing: -0.4 } : { fontSize: 21, letterSpacing: -0.4 }) }]}>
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
                      backgroundColor: isPhone ? (active ? OBSIDIAN.fchipOn : "transparent") : active ? "rgba(250,204,21,0.11)" : colors.surface2,
                      borderColor: isPhone ? (active ? "transparent" : "rgba(110,155,200,0.45)") : active ? "rgba(250,204,21,0.6)" : colors.border,
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : null),
                    },
                  ]}
                >
                  <Text style={{ flex: 1, color: isPhone ? OBSIDIAN.ink : active ? colors.accent2 : colors.foreground, fontSize: 13, fontWeight: "700" }}>
                    {item.label}
                  </Text>
                  <Text style={{ color: colors.error, fontSize: 13, fontWeight: "800" }}>{formatVnd(item.balance)}</Text>
                </Pressable>
              );
            })}
            <MoneyInput label="Số tiền thu" value={collectAmount} onChangeValue={setCollectAmount} />
            <View style={[styles.twoCol, isWindows && { gap: 12 }]}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setCollectMethod(m)}
                  style={[
                    styles.methodBtn, isPhone && styles.obsidianMethodPhone,
                    {
                      backgroundColor: isPhone ? (collectMethod === m ? OBSIDIAN.fchipOn : "transparent") : collectMethod === m ? "rgba(250,204,21,0.11)" : colors.surface2,
                      borderColor: isPhone ? (collectMethod === m ? "transparent" : "rgba(110,155,200,0.45)") : collectMethod === m ? "rgba(250,204,21,0.6)" : colors.border,
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : null),
                    },
                  ]}
                >
                  <Text style={{ color: isPhone ? OBSIDIAN.ink : collectMethod === m ? colors.accent2 : colors.foreground, fontWeight: "700" }}>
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
              <Pressable onPress={() => setCollectCustomer(null)} style={[styles.mBtn, isPhone && styles.obsidianBtnPhone, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { flex: 1, borderRadius: 17, paddingVertical: 10, alignItems: "center", backgroundColor: "#FFFFFF" } : null) }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
              </Pressable>
              <Pressable
                testID="collect-debt-confirm"
                disabled={syncing}
                onPress={handleCollect}
                style={[styles.mBtn, isPhone && styles.obsidianBtnPhone, { backgroundColor: isPhone ? "#0A7AFF" : colors.accent2, borderColor: isPhone ? OBSIDIAN.secondary : colors.accent2, opacity: syncing ? 0.65 : 1, ...(isPhone ? { flex: 1, borderRadius: 17, paddingVertical: 10, alignItems: "center" } : null) }]}>
                <Text style={{ color: isPhone ? "#FFFFFF" : colors.onAccent, fontWeight: "700" }}>Thu {formatVnd(collectAmount)}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal thêm khách: điền sẵn vào Bán nhanh, khách sinh từ đơn thật */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={addOpen} transparent animationType="none" onRequestClose={() => setAddOpen(false)}>
        <View style={[styles.modalBackdrop, isPhone && { justifyContent: "flex-end", padding: 10 }]}>
          <View style={[styles.modalCard, isPhone && styles.obsidianModalPhone, { backgroundColor: isPhone ? "#FFFFFF" : colors.modalSurface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { maxWidth: 520 } : null) }]}>{isPhone ? <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: "#C9D4E2", alignSelf: "center" }} /> : null}
            <Text style={[styles.modalTitle, { color: colors.foreground, ...(isPhone ? { fontSize: 19, letterSpacing: -0.4 } : { fontSize: 21, letterSpacing: -0.4 }) }]}>Thêm khách hàng</Text>
            <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 12 }}>
              Khách được lưu khi tạo đơn thật ở Bán nhanh — tên/SĐT sẽ điền sẵn vào giỏ.
            </Text>
            {isPhone ? <Text style={{ color: "#5F646E", fontSize: 11, fontWeight: "800", letterSpacing: 0.77, textTransform: "uppercase", marginBottom: -4 }}>Tên khách</Text> : null}
            <TextInput onFocus={() => setFocusedField("f1")} onBlur={() => setFocusedField("")}
              testID="add-customer-name"
              value={addName}
              onChangeText={setAddName}
              placeholder="Tên khách"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: isPhone ? "#0A0B0F" : colors.foreground, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "f1" ? "rgba(250,204,21,0.85)" : colors.border, backgroundColor: isPhone ? OBSIDIAN.inputBg : focusedField === "f1" ? colors.surface : colors.surface2, ...(isPhone ? { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH } : null) }]}
            />
            {isPhone ? <Text style={{ color: "#5F646E", fontSize: 11, fontWeight: "800", letterSpacing: 0.77, textTransform: "uppercase", marginBottom: -4 }}>Số điện thoại</Text> : null}
            <TextInput onFocus={() => setFocusedField("f2")} onBlur={() => setFocusedField("")}
              testID="add-customer-phone"
              value={addPhone}
              onChangeText={setAddPhone}
              placeholder="Số điện thoại"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              keyboardType="phone-pad"
              style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: isPhone ? "#0A0B0F" : colors.foreground, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "f2" ? "rgba(250,204,21,0.85)" : colors.border, backgroundColor: isPhone ? OBSIDIAN.inputBg : focusedField === "f2" ? colors.surface : colors.surface2, ...(isPhone ? { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH } : null) }]}
            />
            <TextInput onFocus={() => setFocusedField("f3")} onBlur={() => setFocusedField("")}
              value={addNote}
              onChangeText={setAddNote}
              placeholder="Ghi chú (không bắt buộc)"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: isPhone ? "#0A0B0F" : colors.foreground, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "f3" ? "rgba(250,204,21,0.85)" : colors.border, backgroundColor: isPhone ? OBSIDIAN.inputBg : focusedField === "f3" ? colors.surface : colors.surface2, ...(isPhone ? { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH } : null) }]}
            />
            {addError ? (
              <Text testID="add-customer-error" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                {addError}
              </Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setAddOpen(false)} style={[styles.mBtn, isPhone && styles.obsidianBtnPhone, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { flex: 1, borderRadius: 17, paddingVertical: 10, alignItems: "center", backgroundColor: "#FFFFFF" } : null) }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
              </Pressable>
              <Pressable
                testID="add-customer-confirm"
                onPress={handleAddCustomer}
                style={[styles.mBtn, isPhone && styles.obsidianBtnPhone, { backgroundColor: isPhone ? "#0A7AFF" : colors.accent2, borderColor: isPhone ? OBSIDIAN.secondary : colors.accent2, ...(isPhone ? { flex: 1, borderRadius: 17, paddingVertical: 10, alignItems: "center" } : null) }]}>
                <Text style={{ color: isPhone ? "#FFFFFF" : colors.onAccent, fontWeight: "700" }}>Tạo đơn cho khách này</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  obsidianBtnPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" },
  obsidianModalPhone: { borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap },
  obsidianInputPhone: { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH, backgroundColor: OBSIDIAN.inputBg, borderColor: OBSIDIAN.inputRim, color: OBSIDIAN.ink, fontSize: 15 },
  obsidianMethodPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, justifyContent: "center" },

  container: { paddingHorizontal: 18, paddingTop: 8, gap: 12 },
  containerWide: { width: "100%", paddingHorizontal: 4, paddingTop: 2, paddingBottom: 48, gap: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  primaryBtn: { paddingHorizontal: 14, paddingVertical: 13, borderRadius: 14 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  kpiRow: { flexDirection: "row", gap: 14, flexWrap: "wrap" },
  kpiCard: { flex: 1, flexBasis: 0, minWidth: 0, borderRadius: 22, borderWidth: 1, padding: 18 },
  // Tong cong no full-width (demo kpi-grid 2 cot): so tien dai that
  // khong ep vao the 1/3 (long ~84px o 412, ~67px o 360 -> ellipsis).
  kpiDebtCard: { flexBasis: "100%" },
  heroLbl: { fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase" },
  heroVal: { fontSize: 21, fontWeight: "600", marginTop: 4, fontVariant: ["tabular-nums"] },
  filterRow: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, height: 48, gap: 8, minWidth: 220 },
  searchInput: { flex: 1, fontSize: 14 },
  filterChip: { paddingHorizontal: 12, height: 48, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  list: { gap: 10 },
  pageTitleWindows: { fontSize: 34, fontWeight: "800", letterSpacing: -0.8, lineHeight: 40 },
  tableCard: { flex: 1, minWidth: 860, borderWidth: 1, borderRadius: 22, overflow: "hidden" },
  tableHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14 },
  tableRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1 },
  th: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.8 },
  cell: { fontSize: 13.5 },
  cellStrong: { fontSize: 14.5, fontWeight: "700" },
  cellSub: { fontSize: 12, marginTop: 3 },
  cellMoney: { fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  empty: { fontSize: 13.5, padding: 24 },
  colCustomer: { flex: 1, minWidth: 220 },
  colTx: { width: 170 },
  colMoney: { width: 140 },
  colAction: { width: 110, alignItems: "flex-start" },
  card: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 10 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  name: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 12, marginTop: 3 },
  paidAmt: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  collectBtn: { alignSelf: "flex-start", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  historyBox: { borderWidth: 1, borderRadius: 16, padding: 10, gap: 6 },
  historyRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  historyText: { fontSize: 12, flex: 1 },
  historyAmt: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.6)", justifyContent: "center", padding: 16 },
  modalCard: { width: "100%", maxWidth: 520, alignSelf: "center", borderWidth: 1, borderRadius: 24, padding: 22, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  debtItem: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13 },
  twoCol: { flexDirection: "row", gap: 8 },
  methodBtn: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 13, alignItems: "center" },
  textInput: { borderWidth: 1, borderRadius: 14, height: 48, paddingHorizontal: 14, fontSize: 14 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 },
  mBtn: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
});
