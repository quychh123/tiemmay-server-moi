// Nhập kho Excel — thay thế toàn bộ parser/preview theo HTML
// ROOTFIX-OUTSIDE + luật live. Phần ĐỌC FILE (xlsx/xls/csv, mẫu
// tải về) giữ nguyên ở cuối file theo phạm vi giữ của đợt; preview
// 9 cột + ánh xạ cột lạ hỏi thủ công + Bản nháp kho là code mới.
// Không ghi kho/tiền/nợ/Sổ quỹ trước xác nhận; plan chỉ chạy khi
// anh bấm Xác nhận nhập kho (ADMIN) ở UI.
import type { Product, ProductKind } from "@/shared/money-engine";
import {
  IMPORT_PRICE_WARNING, importKindFromText, normalizeImportCode,
  validateImportRow, type ImportCheckStatus,
} from "@/lib/import-validator";
import {
  buildInventoryMapping, classifyHeader, MAPPING_FIELD_LABELS,
  type InventoryMapping, type ManualMappingField,
} from "@/lib/robot-inventory-mapping-core";
export type { InventoryMapping, ManualMappingField } from "@/lib/robot-inventory-mapping-core";

export type ExcelCell = string | number | null | undefined;
export type ExcelGrid = ExcelCell[][];

export interface ExcelPreviewRow {
  line: number;
  name: string;
  group: string;
  sku: string;
  imei: string;
  imeis?: string[];
  kind: ProductKind | null;
  existingId: string | null;
  isNew: boolean;
  currentQty: number;
  importQty: number;
  afterQty: number;
  cost: number | null;
  price: number | null;
  warranty: string;
  location: string;
  note: string;
  status: "valid" | "error" | "skipped";
  checkStatus: ImportCheckStatus;
  errors: string[];
  info: string[];
  issues: string[];
  warnings: string[];
  mergedFrom: number[];
  priceDiff: boolean;
  costDiff?: boolean;
  groupMismatch?: boolean;
  priceFromExisting?: boolean;
  costFromExisting?: boolean;
}

export interface ExcelPreview {
  headerLine?: number;
  skippedTitleLines?: string[];
  mapping: { field: string; header: string }[];
  mappingCore: InventoryMapping;
  columns: Partial<Record<string, number>>;
  rows: ExcelPreviewRow[];
  summary: {
    totalRows: number; validRows: number; warningRows: number;
    errorRows: number; skippedRows: number; newSkus: number;
    existingSkus: number; totalQty: number; totalCost: number;
  };
}

export const EXCEL_SAFETY_TEXT =
  "Bản xem trước chưa làm thay đổi dữ liệu. Chỉ sau khi bấm Xác nhận nhập kho, số lượng tồn mới được cập nhật. Chức năng này không tạo đơn bán, công nợ, thanh toán, không ghi Sổ quỹ.";

const plainText = (s: string) =>
  String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/\s+/g, " ").trim();

export function parseExcelMoney(value: ExcelCell | undefined): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : null;
  const t = plainText(String(value)).replace(/\s+/g, "").replace(/(vnd|dong)$/, "");
  if (!t) return null;
  const tr = t.match(/^(\d+)[.,]?(\d*)tr$/);
  if (tr) return Math.round(Number(tr[1] + (tr[2] ? "." + tr[2] : "")) * 1000000);
  if (/^\d+[.,]\d+k$/.test(t)) return Math.round(parseFloat(t.replace(",", ".")) * 1000);
  if (/^\d+k$/.test(t)) return Number(t.slice(0, -1)) * 1000;
  const digits = t.replace(/[.,]$/, "").replace(/[.,](?=\d{3}\b)/g, "").replace(/d$/, "");
  if (!/^-?\d+$/.test(digits)) return null;
  return Number(digits);
}

export function parseExcelQty(value: ExcelCell | undefined): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  const t = String(value).trim();
  if (!/^-?\d+$/.test(t)) return null;
  return Number(t);
}

const unreadable = (value: ExcelCell | undefined, parsed: number | null): string | undefined =>
  value != null && String(value).trim() !== "" && parsed == null ? String(value).trim() : undefined;

export function excelGroupToKind(group: string, name: string): ProductKind | null {
  return importKindFromText(group, name);
}

/** Dòng header thật: dòng đầu tiên có ít nhất 2 cột trường chuẩn
 * (gồm Hàng hóa hoặc SKU). Dòng tiêu đề phía trên bị bỏ qua, không
 * bắt anh ánh xạ cột tiêu đề. Không tìm thấy thì dòng 1 là header. */
export function findExcelHeaderRow(clean: ExcelGrid): number {
  for (let i = 0; i < Math.min(clean.length, 15); i++) {
    const fields = clean[i].map((c) => classifyHeader(String(c ?? ""), 0).field).filter(Boolean);
    if (fields.length >= 2 && (fields.includes("name") || fields.includes("sku"))) return i;
  }
  return 0;
}

export function buildExcelPreview(
  grid: ExcelGrid,
  products: readonly Product[],
  manualMapping: Record<number, ManualMappingField> = {},
): ExcelPreview {
  const cleanIdx = grid
    .map((r, i) => (r.some((c) => String(c ?? "").trim() !== "") ? i : -1))
    .filter((i) => i >= 0);
  const clean = cleanIdx.map((i) => grid[i]);
  if (!clean.length) throw new Error("File Excel trống hoặc không đọc được.");
  const headerIdx = findExcelHeaderRow(clean);
  const headerFields = clean[headerIdx].map((c) => classifyHeader(String(c ?? ""), 0).field).filter(Boolean);
  if ((headerFields.length < 2 || (!headerFields.includes("name") && !headerFields.includes("sku"))) && clean.every((r) => r.filter((c) => String(c ?? "").trim()).length <= 1)) {
    throw new Error("Không tìm thấy dòng tiêu đề cột chuẩn (Hàng hóa/IMEI/SKU/SL nhập/Giá gốc) — anh kiểm lại file, chưa nhập gì.");
  }
  const headers = clean[headerIdx].map((c) => String(c ?? "").trim());
  const mappingCore = buildInventoryMapping(headers, manualMapping);
  const columns: Partial<Record<string, number>> = { ...mappingCore.columnOf };
  const cell = (row: ExcelCell[], field: string): ExcelCell => {
    const col = columns[field];
    return col == null ? undefined : row[col];
  };
  const text = (row: ExcelCell[], field: string) => String(cell(row, field) ?? "").trim();

  const rows: ExcelPreviewRow[] = [];
  const seenImei = new Map<string, number>();
  for (let r = headerIdx + 1; r < clean.length; r++) {
    const row = clean[r];
    const line = cleanIdx[r] + 1;
    const name = text(row, "name");
    const skuCell = text(row, "sku");
    if (!name && !skuCell) continue;
    if (/^(tong cong|tong|cong)$/.test(plainText(name)) && !skuCell) continue;
    const group = text(row, "group");
    const imeiCell = text(row, "imei");
    const imei2Cell = text(row, "imei2");
    const skuIsImei = /^\d{15}$/.test(normalizeImportCode(skuCell));
    const imeis = [imeiCell, imei2Cell, skuIsImei ? skuCell : ""]
      .map((x) => x.replace(/\D/g, "")).filter(Boolean);
    const costRaw = cell(row, "cost");
    const priceRaw = cell(row, "price");
    const qtyRaw = cell(row, "qty");
    const cost = parseExcelMoney(costRaw);
    const price = parseExcelMoney(priceRaw);
    const qty = parseExcelQty(qtyRaw);
    const v = validateImportRow({
      name, group,
      kind: excelGroupToKind(group, name),
      sku: skuCell,
      imeis,
      importQty: qty,
      cost, price,
      keepExistingPriceUnlessUpdate: true,
      costUnreadable: unreadable(costRaw, cost),
      priceUnreadable: unreadable(priceRaw, price),
      qtyUnreadable: unreadable(qtyRaw, qty),
    }, products);
    const errors = [...v.errors];
    if (group && !excelGroupToKind(group, name) && !v.existingId) {
      errors.push(`Nhóm “${group}” chưa rõ — anh chọn đúng nhóm hàng hóa, Robot không tự đoán.`);
    }
    if (imeis.length && qty != null && qty > 1) {
      errors.push("Điện thoại theo IMEI mỗi dòng chỉ nhập 1 máy — anh tách từng IMEI một dòng.");
    }
    if (mappingCore.blocking) {
      for (const q of mappingCore.questions) errors.push(q.question);
      for (const f of mappingCore.missingRequired) {
        errors.push(`File thiếu cột ${MAPPING_FIELD_LABELS[f]} — anh bổ sung cột hoặc ánh xạ thủ công.`);
      }
    }
    for (const imei of v.imeis) {
      const first = seenImei.get(imei);
      if (first != null && first !== line) errors.push(`IMEI ${imei} trùng với dòng ${first} trong file — không nhập trùng máy.`);
      else seenImei.set(imei, line);
    }
    const info: string[] = [];
    if (v.existingId && !errors.length) info.push(`SKU đã có trong kho (${v.sku}) — nhập thêm cộng tồn, không tạo SKU trùng.`);
    if (v.costFromExisting) info.push("file thiếu giá gốc — đã lấy giá gốc hiện tại đang lưu.");
    if (v.priceFromExisting) info.push("file thiếu giá khách — đã lấy giá khách hiện tại đang lưu.");
    const checkStatus: ImportCheckStatus = errors.length ? "red" : v.checkStatus;
    rows.push({
      line, name: v.name, group: v.group, sku: v.sku,
      imei: v.imei, imeis: v.imeis, kind: v.kind,
      existingId: v.existingId, isNew: v.isNew,
      currentQty: v.currentQty, importQty: v.importQty, afterQty: v.afterQty,
      cost: v.cost, price: v.price,
      warranty: text(row, "warranty"), location: text(row, "location"), note: text(row, "note"),
      status: checkStatus === "red" ? "error" : "valid",
      checkStatus, errors, info,
      issues: [...errors, ...info],
      warnings: v.warnings,
      mergedFrom: [line],
      priceDiff: v.priceDiff, costDiff: v.costDiff, groupMismatch: v.groupMismatch,
      priceFromExisting: v.priceFromExisting, costFromExisting: v.costFromExisting,
    });
  }
  // Gộp dòng trùng SKU hợp lệ: cộng SL, giữ giá dòng đầu, ghi rõ.
  const merged: ExcelPreviewRow[] = [];
  for (const row of rows) {
    const key = row.status === "valid" && row.sku ? normalizeImportCode(row.sku) : "";
    const ex = key ? merged.find((x) => x.status === "valid" && normalizeImportCode(x.sku) === key) : undefined;
    if (!ex) { merged.push(row); continue; }
    if (ex.cost !== row.cost || ex.price !== row.price) {
      row.status = "error"; row.checkStatus = "red";
      row.errors.push(`Dòng trùng SKU ${row.sku} nhưng giá lệch với dòng ${ex.line} — anh kiểm lại, chưa gộp.`);
      row.issues = [...row.errors, ...row.info];
      merged.push(row); continue;
    }
    ex.importQty += row.importQty;
    ex.afterQty = ex.currentQty + ex.importQty;
    ex.mergedFrom.push(row.line);
    const note = `Đã gộp dòng ${row.line} trùng SKU ${row.sku} vào dòng ${ex.line}.`;
    if (!ex.info.includes(note)) ex.info.push(note);
    ex.issues = [...ex.errors, ...ex.info];
  }
  const valid = merged.filter((r) => r.status === "valid");
  return {
    headerLine: cleanIdx[headerIdx] + 1,
    skippedTitleLines: clean.slice(0, headerIdx)
      .map((r) => r.map((c) => String(c ?? "").trim()).filter(Boolean).join(" · "))
      .filter(Boolean),
    mapping: mappingCore.columns
      .filter((c) => c.state === "recognized" && c.field && c.field !== "ignore")
      .map((c) => ({ field: MAPPING_FIELD_LABELS[c.field as ManualMappingField], header: c.header })),
    mappingCore,
    columns,
    rows: merged,
    summary: {
      totalRows: rows.length,
      validRows: valid.length,
      warningRows: merged.filter((r) => r.checkStatus === "yellow").length,
      errorRows: merged.filter((r) => r.status === "error").length,
      skippedRows: 0,
      newSkus: valid.filter((r) => r.isNew).length,
      existingSkus: valid.filter((r) => !r.isNew).length,
      totalQty: valid.filter((r) => !["cuong_luc", "sim", "dich_vu"].includes(r.kind || "")).reduce((s, r) => s + r.importQty, 0),
      totalCost: valid.reduce((s, r) => s + (r.cost ?? 0) * r.importQty, 0),
    },
  };
}

export interface ExcelImportPlanItem {
  id?: string;
  name: string;
  kind: ProductKind;
  sku: string;
  imei?: string;
  imeis?: string[];
  model?: string;
  type?: string;
  cost: number;
  price: number;
  qty: number;
  note?: string;
}

/** Sửa giá một dòng trong preview: grid mới, header thật giữ nguyên. */
export function editExcelGridCell(
  grid: ExcelGrid,
  preview: ExcelPreview,
  line: number,
  field: "cost" | "price",
  value: string,
): ExcelGrid {
  const cleanIdx = grid
    .map((r, i) => (r.some((c) => String(c ?? "").trim() !== "") ? i : -1))
    .filter((i) => i >= 0);
  const targetRow = grid[line - 1]?.some((c) => String(c ?? "").trim() !== "")
    ? line - 1 : cleanIdx[line - 1];
  if (targetRow == null) return grid;
  const next = grid.map((r) => [...r]);
  let col = preview.columns[field];
  if (col == null) {
    col = Math.max(...next.map((r) => r.length), 0);
    const clean = cleanIdx.map((i) => grid[i]);
    const headerRow = preview.headerLine != null
      && grid[preview.headerLine - 1]?.some((c) => String(c ?? "").trim() !== "")
      ? preview.headerLine - 1
      : cleanIdx[findExcelHeaderRow(clean)] ?? cleanIdx[0];
    next[headerRow][col] = field === "price" ? "Giá khách" : "Giá gốc";
  }
  while (next[targetRow].length <= col) next[targetRow].push("");
  next[targetRow][col] = value;
  return next;
}

/** Kế hoạch ghi kho sau xác nhận: chỉ dòng valid, mapping không
 * còn chặn; SKU cũ cộng tồn, giữ giá đang lưu trừ khi Cập nhật
 * giá / anh sửa giá trong preview. Không quỹ/đơn/nợ/Sổ quỹ. */
export function planExcelImport(
  preview: ExcelPreview,
  products: readonly Product[],
  opts: { updatePrice: boolean; editedLines?: readonly number[] },
): ExcelImportPlanItem[] {
  if (preview.mappingCore?.blocking) return [];
  const edited = new Set(opts.editedLines ?? []);
  const byId = new Map(products.map((p) => [p.id, p]));
  const planImeis = new Set<string>();
  return preview.rows.filter((r) => {
    if (r.status !== "valid" || !r.kind) return false;
    const keys = [...new Set([...(r.imeis ?? []), r.imei || "", r.sku]
      .map((x) => normalizeImportCode(x || "")).filter((x) => /^\d{15}$/.test(x)))];
    if (keys.some((k) => planImeis.has(k))) return false;
    for (const k of keys) planImeis.add(k);
    return true;
  }).map((r) => {
    const existing = r.existingId ? byId.get(r.existingId) : undefined;
    const normalizedSku = normalizeImportCode(r.sku);
    const isImei = /^\d{15}$/.test(normalizedSku);
    const extraImeis = (r.imeis ?? []).filter((x) => x && x !== r.imei);
    const noteParts = [
      extraImeis.length ? `IMEI 2: ${extraImeis.join(", ")}` : "",
      r.location ? `Vị trí: ${r.location}` : "",
      r.warranty ? `Bảo hành: ${r.warranty}` : "",
      r.note,
    ].filter(Boolean);
    const item: ExcelImportPlanItem = {
      ...(existing ? { id: existing.id } : {}),
      name: existing ? existing.name : r.name,
      kind: r.kind as ProductKind,
      sku: isImei ? normalizedSku : r.sku,
      ...(r.imei ? { imei: r.imei } : isImei ? { imei: normalizedSku } : existing?.imei ? { imei: existing.imei } : {}),
      ...((r.imeis?.length ?? 0) > 1 ? { imeis: r.imeis } : {}),
      cost: existing && !opts.updatePrice && !edited.has(r.line) ? existing.cost : (r.cost ?? 0),
      price: existing && !opts.updatePrice && !edited.has(r.line) ? existing.price : (r.price ?? 0),
      qty: r.afterQty,
      ...(noteParts.length ? { note: noteParts.join(" · ") } : existing?.note ? { note: existing.note } : {}),
    };
    if (existing?.model) item.model = existing.model;
    if (existing?.type) item.type = existing.type;
    if (!existing && r.kind === "cuong_luc") {
      item.type = /chong nhin trom/.test(plainText(r.name)) ? "cnt" : "thuong";
      item.model = r.name.replace(/cường lực|cuong luc/i, "").replace(/chống nhìn trộm|chong nhin trom/i, "").trim() || r.name;
    }
    return item;
  });
}

export function parseCsvGrid(text: string): ExcelGrid {
  const src = String(text || "").replace(/^﻿/, "");
  // Dấu ngăn cột chấm trên 10 dòng đầu, không chỉ dòng đầu: file có
  // dòng tiêu đề phía trên header (không chứa dấu ngăn) từng làm
  // chọn sai dấu, header thật dính thành 1 cột lạ.
  const headLines = src.split(/\r?\n/).filter((l) => l.trim() !== "").slice(0, 10);
  const delimScore = (d: string) =>
    headLines.reduce((s, l) => s + Math.max(0, l.split(d).length - 1), 0);
  const delim = [";", "\t", ","].sort((a, b) => delimScore(b) - delimScore(a))[0];
  const rows: ExcelGrid = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  if (!rows.length) throw new Error("File CSV trống hoặc không đọc được.");
  return rows;
}

export const EXCEL_TEMPLATE_HEADERS = ["Hàng hóa", "Nhóm", "IMEI/SKU", "SL nhập", "Giá gốc", "Giá khách", "Bảo hành", "Vị trí", "Ghi chú"];
export const EXCEL_TEMPLATE_ROWS: ExcelCell[][] = [
  EXCEL_TEMPLATE_HEADERS,
  ["Pin iPhone 13 Pro Max", "Pin", "PIN-IP13PM", 2, 325000, 650000, "6 tháng", "Kệ A1", "Ví dụ — xóa dòng mẫu trước khi nhập"],
  ["Dây sạc Type-C", "Phụ kiện", "CAP-TC", 10, 35000, 89000, "", "Kệ B2", ""],
];

export function buildTemplateCsv(): string {
  const esc = (c: ExcelCell) => {
    const s = String(c);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + EXCEL_TEMPLATE_ROWS.map((r) => r.map(esc).join(",")).join("\r\n");
}

// ---------- ZIP (đọc xlsx + ghi file mẫu, không dependency) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as any).DecompressionStream;
  if (!DS) {
    throw new Error("Máy này chưa giải nén được file .xlsx (thiếu DecompressionStream). Anh dùng Windows/web, hoặc lưu file thành .csv rồi chọn lại — kho chưa thay đổi.");
  }
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DS("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("File .xlsx không đúng định dạng zip — anh kiểm tra lại file.");
  const count = view.getUint16(eocd + 10, true);
  let off = view.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(off, true) !== 0x02014b50) break;
    const method = view.getUint16(off + 10, true);
    const compSize = view.getUint32(off + 20, true);
    const nameLen = view.getUint16(off + 28, true);
    const extraLen = view.getUint16(off + 30, true);
    const commentLen = view.getUint16(off + 32, true);
    const localOff = view.getUint32(off + 42, true);
    const name = dec.decode(bytes.slice(off + 46, off + 46 + nameLen));
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = bytes.slice(dataStart, dataStart + compSize);
    out.set(name, method === 0 ? comp : method === 8 ? await inflateRaw(comp) : (() => { throw new Error("File .xlsx dùng cách nén lạ — anh lưu lại file bằng Excel rồi thử lại."); })());
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function zipStored(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, e.data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, e.data.length, true);
    cen.setUint32(24, e.data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + e.data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(eocd.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let pos = 0;
  for (const c of all) { out.set(c, pos); pos += c.length; }
  return out;
}

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xmlUnescape = (s: string) => s
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, "&");

export function buildTemplateXlsx(): Uint8Array {
  const enc = new TextEncoder();
  const colName = (i: number) => String.fromCharCode(65 + i);
  const sheetRows = EXCEL_TEMPLATE_ROWS.map((row, r) =>
    `<row r="${r + 1}">${row.map((c, i) => typeof c === "number"
      ? `<c r="${colName(i)}${r + 1}"><v>${c}</v></c>`
      : `<c r="${colName(i)}${r + 1}" t="inlineStr"><is><t>${xmlEscape(String(c))}</t></is></c>`).join("")}</row>`).join("");
  return zipStored([
    { name: "[Content_Types].xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`) },
    { name: "_rels/.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: "xl/workbook.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Nhap kho" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`) },
    { name: "xl/worksheets/sheet1.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`) },
  ]);
}

export async function parseXlsxGrid(bytes: Uint8Array): Promise<ExcelGrid> {
  const entries = await unzipEntries(bytes);
  const dec = new TextDecoder();
  const shared: string[] = [];
  const ssXml = entries.get("xl/sharedStrings.xml");
  if (ssXml) {
    const xml = dec.decode(ssXml);
    for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      shared.push([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescape(t[1])).join(""));
    }
  }
  const sheetName = [...entries.keys()].find((k) => /^xl\/worksheets\/sheet1\.xml$/.test(k))
    ?? [...entries.keys()].find((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k));
  if (!sheetName) throw new Error("File .xlsx không có sheet dữ liệu.");
  const xml = dec.decode(entries.get(sheetName)!);
  const grid: ExcelGrid = [];
  for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: ExcelCell[] = [];
    for (const c of rowMatch[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)) {
      const attrs = c[1] ?? c[3] ?? "";
      const inner = c[2] ?? "";
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? "";
      let col = 0;
      for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64);
      col = Math.max(0, col - 1);
      const type = /t="([^"]+)"/.exec(attrs)?.[1];
      let value: ExcelCell = "";
      if (type === "inlineStr") {
        value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescape(t[1])).join("");
      } else {
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
        if (type === "s") value = shared[Number(v)] ?? "";
        else if (type === "str" || type === "e") value = xmlUnescape(v);
        else if (v !== "") value = Number(v);
      }
      while (cells.length < col) cells.push("");
      cells[col] = value;
    }
    grid.push(cells);
  }
  if (!grid.length) throw new Error("Sheet đầu tiên trong file .xlsx trống.");
  return grid;
}

// ---------- XLS BIFF8 cơ bản ----------
function cfbWorkbookStream(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorSize = 1 << view.getUint16(30, true);
  const miniSectorSize = 1 << view.getUint16(32, true);
  const numFat = view.getUint32(44, true);
  const firstDir = view.getUint32(48, true);
  const miniCutoff = view.getUint32(56, true);
  const firstMiniFat = view.getUint32(60, true);
  const numMiniFat = view.getUint32(64, true);
  const firstDifat = view.getUint32(68, true);
  const sector = (id: number) => bytes.slice(512 + id * sectorSize, 512 + (id + 1) * sectorSize);
  const difat: number[] = [];
  for (let i = 0; i < 109; i++) {
    const v = view.getUint32(76 + i * 4, true);
    if (v < 0xfffffffa) difat.push(v);
  }
  let nextDifat = firstDifat;
  while (nextDifat < 0xfffffffa && difat.length < numFat + 109) {
    const sec = sector(nextDifat);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    for (let i = 0; i < sectorSize / 4 - 1; i++) {
      const v = sv.getUint32(i * 4, true);
      if (v < 0xfffffffa) difat.push(v);
    }
    nextDifat = sv.getUint32(sectorSize - 4, true);
  }
  const fat: number[] = [];
  for (const id of difat.slice(0, numFat || difat.length)) {
    const sec = sector(id);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    for (let i = 0; i < sectorSize / 4; i++) fat.push(sv.getUint32(i * 4, true));
  }
  const chain = (start: number, table: number[], read: (id: number) => Uint8Array, size?: number) => {
    const parts: Uint8Array[] = [];
    let id = start, guard = 0;
    while (id < 0xfffffffa && guard++ < 100000) { parts.push(read(id)); id = table[id]; }
    const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let pos = 0;
    for (const p of parts) { all.set(p, pos); pos += p.length; }
    return size != null ? all.slice(0, size) : all;
  };
  const dirBytes = chain(firstDir, fat, sector);
  const dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  type Entry = { name: string; type: number; start: number; size: number };
  const entries: Entry[] = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameLen = dirView.getUint16(off + 64, true);
    if (!nameLen) continue;
    const name = new TextDecoder("utf-16le").decode(dirBytes.slice(off, off + nameLen - 2));
    entries.push({
      name, type: dirBytes[off + 66],
      start: dirView.getUint32(off + 116, true),
      size: dirView.getUint32(off + 120, true),
    });
  }
  const root = entries.find((e) => e.type === 5);
  const wb = entries.find((e) => /^(Workbook|Book)$/i.test(e.name));
  if (!wb) throw new Error("File .xls không có luồng Workbook — anh lưu lại bằng Excel (.xlsx) rồi thử lại.");
  if (wb.size >= miniCutoff || !root) return chain(wb.start, fat, sector, wb.size);
  const miniStream = chain(root.start, fat, sector, root.size);
  const miniFat: number[] = [];
  let mf = firstMiniFat, guard = 0;
  while (mf < 0xfffffffa && guard++ < numMiniFat + 1) {
    const sec = sector(mf);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    for (let i = 0; i < sectorSize / 4; i++) miniFat.push(sv.getUint32(i * 4, true));
    mf = fat[mf];
  }
  return chain(wb.start, miniFat, (id) => miniStream.slice(id * miniSectorSize, (id + 1) * miniSectorSize), wb.size);
}

function decodeRk(rk: number): number {
  const mult100 = rk & 1;
  const isInt = rk & 2;
  let value: number;
  if (isInt) value = (rk >> 2);
  else {
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint32(4, rk & 0xfffffffc, true);
    value = dv.getFloat64(0, true);
  }
  return mult100 ? value / 100 : value;
}

export function parseXlsGrid(bytes: Uint8Array): ExcelGrid {
  const stream = cfbWorkbookStream(bytes);
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const records: { id: number; data: Uint8Array }[] = [];
  let off = 0;
  while (off + 4 <= stream.length) {
    const id = view.getUint16(off, true);
    const len = view.getUint16(off + 2, true);
    records.push({ id, data: stream.slice(off + 4, off + 4 + len) });
    off += 4 + len;
  }
  const readSstString = (data: Uint8Array, pos: number): { text: string; next: number } => {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const cch = dv.getUint16(pos, true);
    const flags = data[pos + 2];
    let p = pos + 3;
    let richRuns = 0, extSize = 0;
    if (flags & 0x08) { richRuns = dv.getUint16(p, true); p += 2; }
    if (flags & 0x04) { extSize = dv.getUint32(p, true); p += 4; }
    const is16 = flags & 0x01;
    const byteLen = cch * (is16 ? 2 : 1);
    const raw = data.slice(p, p + byteLen);
    const text = is16 ? new TextDecoder("utf-16le").decode(raw) : new TextDecoder("windows-1258").decode(raw);
    return { text, next: p + byteLen + richRuns * 4 + extSize };
  };
  const sst: string[] = [];
  for (let i = 0; i < records.length; i++) {
    if (records[i].id !== 0x00fc) continue;
    // Ghép CONTINUE đơn giản: nối byte (đủ cho file kho thông thường;
    // chuỗi cắt giữa CONTINUE có cờ mã hóa riêng là ca hiếm).
    let data = records[i].data;
    while (records[i + 1]?.id === 0x003c) {
      const merged = new Uint8Array(data.length + records[i + 1].data.length);
      merged.set(data); merged.set(records[i + 1].data, data.length);
      data = merged; i++;
    }
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const total = dv.getUint32(4, true);
    let pos = 8;
    for (let n = 0; n < total && pos < data.length; n++) {
      try {
        const { text, next } = readSstString(data, pos);
        sst.push(text); pos = next;
      } catch { break; }
    }
    break;
  }
  const grid: ExcelGrid = [];
  let inFirstSheet = false;
  const setCell = (r: number, c: number, v: ExcelCell) => {
    while (grid.length <= r) grid.push([]);
    while (grid[r].length <= c) grid[r].push("");
    grid[r][c] = v;
  };
  for (const rec of records) {
    const dv = new DataView(rec.data.buffer, rec.data.byteOffset, rec.data.byteLength);
    if (rec.id === 0x0809) { // BOF
      const type = rec.data.length >= 4 ? dv.getUint16(2, true) : 0;
      if (type === 0x0010) {
        if (inFirstSheet) break;
        inFirstSheet = true;
      }
      continue;
    }
    if (!inFirstSheet) continue;
    if (rec.id === 0x00fd && rec.data.length >= 10) { // LABELSST
      setCell(dv.getUint16(0, true), dv.getUint16(2, true), sst[dv.getUint32(6, true)] ?? "");
    } else if (rec.id === 0x0203 && rec.data.length >= 14) { // NUMBER
      setCell(dv.getUint16(0, true), dv.getUint16(2, true), dv.getFloat64(6, true));
    } else if (rec.id === 0x027e && rec.data.length >= 10) { // RK
      setCell(dv.getUint16(0, true), dv.getUint16(2, true), decodeRk(dv.getUint32(6, true)));
    } else if (rec.id === 0x00bd && rec.data.length >= 6) { // MULRK
      const r = dv.getUint16(0, true), c0 = dv.getUint16(2, true);
      const c1 = dv.getUint16(rec.data.length - 2, true);
      for (let c = c0; c <= c1; c++) {
        const p = 4 + (c - c0) * 6;
        if (p + 6 <= rec.data.length) setCell(r, c, decodeRk(dv.getUint32(p + 2, true)));
      }
    } else if (rec.id === 0x0204 && rec.data.length >= 8) { // LABEL
      const cch = dv.getUint16(6, true);
      setCell(dv.getUint16(0, true), dv.getUint16(2, true),
        new TextDecoder("windows-1258").decode(rec.data.slice(8, 8 + cch)));
    } else if (rec.id === 0x0006 && rec.data.length >= 14) { // FORMULA numeric
      const v = dv.getFloat64(6, true);
      if (Number.isFinite(v)) setCell(dv.getUint16(0, true), dv.getUint16(2, true), v);
    }
  }
  if (!grid.length) throw new Error("File .xls không đọc được sheet đầu tiên — anh lưu lại thành .xlsx/.csv rồi thử lại. Kho chưa thay đổi.");
  return grid;
}

export async function parseExcelGrid(fileName: string, bytes: Uint8Array): Promise<ExcelGrid> {
  const name = fileName.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    return parseCsvGrid(new TextDecoder("utf-8").decode(bytes));
  }
  if (name.endsWith(".xlsx")) return parseXlsxGrid(bytes);
  if (name.endsWith(".xls")) return parseXlsGrid(bytes);
  // Không đuôi rõ: nhận diện theo magic bytes.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return parseXlsxGrid(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return parseXlsGrid(bytes);
  throw new Error("Chỉ nhận file .xlsx, .xls hoặc .csv — anh chọn lại file Excel.");
}


export function isExcelImportCommand(plainCmd: string): boolean {
  return (/\b(excel|xlsx|xls|csv)\b/.test(plainCmd)
    && /\b(nhap kho|quet|doc file|lap ban nhap|chon file|file nay|kiem tra)\b/.test(plainCmd))
    || /\bdoc file nay\b/.test(plainCmd);
}
