import { useRouter } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from "react-native";
import { ConfirmModal } from "@/components/confirm-modal";
import { MoneyInput } from "@/components/money-input";
import { ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { RepairsFormWeb } from "@/components/repairs-form-web";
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
  ticketMachines,
  ticketMachinesGrandTotals,
  ticketMachineTotals,
  ticketPartsCost,
  ticketPaymentBadge,
  todayYmd,
  toIntVnd,
  validateIntakeDate,
  type PaymentMethod,
  type Product,
  type RepairTicket,
  type TicketMachine,
  type TicketPart,
  type TicketPaymentIntent,
  type TicketStatus,
} from "@/shared/money-engine";

export interface DraftPart {
  localKey: string;
  id?: string;
  src: "kho" | "ngoai";
  productId: string | null;
  productKind?: string;
  name: string;
  cost: number; // Giá gốc (vốn nhập / vốn kho)
  sale: number; // Giá thay (giá tính khách)
}

// 12/12 phiếu nhiều máy (demo phiếu nhiều máy): 1 phiếu · 1 khách · nhiều
// máy độc lập. Mỗi máy có model/IMEI/mật khẩu/tình trạng/ngày nhận, linh
// kiện, tiền công, bảo hành và tổng tiền riêng — kể cả state picker kho/
// ngoài kho (mỗi máy tự chọn linh kiện riêng).
export interface DraftMachine {
  localKey: string;
  id?: string; // id máy trên server (khi sửa phiếu đã có machines)
  model: string;
  imei: string;
  unlockPassword: string;
  intake: string;
  intakeDate: string;
  parts: DraftPart[];
  laborFee: number;
  warrantyMonths: number;
  warrantyTest7: boolean;
  partSourceTab: "kho" | "ngoai";
  warehouseSearch: string;
  selectedProdId: string | null;
  khoCost: number;
  khoSale: number;
  extName: string;
  extCost: number;
  extSale: number;
}

function newDraftMachine(index: number): DraftMachine {
  return {
    localKey: `may_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    // Máy đầu mặc định "iPhone 13 Pro Max" (theo demo); máy sau để trống.
    model: index === 0 ? "iPhone 13 Pro Max" : "",
    imei: "",
    unlockPassword: "",
    intake: "",
    intakeDate: todayYmd(),
    parts: [],
    laborFee: 0,
    warrantyMonths: 3,
    warrantyTest7: false,
    partSourceTab: "kho",
    warehouseSearch: "",
    selectedProdId: null,
    khoCost: 0,
    khoSale: 0,
    extName: "",
    extCost: 0,
    extSale: 0,
  };
}

// Cường lực là hàng/dịch vụ bán nhanh, không phải linh kiện gắn vào phiếu sửa.
// Chỉ pin và linh kiện mới xuất hiện ở tab Trong kho (08/12, việc 3).
const WAREHOUSE_PART_KINDS = new Set(["pin", "linh_kien"]);
export const WARRANTY_PRESETS = [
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
  // Mẫu 2 tối — CHỈ WEB (Windows): form mới ở RepairsFormWeb; native giữ
  // nguyên form cũ bên dưới (cổng theo Platform.OS, mẫu index.tsx:41).
  const isWeb = Platform.OS === "web";
  const { dataset, syncing, notify, refreshState, createTicket, updateTicket, updateTicketStatus, addTicketPayment, cancelTicket, deleteTicket } = useStore();
  // SALES xem phiếu nhưng KHÔNG thấy giá gốc/lời và không tạo/sửa/trả máy/
  // nhận trả trước (các mutation đó server chỉ cho ADMIN). Thu nợ phiếu đã
  // trả máy thì SALES được thu ở đây (phiếu mồ côi) hoặc tab Đơn hàng
  // (phiếu có đơn sống) — server chặn trả trước theo role. Xem _layout:
  // SALES có tab Sửa chữa.
  const { isAdmin } = useIsAdmin();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TicketStatus>("all");

  // Modal tạo mới / chỉnh sửa phiếu tiếp nhận (12/12 phiếu nhiều máy:
  // 1 phiếu · 1 khách · nhiều máy; thông tin khách nhập 1 lần, mỗi máy
  // có state riêng — kể cả picker linh kiện kho/ngoài kho).
  const [formOpen, setFormOpen] = useState(false);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [color, setColor] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [draftMachines, setDraftMachines] = useState<DraftMachine[]>([newDraftMachine(0)]);
  // Cuộn tới máy mới khi bấm "Thêm máy thứ N" (theo demo).
  const formScrollRef = useRef<ScrollViewInstance | null>(null);
  const machineYRef = useRef<Record<string, number>>({});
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

  // Toàn bộ linh kiện/pin còn trong kho, lọc theo ô tìm của từng máy
  // (12/12 phiếu nhiều máy: mỗi máy có ô tìm riêng).
  const warehousePartsFor = (search: string) => {
    return (dataset?.products ?? [])
      .filter((p) => WAREHOUSE_PART_KINDS.has(p.kind) && p.qty > 0 && p.status !== "da_ban")
      .filter((p) => matchesSearch(`${p.name} ${p.sku} ${p.model} ${PRODUCT_KIND_LABELS[p.kind]}`, search))
      .slice()
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "vi"));
  };

  const selectedWarehouseProductFor = (m: DraftMachine): Product | null =>
    (dataset?.products ?? []).find((p) => p.id === m.selectedProdId) ?? null;

  const linkMap = useMemo(
    () => buildTicketOrderLinks(dataset?.orders ?? [], dataset?.tickets ?? []),
    [dataset?.orders, dataset?.tickets],
  );

  const tickets = useMemo(() => {
    return (dataset?.tickets ?? [])
      .filter((t) => (statusFilter === "all" ? true : t.status === statusFilter))
      .filter((t) =>
        // 12/12 phiếu nhiều máy: tìm khớp model/IMEI/lỗi của MỌI máy trong phiếu.
        matchesSearch(
          `${t.model} ${t.imei} ${t.customerName} ${t.customerPhone} ${t.intake} ${t.partsNote} ${ticketMachines(t)
            .map((m) => `${m.model} ${m.imei} ${m.intake}`)
            .join(" ")}`,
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

  // Tổng kết tiền theo thời gian thực trên phiếu đang nhập (12/12 phiếu
  // nhiều máy: tổng riêng từng máy + tổng toàn phiếu).
  const draftSummary = useMemo(() => {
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
    const expectedProfit = customerTotal - costTotal;
    return { perMachine, grand, khoCostTotal, ngoaiCostTotal, costTotal, partsSaleTotal: grand.partsSale, customerTotal, expectedProfit };
  }, [draftMachines]);

  function updateMachine(localKey: string, patch: Partial<DraftMachine>) {
    setDraftMachines((prev) => prev.map((m) => (m.localKey === localKey ? { ...m, ...patch } : m)));
  }

  function addMachine() {
    const next = newDraftMachine(draftMachines.length);
    setDraftMachines((prev) => [...prev, next]);
    // Tự cuộn tới máy mới (theo demo).
    setTimeout(() => {
      const y = machineYRef.current[next.localKey];
      if (y !== undefined) formScrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
    }, 120);
  }

  function removeMachine(localKey: string) {
    if (draftMachines.length <= 1) {
      notify("error", "Phiếu cần có ít nhất một máy.");
      return;
    }
    setDraftMachines((prev) => prev.filter((m) => m.localKey !== localKey));
  }

  function resetForm() {
    setEditingTicketId(null);
    setColor("");
    setCustomerName("");
    setCustomerPhone("");
    setNote("");
    // Máy đầu mặc định "iPhone 13 Pro Max" (theo demo).
    setDraftMachines([newDraftMachine(0)]);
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
    setColor(t.color || "");
    setCustomerName(t.customerName || "");
    setCustomerPhone(t.customerPhone || "");
    setNote(t.note || "");
    // 12/12 phiếu nhiều máy: nạp từng máy từ ticketMachines() — phiếu cũ
    // không có machines thì suy ra đúng 1 máy từ trường legacy.
    setDraftMachines(
      ticketMachines(t).map((m, idx) => ({
        localKey: m.id || `edit_${idx}_${Date.now()}`,
        id: m.id.startsWith("legacy_") ? undefined : m.id,
        model: m.model,
        imei: m.imei || "",
        unlockPassword: m.unlockPassword || "",
        intake: m.intake || "",
        intakeDate: isYmd(m.date) ? m.date : todayYmd(),
        parts: (m.parts ?? []).map((p, pIdx) => {
          const isKho = isWarehousePart(p);
          const prod = p.productId ? (dataset?.products ?? []).find((x) => x.id === p.productId) : undefined;
          return {
            localKey: p.id || `edit_${idx}_${pIdx}_${Date.now()}`,
            id: p.id,
            src: isKho ? "kho" : "ngoai",
            productId: isKho ? p.productId : null,
            productKind: prod?.kind,
            name: p.name,
            cost: p.cost,
            sale: p.sale,
          };
        }),
        laborFee: m.laborFee || 0,
        warrantyMonths: m.warrantyMonths || 0,
        warrantyTest7: Boolean(m.warrantyTest7),
        partSourceTab: "kho",
        warehouseSearch: "",
        selectedProdId: null,
        khoCost: 0,
        khoSale: 0,
        extName: "",
        extCost: 0,
        extSale: 0,
      })),
    );
    setFormOpen(true);
  }

  function handleSelectWarehouseProduct(machineKey: string, prod: Product) {
    updateMachine(machineKey, { selectedProdId: prod.id, khoCost: prod.cost, khoSale: prod.price });
  }

  function handleAddWarehousePart(machineKey: string) {
    const machine = draftMachines.find((m) => m.localKey === machineKey);
    if (!machine) return;
    const selectedWarehouseProduct = selectedWarehouseProductFor(machine);
    if (!selectedWarehouseProduct) {
      notify("error", "Vui lòng chọn một linh kiện trong kho trước khi thêm.");
      return;
    }
    if (isPinInventoryProduct(selectedWarehouseProduct)) {
      // Luật pin: tối đa 1 pin kho trên 1 PHIẾU — kiểm chéo mọi máy.
      const hasPinAlready = draftMachines.some((m) =>
        m.parts.some((p) => {
          if (p.src !== "kho" || !p.productId) return false;
          const prod = (dataset?.products ?? []).find((x) => x.id === p.productId);
          return prod ? isPinInventoryProduct(prod) : false;
        }),
      );
      if (hasPinAlready) {
        notify("error", "Mỗi phiếu sửa chỉ được gắn tối đa 1 pin trong kho.");
        return;
      }
    }
    // Tồn kho: đếm cùng món đã gắn trên MỌI máy của phiếu.
    const alreadyCount = draftMachines
      .flatMap((m) => m.parts)
      .filter((p) => p.productId === selectedWarehouseProduct.id).length;
    if (alreadyCount + 1 > selectedWarehouseProduct.qty) {
      notify("error", `"${selectedWarehouseProduct.name}" trong kho chỉ còn ${selectedWarehouseProduct.qty}.`);
      return;
    }
    updateMachine(machineKey, {
      parts: [
        ...machine.parts,
        {
          localKey: `kho_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          src: "kho",
          productId: selectedWarehouseProduct.id,
          productKind: selectedWarehouseProduct.kind,
          name: selectedWarehouseProduct.name,
          cost: machine.khoCost,
          sale: machine.khoSale,
        },
      ],
      selectedProdId: null,
      khoCost: 0,
      khoSale: 0,
    });
  }

  function handleAddExternalPart(machineKey: string) {
    const machine = draftMachines.find((m) => m.localKey === machineKey);
    if (!machine) return;
    const cleanName = machine.extName.trim();
    if (!cleanName) {
      notify("error", "Vui lòng nhập tên linh kiện ngoài kho.");
      return;
    }
    // Việc 4 (08/12): giá thay (giá khách) bắt buộc — giữ luật cũ
    // "Thiếu giá khách"; giá gốc thì không bắt buộc (trống = 0đ).
    if (Math.max(0, toIntVnd(machine.extSale)) <= 0) {
      notify("error", "Vui lòng nhập giá thay (giá tính khách) cho linh kiện ngoài kho.");
      return;
    }
    updateMachine(machineKey, {
      parts: [
        ...machine.parts,
        {
          localKey: `ngoai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          src: "ngoai",
          productId: null,
          name: cleanName,
          cost: machine.extCost,
          sale: machine.extSale,
        },
      ],
      extName: "",
      extCost: 0,
      extSale: 0,
    });
  }

  function updateDraftPartPrice(machineKey: string, localKey: string, field: "cost" | "sale", val: number) {
    setDraftMachines((prev) =>
      prev.map((m) =>
        m.localKey === machineKey
          ? { ...m, parts: m.parts.map((p) => (p.localKey === localKey ? { ...p, [field]: val } : p)) }
          : m,
      ),
    );
  }

  function removeDraftPart(machineKey: string, localKey: string) {
    setDraftMachines((prev) =>
      prev.map((m) =>
        m.localKey === machineKey ? { ...m, parts: m.parts.filter((p) => p.localKey !== localKey) } : m,
      ),
    );
  }

  async function handleSaveTicket() {
    // 12/12 phiếu nhiều máy: lưu bắt nhập đủ tên khách + SĐT + model từng
    // máy (báo câu tiếng Việt, không mã thô).
    if (!customerName.trim()) {
      notify("error", "Vui lòng nhập tên khách hàng.");
      return;
    }
    if (!customerPhone.trim()) {
      notify("error", "Vui lòng nhập số điện thoại khách hàng.");
      return;
    }
    for (let i = 0; i < draftMachines.length; i++) {
      if (!draftMachines[i].model.trim()) {
        notify("error", `Máy số ${i + 1}: vui lòng nhập đời máy.`);
        return;
      }
    }

    // Ngày tiếp nhận từng máy: để trống thì lấy hôm nay (như server mặc
    // định); ngày tương lai / sai định dạng thì chặn ngay trên giao diện.
    const machines: Array<Omit<TicketMachine, "id"> & { id?: string }> = [];
    for (let i = 0; i < draftMachines.length; i++) {
      const m = draftMachines[i];
      const intakeDateYmd = m.intakeDate.trim() || todayYmd();
      const intakeDateError = validateIntakeDate(intakeDateYmd);
      if (intakeDateError) {
        notify("error", `Máy số ${i + 1}: ${intakeDateError}`);
        return;
      }
      // Nếu người dùng đã gõ dở linh kiện ngoài kho nhưng quên bấm "+ Thêm",
      // tự gom vào máy đó.
      const finalParts: TicketPart[] = m.parts.map((p) => ({
        id: p.id,
        name: p.name,
        cost: p.cost,
        sale: p.sale,
        productId: p.src === "kho" ? p.productId : null,
        src: p.src,
      }));
      if (m.extName.trim()) {
        finalParts.push({
          name: m.extName.trim(),
          cost: m.extCost,
          sale: m.extSale,
          productId: null,
          src: "ngoai",
        });
      }
      machines.push({
        id: m.id,
        model: m.model.trim(),
        imei: m.imei.trim(),
        unlockPassword: m.unlockPassword.trim(),
        intake: m.intake.trim(),
        date: intakeDateYmd,
        parts: finalParts,
        laborFee: m.laborFee,
        warrantyMonths: m.warrantyMonths,
        warrantyTest7: m.warrantyTest7,
      });
    }

    if (editingTicketId) {
      await updateTicket({
        ticketId: editingTicketId,
        color: color.trim(),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        note: note.trim(),
        machines,
      });
    } else {
      await createTicket({
        color: color.trim(),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        note: note.trim(),
        machines,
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
            // 12/12 phiếu nhiều máy: số máy trên thẻ (phiếu cũ = 1 máy).
            const cardMachines = ticketMachines(t);
            const nextStatusIdx = TICKET_STATUS_LIST.indexOf(t.status) + 1;
            const candidateStatus = nextStatusIdx < TICKET_STATUS_LIST.length ? TICKET_STATUS_LIST[nextStatusIdx] : null;
            const nextStatus = candidateStatus && candidateStatus !== "cancelled" ? candidateStatus : null;

            return (
              <View key={t.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.modelTitle, { color: colors.foreground }]}>{t.model}</Text>
                      {cardMachines.length > 1 ? (
                        <View style={[styles.badge, { backgroundColor: colors.primary + "18", borderColor: colors.primary }]}>
                          <Text style={[styles.badgeText, { color: colors.primary }]}>{cardMachines.length} máy</Text>
                        </View>
                      ) : null}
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

                {/* Danh sách linh kiện phân biệt Trong kho / Ngoài kho kèm Giá gốc & Giá thay
                    — 12/12 phiếu nhiều máy: gom theo từng máy khi phiếu có >1 máy. */}
                {(() => {
                  const hasAnyPart = cardMachines.some((m) => m.parts.length > 0);
                  if (!hasAnyPart) {
                    return t.laborFee > 0 ? (
                      <Text style={{ color: colors.muted, fontSize: 12 }}>Tiền công sửa chữa: {formatVnd(t.laborFee)}</Text>
                    ) : null;
                  }
                  return (
                    <View style={[styles.partsBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                      {cardMachines.map((m, mi) => {
                        if (m.parts.length === 0 && m.laborFee <= 0) return null;
                        return (
                          <View key={m.id || `${t.id}_m_${mi}`} style={{ gap: 6 }}>
                            {cardMachines.length > 1 ? (
                              <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "800" }}>
                                Máy {mi + 1} · {m.model}
                                {m.imei ? ` · IMEI ${m.imei}` : ""}
                              </Text>
                            ) : null}
                            {m.parts.map((p, idx) => {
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
                            {m.laborFee > 0 ? (
                              <View style={styles.partRow}>
                                <View style={[styles.srcPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                  <Text style={{ color: colors.muted, fontSize: 10, fontWeight: "700" }}>TIỀN CÔNG</Text>
                                </View>
                                <Text style={{ flex: 1, color: colors.muted, fontSize: 12 }}>Công sửa chữa</Text>
                                <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                                  {formatVnd(m.laborFee)}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  );
                })()}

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
          <ScrollView ref={formScrollRef} contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View
              style={[
                styles.modalCardWide,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  // Web (Windows, mẫu 2): modal rộng như demo (max-w-6xl);
                  // native giữ 620 của style.
                  maxWidth: isWeb ? 1120 : 620,
                },
              ]}
            >
              <View style={styles.headerRow}>
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                  {editingTicketId ? "Chỉnh sửa phiếu & linh kiện" : "+ Thêm phiếu tiếp nhận sửa chữa"}
                </Text>
                <Pressable onPress={() => setFormOpen(false)} style={{ padding: 4 }}>
                  <IconSymbol name="xmark" size={20} color={colors.muted} />
                </Pressable>
              </View>

              {/* Mẫu 2 tối — CHỈ WEB (Windows): form mới; native giữ nguyên
                  toàn bộ JSX bên dưới (không thụt lề lại để diff chứng minh
                  native byte-identical). */}
              {isWeb ? (
                <RepairsFormWeb
                  colors={colors}
                  isWide={isWide}
                  syncing={syncing}
                  editingTicketId={editingTicketId}
                  customerName={customerName}
                  customerPhone={customerPhone}
                  onCustomerName={setCustomerName}
                  onCustomerPhone={setCustomerPhone}
                  draftMachines={draftMachines}
                  warrantyPresets={WARRANTY_PRESETS}
                  machineYRef={machineYRef}
                  warehousePartsFor={warehousePartsFor}
                  selectedWarehouseProductFor={selectedWarehouseProductFor}
                  updateMachine={updateMachine}
                  addMachine={addMachine}
                  removeMachine={removeMachine}
                  handleSelectWarehouseProduct={handleSelectWarehouseProduct}
                  handleAddWarehousePart={handleAddWarehousePart}
                  handleAddExternalPart={handleAddExternalPart}
                  updateDraftPartPrice={updateDraftPartPrice}
                  removeDraftPart={removeDraftPart}
                  handleSaveTicket={handleSaveTicket}
                  handleSaveAndAddAnother={handleSaveAndAddAnother}
                  onClose={() => setFormOpen(false)}
                />
              ) : (
                <>

              {/* §01 THÔNG TIN KHÁCH HÀNG — 12/12 phiếu nhiều máy: tên + SĐT
                  nhập 1 lần, không lặp lại trong từng máy (theo demo). */}
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>1. THÔNG TIN KHÁCH HÀNG</Text>
              <View style={styles.twoCol}>
                <TextInput
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder="Tên khách hàng *"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
                <TextInput
                  value={customerPhone}
                  onChangeText={setCustomerPhone}
                  placeholder="SĐT khách *"
                  keyboardType="phone-pad"
                  placeholderTextColor={colors.muted}
                  style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                />
              </View>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                Mã phiếu: {editingTicketId ?? "Tự sinh khi lưu"} · Tên và số điện thoại khách chỉ lưu một lần, không lặp lại trong từng máy.
              </Text>

              {/* 12/12 phiếu nhiều máy: mỗi máy là 1 khối riêng (model/IMEI/
                  mật khẩu/tình trạng/ngày nhận, linh kiện, tiền công, BH,
                  tổng riêng) — theo demo. */}
              {draftMachines.map((m, mi) => {
                const mSummary = draftSummary.perMachine.find((p) => p.localKey === m.localKey) ?? {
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
                    style={[styles.machineBlock, { borderColor: colors.border, backgroundColor: colors.background }]}
                  >
                    <View style={styles.headerRow}>
                      <Text style={[styles.sectionLabel, { color: colors.foreground }]}>{`02.${mi + 1} · THÔNG TIN MÁY & TÌNH TRẠNG TIẾP NHẬN`}</Text>
                      <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "700" }}>
                        Chi tiết riêng · {mi + 1}/{draftMachines.length}
                      </Text>
                      {draftMachines.length > 1 ? (
                        <Pressable onPress={() => removeMachine(m.localKey)} style={{ padding: 4 }}>
                          <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>Xóa máy</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <TextInput
                      value={m.model}
                      onChangeText={(v) => updateMachine(m.localKey, { model: v })}
                      placeholder="Đời máy (VD: iPhone 13 Pro Max) *"
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                    />
                    <View style={styles.twoCol}>
                      <TextInput
                        value={m.imei}
                        onChangeText={(v) => updateMachine(m.localKey, { imei: v })}
                        placeholder="IMEI / Serial"
                        placeholderTextColor={colors.muted}
                        style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                      />
                      <TextInput
                        value={m.unlockPassword}
                        onChangeText={(v) => updateMachine(m.localKey, { unlockPassword: v })}
                        placeholder="Mật khẩu mở máy"
                        placeholderTextColor={colors.muted}
                        style={[styles.textInput, { flex: 1, color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                      />
                    </View>
                    <TextInput
                      value={m.intake}
                      onChangeText={(v) => updateMachine(m.localKey, { intake: v })}
                      placeholder="Tình trạng tiếp nhận / lỗi báo khách"
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                    />
                    {/* Ngày tiếp nhận: ô nhập ngày dạng text, cùng kiểu ô Hạn trả nợ
                        (YYYY-MM-DD) ở sales.tsx — app không có DatePicker native. */}
                    <View>
                      <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "700", marginBottom: 4 }}>
                        Ngày tiếp nhận
                      </Text>
                      <TextInput
                        value={m.intakeDate}
                        onChangeText={(v) => updateMachine(m.localKey, { intakeDate: v })}
                        placeholder="Ngày tiếp nhận (YYYY-MM-DD)"
                        placeholderTextColor={colors.muted}
                        style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                      />
                      {isYmd(m.intakeDate.trim()) ? (
                        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>
                          Ngày ghi trên phiếu: {formatDisplayDate(m.intakeDate.trim())} · Chọn được ngày đã qua để ghi bù
                        </Text>
                      ) : null}
                    </View>

              {/* KHỐI 2: LINH KIỆN THAY THẾ — PHÂN BIỆT RÕ TRONG KHO & NGOÀI KHO */}
              <View style={[styles.sectionBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.sectionLabel, { color: colors.foreground }]}>
                  LINH KIỆN THAY THẾ (GIÁ GỐC + GIÁ THAY)
                </Text>

                {/* Tab chọn nguồn linh kiện */}
                <View style={styles.twoCol}>
                  <Pressable
                    onPress={() => updateMachine(m.localKey, { partSourceTab: "kho" })}
                    style={[
                      styles.tabBtn,
                      {
                        backgroundColor: m.partSourceTab === "kho" ? colors.primary : colors.surface,
                        borderColor: m.partSourceTab === "kho" ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: m.partSourceTab === "kho" ? "#FFFFFF" : colors.foreground, fontSize: 12, fontWeight: "800" }}>
                      Linh kiện TRONG KHO
                    </Text>
                    <Text style={{ color: m.partSourceTab === "kho" ? "#FFE4D6" : colors.muted, fontSize: 10 }}>
                      Tự trừ tồn kho khi trả máy
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => updateMachine(m.localKey, { partSourceTab: "ngoai" })}
                    style={[
                      styles.tabBtn,
                      {
                        backgroundColor: m.partSourceTab === "ngoai" ? "#6366F1" : colors.surface,
                        borderColor: m.partSourceTab === "ngoai" ? "#6366F1" : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: m.partSourceTab === "ngoai" ? "#FFFFFF" : colors.foreground, fontSize: 12, fontWeight: "800" }}>
                      Linh kiện NGOÀI KHO
                    </Text>
                    <Text style={{ color: m.partSourceTab === "ngoai" ? "#E0E7FF" : colors.muted, fontSize: 10 }}>
                      Mua ngoài · Không trừ tồn kho
                    </Text>
                  </Pressable>
                </View>

                {m.partSourceTab === "kho" ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      value={m.warehouseSearch}
                      onChangeText={(v) => updateMachine(m.localKey, { warehouseSearch: v })}
                      placeholder="Tìm pin, màn hình, linh kiện có trong kho..."
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.surface }]}
                    />

                    {mWarehouseParts.length === 0 ? (
                      <Text style={{ color: colors.muted, fontSize: 12 }}>
                        Không có linh kiện/pin nào còn tồn kho phù hợp. Bạn có thể chuyển sang tab "Linh kiện NGOÀI KHO".
                      </Text>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {mWarehouseParts.slice(0, 24).map((prod) => {
                          const active = m.selectedProdId === prod.id;
                          return (
                            <Pressable
                              key={prod.id}
                              onPress={() => handleSelectWarehouseProduct(m.localKey, prod)}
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

                    {mSelectedWarehouseProduct ? (
                      <View style={[styles.addPartCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
                        <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>
                          Đã chọn kho: {mSelectedWarehouseProduct.name} (còn {mSelectedWarehouseProduct.qty})
                        </Text>
                        <View style={styles.twoCol}>
                          <View style={{ flex: 1 }}>
                            <MoneyInput label="Giá gốc (vốn kho)" value={m.khoCost} onChangeValue={(v) => updateMachine(m.localKey, { khoCost: v })} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <MoneyInput label="Giá thay (tính khách)" value={m.khoSale} onChangeValue={(v) => updateMachine(m.localKey, { khoSale: v })} />
                          </View>
                        </View>
                        <View style={styles.headerRow}>
                          <Text style={{ color: m.khoSale - m.khoCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                            Lời linh kiện: {formatVnd(m.khoSale - m.khoCost)}
                          </Text>
                          <Pressable
                            onPress={() => handleAddWarehousePart(m.localKey)}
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
                      value={m.extName}
                      onChangeText={(v) => updateMachine(m.localKey, { extName: v })}
                      placeholder="Tên linh kiện mua ngoài (VD: Màn OLED 13PM, IC nguồn...)"
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                    />
                    <View style={styles.twoCol}>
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
                    <View style={styles.headerRow}>
                      <Text style={{ color: m.extSale - m.extCost >= 0 ? colors.success : colors.error, fontSize: 12, fontWeight: "700" }}>
                        Lời linh kiện: {formatVnd(m.extSale - m.extCost)}
                      </Text>
                      <Pressable
                        onPress={() => handleAddExternalPart(m.localKey)}
                        style={[styles.smallAddBtn, { backgroundColor: "#6366F1" }]}
                      >
                        <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>+ Thêm ngoài kho</Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                {/* Danh sách linh kiện đã thêm vào máy này (chỉnh sửa trực tiếp Giá gốc & Giá thay) */}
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
                            <Pressable onPress={() => removeDraftPart(m.localKey, part.localKey)} style={{ padding: 4 }}>
                              <IconSymbol name="trash.fill" size={16} color={colors.error} />
                            </Pressable>
                          </View>

                          <View style={styles.twoCol}>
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

              {/* TIỀN CÔNG & BẢO HÀNH của máy này */}
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>TIỀN CÔNG & BẢO HÀNH</Text>
              <MoneyInput label="Tiền công sửa chữa" value={m.laborFee} onChangeValue={(v) => updateMachine(m.localKey, { laborFee: v })} />

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {WARRANTY_PRESETS.map((w) => {
                  const active = m.warrantyMonths === w.months && m.warrantyTest7 === w.test7;
                  return (
                    <Pressable
                      key={w.label}
                      onPress={() => updateMachine(m.localKey, { warrantyMonths: w.months, warrantyTest7: w.test7 })}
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

              {/* Tổng tiền riêng của máy này */}
              <View style={[styles.summaryBox, { backgroundColor: "#1C2026" }]}>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tổng giá gốc linh kiện</Text>
                  <Text style={styles.sumVal}>{formatVnd(mSummary.partsCost)}</Text>
                </View>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tổng giá thay linh kiện</Text>
                  <Text style={styles.sumVal}>{formatVnd(mSummary.partsSale)}</Text>
                </View>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tiền công thợ</Text>
                  <Text style={styles.sumVal}>{formatVnd(m.laborFee)}</Text>
                </View>
                <View style={[styles.sumDivider, { backgroundColor: "#334155" }]} />
                <View style={styles.sumRow}>
                  <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }}>TỔNG TIỀN MÁY NÀY</Text>
                  <Text style={{ color: "#FDBA74", fontSize: 17, fontWeight: "900", fontVariant: ["tabular-nums"] }}>
                    {formatVnd(mSummary.total)}
                  </Text>
                </View>
              </View>
                  </View>
                );
              })}

              {/* Nút Thêm máy thứ N (theo demo) — bấm là tự cuộn tới máy mới */}
              <Pressable
                onPress={addMachine}
                style={[styles.addMachineBtn, { backgroundColor: colors.primary + "14", borderColor: colors.primary }]}
              >
                <View style={[styles.addMachineArrow, { backgroundColor: colors.primary }]}>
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

              {/* §03 TỔNG HỢP TOÀN PHIẾU (theo demo): số máy, tổng từng máy,
                  tổng giá gốc, TỔNG GIÁ TRỊ PHIẾU */}
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>3. TỔNG HỢP TOÀN PHIẾU</Text>
              <View style={[styles.summaryBox, { backgroundColor: "#1C2026" }]}>
                {draftMachines.map((dm, di) => {
                  const t = draftSummary.perMachine.find((p) => p.localKey === dm.localKey) ?? { total: 0 };
                  return (
                    <View key={dm.localKey} style={styles.sumRow}>
                      <Text style={styles.sumLabel}>
                        Máy {di + 1}
                        {dm.model.trim() ? ` · ${dm.model.trim()}` : ""}
                      </Text>
                      <Text style={styles.sumVal}>{formatVnd(t.total)}</Text>
                    </View>
                  );
                })}
                <Text style={{ color: "#94A3B8", fontSize: 11 }}>
                  Số máy: {draftSummary.grand.machineCount} · Trong kho: {formatVnd(draftSummary.khoCostTotal)} ·
                  Ngoài kho: {formatVnd(draftSummary.ngoaiCostTotal)}
                </Text>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tổng giá gốc linh kiện</Text>
                  <Text style={styles.sumVal}>{formatVnd(draftSummary.costTotal)}</Text>
                </View>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tổng giá thay linh kiện</Text>
                  <Text style={styles.sumVal}>{formatVnd(draftSummary.partsSaleTotal)}</Text>
                </View>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Tiền công thợ</Text>
                  <Text style={styles.sumVal}>{formatVnd(draftSummary.grand.laborFee)}</Text>
                </View>
                <View style={[styles.sumDivider, { backgroundColor: "#334155" }]} />
                <View style={styles.sumRow}>
                  <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }}>TỔNG GIÁ TRỊ PHIẾU</Text>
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
                </>
              )}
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
  // 12/12 phiếu nhiều máy: khối riêng từng máy trong form + nút thêm máy.
  machineBlock: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  addMachineBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderWidth: 1, borderRadius: 12, paddingVertical: 12 },
  addMachineArrow: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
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
