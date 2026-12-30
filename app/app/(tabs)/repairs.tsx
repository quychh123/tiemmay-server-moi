import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { GlassPressable as Pressable, StaggerRise } from "@/components/liquid-glass";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import { CountUp } from "@/components/dashboard-android";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Dimensions,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from "react-native";
import { ConfirmModal } from "@/components/confirm-modal";
import { MoneyInput } from "@/components/money-input";
import { PeriodBar, ToastBanner } from "@/components/period-bar";
import { RefreshLatestButton } from "@/components/refresh-latest-button";
import { RepairsFormNative, RepairsFormFooter } from "@/components/repairs-form-native";
import { RepairsFormWeb } from "@/components/repairs-form-web";
import { validateTicketDraft } from "@/components/repairs-form-summary";
import { ScreenContainer, useBottomInset, useTopInset } from "@/components/screen-container";
import { contentBottomPadding } from "@/lib/floating-nav";
import { SquircleIcon, type SquircleIconName } from "@/components/squircle-icon";
import { V45, V45Head, V45Icon } from "@/components/v45-ui";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useShowCost } from "@/lib/counter-mode";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { useStore, newIdemKey } from "@/lib/store-provider";
import { subscribeRobotPendingAction, takeRobotPendingAction } from "@/features/ai-bot/robot-draft-store";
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
  type PeriodFilter,
  type Product,
  type RepairTicket,
  type TicketMachine,
  type TicketPart,
  type TicketStatus,
} from "@/shared/money-engine";

// Demo Android 5.0 (15/12, anh chốt): tông kính tối + vàng cho điện thoại/
// màn hẹp; Windows màn rộng dùng V45 qua useColors().
const DEMO = {
  gold: "#0A7AFF",
  gold2: OBSIDIAN.secondary,
  text: "#0A0B0F",
  muted: "#5F646E",
  card: "#FFFFFF",
  cardSoft: "transparent",
  line: "rgba(110,155,200,0.45)",
  dark: "#0A0B0F",
};

// Windows V45: áo tối demo chỉ cho nhánh rộng
// (>=860, Bán hàng >=900) — nền gần đen, thẻ kính .055-.09 bo 20-24, viền
// .14, lens pill, tiền/badge màu, CTA vàng. Phone/màn hẹp giữ nguyên:
const BADGE_TONES = {
  blue: { bg: "#E4EFFD", fg: "#0A5FC2" },
  orange: { bg: "#FBEED3", fg: "#8A5A00" },
  green: { bg: "#D9F2E4", fg: "#14663F" },
  red: { bg: "#FBE7E3", fg: "#C2493E" },
  violet: { bg: "#E4EFFD", fg: "#0A5FC2" },
} as const;
type BadgeTone = keyof typeof BADGE_TONES;

// Thanh tiến độ gradient demo (blue -> gold): không thêm native module
// gradient (luật OTA 14/12) nên vẽ 16 đoạn màu nội suy, cắt theo % thật.
function GradientBar({ pct, height = 8 }: { pct: number; height?: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ height, borderRadius: 99, backgroundColor: "#E4EFFD", overflow: "hidden" }}>
      <View style={{ width: `${clamped}%`, height, backgroundColor: OBSIDIAN.blue }} />
    </View>
  );
}

export interface DraftPart {
  localKey: string;
  id?: string;
  src: "kho" | "ngoai" | "cho_khop";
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
    // 22/12 (anh chốt 16:54): tắt mặc định model máy — phiếu mới + thêm
    // máy đều trống, anh tự nhập tên/mã máy. Phiếu cũ sửa vẫn nạp model đã lưu.
    model: "",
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

// Số tiền modal Thu tiền phiếu/trả trước (13/12, V1; 22/12 trả máy đi qua giỏ): tổng phiếu, đã thu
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

// Bảng tóm tắt tiền phiếu (13/12, V1+V7): 7 mục hiện đủ trong modal Trả máy
// modal Thu tiền phiếu (trả trước) + bảng tổng từng máy khi phiếu có > 1 máy.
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
  const baseColors = useColors();
  const { width: summaryWidth } = useWindowDimensions();
  const colors = baseColors;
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

// Lọc danh sách phiếu Sửa chữa (Android + Windows cùng code này).
// 20/12 anh duyệt “Sửa để tìm phiếu không bị ẩn theo kỳ”: ô tìm có nội
// dung thì tìm TOÀN BỘ phiếu bất kể kỳ tháng/tuần/cả năm (phiếu O Sen
// nhận 30/11 phải thấy khi kỳ đang là tháng 12); ô tìm trống (kể cả chỉ
// khoảng trắng) thì giữ nguyên lọc theo kỳ như cũ. Chip trạng thái vẫn
// lọc tường minh trong cả hai trường hợp. Strip Đang xử lý/Chờ lấy máy/
// Nợ phiếu và số đếm chip không đổi (strip vốn toàn thời gian).
export function filterRepairTickets(
  allTickets: readonly RepairTicket[],
  period: PeriodFilter,
  query: string,
  statusFilter: "all" | TicketStatus | "dang_sua_group",
): RepairTicket[] {
  const searching = query.trim().length > 0;
  return allTickets
    .filter((t) => searching || inPeriodYmd(t.date, period))
    .filter((t) => statusFilter === "all" ? true : statusFilter === "dang_sua_group" ? ["dang_kiem_tra", "cho_linh_kien", "dang_sua"].includes(t.status) : t.status === statusFilter)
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
}

export default function RepairsScreen() {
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
  const router = useRouter();
  const bottomInset = useBottomInset();
  const topInset = useTopInset();
  const baseColors = useColors();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  // Form phiếu: Windows màn rộng giữ RepairsFormWeb; điện thoại (Android
  // native + web hẹp) dùng RepairsFormNative theo demo Android 14/12.
  const isWeb = Platform.OS === "web" && width >= 700;
  const isPhone = !isWeb;
  const colors = baseColors;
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
  const [statusFilter, setStatusFilter] = useState<"all" | TicketStatus | "dang_sua_group">("all");
  // 24/12: Huy/Xoa phieu la thao tac phu, thu sau nut ••• tren the (phone).
  const [expandedMoreId, setExpandedMoreId] = useState<string | null>(null);

  // Modal tạo mới / chỉnh sửa phiếu tiếp nhận (12/12 phiếu nhiều máy:
  // 1 phiếu · 1 khách · nhiều máy; thông tin khách nhập 1 lần, mỗi máy
  // có state riêng — kể cả picker linh kiện kho/ngoài kho).
  const [formOpen, setFormOpen] = useState(false);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [editingTicketRev, setEditingTicketRev] = useState<number | undefined>(undefined);
  // 13/12 fix lưu phiếu: lỗi validation hiện NGAY TRONG modal form (banner đỏ
  // ở footer/§4) — vì ToastBanner nằm ở cây màn hình, bị Modal form che mất
  // nên bấm Lưu khi dữ liệu sai trông như nút chết. null = không lỗi.
  const [formError, setFormError] = useState<string | null>(null);
  const [color, setColor] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [draftMachines, setDraftMachines] = useState<DraftMachine[]>([newDraftMachine(0)]);
  // 26/12: giảm giá phiếu hiện rõ trong form để anh tự sửa/xóa,
  // không còn state ẩn. Tạo mới mặc định 0, sửa phiếu nạp
  // discount đã lưu, lưu luôn gửi discount để server tính tổng sau giảm.
  const [ticketDiscount, setTicketDiscount] = useState(0);
  // Tab máy đang chọn ở form native (demo Android: tab ngang + 1 máy hiện).
  const [activeMachineIdx, setActiveMachineIdx] = useState(0);
  // Cuộn tới máy mới khi bấm "Thêm máy thứ N" (theo demo).
  const formScrollRef = useRef<ScrollViewInstance | null>(null);
  const machineYRef = useRef<Record<string, number>>({});


  // Modal thu thêm / trả trước phiếu
  const [payTarget, setPayTarget] = useState<RepairTicket | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  // 22/12 vong 2: khong mac dinh phuong thuc thu tra truoc — co thu thi
  // phai chon ro Tien mat/Chuyen khoan (luat da chot, moi mat hang).
  const [payMethod, setPayMethod] = useState<PaymentMethod | null>(null);
  const [payError, setPayError] = useState("");
  // 13/12 (N2): key chống thu trùng — sinh lúc MỞ modal, giữ cho mọi lần
  // bấm Xác nhận trong cùng modal; đóng modal (thành công) thì bỏ.
  const [payIdemKey, setPayIdemKey] = useState("");

  // Modal hủy phiếu: chỉ ADMIN được mở; server vẫn kiểm tra quyền độc lập.
  const [cancelTarget, setCancelTarget] = useState<RepairTicket | null>(null);
  const [cancelAmount, setCancelAmount] = useState(0);
  // 22/12 vong 2: khong mac dinh phuong thuc hoan khi huy phieu.
  const [cancelMethod, setCancelMethod] = useState<PaymentMethod | null>(null);
  const [cancelError, setCancelError] = useState("");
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

  // Demo 5.0 statusgrid: đếm thật theo đúng kỳ đang chọn (kỳ chung ở shell
  // AndroidPeriodBar, màn này không lặp thẻ kỳ trên điện thoại).
  const periodTickets = useMemo(
    () => (dataset?.tickets ?? []).filter((t) => inPeriodYmd(t.date, period)),
    [dataset?.tickets, period],
  );
  const statusGridCounts = {
    // "Đang sửa" gộp nhận máy/kiểm tra/đang sửa (chưa chờ linh kiện).
    dangSua: periodTickets.filter((t) =>
      ["nhan_may", "dang_kiem_tra", "dang_sua"].includes(t.status),
    ).length,
    choLinhKien: periodTickets.filter((t) => t.status === "cho_linh_kien").length,
    choTraMay: periodTickets.filter((t) => t.status === "sua_xong").length,
  };
  // Strip thong ke demo (vong 2): so that toan thoi gian — Dang xu ly
  // (nhan/kiem tra/dang sua/cho linh kien), Cho lay may (sua xong),
  // No phieu = phieu DA TRA MAY con no (luat no: chua tra chua phai no),
  // tinh bang summarizeTicketPayment san co, khong cong thuc moi.
  const repairStrip = useMemo(() => {
    const all = dataset?.tickets ?? [];
    return {
      processing: all.filter((t) =>
        ["nhan_may", "dang_kiem_tra", "dang_sua", "cho_linh_kien"].includes(t.status),
      ).length,
      waiting: all.filter((t) => t.status === "sua_xong").length,
      debt: all
        .filter((t) => t.status === "da_tra")
        .reduce(
          (sum, t) =>
            sum + summarizeTicketPayment(t, dataset?.orders ?? [], dataset?.cash ?? [], linkMap).balanceDue,
          0,
        ),
    };
  }, [dataset?.tickets, dataset?.orders, dataset?.cash, linkMap]);

  const tickets = useMemo(
    () => filterRepairTickets(dataset?.tickets ?? [], period, query, statusFilter),
    [dataset?.tickets, period, query, statusFilter],
  );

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
    setEditingTicketRev(undefined);
    setColor("");
    setCustomerName("");
    setCustomerPhone("");
    setNote("");
    setTicketDiscount(0);
    // 22/12: model trống, không mặc định mẫu (anh tự nhập tên/mã máy).
    setDraftMachines([newDraftMachine(0)]);
  }

  function openCreateModal() {
    resetForm();
    setFormOpen(true);
  }

  const searchParams = useLocalSearchParams<{ tao?: string }>();
  const taoHandled = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (searchParams.tao && taoHandled.current !== searchParams.tao) {
      taoHandled.current = searchParams.tao;
      openCreateModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.tao]);

  // Robot nội bộ 28/12: nháp phiếu điền vào form phiếu sẵn có, anh kiểm
  // rồi bấm Lưu mới tạo phiếu thật. Mọi linh kiện (kể cả nhiều món Chờ
  // khớp mã kho) đều điền đủ từng dòng, qty mở thành từng dòng part để
  // tổng form khớp tổng Robot; dòng chờ khớp mang src "cho_khop", chặn
  // lưu tới khi anh chọn mã kho (xóa dòng + thêm từ kho) hoặc bấm
  // "Xác nhận ngoài kho" từng dòng — không tự thành ngoài kho.
  const robotTicketHandledRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    const consume = () => {
      const action = takeRobotPendingAction("ticket");
      if (!action || action.draft.type !== "ticket" || robotTicketHandledRef.current.has(action.id)) return;
      robotTicketHandledRef.current.add(action.id);
      const t = action.draft.ticket;
      resetForm();
      setCustomerName(t.customerName);
      setCustomerPhone(t.customerPhone);
      setColor(t.color);
      setTicketDiscount(t.discount);
      const pendingParts = t.parts.filter((x) => x.where === "chờ khớp mã kho");
      const noteLines = [
        t.note,
        t.accessories.length ? `Phụ kiện đi kèm: ${t.accessories.join(", ")}` : "",
        t.expectedReturnDate ? `Hẹn trả: ${t.expectedReturnDate}` : "",
        t.paidBefore > 0 ? `Robot ghi trả trước ${t.paidBefore.toLocaleString("vi-VN")}đ — chưa ghi thu, thu trả trước sau khi lưu phiếu.` : "",
        ...t.parts.filter((x) => x.request || x.status).map((x) => `${x.name}${x.request ? ` · Yêu cầu thay: ${x.request}` : ""}${x.status ? ` · Trạng thái: ${x.status}` : ""}`),
        ...pendingParts.map((x) => `Chờ khớp mã kho: ${x.name} × ${x.qty} — ${showCost ? `gốc ${(x.cost ?? 0).toLocaleString("vi-VN")}đ, ` : ""}khách ${(x.sale ?? 0).toLocaleString("vi-VN")}đ/món — chọn mã kho hoặc xác nhận ngoài kho trước khi lưu/xuất kho.`),
      ].filter(Boolean);
      setNote(noteLines.join("\n"));
      const machine = newDraftMachine(0);
      machine.model = t.model;
      machine.imei = t.imei;
      machine.unlockPassword = t.passcode;
      machine.intake = [t.fault, t.condition].filter(Boolean).join(" · ");
      machine.laborFee = t.laborFee;
      machine.warrantyMonths = t.warrantyMonths;
      machine.warrantyTest7 = t.warrantyTest7;
      machine.parts = t.parts.flatMap((x, i) =>
        Array.from({ length: Math.max(1, Math.min(99, x.qty || 1)) }, (_unused, q) => ({
          localKey: `robot_part_${action.id}_${i}_${q}`,
          src: x.where === "trong kho" ? "kho" as const
            : x.where === "chờ khớp mã kho" ? "cho_khop" as const : "ngoai" as const,
          productId: x.where === "trong kho" ? x.productId : null,
          productKind: x.productId ? (dataset?.products ?? []).find((prod) => prod.id === x.productId)?.kind : undefined,
          name: x.name, cost: x.cost ?? 0, sale: x.sale ?? 0,
        })),
      );
      setDraftMachines([machine]);
      setActiveMachineIdx(0);
      setFormOpen(true);
      if (action.warnings.length) setFormError(`Robot điền nháp, anh kiểm: ${action.warnings.join(" ")}`);
      notify("success", "Robot đã điền nháp phiếu — anh kiểm rồi bấm Lưu phiếu.");
    };
    consume();
    return subscribeRobotPendingAction(consume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset]);

  // 25/12 ghost form phieu (video anh gui): Android adjustResize da co
  // cua so theo ban phim; KAV behavior height tru them lan nua + backdrop
  // justify center day sheet con header/thanh Luu giua man. Nay KAV
  // Android undefined (iOS padding), sheet neo dinh, ban phim mo/doi
  // so-chu thi cuon toi o dang nhap, mot sheet duy nhat khong ghost.
  React.useEffect(() => {
    if (!formOpen || Platform.OS === "web") return;
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      const focused: any = (TextInput as any).State?.currentlyFocusedInput?.();
      const scroller: any = formScrollRef.current;
      if (!focused?.measureLayout || !scroller) return;
      try {
        focused.measureLayout(scroller, (_x: number, y: number) => {
          scroller.scrollTo({ y: Math.max(0, y - 72), animated: true });
        }, () => {});
      } catch { /* o nhap ngoai scroll thi bo qua */ }
    });
    return () => sub.remove();
  }, [formOpen]);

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
    setEditingTicketRev(t.rev);
    setColor(t.color || "");
    setCustomerName(t.customerName || "");
    setCustomerPhone(t.customerPhone || "");
    setNote(t.note || "");
    setTicketDiscount(Math.max(0, Math.trunc(t.discount || 0)));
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
    // 20/12 (lỗi nặng 5): pin chưa giá bán không thêm được, không lấy
    // giá gốc thay; giá pin lấy từ kho, không gõ tay.
    if (isPinInventoryProduct(selectedWarehouseProduct) && toIntVnd(selectedWarehouseProduct.price) <= 0) {
      notify(
        "error",
        `Pin "${selectedWarehouseProduct.name}" chưa có giá bán trong kho, không thêm vào phiếu được. Hãy nhập giá bán pin ở Kho trước.`,
      );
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
          // Pin: giá gốc + giá khách lấy thẳng từ kho, bỏ qua ô gõ tay.
          cost: isPinInventoryProduct(selectedWarehouseProduct) ? selectedWarehouseProduct.cost : machine.khoCost,
          sale: isPinInventoryProduct(selectedWarehouseProduct) ? selectedWarehouseProduct.price : machine.khoSale,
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
    // Pin kho: giá lấy từ kho, không sửa tay sau khi đã thêm.
    const machine = draftMachines.find((m) => m.localKey === machineKey);
    const part = machine?.parts.find((x) => x.localKey === localKey);
    if (part?.productKind === "pin") return;
    setDraftMachines((prev) =>
      prev.map((m) =>
        m.localKey === machineKey
          ? { ...m, parts: m.parts.map((p) => (p.localKey === localKey ? { ...p, [field]: val } : p)) }
          : m,
      ),
    );
  }

  // Dòng Chờ khớp mã kho: anh chủ động xác nhận mới thành ngoài kho.
  function confirmPendingPart(machineKey: string, localKey: string) {
    setFormError(null);
    setDraftMachines((prev) =>
      prev.map((m) =>
        m.localKey === machineKey
          ? { ...m, parts: m.parts.map((p) => (p.localKey === localKey && p.src === "cho_khop" ? { ...p, src: "ngoai" as const } : p)) }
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
    const validationError = validateTicketDraft({ customerName, machines: draftMachines }, undefined, isWeb ? "iso" : "dmy");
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

    // Giảm giá không vượt tạm tính hiện tại của form (server chặn lại lần nữa).
    const formSubtotal = machines.reduce(
      (sum, m) => sum + m.parts.reduce((a, part) => a + Math.max(0, Math.trunc(part.sale || 0)), 0) + Math.max(0, Math.trunc(m.laborFee || 0)),
      0,
    );
    if (ticketDiscount < 0 || ticketDiscount > formSubtotal) {
      setFormError("Giảm giá lớn hơn tổng phiếu, không lưu được. Hãy sửa lại giảm giá trong form phiếu.");
      return false;
    }

    try {
      if (editingTicketId) {
        await updateTicket({
          ticketId: editingTicketId,
          discount: ticketDiscount,
          color: color.trim(),
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          note: note.trim(),
          machines,
          expectedRev: editingTicketRev,
        });
      } else {
        await createTicket({
          discount: ticketDiscount || undefined,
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

  const searchBoxEl = (
    <View
      style={[
        styles.searchBox,
        isWide && styles.searchBoxWide,
        isPhone
          ? { backgroundColor: OBSIDIAN.panel, borderColor: OBSIDIAN.rim, borderRadius: 999, height: 48, paddingHorizontal: 14 }
          : { backgroundColor: V45.inputBg, borderColor: V45.line, borderRadius: 10, height: 40, paddingHorizontal: 11, width: 340, maxWidth: "100%", minWidth: 220, flexShrink: 1 },
      ]}
    >
      {isPhone ? <SquircleIcon name="search" size={32} /> : <V45Icon name="search" size={16} color={V45.muted} />}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Tìm đời máy, IMEI, khách, linh kiện, lỗi tiếp nhận..."
        placeholderTextColor={isPhone ? "rgba(195,208,226,0.75)" : V45.muted2}
        style={[styles.searchInput, { color: isPhone ? DEMO.text : V45.text, backgroundColor: isWide ? "transparent" : undefined }]}
      />
    </View>
  );

  // The phieu dung chung phone/list/pipeline Windows: mot implementation
  // duy nhat cho moi nut/luat (sua/chuyen/tra may vao gio/thu/huy/xoa),
  // pipeline chi doi bo cuc cot, khong nhan doi ruot.
  const renderTicketCard = (t: RepairTicket, ti: number, inPipeline = false) => {
            const sum = summarizeTicketPayment(t, dataset?.orders ?? [], dataset?.cash ?? [], linkMap);
            const { linkedOrder, linkedOrderIsTicketOnly, hasDirectTicketCash } = ticketDeleteInfo(t);
            // 30/12 anh chốt: CHỈ ADMIN xóa phiếu (router
            // internalAdminProcedure + guard store). SALES không xóa
            // phiếu chưa thu/nợ/lịch sử; ADMIN xóa cả cụm đơn thuần
            // phiếu theo LK3 sau xác nhận.
            const canDeleteTicket =
              isAdmin &&
              t.status !== "cancelled" &&
              // 10/12 (kiem-truoc-dang-vc31-1012, điểm 3): phiếu đã phát sinh
              // giao dịch tiền thì ẩn "Xóa phiếu" — dùng Hủy phiếu + Hoàn
              // tiền để giữ lịch sử (server cũng chặn 409).
              !hasTicketMoneyTransaction(t, dataset?.orders ?? [], dataset?.cash ?? []) &&
              (linkedOrderIsTicketOnly || !linkedOrder);
            const partsCost = ticketPartsCost(t.parts);
            const expectedProfit = t.price - partsCost;
            // 12/12 phiếu nhiều máy: số máy trên thẻ (phiếu cũ = 1 máy).
            const cardMachines = ticketMachines(t);
            const nextStatusIdx = TICKET_STATUS_LIST.indexOf(t.status) + 1;
            const candidateStatus = nextStatusIdx < TICKET_STATUS_LIST.length ? TICKET_STATUS_LIST[nextStatusIdx] : null;
            const nextStatus = candidateStatus && candidateStatus !== "cancelled" ? candidateStatus : null;
            // Demo 5.0: badge/avatar màu theo trạng thái thật của phiếu.
            const statusTone: BadgeTone =
              t.status === "cancelled"
                ? "red"
                : t.status === "da_tra"
                  ? ticketDisplayStatus(t) === "Đang bảo hành"
                    ? "violet"
                    : "green"
                  : t.status === "sua_xong"
                    ? "green"
                    : t.status === "cho_linh_kien" || t.status === "dang_kiem_tra"
                      ? "orange"
                      : t.status === "nhan_may"
                        ? "violet"
                        : "blue";
            const avatarTone: BadgeTone =
              t.status === "cancelled" || (t.status === "da_tra" && sum.balanceDue > 0)
                ? "red"
                : t.status === "sua_xong" || t.status === "da_tra"
                  ? "green"
                  : t.status === "cho_linh_kien" || t.status === "nhan_may"
                    ? "violet"
                    : t.status === "dang_kiem_tra"
                      ? "orange"
                      : "blue";
            const avatarIcon: SquircleIconName = t.status === "cancelled" ? "x" : t.status === "da_tra" && sum.balanceDue > 0 ? "alert" : t.status === "sua_xong" || t.status === "da_tra" ? "wrench" : "phone";
            // Vong 3: the pipeline Windows gon kieu demo — 1 nut chinh
            // (Tra may cam / Thu no xanh) + nut ••• mo cac nut phu
            // (Sua/Chuyen/Tra truoc/Huy/Xoa giu nguyen luat + xac nhan).
            const pipeExpanded = !inPipeline || expandedMoreId === t.id;
            const paidPct =
              sum.totalDue > 0
                ? (sum.paidTotal / sum.totalDue) * 100
                : t.status === "da_tra" || t.status === "sua_xong"
                  ? 100
                  : 0;

            return (
              <StaggerRise active={staggerActive}
                key={t.id}
                index={6 + Math.min(ti, 8)}
                enabled
                motion={isPhone ? undefined : { ms: 420, stepMs: 45, shiftPx: 10 }}
                testID={`stagger-repairs-ticket-${ti}`}
                style={[
                  styles.card,
                  isWide && styles.cardWide,
                  isPhone
                    ? { backgroundColor: DEMO.card, borderColor: DEMO.line, borderRadius: 18, padding: 12, gap: 10 }
                    : inPipeline
                      ? { backgroundColor: "#26272F", borderColor: colors.border, borderRadius: 14, padding: 12, gap: 10 }
                      : { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={[styles.cardTop, inPipeline && { flexDirection: "column", gap: 6 }]}>
                  {isPhone ? <SquircleIcon name={avatarIcon} size={38} /> : null}
                  <View style={{ flex: 1, minWidth: 0, paddingRight: isPhone ? 42 : 0 }}>
                    <View style={styles.titleRow}>
                      <Text numberOfLines={2} style={[styles.modelTitle, { color: isPhone ? DEMO.text : colors.foreground, fontSize: isPhone ? 14 : 15 }]}>
                        {isPhone ? t.model : t.customerName || "Khách lẻ"}
                      </Text>
                      {cardMachines.length > 1 ? (
                        <View
                          style={[
                            styles.badge, isWide && styles.badgeWide,
                            isPhone
                              ? [styles.demoBadge, { backgroundColor: BADGE_TONES.violet.bg, borderColor: "transparent" }]
                              : { backgroundColor: colors.primary + "18", borderColor: colors.primary },
                          ]}
                        >
                          <Text style={[styles.badgeText, isPhone && styles.demoBadgeText, { color: isPhone ? BADGE_TONES.violet.fg : colors.primary }]}>
                            {cardMachines.length} máy
                          </Text>
                        </View>
                      ) : null}
                      <View
                        style={[
                          styles.badge, isWide && styles.badgeWide,
                          isPhone
                            ? [styles.demoBadge, { backgroundColor: BADGE_TONES[statusTone].bg, borderColor: "transparent" }]
                            : {
                                backgroundColor:
                                  t.status === "da_tra" ? colors.success + "20" : colors.primary + "18",
                                borderColor: t.status === "da_tra" ? colors.success : colors.primary,
                              },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            isPhone && styles.demoBadgeText,
                            {
                              color: isPhone
                                ? BADGE_TONES[statusTone].fg
                                : t.status === "da_tra"
                                  ? colors.success
                                  : colors.primary,
                            },
                          ]}
                        >
                          {ticketDisplayStatus(t)}
                        </Text>
                      </View>
                      {/* V13 (09/12): badge tiền vẽ từ summarizeTicketPayment. */}
                      {ticketPaymentBadge(sum) === "paid" ? (
                        <View
                          style={[
                            styles.badge, isWide && styles.badgeWide,
                            isPhone
                              ? [styles.demoBadge, { backgroundColor: BADGE_TONES.green.bg, borderColor: "transparent" }]
                              : { backgroundColor: colors.success + "20", borderColor: colors.success },
                          ]}
                        >
                          <Text style={[styles.badgeText, isPhone && styles.demoBadgeText, { color: isPhone ? BADGE_TONES.green.fg : colors.success }]}>
                            Đã thanh toán
                          </Text>
                        </View>
                      ) : ticketPaymentBadge(sum) === "partial" ? (
                        <View
                          style={[
                            styles.badge, isWide && styles.badgeWide,
                            isPhone
                              ? [styles.demoBadge, { backgroundColor: BADGE_TONES.orange.bg, borderColor: "transparent" }]
                              : { backgroundColor: colors.warning + "20", borderColor: colors.warning },
                          ]}
                        >
                          <Text style={[styles.badgeText, isPhone && styles.demoBadgeText, { color: isPhone ? BADGE_TONES.orange.fg : colors.warning }]}>
                            Đã thu một phần
                          </Text>
                        </View>
                      ) : ticketPaymentBadge(sum) === "unpaid" ? (
                        <View
                          style={[
                            styles.badge, isWide && styles.badgeWide,
                            isPhone
                              ? [styles.demoBadge, { backgroundColor: BADGE_TONES.red.bg, borderColor: "transparent" }]
                              : { backgroundColor: colors.error + "1A", borderColor: colors.error },
                          ]}
                        >
                          <Text style={[styles.badgeText, isPhone && styles.demoBadgeText, { color: isPhone ? BADGE_TONES.red.fg : colors.error }]}>
                            Chưa thanh toán
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {isPhone && ((isAdmin && t.status !== "cancelled") || canDeleteTicket) ? (
                      <Pressable
                        testID={`repair-more-${t.id}`}
                        accessibilityRole="button"
                        accessibilityLabel="Thao tác khác"
                        onPress={() => setExpandedMoreId((cur) => (cur === t.id ? null : t.id))}
                        style={{ position: "absolute", top: -6, right: -6, width: 48, height: 48, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: expandedMoreId === t.id ? OBSIDIAN.chip : "transparent" }}
                      >
                        <Text style={{ color: DEMO.muted, fontSize: 18, fontWeight: "800" }}>•••</Text>
                      </Pressable>
                    ) : null}
                    {inPipeline ? (
                      <>
                        <Text style={[styles.subLine, { color: colors.muted }]} numberOfLines={1}>{t.model}</Text>
                        <Text style={[styles.subLine, { color: colors.muted }]} numberOfLines={1}>
                          {t.customerPhone ? `${t.customerPhone} · ` : ""}Nhận {formatDisplayDate(t.date)}
                        </Text>
                      </>
                    ) : (
                      <Text style={[styles.subLine, { color: isPhone ? DEMO.muted : colors.muted }]} numberOfLines={isPhone ? undefined : 1}>
                        {isPhone ? `${t.customerName || "Khách lẻ"}${t.customerPhone ? ` · ${t.customerPhone}` : ""}${t.imei ? ` · IMEI ${t.imei}` : ""} · Nhận ${formatDisplayDate(t.date)}` : `${t.model}${t.customerPhone ? ` · ${t.customerPhone}` : ""} · Nhận ${formatDisplayDate(t.date)}`}
                      </Text>
                    )}
                    {t.intake ? (
                      <Text style={[styles.intakeText, { color: isPhone ? DEMO.text : colors.foreground }]}>Lỗi: {t.intake}</Text>
                    ) : null}
                  </View>

                  {!isPhone ? (
                  <View style={{ alignItems: inPipeline ? "flex-start" : "flex-end", gap: 2 }}>
                    <Text style={[styles.priceText, isWide && styles.priceTextWide, { color: colors.foreground }]}>{formatVnd(t.price)}</Text>
                    {/* Luật cũ viewTicket: chỉ ẩn costTotal (tổng vốn
                        phiếu) ở scope ban — dòng Giá gốc/Lời này giữ
                        ADMIN-only; giá từng linh kiện hiện ở dưới cho cả 2. */}
                    {showCost ? (
                      <Text style={{ color: colors.muted, fontSize: 11 }}>
                        Giá gốc: {formatVnd(partsCost)} · Lời dự kiến: {formatVnd(expectedProfit)}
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
                  ) : null}
                </View>

                {isPhone ? (
                  <>
                    <GradientBar pct={paidPct} />
                    <View style={styles.demoMoneyRow}>
                      <Text style={{ color: DEMO.muted, fontSize: 13 }}>
                        {t.status === "cancelled" && toIntVnd(t.totalRefunded) > 0
                          ? `Đã hoàn ${formatVnd(toIntVnd(t.totalRefunded))}`
                          : sum.paidTotal > 0
                            ? `Đã thu ${formatVnd(sum.paidTotal)}`
                            : "Chưa thu"}
                      </Text>
                      <Text
                        style={{
                          color:
                            t.status === "da_tra" && sum.balanceDue > 0 ? BADGE_TONES.red.fg : DEMO.text,
                          fontSize: 15,
                          fontWeight: "800",
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {t.status === "da_tra" && sum.balanceDue > 0
                          ? `Còn ${formatVnd(sum.balanceDue)}`
                          : formatVnd(t.price)}
                      </Text>
                    </View>
                    {showCost ? (
                      <Text style={{ color: DEMO.muted, fontSize: 11, textAlign: "right" }}>
                        Giá gốc: {formatVnd(partsCost)} · Lời dự kiến: {formatVnd(expectedProfit)}
                      </Text>
                    ) : null}
                  </>
                ) : null}

                {/* Danh sách linh kiện phân biệt Trong kho / Ngoài kho kèm Giá gốc & Giá thay
                    — 12/12 phiếu nhiều máy: gom theo từng máy khi phiếu có >1 máy. */}
                {isPhone || inPipeline ? null : (() => {
                  const hasAnyPart = cardMachines.some((m) => m.parts.length > 0);
                  if (!hasAnyPart) {
                    return t.laborFee > 0 ? (
                      <Text style={{ color: colors.muted, fontSize: 12 }}>Tiền công sửa chữa: {formatVnd(t.laborFee)}</Text>
                    ) : null;
                  }
                  return (
                    <View
                      style={[
                        styles.partsBox,
                        isPhone
                          ? { backgroundColor: DEMO.cardSoft, borderColor: DEMO.line, borderRadius: 16 }
                          : { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0, padding: 0 },
                      ]}
                    >
                      {cardMachines.map((m, mi) => {
                        if (m.parts.length === 0 && m.laborFee <= 0) return null;
                        return (
                          <View key={m.id || `${t.id}_m_${mi}`} style={{ gap: 6 }}>
                            {cardMachines.length > 1 ? (
                              <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontSize: 12, fontWeight: "800" }}>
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
                                  <Text style={{ flex: 1, color: isPhone ? DEMO.text : colors.foreground, fontSize: 12, fontWeight: "600" }} numberOfLines={1}>
                                    {p.name}
                                  </Text>
                                  <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: 11, fontVariant: ["tabular-nums"] }}>
                                    {showCost ? `Gốc ${formatVnd(p.cost)} → ` : ""}Thay{" "}
                                    <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontWeight: "700" }}>{formatVnd(p.sale)}</Text>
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
                  {t.status !== "da_tra" && t.status !== "cancelled" && pipeExpanded ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => openEditModal(t)}
                      style={[
                        styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                        isPhone
                          ? { borderColor: DEMO.line, backgroundColor: "transparent", borderRadius: 999 }
                          : { borderColor: "transparent", backgroundColor: "rgba(255,255,255,0.07)" },
                      ]}
                    >
                      <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontSize: 12, fontWeight: "700" }}>
                        Sửa phiếu / Linh kiện
                      </Text>
                    </Pressable>
                  ) : null}

                  {/* Quyền cũ POST /api/tickets/:id/status (server.js:3376):
                      nhân viên được đổi trạng thái phiếu. */}
                  {nextStatus && nextStatus !== "da_tra" && pipeExpanded ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => updateTicketStatus({ ticketId: t.id, status: nextStatus })}
                      style={[
                        styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                        isPhone
                          ? { borderColor: DEMO.line, backgroundColor: "transparent", borderRadius: 999 }
                          : { borderColor: "transparent", backgroundColor: "rgba(255,255,255,0.07)" },
                      ]}
                    >
                      <Text style={{ color: isPhone ? DEMO.text : colors.foreground, fontSize: 12, fontWeight: "700" }}>
                        Chuyển → {TICKET_STATUS_LABELS[nextStatus]}
                      </Text>
                    </Pressable>
                  ) : null}

                  {/* Quyền cũ trả máy (setTicketStatus, server.js:1959):
                      nhân viên được trả máy kèm thu tiền / ghi nợ. */}
                  {t.status !== "da_tra" && t.status !== "cancelled" ? (
                    <Pressable
                      onPress={() => {
                        // 22/12 (anh chốt): phiếu tới bước trả máy thì đưa
                        // vào GIỎ Bán nhanh, thanh toán tại giỏ bằng checkout
                        // sẵn có duy nhất — không modal thanh toán riêng.
                        // Chưa checkout thì phiếu chưa đổi trạng thái/chưa nợ.
                        router.navigate({
                          pathname: "/(tabs)/sales",
                          params: { returnTicketId: t.id, returnNonce: String(Date.now()) },
                        });
                      }}
                      style={[
                        styles.actBtn, isPhone && styles.obsidianBtnPhone,
                        isPhone
                          ? { backgroundColor: DEMO.gold, borderRadius: 999 }
                          : { backgroundColor: "#F2760A" },
                      ]}
                    >
                      <Text style={[styles.actBtnWhite, { color: isPhone ? "#FFFFFF" : "#2B1600" }]}>Trả máy & kết sổ</Text>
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
                        onPress={() => router.navigate("/(tabs)/orders")}
                        style={[
                          styles.actBtn, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { backgroundColor: BADGE_TONES.green.bg, borderRadius: 999 }
                            : { backgroundColor: "#164C39" },
                        ]}
                      >
                        <Text style={[styles.actBtnWhite, isPhone && { color: BADGE_TONES.green.fg }]}>
                          Thu nốt nợ ở Đơn hàng
                        </Text>
                      </Pressable>
                    ) : t.status === "da_tra" ? (
                      <Pressable
                        onPress={() =>
                          router.navigate({
                            pathname: "/(tabs)/sales",
                            params: { returnTicketId: t.id, returnNonce: String(Date.now()) },
                          })
                        }
                        style={[
                          styles.actBtn, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { backgroundColor: BADGE_TONES.green.bg, borderRadius: 999 }
                            : { backgroundColor: "#164C39" },
                        ]}
                      >
                        <Text style={[styles.actBtnWhite, isPhone && { color: BADGE_TONES.green.fg }]}>
                          Thu nợ
                        </Text>
                      </Pressable>
                    ) : isAdmin && pipeExpanded ? (
                      <Pressable
                        onPress={() => {
                          setPayTarget(t);
                          // 13/12 (V3, spec #7): ô thu để TRỐNG — nhân viên
                          // nhập số tiền thật; không tự điền sẵn số còn thiếu.
                          setPayAmt(0);
                          setPayIdemKey(newIdemKey());
                          setPayMethod(null);
                          setPayError("");
                        }}
                        style={[
                          styles.actBtn, isPhone && styles.obsidianBtnPhone,
                          isPhone
                            ? { backgroundColor: BADGE_TONES.green.bg, borderRadius: 999 }
                            : { backgroundColor: "#164C39" },
                        ]}
                      >
                        <Text style={[styles.actBtnWhite, isPhone && { color: BADGE_TONES.green.fg }]}>
                          {"Khách trả trước"}
                        </Text>
                      </Pressable>
                    ) : null
                  ) : null}

                  {/* Hủy phiếu kèm hoàn tiền là đường mới sau 0749, server
                      cũ không có endpoint tương đương nên GIỮ ADMIN-only.
                      Đường hủy kiểu cũ của nhân viên là nút Xóa phiếu. */}
                  {isAdmin && t.status !== "cancelled" && (!isPhone || expandedMoreId === t.id) && pipeExpanded ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => {
                        setCancelTarget(t);
                        setCancelAmount(sum.paidTotal);
                        setCancelMethod(null);
                        setCancelError("");
                        setCancelReason("");
                      }}
                      style={[
                        styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                        isPhone
                          ? { borderColor: DEMO.line, backgroundColor: "transparent", borderRadius: 999 }
                          : { borderColor: "transparent", backgroundColor: "rgba(255,92,92,0.14)" },
                      ]}
                    >
                      <Text style={{ color: isPhone ? BADGE_TONES.red.fg : "#FF8FB4", fontSize: 12, fontWeight: "700" }}>
                        Hủy phiếu
                      </Text>
                    </Pressable>
                  ) : null}

                  {canDeleteTicket && (!isPhone || expandedMoreId === t.id) && pipeExpanded ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => setDeleteTarget(t)}
                      style={[
                        styles.actBtnOutline, isPhone && styles.obsidianBtnPhone,
                        isPhone
                          ? { borderColor: DEMO.line, backgroundColor: "transparent", borderRadius: 999 }
                          : { borderColor: "transparent", backgroundColor: "rgba(255,92,92,0.14)" },
                      ]}
                    >
                      <Text style={{ color: isPhone ? BADGE_TONES.red.fg : "#FF8FB4", fontSize: 12, fontWeight: "700" }}>
                        Xóa phiếu
                      </Text>
                    </Pressable>
                  ) : null}
                  {inPipeline ? (
                    <Pressable
                      testID={`repair-pipeline-more-${t.id}`}
                      accessibilityRole="button"
                      accessibilityLabel="Thao tác khác"
                      onPress={() => setExpandedMoreId((cur) => (cur === t.id ? null : t.id))}
                      style={{ minWidth: 38, minHeight: 30, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: expandedMoreId === t.id ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)" }}
                    >
                      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "800" }}>•••</Text>
                    </Pressable>
                  ) : null}
                </View>
              </StaggerRise>
            );
          };

  // Pipeline Windows V45 (25/12 vong 2, demo .pipeline 4 cot): map
  // trang thai that vao 4 cot demo — Dang sua gom kiem tra/cho linh
  // kien/dang sua (badge tren the van ghi trang thai that), phieu huy
  // o muc rieng duoi pipeline nhu bang demo (giu the + nut day du).
  const pipelineCols: Array<{ key: string; label: string; color: string; statuses: TicketStatus[] }> = [
    { key: "moi", label: "Mới nhận", color: "#60A5FA", statuses: ["nhan_may"] },
    { key: "dang", label: "Đang sửa", color: "#F6A21E", statuses: ["dang_kiem_tra", "cho_linh_kien", "dang_sua"] },
    { key: "cho", label: "Sửa xong · chờ lấy", color: "#EC2C6D", statuses: ["sua_xong"] },
    { key: "tra", label: "Đã trả máy", color: "#2ECC85", statuses: ["da_tra"] },
  ];
  const cancelledTickets = tickets.filter((t) => t.status === "cancelled");

  return (
    <ScreenContainer edges={["left", "right"]}>
      <ToastBanner />
      <ScrollView
        style={isWide ? styles.scrollWide : { flex: 1, marginBottom: contentBottomPadding(bottomInset) - 12 }}
        contentContainerStyle={[
          styles.container,
          isWide && styles.containerWide,
          // Fix 15/12: padding đáy theo insets.bottom thật, vượt đỉnh nav nổi.
          !isWide && { paddingBottom: 16 },
          isPhone && { paddingHorizontal: 14, paddingTop: 6 },
        ]}
      >
        {/* Dọn sót cũ Android 14/12: thẻ Phiên bản/Cập nhật + Nhân viên
            quầy gom vào Hệ thống; điện thoại theo demo (thẻ Phiếu sửa
            chữa đầu màn). Windows giữ thẻ cũ. */}
        {!isPhone ? (
          <V45Head
            eyebrow="PHIẾU TIẾP NHẬN"
            title="Sửa chữa"
            sub="Nhiều máy một phiếu, linh kiện trong/ngoài kho, bảo hành rõ."
            compact={width <= 1500}
            right={null}
          />
        ) : null}
        {isPhone ? (
        <StaggerRise active={staggerActive} index={0} enabled={isPhone} testID="stagger-repairs-0" style={[styles.headerRow, { alignItems: "flex-start" }]}>
          <View style={{ flex: 1, minWidth: isPhone ? 170 : 0 }}>
            <Text
              style={[
                styles.pageTitle,
                isPhone
                  ? { color: DEMO.text, fontSize: 26, lineHeight: 29, letterSpacing: -0.5, fontWeight: "800", marginTop: 3 }
                  : { color: colors.foreground, fontSize: isWide ? 34 : 22, lineHeight: isWide ? 38 : undefined, letterSpacing: isWide ? -0.5 : undefined },
              ]}
            >
              {isPhone ? "Sửa chữa" : "Phiếu sửa chữa"}
            </Text>
            <Text style={{ color: isPhone ? DEMO.muted : colors.muted, fontSize: isPhone ? 13 : isWide ? 13 : 12, marginTop: isPhone ? 2 : isWide ? 6 : 0 }}>
              {isPhone
                ? "Phiếu tiếp nhận · trạng thái máy khách"
                : "Phân biệt rõ linh kiện trong kho (tự trừ tồn) và ngoài kho · Kèm giá gốc & giá thay"}
            </Text>
          </View>
          {/* Quyền cũ POST /api/tickets (server.js:3358): nhân viên được
              tạo phiếu — nút Thêm phiếu hiện cho cả SALES lẫn ADMIN. */}
          <Pressable
            testID="repairs-add-ticket"
            onPress={openCreateModal}
            accessibilityLabel="Tiếp nhận"
            style={
              isPhone
                ? [styles.demoAddBtn, { backgroundColor: "#0A7AFF" }]
                : [styles.primaryBtn, isWide && styles.primaryBtnWide, { backgroundColor: isWide ? colors.accent2 : colors.primary }]
            }
          >
            {isPhone ? <SquircleIcon name="plus" size={28} /> : <V45Icon name="plus" size={16} color="#FFFFFF" />}
            {isPhone ? <Text numberOfLines={1} style={styles.demoAddBtnText}>Tiếp nhận</Text> : <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>+ Tạo phiếu</Text>}
          </Pressable>
        </StaggerRise>
        ) : null}



        {/* Đợt v2.0 (lọc Tháng/Tuần): phiếu lọc theo kỳ (ngày tiếp nhận). */}

        <View testID={!isPhone ? "windows-repairs-toolbar" : undefined} style={!isPhone ? { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" } : undefined}>
        {!isPhone ? searchBoxEl : null}


        {isPhone ? (
          <StaggerRise active={staggerActive} index={2} enabled={isPhone} testID="stagger-repairs-strip" style={styles.demoStrip}>
            <View style={styles.demoStripCell}>
              <Text testID="repairs-strip-processing" style={styles.demoStripVal}>{repairStrip.processing}</Text>
              <Text style={styles.demoStripLabel}>Đang xử lý</Text>
            </View>
            <View style={styles.demoStripCell}>
              <Text testID="repairs-strip-waiting" style={[styles.demoStripVal, { color: "#0A0B0F" }]}>{repairStrip.waiting}</Text>
              <Text style={styles.demoStripLabel}>Chờ lấy máy</Text>
            </View>
            <View style={styles.demoStripCell}>
              <Text testID="repairs-strip-debt" style={[styles.demoStripVal, { color: "#8A5A00" }]}>{formatVnd(repairStrip.debt)}</Text>
              <Text style={styles.demoStripLabel}>Nợ phiếu</Text>
            </View>
          </StaggerRise>
        ) : null}

        <StaggerRise active={staggerActive} index={4} enabled motion={isPhone ? undefined : { ms: 420, stepMs: 45, shiftPx: 10 }} testID="stagger-repairs-4" style={!isPhone ? { flex: 1, minWidth: 0 } : undefined}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable
            onPress={() => setStatusFilter("all")}
            style={[
              styles.chip,
              isPhone && styles.demoChip,
              isWide && styles.chipWide,
              isPhone
                ? statusFilter === "all"
                  ? { backgroundColor: OBSIDIAN.fchipOn, borderColor: "transparent" }
                  : { backgroundColor: "transparent", borderColor: DEMO.line }
                : {
                    backgroundColor: statusFilter === "all" ? "#FFFFFF" : "rgba(255,255,255,0.07)",
                    borderColor: statusFilter === "all" ? "#FFFFFF" : colors.border,
                  },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                isPhone
                  ? { color: statusFilter === "all" ? OBSIDIAN.ink : DEMO.muted, fontWeight: "700" }
                  : { color: statusFilter === "all" ? "#17181E" : colors.foreground },
              ]}
            >
              Tất cả
            </Text>
          </Pressable>
          {!isPhone ? ([
            { key: "nhan_may", label: "Mới nhận" },
            { key: "dang_sua_group", label: "Đang sửa" },
            { key: "sua_xong", label: "Chờ lấy" },
            { key: "da_tra", label: "Đã trả máy" },
            { key: "cancelled", label: "Đã hủy" },
          ] as const).map((c) => {
            const active = statusFilter === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => setStatusFilter(c.key)}
                style={[styles.chip, styles.chipWide, { backgroundColor: active ? "#FFFFFF" : "rgba(255,255,255,0.07)", borderColor: active ? "#FFFFFF" : colors.border }]}
              >
                <Text style={[styles.chipText, { color: active ? "#17181E" : colors.foreground }]}>{c.label}</Text>
              </Pressable>
            );
          }) : null}
          {isPhone ? TICKET_STATUS_LIST.map((st) => {
            const active = statusFilter === st;
            const cnt = periodTickets.filter((t) => t.status === st).length;
            return (
              <Pressable
                key={st}
                onPress={() => setStatusFilter(st)}
                style={[
                  styles.chip,
                  isPhone && styles.demoChip,
                  isWide && styles.chipWide,
                  isPhone
                    ? active
                      ? { backgroundColor: OBSIDIAN.fchipOn, borderColor: "transparent" }
                      : { backgroundColor: "transparent", borderColor: DEMO.line }
                    : {
                        backgroundColor: active ? "#FFFFFF" : "rgba(255,255,255,0.07)",
                        borderColor: active ? "#FFFFFF" : colors.border,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    isPhone
                      ? { color: active ? OBSIDIAN.ink : DEMO.muted, fontWeight: "700" }
                      : { color: active ? "#17181E" : colors.foreground },
                  ]}
                >
                  {TICKET_STATUS_LABELS[st]}
                </Text>
              </Pressable>
            );
          }) : null}
          {!isPhone ? (
            <Pressable
              onPress={openCreateModal}
              accessibilityRole="button"
              accessibilityLabel="+ Tạo phiếu"
              style={{ minHeight: 38, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#F2760A" }}
            >
              <Text style={{ color: colors.onAccent, fontSize: 13, fontWeight: "800" }}>+ Tạo phiếu</Text>
            </Pressable>
          ) : null}
        </ScrollView>
        </StaggerRise>
        </View>

        {isPhone ? <StaggerRise active={staggerActive} index={5} testID="stagger-repairs-5">{searchBoxEl}</StaggerRise> : null}

        {isPhone || !isWide ? (
          <View style={styles.list}>
            {tickets.map((t, ti) => renderTicketCard(t, ti))}
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <View testID="windows-repairs-pipeline" style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
              {pipelineCols.map((col) => {
                const list = tickets.filter((t) => col.statuses.includes(t.status));
                const sum = list.reduce((acc, t) => acc + (t.price || 0), 0);
                return (
                  <View key={col.key} testID={`pipe-col-${col.key}`} style={{ flex: 1, minWidth: 0, backgroundColor: "rgba(255,255,255,0.035)", borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 12, gap: 10 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingBottom: 2 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: col.color }} />
                      <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>{col.label}</Text>
                      <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "600" }}>{list.length}</Text>
                      <Text style={{ marginLeft: "auto", color: colors.muted, fontSize: 11.5, fontVariant: ["tabular-nums"] }}>{formatVnd(sum)}</Text>
                    </View>
                    {list.length === 0 ? (
                      <Text style={{ color: colors.muted, fontSize: 12, paddingVertical: 8 }}>Không có phiếu</Text>
                    ) : (
                      list.map((t) => renderTicketCard(t, tickets.indexOf(t), true))
                    )}
                  </View>
                );
              })}
            </View>
            <View testID="windows-repairs-table" style={{ gap: 0, borderWidth: 1, borderColor: colors.border, borderRadius: 16, overflow: "hidden", backgroundColor: colors.surface }}>
              <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "800", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}>Danh sách phiếu</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "rgba(255,255,255,0.035)" }}>
                <Text style={{ width: 92, color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Mã phiếu</Text>
                <Text style={{ width: 150, color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Khách</Text>
                <Text style={{ flex: 1, minWidth: 140, color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Máy · lỗi</Text>
                <Text style={{ width: 118, color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Trạng thái</Text>
                <Text style={{ width: 110, textAlign: "right", color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Tổng</Text>
                <Text style={{ width: 110, textAlign: "right", color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Đã thu</Text>
                <Text style={{ width: 168, textAlign: "right", color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Còn nợ / thu khi lấy máy</Text>
                <Text style={{ width: 118, color: colors.muted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>Bảo hành</Text>
              </View>
              {tickets.slice(0, 30).map((t) => {
                const sum = summarizeTicketPayment(t, dataset?.orders ?? [], dataset?.cash ?? [], linkMap);
                const bh = t.warrantyTest7 ? "Bao test 7 ngày" : t.warrantyMonths > 0 ? `BH ${t.warrantyMonths} tháng` : "Không BH";
                return (
                  <View key={`list-${t.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Text style={{ width: 92, color: colors.foreground, fontSize: 12.5, fontWeight: "800" }} numberOfLines={1}>{t.id.slice(-6).toUpperCase()}</Text>
                    <Text style={{ width: 150, color: colors.foreground, fontSize: 12.5, fontWeight: "600" }} numberOfLines={1}>{t.customerName || "Khách lẻ"}</Text>
                    <Text style={{ flex: 1, minWidth: 140, color: colors.muted, fontSize: 12.5 }} numberOfLines={1}>{t.model || "Máy"}{t.intake ? ` · ${t.intake}` : ""}</Text>
                    <Text style={{ width: 118, color: colors.muted, fontSize: 12 }}>{ticketDisplayStatus(t)}</Text>
                    <Text style={{ width: 110, textAlign: "right", color: colors.foreground, fontSize: 12.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{formatVnd(t.price || 0)}</Text>
                    <Text style={{ width: 110, textAlign: "right", color: colors.muted, fontSize: 12.5, fontVariant: ["tabular-nums"] }}>{formatVnd(sum.paidTotal)}</Text>
                    <Text style={{ width: 168, textAlign: "right", color: sum.balanceDue > 0 ? "#FFC46B" : colors.muted, fontSize: 12.5, fontWeight: sum.balanceDue > 0 ? "800" : "400", fontVariant: ["tabular-nums"] }}>
                      {t.status === "da_tra" ? (sum.balanceDue > 0 ? `Còn nợ ${formatVnd(sum.balanceDue)}` : "Đã thu đủ") : `Thu khi lấy máy ${formatVnd(sum.balanceDue)}`}
                    </Text>
                    <Text style={{ width: 118, color: colors.muted, fontSize: 12.5 }}>{bh}</Text>
                  </View>
                );
              })}
            </View>
            {cancelledTickets.length > 0 ? (
              <View style={{ gap: 10 }}>
                <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "800" }}>Đã hủy · {cancelledTickets.length} phiếu</Text>
                {cancelledTickets.map((t) => renderTicketCard(t, tickets.indexOf(t)))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Modal Tiếp nhận mới / Sửa phiếu tiếp nhận */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={formOpen} transparent animationType="none" onRequestClose={closeForm}>
        <View style={[styles.modalBackdrop, !isWeb && { padding: 0, justifyContent: "flex-start", backgroundColor: OBSIDIAN.sheet }]}>
          {/* 13/12 fix cuộn §6: nhánh native tách khỏi nhánh web để footer
              (RepairsFormFooter) nằm NGOÀI ScrollView, cố định đáy màn hình
              form. Nhánh web giữ nguyên ScrollView + card cũ, không đụng. */}
          {isWeb ? (
            <ScrollView ref={formScrollRef} contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              <View
                style={[
                  styles.modalCardWide,
                  {
                    backgroundColor: "#1C1D26",
                    borderColor: "rgba(255,255,255,0.15)",
                    // Web (Windows, mẫu 2): modal rộng như demo (max-w-6xl).
                    maxWidth: 1120,
                  },
                ]}
              >
                <View style={styles.headerRow}>
                  <Text style={[styles.modalTitle, { color: V45.text, fontSize: 18 }]}>
                    {editingTicketId ? "Chỉnh sửa phiếu & linh kiện" : "+ Thêm phiếu tiếp nhận sửa chữa"}
                  </Text>
                  <Pressable onPress={closeForm} accessibilityRole="button" accessibilityLabel="Đóng form phiếu" style={{ width: 36, height: 36, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.09)", alignItems: "center", justifyContent: "center" }}>
                    <V45Icon name="x" size={16} />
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
                  confirmPendingPart={confirmPendingPart}
                  handleSaveTicket={handleSaveTicket}
                  handleSaveAndAddAnother={handleSaveAndAddAnother}
                  onClose={closeForm}
                  discount={ticketDiscount}
                  onDiscountChange={(v) => { setFormError(null); setTicketDiscount(v); }}
                />
              </View>
            </ScrollView>
          ) : (
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : undefined}
              style={{ flex: 1, width: "100%", maxWidth: 620, alignSelf: "center" }}
            >
            <View
              style={{
                // 22/12 gon form (anh 18:31): sheet dac #15181C toan man,
                // margin 14, tieu de 24, paddingTop theo insets.top that
                // (Modal translucent ve sau thanh trang thai — truoc day
                // nut X de len icon pin). Ban phim mo: KeyboardAvoidingView
                // co khung, o cuoi cuon toi duoc + thanh Luu van thay.
                backgroundColor: OBSIDIAN.sheet,
                width: "100%",
                flex: 1,
                paddingTop: topInset + 2,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: OBSIDIAN_FORM.margin, paddingBottom: 4 }}>
                <Text style={{ flex: 1, color: OBSIDIAN.ink, fontSize: OBSIDIAN_FORM.titleFont, fontWeight: "800", letterSpacing: -0.5 }}>
                  {editingTicketId ? "Sửa phiếu tiếp nhận" : "+ Phiếu tiếp nhận"}
                </Text>
                <Pressable onPress={closeForm} style={{ minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Đóng form phiếu">
                  <SquircleIcon name="x" size={26} />
                </Pressable>
              </View>
              <ScrollView ref={formScrollRef} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: OBSIDIAN_FORM.margin, paddingBottom: 28 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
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
                  confirmPendingPart={confirmPendingPart}
                  editingTicketId={editingTicketId}
                  syncing={syncing}
                  handleSaveAndAddAnother={handleSaveAndAddAnother}
                  discount={ticketDiscount}
                  onDiscountChange={(v) => { setFormError(null); setTicketDiscount(v); }}
                />
              </ScrollView>
              <RepairsFormFooter
                colors={colors}
                syncing={syncing}
                editingTicketId={editingTicketId}
                formError={formError}
                draftMachines={draftMachines}
                discount={ticketDiscount}
                handleSaveTicket={handleSaveTicket}
                handleSaveAndAddAnother={handleSaveAndAddAnother}
                onClose={closeForm}
              />
            </View>
            </KeyboardAvoidingView>
          )}
        </View>
      </Modal>

      {/* Modal Thu nợ / Trả trước phiếu */}
      <Modal statusBarTranslucent navigationBarTranslucent visible={Boolean(payTarget)} transparent animationType="none" onRequestClose={() => setPayTarget(null)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>Thu tiền phiếu · {payTarget?.model}</Text>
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
            {payError ? (
              <Text style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>{payError}</Text>
            ) : null}
            <View style={styles.twoCol}>
              {(["tien_mat", "chuyen_khoan"] as PaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[
                    styles.methodBtn, isPhone && styles.obsidianMethodPhone,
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
              <Pressable onPress={() => setPayTarget(null)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Đóng</Text>
              </Pressable>
              <Pressable
                disabled={syncing || payAmt <= 0}
                onPress={async () => {
                  if (!payTarget) return;
                  if (!payMethod) {
                    const message = "Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi thu tiền.";
                    setPayError(message);
                    notify("error", message);
                    return;
                  }
                  setPayError("");
                  await addTicketPayment({
                    ticketId: payTarget.id,
                    amount: payAmt,
                    method: payMethod,
                    // 13/12 (N2): key chống thu trùng sinh lúc mở modal.
                    idempotencyKey: payIdemKey,
                  });
                  setPayTarget(null);
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.success, borderColor: colors.success }]}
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
      <Modal statusBarTranslucent navigationBarTranslucent visible={Boolean(cancelTarget)} transparent animationType="none" onRequestClose={() => setCancelTarget(null)}>
        <View style={[styles.modalBackdrop, !isPhone && styles.modalBackdropWide]}>
          <View style={[styles.modalCard, !isPhone && styles.modalCardWide, isPhone && styles.obsidianModalPhone, { backgroundColor: colors.modalSurface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, !isPhone && styles.modalTitleWide, { color: colors.foreground }]}>Hủy phiếu · {cancelTarget?.model}</Text>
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
                  style={[styles.methodBtn, isPhone && styles.obsidianMethodPhone, { backgroundColor: cancelMethod === m ? colors.selectedBg : colors.background, borderColor: cancelMethod === m ? colors.selectedBorder : colors.border }]}
                >
                  <Text style={{ color: cancelMethod === m ? colors.primary : colors.foreground, fontWeight: "700" }}>
                    {m === "tien_mat" ? "Tiền mặt" : "Chuyển khoản"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {cancelError ? (
              <Text style={{ color: colors.error, fontSize: 13, fontWeight: "700" }}>{cancelError}</Text>
            ) : null}
            <TextInput
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="Lý do hủy phiếu (bắt buộc)..."
              placeholderTextColor={colors.muted}
              style={[styles.textInput, isPhone && styles.obsidianInputPhone, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setCancelTarget(null)} style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Quay lại</Text>
              </Pressable>
              <Pressable
                disabled={syncing || !cancelReason.trim()}
                onPress={async () => {
                  if (!cancelTarget || !cancelReason.trim()) return;
                  if (cancelAmount > 0 && !cancelMethod) {
                    setCancelError("Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi hoàn tiền.");
                    notify("error", "Hãy chọn Tiền mặt hoặc Chuyển khoản trước khi hoàn tiền.");
                    return;
                  }
                  setCancelError("");
                  await cancelTicket({ ticketId: cancelTarget.id, refundAmount: cancelAmount, method: cancelMethod ?? "tien_mat", reason: cancelReason.trim() });
                  setCancelTarget(null);
                }}
                style={[styles.mBtn, !isPhone && styles.mBtnWide, isPhone && styles.obsidianBtnPhone, { backgroundColor: colors.error, borderColor: colors.error, opacity: syncing || !cancelReason.trim() ? 0.5 : 1 }]}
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
  obsidianBtnPhone: { minHeight: 48, borderRadius: 999, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" },
  obsidianModalPhone: { borderRadius: OBSIDIAN_FORM.sheetRadius, padding: OBSIDIAN_FORM.sheetPadding, gap: OBSIDIAN_FORM.sheetGap, maxHeight: "92%" },
  obsidianInputPhone: { borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH, backgroundColor: OBSIDIAN.inputBg, borderColor: OBSIDIAN.inputRim, color: OBSIDIAN.ink, fontSize: 15 },
  obsidianMethodPhone: { minHeight: OBSIDIAN_FORM.btnHeight, borderRadius: 999, justifyContent: "center" },

  container: { paddingHorizontal: 14, paddingTop: 6, gap: 10 },
  containerWide: { width: "100%", paddingHorizontal: 20, paddingTop: 6, paddingBottom: 96, gap: 14 },
  // Windows V45: chỉ gắn khi isWide (phone không chạm).
  scrollWide: { backgroundColor: "transparent" },
  pageTitleWide: { fontSize: 34, lineHeight: 38, letterSpacing: -0.5, fontWeight: "800" },
  chipWide: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999 },
  chipTextWide: { fontSize: 13, fontWeight: "700" },
  searchBoxWide: { height: 40, borderRadius: 10, paddingHorizontal: 11 },
  cardWide: { borderRadius: 14, padding: 12 },
  badgeWide: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  primaryBtnWide: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11, flexShrink: 0 },
  priceTextWide: { fontSize: 17 },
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
  list: { gap: 10 },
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
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  actBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  actBtnOutline: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  actBtnWhite: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.65)", justifyContent: "center", padding: 14 },
  modalScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingVertical: 12 },
  modalCard: { width: "100%", maxWidth: 480, borderWidth: 1, borderRadius: 16, padding: 18, gap: 10 },
  modalCardWide: { width: "100%", maxWidth: 620, borderWidth: 1, borderRadius: 22, paddingVertical: 22, paddingHorizontal: 24, gap: 12 },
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
  sumLabel: { color: "#5F646E", fontSize: 12 },
  sumVal: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  sumDivider: { height: 1, marginVertical: 4 },
  twoCol: { flexDirection: "row", gap: 8 },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  methodBtn: { flex: 1, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 6 },
  modalBackdropWide: { backgroundColor: "rgba(5,6,9,0.66)", padding: 26, alignItems: "center" },
  modalTitleWide: { fontSize: 18, fontWeight: "700", letterSpacing: -0.2 },
  mBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  mBtnWide: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, minHeight: 38, justifyContent: "center" },
  // Demo Android 5.0 điện thoại (15/12).
  demoEyebrow: { fontSize: 10, fontWeight: "500", letterSpacing: 0.8, textTransform: "uppercase", color: OBSIDIAN.tertiary },
  demoAddBtn: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 48, borderRadius: 999, paddingHorizontal: 16, justifyContent: "center" },
  demoAddBtnText: { color: OBSIDIAN.onCta, fontSize: 13, fontWeight: "600" },
  // Strip demo .strip/.cell: 3 o kinh, so 16/820, nhan 10.5 muted.
  demoStrip: { flexDirection: "row", gap: 8 },
  demoStripCell: { flex: 1, borderWidth: 1, borderColor: OBSIDIAN.rim, backgroundColor: OBSIDIAN.panel, borderRadius: 18, padding: 10, alignItems: "center" },
  demoStripVal: { color: OBSIDIAN.ink, fontSize: 17, lineHeight: 20, fontWeight: "500", fontVariant: ["tabular-nums"] },
  demoStripLabel: { color: OBSIDIAN.secondary, fontSize: 12, marginTop: 2, textAlign: "center" },
  demoStatusGrid: { flexDirection: "row", gap: 14 },
  demoStatusCell: { flex: 1, borderWidth: 1, borderRadius: 18, padding: 16, alignItems: "center" },
  demoStatusNum: { color: OBSIDIAN.ink, fontSize: 21, fontWeight: "600", fontVariant: ["tabular-nums"] },
  demoStatusLabel: { fontSize: 12, color: OBSIDIAN.secondary, marginTop: 2, textAlign: "center" },
  demoChip: { paddingHorizontal: 14, minHeight: 48, justifyContent: "center" },
  demoAvatar: { width: 48, height: 48, borderRadius: 14, backgroundColor: OBSIDIAN.tile, borderWidth: 1, borderColor: OBSIDIAN.rim, alignItems: "center", justifyContent: "center" },
  demoBadge: { backgroundColor: OBSIDIAN.chip, borderRadius: 999, borderWidth: 1, borderColor: OBSIDIAN.rim, paddingHorizontal: 9, paddingVertical: 3 },
  demoBadgeText: { fontSize: 11, fontWeight: "600" },
  demoMoneyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
});
