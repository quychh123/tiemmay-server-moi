import { useRouter } from "expo-router";
import { WindowsHero } from "@/components/windows-hero";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React, { useRef, useState } from "react";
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
import { WindowsShell } from "@/components/windows-main-tabs";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { SchemeColors } from "@/constants/theme";
import { useStore } from "@/lib/store-provider";
import { exportBackupNative } from "@/lib/backup-export";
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
  const { dataset, notify, refreshState } = useStore();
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
  const webFileInputRef = useRef<HTMLInputElement | null>(null);

  const exportMut = trpc.tiemmay.exportBackup.useMutation();
  const previewMut = trpc.tiemmay.previewBackup.useMutation();
  const applyMut = trpc.tiemmay.applyBackup.useMutation();
  // listSnapshots là internalAdminProcedure nên chỉ gọi khi ADMIN —
  // SALES gọi sẽ bị 403 vô ích (khối snapshot cũng ẩn với SALES).
  const snapshotsQuery = trpc.tiemmay.listSnapshots.useQuery(undefined, { enabled: isAdmin });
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

  function handleWebFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setRawBackupText(String(reader.result || ""));
      setPreview(null);
      notify("info", `Đã đọc tệp ${file.name}. Nhập mật khẩu (nếu là .hqbak) rồi bấm "Giải mã & Đối chiếu".`);
    };
    reader.readAsText(file, "utf-8");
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
      const totalAdded = res.added.products + res.added.orders + res.added.tickets + res.added.cash;
      const totalKept =
        res.skippedExisting.products +
        res.skippedExisting.orders +
        res.skippedExisting.tickets +
        res.skippedExisting.cash;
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
    <WindowsShell active="saoluu">
    <ScreenContainer>
      <ToastBanner />
      <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
        <WindowsHero tab="saoluu" />
        <View style={styles.headerRow}>
          {!isWindows ? (
            <Pressable
              onPress={() => router.back()}
              style={[styles.backBtn, { borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", ...(isPhone ? { borderRadius: 14 } : null) }]}
            >
              <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={[isWindows ? styles.pageTitleWindows : styles.pageTitle, { color: colors.foreground, ...(isPhone ? { fontSize: 22, letterSpacing: -0.5 } : null) }]}>Sao lưu & Khôi phục</Text>
            <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: isWindows ? 13 : 12, marginTop: isWindows ? 4 : 0 }}>
              Tương thích 100% chuẩn HQ-ENC v1 (PBKDF2-SHA256 + AES-256-GCM) · Chế độ Gộp KHÔNG đè dữ liệu
            </Text>
          </View>
        </View>

        {/* Tóm tắt dữ liệu đang có */}
        <View style={[styles.heroCard, { backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", borderWidth: 1, ...(isPhone ? { borderRadius: 24, padding: 16 } : null) }]}>
          <Text style={[styles.heroTitle, { color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", ...(isWindows ? { fontSize: 11.5, letterSpacing: 1 } : null) }]}>DỮ LIỆU HIỆN TẠI TRONG ỨNG DỤNG</Text>
          <View style={styles.countRow}>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset?.products.length ?? 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)" }]}>Kho hàng</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset?.orders.length ?? 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)" }]}>Đơn hàng</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset?.cash.length ?? 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)" }]}>Sổ quỹ</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={[styles.countVal, { color: colors.foreground, ...(isWindows ? { fontSize: 30 } : null) }]}>{dataset ? groupCustomers(dataset.orders, dataset.tickets, dataset.cash).length : 0}</Text>
              <Text style={[styles.countLbl, { color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)" }]}>Khách hàng</Text>
            </View>
          </View>
        </View>

        {/* KHỐI 1: NHẬP, ĐỐI CHIẾU & KHÔI PHỤC KHÔNG ĐÈ DỮ LIỆU */}
        <View style={[styles.panel, { backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(124,196,255,0.45)", ...(isPhone ? { borderRadius: 24, padding: 16 } : { gap: 14 }) }]}>
          <View style={styles.sectionHeader}>
            <IconSymbol name="square.and.arrow.down" size={20} color={isPhone ? "#f5c518" : "#FACC15"} />
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>
              1. Đối chiếu & Khôi phục từ tệp .hqbak / .json
            </Text>
          </View>
          <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 12, lineHeight: 18 }}>
            Mặc định bật chế độ <Text style={{ color: colors.success, fontWeight: "700" }}>Gộp an toàn — KHÔNG đè dữ liệu</Text>: toàn bộ bản ghi đang có trong máy được giữ nguyên 100%, chỉ bổ sung bản ghi chưa tồn tại và luôn tự chụp Snapshot bảo vệ trước khi áp dụng.
          </Text>

          {Platform.OS === "web" ? (
            <View style={styles.filePickerRow}>
              <input
                ref={webFileInputRef}
                type="file"
                accept=".hqbak,.json,application/json"
                onChange={handleWebFilePick}
                style={{ display: "none" }}
              />
              <Pressable
                onPress={() => webFileInputRef.current?.click()}
                style={[styles.pickBtn, { backgroundColor: isPhone ? "#f5c518" : "#FACC15", ...(isPhone ? { borderRadius: 17, paddingVertical: 13 } : null) }]}
              >
                <IconSymbol name="square.and.arrow.up" size={16} color="#1b1403" />
                <Text style={{ color: "#1b1403", fontWeight: "700", fontSize: 13 }}>
                  Chọn tệp .hqbak / .json từ máy tính
                </Text>
              </Pressable>
              {selectedFileName ? (
                <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>
                  ✓ {selectedFileName}
                </Text>
              ) : null}
            </View>
          ) : null}

          <TextInput onFocus={() => setFocusedField("f1")} onBlur={() => setFocusedField("")}
            value={rawBackupText}
            onChangeText={(t) => {
              setRawBackupText(t);
              setPreview(null);
            }}
            multiline
            numberOfLines={4}
            placeholder="Hoặc dán trực tiếp nội dung tệp .hqbak / .json vào đây..."
            placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
            style={[
              styles.textArea,
              { color: colors.foreground, borderColor: isPhone ? "rgba(255,255,255,0.16)" : focusedField === "f1" ? "rgba(250,204,21,0.85)" : "rgba(255,255,255,0.14)", backgroundColor: isPhone ? "rgba(255,255,255,0.08)" : focusedField === "f1" ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.04)", ...(isPhone ? { borderRadius: 16, paddingHorizontal: 14 } : null) },
            ]}
          />

          <View style={styles.twoCol}>
            <TextInput onFocus={() => setFocusedField("f2")} onBlur={() => setFocusedField("")}
              value={restorePass}
              onChangeText={setRestorePass}
              secureTextEntry
              placeholder="Mật khẩu giải mã .hqbak (để trống nếu JSON)"
              placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
              style={[
                styles.textInput,
                { flex: 1, color: colors.foreground, borderColor: isPhone ? "rgba(255,255,255,0.16)" : focusedField === "f2" ? "rgba(250,204,21,0.85)" : "rgba(255,255,255,0.14)", backgroundColor: isPhone ? "rgba(255,255,255,0.08)" : focusedField === "f2" ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.04)", ...(isPhone ? { borderRadius: 16, height: 48, paddingHorizontal: 14 } : null) },
              ]}
            />
            <Pressable
              disabled={busy}
              onPress={handlePreview}
              style={[styles.actionBtn, { backgroundColor: isPhone ? "#f5c518" : "#FACC15", opacity: busy ? 0.65 : 1, ...(isPhone ? { borderRadius: 17, height: 48 } : null) }]}>
              <Text style={[styles.actionBtnText, { color: "#1b1403" }]}>
                {previewMut.isPending ? "Đang giải mã..." : "Giải mã & Đối chiếu"}
              </Text>
            </Pressable>
          </View>

          {/* KẾT QUẢ ĐỐI CHIẾU & CHỌN CHẾ ĐỘ KHÔI PHỤC */}
          {preview ? (
            <View style={[styles.previewBox, { backgroundColor: isPhone ? "rgba(255,255,255,0.055)" : "rgba(255,255,255,0.04)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(74,222,128,0.45)", ...(isPhone ? { borderRadius: 22, padding: 14 } : { borderWidth: 1 }) }]}>
              <Text style={[styles.previewTitle, { color: colors.success }]}>
                ✓ Đã giải mã & đối chiếu tệp sao lưu ({preview.exportedAt.slice(0, 10)} · phạm vi: {preview.scope})
              </Text>

              {/* Bảng đối chiếu từng bảng */}
              <View style={styles.diffTable}>
                {(["products", "orders", "tickets", "cash"] as const).map((key) => {
                  const d = preview.diffs[key];
                  return (
                    <View key={key} style={[styles.diffRow, { borderBottomColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.14)", ...(isPhone ? { paddingVertical: 11 } : null) }]}>
                      <Text style={[styles.diffLabel, { color: colors.foreground }]}>{d.label}</Text>
                      <Text style={[styles.diffNums, { color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)" }]}>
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
              <View style={[styles.finBox, { backgroundColor: isPhone ? "rgba(255,255,255,0.055)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", ...(isPhone ? { borderRadius: 18, padding: 12 } : null) }]}>
                <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>
                  Kiểm toán tài chính tệp sao lưu (Năm {preview.incomingFinancials.year}):
                </Text>
                <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 12 }}>
                  Doanh thu thuần: <Text style={{ color: colors.foreground, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.revenue)}</Text> · Lời ròng:{" "}
                  <Text style={{ color: colors.success, fontWeight: "700" }}>{formatVnd(preview.incomingFinancials.netProfit)}</Text>
                </Text>
                <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 12 }}>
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
                      borderColor: isPhone ? (restoreMode === "merge_safe" ? "rgba(255,223,107,0.8)" : "rgba(255,255,255,0.16)") : restoreMode === "merge_safe" ? colors.success : "rgba(255,255,255,0.14)",
                      backgroundColor: isPhone ? (restoreMode === "merge_safe" ? "rgba(245,197,24,0.17)" : "rgba(255,255,255,0.055)") : restoreMode === "merge_safe" ? "rgba(74,222,128,0.14)" : "rgba(255,255,255,0.04)",
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : { borderWidth: 1 }),
                    },
                  ]}
                >
                  <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>
                    Gộp an toàn (Khuyên dùng)
                  </Text>
                  <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 11, marginTop: 2 }}>
                    KHÔNG đè bất kỳ dữ liệu nào hiện có. Chỉ thêm bản ghi mới chưa có ID.
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setRestoreMode("replace")}
                  style={[
                    styles.modeCard,
                    {
                      borderColor: isPhone ? (restoreMode === "replace" ? "rgba(251,113,133,0.6)" : "rgba(255,255,255,0.16)") : restoreMode === "replace" ? colors.error : "rgba(255,255,255,0.14)",
                      backgroundColor: isPhone ? (restoreMode === "replace" ? "rgba(251,113,133,0.14)" : "rgba(255,255,255,0.055)") : restoreMode === "replace" ? "rgba(251,113,133,0.14)" : "rgba(255,255,255,0.04)",
                      ...(isPhone ? { borderRadius: 18, padding: 14 } : { borderWidth: 1 }),
                    },
                  ]}
                >
                  <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>
                    Thay toàn bộ dữ liệu
                  </Text>
                  <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 11, marginTop: 2 }}>
                    Thay 4 bảng bằng tệp sao lưu (có chụp Snapshot hoàn tác trước đó).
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
                    placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
                    style={[
                      styles.textInput,
                      { color: colors.foreground, borderColor: colors.error, backgroundColor: "rgba(255,255,255,0.04)" },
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
                    ...(isPhone ? { borderRadius: 17, height: 50 } : null),
                    backgroundColor: restoreMode === "merge_safe" ? "#16A34A" : "#E11D48",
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
                <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 12 }}>
                  Tài khoản bán hàng chỉ xem trước được — nút Khôi phục chỉ hiện với tài khoản ADMIN.
                </Text>
              )}
            </View>
          ) : null}
        </View>

        <View style={width >= 1180 ? styles.panelGrid : { gap: isPhone ? 11 : 16 }}>
        {/* KHỐI 2: XUẤT TỆP SAO LƯU MÃ HÓA .HQBAK — chỉ ADMIN */}
        {isAdmin ? (
        <View style={[styles.panel, { backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", ...(isPhone ? { borderRadius: 24, padding: 16 } : { gap: 14 }), ...(width >= 1180 ? { flex: 1 } : null) }]}>
          <View style={styles.sectionHeader}>
            <IconSymbol name="lock.fill" size={19} color={colors.foreground} />
            <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>
              2. Xuất tệp sao lưu mới (.hqbak mã hóa hoặc .json)
            </Text>
          </View>
          <View style={styles.twoCol}>
            <TextInput onFocus={() => setFocusedField("f4")} onBlur={() => setFocusedField("")}
              value={exportPass}
              onChangeText={setExportPass}
              secureTextEntry
              placeholder="Đặt mật khẩu (≥ 4 ký tự)"
              placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
              style={[
                styles.textInput,
                { flex: 1, color: colors.foreground, borderColor: isPhone ? "rgba(255,255,255,0.16)" : focusedField === "f4" ? "rgba(250,204,21,0.85)" : "rgba(255,255,255,0.14)", backgroundColor: isPhone ? "rgba(255,255,255,0.08)" : focusedField === "f4" ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.04)", ...(isPhone ? { borderRadius: 16, height: 48, paddingHorizontal: 14 } : null) },
              ]}
            />
            <TextInput onFocus={() => setFocusedField("f5")} onBlur={() => setFocusedField("")}
              value={exportPass2}
              onChangeText={setExportPass2}
              secureTextEntry
              placeholder="Nhập lại mật khẩu"
              placeholderTextColor={isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)"}
              style={[
                styles.textInput,
                { flex: 1, color: colors.foreground, borderColor: isPhone ? "rgba(255,255,255,0.16)" : focusedField === "f5" ? "rgba(250,204,21,0.85)" : "rgba(255,255,255,0.14)", backgroundColor: isPhone ? "rgba(255,255,255,0.08)" : focusedField === "f5" ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.04)", ...(isPhone ? { borderRadius: 16, height: 48, paddingHorizontal: 14 } : null) },
              ]}
            />
          </View>
          <View style={styles.twoCol}>
            <Pressable
              disabled={busy}
              onPress={() => handleExport(true)}
              style={[styles.actionBtn, { flex: 1, backgroundColor: isPhone ? "#f5c518" : "#FACC15", ...(isPhone ? { borderRadius: 17, height: 48 } : null) }]}>
              <Text style={[styles.actionBtnText, { color: "#1b1403" }]}>
                Xuất tệp .hqbak (Mã hóa)
              </Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => handleExport(false)}
              style={[styles.outlineBtn, { borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", ...(isPhone ? { borderRadius: 17, height: 48, backgroundColor: "rgba(255,255,255,0.09)" } : { backgroundColor: "rgba(255,255,255,0.04)" }) }]}>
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
        <View style={[styles.panel, { backgroundColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.055)", borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.14)", ...(isPhone ? { borderRadius: 24, padding: 16 } : { gap: 14 }), ...(width >= 1180 ? { flex: 1 } : null) }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground, ...(isWindows ? { fontSize: 17, letterSpacing: -0.3 } : null) }]}>
            3. Bản chụp bảo vệ trước khôi phục (Snapshot hoàn tác 1 chạm)
          </Text>
          {(snapshotsQuery.data ?? []).length === 0 ? (
            <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 13 }}>
              Chưa có bản chụp nào. Mỗi lần bạn khôi phục hoặc gộp dữ liệu, hệ thống sẽ tự chụp 1 bản bảo vệ tại đây.
            </Text>
          ) : (
            (snapshotsQuery.data ?? []).map((snap) => (
              <View key={snap.id} style={[styles.snapRow, { borderBottomColor: isPhone ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.14)", ...(isPhone ? { paddingVertical: 11 } : null) }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>{snap.reason}</Text>
                  <Text style={{ color: isPhone ? "#aeb8c8" : "rgba(235,240,245,0.62)", fontSize: 11 }}>
                    {new Date(snap.createdAt).toLocaleString("vi-VN")} · {snap.summary.products} SP ·{" "}
                    {snap.summary.orders} đơn · {snap.summary.tickets} phiếu · {snap.summary.cash} quỹ
                  </Text>
                </View>
                <Pressable
                  onPress={() => setConfirmSnapId(snap.id)}
                  style={[styles.outlineBtn, { borderColor: isPhone ? "rgba(255,255,255,0.16)" : "rgba(124,196,255,0.45)", ...(isPhone ? { borderRadius: 17, backgroundColor: "rgba(255,255,255,0.09)" } : { backgroundColor: "rgba(124,196,255,0.1)" }) }]}>
                  <Text style={{ color: isPhone ? "#ffdf6b" : "#7CC4FF", fontWeight: "700", fontSize: 12 }}>Hoàn tác</Text>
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
            : "Toàn bộ 4 bảng hiện tại sẽ được thay bằng tệp sao lưu. Hệ thống tự chụp 1 Snapshot trước khi thay để bạn có thể hoàn tác bất cứ lúc nào."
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
    </WindowsShell>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, paddingBottom: 44, gap: 11 },
  containerWide: { width: "100%", alignSelf: "center", paddingHorizontal: 4, paddingTop: 2, paddingBottom: 48, gap: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 15, fontWeight: "800" },
  pageTitleWindows: { fontSize: 34, fontWeight: "800", letterSpacing: -0.8, lineHeight: 40 },
  heroCard: { borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, gap: 10 },
  heroTitle: { fontSize: 11, fontWeight: "700", letterSpacing: 0.7 },
  countRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  countItem: { flex: 1, alignItems: "center" },
  countVal: { fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  countLbl: { fontSize: 11, marginTop: 2 },
  panel: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 22, paddingVertical: 20, gap: 12 },
  panelGrid: { flexDirection: "row", gap: 16, alignItems: "stretch" },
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
