// Bot Android staging 26/12: module riêng trong app chính, Windows không Bot UI,
// dữ liệu Bot ghi qua dataset chung để Windows/APK nhận diện.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LocalRuleBot } from "../features/ai-bot/BotProvider";
import { botEnabledOnPlatform } from "../features/ai-bot/bot-context";
import {
  checkoutOrder,
  createRepairTicket,
  loadStoreState,
  saveBotCartDraft,
  updateRepairTicket,
  upsertProduct,
} from "../server/tiemmay-store";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const uniq = Math.random().toString(36).slice(2, 8);

describe("ai-bot staging 26/12", () => {
  it("Bot chỉ Android, Windows không Bot; nhãn local, không API online", () => {
    expect(botEnabledOnPlatform("android")).toBe(true);
    expect(botEnabledOnPlatform("web")).toBe(false);
    const panel = read("features/ai-bot/BotPanel.tsx") + read("features/ai-bot/bot.types.ts");
    expect(panel).toContain("Bot nội bộ · Sẵn sàng");
    expect(panel).toContain("Thêm vào giỏ bán nhanh");
    expect(panel).toContain("Đưa sang thanh toán app chính");
    expect(panel).toContain("Điền nội dung vào phiếu");
    expect(panel).not.toMatch(/fetch\(|XMLHttpRequest|deepseek|openai/i);
    // Windows screens không import Bot ngoài gate Android trong panel
    expect(read("app/(tabs)/sales.tsx")).toContain("BotSalesPanel");
    expect(read("app/(tabs)/repairs.tsx")).toContain("BotRepairPanel");
  });

  it("SKU sai không đoán; repairTotals đúng công thức giảm giá", () => {
    expect(LocalRuleBot.findBySku([], "CAP-TC20")).toBeNull();
    const t = LocalRuleBot.repairTemplates([
      { id: "pin1", sku: "PIN-IP12", name: "Pin iPhone 12", model: "iPhone 12", kind: "pin", price: 650000, cost: 420000, qty: 3 } as never,
    ], "iPhone 12")[0];
    expect(t.warehouseProduct?.id).toBe("pin1");
    expect(t.model).toBe("iPhone 12");
    expect(LocalRuleBot.repairTotals(t, 120000)).toEqual({
      subtotal: 1120000, discount: 120000, total: 1000000, discountValid: true,
    });
    expect(LocalRuleBot.repairTotals(t, 2000000).discountValid).toBe(false);
  });

  it("nháp Bot vào dataset chung, idempotent, checkout consumed, bán lại cùng SKU đơn mới", async () => {
    const sku = `BOT-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Dây sạc Bot ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 80000, price: 150000, qty: 8,
    } as never);
    const key = `bot-key-${uniq}`;
    const first = await saveBotCartDraft({ idempotencyKey: key, items: [{ productId: product.id, sku, qty: 1 }] });
    expect(first.draft.total).toBe(150000);
    expect(first.draft.status).toBe("open");
    // Windows/APK đọc cùng dataset
    const state = await loadStoreState();
    expect((state.botDrafts ?? []).some((d) => d.id === first.draft.id)).toBe(true);
    // gửi lại cùng key cùng nội dung: duplicate, không nhân đôi
    const again = await saveBotCartDraft({ idempotencyKey: key, items: [{ productId: product.id, sku, qty: 1 }] });
    expect(again.duplicate).toBe(true);
    expect(again.draft.id).toBe(first.draft.id);
    // cùng key khác nội dung bị chặn
    await expect(saveBotCartDraft({ idempotencyKey: key, items: [{ productId: product.id, sku, qty: 2 }] }))
      .rejects.toThrow(/Khóa chống trùng/);
    // SKU lệch bị chặn
    await expect(saveBotCartDraft({ idempotencyKey: `bot-key2-${uniq}`, items: [{ productId: product.id, sku: "SAI-SKU", qty: 1 }] }))
      .rejects.toThrow(/không khớp/);

    const order1 = await checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "tien_mat", paidAmount: 150000,
      idempotencyKey: `pay1-${uniq}`, botDraftId: first.draft.id,
    });
    expect(order1.order.total).toBe(150000);
    const after = await loadStoreState();
    expect((after.botDrafts ?? []).find((d) => d.id === first.draft.id)?.status).toBe("consumed");
    // bấm đúp cùng payment key: trả đơn cũ, không đơn trùng
    const replay = await checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "tien_mat", paidAmount: 150000,
      idempotencyKey: `pay1-${uniq}`, botDraftId: first.draft.id,
    });
    expect(replay.order.id).toBe(order1.order.id);
    // bán lại cùng SKU giỏ mới: đơn mới khác
    const draft2 = await saveBotCartDraft({ idempotencyKey: `bot-key3-${uniq}`, items: [{ productId: product.id, sku, qty: 1 }] });
    const order2 = await checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "chuyen_khoan", paidAmount: 150000,
      idempotencyKey: `pay2-${uniq}`, botDraftId: draft2.draft.id,
    });
    expect(order2.order.id).not.toBe(order1.order.id);
  });

  it("phiếu Bot giảm giá: server tính 1.120.000 − 120.000 = 1.000.000, vượt giảm bị chặn", async () => {
    const { ticket } = await createRepairTicket({
      customerName: `Khách Bot ${uniq}`,
      discount: 120000,
      actorRole: "ADMIN",
      machines: [{
        model: "iPhone 12", imei: "", unlockPassword: "", intake: "Pin chai, loa nhỏ",
        date: "2026-12-26", laborFee: 350000, warrantyMonths: 3, warrantyTest7: false,
        parts: [
          { name: "Pin iPhone 12", cost: 420000, sale: 650000, productId: null, src: "ngoai" },
          { name: "Ron khung viền", cost: 0, sale: 120000, productId: null, src: "ngoai" },
        ],
      }],
    } as never);
    expect(ticket.price).toBe(1000000);
    expect(ticket.discount).toBe(120000);
    await expect(createRepairTicket({
      customerName: `Khách Bot ${uniq}`, discount: 2000000, actorRole: "ADMIN",
      machines: [{ model: "iPhone 12", imei: "", unlockPassword: "", intake: "x", date: "2026-12-26", laborFee: 0, warrantyMonths: 0, warrantyTest7: false, parts: [] }],
    } as never)).rejects.toThrow(/Giảm giá lớn hơn/);
  });

  it("checker 26/12: sửa phiếu giữ/sửa/xóa discount, tổng luôn trừ giảm", async () => {
    const machines = [{
      model: "iPhone 12", imei: "", unlockPassword: "", intake: "Pin chai",
      date: "2026-12-26", laborFee: 350000, warrantyMonths: 3, warrantyTest7: false,
      parts: [
        { name: "Pin iPhone 12", cost: 420000, sale: 650000, productId: null, src: "ngoai" },
        { name: "Ron khung viền", cost: 0, sale: 120000, productId: null, src: "ngoai" },
      ],
    }];
    const { ticket } = await createRepairTicket({
      customerName: `Khách sửa giảm ${uniq}`, discount: 120000, actorRole: "ADMIN", machines,
    } as never);
    expect(ticket.price).toBe(1000000);
    // Sửa ghi chú, không gửi discount: giữ giảm, giá không nhảy về 1.120.000
    const kept = await updateRepairTicket({ ticketId: ticket.id, note: "sửa ghi chú", machines: ticket.machines, actorRole: "ADMIN" } as never);
    expect(kept.ticket.price).toBe(1000000);
    expect(kept.ticket.discount).toBe(120000);
    // Sửa discount mới: tổng tính lại
    const changed = await updateRepairTicket({ ticketId: ticket.id, discount: 20000, machines: kept.ticket.machines, actorRole: "ADMIN" } as never);
    expect(changed.ticket.price).toBe(1100000);
    expect(changed.ticket.discount).toBe(20000);
    // Xóa giảm rõ ràng bằng 0
    const cleared = await updateRepairTicket({ ticketId: ticket.id, discount: 0, machines: changed.ticket.machines, actorRole: "ADMIN" } as never);
    expect(cleared.ticket.price).toBe(1120000);
    expect(cleared.ticket.discount).toBeUndefined();
    // Giảm vượt tạm tính khi sửa bị chặn, không ghi
    await expect(updateRepairTicket({ ticketId: ticket.id, discount: 2000000, machines: cleared.ticket.machines, actorRole: "ADMIN" } as never))
      .rejects.toThrow(/Giảm giá lớn hơn/);
    const state = await loadStoreState();
    expect(state.tickets.find((t) => t.id === ticket.id)?.price).toBe(1120000);
  });

  it("checker 26/12: cập nhật nháp không ghi đè key, retry key cũ không trùng open", async () => {
    const sku = `BOTK-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Cáp key ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 1000, price: 150000, qty: 9,
    } as never);
    const d1 = await saveBotCartDraft({ idempotencyKey: `rk1-${uniq}`, items: [{ productId: product.id, sku, qty: 1 }] });
    const d2 = await saveBotCartDraft({ draftId: d1.draft.id, idempotencyKey: `rk2-${uniq}`, items: [{ productId: product.id, sku, qty: 2 }] });
    expect(d2.draft.id).toBe(d1.draft.id);
    expect(d2.draft.idempotencyKey).toBe(`rk1-${uniq}`);
    // Retry khóa cũ đúng nội dung cũ: trả nháp cũ, không tạo open mới
    const retryOld = await saveBotCartDraft({ idempotencyKey: `rk1-${uniq}`, items: [{ productId: product.id, sku, qty: 1 }] });
    expect(retryOld.duplicate).toBe(true);
    expect(retryOld.draft.id).toBe(d1.draft.id);
    // Retry khóa cập nhật đúng nội dung mới cũng duplicate
    const retryNew = await saveBotCartDraft({ idempotencyKey: `rk2-${uniq}`, items: [{ productId: product.id, sku, qty: 2 }] });
    expect(retryNew.duplicate).toBe(true);
    expect(retryNew.draft.id).toBe(d1.draft.id);
    // Cùng khóa cũ nhưng nội dung khác vân tay đã ghi: chặn
    await expect(saveBotCartDraft({ idempotencyKey: `rk1-${uniq}`, items: [{ productId: product.id, sku, qty: 3 }] }))
      .rejects.toThrow(/Khóa chống trùng/);
    const state = await loadStoreState();
    const open = (state.botDrafts ?? []).filter((d) => d.status === "open" && d.items.some((i) => i.productId === product.id));
    expect(open).toHaveLength(1);
    expect(open[0].total).toBe(300000);
  });

  it("checker 26/12: mẫu pin theo model, không lấy pin đầu tiên sai đời", () => {
    const pins = [
      { id: "pin12pm", sku: "PIN-IP12PM", name: "Pin Pisen iPhone 12 Pro Max", model: "iPhone 12 Pro Max", kind: "pin", price: 650000, cost: 340000, qty: 4 },
      { id: "pin13", sku: "PIN-IP13", name: "Pin Pisen iPhone 13 dung lượng chuẩn", model: "iPhone 13", kind: "pin", price: 550000, cost: 290000, qty: 6 },
      { id: "pin12", sku: "PIN-IP12", name: "Pin iPhone 12", model: "iPhone 12", kind: "pin", price: 600000, cost: 300000, qty: 2 },
    ] as never[];
    expect(LocalRuleBot.repairTemplates(pins, "iPhone 12")[0].warehouseProduct?.id).toBe("pin12");
    expect(LocalRuleBot.repairTemplates(pins, "iPhone 13")[0].warehouseProduct?.id).toBe("pin13");
    expect(LocalRuleBot.repairTemplates(pins, "iPhone 12 Pro Max")[0].warehouseProduct?.id).toBe("pin12pm");
    // Model không có pin khớp / chưa nhập model: không điền pin sai đời
    expect(LocalRuleBot.repairTemplates(pins, "iPhone 11")[0].warehouseProduct).toBeNull();
    expect(LocalRuleBot.repairTemplates(pins)[0].warehouseProduct).toBeNull();
    expect(LocalRuleBot.repairTemplates(pins, "iPhone 11")[0].title).toContain("chưa có pin đúng");
  });

  it("checker 26/12: form phiếu hiện Tạm tính/Giảm giá/Tổng sau giảm sửa được", () => {
    const repairs = read("app/(tabs)/repairs.tsx");
    expect(repairs).not.toContain("botDiscount");
    expect(repairs).toContain("setTicketDiscount(Math.max(0, Math.trunc(t.discount || 0)))");
    expect(repairs).toContain("discount: ticketDiscount,");
    for (const f of ["components/repairs-form-native.tsx", "components/repairs-form-web.tsx"]) {
      const src = read(f);
      expect(src).toContain("Tạm tính");
      expect(src).toContain("Giảm giá hợp lệ");
      expect(src).toContain("Tổng sau giảm");
      expect(src).toContain("onDiscountChange");
    }
    expect(read("features/ai-bot/BotPanel.tsx")).toContain("Đời máy, ví dụ iPhone 12");
  });
});
