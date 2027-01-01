import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { GlassPressable as Pressable, GlassSegmented } from "@/components/liquid-glass";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import {
  Modal,
  Pressable as RNPressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { ConfirmModal } from "@/components/confirm-modal";
import { MoneyInput } from "@/components/money-input";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { ScreenContainer, useBottomInset } from "@/components/screen-container";
import { contentBottomPadding } from "@/lib/floating-nav";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SquircleIcon } from "@/components/squircle-icon";
import { V45, V45Head, V45Icon, V45Kpis, V45PrimaryButton, V45_PRIMARY_GRADIENT } from "@/components/v45-ui";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { copyText } from "@/lib/clipboard";
import { useShowCost } from "@/lib/counter-mode";
import { useStore } from "@/lib/store-provider";
import { subscribeRobotPendingAction, takeRobotPendingAction } from "@/features/ai-bot/robot-draft-store";
import { buildRobotCashNote } from "@/features/ai-bot/robot-intent";
import { cachedSummary, periodCacheKey } from "@/lib/summary-cache";
import {
  CASH_CATEGORY_LABELS,
  computeCashbookSummary,
  formatDisplayDate,
  formatVnd,
  formatVndRoundedDisplay,
  isYmd,
  todayYmd,
  type CashbookSummary,
  type CashCategory,
  type JournalEntry,
  type PaymentMethod,
  type PeriodFilter,
} from "@/shared/money-engine";

// Ghi chú khi 2 chế độ tháng Sổ quỹ cho số giống nhau (10/12) — chữ Y NGUYÊN,
// không sửa 1 từ. Chỉ hiện ở kỳ 1 tháng cụ thể, không hiện ở kỳ "Toàn năm".
export const MODES_EQUAL_NOTE =
  "";

/** So 7 số trên thẻ tóm tắt (không so debtTotal: nợ toàn thời gian, không phụ thuộc kỳ). */
export function cashbookModeSummariesEqual(a: CashbookSummary, b: CashbookSummary): boolean {
  return (
    a.openingBalance === b.openingBalance &&
    a.thu === b.thu &&
    a.chiCash === b.chiCash &&
    a.chiTienLe === b.chiTienLe &&
    a.endBalance === b.endBalance &&
    a.vonBan === b.vonBan &&
    a.profitNet === b.profitNet &&
    a.profitGross === b.profitGross &&
    a.expenses === b.expenses
  );
}

/** Cổng hiện ghi chú: kỳ 1 tháng cụ thể + 2 mode giống hệt 7 số. */
export function shouldShowModesEqualNote(
  period: PeriodFilter,
  a: CashbookSummary,
  b: CashbookSummary,
): boolean {
  return period.month !== "all" && cashbookModeSummariesEqual(a, b);
}

// Đối soát (mockup Manus, anh chốt 15/12): thẻ chính gọn Số dư hiện
// tại/Thu/Chi/Lời/Còn nợ; Đầu kỳ/Cuối kỳ chỉ hiện trong sheet Đối soát
// kỳ. Mọi số lấy từ computeCashbookSummary sẵn có của kỳ + chế độ đang
// xem, không tính tiền riêng ở màn. Chi ở thẻ chính + sheet là chi KHÔNG
// gồm hoàn (Hoàn tách riêng như mockup) nên chi + hoan = summary.chiCash
// và Cuối kỳ = Đầu kỳ + Thu − Chi − Hoàn, không trừ đôi khoản hoàn.
export interface CashbookReconcile {
  /** Số dư hiện tại toàn thời gian (= allTimeBalance, khớp Dashboard). */
  currentBalance: number;
  openingBalance: number;
  thu: number;
  /** Chi trong kỳ không gồm hoàn tiền. */
  chi: number;
  /** Hoàn tiền trong kỳ (dòng order_refund/ticket_refund, như chip Hoàn). */
  hoan: number;
  /** Phát sinh trong kỳ = thu − chi − hoan. */
  phatSinh: number;
  endBalance: number;
  profitNet: number;
  /** Lời (gross, chưa trừ chi) + chi vận hành: profitNet = profitGross − expenses. */
  profitGross: number;
  expenses: number;
  /** Còn nợ toàn thời gian (không lọc kỳ). */
  debtTotal: number;
}

export function cashbookReconcile(summary: CashbookSummary): CashbookReconcile {
  const hoan = summary.entries
    .filter((e) => e.sourceType === "order_refund" || e.sourceType === "ticket_refund")
    .reduce((s, e) => s + e.chi, 0);
  const chi = summary.chiCash - hoan;
  return {
    currentBalance: summary.allTimeBalance,
    openingBalance: summary.openingBalance,
    thu: summary.thu,
    chi,
    hoan,
    phatSinh: summary.thu - chi - hoan,
    endBalance: summary.endBalance,
    profitNet: summary.profitNet,
    profitGross: summary.profitGross,
    expenses: summary.expenses,
    debtTotal: summary.debtTotal,
  };
}

/** Nhãn kỳ đang xem cho đầu sheet Đối soát. */
export function cashbookPeriodLabel(period: PeriodFilter): string {
  if (period.month === "all") return `Toàn năm ${period.year}`;
  if (period.mode === "week" && period.weekStart && period.weekEnd) {
    return `${formatDisplayDate(period.weekStart)} – ${formatDisplayDate(period.weekEnd)}`;
  }
  return `Tháng ${period.month}/${period.year}`;
}

// Demo Android 5.0 (15/12, anh chốt): màn phụ của Giao dịch đổi áo cùng
// tông kính tối + vàng trên điện thoại/màn hẹp; Windows dùng V45.
const DEMO = {
  gold: "#0A7AFF",
  gold2: OBSIDIAN.secondary,
  text: "#0A0B0F",
  muted: "#5F646E",
  card: "#FFFFFF",
  line: "rgba(110,155,200,0.45)",
  dark: "#0A0B0F",
  green: "#14663F",
  red: "#C2493E",
};

// Windows V45: áo tối demo chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:
const AVATAR_TONES = {
  green: { bg: "rgba(20,102,63,0.12)", fg: "#14663F" },
  red: { bg: "rgba(251,113,133,0.11)", fg: "#C2493E" },
  orange: { bg: "#FBEED3", fg: "#8A5A00" },
} as const;

export default function CashbookScreen() {
  const router = useRouter();
  const baseColors = useColors();
  const bottomInset = useBottomInset();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isPhone = useIsPhoneFrame();
  const colors = baseColors;
  const {
    dataset,
    period,
    cashbookMode,
    setCashbookMode,
    syncing,
    notify,
    addManualCash,
    deleteManualCash,
    manualCashAddRequested,
    setManualCashAddRequested,
  } = useStore();

  const [addOpen, setAddOpen] = useState(false);
  const [kind, setKind] = useState<"thu" | "chi">("chi");
  const [amount, setAmount] = useState(0);
  // 22/12 vong 2: khong mac dinh phuong thuc ghi thu/chi tay.
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [category, setCategory] = useState<CashCategory>("operating");
  const [note, setNote] = useState("");
  const [cashDate, setCashDate] = useState(todayYmd());
  const [addError, setAddError] = useState("");
  useEffect(() => {
    if (manualCashAddRequested) {
      setManualCashAddRequested(false);
      setCashDate(todayYmd());
      setAddError("");
      setMethod(null);
      setAddOpen(true);
    }
  }, [manualCashAddRequested, setManualCashAddRequested]);
  // Robot nội bộ 28/12: nháp thu/chi điền modal Sổ quỹ sẵn có, ADMIN
  // xác nhận Lưu mới ghi quỹ. Robot không tự ghi thu/chi.
  const robotCashHandledRef = React.useRef<Set<string>>(new Set());
  useEffect(() => {
    const consume = () => {
      const action = takeRobotPendingAction("cash");
      if (!action || action.draft.type !== "cash" || robotCashHandledRef.current.has(action.id)) return;
      robotCashHandledRef.current.add(action.id);
      const d = action.draft;
      setKind(d.kind);
      setAmount(d.amount);
      setNote(buildRobotCashNote(d.kind, d.category, d.note, dataset));
      setCategory(d.category);
      setMethod(d.method);
      setCashDate(todayYmd());
      setAddError(action.warnings.join(" "));
      setAddOpen(true);
      notify("success", "Robot đã điền nháp thu/chi — anh kiểm rồi bấm Lưu sổ quỹ.");
    };
    consume();
    return subscribeRobotPendingAction(consume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset]);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  // Đợt v2.0 (chế độ quầy): ô VỐN HÀNG BÁN / LỜI RÒNG + "Gốc · Lời" mỗi dòng
  // gate bằng showCost (màn này chỉ ADMIN vào được, nút toggle luôn hiện).
  const showCost = useShowCost();

  // Đợt v2.0 (Giai đoạn 4): lọc Thu/Chi + modal chi tiết giao dịch.
  const [txFilter, setTxFilter] = useState<"all" | "thu" | "chi" | "hoan">("all");
  const [txDetail, setTxDetail] = useState<JournalEntry | null>(null);
  // Sheet Đối soát (mockup 15/12): chỉ xem, không chốt/khóa kỳ.
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [cashInfoOpen, setCashInfoOpen] = useState(false);
  const cashParams = useLocalSearchParams<{ doisoat?: string }>();
  const doisoatHandled = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (cashParams.doisoat && doisoatHandled.current !== cashParams.doisoat) {
      doisoatHandled.current = cashParams.doisoat;
      setReconcileOpen(true);
    }
  }, [cashParams.doisoat]);

  // Sổ quỹ tính trên TOÀN BỘ dòng tiền (dataset.cash) — cùng 1 đầu vào với
  // Dashboard (index.tsx) và settings.tsx, để 1 luật = 1 implementation
  // trong buildJournalEntries. LỆCH 400K 08/12 (DH0120): màn này từng lọc
  // bỏ dòng thu của đơn đã hủy/hoàn (visibleCash) mà giữ dòng chi hoàn,
  // trong khi buildJournalEntries chỉ bù dòng thu đối ứng cho đơn legacy
  // statusBeforeCancel='paid' — đơn trả 1 phần (statusBeforeCancel=
  // 'partial') như DH0120 (thu 400k, hoàn 400k) mất luôn chân thu nên
  // CUỐI KỲ thiếu 400k so với SỐ DƯ THỰC KÉT của Dashboard (dùng cash đủ).
  // Nhánh đơn hủy/hoàn trong buildJournalEntries đã giữ cặp bút toán kép
  // THU gốc + CHI hoàn (ghi chú "Thu gốc (đã hoàn)") nên không lọc ở màn
  // nữa: lọc ở đây là implementation thứ hai, lệch với Dashboard.
  const summary = useMemo(() => {
    if (!dataset) return null;
    return cachedSummary(dataset, `cashbook:${periodCacheKey(period)}:${cashbookMode}`, () =>
      computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode),
    );
  }, [cashbookMode, dataset, period]);

  // Đợt v2.0 (Giai đoạn 4): danh sách đã lọc Thu/Chi + số đếm từng chip.
  const filteredEntries = useMemo(() => {
    if (!summary) return [];
    if (txFilter === "thu") return summary.entries.filter((e) => e.thu > 0);
    if (txFilter === "chi") return summary.entries.filter((e) => e.chi > 0);
    if (txFilter === "hoan")
      return summary.entries.filter(
        (e) => e.sourceType === "order_refund" || e.sourceType === "ticket_refund",
      );
    return summary.entries;
  }, [summary, txFilter]);
  const thuCount = summary ? summary.entries.filter((e) => e.thu > 0).length : 0;
  const chiCount = summary ? summary.entries.filter((e) => e.chi > 0).length : 0;
  const hoanCount = summary
    ? summary.entries.filter(
        (e) => e.sourceType === "order_refund" || e.sourceType === "ticket_refund",
      ).length
    : 0;

  // Summary của mode còn lại — chỉ để so 7 số với mode đang bật, không đổi
  // summary hiển thị (vẫn chọn theo cashbookMode).
  const otherModeSummary = useMemo(() => {
    if (!dataset) return null;
    const otherMode = cashbookMode === "collect" ? "order" : "collect";
    return cachedSummary(dataset, `cashbook:${periodCacheKey(period)}:${otherMode}`, () =>
      computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, otherMode),
    );
  }, [cashbookMode, dataset, period]);

  const showModesEqualNote =
    summary && otherModeSummary ? shouldShowModesEqualNote(period, summary, otherModeSummary) : false;

  async function handleAddCash() {
    const date = cashDate.trim();
    if (!isYmd(date)) {
      setAddError("Ngày thu/chi không đúng định dạng YYYY-MM-DD (VD: 2026-12-01).");
      return;
    }
    if (!(amount > 0)) {
      setAddError("Số tiền phải lớn hơn 0đ.");
      return;
    }
    if (!method) {
      setAddError("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.");
      return;
    }
    try {
      await addManualCash({ kind, amount, method, category, note, date });
    } catch {
      setAddError("Lưu sổ quỹ thất bại, hãy kiểm tra lại rồi thử lại.");
      return;
    }
    setAddOpen(false);
    setAmount(0);
    setNote("");
    setCashDate(todayYmd());
    setAddError("");
  }

  // Sổ quỹ chứa vốn/lời/số dư nên chỉ ADMIN. (08/12, đợt tổng thể Dashboard + quyền SALES).
  return (
    <AdminOnlyGate>
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView
        style={isWide && !isPhone ? styles.scrollWide : { flex: 1, marginBottom: contentBottomPadding(bottomInset) - 12 }}
        contentContainerStyle={[
          styles.container,
          isWide && styles.containerWide,
          isPhone && { paddingHorizontal: 18, paddingTop: 8 },
          // Fix 15/12: padding đáy theo insets.bottom thật, vượt đỉnh nav nổi.
          !isWide && { paddingBottom: 16 },
        ]}
      >
        {!isPhone ? (
          <V45Head
            eyebrow="SỔ QUỸ"
            title="Sổ quỹ thu / chi"
            sub="Màn chính gọn; Đầu kỳ và Cuối kỳ chỉ mở trong Đối soát."
            compact={width <= 1500}
            right={null}
          />
        ) : null}
        <View style={[styles.headerRow, isPhone && { alignItems: "flex-start", gap: 10 }]}>
          {!isPhone ? null : (
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.demoEyebrow}>Giao dịch</Text>
              <Text style={styles.demoH1}>Sổ quỹ thu / chi</Text>
            </View>
          )}
          {isPhone ? (
          <Pressable
            onPress={() => { setCashDate(todayYmd()); setAddError(""); setMethod(null); setAddOpen(true); }}
            style={[
              styles.primaryBtn,
              isWide && styles.primaryBtnWide,
              isPhone
                ? { backgroundColor: DEMO.gold, borderRadius: 999, minHeight: 48, paddingHorizontal: 16, justifyContent: "center" }
                : { backgroundColor: isWide ? "#7C3AED" : colors.primary },
            ]}
          >
            {isPhone ? <SquircleIcon name="plus" size={28} /> : <V45Icon name="plus" size={16} color="#FFFFFF" />}
            <Text numberOfLines={1} style={[styles.primaryBtnText, { color: "#FFFFFF" }]}>Ghi thu / chi</Text>
          </Pressable>
          ) : null}
        </View>

        {isPhone ? (
          <GlassSegmented
            testID="cashbook-segmented"
          changeDelayMs={160}
            value="cashbook"
            onChange={(key) => {
              if (key === "orders") router.navigate("/(tabs)/transactions");
              if (key === "debt") router.navigate("/(tabs)/customers");
            }}
            options={[
              { key: "orders", label: "Đơn hàng", testID: "cashbook-seg-orders" },
              { key: "cashbook", label: "Sổ quỹ", testID: "cashbook-seg-cashbook" },
              { key: "debt", label: "Khách nợ", testID: "cashbook-seg-debt" },
            ]}
          />
        ) : null}

        {/* Chuyển đổi 2 chế độ tháng: Tiền vào két vs Theo tháng làm việc */}
        <View
          style={[
            styles.modeBar,
            isWide && styles.modeBarWide,
            isPhone
              ? { backgroundColor: OBSIDIAN.panel, borderColor: OBSIDIAN.rim, borderRadius: 999, padding: 3, gap: 3 }
              : { backgroundColor: "rgba(255,255,255,0.06)", borderColor: "transparent", alignSelf: "flex-start", width: 470, maxWidth: "100%", borderRadius: 999, padding: 3, gap: 3 },
          ]}
        >
          <Pressable
            onPress={() => setCashbookMode("collect")}
            style={[
              styles.modeBtn,
              isPhone ? { borderRadius: 999, minHeight: 48, justifyContent: "center", paddingHorizontal: 8 } : isWide ? { borderRadius: 999, flex: 1, paddingHorizontal: 16 } : null,
              {
                backgroundColor:
                  cashbookMode === "collect"
                    ? isPhone
                      ? OBSIDIAN.fchipOn
                      : "rgba(255,255,255,0.15)"
                    : "transparent",
              },
            ]}
          >
            <Text
              style={[
                styles.modeBtnText,
                {
                  color:
                    cashbookMode === "collect"
                      ? isPhone
                        ? OBSIDIAN.ink
                        : "#FFFFFF"
                      : isPhone
                        ? DEMO.muted
                        : colors.foreground,
                },
              ]}
            >
              Tiền vào két
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setCashbookMode("order")}
            style={[
              styles.modeBtn,
              isPhone ? { borderRadius: 999, minHeight: 48, justifyContent: "center", paddingHorizontal: 8 } : isWide ? { borderRadius: 999, flex: 1, paddingHorizontal: 16 } : null,
              {
                backgroundColor:
                  cashbookMode === "order"
                    ? isPhone
                      ? OBSIDIAN.fchipOn
                      : "rgba(255,255,255,0.15)"
                    : "transparent",
              },
            ]}
          >
            <Text
              style={[
                styles.modeBtnText,
                {
                  color:
                    cashbookMode === "order"
                      ? isPhone
                        ? OBSIDIAN.ink
                        : "#FFFFFF"
                      : isPhone
                        ? DEMO.muted
                        : colors.foreground,
                },
              ]}
            >
              Theo tháng làm việc
            </Text>
          </Pressable>
        </View>

        {showModesEqualNote && !isPhone ? (
          <Text testID="modes-equal-note" style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 12 }}>
            {MODES_EQUAL_NOTE}
          </Text>
        ) : null}

        {summary ? (
          <>
            {/* Thẻ chính gọn theo mockup Đối soát (15/12): 5 số hằng
                ngày; số đối chiếu đầu/cuối kỳ nằm trong sheet, bấm nút
                dưới thẻ mới mở. Số từ cashbookReconcile(summary) — cùng
                summary của kỳ + chế độ đang xem. */}
            {(() => {
              const rec = cashbookReconcile(summary);
              const fg = isPhone ? DEMO.text : colors.foreground;
              const muted = isPhone ? DEMO.muted : colors.muted;
              const green = isPhone ? DEMO.green : colors.success;
              const red = isPhone ? DEMO.red : colors.error;
              if (!isPhone) {
                return (
                  <View style={{ gap: 14 }}>
                    <V45Kpis
                      items={[
                        { label: "SỐ DƯ HIỆN TẠI", value: formatVnd(rec.currentBalance), sub: summary.reconciled ? "Khớp quỹ" : "Kiểm tra quỹ", testID: "cashbook-current-balance" },
                        { label: "THU TRONG KỲ · GỘP", value: `+${formatVnd(rec.thu)}`, sub: cashbookMode === "collect" ? "Tiền vào két" : "Theo tháng làm việc", testID: "cashbook-thu" },
                        { label: "CHI TRONG KỲ · CHƯA HOÀN", value: rec.chi > 0 ? `−${formatVnd(rec.chi)}` : formatVnd(0), testID: "cashbook-chi" },
                        { label: "HOÀN TRONG KỲ", value: rec.hoan > 0 ? `−${formatVnd(rec.hoan)}` : formatVnd(0), testID: "cashbook-hoan" },
                        showCost
                          ? { label: "LỜI RÒNG SAU CHI", value: formatVnd(rec.profitNet), sub: `${cashbookMode === "collect" ? "Lời tiền vào két" : "Lời theo tháng làm việc"} ${formatVnd(rec.profitGross)} − chi vận hành ${formatVnd(rec.expenses)} · Còn nợ ${formatVnd(rec.debtTotal)}`, testID: "cashbook-profit" }
                          : { label: "CÒN NỢ", value: formatVnd(rec.debtTotal), testID: "cashbook-debt" },
                      ]}
                    />
                    <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
                      <V45PrimaryButton label="+ Ghi thu / chi" onPress={() => { setCashDate(todayYmd()); setAddError(""); setMethod(null); setAddOpen(true); }} />
                      <Pressable
                        testID="cashbook-reconcile-open"
                        accessibilityRole="button"
                        onPress={() => setReconcileOpen(true)}
                        style={{ minHeight: 46, borderRadius: 16, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 }}
                      >
                        <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "800" }}>{period.month === "all" ? "Đối soát toàn năm" : "Đối soát kỳ"}</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              }
              return (
                <View
                  testID="cashbook-main-card"
                  style={[
                    styles.heroPanel,
                    { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 18, padding: 14, gap: 10 },
                  ]}
                >
                  <View style={styles.heroTopRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.heroLbl, { color: muted }]}>SỐ DƯ HIỆN TẠI (làm tròn 100đ)</Text>
                      <Text
                        testID="cashbook-current-balance"
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[styles.currentBalance, { color: fg }]}
                      >
                        {formatVndRoundedDisplay(rec.currentBalance)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 6 }}>
                      <Text
                        style={[
                          styles.balancePill,
                          summary.reconciled
                            ? { color: green, borderColor: green }
                            : { color: red, borderColor: red },
                        ]}
                      >
                        {summary.reconciled ? "Khớp quỹ" : "Kiểm tra quỹ"}
                      </Text>
                      <Pressable
                        testID="cashbook-info-open"
                        accessibilityLabel="Giải thích Sổ quỹ"
                        onPress={() => setCashInfoOpen(true)}
                        style={{ width: 48, height: 48, borderRadius: 999, borderWidth: 1, borderColor: DEMO.line, alignItems: "center", justifyContent: "center", backgroundColor: OBSIDIAN.inputBg }}
                      >
                        <Text style={{ color: DEMO.gold, fontSize: 17, fontWeight: "800" }}>i</Text>
                      </Pressable>
                    </View>
                  </View>
                  <View style={[styles.divider, { backgroundColor: DEMO.line }]} />
                  <View style={styles.heroRow}>
                    <View style={styles.heroCell}>
                      <Text style={[styles.heroLbl, { color: muted }]}>{cashbookMode === "collect" ? "Tiền vào két trong kỳ" : "Thu theo tháng làm việc"}</Text>
                      <Text testID="cashbook-thu" numberOfLines={1} style={[styles.heroVal, { color: green }]}>
                        +{formatVndRoundedDisplay(rec.thu)}
                      </Text>
                    </View>
                    <View style={styles.heroCell}>
                      <Text style={[styles.heroLbl, { color: muted }]}>Chi trong kỳ</Text>
                      <Text testID="cashbook-chi" numberOfLines={1} style={[styles.heroVal, { color: red }]}>
                        {rec.chi > 0 ? `−${formatVndRoundedDisplay(rec.chi)}` : formatVnd(0)}
                      </Text>
                    </View>
                  </View>
                  <View style={[styles.heroRow, { alignItems: "center" }]}>
                    <View style={styles.heroCell}>
                      <Text style={[styles.heroLbl, { color: muted }]}>Hoàn tiền trong kỳ</Text>
                      <Text testID="cashbook-hoan" numberOfLines={1} style={[styles.heroVal, { color: red }]}>
                        {rec.hoan > 0 ? `−${formatVndRoundedDisplay(rec.hoan)}` : formatVnd(0)}
                      </Text>
                    </View>
                    <Pressable
                      testID="cashbook-reconcile-open"
                      onPress={() => setReconcileOpen(true)}
                      style={[styles.reconcileBtn, { flex: 1, borderColor: DEMO.line, backgroundColor: OBSIDIAN.inputBg, minHeight: 48 }]}
                    >
                      <Text numberOfLines={1} style={[styles.reconcileBtnText, { color: fg }]}>{period.month === "all" ? "Đối soát toàn năm" : "Đối soát kỳ"}</Text>
                      <Text style={{ color: DEMO.gold, fontSize: 16, fontWeight: "800" }}>›</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })()}

            {/* Danh sách dòng sổ quỹ */}
            <View
              style={[
                styles.panel,
                isWide && styles.panelWide,
                isPhone
                  ? { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, padding: 0 }
                  : { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {isPhone ? (
              <Text style={[styles.sectionTitle, { color: DEMO.text }]}>
                Chi tiết sổ cái ({summary.entries.length} dòng)
              </Text>
              ) : null}
              {/* 17/12 (lai-ty-le-1712): "Lời" mỗi dòng = lãi tỷ lệ tiền đã
                  thu thật của lần thu đó; dòng hoàn trừ lời theo tỷ lệ.
                  Hiện cả điện thoại + Windows. */}
              
              {/* Đợt v2.0 (Giai đoạn 4): chip lọc Tất cả/Khoản thu/Khoản chi + đếm. */}
              {!isPhone ? (
                <View testID="windows-cashbook-table" style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ flex: 1, minWidth: 160, color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Nội dung</Text>
                  <Text style={{ width: 140, textAlign: "right", color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Thu / Chi</Text>
                  <Text style={{ width: 210, textAlign: "right", color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Gốc · Lời</Text>
                  <View style={{ width: 38 }} />
                </View>
              ) : null}
              {(
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                {([
                  { key: "all", label: isPhone ? `Tất cả (${summary.entries.length})` : "Tất cả" },
                  { key: "thu", label: isPhone ? `Thu (${thuCount})` : "Khoản thu" },
                  { key: "chi", label: isPhone ? `Chi (${chiCount})` : "Khoản chi" },
                  { key: "hoan", label: isPhone ? `Hoàn (${hoanCount})` : "Hoàn tiền" },
                ] as const).map((chip) => {
                  const active = txFilter === chip.key;
                  return (
                    <Pressable
                      key={chip.key}
                      testID={`cashbook-filter-${chip.key}`}
                      onPress={() => setTxFilter(chip.key)}
                      style={{
                        minHeight: isPhone ? 48 : undefined,
                        justifyContent: "center",
                        paddingHorizontal: isPhone ? 13 : isWide ? 15 : 11,
                        paddingVertical: isPhone ? 8 : isWide ? 8 : 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: isPhone
                          ? active
                            ? OBSIDIAN.fchipOn
                            : DEMO.line
                          : active
                            ? colors.selectedBorder
                            : colors.border,
                        backgroundColor: isPhone
                          ? active
                            ? OBSIDIAN.fchipOn
                            : "transparent"
                          : active
                            ? colors.selectedBg
                            : colors.surface,
                      }}
                    >
                      <Text
                        style={{
                          color: isPhone
                            ? active
                              ? OBSIDIAN.ink
                              : DEMO.muted
                            : active
                              ? isWide ? "#FFFFFF" : colors.primary
                              : colors.foreground,
                          fontSize: isWide ? 13 : 12,
                          fontWeight: "700",
                        }}
                      >
                        {chip.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              )}
              {filteredEntries.length === 0 ? (
                <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 13, paddingVertical: 14 }}>
                  {txFilter === "all"
                    ? "Chưa có dòng thu/chi nào trong kỳ này."
                    : txFilter === "hoan"
                      ? "Không có khoản hoàn tiền nào trong kỳ này."
                      : "Không có khoản thu/chi nào trong kỳ này."}
                </Text>
              ) : (
                filteredEntries.map((entry) => {
                  const displayYmd = cashbookMode === "order" ? entry.originYmd : entry.collectYmd;
                  const isRefund =
                    entry.sourceType === "order_refund" || entry.sourceType === "ticket_refund";
                  const tone = isRefund
                    ? AVATAR_TONES.orange
                    : entry.thu > 0
                      ? AVATAR_TONES.green
                      : AVATAR_TONES.red;
                  const glyph = isRefund ? "↩" : entry.thu > 0 ? "↙" : "↗";
                  const RowPressable: any = isPhone ? Pressable : RNPressable;
                  return (
                    <RowPressable
                      key={entry.id}
                      onPress={() => setTxDetail(entry)}
                      style={[
                        styles.entryRow,
                        isWide && styles.entryRowWide,
                        isPhone
                          ? {
                              backgroundColor: DEMO.card,
                              borderWidth: 1,
                              borderColor: DEMO.line,
                              borderRadius: 21,
                              padding: 14,
                              marginBottom: 10,
                            }
                          : { borderBottomColor: colors.border },
                      ]}
                    >
                      {isPhone ? (
                        <View style={[styles.demoAvatar, { backgroundColor: tone.bg }]}>
                          <Text style={{ color: tone.fg, fontSize: 16, fontWeight: "900" }}>{glyph}</Text>
                        </View>
                      ) : null}
                      <View style={{ flex: 1, gap: 2, minWidth: isPhone ? 0 : 160, ...(isPhone ? null : {}) }}>
                        <Text style={[styles.entryNote, { color: isPhone ? DEMO.text : colors.foreground }]} numberOfLines={isPhone ? undefined : 1}>
                          {entry.note}
                        </Text>
                        <Text style={[styles.entryMeta, { color: isPhone ? DEMO.muted : colors.muted }]}>
                          {formatDisplayDate(displayYmd)} ·{" "}
                          {entry.method === "chuyen_khoan" ? "Chuyển khoản" : "Tiền mặt"}
                          {entry.category ? ` · ${CASH_CATEGORY_LABELS[entry.category]}` : ""}
                          {/* 13/12 (V6): nhãn Nguồn — dòng phiếu hiện "Phiếu sửa chữa",
                              dòng đơn hiện "Đơn hàng", dòng tay hiện "Thủ công". */}
                          {` · Nguồn: ${
                            entry.sourceType.startsWith("ticket")
                              ? "Phiếu sửa chữa"
                              : entry.sourceType.startsWith("order")
                                ? "Đơn hàng"
                                : "Thủ công"
                          }`}
                          {/* Ngày làm việc khi khác ngày hiển thị (vd dòng phiếu
                              thu ở tháng khác tháng trả máy). */}
                          {entry.originYmd && entry.originYmd !== displayYmd
                            ? ` · Ngày làm việc: ${formatDisplayDate(entry.originYmd)}`
                            : ""}
                        </Text>
                      </View>
                      <View style={[styles.numsCol, !isPhone && { width: 368, flexDirection: "row", alignItems: "center", gap: 18, marginLeft: "auto" }]}>
                        {entry.thu > 0 ? (
                          <Text style={[styles.amtText, { color: isPhone ? DEMO.green : colors.success }, !isPhone && { width: 140, textAlign: "right" }]}>
                            +{formatVnd(entry.thu)}
                          </Text>
                        ) : null}
                        {entry.chi > 0 ? (
                          <Text style={[styles.amtText, { color: isPhone ? DEMO.red : colors.error }, !isPhone && { width: 140, textAlign: "right" }]}>
                            −{formatVnd(entry.chi)}
                          </Text>
                        ) : null}
                        {showCost ? (
                          <Text style={[styles.subNum, { color: isPhone ? DEMO.muted : colors.muted }, !isPhone && { width: 210, textAlign: "right" }]}>
                            Gốc: {entry.cost === null ? "—" : formatVnd(entry.cost)} · Lời:{" "}
                            {entry.profit === null ? "—" : formatVnd(entry.profit)}
                          </Text>
                        ) : null}
                      </View>
                      {entry.deletable && entry.cashEntryId ? (
                        <Pressable
                          onPress={() => setDeleteId(entry.cashEntryId!)}
                          style={[
                            styles.delBtn, isPhone && styles.obsidianBtnPhone,
                            isPhone
                              ? { borderColor: DEMO.line, backgroundColor: AVATAR_TONES.red.bg, borderRadius: 12 }
                              : { borderColor: colors.border },
                          ]}
                        >
                          <IconSymbol name="trash.fill" size={16} color={isPhone ? DEMO.red : colors.error} />
                        </Pressable>
                      ) : null}
                    </RowPressable>
                  );
                })
              )}
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Modal Ghi thu/chi tay */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={addOpen} transparent animationType="none" onRequestClose={() => setAddOpen(false)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>Ghi phiếu thu / chi thủ công</Text>
            <View style={styles.twoCol}>
              {(["chi", "thu"] as const).map((k) => (
                <Pressable
                  key={k}
                  onPress={() => setKind(k)}
                  style={[
                    styles.methodBtn, isPhone && styles.obsidianMethodPhone,
                    {
                      backgroundColor: kind === k ? (k === "thu" ? colors.successSoft : colors.errorSoft) : colors.background,
                      borderColor: kind === k ? (k === "thu" ? colors.success : colors.error) : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: kind === k ? (k === "thu" ? colors.success : colors.error) : colors.foreground, fontWeight: "700" }}>
                    {k === "thu" ? "+ Khoản thu" : "− Khoản chi"}
                  </Text>
                </Pressable>
              ))}
            </View>

            <MoneyInput label="Số tiền" value={amount} onChangeValue={setAmount} />

            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setMethod(m)}
                  style={[
                    styles.methodBtn, isPhone && styles.obsidianMethodPhone,
                    {
                      backgroundColor: method === m ? colors.selectedBg : colors.background,
                      borderColor: method === m ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: method === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "600" }}>Phân loại kế toán:</Text>
              <View style={styles.catGrid}>
                {(Object.keys(CASH_CATEGORY_LABELS) as CashCategory[]).map((cat) => {
                  const active = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setCategory(cat)}
                      style={[
                        styles.catChip, isPhone && styles.obsidianBtnPhone,
                        {
                          backgroundColor: active ? colors.selectedBg : colors.background,
                          borderColor: active ? colors.selectedBorder : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? colors.primary : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                        {CASH_CATEGORY_LABELS[cat]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "600" }}>
                Ngày thu/chi (ghi lùi ngày được)
              </Text>
              <TextInput
                testID="manual-cash-date"
                value={cashDate}
                onChangeText={setCashDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
              />
            </View>
            {addError ? (
              <Text testID="manual-cash-error" style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>
                {addError}
              </Text>
            ) : null}
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Nội dung chi tiết (VD: Tiền điện, nhập linh kiện...)"
              placeholderTextColor={colors.muted}
              style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />

            <View style={styles.modalActions}>
              <Pressable onPress={() => setAddOpen(false)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={handleAddCash}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary }, !isPhone && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent" } as never)]}
              >
                <Text style={{ color: isPhone ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>Lưu sổ quỹ</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={Boolean(deleteId)}
        title="Xóa dòng sổ quỹ thủ công?"
        message="Chỉ các dòng thu/chi ghi tay mới được phép xóa. Hành động này sẽ cập nhật ngay Số dư và Lời ròng."
        confirmLabel="Xóa dòng này"
        destructive
        busy={syncing}
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (!deleteId) return;
          await deleteManualCash(deleteId);
          setDeleteId(null);
        }}
      />

      {/* Modal Chi tiết giao dịch (đợt v2.0, Giai đoạn 4): bấm 1 dòng sổ quỹ để xem + chép mã dòng. */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={txDetail !== null} transparent animationType="none" onRequestClose={() => setTxDetail(null)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>Chi tiết giao dịch</Text>
            {txDetail ? (
              <>
                <View style={{ gap: 4 }}>
                  <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "700" }}>{txDetail.note}</Text>
                  {txDetail.thu > 0 ? (
                    <Text style={{ color: colors.success, fontSize: 15, fontWeight: "800" }}>
                      +{formatVnd(txDetail.thu)}
                    </Text>
                  ) : null}
                  {txDetail.chi > 0 ? (
                    <Text style={{ color: colors.error, fontSize: 15, fontWeight: "800" }}>
                      −{formatVnd(txDetail.chi)}
                    </Text>
                  ) : null}
                  <Text style={{ color: colors.muted, fontSize: 13 }}>
                    Ngày tiền vào két: {formatDisplayDate(txDetail.collectYmd)}
                    {txDetail.originYmd && txDetail.originYmd !== txDetail.collectYmd
                      ? ` · Ngày làm việc: ${formatDisplayDate(txDetail.originYmd)}`
                      : ""}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>
                    {txDetail.method === "chuyen_khoan" ? "Chuyển khoản" : "Tiền mặt"}
                    {txDetail.category ? ` · ${CASH_CATEGORY_LABELS[txDetail.category]}` : ""}
                    {` · Nguồn: ${
                      txDetail.sourceType.startsWith("ticket")
                        ? "Phiếu sửa chữa"
                        : txDetail.sourceType.startsWith("order")
                          ? "Đơn hàng"
                          : "Thủ công"
                    }`}
                  </Text>
                  {txDetail.sourceType.startsWith("order") ? (
                    <Text style={{ color: colors.muted, fontSize: 13 }}>
                      Đơn: {dataset?.orders.find((o) => o.id === txDetail.sourceId)?.ref ?? txDetail.sourceId}
                    </Text>
                  ) : null}
                  {showCost && txDetail.profit !== null ? (
                    <Text style={{ color: colors.muted, fontSize: 13 }}>
                      Gốc: {txDetail.cost === null ? "—" : formatVnd(txDetail.cost)} · Lời lần thu này: {formatVnd(txDetail.profit)}
                    </Text>
                  ) : null}
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Mã dòng: {txDetail.id}</Text>
                </View>
              </>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={async () => {
                  if (!txDetail) return;
                  const copied = await copyText(txDetail.id);
                  notify(
                    copied ? "success" : "info",
                    copied
                      ? "Đã sao chép mã dòng"
                      : `Chưa chép tự động được trên bản này — mã dòng: ${txDetail.id}`,
                  );
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.primary, borderColor: colors.primary }, !isPhone && ({ backgroundImage: V45_PRIMARY_GRADIENT, borderColor: "transparent" } as never)]}
              >
                <Text style={{ color: isPhone ? "#FFFFFF" : "#FFFFFF", fontWeight: "700" }}>Sao chép mã đầy đủ</Text>
              </Pressable>
              <Pressable onPress={() => setTxDetail(null)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Vong 2: giai thich So quy vao (i) — card phone chi 4 so gon. */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={cashInfoOpen && summary !== null} transparent animationType="none" onRequestClose={() => setCashInfoOpen(false)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View testID="cashbook-info-sheet" style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: isPhone ? "#FFFFFF" : colors.modalSurface, borderColor: isPhone ? DEMO.line : colors.border }]}>
            <Text style={[styles.modalTitle, { color: isPhone ? DEMO.text : colors.foreground }]}>Sổ quỹ hoạt động thế nào?</Text>
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
              <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 13 }}>
                Số dư cuối kỳ = Đầu kỳ + Tiền vào két − Chi − Hoàn tiền. Card làm tròn 100đ (≈), dòng chi tiết + Đối soát xem số chính xác.
              </Text>
              <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 13 }}>
                {cashbookMode === "collect"
                  ? "Tiền vào két: tiền vào sổ đúng ngày khách trả. Ngày hẹn trả không tạo dòng thu."
                  : "Theo tháng làm việc: tiền đã thu gán về tháng làm việc của đơn/phiếu, khác tháng tiền vào két."}
              </Text>
              {showModesEqualNote ? (
                <Text testID="modes-equal-note" style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 13 }}>{MODES_EQUAL_NOTE}</Text>
              ) : null}
              {summary ? (
                <>
                  <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontSize: 13, fontWeight: "700" }}>
                    {cashbookMode === "collect" ? "Lời tiền vào két" : "Lời theo tháng làm việc"} (số chính xác): {formatVnd(cashbookReconcile(summary).profitGross)} · Chi vận hành: {formatVnd(cashbookReconcile(summary).expenses)} · Lời ròng sau chi: {formatVnd(cashbookReconcile(summary).profitNet)}
                  </Text>
                  <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontSize: 13, fontWeight: "700" }}>
                    Còn nợ toàn thời gian (số chính xác): {formatVnd(cashbookReconcile(summary).debtTotal)}
                  </Text>
                </>
              ) : null}
              <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 13 }}>
                
              </Text>
            </ScrollView>
            <View style={styles.modalActions}>
              <Pressable testID="cashbook-info-close" onPress={() => setCashInfoOpen(false)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: isPhone ? DEMO.line : colors.border }]}>
                <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontWeight: "700" }}>Đã hiểu</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {/* Sheet Đối soát (mockup Manus 15/12): Đầu kỳ + phát sinh
          Thu/Chi/Hoàn + Cuối kỳ của kỳ + chế độ đang xem, công thức tự
          tính từ summary thật. Chỉ xem — không chốt/khóa kỳ, không tạo
          giao dịch. Chi tiết Thu tiền mặt/chuyển khoản, Chi tiền lẻ,
          Vốn hàng bán dọn từ thẻ chính xuống đây, không mất số nào. */}
      <Modal statusBarTranslucent navigationBarTranslucent
        visible={reconcileOpen && summary !== null}
        transparent
        animationType="none"
        onRequestClose={() => setReconcileOpen(false)}
      >
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View
            testID="cashbook-reconcile-sheet"
            style={[
              styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone,
              styles.reconcileCard,
              {
                backgroundColor: isPhone ? "#FFFFFF" : colors.modalSurface,
                borderColor: isPhone ? DEMO.line : colors.border,
              },
            ]}
          >
            {summary
              ? (() => {
                  const rec = cashbookReconcile(summary);
                  const fg = isPhone ? DEMO.text : colors.foreground;
                  const muted = isPhone ? DEMO.muted : colors.muted;
                  const line = isPhone ? DEMO.line : colors.border;
                  const green = isPhone ? DEMO.green : colors.success;
                  const red = isPhone ? DEMO.red : colors.error;
                  const orange = isPhone ? AVATAR_TONES.orange.fg : colors.warning;
                  const badgeBg = isPhone ? DEMO.gold : colors.primary;
                  const badgeFg = isPhone ? "#FFFFFF" : "#FFFFFF";
                  const rowBg = isPhone ? "transparent" : colors.background;
                  const signed = (v: number) =>
                    v > 0 ? `+${formatVnd(v)}` : v < 0 ? `−${formatVnd(-v)}` : formatVnd(0);
                  const neg = (v: number) => (v > 0 ? `−${formatVnd(v)}` : formatVnd(0));
                  const stepRow = (
                    num: string,
                    title: string,
                    value: string,
                    testID: string,
                    valueColor: string,
                    pill = false,
                  ) => (
                    <View style={[styles.reconcileRow, { backgroundColor: rowBg, borderColor: line }]}>
                      <View style={[styles.reconcileBadge, { backgroundColor: badgeBg }]}>
                        <Text style={{ color: badgeFg, fontSize: 14, fontWeight: "900" }}>{num}</Text>
                      </View>
                      <Text style={[styles.reconcileRowTitle, { color: fg }]}>{title}</Text>
                      <Text
                        testID={testID}
                        style={[
                          styles.reconcileRowVal,
                          pill && {
                            backgroundColor: isPhone ? "rgba(110,231,183,0.12)" : colors.successSoft,
                            borderRadius: 999,
                            paddingHorizontal: 10,
                            paddingVertical: 4,
                            overflow: "hidden",
                          },
                          { color: valueColor },
                        ]}
                      >
                        {value}
                      </Text>
                    </View>
                  );
                  const detailRow = (label: string, value: string, color: string, testID?: string) => (
                    <View style={styles.reconcileDetailRow}>
                      <Text style={[styles.heroLbl, { color: muted }]}>{label}</Text>
                      <Text testID={testID} style={[styles.reconcileDetailVal, { color }]}>
                        {value}
                      </Text>
                    </View>
                  );
                  return (
                    <>
                      <ScrollView style={styles.reconcileScroll} contentContainerStyle={{ gap: 10 }}>
                        <View style={styles.heroTopRow}>
                          <Text style={[styles.modalTitle, { color: fg }]}>{period.month === "all" ? "Đối soát toàn năm" : "Đối soát kỳ"}</Text>
                          <Text style={[styles.balancePill, { color: muted, borderColor: line }]}>
                            {cashbookPeriodLabel(period)}
                          </Text>
                        </View>
                        <Text style={{ color: muted, fontSize: 12 }}>
                          {cashbookMode === "collect"
                            ? "Tiền vào két · Đầu/cuối kỳ là tiền trong két"
                            : "Theo tháng làm việc · Số dư đầu/cuối kỳ theo tháng làm việc, không phải tiền trong két"}
                        </Text>

                        {stepRow("1", cashbookMode === "collect" ? "Số dư đầu kỳ" : "Số dư đầu kỳ (tháng làm việc)", formatVnd(rec.openingBalance), "cashbook-reconcile-opening", fg)}

                        <View style={[styles.reconcileRowCol, { backgroundColor: rowBg, borderColor: line }]}>
                          <View style={styles.reconcileRowInner}>
                            <View style={[styles.reconcileBadge, { backgroundColor: badgeBg }]}>
                              <Text style={{ color: badgeFg, fontSize: 14, fontWeight: "900" }}>2</Text>
                            </View>
                            <Text style={[styles.reconcileRowTitle, { color: fg }]}>Phát sinh trong kỳ</Text>
                            <Text
                              testID="cashbook-reconcile-phatsinh"
                              style={[styles.reconcileRowVal, { color: rec.phatSinh >= 0 ? green : red }]}
                            >
                              {signed(rec.phatSinh)}
                            </Text>
                          </View>
                          <View style={[styles.divider, { backgroundColor: line }]} />
                          {detailRow("THU GỘP", `+${formatVnd(rec.thu)}`, green, "cashbook-reconcile-thu")}
                          {detailRow("CHI (CHƯA HOÀN)", neg(rec.chi), red, "cashbook-reconcile-chi")}
                          {detailRow("HOÀN", neg(rec.hoan), orange, "cashbook-reconcile-hoan")}
                        </View>

                        {stepRow("3", cashbookMode === "collect" ? "Số dư cuối kỳ" : "Số dư cuối kỳ (tháng làm việc)", formatVnd(rec.endBalance), "cashbook-reconcile-ending", green, true)}

                        <View style={[styles.reconcileFormula, { borderColor: line }]}>
                          <Text style={{ color: fg, fontSize: 13, fontWeight: "800" }}>
                            Cuối kỳ = Đầu kỳ + Thu − Chi − Hoàn
                          </Text>
                          <Text testID="cashbook-reconcile-formula" style={{ color: muted, fontSize: 12, marginTop: 4 }}>
                            {formatVnd(rec.endBalance)} = {formatVnd(rec.openingBalance)} + {formatVnd(rec.thu)} −{" "}
                            {formatVnd(rec.chi)} − {formatVnd(rec.hoan)}
                            {summary.reconciled ? " · ✓ Khớp tuyệt đối" : " · ⚠ Kiểm tra"}
                          </Text>
                        </View>

                        {detailRow("THU TIỀN MẶT", `+${formatVnd(summary.thuCash)}`, green)}
                        {detailRow("THU CHUYỂN KHOẢN", `+${formatVnd(summary.thuTransfer)}`, green)}
                        {detailRow("CHI TIỀN LẺ", neg(summary.chiTienLe), red, "cashbook-chi-tien-le")}
                        {showCost ? detailRow("VỐN HÀNG BÁN", formatVnd(summary.vonBan), fg) : null}
                      </ScrollView>
                      <View style={styles.modalActions}>
                        <Pressable
                          testID="cashbook-reconcile-close"
                          onPress={() => setReconcileOpen(false)}
                          style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: line }]}
                        >
                          <Text style={{ color: fg, fontWeight: "700" }}>Đóng</Text>
                        </Pressable>
                      </View>
                    </>
                  );
                })()
              : null}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  obsidianBtnPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" },
  obsidianModalPhone: { borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap, maxHeight: "92%" },
  obsidianInputPhone: { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH, backgroundColor: OBSIDIAN.inputBg, borderColor: OBSIDIAN.inputRim, color: OBSIDIAN.ink, fontSize: 15 },
  obsidianMethodPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, justifyContent: "center" },

  container: { paddingHorizontal: 18, paddingTop: 8, gap: 12 },
  containerWide: { width: "100%", paddingHorizontal: 20, paddingTop: 6, paddingBottom: 96, gap: 14 },
  // Windows V45: chỉ gắn khi isWide (phone không chạm).
  scrollWide: { backgroundColor: "transparent" },
  pageTitleWide: { fontSize: 34, lineHeight: 38, letterSpacing: -0.5, fontWeight: "800" },
  chipWide: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999 },
  chipTextWide: { fontSize: 13, fontWeight: "700" },
  searchBoxWide: { height: 40, borderRadius: 10, paddingHorizontal: 11 },
  cardWide: { borderRadius: 18, padding: 16 },
  badgeWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  primaryBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexShrink: 0 },
  modeBarWide: { borderRadius: 14, padding: 3 },
  heroPanelWide: { borderRadius: 18, padding: 16 },
  heroValWide: { fontSize: 21 },
  panelWide: { borderRadius: 18, padding: 16, width: "100%", alignSelf: "stretch" },
  entryRowWide: { paddingVertical: 11, width: "100%", alignSelf: "stretch" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pageTitle: { fontSize: 22, fontWeight: "800" },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 10 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  modeBar: { flexDirection: "row", borderWidth: 1, borderRadius: 12, padding: 4, gap: 4 },
  modeBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center" },
  modeBtnText: { fontSize: 12, fontWeight: "700" },
  heroPanel: { borderRadius: 14, borderWidth: 1, padding: 16, gap: 14 },
  heroRow: { flexDirection: "row", gap: 10 },
  heroCell: { flex: 1 },
  heroLbl: { fontSize: 10, fontWeight: "700", letterSpacing: 0.6 },
  heroVal: { fontSize: 17, fontWeight: "500", marginTop: 4, fontVariant: ["tabular-nums"] },
  divider: { height: 1 },
  formulaNote: { fontSize: 11, lineHeight: 16 },
  // Thẻ chính gọn + sheet Đối soát (mockup 15/12).
  heroTopRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  currentBalance: { fontSize: 36, lineHeight: 42, fontWeight: "500", letterSpacing: -0.7, marginTop: 4, fontVariant: ["tabular-nums"] },
  currentBalanceWide: { fontSize: 28, lineHeight: 34 },
  balancePill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, fontSize: 11, fontWeight: "700", overflow: "hidden" },
  heroSub: { fontSize: 11, marginTop: 2 },
  reconcileBtn: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13 },
  reconcileBtnText: { fontSize: 14, fontWeight: "700" },
  reconcileCard: { maxWidth: 520, maxHeight: "92%" },
  reconcileScroll: { flexGrow: 0 },
  reconcileRow: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 16, padding: 14 },
  reconcileRowCol: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  reconcileRowInner: { flexDirection: "row", alignItems: "center", gap: 12 },
  reconcileBadge: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  reconcileRowTitle: { flex: 1, fontSize: 15, fontWeight: "800" },
  reconcileRowVal: { fontSize: 15, fontWeight: "500", fontVariant: ["tabular-nums"] },
  reconcileDetailRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 2 },
  reconcileDetailVal: { fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  reconcileFormula: { borderWidth: 1, borderStyle: "dashed", borderRadius: 16, padding: 14 },
  panel: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  entryRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 10 },
  entryNote: { fontSize: 13, fontWeight: "700" },
  entryMeta: { fontSize: 11 },
  numsCol: { alignItems: "flex-end", gap: 2 },
  amtText: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
  subNum: { fontSize: 11, fontVariant: ["tabular-nums"] },
  delBtn: { width: 34, height: 34, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.6)", justifyContent: "center", alignItems: "center", padding: 18 },
  modalCard: { width: "100%", maxWidth: 460, borderWidth: 1, borderRadius: 16, padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  twoCol: { flexDirection: "row", gap: 8 },
  methodBtn: { flex: 1, height: 42, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  catGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  catChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 },
  modalBackdropWide: { backgroundColor: "rgba(5,6,9,0.66)", padding: 26, alignItems: "center" },
  modalCardWide: { maxWidth: 560, borderRadius: 22, padding: 22, gap: 12, backgroundColor: "#1C1D26", borderColor: "rgba(255,255,255,0.15)", shadowColor: "#000000", shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.55, shadowRadius: 60 },
  modalTitleWide: { fontSize: 18, fontWeight: "700", letterSpacing: -0.2 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  mBtnWide: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, minHeight: 38, justifyContent: "center" },
  // Demo Android 5.0 điện thoại (15/12).
  demoEyebrow: { fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase", color: OBSIDIAN.tertiary },
  demoH1: { color: OBSIDIAN.ink, fontSize: 30, lineHeight: 33, letterSpacing: -0.5, fontWeight: "800", marginTop: 5 },
  demoAvatar: { width: 48, height: 48, borderRadius: 14, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center" },
});
