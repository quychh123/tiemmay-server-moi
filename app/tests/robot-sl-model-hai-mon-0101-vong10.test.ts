// Hồi quy vòng 10 (builder sửa NO-GO checker vòng 9, 02/01/2027):
// (1) SL x2 chữ thường sau hãng+series/model chữ lặng qty 1 tên
// dính x2 (loa LG Wing x2 nhập 1) — chỉ đuôi model khi catalog/
// detectModel có bằng chứng, SL có bằng chứng đọc qty đúng tên
// sạch, còn lại chặn hỏi rõ draft null không đoán; XN hoa là đuôi
// model giữ nguyên vòng 9. (2) Hai món hai model trộn/gộp tên
// (phiếu loa Samsung A34, mic Oppo A58 -> "Mic A58 Samsung Galaxy
// A34"; nhập kho hai món một nháp tên gộp) — chặn hỏi tách
// phiếu/lệnh, hai món cùng model trên phiếu giữ hai dòng.
import { describe, expect, it } from "vitest";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";

const product = (o: any) => ({
  id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "",
  color: "", imei: "", cost: 100000, price: 200000, qty: 3,
  status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const ds = (products: any[]) => ({
  rev: 1, storeId: "clone", storeName: "Clone",
  bank: { bin: "", account: "", name: "" }, products, orders: [],
  tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const parse = (products: any[], cmd: string) =>
  parseRobotCommand(cmd, { dataset: ds(products), isAdmin: true, period: { year: 2027, month: 1 } } as any) as any;
const imp = (typed: string, prods: any[] = []) => parse(prods, `nhập kho ${typed} gốc 215000`);
const tkt = (typed: string, prods: any[] = []) =>
  parse(prods, `tạo phiếu thay ${typed} cho anh Hùng gốc 215000 khách 450000`);

describe("vòng 10 họ 1: hãng+chữ+x2 thường không bằng chứng — chặn hỏi rõ phiếu+nhập", () => {
  it.each([
    "loa LG Wing x2", "loa Oppo Reno x2", "loa Samsung Galaxy x2",
    "loa Honor Magic x2", "loa Sony Xperia x2", "loa Motorola Razr x2",
    "loa Asus Zenfone x2", "loa OnePlus Nord x2", "loa Tecno Camon x2",
    "loa LG Velvet x2",
    // 9 series chữ khám phá checker vòng 9 + ca mơ hồ vòng 9 cũ.
    "loa Samsung Galaxy Note x2", "loa Sharp Aquos x2", "loa ZTE Axon x2",
    "loa Realme Narzo x2", "loa Infinix Note x2", "loa Itel Vision x2",
    "loa Wiko View x2", "loa Masstel Tab x2", "loa Oppo Find x2",
    "pin Honor Win x2", "loa Oppo Zorp x2", "loa Qorvane x2",
    "loa LG Wing x3", "mic Sony Xperia x3",
  ])("%s draft null, câu hỏi nêu hai cách hiểu", (typed) => {
    for (const r of [imp(typed), tkt(typed)]) {
      expect(r.draft, r.answer).toBeNull();
      expect(r.ok, r.answer).toBe(false);
      expect(r.answer).toMatch(/đuôi model hay số lượng/);
      expect(r.answer).toMatch(/chưa tạo nháp/);
    }
  });
});

describe("vòng 10 họ 1: có bằng chứng catalog/detectModel — SL đúng qty tên sạch; đuôi hoa giữ nguyên", () => {
  it("catalog mang trọn cụm không xN: x2 là SL qty 2 tổng 430.000đ tên sạch đúng SKU", () => {
    const wing = product({ id: "LOA-WING", sku: "LOA-WING", name: "loa LG Wing", model: "LG Wing" });
    const i = imp("loa LG Wing x2", [wing]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(2);
    expect(i.draft.preview.name).toBe("loa LG Wing");
    expect(i.draft.preview.sku).toBe("LOA-WING");
    expect(i.answer).toContain("tổng tiền nhập 430.000đ");
    const reno = product({ id: "LOA-RENO", sku: "LOA-RENO", name: "loa Oppo Reno", model: "Oppo Reno" });
    const r = imp("loa Oppo Reno x2", [reno]);
    expect(r.draft?.preview?.importQty, r.answer).toBe(2);
    expect(r.draft.preview.name).toBe("loa Oppo Reno");
    expect(r.draft.preview.sku).toBe("LOA-RENO");
    const win = product({ id: "PIN-HNWIN", sku: "PIN-HNWIN", name: "pin Honor Win", model: "Honor Win", kind: "pin", qty: 99 });
    const w = imp("pin Honor Win x2", [win]);
    expect(w.draft?.preview?.importQty, w.answer).toBe(2);
    expect(w.draft.preview.sku).toBe("PIN-HNWIN");
    const t = tkt("loa LG Wing x2", [wing]);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].name).not.toMatch(/x2/i);
  });
  it("catalog mang đúng cụm+xN: đuôi model thật qty 1 đúng SKU; XN hoa qty 1 tên đầy đủ", () => {
    const renoX2 = product({ id: "LOA-RENOX2", sku: "LOA-RENOX2", name: "loa Oppo Reno X2", model: "Oppo Reno X2" });
    const i = imp("loa Oppo Reno x2", [renoX2]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.sku).toBe("LOA-RENOX2");
    for (const typed of ["loa Samsung Galaxy X2", "loa LG Velvet X5", "loa Oppo Find X8", "loa Masstel X2"]) {
      const r = imp(typed);
      expect(r.draft?.preview?.importQty, r.answer).toBe(1);
      expect(r.draft.preview.name).toBe(typed);
      expect(r.answer).toContain("tổng tiền nhập 215.000đ");
    }
  });
  it("SL rõ giữ nguyên: x2 cái, x2 trước hãng, bao da tên dài, Find X8 x2", () => {
    expect(imp("loa LG Wing x2 cái").draft?.preview?.importQty).toBe(2);
    expect(imp("loa Qorvane x2 Samsung A34").draft?.preview?.importQty).toBe(2);
    expect(imp("bao da Meridian Sol x2").draft?.preview?.importQty).toBe(2);
    const f = imp("loa Oppo Find X8 x2");
    expect(f.draft?.preview?.importQty, f.answer).toBe(2);
    expect(f.draft.preview.name).toContain("Find X8");
    expect(f.answer).toContain("tổng tiền nhập 430.000đ");
  });
});

describe("vòng 10 họ 2: hai món hai model — chặn hỏi tách phiếu/lệnh, không trộn/gộp/nuốt", () => {
  it.each([
    "tạo phiếu thay loa Samsung A34, mic Oppo A58 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu thay loa Samsung A34 và mic Oppo A58 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu thay loa Oppo Find X8 gốc 215000 khách 450000, mic Samsung A34 gốc 100000 khách 200000 cho anh Hùng",
    "tạo phiếu thay loa iPhone 13, mic Samsung A34 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu thay loa Samsung A34 mic Oppo A58 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu Samsung A34 thay loa Oppo A58 cho anh Hùng gốc 215000 khách 450000",
  ])("phiếu hai model chặn: %s", (cmd) => {
    const r = parse([], cmd);
    expect(r.draft, r.answer).toBeNull();
    expect(r.ok, r.answer).toBe(false);
    expect(r.answer).toMatch(/hai model|tách thành hai phiếu/);
  });
  it.each([
    "nhập kho loa Oppo Find X8, mic Samsung A34 gốc 215000",
    "nhập kho loa Oppo Find X8 và mic Samsung A34 gốc 215000",
    "nhập kho loa Samsung A34, mic Samsung A34 gốc 215000",
    "nhập kho loa Samsung A34 mic Samsung A34 gốc 215000",
    "nhập kho loa Oppo Find X8 gốc 215000, mic Samsung A34 gốc 100000",
  ])("nhập hai món chặn: %s", (cmd) => {
    const r = parse([], cmd);
    expect(r.draft, r.answer).toBeNull();
    expect(r.ok, r.answer).toBe(false);
    expect(r.answer).toMatch(/hai món|tách mỗi món/);
  });
  it("hai món cùng model trên phiếu giữ hai dòng đúng tên; một món ghép nhập 1", () => {
    const t = parse([], "tạo phiếu thay loa Samsung A34, mic Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(2);
    expect(t.draft.ticket.parts.map((p: any) => p.name)).toEqual([
      "Loa Samsung Galaxy A34", "Mic Samsung Galaxy A34",
    ]);
    const t2 = parse([], "tạo phiếu thay loa và mic Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(t2.draft?.ticket?.parts?.length, t2.answer).toBe(2);
    for (const p of t2.draft.ticket.parts) expect(p.name).toContain("Samsung Galaxy A34");
    const i = imp("cụm cáp nối dây flex loa Oppo Find X8");
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.name).toContain("Find X8");
  });
});
