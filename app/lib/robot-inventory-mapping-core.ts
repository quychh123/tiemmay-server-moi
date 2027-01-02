// Ánh xạ cột nhập kho — thay thế toàn bộ theo HTML ROOTFIX-OUTSIDE
// (panel tm-rootfix: recognized / ambiguous / unknown, cột lạ hỏi
// ánh xạ thủ công, không đoán đồng nghĩa, không đảo Giá gốc/Giá
// khách). Bảng whitelist tích lũy vòng 1–59 đã XÓA: chỉ tên trường
// chuẩn của mẫu Tiệm Máy mới tự nhận diện, còn lại hỏi anh chọn.
// Không ghi kho/tiền; xác nhận chỉ tạo Bản nháp kho ở Kho tổng.

export const MAPPING_FIELD_KEYS = [
  "name", "group", "sku", "imei", "imei2", "qty", "qtyAlt", "stock",
  "cost", "price", "warranty", "location", "note",
  "supplier", "source", "importDate",
] as const;
export type MappingField = (typeof MAPPING_FIELD_KEYS)[number];
export type ManualMappingField = MappingField | "ignore";
export type MappingState = "recognized" | "ambiguous" | "unknown";

export const MAPPING_FIELD_LABELS: Record<ManualMappingField, string> = {
  name: "Hàng hóa", group: "Nhóm", sku: "IMEI/SKU", imei: "IMEI",
  imei2: "IMEI 2", qty: "SL nhập", stock: "Tồn hiện tại (đối chiếu)",
  qtyAlt: "SL đối chiếu (không dùng)",
  cost: "Giá gốc", price: "Giá khách", warranty: "Bảo hành",
  location: "Vị trí", note: "Ghi chú",
  supplier: "Nhà cung cấp (đối chiếu, chưa lưu)", source: "Nguồn (đối chiếu)",
  importDate: "Ngày nhập (đối chiếu)",
  ignore: "Bỏ qua cột này (đối chiếu, không dùng)",
};

/** Tên trường chuẩn duy nhất tự nhận diện (mẫu file Tiệm Máy).
 * "Đầu vào"/"Bán ra"/tên chủ thể… KHÔNG có ở đây: unknown, hỏi
 * ánh xạ thủ công đúng panel ROOTFIX trong HTML. */
const CANONICAL: Record<string, MappingField> = {
  "hang hoa": "name", "ten hang hoa": "name", "ten san pham": "name",
  "san pham": "name", "mat hang": "name",
  "nhom": "group", "nhom hang": "group", "loai": "group",
  "sku": "sku", "ma sku": "sku", "ma kho": "sku", "imei sku": "sku",
  "imei": "imei", "imei 1": "imei", "imei 2": "imei2",
  "sl nhap": "qty", "so luong nhap": "qty", "so luong": "qty", "sl": "qty", "ton": "qty",
  "ton hien tai": "stock", "ton kho": "stock", "so luong ton": "stock",
  "gia goc": "cost", "gia von": "cost", "von": "cost", "gia nhap": "cost", "don gia nhap": "cost",
  "gia khach": "price", "gia ban": "price", "gia ban le": "price", "gia ban le vnd": "price", "gia khach hang": "price", "don gia ban": "price",
  "bao hanh": "warranty", "vi tri": "location", "ghi chu": "note",
  "nha cung cap": "supplier", "ncc": "supplier",
  "nguon": "source", "ngay nhap": "importDate",
};
/** Tên trần khớp nhiều trường: ambiguous, hỏi chọn. */
const AMBIGUOUS: Record<string, MappingField[]> = {
  "gia": ["cost", "price"],
  "don gia": ["cost", "price"],
  "ten": ["name", "supplier"],
  "ma": ["sku", "imei"],
};

export const normalizeMappingText = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();

export interface HeaderClassification {
  state: MappingState;
  header: string;
  index: number;
  field?: ManualMappingField;
  candidates?: MappingField[];
  via?: "canonical" | "manual";
  qtyKind?: "actual" | "received" | "delivered" | "document" | "planned" | "generic";
  question?: string;
  reason?: string;
}

export interface MappingQuestion {
  index: number;
  header: string;
  state: "ambiguous" | "unknown";
  candidates?: MappingField[];
  question: string;
}

export interface InventoryMapping {
  state: MappingState;
  columns: HeaderClassification[];
  questions: MappingQuestion[];
  missingRequired: MappingField[];
  blocking: boolean;
  canCreateDraft: boolean;
  columnOf: Partial<Record<MappingField, number>>;
}

export function classifyHeader(
  header: string,
  index = 0,
  manual?: ManualMappingField,
): HeaderClassification {
  const h = String(header ?? "").trim();
  if (manual) return { state: "recognized", header: h, index, field: manual, via: "manual" };
  const key = normalizeMappingText(h);
  if (!key) {
    return {
      state: "unknown", header: h, index,
      question: `Cột ${index + 1} không có tiêu đề — anh chọn ánh xạ thủ công hoặc bỏ qua cột này.`,
      reason: "Cột không tiêu đề chưa có ánh xạ chắc chắn.",
    };
  }
  const amb = AMBIGUOUS[key];
  if (amb) {
    return {
      state: "ambiguous", header: h, index, candidates: amb,
      question: `Cột “${h}” có thể là ${amb.map((f) => MAPPING_FIELD_LABELS[f]).join(" hoặc ")} — anh chọn đúng trường, Robot không tự đoán.`,
      reason: "Tên cột khớp nhiều trường.",
    };
  }
  const field = CANONICAL[key];
  if (field) return { state: "recognized", header: h, index, field, via: "canonical" };
  return {
    state: "unknown", header: h, index,
    question: `Cột “${h}” chưa có ánh xạ chắc chắn — anh chọn ánh xạ thủ công trường nào đúng (vd Giá gốc/Giá khách/Nhà cung cấp) hoặc bỏ qua. Robot chưa tạo nháp và chưa ghi kho/tiền.`,
    reason: "Cột lạ chưa có ánh xạ chuẩn.",
  };
}

const REQUIRED: MappingField[] = ["name", "sku", "qty"];

export function buildInventoryMapping(
  headers: readonly string[],
  manualMapping: Record<number, ManualMappingField> = {},
): InventoryMapping {
  const columns = headers.map((h, i) => classifyHeader(h, i, manualMapping[i]));
  // Nhiều cột cùng một trường (trừ ignore/qtyAlt đối chiếu):
  // ambiguous, hỏi chọn cột đúng, không tự lấy cột đầu.
  const byField = new Map<string, HeaderClassification[]>();
  for (const c of columns) {
    if (c.state !== "recognized" || !c.field || c.field === "ignore" || c.field === "qtyAlt") continue;
    const list = byField.get(c.field) || [];
    list.push(c);
    byField.set(c.field, list);
  }
  for (const [field, list] of byField) {
    if (list.length < 2) continue;
    for (const c of list) {
      if (c.via === "manual") continue;
      c.state = "ambiguous";
      c.candidates = [field as MappingField];
      c.question = `Có ${list.length} cột cùng là ${MAPPING_FIELD_LABELS[field as MappingField]} (“${list.map((x) => x.header).join("”, “")}”) — anh ánh xạ thủ công cột đúng, cột còn lại chọn Bỏ qua/đối chiếu.`;
      c.reason = "Trùng trường giữa nhiều cột.";
      delete c.field;
    }
  }
  const columnOf: Partial<Record<MappingField, number>> = {};
  for (const c of columns) {
    if (c.state === "recognized" && c.field && c.field !== "ignore") {
      columnOf[c.field as MappingField] = c.index;
    }
  }
  const questions: MappingQuestion[] = columns
    .filter((c) => c.state !== "recognized")
    .map((c) => ({
      index: c.index, header: c.header,
      state: c.state as "ambiguous" | "unknown",
      candidates: c.candidates,
      question: c.question || `Cột “${c.header}” cần anh chọn ánh xạ thủ công.`,
    }));
  const missingRequired = REQUIRED.filter((f) => columnOf[f] === undefined);
  const blocking = questions.length > 0 || missingRequired.length > 0;
  const state: MappingState = questions.some((q) => q.state === "unknown")
    ? "unknown"
    : questions.length ? "ambiguous" : "recognized";
  return { state, columns, questions, missingRequired, blocking, canCreateDraft: !blocking, columnOf };
}

/** Cụm chủ thể trong câu lệnh (HTML ROOTFIX: “chợ ven rạch Tuấn
 * Anh”): không tự đoán là nhà cung cấp/ghi chú — unknown, hỏi
 * ánh xạ thủ công. Chỉ cụm ghi rõ “nhà cung cấp …” mới recognized. */
export function classifySubjectPhrase(phrase: string): {
  state: MappingState;
  question?: string;
} {
  const p = normalizeMappingText(phrase);
  if (!p) return { state: "recognized" };
  if (/^(nha cung cap|ncc)\b/.test(p)) return { state: "recognized" };
  return {
    state: "unknown",
    question: `Cụm “${String(phrase).trim()}” chưa rõ là Nhà cung cấp/chủ thể hay ghi chú — anh ghi rõ “nhà cung cấp <tên>” hoặc bỏ cụm này rồi gửi lại. Robot chưa tạo nháp, chưa ghi kho/tiền.`,
  };
}

export function confirmInventoryImport(
  parsed: { blocking?: boolean; canWrite?: boolean } | null | undefined,
  confirmation: boolean,
): { ok: boolean; reason?: string; operation?: string; writes?: string[]; forbiddenWrites?: string[] } {
  if (!parsed || parsed.blocking || parsed.canWrite === false) {
    return { ok: false, reason: "Chưa xác nhận được dữ liệu hợp lệ; không ghi kho/tiền." };
  }
  if (confirmation !== true) {
    return { ok: false, reason: "Chưa xác nhận thủ công; không ghi kho/tiền." };
  }
  return {
    ok: true, operation: "INVENTORY_DRAFT", writes: ["Kho tổng bản nháp"],
    forbiddenWrites: ["Giỏ thanh toán", "Đơn bán", "Thu/chi", "Công nợ", "Sổ quỹ"],
  };
}
