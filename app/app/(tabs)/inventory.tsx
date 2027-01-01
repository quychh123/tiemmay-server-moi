import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { GlassPressable as Pressable, StaggerRise } from "@/components/liquid-glass";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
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
import { ProductImageAdmin } from "@/components/product-image-admin";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SquircleIcon } from "@/components/squircle-icon";
import { ProductIsoIcon } from "@/components/product-iso-icon";
import { V45, V45Head, V45Icon, V45Kpis, V45_PRIMARY_GRADIENT, v45Card } from "@/components/v45-ui";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { SchemeColors } from "@/constants/theme";
import { useStoreData } from "@/lib/store-provider";
import { subscribeRobotPendingAction, takeRobotPendingAction } from "@/features/ai-bot/robot-draft-store";
import { ImportPreviewTable } from "@/components/import-preview-table";
import { IMPORT_DRAFT_LABEL, validateImportRow } from "@/lib/import-validator";
import { recordImportHistory } from "@/lib/import-history";
import { sortLinhKienInPlace } from "@/lib/linh-kien-sort";
import {
  formatVnd,
  generateUniqueShortSku,
  isInventoryVisible,
  isStockCounted,
  isStockTracked,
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
  gold: "#0A7AFF",
  gold2: OBSIDIAN.secondary,
  goldText: "#FFFFFF",
  muted: "#5F646E",
  line: "rgba(110,155,200,0.45)",
  glass: "#FFFFFF",
} as const;

// Windows V45: áo tối demo chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:


type InventoryGroupKey = "may" | "phu_kien" | "dich_vu" | "linh_kien";
// Vong 3 (A5): dung demo/luat kho Phu kien -> Dich vu -> Linh kien,
// Dien thoai cuoi (truoc day may dung dau lech sub/demo).
const INVENTORY_GROUPS: Array<{ key: InventoryGroupKey; label: string }> = [
  { key: "phu_kien", label: "Phụ kiện" },
  { key: "dich_vu", label: "Dịch vụ" },
  { key: "linh_kien", label: "Linh kiện" },
  { key: "may", label: "Điện thoại" },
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
    // Vong 4 A6 (checker vong 3): Windows web >=700 stagger phai chay
    // that — ban cu early-return nen staggerActive khong bao gio bat,
    // the lech co dinh translateY(10px). Focus bat, blur tat de replay
    // moi lan vao panel nhu demo (StaggerRise motion Windows replay
    // khi active false->true; reduced-motion tu ve dich ngay).
    // Phone giu nguyen: bat 1 lan, khong tat khi blur (fix lag 18/12).
    const isWindowsWeb = Platform.OS === "web" && Dimensions.get("window").width >= 700;
    setStaggerActive(true);
    if (!isWindowsWeb) return;
    return () => setStaggerActive(false);
  }, []));
  const baseColors = useColors();
  const bottomInset = useBottomInset();
  const params = useLocalSearchParams<{ action?: string }>();
  const router = useRouter();
  // 23/12 Manus: loc nhanh Kho phone (KPI Sap het / Het hang / Gia 0).
  const [invQuick, setInvQuick] = useState<"all" | "low" | "out" | "zero">("all");
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isWindows = Platform.OS === "web" && width >= 700;
  // Demo Android 5.0 chỉ áp phone/narrow (<700); Windows rộng giữ nguyên.
  const isPhoneFrame = useIsPhoneFrame();
  const phoneUi = isPhoneFrame && width < 700;
  const colors = baseColors;
  const { dataset, syncing, upsertProduct, deleteProduct, notify } = useStoreData();
  const { isAdmin } = useIsAdmin();

  const [query, setQuery] = useState("");
  const [winView, setWinView] = useState<"list" | "grid">("list");
  const [kindFilter, setKindFilter] = useState<"all" | ProductKind | "nhom_phu_kien" | "nhom_dich_vu" | "nhom_linh_kien" | "nhom_may" | "nhom_phu_kien_dich_vu">("all");

  // Modal thêm/sửa
  const [editorOpen, setEditorOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  // 20/12: rev lúc mở form — server 409 nếu món đã bị sửa/bán ở tab khác.
  const [editRev, setEditRev] = useState<number | undefined>(undefined);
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
      // 18/12: máy đã bán/tồn 0 ẩn khỏi Kho kể cả khách còn nợ
      // (helper chung isInventoryVisible, gồm cả ẩn cường lực luật cũ).
      .filter(isInventoryVisible)
      .filter((p) => kindFilter === "all" ? true : kindFilter === "nhom_phu_kien_dich_vu" ? ["phu_kien", "dich_vu"].includes(inventoryGroupKey(p)) : kindFilter.startsWith("nhom_") ? inventoryGroupKey(p) === kindFilter.slice(5) : p.kind === kindFilter)
      .filter((p) => matchesSearch(`${p.name} ${p.sku} ${p.imei} ${p.model} ${p.brand}`, query))
      .filter((p) =>
        invQuick === "low"
          ? (p.kind === "phu_kien" || p.kind === "linh_kien" || p.kind === "pin") && p.qty > 0 && p.qty <= 5
          : invQuick === "out"
            ? (p.kind === "phu_kien" || p.kind === "linh_kien" || p.kind === "pin") && p.qty <= 0
            : invQuick === "zero"
              ? p.price <= 0
              : true,
      );
    // Việc 2 (08/12, sửa 09/12): phụ kiện xếp theo nhóm tên, dùng cùng helper với
    // Bán nhanh; chỉ áp khi đang xem tất cả hoặc riêng phụ kiện — các
    // loại khác giữ thứ tự cũ. Sort giữ đúng vị trí món khác loại
    // (xem sortAccessoriesInPlace): comparator cặp-đôi cũ trả 0 cho cặp
    // khác loại nên không phải thứ tự toàn phần, kết quả tùy engine.
    const sortAccessories = kindFilter === "all" || kindFilter === "phu_kien";
    // Vòng 38 (file anh gửi sắp xếp tab Linh kiện): một
    // implementation sortLinhKienInPlace dùng chung Android +
    // Windows, áp mọi lọc/tìm kiếm — thêm/sửa/nhập Excel xong
    // dataset đổi là useMemo sắp lại, tải lại app vẫn đúng thứ
    // tự vì hạng suy từ chính tên/model/SKU. Chỉ thứ tự hiển
    // thị, không đổi dữ liệu, không gộp SKU.
    const sorted = sortLinhKienInPlace(list.slice());
    if (!sortAccessories) return sorted;
    return sortAccessoriesInPlace(sorted);
  }, [dataset?.products, kindFilter, query, invQuick]);

  const totals = useMemo(() => {
    const counted = (dataset?.products ?? []).filter((p) => p.kind !== "cuong_luc").filter(isStockCounted);
    return {
      stockCost: counted.reduce((s, p) => s + productUnitCost(p) * p.qty, 0),
      stockRetail: counted.reduce((s, p) => s + p.price * p.qty, 0),
    };
  }, [dataset?.products]);


  // Vong 2 (Nhe 8): KPI Kho tinh tren TOAN KHO hien thi (khong theo loc
  // chip/tim/KPI Sap het) — bam loc chi doi danh sach, KPI khong doi sai.
  // Sap het chi phu kien/linh kien/pin; may + SIM/dich vu khong tinh.
  const phoneOverview = useMemo(() => {
    const base = (dataset?.products ?? []).filter(isInventoryVisible);
    return {
      items: base.length,
      stock: base
        .filter((p) => isStockTracked(p.kind) && p.status !== "da_ban")
        .reduce((s, p) => s + Math.max(0, p.qty), 0),
      low: lowStockCount(
        base.filter((p) => p.kind === "phu_kien" || p.kind === "linh_kien" || p.kind === "pin"),
      ),
      stockCost: base
        .filter(isStockCounted)
        .reduce((s, p) => s + productUnitCost(p) * p.qty, 0),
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

  function openNew(presetKind: ProductKind = "phu_kien") {
    setEditorMode("new");
    setFormError("");
    setEditId(undefined);
    setEditRev(undefined);
    setName("");
    setKind(presetKind);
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

  // Robot nội bộ 28/12: nháp nhập kho điền form Kho sẵn có (món đã có
  // thì Nhập thêm cộng dồn), ADMIN bấm Lưu mới tăng tồn.
  const robotImportHandledRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const consume = () => {
      if (!dataset) return;
      const action = takeRobotPendingAction("import");
      if (!action || action.draft.type !== "import" || robotImportHandledRef.current.has(action.id)) return;
      robotImportHandledRef.current.add(action.id);
      const d = action.draft;
      const existing = d.existingProductId ? dataset.products.find((x) => x.id === d.existingProductId) : undefined;
      if (existing) openRestock(existing); else openNew(d.kind);
      setName(d.name);
      setKind(existing?.kind ?? d.kind);
      skuAutoRef.current = false;
      setSku(d.sku);
      setModel(d.model);
      setImei(d.imei);
      setColor(d.color);
      if (d.cost != null) setCost(d.cost);
      if (d.price != null) setPrice(d.price);
      setQtyText(String(Math.max(1, d.qty)));
      setFormError(action.warnings.length ? `Robot điền nháp, anh kiểm: ${action.warnings.join(" ")}` : "");
      setEditorOpen(true);
      notify("success", "Bản nháp kho đã sẵn ở Kho tổng — anh kiểm rồi bấm Xác nhận nhập kho.");
    };
    consume();
    return subscribeRobotPendingAction(consume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset]);

  function openEdit(p: Product) {
    setEditorMode("edit");
    setFormError("");
    setEditId(p.id);
    setEditRev(p.rev);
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
    setEditRev(p.rev);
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
    // Validator nhập kho DÙNG CHUNG với câu lệnh Robot + Excel
    // (lib/import-validator) cho nhập mới/nhập thêm tại form Kho:
    // đỏ chặn (thiếu tên/SKU, SL 0/âm, giá gốc sai), vàng thiếu
    // giá khách vẫn nhập được. Sửa món (edit) giữ luật cũ.
    const qtyNum = Number(qtyText);
    const current = editId ? dataset?.products.find((x) => x.id === editId) : undefined;
    if (editorMode !== "edit") {
      const v = validateImportRow({
        name, kind, sku, imei, existingId: editId ?? null,
        importQty: Number.isFinite(qtyNum) ? qtyNum : null,
        // Truyền nguyên số: 0 rõ ràng (dịch vụ vốn 0 thật) khác
        // trống — validator chung phân biệt, không đổi 0 thành null.
        cost, price,
        skuAutoGenerate: editorMode === "new",
      }, dataset?.products ?? []);
      if (v.checkStatus === "red") {
        setFormError(v.errors.join(" "));
        return;
      }
    } else if (!name.trim()) {
      setFormError("Tên sản phẩm không được để trống.");
      return;
    } else if (!Number.isInteger(qtyNum) || qtyNum < 0) {
      setFormError("Số lượng tồn phải là số nguyên từ 0 trở lên.");
      return;
    }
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
        expectedRev: editRev,
      });
    } catch (e) {
      setFormError(toVietnameseErrorMessage(e, "Lưu sản phẩm thất bại, hãy thử lại."));
      return;
    }
    setEditorOpen(false);
    if (editorMode !== "edit") {
      await recordImportHistory({
        at: Date.now(), source: "form", sku: sku.trim(), name: name.trim(),
        qty: qtyNum, cost, price,
      });
    }
    if (editorMode === "restock") notify("success", `Đã nhập +${qtyNum} ${name.trim()} (${sku})`);
  }

  // Kho chứa giá vốn/lời dự kiến từng món nên chỉ ADMIN. (08/12, đợt tổng thể Dashboard + quyền SALES).
  return (
    <AdminOnlyGate>
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView
        style={isWide ? styles.scrollWide : { flex: 1, marginBottom: contentBottomPadding(bottomInset) - 12 }}
        contentContainerStyle={[
          styles.container,
          phoneUi && styles.container50,
          isWide && styles.containerWide,
          // Fix 15/12: padding đáy theo insets.bottom thật, vượt đỉnh nav nổi.
          !isWide && { paddingBottom: 16 },
        ]}
      >
        <StaggerRise active={staggerActive} index={0} enabled motion={phoneUi ? undefined : { ms: 420, stepMs: 45, shiftPx: 10 }} testID="stagger-inventory-0" style={[styles.headerRow, phoneUi && styles.headerRow50]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {phoneUi ? (
              <Text style={styles.h1_50}>Kho hàng</Text>
            ) : isWindows ? (
              <V45Head
                eyebrow="PHỤ KIỆN · DỊCH VỤ · LINH KIỆN · ĐIỆN THOẠI"
                title="Kho hàng"
                sub="Hàng ít, nhìn một lượt là biết món nào cần nhập."
                compact={width <= 1500}
              />
            ) : (
              <>
                <Text style={[styles.pageTitle, isWide && styles.pageTitleWide, { color: colors.foreground }]}>Kho hàng</Text>
                <Text style={[styles.pageSub, isWide && styles.pageSubWide, { color: colors.muted }]}>
                  Bấm vào ô SKU tự điền mã theo danh mục
                </Text>
              </>
            )}
          </View>
          {(
          <Pressable
            testID={phoneUi ? "inventory-import-header" : undefined}
            onPress={() => openNew()}
            accessibilityLabel="Nhập hàng"
            style={[
              styles.primaryBtn,
              isWide && styles.primaryBtnWide,
              { backgroundColor: phoneUi ? DEMO50.gold : isWide ? "#F2760A" : colors.primary },
            ]}
          >
            <IconSymbol
              name="plus"
              size={phoneUi ? 20 : 16}
              color={phoneUi ? DEMO50.goldText : isWide ? colors.onAccent : "#FFFFFF"}
            />
            <Text numberOfLines={1} style={[styles.primaryBtnText, isWide && { color: colors.onAccent, flexShrink: 0 }]}>
              {isWindows ? "+ Thêm món" : phoneUi ? "Nhập hàng" : "+ Nhập hàng"}
            </Text>
          </Pressable>
          )}
        </StaggerRise>

        {isWindows ? (
          <V45Kpis items={[
            { label: "Tổng món", value: String(phoneOverview.items) },
            { label: "Tổng tồn", value: String(phoneOverview.stock) },
            { label: "Sắp hết", value: String(phoneOverview.low), tone: phoneOverview.low > 0 ? "#FF8FB4" : undefined },
            { label: "Vốn tồn", value: formatVnd(phoneOverview.stockCost) },
          ]} />
        ) : null}

        {phoneUi ? (
          <View testID="inventory-overview" style={styles.overview50}>
            <View style={styles.overviewCell50}>
              <Text style={styles.overviewLabel50}>Tổng món</Text>
              <Text style={styles.overviewValue50}>{phoneOverview.items}</Text>
            </View>
            <View style={styles.overviewCell50}>
              <Text style={styles.overviewLabel50}>Tổng tồn</Text>
              <Text style={styles.overviewValue50}>{phoneOverview.stock}</Text>
            </View>
            <Pressable
              testID="inventory-kpi-low"
              accessibilityLabel="Lọc hàng sắp hết"
              onPress={() => setInvQuick((v) => (v === "low" ? "all" : "low"))}
              style={[styles.overviewCell50, invQuick === "low" && { backgroundColor: "#FBE7E3", borderRadius: 10 }]}
            >
              <Text style={styles.overviewLabel50}>Sắp hết</Text>
              <Text
                style={[styles.overviewValue50, phoneOverview.low > 0 && { color: "#C2493E" }]}
              >
                {phoneOverview.low}
              </Text>
            </Pressable>
            <View style={[styles.overviewCell50, { flex: 1.4 }]}>
              <Text style={styles.overviewLabel50}>Vốn tồn</Text>
              <Text style={[styles.overviewValue50, { fontSize: 13 }]} numberOfLines={1}>
                {formatVnd(phoneOverview.stockCost)}
              </Text>
            </View>
          </View>
        ) : null}

        <ProductImageAdmin />

        {isWindows ? null : phoneUi ? null : (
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

        <View testID={isWindows ? "windows-inventory-toolbar" : undefined} style={isWindows ? { flexDirection: "row-reverse", alignItems: "center", gap: 10, flexWrap: "wrap" } : undefined}>
        {isWindows && isAdmin ? (
          <Pressable testID="inventory-add-cuong-luc" accessibilityRole="button" accessibilityLabel="+ Thêm cường lực"
            onPress={() => router.navigate("/(tabs)/sales" as never)}
            style={{ minHeight: 38, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)", borderWidth: 1, borderColor: colors.border, flexShrink: 0 }}>
            <Text style={{ color: colors.foreground, fontSize: 12.5, fontWeight: "700" }}>+ Thêm cường lực</Text>
          </Pressable>
        ) : null}
        <StaggerRise active={staggerActive}
          index={3}
          enabled motion={phoneUi ? undefined : { ms: 420, stepMs: 45, shiftPx: 10 }}
          testID="stagger-inventory-3"
          style={[
            styles.searchBox,
            phoneUi && styles.searchBox50,
            isWide && styles.searchBoxWide,
            isWindows && { width: 340, maxWidth: "100%", minWidth: 220, flexShrink: 1 },
            {
              backgroundColor: phoneUi ? OBSIDIAN.panel : colors.surface,
              borderColor: phoneUi ? DEMO50.line : colors.border,
            },
          ]}
        >
          {phoneUi ? <SquircleIcon name="search" size={32} /> : <V45Icon name="search" size={16} color={V45.muted} />}
          <TextInput
            testID="inventory-search"
            value={query}
            onChangeText={setQuery}
            placeholder={phoneUi ? "Tìm SKU, IMEI, tên món…" : "Tìm tên, SKU, IMEI, đời máy..."}
            placeholderTextColor={phoneUi ? "#5F646E" : colors.muted}
            style={[
              styles.searchInput,
              phoneUi && styles.searchInput50,
              { color: phoneUi ? "#0A0B0F" : colors.foreground, backgroundColor: isWide ? "transparent" : undefined },
            ]}
          />
        </StaggerRise>

        <StaggerRise active={staggerActive} index={4} enabled motion={phoneUi ? undefined : { ms: 420, stepMs: 45, shiftPx: 10 }} testID="stagger-inventory-4" style={isWindows ? { flex: 1, minWidth: 0 } : undefined}>
        <View style={{ position: "relative" }}>
        <ScrollView testID="inventory-chip-scroll" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable
            onPress={() => setKindFilter("all")}
            style={[
              styles.chip,
              phoneUi && styles.chip50,
              isWide && styles.chipWide,
              {
                backgroundColor: phoneUi
                  ? kindFilter === "all"
                    ? OBSIDIAN.fchipOn
                    : "transparent"
                  : kindFilter === "all"
                    ? "#FFFFFF"
                    : colors.surface2,
                borderColor: phoneUi
                  ? kindFilter === "all"
                    ? OBSIDIAN.fchipOn
                    : DEMO50.line
                  : kindFilter === "all"
                    ? "#FFFFFF"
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
                      ? OBSIDIAN.ink
                      : DEMO50.muted
                    : kindFilter === "all"
                      ? "#17181E"
                      : colors.foreground,
                },
              ]}
            >
              Tất cả
            </Text>
          </Pressable>
          {(isWindows
            ? ([
                ["nhom_may", "Điện thoại"],
                ["nhom_phu_kien_dich_vu", "Phụ kiện · Dịch vụ"],
                ["cuong_luc", "Cường lực"],
                ["nhom_linh_kien", "Linh kiện"],
              ] as const)
            : phoneUi
              ? ([
                ["nhom_phu_kien", "Phụ kiện"],
                ["nhom_may", "Điện thoại"],
                ["nhom_dich_vu", "Dịch vụ"],
                ["nhom_linh_kien", "Linh kiện"],
              ] as const)
            : INVENTORY_KINDS.map((k) => [k, PRODUCT_KIND_LABELS[k]] as const)
          ).map(([k, label]) => {
            const active = kindFilter === k;
            return (
              <Pressable
                key={k}
                testID={`inventory-chip-${k}`}
                onPress={() => setKindFilter(k)}
                style={[
                  styles.chip,
                  phoneUi && styles.chip50,
                  isWide && styles.chipWide,
                  {
                    backgroundColor: phoneUi
                      ? active
                        ? OBSIDIAN.fchipOn
                        : "transparent"
                      : active
                        ? colors.selectedBg
                        : colors.surface,
                    borderColor: phoneUi
                      ? active
                        ? OBSIDIAN.fchipOn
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
                          ? OBSIDIAN.ink
                          : DEMO50.muted
                        : active
                          ? "#17181E"
                          : colors.foreground,
                    },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
          {phoneUi
            ? ([
                ["out", "Hết hàng"],
                ["zero", "Giá 0đ cần kiểm tra"],
              ] as const).map(([k, label]) => {
                const active = invQuick === k;
                return (
                  <Pressable
                    key={k}
                    testID={`inventory-chip-${k}`}
                    onPress={() => setInvQuick(active ? "all" : k)}
                    style={[styles.chip, styles.chip50, { backgroundColor: active ? "#C2493E" : "transparent", borderColor: active ? "#C2493E" : DEMO50.line }]}
                  >
                    <Text style={[styles.chipText, styles.chipText50, { color: active ? "#FFFFFF" : "#C2493E" }]}>{label}</Text>
                  </Pressable>
                );
              })
            : null}
        </ScrollView>
        {phoneUi ? (
          <View pointerEvents="none" style={{ position: "absolute", right: 0, top: 0, bottom: 0, justifyContent: "center" }}>
            <Text testID="inventory-chip-scroll-hint" style={{ color: "#5F646E", fontSize: 16, fontWeight: "800", backgroundColor: "rgba(241,242,245,0.85)", borderRadius: 999, paddingHorizontal: 4 }}>›</Text>
          </View>
        ) : null}
        </View>
        </StaggerRise>
        </View>

        {phoneUi ? (
          <View style={styles.list50}>
            {phoneGroups.length === 0 ? (
              <Text style={styles.empty50}>Không có mặt hàng nào khớp tìm kiếm / danh mục.</Text>
            ) : (
              phoneGroups.map((group, gi) => {
                const tracked = group.items.filter(
                  (p) => isStockTracked(p.kind) && p.status !== "da_ban",
                );
                const groupLow = lowStockCount(
                  group.items.filter(
                    (p) => p.kind === "phu_kien" || p.kind === "linh_kien" || p.kind === "pin",
                  ),
                );
                return (
                <StaggerRise active={staggerActive} key={group.key} index={5 + Math.min(gi, 8)} testID={`stagger-inventory-group-${gi}`} style={styles.group50}>
                  <View style={styles.groupTitle50}>
                    <Text style={styles.groupTitleText50}>{group.label}</Text>
                    <Text style={styles.groupCount50}>
                      {group.key === "dich_vu"
                        ? `${group.items.length} món · Không quản tồn`
                        : `${group.items.length} món · Tồn ${tracked.reduce((s, p) => s + Math.max(0, p.qty), 0)}${groupLow > 0 ? ` · ${groupLow} sắp hết` : ""}`}
                    </Text>
                  </View>
                  {group.items.map((p, itemIndex) => {
                    const uCost = productUnitCost(p);
                    const margin = p.price - uCost;
                    // Đợt gọn 17/12, vòng 2 (checker V2): hàng 3 dòng —
                    // tên + giá / meta SKU·model·IMEI + chip tồn /
                    // Vốn · Lời + pill Nhập thêm, thanh tồn đáy hàng.
                    // Tên/meta font tự co (tên dài 2 dòng) để SKU, IMEI
                    // và tên dung lượng pin hiện trọn mọi cỡ 412/393/360
                    // mà bước hàng vẫn ~63px (tên 2 dòng ~76px).
                    const stockKind =
                      p.kind === "phu_kien" || p.kind === "linh_kien" || p.kind === "pin";
                    const chipLabel =
                      p.status === "da_ban"
                        ? "Đã bán"
                        : !stockKind
                          ? null
                          : p.qty <= 0
                            ? "Hết hàng"
                            : p.qty <= 5
                              ? `Sắp hết · ${p.qty}`
                              : `Tồn ${p.qty}`;
                    const chipTone =
                      p.status === "da_ban"
                        ? { backgroundColor: "rgba(148,163,184,0.10)", color: "#5F646E" }
                        : p.qty <= 5
                          ? { backgroundColor: "rgba(194,73,62,0.12)", color: "#C2493E" }
                          : { backgroundColor: "rgba(20,102,63,0.12)", color: "#14663F" };
                    const isPhoneItem = p.kind === "may_iphone" || p.kind === "may_android";
                    const noStockItem = p.kind === "sim" || p.kind === "dich_vu";
                    const meta = [
                      ...(isPhoneItem
                        ? [`IMEI ${p.imei || "chưa ghi"}`, "Trạng thái: Trong kho"]
                        : noStockItem
                          ? ["Không quản tồn", ...(p.sku ? [`SKU: ${p.sku}`] : [])]
                          : ["Hàng số lượng", ...(p.sku ? [p.sku] : []), ...(p.model ? [p.model] : [])]),
                    ].join(" · ");
                    const stockPct = Math.max(
                      p.qty > 0 ? 6 : 0,
                      Math.min(100, (p.qty / 20) * 100),
                    );
                    // Bề ngang cột chữ đo thật: width - 122 (padding màn
                    // 16x2 + thẻ nhóm 12x2 + viền + icon 46 + gap 10).
                    const contentW = width - 212; // 24/12 vong 2: pad man 14x2 + the nhom 10x2 + vien 1x2 + icon 38 + cot gia 108 + gap 8x2 (do that cot giua 200/181/148 @412/393/360)
                    const priceText = formatVnd(p.price);
                    // Chip "Đã bán" lên dòng tên: meta máy đã bán dài
                    // (SKU·model·IMEI) cần trọn bề ngang dòng meta.
                    const chipInTop = chipLabel === "Đã bán";
                    const nameAvail = contentW - (chipInTop ? 48 : 0);
                    const nameEst = p.name.length * 6.7;
                    const nameFit =
                      nameEst <= nameAvail ? 13 : Math.floor(((13 * nameAvail) / nameEst) * 2) / 2;
                    const nameLines = nameFit >= 11.5 ? 1 : 2;
                    let nameFontSize = nameLines === 2 ? 12.5 : nameFit;
                    // Vòng 3 (cùng họ cắt dọc tên thẻ Bán nhanh): tên
                    // 2 dòng mà ước lượng xuống dòng theo từng từ vẫn
                    // >2 dòng ở 12,5 (tên rất dài, 360) thì co font
                    // dần 0,5 tới khi vừa 2 dòng (sàn 9); lineHeight
                    // giữ nguyên nên bước hàng không đổi.
                    if (nameLines === 2) {
                      const nameLinesAt = (font: number) => {
                        const charW = font * 0.56;
                        let lines = 1;
                        let cur = 0;
                        for (const word of p.name.split(/\s+/).filter(Boolean)) {
                          const wordW = word.length * charW;
                          if (cur === 0) cur = wordW;
                          else if (cur + charW + wordW <= nameAvail) cur += charW + wordW;
                          else {
                            lines += 1;
                            cur = wordW;
                          }
                          while (cur > nameAvail) {
                            lines += 1;
                            cur -= nameAvail;
                          }
                        }
                        return lines;
                      };
                      while (nameFontSize > 9 && nameLinesAt(nameFontSize) > 2) nameFontSize -= 0.5;
                    }
                    // 24/12: meta xuong toi da 2 dong font 10.5 (cot giua hep
                    // hon sau khi gom cum gia phai, SKU/IMEI khong bi cat).
                    const metaFontSize = 10.5;
                    // 24/12 vong 2 (checker V1): dong Von/Loi rut nhan
                    // "Von ... · Loi ..." + font tu co theo contentW de so
                    // tien hien tron @412/393/360 (truoc: "Von: 15.200.000d
                    // · Loi du kien: 2.300.000d" do that 203px > cot 181
                    // @393, 184 > 148 @360, bi cat). Uoc luong 0,47em/ky tu
                    // tu so do that; so cuc lon co toi san 9 roi xuong 2 dong.
                    const vonLoiText = `Vốn ${formatVnd(uCost)} · Lời ${formatVnd(margin)}`;
                    let vonLoiFont = width < 380 ? 9.5 : 10.5;
                    while (vonLoiFont > 9 && vonLoiText.length * vonLoiFont * 0.47 > contentW) vonLoiFont -= 0.5;
                    const vonLoiLines = vonLoiText.length * vonLoiFont * 0.47 > contentW ? 2 : 1;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => openEdit(p)}
                        style={[styles.card, styles.card50, itemIndex > 0 && styles.cardDivider50]}
                      >
                        <View style={styles.thumb50}>
                          <ProductIsoIcon product={p} size={34} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text
                            style={[
                              styles.prodName50,
                              {
                                fontSize: nameFontSize,
                                lineHeight: nameLines === 2 ? 14 : 15,
                              },
                            ]}
                            numberOfLines={nameLines}
                          >
                            {p.name}
                          </Text>
                          <View style={styles.prodMetaRow50}>
                            <Text
                              style={[
                                styles.prodMeta50,
                                { flex: 1, minWidth: 0, fontSize: metaFontSize },
                              ]}
                              numberOfLines={2}
                            >
                              {meta}
                            </Text>
                            {chipLabel ? (
                              <View style={[styles.stockChip50, { backgroundColor: chipTone.backgroundColor }]}>
                                <Text style={[styles.stockChipText50, { color: chipTone.color }]} numberOfLines={1}>
                                  {chipLabel}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={[styles.prodMeta50, { fontSize: vonLoiFont }]} numberOfLines={vonLoiLines}>
                            Vốn {formatVnd(uCost)} · <Text style={{ color: margin >= 0 ? "#14663F" : "#C2493E", fontWeight: "700" }}>Lời {formatVnd(margin)}</Text>
                          </Text>
                        </View>
                        <View style={styles.prodRightCol50}>
                          <Text style={[styles.priceText50, p.price <= 0 && { color: "#C2493E" }]} numberOfLines={p.price <= 0 ? 2 : 1}>
                            {/* Vong 2 V1: bo tien to "Gia ban: " (121px > cot 108 lam cat so dien thoai/phu kien >=1tr), chi giu so tien dam nhu Windows. */}
                            {p.price <= 0 ? "Giá 0đ — chưa bán được" : priceText}
                          </Text>
                          {isPhoneItem ? (
                            <>
                              <Pressable
                                testID={`sell-phone-${p.id}`}
                                disabled={p.price <= 0}
                                onPress={() =>
                                  router.navigate(
                                    `/(tabs)/sales?phoneProductId=${encodeURIComponent(p.id)}&phoneNonce=${Date.now()}` as never,
                                  )
                                }
                                style={[styles.restockBtn, styles.restockBtn50, { backgroundColor: p.price <= 0 ? "#E8EDEF" : OBSIDIAN.cta, borderColor: "transparent" }]}
                              >
                                <Text style={[styles.restockBtnText50, { color: p.price <= 0 ? "#5F646E" : "#FFFFFF" }]}>Bán máy</Text>
                              </Pressable>
                              <Pressable
                                testID={`add-phone-imei-${p.id}`}
                                onPress={() => openNew(p.kind)}
                                style={[styles.restockBtn, styles.restockBtn50]}
                              >
                                <Text style={styles.restockBtnText50}>+ Thêm máy / IMEI</Text>
                              </Pressable>
                            </>
                          ) : noStockItem ? null : (
                            <Pressable
                              testID={`restock-${p.id}`}
                              onPress={() => openRestock(p)}
                              style={[styles.restockBtn, styles.restockBtn50]}
                            >
                              <Text style={styles.restockBtnText50}>{width < 380 ? "+ Nhập" : "+ Nhập thêm"}</Text>
                            </Pressable>
                          )}
                        </View>
                        {stockKind && p.status !== "da_ban" ? (
                          <View style={styles.stockBar50}>
                            <View
                              style={[
                                styles.stockFill50,
                                {
                                  width: `${stockPct}%`,
                                  backgroundColor: OBSIDIAN.blue,
                                },
                              ]}
                            />
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </StaggerRise>
                );
              })
            )}
          </View>
        ) : isWide ? (
          <View style={{ gap: 12 }}>
            <View style={[v45Card(colors), { padding: 0, overflow: "hidden" }]}>
              <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "rgba(255,255,255,0.035)" }}>
                <Text style={{ width: 260, color: colors.muted, fontSize: 11, fontWeight: "700" }}>Hàng hóa</Text>
                <Text style={{ width: 110, color: colors.muted, fontSize: 11, fontWeight: "700" }}>Nhóm</Text>
                <Text style={{ width: 160, color: colors.muted, fontSize: 11, fontWeight: "700" }}>IMEI / SKU</Text>
                <Text style={{ width: 122, color: colors.muted, fontSize: 11, fontWeight: "700" }}>Tồn</Text>
                <Text style={{ width: 110, color: colors.muted, fontSize: 11, fontWeight: "700" }}>Giá gốc</Text>
                <Text style={{ width: 110, color: colors.muted, fontSize: 11, fontWeight: "700" }}>Giá khách</Text>
                <Text style={{ flex: 1, color: colors.muted, fontSize: 11, fontWeight: "700" }}>Thao tác</Text>
              </View>
              {products.length === 0 ? (
                <Text style={[styles.empty, { color: colors.muted, padding: 16 }]}>Không có mặt hàng nào khớp tìm kiếm / danh mục.</Text>
              ) : products.map((p) => {
                const uCost = productUnitCost(p);
                const isPhoneItem = p.kind === "may_iphone" || p.kind === "may_android";
                const noStock = ["sim", "dich_vu", "cuong_luc"].includes(p.kind);
                return (
                  <View key={p.id} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Text style={{ width: 260, color: colors.foreground, fontSize: 13.5, fontWeight: "700" }} numberOfLines={1}>{p.name}</Text>
                    <View style={{ width: 110 }}><View style={{ alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(168,85,247,0.16)" }}><Text style={{ color: "#D0A2FF", fontSize: 11, fontWeight: "700" }}>{PRODUCT_KIND_LABELS[p.kind]}</Text></View></View>
                    <Text style={{ width: 160, color: colors.muted, fontSize: 12 }} numberOfLines={1}>{p.imei ? `IMEI ${p.imei}` : p.sku ? `SKU ${p.sku}` : "—"}</Text>
                    <View style={{ width: 122 }}><View style={{ alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: !noStock && p.qty <= 5 ? "rgba(236,44,109,0.16)" : "rgba(255,255,255,0.07)" }}><Text numberOfLines={1} style={{ color: !noStock && p.qty <= 5 ? "#FF8FB4" : colors.foreground, fontSize: 11, fontWeight: "700" }}>{noStock ? "Không quản tồn" : `còn ${p.qty}`}</Text></View></View>
                    <Text style={{ width: 110, color: colors.muted, fontSize: 12.5 }}>{isAdmin ? formatVnd(uCost) : "—"}</Text>
                    <Text style={{ width: 110, color: colors.foreground, fontSize: 13, fontWeight: "800" }}>{formatVnd(p.price)}</Text>
                    <View style={{ flex: 1, flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                      {isPhoneItem ? (
                        <Pressable testID={`sell-phone-${p.id}`} onPress={() => router.navigate(`/(tabs)/sales?phoneProductId=${encodeURIComponent(p.id)}&phoneNonce=${Date.now()}` as never)} style={{ minHeight: 32, borderRadius: 999, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#F2760A" }}><Text style={{ color: "#2B1600", fontSize: 11.5, fontWeight: "800" }}>Bán máy</Text></Pressable>
                      ) : (
                        <Pressable onPress={() => router.navigate("/(tabs)/sales" as never)} style={{ minHeight: 32, borderRadius: 999, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" }}><Text style={{ color: colors.foreground, fontSize: 11.5, fontWeight: "700" }}>+ Giỏ</Text></Pressable>
                      )}
                      <Pressable testID={`restock-${p.id}`} onPress={() => openRestock(p)} style={{ minHeight: 32, borderRadius: 999, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" }}><Text style={{ color: colors.foreground, fontSize: 11.5, fontWeight: "700" }}>Nhập +</Text></Pressable>
                      {isAdmin ? <Pressable onPress={() => openEdit(p)} style={{ minHeight: 32, borderRadius: 999, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" }}><Text style={{ color: colors.foreground, fontSize: 11.5, fontWeight: "700" }}>Sửa</Text></Pressable> : null}
                      {isAdmin ? <Pressable onPress={() => setDeleteTarget(p)} style={{ minHeight: 32, borderRadius: 999, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(236,44,109,0.16)" }}><Text style={{ color: "#FF8FB4", fontSize: 11.5, fontWeight: "700" }}>Xóa</Text></Pressable> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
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

      <Modal statusBarTranslucent navigationBarTranslucent visible={editorOpen} transparent animationType="none" onRequestClose={() => setEditorOpen(false)}>
        <View style={[styles.modalBackdrop, phoneUi && styles.modalBackdrop50, !phoneUi && styles.modalBackdropWide]}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View
              style={[
                styles.modalCard, !phoneUi && styles.modalCardWide, phoneUi && styles.obsidianModalPhone,
                phoneUi && styles.modalCard50,
                {
                  backgroundColor: phoneUi ? "#FFFFFF" : colors.modalSurface,
                  borderColor: phoneUi ? DEMO50.line : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.modalTitle,
                  phoneUi && styles.modalTitle50,
                  { color: phoneUi ? "#0A0B0F" : colors.foreground },
                ]}
              >
                {editorMode === "restock"
                  ? `${IMPORT_DRAFT_LABEL} — ${name}`
                  : editorMode === "edit"
                    ? "Cập nhật sản phẩm"
                    : `${IMPORT_DRAFT_LABEL} — nhập hàng mới`}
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
                    styles.textInput, phoneUi && styles.obsidianInputPhone,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#0A0B0F" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? OBSIDIAN.inputBg : colors.background,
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
                        styles.catChip, phoneUi && styles.obsidianBtnPhone,
                        phoneUi && styles.catChip50,
                        {
                          backgroundColor: phoneUi
                            ? kind === k
                              ? OBSIDIAN.fchipOn
                              : "transparent"
                            : kind === k
                              ? colors.selectedBg
                              : colors.background,
                          borderColor: phoneUi
                            ? kind === k
                              ? OBSIDIAN.fchipOn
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
                              ? OBSIDIAN.ink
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
                            backgroundColor: phoneUi ? OBSIDIAN.fchipOn : colors.selectedBg,
                            borderColor: phoneUi ? "transparent" : colors.selectedBorder,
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
                    styles.textInput, phoneUi && styles.obsidianInputPhone,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#0A0B0F" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? OBSIDIAN.inputBg : colors.background,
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
                    styles.textInput, phoneUi && styles.obsidianInputPhone,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#0A0B0F" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? OBSIDIAN.inputBg : colors.background,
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
                    styles.textInput, phoneUi && styles.obsidianInputPhone,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#0A0B0F" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? OBSIDIAN.inputBg : colors.background,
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
                    styles.textInput, phoneUi && styles.obsidianInputPhone,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#0A0B0F" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? OBSIDIAN.inputBg : colors.background,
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
                    styles.textInput, phoneUi && styles.obsidianInputPhone,
                    phoneUi && styles.textInput50,
                    {
                      color: phoneUi ? "#0A0B0F" : colors.foreground,
                      borderColor: phoneUi ? DEMO50.line : colors.border,
                      backgroundColor: phoneUi ? OBSIDIAN.inputBg : colors.background,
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
              {editorMode !== "edit" ? (
                <View testID="inventory-import-preview" style={{ gap: 4 }}>
                  <Text style={{ color: phoneUi ? "#0A0B0F" : colors.foreground, fontSize: 12, fontWeight: "800" }}>
                    {IMPORT_DRAFT_LABEL} — chưa tăng tồn, bấm Xác nhận nhập kho mới cập nhật Kho tổng
                  </Text>
                  <ImportPreviewTable
                    rows={[validateImportRow({
                      name, kind, sku, existingId: editId ?? null,
                      importQty: Number.isFinite(Number(qtyText)) ? Number(qtyText) : null,
                      cost, price,
                      skuAutoGenerate: editorMode === "new",
                    }, dataset?.products ?? [])]}
                    ink={phoneUi ? "#0A0B0F" : colors.foreground}
                    muted={phoneUi ? DEMO50.muted : colors.muted}
                    line={phoneUi ? DEMO50.line : colors.border}
                  />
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
                      styles.mBtn, !phoneUi && styles.mBtnWide, phoneUi && styles.obsidianBtnPhone,
                      phoneUi && styles.mBtn50,
                      { borderColor: phoneUi ? "rgba(251,113,133,0.45)" : colors.error, marginRight: "auto" },
                    ]}
                  >
                    <Text style={{ color: phoneUi ? "#C2493E" : colors.error, fontWeight: "700" }}>
                      Xóa món
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setEditorOpen(false)}
                  style={[
                    styles.mBtn, !phoneUi && styles.mBtnWide, phoneUi && styles.obsidianBtnPhone,
                    phoneUi && styles.mBtn50,
                    { borderColor: phoneUi ? DEMO50.line : colors.border },
                  ]}
                >
                  <Text style={{ color: phoneUi ? "#0A0B0F" : colors.foreground, fontWeight: "600" }}>
                    Hủy
                  </Text>
                </Pressable>
                <Pressable
                  disabled={syncing}
                  onPress={handleSave}
                  style={[
                    styles.mBtn, !phoneUi && styles.mBtnWide, phoneUi && styles.obsidianBtnPhone,
                    phoneUi && styles.mBtnSave50,
                    {
                      backgroundColor: phoneUi ? DEMO50.gold : "#7C3AED",
                      borderColor: phoneUi ? DEMO50.gold : "transparent",
                      ...(phoneUi ? null : { backgroundImage: V45_PRIMARY_GRADIENT as any, borderRadius: 999 }),
                    },
                  ]}
                >
                  <Text style={{ color: phoneUi ? DEMO50.goldText : "#FFFFFF", fontWeight: "800" }}>
                    {editorMode === "edit" ? "Lưu sản phẩm" : "Xác nhận nhập kho"}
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
  pageSubWide: { fontSize: 13, marginTop: 6 },
  kpiCardWide: { borderRadius: 18, padding: 16 },
  kpiValWide: { fontSize: 21, marginTop: 3 },
  tableCardWide: { borderRadius: 18, minWidth: 0, width: "100%" },
  tableHeadWide: { paddingHorizontal: 16, paddingVertical: 11 },
  tableRowWide: { paddingHorizontal: 16, paddingVertical: 11 },
  thWide: { letterSpacing: 0.6 },
  cellWide: { fontSize: 13.5 },
  restockBtnWide: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 48, minWidth: 136, justifyContent: "center", borderRadius: 999, flexShrink: 0 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  summaryBar: { flexDirection: "row", borderRadius: 14, padding: 15 },
  sumLbl: { fontSize: 8.5, fontWeight: "700" },
  sumVal: { fontSize: 13.5, fontWeight: "800", marginTop: 4, fontVariant: ["tabular-nums"] },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 42, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  chipRow: { gap: 8, paddingVertical: 2, paddingBottom: 2 },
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
  modalBackdropWide: { backgroundColor: "rgba(5,6,9,0.66)", padding: 26, alignItems: "center" },
  modalCardWide: { maxWidth: 560, borderRadius: 22, padding: 22, gap: 12, backgroundColor: "#1C1D26", borderColor: "rgba(255,255,255,0.15)", shadowColor: "#000000", shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.55, shadowRadius: 60 },
  modalTitleWide: { fontSize: 18, fontWeight: "700", letterSpacing: -0.2 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  mBtnWide: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, minHeight: 38, justifyContent: "center" },
  // ===== Demo Android 5.0 Kho hàng (15/12) — chỉ phone/narrow <700 =====
  // Thẻ kính rgba(255,255,255,.07-.10), viền .16, muted #A9B4BE,
  // vàng #f5c518 chữ đen. Row thẻ không flexGrow/width% (luật inner
  // measured width của GlassPressable giữ nguyên).
  container50: { paddingHorizontal: 14, paddingTop: 4, gap: 8 },
  headerRow50: { alignItems: "center", gap: 12, paddingHorizontal: 2, paddingVertical: 0 },
  h1_50: { color: OBSIDIAN.ink, fontSize: 26, lineHeight: 29, fontWeight: "800", letterSpacing: -0.5 },
  searchBox50: { height: 48, borderRadius: 999, paddingHorizontal: 14, gap: 8 },
  searchInput50: { fontSize: 14 },
  chip50: { paddingHorizontal: 10, paddingVertical: 8, minHeight: 48, justifyContent: "center" },
  chipText50: { fontSize: 12.5, fontWeight: "600" },
  list50: { gap: 10 },
  group50: { backgroundColor: OBSIDIAN.panel, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 16, padding: 10, gap: 0 },
  groupTitle50: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, minHeight: 28, marginBottom: 0 },
  groupTitleText50: { color: OBSIDIAN.ink, fontSize: 15, fontWeight: "600", letterSpacing: -0.15 },
  groupCount50: { color: OBSIDIAN.secondary, fontSize: 12 },
  empty50: { color: OBSIDIAN.secondary, fontSize: 14, backgroundColor: OBSIDIAN.panel, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 18, padding: 16 },
  // Hang gon 3 dong (vong 2): ten+gia / meta+chip / Von-Loi+pill,
  // thanh ton absolute o day hang; buoc hang ~63px, ten 2 dong ~76px.
  card50: { gap: 8, minHeight: 50, paddingVertical: 4, position: "relative", paddingHorizontal: 0, backgroundColor: "transparent", borderWidth: 0, borderRadius: 0, alignItems: "center" },
  cardDivider50: { borderTopWidth: 1, borderTopColor: OBSIDIAN.divider },
  thumb50: { width: 38, height: 38, borderRadius: 14, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  prodTopRow50: { flexDirection: "row", alignItems: "center", gap: 8 },
  prodMetaRow50: { flexDirection: "row", alignItems: "center", gap: 6 },
  stockChip50: { backgroundColor: OBSIDIAN.chip, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, flexShrink: 0 },
  stockChipText50: { fontSize: 10, lineHeight: 12, fontWeight: "700" },
  stockBar50: { position: "absolute", left: 46, right: 0, bottom: 0, height: 3, backgroundColor: "#E4EFFD", overflow: "hidden" },
  stockFill50: { height: 3, borderRadius: 2 },
  prodName50: { color: OBSIDIAN.ink, fontSize: 14, lineHeight: 17, fontWeight: "600", letterSpacing: -0.15 },
  prodMeta50: { color: OBSIDIAN.secondary, fontSize: 11.5, lineHeight: 14 },
  prodRightCol50: { width: 108, flexShrink: 0, alignItems: "stretch", justifyContent: "center", gap: 6 },
  priceText50: { color: OBSIDIAN.ink, fontSize: 12.5, lineHeight: 16, fontWeight: "700", textAlign: "right", fontVariant: ["tabular-nums"], flexShrink: 0 },
  stockText50: { fontSize: 11, fontWeight: "600" },
  restockBtn50: { backgroundColor: OBSIDIAN.addBtn, borderWidth: 1, borderColor: OBSIDIAN.fchipRim, borderRadius: 999, paddingHorizontal: 7, minHeight: 48, justifyContent: "center", flexShrink: 0 },
  restockBtnText50: { color: OBSIDIAN.ink, fontSize: 11, fontWeight: "600" },
  overview50: { flexDirection: "row", gap: 8, backgroundColor: OBSIDIAN.panel, borderWidth: 1, borderColor: OBSIDIAN.rim, borderRadius: 16, padding: 8 },
  overviewCell50: { flex: 1, minWidth: 0, gap: 1 },
  overviewLabel50: { fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase", color: OBSIDIAN.tertiary },
  overviewValue50: { color: OBSIDIAN.ink, fontSize: 17, lineHeight: 20, fontWeight: "500" },
  importBtn50: { minHeight: 48, borderRadius: 999, backgroundColor: OBSIDIAN.cta, alignItems: "center", justifyContent: "center" },
  importBtnText50: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  modalBackdrop50: { backgroundColor: "rgba(2,6,14,0.58)", padding: 14 },
  modalCard50: { borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap },
  modalTitle50: { fontSize: 17, fontWeight: "600" },
  fieldLabel50: { fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase", color: OBSIDIAN.secondary },
  textInput50: { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH, backgroundColor: OBSIDIAN.inputBg, borderWidth: 1, borderColor: OBSIDIAN.inputRim, color: OBSIDIAN.ink, fontSize: 15 },
  catChip50: { paddingHorizontal: 12, minHeight: OBSIDIAN_FORM.chipHeight, borderRadius: 999, justifyContent: "center" },
  regenBtn50: { borderRadius: 999, paddingHorizontal: 12, minHeight: OBSIDIAN_FORM.btnHeight, justifyContent: "center" },
  restockSummary50: {
    borderTopWidth: 1,
    borderTopColor: "#E4EFFD",
    paddingTop: 10,
    gap: 6,
  },
  restockSummaryRow50: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  restockSummaryLabel50: { color: "#5F646E", fontSize: 12 },
  restockSummaryVal50: {
    color: "#0A0B0F",
    fontSize: 13,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  mBtn50: { borderRadius: 999, minHeight: 48, justifyContent: "center" },
  mBtnSave50: { borderRadius: 999, minHeight: 48, justifyContent: "center", paddingHorizontal: 18 },
});
