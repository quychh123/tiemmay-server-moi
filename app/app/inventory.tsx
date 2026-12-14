import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { MoneyInput } from "@/components/money-input";
import { ConfirmModal } from "@/components/confirm-modal";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer } from "@/components/screen-container";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { WindowsShell } from "@/components/windows-main-tabs";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { useStore } from "@/lib/store-provider";
import {
  formatVnd,
  generateUniqueShortSku,
  isStockCounted,
  matchesSearch,
  PRODUCT_KIND_LABELS,
  productUnitCost,
  sortAccessoriesInPlace,
  type Product,
  type ProductKind,
} from "@/shared/money-engine";

// Cường lực được quản lý như hàng/dịch vụ bán nhanh, không hiển thị trong Kho hàng.
const INVENTORY_KINDS = (Object.keys(PRODUCT_KIND_LABELS) as ProductKind[]).filter((k) => k !== "cuong_luc");

export default function InventoryScreen() {
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ action?: string }>();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const { dataset, syncing, upsertProduct, deleteProduct, notify } = useStore();

  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ProductKind>("all");

  // Modal thêm/sửa
  const [editorOpen, setEditorOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProductKind>("phu_kien");
  const [sku, setSku] = useState("");
  const [model, setModel] = useState("");
  const [imei, setImei] = useState("");
  const [color, setColor] = useState("");
  const [cost, setCost] = useState(0);
  const [price, setPrice] = useState(0);
  const [qtyText, setQtyText] = useState("1");
  const [brand, setBrand] = useState("");
  const [note, setNote] = useState("");
  // Đợt 3 tab Windows 14/12: nhập thêm cộng dồn riêng + lỗi hiện trong modal.
  const [editorMode, setEditorMode] = useState<"new" | "edit" | "restock">("new");
  const [formError, setFormError] = useState("");

  // Món đang chờ xác nhận xóa (08/12, đợt xóa món test).
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // SKU tự điền (09/12, đợt sku-dinh-dang-0912): true khi ô SKU hiện tại là
  // mã do form tự sinh (generateUniqueShortSku = generateShortSku sẵn có +
  // hậu tố chống trùng). User gõ tay vào ô → false, mã tay được giữ nguyên
  // mọi lúc (đổi tên/loại/model cũng không ghi đè).
  const skuAutoRef = useRef(false);

  // Sinh mã SKU ngắn từ tên + loại (+ model khi là máy), chống trùng với
  // toàn bộ món trong kho. Trả "" khi tên trống (chưa có gì để sinh — không
  // điền sẵn PK-ITEM rác) hoặc khi hết hậu tố -2…-10000.
  function makeAutoSku(next: { kind: ProductKind; name: string; model: string }): string {
    if (!next.name.trim()) return "";
    const used = (dataset?.products ?? []).map((p) => p.sku).filter(Boolean);
    return generateUniqueShortSku({ kind: next.kind, name: next.name, model: next.model }, used);
  }

  // Điền lại mã tự sinh — chỉ khi mã hiện tại là mã tự sinh, hoặc ô đang
  // trống. Sinh lỗi ("") thì để trống + báo toast (chỉ khi đã có tên); vẫn
  // lưu được nhờ server fallback sinh PK-… khi lưu.
  function refreshAutoSku(next: { kind: ProductKind; name: string; model: string }) {
    if (!skuAutoRef.current && sku.trim() !== "") return;
    const code = makeAutoSku(next);
    if (code) {
      skuAutoRef.current = true;
      setSku(code);
    } else {
      skuAutoRef.current = false;
      setSku("");
      if (next.name.trim()) notify("error", "Không tạo được mã SKU tự động, mã sẽ tự sinh khi lưu.");
    }
  }

  // Đổi tên / loại / đời máy: mã tự sinh thì sinh lại theo giá trị mới;
  // mã gõ tay thì giữ nguyên. Áp dụng TOÀN BỘ loại, không loại trừ loại nào.
  function changeName(v: string) {
    setName(v);
    refreshAutoSku({ kind, name: v, model });
  }

  function changeKind(next: ProductKind) {
    setKind(next);
    refreshAutoSku({ kind: next, name, model });
  }

  function changeModel(v: string) {
    setModel(v);
    refreshAutoSku({ kind, name, model: v });
  }

  const products = useMemo(() => {
    const list = (dataset?.products ?? [])
      .filter((p) => p.kind !== "cuong_luc")
      .filter((p) => (kindFilter === "all" ? true : p.kind === kindFilter))
      .filter((p) => matchesSearch(`${p.name} ${p.sku} ${p.imei} ${p.model} ${p.brand}`, query));
    // Việc 2 (08/12, sửa 09/12): phụ kiện xếp theo nhóm tên, dùng cùng helper với
    // Bán nhanh; chỉ áp khi đang xem tất cả hoặc riêng phụ kiện — các
    // loại khác giữ thứ tự cũ. Sort giữ đúng vị trí món khác loại
    // (xem sortAccessoriesInPlace): comparator cặp-đôi cũ trả 0 cho cặp
    // khác loại nên không phải thứ tự toàn phần, kết quả tùy engine.
    const sortAccessories = kindFilter === "all" || kindFilter === "phu_kien";
    if (!sortAccessories) return list;
    return sortAccessoriesInPlace(list.slice());
  }, [dataset?.products, kindFilter, query]);

  const totals = useMemo(() => {
    const counted = (dataset?.products ?? []).filter((p) => p.kind !== "cuong_luc").filter(isStockCounted);
    return {
      stockCost: counted.reduce((s, p) => s + productUnitCost(p) * p.qty, 0),
      stockRetail: counted.reduce((s, p) => s + p.price * p.qty, 0),
    };
  }, [dataset?.products]);

  function openNew() {
    setEditorMode("new");
    setFormError("");
    setEditId(undefined);
    setName("");
    setKind("phu_kien");
    // Mở form thêm món: ô SKU để TRỐNG cho tới khi gõ tên (tên trống thì
    // không có gì để sinh — không điền sẵn PK-ITEM rác); gõ tên/loại/model
    // thì mã ngắn tự sinh + điền (changeName/changeKind/changeModel).
    skuAutoRef.current = false;
    setSku("");
    setModel("");
    setImei("");
    setColor("");
    setCost(0);
    setPrice(0);
    setQtyText("1");
    setBrand("");
    setNote("");
    setEditorOpen(true);
  }

  // Nút "+ Nhập hàng" ở header 3 tab Windows dẫn tới /inventory?action=import.
  const importActionRef = useRef(false);
  useEffect(() => {
    if (params.action === "import" && !importActionRef.current) {
      importActionRef.current = true;
      openNew();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.action]);

  function openEdit(p: Product) {
    setEditorMode("edit");
    setFormError("");
    setEditId(p.id);
    setName(p.name);
    setKind(p.kind);
    // Sửa món đã có: giữ nguyên SKU cũ, KHÔNG bao giờ ghi đè.
    skuAutoRef.current = false;
    setSku(p.sku);
    setModel(p.model);
    setImei(p.imei);
    setColor(p.color);
    setCost(p.cost);
    setPrice(p.price);
    setQtyText(String(p.qty));
    setBrand(p.brand);
    setNote(p.note ?? "");
    setEditorOpen(true);
  }

  // Nhập thêm (demo 14/12): form riêng, số lượng nhập CỘNG DỒN vào tồn,
  // giữ nguyên SKU/danh mục món đã có — không sửa số tuyệt đối như trước.
  function openRestock(p: Product) {
    setEditorMode("restock");
    setFormError("");
    setEditId(p.id);
    setName(p.name);
    setKind(p.kind);
    skuAutoRef.current = false;
    setSku(p.sku);
    setModel(p.model);
    setImei(p.imei);
    setColor(p.color);
    setCost(p.cost);
    setPrice(p.price);
    setQtyText("1");
    setBrand(p.brand);
    setNote(p.note ?? "");
    setEditorOpen(true);
  }

  function regenSku() {
    if (editorMode !== "new") return;
    if (!name.trim()) {
      setFormError("Nhập tên sản phẩm / dòng máy trước, mã SKU sẽ tự điền theo tên.");
      return;
    }
    skuAutoRef.current = true;
    const code = makeAutoSku({ kind, name, model });
    if (code) {
      setSku(code);
      setFormError("");
      notify("success", `Đã tự điền SKU: ${code}`);
    } else {
      setFormError("Không tạo được mã SKU tự động, mã sẽ tự sinh khi lưu.");
    }
  }

  async function handleSave() {
    // Validate tại chỗ + lỗi hiện TRONG modal (toast đầu màn bị modal che).
    if (!name.trim()) {
      setFormError("Tên sản phẩm không được để trống.");
      return;
    }
    const qtyNum = Number(qtyText);
    if (!Number.isInteger(qtyNum) || qtyNum < 0 || (editorMode === "restock" && qtyNum < 1)) {
      setFormError(
        editorMode === "restock"
          ? "Số lượng nhập thêm phải là số nguyên từ 1 trở lên."
          : "Số lượng tồn phải là số nguyên từ 0 trở lên.",
      );
      return;
    }
    const current = editId ? dataset?.products.find((x) => x.id === editId) : undefined;
    const finalQty = editorMode === "restock" ? (current?.qty ?? 0) + qtyNum : qtyNum;
    try {
      await upsertProduct({
        id: editId,
        name: name.trim(),
        kind,
        sku: sku.trim() || undefined,
        model,
        brand,
        imei,
        color,
        cost,
        price,
        qty: finalQty,
        note,
      });
    } catch (e) {
      setFormError(toVietnameseErrorMessage(e, "Lưu sản phẩm thất bại, hãy thử lại."));
      return;
    }
    setEditorOpen(false);
    if (editorMode === "restock") notify("success", `Đã nhập +${qtyNum} ${name.trim()} (${sku})`);
  }

  // Kho chứa giá vốn/lời dự kiến từng món nên chỉ ADMIN. (08/12, đợt tổng thể Dashboard + quyền SALES).
  return (
    <AdminOnlyGate>
    <WindowsShell active="kho" onAction={openNew}>
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={[styles.backBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.pageTitle, { color: colors.foreground, flex: 1 }]}>Kho hàng</Text>
          <Pressable onPress={openNew} style={[styles.primaryBtn, { backgroundColor: colors.primary }]}>
            <IconSymbol name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>+ Nhập hàng (Tự điền SKU)</Text>
          </Pressable>
        </View>

        <View style={[styles.summaryBar, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sumLbl}>VỐN TỒN KHO</Text>
            <Text style={styles.sumVal}>{formatVnd(totals.stockCost)}</Text>
          </View>
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={styles.sumLbl}>LỢI NHUẬN DỰ KIẾN</Text>
            <Text style={[styles.sumVal, { color: colors.success }]}>+{formatVnd(Math.max(0, totals.stockRetail - totals.stockCost))}</Text>
          </View>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <Text style={styles.sumLbl}>MẶT HÀNG ĐANG HIỂN THỊ</Text>
            <Text style={[styles.sumVal, { color: colors.primary }]}>{products.length}</Text>
          </View>
        </View>

        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <IconSymbol name="magnifyingglass" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm tên, SKU, IMEI, đời máy..."
            placeholderTextColor={colors.muted}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable
            onPress={() => setKindFilter("all")}
            style={[
              styles.chip,
              {
                backgroundColor: kindFilter === "all" ? colors.selectedBg : colors.surface,
                borderColor: kindFilter === "all" ? colors.selectedBorder : colors.border,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: kindFilter === "all" ? colors.primary : colors.foreground }]}>
              Tất cả ({dataset?.products.filter((p) => p.kind !== "cuong_luc").length ?? 0})
            </Text>
          </Pressable>
          {INVENTORY_KINDS.map((k) => {
            const active = kindFilter === k;
            return (
              <Pressable
                key={k}
                onPress={() => setKindFilter(k)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.selectedBg : colors.surface,
                    borderColor: active ? colors.selectedBorder : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.primary : colors.foreground }]}>
                  {PRODUCT_KIND_LABELS[k]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.list}>
          {products.map((p) => {
            const uCost = productUnitCost(p);
            const margin = p.price - uCost;
            return (
              <Pressable
                key={p.id}
                onPress={() => openEdit(p)}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[styles.prodName, { color: colors.foreground }]}>{p.name}</Text>
                  <Text style={[styles.prodMeta, { color: colors.muted }]}>
                    {PRODUCT_KIND_LABELS[p.kind]} · {p.sku}
                    {/* Việc 1 (08/12): hiện model khi có giá trị
                        (vd pin "iPhone 12", màn "iPhone 13"). */}
                    {p.model ? ` · ${p.model}` : ""}
                    {p.imei ? ` · IMEI ${p.imei}` : ""}
                  </Text>
                  <Text style={[styles.prodMeta, { color: colors.muted }]}>
                    Vốn: {formatVnd(uCost)} · Lời dự kiến:{" "}
                    <Text style={{ color: margin >= 0 ? colors.success : colors.error, fontWeight: "700" }}>
                      {formatVnd(margin)}
                    </Text>
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={[styles.priceText, { color: colors.primary }]}>{formatVnd(p.price)}</Text>
                  <View
                    style={[
                      styles.stockBadge,
                      {
                        backgroundColor:
                          p.status === "da_ban"
                            ? colors.muted + "22"
                            : p.qty > 0
                              ? colors.success + "1E"
                              : colors.error + "1E",
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color:
                          p.status === "da_ban"
                            ? colors.muted
                            : p.qty > 0
                              ? colors.success
                              : colors.error,
                      }}
                    >
                      {p.status === "da_ban" ? "Đã bán" : `Tồn: ${p.qty}`}
                    </Text>
                  </View>
                  <Pressable
                    testID={`restock-${p.id}`}
                    onPress={() => openRestock(p)}
                    style={[styles.restockBtn, { borderColor: colors.selectedBorder, backgroundColor: colors.selectedBg }]}
                  >
                    <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700" }}>+ Nhập thêm</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <Modal visible={editorOpen} transparent animationType="fade" onRequestClose={() => setEditorOpen(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                {editorMode === "restock"
                  ? `Nhập hàng — ${name}`
                  : editorMode === "edit"
                    ? "Cập nhật sản phẩm"
                    : "Nhập hàng mới vào kho"}
              </Text>
              {formError ? (
                <View testID="inventory-form-error" style={[styles.formError, { backgroundColor: colors.errorSoft, borderColor: colors.error }]}>
                  <Text style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>{formError}</Text>
                </View>
              ) : null}
              <View style={{ gap: 4 }}>
                <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Tên sản phẩm / dòng máy *</Text>
                <TextInput
                  value={name}
                  onChangeText={changeName}
                  placeholder="Tên sản phẩm *"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
              </View>
              <View style={{ gap: 4 }}>
                <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Danh mục</Text>
                <View style={styles.catGrid}>
                  {INVENTORY_KINDS.map((k) => (
                    <Pressable
                      key={k}
                      onPress={() => changeKind(k)}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: kind === k ? colors.selectedBg : colors.background,
                          borderColor: kind === k ? colors.selectedBorder : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: kind === k ? colors.primary : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                        {PRODUCT_KIND_LABELS[k]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Mã SKU (tự điền)</Text>
                    {editorMode === "new" ? (
                      <Pressable
                        testID="regen-sku"
                        onPress={regenSku}
                        style={[styles.regenBtn, { backgroundColor: colors.selectedBg, borderColor: colors.selectedBorder }]}
                      >
                        <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700" }}>Tự điền lại SKU</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <TextInput
                    testID="sku-input"
                    value={sku}
                    editable={editorMode !== "restock"}
                    onFocus={() => {
                      // Bấm/focus ô SKU (demo 14/12): tự điền khi nhập mới và
                      // mã đang trống/là mã tự sinh; mã gõ tay giữ nguyên.
                      if (editorMode === "new") refreshAutoSku({ kind, name, model });
                    }}
                    onChangeText={(v) => {
                      skuAutoRef.current = false;
                      setSku(v);
                    }}
                    placeholder="Bấm vào để tự điền SKU..."
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                  />
                </View>
                <View style={{ width: 110, gap: 4 }}>
                  <Text style={[styles.fieldLabel, { color: colors.foreground }]}>
                    {editorMode === "restock" ? "Số lượng nhập" : "SL tồn"}
                  </Text>
                  <TextInput
                    testID="qty-input"
                    value={qtyText}
                    onChangeText={setQtyText}
                    keyboardType="numeric"
                    placeholder={editorMode === "restock" ? "SL nhập thêm" : "SL tồn"}
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                  />
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Đời máy</Text>
                  <TextInput
                    value={model}
                    onChangeText={changeModel}
                    placeholder="Đời máy"
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.fieldLabel, { color: colors.foreground }]}>IMEI (nếu là máy)</Text>
                  <TextInput
                    value={imei}
                    onChangeText={setImei}
                    placeholder="IMEI (nếu là máy)"
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                  />
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <MoneyInput label="Giá vốn" value={cost} onChangeValue={setCost} />
                </View>
                <View style={{ flex: 1 }}>
                  <MoneyInput label="Giá bán" value={price} onChangeValue={setPrice} />
                </View>
              </View>
              <View style={{ gap: 4 }}>
                <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Ghi chú</Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Ghi chú món hàng (tùy chọn)"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
              </View>
              <View style={styles.modalActions}>
                {editorMode === "edit" ? (
                  <Pressable
                    onPress={() => {
                      const target = products.find((p) => p.id === editId) ?? null;
                      setEditorOpen(false);
                      setDeleteTarget(target);
                    }}
                    style={[styles.mBtn, { borderColor: colors.error, marginRight: "auto" }]}
                  >
                    <Text style={{ color: colors.error, fontWeight: "700" }}>Xóa món</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setEditorOpen(false)} style={[styles.mBtn, { borderColor: colors.border }]}>
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
                </Pressable>
                <Pressable
                  disabled={syncing}
                  onPress={handleSave}
                  style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{editorMode === "restock" ? "Lưu nhập kho" : "Lưu sản phẩm"}</Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <ConfirmModal
        visible={Boolean(deleteTarget)}
        title={`Xóa hẳn món ${deleteTarget?.name || ""}?`}
        message="Thao tác này sẽ xóa hẳn món khỏi kho, không khôi phục được. Đơn/phiếu đã có món này vẫn giữ tên, giá và số tiền như lúc bán — chỉ không bán lại được món này nữa."
        confirmLabel="Xóa hẳn món"
        destructive
        busy={syncing}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteProduct({ productId: deleteTarget.id });
          setDeleteTarget(null);
        }}
      />
    </ScreenContainer>
    </WindowsShell>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 12 },
  containerWide: { maxWidth: 1120, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 21, fontWeight: "800" },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 10 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  summaryBar: { flexDirection: "row", borderRadius: 14, padding: 15 },
  sumLbl: { color: SchemeColors.light.muted, fontSize: 10, fontWeight: "700" },
  sumVal: { color: SchemeColors.light.foreground, fontSize: 18, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 42, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "600" },
  list: { gap: 10 },
  card: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 12, padding: 13, gap: 10 },
  prodName: { fontSize: 14, fontWeight: "700" },
  prodMeta: { fontSize: 12 },
  priceText: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  stockBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.6)", justifyContent: "center", padding: 16 },
  modalScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
  modalCard: { width: "100%", maxWidth: 480, borderWidth: 1, borderRadius: 16, padding: 18, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  catGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  catChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, borderWidth: 1 },
  twoCol: { flexDirection: "row", gap: 8 },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  fieldLabel: { fontSize: 12, fontWeight: "700" },
  formError: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  regenBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, borderWidth: 1 },
  restockBtn: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, borderWidth: 1 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
});
