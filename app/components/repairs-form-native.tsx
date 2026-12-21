/**
 * repairs-form-native.tsx — Form phiếu tiếp nhận Android theo demo
 * Obsidian Mist (stringers-phieu-2112/demo.html, anh chốt 21/12, chụp
 * app 1331 lệch demo). CHỈ phone (Android native + web hẹp); Windows
 * giữ RepairsFormWeb Lumelle, không đụng.
 *
 * Số đo demo: margin ngang 18, gap thẻ 14, thẻ đặc #151A1F viền
 * #39434D radius 24 padding 16; section 12 uppercase tracking 1.4
 * #A9B4BE; label 10.5 uppercase tracking 1; input #20262D viền
 * #39434D radius 14 cao 50 chữ 15.5 placeholder #9AA7B2; grid2 gap 10;
 * addbtn dashed min 52 radius 14; chip BH min 48 pill, chọn trắng đặc;
 * totrow tổng máy 21/800, lời 12.5 #8FD3A6 (chỉ ADMIN/showCost);
 * thanh đáy đặc #0E1114: TỔNG PHIẾU + Lưu phiếu pill trắng min 56
 * padding ngang 26, glow glacier duy nhất của màn.
 *
 * Thứ tự demo: KHÁCH HÀNG (Tên full, SĐT không bắt buộc full) → từng
 * thẻ MÁY N + chip tổng góc phải (Đời máy full, IMEI không bắt buộc +
 * Mật khẩu máy 2 cột, Lỗi khách báo full, 2 ngày dd/mm/yyyy, linh
 * kiện trong kho, linh kiện ngoài kho, tiền công, bảo hành, tổng
 * máy/lời) → nút thêm máy. Không số 1 tròn, không thanh pill máy riêng, không Hủy/··· ở thanh đáy (đóng bằng X/back; "Lưu & + phiếu
 * khác" nằm cuối form).
 *
 * Luật giữ nguyên: state/handler từ parent (repairs.tsx), SĐT/IMEI
 * không bắt buộc, nhiều máy, pin kho giá khách + chặn chưa giá bán
 * không lấy giá gốc, linh kiện ngoài kho tên/giá gốc/giá khách, BH
 * "Không BH" sáng sẵn chip tháng/Bao test không sáng, SALES không
 * vốn/lời (showCost), không trạng thái thanh toán/nợ trong form.
 * Ngày lưu ISO YYYY-MM-DD như cũ, chỉ hiển thị/nhập dd/mm/yyyy.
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

const GOLD = OBSIDIAN.cta;
const GOLD_TEXT = OBSIDIAN.onCta;
const MUTED = OBSIDIAN.secondary;
const LINE = OBSIDIAN.cardRim;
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
  editingTicketId?: string | null;
  syncing?: boolean;
  handleSaveAndAddAnother?: () => Promise<boolean>;
}

export interface RepairsFormFooterProps {
  colors: ThemeColorPalette;
  syncing: boolean;
  editingTicketId: string | null;
  formError: string | null;
  draftMachines: DraftMachine[];
  handleSaveTicket: () => Promise<boolean>;
  handleSaveAndAddAnother: () => Promise<boolean>;
  onClose: () => void;
}

/** ISO YYYY-MM-DD -> dd/mm/yyyy để hiện (demo); không phải ISO thì giữ nguyên. */
export function formatDateDmy(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** dd/mm/yyyy hợp lệ (ngày thật) -> ISO; sai -> null. */
export function parseDateDmy(v: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  if (d.getDate() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getFullYear() !== +m[3]) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function hasExtContent(dm: DraftMachine): boolean {
  return (
    dm.parts.some((p) => p.src === "ngoai") ||
    dm.extName.trim() !== "" ||
    dm.extCost !== 0 ||
    dm.extSale !== 0
  );
}

function FieldLabel({ children, opt }: { children: string; opt?: string }) {
  return (
    <Text style={nativeStyles.fieldLabel}>
      {children}
      {opt ? <Text style={nativeStyles.fieldOpt}>{` ${opt}`}</Text> : null}
    </Text>
  );
}

/** Ô ngày dd/mm/yyyy: ngày thật thì lưu ISO, sai thì giữ chữ đã gõ để
 *  validation chặn bằng câu tiếng Việt (không lưu ngày sai). */
function DateField(props: { label: string; valueIso: string; onChangeIso: (v: string) => void }) {
  const [text, setText] = useState(() => formatDateDmy(props.valueIso));
  useEffect(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(props.valueIso) && parseDateDmy(text) !== props.valueIso) {
      setText(formatDateDmy(props.valueIso));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.valueIso]);
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <FieldLabel>{props.label}</FieldLabel>
      <TextInput
        value={text}
        onChangeText={(v) => {
          setText(v);
          const iso = parseDateDmy(v);
          props.onChangeIso(iso ?? v.trim());
        }}
        placeholder="dd/mm/yyyy"
        keyboardType="numeric"
        placeholderTextColor={OBSIDIAN.placeholder}
        style={nativeStyles.textInput}
      />
    </View>
  );
}

/** Dòng linh kiện đã thêm — bấm để mở sửa giá gốc/giá khách, ✕ để xóa. */
function AddedPartRow(props: {
  part: DraftPart;
  expanded: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onPriceChange: (field: "cost" | "sale", val: number) => void;
}) {
  const { part, expanded, onToggle, onRemove, onPriceChange } = props;
  const showCost = useShowCost();
  return (
    <View style={nativeStyles.addedPartRow}>
      <View style={nativeStyles.addedPartRowMain}>
        <Pressable onPress={onToggle} style={{ flex: 1, minWidth: 0, minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: OBSIDIAN.ink, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>
            {`${part.name} · ${formatVnd(part.sale)}`}
          </Text>
        </Pressable>
        <Pressable onPress={onRemove} style={nativeStyles.delBtn} accessibilityLabel={`Xóa ${part.name}`}>
          <Text style={{ color: OBSIDIAN.ink, fontWeight: "700", fontSize: 15 }}>✕</Text>
        </Pressable>
      </View>
      {expanded ? (
        <View style={nativeStyles.row2}>
          {showCost ? (
            <View style={{ flex: 1, minWidth: 0 }}>
              <MoneyInput label="Giá gốc" value={part.cost} editable={part.productKind !== "pin"} onChangeValue={(v) => onPriceChange("cost", v)} />
            </View>
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <MoneyInput label="Giá khách" value={part.sale} editable={part.productKind !== "pin"} onChangeValue={(v) => onPriceChange("sale", v)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function MachineCard(props: {
  colors: ThemeColorPalette;
  m: DraftMachine;
  index: number;
  total: number;
  machineCount: number;
  warrantyPresets: WarrantyPreset[];
  warehousePartsFor: (search: string) => Product[];
  selectedWarehouseProductFor: (m: DraftMachine) => Product | null;
  updateMachine: (localKey: string, patch: Partial<DraftMachine>) => void;
  removeMachine: (localKey: string) => void;
  handleSelectWarehouseProduct: (machineKey: string, prod: Product) => void;
  handleAddWarehousePart: (machineKey: string) => void;
  handleAddExternalPart: (machineKey: string) => void;
  updateDraftPartPrice: (machineKey: string, localKey: string, field: "cost" | "sale", val: number) => void;
  removeDraftPart: (machineKey: string, localKey: string) => void;
}) {
  const { colors, m, index, total, machineCount, warrantyPresets } = props;
  const showCost = useShowCost();
  const [khoModalOpen, setKhoModalOpen] = useState(false);
  const [khoModalSearch, setKhoModalSearch] = useState("");
  const [extOpen, setExtOpen] = useState(() => hasExtContent(m));
  const [expandedPartKey, setExpandedPartKey] = useState<string | null>(null);
  const modalParts = props.warehousePartsFor(khoModalSearch).slice(0, 24);
  const selected = props.selectedWarehouseProductFor(m);
  const addedKhoParts = m.parts.filter((p) => p.src === "kho");
  const addedNgoaiParts = m.parts.filter((p) => p.src === "ngoai");
  const totals = ticketMachineTotals(m);
  const profit = totals.total - totals.partsCost;
  const upd = (patch: Partial<DraftMachine>) => props.updateMachine(m.localKey, patch);

  return (
    <View style={nativeStyles.card}>
      <View style={nativeStyles.sectionHead}>
        <Text style={nativeStyles.sectionTitle}>{`MÁY ${index + 1}`}</Text>
        <View style={nativeStyles.countChip}>
          <Text style={nativeStyles.countChipText}>{formatVnd(total)}</Text>
        </View>
        {machineCount > 1 ? (
          <Pressable onPress={() => props.removeMachine(m.localKey)} style={nativeStyles.delMachineBtn}>
            <Text style={{ color: OBSIDIAN.ink, fontSize: 13, fontWeight: "700" }}>Xóa</Text>
          </Pressable>
        ) : null}
      </View>

      <View>
        <FieldLabel>Đời máy *</FieldLabel>
        <TextInput
          value={m.model}
          onChangeText={(v) => upd({ model: v })}
          placeholder="iPhone 11 Pro Max"
          placeholderTextColor={OBSIDIAN.placeholder}
          style={nativeStyles.textInput}
        />
      </View>
      <View style={nativeStyles.row2}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <FieldLabel opt="(không bắt buộc)">IMEI</FieldLabel>
          <TextInput
            value={m.imei}
            onChangeText={(v) => upd({ imei: v })}
            placeholder="35…"
            keyboardType="numeric"
            placeholderTextColor={OBSIDIAN.placeholder}
            style={nativeStyles.textInput}
          />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <FieldLabel>Mật khẩu máy</FieldLabel>
          <TextInput
            value={m.unlockPassword}
            onChangeText={(v) => upd({ unlockPassword: v })}
            placeholder="0000 / hình vẽ"
            placeholderTextColor={OBSIDIAN.placeholder}
            style={nativeStyles.textInput}
          />
        </View>
      </View>
      <View>
        <FieldLabel>Lỗi khách báo *</FieldLabel>
        <TextInput
          value={m.intake}
          onChangeText={(v) => upd({ intake: v })}
          placeholder="Pin chai, sập nguồn…"
          placeholderTextColor={OBSIDIAN.placeholder}
          multiline
          style={[nativeStyles.textInput, nativeStyles.textArea]}
        />
      </View>
      <View style={nativeStyles.row2}>
        <DateField label="Ngày tiếp nhận" valueIso={m.intakeDate} onChangeIso={(v) => upd({ intakeDate: v })} />
        <DateField label="Ngày trên phiếu" valueIso={m.slipDate} onChangeIso={(v) => upd({ slipDate: v })} />
      </View>

      <View style={{ gap: 10 }}>
        <FieldLabel>Linh kiện trong kho</FieldLabel>
        <Pressable
          onPress={() => {
            setKhoModalSearch("");
            setKhoModalOpen(true);
          }}
          style={[nativeStyles.textInput, { justifyContent: "center" }]}
        >
          <Text style={{ color: OBSIDIAN.placeholder, fontSize: 15.5 }}>Tìm linh kiện trong kho…</Text>
        </Pressable>
        {selected ? (
          <View style={nativeStyles.addPartCard}>
            <Text style={{ color: OBSIDIAN.ink, fontSize: 15, fontWeight: "600" }}>
              {selected.name} · Giá khách {formatVnd(selected.price)}
            </Text>
            <View style={nativeStyles.row2}>
              {showCost ? (
                <View style={{ flex: 1, minWidth: 0 }}>
                  <MoneyInput label="Giá gốc" value={m.khoCost} editable={selected.kind !== "pin"} onChangeValue={(v) => upd({ khoCost: v })} />
                </View>
              ) : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <MoneyInput label="Giá khách" value={m.khoSale} editable={selected.kind !== "pin"} onChangeValue={(v) => upd({ khoSale: v })} />
              </View>
            </View>
            <View style={nativeStyles.headerRow}>
              {showCost ? (
                <Text style={{ color: m.khoSale - m.khoCost >= 0 ? OBSIDIAN.positive : OBSIDIAN.negative, fontSize: 12.5, fontWeight: "700" }}>
                  Lời linh kiện: {formatVnd(m.khoSale - m.khoCost)}
                </Text>
              ) : (
                <View />
              )}
              <Pressable onPress={() => props.handleAddWarehousePart(m.localKey)} style={nativeStyles.smallAddBtn}>
                <Text style={{ color: OBSIDIAN.ink, fontSize: 13.5, fontWeight: "700" }}>+ Thêm vào phiếu</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {addedKhoParts.map((part) => (
          <AddedPartRow
            key={part.localKey}
            part={part}
            expanded={expandedPartKey === part.localKey}
            onToggle={() => setExpandedPartKey((k) => (k === part.localKey ? null : part.localKey))}
            onRemove={() => props.removeDraftPart(m.localKey, part.localKey)}
            onPriceChange={(field, v) => props.updateDraftPartPrice(m.localKey, part.localKey, field, v)}
          />
        ))}
        <Pressable
          onPress={() => {
            setKhoModalSearch("");
            setKhoModalOpen(true);
          }}
          style={nativeStyles.addBtn}
        >
          <Text style={nativeStyles.addBtnText}>+ Thêm linh kiện trong kho</Text>
        </Pressable>
      </View>

      <View style={{ gap: 10 }}>
        <FieldLabel>Linh kiện ngoài kho</FieldLabel>
        {addedNgoaiParts.map((part) => (
          <AddedPartRow
            key={part.localKey}
            part={part}
            expanded={expandedPartKey === part.localKey}
            onToggle={() => setExpandedPartKey((k) => (k === part.localKey ? null : part.localKey))}
            onRemove={() => props.removeDraftPart(m.localKey, part.localKey)}
            onPriceChange={(field, v) => props.updateDraftPartPrice(m.localKey, part.localKey, field, v)}
          />
        ))}
        {extOpen ? (
          <View style={{ gap: 10 }}>
            <View>
              <FieldLabel>Tên món</FieldLabel>
              <TextInput
                value={m.extName}
                onChangeText={(v) => upd({ extName: v })}
                placeholder="Màn hình…"
                placeholderTextColor={OBSIDIAN.placeholder}
                style={nativeStyles.textInput}
              />
            </View>
            <View style={nativeStyles.row2}>
              {showCost ? (
                <View style={{ flex: 1, minWidth: 0 }}>
                  <MoneyInput label="Giá gốc" value={m.extCost} onChangeValue={(v) => upd({ extCost: v })} />
                </View>
              ) : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <MoneyInput label="Giá khách" value={m.extSale} onChangeValue={(v) => upd({ extSale: v })} />
              </View>
            </View>
            <View style={nativeStyles.headerRow}>
              {showCost ? (
                <Text style={{ color: m.extSale - m.extCost >= 0 ? OBSIDIAN.positive : OBSIDIAN.negative, fontSize: 12.5, fontWeight: "700" }}>
                  Lời linh kiện: {formatVnd(m.extSale - m.extCost)}
                </Text>
              ) : (
                <View />
              )}
              <Pressable onPress={() => props.handleAddExternalPart(m.localKey)} style={nativeStyles.smallAddBtn}>
                <Text style={{ color: OBSIDIAN.ink, fontSize: 13.5, fontWeight: "700" }}>+ Thêm vào phiếu</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        <Pressable onPress={() => setExtOpen(true)} style={nativeStyles.addBtn}>
          <Text style={nativeStyles.addBtnText}>+ Thêm linh kiện ngoài kho</Text>
        </Pressable>
      </View>

      <MoneyInput label="Tiền công" value={m.laborFee} onChangeValue={(v) => upd({ laborFee: v })} />

      <View style={{ gap: 5 }}>
        <FieldLabel>Bảo hành</FieldLabel>
        <View style={nativeStyles.chips}>
          {warrantyPresets.map((w) => {
            const active = m.warrantyMonths === w.months && m.warrantyTest7 === w.test7;
            const label = w.test7 ? "Bao test 7 ngày" : w.label;
            return (
              <Pressable
                key={w.label}
                onPress={() => upd({ warrantyMonths: w.months, warrantyTest7: w.test7 })}
                style={[nativeStyles.chip, { backgroundColor: active ? GOLD : INPUT_BG, borderColor: active ? GOLD : LINE }]}
              >
                <Text style={{ color: active ? GOLD_TEXT : "#D7E0E8", fontSize: 13.5, fontWeight: "700" }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={nativeStyles.totRow}>
        <Text style={{ color: OBSIDIAN.ink, fontSize: 13.5, fontWeight: "700" }}>{`Tổng máy ${index + 1}`}</Text>
        <Text style={{ color: OBSIDIAN.ink, fontSize: 21, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] }}>
          {formatVnd(totals.total)}
        </Text>
      </View>
      {showCost ? (
        <Text style={{ color: OBSIDIAN.positive, fontSize: 12.5, textAlign: "right", marginTop: -8 }}>
          {`Lời dự kiến · ADMIN: ${formatVnd(profit)}`}
        </Text>
      ) : null}

      <Modal statusBarTranslucent navigationBarTranslucent visible={khoModalOpen} transparent animationType="none" onRequestClose={() => setKhoModalOpen(false)}>
        <View style={nativeStyles.sheetBackdrop}>
          <GlassMaterialize style={[nativeStyles.sheet, { backgroundColor: SHEET_BG }]}>
            <View style={{ width: 40, height: 5, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.25)", alignSelf: "center" }} />
            <View style={nativeStyles.sheetHead}>
              <Text style={{ color: colors.foreground, fontSize: 22, fontWeight: "800", letterSpacing: -0.5 }}>Chọn linh kiện trong kho</Text>
              <Pressable onPress={() => setKhoModalOpen(false)} style={{ padding: 4, minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" }}>
                <IconSymbol name="xmark" size={18} color={MUTED} />
              </Pressable>
            </View>
            <TextInput
              value={khoModalSearch}
              onChangeText={setKhoModalSearch}
              placeholder="Tìm tên / mã / model linh kiện…"
              placeholderTextColor={OBSIDIAN.placeholder}
              style={nativeStyles.textInput}
            />
            <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {modalParts.length === 0 ? (
                <Text style={{ color: MUTED, fontSize: 13, paddingVertical: 8 }}>Không tìm thấy linh kiện phù hợp</Text>
              ) : (
                modalParts.map((prod) => {
                  const active = m.selectedProdId === prod.id;
                  const pinNoPrice = prod.kind === "pin" && prod.price <= 0;
                  return (
                    <Pressable
                      key={prod.id}
                      disabled={pinNoPrice}
                      onPress={() => {
                        props.handleSelectWarehouseProduct(m.localKey, prod);
                        setKhoModalOpen(false);
                      }}
                      style={[
                        nativeStyles.stockItem,
                        {
                          backgroundColor: active ? OBSIDIAN.fchipOn : OBSIDIAN.cardSolid,
                          borderColor: active ? "transparent" : LINE,
                          opacity: pinNoPrice ? 0.55 : 1,
                        },
                      ]}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: OBSIDIAN.ink, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>
                          {prod.name}
                        </Text>
                        <Text style={{ color: MUTED, fontSize: 12 }} numberOfLines={1}>
                          {pinNoPrice
                            ? "Chưa có giá bán — không thêm được"
                            : `Tồn ${prod.qty}${showCost ? ` · Gốc: ${formatVnd(prod.cost)}` : ""} · Giá khách: ${formatVnd(prod.price)}`}
                        </Text>
                      </View>
                      {pinNoPrice ? null : (
                        <Text style={{ color: MUTED, fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{formatVnd(prod.price)}</Text>
                      )}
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

export function RepairsFormNative(props: RepairsFormNativeProps) {
  const { colors, customerName, customerPhone, onCustomerName, onCustomerPhone, draftMachines, warrantyPresets } = props;
  const perMachine = useMemo(
    () => draftMachines.map((m) => ({ localKey: m.localKey, total: ticketMachineTotals(m).total })),
    [draftMachines],
  );
  return (
    <View style={{ gap: 14 }}>
      <View style={nativeStyles.card}>
        <View style={nativeStyles.sectionHead}>
          <Text style={nativeStyles.sectionTitle}>KHÁCH HÀNG</Text>
        </View>
        <View>
          <FieldLabel>Tên khách *</FieldLabel>
          <TextInput
            value={customerName}
            onChangeText={onCustomerName}
            placeholder="Tên khách mẫu"
            placeholderTextColor={OBSIDIAN.placeholder}
            style={nativeStyles.textInput}
          />
        </View>
        <View>
          <FieldLabel opt="(không bắt buộc)">Số điện thoại</FieldLabel>
          <TextInput
            value={customerPhone}
            onChangeText={onCustomerPhone}
            placeholder="09…"
            keyboardType="phone-pad"
            placeholderTextColor={OBSIDIAN.placeholder}
            style={nativeStyles.textInput}
          />
        </View>
      </View>

      {draftMachines.map((m, i) => (
        <MachineCard
          key={m.localKey}
          colors={colors}
          m={m}
          index={i}
          total={perMachine.find((p) => p.localKey === m.localKey)?.total ?? 0}
          machineCount={draftMachines.length}
          warrantyPresets={warrantyPresets}
          warehousePartsFor={props.warehousePartsFor}
          selectedWarehouseProductFor={props.selectedWarehouseProductFor}
          updateMachine={props.updateMachine}
          removeMachine={props.removeMachine}
          handleSelectWarehouseProduct={props.handleSelectWarehouseProduct}
          handleAddWarehousePart={props.handleAddWarehousePart}
          handleAddExternalPart={props.handleAddExternalPart}
          updateDraftPartPrice={props.updateDraftPartPrice}
          removeDraftPart={props.removeDraftPart}
        />
      ))}

      <View style={nativeStyles.card}>
        <Pressable onPress={() => props.addMachineTo(draftMachines.length + 1)} style={nativeStyles.addBtn}>
          <Text style={nativeStyles.addBtnText}>+ Thêm máy khác</Text>
        </Pressable>
        {!props.editingTicketId && props.handleSaveAndAddAnother ? (
          <Pressable
            disabled={props.syncing}
            onPress={() => props.handleSaveAndAddAnother?.()}
            style={[nativeStyles.addBtn, { borderStyle: "solid", backgroundColor: "transparent" }]}
          >
            <Text style={nativeStyles.addBtnText}>Lưu &amp; + phiếu khác</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Thanh đáy demo: chỉ TỔNG PHIẾU + Lưu phiếu pill trắng glow, nền đặc
 * #0E1114. Đóng form bằng X trên đầu/back (không Hủy/··· ở đáy).
 */
export function RepairsFormFooter(props: RepairsFormFooterProps) {
  const { colors, syncing, editingTicketId, formError, draftMachines, handleSaveTicket } = props;
  const grand = ticketMachinesGrandTotals(
    draftMachines.map((dm) => ({ ...dm, id: dm.id ?? dm.localKey, date: dm.intakeDate })),
  );
  return (
    <View style={nativeStyles.footerBar}>
      {formError ? (
        <View
          testID="form-error-banner"
          style={[nativeStyles.noteLine, { borderWidth: 1, borderColor: colors.error, backgroundColor: colors.error + "14" }]}
        >
          <Text style={{ color: colors.error, fontSize: 12.5, fontWeight: "700" }}>{formError}</Text>
        </View>
      ) : null}
      <View style={nativeStyles.footerRow}>
        <View style={{ minWidth: 0 }}>
          <Text style={nativeStyles.footerLabel} numberOfLines={1}>Tổng phiếu</Text>
          <Text style={nativeStyles.footerGrand} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {formatVnd(grand.total)}
          </Text>
        </View>
        <Pressable disabled={syncing} onPress={handleSaveTicket} style={nativeStyles.footerSave}>
          <Text style={{ color: GOLD_TEXT, fontSize: 16, fontWeight: "800", textAlign: "center" }}>
            {editingTicketId ? "Cập nhật phiếu" : "Lưu phiếu"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const nativeStyles = StyleSheet.create({
  card: {
    backgroundColor: OBSIDIAN.cardSolid,
    borderWidth: 1,
    borderColor: OBSIDIAN.cardRim,
    borderRadius: 24,
    padding: 16,
    gap: 10,
    shadowColor: "#000000",
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  sectionTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.4, color: MUTED, flex: 1 },
  countChip: { backgroundColor: "#242D35", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  countChipText: { color: "#C7D2DB", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  delMachineBtn: { backgroundColor: "#242D35", borderRadius: 12, minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  fieldLabel: { fontSize: 10.5, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", color: MUTED, marginBottom: 5 },
  fieldOpt: { fontWeight: "500", color: OBSIDIAN.tertiary, textTransform: "uppercase" },
  textInput: {
    backgroundColor: INPUT_BG,
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 14,
    height: 50,
    paddingHorizontal: 12,
    fontSize: 15.5,
    color: OBSIDIAN.ink,
    textAlignVertical: "center",
    paddingVertical: 0,
  },
  textArea: { height: undefined, minHeight: 62, paddingVertical: 11, textAlignVertical: "top" },
  noteLine: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11 },
  row2: { flexDirection: "row", gap: 10 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 },
  addPartCard: { borderWidth: 1, borderColor: LINE, borderRadius: 14, padding: 12, gap: 10, backgroundColor: "#1A2026" },
  smallAddBtn: { backgroundColor: OBSIDIAN.addBtn, borderWidth: 1, borderColor: OBSIDIAN.fchipRim, paddingHorizontal: 14, minHeight: 48, borderRadius: 999, justifyContent: "center" },
  addedPartRow: { borderWidth: 1, borderColor: LINE, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4, gap: 8, backgroundColor: INPUT_BG },
  addedPartRowMain: { flexDirection: "row", alignItems: "center", gap: 4 },
  delBtn: { width: 48, height: 48, borderRadius: 12, backgroundColor: "#242D35", alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { minHeight: 48, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  addBtn: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#66727E",
    backgroundColor: "#1A2026",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  addBtnText: { color: OBSIDIAN.ink, fontSize: 15, fontWeight: "800", textAlign: "center" },
  totRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 10,
    paddingTop: 10,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.10)",
  },
  stockItem: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, minHeight: 56, marginTop: 10 },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(5,8,14,0.65)", justifyContent: "flex-end" },
  sheet: { height: "70%", borderTopWidth: 1, borderColor: "rgba(255,255,255,0.14)", borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingTop: 10, gap: 14 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  footerBar: {
    backgroundColor: OBSIDIAN.saveBar,
    borderTopWidth: 1,
    borderTopColor: OBSIDIAN.cardRim,
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 18,
    gap: 10,
  },
  footerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  footerLabel: { color: MUTED, fontSize: 10, lineHeight: 13, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" },
  footerGrand: { color: OBSIDIAN.ink, fontSize: 21, lineHeight: 25, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  footerSave: {
    marginLeft: "auto",
    backgroundColor: GOLD,
    paddingHorizontal: 26,
    minHeight: 56,
    borderRadius: 999,
    justifyContent: "center",
    shadowColor: "rgba(157,197,227,1)",
    shadowOpacity: 0.55,
    shadowRadius: 13,
    shadowOffset: { width: 0, height: 0 },
  },
});
