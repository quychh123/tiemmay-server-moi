// 26/12: app Chat Bot AI riêng thật — endpoint khách, nháp mua/phiếu,
// ảnh sản phẩm ADMIN, app chính xác nhận một lần. Dữ liệu mẫu clone.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  botCatalogFromState,
  botPhoneError,
  botRepairTemplatesFromState,
  checkoutOrder,
  cleanBotText,
  confirmBotTicketDraft,
  createBotTicketDraft,
  filterStateForRole,
  loadStoreState,
  parseProductImage,
  saveBotCartDraft,
  setProductImage,
  upsertProduct,
} from "../server/tiemmay-store";
import { botRateLimitOk, __resetBotRateLimitForTest } from "../server/bot-public";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const uniq = Math.random().toString(36).slice(2, 8);

// PNG thật tối thiểu (IHDR+IDAT+IEND, CRC đúng, IDAT zlib đúng scanline)
// — parser sâu V3 chặn header giả nên ca hợp lệ phải là ảnh thật.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function pngBytes(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.alloc((width * 4 + 1) * height))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("Bot riêng thật 26/12", () => {
  it("catalog khách: chỉ bán nhanh, giá khách/tồn/ảnh, không vốn/lời/IMEI", async () => {
    const sku = `BOTTHAT-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Bộ sạc Bot thật ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 111000, price: 260000, qty: 4,
    } as never);
    const state = await loadStoreState();
    const item = botCatalogFromState(state).find((x) => x.sku === sku)!;
    expect(item.price).toBe(260000);
    expect(item.stock).toBe(4);
    expect(item.image).toBeNull();
    const json = JSON.stringify(botCatalogFromState(state));
    expect(json).not.toContain("111000");
    expect(json.toLowerCase()).not.toContain("cost");
    expect(json.toLowerCase()).not.toContain("imei");
    // Điện thoại/pin không vào catalog mua hàng khách
    expect(botCatalogFromState(state).every((x) => ["phu_kien", "cuong_luc", "sim", "dich_vu"].includes(x.kind))).toBe(true);
    expect(product.id).toBe(item.productId);
  });

  it("templates sửa từ kho thật: pin giá khách, không vốn, kiểm tra 0đ không bịa công", async () => {
    const state = await loadStoreState();
    const templates = botRepairTemplatesFromState(state);
    expect(templates[0].id).toBe("kiem-tra");
    expect(templates[0].labor).toBe(0);
    expect(JSON.stringify(templates).toLowerCase()).not.toContain("cost");
    const pin = templates.find((t) => t.id.startsWith("pin:"));
    if (pin) expect(pin.parts[0].price).toBeGreaterThan(0);
  });

  it("nháp mua khách: tên/SĐT tùy chọn, paid=0, kho/quỹ/đơn không đổi, checkout consumed một lần", async () => {
    const sku = `BOTMUA-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Dây Bot mua ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 50000, price: 120000, qty: 3,
    } as never);
    const before = await loadStoreState();
    const key = `bot-mua-${uniq}`;
    const input = {
      idempotencyKey: key, customerName: "Khách Mua Thật", customerPhone: "0900000099",
      cartSessionId: `cart-${uniq}`, items: [{ productId: product.id, sku, qty: 2 }],
    };
    const first = await saveBotCartDraft(input);
    expect(first.draft.total).toBe(240000);
    expect(first.draft.paid).toBe(0);
    expect(first.draft.customerName).toBe("Khách Mua Thật");
    const mid = await loadStoreState();
    expect(mid.cash).toHaveLength(before.cash.length);
    expect(mid.orders).toHaveLength(before.orders.length);
    expect(mid.products.find((p) => p.id === product.id)?.qty).toBe(3);
    // Retry cùng khóa/nội dung duplicate; cùng khóa khác nội dung chặn;
    // khách hai session/khóa mới cùng giỏ là yêu cầu mới.
    expect((await saveBotCartDraft(input)).duplicate).toBe(true);
    await expect(saveBotCartDraft({ ...input, items: [{ productId: product.id, sku, qty: 1 }] }))
      .rejects.toThrow(/Khóa chống trùng/);
    const second = await saveBotCartDraft({
      ...input, idempotencyKey: `bot-mua2-${uniq}`, cartSessionId: `cart2-${uniq}`,
      customerName: "Khách Hai", customerPhone: "0900000088",
    });
    expect(second.duplicate).toBe(false);
    expect(second.draft.id).not.toBe(first.draft.id);
    // Giỏ checkout lệch nháp bị chặn; đúng giỏ thu đủ một lần; bấm đúp
    // khóa khác trả đơn cũ, kho/quỹ không nhân đôi.
    await expect(checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "tien_mat", paidAmount: 120000,
      idempotencyKey: `pay-lech-${uniq}`, botDraftId: first.draft.id,
    })).rejects.toThrow(/không khớp yêu cầu/);
    const order = await checkoutOrder({
      items: [{ productId: product.id, qty: 2 }], method: "tien_mat", paidAmount: 240000,
      customerName: "Khách Mua Thật", customerPhone: "0900000099",
      idempotencyKey: `pay-${uniq}`, botDraftId: first.draft.id,
    });
    const cashAfter = (await loadStoreState()).cash.length;
    const again = await checkoutOrder({
      items: [{ productId: product.id, qty: 2 }], method: "chuyen_khoan", paidAmount: 240000,
      idempotencyKey: `pay-khac-${uniq}`, botDraftId: first.draft.id,
    });
    expect(again.order.id).toBe(order.order.id);
    const after = await loadStoreState();
    expect(after.cash).toHaveLength(cashAfter);
    expect(after.products.find((p) => p.id === product.id)?.qty).toBe(1);
    expect((after.botDrafts ?? []).find((d) => d.id === first.draft.id)?.status).toBe("consumed");
    // SALES nhận diện nháp qua dataset, không vốn
    const sales = filterStateForRole(after, "SALES");
    expect(JSON.stringify(sales.botDrafts ?? []).toLowerCase()).not.toContain("cost");
    expect(sales.products.find((p) => p.id === product.id)?.cost).toBe(0);
  });

  it("phiếu nháp khách: server tính giá, injection là chữ, xác nhận lưu phiếu một lần", async () => {
    const evil = `<script>alert(1)</script>Khách ${uniq}`;
    const input = {
      idempotencyKey: `bot-phieu-${uniq}`, customerName: evil, customerPhone: "0900000077",
      model: "iPhone 12", imei: "", fault: "Pin chai", condition: "Màn còn nguyên",
      templateId: "kiem-tra",
    };
    const before = await loadStoreState();
    const first = await createBotTicketDraft(input);
    expect(first.draft.total).toBe(0);
    expect(first.draft.paid).toBe(0);
    expect(first.draft.customerName).toContain("<script>");
    expect(cleanBotText("a\u0000b\n c", 10)).toBe("a b c");
    const mid = await loadStoreState();
    expect(mid.tickets).toHaveLength(before.tickets.length);
    expect(mid.cash).toHaveLength(before.cash.length);
    expect((await createBotTicketDraft(input)).duplicate).toBe(true);
    await expect(createBotTicketDraft({ ...input, fault: "Loa nhỏ" })).rejects.toThrow(/Khóa chống trùng/);
    await expect(createBotTicketDraft({ ...input, idempotencyKey: `x-${uniq}`, customerPhone: "123" }))
      .rejects.toThrow(/Số điện thoại chưa đúng/);
    await expect(createBotTicketDraft({ ...input, idempotencyKey: `y-${uniq}`, templateId: "khong-co" }))
      .rejects.toThrow(/Hạng mục sửa không còn/);
    const confirmed = await confirmBotTicketDraft({ draftId: first.draft.id });
    expect(confirmed.ticket.customerName).toBe(first.draft.customerName);
    expect(confirmed.ticket.status).toBe("nhan_may");
    expect(confirmed.ticket.warrantyMonths).toBe(0);
    const again = await confirmBotTicketDraft({ draftId: first.draft.id });
    expect(again.duplicate).toBe(true);
    expect(again.ticket.id).toBe(confirmed.ticket.id);
    const after = await loadStoreState();
    expect(after.tickets.filter((t) => t.id === confirmed.ticket.id)).toHaveLength(1);
    expect((after.botTicketDrafts ?? []).find((d) => d.id === first.draft.id)?.status).toBe("consumed");
  });

  it("tên/SĐT trống vẫn gửi mua + phiếu, retry không trùng, SĐT ghi sai bị chặn", async () => {
    expect(botPhoneError("")).toBeNull();
    expect(botPhoneError("0900000000")).toBeNull();
    expect(botPhoneError("123")).toContain("để trống");
    const sku = `BOTTRONG-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Dây Bot trống liên hệ ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 50000, price: 100000, qty: 2,
    } as never);
    const orderInput = {
      idempotencyKey: `bot-trong-mua-${uniq}`, customerName: "", customerPhone: "",
      cartSessionId: `cart-trong-${uniq}`, items: [{ productId: product.id, sku, qty: 1 }],
    };
    const orderDraft = await saveBotCartDraft(orderInput);
    expect(orderDraft.draft.customerName ?? "").toBe("");
    expect(orderDraft.draft.customerPhone ?? "").toBe("");
    expect((await saveBotCartDraft(orderInput)).duplicate).toBe(true);
    const paid = await checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "tien_mat", paidAmount: 100000,
      customerName: "", customerPhone: "",
      idempotencyKey: `pay-trong-${uniq}`, botDraftId: orderDraft.draft.id,
    });
    expect(paid.order.customerName ?? "").toBe("");
    const ticketInput = {
      idempotencyKey: `bot-trong-phieu-${uniq}`, customerName: "", customerPhone: "",
      model: "iPhone 11", imei: "", fault: "Loa nhỏ", condition: "", templateId: "kiem-tra",
    };
    const ticketDraft = await createBotTicketDraft(ticketInput);
    expect(ticketDraft.draft.customerName).toBe("");
    expect(ticketDraft.draft.customerPhone).toBe("");
    expect((await createBotTicketDraft(ticketInput)).duplicate).toBe(true);
    await expect(createBotTicketDraft({ ...ticketInput, idempotencyKey: `bot-sai-sdt-${uniq}`, customerPhone: "123" }))
      .rejects.toThrow(/Số điện thoại chưa đúng/);
    const confirmed = await confirmBotTicketDraft({ draftId: ticketDraft.draft.id });
    expect(confirmed.ticket.customerName).toBe("");
    expect(confirmed.ticket.customerPhone).toBe("");
    const pub = read("server/bot-public.ts");
    const store = read("server/tiemmay-store.ts");
    expect(pub).not.toContain("ghi tên để tiệm liên hệ");
    expect(store).not.toContain("ghi tên để tiệm liên hệ");
    expect(read("components/customer-requests.tsx")).toContain('d.customerName || "Khách"');
  });

  it("ảnh sản phẩm: magic bytes/mime/kích thước/dung lượng, audit, catalog đúng SKU", async () => {
    const sku = `BOTANH-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Sạc có ảnh ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 50000, price: 150000, qty: 2,
    } as never);
    const png = pngBytes(800, 600);
    expect(parseProductImage(png, "image/png")).toEqual({ mimeType: "image/png", width: 800, height: 600 });
    expect(() => parseProductImage(Buffer.from("<svg onload=alert(1)>"), "image/png")).toThrow(/SVG\/HTML\/script/);
    expect(() => parseProductImage(png, "image/jpeg")).toThrow(/không khớp/);
    expect(() => parseProductImage(pngBytes(1600, 900), "image/png")).toThrow(/1200px/);
    expect(() => parseProductImage(Buffer.alloc(1_500_001, 0x89), "image/png")).toThrow(/1,5MB/);
    const saved = await setProductImage({
      productId: product.id, actor: "admin-test",
      image: { mimeType: "image/png", dataBase64: png.toString("base64") },
    });
    expect(saved.product.image?.byteSize).toBe(png.length);
    const item = botCatalogFromState(await loadStoreState()).find((x) => x.sku === sku)!;
    expect(item.image?.uri).toContain(`/api/bot/product-images/${product.id}.png`);
    expect(item.image?.byteSize).toBe(png.length);
    const state = await loadStoreState();
    expect(Object.keys(state.tomb ?? {}).some((k) => k.startsWith(`audit_product_image:${product.id}:`))).toBe(true);
    const removed = await setProductImage({ productId: product.id, actor: "admin-test", image: null });
    expect(removed.product.image).toBeNull();
    // Quyền: router chỉ ADMIN gắn ảnh; endpoint khách không có đường sửa ảnh
    expect(read("server/routers.ts")).toContain("setProductImage: internalAdminProcedure");
    expect(read("server/bot-public.ts")).not.toContain("setProductImage");
    expect(read("server/bot-public.ts")).not.toContain("internalUser");
  });

  it("rate-limit khách + bề mặt app chính nhận diện, không Bot UI/Sheets", () => {
    __resetBotRateLimitForTest();
    for (let i = 0; i < 20; i++) expect(botRateLimitOk("write", "1.2.3.4", 1000 + i)).toBe(true);
    expect(botRateLimitOk("write", "1.2.3.4", 2000)).toBe(false);
    expect(botRateLimitOk("write", "5.6.7.8", 2000)).toBe(true);
    expect(read("app/(tabs)/sales.tsx")).toContain("CustomerRequests");
    expect(read("app/(tabs)/sales.tsx")).not.toContain("Chat Bot AI");
    expect(read("components/customer-requests.tsx")).not.toContain("innerHTML");
    expect(read("app/(tabs)/inventory.tsx")).toContain("ProductImageAdmin");
    expect(read("server/_core/index.ts")).toContain("registerBotPublicRoutes(app)");
  });
});
