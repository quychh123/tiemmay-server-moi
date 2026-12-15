/**
 * repairs-form-web.tsx — Form phiếu tiếp nhận theo mẫu 2 (anh chốt
 * 13/12), CHỈ DÙNG TRÊN WEB (Windows). Android native giữ form cũ trong
 * repairs.tsx, không đụng.
 *
 * Bố cục theo demo `phi_u_ti_p_nh_n_s_a_ch_a_m_u_2_giao_di_n_t_i.html`:
 * §1 khách nhập 1 lần · §2 thẻ từng máy (linh kiện 2 cột song song) ·
 * §3 tổng hợp toàn phiếu · §4 chỉ nút thao tác.
 *
 * Khác demo (đã chốt, xem PLAN.md):
 * - Tông coban app (colors.primary), không dùng indigo của demo.
 * - Linh kiện kho: "Tự trừ tồn kho khi TRẢ MÁY" (luật live; chữ demo
 *   "khi tạo máy" là sai). Giữ luồng live 2 bước (chọn → sửa giá → thêm).
 * - KHÔNG có nút trạng thái thanh toán lúc tạo phiếu — form chỉ đưa giá;
 *   thu tiền vẫn lúc trả máy. §4 chỉ còn Hủy / Lưu phiếu / Lưu & + phiếu khác.
 * - 2 ô ngày của demo gộp về 1 ô `intakeDate` của live (đã là ngày ghi
 *   trên phiếu, có hint ghi bù). Dòng "Trong kho / Ngoài kho" ở §3 giữ
 *   tổng GIÁ GỐC live (demo tính theo giá thay nhưng demo toàn 0đ).
 * - 1 nút "Thêm máy thứ N" (live), không làm 2 nút như demo (thừa).
 * - Danh sách linh kiện đã thêm giữ sửa trực tiếp giá gốc/thay (live).
 *
 * Mọi state/handler đều từ parent (repairs.tsx) qua props — component này
 * không tự gọi store, không tự tạo dòng tiền. Tổng tiền tính bằng helper
 * shared (ticketMachineTotals / ticketMachinesGrandTotals) như parent.
 */
import React, { useMemo, type MutableRefObject } from "react";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { StyleSheet, Text, TextInput, View } from "react-native";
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

export interface RepairsFormWebProps {
  colors: ThemeColorPalette;
  isWide: boolean;
  syncing: boolean;
  editingTicketId: string | null;
  customerName: string;
  customerPhone: string;
  onCustomerName: (v: string) => void;
  onCustomerPhone: (v: string) => void;
  draftMachines: DraftMachine[];
  warrantyPresets: WarrantyPreset[];
  machineYRef: MutableRefObject<Record<string, number>>;
  warehousePartsFor: (search: string) => Product[];
  selectedWarehouseProductFor: (m: DraftMachine) => Product | null;
  updateMachine: (localKey: string, patch: Partial<DraftMachine>) => void;
  addMachine: () => void;
  removeMachine: (localKey: string) => void;
  handleSelectWarehouseProduct: (machineKey: string, prod: Product) => void;
  handleAddWarehousePart: (machineKey: string) => void;
  handleAddExternalPart: (machineKey: string) => void;
  updateDraftPartPrice: (machineKey: string, localKey: string, field: "cost" | "sale", val: number) => void;
  removeDraftPart: (machineKey: string, localKey: string) => void;
  // 13/12 fix lưu phiếu: lỗi validation hiện NGAY TRONG §4 (kề nút Lưu) vì
  // ToastBanner bị Modal form che.
  formError: string | null;
  handleSaveTicket: () => Promise<boolean>;
  handleSaveAndAddAnother: () => Promise<boolean>;
  onClose: () => void;
}

export function RepairsFormWeb(props: RepairsFormWebProps) {
  const {
    colors,
    isWide,
    syncing,
    editingTicketId,
    formError,
    customerName,
    customerPhone,
    onCustomerName,
    onCustomerPhone,
    draftMachines,
    warrantyPresets,
    machineYRef,
    warehousePartsFor,
    selectedWarehouseProductFor,
    updateMachine,
    addMachine,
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

  const inputBg = colors.background;
  const cardBg = colors.surface;

  return (
    <View style={{ gap: 16 }}>
      {/* §1 THÔNG TIN KHÁCH HÀNG — nhập 1 lần (theo demo). */}
      <View style={[webStyles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
        <View style={webStyles.sectionHead}>
          <View style={[webStyles.numBadge, { backgroundColor: colors.primary }]}>
            <Text style={webStyles.numBadgeText}>1</Text>
          </View>
          <Text style={[webStyles.sectionTitle, { color: colors.foreground }]}>1. THÔNG TIN KHÁCH HÀNG</Text>
        </View>
        <View style={isWide ? webStyles.row2 : webStyles.col}>
          <View style={{ flex: 1 }}>
            <Text style={[webStyles.fieldLabel, { color: colors.foreground }]}>Tên khách hàng *</Text>
            <TextInput
              value={customerName}
              onChangeText={onCustomerName}
              placeholder="Tên khách hàng *"
              placeholderTextColor={colors.muted}
              style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[webStyles.fieldLabel, { color: colors.foreground }]}>SĐT khách</Text>
            <TextInput
              value={customerPhone}
              onChangeText={onCustomerPhone}
              placeholder="SĐT khách"
              keyboardType="phone-pad"
              placeholderTextColor={colors.muted}
              style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
            />
          </View>
        </View>
        <View style={[webStyles.infoBox, { backgroundColor: inputBg, borderColor: colors.border }]}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            Mã phiếu: {editingTicketId ?? "Tự sinh khi lưu"} · Tên và số điện thoại khách chỉ lưu một lần, không lặp lại
            trong từng máy.
          </Text>
        </View>
      </View>

      {/* §2 THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN */}
      <Text style={[webStyles.sectionTitle, { color: colors.foreground }]}>2. THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN</Text>
      {draftMachines.map((m, mi) => {
        const mSummary = summary.perMachine.find((p) => p.localKey === m.localKey) ?? {
          partsCost: 0,
          partsSale: 0,
          laborFee: 0,
          total: 0,
        };
        const mWarehouseParts = warehousePartsFor(m.warehouseSearch);
        const mSelectedWarehouseProduct = selectedWarehouseProductFor(m);
        return (
          <View
            key={m.localKey}
            onLayout={(e) => {
              machineYRef.current[m.localKey] = e.nativeEvent.layout.y;
            }}
            style={[webStyles.machineCard, { backgroundColor: cardBg, borderColor: colors.border }]}
          >
            <View style={[webStyles.machineHead, { borderBottomColor: colors.border }]}>
              <Text style={[webStyles.machineTitle, { color: colors.foreground }]}>
                {`02.${mi + 1} · THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN`}
              </Text>
              <View style={[webStyles.detailPill, { backgroundColor: colors.primary + "26", borderColor: colors.primary }]}>
                <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700" }}>
                  Chi tiết công - {mi + 1}/{draftMachines.length}
                </Text>
              </View>
              {draftMachines.length > 1 ? (
                <Pressable onPress={() => removeMachine(m.localKey)} style={{ padding: 4 }}>
                  <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Xóa máy</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={{ gap: 10 }}>
              {/* 3 ô model / IMEI / mật khẩu — 3 cột khi rộng, xếp dọc khi hẹp. */}
              <View style={isWide ? webStyles.row3 : webStyles.col}>
                <View style={{ flex: 1 }}>
                  <Text style={[webStyles.fieldLabel, { color: colors.foreground }]}>Đời máy</Text>
                  <TextInput
                    value={m.model}
                    onChangeText={(v) => updateMachine(m.localKey, { model: v })}
                    placeholder="Đời máy *"
                    placeholderTextColor={colors.muted}
                    style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[webStyles.fieldLabel, { color: colors.foreground }]}>IMEI / Serial</Text>
                  <TextInput
                    value={m.imei}
                    onChangeText={(v) => updateMachine(m.localKey, { imei: v })}
                    placeholder="IMEI / Serial"
                    placeholderTextColor={colors.muted}
                    style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[webStyles.fieldLabel, { color: colors.foreground }]}>Mật khẩu mở máy</Text>
                  <TextInput
                    value={m.unlockPassword}
                    onChangeText={(v) => updateMachine(m.localKey, { unlockPassword: v })}
                    placeholder="Mật khẩu mở máy"
                    placeholderTextColor={colors.muted}
                    style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
                  />
                </View>
              </View>
              <View>
                <Text style={[webStyles.fieldLabel, { color: colors.foreground }]}>Tình trạng tiếp nhận / lỗi báo khách</Text>
                <TextInput
                  value={m.intake}
                  onChangeText={(v) => updateMachine(m.localKey, { intake: v })}
                  placeholder="Tình trạng tiếp nhận / lỗi báo khách"
                  placeholderTextColor={colors.muted}
                  style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
                />
              </View>
              {/* 1 ô ngày/máy (live): đã là ngày ghi trên phiếu, có hint ghi bù. */}
              <View>
                <Text style={[webStyles.fieldLabel, { color: colors.foreground }]}>Ngày tiếp nhận</Text>
                <TextInput
                  value={m.intakeDate}
                  onChangeText={(v) => updateMachine(m.localKey, { intakeDate: v })}
                  placeholder="Ngày tiếp nhận (YYYY-MM-DD)"
                  placeholderTextColor={colors.muted}
                  style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
                />
                {isYmd(m.intakeDate.trim()) ? (
                  <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>
                    Ngày ghi trên phiếu: {formatDisplayDate(m.intakeDate.trim())} · Chọn được ngày đã qua để ghi bù
                  </Text>
                ) : null}
              </View>

              {/* LINH KIỆN THAY THẾ — 2 cột song song khi rộng (theo demo). */}
              <View style={[webStyles.partsBox, { backgroundColor: inputBg, borderColor: colors.border }]}>
                <Text style={[webStyles.sectionTitle, { color: colors.foreground }]}>
                  LINH KIỆN THAY THẾ (GIÁ GỐC - GIÁ THAY)
                </Text>
                <View style={isWide ? webStyles.row2 : webStyles.col}>
                  {/* Cột TRONG KHO */}
                  <View style={[webStyles.partPanel, { backgroundColor: cardBg, borderColor: colors.primary + "66" }]}>
                    <View style={[webStyles.partPanelHead, { backgroundColor: colors.primary }]}>
                      <View>
                        <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>Linh kiện TRONG KHO</Text>
                        <Text style={{ color: "#FFFFFF", fontSize: 11 }}>Tự trừ tồn kho khi trả máy</Text>
                      </View>
                    </View>
                    <TextInput
                      value={m.warehouseSearch}
                      onChangeText={(v) => updateMachine(m.localKey, { warehouseSearch: v })}
                      placeholder="Tìm pin, màn hình, linh kiện có trong kho..."
                      placeholderTextColor={colors.muted}
                      style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
                    />
                    {mWarehouseParts.length === 0 ? (
                      <Text style={{ color: colors.muted, fontSize: 12 }}>
                        Không có linh kiện/pin nào còn tồn kho phù hợp. Bạn có thể nhập ở cột "Linh kiện NGOÀI KHO".
                      </Text>
                    ) : (
                      <View style={webStyles.whGrid}>
                        {mWarehouseParts.slice(0, 24).map((prod) => {
                          const active = m.selectedProdId === prod.id;
                          return (
                            <Pressable
                              key={prod.id}
                              onPress={() => handleSelectWarehouseProduct(m.localKey, prod)}
                              style={[
                                webStyles.whBtn,
                                {
                                  backgroundColor: active ? colors.selectedBg : inputBg,
                                  borderColor: active ? colors.selectedBorder : colors.border,
                                },
                              ]}
                            >
                              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 4 }}>
                                <Text
                                  style={{ color: active ? colors.primary : colors.foreground, fontSize: 12, fontWeight: "700", flex: 1 }}
                                  numberOfLines={1}
                                >
                                  {prod.name}
                                </Text>
                                <Text style={{ color: active ? colors.primary : colors.primary, fontSize: 11, fontWeight: "700" }}>
                                  + Chọn
                                </Text>
                              </View>
                              <Text style={{ color: active ? colors.primary : colors.muted, fontSize: 11 }}>
                                Tồn {prod.qty}
                                {` · Gốc ${formatVnd(prod.cost)}`}
                                {` · Bán ${formatVnd(prod.price)}`}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                    {mSelectedWarehouseProduct ? (
                      <View style={[webStyles.addPartCard, { backgroundColor: inputBg, borderColor: colors.primary }]}>
                        <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>
                          Đã chọn kho: {mSelectedWarehouseProduct.name} (còn {mSelectedWarehouseProduct.qty})
                        </Text>
                        <View style={webStyles.row2}>
                          <View style={{ flex: 1 }}>
                            <MoneyInput label="Giá gốc (vốn kho)" value={m.khoCost} onChangeValue={(v) => updateMachine(m.localKey, { khoCost: v })} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <MoneyInput label="Giá thay (tính khách)" value={m.khoSale} onChangeValue={(v) => updateMachine(m.localKey, { khoSale: v })} />
                          </View>
                        </View>
                        <View style={webStyles.headerRow}>
                          <Text style={{ color: m.khoSale - m.khoCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                            Lời linh kiện: {formatVnd(m.khoSale - m.khoCost)}
                          </Text>
                          <Pressable
                            onPress={() => handleAddWarehousePart(m.localKey)}
                            style={[webStyles.smallAddBtn, { backgroundColor: colors.primary }]}
                          >
                            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>+ Thêm từ kho</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : null}
                  </View>

                  {/* Cột NGOÀI KHO */}
                  <View style={[webStyles.partPanel, { backgroundColor: cardBg, borderColor: colors.success + "66" }]}>
                    <View style={[webStyles.partPanelHead, { backgroundColor: colors.success }]}>
                      <View>
                        <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>Linh kiện NGOÀI KHO</Text>
                        <Text style={{ color: "#FFFFFF", fontSize: 11 }}>Mua ngoài - Không trừ tồn kho</Text>
                      </View>
                    </View>
                    <TextInput
                      value={m.extName}
                      onChangeText={(v) => updateMachine(m.localKey, { extName: v })}
                      placeholder="Tên linh kiện mua ngoài (VD: Màn OLED 13PM, IC nguồn...)"
                      placeholderTextColor={colors.muted}
                      style={[webStyles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: inputBg }]}
                    />
                    <View style={webStyles.row2}>
                      <View style={{ flex: 1 }}>
                        <MoneyInput
                          label="Giá gốc (nhập ngoài, không bắt buộc)"
                          value={m.extCost}
                          onChangeValue={(v) => updateMachine(m.localKey, { extCost: v })}
                          helperText="Để trống = 0đ, lời tính theo giá thay"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <MoneyInput label="Giá thay (tính khách)" value={m.extSale} onChangeValue={(v) => updateMachine(m.localKey, { extSale: v })} />
                      </View>
                    </View>
                    <View style={webStyles.headerRow}>
                      <Text style={{ color: m.extSale - m.extCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                        Lời linh kiện: {formatVnd(m.extSale - m.extCost)}
                      </Text>
                      <Pressable
                        onPress={() => handleAddExternalPart(m.localKey)}
                        style={[webStyles.smallAddBtn, { backgroundColor: colors.success }]}
                      >
                        <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>+ Thêm ngoài kho</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>

                {/* Danh sách linh kiện đã thêm — giữ sửa trực tiếp giá (live). */}
                {m.parts.length > 0 ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "700" }}>
                      DANH SÁCH LINH KIỆN MÁY NÀY ({m.parts.length}):
                    </Text>
                    {m.parts.map((part) => {
                      const kho = part.src === "kho";
                      const pProfit = part.sale - part.cost;
                      return (
                        <View
                          key={part.localKey}
                          style={[
                            webStyles.draftPartItem,
                            {
                              backgroundColor: cardBg,
                              borderColor: kho ? colors.primary + "66" : colors.success + "66",
                            },
                          ]}
                        >
                          <View style={webStyles.headerRow}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                              <View
                                style={[
                                  webStyles.srcPill,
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
                              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>
                                {part.name}
                              </Text>
                            </View>
                            <Pressable onPress={() => removeDraftPart(m.localKey, part.localKey)} style={{ padding: 4 }}>
                              <IconSymbol name="trash.fill" size={16} color={colors.error} />
                            </Pressable>
                          </View>
                          <View style={webStyles.row2}>
                            <View style={{ flex: 1 }}>
                              <MoneyInput
                                label="Giá gốc"
                                value={part.cost}
                                onChangeValue={(v) => updateDraftPartPrice(m.localKey, part.localKey, "cost", v)}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <MoneyInput
                                label="Giá thay"
                                value={part.sale}
                                onChangeValue={(v) => updateDraftPartPrice(m.localKey, part.localKey, "sale", v)}
                              />
                            </View>
                          </View>
                          <Text style={{ color: pProfit >= 0 ? colors.success : colors.error, fontSize: 11, fontWeight: "700" }}>
                            Lời món này: {formatVnd(pProfit)} · {kho ? "Sẽ trừ tồn kho khi trả máy" : "Không trừ tồn kho"}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              {/* TIỀN CÔNG & BẢO HÀNH */}
              <View style={isWide ? webStyles.row2 : webStyles.col}>
                <View style={{ flex: 1 }}>
                  <Text style={[webStyles.sectionTitle, { color: colors.foreground }]}>TIỀN CÔNG & BẢO HÀNH</Text>
                  <MoneyInput label="Tiền công sửa chữa" value={m.laborFee} onChangeValue={(v) => updateMachine(m.localKey, { laborFee: v })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[webStyles.fieldLabel, { color: colors.foreground, marginTop: isWide ? 18 : 0 }]}>
                    Mức bảo hành
                  </Text>
                  <View style={webStyles.chipWrap}>
                    {warrantyPresets.map((w) => {
                      const active = m.warrantyMonths === w.months && m.warrantyTest7 === w.test7;
                      return (
                        <Pressable
                          key={w.label}
                          onPress={() => updateMachine(m.localKey, { warrantyMonths: w.months, warrantyTest7: w.test7 })}
                          style={[
                            webStyles.chip,
                            {
                              backgroundColor: active ? colors.selectedBg : inputBg,
                              borderColor: active ? colors.selectedBorder : colors.border,
                            },
                          ]}
                        >
                          <Text style={{ color: active ? colors.primary : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                            {w.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>

              {/* Tổng tiền riêng của máy này — lưới 4 ô (theo demo). */}
              <View style={[webStyles.machineTotals, { backgroundColor: inputBg, borderColor: colors.border }]}>
                <View style={webStyles.totalCell}>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>Tổng giá gốc linh kiện:</Text>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>{formatVnd(mSummary.partsCost)}</Text>
                </View>
                <View style={webStyles.totalCell}>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>Tổng giá thay linh kiện:</Text>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>{formatVnd(mSummary.partsSale)}</Text>
                </View>
                <View style={webStyles.totalCell}>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>Tiền công thợ:</Text>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>{formatVnd(mSummary.laborFee)}</Text>
                </View>
                <View style={[webStyles.totalCell, webStyles.totalCellHi, { backgroundColor: cardBg, borderColor: colors.primary }]}>
                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "800" }}>TỔNG TIỀN MÁY NÀY:</Text>
                  <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                    {formatVnd(mSummary.total)}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        );
      })}

      {/* Nút Thêm máy thứ N — 1 nút (live), nhãn tự tăng. */}
      <Pressable
        onPress={addMachine}
        style={[webStyles.addMachineBtn, { backgroundColor: colors.primary + "14", borderColor: colors.primary }]}
      >
        <View style={[webStyles.addMachineArrow, { backgroundColor: colors.primary }]}>
          <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "900" }}>↓</Text>
        </View>
        <View style={{ gap: 2 }}>
          <Text style={{ color: colors.primary, fontSize: 14, fontWeight: "800" }}>
            Thêm máy thứ {draftMachines.length + 1}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 11 }}>
            {draftMachines.length === 1
              ? "Nhấn mũi tên để mở thêm thông tin điện thoại cùng khách hàng"
              : "Nhấn mũi tên để thêm điện thoại tiếp theo vào cùng phiếu"}
          </Text>
        </View>
      </Pressable>

      {/* §3 TỔNG HỢP TOÀN PHIẾU (theo demo). */}
      <View style={[webStyles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
        <View style={webStyles.sectionHead}>
          <View style={[webStyles.numBadge, { backgroundColor: colors.primary }]}>
            <Text style={webStyles.numBadgeText}>3</Text>
          </View>
          <Text style={[webStyles.sectionTitle, { color: colors.foreground }]}>3. TỔNG HỢP TOÀN PHIẾU</Text>
        </View>
        <View style={isWide ? webStyles.row2 : webStyles.col}>
          <View style={[webStyles.summaryCol, { backgroundColor: inputBg, borderColor: colors.border }]}>
            {draftMachines.map((dm, di) => {
              const t = summary.perMachine.find((p) => p.localKey === dm.localKey) ?? { total: 0 };
              return (
                <View key={dm.localKey} style={webStyles.sumRow}>
                  <Text style={{ color: colors.foreground, fontSize: 12 }}>
                    Máy {di + 1}
                    {dm.model.trim() ? ` · ${dm.model.trim()}` : ""}
                  </Text>
                  <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                    {formatVnd(t.total)}
                  </Text>
                </View>
              );
            })}
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700", marginTop: 4 }}>
              Số máy: {summary.grand.machineCount} · Trong kho: {formatVnd(summary.khoCostTotal)} · Ngoài kho:{" "}
              {formatVnd(summary.ngoaiCostTotal)}
            </Text>
          </View>
          <View style={[webStyles.summaryCol, { backgroundColor: inputBg, borderColor: colors.border }]}>
            <View style={webStyles.sumRow}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Tổng giá gốc linh kiện:</Text>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {formatVnd(summary.costTotal)}
              </Text>
            </View>
            <View style={webStyles.sumRow}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Tổng giá thay linh kiện:</Text>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {formatVnd(summary.partsSaleTotal)}
              </Text>
            </View>
            <View style={webStyles.sumRow}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>Tiền công thợ:</Text>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {formatVnd(summary.grand.laborFee)}
              </Text>
            </View>
          </View>
        </View>
        <View style={isWide ? webStyles.row2 : webStyles.col}>
          <View style={[webStyles.grandCard, { backgroundColor: colors.primary + "26", borderColor: colors.primary }]}>
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "800" }}>TỔNG GIÁ TRỊ PHIẾU:</Text>
            <Text style={{ color: colors.foreground, fontSize: 19, fontWeight: "900", fontVariant: ["tabular-nums"] }}>
              {formatVnd(summary.customerTotal)}
            </Text>
          </View>
          <View style={[webStyles.grandCard, { backgroundColor: colors.success + "1F", borderColor: colors.success }]}>
            <Text style={{ color: colors.success, fontSize: 12, fontWeight: "800" }}>LỜI DỰ KIẾN:</Text>
            <Text
              style={{
                color: summary.expectedProfit >= 0 ? colors.success : colors.error,
                fontSize: 19,
                fontWeight: "900",
                fontVariant: ["tabular-nums"],
              }}
            >
              {formatVnd(summary.expectedProfit)}
            </Text>
          </View>
        </View>
      </View>

      {/* §4 NÚT THAO TÁC — web chỉ nút thao tác (form chỉ đưa giá; thu tiền vẫn lúc trả máy). */}
      <View style={[webStyles.sectionCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
        <View style={webStyles.sectionHead}>
          <View style={[webStyles.numBadge, { backgroundColor: colors.primary }]}>
            <Text style={webStyles.numBadgeText}>4</Text>
          </View>
          <Text style={[webStyles.sectionTitle, { color: colors.foreground }]}>4. NÚT THAO TÁC</Text>
        </View>
        {formError ? (
          <View
            testID="form-error-banner"
            style={[webStyles.infoBox, { backgroundColor: colors.error + "14", borderColor: colors.error }]}
          >
            <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>{formError}</Text>
          </View>
        ) : null}
        <View style={webStyles.actionsRow}>
          <Pressable onPress={onClose} style={[webStyles.mBtn, { borderColor: colors.border }]}>
            <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
          </Pressable>
          <Pressable
            disabled={syncing}
            onPress={handleSaveTicket}
            style={[webStyles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{editingTicketId ? "Cập nhật phiếu" : "Lưu phiếu"}</Text>
          </Pressable>
          {!editingTicketId ? (
            <Pressable
              disabled={syncing}
              onPress={handleSaveAndAddAnother}
              style={[webStyles.mBtn, { backgroundColor: colors.success, borderColor: colors.success }]}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Lưu & + phiếu khác</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const webStyles = StyleSheet.create({
  sectionCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  numBadge: { width: 24, height: 24, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  numBadgeText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  sectionTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 0.4 },
  fieldLabel: { fontSize: 12, fontWeight: "700", marginBottom: 4 },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  infoBox: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  row2: { flexDirection: "row", gap: 10 },
  row3: { flexDirection: "row", gap: 10 },
  col: { gap: 10 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 },
  machineCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  machineHead: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, borderBottomWidth: 1, paddingBottom: 10 },
  machineTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 0.4, flex: 1, minWidth: 200 },
  detailPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  partsBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  partPanel: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  partPanelHead: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  whGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  whBtn: { width: "48%", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, gap: 2 },
  addPartCard: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  smallAddBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  draftPartItem: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  srcPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, borderWidth: 1 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  machineTotals: { flexDirection: "row", flexWrap: "wrap", gap: 8, borderWidth: 1, borderRadius: 12, padding: 12 },
  totalCell: { flex: 1, minWidth: 140, gap: 2 },
  totalCellHi: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  addMachineBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderWidth: 1, borderRadius: 12, paddingVertical: 12 },
  addMachineArrow: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  summaryCol: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  sumRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  grandCard: { flex: 1, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  actionsRow: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 10 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
});
