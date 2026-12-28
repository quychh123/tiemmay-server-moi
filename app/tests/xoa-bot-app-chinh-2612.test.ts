// 26/12: xóa Chat Bot AI trong app chính; Bot riêng nối liền qua API/dataset chung.
// 28/12 anh đảo hướng: thêm Robot AI NỘI BỘ vào app chính (local rules,
// chỉ nháp/điền form/đưa giỏ) — Bot riêng Android + nháp server giữ nguyên,
// bán/phiếu thủ công còn nguyên.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkoutOrder,
  createRepairTicket,
  filterStateForRole,
  loadStoreState,
  saveBotCartDraft,
  updateRepairTicket,
  upsertProduct,
} from "../server/tiemmay-store";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const uniq = Math.random().toString(36).slice(2, 8);

describe("xóa Bot trong app chính 26/12", () => {
  it("Robot nội bộ 28/12 có mặt trong app chính; bán + phiếu thủ công còn nguyên", () => {
    expect(existsSync(join(root, "features/ai-bot/robot-intent.ts"))).toBe(true);
    expect(read("app/(tabs)/_layout.tsx")).toContain("<RobotInternal />");
    for (const f of ["app/(tabs)/sales.tsx", "app/(tabs)/repairs.tsx"]) {
      expect(read(f)).toContain("takeRobotPendingAction");
    }
    expect(read("lib/store-provider.tsx")).not.toMatch(/BotSalesPanel|BotRepairPanel|fillTicketFromBot/);
    expect(read("lib/store-provider.tsx")).not.toContain("saveBotCartDraft");
    // Luồng thủ công app chính vẫn còn
    expect(read("app/(tabs)/sales.tsx")).toContain("addProductToCart");
    expect(read("app/(tabs)/repairs.tsx")).toContain("openCreateModal");
    expect(read("app/(tabs)/repairs.tsx")).toContain("discount: ticketDiscount,");
    for (const f of ["components/repairs-form-native.tsx", "components/repairs-form-web.tsx"]) {
      const src = read(f);
      expect(src).toContain("Tạm tính");
      expect(src).toContain("Giảm giá hợp lệ");
      expect(src).toContain("Tổng sau giảm");
    }
    // API/dữ liệu cho Bot riêng vẫn giữ phía server, không Sheets
    expect(read("server/routers.ts")).toContain("saveBotCartDraft: internalProcedure");
    expect(read("server/tiemmay-store.ts")).toContain("export async function saveBotCartDraft");
    expect(read("shared/money-engine.ts")).toContain("botDrafts?: BotCartDraft[]");
  });

  it("Bot riêng gửi nháp: server kiểm SKU/giá/tồn, idempotent, chưa trừ kho/ghi quỹ/nợ", async () => {
    const sku = `BOTRIENG-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Bộ sạc Bot riêng ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 100000, price: 250000, qty: 5,
    } as never);
    const before = await loadStoreState();
    const cashBefore = before.cash.length;
    const ordersBefore = before.orders.length;
    const key = `bot-rieng-${uniq}`;
    const first = await saveBotCartDraft({ idempotencyKey: key, items: [{ productId: product.id, sku, qty: 2 }] });
    expect(first.draft.source).toBe("bot-rieng");
    expect(first.draft.total).toBe(500000);
    expect(first.draft.status).toBe("open");
    expect(JSON.stringify(first.draft)).not.toContain("cost");
    const state = await loadStoreState();
    // Windows/app chính nhận diện qua dataset chung; chưa đơn/tiền/kho đổi
    expect((state.botDrafts ?? []).some((d) => d.id === first.draft.id)).toBe(true);
    expect(state.cash).toHaveLength(cashBefore);
    expect(state.orders).toHaveLength(ordersBefore);
    expect(state.products.find((p) => p.id === product.id)?.qty).toBe(5);
    // SALES/khách qua filter role không thấy vốn/lời; nháp không có cost
    const sales = filterStateForRole(state, "SALES");
    expect(sales.products.find((p) => p.id === product.id)?.cost).toBe(0);
    expect(JSON.stringify(sales.botDrafts ?? [])).not.toContain("cost");
    // Retry cùng key/nội dung duplicate; khác nội dung + SKU lệch + vượt tồn bị chặn
    const again = await saveBotCartDraft({ idempotencyKey: key, items: [{ productId: product.id, sku, qty: 2 }] });
    expect(again.duplicate).toBe(true);
    expect(again.draft.id).toBe(first.draft.id);
    await expect(saveBotCartDraft({ idempotencyKey: key, items: [{ productId: product.id, sku, qty: 1 }] }))
      .rejects.toThrow(/Khóa chống trùng/);
    await expect(saveBotCartDraft({ idempotencyKey: `sai-${uniq}`, items: [{ productId: product.id, sku: "PK-SAI", qty: 1 }] }))
      .rejects.toThrow(/không khớp/);
    await expect(saveBotCartDraft({ idempotencyKey: `ton-${uniq}`, items: [{ productId: product.id, sku, qty: 99 }] }))
      .rejects.toThrow(/chỉ còn 5/);
    // App chính xác nhận checkout mới consumed + trừ kho/ghi đơn; bấm đúp không trùng
    const order = await checkoutOrder({
      items: [{ productId: product.id, qty: 2 }], method: "tien_mat", paidAmount: 500000,
      idempotencyKey: `pay-bot-rieng-${uniq}`, botDraftId: first.draft.id,
    });
    expect(order.order.total).toBe(500000);
    const replay = await checkoutOrder({
      items: [{ productId: product.id, qty: 2 }], method: "tien_mat", paidAmount: 500000,
      idempotencyKey: `pay-bot-rieng-${uniq}`, botDraftId: first.draft.id,
    });
    expect(replay.order.id).toBe(order.order.id);
    const after = await loadStoreState();
    expect((after.botDrafts ?? []).find((d) => d.id === first.draft.id)?.status).toBe("consumed");
    expect(after.products.find((p) => p.id === product.id)?.qty).toBe(3);
  });

  it("phiếu discount giữ nguyên: tạo/sửa/xóa giảm, vượt giảm chặn, lịch sử không mất", async () => {
    const machines = [{
      model: "iPhone 12", imei: "", unlockPassword: "", intake: "Pin chai, loa nhỏ",
      date: "2026-12-26", laborFee: 350000, warrantyMonths: 3, warrantyTest7: false,
      parts: [
        { name: "Pin iPhone 12", cost: 420000, sale: 650000, productId: null, src: "ngoai" },
        { name: "Ron khung viền", cost: 0, sale: 120000, productId: null, src: "ngoai" },
      ],
    }];
    const { ticket } = await createRepairTicket({
      customerName: `Khách Bot riêng ${uniq}`, discount: 120000, actorRole: "ADMIN", machines,
    } as never);
    expect(ticket.price).toBe(1000000);
    expect(ticket.discount).toBe(120000);
    const kept = await updateRepairTicket({ ticketId: ticket.id, note: "app chính sửa tay", machines: ticket.machines, actorRole: "ADMIN" } as never);
    expect(kept.ticket.price).toBe(1000000);
    expect(kept.ticket.discount).toBe(120000);
    await expect(createRepairTicket({
      customerName: `Khách Bot riêng ${uniq}`, discount: 2000000, actorRole: "ADMIN", machines,
    } as never)).rejects.toThrow(/Giảm giá lớn hơn/);
    const state = await loadStoreState();
    expect(state.tickets.some((t) => t.id === ticket.id && t.discount === 120000)).toBe(true);
  });
});
