// 26/12 vòng sửa checker NO-GO (Converge 20/24): N1 chống spam bypass,
// V1 giá đổi sau nháp, V2 chữ giá dự kiến, V3 parser ảnh sâu, nhẹ 1-4.
// Probe đối chứng âm: probe-checker-fix.ts code cũ FAIL 8/12, code mới
// PASS 12/12 (probe-code-cu.txt / probe-code-moi.txt ở thư mục đợt).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  BOT_DRAFT_EXPIRE_MS,
  botCatalogFromState,
  cancelBotDraft,
  checkoutOrder,
  confirmBotTicketDraft,
  createBotTicketDraft,
  loadStoreState,
  parseProductImage,
  saveBotCartDraft,
  upsertProduct,
} from "../server/tiemmay-store";
import { botClientIp, botRateLimitOk, __resetBotRateLimitForTest } from "../server/bot-public";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const uniq = Math.random().toString(36).slice(2, 8);
let phoneSeq = 0;
const nextPhone = () => `091${String(1000000 + (phoneSeq += 1)).slice(-7)}`;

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
function realPng(width: number, height: number): Buffer {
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
function jpegSegment(marker: number, data: Buffer): Buffer {
  const len = Buffer.alloc(2); len.writeUInt16BE(data.length + 2, 0);
  return Buffer.concat([Buffer.from([0xff, marker]), len, data]);
}
function structuralJpeg(): Buffer {
  const sof = Buffer.alloc(15);
  sof[0] = 8; sof.writeUInt16BE(600, 1); sof.writeUInt16BE(800, 3); sof[5] = 3;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    jpegSegment(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "binary")),
    jpegSegment(0xdb, Buffer.alloc(65)),
    jpegSegment(0xc4, Buffer.alloc(31)),
    jpegSegment(0xc0, sof),
    jpegSegment(0xda, Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])),
    Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78]),
    Buffer.from([0xff, 0xd9]),
  ]);
}
function webpVp8l(width: number, height: number): Buffer {
  const data = Buffer.alloc(5);
  data[0] = 0x2f;
  data.writeUInt32LE((width - 1) | ((height - 1) << 14), 1);
  const chunk = Buffer.concat([Buffer.from("VP8L", "ascii"), Buffer.alloc(4), data, Buffer.from([0])]);
  chunk.writeUInt32LE(data.length, 4);
  const riff = Buffer.concat([Buffer.from("RIFF", "ascii"), Buffer.alloc(4), Buffer.from("WEBP", "ascii"), chunk]);
  riff.writeUInt32LE(riff.length - 8, 4);
  return riff;
}

describe("Checker fix 26/12 — N1 chống spam", () => {
  it("clientIp không tin phần tử đầu x-forwarded-for khách tự ghi", () => {
    const req = (xff: string) => ({ headers: { "x-forwarded-for": xff }, socket: { remoteAddress: "10.9.9.9" } }) as never;
    // Proxy append IP thật 203.0.113.9 vào cuối; đầu là chữ khách ghi.
    expect(botClientIp(req("10.0.0.1, 203.0.113.9"))).toBe("203.0.113.9");
    expect(botClientIp(req("10.0.0.2, 203.0.113.9"))).toBe("203.0.113.9");
    expect(botClientIp(req("khong-phai-ip, 203.0.113.9"))).toBe("203.0.113.9");
    expect(botClientIp(req(""))).toBe("10.9.9.9");
    expect(botClientIp(req("script"))).toBe("10.9.9.9");
  });

  it("bucket socket + tổng chặn flood kể cả đổi IP khách", () => {
    __resetBotRateLimitForTest();
    for (let i = 0; i < 20; i++) expect(botRateLimitOk("write-socket", "10.0.0.1", 1000 + i)).toBe(true);
    expect(botRateLimitOk("write-socket", "10.0.0.1", 2000)).toBe(false);
    for (let i = 0; i < 60; i++) expect(botRateLimitOk("write-global", "all", 1000 + i)).toBe(true);
    expect(botRateLimitOk("write-global", "all", 2000)).toBe(false);
  });

  it("body Bot 32KB parse sau rate-limit, route Bot trước parser 50MB", () => {
    const botPublic = read("server/bot-public.ts");
    expect(botPublic).toContain('express.json({ limit: "32kb" })');
    expect(botPublic).toContain('guard("write"), botJsonBody');
    const index = read("server/_core/index.ts");
    expect(index.indexOf("registerBotPublicRoutes(app)")).toBeLessThan(index.indexOf('express.json({ limit: "50mb" })'));
  });

  it("trần 3 nháp open/SĐT cộng chung mua+sửa, duplicate không tính thêm", async () => {
    const phone = nextPhone();
    const mk = (i: number) => createBotTicketDraft({
      idempotencyKey: `fix-cap-${uniq}-${i}`, customerName: "Khách Trần", customerPhone: phone,
      model: "iPhone 12", imei: "", fault: `Lỗi ${i}`, condition: "", templateId: "kiem-tra",
    });
    await mk(1); await mk(2);
    const third = await mk(3);
    expect((await mk(3)).duplicate).toBe(true); // retry không chạm trần
    await expect(mk(4)).rejects.toThrow(/3 yêu cầu chờ/);
    // Bỏ qua 1 nháp thì gửi tiếp được (không chặn oan)
    await cancelBotDraft({ draftId: third.draft.id, kind: "ticket" });
    expect((await mk(5)).duplicate).toBe(false);
  });

  it("nháp chờ quá 7 ngày hết hạn: ẩn khỏi xác nhận, không xóa lịch sử", async () => {
    const { draft } = await createBotTicketDraft({
      idempotencyKey: `fix-exp-${uniq}`, customerName: "Khách Hết Hạn", customerPhone: nextPhone(),
      model: "iPhone 11", imei: "", fault: "Pin chai", condition: "", templateId: "kiem-tra",
    });
    const state = await loadStoreState();
    const stored = (state.botTicketDrafts ?? []).find((d) => d.id === draft.id)!;
    stored.createdAt = Date.now() - BOT_DRAFT_EXPIRE_MS - 1000;
    await expect(confirmBotTicketDraft({ draftId: draft.id })).rejects.toThrow(/hết hạn chờ quá 7 ngày/);
    // Tạo nháp mới kích quét hết hạn: trạng thái expired, bản ghi còn nguyên
    await createBotTicketDraft({
      idempotencyKey: `fix-exp2-${uniq}`, customerName: "Khách Mới", customerPhone: nextPhone(),
      model: "iPhone 11", imei: "", fault: "Loa nhỏ", condition: "", templateId: "kiem-tra",
    });
    const after = await loadStoreState();
    expect((after.botTicketDrafts ?? []).find((d) => d.id === draft.id)?.status).toBe("expired");
  });

  it("hộp yêu cầu app chính phân trang 10 + Xem thêm, không render ngập", () => {
    const ui = read("components/customer-requests.tsx");
    expect(ui).toContain("const PAGE_SIZE = 10");
    expect(ui).toContain("customer-requests-more");
    expect(ui).toContain("Xem thêm yêu cầu");
    expect(ui).toContain("BOT_DRAFT_EXPIRE_MS");
  });
});

describe("Checker fix 26/12 — V1 giá đổi sau nháp", () => {
  it("giá tăng: thu giá cũ báo rõ, xác nhận giá hiện tại thu đúng; giá giảm cũng vậy", async () => {
    const sku = `FIX-V1-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Fix V1 ${uniq}`, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 40000, price: 100000, qty: 5,
    } as never);
    const setPrice = (price: number) => upsertProduct({
      id: product.id, name: product.name, kind: "phu_kien", sku, model: "", brand: "", color: "",
      imei: "", cost: 40000, price, qty: 5,
    } as never);
    const { draft } = await saveBotCartDraft({
      idempotencyKey: `fix-v1-${uniq}`, customerName: "Khách V1", customerPhone: nextPhone(),
      cartSessionId: `fix-cart-${uniq}`, items: [{ productId: product.id, sku, qty: 1 }],
    });
    await setPrice(150000);
    await expect(checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "tien_mat", paidAmount: 100000,
      idempotencyKey: `fix-pay-cu-${uniq}`, botDraftId: draft.id,
    })).rejects.toThrow(/Giá đã thay đổi.*100\.000đ.*150\.000đ/);
    const done = await checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "tien_mat", paidAmount: 150000,
      idempotencyKey: `fix-pay-moi-${uniq}`, botDraftId: draft.id,
    });
    expect(done.order.total).toBe(150000);

    const second = await saveBotCartDraft({
      idempotencyKey: `fix-v1b-${uniq}`, customerName: "Khách V1b", customerPhone: nextPhone(),
      cartSessionId: `fix-cart-b-${uniq}`, items: [{ productId: product.id, sku, qty: 1 }],
    });
    await setPrice(120000);
    await expect(checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "tien_mat", paidAmount: 150000,
      idempotencyKey: `fix-pay-cao-${uniq}`, botDraftId: second.draft.id,
    })).rejects.toThrow(/Giá đã thay đổi/);
    const done2 = await checkoutOrder({
      items: [{ productId: product.id, qty: 1 }], method: "chuyen_khoan", paidAmount: 120000,
      idempotencyKey: `fix-pay-thap-${uniq}`, botDraftId: second.draft.id,
    });
    expect(done2.order.total).toBe(120000);
  });

  it("thẻ yêu cầu hiện giá nháp vs hiện tại, xác nhận gửi giá hiện tại", () => {
    const ui = read("components/customer-requests.tsx");
    expect(ui).toContain("paidAmount: currentTotal");
    expect(ui).not.toContain("paidAmount: draft.total");
    expect(ui).toContain("Xác nhận thu đủ theo giá hiện tại");
    expect(ui).toContain("customer-order-price-changed-");
  });
});

describe("Checker fix 26/12 — V3 parser ảnh sâu + nhẹ", () => {
  it("PNG thật nhận; header+script, đuôi script, CRC sai, IDAT giả bị chặn", () => {
    expect(parseProductImage(realPng(4, 3), "image/png")).toEqual({ mimeType: "image/png", width: 4, height: 3 });
    const headerScript = Buffer.concat([realPng(800, 600).subarray(0, 33), Buffer.from("<script>alert(1)</script>".repeat(10))]);
    expect(() => parseProductImage(headerScript, "image/png")).toThrow(/Chỉ nhận ảnh/);
    expect(() => parseProductImage(Buffer.concat([realPng(4, 3), Buffer.from("<script>x</script>")]), "image/png")).toThrow(/Chỉ nhận ảnh/);
    const badCrc = Buffer.from(realPng(4, 3));
    badCrc[badCrc.length - 1] ^= 0xff;
    expect(() => parseProductImage(badCrc, "image/png")).toThrow(/Chỉ nhận ảnh/);
    const fakeIdat = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk("IHDR", (() => { const b = Buffer.alloc(13); b.writeUInt32BE(4, 0); b.writeUInt32BE(3, 4); b[8] = 8; b[9] = 6; return b; })()),
      pngChunk("IDAT", Buffer.from("khong-phai-zlib-that")),
      pngChunk("IEND", Buffer.alloc(0)),
    ]);
    expect(() => parseProductImage(fakeIdat, "image/png")).toThrow(/Chỉ nhận ảnh/);
    expect(() => parseProductImage(realPng(1600, 900), "image/png")).toThrow(/1200px/);
  });

  it("JPEG đủ cấu trúc nhận; header-only, cụt EOI, đuôi script bị chặn", () => {
    const jpg = structuralJpeg();
    expect(parseProductImage(jpg, "image/jpeg")).toEqual({ mimeType: "image/jpeg", width: 800, height: 600 });
    expect(() => parseProductImage(jpg.subarray(0, 40), "image/jpeg")).toThrow(/Chỉ nhận ảnh/);
    expect(() => parseProductImage(jpg.subarray(0, jpg.length - 2), "image/jpeg")).toThrow(/Chỉ nhận ảnh/);
    expect(() => parseProductImage(Buffer.concat([jpg, Buffer.from("<script>x</script>")]), "image/jpeg")).toThrow(/Chỉ nhận ảnh/);
  });

  it("WebP VP8L nhận; đuôi thừa và VP8X không chunk ảnh bị chặn", () => {
    expect(parseProductImage(webpVp8l(320, 240), "image/webp")).toEqual({ mimeType: "image/webp", width: 320, height: 240 });
    expect(() => parseProductImage(Buffer.concat([webpVp8l(320, 240), Buffer.from("x")]), "image/webp")).toThrow(/Chỉ nhận ảnh/);
    const vp8xData = Buffer.alloc(10);
    vp8xData[4] = 63; vp8xData[7] = 63;
    const chunk = Buffer.concat([Buffer.from("VP8X", "ascii"), Buffer.alloc(4), vp8xData]);
    chunk.writeUInt32LE(vp8xData.length, 4);
    const riff = Buffer.concat([Buffer.from("RIFF", "ascii"), Buffer.alloc(4), Buffer.from("WEBP", "ascii"), chunk]);
    riff.writeUInt32LE(riff.length - 8, 4);
    expect(() => parseProductImage(riff, "image/webp")).toThrow(/Chỉ nhận ảnh/);
  });

  it("nhẹ 1+3: catalog không quản tồn stock=null; qty cường lực trần 20", async () => {
    const state = await loadStoreState();
    for (const item of botCatalogFromState(state)) {
      if (["cuong_luc", "sim", "dich_vu"].includes(item.kind)) expect(item.stock).toBeNull();
      else expect(typeof item.stock).toBe("number");
    }
    const sku = `FIX-CL-${uniq}`.toUpperCase();
    const { product } = await upsertProduct({
      name: `Cường lực fix ${uniq}`, kind: "cuong_luc", sku, model: "iPhone 13", brand: "", color: "",
      imei: "", cost: 20000, price: 90000, qty: 0, type: "thuong",
    } as never);
    await expect(saveBotCartDraft({
      idempotencyKey: `fix-cl21-${uniq}`, customerName: "Khách CL", customerPhone: nextPhone(),
      cartSessionId: `fix-cl-${uniq}`, items: [{ productId: product.id, sku, qty: 21 }],
    })).rejects.toThrow(/tối đa 20/);
    const ok = await saveBotCartDraft({
      idempotencyKey: `fix-cl20-${uniq}`, customerName: "Khách CL", customerPhone: nextPhone(),
      cartSessionId: `fix-cl20-${uniq}`, items: [{ productId: product.id, sku, qty: 20 }],
    });
    expect(ok.draft.total).toBe(1800000);
  });

  it("nhẹ 4: lỗi quyền ADMIN/đăng nhập câu tiếng Việt ở tầng API", () => {
    const trpc = read("server/_core/trpc.ts");
    expect(trpc).toContain("Chỉ tài khoản ADMIN mới làm được việc này.");
    expect(trpc).not.toContain("ADMIN role required");
    expect(trpc).not.toContain("login required");
  });
});

describe("Checker fix 26/12 — trần tổng nháp open", () => {
  it("tổng open chạm 100 thì nháp mới bị chặn, bỏ qua 1 lại gửi được", async () => {
    const openCount = async () => {
      const state = await loadStoreState();
      return [...(state.botDrafts ?? []), ...(state.botTicketDrafts ?? [])]
        .filter((d) => d.status === "open").length;
    };
    let i = 0;
    while ((await openCount()) < 100) {
      i += 1;
      await createBotTicketDraft({
        idempotencyKey: `fix-total-${uniq}-${i}`, customerName: `Khách Tổng ${i}`,
        customerPhone: nextPhone(), model: "iPhone 12", imei: "", fault: "Pin chai",
        condition: "", templateId: "kiem-tra",
      });
    }
    await expect(createBotTicketDraft({
      idempotencyKey: `fix-total-over-${uniq}`, customerName: "Khách Thừa",
      customerPhone: nextPhone(), model: "iPhone 12", imei: "", fault: "Pin chai",
      condition: "", templateId: "kiem-tra",
    })).rejects.toThrow(/quá nhiều yêu cầu chờ/);
    const fresh = await loadStoreState();
    const oneOpen = (fresh.botTicketDrafts ?? []).find((d) => d.status === "open")!;
    await cancelBotDraft({ draftId: oneOpen.id, kind: "ticket" });
    const ok = await createBotTicketDraft({
      idempotencyKey: `fix-total-ok-${uniq}`, customerName: "Khách Lại Được",
      customerPhone: nextPhone(), model: "iPhone 12", imei: "", fault: "Pin chai",
      condition: "", templateId: "kiem-tra",
    });
    expect(ok.duplicate).toBe(false);
  }, 60_000);
});
