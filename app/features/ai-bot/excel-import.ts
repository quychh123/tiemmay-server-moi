// Nhập kho bằng Excel cho Robot AI (prompt 30/12 bổ sung).
// Module riêng, thuần JS/TS: không native module mới (APK VC19 qua
// OTA vẫn chạy), không gọi money-engine, không ghi quỹ/đơn/nợ.
// Robot chỉ đọc file + lập bản xem trước; app chính (upsertProduct
// qua store-provider, ADMIN) là nơi duy nhất ghi kho sau xác nhận.
//
// Hỗ trợ: .csv (dấu , ; tab), .xlsx (zip + XML, inflate bằng
// DecompressionStream có guard — web/Windows/Android WebView mới;
// thiếu thì báo rõ và gợi dán CSV), .xls BIFF8 cơ bản (CFB + SST).
import type { Product, ProductKind } from "@/shared/money-engine";

export type ExcelCell = string | number;
export type ExcelGrid = ExcelCell[][];

export interface ExcelPreviewRow {
  line: number;
  name: string;
  group: string;
  sku: string;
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
  issues: string[];
  mergedFrom: number[];
  priceDiff: boolean;
  /** Giá lấy từ kho hiện tại vì file thiếu/trống (không đỏ oan). */
  priceFromExisting?: boolean;
  costFromExisting?: boolean;
}

export interface ExcelPreview {
  mapping: { field: string; header: string }[];
  /** Chỉ số cột theo trường (cost/price có thể thiếu nếu file không
   * có cột giá — sửa preview sẽ tự thêm cột). */
  columns: Partial<Record<string, number>>;
  rows: ExcelPreviewRow[];
  summary: {
    totalRows: number;
    validRows: number;
    errorRows: number;
    skippedRows: number;
    newSkus: number;
    existingSkus: number;
    totalQty: number;
    totalCost: number;
  };
}

export const EXCEL_SAFETY_TEXT =
  "Bản xem trước chưa làm thay đổi dữ liệu. Chỉ sau khi bấm Xác nhận nhập kho, số lượng tồn mới được cập nhật. Chức năng này không tạo đơn bán, không ghi Sổ quỹ, không tạo công nợ và không tự thanh toán.";

const plainText = (s: string) =>
  String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const HEADER_FIELDS: { field: string; label: string; synonyms: string[] }[] = [
  { field: "name", label: "Hàng hóa", synonyms: ["hang hoa", "ten hang hoa", "ten hang", "ten san pham", "san pham", "ten", "mat hang", "ten mat hang", "product", "item"] },
  { field: "group", label: "Nhóm", synonyms: ["nhom", "nhom hang", "nhom hang hoa", "loai", "loai hang", "danh muc", "phan loai", "category"] },
  { field: "sku", label: "IMEI/SKU", synonyms: ["imei sku", "sku", "imei", "ma hang", "ma hang hoa", "ma san pham", "ma sku", "ma", "barcode", "ma vach", "code"] },
  { field: "qty", label: "Tồn/Số lượng nhập", synonyms: ["ton", "so luong nhap", "so luong nhap kho", "sl nhap", "so luong", "sl", "ton kho", "sl ton", "nhap kho", "nhap", "qty", "quantity"] },
  { field: "cost", label: "Giá gốc", synonyms: ["gia goc", "gia von", "von", "gia nhap", "gia nhap kho", "gia mua", "gia mua vao", "don gia nhap", "don gia mua", "gia thanh", "gia si", "gia von nhap"] },
  { field: "price", label: "Giá khách", synonyms: ["gia khach", "gia khach hang", "gia ban", "gia ban le", "gia ban ra", "don gia ban", "don gia", "gia niem yet", "gia le", "gia"] },
  { field: "warranty", label: "Bảo hành", synonyms: ["bao hanh", "bh", "warranty"] },
  { field: "location", label: "Vị trí", synonyms: ["vi tri", "ke", "noi de", "location"] },
  { field: "note", label: "Ghi chú", synonyms: ["ghi chu", "note", "mo ta"] },
];

export function parseExcelMoney(value: ExcelCell | undefined): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : null;
  let s = String(value).trim().toLowerCase().replace(/đ|vnd|vnđ/g, "").trim();
  if (!s) return null;
  let mult = 1;
  if (/tr(ieu|iệu)?$/.test(s)) { mult = 1_000_000; s = s.replace(/tr(ieu|iệu)?$/, ""); }
  else if (/k$/.test(s)) { mult = 1_000; s = s.replace(/k$/, ""); }
  s = s.replace(/\s/g, "");
  // 325.000 / 325,000 = nghìn; 16,5 (kèm tr/k) = thập phân.
  if (mult > 1 && /^\d+[.,]\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * mult) : null;
}

export function parseExcelQty(value: ExcelCell | undefined): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const GROUP_KIND: Record<string, ProductKind> = {
  "dien thoai": "may_iphone", "may iphone": "may_iphone", "iphone": "may_iphone",
  "may android": "may_android", "android": "may_android", "samsung": "may_android",
  "phu kien": "phu_kien", "cuong luc": "cuong_luc", "sim": "sim",
  "dich vu": "dich_vu", "pin": "pin", "linh kien": "linh_kien",
};

export function excelGroupToKind(group: string, name: string): ProductKind | null {
  const g = plainText(group);
  if (GROUP_KIND[g]) {
    if (GROUP_KIND[g] === "may_iphone" && /samsung|android|oppo|xiaomi|vivo|realme/.test(plainText(name))) return "may_android";
    return GROUP_KIND[g];
  }
  return null;
}

export function buildExcelPreview(grid: ExcelGrid, products: readonly Product[]): ExcelPreview {
  const clean = grid.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
  if (!clean.length) throw new Error("File trống — không có dòng dữ liệu nào.");
  const header = clean[0].map((c) => String(c ?? "").trim());
  const colOf = new Map<string, number>();
  const mapping: { field: string; header: string }[] = [];
  header.forEach((h, i) => {
    const p = plainText(h).replace(/\b(vnd|vn|dong|d)\b/g, " ").replace(/\s+/g, " ").trim();
    let best: { field: string; label: string; score: number } | null = null;
    for (const f of HEADER_FIELDS) {
      if (colOf.has(f.field)) continue;
      for (const syn of f.synonyms) {
        const score = p === syn ? 1000 + syn.length
          : p.startsWith(`${syn} `) || p.endsWith(` ${syn}`) || p.includes(` ${syn} `)
            ? syn.length : 0;
        if (score && (!best || score > best.score)) best = { field: f.field, label: f.label, score };
      }
    }
    if (best) { colOf.set(best.field, i); mapping.push({ field: best.label, header: h }); }
  });
  for (const req of ["name", "sku", "qty"]) {
    if (!colOf.has(req)) {
      const label = HEADER_FIELDS.find((f) => f.field === req)?.label;
      throw new Error(`File thiếu cột "${label}" — anh kiểm tra hàng tiêu đề rồi quét lại. Chưa nhập gì vào kho.`);
    }
  }
  const get = (row: ExcelCell[], field: string): ExcelCell | undefined => {
    const i = colOf.get(field);
    return i == null ? undefined : row[i];
  };
  const bySku = new Map<string, Product>();
  for (const p of products) {
    if (p.sku?.trim()) bySku.set(p.sku.trim().toUpperCase(), p);
    if (p.imei?.trim()) bySku.set(p.imei.trim().toUpperCase(), p);
  }

  const rawRows: ExcelPreviewRow[] = [];
  for (let r = 1; r < clean.length; r++) {
    const row = clean[r];
    const line = r + 1;
    const name = String(get(row, "name") ?? "").trim();
    const group = String(get(row, "group") ?? "").trim();
    const sku = String(get(row, "sku") ?? "").trim();
    const qtyRaw = parseExcelQty(get(row, "qty"));
    const existing = sku ? bySku.get(sku.toUpperCase()) ?? null : null;
    // 30/12 anh báo 10 dòng pin đỏ giá khách: SKU đã có trong kho mà
    // file thiếu/trống/0 giá khách (hoặc giá gốc) thì lấy giá hiện
    // tại điền preview, không đỏ oan, không đổi giá đang bán. Mã
    // mới thiếu thật mới lỗi và sửa ngay trong preview từng dòng.
    let cost = parseExcelMoney(get(row, "cost"));
    let price = parseExcelMoney(get(row, "price"));
    const costFromExisting = Boolean(existing && (cost == null || cost === 0) && existing.cost > 0);
    const priceFromExisting = Boolean(existing && (price == null || price === 0) && existing.price > 0);
    if (costFromExisting) cost = existing!.cost;
    if (priceFromExisting) price = existing!.price;
    const issues: string[] = [];
    let status: ExcelPreviewRow["status"] = "valid";
    const fail = (msg: string) => { issues.push(msg); status = "error"; };

    if (!name) fail(`Dòng ${line}: thiếu Hàng hóa.`);
    if (!sku) fail(`Dòng ${line}: thiếu IMEI/SKU.`);
    if (qtyRaw == null) fail(`Dòng ${line}: thiếu Tồn/Số lượng nhập.`);
    else if (qtyRaw < 0) fail(`Dòng ${line}: số lượng âm (${qtyRaw}) — chặn nhập.`);
    else if (qtyRaw === 0) { status = "skipped"; issues.push(`Dòng ${line}: tồn bằng 0 — loại khỏi danh sách nhập.`); }
    else if (!Number.isInteger(qtyRaw)) fail(`Dòng ${line}: số lượng phải là số nguyên lớn hơn 0.`);
    if (status !== "skipped") {
      if (cost == null || cost === 0) fail(`Dòng ${line}: giá gốc thiếu/bằng 0 — anh sửa giá gốc ngay trong preview dòng này, không cần sửa file quét lại.`);
      else if (cost < 0) fail(`Dòng ${line}: giá gốc âm — sửa ngay trong preview dòng này.`);
      if (price == null || price === 0) fail(`Dòng ${line}: giá khách thiếu/bằng 0 — anh sửa giá khách ngay trong preview dòng này, không cần sửa file quét lại.`);
      else if (price < 0) fail(`Dòng ${line}: giá khách âm — sửa ngay trong preview dòng này.`);
      if (costFromExisting) issues.push(`Dòng ${line}: file thiếu giá gốc — đã lấy giá gốc hiện tại trong kho.`);
      if (priceFromExisting) issues.push(`Dòng ${line}: file thiếu giá khách — đã lấy giá khách hiện tại trong kho.`);
      if (cost != null && price != null && cost > 0 && price > 0 && price < cost) {
        issues.push(`Dòng ${line}: giá khách thấp hơn giá gốc — anh kiểm tra lại.`);
      }
    }
    const kind = existing ? existing.kind : excelGroupToKind(group, name);
    if (!existing && status === "valid" && !kind) {
      fail(`Dòng ${line}: nhóm "${group || "(trống)"}" chưa rõ — ghi đúng nhóm (Điện thoại/Phụ kiện/Cường lực/SIM/Dịch vụ/Pin/Linh kiện), Robot không tự đoán.`);
    }
    const isPhone = kind === "may_iphone" || kind === "may_android";
    if (isPhone && qtyRaw != null && qtyRaw > 1) fail(`Dòng ${line}: điện thoại mỗi IMEI là 1 máy — tách mỗi máy một dòng IMEI riêng.`);
    if (existing && existing.status === "da_ban") fail(`Dòng ${line}: SKU ${sku} là máy đã bán — không cộng tồn, kiểm tra lại IMEI/SKU.`);
    if (existing && isPhone && existing.qty > 0) fail(`Dòng ${line}: máy ${sku} đã có trong kho — không nhập trùng IMEI.`);
    if (existing && status === "valid") issues.push(`SKU đã có trong kho — cộng tồn vào mã hiện tại, không tạo SKU mới.`);
    const isTempKind = kind === "cuong_luc" || kind === "sim" || kind === "dich_vu";
    if (isTempKind && status === "valid") {
      issues.push("Nhóm không quản tồn theo luật Tiệm Máy — nhập chỉ cập nhật danh mục/giá, tồn không cộng.");
    }
    const priceDiff = Boolean(existing && !priceFromExisting && price != null && price > 0 && price !== existing.price);
    if (priceDiff) issues.push("Giá khách trong file khác giá đang bán — giữ giá hiện tại, chỉ đổi khi anh chọn Cập nhật giá.");

    rawRows.push({
      line, name, group, sku, kind,
      existingId: existing?.id ?? null,
      isNew: !existing,
      currentQty: existing ? existing.qty : 0,
      importQty: qtyRaw != null && qtyRaw > 0 ? qtyRaw : 0,
      afterQty: (kind === "cuong_luc" || kind === "sim" || kind === "dich_vu")
        ? (existing ? existing.qty : 1)
        : (existing ? existing.qty : 0) + (qtyRaw != null && qtyRaw > 0 ? qtyRaw : 0),
      cost, price,
      warranty: String(get(row, "warranty") ?? "").trim(),
      location: String(get(row, "location") ?? "").trim(),
      note: String(get(row, "note") ?? "").trim(),
      status, issues, mergedFrom: [line], priceDiff, priceFromExisting, costFromExisting,
    });
  }

  // Gộp SKU trùng trong cùng file (chỉ dòng hợp lệ): cộng số lượng,
  // hiện rõ các dòng đã gộp; giá/tên lệch nhau thì chặn, không đoán.
  const merged: ExcelPreviewRow[] = [];
  const validBySku = new Map<string, ExcelPreviewRow>();
  for (const row of rawRows) {
    if (row.status !== "valid") { merged.push(row); continue; }
    const key = row.sku.toUpperCase();
    const prev = validBySku.get(key);
    if (!prev) { validBySku.set(key, row); merged.push(row); continue; }
    if (prev.cost !== row.cost || prev.price !== row.price || plainText(prev.name) !== plainText(row.name)) {
      row.status = "error";
      row.issues.push(`Dòng ${row.line}: SKU ${row.sku} trùng dòng ${prev.line} nhưng tên/giá lệch nhau — anh sửa giá ngay trong preview cho thống nhất, không cần sửa file quét lại.`);
      merged.push(row);
      continue;
    }
    prev.importQty += row.importQty;
    prev.afterQty = (prev.kind === "cuong_luc" || prev.kind === "sim" || prev.kind === "dich_vu")
      ? prev.afterQty : prev.currentQty + prev.importQty;
    prev.mergedFrom.push(row.line);
    prev.issues.push(`SKU trùng trong file: đã gộp dòng ${prev.mergedFrom.join(" + ")}, cộng số lượng thành ${prev.importQty}.`);
  }

  const valid = merged.filter((r) => r.status === "valid");
  return {
    mapping,
    columns: Object.fromEntries(colOf),
    rows: merged,
    summary: {
      totalRows: rawRows.length,
      validRows: valid.length,
      errorRows: merged.filter((r) => r.status === "error").length,
      skippedRows: merged.filter((r) => r.status === "skipped").length,
      newSkus: valid.filter((r) => r.isNew).length,
      existingSkus: valid.filter((r) => !r.isNew).length,
      // Chỉ đếm sản phẩm quản tồn; cường lực/SIM/dịch vụ không cộng tồn.
      totalQty: valid.filter((r) => r.kind !== "cuong_luc" && r.kind !== "sim" && r.kind !== "dich_vu")
        .reduce((s, r) => s + r.importQty, 0),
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
  model?: string;
  type?: string;
  cost: number;
  price: number;
  qty: number;
  note?: string;
}

/** Sửa giá gốc/giá khách một dòng ngay trong preview: trả grid MỚI
 * (grid gốc nguyên vẹn, hủy preview không đổi gì), caller dựng lại
 * preview từ grid mới — summary/gộp trùng/hợp lệ tự tính lại, không
 * bắt sửa file quét lại. File thiếu cột giá thì tự thêm cột tiêu đề. */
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
  const targetRow = cleanIdx[line - 1];
  if (targetRow == null) return grid;
  const next = grid.map((r) => [...r]);
  let col = preview.columns[field];
  if (col == null) {
    col = Math.max(...next.map((r) => r.length), 0);
    next[cleanIdx[0]][col] = field === "price" ? "Giá khách" : "Giá gốc";
  }
  while (next[targetRow].length <= col) next[targetRow].push("");
  next[targetRow][col] = value;
  return next;
}

/** Kế hoạch ghi kho sau xác nhận: chỉ dòng valid; SKU cũ cộng tồn,
 * giữ giá hiện tại trừ khi updatePrice; không quỹ/đơn/nợ. */
export function planExcelImport(
  preview: ExcelPreview,
  products: readonly Product[],
  opts: { updatePrice: boolean; editedLines?: readonly number[] },
): ExcelImportPlanItem[] {
  const edited = new Set(opts.editedLines ?? []);
  const byId = new Map(products.map((p) => [p.id, p]));
  return preview.rows.filter((r) => r.status === "valid" && r.kind).map((r) => {
    const existing = r.existingId ? byId.get(r.existingId) : undefined;
    const isImei = /^\d{15}$/.test(r.sku);
    const noteParts = [
      r.location ? `Vị trí: ${r.location}` : "",
      r.warranty ? `Bảo hành: ${r.warranty}` : "",
      r.note,
    ].filter(Boolean);
    const item: ExcelImportPlanItem = {
      ...(existing ? { id: existing.id } : {}),
      name: existing ? existing.name : r.name,
      kind: r.kind as ProductKind,
      sku: r.sku,
      ...(isImei ? { imei: r.sku } : existing?.imei ? { imei: existing.imei } : {}),
      // Giá anh sửa tay trong preview là ý rõ ràng: dùng giá đã sửa
      // cho đúng dòng đó kể cả khi không bật Cập nhật giá toàn file.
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

// ---------- CSV ----------
export function parseCsvGrid(text: string): ExcelGrid {
  const src = String(text || "").replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/)[0] || "";
  const delim = [";", "\t", ","].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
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

export const EXCEL_TEMPLATE_HEADERS = ["Hàng hóa", "Nhóm", "IMEI/SKU", "Tồn", "Giá gốc", "Giá khách", "Bảo hành", "Vị trí", "Ghi chú"];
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
  if (/\b(excel|xlsx|xls|csv)\b/.test(plainCmd)
    && /\b(nhap kho|quet|doc file|lap ban nhap|chon file|file nay)\b/.test(plainCmd)) return true;
  // "Đọc file này, kiểm tra rồi lập bản nháp nhập kho" — không chữ Excel.
  return /\b(doc|quet) file nay\b/.test(plainCmd)
    && /\b(nhap kho|ban nhap|kiem tra)\b/.test(plainCmd);
}
