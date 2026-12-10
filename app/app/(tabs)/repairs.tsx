import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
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
import { ConfirmModal } from "@/components/confirm-modal";
import { MoneyInput } from "@/components/money-input";
import { ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import {
  buildTicketOrderLinks,
  formatDisplayDate,
  formatVnd,
  hasTicketMoneyTransaction,
  inferTicketPaymentTab,
  isYmd,
  matchesSearch,
  PRODUCT_KIND_LABELS,
  summarizeTicketPayment,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_LIST,
  ticketDisplayStatus,
  ticketPartsCost,
  ticketPaymentBadge,
  todayYmd,
  toIntVnd,
  validateIntakeDate,
  type PaymentMethod,
  type Product,
  type RepairTicket,
  type TicketPart,
  type TicketPaymentIntent,
  type TicketStatus,
} from "@/shared/money-engine";

interface DraftPart {
  localKey: string;
  id?: string;
  src: "kho" | "ngoai";
  productId: string | null;
  productKind?: string;
  name: string;
  cost: number; // Giá gốc (vốn nhập / vốn kho)
  sale: number; // Giá thay (giá tính khách)
}

// Cường lực là hàng/dịch vụ bán nhanh, không phải linh kiện gắn vào phiếu sửa.
// Chỉ pin và linh kiện mới xuất hiện ở tab Trong kho (08/12, việc 3).
const WAREHOUSE_PART_KINDS = new Set(["pin", "linh_kien"]);
const WARRANTY_PRESETS = [
  { label: "Không BH", months: 0, test7: false },
  { label: "Test 7 ngày", months: 0, test7: true },
  { label: "1 tháng", months: 1, test7: false },
  { label: "3 tháng", months: 3, test7: false },
  { label: "6 tháng", months: 6, test7: false },
  { label: "12 tháng", months: 12, test7: false },
];

function isWarehousePart(part: TicketPart): boolean {
  return part.src === "kho" || (part.src !== "ngoai" && Boolean(part.productId));
}

// Một số kho cũ lưu nhóm tổng "Pin iphone" dưới kind phu_kien thay vì pin.
// Vẫn nhận diện đó là pin vật lý để giới hạn 1 pin/phiếu và đồng bộ với server.
function isPinInventoryProduct(product: Pick<Product, "kind" | "name" | "sku" | "model">): boolean {
  if (product.kind === "pin") return true;
  const key = `${product.name} ${product.sku} ${product.model}`
    .toLocaleLowerCase("vi-VN")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /(^|\s)pin\s+iphone(?:\s|$)/i.test(key);
}

export default function RepairsScreen() {
  const router = useRouter();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const { dataset, syncing, notify, refreshState, createTicket, updateTicket, updateTicketStatus, addTicketPayment, cancelTicket, deleteTicket } = useStore();
  // SALES xem phiếu nhưng KHÔNG thấy giá gốc/lời và không tạo/sửa/trả máy/
  // nhận trả trước (các mutation đó server chỉ cho ADMIN). Thu nợ phiếu đã
  // trả máy thì SALES được thu ở đây (phiếu mồ côi) hoặc tab Đơn hàng
  // (phiếu có đơn sống) — server chặn trả trước theo role. Xem _layout:
  // SALES có tab Sửa chữa.
  const { isAdmin } = useIsAdmin();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TicketStatus>("all");

  // Modal tạo mới / chỉnh sửa phiếu tiếp nhận
  const [formOpen, setFormOpen] = useState(false);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [imei, setImei] = useState("");
  const [color, setColor] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [unlockPassword, setUnlockPassword] = useState("");
  const [intake, setIntake] = useState("");
  const [note, setNote] = useState("");
  // Ngày tiếp nhận: mặc định hôm nay (giờ Sài Gòn, qua todayYmd), cho sửa
  // về ngày quá khứ để ghi bù (hôm qua nhận máy mà quên ghi).
  const [intakeDate, setIntakeDate] = useState(todayYmd());
  const [laborFee, setLaborFee] = useState(0);
  const [warrantyMonths, setWarrantyMonths] = useState(3);
  const [warrantyTest7, setWarrantyTest7] = useState(false);

  // Danh sách linh kiện gắn vào phiếu (cả trong kho & ngoài kho)
  const [draftParts, setDraftParts] = useState<DraftPart[]>([]);
  const [partSourceTab, setPartSourceTab] = useState<"kho" | "ngoai">("kho");

  // Form thêm linh kiện TRONG KHO
  const [warehouseSearch, setWarehouseSearch] = useState("");
  const [selectedProdId, setSelectedProdId] = useState<string | null>(null);
  const [khoCost, setKhoCost] = useState(0);
  const [khoSale, setKhoSale] = useState(0);

  // Form thêm linh kiện NGOÀI KHO
  const [extName, setExtName] = useState("");
  const [extCost, setExtCost] = useState(0);
  const [extSale, setExtSale] = useState(0);
  // V12 (09/12, luật 01/12): tab thanh toán tự nhận khi mở form phiếu —
  // chỉ là chỉ dấu, không tạo dòng tiền khi lưu. Phiếu MỚI mặc định "đủ".
  const [payTab, setPayTab] = useState<"paid" | "unpaid">("paid");
  const [payTabPrepay, setPayTabPrepay] = useState(0);

  // Modal trả máy (chuyển sang da_tra)
  const [returnTarget, setReturnTarget] = useState<RepairTicket | null>(null);
  const [returnIntent, setReturnIntent] = useState<TicketPaymentIntent>("tien_mat");
  const [returnPaidNow, setReturnPaidNow] = useState(0);
  // N5b (07/12): ngày hẹn trả phần còn lại — chỉ có nghĩa khi trả máy còn
  // thiếu (trả 1 phần / ghi công nợ); server chỉ giữ dueDate khi đơn liên
  // kết còn nợ, thu đủ thì tự null. Mẫu ô nhập theo giỏ bán hàng
  // (sales.tsx: ô "Hạn trả nợ (YYYY-MM-DD, tùy chọn)").
  const [returnDueDate, setReturnDueDate] = useState("");

  // Modal thu thêm / trả trước phiếu
  const [payTarget, setPayTarget] = useState<RepairTicket | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tien_mat");

  // Modal hủy phiếu: chỉ ADMIN được mở; server vẫn kiểm tra quyền độc lập.
  const [cancelTarget, setCancelTarget] = useState<RepairTicket | null>(null);
  const [cancelAmount, setCancelAmount] = useState(0);
  const [cancelMethod, setCancelMethod] = useState<PaymentMethod>("tien_mat");
  const [cancelReason, setCancelReason] = useState("");
  // Phiếu chờ xác nhận Xóa hẳn (ConfirmModal). Trước đây dùng Alert.alert
  // nhưng Alert.alert là no-op trên web (react-native-web 0.21.4:
  // `static alert() {}`) nên bấm "Xóa phiếu" không hiện gì cả.
  const [deleteTarget, setDeleteTarget] = useState<RepairTicket | null>(null);

  // Toàn bộ linh kiện/pin/phụ kiện còn trong kho
  const warehouseParts = useMemo(() => {
    return (dataset?.products ?? [])
      .filter((p) => WAREHOUSE_PART_KINDS.has(p.kind) && p.qty > 0 && p.status !== "da_ban")
      .filter((p) => matchesSearch(`${p.name} ${p.sku} ${p.model} ${PRODUCT_KIND_LABELS[p.kind]}`, warehouseSearch))
      .slice()
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "vi"));
  }, [dataset?.products, warehouseSearch]);

  const selectedWarehouseProduct: Product | null = useMemo(
    () => (dataset?.products ?? []).find((p) => p.id === selectedProdId) ?? null,
    [dataset?.products, selectedProdId],
  );

  const linkMap = useMemo(
    () => buildTicketOrderLinks(dataset?.orders ?? [], dataset?.tickets ?? []),
    [dataset?.orders, dataset?.tickets],
  );

  const tickets = useMemo(() => {
    return (dataset?.tickets ?? [])
      .filter((t) => (statusFilter === "all" ? true : t.status === statusFilter))
      .filter((t) =>
        matchesSearch(
          `${t.model} ${t.imei} ${t.customerName} ${t.customerPhone} ${t.intake} ${t.partsNote}`,
          query,
        ),
      )
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [dataset?.tickets, query, statusFilter]);

  // Thông tin phục vụ nút Xóa phiếu: đơn liên kết + có phải đơn thuần phiếu
  // + có dòng tiền trả trước trực tiếp không. Dùng chung cho thẻ phiếu và
  // modal xác nhận Xóa (tránh tính 2 nơi lệch nhau).
  const ticketDeleteInfo = (t: RepairTicket) => {
    const linkedOrder = (dataset?.orders ?? []).find(
      (order) =>
        order.id === t.linkedOrderId ||
        order.id === t.payOrderId ||
        order.linkedTicketId === t.id ||
        order.items.some((item) => item.ticketId === t.id),
    );
    const linkedOrderIsTicketOnly = Boolean(
      linkedOrder && linkedOrder.items.length > 0 && linkedOrder.items.every((item) => item.ticketId === t.id),
    );
    const hasDirectTicketCash = (dataset?.cash ?? []).some(
      (entry) => entry.ticketId === t.id && entry.orderId !== linkedOrder?.id,
    );
    return { linkedOrder, linkedOrderIsTicketOnly, hasDirectTicketCash };
  };
  const deleteInfo = deleteTarget ? ticketDeleteInfo(deleteTarget) : null;

  // Tổng kết tiền theo thời gian thực trên phiếu đang nhập
  const draftSummary = useMemo(() => {
    let khoCostTotal = 0;
    let ngoaiCostTotal = 0;
    let partsSaleTotal = 0;
    for (const p of draftParts) {
      if (p.src === "kho") khoCostTotal += p.cost;
      else ngoaiCostTotal += p.cost;
      partsSaleTotal += p.sale;
    }
    const costTotal = khoCostTotal + ngoaiCostTotal;
    const customerTotal = partsSaleTotal + laborFee;
    const expectedProfit = customerTotal - costTotal;
    return { khoCostTotal, ngoaiCostTotal, costTotal, partsSaleTotal, customerTotal, expectedProfit };
  }, [draftParts, laborFee]);

  function resetForm() {
    setEditingTicketId(null);
    setModel("");
    setImei("");
    setColor("");
    setCustomerName("");
    setCustomerPhone("");
    setUnlockPassword("");
    setIntake("");
    setNote("");
    setIntakeDate(todayYmd());
    setLaborFee(0);
    setWarrantyMonths(3);
    setWarrantyTest7(false);
    setDraftParts([]);
    setPartSourceTab("kho");
    setWarehouseSearch("");
    setSelectedProdId(null);
    setKhoCost(0);
    setKhoSale(0);
    setExtName("");
    setExtCost(0);
    setExtSale(0);
  }

  function openCreateModal() {
    resetForm();
    setPayTab("paid");
    setPayTabPrepay(0);
    setFormOpen(true);
  }

  function openEditModal(t: RepairTicket) {
    resetForm();
    // V12: tự nhận tab thanh toán từ trạng thái + số đã thu (luật 01/12).
    const sum = summarizeTicketPayment(t, dataset?.orders ?? [], dataset?.cash ?? [], linkMap);
    setPayTab(inferTicketPaymentTab(t, sum));
    setPayTabPrepay(sum.paidTotal);
    setEditingTicketId(t.id);
    setModel(t.model);
    setImei(t.imei || "");
    setColor(t.color || "");
    setCustomerName(t.customerName || "");
    setCustomerPhone(t.customerPhone || "");
    setUnlockPassword(t.unlockPassword || "");
    setIntake(t.intake || "");
    setNote(t.note || "");
    setIntakeDate(isYmd(t.date) ? t.date : todayYmd());
    setLaborFee(t.laborFee || 0);
    setWarrantyMonths(t.warrantyMonths || 0);
    setWarrantyTest7(Boolean(t.warrantyTest7));
    setDraftParts(
      (t.parts ?? []).map((p, idx) => {
        const isKho = isWarehousePart(p);
        const prod = p.productId ? (dataset?.products ?? []).find((x) => x.id === p.productId) : undefined;
        return {
          localKey: p.id || `edit_${idx}_${Date.now()}`,
          id: p.id,
          src: isKho ? "kho" : "ngoai",
          productId: isKho ? p.productId : null,
          productKind: prod?.kind,
          name: p.name,
          cost: p.cost,
          sale: p.sale,
        };
      }),
    );
    setFormOpen(true);
  }

  function handleSelectWarehouseProduct(prod: Product) {
    setSelectedProdId(prod.id);
    // Giá gốc lấy từ kho (08/12, việc 3): tab Trong kho chỉ còn pin +
    // linh kiện nên mọi món tới được đây đều lấy prod.cost thẳng; nhánh
    // phụ kiện cũ (SALES khoCost = 0 vì server lược cost phụ kiện) đã bỏ
    // cùng WAREHOUSE_PART_KINDS.
    setKhoCost(prod.cost);
    setKhoSale(prod.price);
  }

  function handleAddWarehousePart() {
    if (!selectedWarehouseProduct) {
      notify("error", "Vui lòng chọn một linh kiện trong kho trước khi thêm.");
      return;
    }
    if (isPinInventoryProduct(selectedWarehouseProduct)) {
      const hasPinAlready = draftParts.some((p) => {
        if (p.src !== "kho" || !p.productId) return false;
        const prod = (dataset?.products ?? []).find((x) => x.id === p.productId);
        return prod ? isPinInventoryProduct(prod) : false;
      });
      if (hasPinAlready) {
        notify("error", "Mỗi phiếu sửa chỉ được gắn tối đa 1 pin trong kho.");
        return;
      }
    }
    const alreadyCount = draftParts.filter((p) => p.productId === selectedWarehouseProduct.id).length;
    if (alreadyCount + 1 > selectedWarehouseProduct.qty) {
      notify("error", `"${selectedWarehouseProduct.name}" trong kho chỉ còn ${selectedWarehouseProduct.qty}.`);
      return;
    }
    setDraftParts((prev) => [
      ...prev,
      {
        localKey: `kho_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        src: "kho",
        productId: selectedWarehouseProduct.id,
        productKind: selectedWarehouseProduct.kind,
        name: selectedWarehouseProduct.name,
        cost: khoCost,
        sale: khoSale,
      },
    ]);
    setSelectedProdId(null);
    setKhoCost(0);
    setKhoSale(0);
  }

  function handleAddExternalPart() {
    const cleanName = extName.trim();
    if (!cleanName) {
      notify("error", "Vui lòng nhập tên linh kiện ngoài kho.");
      return;
    }
    // Việc 4 (08/12): giá thay (giá khách) bắt buộc — giữ luật cũ
    // "Thiếu giá khách"; giá gốc thì không bắt buộc (trống = 0đ).
    if (Math.max(0, toIntVnd(extSale)) <= 0) {
      notify("error", "Vui lòng nhập giá thay (giá tính khách) cho linh kiện ngoài kho.");
      return;
    }
    setDraftParts((prev) => [
      ...prev,
      {
        localKey: `ngoai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        src: "ngoai",
        productId: null,
        name: cleanName,
        cost: extCost,
        sale: extSale,
      },
    ]);
    setExtName("");
    setExtCost(0);
    setExtSale(0);
  }

  function updateDraftPartPrice(localKey: string, field: "cost" | "sale", val: number) {
    setDraftParts((prev) => prev.map((p) => (p.localKey === localKey ? { ...p, [field]: val } : p)));
  }

  function removeDraftPart(localKey: string) {
    setDraftParts((prev) => prev.filter((p) => p.localKey !== localKey));
  }

  async function handleSaveTicket() {
    if (!model.trim()) {
      notify("error", "Vui lòng nhập đời máy cần sửa.");
      return;
    }

    // Ngày tiếp nhận: để trống thì lấy hôm nay (như server mặc định);
    // ngày tương lai / sai định dạng thì chặn ngay trên giao diện.
    const intakeDateYmd = intakeDate.trim() || todayYmd();
    const intakeDateError = validateIntakeDate(intakeDateYmd);
    if (intakeDateError) {
      notify("error", intakeDateError);
      return;
    }

    // Nếu người dùng đã gõ dở linh kiện ngoài kho nhưng quên bấm "+ Thêm", tự nhắc hoặc tự gom vào
    const finalParts: TicketPart[] = draftParts.map((p) => ({
      id: p.id,
      name: p.name,
      cost: p.cost,
      sale: p.sale,
      productId: p.src === "kho" ? p.productId : null,
      src: p.src,
    }));
    if (extName.trim()) {
      finalParts.push({
        name: extName.trim(),
        cost: extCost,
        sale: extSale,
        productId: null,
        src: "ngoai",
      });
    }

    if (editingTicketId) {
      await updateTicket({
        ticketId: editingTicketId,
        model: model.trim(),
        imei: imei.trim(),
        color: color.trim(),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        unlockPassword: unlockPassword.trim(),
        intake: intake.trim(),
        note: note.trim(),
        date: intakeDateYmd,
        parts: finalParts,
        laborFee,
        warrantyMonths,
        warrantyTest7,
      });
    } else {
      await createTicket({
        model: model.trim(),
        imei: imei.trim(),
        color: color.trim(),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        unlockPassword: unlockPassword.trim(),
        intake: intake.trim(),
        note: note.trim(),
        date: intakeDateYmd,
        parts: finalParts,
        laborFee,
        warrantyMonths,
        warrantyTest7,
      });
    }
    setFormOpen(false);
    resetForm();
  }

  async function handleSaveAndAddAnother() {
    await handleSaveTicket();
    resetForm();
    setFormOpen(true);
  }

  return (
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={[styles.refreshStrip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "800" }}>Phiên bản ứng dụng</Text>
            <Text style={{ color: colors.muted, fontSize: 10, marginTop: 2 }}>Nhận bản mới nhất từ máy chủ</Text>
          </View>
          <RefreshLatestButton
            color={colors.primary}
            borderColor={colors.primary}
            backgroundColor={colors.primary + "12"}
            syncing={syncing}
            onNativeRefresh={refreshState}
          />
        </View>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.pageTitle, { color: colors.foreground }]}>Phiếu sửa chữa</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              Phân biệt rõ linh kiện trong kho (tự trừ tồn) và ngoài kho · Kèm giá gốc &amp; giá thay
            </Text>
          </View>
          {/* Quyền cũ POST /api/tickets (server.js:3358): nhân viên được
              tạo phiếu — nút Thêm phiếu hiện cho cả SALES lẫn ADMIN. */}
          <Pressable onPress={openCreateModal} style={[styles.primaryBtn, { backgroundColor: colors.primary }]}>
            <IconSymbol name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Thêm phiếu</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={openCreateModal}
          style={({ pressed }) => [
            styles.addTicketBanner,
            {
              backgroundColor: colors.primary,
              borderColor: colors.primary,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <IconSymbol name="plus" size={19} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={styles.addTicketBannerTitle}>+ THÊM PHIẾU TIẾP NHẬN</Text>
            <Text style={styles.addTicketBannerSub}>Nhập máy mới, khách hàng và linh kiện sửa chữa</Text>
          </View>
          <IconSymbol name="chevron.right" size={18} color="#FFFFFF" />
        </Pressable>

        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <IconSymbol name="magnifyingglass" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm đời máy, IMEI, khách, linh kiện, lỗi tiếp nhận..."
            placeholderTextColor={colors.muted}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable
            onPress={() => setStatusFilter("all")}
            style={[
              styles.chip,
              {
                backgroundColor: statusFilter === "all" ? colors.primary : colors.surface,
                borderColor: statusFilter === "all" ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: statusFilter === "all" ? "#FFFFFF" : colors.foreground }]}>
              Tất cả ({dataset?.tickets.length ?? 0})
            </Text>
          </Pressable>
          {TICKET_STATUS_LIST.map((st) => {
            const active = statusFilter === st;
            const cnt = (dataset?.tickets ?? []).filter((t) => t.status === st).length;
            return (
              <Pressable
                key={st}
                onPress={() => setStatusFilter(st)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? "#FFFFFF" : colors.foreground }]}>
                  {TICKET_STATUS_LABELS[st]} ({cnt})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.list}>
          {tickets.map((t) => {
            const sum = summarizeTicketPayment(t, dataset?.orders ?? [], dataset?.cash ?? [], linkMap);
            const { linkedOrder, linkedOrderIsTicketOnly, hasDirectTicketCash } = ticketDeleteInfo(t);
            // Quyền cũ DELETE /api/tickets/:id (server.js:3461 + hàm :2039):
            // nhân viên được xóa phiếu KHÔNG còn đơn liên kết (có đơn thì
            // server chặn 409); ADMIN xóa cả cụm đơn thuần phiếu theo LK3.
            const canDeleteTicket =
              t.status !== "cancelled" &&
              // 10/12 (kiem-truoc-dang-vc31-1012, điểm 3): phiếu đã phát sinh
              // giao dịch tiền thì ẩn "Xóa phiếu" — dùng Hủy phiếu + Hoàn
              // tiền để giữ lịch sử (server cũng chặn 409).
              !hasTicketMoneyTransaction(t, dataset?.orders ?? [], dataset?.cash ?? []) &&
              (isAdmin ? linkedOrderIsTicketOnly || !linkedOrder : !linkedOrder);
            const partsCost = ticketPartsCost(t.parts);
            const expectedProfit = t.price - partsCost;
            const nextStatusIdx = TICKET_STATUS_LIST.indexOf(t.status) + 1;
            const candidateStatus = nextStatusIdx < TICKET_STATUS_LIST.length ? TICKET_STATUS_LIST[nextStatusIdx] : null;
            const nextStatus = candidateStatus && candidateStatus !== "cancelled" ? candidateStatus : null;

            return (
              <View key={t.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.modelTitle, { color: colors.foreground }]}>{t.model}</Text>
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor:
                              t.status === "da_tra" ? colors.success + "20" : colors.primary + "18",
                            borderColor: t.status === "da_tra" ? colors.success : colors.primary,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: t.status === "da_tra" ? colors.success : colors.primary },
                          ]}
                        >
                          {ticketDisplayStatus(t)}
                        </Text>
                      </View>
                      {/* V13 (09/12): badge tiền vẽ từ summarizeTicketPayment. */}
                      {ticketPaymentBadge(sum) === "paid" ? (
                        <View style={[styles.badge, { backgroundColor: colors.success + "20", borderColor: colors.success }]}>
                          <Text style={[styles.badgeText, { color: colors.success }]}>Đã thanh toán</Text>
                        </View>
                      ) : ticketPaymentBadge(sum) === "partial" ? (
                        <View style={[styles.badge, { backgroundColor: colors.warning + "20", borderColor: colors.warning }]}>
                          <Text style={[styles.badgeText, { color: colors.warning }]}>Đã thu một phần</Text>
                        </View>
                      ) : ticketPaymentBadge(sum) === "unpaid" ? (
                        <View style={[styles.badge, { backgroundColor: colors.error + "1A", borderColor: colors.error }]}>
                          <Text style={[styles.badgeText, { color: colors.error }]}>Chưa thanh toán</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.subLine, { color: colors.muted }]}>
                      {t.customerName || "Khách lẻ"}
                      {t.customerPhone ? ` · ${t.customerPhone}` : ""}
                      {t.imei ? ` · IMEI ${t.imei}` : ""} · Nhận {formatDisplayDate(t.date)}
                    </Text>
                    {t.intake ? (
                      <Text style={[styles.intakeText, { color: colors.foreground }]}>Lỗi: {t.intake}</Text>
                    ) : null}
                  </View>

                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <Text style={[styles.priceText, { color: colors.foreground }]}>{formatVnd(t.price)}</Text>
                    {/* Luật cũ viewTicket: chỉ ẩn costTotal (tổng vốn
                        phiếu) ở scope ban — dòng Giá gốc/Lời này giữ
                        ADMIN-only; giá từng linh kiện hiện ở dưới cho cả 2. */}
                    {isAdmin ? (
                      <Text style={{ color: colors.muted, fontSize: 11 }}>
                        Giá gốc: {formatVnd(partsCost)} · Lời: {formatVnd(expectedProfit)}
                      </Text>
                    ) : null}
                    {/* V13 (09/12): "Đã thu đủ" chỉ khi total > 0 && balanceDue === 0;
                        phiếu hủy: "Đã hoàn X" nếu đã hoàn, "Chưa thu đồng nào" nếu chưa thu. */}
                    {t.status === "cancelled" ? (
                      toIntVnd(t.totalRefunded) > 0 ? (
                        <Text style={{ color: colors.warning, fontSize: 12, fontWeight: "700" }}>
                          Đã hoàn {formatVnd(toIntVnd(t.totalRefunded))}
                        </Text>
                      ) : sum.paidTotal > 0 ? (
                        <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>
                          Đã thu {formatVnd(sum.paidTotal)}
                        </Text>
                      ) : (
                        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "700" }}>Chưa thu đồng nào</Text>
                      )
                    ) : sum.balanceDue > 0 ? (
                      <Text style={{ color: colors.warning, fontSize: 12, fontWeight: "700" }}>
                        Còn thiếu {formatVnd(sum.balanceDue)}
                      </Text>
                    ) : sum.totalDue > 0 ? (
                      <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>Đã thu đủ</Text>
                    ) : null}
                  </View>
                </View>

                {/* Danh sách linh kiện phân biệt Trong kho / Ngoài kho kèm Giá gốc & Giá thay */}
                {t.parts && t.parts.length > 0 ? (
                  <View style={[styles.partsBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    {t.parts.map((p, idx) => {
                      const kho = isWarehousePart(p);
                      const partProfit = p.sale - p.cost;
                      return (
                        <View key={p.id || `${t.id}_p_${idx}`} style={styles.partRow}>
                          <View
                            style={[
                              styles.srcPill,
                              {
                                backgroundColor: kho ? colors.primary + "1A" : "#6366F11F",
                                borderColor: kho ? colors.primary : "#6366F1",
                              },
                            ]}
                          >
                            <Text style={{ color: kho ? colors.primary : "#6366F1", fontSize: 10, fontWeight: "800" }}>
                              {kho ? "TRONG KHO" : "NGOÀI KHO"}
                            </Text>
                          </View>
                          <Text style={{ flex: 1, color: colors.foreground, fontSize: 12, fontWeight: "600" }} numberOfLines={1}>
                            {p.name}
                          </Text>
                          <Text style={{ color: colors.muted, fontSize: 11, fontVariant: ["tabular-nums"] }}>
                            {/* Luật cũ viewTicket (server.js:793-803): giá
                                gốc + giá thay từng linh kiện phiếu giữ cho
                                cả 2 scope — SALES thấy "Gốc → Thay" như
                                ADMIN; chỉ chênh lời từng món giữ ADMIN. */}
                            Gốc {formatVnd(p.cost)} → Thay{" "}
                            <Text style={{ color: colors.foreground, fontWeight: "700" }}>{formatVnd(p.sale)}</Text>
                            {isAdmin ? (
                              <>
                                {" · "}
                                <Text style={{ color: partProfit >= 0 ? colors.success : colors.error, fontWeight: "700" }}>
                                  {partProfit >= 0 ? "+" : ""}
                                  {formatVnd(partProfit)}
                                </Text>
                              </>
                            ) : null}
                          </Text>
                        </View>
                      );
                    })}
                    {t.laborFee > 0 ? (
                      <View style={styles.partRow}>
                        <View style={[styles.srcPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                          <Text style={{ color: colors.muted, fontSize: 10, fontWeight: "700" }}>TIỀN CÔNG</Text>
                        </View>
                        <Text style={{ flex: 1, color: colors.muted, fontSize: 12 }}>Công sửa chữa</Text>
                        <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                          {formatVnd(t.laborFee)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : t.laborFee > 0 ? (
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Tiền công sửa chữa: {formatVnd(t.laborFee)}</Text>
                ) : null}

                <View style={styles.actionRow}>
                  {/* Quyền cũ PATCH /api/tickets/:id (server.js:3362): nhân
                      viên được sửa phiếu/linh kiện. */}
                  {t.status !== "da_tra" && t.status !== "cancelled" ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => openEditModal(t)}
                      style={[styles.actBtnOutline, { borderColor: colors.primary }]}
                    >
                      <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                        Sửa phiếu / Linh kiện
                      </Text>
                    </Pressable>
                  ) : null}

                  {/* Quyền cũ POST /api/tickets/:id/status (server.js:3376):
                      nhân viên được đổi trạng thái phiếu. */}
                  {nextStatus && nextStatus !== "da_tra" ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => updateTicketStatus({ ticketId: t.id, status: nextStatus })}
                      style={[styles.actBtnOutline, { borderColor: colors.foreground }]}
                    >
                      <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "700" }}>
                        Chuyển → {TICKET_STATUS_LABELS[nextStatus]}
                      </Text>
                    </Pressable>
                  ) : null}

                  {/* Quyền cũ trả máy (setTicketStatus, server.js:1959):
                      nhân viên được trả máy kèm thu tiền / ghi nợ. */}
                  {t.status !== "da_tra" && t.status !== "cancelled" ? (
                    <Pressable
                      onPress={() => {
                        setReturnTarget(t);
                        setReturnIntent("tien_mat");
                        setReturnPaidNow(sum.balanceDue);
                        setReturnDueDate("");
                      }}
                      style={[styles.actBtn, { backgroundColor: colors.primary }]}
                    >
                      <Text style={styles.actBtnWhite}>Trả máy & kết sổ</Text>
                    </Pressable>
                  ) : null}

                  {/* Vừa #1 (checker 07/12): phiếu đã trả máy mà còn nợ thì
                      LUÔN có đơn sống (N5b tạo đơn ở checkout) — bấm "Thu nợ"
                      ở đây gọi addTicketPayment thì server chặn (phiếu đang
                      gắn đơn trả một phần — thu ở Đơn hàng để không lệch
                      sổ). Đường thu đúng là Đơn hàng → "Thu nốt nợ" nên nút
                      này dẫn sang tab Đơn hàng thay vì mở modal thu phiếu.
                      linkMap chỉ chứa đơn SỐNG (buildTicketOrderLinks đã
                      nhả link đơn hủy/hoàn). Phiếu chưa trả máy giữ nguyên
                      nút "Khách trả trước" (chưa có đơn sống). */}
                  {sum.balanceDue > 0 && t.status !== "cancelled" ? (
                    t.status === "da_tra" && linkMap.get(t.id) ? (
                      <Pressable
                        onPress={() => router.push("/(tabs)/orders")}
                        style={[styles.actBtn, { backgroundColor: colors.success }]}
                      >
                        <Text style={styles.actBtnWhite}>Thu nốt nợ ở Đơn hàng</Text>
                      </Pressable>
                    ) : t.status === "da_tra" || isAdmin ? (
                      <Pressable
                        onPress={() => {
                          setPayTarget(t);
                          setPayAmt(sum.balanceDue);
                          setPayMethod("tien_mat");
                        }}
                        style={[styles.actBtn, { backgroundColor: colors.success }]}
                      >
                        <Text style={styles.actBtnWhite}>{t.status === "da_tra" ? "Thu nợ" : "Khách trả trước"}</Text>
                      </Pressable>
                    ) : null
                  ) : null}

                  {/* Hủy phiếu kèm hoàn tiền là đường mới sau 0749, server
                      cũ không có endpoint tương đương nên GIỮ ADMIN-only.
                      Đường hủy kiểu cũ của nhân viên là nút Xóa phiếu. */}
                  {isAdmin && t.status !== "cancelled" ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => {
                        setCancelTarget(t);
                        setCancelAmount(sum.paidTotal);
                        setCancelMethod("tien_mat");
                        setCancelReason("");
                      }}
                      style={[styles.actBtnOutline, { borderColor: colors.error }]}
                    >
                      <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Hủy phiếu</Text>
                    </Pressable>
                  ) : null}

                  {canDeleteTicket ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => setDeleteTarget(t)}
                      style={[styles.actBtnOutline, { borderColor: colors.error }]}
                    >
                      <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Xóa phiếu</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Modal Tiếp nhận mới / Sửa phiếu tiếp nhận */}
      <Modal visible={formOpen} transparent animationType="fade" onRequestClose={() => setFormOpen(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View style={[styles.modalCardWide, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.headerRow}>
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                  {editingTicketId ? "Chỉnh sửa phiếu & linh kiện" : "+ Thêm phiếu tiếp nhận sửa chữa"}
                </Text>
                <Pressable onPress={() => setFormOpen(false)} style={{ padding: 4 }}>
                  <IconSymbol name="xmark" size={20} color={colors.muted} />
                </Pressable>
              </View>

              {/* KHỐI 1: THÔNG TIN MÁY & KHÁCH */}
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>1. THÔNG TIN MÁY & KHÁCH HÀNG</Text>
              <TextInput
                value={model}
                onChangeText={setModel}
                placeholder="Đời máy (VD: iPhone 13 Pro Max) *"
                placeholderTextColor={colors.muted}
                style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
              />
              <View style={styles.twoCol}>
                <TextInput
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder="Tên khách hàng"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
                <TextInput
                  value={customerPhone}
                  onChangeText={setCustomerPhone}
                  placeholder="SĐT khách"
                  keyboardType="phone-pad"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
              </View>
              <View style={styles.twoCol}>
                <TextInput
                  value={imei}
                  onChangeText={setImei}
                  placeholder="IMEI / Serial"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
                <TextInput
                  value={unlockPassword}
                  onChangeText={setUnlockPassword}
                  placeholder="Mật khẩu mở máy"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
              </View>
              <TextInput
                value={intake}
                onChangeText={setIntake}
                placeholder="Tình trạng tiếp nhận / lỗi báo khách"
                placeholderTextColor={colors.muted}
                style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
              />
              {/* Ngày tiếp nhận: ô nhập ngày dạng text, cùng kiểu ô Hạn trả nợ
                  (YYYY-MM-DD) ở sales.tsx — app không có DatePicker native. */}
              <View>
                <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "700", marginBottom: 4 }}>
                  Ngày tiếp nhận
                </Text>
                <TextInput
                  value={intakeDate}
                  onChangeText={setIntakeDate}
                  placeholder="Ngày tiếp nhận (YYYY-MM-DD)"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
                {isYmd(intakeDate.trim()) ? (
                  <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>
                    Ngày ghi trên phiếu: {formatDisplayDate(intakeDate.trim())} · Chọn được ngày đã qua để ghi bù
                  </Text>
                ) : null}
              </View>

              {/* KHỐI 2: LINH KIỆN THAY THẾ — PHÂN BIỆT RÕ TRONG KHO & NGOÀI KHO */}
              <View style={[styles.sectionBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <Text style={[styles.sectionLabel, { color: colors.foreground }]}>
                  2. LINH KIỆN THAY THẾ (GIÁ GỐC + GIÁ THAY)
                </Text>

                {/* Tab chọn nguồn linh kiện */}
                <View style={styles.twoCol}>
                  <Pressable
                    onPress={() => setPartSourceTab("kho")}
                    style={[
                      styles.tabBtn,
                      {
                        backgroundColor: partSourceTab === "kho" ? colors.primary : colors.surface,
                        borderColor: partSourceTab === "kho" ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: partSourceTab === "kho" ? "#FFFFFF" : colors.foreground, fontSize: 12, fontWeight: "800" }}>
                      Linh kiện TRONG KHO
                    </Text>
                    <Text style={{ color: partSourceTab === "kho" ? "#FFE4D6" : colors.muted, fontSize: 10 }}>
                      Tự trừ tồn kho khi trả máy
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPartSourceTab("ngoai")}
                    style={[
                      styles.tabBtn,
                      {
                        backgroundColor: partSourceTab === "ngoai" ? "#6366F1" : colors.surface,
                        borderColor: partSourceTab === "ngoai" ? "#6366F1" : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: partSourceTab === "ngoai" ? "#FFFFFF" : colors.foreground, fontSize: 12, fontWeight: "800" }}>
                      Linh kiện NGOÀI KHO
                    </Text>
                    <Text style={{ color: partSourceTab === "ngoai" ? "#E0E7FF" : colors.muted, fontSize: 10 }}>
                      Mua ngoài · Không trừ tồn kho
                    </Text>
                  </Pressable>
                </View>

                {partSourceTab === "kho" ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      value={warehouseSearch}
                      onChangeText={setWarehouseSearch}
                      placeholder="Tìm pin, màn hình, linh kiện có trong kho..."
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                    />

                    {warehouseParts.length === 0 ? (
                      <Text style={{ color: colors.muted, fontSize: 12 }}>
                        Không có linh kiện/pin nào còn tồn kho phù hợp. Bạn có thể chuyển sang tab "Linh kiện NGOÀI KHO".
                      </Text>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {warehouseParts.slice(0, 24).map((prod) => {
                          const active = selectedProdId === prod.id;
                          return (
                            <Pressable
                              key={prod.id}
                              onPress={() => handleSelectWarehouseProduct(prod)}
                              style={[
                                styles.whChip,
                                {
                                  backgroundColor: active ? colors.primary : colors.surface,
                                  borderColor: active ? colors.primary : colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={{ color: active ? "#FFFFFF" : colors.foreground, fontSize: 12, fontWeight: "700" }}
                                numberOfLines={1}
                              >
                                {prod.name}
                              </Text>
                              <Text style={{ color: active ? "#FFE4D6" : colors.muted, fontSize: 10 }}>
                                Tồn {prod.qty}
                                {/* Giá gốc lấy từ kho hiện với cả SALES
                                    (luật cũ server.js:762-767, chỉ pin/
                                    linh_kien); tab này giờ chỉ còn 2 loại
                                    đó nên hiện thẳng, không còn nhánh phụ kiện. */}
                                {` · Gốc ${formatVnd(prod.cost)}`}
                                {` · Bán ${formatVnd(prod.price)}`}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    )}

                    {selectedWarehouseProduct ? (
                      <View style={[styles.addPartCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
                        <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>
                          Đã chọn kho: {selectedWarehouseProduct.name} (còn {selectedWarehouseProduct.qty})
                        </Text>
                        <View style={styles.twoCol}>
                          <View style={{ flex: 1 }}>
                            <MoneyInput label="Giá gốc (vốn kho)" value={khoCost} onChangeValue={setKhoCost} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <MoneyInput label="Giá thay (tính khách)" value={khoSale} onChangeValue={setKhoSale} />
                          </View>
                        </View>
                        <View style={styles.headerRow}>
                          <Text style={{ color: khoSale - khoCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                            Lời linh kiện: {formatVnd(khoSale - khoCost)}
                          </Text>
                          <Pressable
                            onPress={handleAddWarehousePart}
                            style={[styles.smallAddBtn, { backgroundColor: colors.primary }]}
                          >
                            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>+ Thêm từ kho</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View style={[styles.addPartCard, { backgroundColor: colors.surface, borderColor: "#6366F1" }]}>
                    <TextInput
                      value={extName}
                      onChangeText={setExtName}
                      placeholder="Tên linh kiện mua ngoài (VD: Màn OLED 13PM, IC nguồn...)"
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                    />
                    <View style={styles.twoCol}>
                      <View style={{ flex: 1 }}>
                        <MoneyInput
                          label="Giá gốc (nhập ngoài, không bắt buộc)"
                          value={extCost}
                          onChangeValue={setExtCost}
                          helperText="Để trống = 0đ, lời tính theo giá thay"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <MoneyInput label="Giá thay (tính khách)" value={extSale} onChangeValue={setExtSale} />
                      </View>
                    </View>
                    <View style={styles.headerRow}>
                      <Text style={{ color: extSale - extCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                        Lời linh kiện: {formatVnd(extSale - extCost)}
                      </Text>
                      <Pressable
                        onPress={handleAddExternalPart}
                        style={[styles.smallAddBtn, { backgroundColor: "#6366F1" }]}
                      >
                        <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>+ Thêm ngoài kho</Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                {/* Danh sách linh kiện đã thêm vào phiếu (chỉnh sửa trực tiếp Giá gốc & Giá thay) */}
                {draftParts.length > 0 ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "700" }}>
                      DANH SÁCH LINH KIỆN TRÊN PHIẾU ({draftParts.length}):
                    </Text>
                    {draftParts.map((part) => {
                      const kho = part.src === "kho";
                      const pProfit = part.sale - part.cost;
                      return (
                        <View
                          key={part.localKey}
                          style={[
                            styles.draftPartItem,
                            {
                              backgroundColor: colors.surface,
                              borderColor: kho ? colors.primary + "66" : "#6366F166",
                            },
                          ]}
                        >
                          <View style={styles.headerRow}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                              <View
                                style={[
                                  styles.srcPill,
                                  {
                                    backgroundColor: kho ? colors.primary + "1A" : "#6366F11F",
                                    borderColor: kho ? colors.primary : "#6366F1",
                                  },
                                ]}
                              >
                                <Text style={{ color: kho ? colors.primary : "#6366F1", fontSize: 10, fontWeight: "800" }}>
                                  {kho ? "TRONG KHO" : "NGOÀI KHO"}
                                </Text>
                              </View>
                              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>
                                {part.name}
                              </Text>
                            </View>
                            <Pressable onPress={() => removeDraftPart(part.localKey)} style={{ padding: 4 }}>
                              <IconSymbol name="trash.fill" size={16} color={colors.error} />
                            </Pressable>
                          </View>

                          <View style={styles.twoCol}>
                            <View style={{ flex: 1 }}>
                              <MoneyInput
                                label="Giá gốc"
                                value={part.cost}
                                onChangeValue={(v) => updateDraftPartPrice(part.localKey, "cost", v)}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <MoneyInput
                                label="Giá thay"
                                value={part.sale}
                                onChangeValue={(v) => updateDraftPartPrice(part.localKey, "sale", v)}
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

              {/* KHỐI 3: TIỀN CÔNG, BẢO HÀNH & TỔNG KẾT */}
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>3. TIỀN CÔNG & BẢO HÀNH</Text>
              <MoneyInput label="Tiền công sửa chữa" value={laborFee} onChangeValue={setLaborFee} />

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {WARRANTY_PRESETS.map((w) => {
                  const active = warrantyMonths === w.months && warrantyTest7 === w.test7;
                  return (
                    <Pressable
                      key={w.label}
                      onPress={() => {
                        setWarrantyMonths(w.months);
                        setWarrantyTest7(w.test7);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.foreground : colors.background,
                          borderColor: active ? colors.foreground : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: active ? colors.background : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                        {w.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Bảng tổng kết tiền theo thời gian thực */}
              <View style={[styles.summaryBox, { backgroundColor: "#1C2026" }]}>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tổng giá gốc linh kiện</Text>
                  <Text style={styles.sumVal}>{formatVnd(draftSummary.costTotal)}</Text>
                </View>
                <Text style={{ color: "#94A3B8", fontSize: 11 }}>
                  Trong kho: {formatVnd(draftSummary.khoCostTotal)} · Ngoài kho: {formatVnd(draftSummary.ngoaiCostTotal)}
                </Text>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tổng giá thay linh kiện</Text>
                  <Text style={styles.sumVal}>{formatVnd(draftSummary.partsSaleTotal)}</Text>
                </View>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tiền công thợ</Text>
                  <Text style={styles.sumVal}>{formatVnd(laborFee)}</Text>
                </View>
                <View style={[styles.sumDivider, { backgroundColor: "#334155" }]} />
                <View style={styles.sumRow}>
                  <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }}>TỔNG THU KHÁCH</Text>
                  <Text style={{ color: "#FDBA74", fontSize: 17, fontWeight: "900", fontVariant: ["tabular-nums"] }}>
                    {formatVnd(draftSummary.customerTotal)}
                  </Text>
                </View>
                <View style={styles.sumRow}>
                  <Text style={{ color: "#CBD5E1", fontSize: 12, fontWeight: "700" }}>LỜI DỰ KIẾN</Text>
                  <Text
                    style={{
                      color: draftSummary.expectedProfit >= 0 ? "#4ADE80" : "#F87171",
                      fontSize: 14,
                      fontWeight: "800",
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {formatVnd(draftSummary.expectedProfit)}
                  </Text>
                </View>
              </View>

              {/* KHỐI 4: THANH TOÁN (V12, 09/12 — luật 01/12: tab tự nhận khi mở
                  form; chỉ là chỉ dấu, không tạo dòng tiền khi lưu) */}
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>4. THANH TOÁN</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {(
                  [
                    ["unpaid", "Chưa thanh toán"],
                    ["paid", "Thanh toán đủ"],
                  ] as Array<["paid" | "unpaid", string]>
                ).map(([k, lbl]) => (
                  <Pressable
                    key={k}
                    onPress={() => setPayTab(k)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: payTab === k ? colors.foreground : colors.background,
                        borderColor: payTab === k ? colors.foreground : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: payTab === k ? colors.background : colors.foreground,
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      {lbl}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {editingTicketId ? (
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  Đã thu: {formatVnd(payTabPrepay)}
                  {payTab === "unpaid" && payTabPrepay > 0
                    ? ` (đã trả trước ${formatVnd(payTabPrepay)})`
                    : ""}
                  {payTab === "unpaid"
                    ? " · Còn thiếu sẽ thu lúc trả máy hoặc bằng nút Thu tiền."
                    : ""}
                </Text>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable onPress={() => setFormOpen(false)} style={[styles.mBtn, { borderColor: colors.border }]}>
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>Hủy</Text>
                </Pressable>
                <Pressable
                  disabled={syncing}
                  onPress={handleSaveTicket}
                  style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                    {editingTicketId ? "Cập nhật phiếu" : "Lưu phiếu"}
                  </Text>
                </Pressable>
                {!editingTicketId ? (
                  <Pressable
                    disabled={syncing}
                    onPress={handleSaveAndAddAnother}
                    style={[styles.mBtn, { backgroundColor: colors.success, borderColor: colors.success }]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Lưu & + phiếu khác</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal Trả máy */}
      <Modal visible={Boolean(returnTarget)} transparent animationType="fade" onRequestClose={() => setReturnTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Trả máy · {returnTarget?.model}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Chuyển sang Đã trả máy sẽ tự trừ tồn kho các linh kiện TRONG KHO gắn trong phiếu (không trừ linh kiện ngoài kho) và kích hoạt bảo hành.
            </Text>
            <View style={styles.twoCol}>
              {(
                [
                  ["tien_mat", "Tiền mặt"],
                  ["chuyen_khoan", "Chuyển khoản"],
                  ["cong_no", "Ghi công nợ"],
                ] as Array<[TicketPaymentIntent, string]>
              ).map(([k, lbl]) => (
                <Pressable
                  key={k}
                  onPress={() => setReturnIntent(k)}
                  style={[
                    styles.methodBtn,
                    {
                      backgroundColor: returnIntent === k ? colors.foreground : colors.background,
                      borderColor: returnIntent === k ? colors.foreground : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: returnIntent === k ? colors.background : colors.foreground,
                      fontSize: 12,
                      fontWeight: "700",
                    }}
                  >
                    {lbl}
                  </Text>
                </Pressable>
              ))}
            </View>
            {returnIntent !== "cong_no" ? (
              <MoneyInput label="Số tiền khách trả lúc nhận máy" value={returnPaidNow} onChangeValue={setReturnPaidNow} />
            ) : null}
            {returnTarget &&
            (returnIntent === "cong_no" ||
              returnPaidNow <
                summarizeTicketPayment(returnTarget, dataset?.orders ?? [], dataset?.cash ?? [], linkMap)
                  .balanceDue) ? (
              <TextInput
                value={returnDueDate}
                onChangeText={setReturnDueDate}
                placeholder="Hạn trả phần còn lại (YYYY-MM-DD, tùy chọn)"
                placeholderTextColor={colors.muted}
                style={[
                  styles.textInput,
                  { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
                ]}
              />
            ) : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setReturnTarget(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!returnTarget) return;
                  await updateTicketStatus({
                    ticketId: returnTarget.id,
                    status: "da_tra",
                    paymentIntent: returnIntent,
                    paidAmount: returnIntent === "cong_no" ? 0 : returnPaidNow,
                    // N5b: ngày hẹn chỉ có nghĩa khi còn thiếu — server tự
                    // null khi thu đủ; gửi rỗng thì null (không hẹn).
                    dueDate: returnDueDate.trim() ? returnDueDate.trim() : null,
                  });
                  setReturnTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Hoàn tất trả máy</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Thu nợ / Trả trước phiếu */}
      <Modal visible={Boolean(payTarget)} transparent animationType="fade" onRequestClose={() => setPayTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Thu tiền phiếu · {payTarget?.model}</Text>
            <MoneyInput label="Số tiền thu" value={payAmt} onChangeValue={setPayAmt} />
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[
                    styles.methodBtn,
                    {
                      backgroundColor: payMethod === m ? colors.foreground : colors.background,
                      borderColor: payMethod === m ? colors.foreground : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: payMethod === m ? colors.background : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setPayTarget(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing}
                onPress={async () => {
                  if (!payTarget) return;
                  await addTicketPayment({ ticketId: payTarget.id, amount: payAmt, method: payMethod });
                  setPayTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.success, borderColor: colors.success }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Xác nhận thu</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Hủy phiếu: phiếu còn đơn sống sẽ bị server chặn để tránh hoàn trùng. */}
      <Modal visible={Boolean(cancelTarget)} transparent animationType="fade" onRequestClose={() => setCancelTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Hủy phiếu · {cancelTarget?.model}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Nếu phiếu còn gắn đơn sống, hãy hủy đơn trước. Tiền đã thu được giữ nguyên dòng thu; số không hoàn là tiền tiệm giữ, không phải công nợ.
            </Text>
            <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>
              Đã thu: {formatVnd(cancelTarget ? summarizeTicketPayment(cancelTarget, dataset?.orders ?? [], dataset?.cash ?? [], linkMap).paidTotal : 0)} · Tiệm giữ sau hoàn: {formatVnd(Math.max(0, (cancelTarget ? summarizeTicketPayment(cancelTarget, dataset?.orders ?? [], dataset?.cash ?? [], linkMap).paidTotal : 0) - cancelAmount))}
            </Text>
            <MoneyInput
              label="Số tiền hoàn cho khách"
              value={cancelAmount}
              onChangeValue={(value) => {
                const maxCollected = cancelTarget ? summarizeTicketPayment(cancelTarget, dataset?.orders ?? [], dataset?.cash ?? [], linkMap).paidTotal : 0;
                setCancelAmount(Math.min(maxCollected, Math.max(0, value)));
              }}
              helperText="Có thể hoàn một phần; không được vượt số tiền đã thu."
            />
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setCancelMethod(m)}
                  style={[styles.methodBtn, { backgroundColor: cancelMethod === m ? colors.foreground : colors.background, borderColor: cancelMethod === m ? colors.foreground : colors.border }]}
                >
                  <Text style={{ color: cancelMethod === m ? colors.background : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="Lý do hủy phiếu (bắt buộc)..."
              placeholderTextColor={colors.muted}
              style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setCancelTarget(null)} style={[styles.mBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Quay lại</Text>
              </Pressable>
              <Pressable
                disabled={syncing || !cancelReason.trim()}
                onPress={async () => {
                  if (!cancelTarget || !cancelReason.trim()) return;
                  await cancelTicket({ ticketId: cancelTarget.id, refundAmount: cancelAmount, method: cancelMethod, reason: cancelReason.trim() });
                  setCancelTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.error, borderColor: colors.error, opacity: syncing || !cancelReason.trim() ? 0.5 : 1 }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Xác nhận hủy phiếu</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {/* Modal xác nhận Xóa phiếu (xóa hẳn cả cụm, LK3): dùng ConfirmModal
          (Modal thật, chạy được trên web) thay Alert.alert — Alert.alert là
          no-op trên web nên bản 23:49 bấm "Xóa phiếu" không hiện gì cả.
          Nhãn + nội dung phân biệt rõ với Hủy phiếu (hủy mềm, giữ audit). */}
      <ConfirmModal
        visible={Boolean(deleteTarget)}
        title={
          deleteInfo?.linkedOrderIsTicketOnly ? "Xóa phiếu và dữ liệu tự sinh?" : "Xóa phiếu nhập sai?"
        }
        message={
          deleteInfo?.linkedOrderIsTicketOnly
            ? "Phiếu này đã trả máy. Hệ thống sẽ xóa hẳn phiếu, đơn hàng tự sinh và các dòng sổ quỹ của đơn đó, đồng thời hoàn lại tồn kho linh kiện. Không xóa đơn có thêm hàng độc lập."
            : deleteInfo?.hasDirectTicketCash
              ? "Phiếu này đã có tiền trả trước. Hệ thống sẽ xóa hẳn phiếu và các dòng sổ quỹ trả trước của phiếu, đồng thời hoàn lại tồn kho linh kiện. Chỉ dùng cho phiếu ghi nhầm — tiền đã thu thật thì dùng Hủy phiếu + Hoàn tiền."
              : "Chỉ xóa phiếu chưa thu tiền, chưa liên kết đơn và chưa trả máy. Xóa hẳn là mất hẳn, không khôi phục được."
        }
        confirmLabel="Xóa cả cụm"
        destructive
        busy={syncing}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteTicket({ ticketId: deleteTarget.id });
          setDeleteTarget(null);
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 12 },
  containerWide: { maxWidth: 1120, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  refreshStrip: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 9 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 },
  pageTitle: { fontSize: 22, fontWeight: "800" },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 10 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  addTicketBanner: {
    minHeight: 58,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  addTicketBannerTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "900" },
  addTicketBannerSub: { color: "#FFE4D6", fontSize: 11, marginTop: 2 },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 42, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "600" },
  list: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  modelTitle: { fontSize: 15, fontWeight: "800" },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  subLine: { fontSize: 12, marginTop: 4 },
  intakeText: { fontSize: 13, marginTop: 4 },
  priceText: { fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"] },
  partsBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
  partRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  srcPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, borderWidth: 1 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actBtn: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 9 },
  actBtnOutline: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 9, borderWidth: 1 },
  actBtnWhite: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.65)", justifyContent: "center", padding: 14 },
  modalScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingVertical: 12 },
  modalCard: { width: "100%", maxWidth: 480, borderWidth: 1, borderRadius: 16, padding: 18, gap: 10 },
  modalCardWide: { width: "100%", maxWidth: 620, borderWidth: 1, borderRadius: 16, padding: 18, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  sectionLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4, marginTop: 2 },
  sectionBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  tabBtn: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, gap: 2 },
  whChip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, maxWidth: 230, gap: 2 },
  addPartCard: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  smallAddBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  draftPartItem: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  summaryBox: { borderRadius: 12, padding: 12, gap: 5 },
  sumRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sumLabel: { color: "#CBD5E1", fontSize: 12 },
  sumVal: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  sumDivider: { height: 1, marginVertical: 4 },
  twoCol: { flexDirection: "row", gap: 8 },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  methodBtn: { flex: 1, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 6 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
});
