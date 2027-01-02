// Hồi quy vòng 8 (builder sửa NO-GO checker vòng 7, 01/01/2027):
// token dính dấu mới (X:2/Qorvane*3) thành SL lặng, loa hai tá
// rưỡi ×24 tên Ruoi, cụm năm từ cáp/dây/flex/nối/cụm/mạch phiếu
// tách 2 dòng. Ma trận dấu/token/hãng/model/loại khác nhau,
// assert qty + tổng tiền + số dòng + SKU ứng viên ở nhập/phiếu/
// mẫu phiếu/form/Excel, không whitelist dấu/token/thương hiệu.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({
  id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const ds = (products: any[]) => ({
  rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const parse = (products: any[], cmd: string, isAdmin = true) =>
  parseRobotCommand(cmd, { dataset: ds(products), isAdmin, period: { year: 2027, month: 1 } } as any) as any;
const tkt = (typed: string, prods: any[] = []) =>
  parse(prods, `tạo phiếu thay ${typed} cho anh Hùng gốc 215000 khách 450000`);
const imp = (typed: string, prods: any[] = []) => parse(prods, `nhập kho ${typed} gốc 215000`);
const formOf = (name: string, cand: any) => validateImportRow(
  { name, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
  [cand]) as any;
const excelOf = (name: string, cand: any) => buildExcelPreview(
  [["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"], [name, "Linh kiện", "", "1", "215000"]] as any, [cand] as any) as any;
const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;

const expectQty = (typed: string, qty: number, prods: any[] = []) => {
  const t = tkt(typed, prods);
  expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
  expect(t.draft.ticket.parts[0].qty, t.answer).toBe(qty);
  expect(t.draft.total, t.answer).toBe(450000 * qty);
  expect(t.draft.ticket.parts[0].name, t.answer).not.toMatch(/ruoi|rưỡi/i);
  const i = imp(typed, prods);
  expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
  expect(i.answer).toContain(`tổng tiền nhập ${vnd(215000 * qty)}`);
};

describe("vòng 8 họ 1: token dính dấu bất kỳ giữa loại + hãng/model không thành SL", () => {
  const SEPS = [":", "*", "#", "@", "~", "+", "=", "%", "&", "|", "^", "$", "!", "?", ";", "<", ">", "\\", "'", '"', "_", "-", ".", "/"];
  const TOKENS = ["Qorvane", "X", "Zantix", "Wexora"];
  const MODELS = [
    "Samsung A34", "Sony Xperia 10", "Oppo A58", "Realme C67",
    "Xiaomi 14", "iPhone 13", "Vivo Y36", "Redmi Note 13",
  ];
  it.each(SEPS.map((sep, i) => [sep, TOKENS[i % TOKENS.length], MODELS[i % MODELS.length]] as const))(
    "loa token dấu %s phiếu 1 dòng ×1 tổng 450.000đ + nhập 1 tổng 215.000đ",
    (sep, tok, model) => expectQty(`loa ${tok}${sep}3 ${model}`, 1),
  );
  it.each([
    "mic Qorvane*4 Oppo A58", "camera Zantix:5 iPhone 13", "rung Wexora#2 Xiaomi 14",
    "pin Qorvane*2 iPhone XS", "cáp loa X:3 Poco X6", "flex mic Zantix@4 Honor X9b",
    "loa Qorvane(3) Samsung A34", "mic Zantix[2] Oppo A58", "camera Wexora{4} Vivo Y36",
    "loa Qorvane*3 A34", "loa X:2 A58",
  ])("%s phiếu+nhập qty 1", (typed) => expectQty(typed, 1));
  it("ứng viên loa trần + token dấu: nhập hỏi SKU, phiếu chờ khớp, form/Excel đỏ nhắc SKU, mẫu phiếu không tự khớp", () => {
    const cand = product({ id: "LOA-A34", sku: "LOA-A34", name: "loa Samsung A34", model: "Samsung A34" });
    for (const typed of ["loa Qorvane*3 Samsung A34", "loa X:2 Samsung A34", "loa Zantix#4 Samsung A34"]) {
      const i = imp(typed, [cand]);
      expect(i.draft, i.answer).toBeNull();
      expect(i.answer).toContain("LOA-A34");
      const t = tkt(typed, [cand]);
      expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
      expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
      expect(t.draft.ticket.parts[0].where, t.answer).not.toBe("ngoài kho");
      expect(t.warnings.join(" ")).toContain("LOA-A34");
      const form = formOf(typed, cand);
      expect(form.checkStatus, JSON.stringify(form)).toBe("red");
      expect(form.errors.join(" ")).toContain("LOA-A34");
      const xl = excelOf(typed, cand);
      expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
      expect(JSON.stringify(xl.rows[0])).toContain("LOA-A34");
      expect(resolveRobotTicketTemplatePart(ds([cand]) as any,
        { device: "Samsung A34", name: typed })).toBeNull();
    }
  });
  it("đối chứng SL dấu đúng vị trí sau món/model vẫn là SL thật", () => {
    // *3 sau model: qty 3 hoặc chặn hỏi rõ, không lặng ×1.
    const i = imp("loa Samsung A34 *3");
    if (i.draft) {
      expect(i.draft.preview.importQty, i.answer).toBe(3);
      expect(i.answer).toContain("tổng tiền nhập 645.000đ");
    }
    const tp = tkt("loa Samsung A34 *3");
    if (tp.draft) expect(tp.draft.ticket.parts[0].qty, tp.answer).toBe(3);
    expectQty("loa Sony Xperia 10 x2", 2);
    const t = parse([], "nhập kho pin XS: 2, vốn 215000");
    expect(t.draft?.preview?.importQty, t.answer).toBe(2);
    expect(t.answer).toContain("tổng tiền nhập 430.000đ");
  });
});

describe("vòng 8 họ 2: tá/lố/chục/cặp/đôi rưỡi đúng qty + tổng, tên sạch", () => {
  it.each([
    ["loa hai tá rưỡi Samsung A34", 30], ["mic ba lố rưỡi Oppo A58", 42],
    ["camera một tá rưỡi iPhone 13", 18], ["rung tá rưỡi Xiaomi 14", 18],
    ["loa hai chục rưỡi Sony Xperia 10", 25], ["loa chục rưỡi Vivo Y36", 15],
    ["loa hai cặp rưỡi Realme C67", 5], ["loa cặp rưỡi Nokia G42", 3],
    ["loa đôi rưỡi Tecno Spark 20", 3], ["loa 2 tá rưỡi Samsung A34", 30],
    ["loa Qorvane hai tá rưỡi Samsung A34", 30], ["loa Samsung A34 hai tá rưỡi", 30],
    ["loa trong hai tá rưỡi Samsung A34", 30], ["cáp loa ba lố rưỡi Poco X6", 42],
    ["hai tá rưỡi loa Samsung A34", 30], ["tá rưỡi mic Oppo A58", 18],
  ] as const)("%s phiếu 1 dòng + nhập qty %i, tổng đúng", (typed, qty) => expectQty(typed, qty));
  it("nhãn SL/ngoặc tá rưỡi nhập đúng qty + tổng", () => {
    const i1 = parse([], "nhập kho loa Samsung A34 SL hai tá rưỡi gốc 215000");
    expect(i1.draft?.preview?.importQty, i1.answer).toBe(30);
    expect(i1.answer).toContain("tổng tiền nhập 6.450.000đ");
    const i2 = parse([], "nhập kho loa Samsung A34 (hai tá rưỡi) gốc 215000");
    expect(i2.draft?.preview?.importQty, i2.answer).toBe(30);
    const i3 = parse([], "nhập kho hai tá rưỡi loa Samsung A34 gốc 215000");
    expect(i3.draft?.preview?.importQty, i3.answer).toBe(30);
  });
  it("đối chứng bộ/cái rưỡi là SL lẻ chặn hỏi rõ, không lặng nguyên", () => {
    for (const typed of ["loa hai bộ rưỡi Samsung A34", "loa 2 cái rưỡi Samsung A34"]) {
      expect(tkt(typed).draft, typed).toBeNull();
      expect(imp(typed).draft, typed).toBeNull();
    }
  });
});

describe("vòng 8 họ 3: cụm ghép nhiều từ một dòng phiếu, hai món phẩy/và hai dòng", () => {
  it.each([
    "cáp nối dây flex loa", "cụm cáp nối dây loa", "dây cáp nối flex mic",
    "flex cáp nối dây loa", "cáp dây flex nối loa", "cụm dây cáp flex mic",
    "mạch cáp nối dây loa", "cáp nối flex dây mic",
    "cụm cáp nối dây flex loa", "cáp nối dây flex mạch mic",
    "dây cáp nối flex mạch loa", "cụm mạch cáp nối dây loa",
  ])("phiếu thay %s Samsung A34 một dòng ×1 tổng 450.000đ + nhập 1", (typed) =>
    expectQty(`${typed} Samsung A34`, 1));
  it.each([
    ["cáp nối dây flex loa hai cái Samsung A34", 2],
    ["cụm dây cáp flex mic ba cái Oppo A58", 3],
    ["cáp nối flex dây mic hai tá rưỡi Samsung A34", 30],
    ["mạch cáp nối dây loa hai tá Samsung A34", 24],
  ] as const)("%s một dòng qty %i tổng đúng", (typed, qty) => expectQty(typed, qty));
  it("cụm năm từ + token lạ + ứng viên loa trần nhất quán nhập/phiếu/form/Excel/mẫu", () => {
    const cand = product({ id: "LOA-A34", sku: "LOA-A34", name: "loa Samsung A34", model: "Samsung A34" });
    const typed = "cáp nối dây flex loa Qorvane Samsung A34";
    const i = imp(typed, [cand]);
    expect(i.draft, i.answer).toBeNull();
    expect(i.answer).toContain("LOA-A34");
    const t = tkt(typed, [cand]);
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].where, t.answer).not.toBe("ngoài kho");
    expect(t.warnings.join(" ")).toContain("LOA-A34");
    const form = formOf(typed, cand);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-A34");
    const xl = excelOf(typed, cand);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(JSON.stringify(xl.rows[0])).toContain("LOA-A34");
    expect(resolveRobotTicketTemplatePart(ds([cand]) as any,
      { device: "Samsung A34", name: typed })).toBeNull();
  });
  it("hai món ngăn phẩy/và vẫn hai dòng", () => {
    const a = parse([], "tạo phiếu thay cáp nối dây flex loa, mic Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(a.draft?.ticket?.parts?.length, a.answer).toBe(2);
    const b = parse([], "tạo phiếu thay cáp nối dây loa và mic Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(b.draft?.ticket?.parts?.length, b.answer).toBe(2);
  });
});
