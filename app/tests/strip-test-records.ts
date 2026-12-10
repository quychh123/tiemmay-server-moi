import { eq } from "drizzle-orm";
import { getDb } from "../server/db";
import { tmStoreState } from "../drizzle/schema";
import { loadStoreState } from "../server/tiemmay-store";
import type { StoreDataset } from "../shared/money-engine";

/**
 * Gỡ trực tiếp bản ghi test khỏi store — CHỈ DÙNG ĐỂ DỌN DẸP TEST (10/12,
 * kiem-truoc-dang-vc31-1012, điểm 3).
 *
 * Từ luật mới, app KHÔNG cho xóa hẳn đơn/phiếu đã phát sinh giao dịch tiền
 * (deleteOrder/deleteRepairTicket chặn 409 để giữ audit) nên test không thể
 * dọn fixture đã thu tiền bằng đường app nữa. Helper này gỡ đúng id test
 * truyền vào (đơn/phiếu/sản phẩm/dòng tiền gắn chúng) khỏi state, không đụng
 * dữ liệu khác, không hoàn kho, không tạo tomb — chỉ là dọn rác test.
 * Ở chế độ bộ nhớ (không DATABASE_URL) thì sửa trực tiếp object memoryState;
 * có DB thì ghi lại payloadJson (mẫu phieu-chi-pin-linhkien-0812).
 * Trả về state sau khi dọn (đọc lại) để test assert tiếp được.
 */
export async function stripTestRecords(ids: {
  ticketIds?: string[];
  orderIds?: string[];
  productIds?: string[];
  cashIds?: string[];
}): Promise<StoreDataset> {
  const ticketIds = new Set(ids.ticketIds ?? []);
  const orderIds = new Set(ids.orderIds ?? []);
  const productIds = new Set(ids.productIds ?? []);
  const cashIds = new Set(ids.cashIds ?? []);
  const state = await loadStoreState();
  state.tickets = state.tickets.filter((t) => !ticketIds.has(t.id));
  state.orders = state.orders.filter((o) => !orderIds.has(o.id));
  state.products = state.products.filter((p) => !productIds.has(p.id));
  state.cash = state.cash.filter(
    (c) =>
      !cashIds.has(c.id) &&
      !(c.ticketId !== null && c.ticketId !== undefined && ticketIds.has(c.ticketId)) &&
      !(c.orderId !== null && c.orderId !== undefined && orderIds.has(c.orderId)),
  );
  const db = await getDb();
  if (db) {
    await db
      .update(tmStoreState)
      .set({ payloadJson: JSON.stringify(state) })
      .where(eq(tmStoreState.storeKey, "tiemmay_default"));
  }
  return loadStoreState();
}
