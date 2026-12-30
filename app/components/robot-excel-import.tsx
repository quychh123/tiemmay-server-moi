// Khu vực nhập kho Excel trong panel Robot (prompt 30/12 bổ sung).
// Chọn file: web/Windows dùng input file của trình duyệt; Android
// APK VC19 chưa có module chọn file native nên KHÔNG hard-import
// qua OTA — fallback dán nội dung CSV + báo rõ. Preview chưa ghi
// kho; chỉ bấm Xác nhận nhập kho (hộp thoại 2 bước) mới gọi
// upsertProduct của app chính từng mã hợp lệ. Không quỹ/đơn/nợ.
import React, { useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { formatVnd, type Product } from "@/shared/money-engine";
import {
  buildExcelPreview, buildTemplateCsv, buildTemplateXlsx, editExcelGridCell, parseCsvGrid,
  parseExcelGrid, planExcelImport, EXCEL_SAFETY_TEXT,
  type ExcelGrid, type ExcelImportPlanItem, type ExcelPreview,
} from "@/features/ai-bot/excel-import";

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
  const lastFileRef = useRef<{ name: string; bytes: Uint8Array } | null>(null);

  const rows = useMemo(
    () => (preview ? preview.rows.filter((r) => !onlyValid || r.status === "valid") : []),
    [preview, onlyValid],
  );

  const scan = async (name: string, bytes: Uint8Array) => {
    setBusy(true); setError(""); setResultText(""); setConfirming(false);
    try {
      const parsed = await parseExcelGrid(name, bytes);
      const next = buildExcelPreview(parsed, products);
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

  const pickFile = () => {
    if (!isAdmin) { notify("error", "Nhập kho từ Excel chỉ ADMIN — SALES không nhập/sửa kho."); return; }
    if (Platform.OS !== "web" || typeof document === "undefined") {
      setError("Android APK hiện tại chưa có bộ chọn file native (không thêm qua OTA để tránh crash). Anh dán nội dung CSV vào ô dưới rồi bấm Quét nội dung dán, hoặc chọn file trên Windows/web.");
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xlsx,.xls,.csv";
    input.setAttribute("data-testid", "robot-excel-file-input");
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      await scan(file.name, bytes);
    };
    input.click();
  };

  const scanPaste = async () => {
    if (!isAdmin) { notify("error", "Nhập kho từ Excel chỉ ADMIN — SALES không nhập/sửa kho."); return; }
    if (!pasteText.trim()) { setError("Anh dán nội dung CSV (kèm hàng tiêu đề) rồi bấm Quét nội dung dán."); return; }
    setBusy(true); setError(""); setConfirming(false);
    try {
      const parsed = parseCsvGrid(pasteText);
      setGrid(parsed);
      setEditedLines([]);
      setPreview(buildExcelPreview(parsed, products));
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
      setPreview(buildExcelPreview(nextGrid, products));
      setEditedLines((prev) => (prev.includes(line) ? prev : [...prev, line]));
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa sửa được giá trong preview — kho chưa thay đổi.");
    }
  };

  const cancel = () => {
    setPreview(null); setGrid(null); setEditedLines([]); setFileName(""); setError(""); setConfirming(false); setResultText("");
    lastFileRef.current = null;
    notify("info", "Đã hủy nhập kho Excel — kho không thay đổi.");
  };

  const confirmImport = async () => {
    if (!preview || busy) return;
    const plan = planExcelImport(preview, products, { updatePrice, editedLines });
    if (!plan.length) { notify("error", "Không có dòng hợp lệ để nhập — anh sửa giá ngay trong preview từng dòng lỗi."); return; }
    setBusy(true);
    let done = 0, qty = 0;
    const failed: string[] = [];
    for (const item of plan) {
      try {
        await upsertProduct(item);
        done++;
        const row = preview.rows.find((r) => r.sku === item.sku && r.status === "valid");
        if (row && row.kind !== "cuong_luc" && row.kind !== "sim" && row.kind !== "dich_vu") qty += row.importQty;
      } catch (e) {
        failed.push(`${item.sku}: ${e instanceof Error ? e.message : "lỗi lưu"}`);
      }
    }
    setBusy(false);
    setConfirming(false);
    const skipped = preview.summary.errorRows + preview.summary.skippedRows;
    const text = `Đã nhập ${done} mã, tổng ${qty} sản phẩm vào kho. Bỏ qua ${skipped} dòng lỗi/tồn 0${failed.length ? `; lỗi lưu: ${failed.join("; ")}` : ""}. Không tạo đơn, không ghi Sổ quỹ, không công nợ.`;
    setResultText(text);
    notify(failed.length ? "error" : "success", text);
    if (!failed.length) { setPreview(null); setGrid(null); setEditedLines([]); }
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
      <Text style={{ color: ink, fontSize: 13, fontWeight: "900" }}>Nhập kho từ file Excel</Text>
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
      {busy ? <Text style={{ color: muted, fontSize: 12 }}>Robot đang quét file…</Text> : null}
      {error ? <Text testID="robot-excel-error" style={{ color: "#C2493E", fontSize: 12, lineHeight: 17 }}>⚠ {error}</Text> : null}
      {resultText ? <Text testID="robot-excel-result" style={{ color: ink, fontSize: 12, lineHeight: 17 }}>{resultText}</Text> : null}
      {preview ? (
        <View testID="robot-excel-preview" style={{ gap: 6 }}>
          <Text style={{ color: ink, fontSize: 12, fontWeight: "800", lineHeight: 17 }}>
            {`Bản xem trước ${fileName}: ${preview.summary.totalRows} dòng · hợp lệ ${preview.summary.validRows} · lỗi ${preview.summary.errorRows} · tồn 0 loại ${preview.summary.skippedRows} · mã mới ${preview.summary.newSkus} · mã đã có cộng tồn ${preview.summary.existingSkus} · tổng nhập ${preview.summary.totalQty} · tổng vốn nhập ${formatVnd(preview.summary.totalCost)}`}
          </Text>
          <Text style={{ color: muted, fontSize: 11, lineHeight: 16 }}>
            {`Cột đã ánh xạ: ${preview.mapping.map((m) => `${m.header} → ${m.field}`).join(" · ")}`}
          </Text>
          {rows.map((r) => {
            const needCost = r.status !== "skipped" && (r.cost == null || r.cost <= 0 || r.costFromExisting);
            const needPrice = r.status !== "skipped" && (r.price == null || r.price <= 0 || r.priceFromExisting);
            return (
              <View key={`${r.line}-${r.sku}`} style={{ gap: 4 }}>
                <Text testID={`robot-excel-row-${r.line}`}
                  style={{ color: r.status === "valid" ? ink : "#C2493E", fontSize: 11, lineHeight: 16 }}>
                  {`Dòng ${r.line} · ${r.name || "(thiếu tên)"} · Nhóm ${r.group || "—"} · IMEI/SKU ${r.sku || "(thiếu)"} · Tồn hiện tại ${r.currentQty} · Số lượng nhập ${r.importQty} · Tồn sau nhập ${r.afterQty} · Giá gốc ${r.cost == null ? "—" : formatVnd(r.cost)} · Giá khách ${r.price == null ? "—" : formatVnd(r.price)} · ${r.status === "valid" ? (r.isNew ? "Mã mới — sẽ tạo" : "Đã có — cộng tồn") : r.status === "skipped" ? "Bỏ qua" : "Lỗi — không nhập"}${r.issues.length ? ` · ${r.issues.join(" ")}` : ""}`}
                </Text>
                {needCost || needPrice ? (
                  <View style={styles.row}>
                    {needCost ? (
                      <TextInput testID={`robot-excel-edit-cost-${r.line}`} keyboardType="numeric"
                        placeholder={`Sửa giá gốc dòng ${r.line} (vd 325000)`} placeholderTextColor={muted}
                        onChangeText={(v) => editCell(r.line, "cost", v)}
                        style={[styles.editInput, { color: ink, borderColor: line }]} />
                    ) : null}
                    {needPrice ? (
                      <TextInput testID={`robot-excel-edit-price-${r.line}`} keyboardType="numeric"
                        placeholder={`Sửa giá khách dòng ${r.line} (vd 650000)`} placeholderTextColor={muted}
                        onChangeText={(v) => editCell(r.line, "price", v)}
                        style={[styles.editInput, { color: ink, borderColor: line }]} />
                    ) : null}
                  </View>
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
                onPress={() => setConfirming(true)}
                style={[styles.confirmBtn, { backgroundColor: preview.summary.validRows ? "#2563EB" : "#8A93A3" }]}>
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
  editInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6, fontSize: 12, minWidth: 170 },
  confirmBtn: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
});
