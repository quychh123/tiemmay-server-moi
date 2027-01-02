// Khu vực nhập kho Excel trong panel Robot (prompt 30/12 bổ sung).
// Chọn file: web/Windows dùng input file của trình duyệt; Android
// dùng StorageAccessFramework của expo-file-system/legacy ĐÃ có
// trong APK VC19 (lib/pick-file.ts, dynamic import có guard, không
// native module mới qua OTA): chọn thư mục hệ thống → liệt kê file
// .xlsx/.xls/.csv → bấm file đọc base64 → scan preview. Dán CSV giữ
// làm dự phòng phụ. Preview chưa ghi kho; chỉ bấm Xác nhận nhập
// kho (hộp thoại 2 bước) mới gọi upsertProduct của app chính từng
// mã hợp lệ. Không quỹ/đơn/nợ.
import React, { useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { formatVnd, type Product } from "@/shared/money-engine";
import {
  buildExcelPreview, buildTemplateCsv, buildTemplateXlsx, editExcelGridCell, parseCsvGrid,
  parseExcelGrid, planExcelImport, EXCEL_SAFETY_TEXT,
  type ExcelGrid, type ExcelImportPlanItem, type ExcelPreview,
} from "@/features/ai-bot/excel-import";
import { ImportPreviewTable } from "@/components/import-preview-table";
import { IMPORT_DRAFT_LABEL } from "@/lib/import-validator";
import {
  MAPPING_FIELD_KEYS, MAPPING_FIELD_LABELS, type ManualMappingField,
} from "@/lib/robot-inventory-mapping-core";
import { recordImportHistory } from "@/lib/import-history";
import {
  EXCEL_PICK_ACCEPT, EXCEL_PICK_EXTENSIONS, listSafFiles, loadSafModule,
  pickWebFile, readSafFileBytes, recallPickDirectory, rememberPickDirectory,
  type PickedFileEntry,
} from "@/lib/pick-file";

type Props = {
  products: readonly Product[];
  isAdmin: boolean;
  ink: string;
  muted: string;
  line: string;
  cardSoft: string;
  upsertProduct: (input: ExcelImportPlanItem) => Promise<void>;
  notify: (kind: "success" | "error" | "info", text: string) => void;
};

export function RobotExcelImport({ products, isAdmin, ink, muted, line, cardSoft, upsertProduct, notify }: Props) {
  const [preview, setPreview] = useState<ExcelPreview | null>(null);
  const [grid, setGrid] = useState<ExcelGrid | null>(null);
  const [editedLines, setEditedLines] = useState<number[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [onlyValid, setOnlyValid] = useState(false);
  const [updatePrice, setUpdatePrice] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [resultText, setResultText] = useState("");
  const [manualMapping, setManualMapping] = useState<Record<number, ManualMappingField>>({});
  // Danh sách file Android (SAF) + ghi chú nhẹ khi hủy/không có file:
  // không phải lỗi đỏ, không mất nháp/preview hiện tại.
  const [safFiles, setSafFiles] = useState<PickedFileEntry[] | null>(null);
  const [pickNote, setPickNote] = useState("");
  const lastFileRef = useRef<{ name: string; bytes: Uint8Array } | null>(null);

  const rows = useMemo(
    () => (preview ? preview.rows.filter((r) => !onlyValid || r.status === "valid") : []),
    [preview, onlyValid],
  );

  const scan = async (name: string, bytes: Uint8Array) => {
    setBusy(true); setError(""); setResultText(""); setConfirming(false);
    try {
      const parsed = await parseExcelGrid(name, bytes);
      setManualMapping({});
      const next = buildExcelPreview(parsed, products, {});
      setGrid(parsed);
      setEditedLines([]);
      setPreview(next);
      setFileName(name);
      lastFileRef.current = { name, bytes };
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : "Robot không đọc được file — kho chưa thay đổi, app chính vẫn dùng bình thường.");
    } finally { setBusy(false); }
  };

  // Android: mở bộ chọn thư mục hệ thống (SAF) rồi liệt kê file
  // Excel trong thư mục; thư mục đã chọn trong phiên liệt kê nhanh,
  // vẫn có nút chọn thư mục khác. Hủy/không cấp quyền chỉ ghi chú
  // nhẹ, giữ nguyên nháp/preview. Chưa ghi kho ở bước chọn file.
  const pickNative = async (forcePick: boolean) => {
    setBusy(true); setPickNote("");
    try {
      const mod = await loadSafModule();
      if (!mod) {
        setError("Máy này chưa mở được bộ chọn thư mục Android — anh dán nội dung CSV vào ô dưới rồi bấm Quét nội dung dán, hoặc chọn file trên Windows/web. Kho chưa thay đổi.");
        return;
      }
      const result = await listSafFiles(mod, EXCEL_PICK_EXTENSIONS, {
        directoryUri: recallPickDirectory("excel"),
        forcePick,
      });
      if (result.status === "cancelled") {
        setPickNote("Anh đã hủy chọn thư mục — bản nháp/preview hiện tại giữ nguyên, kho chưa thay đổi.");
        return;
      }
      if (result.status === "error") { setError(result.message); return; }
      rememberPickDirectory("excel", result.directoryUri);
      setSafFiles(result.files);
      if (result.status === "empty") {
        setPickNote("Thư mục này không có file .xlsx/.xls/.csv — anh bấm Chọn thư mục khác, hoặc dán nội dung CSV ở ô dưới. Kho chưa thay đổi.");
      }
    } finally { setBusy(false); }
  };

  const chooseSafFile = async (entry: PickedFileEntry) => {
    setBusy(true); setPickNote("");
    try {
      const mod = await loadSafModule();
      if (!mod) {
        setError("Máy này chưa đọc được file Android — anh dán nội dung CSV ở ô dưới. Kho chưa thay đổi.");
        return;
      }
      const bytes = await readSafFileBytes(mod, entry);
      setSafFiles(null);
      await scan(entry.name, bytes);
    } catch (e) {
      // Đọc lỗi: giữ danh sách để anh chọn file khác, kho không đổi.
      setError(e instanceof Error ? e.message : "Chưa đọc được file — kho chưa thay đổi.");
    } finally { setBusy(false); }
  };

  const pickFile = async () => {
    if (!isAdmin) { notify("error", "Nhập kho từ Excel chỉ ADMIN — SALES không nhập/sửa kho."); return; }
    if (Platform.OS !== "web" || typeof document === "undefined") {
      await pickNative(false);
      return;
    }
    const file = await pickWebFile({ accept: EXCEL_PICK_ACCEPT, testId: "robot-excel-file-input" });
    if (!file) {
      setPickNote("Anh đã hủy chọn file — bản nháp/preview hiện tại giữ nguyên, kho chưa thay đổi.");
      return;
    }
    setPickNote("");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await scan(file.name, bytes);
  };

  const scanPaste = async () => {
    if (!isAdmin) { notify("error", "Nhập kho từ Excel chỉ ADMIN — SALES không nhập/sửa kho."); return; }
    if (!pasteText.trim()) { setError("Anh dán nội dung CSV (kèm hàng tiêu đề) rồi bấm Quét nội dung dán."); return; }
    setBusy(true); setError(""); setConfirming(false);
    try {
      const parsed = parseCsvGrid(pasteText);
      setGrid(parsed);
      setEditedLines([]);
      setManualMapping({});
      setPreview(buildExcelPreview(parsed, products, {}));
      setFileName("Nội dung CSV đã dán");
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : "Không đọc được nội dung dán — kho chưa thay đổi.");
    } finally { setBusy(false); }
  };

  const downloadTemplate = async () => {
    try {
      if (Platform.OS === "web" && typeof document !== "undefined") {
        const blob = new Blob([buildTemplateXlsx() as BlobPart], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "mau-nhap-kho-tiem-may.xlsx";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        return;
      }
      // Native: expo-file-system/sharing đã có trong APK (sao lưu dùng).
      const FileSystem = await import("expo-file-system/legacy");
      const Sharing = await import("expo-sharing");
      const uri = `${FileSystem.documentDirectory}mau-nhap-kho-tiem-may.csv`;
      await FileSystem.writeAsStringAsync(uri, buildTemplateCsv(), { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { dialogTitle: "mau-nhap-kho-tiem-may.csv" });
    } catch {
      setError("Chưa tải được file mẫu trên máy này — anh dùng Windows/web để tải mẫu .xlsx.");
    }
  };

  // Sửa giá gốc/khách ngay trong preview từng dòng (30/12): dựng lại
  // preview từ grid đã sửa, không bắt sửa file quét lại. Hủy preview
  // là bỏ mọi sửa, kho không đổi.
  const editCell = (line: number, field: "cost" | "price", value: string) => {
    if (!grid || !preview) return;
    try {
      const nextGrid = editExcelGridCell(grid, preview, line, field, value);
      setGrid(nextGrid);
      setPreview(buildExcelPreview(nextGrid, products, manualMapping));
      setEditedLines((prev) => (prev.includes(line) ? prev : [...prev, line]));
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa sửa được giá trong preview — kho chưa thay đổi.");
    }
  };

  const chooseMapping = (index: number, field: ManualMappingField) => {
    if (!grid) return;
    const next = { ...manualMapping, [index]: field };
    setManualMapping(next);
    setConfirming(false);
    try {
      setPreview(buildExcelPreview(grid, products, next));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa ánh xạ được cột — kho chưa thay đổi.");
    }
  };

  const cancel = () => {
    setPreview(null); setGrid(null); setEditedLines([]); setFileName(""); setError(""); setConfirming(false); setResultText(""); setManualMapping({});
    setSafFiles(null); setPickNote("");
    lastFileRef.current = null;
    notify("info", "Đã hủy nhập kho Excel — kho không thay đổi.");
  };

  const confirmImport = async () => {
    if (!preview || busy) return;
    const plan = planExcelImport(preview, products, { updatePrice, editedLines });
    if (!plan.length) { notify("error", "Không có dòng hợp lệ để nhập — anh sửa giá ngay trong preview từng dòng cảnh báo/lỗi."); return; }
    setBusy(true);
    let done = 0, qty = 0;
    const failed: string[] = [];
    for (const item of plan) {
      try {
        await upsertProduct(item);
        done++;
        const row = preview.rows.find((r) => r.sku === item.sku && r.status === "valid");
        if (row && row.kind !== "cuong_luc" && row.kind !== "sim" && row.kind !== "dich_vu") qty += row.importQty;
        await recordImportHistory({
          at: Date.now(), source: "excel", sku: item.sku, name: item.name,
          qty: row?.importQty ?? item.qty, cost: item.cost, price: item.price,
        });
      } catch (e) {
        failed.push(`${item.sku}: ${e instanceof Error ? e.message : "lỗi lưu"}`);
      }
    }
    setBusy(false);
    setConfirming(false);
    const skipped = preview.summary.errorRows;
    const text = `Đã nhập ${done} mã, tổng ${qty} sản phẩm vào kho. Bỏ qua ${skipped} dòng lỗi${failed.length ? `; lỗi lưu: ${failed.join("; ")}` : ""}. Không tạo đơn, không ghi Sổ quỹ, không công nợ.`;
    setResultText(text);
    notify(failed.length ? "error" : "success", text);
    if (!failed.length) { setPreview(null); setGrid(null); setEditedLines([]); setManualMapping({}); }
  };

  const chip = (label: string, onPress: () => void, testID: string, active = false) => (
    <Pressable key={testID} testID={testID} accessibilityRole="button" accessibilityLabel={label}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: active ? "#2563EB" : cardSoft, borderColor: line }]}>
      <Text style={{ color: active ? "#FFFFFF" : ink, fontSize: 11, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="robot-excel-import" style={[styles.box, { backgroundColor: cardSoft, borderColor: line }]}>
      <Text style={{ color: ink, fontSize: 13, fontWeight: "900" }}>{IMPORT_DRAFT_LABEL} — file Excel</Text>
      <Text style={{ color: muted, fontSize: 11, lineHeight: 16 }}>{EXCEL_SAFETY_TEXT}</Text>
      {!isAdmin ? (
        <Text testID="robot-excel-sales-block" style={{ color: "#C2493E", fontSize: 12, fontWeight: "800" }}>
          Nhập kho từ Excel chỉ ADMIN — SALES/chế độ quầy không nhập/sửa kho.
        </Text>
      ) : null}
      <View style={styles.row}>
        {chip("Chọn file Excel", pickFile, "robot-excel-pick")}
        {chip("Tải file mẫu Excel", () => void downloadTemplate(), "robot-excel-template")}
        {lastFileRef.current ? chip("Quét lại file", () => {
          const f = lastFileRef.current;
          if (f) void scan(f.name, f.bytes);
        }, "robot-excel-rescan") : null}
        {preview ? chip("Xem bản xem trước", () => setOnlyValid(false), "robot-excel-show-preview") : null}
        {preview ? chip("Chỉ hiển thị dòng hợp lệ", () => setOnlyValid(true), "robot-excel-only-valid", onlyValid) : null}
        {preview ? chip("Hiện cả dòng lỗi", () => setOnlyValid(false), "robot-excel-show-errors", !onlyValid) : null}
        {preview ? chip("Cập nhật giá", () => setUpdatePrice((v) => !v), "robot-excel-update-price", updatePrice) : null}
        {preview || error ? chip("Hủy", cancel, "robot-excel-cancel") : null}
      </View>
      {Platform.OS !== "web" ? (
        <View style={{ gap: 6 }}>
          <TextInput testID="robot-excel-paste" value={pasteText} onChangeText={setPasteText} multiline
            placeholder={"Dán nội dung CSV tại đây (kèm hàng tiêu đề)…"}
            placeholderTextColor={muted}
            style={[styles.paste, { color: ink, borderColor: line }]} />
          <View style={styles.row}>{chip("Quét nội dung dán", () => void scanPaste(), "robot-excel-scan-paste")}</View>
        </View>
      ) : null}
      {safFiles ? (
        <View testID="robot-excel-file-list" style={{ gap: 6 }}>
          <Text style={{ color: ink, fontSize: 12, fontWeight: "800", lineHeight: 17 }}>
            {safFiles.length
              ? "Anh bấm file Excel trong thư mục đã chọn — Robot chỉ xem trước, chưa ghi kho:"
              : "Thư mục đã chọn chưa có file Excel."}
          </Text>
          {safFiles.map((f, i) => (
            <Pressable key={f.uri} testID={`robot-excel-file-${i}`} accessibilityRole="button"
              accessibilityLabel={`Chọn file ${f.name}`} disabled={busy}
              onPress={() => void chooseSafFile(f)}
              style={[styles.fileRow, { borderColor: line, backgroundColor: cardSoft }]}>
              <Text style={{ color: ink, fontSize: 12, fontWeight: "700", lineHeight: 17 }}>{f.name}</Text>
            </Pressable>
          ))}
          <View style={styles.row}>
            {chip("Chọn thư mục khác", () => void pickNative(true), "robot-excel-pick-other-dir")}
            {chip("Đóng danh sách", () => { setSafFiles(null); setPickNote(""); }, "robot-excel-file-list-close")}
          </View>
        </View>
      ) : null}
      {busy ? <Text style={{ color: muted, fontSize: 12 }}>Robot đang quét file…</Text> : null}
      {pickNote ? <Text testID="robot-excel-pick-note" style={{ color: muted, fontSize: 12, lineHeight: 17 }}>{pickNote}</Text> : null}
      {error ? <Text testID="robot-excel-error" style={{ color: "#C2493E", fontSize: 12, lineHeight: 17 }}>⚠ {error}</Text> : null}
      {resultText ? <Text testID="robot-excel-result" style={{ color: ink, fontSize: 12, lineHeight: 17 }}>{resultText}</Text> : null}
      {preview ? (
        <View testID="robot-excel-preview" style={{ gap: 6 }}>
          <Text style={{ color: ink, fontSize: 12, fontWeight: "800", lineHeight: 17 }}>
            {`Bản xem trước ${fileName}: ${preview.summary.totalRows} dòng · hợp lệ ${preview.summary.validRows} · cảnh báo ${preview.summary.warningRows} · lỗi ${preview.summary.errorRows} · mã mới ${preview.summary.newSkus} · mã đã có cộng tồn ${preview.summary.existingSkus} · tổng nhập ${preview.summary.totalQty} · tổng vốn nhập ${formatVnd(preview.summary.totalCost)}`}
          </Text>
          {preview.skippedTitleLines?.length ? (
            <Text testID="robot-excel-title-note" style={{ color: muted, fontSize: 11, lineHeight: 16 }}>
              {`Đã bỏ qua ${preview.skippedTitleLines.length} dòng tiêu đề phía trên (${preview.skippedTitleLines.join(" · ")}) — dòng tiêu đề cột thật ở dòng ${preview.headerLine}.`}
            </Text>
          ) : null}
          <Text style={{ color: muted, fontSize: 11, lineHeight: 16 }}>
            {`Cột đã ánh xạ: ${preview.mapping.map((m) => `${m.header} → ${m.field}`).join(" · ")}`}
          </Text>
          {preview.mappingCore.questions.length ? (
            <View testID="robot-excel-mapping-questions" style={{ gap: 8 }}>
              <Text style={{ color: ink, fontSize: 12, fontWeight: "900", lineHeight: 17 }}>
                Cần anh chọn ánh xạ cột — Robot không tự đoán/bỏ lặng, chưa ghi kho:
              </Text>
              {preview.mappingCore.questions.map((q) => (
                <View key={`map-${q.index}-${q.header}`} testID={`robot-excel-mapping-q-${q.index}`} style={{ gap: 6 }}>
                  <Text style={{ color: ink, fontSize: 12, lineHeight: 17 }}>{q.question}</Text>
                  <View style={styles.row}>
                    {(q.candidates?.length && q.state === "ambiguous" && q.candidates.length > 1
                      ? [...q.candidates, "ignore" as ManualMappingField]
                      : [...MAPPING_FIELD_KEYS, "ignore" as ManualMappingField]
                    ).map((f) => chip(
                      MAPPING_FIELD_LABELS[f],
                      () => chooseMapping(q.index, f),
                      `robot-excel-map-${q.index}-${f}`,
                      manualMapping[q.index] === f,
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          <ImportPreviewTable
            rows={rows.map((r) => ({ ...r, errors: r.errors, warnings: r.warnings, info: r.info }))}
            ink={ink} muted={muted} line={line}
          />
          {rows.map((r) => {
            // Dịch vụ giá gốc 0 là vốn thật hợp lệ — không đòi sửa
            // giá gốc như hàng hóa thường thiếu giá gốc.
            const needCost = r.kind !== "dich_vu" && (r.cost == null || r.cost <= 0 || r.costFromExisting);
            const needPrice = r.price == null || r.price <= 0 || r.priceFromExisting;
            if (!needCost && !needPrice) return null;
            return (
              <View key={`edit-${r.line}-${r.sku}`} style={styles.row}>
                {needCost ? (
                  <TextInput testID={`robot-excel-edit-cost-${r.line}`} keyboardType="numeric"
                    placeholder={`Giá gốc dòng ${r.line} (vd 325000)`} placeholderTextColor={muted}
                    onChangeText={(v) => editCell(r.line, "cost", v)}
                    style={[styles.editInput, { color: ink, borderColor: line }]} />
                ) : null}
                {needPrice ? (
                  <TextInput testID={`robot-excel-edit-price-${r.line}`} keyboardType="numeric"
                    placeholder={`Giá khách dòng ${r.line} (vd 650000)`} placeholderTextColor={muted}
                    onChangeText={(v) => editCell(r.line, "price", v)}
                    style={[styles.editInput, { color: ink, borderColor: line }]} />
                ) : null}
              </View>
            );
          })}
          {confirming ? (
            <View testID="robot-excel-confirm-dialog" style={[styles.box, { backgroundColor: cardSoft, borderColor: "#2563EB" }]}>
              <Text style={{ color: ink, fontSize: 12, fontWeight: "800", lineHeight: 17 }}>
                {`Anh có chắc muốn nhập ${preview.summary.validRows} mã, tổng ${preview.summary.totalQty} sản phẩm vào kho không? Các SKU trùng sẽ cộng vào tồn hiện tại.`}
              </Text>
              <View style={styles.row}>
                {chip(busy ? "Đang nhập…" : "Xác nhận nhập kho", () => void confirmImport(), "robot-excel-confirm")}
                {chip("Hủy", () => setConfirming(false), "robot-excel-confirm-cancel")}
              </View>
            </View>
          ) : (
            <View style={styles.row}>
              <Pressable testID="robot-excel-confirm-open" accessibilityRole="button" accessibilityLabel="Xác nhận nhập kho"
                disabled={preview.mappingCore.blocking || !preview.summary.validRows}
                accessibilityState={{ disabled: preview.mappingCore.blocking || !preview.summary.validRows }}
                onPress={() => {
                  if (preview.mappingCore.blocking) {
                    notify("error", "Còn cột chưa ánh xạ/mơ hồ — anh chọn trường cho từng cột ở phần hỏi ánh xạ trước, kho chưa thay đổi.");
                    return;
                  }
                  setConfirming(true);
                }}
                style={[styles.confirmBtn, { backgroundColor: preview.summary.validRows && !preview.mappingCore.blocking ? "#2563EB" : "#8A93A3" }]}>
                <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 12 }}>Xác nhận nhập kho</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, padding: 10, gap: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7 },
  paste: { borderWidth: 1, borderRadius: 10, padding: 8, minHeight: 72, fontSize: 12, textAlignVertical: "top" },
  editInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12, flexGrow: 1, flexBasis: 220, minWidth: 220 },
  confirmBtn: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  fileRow: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: "center" },
});
