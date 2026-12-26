import type { Product } from "@/shared/money-engine";

/** Bot nội bộ Android (26/12): local rules, không AI online/API/phí.
 * Bot chỉ gửi command; app chính kiểm SKU/giá/tồn và chốt tiền/lưu. */
export type BotCommand =
  | { type: "ADD_TO_CART"; productId: string; sku: string; quantity: number; idempotencyKey: string }
  | { type: "SHOW_PRODUCT"; productId: string; sku: string }
  | { type: "DRAFT_REPAIR_TICKET"; templateId: string; discount: number }
  | { type: "ASK_CLARIFICATION"; message: string };

export interface BotRepairTemplate {
  id: string;
  title: string;
  model: string;
  intake: string;
  note: string;
  laborFee: number;
  warrantyMonths: number;
  warrantyTest7: boolean;
  /** Linh kiện trong kho lấy từ dataset thật (pin), giá khách từ kho. */
  warehouseProduct: Product | null;
  externalPart: { name: string; cost: number; sale: number } | null;
}

export const BOT_LABEL = "Bot nội bộ · Sẵn sàng";
export const BOT_SUBLABEL = "Bot nội bộ · không AI online — chạy bằng dữ liệu và luật trong app";
export const BOT_SKU_NOT_FOUND = "Không tìm thấy SKU trong danh mục app chính. Bot không tự đoán sản phẩm.";
