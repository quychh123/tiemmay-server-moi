import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { isIP } from "node:net";
import {
  botCatalogFromState,
  botPhoneError,
  botRepairTemplatesFromState,
  cleanBotText,
  createBotTicketDraft,
  loadStoreState,
  saveBotCartDraft,
} from "./tiemmay-store";

/**
 * Endpoint KHÁCH riêng cho app Chat Bot AI riêng (26/12). Không dùng token
 * nhân viên, không trả vốn/lời, không đọc đơn/phiếu/khách khác. Khách chỉ:
 * xem catalog giá khách + ảnh, xem hạng mục sửa/giá dự kiến, gửi nháp mua,
 * gửi phiếu nháp. App chính xác nhận mới checkout/lưu phiếu/trừ kho/ghi quỹ.
 * Rate-limit theo IP + chống spam nháp; server kiểm lại SKU/giá/tồn/nhóm.
 *
 * Chống spam (checker NO-GO 26/12, N1) — ngưỡng ghi rõ, rộng hơn nhu cầu
 * tiệm thật để khách dùng chung mạng tiệm không bị chặn oan:
 * - IP khách lấy từ hop tin cậy phía PHẢI của x-forwarded-for (proxy
 *   Render append IP thật vào cuối; phần tử đầu là chữ khách tự ghi, tuyệt
 *   đối không tin). BOT_PROXY_HOPS = số proxy append (Render = 1; nếu sau
 *   này thêm Cloudflare trước Render thì đặt 2).
 * - Ghi nháp: 20/phút/IP khách + 20/phút/đầu nối socket (trên Render mọi
 *   khách qua chung proxy nên đây là trần tổng ghi thực tế 20/phút — tiệm
 *   thật không bao giờ có 20 khách gửi yêu cầu trong 1 phút) + trần tổng
 *   60/phút. Đọc catalog/ảnh: 120/phút/IP + 600/phút socket + 1200 tổng.
 * - Trần nháp chờ theo SĐT/tổng + hết hạn 7 ngày ở tiemmay-store.
 * - Body endpoint Bot tối đa 32KB, rate-limit chạy TRƯỚC khi parse body.
 */

const WINDOW_MS = 60_000;
const LIMITS: Record<string, number> = {
  read: 120, write: 20,
  "read-socket": 600, "write-socket": 20,
  "read-global": 1200, "write-global": 60,
};
const hits = new Map<string, number[]>();

export function botRateLimitOk(bucket: string, ip: string, now = Date.now()): boolean {
  const key = `${bucket}:${ip}`;
  const limit = LIMITS[bucket] ?? 60;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  }
  return true;
}

export function __resetBotRateLimitForTest(): void {
  hits.clear();
}

/** IP khách thật: đếm từ phải sang theo số hop proxy tin cậy. Header giả
 * ở đầu chuỗi bị bỏ qua; không có header hợp lệ thì dùng IP socket. */
export function botClientIp(req: Pick<Request, "headers" | "socket">): string {
  const hops = Math.max(1, Math.min(4, Number(process.env.BOT_PROXY_HOPS) || 1));
  const parts = String(req.headers["x-forwarded-for"] || "")
    .split(",").map((x) => x.trim()).filter((x) => isIP(x) !== 0);
  if (parts.length) return parts[Math.max(0, parts.length - hops)];
  return req.socket?.remoteAddress || "unknown";
}

function guard(bucket: "read" | "write") {
  return (req: Request, res: Response, next: NextFunction) => {
    const socketIp = req.socket?.remoteAddress || "unknown";
    if (
      !botRateLimitOk(`${bucket}-global`, "all") ||
      !botRateLimitOk(`${bucket}-socket`, socketIp) ||
      !botRateLimitOk(bucket, botClientIp(req))
    ) {
      res.status(429).json({ message: "Anh/chị gửi hơi nhanh. Chờ một phút rồi thử lại." });
      return;
    }
    next();
  };
}

/** Body khách nhỏ: nháp mua/sửa chỉ vài KB. Parse SAU rate-limit (guard
 * đứng trước parser trong từng route), quá 32KB trả 413 tiếng Việt. */
const botJsonBody = express.json({ limit: "32kb" });

function botBodyError(err: unknown, _req: Request, res: Response, next: NextFunction) {
  const e = err as { type?: string; status?: number } | null;
  if (e && (e.type === "entity.too.large" || e.status === 413)) {
    res.status(413).json({ message: "Yêu cầu gửi lên quá lớn. Anh/chị rút ngắn nội dung rồi thử lại." });
    return;
  }
  if (e && (e.type === "entity.parse.failed" || e.status === 400)) {
    res.status(400).json({ message: "Yêu cầu không đọc được. Anh/chị thử gửi lại." });
    return;
  }
  next(err as Error);
}

function fail(res: Response, error: unknown) {
  const message = error instanceof Error ? error.message : "App chính chưa nhận được yêu cầu. Anh/chị thử lại sau.";
  res.status(400).json({ message });
}

/** Nháp trả khách: chỉ mã + tổng + trạng thái của chính yêu cầu đó. */
function publicOrderDraft(draft: {
  id: string; total: number; status: string; customerName?: string; customerPhone?: string;
  cartSessionId?: string; items: Array<{ productId: string; sku: string; name: string; kind: string; qty: number; price: number }>;
}) {
  return {
    id: draft.id, total: draft.total, paid: 0, status: draft.status,
    customerName: draft.customerName ?? "", customerPhone: draft.customerPhone ?? "",
    cartSessionId: draft.cartSessionId ?? "", items: draft.items,
  };
}

export function registerBotPublicRoutes(app: Express): void {
  app.get("/api/bot/catalog", guard("read"), async (_req, res) => {
    try {
      res.json(botCatalogFromState(await loadStoreState()));
    } catch (e) { fail(res, e); }
  });

  app.get("/api/bot/repair-templates", guard("read"), async (_req, res) => {
    try {
      res.json(botRepairTemplatesFromState(await loadStoreState()));
    } catch (e) { fail(res, e); }
  });

  app.post("/api/bot/cart-drafts", guard("write"), botJsonBody, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const customerName = cleanBotText(body.customerName, 120);
      const customerPhone = cleanBotText(body.customerPhone, 32);
      // Tên/SĐT tùy chọn (anh chốt 26/12): trống vẫn nhận yêu cầu; khách
      // tự ghi SĐT thì kiểm định dạng, ghi đúng mới lưu để liên hệ.
      const phoneErr = botPhoneError(customerPhone);
      if (phoneErr) throw new Error(phoneErr);
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length || items.length > 50) throw new Error("Giỏ yêu cầu đang trống hoặc quá nhiều dòng.");
      const cleanItems = items.map((raw) => {
        const it = (raw ?? {}) as Record<string, unknown>;
        const qty = Number(it.qty);
        if (!Number.isInteger(qty) || qty <= 0 || qty > 99) throw new Error("Số lượng trong giỏ không hợp lệ.");
        // Chỉ nhận productId/SKU/số lượng — giá khách gửi kèm bị bỏ qua,
        // server tra giá/tồn/nhóm từ kho trong saveBotCartDraft.
        return { productId: cleanBotText(it.productId, 128), sku: cleanBotText(it.sku, 64), qty };
      });
      const { draft, duplicate } = await saveBotCartDraft({
        idempotencyKey: cleanBotText(body.idempotencyKey, 128),
        items: cleanItems,
        customerName,
        customerPhone,
        cartSessionId: cleanBotText(body.cartSessionId, 128),
      });
      res.json({ draft: publicOrderDraft(draft), duplicate });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/bot/repair-drafts", guard("write"), botJsonBody, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const { draft, duplicate } = await createBotTicketDraft({
        idempotencyKey: cleanBotText(body.idempotencyKey, 128),
        customerName: cleanBotText(body.customerName, 120),
        customerPhone: cleanBotText(body.customerPhone, 32),
        model: cleanBotText(body.model, 120),
        imei: cleanBotText(body.imei, 64),
        fault: cleanBotText(body.fault, 1000),
        condition: cleanBotText(body.condition, 1000),
        templateId: cleanBotText(body.templateId, 128),
      });
      res.json({
        draft: {
          id: draft.id, status: draft.status, total: draft.total, subtotal: draft.subtotal,
          paid: 0, template: draft.template,
        },
        duplicate,
      });
    } catch (e) { fail(res, e); }
  });

  // Ảnh sản phẩm anh tự chụp: chỉ bytes ảnh đúng productId, không dữ liệu khác.
  app.get("/api/bot/product-images/:file", guard("read"), async (req, res) => {
    try {
      const file = String(req.params.file || "");
      const match = /^(.+)\.(jpg|jpeg|png|webp)$/i.exec(file);
      if (!match) { res.status(404).json({ message: "Không tìm thấy ảnh sản phẩm." }); return; }
      const state = await loadStoreState();
      const product = state.products.find((p) => p.id === decodeURIComponent(match[1]));
      if (!product?.image) { res.status(404).json({ message: "Sản phẩm chưa có ảnh." }); return; }
      const extMime = match[2].toLowerCase() === "png" ? "image/png"
        : match[2].toLowerCase() === "webp" ? "image/webp" : "image/jpeg";
      if (extMime !== product.image.mimeType) { res.status(404).json({ message: "Không tìm thấy ảnh sản phẩm." }); return; }
      res.setHeader("content-type", product.image.mimeType);
      res.setHeader("cache-control", "public, max-age=86400, immutable");
      res.setHeader("x-content-type-options", "nosniff");
      res.send(Buffer.from(product.image.dataBase64, "base64"));
    } catch (e) { fail(res, e); }
  });
  app.use("/api/bot", botBodyError);
}
