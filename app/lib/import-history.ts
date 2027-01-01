// Lịch sử nhập kho: chỉ ghi SAU khi anh bấm "Xác nhận nhập kho"
// (câu lệnh Robot qua form Kho, file Excel, form Kho trực tiếp dùng
// chung). Hủy/không xác nhận không ghi gì. Không tạo giao dịch thu/
// chi, đơn bán, công nợ, thanh toán hay sổ quỹ từ nhập kho.
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface ImportHistoryEntry {
  at: number;
  source: "command" | "excel" | "form";
  sku: string;
  name: string;
  qty: number;
  cost: number | null;
  price: number | null;
}

const KEY = "tiemmay-import-history-v1";
const MAX_ENTRIES = 500;

export function appendImportHistoryEntry(
  list: readonly ImportHistoryEntry[],
  entry: ImportHistoryEntry,
): ImportHistoryEntry[] {
  return [entry, ...list].slice(0, MAX_ENTRIES);
}

export async function recordImportHistory(entry: ImportHistoryEntry): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as ImportHistoryEntry[]) : [];
    await AsyncStorage.setItem(KEY, JSON.stringify(appendImportHistoryEntry(list, entry)));
  } catch { /* lịch sử lỗi không chặn nhập kho đã xác nhận */ }
}

export async function readImportHistory(): Promise<ImportHistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ImportHistoryEntry[]) : [];
  } catch { return []; }
}
