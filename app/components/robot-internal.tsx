// Robot AI nội bộ trong app chính (28/12, anh chốt kiểm câu lệnh rồi
// update server OTA): robot gọn góc dưới, panel Lệnh/Thông báo/Bảng
// phiếu/Báo cáo + ghi nhanh. Cùng logic Android + Windows, dữ liệu thật,
// local rules. Robot chỉ nháp/điền form/đưa giỏ — app chính xác nhận
// mới lưu/thanh toán/trừ kho/ghi quỹ. Không native module mới: chỉ
// AsyncStorage đã có trong APK + SpeechRecognition web có guard.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated, KeyboardAvoidingView, Modal, PanResponder, Platform, ScrollView, StyleSheet, Text, TextInput,
  useWindowDimensions, View,
} from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { floatingNavTopOffset } from "@/lib/floating-nav";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useShowCost } from "@/lib/counter-mode";
import * as Auth from "@/lib/_core/auth";
import { useStore } from "@/lib/store-provider";
import {
  appendRobotMemoryEntry, appendRobotQuickNote, buildRobotLogLine, buildRobotMemoryEntry,
  buildRobotNotifications, buildRobotQuickReport, buildRobotStructuredNote, buildRobotTicketBoard,
  buildRobotTicketTemplateText, detectModel, emptyRobotTicketTemplatePart,
  isRobotSkuLike, resolveRobotTicketTemplatePart, robotResultState, robotTicketTemplatePricing,
  migrateRobotMemoryEntries, migrateRobotQuickNotes, parseRobotCommand, plain, shouldBlockRobotDuplicate,
  type RobotForceIntent, type RobotMemoryEntry, type RobotResult, type RobotTicketTemplatePart,
} from "@/features/ai-bot/robot-intent";
import { setRobotPendingAction } from "@/features/ai-bot/robot-draft-store";
import { RobotExcelImport } from "@/components/robot-excel-import";
import { ImportPreviewTable } from "@/components/import-preview-table";
import { IMPORT_DRAFT_LABEL } from "@/lib/import-validator";

const MEMORY_KEY = "tiemmay.robot.memory.v1";
const NOTES_KEY = "tiemmay.robot.quick-notes.v1";
const ENABLED_KEY = "tiemmay.robot.enabled.v1";
const VOICE_KEY = "tiemmay.robot.voice.v1";
const TICKET_DRAFT_KEY = "tiemmay.robot.ticket-draft.v1";

// Chip nhỏ màu như modal điều phối demo Manus (11px, px-2.5 py-1.5),
// lệnh thật giữ nguyên đường parser/dữ liệu thật.
const CHIPS = [
  { label: "🛠 Phiếu thay pin", cmd: "Tạo phiếu thay pin iPhone 13", bg: "rgba(59,130,246,0.15)", fg: "#1D4ED8" },
  { label: "🧾 Hỏi tồn pin", cmd: "Hỏi tồn pin iPhone 13", bg: "rgba(244,63,94,0.15)", fg: "#BE123C" },
  { label: "🛒 Bán nhanh", cmd: "Bán dây sạc và cường lực", bg: "rgba(99,102,241,0.15)", fg: "#4338CA" },
  { label: "🔔 Thông báo", cmd: "Thông báo", bg: "rgba(14,165,233,0.12)", fg: "#0369A1" },
  { label: "📱 Công nợ", cmd: "Công nợ", bg: "rgba(16,185,129,0.12)", fg: "#047857" },
  { label: "💸 Chi sổ quỹ", cmd: "Chi điện nước 200k tiền mặt", bg: "rgba(245,158,11,0.15)", fg: "#B45309" },
  { label: "📦 Mở Kho hàng", cmd: "Mở Kho hàng", bg: "rgba(20,184,166,0.12)", fg: "#0F766E" },
  { label: "📊 Báo cáo", cmd: "Báo cáo", bg: "rgba(100,116,139,0.15)", fg: "#334155" },
];
const SHAKE_LINES = [
  "Ối giời ơi, say xe trên màn hình luôn rồi!",
  "Từ từ thôi, ốc vít của tôi sắp văng ra hết rồi!",
  "Khoan khoan, đừng lắc nữa nha sếp!",
  "Lắc nữa là tôi quên hết ai nợ tiền đó nha!",
];
const DROP_LINES = [
  "Góc này phong thủy tốt đó, chúc tiệm chốt đơn mỏi tay!",
  "Đặt đây ổn rồi, để tôi hóng chuyện cùng tiệm nha!",
  "Chỗ này nhìn rõ sổ quỹ lắm sếp ơi!",
];
type RobotMood = "" | "dizzy" | "happy";

// Mascot nguyên hình demo Manus (viewBox 80x84: ăng-ten LED, tai,
// vỏ đầu gradient, visor, mắt/miệng, thân nhỏ), thu 52px cho khỏi che
// tiền. react-native-svg đã có trong APK, không native module mới.
function RobotMascot({ mood, size = 52 }: { mood: RobotMood; size?: number }) {
  const led = mood === "dizzy" ? "#F59E0B" : mood === "happy" ? "#38BDF8" : "#10B981";
  const mouth = mood === "dizzy" ? "M34 48 Q40 44 46 48" : mood === "happy" ? "M31 46 Q40 53 49 46" : "M33 47 Q40 50.5 47 47";
  return (
    <Svg viewBox="0 0 80 84" width={size} height={size * 84 / 80}>
      <Line x1={40} y1={18} x2={40} y2={8} stroke="#2563EB" strokeWidth={3.5} strokeLinecap="round" />
      <Circle cx={40} cy={7} r={4.5} fill={led} />
      <Rect x={8} y={34} width={8} height={18} rx={4} fill="#3B82F6" />
      <Rect x={64} y={34} width={8} height={18} rx={4} fill="#3B82F6" />
      <Rect x={14} y={18} width={52} height={44} rx={16} fill="url(#robotGrad)" stroke="#2563EB" strokeWidth={2.5} />
      <Rect x={21} y={27} width={38} height={24} rx={9} fill="#0F172A" />
      {mood === "dizzy" ? (
        <Path d="M28 35l8 8M36 35l-8 8M44 35l8 8M52 35l-8 8" stroke="#F59E0B" strokeWidth={2.8} strokeLinecap="round" />
      ) : (
        <>
          <Circle cx={32} cy={39} r={4.2} fill="#38BDF8" />
          <Circle cx={48} cy={39} r={4.2} fill="#38BDF8" />
          <Circle cx={33.5} cy={37.5} r={1.4} fill="#FFFFFF" />
          <Circle cx={49.5} cy={37.5} r={1.4} fill="#FFFFFF" />
        </>
      )}
      <Path d={mouth} stroke="#38BDF8" strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <Rect x={26} y={64} width={28} height={13} rx={6.5} fill="#2563EB" />
      <Circle cx={40} cy={70.5} r={2.8} fill="#A7F3D0" />
      <Defs>
        <LinearGradient id="robotGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#EFF6FF" />
          <Stop offset="100%" stopColor="#BFDBFE" />
        </LinearGradient>
      </Defs>
    </Svg>
  );
}
const FORCE_CHIPS: Array<{ key: RobotForceIntent; label: string }> = [
  { key: "AUTO", label: "Tự động" },
  { key: "ticket", label: "Phiếu" },
  { key: "accessory", label: "Bán nhanh" },
  { key: "order", label: "Bán máy" },
  { key: "inventory", label: "Nhập kho" },
  { key: "cash", label: "Thu/Chi" },
];
// Ghi nhanh chỉ lưu cấu trúc whitelist: chip chọn mẫu cấu trúc, gõ tự do
// cũng chỉ trích intent/danh mục/model/SKU/linh kiện/ngày hẹn khi lưu.
const NOTE_CHIPS = [
  "Tạo phiếu thay pin iPhone 13",
  "Bán dây sạc",
  "Ghi chi chi phí vận hành",
  "Ghi thu khác",
  "Nhập kho",
  "Hỏi tồn pin iPhone 13",
  "Hẹn ngày mai lấy máy",
];
type RobotTab = "command" | "ticket" | "notifications" | "tickets" | "report";

// Mẫu phiếu tiếp nhận ở tab riêng: mặc định Linh kiện 1-4 đang bật,
// mỗi khối bật/tắt riêng (tắt ẩn field, không tính tổng, không gửi
// phiếu; bật lại giữ nguyên nội dung trong state).
const defaultTplParts = (): RobotTicketTemplatePart[] =>
  [1, 2, 3, 4].map(() => emptyRobotTicketTemplatePart());
const tplPartIsEmpty = (part: RobotTicketTemplatePart) =>
  !part.name.trim() && !part.request.trim() && !part.source && !part.sku.trim()
  && !part.cost.trim() && !part.sale.trim() && !part.status.trim();

export function RobotInternal() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = Platform.OS === "web" && width >= 700;
  const { dataset, period, notify, upsertProduct } = useStore();
  const { isAdmin, roleLoaded } = useIsAdmin();
  // Chế độ quầy Nhân viên: mọi chỗ Robot hiện vốn/lời gate showCost,
  // không dùng isAdmin thô (quầy vẫn ADMIN nhưng không thấy vốn/lời).
  const showCost = useShowCost();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<RobotTab>("command");
  const [enabled, setEnabled] = useState(true);
  // Chưa nạp storage xong thì chưa hiện mascot: không lóe "BẬT" rồi
  // mới tắt. Trạng thái bật/tắt lưu theo tài khoản đăng nhập.
  const [enabledLoaded, setEnabledLoaded] = useState(false);
  const enabledKeyRef = useRef(ENABLED_KEY);
  const [voiceOn, setVoiceOn] = useState(false);
  const [command, setCommand] = useState("");
  const [force, setForce] = useState<RobotForceIntent>("AUTO");
  const [preview, setPreview] = useState<RobotResult | null>(null);
  // 30/12 video anh: gõ từng ký tự bị nhấp nháy — nguyên nhân chính là
  // updateCommand xóa preview (setPreview(null)) mỗi phím, hộp cảnh báo
  // unmount làm modal co lại, 130ms sau preview mount lại làm modal
  // giãn ra, nút/chip bị đẩy lên xuống + bóng vẽ lại thành chồng bóng.
  // Giữ preview cũ tại chỗ (mờ nhẹ = đang đọc lại) tới khi preview mới
  // về; Thực hiện/Hỏi luôn parse lại câu hiện tại nên không hành động
  // theo preview cũ.
  const [previewStale, setPreviewStale] = useState(false);
  // Nguồn linh kiện anh chọn một chạm ngay trong preview phiếu
  // (Chưa chọn nguồn → Trong/Ngoài kho), áp vào nháp khi Thực
  // hiện; gõ lại câu lệnh thì xóa lựa chọn cũ (01/01/2027).
  const [partSourceChoice, setPartSourceChoice] = useState<Record<string, "trong kho" | "ngoài kho">>({});
  const [log, setLog] = useState<string[]>([]);
  const [history, setHistory] = useState<RobotMemoryEntry[]>([]);
  const [notes, setNotes] = useState<RobotMemoryEntry[]>([]);
  const [quickNote, setQuickNote] = useState("");
  const [ticketQuery, setTicketQuery] = useState("");
  const [tplCustomer, setTplCustomer] = useState("");
  const [tplPhone, setTplPhone] = useState("");
  const [tplImei, setTplImei] = useState("");
  const [tplDevice, setTplDevice] = useState("");
  const [tplLabor, setTplLabor] = useState("");
  const [tplDiscount, setTplDiscount] = useState("");
  const [tplParts, setTplParts] = useState<RobotTicketTemplatePart[]>(defaultTplParts);
  // Giá trị Robot tự điền từng khối: chỉ ghi đè ô trống/ô tự điền cũ,
  // ô anh tự sửa tay giữ nguyên (không bị autofill cướp).
  const tplAutoRef = useRef<Array<Partial<RobotTicketTemplatePart>>>([]);
  const [mood, setMood] = useState<RobotMood>("");
  const [bubble, setBubble] = useState("");
  const [memoryOpen, setMemoryOpen] = useState(false);
  // Phiên panel: tăng mỗi lần mở để remount vùng cuộn, không giữ
  // vị trí cuộn/kết quả của phiên trước (lỗi BẢN1834 tab cũ).
  const [robotSession, setRobotSession] = useState(0);
  const [side, setSide] = useState<"left" | "right">("right");
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const panOffset = useRef({ x: 0, y: 0 });
  const floatY = useRef(new Animated.Value(0)).current;
  const shakeR = useRef(new Animated.Value(0)).current;
  const bubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moodTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sideRef = useRef<"left" | "right">("right");
  const panValueRef = useRef({ x: 0, y: 0 });
  // Phân trang HIỂN THỊ lịch sử/ghi nhanh (lưu trữ vẫn không giới hạn).
  const [historyVisible, setHistoryVisible] = useState(30);
  const [notesVisible, setNotesVisible] = useState(30);
  // Sheet/modal app chính đang mở -> ẩn nút robot, không che nút
  // đóng/lưu của form (393px). Web: RN Modal render aria-modal=true;
  // native: Modal là cửa sổ riêng nằm trên robot nên không cần dò.
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetOpenRef = useRef(false);
  const executingRef = useRef(false);
  const executingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastExecutedRef = useRef<{ fingerprint: string; at: number } | null>(null);
  const migratedRef = useRef(false);
  // Phiên mới (mở lại panel) hoặc sửa lệnh = reset chống trùng, bán lại
  // cùng lệnh được; chỉ bấm đúp trong cùng phiên/cửa sổ ngắn mới chặn.
  const resetDuplicateGuard = () => { lastExecutedRef.current = null; };
  // Đóng/mở = phiên mới (sửa lỗi BẢN1834: tắt/đóng mở lại dùng câu
  // lệnh khác vẫn ra tab/kết quả cũ). Mọi đường đóng (X, vuốt/Android
  // back, điều hướng, nháp phiếu/bán/nhập/thu-chi, thông báo, bảng
  // phiếu, Lắc) và đường mở đều reset trạng thái phiên: tab Lệnh,
  // lệnh/ép loại/preview/nhật ký/tìm phiếu/ghi nhanh dở dang trống.
  // KHÔNG đụng bộ nhớ lệnh + ghi nhanh đã lưu (không giới hạn),
  // bật/tắt, giọng nói, vị trí mascot.
  const resetRobotSession = () => {
    setTab("command");
    setCommand("");
    setForce("AUTO");
    setPreview(null);
    setPreviewStale(false);
    setLog([]);
    setTicketQuery("");
    setTplCustomer("");
    setTplPhone("");
    setTplImei("");
    setTplDevice("");
    setTplLabor("");
    setTplDiscount("");
    setTplParts(defaultTplParts());
    tplAutoRef.current = [];
    setQuickNote("");
    setMemoryOpen(false);
    setHistoryVisible(30);
    setNotesVisible(30);
    if (executingTimerRef.current) clearTimeout(executingTimerRef.current);
    executingTimerRef.current = null;
    executingRef.current = false;
    resetDuplicateGuard();
  };
  const openRobot = () => {
    resetRobotSession();
    setRobotSession((v) => v + 1);
    setOpen(true);
  };
  const closeRobot = () => {
    resetRobotSession();
    if (Platform.OS === "web") {
      try { (globalThis as any).speechSynthesis?.cancel(); } catch { /* bỏ qua */ }
    }
    setOpen(false);
  };

  const ctx = useMemo(
    () => (dataset ? { dataset, isAdmin, period, showCost } : null),
    [dataset, isAdmin, period, showCost],
  );
  const notifications = useMemo(() => (ctx ? buildRobotNotifications(ctx) : []), [ctx]);
  // Badge chỉ đếm việc cần xử lý thật: yêu cầu khách từ Bot riêng đang
  // chờ xác nhận. Nợ/BH sắp hết/tồn sắp hết nằm trong tab Thông báo,
  // không cộng badge (badge 25 che tiền nợ trên Xiaomi 28/12).
  const urgentCount = enabled ? notifications.filter((n) => n.kind === "bot-draft").length : 0;
  const ticketBoard = useMemo(() => (ctx ? buildRobotTicketBoard(ctx) : []), [ctx]);
  const quickReport = useMemo(() => (ctx ? buildRobotQuickReport(ctx) : ""), [ctx]);
  // Chip mẫu khớp catalog thật: lệnh chip dùng đúng tên món còn bán
  // trong kho (không chip bán món không có/sai model). Hook này PHẢI
  // nằm trước early return dataset/roleLoaded bên dưới (checker audit
  // 28/12: chips sau return -> React #310 trắng màn khi đăng nhập,
  // dataset nạp xong thêm 1 hook). Dataset chưa nạp thì chip tĩnh.
  const chips = useMemo(() => {
    if (!dataset) return CHIPS;
    const sellable = dataset.products.filter((x) => x.price > 0
      && (["cuong_luc", "sim", "dich_vu"].includes(x.kind) || (x.qty > 0 && x.status !== "da_ban")));
    const acc = sellable.find((x) => x.kind === "phu_kien");
    const cl = sellable.find((x) => x.kind === "cuong_luc");
    const pin = dataset.products.find((x) => x.kind === "pin" && x.model);
    return CHIPS.map((chip) => {
      if (chip.label.includes("Bán nhanh") && (acc || cl)) {
        return { ...chip, cmd: `Bán ${[acc?.name, cl?.name].filter(Boolean).join(" và ")}` };
      }
      if (chip.label.includes("Hỏi tồn pin") && pin) return { ...chip, cmd: `Hỏi tồn pin ${pin.model}` };
      if (chip.label.includes("Phiếu thay pin") && pin) return { ...chip, cmd: `Tạo phiếu thay pin ${pin.model}` };
      return chip;
    });
  }, [dataset]);

  useEffect(() => {
    if (!dataset || migratedRef.current) return;
    migratedRef.current = true;
    let alive = true;
    (async () => {
      try {
        const user = await Auth.getLocalUserInfo().catch(() => null);
        const accountKey = user?.username ? `${ENABLED_KEY}.${user.username}` : ENABLED_KEY;
        enabledKeyRef.current = accountKey;
        const [mem, nts, en, enLegacy, vc] = await Promise.all([
          AsyncStorage.getItem(MEMORY_KEY), AsyncStorage.getItem(NOTES_KEY),
          AsyncStorage.getItem(accountKey), AsyncStorage.getItem(ENABLED_KEY),
          AsyncStorage.getItem(VOICE_KEY),
        ]);
        if (!alive) return;
        // Bộ nhớ lệnh + ghi nhanh bản cũ có thể là nguyên văn: migrate
        // cả hai sang cấu trúc whitelist rồi ghi đè, không để nguyên
        // văn nằm lại trong storage.
        const parseEntries = (raw: string | null) =>
          raw ? (JSON.parse(raw) as RobotMemoryEntry[]) : null;
        const oldMem = parseEntries(mem);
        const oldNotes = parseEntries(nts);
        const cleanMem = oldMem ? migrateRobotMemoryEntries(oldMem, dataset) : null;
        const cleanNotes = oldNotes ? migrateRobotQuickNotes(oldNotes, dataset) : null;
        if (cleanMem) { setHistory(cleanMem); AsyncStorage.setItem(MEMORY_KEY, JSON.stringify(cleanMem)).catch(() => {}); }
        if (cleanNotes) { setNotes(cleanNotes); AsyncStorage.setItem(NOTES_KEY, JSON.stringify(cleanNotes)).catch(() => {}); }
        const enValue = en ?? enLegacy;
        if (enValue != null) setEnabled(enValue === "1");
        if (vc != null) setVoiceOn(vc === "1");
      } catch { /* bộ nhớ hỏng thì bắt đầu trống, app chính vẫn chạy */ }
      finally { if (alive) setEnabledLoaded(true); }
    })();
    return () => { alive = false; };
  }, [dataset]);

  // Dò sheet/modal ngoài (không phải panel Robot) trên web.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const check = () => {
      const external = [...document.querySelectorAll('[aria-modal="true"]')]
        .some((el) => !el.querySelector('[data-testid="robot-internal-panel"]')
          && el.getClientRects().length > 0);
      if (external !== sheetOpenRef.current) {
        sheetOpenRef.current = external;
        setSheetOpen(external);
      }
    };
    check();
    // 30/12: gõ phím làm RN-web sửa style liên tục, observer cũ chạy
    // querySelectorAll toàn DOM mỗi mutation = giật/ghost khi gõ.
    // Gộp mọi mutation trong 1 frame thành 1 lần check.
    let queued = false;
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; check(); });
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal", "style"] });
    return () => observer.disconnect();
  }, []);

  // Preview debounce 130ms: gõ không chạy parser từng phím, preview
  // không ghi gì (parser thuần đọc dataset).
  useEffect(() => {
    // Robot TẮT: không preview/trả lời, chỉ nhãn tắt rõ trong panel.
    if (!enabled || !open || !ctx || !command.trim()) { setPreview(null); setPreviewStale(false); return; }
    const t = setTimeout(() => {
      try { setPreview(parseRobotCommand(command, ctx, { forceIntent: force })); setPreviewStale(false); }
      catch { setPreview(null); setPreviewStale(false); }
    }, 130);
    return () => clearTimeout(t);
  }, [enabled, open, ctx, command, force]);

  // Tab Phiếu tự nhận diện NGAY KHI GÕ (ca Pin iPhone XS BẢN1956:
  // trước đây Mã kho/Giá gốc/Giá khách trống tới lúc bấm Thực hiện):
  // khớp kho theo thiết bị/mã máy + tên/yêu cầu/mã kho mọi biến thể
  // rồi tự điền Mã kho + Giá gốc (ADMIN) + Giá khách + Trạng thái +
  // Nguồn Trong kho. SALES không bao giờ nhận giá gốc vào state.
  useEffect(() => {
    if (!dataset || !enabled) return;
    let changed = false;
    const nextAuto: Array<Partial<RobotTicketTemplatePart>> = [];
    const next = tplParts.map((part, i) => {
      const prevAuto = tplAutoRef.current[i] || {};
      if (!part.enabled) { nextAuto[i] = prevAuto; return part; }
      if (part.source === "ngoài kho") {
        // Ngoài kho: xóa mã kho/trạng thái kho/giá gốc tự điền cũ,
        // giá khách giữ sửa tay được.
        const out = { ...part };
        for (const field of ["sku", "cost", "status"] as const) {
          if (out[field]) { out[field] = ""; changed = true; }
        }
        nextAuto[i] = {};
        return out;
      }
      const resolved = resolveRobotTicketTemplatePart(dataset, {
        device: tplDevice, name: part.name, request: part.request,
        source: part.source, sku: part.sku,
      });
      const out = { ...part };
      const auto: Partial<RobotTicketTemplatePart> = {};
      const apply = (field: "name" | "sku" | "cost" | "sale" | "status", value: string, force = false) => {
        if (force || !out[field].trim() || out[field] === prevAuto[field]) {
          if (out[field] !== value) changed = true;
          out[field] = value;
          auto[field] = value;
        }
      };
      if (!resolved) {
        // Mất khớp: xóa giá trị tự điền cũ, giữ ô anh gõ tay.
        for (const field of ["sku", "cost", "sale", "status"] as const) {
          if (prevAuto[field] && out[field] === prevAuto[field]) { out[field] = ""; changed = true; }
        }
        if (!showCost && out.cost) { out.cost = ""; changed = true; }
        nextAuto[i] = {};
        return out;
      }
      const prod = resolved.product;
      const genericName = ["", "pin", "linh kien pin", "linh kien", "man hinh", "loa", "camera", "mic"]
        .includes(plain(part.name));
      if (genericName) apply("name", prod.name, true);
      // Chữ mô tả gõ nhầm ô Mã kho ("linh kiện pin") -> thay bằng mã thật.
      apply("sku", prod.sku, Boolean(part.sku.trim()) && !isRobotSkuLike(part.sku));
      if (!out.source) { out.source = "trong kho"; changed = true; }
      if (showCost) apply("cost", prod.cost > 0 ? prod.cost.toLocaleString("vi-VN") : "");
      else if (out.cost) { out.cost = ""; changed = true; }
      apply("sale", prod.price > 0 ? prod.price.toLocaleString("vi-VN") : "");
      apply("status", resolved.statusText);
      nextAuto[i] = auto;
      return out;
    });
    tplAutoRef.current = nextAuto;
    if (changed) setTplParts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, tplDevice, tplParts, showCost, enabled]);

  const say = (text: string, m: RobotMood = "", duration = 3600) => {
    setBubble(text);
    if (m) {
      setMood(m);
      if (moodTimer.current) clearTimeout(moodTimer.current);
      moodTimer.current = setTimeout(() => setMood(""), Math.min(duration, 2400));
    }
    if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
    bubbleTimer.current = setTimeout(() => setBubble(""), duration);
  };

  // Lơ lửng nhẹ như demo (robotFloat 3s, -6px -> thu -4px cỡ nhỏ).
  // 30/12: modal mở thì mascot ẩn sau backdrop — dừng vòng float để
  // không vẽ lại bóng mỗi frame trong lúc anh gõ (nhấp nháy/ghost).
  useEffect(() => {
    if (open) { floatY.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(floatY, { toValue: -4, duration: 1500, useNativeDriver: true }),
      Animated.timing(floatY, { toValue: 0, duration: 1500, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [floatY, open]);

  // Lắc khi dizzy như demo (robotShake 0.45s, ±10deg).
  useEffect(() => {
    if (mood !== "dizzy") { shakeR.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(shakeR, { toValue: 1, duration: 112, useNativeDriver: true }),
      Animated.timing(shakeR, { toValue: -1, duration: 225, useNativeDriver: true }),
      Animated.timing(shakeR, { toValue: 0, duration: 112, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [mood, shakeR]);

  // Không bong bóng chào tự hiện: bong bóng cũ che số tiền trên
  // Dashboard (chip Thu 7 ngày 393, nhãn cột Phụ kiện 1820). Bong bóng
  // chỉ hiện khi anh lắc/thả robot, gọn ngang tầm mascot (dưới đây).

  const onSalesEarly = pathname.includes("sales");
  // Windows: góc đáy THẬT của viewport (lề đáy 18, lề phải 20, snap
  // trái x76 né rail) dưới thẻ chart, ngang dock — không đậu trong
  // chart che nhãn cột Phụ kiện như bottom 96 cũ. Robot absolute
  // trong main của WindowsShell: containing block lùi phải 15
  // (shell padding 14 + window border 1) và lùi đáy 99 (14 + 1 +
  // main paddingBottom 84) so viewport, nên style right/bottom phải
  // bù trừ hai hằng số shell đó. Android: trên nav nổi (trên thanh
  // giỏ ở Bán nhanh), containing block trùng viewport.
  const robotBottomMargin = wide ? 18 : floatingNavTopOffset(insets.bottom) + (onSalesEarly ? 76 : 10);
  const robotRight = wide ? 5 : 12;
  const robotLeft = wide ? 76 : 10;
  const robotBottomEarly = wide ? robotBottomMargin - 99 : robotBottomMargin;
  const panMinX = -Math.max(0, width - robotLeft - (wide ? 20 : 12) - 54);
  const panMinY = -Math.max(0, height - robotBottomMargin - 56 - (wide ? 16 : 12));

  // Resize/đổi khổ/đổi màn: kẹp robot trong khung, đang đậu góc thì
  // đậu lại đúng góc cùng phía của khổ mới (kéo trái 1820 rồi thu về
  // 393 không mất robot ngoài màn).
  useEffect(() => {
    const id = pan.addListener((v) => { panValueRef.current = v; });
    return () => pan.removeListener(id);
  }, [pan]);
  useEffect(() => {
    const cur = panValueRef.current;
    const parked = cur.y === 0;
    const nx = parked
      ? (sideRef.current === "left" ? panMinX : 0)
      : Math.max(panMinX, Math.min(0, cur.x));
    const ny = Math.max(panMinY, Math.min(0, cur.y));
    if (nx !== cur.x || ny !== cur.y) {
      pan.setValue({ x: nx, y: ny });
      panOffset.current = { x: nx, y: ny };
    }
  }, [width, height, panMinX, panMinY, pan]);
  // Kéo robot như demo: kéo tự do, lắc nhanh -> dizzy + bong bóng,
  // thả ra snap về góc đáy gần nhất trên nav (không đậu giữa màn che
  // tiền), chạm không kéo -> mở modal điều phối.
  const dragRef = useRef({ moved: false, lastX: 0, lastY: 0, lastT: 0, shake: 0, lastShakeSay: 0 });
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (_e, g) => {
      dragRef.current = { moved: false, lastX: g.x0, lastY: g.y0, lastT: Date.now(), shake: 0, lastShakeSay: dragRef.current.lastShakeSay };
      // Chạm giữa lúc snap đang chạy: lấy vị trí thật hiện tại làm
      // offset, không dùng offset cũ làm robot nhảy.
      pan.stopAnimation();
      panOffset.current = { ...panValueRef.current };
    },
    onPanResponderMove: (_e, g) => {
      const d = dragRef.current;
      if (Math.hypot(g.dx, g.dy) > 6) d.moved = true;
      const nx = Math.max(panMinX, Math.min(0, panOffset.current.x + g.dx));
      const ny = Math.max(panMinY, Math.min(0, panOffset.current.y + g.dy));
      pan.setValue({ x: nx, y: ny });
      const now = Date.now();
      const dt = Math.max(8, now - d.lastT);
      const speed = Math.hypot(g.moveX - d.lastX, g.moveY - d.lastY) / dt;
      if (speed > 1.15) d.shake += speed;
      if (d.shake > 6.5 && now - d.lastShakeSay > 2200) {
        d.lastShakeSay = now; d.shake = 0;
        say(SHAKE_LINES[Math.floor(Math.random() * SHAKE_LINES.length)], "dizzy", 2800);
      }
      d.lastX = g.moveX; d.lastY = g.moveY; d.lastT = now;
    },
    onPanResponderRelease: () => {
      if (!dragRef.current.moved) {
        openRobot();
        return;
      }
      // Snap góc đáy gần nhất: x đích 0 (phải) hoặc panMinX (trái,
      // Windows né rail). sideRef cho resize clamp giữ đúng phía.
      pan.stopAnimation((v) => {
        const toLeft = v.x < panMinX / 2;
        const target = { x: toLeft ? panMinX : 0, y: 0 };
        sideRef.current = toLeft ? "left" : "right";
        setSide(sideRef.current);
        panOffset.current = target;
        Animated.timing(pan, { toValue: target, duration: 260, useNativeDriver: true }).start(() => {
          if (Date.now() - dragRef.current.lastShakeSay > 1500) {
            say(DROP_LINES[Math.floor(Math.random() * DROP_LINES.length)], "happy", 3000);
          }
        });
      });
    },
    onPanResponderTerminate: () => {
      pan.stopAnimation((v) => {
        const toLeft = v.x < panMinX / 2;
        const target = { x: toLeft ? panMinX : 0, y: 0 };
        sideRef.current = toLeft ? "left" : "right";
        setSide(sideRef.current);
        panOffset.current = target;
        Animated.timing(pan, { toValue: target, duration: 260, useNativeDriver: true }).start();
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [panMinX, panMinY]);


  if (!dataset || !roleLoaded) return null;

  const ink = wide ? "#F4F7FA" : "#0A0B0F";
  const muted = wide ? "rgba(244,247,250,0.66)" : "#5F646E";
  const card = wide ? "#1C1D26" : "#FFFFFF";
  const cardSoft = wide ? "rgba(255,255,255,0.07)" : "#F2F7FD";
  const line = wide ? "rgba(255,255,255,0.14)" : "rgba(110,155,200,0.45)";
  const accent = "#0A7AFF";
  const robotBottom = robotBottomEarly;

  const persist = (key: string, value: unknown) => {
    AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
  };

  // Lệnh mới (gõ/chip/lịch sử/ghi nhanh dùng lại): về tab Lệnh, GIỮ
  // preview cũ mờ nhẹ trong lúc debounce 130ms tính preview mới —
  // xóa preview mỗi phím làm modal co/giãn nhấp nháy (video 30/12).
  // Xóa trắng câu lệnh thì bỏ preview hẳn.
  const updateCommand = (v: string) => {
    resetDuplicateGuard();
    setTab("command");
    if (!v.trim()) { setPreview(null); setPreviewStale(false); }
    else setPreviewStale(true);
    setPartSourceChoice({});
    setCommand(v);
  };
  const changeForce = (f: RobotForceIntent) => {
    resetDuplicateGuard();
    setPreviewStale(true);
    setForce(f);
  };

  const speak = (text: string) => {
    if (!voiceOn || Platform.OS !== "web") return;
    try {
      const synth = (globalThis as any).speechSynthesis;
      if (!synth) return;
      synth.cancel();
      const utter = new (globalThis as any).SpeechSynthesisUtterance(text);
      utter.lang = "vi-VN";
      synth.speak(utter);
    } catch { /* giọng nói lỗi không treo nhập liệu */ }
  };

  const execute = (commandOverride?: string, forceOverride?: RobotForceIntent) => {
    if (executingRef.current) return; // chống bấm chồng/mở chồng modal
    if (!enabled) { notify("info", "Bot AI đang tắt — bật lại trong panel Robot hoặc thao tác thủ công."); return; }
    const runCommand = commandOverride ?? command;
    const runForce = forceOverride ?? force;
    if (!ctx || !runCommand.trim()) {
      notify("info", "Gõ câu lệnh trước đã — VD: bán dây sạc, tạo phiếu thay pin iPhone 13, hỏi tồn pin.");
      return;
    }
    executingRef.current = true;
    const applyPartSourceChoice = (r: RobotResult): RobotResult => {
      if (r.draft?.type !== "ticket" || !Object.keys(partSourceChoice).length) return r;
      const parts = r.draft.ticket.parts.map((part, i) => {
        const choice = partSourceChoice[`${i}:${part.name}`];
        if (!choice || part.where === "trong kho") return part;
        return choice === "ngoài kho"
          ? { ...part, where: "ngoài kho" as const, productId: null, sku: "", stock: null, status: "Ngoài kho — chờ mua linh kiện" }
          : part;
      });
      return { ...r, draft: { ...r.draft, ticket: { ...r.draft.ticket, parts } } };
    };
    if (executingTimerRef.current) clearTimeout(executingTimerRef.current);
    executingTimerRef.current = setTimeout(() => { executingRef.current = false; }, 700);
    let result: RobotResult;
    try { result = applyPartSourceChoice(parseRobotCommand(runCommand, ctx, { forceIntent: runForce })); }
    catch { notify("error", "Robot gặp lỗi khi đọc câu lệnh — app chính vẫn thao tác thủ công được."); return; }

    // Bộ nhớ + nhật ký chỉ lưu cấu trúc intent/thực thể, không nguyên văn.
    const nextHistory = appendRobotMemoryEntry(history, buildRobotMemoryEntry(result, runCommand, Date.now(), dataset), dataset);
    setHistory(nextHistory);
    persist(MEMORY_KEY, nextHistory);
    setPreview(result);
    setPreviewStale(false);
    const logLine = buildRobotLogLine(result, runCommand, dataset);
    setLog((prev) => [logLine, ...prev]);
    speak(result.answer);

    const fingerprint = `${plain(runCommand)}|${runForce}`;
    const actionable = result.draft && (result.ok || result.draft.type === "ticket" || result.draft.type === "import");
    if (result.navigate) {
      closeRobot();
      router.navigate(result.navigate.route as never);
      return;
    }
    if (actionable && result.draft) {
      if (shouldBlockRobotDuplicate(lastExecutedRef.current, fingerprint)) {
        notify("info", "Lệnh này vừa gửi nháp rồi — không nạp trùng. Mở lại Robot hoặc sửa câu lệnh nếu muốn làm lệnh mới/bán lại.");
        return;
      }
      lastExecutedRef.current = { fingerprint, at: Date.now() };
      setRobotPendingAction({
        id: `robot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        draft: result.draft, warnings: result.warnings, at: Date.now(),
      });
      closeRobot();
      const route = result.draft.type === "ticket" ? "/(tabs)/repairs"
        : result.draft.type === "import" ? "/(tabs)/inventory"
        : result.draft.type === "cash" ? "/(tabs)/cashbook" : "/(tabs)/sales";
      router.navigate(route as never);
      notify("success", "Robot đã điền nháp — anh kiểm rồi xác nhận trong app chính.");
      return;
    }
    if (result.answer) notify(result.ok ? "success" : "info", result.answer);
    else if (result.warnings.length) notify("error", result.warnings[0]);
  };

  const toggleEnabled = () => {
    const next = !enabled;
    setEnabled(next);
    AsyncStorage.setItem(enabledKeyRef.current, next ? "1" : "0").catch(() => {});
  };
  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    AsyncStorage.setItem(VOICE_KEY, next ? "1" : "0").catch(() => {});
    if (!next && Platform.OS === "web") {
      try { (globalThis as any).speechSynthesis?.cancel(); } catch { /* bỏ qua */ }
    }
  };

  const quickNotePreview = quickNote.trim() ? buildRobotStructuredNote(quickNote, { dataset }).text : "";
  const saveQuickNote = () => {
    if (!quickNote.trim()) return;
    const next = appendRobotQuickNote(notes, quickNote, Date.now(), dataset);
    setNotes(next);
    persist(NOTES_KEY, next);
    setQuickNote("");
    notify("success", "Đã ghi nhanh dạng cấu trúc (chỉ loại việc/danh mục/model/SKU/linh kiện/ngày hẹn).");
  };

  const filteredTickets = ticketBoard.filter((t) =>
    !ticketQuery.trim() || plain(`${t.customerName} ${t.model} ${t.status}`).includes(plain(ticketQuery)));

  // Tab Phiếu tiếp nhận: sửa từng khối, bật/tắt giữ nguyên nội dung,
  // thêm/bớt khối, tổng chỉ tính khối bật. Thực hiện serialize đúng
  // mẫu THÔNG TIN PHIẾU rồi chạy parser (ép Phiếu) như lệnh thường.
  const updateTplPart = (index: number, patch: Partial<RobotTicketTemplatePart>) => {
    resetDuplicateGuard();
    // Chuyển Ngoài kho: xóa mã kho + trạng thái kho + giá gốc kho cũ,
    // giá khách giữ nguyên sửa tay được.
    const fullPatch = patch.source === "ngoài kho"
      ? { ...patch, sku: "", status: "", cost: "" } : patch;
    if (patch.source === "ngoài kho") tplAutoRef.current[index] = {};
    setTplParts((prev) => prev.map((part, i) => (i === index ? { ...part, ...fullPatch } : part)));
  };
  const tplPricing = robotTicketTemplatePricing(tplParts, tplLabor, tplDiscount);
  const tplTotal = tplPricing.total;
  // Manus hướng 2: tách Lưu bản nháp (chỉ lưu mẫu phiếu trên máy,
  // không tạo phiếu/ghi tiền/trừ kho) khỏi Kiểm tra & xác nhận tạo
  // phiếu chính (điền form phiếu app chính, anh xác nhận lưu tại đó).
  const saveTicketDraft = () => {
    const draft = {
      customer: tplCustomer, phone: tplPhone, imei: tplImei, device: tplDevice,
      labor: tplLabor, discount: tplDiscount, parts: tplParts, savedAt: Date.now(),
    };
    AsyncStorage.setItem(TICKET_DRAFT_KEY, JSON.stringify(draft)).catch(() => {});
    notify("success", "Đã lưu bản nháp phiếu trên máy — chưa tạo phiếu chính, chưa ghi tiền/trừ kho.");
  };
  const loadTicketDraft = async () => {
    try {
      const raw = await AsyncStorage.getItem(TICKET_DRAFT_KEY);
      if (!raw) { notify("info", "Chưa có bản nháp phiếu đã lưu trên máy này."); return; }
      const d = JSON.parse(raw);
      setTplCustomer(d.customer || ""); setTplPhone(d.phone || "");
      setTplImei(d.imei || ""); setTplDevice(d.device || "");
      setTplLabor(d.labor || ""); setTplDiscount(d.discount || "");
      setTplParts(Array.isArray(d.parts) && d.parts.length ? d.parts : defaultTplParts());
      tplAutoRef.current = [];
      resetDuplicateGuard();
      notify("success", "Đã mở bản nháp phiếu đã lưu — anh kiểm rồi mới xác nhận tạo phiếu chính.");
    } catch { notify("error", "Bản nháp phiếu đã lưu bị hỏng — anh điền lại mẫu phiếu."); }
  };
  const runTicketTemplate = () => {
    if (!tplPricing.complete) {
      const missing = [
        tplPricing.missingPriceParts.length
          ? `thiếu Giá khách Linh kiện ${tplPricing.missingPriceParts.join(", ")}` : "",
        tplPricing.missingSourceParts.length
          ? `chưa chọn Nguồn Linh kiện ${tplPricing.missingSourceParts.join(", ")}` : "",
      ].filter(Boolean).join("; ");
      notify("error", `Chưa tạo phiếu chính: ${missing}. Robot không tự bịa giá/nguồn — anh điền đủ hoặc bấm Lưu bản nháp.`);
      return;
    }
    const text = buildRobotTicketTemplateText(
      { customer: tplCustomer, phone: tplPhone, imei: tplImei, device: tplDevice },
      tplParts, tplLabor, tplDiscount,
    );
    setCommand(text);
    setForce("ticket");
    execute(text, "ticket");
  };

  // Hỏi (nút cạnh ô nhập như demo): chỉ trả lời/preview, không nạp
  // nháp; Thực hiện mới điền form/đưa giỏ.
  const ask = () => {
    if (!enabled) { notify("info", "Bot AI đang tắt — bật lại trong panel Robot hoặc thao tác thủ công."); return; }
    if (!ctx || !command.trim()) { notify("info", "Gõ câu hỏi hoặc nội dung trước đã."); return; }
    try {
      const result = parseRobotCommand(command, ctx, { forceIntent: force });
      setPreview(result);
      setPreviewStale(false);
      speak(result.answer);
    } catch { notify("error", "Robot gặp lỗi khi đọc câu lệnh — app chính vẫn thao tác thủ công được."); }
  };

  return (
    <>
      {enabledLoaded && !sheetOpen && !open ? (
        <>
          <Animated.View
            testID="robot-internal-open"
            accessibilityRole="button"
            accessibilityLabel={enabled ? "Mở Robot AI nội bộ. Kéo để di chuyển" : "Robot AI đang tắt, bấm để mở"}
            {...panResponder.panHandlers}
            style={[styles.robotBtn, {
              bottom: robotBottom, right: robotRight,
              opacity: enabled ? 1 : 0.55,
              transform: pan.getTranslateTransform(),
            }]}
          >
          {bubble ? (
            <View pointerEvents="none" testID="robot-bubble"
              style={[styles.bubble, {
                ...(side === "right" ? { right: 60 } : { left: 60 }),
                width: Math.min(172, Math.max(120, width - 110)),
                backgroundColor: wide ? "#1C1D26" : "#FFFFFF",
                borderColor: "rgba(59,130,246,0.35)",
              }]}>
              <Text style={{ color: ink, fontSize: 11, fontWeight: "600", lineHeight: 15 }}>{bubble}</Text>
            </View>
          ) : null}
            <Animated.View style={{ transform: [
              { translateY: mood === "dizzy" ? 0 : floatY },
              { rotate: shakeR.interpolate({ inputRange: [-1, 1], outputRange: ["-10deg", "10deg"] }) },
            ] }}>
              <RobotMascot mood={mood} size={52} />
            </Animated.View>
            {urgentCount > 0 ? (
              <View style={styles.robotBadge}><Text style={styles.robotBadgeText}>{urgentCount > 99 ? "99+" : urgentCount}</Text></View>
            ) : null}
          </Animated.View>
        </>
      ) : null}

      <Modal visible={open} transparent animationType="none" onRequestClose={closeRobot} statusBarTranslucent navigationBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.backdrop, wide && styles.backdropWide, wide ? null : { paddingBottom: floatingNavTopOffset(insets.bottom) + 8 }]}>
          <View
            testID="robot-internal-panel"
            style={[styles.sheet, wide && styles.sheetWide, {
              backgroundColor: card, borderColor: line,
              paddingBottom: Math.max(insets.bottom, 12) + 6,
              maxHeight: wide ? "84%" : "80%",
            }]}
          >
            <View style={styles.head}>
              <View testID="robot-head-icon" style={[styles.headIcon, { backgroundColor: "#EFF6FF", borderColor: line }]}>
                <RobotMascot mood={mood} size={34} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.title, { color: ink }]}>Robot AI — Điều phối toàn app Tiệm Máy</Text>
                <Text style={[styles.sub, { color: muted }]}>{dataset.products.length} món kho thật · Bot nội bộ {enabled ? "sẵn sàng" : "đang tắt"} · Tự phân loại & chuyển đúng trang</Text>
              </View>
              <Pressable testID="robot-toggle" accessibilityRole="button" accessibilityLabel={enabled ? "Tắt Bot AI" : "Bật Bot AI"}
                onPress={toggleEnabled} style={[styles.toggle, { backgroundColor: enabled ? accent : cardSoft, borderColor: line }]}>
                <Text style={{ color: enabled ? "#FFFFFF" : ink, fontWeight: "700", fontSize: 11 }}>{enabled ? "🤖 Robot: BẬT" : "🤖 Robot: TẮT"}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng Robot" onPress={() => closeRobot()}
                style={[styles.close, { backgroundColor: cardSoft, borderColor: line }]}>
                <Text style={{ color: ink, fontSize: 15 }}>✕</Text>
              </Pressable>
            </View>

            <View style={styles.tabs}>
              {([
                ["command", "Lệnh"], ["ticket", "Phiếu tiếp nhận"], ["notifications", "Thông báo"],
                ["tickets", "Bảng phiếu"], ["report", "Báo cáo"],
              ] as Array<[RobotTab, string]>).map(([key, label]) => (
                <Pressable key={key} testID={`robot-tab-${key}`} accessibilityRole="button" accessibilityLabel={label}
                  onPress={() => setTab(key)}
                  style={[styles.tab, { backgroundColor: tab === key ? accent : cardSoft, borderColor: line }]}>
                  <Text style={{ color: tab === key ? "#FFFFFF" : ink, fontWeight: "700", fontSize: 11 }}>{label}</Text>
                </Pressable>
              ))}
            </View>

            {!enabled ? (
              <View testID="robot-off-banner" style={[styles.preview, { backgroundColor: cardSoft, borderColor: line }]}>
                <Text style={{ color: ink, fontSize: 13, fontWeight: "800" }}>🤖 Robot đang TẮT</Text>
                <Text style={{ color: muted, fontSize: 12, lineHeight: 17 }}>
                  Robot không trả lời/thực hiện lệnh, không báo cáo/thông báo khi tắt. Bấm "Robot: TẮT" ở trên để bật lại, hoặc thao tác thủ công trong app chính.
                </Text>
              </View>
            ) : null}
            <ScrollView key={`robot-session-${robotSession}`} style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
              {tab === "command" ? (
                <View style={{ gap: 8 }}>
                  <View style={styles.chips}>
                    {chips.map((chip) => (
                      <Pressable key={chip.cmd} accessibilityRole="button" accessibilityLabel={chip.cmd} onPress={() => updateCommand(chip.cmd)}
                        style={[styles.chip, { backgroundColor: wide ? cardSoft : chip.bg, borderColor: line }]}>
                        <Text style={{ color: wide ? ink : chip.fg, fontSize: 11, fontWeight: "700" }}>{chip.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "stretch" }}>
                    <TextInput
                      testID="robot-command-input"
                      value={command}
                      onChangeText={updateCommand}
                      multiline
                      placeholder="Gõ câu hỏi giá, bán hàng nhanh hoặc ghi chú sửa máy..."
                      placeholderTextColor={muted}
                      style={[styles.input, { flex: 1, color: ink, backgroundColor: cardSoft, borderColor: "rgba(59,130,246,0.35)" }]}
                    />
                    <Pressable testID="robot-ask" accessibilityRole="button" accessibilityLabel="Hỏi Robot"
                      onPress={ask} style={[styles.askBtn, { backgroundColor: "#2563EB" }]}>
                      <Text style={{ fontSize: 13 }}>🔍</Text>
                      <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 12 }}>Hỏi</Text>
                    </Pressable>
                  </View>
                  {enabled && command.trim() ? (
                    <View testID="robot-preview" style={[styles.preview, { backgroundColor: cardSoft, borderColor: line, opacity: previewStale && preview ? 0.55 : 1 }]}>
                      {!preview ? (
                        <Text testID="robot-preview-pending" style={{ color: muted, fontSize: 12, lineHeight: 17 }}>Đang đọc câu lệnh…</Text>
                      ) : (<>
                      {(() => { const st = robotResultState(preview); return (
                        <Text testID="robot-state" style={{
                          color: st.key === "sure" ? (wide ? "#6EE7B7" : "#047857")
                            : st.key === "check" ? (wide ? "#FCD34D" : "#B45309")
                            : (wide ? "#FDA4AF" : "#C2493E"),
                          fontSize: 12, fontWeight: "800", lineHeight: 16,
                        }}>{st.key === "sure" ? "●" : st.key === "check" ? "◐" : "○"} {st.label} — {st.detail}</Text>
                      ); })()}
                      {preview.answer ? <Text style={{ color: ink, fontSize: 12, lineHeight: 17 }}>{preview.answer}</Text> : null}
                      {preview.draft?.type === "import" ? (
                        <>
                          <Text testID="robot-import-draft-label" style={{ color: ink, fontSize: 12, fontWeight: "900" }}>
                            {IMPORT_DRAFT_LABEL} — chưa tăng tồn, không đưa vào Giỏ thanh toán
                          </Text>
                          <ImportPreviewTable rows={[preview.draft.preview]} ink={ink} muted={muted} line={line} />
                        </>
                      ) : null}
                      {(preview.draft || preview.navigate || !preview.answer ? [...new Set(preview.warnings)].filter((w) => w !== preview.answer
                        // Cảnh báo/lỗi đã hiện trong bảng Bản nháp kho
                        // phía trên thì không lặp lại ở danh sách dưới
                        // (01/01/2027: SKU tự sinh hiện 2 lần).
                        && !(preview.draft?.type === "import"
                          && [...preview.draft.preview.warnings, ...preview.draft.preview.errors].includes(w))) : []).map((w) => (
                        <Text key={w} style={{
                          color: preview.draft?.type === "import" && preview.draft.preview.checkStatus !== "red"
                            ? "#D97706" : wide ? "#FDA4AF" : "#C2493E",
                          fontSize: 12, lineHeight: 16,
                        }}>⚠ {w}</Text>
                      ))}
                      {preview.draft?.type === "ticket" ? preview.draft.ticket.parts.map((part, i) => (
                        part.where === "chờ khớp mã kho" ? (
                          <View key={`${i}:${part.name}`} testID={`robot-ticket-part-${i + 1}-source`}
                            style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                            <Text style={{ color: ink, fontSize: 11, fontWeight: "800" }}>
                              {part.name}: Chưa chọn nguồn
                            </Text>
                            {(["trong kho", "ngoài kho"] as const).map((src) => (
                              <Pressable key={src} testID={`robot-ticket-part-${i + 1}-source-${src === "trong kho" ? "in" : "out"}`}
                                accessibilityRole="button" accessibilityLabel={`${part.name} nguồn ${src}`}
                                onPress={() => { resetDuplicateGuard(); setPartSourceChoice((prev) => ({ ...prev, [`${i}:${part.name}`]: src })); }}
                                style={[styles.chip, { backgroundColor: partSourceChoice[`${i}:${part.name}`] === src ? accent : card, borderColor: line }]}>
                                <Text style={{ color: partSourceChoice[`${i}:${part.name}`] === src ? "#FFFFFF" : ink, fontSize: 11, fontWeight: "700" }}>
                                  {src === "trong kho" ? "Trong kho" : "Ngoài kho — chờ mua"}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        ) : null
                      )) : null}
                      {preview.draft || preview.navigate ? (
                        <Text style={{ color: muted, fontSize: 11 }}>
                          {preview.draft?.type === "import"
                            ? "Chưa tăng tồn — Thực hiện mở Bản nháp kho ở Kho tổng, anh bấm Xác nhận nhập kho mới cập nhật tồn. Không tạo đơn bán/công nợ/thanh toán/sổ quỹ."
                            : "Chưa ghi sổ / chưa trừ kho — Thực hiện mới điền form/đưa giỏ, xác nhận trong app chính mới ghi thật."}
                        </Text>
                      ) : null}
                      </>)}
                    </View>
                  ) : null}
                  <RobotExcelImport
                    products={dataset?.products ?? []}
                    isAdmin={isAdmin && showCost}
                    ink={ink} muted={muted} line={line} cardSoft={cardSoft}
                    upsertProduct={upsertProduct}
                    notify={notify}
                  />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                    {Platform.OS === "web" ? (
                      <Pressable testID="robot-voice-toggle" accessibilityRole="button" accessibilityLabel={voiceOn ? "Tắt giọng nói Robot" : "Bật giọng nói Robot"}
                        onPress={toggleVoice} style={[styles.chip, { backgroundColor: voiceOn ? accent : cardSoft, borderColor: line }]}>
                        <Text style={{ color: voiceOn ? "#FFFFFF" : ink, fontSize: 11, fontWeight: "700" }}>{voiceOn ? "🔊 Tiếng: BẬT" : "🔇 Tiếng: TẮT"}</Text>
                      </Pressable>
                    ) : (
                      <View testID="robot-voice-native-note" style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                        <Text style={{ color: muted, fontSize: 11, fontWeight: "700" }}>🔇 Tiếng: chỉ bản Windows/web</Text>
                      </View>
                    )}
                    <Pressable testID="robot-quick-status" accessibilityRole="button" accessibilityLabel="Báo cáo nhanh tiệm"
                      onPress={() => { setTab("report"); if (enabled) speak(quickReport); }}
                      style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                      <Text style={{ color: ink, fontSize: 11, fontWeight: "700" }}>📊 Báo nhanh</Text>
                    </Pressable>
                    <Pressable testID="robot-shake" accessibilityRole="button" accessibilityLabel="Lắc thử robot"
                      onPress={() => { closeRobot(); say(SHAKE_LINES[Math.floor(Math.random() * SHAKE_LINES.length)], "dizzy", 3200); }}
                      style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                      <Text style={{ color: ink, fontSize: 11, fontWeight: "700" }}>🌀 Lắc</Text>
                    </Pressable>
                    {FORCE_CHIPS.map((f) => (
                      <Pressable key={f.key} testID={`robot-force-${f.key}`} accessibilityRole="button" accessibilityLabel={`Ép loại lệnh ${f.label}`}
                        onPress={() => changeForce(f.key)}
                        style={[styles.chip, { backgroundColor: force === f.key ? accent : cardSoft, borderColor: line }]}>
                        <Text style={{ color: force === f.key ? "#FFFFFF" : ink, fontSize: 11, fontWeight: "700" }}>{f.key === "AUTO" ? "Tự nhận diện" : `Ép: ${f.label}`}</Text>
                      </Pressable>
                    ))}
                    <Pressable testID="robot-run" accessibilityRole="button" accessibilityLabel="Thực hiện lệnh Robot"
                      onPress={() => execute()} style={[styles.runBtnSmall, { backgroundColor: enabled ? "#2563EB" : "#8A93A3" }]}>
                      <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 12 }}>Thực hiện</Text>
                    </Pressable>
                  </View>
                  {log.length ? (
                    <View testID="robot-log" style={{ gap: 6 }}>
                      <Text style={[styles.sectionTitle, { color: ink }]}>Nhật ký trả lời</Text>
                      {log.map((line, i) => <Text key={`${i}-${line}`} style={{ color: muted, fontSize: 12, lineHeight: 17 }}>{line}</Text>)}
                    </View>
                  ) : null}
                  <View style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <Pressable testID="robot-memory-toggle" accessibilityRole="button"
                        accessibilityLabel={memoryOpen ? "Thu gọn bộ nhớ Robot" : "Mở bộ nhớ Robot"}
                        onPress={() => setMemoryOpen((v) => !v)} style={{ flex: 1 }}>
                        <Text style={{ color: wide ? "#A5B4FC" : "#4338CA", fontSize: 11, fontWeight: "800" }}>
                          🧠 Bộ nhớ Robot không giới hạn ({history.length}) {memoryOpen ? "▾" : "▸"}
                        </Text>
                      </Pressable>
                      {history.length ? (
                        <Pressable testID="robot-memory-clear" accessibilityRole="button" accessibilityLabel="Xóa bộ nhớ lệnh Robot"
                          onPress={() => { setHistory([]); AsyncStorage.removeItem(MEMORY_KEY).catch(() => {}); }}
                          style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                          <Text style={{ color: ink, fontSize: 12 }}>Xóa bộ nhớ</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    {memoryOpen ? (<>
                    <Text style={{ color: muted, fontSize: 11 }}>Chỉ lưu loại lệnh + model/linh kiện để gợi ý, không lưu nguyên văn/passcode/SĐT/IMEI/tiền.</Text>
                    <View testID="robot-history" style={{ gap: 6 }}>
                      {history.slice(0, historyVisible).map((h, i) => (
                        <Pressable key={`${h.at}-${i}`} accessibilityRole="button" accessibilityLabel={`Dùng lại lệnh ${h.text}`}
                          onPress={() => updateCommand(h.text)} style={[styles.historyRow, { backgroundColor: cardSoft, borderColor: line }]}>
                          <Text style={{ color: ink, fontSize: 13 }}>{h.text}</Text>
                        </Pressable>
                      ))}
                      {history.length > historyVisible ? (
                        <Pressable testID="robot-history-more" accessibilityRole="button"
                          accessibilityLabel={`Xem thêm lịch sử lệnh, đang hiện ${historyVisible} trên ${history.length}`}
                          onPress={() => setHistoryVisible((v) => v + 30)}
                          style={[styles.chip, { backgroundColor: cardSoft, borderColor: line, alignSelf: "center" }]}>
                          <Text style={{ color: ink, fontSize: 12 }}>Xem thêm ({historyVisible}/{history.length})</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    </>) : null}
                  </View>
                </View>
              ) : null}

              {tab === "ticket" ? (
                <View testID="robot-ticket-template" style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.sectionTitle, { color: ink }]}>THÔNG TIN PHIẾU</Text>
                    <Pressable testID="robot-tpl-blank" accessibilityRole="button"
                      accessibilityLabel="Phiếu tiếp nhận trống"
                      onPress={() => {
                        resetDuplicateGuard();
                        setTplCustomer(""); setTplPhone(""); setTplImei(""); setTplDevice("");
                        setTplLabor(""); setTplDiscount("");
                        setTplParts(defaultTplParts()); tplAutoRef.current = [];
                      }}
                      style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                      <Text style={{ color: ink, fontSize: 11, fontWeight: "800" }}>Phiếu tiếp nhận trống</Text>
                    </Pressable>
                  </View>
                  <Text style={{ color: muted, fontSize: 11 }}>Bản nháp trống: khách/SĐT/IMEI/thiết bị để trống, 4 dòng linh kiện — chưa tạo phiếu chính, chưa ghi sổ / chưa trừ kho.</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {([
                      ["robot-tpl-customer", "Khách hàng", tplCustomer, setTplCustomer, "VD: Nguyễn Văn A", undefined],
                      ["robot-tpl-phone", "SĐT khách", tplPhone, setTplPhone, "VD: 0912345678", "phone-pad"],
                      ["robot-tpl-imei", "IMEI máy", tplImei, setTplImei, "VD: 353456789012345", "number-pad"],
                      ["robot-tpl-device", "Thiết bị / mã máy", tplDevice, setTplDevice, "VD: iPhone XS / XS / A1920", undefined],
                    ] as const).map(([testID, label, value, setter, ph, kb]) => (
                      <View key={testID} style={{ flexGrow: 1, flexBasis: "47%", gap: 3 }}>
                        <Text style={{ color: muted, fontSize: 11, fontWeight: "800" }}>{label}</Text>
                        <TextInput testID={testID} value={value} onChangeText={setter}
                          placeholder={ph} placeholderTextColor={muted} keyboardType={kb as never}
                          accessibilityLabel={label}
                          style={[styles.tplInput, { color: ink, backgroundColor: cardSoft, borderColor: line }]} />
                      </View>
                    ))}
                  </View>
                  {tplDevice.trim() ? (
                    <Text testID="robot-tpl-device-model" style={{ color: muted, fontSize: 11, fontWeight: "700" }}>
                      {detectModel(tplDevice)
                        ? `Robot nhận diện model: ${detectModel(tplDevice)}`
                        : "Robot chưa nhận diện model — gõ VD: iPhone XS, XS Max, 13 Pro Max, Samsung A54 hoặc mã máy A1920."}
                    </Text>
                  ) : null}
                  {/* Phiếu grid hướng 2: Windows 2 cột thẻ linh kiện,
                      Android 1 cột (ô trong thẻ vẫn lưới 2 cột). */}
                  <View testID="robot-tpl-grid" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {tplParts.map((part, i) => {
                    const resolved = part.enabled && part.source !== "ngoài kho"
                      ? resolveRobotTicketTemplatePart(dataset, {
                        device: tplDevice, name: part.name, request: part.request,
                        source: part.source, sku: part.sku,
                      }) : null;
                    return (
                    <View key={i} testID={`robot-tpl-part-${i + 1}`}
                      style={[styles.tplCard, {
                        backgroundColor: cardSoft, borderColor: line, opacity: part.enabled ? 1 : 0.72,
                        flexGrow: 1, flexBasis: wide ? "48%" : "100%", minWidth: wide ? 250 : undefined,
                      }]}>
                      <View style={styles.rowBetween}>
                        <Text style={{ color: ink, fontSize: 13, fontWeight: "800" }}>Linh kiện {i + 1}</Text>
                        <View style={{ flexDirection: "row", gap: 6 }}>
                          <Pressable testID={`robot-tpl-part-${i + 1}-toggle`} accessibilityRole="switch"
                            accessibilityState={{ checked: part.enabled }}
                            accessibilityLabel={`Bật tắt Linh kiện ${i + 1}, đang ${part.enabled ? "bật" : "tắt"}`}
                            onPress={() => updateTplPart(i, { enabled: !part.enabled })}
                            style={[styles.chip, { backgroundColor: part.enabled ? accent : card, borderColor: line }]}>
                            <Text style={{ color: part.enabled ? "#FFFFFF" : ink, fontSize: 11, fontWeight: "800" }}>{part.enabled ? "BẬT" : "TẮT"}</Text>
                          </Pressable>
                          <Pressable testID={`robot-tpl-part-${i + 1}-remove`} accessibilityRole="button"
                            accessibilityLabel={`Xóa khối Linh kiện ${i + 1}`}
                            onPress={() => { resetDuplicateGuard(); tplAutoRef.current.splice(i, 1); setTplParts((prev) => prev.length <= 1 ? prev : prev.filter((_, j) => j !== i)); }}
                            style={[styles.chip, { backgroundColor: card, borderColor: line }]}>
                            <Text style={{ color: ink, fontSize: 11, fontWeight: "700" }}>Xóa</Text>
                          </Pressable>
                        </View>
                      </View>
                      {part.enabled ? (
                        <View style={{ gap: 6 }}>
                          <View style={{ gap: 3 }}>
                            <Text style={{ color: muted, fontSize: 11, fontWeight: "800" }}>Tên linh kiện</Text>
                            <TextInput testID={`robot-tpl-part-${i + 1}-name`} value={part.name}
                              onChangeText={(v) => updateTplPart(i, { name: v })}
                              placeholder="VD: Pin iPhone XS / linh kiện pin" placeholderTextColor={muted}
                              accessibilityLabel={`Linh kiện ${i + 1} tên linh kiện`}
                              style={[styles.tplInput, { color: ink, backgroundColor: card, borderColor: line }]} />
                          </View>
                          <View style={{ gap: 3 }}>
                            <Text style={{ color: muted, fontSize: 11, fontWeight: "800" }}>Yêu cầu thay</Text>
                            <TextInput testID={`robot-tpl-part-${i + 1}-request`} value={part.request}
                              onChangeText={(v) => updateTplPart(i, { request: v })}
                              placeholder="VD: Thay pin mới" placeholderTextColor={muted}
                              accessibilityLabel={`Linh kiện ${i + 1} yêu cầu thay`}
                              style={[styles.tplInput, { color: ink, backgroundColor: card, borderColor: line }]} />
                          </View>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                            <Text style={{ color: muted, fontSize: 11, fontWeight: "800" }}>Nguồn linh kiện</Text>
                            <Pressable testID={`robot-tpl-part-${i + 1}-source-in`} accessibilityRole="button"
                              accessibilityLabel={`Linh kiện ${i + 1} nguồn Trong kho`}
                              onPress={() => updateTplPart(i, { source: part.source === "trong kho" ? "" : "trong kho" })}
                              style={[styles.chip, { backgroundColor: part.source === "trong kho" ? accent : card, borderColor: line }]}>
                              <Text style={{ color: part.source === "trong kho" ? "#FFFFFF" : ink, fontSize: 11, fontWeight: "700" }}>Trong kho</Text>
                            </Pressable>
                            <Pressable testID={`robot-tpl-part-${i + 1}-source-out`} accessibilityRole="button"
                              accessibilityLabel={`Linh kiện ${i + 1} nguồn Ngoài kho`}
                              onPress={() => updateTplPart(i, { source: part.source === "ngoài kho" ? "" : "ngoài kho" })}
                              style={[styles.chip, { backgroundColor: part.source === "ngoài kho" ? accent : card, borderColor: line }]}>
                              <Text style={{ color: part.source === "ngoài kho" ? "#FFFFFF" : ink, fontSize: 11, fontWeight: "700" }}>Ngoài kho</Text>
                            </Pressable>
                          </View>
                          <Text testID={`robot-tpl-part-${i + 1}-source-state`}
                            style={{ color: part.source ? muted : (wide ? "#FCD34D" : "#B45309"), fontSize: 11, fontWeight: "700", lineHeight: 15 }}>
                            {part.source === "trong kho"
                              ? "Nguồn: Trong kho — Robot khớp mã/giá/tồn kho thật, chưa xuất kho."
                              : part.source === "ngoài kho"
                                ? "Nguồn: Ngoài kho — mua ngoài, anh tự ghi Giá gốc/Giá khách, không trừ tồn kho."
                                : "Nguồn: Chưa chọn — kho có món khớp thì Trong kho, không có thì Ngoài kho · chờ mua; bấm chip để chốt một chạm."}
                          </Text>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                            {([
                              ["sku", "Mã kho (SKU)", part.sku, "VD: PIN-IPXS — trống Robot tự khớp", true],
                              ["status", "Trạng thái", part.status, "VD: Còn hàng · tồn 3", false],
                              ...(showCost ? [["cost", "Giá gốc", part.cost, "VD: 200.000", false] as const] : []),
                              ["sale", "Giá khách", part.sale, "VD: 400.000", false],
                            ] as const).map(([field, label, value, ph, isSku]) => (
                              <View key={field} style={{ flexGrow: 1, flexBasis: "47%", gap: 3 }}>
                                <Text style={{ color: muted, fontSize: 11, fontWeight: "800" }}>{label}</Text>
                                <TextInput testID={`robot-tpl-part-${i + 1}-${field}`} value={value}
                                  onChangeText={(v) => updateTplPart(i, { [field]: v } as Partial<RobotTicketTemplatePart>)}
                                  placeholder={ph} placeholderTextColor={muted}
                                  autoCapitalize={isSku ? "characters" : "none"}
                                  keyboardType={field === "cost" || field === "sale" ? "number-pad" : "default"}
                                  accessibilityLabel={`Linh kiện ${i + 1} ${label}`}
                                  style={[styles.tplInput, { color: ink, backgroundColor: card, borderColor: line }]} />
                              </View>
                            ))}
                          </View>
                          {resolved ? (
                            <Text testID={`robot-tpl-part-${i + 1}-match`}
                              style={{ color: resolved.inStock ? (wide ? "#6EE7B7" : "#047857") : (wide ? "#FDA4AF" : "#C2493E"), fontSize: 11, fontWeight: "700", lineHeight: 15 }}>
                              {resolved.inStock ? "✓ Khớp kho" : "⚠ Hết hàng"}: {resolved.product.sku} · {resolved.product.name} · {resolved.statusText}
                              {resolved.product.price > 0 ? ` · Giá khách ${resolved.product.price.toLocaleString("vi-VN")}đ` : " · chưa có giá bán"}
                              {showCost && resolved.product.cost > 0 ? ` · Giá gốc ${resolved.product.cost.toLocaleString("vi-VN")}đ` : ""}
                              {resolved.count > 1 ? ` · kho có ${resolved.count} món khớp, kiểm lại mã/giá` : ""}
                            </Text>
                          ) : (part.name.trim() || part.request.trim() || part.sku.trim()) && part.source !== "ngoài kho" ? (
                            <Text testID={`robot-tpl-part-${i + 1}-match`}
                              style={{ color: wide ? "#FCD34D" : "#B45309", fontSize: 11, fontWeight: "700", lineHeight: 15 }}>
                              {part.source === "trong kho"
                                ? "Chưa chọn nguồn — mã kho chưa khớp, chọn lại mã hoặc bấm Ngoài kho (chờ mua linh kiện). Chưa xuất kho/ghi tiền."
                                : "Chưa có trong kho — khi xác nhận sẽ là Ngoài kho · chờ mua linh kiện, điền Giá gốc/Giá khách tay; hoặc chọn Trong kho + mã nếu kho có món này."}
                            </Text>
                          ) : null}
                        </View>
                      ) : (
                        <Text style={{ color: muted, fontSize: 11 }}>Đã tắt — không tính tổng, không gửi phiếu. Bật lại giữ nguyên đã điền.</Text>
                      )}
                    </View>
                    );
                  })}
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Pressable testID="robot-tpl-add-part" accessibilityRole="button" accessibilityLabel="Thêm linh kiện"
                      onPress={() => { resetDuplicateGuard(); tplAutoRef.current.push({}); setTplParts((prev) => [...prev, emptyRobotTicketTemplatePart()]); }}
                      style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                      <Text style={{ color: ink, fontSize: 11, fontWeight: "800" }}>[+ Thêm linh kiện]</Text>
                    </Pressable>
                    <Pressable testID="robot-tpl-remove-empty" accessibilityRole="button" accessibilityLabel="Bớt khối linh kiện trống"
                      onPress={() => { resetDuplicateGuard(); setTplParts((prev) => { const keptIdx = prev.map((x, j) => (tplPartIsEmpty(x) ? -1 : j)).filter((j) => j >= 0); tplAutoRef.current = keptIdx.length ? keptIdx.map((j) => tplAutoRef.current[j] || {}) : tplAutoRef.current.slice(0, 1); return keptIdx.length ? keptIdx.map((j) => prev[j]) : prev.slice(0, 1); }); }}
                      style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                      <Text style={{ color: ink, fontSize: 11, fontWeight: "700" }}>Bớt khối trống</Text>
                    </Pressable>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {([
                      ["robot-tpl-labor", "Tiền công (nếu có)", tplLabor, setTplLabor],
                      ["robot-tpl-discount", "Giảm giá (nếu có)", tplDiscount, setTplDiscount],
                    ] as const).map(([testID, label, value, setter]) => (
                      <View key={testID} style={{ flexGrow: 1, flexBasis: "47%", gap: 3 }}>
                        <Text style={{ color: muted, fontSize: 11, fontWeight: "800" }}>{label}</Text>
                        <TextInput testID={testID} value={value} onChangeText={setter}
                          placeholder="VD: 100.000" placeholderTextColor={muted} keyboardType="number-pad"
                          accessibilityLabel={label}
                          style={[styles.tplInput, { color: ink, backgroundColor: cardSoft, borderColor: line }]} />
                      </View>
                    ))}
                  </View>
                  <Text testID="robot-tpl-total" style={{ color: ink, fontSize: 13, fontWeight: "800", lineHeight: 18 }}>
                    {tplPricing.complete
                      ? `Tổng dự kiến: ${tplTotal.toLocaleString("vi-VN")}đ`
                      : `Tạm tính phần đã có giá: ${tplTotal.toLocaleString("vi-VN")}đ — chưa đủ giá/nguồn${
                        tplPricing.missingPriceParts.length ? ` (thiếu Giá khách Linh kiện ${tplPricing.missingPriceParts.join(", ")})` : ""}${
                        tplPricing.missingSourceParts.length ? ` (chưa chọn Nguồn Linh kiện ${tplPricing.missingSourceParts.join(", ")})` : ""}, Robot không tự bịa giá.`}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Pressable testID="robot-tpl-save-draft" accessibilityRole="button" accessibilityLabel="Lưu bản nháp phiếu"
                      onPress={saveTicketDraft}
                      style={[styles.runBtn, { flexGrow: 1, flexBasis: "47%", backgroundColor: cardSoft, borderWidth: 1, borderColor: line }]}>
                      <Text style={{ color: ink, fontWeight: "800", fontSize: 13 }}>Lưu bản nháp</Text>
                    </Pressable>
                    <Pressable testID="robot-tpl-load-draft" accessibilityRole="button" accessibilityLabel="Mở bản nháp phiếu đã lưu"
                      onPress={loadTicketDraft}
                      style={[styles.runBtn, { flexGrow: 1, flexBasis: "47%", backgroundColor: cardSoft, borderWidth: 1, borderColor: line }]}>
                      <Text style={{ color: ink, fontWeight: "800", fontSize: 13 }}>Mở bản nháp đã lưu</Text>
                    </Pressable>
                  </View>
                  <Pressable testID="robot-tpl-run" accessibilityRole="button" accessibilityLabel="Kiểm tra và xác nhận tạo phiếu chính"
                    onPress={runTicketTemplate} style={[styles.runBtn, { backgroundColor: enabled ? "#2563EB" : "#8A93A3" }]}>
                    <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>Kiểm tra &amp; xác nhận tạo phiếu chính</Text>
                  </Pressable>
                  <Text style={{ color: muted, fontSize: 11, lineHeight: 15 }}>
                    Lưu bản nháp chỉ lưu trên máy. Xác nhận tạo phiếu chính mới điền form phiếu app chính để anh kiểm/lưu — Robot không tự ghi tiền/trừ kho.
                  </Text>
                </View>
              ) : null}

              {tab === "notifications" && enabled ? (
                <View testID="robot-notifications" style={{ gap: 8 }}>
                  {notifications.length === 0 ? <Text style={{ color: muted, fontSize: 14 }}>Không có thông báo lúc này.</Text>
                    : notifications.map((n) => (
                      <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={`${n.title}. ${n.sub}`}
                        onPress={() => { closeRobot(); router.navigate(n.route as never); }}
                        style={[styles.listRow, { backgroundColor: cardSoft, borderColor: line }]}>
                        <Text style={{ color: ink, fontWeight: "700", fontSize: 14 }}>{n.title}</Text>
                        <Text style={{ color: muted, fontSize: 12 }}>{n.sub}</Text>
                      </Pressable>
                    ))}
                </View>
              ) : null}

              {tab === "tickets" && enabled ? (
                <View style={{ gap: 8 }}>
                  <TextInput testID="robot-ticket-search" value={ticketQuery} onChangeText={setTicketQuery}
                    placeholder="Tìm phiếu theo khách / model / trạng thái…" placeholderTextColor={muted}
                    style={[styles.searchInput, { color: ink, backgroundColor: cardSoft, borderColor: line }]} />
                  <View testID="robot-ticket-board" style={{ gap: 8 }}>
                    {filteredTickets.length === 0 ? <Text style={{ color: muted, fontSize: 14 }}>Không có phiếu khớp.</Text>
                      : filteredTickets.map((t) => (
                        <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={`Phiếu ${t.customerName} ${t.model} ${t.status}`}
                          onPress={() => { closeRobot(); router.navigate("/(tabs)/repairs" as never); }}
                          style={[styles.listRow, { backgroundColor: cardSoft, borderColor: line }]}>
                          <Text style={{ color: ink, fontWeight: "700", fontSize: 14 }}>{t.customerName} · {t.model} · {t.status}</Text>
                          <Text style={{ color: muted, fontSize: 12 }}>
                            Tổng {t.total.toLocaleString("vi-VN")}đ · Đã thu {t.paid.toLocaleString("vi-VN")}đ · {t.remaining > 0 ? `${t.remainingLabel} ${t.remaining.toLocaleString("vi-VN")}đ` : t.remainingLabel}
                          </Text>
                        </Pressable>
                      ))}
                  </View>
                </View>
              ) : null}

              {tab === "report" && enabled ? (
                <View style={{ gap: 10 }}>
                  <Text testID="robot-report" style={[styles.preview, { color: ink, backgroundColor: cardSoft, borderColor: line, fontSize: 14, lineHeight: 20 }]}>{quickReport}</Text>
                  <Text style={[styles.sectionTitle, { color: ink }]}>Ghi nhanh (chỉ lưu cấu trúc)</Text>
                  <Text style={{ color: muted, fontSize: 12 }}>Chỉ lưu loại việc/danh mục/model/SKU/linh kiện/ngày hẹn — chữ tự do, số, tên, SĐT, passcode, tiền đều bị bỏ. Bấm mẫu lịch sử để dùng lại làm lệnh.</Text>
                  <View style={styles.chips}>
                    {NOTE_CHIPS.map((chip) => (
                      <Pressable key={chip} accessibilityRole="button" accessibilityLabel={`Mẫu ghi nhanh ${chip}`} onPress={() => setQuickNote(chip)}
                        style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                        <Text style={{ color: ink, fontSize: 12 }}>{chip}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput testID="robot-quick-note-input" value={quickNote} onChangeText={setQuickNote} multiline
                    placeholder="Chọn mẫu ở trên hoặc ghi việc: tạo phiếu thay pin iPhone 13, hẹn ngày mai…" placeholderTextColor={muted}
                    style={[styles.input, { color: ink, backgroundColor: cardSoft, borderColor: line, minHeight: 56 }]} />
                  {quickNotePreview ? (
                    <Text testID="robot-quick-note-preview" style={{ color: muted, fontSize: 12 }}>Sẽ lưu: {quickNotePreview}</Text>
                  ) : null}
                  <Pressable testID="robot-quick-note-save" accessibilityRole="button" accessibilityLabel="Lưu ghi nhanh"
                    onPress={saveQuickNote} style={[styles.runBtn, { backgroundColor: accent }]}>
                    <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>Lưu ghi nhanh</Text>
                  </Pressable>
                  <View testID="robot-quick-notes" style={{ gap: 6 }}>
                    {notes.slice(0, notesVisible).map((n, i) => (
                      <View key={`${n.at}-${i}`} style={[styles.listRow, { backgroundColor: cardSoft, borderColor: line }]}>
                        <Pressable accessibilityRole="button" accessibilityLabel={`Dùng lại ghi nhanh ${n.text}`}
                          onPress={() => { updateCommand(n.text); setTab("command"); }}>
                          <Text style={{ color: ink, fontSize: 13.5 }}>{n.text}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" accessibilityLabel="Xóa ghi nhanh này"
                          onPress={() => { const next = notes.filter((_, j) => j !== i); setNotes(next); persist(NOTES_KEY, next); }}>
                          <Text style={{ color: muted, fontSize: 12 }}>Xóa</Text>
                        </Pressable>
                      </View>
                    ))}
                    {notes.length > notesVisible ? (
                      <Pressable testID="robot-notes-more" accessibilityRole="button"
                        accessibilityLabel={`Xem thêm ghi nhanh, đang hiện ${notesVisible} trên ${notes.length}`}
                        onPress={() => setNotesVisible((v) => v + 30)}
                        style={[styles.chip, { backgroundColor: cardSoft, borderColor: line, alignSelf: "center" }]}>
                        <Text style={{ color: ink, fontSize: 12 }}>Xem thêm ({notesVisible}/{notes.length})</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  robotBtn: {
    position: "absolute", width: 54, height: 56, zIndex: 40,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#2563EB", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.28, shadowRadius: 10, elevation: 8,
  },
  // Bong bóng gọn ngang tầm mascot (đáy 4, cao ~2 dòng 11px): không
  // vươn lên vùng số tiền phía trên như bong bóng 220px/bottom 22 cũ.
  bubble: {
    position: "absolute", bottom: 4, borderWidth: 1,
    borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8, zIndex: 41,
    shadowColor: "#000000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.18, shadowRadius: 16, elevation: 9,
  },
  robotBadge: {
    position: "absolute", top: -3, right: -3, minWidth: 17, height: 17, borderRadius: 999,
    backgroundColor: "#E11D48", alignItems: "center", justifyContent: "center", paddingHorizontal: 5,
  },
  robotBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end", padding: 10 },
  backdropWide: { justifyContent: "center", alignItems: "center", padding: 26 },
  sheet: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 10, width: "100%", maxWidth: 640, alignSelf: "center" },
  sheetWide: { maxWidth: 620, borderRadius: 22, padding: 18 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 15, fontWeight: "800", lineHeight: 19 },
  sub: { fontSize: 11, marginTop: 2 },
  toggle: { minHeight: 44, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  close: { width: 44, height: 44, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tab: { minHeight: 44, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 36, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, minHeight: 52, fontSize: 13, lineHeight: 18, textAlignVertical: "top" },
  tplInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, minHeight: 38, fontSize: 13, minWidth: 0 },
  tplCard: { borderWidth: 1, borderRadius: 14, padding: 10, gap: 7 },
  searchInput: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 50, fontSize: 15 },
  // minHeight cố định: hộp preview không co/giãn theo số dòng cảnh
  // báo khi gõ từng ký tự (modal Windows căn giữa nên đổi chiều cao
  // là cả hộp nhảy = nhấp nháy video 30/12).
  preview: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6, minHeight: 104 },
  runBtn: { minHeight: 46, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  askBtn: { width: 58, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 2 },
  runBtnSmall: { minHeight: 40, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  // 44px nền sáng, không overflow hidden: mascot 34px (cao 35,7) hiện
  // đủ ăng-ten/tai/thân, không bị nền xanh đậm nuốt/cắt như 36px cũ.
  headIcon: { width: 44, height: 44, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  historyRow: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48, justifyContent: "center" },
  listRow: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 3, minHeight: 52, justifyContent: "center" },
});
