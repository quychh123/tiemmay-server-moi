// Hồi quy vòng 11 (builder sửa NO-GO checker vòng 10, 02/01/2027):
// (1) Nx/XN+đơn vị sau hãng+series chữ lặng qty 1 tên dính
// (Reno 2x, Reno X2 cái) — nhất quán xN: bằng chứng catalog/
// detectModel/đơn vị thì qty đúng tên sạch đúng SKU, không thì
// chặn; XN hoa+đơn vị chặn hỏi rõ trừ catalog đúng cụm+XN.
// (2) Catalog trần + XN hoa thành SL cộng tồn SKU trần (Kite X7
// nhập 7 vào LOA-KITE) — hoa là đuôi model, catalog trần là
// ứng viên đỏ nhắc SKU hỏi chọn, qty 1 tên đầy đủ; xN thường +
// catalog trần vẫn SL đúng SKU. (3) Hai món/hai model lọt cổng
// khi model đầu chữ+x2/series lạ XN (Wing x2 + mic A34 trộn
// tên, Kite X7 hai món gộp tên) — cổng cấu trúc mọi vị trí.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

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
const bare = (sku: string, name: string, model: string) =>
  product({ id: sku, sku, name, model });

describe("vòng 11 họ 1: Nx không bằng chứng — chặn phiếu+nhập, không qty 1 tên dính", () => {
  it.each([
    "loa Oppo Reno 2x", "loa Oppo Reno 3x", "loa LG Wing 2x",
    "loa Oppo Kite 3x", "loa Samsung Orbit 2x", "loa Qorvane 2x",
    "mic Huawei Nova 4x", "loa Tecno Phantom 2x",
  ])("%s draft null hai đường", (typed) => {
    for (const r of [imp(typed), tkt(typed)]) {
      expect(r.draft, r.answer).toBeNull();
      expect(r.ok, r.answer).toBe(false);
      expect(r.answer).toMatch(/đuôi model hay số lượng/);
      expect(r.answer).toMatch(/chưa tạo nháp/);
    }
  });
  it("Nx + đơn vị là SL rõ: qty đúng tổng đúng tên sạch", () => {
    const i = imp("loa Oppo Reno 2x cái");
    expect(i.draft?.preview?.importQty, i.answer).toBe(2);
    expect(i.draft.preview.name).toBe("loa Oppo Reno");
    expect(i.answer).toContain("tổng tiền nhập 430.000đ");
    const q = imp("loa Qorvane 3x chiếc");
    expect(q.draft?.preview?.importQty, q.answer).toBe(3);
    expect(q.draft.preview.name).not.toMatch(/3x/i);
    expect(q.answer).toContain("tổng tiền nhập 645.000đ");
    const t = tkt("loa LG Wing 2x cái");
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].name).not.toMatch(/2x/i);
  });
  it("Nx + catalog trần trọn cụm: qty đúng tên sạch đúng SKU tồn sau đúng", () => {
    const cases = [
      ["loa Oppo Reno 2x", bare("LOA-RENO", "loa Oppo Reno", "Oppo Reno"), 2, "LOA-RENO", "430.000đ"],
      ["loa LG Wing 2x", bare("LOA-WING", "loa LG Wing", "LG Wing"), 2, "LOA-WING", "430.000đ"],
      ["loa Oppo Kite 3x", bare("LOA-KITE", "loa Oppo Kite", "Oppo Kite"), 3, "LOA-KITE", "645.000đ"],
      ["loa Samsung Orbit 2x", bare("LOA-ORBIT", "loa Samsung Orbit", "Samsung Orbit"), 2, "LOA-ORBIT", "430.000đ"],
      ["loa Qorvane 2x", bare("LOA-QORVANE", "loa Qorvane", "Qorvane"), 2, "LOA-QORVANE", "430.000đ"],
    ] as const;
    for (const [typed, prod, qty, sku, total] of cases) {
      const i = imp(typed, [prod]);
      expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
      expect(i.draft.preview.sku, i.answer).toBe(sku);
      expect(i.draft.preview.name, i.answer).not.toMatch(/\d+x/i);
      expect(i.draft.preview.afterQty, i.answer).toBe(3 + qty);
      expect(i.answer).toContain(`tổng tiền nhập ${total}`);
    }
    const wing = bare("LOA-WING", "loa LG Wing", "LG Wing");
    const t = tkt("loa LG Wing 2x", [wing]);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].name).not.toMatch(/2x/i);
  });
});

describe("vòng 11 họ 1: XN hoa + đơn vị — chặn hỏi rõ, catalog đúng cụm+XN qty 1", () => {
  it.each([
    "loa Oppo Reno X2 cái", "loa Oppo Kite X7 cái",
    "loa Oppo Find X8 cái", "mic Vivo X43 cái",
    "loa LG Wing X2 chiếc", "loa Qorvane X8 cái",
  ])("%s draft null, không nhân qty theo số đuôi", (typed) => {
    for (const r of [imp(typed), tkt(typed)]) {
      expect(r.draft, r.answer).toBeNull();
      expect(r.ok, r.answer).toBe(false);
      expect(r.answer).toMatch(/đuôi model hay số lượng/);
    }
  });
  it("catalog đúng cụm+XN + đơn vị: qty 1 đúng SKU tên đầy đủ", () => {
    const exact = bare("LOA-RENOX2", "loa Oppo Reno X2", "Oppo Reno X2");
    const i = imp("loa Oppo Reno X2 cái", [exact]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.sku, i.answer).toBe("LOA-RENOX2");
    expect(i.draft.preview.name, i.answer).toContain("Reno X2");
    expect(i.answer).toContain("tổng tiền nhập 215.000đ");
  });
});

describe("vòng 11 họ 2: catalog trần + XN hoa — ứng viên đỏ hỏi chọn, không cộng SKU trần", () => {
  it.each([
    ["loa Oppo Kite X7", bare("LOA-KITE", "loa Oppo Kite", "Oppo Kite"), "LOA-KITE"],
    ["loa Oppo Kite X3", bare("LOA-KITE", "loa Oppo Kite", "Oppo Kite"), "LOA-KITE"],
    ["loa Samsung Orbit X2", bare("LOA-ORBIT", "loa Samsung Orbit", "Samsung Orbit"), "LOA-ORBIT"],
    ["loa LG Wing X2", bare("LOA-WING", "loa LG Wing", "LG Wing"), "LOA-WING"],
    ["loa Qorvane X8", bare("LOA-QORVANE", "loa Qorvane", "Qorvane"), "LOA-QORVANE"],
    ["loa Oppo Find X8", bare("LOA-FIND", "loa Oppo Find", "Oppo Find"), "LOA-FIND"],
  ] as const)("%s nhập qty 1 tên đầy đủ đỏ nhắc %s, phiếu không cộng trần", (typed, prod, sku) => {
    const i = imp(typed, [prod]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.name, i.answer).toBe(typed);
    expect(i.draft.preview.sku ?? "", i.answer).not.toBe(sku);
    expect(i.draft.preview.checkStatus, i.answer).toBe("red");
    expect(i.draft.preview.errors.join(" ")).toContain(sku);
    expect(i.answer).toContain("tổng tiền nhập 215.000đ");
    const t = tkt(typed, [prod]);
    if (t.draft) {
      expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
      expect(t.draft.ticket.parts[0].sku ?? "", t.answer).not.toBe(sku);
    }
    const form: any = validateImportRow(
      { name: typed, kind: "linh_kien", sku: "", importQty: 2, cost: 215000, price: null, skuAutoGenerate: true } as any,
      [prod]);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain(sku);
    const xl: any = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"], [typed, "Linh kiện", "", "2", "215000"]] as any,
      [prod] as any);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(JSON.stringify(xl.rows[0])).toContain(sku);
  });
  it("đối chứng: xN thường + catalog trần là SL đúng SKU; exact XN qty 1 đúng SKU", () => {
    const kite = bare("LOA-KITE", "loa Oppo Kite", "Oppo Kite");
    const i = imp("loa Oppo Kite x3", [kite]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(3);
    expect(i.draft.preview.sku, i.answer).toBe("LOA-KITE");
    expect(i.draft.preview.name, i.answer).toBe("loa Oppo Kite");
    expect(i.draft.preview.afterQty, i.answer).toBe(6);
    expect(i.answer).toContain("tổng tiền nhập 645.000đ");
    const exact = bare("LOA-KITEX7", "loa Oppo Kite X7", "Oppo Kite X7");
    const e = imp("loa Oppo Kite X7", [exact]);
    expect(e.draft?.preview?.importQty, e.answer).toBe(1);
    expect(e.draft.preview.sku, e.answer).toBe("LOA-KITEX7");
  });
});

describe("vòng 11 đối chứng phụ kiện tên dài: xN sau món là SL đúng SKU", () => {
  it("bán khay đựng Tavish Rune x2 / chân đế Tavish Rune x2 qty 2 đúng SKU", () => {
    const khay = product({ id: "PK-KHAY", sku: "PK-KHAY", name: "Khay đựng Tavish Rune", kind: "phu_kien", qty: 9 });
    const r = parse([khay], "bán khay đựng Tavish Rune x2");
    expect(r.ok, r.answer).toBe(true);
    expect(r.draft.items[0]).toMatchObject({ sku: "PK-KHAY", qty: 2 });
    const de = product({ id: "PK-CHANDE", sku: "PK-CHANDE", name: "Chân đế Tavish Rune", kind: "phu_kien", qty: 9 });
    const r2 = parse([de], "bán chân đế Tavish Rune x2");
    expect(r2.ok, r2.answer).toBe(true);
    expect(r2.draft.items[0]).toMatchObject({ sku: "PK-CHANDE", qty: 2 });
  });
});

describe("vòng 11 họ 3: hai món/hai model chữ+xN, series lạ XN mọi vị trí/dấu ngăn", () => {
  it.each([
    "tạo phiếu thay loa LG Wing x2, mic Samsung A34 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu thay mic Samsung A34, loa LG Wing x2 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu thay loa Oppo Kite X7, mic Samsung A34 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu thay loa Oppo Kite X7; mic Oppo A58 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu Samsung A34 thay loa Oppo Kite X7 cho anh Hùng gốc 215000 khách 450000",
    "tạo phiếu thay loa Oppo Reno 2x, mic Samsung A34 cho anh Hùng gốc 215000 khách 450000",
  ])("phiếu hai model chặn: %s", (cmd) => {
    const r = parse([], cmd);
    expect(r.draft, r.answer).toBeNull();
    expect(r.ok, r.answer).toBe(false);
    expect(r.answer).toMatch(/hai model|tách thành hai phiếu/);
  });
  it.each([
    "nhập kho loa Oppo Kite X7, mic Oppo Kite X7 gốc 215000",
    "nhập kho loa Oppo Kite X7; mic Oppo Kite X7 gốc 215000",
    "nhập kho loa Oppo Kite X7 / mic Oppo Kite X7 gốc 215000",
    "nhập kho loa Oppo Kite X7 + mic Oppo Kite X7 gốc 215000",
    "nhập kho loa Oppo Kite X7 và mic Oppo Kite X7 gốc 215000",
    "nhập kho loa Oppo Kite X7\nmic Oppo Kite X7 gốc 215000",
    "nhập kho loa LG Wing X2, mic LG Wing X2 gốc 215000",
    "nhập kho loa Oppo Reno 2x, mic Oppo Reno 2x gốc 215000",
    "nhập kho loa LG Wing x2, mic Samsung A34 gốc 215000",
  ])("nhập hai món chặn: %s", (cmd) => {
    const r = parse([], cmd);
    expect(r.draft, r.answer).toBeNull();
    expect(r.ok, r.answer).toBe(false);
    expect(r.answer).toMatch(/hai món|tách mỗi món/);
  });
  it("series con giao token máy chính không chặn oan: chân sạc Xiaomi Redmi Note 13 một dòng", () => {
    const r = parse([], "tạo phiếu thay chân sạc Xiaomi Redmi Note 13 cho anh Hùng gốc 215000 khách 450000");
    expect(r.draft?.ticket?.parts?.length, r.answer).toBe(1);
  });
  it("hai món cùng model series lạ trên phiếu: hai dòng đúng tên hoặc chặn, không trộn", () => {
    const r = parse([], "tạo phiếu thay loa Oppo Kite X7, mic Oppo Kite X7 cho anh Hùng gốc 215000 khách 450000");
    if (r.draft) {
      expect(r.draft.ticket.parts.length, r.answer).toBe(2);
      for (const p of r.draft.ticket.parts) {
        expect(p.name, r.answer).toMatch(/Kite X7/);
        expect(p.name, r.answer).not.toMatch(/Samsung|A34/);
      }
    }
  });
});
