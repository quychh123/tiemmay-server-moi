import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { WindowsHero } from "@/components/windows-hero";
import { GlassPressable as Pressable, StaggerRise } from "@/components/liquid-glass";
import { CountUp } from "@/components/dashboard-android";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Dimensions,
  useWindowDimensions,
  View,
} from "react-native";
import { MoneyInput } from "@/components/money-input";
import { ConfirmModal } from "@/components/confirm-modal";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer, useBottomInset } from "@/components/screen-container";
import { contentBottomPadding } from "@/lib/floating-nav";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { useColors } from "@/hooks/use-colors";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { SchemeColors } from "@/constants/theme";
import { useStore } from "@/lib/store-provider";
import {
  formatVnd,
  generateUniqueShortSku,
  isStockCounted,
  lowStockCount,
  matchesSearch,
  PRODUCT_KIND_LABELS,
  productUnitCost,
  sortAccessoriesInPlace,
  type Product,
  type ProductKind,
} from "@/shared/money-engine";

// Cường lực được quản lý như hàng/dịch vụ bán nhanh, không hiển thị trong Kho hàng.
const INVENTORY_KINDS = (Object.keys(PRODUCT_KIND_LABELS) as ProductKind[]).filter((k) => k !== "cuong_luc");

// Demo Android 5.0 Kho hàng (15/12, anh chốt): kính tối + vàng, chỉ
// phone/narrow. Cường lực vẫn ẩn khỏi Kho theo luật live; SIM xếp nhóm
// Dịch vụ, pin xếp Linh kiện, máy giữ nhóm Điện thoại riêng.
const DEMO50 = {
  gold: "#f5c518",
  gold2: "#ffdf6b",
  goldText: "#1b1403",
  muted: "#aeb8c8",
  line: "rgba(255,255,255,0.16)",
  glass: "rgba(255,255,255,0.10)",
  glassSoft: "rgba(255,255,255,0.07)",
} as const;

// Windows Vitrea redo W2 (15/12): áo kính demo Windows chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:
// vitreaColors trả base khi không wide, style *Wide chỉ gắn khi isWide.
const VITREA = {
  ink: "#f4f6f8",
  muted: "rgba(235,240,245,0.62)",
  card: "rgba(255,255,255,0.055)",
  card2: "rgba(255,255,255,0.09)",
  inset: "rgba(255,255,255,0.045)",
  line: "rgba(255,255,255,0.14)",
  lens: "rgba(255,255,255,0.15)",
  blue: "#5aa9f5",
  green: "#4ade80",
  yellow: "#facc15",
  red: "#fb7185",
  dark: "#1b1403",
} as const;
function vitreaColors<T extends object>(base: T, wide: boolean): T {
  if (!wide) return base;
  return {
    ...base,
    primary: VITREA.blue,
    background: VITREA.inset,
    surface: VITREA.card,
    surface2: VITREA.card2,
    modalSurface: "rgba(23,26,31,0.96)",
    foreground: VITREA.ink,
    muted: VITREA.muted,
    border: VITREA.line,
    success: VITREA.green,
    warning: VITREA.yellow,
    error: VITREA.red,
    info: VITREA.blue,
    primarySoft: "rgba(124,196,255,0.16)",
    selectedBg: VITREA.lens,
    selectedBorder: "rgba(255,255,255,0.22)",
    successSoft: "rgba(74,222,128,0.16)",
    errorSoft: "rgba(251,113,133,0.16)",
    warningSoft: "rgba(250,204,21,0.16)",
    infoSoft: "rgba(124,196,255,0.16)",
    glassRegular: VITREA.card2,
    glassClear: VITREA.card,
    glassProminent: VITREA.yellow,
  } as T;
}

const DEMO50_THUMB: Record<string, { bg: string; color: string; label: string }> = {
  may_iphone: { bg: "rgba(96,165,250,0.17)", color: "#93c5fd", label: "MÁY" },
  may_android: { bg: "rgba(96,165,250,0.17)", color: "#93c5fd", label: "MÁY" },
  phu_kien: { bg: "rgba(245,197,24,0.18)", color: "#ffdf6b", label: "PK" },
  sim: { bg: "rgba(251,146,60,0.17)", color: "#fdba74", label: "SIM" },
  dich_vu: { bg: "rgba(167,139,250,0.18)", color: "#c4b5fd", label: "DV" },
  linh_kien: { bg: "rgba(52,211,153,0.16)", color: "#6ee7b7", label: "LK" },
  pin: { bg: "rgba(52,211,153,0.16)", color: "#6ee7b7", label: "PIN" },
};

type InventoryGroupKey = "may" | "phu_kien" | "dich_vu" | "linh_kien";
const INVENTORY_GROUPS: Array<{ key: InventoryGroupKey; label: string }> = [
  { key: "may", label: "Điện thoại" },
  { key: "phu_kien", label: "Phụ kiện" },
  { key: "dich_vu", label: "Dịch vụ" },
  { key: "linh_kien", label: "Linh kiện" },
];

function inventoryGroupKey(p: Product): InventoryGroupKey {
  if (p.kind === "may_iphone" || p.kind === "may_android") return "may";
  if (p.kind === "phu_kien") return "phu_kien";
  if (p.kind === "sim" || p.kind === "dich_vu") return "dich_vu";
  return "linh_kien";
}

export default function InventoryScreen() {
  // Stagger demo chạy khi màn active (tab mount ẩn từ đầu).
  const [staggerActive, setStaggerActive] = useState(false);
  useFocusEffect(useCallback(() => {
    // Windows rong: stagger tat (enabled=false) — khong setState rerender
    // ca man moi lan doi tab (sua lag 16/12). Dien thoai giu nguyen.
    if (Platform.OS === "web" && Dimensions.get("window").width >= 700) return;
    setStaggerActive(true);
    return () => setStaggerActive(false);
  }, []));
  const baseColors = useColors();
  const bottomInset = useBottomInset();
  const params = useLocalSearchParams<{ action?: string }>();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isWindows = Platform.OS === "web" && width >= 700;
  // Demo Android 5.0 chỉ áp phone/narrow (<700); Windows rộng giữ nguyên.
  const isPhoneFrame = useIsPhoneFrame();
  const phoneUi = isPhoneFrame && width < 700;
  const colors = vitreaColors(baseColors, isWide);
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

  // KPI demo 5.0 (chỉ hiển thị phone): tổng mặt hàng + sắp hết theo
  // định nghĩa lowStockCount sẵn có; nhóm giữ nguyên thứ tự products.
  const phoneKpi = useMemo(() => {
    const all = (dataset?.products ?? []).filter((p) => p.kind !== "cuong_luc");
    return {
      total: all.length,
      low: lowStockCount(all),
      groupCount: INVENTORY_GROUPS.filter((g) => all.some((p) => inventoryGroupKey(p) === g.key)).length,
    };
  }, [dataset?.products]);

  const phoneGroups = useMemo(
    () =>
      INVENTORY_GROUPS.map((g) => ({
        ...g,
        items: products.filter((p) => inventoryGroupKey(p) === g.key),
      })).filter((g) => g.items.length > 0),
    [products],
  );

  // Sheet nhập demo 5.0: tồn sau nhập + tiền nhập dự kiến chỉ là số
  // hiển thị suy từ state sẵn có, không đổi handler lưu/nhập kho.
  const restockCurrentQty =
    editorMode === "restock" && editId
      ? (dataset?.products.find((x) => x.id === editId)?.qty ?? 0)
      : 0;
  const restockQtyNum = (() => {
    const n = Number(qtyText);
    return Number.isInteger(n) && n > 0 ? n : 0;
  })();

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
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView
        style={isWide ? styles.scrollWide : undefined}
        contentContainerStyle={[
          styles.container,
          phoneUi && styles.container50,
          isWide && styles.containerWide,
          // Fix 15/12: padding đáy theo insets.bottom thật, vượt đỉnh nav nổi.
          !isWide && { paddingBottom: contentBottomPadding(bottomInset) },
        ]}
      >
        <WindowsHero tab="kho" />
        <StaggerRise active={staggerActive} index={0} enabled={phoneUi} testID="stagger-inventory-0" style={[styles.headerRow, phoneUi && styles.headerRow50]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {phoneUi ? (
              <>
                <Text style={styles.eyebrow50}>Kho hàng</Text>
                <Text style={styles.h1_50}>Tồn kho rõ ràng</Text>
                <Text style={styles.pageSub50}>Phụ kiện · Dịch vụ · Linh kiện</Text>
              </>
            ) : (
              <>
                <Text style={[isWindows ? styles.pageTitleWindows : styles.pageTitle, isWide && styles.pageTitleWide, { color: colors.foreground }]}>Kho hàng</Text>
                <Text style={[styles.pageSub, isWide && styles.pageSubWide, { color: colors.muted }]}>
                  {isWindows ? "Quản lý tồn kho, SKU tự điền và nhập hàng" : "Bấm vào ô SKU tự điền mã theo danh mục"}
                </Text>
              </>
            )}
          </View>
          <Pressable
            onPress={openNew}
            accessibilityLabel="Nhập hàng"
            style={[
              styles.primaryBtn,
              phoneUi && styles.primaryBtn50,
              isWide && styles.primaryBtnWide,
              { backgroundColor: phoneUi ? DEMO50.gold : isWide ? VITREA.yellow : colors.primary },
            ]}
          >
            <IconSymbol
              name="plus"
              size={phoneUi ? 20 : 16}
              color={phoneUi ? DEMO50.goldText : isWide ? VITREA.dark : "#FFFFFF"}
            />
            {!phoneUi ? (
              <Text numberOfLines={1} style={[styles.primaryBtnText, isWide && { color: VITREA.dark, flexShrink: 0 }]}>
                {isWindows ? "+ Nhập hàng (Tự điền SKU)" : "+ Nhập hàng"}
              </Text>
            ) : null}
          </Pressable>
        </StaggerRise>

        {isWindows ? (
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, isWide && styles.kpiCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Tổng vốn tồn kho</Text>
              <Text testID="inventory-stock-cost" style={[styles.kpiVal, isWide && styles.kpiValWide, { color: colors.foreground }]}>{formatVnd(totals.stockCost)}</Text>
            </View>
            <View style={[styles.kpiCard, isWide && styles.kpiCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Giá trị bán dự kiến</Text>
              <Text testID="inventory-stock-retail" style={[styles.kpiVal, isWide && styles.kpiValWide, { color: colors.primary }]}>{formatVnd(totals.stockRetail)}</Text>
            </View>
            <View style={[styles.kpiCard, isWide && styles.kpiCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>Mặt hàng hiển thị</Text>
              <Text testID="inventory-visible-count" style={[styles.kpiVal, isWide && styles.kpiValWide, { color: colors.foreground }]}>{products.length}</Text>
            </View>
          </View>
        ) : phoneUi ? (
          <View style={styles.kpiRow50}>
            <StaggerRise active={staggerActive} index={1} testID="stagger-inventory-1" style={styles.kpiCard50}>
              <Text style={styles.kpiLabel50}>Tổng mặt hàng</Text>
              <CountUp value={phoneKpi.total} format={(n) => `${n} món`} style={styles.kpiVal50} />
              <Text style={styles.kpiSub50}>{phoneKpi.groupCount} nhóm hàng</Text>
            </StaggerRise>
            <StaggerRise active={staggerActive} index={2} testID="stagger-inventory-2" style={styles.kpiCard50}>
              <Text style={styles.kpiLabel50}>Sắp hết</Text>
              <CountUp value={phoneKpi.low} format={(n) => `${n} món`} style={styles.kpiVal50} />
              <Text style={styles.kpiSub50}>Cần nhập thêm</Text>
            </StaggerRise>
          </View>
        ) : (
          <View style={[styles.summaryBar, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.sumLbl, { color: colors.muted }]}>VỐN TỒN KHO</Text>
              <Text style={[styles.sumVal, { color: colors.foreground }]}>{formatVnd(totals.stockCost)}</Text>
            </View>
            <View style={{ flex: 1, alignItems: "center" }}>
              <Text style={[styles.sumLbl, { color: colors.muted }]}>LỢI NHUẬN DỰ KIẾN</Text>
              <Text style={[styles.sumVal, { color: colors.success }]}>+{formatVnd(Math.max(0, totals.stockRetail - totals.stockCost))}</Text>
            </View>
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text style={[styles.sumLbl, { color: colors.muted }]}>MẶT HÀNG HIỂN THỊ</Text>
              <Text style={[styles.sumVal, { color: colors.primary }]}>{products.length}</Text>
            </View>
          </View>
        )}

        <StaggerRise active={staggerActive}
          index={3}
          enabled={phoneUi}
          testID="stagger-inventory-3"
          style={[
            styles.searchBox,
            phoneUi && styles.searchBox50,
            isWide && styles.searchBoxWide,
            {
              backgroundColor: phoneUi ? "rgba(255,255,255,0.09)" : colors.surface,
              borderColor: phoneUi ? DEMO50.line : colors.border,
            },
          ]}
        >
          <IconSymbol name="magnifyingglass" size={18} color={phoneUi ? DEMO50.muted : colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={phoneUi ? "Tìm tên hàng hoặc SKU…" : "Tìm tên, SKU, IMEI, đời máy..."}
            placeholderTextColor={phoneUi ? "#8f9bb0" : colors.muted}
            style={[
              styles.searchInput,
              phoneUi && styles.searchInput50,
              { color: phoneUi ? "#f8fafc" : colors.foreground, backgroundColor: isWide ? "transparent" : undefined },
            ]}
          />
        </StaggerRise>

        <StaggerRise active={staggerActive} index={4} enabled={phoneUi} testID="stagger-inventory-4">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable
            onPress={() => setKindFilter("all")}
            style={[
              styles.chip,
              phoneUi && styles.chip50,
              isWide && styles.chipWide,
              {
                backgroundColor: phoneUi
                  ? kindFilter === "all"
                    ? DEMO50.gold
                    : DEMO50.glassSoft
                  : kindFilter === "all"
                    ? colors.selectedBg
                    : colors.surface,
                borderColor: phoneUi
                  ? kindFilter === "all"
                    ? DEMO50.gold
                    : DEMO50.line
                  : kindFilter === "all"
                    ? colors.selectedBorder
                    : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                phoneUi && styles.chipText50,
                isWide && styles.chipTextWide,
                {
                  color: phoneUi
                    ? kindFilter === "all"
                      ? DEMO50.goldText
                      : DEMO50.muted
                    : kindFilter === "all"
                      ? isWide ? "#FFFFFF" : colors.primary
                      : colors.foreground,
                },
              ]}
            >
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
                  phoneUi && styles.chip50,
                  isWide && styles.chipWide,
                  {
                    backgroundColor: phoneUi
                      ? active
                        ? DEMO50.gold
                        : DEMO50.glassSoft
                      : active
                        ? colors.selectedBg
                        : colors.surface,
                    borderColor: phoneUi
                      ? active
                        ? DEMO50.gold
                        : DEMO50.line
                      : active
                        ? colors.selectedBorder
                        : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    phoneUi && styles.chipText50,
                    isWide && styles.chipTextWide,
                    {
                      color: phoneUi
                        ? active
                          ? DEMO50.goldText
                          : DEMO50.muted
                        : active
                          ? isWide ? "#FFFFFF" : colors.primary
                          : colors.foreground,
                    },
                  ]}
                >
                  {PRODUCT_KIND_LABELS[k]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        </StaggerRise>

        {phoneUi ? (
          <View style={styles.list50}>
            {phoneGroups.length === 0 ? (
              <Text style={styles.empty50}>Không có mặt hàng nào khớp tìm kiếm / danh mục.</Text>
            ) : (
              phoneGroups.map((group, gi) => (
                <StaggerRise active={staggerActive} key={group.key} index={5 + Math.min(gi, 8)} testID={`stagger-inventory-group-${gi}`} style={styles.group50}>
                  <View style={styles.groupTitle50}>
                    <Text style={styles.groupTitleText50}>{group.label}</Text>
                    <Text style={styles.groupCount50}>
                      {group.key === "dich_vu" ? "Không quản tồn" : `${group.items.length} món`}
                    </Text>
                  </View>
                  {group.items.map((p) => {
                    const uCost = productUnitCost(p);
                    const margin = p.price - uCost;
                    const thumb = DEMO50_THUMB[p.kind] ?? DEMO50_THUMB.dich_vu;
                    const stockColor =
                      p.status === "da_ban"
                        ? DEMO50.muted
                        : p.qty > 5
                          ? "#6ee7b7"
                          : "#fda4af";
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => openEdit(p)}
                        style={[styles.card, styles.card50]}
                      >
                        <View style={[styles.thumb50, { backgroundColor: thumb.bg }]}>
                          <Text style={[styles.thumbText50, { color: thumb.color }]}>
                            {thumb.label}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                          <Text style={styles.prodName50} numberOfLines={1}>
                            {p.name}
                          </Text>
                          <Text style={styles.sku50} numberOfLines={1}>
                            {p.sku}
                            {p.model || p.imei ? (
                              <Text style={styles.prodMeta50}>
                                {p.model ? ` · ${p.model}` : ""}
                                {p.imei ? ` · IMEI ${p.imei}` : ""}
                              </Text>
                            ) : null}
                          </Text>
                          <Text style={styles.prodMeta50} numberOfLines={1}>
                            Vốn: {formatVnd(uCost)} · Lời dự kiến:{" "}
                            <Text
                              style={{
                                color: margin >= 0 ? "#6ee7b7" : "#fda4af",
                                fontWeight: "700",
                              }}
                            >
                              {formatVnd(margin)}
                            </Text>
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                          <Text style={styles.priceText50}>{formatVnd(p.price)}</Text>
                          <Text style={[styles.stockText50, { color: stockColor }]}>
                            {p.status === "da_ban"
                              ? "Đã bán"
                              : group.key === "dich_vu"
                                ? "Không quản tồn"
                                : `Tồn ${p.qty}`}
                          </Text>
                          <Pressable
                            testID={`restock-${p.id}`}
                            onPress={() => openRestock(p)}
                            style={[styles.restockBtn, styles.restockBtn50]}
                          >
                            <Text style={styles.restockBtnText50}>+ Nhập thêm</Text>
                          </Pressable>
                        </View>
                      </Pressable>
                    );
                  })}
                </StaggerRise>
              ))
            )}
          </View>
        ) : isWide ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: "100%" }} contentContainerStyle={{ flexGrow: 1, width: "100%" }}>
            <View style={[styles.tableCard, styles.tableCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.tableHead, styles.tableHeadWide, { backgroundColor: colors.surface2 }]}>
                <Text style={[styles.th, styles.thWide, styles.colProduct, { color: colors.muted }]}>SẢN PHẨM / MÃ</Text>
                <Text style={[styles.th, styles.thWide, styles.colKind, { color: colors.muted }]}>DANH MỤC</Text>
                <Text style={[styles.th, styles.thWide, styles.colMoney, { color: colors.muted }]}>GIÁ GỐC</Text>
                <Text style={[styles.th, styles.thWide, styles.colMoney, { color: colors.muted }]}>GIÁ BÁN</Text>
                <Text style={[styles.th, styles.thWide, styles.colMoney, { color: colors.muted }]}>LÃI DỰ KIẾN</Text>
                <Text style={[styles.th, styles.thWide, styles.colStock, { color: colors.muted }]}>TỒN KHO</Text>
                <Text style={[styles.th, styles.thWide, styles.colAction, { color: colors.muted }]}>THAO TÁC</Text>
              </View>
              {products.length === 0 ? (
                <Text style={[styles.empty, { color: colors.muted }]}>Không có mặt hàng nào khớp tìm kiếm / danh mục.</Text>
              ) : (
                products.map((p) => {
                  const uCost = productUnitCost(p);
                  const margin = p.price - uCost;
                  return (
                    <Pressable key={p.id} onPress={() => openEdit(p)} style={[styles.tableRow, styles.tableRowWide, { borderTopColor: colors.border }]}>
                      <View style={styles.colProduct}>
                        <Text style={[styles.cellStrong, styles.cellWide, { color: colors.foreground }]}>{p.name}</Text>
                        <Text numberOfLines={2} style={[styles.cellSub, { color: colors.muted }]}>{p.sku}{p.model ? ` · ${p.model}` : ""}{p.imei ? ` · IMEI ${p.imei}` : ""}</Text>
                      </View>
                      <Text style={[styles.cell, styles.colKind, { color: colors.foreground }]}>{PRODUCT_KIND_LABELS[p.kind]}</Text>
                      <Text style={[styles.cellMoney, styles.cellWide, styles.colMoney, { color: colors.foreground }]}>{formatVnd(uCost)}</Text>
                      <Text style={[styles.cellMoney, styles.cellWide, styles.colMoney, { color: colors.primary }]}>{formatVnd(p.price)}</Text>
                      <Text style={[styles.cellMoney, styles.cellWide, styles.colMoney, { color: margin >= 0 ? colors.success : colors.error }]}>{formatVnd(margin)}</Text>
                      <Text style={[styles.cellMoney, styles.cellWide, styles.colStock, { color: p.status === "da_ban" ? colors.muted : p.qty > 0 ? colors.success : colors.error }]}>
                        {p.status === "da_ban" ? "Đã bán" : p.qty}
                      </Text>
                      <View style={styles.colAction}>
                        <Pressable testID={`restock-${p.id}`} onPress={() => openRestock(p)} style={[styles.restockBtn, styles.restockBtnWide, { borderColor: colors.selectedBorder, backgroundColor: colors.selectedBg }]}>
                          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700" }}>+ Nhập thêm</Text>
                        </Pressable>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>
          </ScrollView>
        ) : (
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
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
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
        )}
      </ScrollView>

      <Modal visible={editorOpen} transparent animationType="fade" onRequestClose={() => setEditorOpen(false)}>
        <View style={[styles.modalBackdrop, phoneUi && styles.modalBackdrop50]}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View
              style={[
                styles.modalCard,
                phoneUi && styles.modalCard50,
                {
                  backgroundColor: phoneUi ? "rgba(24,31,46,0.96)" : colors.modalSurface,
                  borderColor: phoneUi ? DEMO50.line : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.modalTitle,
                  phoneUi && styles.modalTitle50,
                  { color: phoneUi ? "#f8fafc" : colors.foreground },
                ]}
              >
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
                <Text style={[styles.fieldLabel, phoneUi && styles.fieldLabel50, { color: phoneUi ? DEMO50.muted : colors.foreground }]}>Tên sản phẩm / dòng máy *</Text>
                <TextInput
                  value={name}
                  onChangeText={changeName}
                  placeholder="Tên sản phẩm *"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.textInput,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#f8fafc" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? DEMO50.glassSoft : colors.background,
                    },
                  ]}
                />
              </View>
              <View style={{ gap: 4 }}>
                <Text style={[styles.fieldLabel, phoneUi && styles.fieldLabel50, { color: phoneUi ? DEMO50.muted : colors.foreground }]}>Danh mục</Text>
                <View style={styles.catGrid}>
                  {INVENTORY_KINDS.map((k) => (
                    <Pressable
                      key={k}
                      onPress={() => changeKind(k)}
                      style={[
                        styles.catChip,
                        phoneUi && styles.catChip50,
                        {
                          backgroundColor: phoneUi
                            ? kind === k
                              ? DEMO50.gold
                              : DEMO50.glassSoft
                            : kind === k
                              ? colors.selectedBg
                              : colors.background,
                          borderColor: phoneUi
                            ? kind === k
                              ? DEMO50.gold
                              : DEMO50.line
                            : kind === k
                              ? colors.selectedBorder
                              : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: phoneUi
                            ? kind === k
                              ? DEMO50.goldText
                              : DEMO50.muted
                            : kind === k
                              ? colors.primary
                              : colors.foreground,
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        {PRODUCT_KIND_LABELS[k]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={[styles.fieldLabel, phoneUi && styles.fieldLabel50, { color: phoneUi ? DEMO50.muted : colors.foreground }]}>Mã SKU (tự điền)</Text>
                    {editorMode === "new" ? (
                      <Pressable
                        testID="regen-sku"
                        onPress={regenSku}
                        style={[
                          styles.regenBtn,
                          phoneUi && styles.regenBtn50,
                          {
                            backgroundColor: phoneUi ? "rgba(245,197,24,0.14)" : colors.selectedBg,
                            borderColor: phoneUi ? "rgba(245,197,24,0.45)" : colors.selectedBorder,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: phoneUi ? DEMO50.gold2 : colors.primary,
                            fontSize: 11,
                            fontWeight: "700",
                          }}
                        >
                          Tự điền lại SKU
                        </Text>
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
                    style={[
                    styles.textInput,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#f8fafc" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? DEMO50.glassSoft : colors.background,
                    },
                  ]}
                  />
                </View>
                <View style={{ width: 110, gap: 4 }}>
                  <Text style={[styles.fieldLabel, phoneUi && styles.fieldLabel50, { color: phoneUi ? DEMO50.muted : colors.foreground }]}>
                    {editorMode === "restock" ? "Số lượng nhập" : "SL tồn"}
                  </Text>
                  <TextInput
                    testID="qty-input"
                    value={qtyText}
                    onChangeText={setQtyText}
                    keyboardType="numeric"
                    placeholder={editorMode === "restock" ? "SL nhập thêm" : "SL tồn"}
                    placeholderTextColor={colors.muted}
                    style={[
                    styles.textInput,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#f8fafc" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? DEMO50.glassSoft : colors.background,
                    },
                  ]}
                  />
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.fieldLabel, phoneUi && styles.fieldLabel50, { color: phoneUi ? DEMO50.muted : colors.foreground }]}>Đời máy</Text>
                  <TextInput
                    value={model}
                    onChangeText={changeModel}
                    placeholder="Đời máy"
                    placeholderTextColor={colors.muted}
                    style={[
                    styles.textInput,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#f8fafc" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? DEMO50.glassSoft : colors.background,
                    },
                  ]}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.fieldLabel, phoneUi && styles.fieldLabel50, { color: phoneUi ? DEMO50.muted : colors.foreground }]}>IMEI (nếu là máy)</Text>
                  <TextInput
                    value={imei}
                    onChangeText={setImei}
                    placeholder="IMEI (nếu là máy)"
                    placeholderTextColor={colors.muted}
                    style={[
                    styles.textInput,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#f8fafc" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? DEMO50.glassSoft : colors.background,
                    },
                  ]}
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
                <Text style={[styles.fieldLabel, phoneUi && styles.fieldLabel50, { color: phoneUi ? DEMO50.muted : colors.foreground }]}>Ghi chú</Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Ghi chú món hàng (tùy chọn)"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.textInput,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#f8fafc" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? DEMO50.glassSoft : colors.background,
                    },
                  ]}
                />
              </View>
              {phoneUi && editorMode === "restock" ? (
                <View style={styles.restockSummary50}>
                  <View style={styles.restockSummaryRow50}>
                    <Text style={styles.restockSummaryLabel50}>Tồn sau nhập</Text>
                    <Text style={styles.restockSummaryVal50}>
                      {restockCurrentQty} → {restockCurrentQty + restockQtyNum}
                    </Text>
                  </View>
                  <View style={styles.restockSummaryRow50}>
                    <Text style={styles.restockSummaryLabel50}>Tiền nhập dự kiến</Text>
                    <Text style={styles.restockSummaryVal50}>
                      {formatVnd(cost * restockQtyNum)}
                    </Text>
                  </View>
                </View>
              ) : null}
              <View style={styles.modalActions}>
                {editorMode === "edit" ? (
                  <Pressable
                    onPress={() => {
                      const target = products.find((p) => p.id === editId) ?? null;
                      setEditorOpen(false);
                      setDeleteTarget(target);
                    }}
                    style={[
                      styles.mBtn,
                      phoneUi && styles.mBtn50,
                      { borderColor: phoneUi ? "rgba(251,113,133,0.45)" : colors.error, marginRight: "auto" },
                    ]}
                  >
                    <Text style={{ color: phoneUi ? "#fda4af" : colors.error, fontWeight: "700" }}>
                      Xóa món
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setEditorOpen(false)}
                  style={[
                    styles.mBtn,
                    phoneUi && styles.mBtn50,
                    { borderColor: phoneUi ? DEMO50.line : colors.border },
                  ]}
                >
                  <Text style={{ color: phoneUi ? "#f8fafc" : colors.foreground, fontWeight: "600" }}>
                    Hủy
                  </Text>
                </Pressable>
                <Pressable
                  disabled={syncing}
                  onPress={handleSave}
                  style={[
                    styles.mBtn,
                    phoneUi && styles.mBtnSave50,
                    {
                      backgroundColor: phoneUi ? DEMO50.gold : colors.primary,
                      borderColor: phoneUi ? DEMO50.gold : colors.primary,
                    },
                  ]}
                >
                  <Text style={{ color: phoneUi ? DEMO50.goldText : "#FFFFFF", fontWeight: "800" }}>
                    {editorMode === "restock" ? "Lưu nhập kho" : "Lưu sản phẩm"}
                  </Text>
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
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 10 },
  containerWide: { width: "100%", paddingHorizontal: 4, paddingTop: 2, paddingBottom: 48, gap: 16 },
  // Windows Vitrea W2: chỉ gắn khi isWide (phone không chạm).
  scrollWide: { backgroundColor: "rgba(12,14,17,0.90)" },
  pageTitleWide: { fontSize: 34, lineHeight: 38, letterSpacing: -0.5, fontWeight: "800" },
  chipWide: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999 },
  chipTextWide: { fontSize: 13, fontWeight: "700" },
  searchBoxWide: { height: 48, borderRadius: 999, paddingHorizontal: 16 },
  cardWide: { borderRadius: 22, padding: 20 },
  badgeWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  primaryBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexShrink: 0 },
  pageSubWide: { fontSize: 13, marginTop: 6 },
  kpiCardWide: { borderRadius: 22, paddingHorizontal: 20, paddingVertical: 18 },
  kpiValWide: { fontSize: 26, marginTop: 6 },
  tableCardWide: { borderRadius: 22, minWidth: 0, width: "100%" },
  tableHeadWide: { paddingHorizontal: 20, paddingVertical: 14 },
  tableRowWide: { paddingHorizontal: 20, paddingVertical: 15 },
  thWide: { letterSpacing: 0.6 },
  cellWide: { fontSize: 14 },
  restockBtnWide: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 10 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  summaryBar: { flexDirection: "row", borderRadius: 14, padding: 15 },
  sumLbl: { fontSize: 8.5, fontWeight: "700" },
  sumVal: { fontSize: 13.5, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 42, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "600" },
  list: { gap: 10 },
  pageTitleWindows: { fontSize: 17, fontWeight: "800" },
  pageSub: { fontSize: 12, marginTop: 2 },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  kpiCard: { flex: 1, minWidth: 200, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15 },
  kpiLabel: { fontSize: 12, fontWeight: "600" },
  kpiVal: { fontSize: 16, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  tableCard: { flex: 1, minWidth: 900, borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  tableHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10 },
  tableRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
  th: { fontSize: 10.5, fontWeight: "800", textTransform: "uppercase" },
  cell: { fontSize: 13 },
  cellStrong: { fontSize: 13, fontWeight: "700" },
  cellSub: { fontSize: 11, marginTop: 2 },
  cellMoney: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  empty: { fontSize: 13, padding: 16 },
  colProduct: { flex: 1, minWidth: 230, paddingRight: 12 },
  colKind: { width: 120 },
  colMoney: { width: 115 },
  colStock: { width: 80 },
  colAction: { width: 110, alignItems: "flex-start" },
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
  // ===== Demo Android 5.0 Kho hàng (15/12) — chỉ phone/narrow <700 =====
  // Thẻ kính rgba(255,255,255,.07-.10), viền .16, muted #aeb8c8,
  // vàng #f5c518 chữ đen. Row thẻ không flexGrow/width% (luật inner
  // measured width của GlassPressable giữ nguyên).
  container50: { paddingHorizontal: 16, paddingTop: 4, gap: 12 },
  headerRow50: { alignItems: "flex-start", gap: 12 },
  eyebrow50: {
    color: "#ffdf6b",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.8,
    textTransform: "uppercase",
  },
  h1_50: {
    color: "#f8fafc",
    fontSize: 27,
    lineHeight: 30,
    fontWeight: "800",
    letterSpacing: -0.8,
    marginTop: 5,
  },
  pageSub50: { color: "#aeb8c8", fontSize: 13, lineHeight: 17, marginTop: 4 },
  primaryBtn50: {
    width: 38,
    height: 38,
    borderRadius: 14,
    paddingHorizontal: 0,
    paddingVertical: 0,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
  },
  kpiRow50: { flexDirection: "row", gap: 11 },
  kpiCard50: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    borderRadius: 21,
    padding: 13,
  },
  kpiLabel50: {
    color: "#aeb8c8",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  kpiVal50: {
    color: "#f8fafc",
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginTop: 3,
    fontVariant: ["tabular-nums"],
  },
  kpiSub50: { color: "#aeb8c8", fontSize: 11, marginTop: 2 },
  searchBox50: {
    height: 50,
    borderRadius: 17,
    paddingHorizontal: 14,
    gap: 9,
  },
  searchInput50: { fontSize: 14, fontWeight: "600" },
  chip50: { paddingHorizontal: 13, paddingVertical: 8 },
  chipText50: { fontWeight: "700" },
  list50: { gap: 18 },
  group50: { gap: 10 },
  groupTitle50: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 2,
    marginTop: 2,
  },
  groupTitleText50: { color: "#f8fafc", fontSize: 17, fontWeight: "800", letterSpacing: -0.2 },
  groupCount50: { color: "#aeb8c8", fontSize: 12 },
  empty50: { color: "#aeb8c8", fontSize: 13, paddingVertical: 14 },
  card50: {
    backgroundColor: "rgba(255,255,255,0.10)",
    borderColor: "rgba(255,255,255,0.16)",
    borderRadius: 21,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  thumb50: {
    width: 52,
    height: 52,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  thumbText50: { fontSize: 12, fontWeight: "900", letterSpacing: 0.5 },
  prodName50: { color: "#f8fafc", fontSize: 14, lineHeight: 17, fontWeight: "800" },
  sku50: { color: "#93c5fd", fontSize: 11, lineHeight: 14, fontFamily: "monospace" },
  prodMeta50: { color: "#aeb8c8", fontSize: 12, lineHeight: 15 },
  priceText50: {
    color: "#f8fafc",
    fontSize: 14,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  stockText50: { fontSize: 11, fontWeight: "800" },
  restockBtn50: {
    backgroundColor: "#f5c518",
    borderColor: "#f5c518",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  restockBtnText50: { color: "#1b1403", fontSize: 11, fontWeight: "800" },
  modalBackdrop50: { backgroundColor: "rgba(2,6,14,0.58)", padding: 14 },
  modalCard50: { borderRadius: 30, padding: 20, gap: 12 },
  modalTitle50: { fontSize: 18 },
  fieldLabel50: { fontSize: 11, letterSpacing: 0.8, textTransform: "uppercase" },
  textInput50: { borderRadius: 14, height: 48, paddingHorizontal: 14 },
  catChip50: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
  regenBtn50: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  restockSummary50: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.16)",
    paddingTop: 10,
    gap: 6,
  },
  restockSummaryRow50: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  restockSummaryLabel50: { color: "#aeb8c8", fontSize: 12 },
  restockSummaryVal50: {
    color: "#f8fafc",
    fontSize: 13,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  mBtn50: { borderRadius: 14, paddingVertical: 11 },
  mBtnSave50: { borderRadius: 14, paddingVertical: 11, paddingHorizontal: 18 },
});
