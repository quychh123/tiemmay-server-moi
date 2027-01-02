import { useRouter } from "expo-router";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { OBSIDIAN } from "@/lib/obsidian";
import React, { useEffect, useRef, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { ConfirmModal } from "@/components/confirm-modal";
import { ToastBanner } from "@/components/period-bar";
import { ScreenContainer } from "@/components/screen-container";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SquircleIcon } from "@/components/squircle-icon";
import { V45, V45Head, V45Icon, V45_PRIMARY_GRADIENT, v45Card, v45Input } from "@/components/v45-ui";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { useStoreData } from "@/lib/store-provider";
import { exportBackupNative } from "@/lib/backup-export";
import {
  BACKUP_PICK_ACCEPT, BACKUP_PICK_EXTENSIONS, listSafFiles, loadSafModule,
  readSafFileText, recallPickDirectory, rememberPickDirectory,
  type PickedFileEntry,
} from "@/lib/pick-file";
import { toVietnameseErrorMessage } from "@/lib/error-message";
import { trpc } from "@/lib/trpc";
import type { BackupReconciliationPreview } from "@/shared/backup-codec";
import { formatVnd, groupCustomers } from "@/shared/money-engine";

export default function BackupScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const isWindows = Platform.OS === "web" && width >= 700;
  const isPhone = !isWindows;
  const { dataset, notify, refreshState } = useStoreData();
  // Quyền xem khối ADMIN-only (xuất/khôi phục/snapshot) — cùng mẫu
  // {isAdmin ? ... : null} như sales/orders/repairs. Xem trước thì mở
  // cho mọi tài khoản đã đăng nhập (xem ghi chú ở return).
  const { isAdmin } = useIsAdmin();

  const [exportPass, setExportPass] = useState("");
  const [focusedField, setFocusedField] = useState("");
  const [exportPass2, setExportPass2] = useState("");
  const [lastExportText, setLastExportText] = useState<{ filename: string; content: string } | null>(null);

  const [rawBackupText, setRawBackupText] = useState("");
  const [selectedFileName, setSelectedFileName] = useState("");
  const [restorePass, setRestorePass] = useState("");
  const [preview, setPreview] = useState<BackupReconciliationPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<"merge_safe" | "replace">("merge_safe");
  const [replacePhrase, setReplacePhrase] = useState("");
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [confirmSnapId, setConfirmSnapId] = useState<string | null>(null);
  const [safFiles, setSafFiles] = useState<PickedFileEntry[] | null>(null);
  const [pickingFile, setPickingFile] = useState(false);
  const webFileInputRef = useRef<HTMLInputElement | null>(null);

  // Hủy hộp chọn tệp web: báo nhẹ, nội dung hiện tại giữ nguyên
  // (sự kiện cancel của input file, gắn qua ref vì JSX types cũ).
  useEffect(() => {
    const el = webFileInputRef.current;
    if (!el) return;
    const onCancel = () => notify("info", "Anh đã hủy chọn tệp — nội dung hiện tại giữ nguyên.");
    el.addEventListener("cancel", onCancel);
    return () => el.removeEventListener("cancel", onCancel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportMut = trpc.tiemmay.exportBackup.useMutation();
  const previewMut = trpc.tiemmay.previewBackup.useMutation();
  const applyMut = trpc.tiemmay.applyBackup.useMutation();
  // listSnapshots là internalAdminProcedure nên chỉ gọi khi ADMIN —
  // SALES gọi sẽ bị 403 vô ích (khối snapshot cũng ẩn với SALES).
  const snapshotsQuery = trpc.tiemmay.listSnapshots.useQuery(undefined, { enabled: isAdmin, staleTime: 5 * 60_000, refetchOnWindowFocus: false });
  const restoreSnapMut = trpc.tiemmay.restoreSnapshot.useMutation();
  const utils = trpc.useUtils();

  function triggerWebDownload(filename: string, content: string) {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const blob = new Blob([content], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleExport(encrypted: boolean) {
    if (encrypted) {
      if (exportPass.length < 4) {
        notify("error", "Mật khẩu tệp .hqbak cần tối thiểu 4 ký tự.");
        return;
      }
      if (exportPass !== exportPass2) {
        notify("error", "Hai lần nhập mật khẩu chưa khớp.");
        return;
      }
    }
    try {
      const res = await exportMut.mutateAsync({
        password: encrypted ? exportPass : undefined,
      });
      setLastExportText({ filename: res.filename, content: res.content });
      if (Platform.OS === "web") {
        triggerWebDownload(res.filename, res.content);
        notify("success", `Đã tải xuống tệp sao lưu ${res.filename}.`);
      } else {
        // Android: ghi file thật + xác minh TRƯỚC khi share; ghi/xác minh/share
        // lỗi thì throw (catch dưới toast lỗi tiếng Việt), không báo thành công.
        // Share file thật bằng expo-sharing (RN Share Android chỉ gửi text,
        // không share được file — xem lib/backup-export.ts).
        await exportBackupNative({ filename: res.filename, content: res.content });
        notify("success", `Đã xuất tệp ${res.filename}.`);
      }
      setExportPass("");
      setExportPass2("");
    } catch (err) {
      notify("error", toVietnameseErrorMessage(err, "Không thể xuất tệp sao lưu."));
    }
  }

  // Đọc xong chỉ nạp text vào đúng luồng preview hiện có — không đổi
  // luật khôi phục/snapshot, chưa khôi phục gì ở bước chọn tệp.
  function acceptPickedBackupText(name: string, text: string) {
    setSelectedFileName(name);
    setRawBackupText(text);
    setPreview(null);
    notify("info", `Đã đọc tệp ${name}. Nhập mật khẩu (nếu là .hqbak) rồi bấm "Giải mã & Đối chiếu".`);
  }

  function handleWebFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => acceptPickedBackupText(file.name, String(reader.result || ""));
    reader.onerror = () => notify("error", `Chưa đọc được tệp ${file.name} — anh chọn lại tệp, dữ liệu hiện tại chưa thay đổi.`);
    reader.readAsText(file, "utf-8");
  }

  // Android SAF (expo-file-system/legacy đã có trong APK, helper
  // lib/pick-file.ts): chọn thư mục hệ thống → liệt kê .hqbak/.json
  // → bấm tệp đọc text. Hủy/không có tệp chỉ báo nhẹ, nội dung dán/
  // preview hiện tại giữ nguyên.
  async function pickNativeBackup(forcePick: boolean) {
    if (pickingFile) return;
    setPickingFile(true);
    try {
      const mod = await loadSafModule();
      if (!mod) {
        notify("error", "Máy này chưa mở được bộ chọn thư mục Android — anh dán nội dung tệp sao lưu vào ô dưới, dữ liệu hiện tại chưa thay đổi.");
        return;
      }
      const result = await listSafFiles(mod, BACKUP_PICK_EXTENSIONS, {
        directoryUri: recallPickDirectory("backup"),
        forcePick,
      });
      if (result.status === "cancelled") {
        notify("info", "Anh đã hủy chọn thư mục — nội dung hiện tại giữ nguyên.");
        return;
      }
      if (result.status === "error") { notify("error", result.message); return; }
      rememberPickDirectory("backup", result.directoryUri);
      setSafFiles(result.files);
      if (result.status === "empty") {
        notify("info", "Thư mục này không có tệp .hqbak/.json — anh bấm Chọn thư mục khác.");
      }
    } finally {
      setPickingFile(false);
    }
  }

  async function chooseSafBackup(entry: PickedFileEntry) {
    if (pickingFile) return;
    setPickingFile(true);
    try {
      const mod = await loadSafModule();
      if (!mod) throw new Error("Máy này chưa đọc được tệp Android — anh dán nội dung tệp sao lưu vào ô dưới.");
      const text = await readSafFileText(mod, entry);
      setSafFiles(null);
      acceptPickedBackupText(entry.name, text);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Chưa đọc được tệp sao lưu — dữ liệu hiện tại chưa thay đổi.");
    } finally {
      setPickingFile(false);
    }
  }

  async function handlePreview() {
    if (!rawBackupText.trim()) {
      notify("error", "Vui lòng chọn tệp .hqbak / .json hoặc dán nội dung tệp sao lưu.");
      return;
    }
    try {
      const res = await previewMut.mutateAsync({
        rawText: rawBackupText.trim(),
        password: restorePass || undefined,
      });
      setPreview(res);
      setRestoreMode("merge_safe");
      notify("success", "Giải mã và đối chiếu thành công! Kiểm tra bảng chênh lệch trước khi khôi phục.");
    } catch (err) {
      setPreview(null);
      notify("error", toVietnameseErrorMessage(err, "Giải mã tệp sao lưu thất bại."));
    }
  }

  async function handleApplyRestore() {
    if (!rawBackupText.trim()) return;
    const needsPhrase = restoreMode === "replace" && Boolean(preview?.replaceGuardTriggered);
    if (needsPhrase && replacePhrase.trim().toUpperCase() !== "THAY TOÀN BỘ") {
      setConfirmApplyOpen(false);
      notify("error", 'Vui lòng gõ chính xác "THAY TOÀN BỘ" để vượt chốt chặn bảo vệ.');
      return;
    }
    try {
      const res = await applyMut.mutateAsync({
        rawText: rawBackupText.trim(),
        password: restorePass || undefined,
        mode: restoreMode,
        forceReplace: needsPhrase && replacePhrase.trim().toUpperCase() === "THAY TOÀN BỘ",
      });
      utils.tiemmay.getState.setData(undefined, res.state);
      await utils.tiemmay.listSnapshots.invalidate();
      await refreshState();
      setConfirmApplyOpen(false);
      setPreview(null);
      setReplacePhrase("");
      const totalAdded = res.added.products + res.added.orders + res.added.tickets + res.added.cash + (res.added.botDrafts ?? 0) + (res.added.botTicketDrafts ?? 0);
      const totalKept =
        res.skippedExisting.products +
        res.skippedExisting.orders +
        res.skippedExisting.tickets +
        res.skippedExisting.cash +
        (res.skippedExisting.botDrafts ?? 0) +
        (res.skippedExisting.botTicketDrafts ?? 0);
      notify(
        "success",
        res.mode === "merge_safe"
          ? `Gộp an toàn xong! Đã thêm ${totalAdded} bản ghi mới, giữ nguyên không đè ${totalKept} bản ghi đang có (Snapshot bảo vệ: ${res.snapshotId}).`
          : `Đã khôi phục toàn bộ dữ liệu (Snapshot bảo vệ trước đó: ${res.snapshotId}).`,
      );
    } catch (err) {
      setConfirmApplyOpen(false);
      notify("error", toVietnameseErrorMessage(err, "Khôi phục thất bại."));
    }
  }

  const busy = exportMut.isPending || previewMut.isPending || applyMut.isPending || restoreSnapMut.isPending;

  // Xem trước (chọn file + "Giải mã & Đối chiếu" + bảng đối chiếu) mở
  // cho mọi tài khoản đã đăng nhập (08/12, V-1 đợt preview-sales):
  // server đã lọc lời/vốn/tồn về 0 cho SALES qua filterPreviewForRole
  // nên SALES chỉ thấy 0đ, không lộ. Chỉ KHÔI PHỤC / XUẤT / SNAPSHOT là
  // ADMIN-only, ẩn theo isAdmin. AdminOnlyGate chặn cả màn nên không
  // dùng được cho từng khối — màn này không bọc gate nữa.
  return (
    <>
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <View style={[styles.headerRow, isWindows && { width: "100%", order: 0 } as any]}>
          {!isWindows ? (
            <Pressable
              onPress={() => router.back()}
              style={[styles.backBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, backgroundColor: isPhone ? "#FFFFFF" : colors.surface, ...(isPhone ? { borderRadius: 999, width: 48, height: 48 } : null) }]}
            >
              <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
            </Pressable>
          ) : null}
          {isWindows ? (
            <View style={{ flex: 1 }}>
              <V45Head eyebrow="DỮ LIỆU TIỆM" title="Sao lưu & Khôi phục" sub="Mã hóa, xem trước, gộp an toàn hoặc thay toàn bộ có hoàn tác." compact={width <= 1500} />
            </View>
          ) : (
          <View style={{ flex: 1 }}>
            <Text style={[styles.pageTitle, { color: colors.foreground, fontSize: isPhone ? 25 : 22, letterSpacing: -0.3 }]}>Sao lưu & Khôi phục</Text>
            <Text style={{ color: "#5F646E", fontSize: 12 }}>
              Tương thích 100% chuẩn HQ-ENC v1 (PBKDF2-SHA256 + AES-256-GCM) · Chế độ Gộp KHÔNG đè dữ liệu
            </Text>
          </View>
          )}
        </View>

        {/* Tóm tắt dữ liệu đang có — Windows demo bỏ strip đếm, số nằm trong thẻ khôi phục/xuất */}
        {!isWindows ? (
        <View style={[styles.heroCard, { backgroundColor: isPhone ? "#FFFFFF" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, borderWidth: 1, ...(isPhone ? { borderRadius: 18, padding: 16, gap: 14 } : null) }]}>
          <Text style={[styles.heroTitle, { color: isPhone ? "#5F646E" : colors.muted, ...(isWindows ? { fontSize: 11.5, letterSpacing: 1 } : null) }]}>DỮ LIỆU HIỆN TẠI TRONG ỨNG DỤNG</Text>
          <View style={styles.countRow}>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset?.products.length ?? 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#5F646E" : colors.muted }]}>Kho hàng</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset?.orders.length ?? 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#5F646E" : colors.muted }]}>Đơn hàng</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset?.cash.length ?? 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#5F646E" : colors.muted }]}>Sổ quỹ</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset ? groupCustomers(dataset.orders, dataset.tickets, dataset.cash).length : 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#5F646E" : colors.muted }]}>Khách hàng</Text>
            </View>
          </View>
        </View>
        ) : null}

        {/* KHỐI 1: NHẬP, ĐỐI CHIẾU & KHÔI PHỤC KHÔNG ĐÈ DỮ LIỆU */}
        <View style={[styles.panel, isPhone ? { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)", borderRadius: 18, padding: 16, gap: 14 } : { ...v45Card(colors), gap: 12, flexBasis: "100%", flexGrow: 1, order: 3 } as any]}>
          <View style={styles.sectionHeader}>
            {isPhone ? <SquircleIcon name="cloud" size={44} /> : <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: "rgba(96,165,250,0.18)", alignItems: "center", justifyContent: "center" }}><V45Icon name="cloud" size={21} color="#93C5FD" /></View>}
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>
              {isWindows ? "Khôi phục từ file" : "1. Đối chiếu & Khôi phục từ tệp .hqbak / .json"}
            </Text>
          </View>
          {isPhone ? (
          <Text style={{ color: "#5F646E", fontSize: 12, lineHeight: 18 }}>
            Mặc định bật chế độ <Text style={{ color: colors.success, fontWeight: "700" }}>Gộp an toàn — KHÔNG đè dữ liệu</Text>: toàn bộ bản ghi đang có trong máy được giữ nguyên 100%, chỉ bổ sung bản ghi chưa tồn tại và luôn tự chụp Snapshot bảo vệ trước khi áp dụng.
          </Text>
          ) : null}

          {Platform.OS === "web" ? (
            <View style={styles.filePickerRow}>
              <input
                ref={webFileInputRef}
                data-testid="backup-file-input"
                type="file"
                accept={BACKUP_PICK_ACCEPT}
                onChange={handleWebFilePick}
                style={{ display: "none" }}
              />
              <Pressable
                testID="backup-pick-file"
                onPress={() => {
                  // Reset value để chọn lại đúng tệp cũ vẫn phát change.
                  if (webFileInputRef.current) webFileInputRef.current.value = "";
                  webFileInputRef.current?.click();
                }}
                style={[styles.pickBtn, { backgroundColor: isPhone ? "#0A7AFF" : "#7C3AED", ...(isPhone ? { borderRadius: 999, paddingVertical: 13 } : { backgroundImage: V45_PRIMARY_GRADIENT, borderRadius: 999 } as never) }]}
              >
                {isPhone ? <SquircleIcon name="plus" size={28} /> : <V45Icon name="upload" size={16} color="#FFFFFF" />}
                <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                  Chọn tệp .hqbak / .json từ máy tính
                </Text>
              </Pressable>
              {selectedFileName ? (
                <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>
                  ✓ {selectedFileName}
                </Text>
              ) : null}
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              <View style={styles.filePickerRow}>
                <Pressable
                  testID="backup-pick-file"
                  disabled={pickingFile}
                  onPress={() => void pickNativeBackup(false)}
                  style={[styles.pickBtn, { backgroundColor: "#0A7AFF", borderRadius: 999, paddingVertical: 13, opacity: pickingFile ? 0.65 : 1 }]}
                >
                  <SquircleIcon name="plus" size={28} />
                  <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                    {pickingFile ? "Đang mở thư mục…" : "Chọn tệp .hqbak / .json từ thư mục"}
                  </Text>
                </Pressable>
                {selectedFileName ? (
                  <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>
                    ✓ {selectedFileName}
                  </Text>
                ) : null}
              </View>
              {safFiles ? (
                <View testID="backup-file-list" style={{ gap: 6 }}>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {safFiles.length ? "Anh bấm tệp sao lưu trong thư mục đã chọn — chỉ nạp để đối chiếu, chưa khôi phục:" : "Thư mục đã chọn chưa có tệp .hqbak/.json."}
                  </Text>
                  {safFiles.map((f, i) => (
                    <Pressable key={f.uri} testID={`backup-file-${i}`} disabled={pickingFile}
                      onPress={() => void chooseSafBackup(f)}
                      style={[styles.outlineBtn, { borderColor: "rgba(110,155,200,0.45)", borderRadius: 999, backgroundColor: "#FFFFFF", alignItems: "flex-start", paddingHorizontal: 16 }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>{f.name}</Text>
                    </Pressable>
                  ))}
                  <View style={styles.filePickerRow}>
                    <Pressable testID="backup-pick-other-dir" disabled={pickingFile}
                      onPress={() => void pickNativeBackup(true)}
                      style={[styles.outlineBtn, { borderColor: "rgba(110,155,200,0.45)", borderRadius: 999, backgroundColor: "#FFFFFF" }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>Chọn thư mục khác</Text>
                    </Pressable>
                    <Pressable testID="backup-file-list-close" disabled={pickingFile}
                      onPress={() => setSafFiles(null)}
                      style={[styles.outlineBtn, { borderColor: "rgba(110,155,200,0.45)", borderRadius: 999, backgroundColor: "#FFFFFF" }]}>
                      <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>Đóng danh sách</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          )}

          <TextInput onFocus={() => setFocusedField("f1")} onBlur={() => setFocusedField("")}
            value={rawBackupText}
            onChangeText={(t) => {
              setRawBackupText(t);
              setPreview(null);
            }}
            multiline
            numberOfLines={4}
            placeholder="Hoặc dán trực tiếp nội dung tệp .hqbak / .json vào đây..."
            placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
            style={[
              styles.textArea,
              { color: isPhone ? "#0A0B0F" : V45.text, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "f1" ? V45.focus : V45.line, backgroundColor: isPhone ? OBSIDIAN.inputBg : V45.inputBg, ...(isPhone ? { borderRadius: 14, paddingHorizontal: 12 } : null) },
            ]}
          />

          <View style={styles.twoCol}>
            <TextInput onFocus={() => setFocusedField("f2")} onBlur={() => setFocusedField("")}
              value={restorePass}
              onChangeText={setRestorePass}
              secureTextEntry
              placeholder="Mật khẩu giải mã .hqbak (để trống nếu JSON)"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              style={[
                styles.textInput,
                { flex: 1, color: isPhone ? "#0A0B0F" : V45.text, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "f2" ? V45.focus : V45.line, backgroundColor: isPhone ? OBSIDIAN.inputBg : V45.inputBg, ...(isPhone ? { borderRadius: 14, height: 50, paddingHorizontal: 14 } : null) },
              ]}
            />
            <Pressable
              disabled={busy}
              onPress={handlePreview}
              style={[styles.actionBtn, { backgroundColor: isPhone ? "#0A7AFF" : "#7C3AED", opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 999, height: 48 } : { backgroundImage: V45_PRIMARY_GRADIENT, borderRadius: 999 } as never) }]}>
              <Text style={[styles.actionBtnText, { color: "#FFFFFF" }]}>
                {previewMut.isPending ? "Đang giải mã..." : "Giải mã & Đối chiếu"}
              </Text>
            </Pressable>
          </View>

          {/* KẾT QUẢ ĐỐI CHIẾU & CHỌN CHẾ ĐỘ KHÔI PHỤC */}
          {preview ? (
            <View style={[styles.previewBox, { backgroundColor: isPhone ? "transparent" : colors.surface2, borderColor: isPhone ? "rgba(110,155,200,0.45)" : "rgba(74,222,128,0.45)", ...(isPhone ? { borderRadius: 22, padding: 14 } : { borderWidth: 1 }) }]}>
              <Text style={[styles.previewTitle, { color: colors.success }]}>
                ✓ Đã giải mã & đối chiếu tệp sao lưu ({preview.exportedAt.slice(0, 10)} · phạm vi: {preview.scope})
              </Text>

              {/* Bảng đối chiếu từng bảng */}
              <View style={styles.diffTable}>
                {(["products", "orders", "tickets", "cash", "botDrafts", "botTicketDrafts"] as const).map((key) => {
                  const d = preview.diffs[key];
                  return (
                    <View key={key} style={[styles.diffRow, { borderBottomColor: isPhone ? "#5F646E" : colors.border, ...(isPhone ? { paddingVertical: 11 } : null) }]}>
                      <Text style={[styles.diffLabel, { color: colors.foreground }]}>{d.label}</Text>
                      <Text style={[styles.diffNums, { color: isPhone ? "#5F646E" : colors.muted }]}>
                        Hiện có {d.currentCount} · Trong tệp {d.incomingCount}
                      </Text>
                      <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>
                        +{d.toAddCount} mới · Giữ nguyên {d.existingSameCount + d.existingDifferentCount}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {/* Đối chiếu tài chính của tệp sao lưu */}
              <View style={[styles.finBox, { backgroundColor: isPhone ? "transparent" : colors.surface, borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 18, padding: 12 } : null) }]}>
                <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>
                  Kiểm toán tài chính tệp sao lưu (Năm {preview.incomingFinancials.year}):
                </Text>
                <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 12 }}>
                  Doanh thu theo tháng làm việc: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.revenue)}</Text> · Lời theo tháng làm việc:{" "}
                  <Text style={{ color: colors.success, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.grossProfit)}</Text> · Lời ròng sau chi:{" "}
                  <Text style={{ color: colors.success, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.netProfit)}</Text>
                </Text>
                <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 12 }}>
                  Số dư két thực: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.allTimeBalance)}</Text> · Công nợ:{" "}
                  <Text style={{ color: colors.warning, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.debtTotal)}</Text> · Kho:{" "}
                  <Text style={{ color: colors.foreground, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.stockValue)}</Text>
                </Text>
                <Text style={{ color: colors.success, fontSize: 11, fontWeight: "700" }}>
                  {preview.incomingFinancials.reconciled
                    ? "✓ 100% đẳng thức kế toán Sổ quỹ — Khách hàng — Đơn hoàn tiền đều khớp tuyệt đối."
                    : "⚠ Có sai lệch cần kiểm tra."}
                </Text>
              </View>

              {/* Chọn chế độ khôi phục — chỉ ADMIN thấy/bấm được. SALES
                  chỉ xem trước tới đây (số lời/vốn/tồn server đã lọc về 0). */}
              {isAdmin ? (
                <>
              {/* Chọn chế độ khôi phục */}
              <View style={styles.twoCol}>
                <Pressable
                  onPress={() => setRestoreMode("merge_safe")}
                  style={[
                    styles.modeCard,
                    {
                      borderColor: isPhone ? (restoreMode === "merge_safe" ? "transparent" : "rgba(110,155,200,0.45)") : restoreMode === "merge_safe" ? colors.success : colors.border,
                      backgroundColor: isPhone ? (restoreMode === "merge_safe" ? OBSIDIAN.fchipOn : colors.surface) : restoreMode === "merge_safe" ? "rgba(74,222,128,0.10)" : colors.surface2,
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : { borderWidth: 1 }),
                    },
                  ]}
                >
                  <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>
                    Gộp an toàn (Khuyên dùng)
                  </Text>
                  <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 11, marginTop: 2 }}>
                    KHÔNG đè bất kỳ dữ liệu nào hiện có. Chỉ thêm bản ghi mới chưa có ID.
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setRestoreMode("replace")}
                  style={[
                    styles.modeCard,
                    {
                      borderColor: isPhone ? (restoreMode === "replace" ? "rgba(251,113,133,0.6)" : "rgba(110,155,200,0.45)") : restoreMode === "replace" ? colors.error : colors.border,
                      backgroundColor: isPhone ? (restoreMode === "replace" ? "rgba(251,113,133,0.10)" : colors.surface) : restoreMode === "replace" ? "rgba(251,113,133,0.10)" : colors.surface2,
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : { borderWidth: 1 }),
                    },
                  ]}
                >
                  <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>
                    Thay toàn bộ dữ liệu
                  </Text>
                  <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 11, marginTop: 2 }}>
                    Thay dữ liệu bằng tệp sao lưu, gồm ảnh SKU + nháp Bot nếu tệp có; tệp cũ thiếu thì giữ ảnh/nháp hiện tại (có chụp Snapshot hoàn tác trước đó).
                  </Text>
                </Pressable>
              </View>

              {restoreMode === "replace" && preview.replaceGuardTriggered ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: colors.error, fontSize: 12, fontWeight: "700" }}>
                    ⚠ Chốt chặn bảo vệ: Tệp sao lưu có ít hơn một nửa số đơn hiện tại. Nên dùng chế độ Gộp an toàn! Nếu vẫn muốn thay toàn bộ, hãy gõ chính xác: THAY TOÀN BỘ
                  </Text>
                  <TextInput onFocus={() => setFocusedField("f3")} onBlur={() => setFocusedField("")}
                    value={replacePhrase}
                    onChangeText={setReplacePhrase}
                    placeholder='Gõ "THAY TOÀN BỘ" để mở khóa nút thay toàn bộ'
                    placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
                    style={[
                      styles.textInput,
                      { color: colors.foreground, borderColor: colors.error, backgroundColor: colors.surface2 },
                    ]}
                  />
                </View>
              ) : null}

              <Pressable
                disabled={
                  busy ||
                  (restoreMode === "replace" &&
                    preview.replaceGuardTriggered &&
                    replacePhrase.trim().toUpperCase() !== "THAY TOÀN BỘ")
                }
                onPress={() => setConfirmApplyOpen(true)}
                style={[
                  styles.applyBtn,
                  {
                    ...(isPhone ? { borderRadius: 999, height: 50 } : { borderRadius: 999, minHeight: 38 }),
                    backgroundColor: isPhone ? (restoreMode === "merge_safe" ? "#16A34A" : "#E11D48") : restoreMode === "merge_safe" ? "#14532D" : "rgba(255,92,92,0.18)",
                    opacity:
                      busy ||
                      (restoreMode === "replace" &&
                        preview.replaceGuardTriggered &&
                        replacePhrase.trim().toUpperCase() !== "THAY TOÀN BỘ")
                        ? 0.45
                        : 1,
                  },
                ]}
              >
                <Text style={styles.actionBtnText}>
                  {restoreMode === "merge_safe"
                    ? "Thực hiện Gộp an toàn (KHÔNG đè dữ liệu)"
                    : "Thực hiện Thay toàn bộ dữ liệu"}
                </Text>
              </Pressable>
                </>
              ) : (
                <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 12 }}>
                  Tài khoản bán hàng chỉ xem trước được — nút Khôi phục chỉ hiện với tài khoản ADMIN.
                </Text>
              )}
            </View>
          ) : null}
        </View>

        <View style={width >= 1180 ? styles.panelGrid : { gap: isPhone ? 11 : 16 }}>
        {/* KHỐI 2: XUẤT TỆP SAO LƯU MÃ HÓA .HQBAK — chỉ ADMIN */}
        {isAdmin ? (
        <View style={[styles.panel, { ...(isPhone ? { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)", borderRadius: 18, padding: 16, gap: 14 } : { ...v45Card(colors), gap: 12 }), ...(width >= 1180 ? { flexBasis: "48%", flexGrow: 1, order: 1 } as any : null) }]}>
          <View style={styles.sectionHeader}>
            {isPhone ? <SquircleIcon name="shield" size={44} /> : <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: "rgba(46,204,133,0.18)", alignItems: "center", justifyContent: "center" }}><V45Icon name="shield" size={21} color="#6FE3AE" /></View>}
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>
              {isWindows ? "Sao lưu mã hóa" : "2. Xuất tệp sao lưu mới (.hqbak mã hóa hoặc .json)"}
            </Text>
          </View>
          <View style={styles.twoCol}>
            <TextInput onFocus={() => setFocusedField("f4")} onBlur={() => setFocusedField("")}
              value={exportPass}
              onChangeText={setExportPass}
              secureTextEntry
              placeholder="Đặt mật khẩu (≥ 4 ký tự)"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              style={[
                styles.textInput,
                { flex: 1, color: isPhone ? "#0A0B0F" : V45.text, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "f4" ? V45.focus : V45.line, backgroundColor: isPhone ? OBSIDIAN.inputBg : V45.inputBg, ...(isPhone ? { borderRadius: 14, height: 50, paddingHorizontal: 14 } : null) },
              ]}
            />
            <TextInput onFocus={() => setFocusedField("f5")} onBlur={() => setFocusedField("")}
              value={exportPass2}
              onChangeText={setExportPass2}
              secureTextEntry
              placeholder="Nhập lại mật khẩu"
              placeholderTextColor={isPhone ? "#5F646E" : colors.muted}
              style={[
                styles.textInput,
                { flex: 1, color: isPhone ? "#0A0B0F" : V45.text, borderColor: isPhone ? "rgba(110,155,200,0.45)" : focusedField === "f5" ? V45.focus : V45.line, backgroundColor: isPhone ? OBSIDIAN.inputBg : V45.inputBg, ...(isPhone ? { borderRadius: 14, height: 50, paddingHorizontal: 14 } : null) },
              ]}
            />
          </View>
          <View style={styles.twoCol}>
            <Pressable
              disabled={busy}
              onPress={() => handleExport(true)}
              style={[styles.actionBtn, { flex: 1, backgroundColor: isPhone ? "#0A7AFF" : "#7C3AED", ...(isPhone ? { borderRadius: 999, height: 48 } : { backgroundImage: V45_PRIMARY_GRADIENT, borderRadius: 999 } as never) }]}>
              <Text style={[styles.actionBtnText, { color: "#FFFFFF" }]}>
                Xuất tệp .hqbak (Mã hóa)
              </Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => handleExport(false)}
              style={[styles.outlineBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 999, height: 48, backgroundColor: "#FFFFFF" } : { backgroundColor: colors.surface2 }) }]}>
              <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>Xuất .json</Text>
            </Pressable>
          </View>
          {lastExportText ? (
            <Text style={{ color: colors.success, fontSize: 12 }}>
              ✓ Đã tạo {lastExportText.filename} ({lastExportText.content.length.toLocaleString("vi-VN")} ký tự).
            </Text>
          ) : null}
        </View>
        ) : null}

        {/* KHỐI 3: LỊCH SỬ SNAPSHOT HOÀN TÁC — chỉ ADMIN */}
        {isAdmin ? (
        <View style={[styles.panel, { ...(isPhone ? { backgroundColor: "#FFFFFF", borderColor: "rgba(110,155,200,0.45)", borderRadius: 18, padding: 16, gap: 14 } : { ...v45Card(colors), gap: 12 }), ...(width >= 1180 ? { flexBasis: "48%", flexGrow: 1, order: 2 } as any : null) }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>
            {isWindows ? "Bản chụp bảo vệ" : "3. Bản chụp bảo vệ trước khôi phục (Snapshot hoàn tác 1 chạm)"}
          </Text>
          {(snapshotsQuery.data ?? []).length === 0 ? (
            <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 13 }}>
              Chưa có bản chụp nào.
            </Text>
          ) : (
            (snapshotsQuery.data ?? []).map((snap) => (
              <View key={snap.id} style={[styles.snapRow, { borderBottomColor: isPhone ? "#5F646E" : colors.border, ...(isPhone ? { paddingVertical: 11 } : null) }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>{snap.reason}</Text>
                  <Text style={{ color: isPhone ? "#5F646E" : colors.muted, fontSize: 11 }}>
                    {new Date(snap.createdAt).toLocaleString("vi-VN")} · {snap.summary.products} SP ·{" "}
                    {snap.summary.orders} đơn · {snap.summary.tickets} phiếu · {snap.summary.cash} quỹ · {(snap.summary.botDrafts ?? 0) + (snap.summary.botTicketDrafts ?? 0)} nháp Bot
                  </Text>
                </View>
                <Pressable
                  onPress={() => setConfirmSnapId(snap.id)}
                  style={[styles.outlineBtn, { borderColor: isPhone ? "rgba(110,155,200,0.45)" : colors.border, ...(isPhone ? { borderRadius: 999, backgroundColor: "#FFFFFF" } : { backgroundColor: "rgba(124,196,255,0.1)" }) }]}>
                  <Text style={{ color: isPhone ? OBSIDIAN.secondary : colors.primary, fontWeight: "700", fontSize: 12 }}>Hoàn tác</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>
        ) : null}
        </View>
      </ScrollView>

      <ConfirmModal
        visible={confirmApplyOpen}
        title={restoreMode === "merge_safe" ? "Xác nhận Gộp an toàn không đè dữ liệu?" : "Xác nhận Thay toàn bộ dữ liệu?"}
        message={
          restoreMode === "merge_safe"
            ? "Hệ thống sẽ tự chụp Snapshot bảo vệ trạng thái hiện tại, giữ nguyên 100% bản ghi đang có và chỉ thêm các bản ghi chưa có ID từ tệp sao lưu."
            : "Toàn bộ dữ liệu hiện tại sẽ được thay bằng tệp sao lưu (ảnh SKU + nháp Bot theo tệp; tệp cũ thiếu thì giữ hiện tại). Hệ thống tự chụp 1 Snapshot trước khi thay để bạn có thể hoàn tác bất cứ lúc nào."
        }
        confirmLabel={restoreMode === "merge_safe" ? "Gộp an toàn" : "Thay toàn bộ"}
        destructive={restoreMode === "replace"}
        busy={applyMut.isPending}
        onCancel={() => setConfirmApplyOpen(false)}
        onConfirm={handleApplyRestore}
      />

      <ConfirmModal
        visible={Boolean(confirmSnapId)}
        title="Hoàn tác về bản chụp bảo vệ?"
        message="Ứng dụng sẽ khôi phục dữ liệu về đúng thời điểm của bản chụp này (và tự lưu trạng thái hiện tại thành bản chụp mới trước khi quay lại)."
        confirmLabel="Hoàn tác ngay"
        busy={restoreSnapMut.isPending}
        onCancel={() => setConfirmSnapId(null)}
        onConfirm={async () => {
          if (!confirmSnapId) return;
          const next = await restoreSnapMut.mutateAsync({ snapshotId: confirmSnapId });
          utils.tiemmay.getState.setData(undefined, next);
          await utils.tiemmay.listSnapshots.invalidate();
          setConfirmSnapId(null);
          notify("success", "Đã hoàn tác về bản chụp bảo vệ thành công.");
        }}
      />
    </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 44, gap: 12 },
  containerWide: { width: "100%", alignSelf: "center", paddingHorizontal: 20, paddingTop: 6, paddingBottom: 96, gap: 14, flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  pageTitleWindows: { fontSize: 34, fontWeight: "800", letterSpacing: -0.8, lineHeight: 40 },
  heroCard: { borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, gap: 10 },
  heroTitle: { fontSize: 11, fontWeight: "700", letterSpacing: 0.7 },
  countRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  countItem: { flex: 1, alignItems: "center" },
  countVal: { fontSize: 21, fontWeight: "600", fontVariant: ["tabular-nums"] },
  countLbl: { fontSize: 11, marginTop: 2 },
  panel: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, gap: 12 },
  panelGrid: { flexDirection: "row", gap: 16, alignItems: "stretch", width: "100%" },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800", flex: 1 },
  filePickerRow: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  pickBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14 },
  textArea: { borderWidth: 1, borderRadius: 14, padding: 10, fontSize: 12.5, minHeight: 96, textAlignVertical: "top" },
  textInput: { borderWidth: 1, borderRadius: 14, height: 48, paddingHorizontal: 14, fontSize: 14 },
  twoCol: { flexDirection: "row", gap: 8, alignItems: "stretch", flexWrap: "wrap" },
  actionBtn: { height: 48, paddingHorizontal: 16, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  actionBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  outlineBtn: { height: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  previewBox: { borderWidth: 1.5, borderRadius: 20, padding: 18, gap: 12 },
  previewTitle: { fontSize: 13, fontWeight: "800" },
  diffTable: { gap: 6 },
  diffRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  diffLabel: { fontSize: 13, fontWeight: "700" },
  diffNums: { fontSize: 12 },
  finBox: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 4 },
  modeCard: { flex: 1, minWidth: 200, borderWidth: 1.5, borderRadius: 18, padding: 16 },
  applyBtn: { height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  snapRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
