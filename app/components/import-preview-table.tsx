// Bảng xem trước nhập kho 9 cột DÙNG CHUNG cho câu lệnh Robot, file
// Excel và form Kho trực tiếp (spec anh chốt 30/12 tối): Hàng hóa /
// Nhóm / SKU / Tồn hiện tại / Số lượng nhập / Tồn sau nhập / Giá
// gốc / Giá khách / Trạng thái kiểm tra (xanh/vàng/đỏ). Chỉ hiển
// thị bản nháp — chưa tăng tồn, chưa ghi tiền/quỹ/đơn/nợ.
import React from "react";
import { ScrollView, Text, View } from "react-native";
import { formatVnd } from "@/shared/money-engine";
import type { ValidatedImportRow } from "@/lib/import-validator";

export type ImportPreviewTableRow = Pick<
  ValidatedImportRow,
  "name" | "group" | "sku" | "currentQty" | "importQty" | "afterQty" | "cost" | "price" | "checkStatus" | "errors" | "warnings"
> & {
  line?: number;
  /** Thông tin xám (SKU đã có cộng tồn, lấy giá hiện tại, đã gộp
   * dòng) — hiện màu muted, tuyệt đối không đỏ như lỗi. */
  info?: string[];
};

const COLS: Array<{ label: string; width: number; value: (r: ImportPreviewTableRow) => string }> = [
  { label: "Hàng hóa", width: 130, value: (r) => r.name || "(thiếu tên)" },
  { label: "Nhóm", width: 82, value: (r) => r.group || "—" },
  { label: "SKU", width: 118, value: (r) => r.sku || "(thiếu)" },
  { label: "Tồn hiện tại", width: 76, value: (r) => String(r.currentQty) },
  { label: "Số lượng nhập", width: 82, value: (r) => String(r.importQty) },
  { label: "Tồn sau nhập", width: 82, value: (r) => String(r.afterQty) },
  { label: "Giá gốc", width: 92, value: (r) => (r.cost == null ? "—" : formatVnd(r.cost)) },
  { label: "Giá khách", width: 92, value: (r) => (r.price == null || r.price === 0 ? "chưa có" : formatVnd(r.price)) },
  {
    label: "Trạng thái kiểm tra", width: 104,
    value: (r) => (r.checkStatus === "green" ? "● Xanh — hợp lệ" : r.checkStatus === "yellow" ? "● Vàng — vẫn nhập được" : "● Đỏ — không nhập"),
  },
];

const STATUS_COLOR = { green: "#16A34A", yellow: "#D97706", red: "#C2493E" } as const;

export function ImportPreviewTable({ rows, ink, muted, line }: {
  rows: ImportPreviewTableRow[];
  ink: string;
  muted: string;
  line: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} testID="import-preview-table">
      <View>
        <View style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: line, paddingBottom: 4 }}>
          {COLS.map((c) => (
            <Text key={c.label} style={{ width: c.width, color: muted, fontSize: 11, fontWeight: "800", paddingRight: 6 }}>
              {c.label}
            </Text>
          ))}
        </View>
        {rows.map((r, i) => (
          <View key={`${r.line ?? i}-${r.sku}`} testID={r.line ? `robot-excel-row-${r.line}` : `import-preview-row-${i}`}
            style={{ borderBottomWidth: 1, borderColor: line, paddingVertical: 5 }}>
            <View style={{ flexDirection: "row" }}>
              {COLS.map((c, ci) => (
                <Text key={c.label} style={{
                  width: c.width, paddingRight: 6, fontSize: 11, lineHeight: 15,
                  color: ci === COLS.length - 1 ? STATUS_COLOR[r.checkStatus] : ink,
                  fontWeight: ci === COLS.length - 1 ? "800" : "400",
                }}>
                  {c.value(r)}
                </Text>
              ))}
            </View>
            {(r.info ?? []).map((t) => (
              <Text key={t} testID={r.line ? `robot-excel-info-${r.line}` : undefined}
                style={{ color: muted, fontSize: 11, lineHeight: 15, width: 858 }}>{t}</Text>
            ))}
            {r.warnings.map((w) => (
              <Text key={w} testID={r.line ? `robot-excel-warning-${r.line}` : undefined}
                style={{ color: "#D97706", fontSize: 11, lineHeight: 15, width: 858 }}>{w}</Text>
            ))}
            {r.errors.map((e) => (
              <Text key={e} testID={r.line ? `robot-excel-error-${r.line}` : undefined}
                style={{ color: "#C2493E", fontSize: 11, lineHeight: 15, width: 858 }}>{e}</Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
