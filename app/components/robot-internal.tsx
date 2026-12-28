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
  KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput,
  useWindowDimensions, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { floatingNavTopOffset } from "@/lib/floating-nav";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStore } from "@/lib/store-provider";
import {
  appendRobotMemoryEntry, appendRobotQuickNote, buildRobotLogLine, buildRobotMemoryEntry,
  buildRobotNotifications, buildRobotQuickReport, buildRobotStructuredNote, buildRobotTicketBoard,
  migrateRobotMemoryEntries, migrateRobotQuickNotes, parseRobotCommand, plain, shouldBlockRobotDuplicate,
  type RobotForceIntent, type RobotMemoryEntry, type RobotResult,
} from "@/features/ai-bot/robot-intent";
import { setRobotPendingAction } from "@/features/ai-bot/robot-draft-store";

const MEMORY_KEY = "tiemmay.robot.memory.v1";
const NOTES_KEY = "tiemmay.robot.quick-notes.v1";
const ENABLED_KEY = "tiemmay.robot.enabled.v1";
const VOICE_KEY = "tiemmay.robot.voice.v1";

const CHIPS = [
  "Tạo phiếu thay pin iPhone 13",
  "Bán cường lực",
  "Bán dây sạc và cường lực",
  "Hỏi tồn pin iPhone 13",
  "Công nợ",
  "Báo cáo",
  "Mở Kho hàng",
  "Chi điện nước",
];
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
type RobotTab = "command" | "notifications" | "tickets" | "report";

export function RobotInternal() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = Platform.OS === "web" && width >= 700;
  const { dataset, period, notify } = useStore();
  const { isAdmin, roleLoaded } = useIsAdmin();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<RobotTab>("command");
  const [enabled, setEnabled] = useState(true);
  const [voiceOn, setVoiceOn] = useState(false);
  const [command, setCommand] = useState("");
  const [force, setForce] = useState<RobotForceIntent>("AUTO");
  const [preview, setPreview] = useState<RobotResult | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [history, setHistory] = useState<RobotMemoryEntry[]>([]);
  const [notes, setNotes] = useState<RobotMemoryEntry[]>([]);
  const [quickNote, setQuickNote] = useState("");
  const [ticketQuery, setTicketQuery] = useState("");
  // Phân trang HIỂN THỊ lịch sử/ghi nhanh (lưu trữ vẫn không giới hạn).
  const [historyVisible, setHistoryVisible] = useState(30);
  const [notesVisible, setNotesVisible] = useState(30);
  // Sheet/modal app chính đang mở -> ẩn nút robot, không che nút
  // đóng/lưu của form (393px). Web: RN Modal render aria-modal=true;
  // native: Modal là cửa sổ riêng nằm trên robot nên không cần dò.
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetOpenRef = useRef(false);
  const executingRef = useRef(false);
  const lastExecutedRef = useRef<{ fingerprint: string; at: number } | null>(null);
  const migratedRef = useRef(false);
  // Phiên mới (mở lại panel) hoặc sửa lệnh = reset chống trùng, bán lại
  // cùng lệnh được; chỉ bấm đúp trong cùng phiên/cửa sổ ngắn mới chặn.
  const resetDuplicateGuard = () => { lastExecutedRef.current = null; };

  const ctx = useMemo(
    () => (dataset ? { dataset, isAdmin, period } : null),
    [dataset, isAdmin, period],
  );
  const notifications = useMemo(() => (ctx ? buildRobotNotifications(ctx) : []), [ctx]);
  const ticketBoard = useMemo(() => (ctx ? buildRobotTicketBoard(ctx) : []), [ctx]);
  const quickReport = useMemo(() => (ctx ? buildRobotQuickReport(ctx) : ""), [ctx]);

  useEffect(() => {
    if (!dataset || migratedRef.current) return;
    migratedRef.current = true;
    let alive = true;
    (async () => {
      try {
        const [mem, nts, en, vc] = await Promise.all([
          AsyncStorage.getItem(MEMORY_KEY), AsyncStorage.getItem(NOTES_KEY),
          AsyncStorage.getItem(ENABLED_KEY), AsyncStorage.getItem(VOICE_KEY),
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
        if (en != null) setEnabled(en === "1");
        if (vc != null) setVoiceOn(vc === "1");
      } catch { /* bộ nhớ hỏng thì bắt đầu trống, app chính vẫn chạy */ }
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
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal", "style"] });
    return () => observer.disconnect();
  }, []);

  // Preview debounce 130ms: gõ không chạy parser từng phím, preview
  // không ghi gì (parser thuần đọc dataset).
  useEffect(() => {
    if (!open || !ctx || !command.trim()) { setPreview(null); return; }
    const t = setTimeout(() => {
      try { setPreview(parseRobotCommand(command, ctx, { forceIntent: force })); }
      catch { setPreview(null); }
    }, 130);
    return () => clearTimeout(t);
  }, [open, ctx, command, force]);

  if (!dataset || !roleLoaded) return null;

  const ink = wide ? "#F4F7FA" : "#0A0B0F";
  const muted = wide ? "rgba(244,247,250,0.66)" : "#5F646E";
  const card = wide ? "#1C1D26" : "#FFFFFF";
  const cardSoft = wide ? "rgba(255,255,255,0.07)" : "#F2F7FD";
  const line = wide ? "rgba(255,255,255,0.14)" : "rgba(110,155,200,0.45)";
  const accent = "#0A7AFF";
  const onSales = pathname.includes("sales");
  const robotBottom = wide ? 96 : floatingNavTopOffset(insets.bottom) + (onSales ? 76 : 10);

  const persist = (key: string, value: unknown) => {
    AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
  };

  const updateCommand = (v: string) => { resetDuplicateGuard(); setCommand(v); };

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

  const execute = () => {
    if (executingRef.current) return; // chống bấm chồng/mở chồng modal
    if (!enabled) { notify("info", "Bot AI đang tắt — bật lại trong panel Robot hoặc thao tác thủ công."); return; }
    if (!ctx || !command.trim()) return;
    executingRef.current = true;
    setTimeout(() => { executingRef.current = false; }, 700);
    let result: RobotResult;
    try { result = parseRobotCommand(command, ctx, { forceIntent: force }); }
    catch { notify("error", "Robot gặp lỗi khi đọc câu lệnh — app chính vẫn thao tác thủ công được."); return; }

    // Bộ nhớ + nhật ký chỉ lưu cấu trúc intent/thực thể, không nguyên văn.
    const nextHistory = appendRobotMemoryEntry(history, buildRobotMemoryEntry(result, command, Date.now(), dataset), dataset);
    setHistory(nextHistory);
    persist(MEMORY_KEY, nextHistory);
    const logLine = buildRobotLogLine(result, command, dataset);
    setLog((prev) => [logLine, ...prev]);
    speak(result.answer);

    const fingerprint = `${plain(command)}|${force}`;
    const actionable = result.draft && (result.ok || result.draft.type === "ticket" || result.draft.type === "import");
    if (result.navigate) {
      setOpen(false);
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
      setOpen(false);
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
    AsyncStorage.setItem(ENABLED_KEY, next ? "1" : "0").catch(() => {});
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

  return (
    <>
      {!sheetOpen ? (
      <Pressable
        testID="robot-internal-open"
        accessibilityRole="button"
        accessibilityLabel={enabled ? "Mở Robot AI nội bộ" : "Robot AI đang tắt, bấm để mở"}
        onPress={() => { resetDuplicateGuard(); setOpen(true); }}
        style={[styles.robotBtn, { bottom: robotBottom, right: wide ? 24 : 14, backgroundColor: enabled ? accent : "#8A93A3" }]}
      >
        <Text style={styles.robotGlyph}>🤖</Text>
        {notifications.length > 0 ? (
          <View style={styles.robotBadge}><Text style={styles.robotBadgeText}>{notifications.length > 99 ? "99+" : notifications.length}</Text></View>
        ) : null}
      </Pressable>
      ) : null}

      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)} statusBarTranslucent navigationBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.backdrop, wide && styles.backdropWide]}>
          <View
            testID="robot-internal-panel"
            style={[styles.sheet, wide && styles.sheetWide, {
              backgroundColor: card, borderColor: line,
              paddingBottom: Math.max(insets.bottom, 12) + 6,
              maxHeight: wide ? "88%" : "92%",
            }]}
          >
            <View style={styles.head}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.title, { color: ink }]}>Robot AI nội bộ</Text>
                <Text style={[styles.sub, { color: muted }]}>Bot nội bộ · {enabled ? "Sẵn sàng" : "Đang tắt"} · {dataset.products.length} món kho thật</Text>
              </View>
              <Pressable testID="robot-toggle" accessibilityRole="button" accessibilityLabel={enabled ? "Tắt Bot AI" : "Bật Bot AI"}
                onPress={toggleEnabled} style={[styles.toggle, { backgroundColor: enabled ? accent : cardSoft, borderColor: line }]}>
                <Text style={{ color: enabled ? "#FFFFFF" : ink, fontWeight: "700", fontSize: 13 }}>{enabled ? "Bot AI: Bật" : "Bot AI: Tắt"}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng Robot" onPress={() => setOpen(false)}
                style={[styles.close, { backgroundColor: cardSoft, borderColor: line }]}>
                <Text style={{ color: ink, fontSize: 15 }}>✕</Text>
              </Pressable>
            </View>

            <View style={styles.tabs}>
              {([
                ["command", "Lệnh"], ["notifications", `Thông báo${notifications.length ? ` (${notifications.length})` : ""}`],
                ["tickets", "Bảng phiếu"], ["report", "Báo cáo"],
              ] as Array<[RobotTab, string]>).map(([key, label]) => (
                <Pressable key={key} testID={`robot-tab-${key}`} accessibilityRole="button" accessibilityLabel={label}
                  onPress={() => setTab(key)}
                  style={[styles.tab, { backgroundColor: tab === key ? accent : cardSoft, borderColor: line }]}>
                  <Text style={{ color: tab === key ? "#FFFFFF" : ink, fontWeight: "700", fontSize: 13 }}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
              {tab === "command" ? (
                <View style={{ gap: 10 }}>
                  <Text testID="robot-quick-report" style={[styles.reportStrip, { color: ink, backgroundColor: cardSoft, borderColor: line }]}>{quickReport}</Text>
                  <View style={styles.chips}>
                    {CHIPS.map((chip) => (
                      <Pressable key={chip} accessibilityRole="button" accessibilityLabel={chip} onPress={() => updateCommand(chip)}
                        style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                        <Text style={{ color: ink, fontSize: 12.5 }}>{chip}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.chips}>
                    {FORCE_CHIPS.map((f) => (
                      <Pressable key={f.key} testID={`robot-force-${f.key}`} accessibilityRole="button" accessibilityLabel={`Ép loại lệnh ${f.label}`}
                        onPress={() => setForce(f.key)}
                        style={[styles.chip, { backgroundColor: force === f.key ? accent : cardSoft, borderColor: line }]}>
                        <Text style={{ color: force === f.key ? "#FFFFFF" : ink, fontSize: 12.5, fontWeight: "700" }}>{f.label}</Text>
                      </Pressable>
                    ))}
                    <Pressable testID="robot-voice-toggle" accessibilityRole="button" accessibilityLabel={voiceOn ? "Tắt giọng nói Robot" : "Bật giọng nói Robot"}
                      onPress={toggleVoice} style={[styles.chip, { backgroundColor: voiceOn ? accent : cardSoft, borderColor: line }]}>
                      <Text style={{ color: voiceOn ? "#FFFFFF" : ink, fontSize: 12.5, fontWeight: "700" }}>{voiceOn ? "Giọng nói: Bật" : "Giọng nói: Tắt"}</Text>
                    </Pressable>
                  </View>
                  <TextInput
                    testID="robot-command-input"
                    value={command}
                    onChangeText={updateCommand}
                    multiline
                    placeholder="Ghi 1 đoạn: tạo phiếu / bán / nhập kho / hỏi giá, tồn, nợ, doanh thu / thu chi / mở màn…"
                    placeholderTextColor={muted}
                    style={[styles.input, { color: ink, backgroundColor: cardSoft, borderColor: line }]}
                  />
                  {preview ? (
                    <View testID="robot-preview" style={[styles.preview, { backgroundColor: cardSoft, borderColor: line }]}>
                      {preview.answer ? <Text style={{ color: ink, fontSize: 14, lineHeight: 20 }}>{preview.answer}</Text> : null}
                      {preview.warnings.map((w) => (
                        <Text key={w} style={{ color: wide ? "#FDA4AF" : "#C2493E", fontSize: 13, lineHeight: 18 }}>⚠ {w}</Text>
                      ))}
                      <Text style={{ color: muted, fontSize: 12 }}>Preview chưa ghi gì — bấm Thực hiện mới điền form/đưa giỏ.</Text>
                    </View>
                  ) : null}
                  <Pressable testID="robot-run" accessibilityRole="button" accessibilityLabel="Thực hiện lệnh Robot"
                    onPress={execute} style={[styles.runBtn, { backgroundColor: enabled ? accent : "#8A93A3" }]}>
                    <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>Thực hiện</Text>
                  </Pressable>
                  {log.length ? (
                    <View testID="robot-log" style={{ gap: 6 }}>
                      <Text style={[styles.sectionTitle, { color: ink }]}>Nhật ký trả lời</Text>
                      {log.map((line, i) => <Text key={`${i}-${line}`} style={{ color: muted, fontSize: 12.5, lineHeight: 17 }}>{line}</Text>)}
                    </View>
                  ) : null}
                  <View style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.sectionTitle, { color: ink }]}>Bộ nhớ lệnh ({history.length}, không giới hạn)</Text>
                      {history.length ? (
                        <Pressable testID="robot-memory-clear" accessibilityRole="button" accessibilityLabel="Xóa bộ nhớ lệnh Robot"
                          onPress={() => { setHistory([]); AsyncStorage.removeItem(MEMORY_KEY).catch(() => {}); }}
                          style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                          <Text style={{ color: ink, fontSize: 12.5 }}>Xóa bộ nhớ</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <Text style={{ color: muted, fontSize: 12 }}>Chỉ lưu loại lệnh + model/linh kiện để gợi ý, không lưu nguyên văn/passcode/SĐT/IMEI/tiền.</Text>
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
                          <Text style={{ color: ink, fontSize: 12.5 }}>Xem thêm ({historyVisible}/{history.length})</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </View>
              ) : null}

              {tab === "notifications" ? (
                <View testID="robot-notifications" style={{ gap: 8 }}>
                  {notifications.length === 0 ? <Text style={{ color: muted, fontSize: 14 }}>Không có thông báo lúc này.</Text>
                    : notifications.map((n) => (
                      <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={`${n.title}. ${n.sub}`}
                        onPress={() => { setOpen(false); router.navigate(n.route as never); }}
                        style={[styles.listRow, { backgroundColor: cardSoft, borderColor: line }]}>
                        <Text style={{ color: ink, fontWeight: "700", fontSize: 14 }}>{n.title}</Text>
                        <Text style={{ color: muted, fontSize: 12.5 }}>{n.sub}</Text>
                      </Pressable>
                    ))}
                </View>
              ) : null}

              {tab === "tickets" ? (
                <View style={{ gap: 8 }}>
                  <TextInput testID="robot-ticket-search" value={ticketQuery} onChangeText={setTicketQuery}
                    placeholder="Tìm phiếu theo khách / model / trạng thái…" placeholderTextColor={muted}
                    style={[styles.searchInput, { color: ink, backgroundColor: cardSoft, borderColor: line }]} />
                  <View testID="robot-ticket-board" style={{ gap: 8 }}>
                    {filteredTickets.length === 0 ? <Text style={{ color: muted, fontSize: 14 }}>Không có phiếu khớp.</Text>
                      : filteredTickets.map((t) => (
                        <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={`Phiếu ${t.customerName} ${t.model} ${t.status}`}
                          onPress={() => { setOpen(false); router.navigate("/(tabs)/repairs" as never); }}
                          style={[styles.listRow, { backgroundColor: cardSoft, borderColor: line }]}>
                          <Text style={{ color: ink, fontWeight: "700", fontSize: 14 }}>{t.customerName} · {t.model} · {t.status}</Text>
                          <Text style={{ color: muted, fontSize: 12.5 }}>
                            Tổng {t.total.toLocaleString("vi-VN")}đ · Đã thu {t.paid.toLocaleString("vi-VN")}đ · {t.remainingLabel} {t.remaining.toLocaleString("vi-VN")}đ
                          </Text>
                        </Pressable>
                      ))}
                  </View>
                </View>
              ) : null}

              {tab === "report" ? (
                <View style={{ gap: 10 }}>
                  <Text testID="robot-report" style={[styles.preview, { color: ink, backgroundColor: cardSoft, borderColor: line, fontSize: 14, lineHeight: 20 }]}>{quickReport}</Text>
                  <Text style={[styles.sectionTitle, { color: ink }]}>Ghi nhanh (chỉ lưu cấu trúc)</Text>
                  <Text style={{ color: muted, fontSize: 12 }}>Chỉ lưu loại việc/danh mục/model/SKU/linh kiện/ngày hẹn — chữ tự do, số, tên, SĐT, passcode, tiền đều bị bỏ. Bấm mẫu lịch sử để dùng lại làm lệnh.</Text>
                  <View style={styles.chips}>
                    {NOTE_CHIPS.map((chip) => (
                      <Pressable key={chip} accessibilityRole="button" accessibilityLabel={`Mẫu ghi nhanh ${chip}`} onPress={() => setQuickNote(chip)}
                        style={[styles.chip, { backgroundColor: cardSoft, borderColor: line }]}>
                        <Text style={{ color: ink, fontSize: 12.5 }}>{chip}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput testID="robot-quick-note-input" value={quickNote} onChangeText={setQuickNote} multiline
                    placeholder="Chọn mẫu ở trên hoặc ghi việc: tạo phiếu thay pin iPhone 13, hẹn ngày mai…" placeholderTextColor={muted}
                    style={[styles.input, { color: ink, backgroundColor: cardSoft, borderColor: line, minHeight: 56 }]} />
                  {quickNotePreview ? (
                    <Text testID="robot-quick-note-preview" style={{ color: muted, fontSize: 12.5 }}>Sẽ lưu: {quickNotePreview}</Text>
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
                          <Text style={{ color: muted, fontSize: 12.5 }}>Xóa</Text>
                        </Pressable>
                      </View>
                    ))}
                    {notes.length > notesVisible ? (
                      <Pressable testID="robot-notes-more" accessibilityRole="button"
                        accessibilityLabel={`Xem thêm ghi nhanh, đang hiện ${notesVisible} trên ${notes.length}`}
                        onPress={() => setNotesVisible((v) => v + 30)}
                        style={[styles.chip, { backgroundColor: cardSoft, borderColor: line, alignSelf: "center" }]}>
                        <Text style={{ color: ink, fontSize: 12.5 }}>Xem thêm ({notesVisible}/{notes.length})</Text>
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
    position: "absolute", width: 52, height: 52, borderRadius: 999, zIndex: 40,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.25, shadowRadius: 12, elevation: 8,
  },
  robotGlyph: { fontSize: 24, lineHeight: 28 },
  robotBadge: {
    position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 999,
    backgroundColor: "#E11D48", alignItems: "center", justifyContent: "center", paddingHorizontal: 5,
  },
  robotBadgeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end", padding: 12 },
  backdropWide: { justifyContent: "center", alignItems: "center", padding: 26 },
  sheet: { borderWidth: 1, borderRadius: 22, padding: 16, gap: 12, width: "100%", maxWidth: 640, alignSelf: "center" },
  sheetWide: { maxWidth: 680, borderRadius: 24, padding: 20 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 18, fontWeight: "800" },
  sub: { fontSize: 12.5, marginTop: 2 },
  toggle: { minHeight: 48, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  close: { width: 48, height: 48, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { minHeight: 48, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, minHeight: 84, fontSize: 15, textAlignVertical: "top" },
  searchInput: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 50, fontSize: 15 },
  preview: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  reportStrip: { borderWidth: 1, borderRadius: 14, padding: 12, fontSize: 13.5, lineHeight: 19 },
  runBtn: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  historyRow: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48, justifyContent: "center" },
  listRow: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 3, minHeight: 52, justifyContent: "center" },
});
