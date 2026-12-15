import React, { useEffect, useMemo, useState } from "react";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { ConfirmModal } from "@/components/confirm-modal";
import { CounterModeToggle } from "@/components/counter-mode-toggle";
import { MoneyInput } from "@/components/money-input";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { ScreenContainer } from "@/components/screen-container";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { copyText } from "@/lib/clipboard";
import { useShowCost } from "@/lib/counter-mode";
import { useStore } from "@/lib/store-provider";
import {
  CASH_CATEGORY_LABELS,
  computeCashbookSummary,
  formatDisplayDate,
  formatVnd,
  isYmd,
  todayYmd,
  type CashbookSummary,
  type CashCategory,
  type JournalEntry,
  type PaymentMethod,
  type PeriodFilter,
} from "@/shared/money-engine";

// Ghi chú khi 2 chế độ tháng Sổ quỹ cho số giống nhau (10/12) — chữ Y NGUYÊN,
// không sửa 1 từ. Chỉ hiện ở kỳ 1 tháng cụ thể, không hiện ở kỳ "Cả năm".
export const MODES_EQUAL_NOTE =
  "Tháng này 2 chế độ giống nhau vì chưa có khoản thu lệch tháng.";

/** So 7 số trên thẻ tóm tắt (không so debtTotal: nợ toàn thời gian, không phụ thuộc kỳ). */
export function cashbookModeSummariesEqual(a: CashbookSummary, b: CashbookSummary): boolean {
  return (
    a.openingBalance === b.openingBalance &&
    a.thu === b.thu &&
    a.chiCash === b.chiCash &&
    a.chiTienLe === b.chiTienLe &&
    a.endBalance === b.endBalance &&
    a.vonBan === b.vonBan &&
    a.profitNet === b.profitNet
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

export default function CashbookScreen() {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isPhone = useIsPhoneFrame();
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
  const [method, setMethod] = useState<PaymentMethod>("tien_mat");
  const [category, setCategory] = useState<CashCategory>("operating");
  const [note, setNote] = useState("");
  const [cashDate, setCashDate] = useState(todayYmd());
  const [addError, setAddError] = useState("");
  useEffect(() => {
    if (manualCashAddRequested) {
      setManualCashAddRequested(false);
      setCashDate(todayYmd());
      setAddError("");
      setAddOpen(true);
    }
  }, [manualCashAddRequested, setManualCashAddRequested]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  // Đợt v2.0 (chế độ quầy): ô VỐN HÀNG BÁN / LỜI RÒNG + "Gốc · Lời" mỗi dòng
  // gate bằng showCost (màn này chỉ ADMIN vào được, nút toggle luôn hiện).
  const showCost = useShowCost();

  // Đợt v2.0 (Giai đoạn 4): lọc Thu/Chi + modal chi tiết giao dịch.
  const [txFilter, setTxFilter] = useState<"all" | "thu" | "chi" | "hoan">("all");
  const [txDetail, setTxDetail] = useState<JournalEntry | null>(null);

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
    return computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, cashbookMode);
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
    return computeCashbookSummary(dataset.orders, dataset.tickets, dataset.cash, period, otherMode);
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
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={styles.headerRow}>
          {!isPhone ? (
            <>
              <Text style={[styles.pageTitle, { color: colors.foreground }]}>Sổ quỹ</Text>
              <CounterModeToggle />
            </>
          ) : (
            <Text style={{ color: colors.foreground, fontSize: 13.5, fontWeight: "800", flex: 1 }}>Sổ quỹ thu / chi</Text>
          )}
          <Pressable
            onPress={() => { setCashDate(todayYmd()); setAddError(""); setAddOpen(true); }}
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          >
            <IconSymbol name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Ghi thu / chi</Text>
          </Pressable>
        </View>

        {!isPhone ? <PeriodBar /> : null}

        {/* Chuyển đổi 2 chế độ tháng: Tháng thu thật vs Tháng đơn gốc */}
        <View style={[styles.modeBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Pressable
            onPress={() => setCashbookMode("collect")}
            style={[
              styles.modeBtn,
              { backgroundColor: cashbookMode === "collect" ? colors.selectedBg : "transparent" },
            ]}
          >
            <Text
              style={[
                styles.modeBtnText,
                { color: cashbookMode === "collect" ? colors.primary : colors.foreground },
              ]}
            >
              Theo ngày thu tiền thật
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setCashbookMode("order")}
            style={[
              styles.modeBtn,
              { backgroundColor: cashbookMode === "order" ? colors.selectedBg : "transparent" },
            ]}
          >
            <Text
              style={[
                styles.modeBtnText,
                { color: cashbookMode === "order" ? colors.primary : colors.foreground },
              ]}
            >
              Theo ngày đơn / phiếu gốc
            </Text>
          </Pressable>
        </View>

        {showModesEqualNote ? (
          <Text testID="modes-equal-note" style={{ color: colors.muted, fontSize: 12 }}>
            {MODES_EQUAL_NOTE}
          </Text>
        ) : null}

        {summary ? (
          <>
            {/* Bảng tổng hợp 6 chỉ số khớp 100% */}
            <View style={[styles.heroPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.heroRow}>
                <View style={styles.heroCell}>
                  <Text style={[styles.heroLbl, { color: colors.muted }]}>ĐẦU KỲ</Text>
                  <Text style={[styles.heroVal, { color: colors.foreground }]}>{formatVnd(summary.openingBalance)}</Text>
                </View>
                <View style={styles.heroCell}>
                  <Text style={[styles.heroLbl, { color: colors.muted }]}>TỔNG THU</Text>
                  <Text style={[styles.heroVal, { color: colors.success }]}>+{formatVnd(summary.thu)}</Text>
                </View>
                <View style={styles.heroCell}>
                  <Text style={[styles.heroLbl, { color: colors.muted }]}>CHI TIỀN / CK</Text>
                  <Text style={[styles.heroVal, { color: colors.error }]}>
                    {summary.chiCash > 0 ? `−${formatVnd(summary.chiCash)}` : formatVnd(0)}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <View style={styles.heroRow}>
                <View style={styles.heroCell}>
                  <Text style={[styles.heroLbl, { color: colors.muted }]}>CUỐI KỲ (THỰC KÉT)</Text>
                  <Text style={[styles.heroVal, { color: colors.foreground }]}>{formatVnd(summary.endBalance)}</Text>
                </View>
                {showCost ? (
                  <View style={styles.heroCell}>
                    <Text style={[styles.heroLbl, { color: colors.muted }]}>VỐN HÀNG BÁN</Text>
                    <Text style={[styles.heroVal, { color: colors.foreground }]}>{formatVnd(summary.vonBan)}</Text>
                  </View>
                ) : null}
                {showCost ? (
                  <View style={styles.heroCell}>
                    <Text style={[styles.heroLbl, { color: colors.muted }]}>LỜI RÒNG</Text>
                    <Text style={[styles.heroVal, { color: summary.profitNet >= 0 ? colors.success : colors.error }]}>
                      {formatVnd(summary.profitNet)}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <View style={styles.heroRow}>
                <View style={styles.heroCell}>
                  <Text style={[styles.heroLbl, { color: colors.muted }]}>THU TIỀN MẶT</Text>
                  <Text style={[styles.heroVal, { color: colors.success }]}>+{formatVnd(summary.thuCash)}</Text>
                </View>
                <View style={styles.heroCell}>
                  <Text style={[styles.heroLbl, { color: colors.muted }]}>THU CHUYỂN KHOẢN</Text>
                  <Text style={[styles.heroVal, { color: colors.success }]}>+{formatVnd(summary.thuTransfer)}</Text>
                </View>
                <View style={styles.heroCell}>
                  <Text style={[styles.heroLbl, { color: colors.muted }]}>CHI TIỀN LẺ</Text>
                  <Text testID="cashbook-chi-tien-le" style={[styles.heroVal, { color: colors.error }]}>
                    {summary.chiTienLe > 0 ? `−${formatVnd(summary.chiTienLe)}` : formatVnd(0)}
                  </Text>
                </View>
              </View>

              <Text style={[styles.formulaNote, { color: colors.muted }]}>
                {/* F2 (đợt doi-chieu 09/12): nhãn cũ "Nợ kỳ này" là SAI CHỮ —
                    debtTotal là TỔNG NỢ TOÀN THỜI GIAN (luật V7 07/12: nợ hiện
                    đủ mọi tháng, computeDebtSummary không lọc theo kỳ) nên
                    T11 và T12 hiện cùng 1 số. Số không đổi, chỉ sửa nhãn cho
                    đúng (khớp "Toàn thời gian" ở Dashboard). */}
                {summary.reconciled ? "✓ Khớp tuyệt đối:" : "⚠ Kiểm tra:"} Cuối kỳ ({formatVnd(summary.endBalance)}) = Đầu kỳ ({formatVnd(summary.openingBalance)}) + Thu ({formatVnd(summary.thu)}) − Chi ({formatVnd(summary.chiCash)}) · Nợ toàn thời gian: {formatVnd(summary.debtTotal)}
              </Text>
            </View>

            {/* Danh sách dòng sổ quỹ */}
            <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                Chi tiết sổ cái ({summary.entries.length} dòng)
              </Text>
              {/* 10/12 (hien-lai-lan-thu-1012): "Lời" mỗi dòng = lãi của lần thu
                  đó (lần thu thật đầu ôm trọn vốn nên có thể âm) — không phải
                  lãi cuối đơn; lãi lũy kế cả đơn xem ở Đơn hàng. */}
              {showCost ? (
                <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 8 }}>
                  Lời mỗi dòng = lãi của lần thu đó; lãi lũy kế cả đơn xem ở Đơn hàng.
                </Text>
              ) : null}
              {/* Đợt v2.0 (Giai đoạn 4): chip lọc Tất cả/Khoản thu/Khoản chi + đếm. */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                {([
                  { key: "all", label: `Tất cả (${summary.entries.length})` },
                  { key: "thu", label: `Khoản thu (${thuCount})` },
                  { key: "chi", label: `Khoản chi (${chiCount})` },
                  { key: "hoan", label: `Hoàn tiền (${hoanCount})` },
                ] as const).map((chip) => {
                  const active = txFilter === chip.key;
                  return (
                    <Pressable
                      key={chip.key}
                      onPress={() => setTxFilter(chip.key)}
                      style={{
                        paddingHorizontal: 11,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? colors.selectedBorder : colors.border,
                        backgroundColor: active ? colors.selectedBg : colors.surface,
                      }}
                    >
                      <Text style={{ color: active ? colors.primary : colors.foreground, fontSize: 12, fontWeight: "700" }}>
                        {chip.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {filteredEntries.length === 0 ? (
                <Text style={{ color: colors.muted, fontSize: 13, paddingVertical: 14 }}>
                  {txFilter === "all"
                    ? "Chưa có dòng thu/chi nào trong kỳ này."
                    : txFilter === "hoan"
                      ? "Không có khoản hoàn tiền nào trong kỳ này."
                      : "Không có khoản thu/chi nào trong kỳ này."}
                </Text>
              ) : (
                filteredEntries.map((entry) => {
                  const displayYmd = cashbookMode === "order" ? entry.originYmd : entry.collectYmd;
                  return (
                    <Pressable
                      key={entry.id}
                      onPress={() => setTxDetail(entry)}
                      style={[styles.entryRow, { borderBottomColor: colors.border }]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[styles.entryNote, { color: colors.foreground }]}>{entry.note}</Text>
                        <Text style={[styles.entryMeta, { color: colors.muted }]}>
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
                          {/* Ngày gốc khi khác ngày hiển thị (vd dòng phiếu
                              thu ở tháng khác tháng trả máy). */}
                          {entry.originYmd && entry.originYmd !== displayYmd
                            ? ` · Ngày gốc: ${formatDisplayDate(entry.originYmd)}`
                            : ""}
                        </Text>
                      </View>
                      <View style={styles.numsCol}>
                        {entry.thu > 0 ? (
                          <Text style={[styles.amtText, { color: colors.success }]}>+{formatVnd(entry.thu)}</Text>
                        ) : null}
                        {entry.chi > 0 ? (
                          <Text style={[styles.amtText, { color: colors.error }]}>−{formatVnd(entry.chi)}</Text>
                        ) : null}
                        {showCost ? (
                          <Text style={[styles.subNum, { color: colors.muted }]}>
                            Gốc: {entry.cost === null ? "—" : formatVnd(entry.cost)} · Lời:{" "}
                            {entry.profit === null ? "—" : formatVnd(entry.profit)}
                          </Text>
                        ) : null}
                      </View>
                      {entry.deletable && entry.cashEntryId ? (
                        <Pressable
                          onPress={() => setDeleteId(entry.cashEntryId!)}
                          style={[styles.delBtn, { borderColor: colors.border }]}
                        >
                          <IconSymbol name="trash.fill" size={16} color={colors.error} />
                        </Pressable>
                      ) : null}
                    </Pressable>
                  );
                })
              )}
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Modal Ghi thu/chi tay */}
      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Ghi phiếu thu / chi thủ công</Text>
            <View style={styles.twoCol}>
              {(["chi", "thu"] as const).map((k) => (
                <Pressable
                  key={k}
                  onPress={() => setKind(k)}
                  style={[
                    styles.methodBtn,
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
                    styles.methodBtn,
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
                        styles.catChip,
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
                style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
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
              style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />

            <View style={styles.modalActions}>
              <Pressable onPress={() => setAddOpen(false)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={handleAddCash}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Lưu sổ quỹ</Text>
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
      <Modal visible={txDetail !== null} transparent animationType="fade" onRequestClose={() => setTxDetail(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Chi tiết giao dịch</Text>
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
                    Ngày thu/chi: {formatDisplayDate(txDetail.collectYmd)}
                    {txDetail.originYmd && txDetail.originYmd !== txDetail.collectYmd
                      ? ` · Ngày gốc: ${formatDisplayDate(txDetail.originYmd)}`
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
                      Gốc: {txDetail.cost === null ? "—" : formatVnd(txDetail.cost)} · Lời: {formatVnd(txDetail.profit)}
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
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Sao chép mã đầy đủ</Text>
              </Pressable>
              <Pressable onPress={() => setTxDetail(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, paddingBottom: 128, gap: 10 },
  containerWide: { width: "100%", paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pageTitle: { fontSize: 22, fontWeight: "800" },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 10 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  modeBar: { flexDirection: "row", borderWidth: 1, borderRadius: 12, padding: 4, gap: 4 },
  modeBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center" },
  modeBtnText: { fontSize: 12, fontWeight: "700" },
  heroPanel: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  heroRow: { flexDirection: "row", gap: 10 },
  heroCell: { flex: 1 },
  heroLbl: { fontSize: 10, fontWeight: "700", letterSpacing: 0.6 },
  heroVal: { fontSize: 15, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  divider: { height: 1 },
  formulaNote: { fontSize: 11, lineHeight: 16 },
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
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
});
