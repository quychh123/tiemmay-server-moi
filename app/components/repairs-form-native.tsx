/**
 * repairs-form-native.tsx — Form phiếu tiếp nhận theo demo Android light
 * compact v2 (anh gửi 11:57 13/12), CHỈ DÙNG TRÊN NATIVE (Android).
 * Web (Windows) giữ RepairsFormWeb 1028, không đụng.
 *
 * Bố cục theo demo `phieu-tiep-nhan-android-light-compact-v2_1_9x7x.html`:
 * khung 384, font gốc 12.5px, input cao 29, bo thẻ 10 — §1 khách nhập
 * 1 lần · §2 tab chuyển máy + thẻ máy đang chọn (2 ô ngày, linh kiện
 * kho + ngoài kho hiện cùng lúc, BH lưới 3 cột, tổng từng máy, 2 nút
 * thêm máy) · §3 tổng hợp toàn phiếu · nút Hủy/Lưu ở footer cố định đáy
 * màn hình (`RepairsFormFooter`, render ngoài ScrollView ở repairs.tsx).
 *
 * Đổi sang sáng Coban (anh chốt 13/12): dùng `colors.*` đã forced
 * light trong theme.config — coban #1D4ED8 thay xanh/indigo demo,
 * `colors.success` cho accent ngoài kho (khớp form web live), hộp tổng
 * nền sáng.
 *
 * Khác demo (đã chốt, xem PLAN.md):
 * - KHÔNG có nút trạng thái thanh toán lúc tạo phiếu — form chỉ đưa giá;
 *   trạng thái thanh toán chỉ có ngoài phiếu, lúc bấm "Trả máy & kết sổ"
 *   (anh chốt 09:44 + 11:59 13/12). §4 chỉ còn Hủy / Lưu phiếu /
 *   Lưu & + phiếu khác.
 * - Linh kiện kho: "Tự trừ tồn kho khi TRẢ MÁY" (luật live). Giữ luồng
 *   live 2 bước (chọn → sửa giá → thêm) + kiểm pin/tồn, không bấm chọn
 *   1 chạm như demo.
 * - 2 ô ngày giữ cả 2: `intakeDate` (ngày tiếp nhận thật) + `slipDate`
 *   (ngày ghi trên phiếu, mặc định = ngày tiếp nhận, lưu theo từng máy).
 * - Dòng "Trong kho / Ngoài kho" ở §3 giữ tổng GIÁ GỐC live (demo tính
 *   theo giá thay) — khớp form web + native cũ.
 * - Danh sách linh kiện đã thêm giữ sửa trực tiếp giá gốc/thay (live).
 *
 * Mọi state/handler đều từ parent (repairs.tsx) qua props — component này
 * không tự gọi store, không tự tạo dòng tiền. Tổng tiền tính bằng helper
 * shared (ticketMachineTotals / ticketMachinesGrandTotals) như parent.
 *
 * 13/12 fix chữ lệch + cuộn quá dài (prompt Manus FIX_CUON):
 * - Chữ lệch: mọi TextInput có `textAlignVertical: "center"` +
 *   `paddingVertical: 0` (ô 29/28px, chữ bị cắt phần trên trên máy thật).
 * - Cuộn: linh kiện kho chỉ còn ô tìm + nút mở modal (không xổ list dài);
 *   ngoài kho + công/BH thu gọn mặc định; chỉ máy đang thao tác mở đầy đủ,
 *   máy khác thu gọn 1 dòng tóm tắt; ẩn dòng tổng = 0đ; nút Hủy/Lưu dời ra
 *   footer cố định (`RepairsFormFooter`, render ngoài ScrollView ở repairs.tsx).
 *   Không đổi công thức tiền, thời điểm trừ kho, API/schema, luồng trả máy.
 */
import React, { useEffect, useMemo, useState } from "react";
import { GlassMaterialize, GlassPressable as Pressable } from "@/components/liquid-glass";
import { OBSIDIAN } from "@/lib/obsidian";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { MoneyInput } from "@/components/money-input";
import { useShowCost } from "@/lib/counter-mode";
import { IconSymbol } from "@/components/ui/icon-symbol";
import type { ThemeColorPalette } from "@/constants/theme";
import {
  formatVnd,
  ticketMachineTotals,
  ticketMachinesGrandTotals,
  type Product,
} from "@/shared/money-engine";
import type { DraftMachine, DraftPart } from "@/app/(tabs)/repairs";
import { machineSummaryDetailRows } from "./repairs-form-summary";

// Demo Android 5.0 (15/12): form phiếu native chỉ chạy phone nên áp thẳng
// tông demo — vàng #f5c518, thẻ kính rgba, viền .16, muted #A9B4BE,
// devicebox bo22, input bo16, chip linh kiện/BH, sheet bo30 + grab.
const GOLD = OBSIDIAN.cta;
// GOLD = colors.primary phone -> GlassPressable prominent doi nen trang
// #ffffff (demo .btn.primary/.chip.on chu #0B0C0E). Chu trang = vo hinh
// (checker vong 2 R7: Luu phieu/+LK/chip BH trang-trang).
const GOLD_TEXT = OBSIDIAN.onCta;
const MUTED = OBSIDIAN.secondary;
const LINE = OBSIDIAN.rim;
const GLASS = OBSIDIAN.panel;
const GLASS2 = "transparent";
const INPUT_BG = OBSIDIAN.inputBg;
const SHEET_BG = OBSIDIAN.sheet;

export interface WarrantyPreset {
  label: string;
  months: number;
  test7: boolean;
}

export interface RepairsFormNativeProps {
  colors: ThemeColorPalette;
  customerName: string;
  customerPhone: string;
  onCustomerName: (v: string) => void;
  onCustomerPhone: (v: string) => void;
  draftMachines: DraftMachine[];
  warrantyPresets: WarrantyPreset[];
  activeMachineIdx: number;
  onActiveMachineIdx: (i: number) => void;
  warehousePartsFor: (search: string) => Product[];
  selectedWarehouseProductFor: (m: DraftMachine) => Product | null;
  updateMachine: (localKey: string, patch: Partial<DraftMachine>) => void;
  addMachineTo: (target: number) => void;
  removeMachine: (localKey: string) => void;
  handleSelectWarehouseProduct: (machineKey: string, prod: Product) => void;
  handleAddWarehousePart: (machineKey: string) => void;
  handleAddExternalPart: (machineKey: string) => void;
  updateDraftPartPrice: (machineKey: string, localKey: string, field: "cost" | "sale", val: number) => void;
  removeDraftPart: (machineKey: string, localKey: string) => void;
}

/**
 * Footer cố định đáy màn hình form (13/12 fix cuộn §6): render NGOÀI
 * ScrollView ở repairs.tsx (nhánh native). Chỉ gọi handler hiện có, không
 * tạo logic thanh toán mới; nút thanh toán vẫn chỉ ngoài phiếu lúc trả máy.
 */
export interface RepairsFormFooterProps {
  colors: ThemeColorPalette;
  syncing: boolean;
  editingTicketId: string | null;
  // 13/12 fix lưu phiếu: lỗi validation hiện NGAY TRONG footer (luôn thấy,
  // kề nút Lưu) vì ToastBanner bị Modal form che.
  formError: string | null;
  draftMachines: DraftMachine[];
  handleSaveTicket: () => Promise<boolean>;
  handleSaveAndAddAnother: () => Promise<boolean>;
  onClose: () => void;
}

function hasExtContent(dm: DraftMachine): boolean {
  return (
    dm.parts.some((p) => p.src === "ngoai") ||
    dm.extName.trim() !== "" ||
    dm.extCost !== 0 ||
    dm.extSale !== 0
  );
}

/** Dòng linh kiện đã thêm — compact "Tên · SL 1 · giá · [X]", bấm để mở sửa giá. */
function AddedPartRow(props: {
  colors: ThemeColorPalette;
  cardBg: string;
  part: DraftPart;
  expanded: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onPriceChange: (field: "cost" | "sale", val: number) => void;
}) {
  const { colors, cardBg, part, expanded, onToggle, onRemove, onPriceChange } = props;
  const showCost = useShowCost();
  return (
    <View style={[nativeStyles.addedPartRow, { backgroundColor: cardBg, borderColor: LINE }]}>
      <View style={nativeStyles.addedPartRowMain}>
        <Pressable onPress={onToggle} style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "600" }} numberOfLines={1}>
            {`${part.name} · SL 1 · ${formatVnd(part.sale)}`}
          </Text>
        </Pressable>
        <Pressable onPress={onRemove} style={{ paddingHorizontal: 4 }}>
          <Text style={{ color: colors.error, fontWeight: "800", fontSize: 12 }}>×</Text>
        </Pressable>
      </View>
      {expanded ? (
        <View style={nativeStyles.row2}>
          {showCost ? (
          <View style={{ flex: 1 }}>
            <MoneyInput compact label="Giá gốc" value={part.cost} editable={part.productKind !== "pin"} onChangeValue={(v) => onPriceChange("cost", v)} />
          </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <MoneyInput compact label="Giá thay" value={part.sale} editable={part.productKind !== "pin"} onChangeValue={(v) => onPriceChange("sale", v)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function RepairsFormNative(props: RepairsFormNativeProps) {
  const showCost = useShowCost();
  const {
    colors,
    customerName,
    customerPhone,
    onCustomerName,
    onCustomerPhone,
    draftMachines,
    warrantyPresets,
    activeMachineIdx,
    onActiveMachineIdx,
    warehousePartsFor,
    selectedWarehouseProductFor,
    updateMachine,
    addMachineTo,
    removeMachine,
    handleSelectWarehouseProduct,
    handleAddWarehousePart,
    handleAddExternalPart,
    updateDraftPartPrice,
    removeDraftPart,
  } = props;

  // Tổng tiền: dùng đúng helper shared như parent (không tự tính số mới).
  const summary = useMemo(() => {
    const perMachine = draftMachines.map((m) => ({ localKey: m.localKey, ...ticketMachineTotals(m) }));
    const grand = ticketMachinesGrandTotals(
      draftMachines.map((m) => ({ ...m, id: m.id ?? m.localKey, date: m.intakeDate })),
    );
    let khoCostTotal = 0;
    let ngoaiCostTotal = 0;
    for (const m of draftMachines) {
      for (const p of m.parts) {
        if (p.src === "kho") khoCostTotal += p.cost;
        else ngoaiCostTotal += p.cost;
      }
    }
    const costTotal = grand.partsCost;
    const customerTotal = grand.total;
    return {
      perMachine,
      grand,
      khoCostTotal,
      ngoaiCostTotal,
      costTotal,
      partsSaleTotal: grand.partsSale,
      customerTotal,
      expectedProfit: customerTotal - costTotal,
    };
  }, [draftMachines]);

  const activeIdx = Math.min(Math.max(0, activeMachineIdx), Math.max(0, draftMachines.length - 1));
  const m = draftMachines[activeIdx];
  const mSummary = summary.perMachine.find((p) => p.localKey === m.localKey) ?? {
    partsCost: 0,
    partsSale: 0,
    laborFee: 0,
    total: 0,
  };
  // 13/12 fix cuộn: trạng thái thu gọn/mở chỉ của máy đang thao tác.
  const [khoModalOpen, setKhoModalOpen] = useState(false);
  const [khoModalSearch, setKhoModalSearch] = useState("");
  const [khoShowAll, setKhoShowAll] = useState(false);
  const [extOpen, setExtOpen] = useState(() => hasExtContent(m));
  const [laborOpen, setLaborOpen] = useState(false);
  const [expandedPartKey, setExpandedPartKey] = useState<string | null>(null);
  // Đổi máy thì reset trạng thái mở/thu gọn theo máy mới (dữ liệu máy cũ vẫn
  // nằm trong draftMachines ở parent — chỉ đổi render, không mất dữ liệu).
  useEffect(() => {
    setKhoModalOpen(false);
    setKhoModalSearch("");
    setKhoShowAll(false);
    setExtOpen(hasExtContent(m));
    setLaborOpen(false);
    setExpandedPartKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.localKey]);
  const modalParts = warehousePartsFor(khoModalSearch).slice(0, 24);
  const mSelectedWarehouseProduct = selectedWarehouseProductFor(m);
  const addedKhoParts = m.parts.filter((p) => p.src === "kho");
  const addedNgoaiParts = m.parts.filter((p) => p.src === "ngoai");
  const visibleKhoParts = khoShowAll ? addedKhoParts : addedKhoParts.slice(0, 3);
  const activeWarranty = warrantyPresets.find((w) => w.months === m.warrantyMonths && w.test7 === m.warrantyTest7);
  const warrantyLabel = activeWarranty ? activeWarranty.label : "Không BH";
  const mDetailRows = machineSummaryDetailRows({
    partsCost: mSummary.partsCost,
    partsSale: mSummary.partsSale,
    laborFee: mSummary.laborFee,
    total: mSummary.total,
  });
  const mAllZero = mSummary.total === 0 && mDetailRows.length === 0;

  const inputBg = INPUT_BG;
  const cardBg = GLASS;
  const summaryBg = GLASS2;

  return (
    <View style={{ gap: 11 }}>
      {/* §1 THÔNG TIN KHÁCH HÀNG — nhập 1 lần (theo demo). */}
      <View style={[nativeStyles.sectionCard, { backgroundColor: cardBg, borderColor: LINE }]}>
        <View style={nativeStyles.sectionHead}>
          <View style={[nativeStyles.numBadge, { backgroundColor: GOLD }]}>
            <Text style={nativeStyles.numBadgeText}>1</Text>
          </View>
          <Text style={[nativeStyles.sectionTitle, { color: colors.foreground }]}>1. KHÁCH HÀNG</Text>
          <Text style={{ color: MUTED, fontSize: 10, fontWeight: "700" }}>1 khách · nhiều máy</Text>
        </View>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>Tên khách *</Text>
            <TextInput
              value={customerName}
              onChangeText={onCustomerName}
              placeholder="Nhập tên khách"
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>SĐT</Text>
            <TextInput
              value={customerPhone}
              onChangeText={onCustomerPhone}
              placeholder="090..."
              keyboardType="phone-pad"
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
        </View>
      </View>

      {/* §2 THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN */}
      <View style={nativeStyles.sectionHead}>
        <Text style={[nativeStyles.sectionTitle, { color: OBSIDIAN.secondary }]}>
          2. MÁY TIẾP NHẬN</Text>
      </View>


      {/* 13/12 fix cuộn §4: máy KHÔNG thao tác thu gọn thành 1 dòng tóm tắt
          (bấm để mở lại; chuyển máy tự thu gọn máy cũ). Dữ liệu vẫn nằm
          trong draftMachines — chỉ đổi render, không mất/không gán nhầm. */}
      {draftMachines.map((dm, di) => {
        if (di === activeIdx) return null;
        const t = summary.perMachine.find((p) => p.localKey === dm.localKey) ?? { total: 0 };
        return (
          <Pressable
            key={dm.localKey}
            onPress={() => onActiveMachineIdx(di)}
            style={[nativeStyles.machineSummaryRow, { backgroundColor: inputBg, borderColor: LINE }]}
          >
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700", flex: 1 }} numberOfLines={1}>
              {`Máy #${di + 1} — ${dm.model.trim() ? dm.model.trim() : "Chưa nhập dòng máy"} · ${
                dm.imei.trim() ? "IMEI đã nhập" : "Chưa nhập IMEI"
              } · Tổng ${formatVnd(t.total)}`}
            </Text>
            <Text style={{ color: OBSIDIAN.secondary, fontSize: 11, fontWeight: "800" }}>{">"}</Text>
          </Pressable>
        );
      })}

      {/* Thanh thông tin máy đang chọn (theo demo). */}
      <View
        style={[
          nativeStyles.metaBar,
          { backgroundColor: OBSIDIAN.chip, borderColor: OBSIDIAN.rim },
        ]}
      >
        <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "700", flex: 1 }}>
          {`Máy #${activeIdx + 1}${m.model.trim() ? ` — ${m.model.trim()}` : ""}`}
        </Text>
        {draftMachines.length > 1 ? (
          <Pressable onPress={() => removeMachine(m.localKey)} style={{ padding: 3 }}>
            <Text style={{ color: colors.error, fontSize: 10.5, fontWeight: "700" }}>Xóa</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Thẻ máy đang chọn. */}
      <View style={[nativeStyles.machineCard, { backgroundColor: "transparent", borderColor: OBSIDIAN.divider }]}>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>Dòng máy</Text>
            <TextInput
              value={m.model}
              onChangeText={(v) => updateMachine(m.localKey, { model: v })}
              placeholder="Nhập đời máy"
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>IMEI / Serial</Text>
            <TextInput
              value={m.imei}
              onChangeText={(v) => updateMachine(m.localKey, { imei: v })}
              placeholder="Phân biệt cây máy..."
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
        </View>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>Mật khẩu mở máy</Text>
            <TextInput
              value={m.unlockPassword}
              onChangeText={(v) => updateMachine(m.localKey, { unlockPassword: v })}
              placeholder="Mật khẩu / passcode"
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>Lỗi báo khách</Text>
            <TextInput
              value={m.intake}
              onChangeText={(v) => updateMachine(m.localKey, { intake: v })}
              placeholder="VD: Hư màn, thay pin..."
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
        </View>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>Ngày tiếp nhận</Text>
            <TextInput
              value={m.intakeDate}
              onChangeText={(v) => updateMachine(m.localKey, { intakeDate: v })}
              placeholder="Ngày tiếp nhận (YYYY-MM-DD)"
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>Ngày trên phiếu</Text>
            <TextInput
              value={m.slipDate}
              onChangeText={(v) => updateMachine(m.localKey, { slipDate: v })}
              placeholder="Ngày trên phiếu (YYYY-MM-DD)"
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
          </View>
        </View>

        {/* LINH KIỆN THAY THẾ — 2 panel hiện cùng lúc (theo demo, bỏ tab kho/ngoài kho của form cũ). */}
        <View style={[nativeStyles.subBox, { backgroundColor: "transparent", borderColor: OBSIDIAN.divider }]}>
          <View style={nativeStyles.subBoxHead}>
            <Text style={[nativeStyles.subBoxTitle, { color: colors.foreground }]}>Linh kiện trong kho</Text>
          </View>
          {/* 13/12 fix cuộn §1: không xổ toàn bộ danh sách kho trong form chính —
              chỉ ô tìm + nút mở modal (danh sách nằm trong modal, có cuộn riêng). */}
          <Pressable
            onPress={() => {
              setKhoModalSearch("");
              setKhoModalOpen(true);
            }}
            style={[nativeStyles.textInputSm, { borderColor: LINE, backgroundColor: cardBg, justifyContent: "center" }]}
          >
            <Text style={{ color: MUTED, fontSize: 11 }}>Tìm linh kiện trong kho...</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setKhoModalSearch("");
              setKhoModalOpen(true);
            }}
            style={[nativeStyles.btnAddDev, { backgroundColor: OBSIDIAN.chip, borderColor: OBSIDIAN.rim }]}
          >
            <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "700", textAlign: "center" }}>
              + Thêm linh kiện trong kho
            </Text>
          </Pressable>
          {mSelectedWarehouseProduct ? (
            <View style={[nativeStyles.addPartCard, { backgroundColor: cardBg, borderColor: OBSIDIAN.rim }]}>
              <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "700" }}>
                Đã chọn kho: {mSelectedWarehouseProduct.name} (còn {mSelectedWarehouseProduct.qty})
              </Text>
              <View style={nativeStyles.row2}>
                {showCost ? (
                <View style={{ flex: 1 }}>
                  <MoneyInput compact label="Giá gốc (vốn kho)" value={m.khoCost} editable={mSelectedWarehouseProduct?.kind !== "pin"} onChangeValue={(v) => updateMachine(m.localKey, { khoCost: v })} />
                </View>
                ) : null}
                <View style={{ flex: 1 }}>
                  <MoneyInput compact label="Giá thay (tính khách)" value={m.khoSale} editable={mSelectedWarehouseProduct?.kind !== "pin"} onChangeValue={(v) => updateMachine(m.localKey, { khoSale: v })} />
                </View>
              </View>
              <View style={nativeStyles.headerRow}>
                {showCost ? (
                <Text style={{ color: m.khoSale - m.khoCost >= 0 ? colors.success : colors.error, fontSize: 10.5, fontWeight: "700" }}>
                  Lời linh kiện: {formatVnd(m.khoSale - m.khoCost)}
                </Text>
                ) : <View />}
                <Pressable
                  onPress={() => handleAddWarehousePart(m.localKey)}
                  style={nativeStyles.smallAddBtn}
                >
                  <Text style={{ color: OBSIDIAN.ink, fontSize: 13, fontWeight: "600" }}>+ LK kho</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {/* 13/12 fix cuộn §1: linh kiện đã thêm hiện dòng compact, tối đa
              3 dòng đầu + "Xem thêm (n)"; bấm dòng để mở sửa giá. */}
          {addedKhoParts.length > 0 ? (
            <View style={{ gap: 4 }}>
              {visibleKhoParts.map((part) => (
                <AddedPartRow
                  key={part.localKey}
                  colors={colors}
                  cardBg={cardBg}
                  part={part}
                  expanded={expandedPartKey === part.localKey}
                  onToggle={() => setExpandedPartKey((k) => (k === part.localKey ? null : part.localKey))}
                  onRemove={() => removeDraftPart(m.localKey, part.localKey)}
                  onPriceChange={(field, v) => updateDraftPartPrice(m.localKey, part.localKey, field, v)}
                />
              ))}
              {addedKhoParts.length > 3 && !khoShowAll ? (
                <Pressable onPress={() => setKhoShowAll(true)} style={{ paddingVertical: 2 }}>
                  <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "700" }}>
                    Xem thêm ({addedKhoParts.length - 3})
                  </Text>
                </Pressable>
              ) : null}
              {addedKhoParts.length > 3 && khoShowAll ? (
                <Pressable onPress={() => setKhoShowAll(false)} style={{ paddingVertical: 2 }}>
                  <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "700" }}>Thu gọn</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* 13/12 fix cuộn §2: thu gọn mặc định nếu chưa có linh kiện ngoài kho
            (chỉ tiêu đề + nút mở); đã thêm thì hiện dòng compact có nút xóa. */}
        <View style={[nativeStyles.subBox, { backgroundColor: "transparent", borderColor: OBSIDIAN.divider }]}>
          <View style={nativeStyles.subBoxHead}>
            <Text style={[nativeStyles.subBoxTitle, { color: colors.foreground }]}>Linh kiện ngoài kho</Text>
            <View style={[nativeStyles.tagPill, { backgroundColor: OBSIDIAN.chip }]}>
              <Text style={{ color: colors.warning, fontSize: 10, fontWeight: "700" }}>Mua ngoài - Không trừ tồn kho</Text>
            </View>
          </View>
          {extOpen ? (
            <>
              <TextInput
                value={m.extName}
                onChangeText={(v) => updateMachine(m.localKey, { extName: v })}
                placeholder="Tên linh kiện mua ngoài (VD: Màn OLED 13PM, IC nguồn...)"
                placeholderTextColor={MUTED}
                style={[nativeStyles.textInputSm, { color: colors.foreground, borderColor: LINE, backgroundColor: cardBg }]}
              />
              <View style={nativeStyles.row2}>
                {showCost ? (
                <View style={{ flex: 1 }}>
                  <MoneyInput
                    compact
                    label="Giá vốn"
                    value={m.extCost}
                    onChangeValue={(v) => updateMachine(m.localKey, { extCost: v })}
                    helperText="Để trống = 0đ, lời tính theo giá thay"
                  />
                </View>
                ) : null}
                <View style={{ flex: 1 }}>
                  <MoneyInput compact label="Giá tính" value={m.extSale} onChangeValue={(v) => updateMachine(m.localKey, { extSale: v })} />
                </View>
              </View>
              <View style={nativeStyles.headerRow}>
                {showCost ? (
                <Text style={{ color: m.extSale - m.extCost >= 0 ? colors.success : colors.error, fontSize: 10.5, fontWeight: "700" }}>
                  Lời linh kiện: {formatVnd(m.extSale - m.extCost)}
                </Text>
                ) : <View />}
                <Pressable
                  onPress={() => handleAddExternalPart(m.localKey)}
                  style={nativeStyles.smallAddBtn}
                >
                  <Text style={{ color: OBSIDIAN.ink, fontSize: 13, fontWeight: "600" }}>+ LK ngoài</Text>
                </Pressable>
              </View>
              <Pressable onPress={() => setExtOpen(false)} style={{ paddingVertical: 2 }}>
                <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "700" }}>Thu gọn</Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              onPress={() => setExtOpen(true)}
              style={[nativeStyles.btnAddDev, { backgroundColor: "transparent", borderColor: OBSIDIAN.fchipRim }]}
            >
              <Text style={{ color: colors.warning, fontSize: 10.5, fontWeight: "700", textAlign: "center" }}>
                + Thêm linh kiện ngoài kho
              </Text>
            </Pressable>
          )}
          {addedNgoaiParts.length > 0 ? (
            <View style={{ gap: 4 }}>
              {addedNgoaiParts.map((part) => (
                <AddedPartRow
                  key={part.localKey}
                  colors={colors}
                  cardBg={cardBg}
                  part={part}
                  expanded={expandedPartKey === part.localKey}
                  onToggle={() => setExpandedPartKey((k) => (k === part.localKey ? null : part.localKey))}
                  onRemove={() => removeDraftPart(m.localKey, part.localKey)}
                  onPriceChange={(field, v) => updateDraftPartPrice(m.localKey, part.localKey, field, v)}
                />
              ))}
            </View>
          ) : null}
        </View>

        {/* TIỀN CÔNG & BẢO HÀNH của máy này — 13/12 fix cuộn §3: gom 1 card
            compact, bấm để mở chi tiết; mặc định thu gọn, hiện tóm tắt. */}
        <View style={[nativeStyles.subBox, { backgroundColor: "transparent", borderColor: OBSIDIAN.divider }]}>
          <Pressable onPress={() => setLaborOpen((v) => !v)} style={{ gap: 2 }}>
            <View style={nativeStyles.subBoxHead}>
              <Text style={[nativeStyles.subBoxTitle, { color: colors.foreground }]}>TIỀN CÔNG &amp; BẢO HÀNH</Text>
              <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "700" }}>
                {laborOpen ? "Thu gọn" : "Mở rộng"}
              </Text>
            </View>
            <Text style={{ color: MUTED, fontSize: 10.5 }}>
              {`Công: ${formatVnd(m.laborFee)} · BH: ${warrantyLabel}`}
            </Text>
          </Pressable>
          {laborOpen ? (
            <>
              <MoneyInput compact label="Tiền công (đ)" value={m.laborFee} onChangeValue={(v) => updateMachine(m.localKey, { laborFee: v })} />
              <Text style={[nativeStyles.fieldLabel, { color: MUTED }]}>Mức bảo hành</Text>
              <View style={nativeStyles.bhGrid}>
                {warrantyPresets.map((w) => {
                  const active = m.warrantyMonths === w.months && m.warrantyTest7 === w.test7;
                  return (
                    <Pressable
                      key={w.label}
                      onPress={() => updateMachine(m.localKey, { warrantyMonths: w.months, warrantyTest7: w.test7 })}
                      style={[
                        nativeStyles.bhBtn,
                        {
                          backgroundColor: active ? GOLD : INPUT_BG,
                          borderColor: active ? GOLD : LINE,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? GOLD_TEXT : MUTED, fontSize: 12, fontWeight: active ? "800" : "700", textAlign: "center" }}>
                        {w.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </View>

        {/* TỔNG KẾT TỪNG MÁY — 13/12 fix cuộn §5: ẩn dòng = 0đ; tất cả 0đ chỉ
            hiện "Tổng tiền máy: 0đ"; TỔNG TIỀN MÁY NÀY luôn hiện. */}
        <View style={[nativeStyles.devSummary, { backgroundColor: summaryBg }]}>
          {mAllZero ? (
            <View style={nativeStyles.sumItem}>
              <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "800" }}>Tổng tiền máy: 0đ</Text>
            </View>
          ) : (
            <>
              {mDetailRows.map((r) => (
                <View key={r.key} style={nativeStyles.sumItem}>
                  <Text style={{ color: MUTED, fontSize: 10.5 }}>{r.label}</Text>
                  <Text
                    style={{
                      color: r.profit ? colors.success : colors.foreground,
                      fontSize: 10.5,
                      fontWeight: r.profit ? "800" : "700",
                    }}
                  >
                    {formatVnd(r.value)}
                  </Text>
                </View>
              ))}
              <View style={[nativeStyles.sumItemHi, { borderTopColor: LINE }]}>
                <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "800" }}>TỔNG TIỀN MÁY NÀY:</Text>
                <Text style={{ color: OBSIDIAN.secondary, fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                  {formatVnd(mSummary.total)}
                </Text>
              </View>
            </>
          )}
        </View>

        <Pressable
          onPress={() => addMachineTo(draftMachines.length + 1)}
          style={[nativeStyles.btnAddDev, { backgroundColor: GLASS, borderColor: LINE }]}
        >
          <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "800", textAlign: "center" }}>
            + Thêm máy khác
          </Text>
        </Pressable>
      </View>

      {/* §3 TỔNG DỰ KIẾN — gọn như demo: một thẻ đáy, chi tiết từng máy
          đã có ở thẻ máy; footer cố định hiện Tổng + Lưu phiếu. */}
      <View style={[nativeStyles.sectionCard, { backgroundColor: cardBg, borderColor: LINE }]}>
        <View style={nativeStyles.totalGrand}>
          <Text style={{ color: colors.foreground, fontSize: 12.5, fontWeight: "800" }}>
            {`Tổng dự kiến (${summary.grand.machineCount} máy):`}
          </Text>
          <Text style={{ color: OBSIDIAN.secondary, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
            {formatVnd(summary.customerTotal)}
          </Text>
        </View>
        {showCost ? (
        <View style={nativeStyles.totalLine}>
          <Text style={{ color: MUTED, fontSize: 10.5, fontWeight: "700" }}>Lời dự kiến:</Text>
          <Text
            style={{
              color: summary.expectedProfit >= 0 ? colors.success : colors.error,
              fontSize: 10.5,
              fontWeight: "800",
              fontVariant: ["tabular-nums"],
            }}
          >
            {formatVnd(summary.expectedProfit)}
          </Text>
        </View>
        ) : null}
      </View>

      <View style={{ borderWidth: 1, borderColor: OBSIDIAN.rim, backgroundColor: OBSIDIAN.chip, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 11 }}>
        <Text style={{ color: OBSIDIAN.secondary, fontSize: 12, lineHeight: 17 }}>
          Form phiếu chỉ ghi giá, không đặt trạng thái thanh toán. Thu tiền khi bấm Đã trả máy &amp; kết sổ.
        </Text>
      </View>

      {/* 13/12 fix cuộn §1: modal chọn linh kiện trong kho (bottom sheet 70%
          chiều cao màn hình, có tìm kiếm + cuộn riêng; form chính không xổ
          list dài). Chọn xong đóng modal → card "Đã chọn kho" + dòng compact. */}
      {/* Fix lag 18/12: bỏ animationType slide của hệ điều hành (trượt
          cả cửa sổ modal + mount list cùng frame = giật), dùng chung
          GlassMaterialize transform nhẹ như mọi sheet Android. */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={khoModalOpen} transparent animationType="none" onRequestClose={() => setKhoModalOpen(false)}>
        <View style={nativeStyles.sheetBackdrop}>
          <GlassMaterialize style={[nativeStyles.sheet, { backgroundColor: SHEET_BG, borderColor: "rgba(255,255,255,0.14)" }]}>
            <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.25)", alignSelf: "center" }} />
            <View style={nativeStyles.sheetHead}>
              <Text style={{ color: colors.foreground, fontSize: 22, fontWeight: "800", letterSpacing: -0.5 }}>Chọn linh kiện trong kho</Text>
              <Pressable onPress={() => setKhoModalOpen(false)} style={{ padding: 4 }}>
                <IconSymbol name="xmark" size={18} color={MUTED} />
              </Pressable>
            </View>
            <TextInput
              value={khoModalSearch}
              onChangeText={setKhoModalSearch}
              placeholder="Tìm tên / mã / model linh kiện..."
              placeholderTextColor={MUTED}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: OBSIDIAN.inputRim, backgroundColor: inputBg }]}
            />
            <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
              {modalParts.length === 0 ? (
                <Text style={{ color: MUTED, fontSize: 10.5, paddingVertical: 4 }}>
                  Không tìm thấy linh kiện phù hợp
                </Text>
              ) : (
                modalParts.map((prod) => {
                  const active = m.selectedProdId === prod.id;
                  return (
                    <Pressable
                      key={prod.id}
                      onPress={() => {
                        handleSelectWarehouseProduct(m.localKey, prod);
                        setKhoModalOpen(false);
                      }}
                      style={[
                        nativeStyles.stockItem,
                        {
                          backgroundColor: active ? OBSIDIAN.fchipOn : cardBg,
                          borderColor: active ? "transparent" : LINE,
                        },
                      ]}
                    >
                      <View
                        style={[
                          nativeStyles.checkBox,
                          { borderColor: active ? GOLD : LINE, backgroundColor: active ? GOLD : "transparent" },
                        ]}
                      >
                        {active ? <Text style={{ color: GOLD_TEXT, fontSize: 10, fontWeight: "800" }}>✓</Text> : null}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>
                          {prod.name}
                        </Text>
                        <Text style={{ color: MUTED, fontSize: 12 }} numberOfLines={1}>
                          Tồn {prod.qty}{showCost ? ` - Gốc: ${formatVnd(prod.cost)}` : ""} - Bán: {formatVnd(prod.price)}
                        </Text>
                      </View>
                      <Text style={{ color: OBSIDIAN.secondary, fontSize: 10.5, fontWeight: "700" }}>{formatVnd(prod.price)}</Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </GlassMaterialize>
        </View>
      </Modal>
    </View>
  );
}

/**
 * Footer cố định đáy màn hình form (13/12 fix cuộn §6). Render NGOÀI
 * ScrollView ở repairs.tsx (nhánh native). Tông sáng Coban (nền surface
 * trắng + viền trên), chừa padding đáy cho thanh điều hướng hệ thống.
 */
export function RepairsFormFooter(props: RepairsFormFooterProps) {
  const { colors, syncing, editingTicketId, formError, draftMachines, handleSaveTicket, handleSaveAndAddAnother, onClose } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const grand = ticketMachinesGrandTotals(
    draftMachines.map((dm) => ({ ...dm, id: dm.id ?? dm.localKey, date: dm.intakeDate })),
  );
  return (
    <View style={[nativeStyles.footerBar, { backgroundColor: SHEET_BG, borderTopColor: LINE }]}>
      {formError ? (
        <View
          testID="form-error-banner"
          style={[nativeStyles.noteLine, { borderWidth: 1, borderColor: colors.error, backgroundColor: colors.error + "14" }]}
        >
          <Text style={{ color: colors.error, fontSize: 10.5, fontWeight: "700" }}>{formError}</Text>
        </View>
      ) : null}
      {menuOpen && !editingTicketId ? (
        <Pressable
          disabled={syncing}
          onPress={() => {
            setMenuOpen(false);
            handleSaveAndAddAnother();
          }}
          style={[nativeStyles.footerSaveNext, { backgroundColor: GLASS, borderWidth: 1, borderColor: LINE }]}
        >
          <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "800", textAlign: "center" }}>Lưu & + phiếu khác</Text>
        </Pressable>
      ) : null}
      <View style={nativeStyles.footerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: OBSIDIAN.secondary, fontSize: 10, fontWeight: "600", letterSpacing: 0.4, textTransform: "uppercase" }} numberOfLines={1}>Tổng dự kiến</Text>
          <Text style={{ color: OBSIDIAN.ink, fontSize: 21, fontWeight: "800", letterSpacing: -0.3 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{formatVnd(grand.total)}</Text>
        </View>
        <Pressable onPress={onClose} style={[nativeStyles.footerCancel, { borderColor: LINE }]}>
          <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "600", textAlign: "center" }}>Hủy</Text>
        </Pressable>
        <Pressable
          disabled={syncing}
          onPress={handleSaveTicket}
          style={[nativeStyles.footerSave, { backgroundColor: GOLD }]}
        >
          <Text style={{ color: GOLD_TEXT, fontSize: 15, fontWeight: "700", textAlign: "center" }}>
            {editingTicketId ? "Cập nhật phiếu" : "Lưu phiếu"}
          </Text>
        </Pressable>
        {!editingTicketId ? (
          <Pressable onPress={() => setMenuOpen((v) => !v)} style={[nativeStyles.footerMenu, { borderColor: LINE }]}>
            <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "800", textAlign: "center" }}>···</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const nativeStyles = StyleSheet.create({
  sectionCard: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 14 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  numBadge: { width: 24, height: 24, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  numBadgeText: { color: GOLD_TEXT, fontSize: 11, fontWeight: "800" },
  sectionTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.4, color: OBSIDIAN.secondary, flex: 1 },
  fieldLabel: { fontSize: 10.5, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", color: OBSIDIAN.secondary, marginBottom: 5 },
  textInput: { borderWidth: 1, borderRadius: 14, height: 50, paddingHorizontal: 12, fontSize: 15, textAlignVertical: "center", paddingVertical: 0 },
  textInputSm: { borderWidth: 1, borderRadius: 14, height: 50, paddingHorizontal: 12, fontSize: 15, textAlignVertical: "center", paddingVertical: 0 },
  noteLine: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11 },
  row2: { flexDirection: "row", gap: 10 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 },
  metaBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: 48 },
  // 13/12 fix cuộn §4: dòng tóm tắt máy thu gọn (bấm để mở lại).
  machineSummaryRow: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 24, padding: 16, minHeight: 50 },
  machineCard: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 14 },
  subBox: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 14 },
  subBoxHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  subBoxTitle: { fontSize: 15, fontWeight: "600", color: OBSIDIAN.ink },
  tagPill: { backgroundColor: OBSIDIAN.chip, borderWidth: 1, borderColor: OBSIDIAN.rim, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  stockItem: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 24, padding: 16, minHeight: 50, marginTop: 10 },
  checkBox: { width: 20, height: 20, borderRadius: 7, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  addPartCard: { borderWidth: 1, borderStyle: "dashed", borderRadius: 14, padding: 16, gap: 14, marginTop: 5 },
  smallAddBtn: { backgroundColor: OBSIDIAN.addBtn, borderWidth: 1, borderColor: OBSIDIAN.fchipRim, paddingHorizontal: 14, minHeight: 48, borderRadius: 999, justifyContent: "center" },
  // 13/12 fix cuộn §1/§2: dòng linh kiện đã thêm (compact "Tên · SL 1 · giá · [X]").
  addedPartRow: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 8 },
  addedPartRowMain: { flexDirection: "row", alignItems: "center", gap: 4 },
  bhGrid: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 4 },
  bhBtn: { flexGrow: 1, flexBasis: "30%", minHeight: 48, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  devSummary: { borderRadius: 24, padding: 16, gap: 6, marginTop: 1 },
  sumItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4 },
  sumItemHi: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderStyle: "dashed", paddingTop: 5, marginTop: 2 },
  addDevRow: { flexDirection: "row", gap: 6, marginTop: 1 },
  btnAddDev: { flex: 1, minHeight: 52, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", justifyContent: "center", alignItems: "center" },
  totalLine: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  totalGrand: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 5,
    marginTop: 2,
    borderTopWidth: 1,
  },
  // 13/12 fix cuộn §1: bottom sheet chọn linh kiện trong kho (70% màn hình).
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.65)", justifyContent: "flex-end" },
  sheet: { height: "70%", borderWidth: 1, borderBottomWidth: 0, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingTop: 10, gap: 14 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  // 13/12 fix cuộn §6: footer cố định đáy màn hình form (tối mẫu 2).
  footerBar: { borderTopWidth: 1, paddingTop: 10, paddingBottom: 10, paddingHorizontal: 20, gap: 10 },
  footerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  footerCancel: { paddingHorizontal: 12, minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: OBSIDIAN.fchipRim, backgroundColor: "transparent", justifyContent: "center" },
  footerSave: { paddingHorizontal: 18, minHeight: 56, borderRadius: 999, justifyContent: "center" },
  footerMenu: { width: 48, height: 48, borderRadius: 999, borderWidth: 1, borderColor: OBSIDIAN.fchipRim, backgroundColor: OBSIDIAN.chip, alignItems: "center", justifyContent: "center" },
  footerSaveNext: { minHeight: 48, borderRadius: 999, justifyContent: "center" },
});
