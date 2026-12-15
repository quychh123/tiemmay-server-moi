import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from "react-native";
import { ConfirmModal } from "@/components/confirm-modal";
import { CounterModeToggle } from "@/components/counter-mode-toggle";
import { MoneyInput } from "@/components/money-input";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { RepairsFormNative, RepairsFormFooter } from "@/components/repairs-form-native";
import { RepairsFormWeb } from "@/components/repairs-form-web";
import { validateTicketDraft } from "@/components/repairs-form-summary";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useShowCost } from "@/lib/counter-mode";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { useStore, newIdemKey } from "@/lib/store-provider";
import {
  buildTicketOrderLinks,
  formatDisplayDate,
  formatVnd,
  hasTicketMoneyTransaction,
  inPeriodYmd,
  isYmd,
  matchesSearch,
  PRODUCT_KIND_LABELS,
  splitTicketPaidBefore,
  summarizeTicketPayment,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_LIST,
  ticketDisplayStatus,
  ticketMachines,
  ticketMachineTotals,
  ticketPartsCost,
  ticketPaymentBadge,
  todayYmd,
  toIntVnd,
  type CashEntry,
  type Order,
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
  slipDate: string; // ngày tiếp nhận ghi trên phiếu (13/12, Android) — mặc định = intakeDate
  parts: DraftPart[];
  laborFee: number;
  warrantyMonths: number;
  warrantyTest7: boolean;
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
    slipDate: todayYmd(),
    parts: [],
    laborFee: 0,
    // 13/12 fix cuộn (§3 prompt): BH mặc định "Không BH" — khớp luật đã chốt
    // "không mặc định tháng nào, anh chốt từng khách từng món" (trước đây
    // mặc định 3 tháng). Lúc SỬA phiếu vẫn load BH đã lưu, không đổi.
    warrantyMonths: 0,
    warrantyTest7: false,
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

// Số tiền modal Trả máy / Thu tiền phiếu (13/12, V1): tổng phiếu, đã thu
// trước, đã thu các lần trước, số lần này, tổng đã thu, còn phải thu —
// tính trực tiếp từ summarizeTicketPayment + splitTicketPaidBefore trên
// dataset live (không cache, không đoán).
function ticketPayPreview(
  ticket: RepairTicket,
  orders: readonly Order[],
  cash: readonly CashEntry[],
  linkMap: Map<string, string>,
  paidNowRaw: number,
): {
  totalDue: number;
  paidBefore: number;
  prepay: number;
  priorAfterReturn: number;
  paidNow: number;
  paidAfter: number;
  remainingAfter: number;
} {
  const sum = summarizeTicketPayment(ticket, orders, cash, linkMap);
  const split = splitTicketPaidBefore(ticket, orders, cash);
  const paidNow = Math.max(0, toIntVnd(paidNowRaw));
  const paidAfter = Math.min(sum.totalDue, sum.paidTotal + paidNow);
  return {
    totalDue: sum.totalDue,
    paidBefore: sum.paidTotal,
    prepay: split.prepay,
    priorAfterReturn: split.priorAfterReturn,
    paidNow,
    paidAfter,
    remainingAfter: Math.max(0, sum.totalDue - paidAfter),
  };
}

// Nhãn nút xác nhận modal Trả máy (13/12, V2): hiện số tiền thực thu.
function returnConfirmLabel(
  intent: TicketPaymentIntent,
  preview: { paidNow: number; remainingAfter: number },
): string {
  if (intent === "cong_no") return `Xác nhận ghi nợ ${formatVnd(preview.remainingAfter)} và trả máy`;
  if (preview.paidNow > 0) return `Xác nhận nhận ${formatVnd(preview.paidNow)} và trả máy`;
  return `Xác nhận trả máy · Còn nợ ${formatVnd(preview.remainingAfter)}`;
}

// Bảng tóm tắt tiền phiếu (13/12, V1+V7): 7 mục hiện đủ trong modal Trả máy
// và modal Thu tiền phiếu + bảng tổng từng máy khi phiếu có > 1 máy.
function TicketMoneySummary({
  ticket,
  orders,
  cash,
  linkMap,
  paidNow,
}: {
  ticket: RepairTicket;
  orders: readonly Order[];
  cash: readonly CashEntry[];
  linkMap: Map<string, string>;
  paidNow: number;
}) {
  const colors = useColors();
  const p = ticketPayPreview(ticket, orders, cash, linkMap, paidNow);
  const statusText =
    p.totalDue === 0 || p.remainingAfter === 0
      ? "Đã thanh toán đủ"
      : p.paidAfter > 0
        ? "Đã thu một phần"
        : "Chưa thanh toán";
  const machines = ticketMachines(ticket);
  const rows: Array<[string, string, boolean?]> = [
    ["Tổng phiếu", formatVnd(p.totalDue)],
    ["Đã thu trước", formatVnd(p.prepay)],
    ["Đã thu trong các lần trước", formatVnd(p.priorAfterReturn)],
    ["Số lần này", formatVnd(p.paidNow)],
    ["Tổng đã thu", formatVnd(p.paidAfter)],
    ["Còn phải thu", formatVnd(p.remainingAfter), true],
    ["Trạng thái", statusText],
  ];
  return (
    <View style={{ marginTop: 8, marginBottom: 4 }}>
      {rows.map(([label, value, strong]) => (
        <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
          <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
          <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: strong ? "800" : "700" }}>{value}</Text>
        </View>
      ))}
      {machines.length > 1 ? (
        <View style={{ marginTop: 8 }}>
          <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "700", marginBottom: 2 }}>Tổng từng máy</Text>
          {machines.map((m) => (
            <View key={m.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
              <Text style={{ color: colors.foreground, fontSize: 13 }}>{m.model || "Máy"}</Text>
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>
                {formatVnd(ticketMachineTotals(m).total)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function RepairsScreen() {
  const router = useRouter();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  // Form phiếu: Windows màn rộng giữ RepairsFormWeb; điện thoại (Android
  // native + web hẹp) dùng RepairsFormNative theo demo Android 14/12.
  const isWeb = Platform.OS === "web" && width >= 700;
  const isPhone = !isWeb;
  const { dataset, period, syncing, notify, refreshState, createTicket, updateTicket, updateTicketStatus, addTicketPayment, cancelTicket, deleteTicket } = useStore();
  // SALES xem phiếu nhưng KHÔNG thấy giá gốc/lời và không tạo/sửa/trả máy/
  // nhận trả trước (các mutation đó server chỉ cho ADMIN). Thu nợ phiếu đã
  // trả máy thì SALES được thu ở đây (phiếu mồ côi) hoặc tab Đơn hàng
  // (phiếu có đơn sống) — server chặn trả trước theo role. Xem _layout:
  // SALES có tab Sửa chữa.
  const { isAdmin } = useIsAdmin();
  // Đợt v2.0 (chế độ quầy): dòng Giá gốc/Lời gate bằng showCost.
  const showCost = useShowCost();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TicketStatus>("all");

  // Modal tạo mới / chỉnh sửa phiếu tiếp nhận (12/12 phiếu nhiều máy:
  // 1 phiếu · 1 khách · nhiều máy; thông tin khách nhập 1 lần, mỗi máy
  // có state riêng — kể cả picker linh kiện kho/ngoài kho).
  const [formOpen, setFormOpen] = useState(false);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  // 13/12 fix lưu phiếu: lỗi validation hiện NGAY TRONG modal form (banner đỏ
  // ở footer/§4) — vì ToastBanner nằm ở cây màn hình, bị Modal form che mất
  // nên bấm Lưu khi dữ liệu sai trông như nút chết. null = không lỗi.
  const [formError, setFormError] = useState<string | null>(null);
  const [color, setColor] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [draftMachines, setDraftMachines] = useState<DraftMachine[]>([newDraftMachine(0)]);
  // Tab máy đang chọn ở form native (demo Android: tab ngang + 1 máy hiện).
  const [activeMachineIdx, setActiveMachineIdx] = useState(0);
  // Cuộn tới máy mới khi bấm "Thêm máy thứ N" (theo demo).
  const formScrollRef = useRef<ScrollViewInstance | null>(null);
  const machineYRef = useRef<Record<string, number>>({});

  // Modal trả máy (chuyển sang da_tra)
  const [returnTarget, setReturnTarget] = useState<RepairTicket | null>(null);
  const [returnIntent, setReturnIntent] = useState<TicketPaymentIntent>("tien_mat");
  const [returnPaidNow, setReturnPaidNow] = useState(0);
  // 13/12 (N2): key chống trả máy trùng — sinh lúc MỞ modal, giữ cho mọi
  // lần bấm Xác nhận trong cùng modal; đóng modal (thành công) thì bỏ.
  const [returnIdemKey, setReturnIdemKey] = useState("");
  // N5b (07/12): ngày hẹn trả phần còn lại — chỉ có nghĩa khi trả máy còn
  // thiếu (trả 1 phần / ghi công nợ); server chỉ giữ dueDate khi đơn liên
  // kết còn nợ, thu đủ thì tự null. Mẫu ô nhập theo giỏ bán hàng
  // (sales.tsx: ô "Hạn trả nợ (YYYY-MM-DD, tùy chọn)").
  const [returnDueDate, setReturnDueDate] = useState("");

  // Modal thu thêm / trả trước phiếu
  const [payTarget, setPayTarget] = useState<RepairTicket | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tien_mat");
  // 13/12 (N2): key chống thu trùng — sinh lúc MỞ modal, giữ cho mọi lần
  // bấm Xác nhận trong cùng modal; đóng modal (thành công) thì bỏ.
  const [payIdemKey, setPayIdemKey] = useState("");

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
      // Đợt v2.0 (lọc Tháng/Tuần): chỉ phiếu tiếp nhận trong kỳ đang chọn.
      .filter((t) => inPeriodYmd(t.date, period))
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
  }, [dataset?.tickets, period, query, statusFilter]);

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

  // Form native (demo Android): 2 nút "+ Thêm máy thứ 2/3" — thêm tới
  // đủ N máy rồi chuyển tab tới máy cuối; đủ rồi thì chỉ chuyển tab.
  function addMachineTo(target: number) {
    if (draftMachines.length >= target) {
      setActiveMachineIdx(target - 1);
      return;
    }
    const next = [...draftMachines];
    while (next.length < target) next.push(newDraftMachine(next.length));
    setDraftMachines(next);
    setActiveMachineIdx(next.length - 1);
  }

  function removeMachine(localKey: string) {
    if (draftMachines.length <= 1) {
      notify("error", "Phiếu cần có ít nhất một máy.");
      return;
    }
    const next = draftMachines.filter((m) => m.localKey !== localKey);
    setDraftMachines(next);
    setActiveMachineIdx((cur) => Math.min(cur, next.length - 1));
  }

  function resetForm() {
    setFormError(null);
    setActiveMachineIdx(0);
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
    setFormOpen(true);
  }

  // 13/12 fix lưu phiếu: đóng form thì xóa banner lỗi; sửa trường nào thì
  // xóa lỗi cũ (lỗi đó đã lỗi thời, lần bấm Lưu sau sẽ kiểm lại).
  const closeForm = () => {
    setFormError(null);
    setFormOpen(false);
  };
  const onEditCustomerName = (v: string) => {
    setFormError(null);
    setCustomerName(v);
  };
  const onEditCustomerPhone = (v: string) => {
    setFormError(null);
    setCustomerPhone(v);
  };
  const onEditMachine = (localKey: string, patch: Partial<DraftMachine>) => {
    setFormError(null);
    updateMachine(localKey, patch);
  };

  function openEditModal(t: RepairTicket) {
    resetForm();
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
        slipDate: isYmd(m.slipDate) ? m.slipDate : isYmd(m.date) ? m.date : todayYmd(),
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
    // 14/12 sửa NO-GO: bấm lại đúng món đang chọn thì BỎ CHỌN — lưu phiếu
    // chặn khi còn linh kiện kho chọn dở chưa thêm, phải có đường thoát
    // ngoài việc thêm rồi xóa.
    const machine = draftMachines.find((m) => m.localKey === machineKey);
    if (machine?.selectedProdId === prod.id) {
      updateMachine(machineKey, { selectedProdId: null, khoCost: 0, khoSale: 0 });
      return;
    }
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
    // Demo Android 14/12: giá tính không được thấp hơn giá vốn mua ngoài.
    if (toIntVnd(machine.extSale) < toIntVnd(machine.extCost)) {
      setFormError("Giá tính không được thấp hơn giá vốn linh kiện ngoài kho.");
      return;
    }
    setFormError(null);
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

  async function handleSaveTicket(): Promise<boolean> {
    // 12/12 phiếu nhiều máy: lưu bắt nhập đủ tên khách + model từng máy
    // (báo câu tiếng Việt, không mã thô). 13/12: SĐT khách KHÔNG bắt buộc
    // nữa; IMEI cũng không bắt buộc ở bất cứ đâu.
    // Lỗi hiện NGAY TRONG modal form (formError, banner đỏ ở footer/§4) —
    // notify/ToastBanner nằm ở cây màn hình, bị Modal form che nên bấm Lưu
    // khi dữ liệu sai trông như nút chết.
    const validationError = validateTicketDraft({ customerName, machines: draftMachines });
    if (validationError) {
      setFormError(validationError);
      return false;
    }

    // Ngày tiếp nhận từng máy: để trống thì lấy hôm nay (như server mặc
    // định); ngày đã kiểm ở validateTicketDraft, ở đây chỉ chuẩn hóa.
    const machines: Array<Omit<TicketMachine, "id"> & { id?: string }> = [];
    for (let i = 0; i < draftMachines.length; i++) {
      const m = draftMachines[i];
      const intakeDateYmd = m.intakeDate.trim() || todayYmd();
      // Ngày tiếp nhận trên phiếu (13/12, Android): trống thì lấy ngày
      // tiếp nhận.
      const slipDateYmd = m.slipDate.trim() || intakeDateYmd;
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
        slipDate: slipDateYmd,
        parts: finalParts,
        laborFee: m.laborFee,
        warrantyMonths: m.warrantyMonths,
        warrantyTest7: m.warrantyTest7,
      });
    }

    try {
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
    } catch (err) {
      // Lỗi server (vd hết tồn kho) cũng hiện trong form; runAction đã
      // notify (toast bị che sau modal) + rethrow nên mới tới được đây.
      setFormError(toVietnameseErrorMessage(err, "Không lưu được phiếu."));
      return false;
    }
    setFormError(null);
    setFormOpen(false);
    resetForm();
    return true;
  }

  async function handleSaveAndAddAnother(): Promise<boolean> {
    // 13/12 fix mất dữ liệu: trước đây reset + mở lại VÔ ĐIỀU KIỆN — lưu
    // fail (vd thiếu SĐT lúc còn bắt) thì phiếu chưa tạo mà form vẫn xóa
    // trắng, trông như đã lưu xong. Giờ chỉ reset/mở lại khi lưu THẬT SỰ
    // thành công.
    const ok = await handleSaveTicket();
    if (!ok) return false;
    resetForm();
    setFormOpen(true);
    return true;
  }

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        {/* Dọn sót cũ Android 14/12: thẻ Phiên bản/Cập nhật + Nhân viên
            quầy gom vào Hệ thống; điện thoại theo demo (thẻ Phiếu sửa
            chữa đầu màn). Windows giữ thẻ cũ. */}
        {!isPhone ? (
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
        ) : null}
        <View
          style={[
            styles.headerRow,
            isPhone && {
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 18,
              paddingHorizontal: 14,
              paddingVertical: 13,
            },
          ]}
        >
          <View style={{ flex: 1, minWidth: isPhone ? 170 : 0 }}>
            <Text style={[styles.pageTitle, { color: colors.foreground, fontSize: isPhone ? 15 : 22 }]}>Phiếu sửa chữa</Text>
            <Text style={{ color: colors.muted, fontSize: isPhone ? 11.5 : 12 }}>
              {isPhone
                ? "1 khách đem nhiều máy · Tách riêng từng máy"
                : "Phân biệt rõ linh kiện trong kho (tự trừ tồn) và ngoài kho · Kèm giá gốc & giá thay"}
            </Text>
          </View>
          {/* Quyền cũ POST /api/tickets (server.js:3358): nhân viên được
              tạo phiếu — nút Thêm phiếu hiện cho cả SALES lẫn ADMIN. */}
          {!isPhone ? <CounterModeToggle /> : null}
          <Pressable onPress={openCreateModal} style={[styles.primaryBtn, { backgroundColor: colors.primary }]}>
            <IconSymbol name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>{isPhone ? "+ Thêm phiếu" : "Thêm phiếu"}</Text>
          </Pressable>
        </View>

        {!isPhone ? (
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
        ) : null}

        {/* Đợt v2.0 (lọc Tháng/Tuần): phiếu lọc theo kỳ (ngày tiếp nhận). */}
        {!isPhone ? <PeriodBar /> : null}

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
                backgroundColor: statusFilter === "all" ? colors.selectedBg : colors.surface,
                borderColor: statusFilter === "all" ? colors.selectedBorder : colors.border,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: statusFilter === "all" ? colors.primary : colors.foreground }]}>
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
                    backgroundColor: active ? colors.selectedBg : colors.surface,
                    borderColor: active ? colors.selectedBorder : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.primary : colors.foreground }]}>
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
                    {showCost ? (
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
                                        backgroundColor: kho ? colors.primary + "1A" : colors.success + "1A",
                                        borderColor: kho ? colors.primary : colors.success,
                                      },
                                    ]}
                                  >
                                    <Text style={{ color: kho ? colors.primary : colors.success, fontSize: 10, fontWeight: "800" }}>
                                      {kho ? "TRONG KHO" : "NGOÀI KHO"}
                                    </Text>
                                  </View>
                                  <Text style={{ flex: 1, color: colors.foreground, fontSize: 12, fontWeight: "600" }} numberOfLines={1}>
                                    {p.name}
                                  </Text>
                                  <Text style={{ color: colors.muted, fontSize: 11, fontVariant: ["tabular-nums"] }}>
                                    Gốc {formatVnd(p.cost)} → Thay{" "}
                                    <Text style={{ color: colors.foreground, fontWeight: "700" }}>{formatVnd(p.sale)}</Text>
                                    {showCost ? (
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
                        // 13/12 (V3, spec #7): ô thu để TRỐNG — nhân viên
                        // nhập số tiền thật khách trả; không tự điền sẵn số
                        // còn thiếu. Key chống trả trùng sinh lúc mở modal.
                        setReturnPaidNow(0);
                        setReturnIdemKey(newIdemKey());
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
                          // 13/12 (V3, spec #7): ô thu để TRỐNG — nhân viên
                          // nhập số tiền thật; không tự điền sẵn số còn thiếu.
                          setPayAmt(0);
                          setPayIdemKey(newIdemKey());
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
      <Modal visible={formOpen} transparent animationType="fade" onRequestClose={closeForm}>
        <View style={styles.modalBackdrop}>
          {/* 13/12 fix cuộn §6: nhánh native tách khỏi nhánh web để footer
              (RepairsFormFooter) nằm NGOÀI ScrollView, cố định đáy màn hình
              form. Nhánh web giữ nguyên ScrollView + card cũ, không đụng. */}
          {isWeb ? (
            <ScrollView ref={formScrollRef} contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              <View
                style={[
                  styles.modalCardWide,
                  {
                    backgroundColor: colors.modalSurface,
                    borderColor: colors.border,
                    // Web (Windows, mẫu 2): modal rộng như demo (max-w-6xl).
                    maxWidth: 1120,
                  },
                ]}
              >
                <View style={styles.headerRow}>
                  <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                    {editingTicketId ? "Chỉnh sửa phiếu & linh kiện" : "+ Thêm phiếu tiếp nhận sửa chữa"}
                  </Text>
                  <Pressable onPress={closeForm} style={{ padding: 4 }}>
                    <IconSymbol name="xmark" size={20} color={colors.muted} />
                  </Pressable>
                </View>
                <RepairsFormWeb
                  colors={colors}
                  isWide={isWide}
                  syncing={syncing}
                  editingTicketId={editingTicketId}
                  formError={formError}
                  customerName={customerName}
                  customerPhone={customerPhone}
                  onCustomerName={onEditCustomerName}
                  onCustomerPhone={onEditCustomerPhone}
                  draftMachines={draftMachines}
                  warrantyPresets={WARRANTY_PRESETS}
                  machineYRef={machineYRef}
                  warehousePartsFor={warehousePartsFor}
                  selectedWarehouseProductFor={selectedWarehouseProductFor}
                  updateMachine={onEditMachine}
                  addMachine={addMachine}
                  removeMachine={removeMachine}
                  handleSelectWarehouseProduct={handleSelectWarehouseProduct}
                  handleAddWarehousePart={handleAddWarehousePart}
                  handleAddExternalPart={handleAddExternalPart}
                  updateDraftPartPrice={updateDraftPartPrice}
                  removeDraftPart={removeDraftPart}
                  handleSaveTicket={handleSaveTicket}
                  handleSaveAndAddAnother={handleSaveAndAddAnother}
                  onClose={closeForm}
                />
              </View>
            </ScrollView>
          ) : (
            <View
              style={[
                styles.modalCardWide,
                {
                  backgroundColor: colors.modalSurface,
                  borderColor: colors.border,
                  maxWidth: 620,
                  flex: 1,
                  alignSelf: "center",
                },
              ]}
            >
              <View style={styles.headerRow}>
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                  {editingTicketId ? "Chỉnh sửa phiếu & linh kiện" : "+ Thêm phiếu tiếp nhận sửa chữa"}
                </Text>
                <Pressable onPress={closeForm} style={{ padding: 4 }}>
                  <IconSymbol name="xmark" size={20} color={colors.muted} />
                </Pressable>
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
                <RepairsFormNative
                  colors={colors}
                  customerName={customerName}
                  customerPhone={customerPhone}
                  onCustomerName={onEditCustomerName}
                  onCustomerPhone={onEditCustomerPhone}
                  draftMachines={draftMachines}
                  warrantyPresets={WARRANTY_PRESETS}
                  activeMachineIdx={activeMachineIdx}
                  onActiveMachineIdx={setActiveMachineIdx}
                  warehousePartsFor={warehousePartsFor}
                  selectedWarehouseProductFor={selectedWarehouseProductFor}
                  updateMachine={onEditMachine}
                  addMachineTo={addMachineTo}
                  removeMachine={removeMachine}
                  handleSelectWarehouseProduct={handleSelectWarehouseProduct}
                  handleAddWarehousePart={handleAddWarehousePart}
                  handleAddExternalPart={handleAddExternalPart}
                  updateDraftPartPrice={updateDraftPartPrice}
                  removeDraftPart={removeDraftPart}
                />
              </ScrollView>
              <RepairsFormFooter
                colors={colors}
                syncing={syncing}
                editingTicketId={editingTicketId}
                formError={formError}
                draftMachines={draftMachines}
                handleSaveTicket={handleSaveTicket}
                handleSaveAndAddAnother={handleSaveAndAddAnother}
                onClose={closeForm}
              />
            </View>
          )}
        </View>
      </Modal>

      {/* Modal Trả máy */}
      <Modal visible={Boolean(returnTarget)} transparent animationType="fade" onRequestClose={() => setReturnTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Trả máy · {returnTarget?.model}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Chuyển sang Đã trả máy sẽ tự trừ tồn kho các linh kiện TRONG KHO gắn trong phiếu (không trừ linh kiện ngoài kho) và kích hoạt bảo hành.
            </Text>
            {returnTarget ? (
              <TicketMoneySummary
                ticket={returnTarget}
                orders={dataset?.orders ?? []}
                cash={dataset?.cash ?? []}
                linkMap={linkMap}
                paidNow={returnIntent === "cong_no" ? 0 : returnPaidNow}
              />
            ) : null}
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
                      backgroundColor: returnIntent === k ? colors.selectedBg : colors.background,
                      borderColor: returnIntent === k ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: returnIntent === k ? colors.primary : colors.foreground,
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
            ticketPayPreview(
              returnTarget,
              dataset?.orders ?? [],
              dataset?.cash ?? [],
              linkMap,
              returnIntent === "cong_no" ? 0 : returnPaidNow,
            ).remainingAfter > 0 ? (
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
                    // 13/12 (N2): key chống trả máy trùng sinh lúc mở modal.
                    idempotencyKey: returnIdemKey,
                  });
                  setReturnTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                  {returnTarget
                    ? returnConfirmLabel(
                        returnIntent,
                        ticketPayPreview(
                          returnTarget,
                          dataset?.orders ?? [],
                          dataset?.cash ?? [],
                          linkMap,
                          returnIntent === "cong_no" ? 0 : returnPaidNow,
                        ),
                      )
                    : "Hoàn tất trả máy"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Thu nợ / Trả trước phiếu */}
      <Modal visible={Boolean(payTarget)} transparent animationType="fade" onRequestClose={() => setPayTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Thu tiền phiếu · {payTarget?.model}</Text>
            {payTarget ? (
              <TicketMoneySummary
                ticket={payTarget}
                orders={dataset?.orders ?? []}
                cash={dataset?.cash ?? []}
                linkMap={linkMap}
                paidNow={payAmt}
              />
            ) : null}
            <MoneyInput label="Số tiền thu" value={payAmt} onChangeValue={setPayAmt} />
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[
                    styles.methodBtn,
                    {
                      backgroundColor: payMethod === m ? colors.selectedBg : colors.background,
                      borderColor: payMethod === m ? colors.selectedBorder : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: payMethod === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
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
                disabled={syncing || payAmt <= 0}
                onPress={async () => {
                  if (!payTarget) return;
                  await addTicketPayment({
                    ticketId: payTarget.id,
                    amount: payAmt,
                    method: payMethod,
                    // 13/12 (N2): key chống thu trùng sinh lúc mở modal.
                    idempotencyKey: payIdemKey,
                  });
                  setPayTarget(null);
                }}
                style={[styles.mBtn, { backgroundColor: colors.success, borderColor: colors.success }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                  {payAmt > 0 ? `Xác nhận thu ${formatVnd(payAmt)}` : "Xác nhận thu"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Hủy phiếu: phiếu còn đơn sống sẽ bị server chặn để tránh hoàn trùng. */}
      <Modal visible={Boolean(cancelTarget)} transparent animationType="fade" onRequestClose={() => setCancelTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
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
                  style={[styles.methodBtn, { backgroundColor: cancelMethod === m ? colors.selectedBg : colors.background, borderColor: cancelMethod === m ? colors.selectedBorder : colors.border }]}
                >
                  <Text style={{ color: cancelMethod === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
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
  container: { padding: 12, paddingBottom: 128, gap: 10 },
  containerWide: { width: "100%", paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48 },
  refreshStrip: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 9 },
  headerRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 },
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
  addTicketBannerSub: { color: "#FFFFFF", fontSize: 11, marginTop: 2 },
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
  sumLabel: { color: "rgba(255,255,255,0.72)", fontSize: 12 },
  sumVal: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  sumDivider: { height: 1, marginVertical: 4 },
  twoCol: { flexDirection: "row", gap: 8 },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  methodBtn: { flex: 1, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 6 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
});
