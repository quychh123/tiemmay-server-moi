/**
 * repairs-form-native.tsx — Form phiếu tiếp nhận theo demo Android light
 * compact v2 (anh gửi 11:57 13/12), CHỈ DÙNG TRÊN NATIVE (Android).
 * Web (Windows) giữ RepairsFormWeb 1028, không đụng.
 *
 * Bố cục theo demo `phieu-tiep-nhan-android-light-compact-v2_1_9x7x.html`:
 * khung 384, font gốc 12.5px, input cao 29, bo thẻ 10 — §1 khách nhập
 * 1 lần · §2 tab chuyển máy + thẻ máy đang chọn (2 ô ngày, linh kiện
 * kho + ngoài kho hiện cùng lúc, BH lưới 3 cột, tổng từng máy, 2 nút
 * thêm máy) · §3 tổng hợp toàn phiếu · §4 chỉ nút thao tác.
 *
 * Đổi sang tối mẫu 2 (anh chốt 11:58 13/12): dùng `colors.*` đã forced
 * dark trong theme.config — tím #b18be8 thay xanh/indigo demo, teal
 * `colors.success` cho accent ngoài kho (khớp form web live), hộp tổng
 * #243033.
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
 */
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { MoneyInput } from "@/components/money-input";
import { IconSymbol } from "@/components/ui/icon-symbol";
import type { ThemeColorPalette } from "@/constants/theme";
import {
  formatDisplayDate,
  formatVnd,
  isYmd,
  ticketMachineTotals,
  ticketMachinesGrandTotals,
  type Product,
} from "@/shared/money-engine";
import type { DraftMachine } from "@/app/(tabs)/repairs";

export interface WarrantyPreset {
  label: string;
  months: number;
  test7: boolean;
}

export interface RepairsFormNativeProps {
  colors: ThemeColorPalette;
  syncing: boolean;
  editingTicketId: string | null;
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
  handleSaveTicket: () => void;
  handleSaveAndAddAnother: () => void;
  onClose: () => void;
}

export function RepairsFormNative(props: RepairsFormNativeProps) {
  const {
    colors,
    syncing,
    editingTicketId,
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
    handleSaveTicket,
    handleSaveAndAddAnother,
    onClose,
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
  const mWarehouseParts = warehousePartsFor(m.warehouseSearch);
  const mSelectedWarehouseProduct = selectedWarehouseProductFor(m);

  const inputBg = colors.background;
  const cardBg = colors.surface;
  const summaryBg = "#243033";

  return (
    <View style={{ gap: 5 }}>
      {/* §1 THÔNG TIN KHÁCH HÀNG — nhập 1 lần (theo demo). */}
      <View style={[nativeStyles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
        <View style={nativeStyles.sectionHead}>
          <View style={[nativeStyles.numBadge, { backgroundColor: colors.primary }]}>
            <Text style={nativeStyles.numBadgeText}>1</Text>
          </View>
          <Text style={[nativeStyles.sectionTitle, { color: colors.foreground }]}>1. THÔNG TIN KHÁCH HÀNG</Text>
        </View>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>Tên khách hàng *</Text>
            <TextInput
              value={customerName}
              onChangeText={onCustomerName}
              placeholder="Nhập tên khách"
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>SĐT khách *</Text>
            <TextInput
              value={customerPhone}
              onChangeText={onCustomerPhone}
              placeholder="Nhập SĐT khách"
              keyboardType="phone-pad"
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
        </View>
        <View style={[nativeStyles.noteLine, { backgroundColor: inputBg }]}>
          <Text style={{ color: colors.muted, fontSize: 10.5 }}>
            Mã phiếu tự sinh khi lưu - Tên và số điện thoại khách chỉ lưu một lần, không lặp lại trong bảng máy.
          </Text>
        </View>
      </View>

      {/* §2 THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN */}
      <View style={nativeStyles.sectionHead}>
        <Text style={[nativeStyles.sectionTitle, { color: colors.primary }]}>
          2. THÔNG TIN MÁY &amp; TÌNH TRẠNG TIẾP NHẬN
        </Text>
        <Text style={{ color: colors.muted, fontSize: 10.5 }}>{draftMachines.length} máy</Text>
      </View>

      {/* Thanh chuyển nhanh máy (theo demo). */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5 }}>
        {draftMachines.map((dm, di) => {
          const active = di === activeIdx;
          const code = `02.${di + 1}`;
          return (
            <Pressable
              key={dm.localKey}
              onPress={() => onActiveMachineIdx(di)}
              style={[
                nativeStyles.devTab,
                {
                  backgroundColor: active ? colors.primary + "26" : inputBg,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? colors.primary : colors.muted, fontSize: 10.5, fontWeight: "700" }}>
                {dm.model.trim() ? `${code} · ${dm.model.trim()}` : code}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Thanh thông tin máy đang chọn (theo demo). */}
      <View
        style={[
          nativeStyles.metaBar,
          { backgroundColor: colors.primary + "1F", borderColor: colors.primary },
        ]}
      >
        <Text style={{ color: colors.primary, fontSize: 10.5, fontWeight: "700", flex: 1 }}>
          {`02.${activeIdx + 1} - THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN · Chi tiết công - ${activeIdx + 1}/${draftMachines.length}`}
        </Text>
        {draftMachines.length > 1 ? (
          <Pressable onPress={() => removeMachine(m.localKey)} style={{ padding: 3 }}>
            <Text style={{ color: colors.error, fontSize: 10.5, fontWeight: "700" }}>Xóa máy</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Thẻ máy đang chọn. */}
      <View style={[nativeStyles.machineCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>Đời máy</Text>
            <TextInput
              value={m.model}
              onChangeText={(v) => updateMachine(m.localKey, { model: v })}
              placeholder="VD: iPhone 13 Pro Max"
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>IMEI / Serial</Text>
            <TextInput
              value={m.imei}
              onChangeText={(v) => updateMachine(m.localKey, { imei: v })}
              placeholder="Nhập IMEI / Serial"
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
        </View>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>Mật khẩu mở máy</Text>
            <TextInput
              value={m.unlockPassword}
              onChangeText={(v) => updateMachine(m.localKey, { unlockPassword: v })}
              placeholder="Mật khẩu / passcode"
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>Tình trạng tiếp nhận / lỗi báo khách</Text>
            <TextInput
              value={m.intake}
              onChangeText={(v) => updateMachine(m.localKey, { intake: v })}
              placeholder="Lỗi báo khách..."
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
        </View>
        <View style={nativeStyles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>Ngày tiếp nhận</Text>
            <TextInput
              value={m.intakeDate}
              onChangeText={(v) => updateMachine(m.localKey, { intakeDate: v })}
              placeholder="Ngày tiếp nhận (YYYY-MM-DD)"
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>Ngày tiếp nhận trên phiếu</Text>
            <TextInput
              value={m.slipDate}
              onChangeText={(v) => updateMachine(m.localKey, { slipDate: v })}
              placeholder="Ngày tiếp nhận trên phiếu (YYYY-MM-DD)"
              placeholderTextColor={colors.muted}
              style={[nativeStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
        </View>
        {isYmd(m.slipDate.trim()) ? (
          <View style={[nativeStyles.noteLine, { backgroundColor: inputBg }]}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>
              Ngày tiếp nhận trên phiếu: {formatDisplayDate(m.slipDate.trim())} - Chọn được ngày đi qua để ghi bù
            </Text>
          </View>
        ) : null}

        {/* LINH KIỆN THAY THẾ — 2 panel hiện cùng lúc (theo demo, bỏ tab kho/ngoài kho của form cũ). */}
        <View style={[nativeStyles.subBox, { backgroundColor: inputBg, borderColor: colors.border }]}>
          <View style={nativeStyles.subBoxHead}>
            <Text style={[nativeStyles.subBoxTitle, { color: colors.foreground }]}>Linh kiện TRONG KHO</Text>
            <View style={[nativeStyles.tagPill, { backgroundColor: colors.success + "26" }]}>
              <Text style={{ color: colors.success, fontSize: 10, fontWeight: "700" }}>Tự trừ tồn kho khi trả máy</Text>
            </View>
          </View>
          <TextInput
            value={m.warehouseSearch}
            onChangeText={(v) => updateMachine(m.localKey, { warehouseSearch: v })}
            placeholder="Tìm pin, màn hình, linh kiện có trong kho..."
            placeholderTextColor={colors.muted}
            style={[nativeStyles.textInputSm, { color: colors.foreground, borderColor: colors.border, backgroundColor: cardBg }]}
          />
          {mWarehouseParts.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: 10.5, paddingVertical: 4 }}>Không tìm thấy linh kiện phù hợp</Text>
          ) : (
            <ScrollView nestedScrollEnabled style={{ maxHeight: 140 }}>
              {mWarehouseParts.slice(0, 24).map((prod) => {
                const active = m.selectedProdId === prod.id;
                return (
                  <Pressable
                    key={prod.id}
                    onPress={() => handleSelectWarehouseProduct(m.localKey, prod)}
                    style={[
                      nativeStyles.stockItem,
                      {
                        backgroundColor: active ? colors.primary + "26" : cardBg,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        nativeStyles.checkBox,
                        { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : "transparent" },
                      ]}
                    >
                      {active ? <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "800" }}>✓</Text> : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700" }} numberOfLines={1}>
                        {prod.name}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 10 }} numberOfLines={1}>
                        Tồn {prod.qty} - Gốc: {formatVnd(prod.cost)} - Bán: {formatVnd(prod.price)}
                      </Text>
                    </View>
                    <Text style={{ color: colors.primary, fontSize: 10.5, fontWeight: "700" }}>{formatVnd(prod.price)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
          {mSelectedWarehouseProduct ? (
            <View style={[nativeStyles.addPartCard, { backgroundColor: cardBg, borderColor: colors.primary }]}>
              <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "700" }}>
                Đã chọn kho: {mSelectedWarehouseProduct.name} (còn {mSelectedWarehouseProduct.qty})
              </Text>
              <View style={nativeStyles.row2}>
                <View style={{ flex: 1 }}>
                  <MoneyInput compact label="Giá gốc (vốn kho)" value={m.khoCost} onChangeValue={(v) => updateMachine(m.localKey, { khoCost: v })} />
                </View>
                <View style={{ flex: 1 }}>
                  <MoneyInput compact label="Giá thay (tính khách)" value={m.khoSale} onChangeValue={(v) => updateMachine(m.localKey, { khoSale: v })} />
                </View>
              </View>
              <View style={nativeStyles.headerRow}>
                <Text style={{ color: m.khoSale - m.khoCost >= 0 ? colors.success : colors.error, fontSize: 10.5, fontWeight: "700" }}>
                  Lời linh kiện: {formatVnd(m.khoSale - m.khoCost)}
                </Text>
                <Pressable
                  onPress={() => handleAddWarehousePart(m.localKey)}
                  style={[nativeStyles.smallAddBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={{ color: "#FFFFFF", fontSize: 10.5, fontWeight: "700" }}>+ Thêm từ kho</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <View style={[nativeStyles.subBox, { backgroundColor: inputBg, borderColor: colors.border }]}>
          <View style={nativeStyles.subBoxHead}>
            <Text style={[nativeStyles.subBoxTitle, { color: colors.foreground }]}>Linh kiện NGOÀI KHO</Text>
            <View style={[nativeStyles.tagPill, { backgroundColor: colors.warning + "26" }]}>
              <Text style={{ color: colors.warning, fontSize: 10, fontWeight: "700" }}>Mua ngoài - Không trừ tồn kho</Text>
            </View>
          </View>
          <TextInput
            value={m.extName}
            onChangeText={(v) => updateMachine(m.localKey, { extName: v })}
            placeholder="Tên linh kiện mua ngoài (VD: Màn OLED 13PM, IC nguồn...)"
            placeholderTextColor={colors.muted}
            style={[nativeStyles.textInputSm, { color: colors.foreground, borderColor: colors.border, backgroundColor: cardBg }]}
          />
          <View style={nativeStyles.row2}>
            <View style={{ flex: 1 }}>
              <MoneyInput
                compact
                label="Giá gốc (nhập ngoài, không bắt buộc)"
                value={m.extCost}
                onChangeValue={(v) => updateMachine(m.localKey, { extCost: v })}
                helperText="Để trống = 0đ, lời tính theo giá thay"
              />
            </View>
            <View style={{ flex: 1 }}>
              <MoneyInput compact label="Giá thay (tính khách)" value={m.extSale} onChangeValue={(v) => updateMachine(m.localKey, { extSale: v })} />
            </View>
          </View>
          <View style={nativeStyles.headerRow}>
            <Text style={{ color: m.extSale - m.extCost >= 0 ? colors.success : colors.error, fontSize: 10.5, fontWeight: "700" }}>
              Lời linh kiện: {formatVnd(m.extSale - m.extCost)}
            </Text>
            <Pressable
              onPress={() => handleAddExternalPart(m.localKey)}
              style={[nativeStyles.smallAddBtn, { backgroundColor: colors.success }]}
            >
              <Text style={{ color: "#101517", fontSize: 10.5, fontWeight: "700" }}>+ Thêm ngoài kho</Text>
            </Pressable>
          </View>
          {m.parts.filter((p) => p.src === "ngoai").length > 0 ? (
            <View style={nativeStyles.outChips}>
              {m.parts
                .filter((p) => p.src === "ngoai")
                .map((p) => (
                  <View key={p.localKey} style={[nativeStyles.outChip, { backgroundColor: colors.warning + "1F", borderColor: colors.warning }]}>
                    <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "600" }}>
                      {p.name} (Gốc {formatVnd(p.cost)} · Thay {formatVnd(p.sale)})
                    </Text>
                    <Pressable onPress={() => removeDraftPart(m.localKey, p.localKey)} style={{ paddingHorizontal: 2 }}>
                      <Text style={{ color: colors.error, fontWeight: "800" }}>×</Text>
                    </Pressable>
                  </View>
                ))}
            </View>
          ) : null}
        </View>

        {/* Danh sách linh kiện đã thêm vào máy này (chỉnh sửa trực tiếp Giá gốc & Giá thay) */}
        {m.parts.length > 0 ? (
          <View style={{ gap: 4 }}>
            <Text style={{ color: colors.muted, fontSize: 10.5, fontWeight: "700" }}>
              DANH SÁCH LINH KIỆN MÁY NÀY ({m.parts.length}):
            </Text>
            {m.parts.map((part) => {
              const kho = part.src === "kho";
              const pProfit = part.sale - part.cost;
              return (
                <View
                  key={part.localKey}
                  style={[
                    nativeStyles.draftPartItem,
                    {
                      backgroundColor: cardBg,
                      borderColor: kho ? colors.primary + "66" : colors.success + "66",
                    },
                  ]}
                >
                  <View style={nativeStyles.headerRow}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                      <View
                        style={[
                          nativeStyles.srcPill,
                          {
                            backgroundColor: kho ? colors.primary + "1A" : colors.success + "1A",
                            borderColor: kho ? colors.primary : colors.success,
                          },
                        ]}
                      >
                        <Text style={{ color: kho ? colors.primary : colors.success, fontSize: 10, fontWeight: "800" }}>
                          {kho ? "TRONG KHO" : "NGOÀI KHO"}
                        </Text>
                      </View>
                      <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "700", flex: 1 }} numberOfLines={1}>
                        {part.name}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeDraftPart(m.localKey, part.localKey)} style={{ padding: 4 }}>
                      <IconSymbol name="trash.fill" size={16} color={colors.error} />
                    </Pressable>
                  </View>
                  <View style={nativeStyles.row2}>
                    <View style={{ flex: 1 }}>
                      <MoneyInput
                        compact
                        label="Giá gốc"
                        value={part.cost}
                        onChangeValue={(v) => updateDraftPartPrice(m.localKey, part.localKey, "cost", v)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <MoneyInput
                        compact
                        label="Giá thay"
                        value={part.sale}
                        onChangeValue={(v) => updateDraftPartPrice(m.localKey, part.localKey, "sale", v)}
                      />
                    </View>
                  </View>
                  <Text style={{ color: pProfit >= 0 ? colors.success : colors.error, fontSize: 10.5, fontWeight: "700" }}>
                    Lời món này: {formatVnd(pProfit)} · {kho ? "Sẽ trừ tồn kho khi trả máy" : "Không trừ tồn kho"}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* TIỀN CÔNG & BẢO HÀNH của máy này */}
        <View style={[nativeStyles.subBox, { backgroundColor: inputBg, borderColor: colors.border }]}>
          <View style={nativeStyles.subBoxHead}>
            <Text style={[nativeStyles.subBoxTitle, { color: colors.foreground }]}>TIỀN CÔNG &amp; BẢO HÀNH</Text>
          </View>
          <MoneyInput compact label="Tiền công sửa chữa (đ)" value={m.laborFee} onChangeValue={(v) => updateMachine(m.localKey, { laborFee: v })} />
          <Text style={[nativeStyles.fieldLabel, { color: colors.foreground }]}>Mức bảo hành</Text>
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
                      backgroundColor: active ? colors.primary : cardBg,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? "#FFFFFF" : colors.foreground, fontSize: 10.5, fontWeight: active ? "700" : "600", textAlign: "center" }}>
                    {w.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* TỔNG KẾT TỪNG MÁY */}
        <View style={[nativeStyles.devSummary, { backgroundColor: summaryBg }]}>
          <View style={nativeStyles.sumItem}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>Tổng giá gốc linh kiện:</Text>
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700" }}>{formatVnd(mSummary.partsCost)}</Text>
          </View>
          <View style={nativeStyles.sumItem}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>Tổng giá thay linh kiện:</Text>
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700" }}>{formatVnd(mSummary.partsSale)}</Text>
          </View>
          <View style={nativeStyles.sumItem}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>Tiền công thợ:</Text>
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700" }}>{formatVnd(mSummary.laborFee)}</Text>
          </View>
          <View style={nativeStyles.sumItem}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>Lời máy này:</Text>
            <Text style={{ color: colors.success, fontSize: 10.5, fontWeight: "800" }}>
              {formatVnd(mSummary.total - mSummary.partsCost)}
            </Text>
          </View>
          <View style={[nativeStyles.sumItemHi, { borderTopColor: colors.border }]}>
            <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "800" }}>TỔNG TIỀN MÁY NÀY:</Text>
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
              {formatVnd(mSummary.total)}
            </Text>
          </View>
        </View>

        {/* Nút thêm máy — 2 nút như demo. */}
        <View style={nativeStyles.addDevRow}>
          <Pressable
            onPress={() => addMachineTo(2)}
            style={[nativeStyles.btnAddDev, { backgroundColor: colors.primary + "14", borderColor: colors.primary }]}
          >
            <Text style={{ color: colors.primary, fontSize: 10.5, fontWeight: "700", textAlign: "center" }}>+ Thêm máy thứ 2</Text>
          </Pressable>
          <Pressable
            onPress={() => addMachineTo(3)}
            style={[nativeStyles.btnAddDev, { backgroundColor: colors.primary + "14", borderColor: colors.primary }]}
          >
            <Text style={{ color: colors.primary, fontSize: 10.5, fontWeight: "700", textAlign: "center" }}>+ Thêm máy thứ 3</Text>
          </Pressable>
        </View>
        <Text style={{ color: colors.muted, fontSize: 10, textAlign: "center" }}>
          Nhấn nút để thêm thông tin điện thoại cùng khách hàng vào cùng phiếu
        </Text>
      </View>

      {/* §3 TỔNG HỢP TOÀN PHIẾU */}
      <View style={[nativeStyles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
        <View style={nativeStyles.sectionHead}>
          <View style={[nativeStyles.numBadge, { backgroundColor: colors.primary }]}>
            <Text style={nativeStyles.numBadgeText}>3</Text>
          </View>
          <Text style={[nativeStyles.sectionTitle, { color: colors.foreground }]}>3. TỔNG HỢP TOÀN PHIẾU</Text>
        </View>
        <View style={{ gap: 4 }}>
          {draftMachines.map((dm, di) => {
            const t = summary.perMachine.find((p) => p.localKey === dm.localKey) ?? { total: 0 };
            return (
              <View key={dm.localKey} style={nativeStyles.totalLine}>
                <Text style={{ color: colors.foreground, fontSize: 10.5 }}>
                  Máy {di + 1}
                  {dm.model.trim() ? ` - ${dm.model.trim()}` : ""}
                </Text>
                <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                  {formatVnd(t.total)}
                </Text>
              </View>
            );
          })}
          <Text style={{ color: colors.primary, fontSize: 10.5, fontWeight: "700" }}>
            Số máy: {summary.grand.machineCount} · Trong kho: {formatVnd(summary.khoCostTotal)} · Ngoài kho:{" "}
            {formatVnd(summary.ngoaiCostTotal)}
          </Text>
          <View style={nativeStyles.totalLine}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>Tổng giá gốc linh kiện:</Text>
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {formatVnd(summary.costTotal)}
            </Text>
          </View>
          <View style={nativeStyles.totalLine}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>Tổng giá thay linh kiện:</Text>
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {formatVnd(summary.partsSaleTotal)}
            </Text>
          </View>
          <View style={nativeStyles.totalLine}>
            <Text style={{ color: colors.muted, fontSize: 10.5 }}>Tiền công thợ:</Text>
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {formatVnd(summary.grand.laborFee)}
            </Text>
          </View>
          <View style={[nativeStyles.totalGrand, { borderTopColor: colors.border }]}>
            <Text style={{ color: colors.foreground, fontSize: 12.5, fontWeight: "800" }}>TỔNG GIÁ TRỊ PHIẾU:</Text>
            <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
              {formatVnd(summary.customerTotal)}
            </Text>
          </View>
          <View style={nativeStyles.totalLine}>
            <Text style={{ color: colors.foreground, fontSize: 10.5, fontWeight: "700" }}>LỜI DỰ KIẾN:</Text>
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
        </View>
      </View>

      {/* §4 NÚT THAO TÁC — chỉ nút thao tác (form chỉ đưa giá; thu tiền vẫn lúc trả máy). */}
      <View style={[nativeStyles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
        <View style={nativeStyles.sectionHead}>
          <View style={[nativeStyles.numBadge, { backgroundColor: colors.primary }]}>
            <Text style={nativeStyles.numBadgeText}>4</Text>
          </View>
          <Text style={[nativeStyles.sectionTitle, { color: colors.foreground }]}>4. NÚT THAO TÁC</Text>
        </View>
        <View style={nativeStyles.actionBar}>
          <Pressable onPress={onClose} style={[nativeStyles.btnCancel, { borderColor: colors.border }]}>
            <Text style={{ color: colors.foreground, fontSize: 11, fontWeight: "700", textAlign: "center" }}>Hủy</Text>
          </Pressable>
          <Pressable
            disabled={syncing}
            onPress={handleSaveTicket}
            style={[nativeStyles.btnSave, { backgroundColor: colors.primary }]}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "700", textAlign: "center" }}>
              {editingTicketId ? "Cập nhật phiếu" : "Lưu phiếu"}
            </Text>
          </Pressable>
          {!editingTicketId ? (
            <Pressable
              disabled={syncing}
              onPress={handleSaveAndAddAnother}
              style={[nativeStyles.btnSaveNext, { backgroundColor: colors.success }]}
            >
              <Text style={{ color: "#101517", fontSize: 11, fontWeight: "700", textAlign: "center" }}>Lưu & + phiếu khác</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const nativeStyles = StyleSheet.create({
  sectionCard: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 6 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  numBadge: { width: 20, height: 20, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  numBadgeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  sectionTitle: { fontSize: 10.5, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.3, flex: 1 },
  fieldLabel: { fontSize: 10.5, fontWeight: "600", marginBottom: 2 },
  textInput: { borderWidth: 1, borderRadius: 8, height: 29, paddingHorizontal: 8, fontSize: 11 },
  textInputSm: { borderWidth: 1, borderRadius: 8, height: 28, paddingHorizontal: 7, fontSize: 11 },
  noteLine: { borderRadius: 7, paddingHorizontal: 7, paddingVertical: 4 },
  row2: { flexDirection: "row", gap: 6 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 },
  devTab: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, flexShrink: 0 },
  metaBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  machineCard: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 6 },
  subBox: { borderWidth: 1, borderRadius: 10, padding: 6, gap: 5 },
  subBoxHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  subBoxTitle: { fontSize: 10.5, fontWeight: "700" },
  tagPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  stockItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 5,
    marginTop: 4,
  },
  checkBox: { width: 15, height: 15, borderRadius: 4, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  addPartCard: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 6, marginTop: 5 },
  smallAddBtn: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 7 },
  outChips: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 5 },
  outChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  draftPartItem: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 6 },
  srcPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, borderWidth: 1 },
  bhGrid: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 4 },
  bhBtn: { flexGrow: 1, flexBasis: "30%", paddingVertical: 5, paddingHorizontal: 4, borderRadius: 7, borderWidth: 1 },
  devSummary: { borderRadius: 9, padding: 6, gap: 4, marginTop: 1 },
  sumItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4 },
  sumItemHi: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderStyle: "dashed", paddingTop: 5, marginTop: 2 },
  addDevRow: { flexDirection: "row", gap: 6, marginTop: 1 },
  btnAddDev: { flex: 1, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderStyle: "dashed" },
  totalLine: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  totalGrand: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 5,
    marginTop: 2,
    borderTopWidth: 1,
  },
  actionBar: { flexDirection: "row", gap: 6 },
  btnCancel: { flex: 0.8, paddingVertical: 6, borderRadius: 9, borderWidth: 1 },
  btnSave: { flex: 1.1, paddingVertical: 6, borderRadius: 9 },
  btnSaveNext: { flex: 1.3, paddingVertical: 6, borderRadius: 9 },
});
