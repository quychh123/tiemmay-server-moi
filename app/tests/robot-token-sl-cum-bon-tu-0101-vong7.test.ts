// Hồi quy vòng 7 (builder sửa NO-GO checker vòng 6, 01/01/2027):
// token XN/Nx × hãng/model khác Samsung nhân qty lặng, SL chữ sau
// loại + token lạ/thuộc tính qty 1 lặng, tá/lố không nhân 12, cụm
// bốn từ phiếu tách 2 dòng, form/Excel cụm+X vàng lặng. Ma trận
// hãng/model/loại/token, assert qty + tổng tiền + SKU ứng viên ở
// nhập/phiếu/mẫu phiếu/form/Excel, không whitelist token mới.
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

const MODELS = [
  "Samsung A34", "Sony Xperia 10", "Oppo A58", "Vivo Y36", "Xiaomi 14",
  "Redmi Note 13", "Realme C67", "Nokia G42", "Tecno Spark 20", "Infinix Hot 40",
  "Honor X9b", "iPhone 13", "Poco X6", "Huawei Nova 12", "Motorola G84",
  "OnePlus Nord 4", "Nothing Phone 2", "Asus ROG 8", "Google Pixel 9a",
];

describe("vòng 7 họ 1: token XN/Nx × 19 hãng/model không thành SL", () => {
  it.each(MODELS)("loa X4 %s phiếu ×1 tổng 450.000đ + nhập 1 tổng 215.000đ", (model) => {
    const t = tkt(`loa X4 ${model}`);
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    const i = imp(`loa X4 ${model}`);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.answer).toContain("tổng tiền nhập 215.000đ");
  });
  it.each([
    ["mic X9 Oppo A58"], ["camera X5 iPhone 13"], ["rung 3X Xiaomi 14"],
    ["vân tay X4 Vivo Y36"], ["nút nguồn X4 Sony Xperia 10"], ["màn hình 2X Redmi Note 13"],
    ["chân sạc 3X Realme C67"], ["khay sim X5 Nokia G42"], ["face id X2 iPhone 13"],
    ["cáp loa X4 Poco X6"], ["flex mic 2X Honor X9b"], ["loa 2X Sony Xperia 10"],
    ["loa X4 13"], ["pin X9 11"], ["loa X4 X6"], ["loa 2X 13"],
  ])("%s phiếu+nhập qty 1", (typed) => {
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
  });
  it.each(["Qorvane.3", "Wexora.5", "Qorvane--3", "X.2", "X,2", "Qorvane/3", "Qorvane,3"])(
    "token dấu %s × model khác Samsung phiếu+nhập qty 1", (tok) => {
      for (const model of ["Sony Xperia 10", "Oppo A58", "Redmi Note 13"]) {
        const t = tkt(`loa ${tok} ${model}`);
        expect(t.draft?.ticket?.parts?.[0]?.qty, `${tok} ${model}: ${t.answer}`).toBe(1);
        const i = imp(`loa ${tok} ${model}`);
        expect(i.draft?.preview?.importQty, `${tok} ${model}: ${i.answer}`).toBe(1);
        expect(i.answer).toContain("tổng tiền nhập 215.000đ");
      }
    });
  it("đối chứng x2 đúng vị trí SL sau model mọi hãng phiếu+nhập qty 2 tổng đúng", () => {
    for (const model of MODELS) {
      const t = tkt(`loa ${model} x2`);
      expect(t.draft?.ticket?.parts?.[0]?.qty, `${model}: ${t.answer}`).toBe(2);
      expect(t.draft.total, `${model}: ${t.answer}`).toBe(900000);
      const i = imp(`loa ${model} x2`);
      expect(i.draft?.preview?.importQty, `${model}: ${i.answer}`).toBe(2);
      expect(i.answer).toContain("tổng tiền nhập 430.000đ");
    }
    expect(tkt("hai loa X2 Sony Xperia 10").draft.ticket.parts[0].qty).toBe(2);
    expect(tkt("loa x2 Samsung A34").draft.ticket.parts[0].qty).toBe(1);
  });
});

describe("vòng 7 họ 2: SL chữ sau loại + token/thuộc tính/model, tá/lố nhân 12", () => {
  it.each([
    ["loa Qorvane hai cái Samsung A34", 2], ["loa Qorvane ba bộ Samsung A34", 3],
    ["camera Wexora hai cái Oppo A58", 2], ["mic Zantix hai cái Samsung A34", 2],
    ["loa X2 ba bộ Samsung A34", 3], ["cáp loa Qorvane hai bộ Samsung A34", 2],
    ["flex mic Qorvane hai cái Samsung A34", 2], ["mic trong hai cái Samsung A34", 2],
    ["mic ngoài hai cái Samsung A34", 2], ["camera trong hai cái Samsung A34", 2],
    ["mic trong Qorvane hai cái Samsung A34", 2], ["loa Qorvane trong hai cái Samsung A34", 2],
    ["camera sau Qorvane hai cái Samsung A34", 2], ["loa Qorvane hai Sony Xperia 10", 2],
    ["loa Qorvane 2 cái Sony Xperia 10", 2], ["loa Samsung A34 hai cái", 2],
    ["loa Sony Xperia 10 hai cái", 2], ["loa Redmi Note 13 hai cái", 2],
    ["loa hai tá Samsung A34", 24], ["loa ba lố Samsung A34", 36],
    ["loa Qorvane hai tá Samsung A34", 24], ["loa Qorvane hai chục Samsung A34", 20],
    ["mic Zantix ba lố Oppo A58", 36], ["cáp nối dây loa hai cái Samsung A34", 2],
    ["cáp nối dây loa Qorvane hai cái Samsung A34", 2],
  ] as const)("%s phiếu+nhập qty %i tổng đúng, tên không dính số chữ", (typed, qty) => {
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(qty);
    expect(t.draft.total, t.answer).toBe(qty * 450000);
    expect(t.draft.ticket.parts[0].name).not.toMatch(/\bHai\b|\bBa\b|\bTa\b|\bLo\b/);
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
    expect(i.answer).toContain(`tổng tiền nhập ${vnd(qty * 215000)}`);
  });
  it("ứng viên loa trần + SL chữ sau token: phiếu chờ khớp nhắc SKU qty đúng, nhập hỏi SKU", () => {
    const cand = product({ id: "LOA-A34", sku: "LOA-A34", name: "loa Samsung A34", model: "Samsung A34" });
    const t = tkt("loa Qorvane hai cái Samsung A34", [cand]);
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].where, t.answer).not.toBe("ngoài kho");
    expect(t.warnings.join(" ")).toContain("LOA-A34");
    const i = imp("loa Qorvane hai cái Samsung A34", [cand]);
    expect(i.draft, i.answer).toBeNull();
    expect(i.answer).toContain("LOA-A34");
    const t2 = tkt("loa hai cái Samsung A34", [cand]);
    expect(t2.draft.ticket.parts[0].sku, t2.answer).toBe("LOA-A34");
    expect(t2.draft.ticket.parts[0].qty, t2.answer).toBe(2);
  });
  it("đối chứng khách Hai/Bảy + cáp hai đầu không thành SL", () => {
    expect(parse([], "tạo phiếu thay loa hai cái Samsung A34 cho anh Hai gốc 215000 khách 450000")
      .draft.ticket.parts[0].qty).toBe(2);
    expect(parse([], "tạo phiếu thay loa ba bộ Samsung A34 cho chị Bảy gốc 215000 khách 450000")
      .draft.ticket.parts[0].qty).toBe(3);
    const t = tkt("cáp hai đầu Samsung A34");
    if (t.draft) expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
  });
});

describe("vòng 7 họ 3: cụm bốn từ một dòng phiếu", () => {
  it.each([
    "cáp nối dây loa", "dây cáp flex mic", "cáp flex dây loa", "dây nối flex mic",
    "cáp dây nối loa", "flex dây cáp mic", "cụm cáp nối loa", "dây flex cáp loa",
    "cáp nối flex loa",
  ])("phiếu thay %s Samsung A34 một dòng ×1 + nhập 1", (typed) => {
    const t = tkt(`${typed} Samsung A34`);
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    const i = imp(`${typed} Samsung A34`);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
  });
  it("ma trận đầu × hai token giữa × X loa/mic: phiếu một dòng (64 kiểm)", () => {
    const heads = ["cáp", "dây", "flex", "cụm", "bẹ", "mạch", "vỉ", "bo"];
    const mids: Array<[string, string]> = [["nối", "dây"], ["cáp", "flex"], ["dây", "nối"], ["flex", "cáp"]];
    let checks = 0;
    for (const head of heads) for (const [m1, m2] of mids) for (const x of ["loa", "mic"]) {
      const typed = `${head} ${m1} ${m2} ${x} Samsung A34`;
      const t = tkt(typed);
      expect(t.draft?.ticket?.parts?.length, `${typed}: ${t.answer}`).toBe(1);
      expect(t.draft.ticket.parts[0].qty, `${typed}: ${t.answer}`).toBe(1);
      checks++;
    }
    expect(checks).toBe(64);
  });
  it("cụm bốn từ + token lạ + ứng viên loa trần: nhập hỏi, phiếu chờ khớp, form/Excel đỏ nhắc SKU", () => {
    const cand = product({ id: "LOA-A34", sku: "LOA-A34", name: "loa Samsung A34", model: "Samsung A34" });
    const typed = "cáp nối dây loa Wexora Samsung A34";
    const i = imp(typed, [cand]);
    expect(i.draft, i.answer).toBeNull();
    expect(i.answer).toContain("LOA-A34");
    const t = tkt(typed, [cand]);
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].where, t.answer).not.toBe("ngoài kho");
    expect(t.warnings.join(" ")).toContain("LOA-A34");
    const form = formOf(typed, cand);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-A34");
    const xl = excelOf(typed, cand);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(JSON.stringify(xl.rows[0])).toContain("LOA-A34");
  });
  it("đối chứng hai món ngăn phẩy/và vẫn hai dòng", () => {
    expect(parse([], "tạo phiếu thay cáp loa, mic Samsung A34 cho anh Hùng gốc 215000 khách 450000")
      .draft.ticket.parts.length).toBe(2);
    expect(parse([], "tạo phiếu thay loa và mic Samsung A34 cho anh Hùng gốc 215000 khách 450000")
      .draft.ticket.parts.length).toBe(2);
  });
});

describe("vòng 7 họ 4: form/Excel cụm+X+token lạ đỏ nhắc ứng viên trần, nhất quán 5 đường", () => {
  it.each([
    ["cụm bẹ", "bẹ", "BE-A34"], ["cụm mạch", "mạch", "MACH-A34"], ["cụm vỉ", "vỉ", "VI-A34"],
    ["cụm bo", "bo", "BO-A34"], ["cụm flex", "flex", "FLEX-A34"], ["cụm cáp", "cáp", "CAP-A34"],
    ["cụm dây", "dây", "DAY-A34"],
  ] as const)("%s Wexora kho %s trần: nhập/phiếu/mẫu/form/Excel nhắc %s", (typed, candHead, sku) => {
    const cand = product({ id: sku, sku, name: `${candHead} Samsung A34`, model: "Samsung A34" });
    const name = `${typed} Wexora Samsung A34`;
    const i = imp(name, [cand]);
    expect(i.draft, i.answer).toBeNull();
    expect(i.answer).toContain(sku);
    const t = tkt(name, [cand]);
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].where, t.answer).not.toBe("ngoài kho");
    expect(t.warnings.join(" ")).toContain(sku);
    const mau: any = resolveRobotTicketTemplatePart(ds([cand]) as any,
      { device: "Samsung A34", name });
    expect(mau, JSON.stringify(mau)).toBeNull();
    const form = formOf(name, cand);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain(sku);
    const xl = excelOf(name, cand);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(JSON.stringify(xl.rows[0])).toContain(sku);
  });
  it("ma trận đầu1 × đầu2 form đỏ nhắc SKU đầu2 trần (64 kiểm) + Excel chéo đầu", () => {
    const heads: Array<[string, string]> = [
      ["cáp", "CAP"], ["dây", "DAY"], ["flex", "FLEX"], ["cụm", "CUM"],
      ["bẹ", "BE"], ["mạch", "MACH"], ["vỉ", "VI"], ["bo", "BO"],
    ];
    let checks = 0;
    for (const [h1] of heads) for (const [h2, skuHead] of heads) {
      const sku = `${skuHead}-A34`;
      const cand = product({ id: sku, sku, name: `${h2} Samsung A34`, model: "Samsung A34" });
      const form = formOf(`${h1} ${h2} Wexora Samsung A34`, cand);
      expect(form.checkStatus, `${h1} ${h2}: ${JSON.stringify(form)}`).toBe("red");
      expect(form.errors.join(" "), `${h1} ${h2}`).toContain(sku);
      checks++;
    }
    expect(checks).toBe(64);
    for (const [h1, h2, sku] of [
      ["cáp", "nối flex", "FLEX-A34"], ["dây", "cáp flex", "FLEX-A34"],
      ["cụm", "cáp nối", "CAP-A34"],
    ] as const) {
      const candHead = sku.startsWith("FLEX") ? "flex" : "cáp";
      const cand = product({ id: sku, sku, name: `${candHead} Samsung A34`, model: "Samsung A34" });
      const form = formOf(`${h1} ${h2} Wexora Samsung A34`, cand);
      expect(form.checkStatus, `${h1} ${h2}: ${JSON.stringify(form)}`).toBe("red");
      expect(form.errors.join(" ")).toContain(sku);
      const xl = excelOf(`${h1} ${h2} Wexora Samsung A34`, cand);
      expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
      expect(JSON.stringify(xl.rows[0])).toContain(sku);
    }
  });
  it("đối chứng cụm+X không ứng viên nhập vàng/phiếu ngoài kho, ứng viên khác model không hỏi oan", () => {
    const i = imp("cụm bẹ Wexora Samsung A34");
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.checkStatus).toBe("yellow");
    const t = tkt("cụm bẹ Wexora Samsung A34");
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
    const candOther = product({ id: "BE-A58", sku: "BE-A58", name: "bẹ Oppo A58", model: "Oppo A58" });
    const form = formOf("cụm bẹ Wexora Samsung A34", candOther);
    expect(form.checkStatus, JSON.stringify(form)).not.toBe("red");
  });
  it("xN cuối tên phụ kiện dài + Nx sau pin/model lạ giữ đường cũ, không chèn SL giữa tên", () => {
    const prods = [
      product({ id: "de", sku: "DE-SAC", name: "Đế sạc Lumen Trail", kind: "phu_kien", cost: 50000, price: 120000, qty: 9 }),
      product({ id: "but", sku: "BUT", name: "Bút cảm ứng Brevano", kind: "phu_kien", cost: 30000, price: 80000, qty: 9 }),
      product({ id: "pinb", sku: "PIN-BRAVIK", name: "Pin Nerathis Bravik", kind: "pin", model: "Nerathis Bravik", cost: 260000, price: 450000 }),
      product({ id: "mayb", sku: "M-BRAVIK", name: "Nerathis Bravik 128GB đen", kind: "may_android", model: "Nerathis Bravik", color: "đen", imei: "860000000007801", cost: 4200000, price: 6000000, qty: 1 }),
    ];
    const a = parse(prods, "bán đế sạc Lumen Trail x2");
    expect(a.ok, a.answer).toBe(true);
    expect(a.draft.items[0]).toMatchObject({ sku: "DE-SAC", qty: 2 });
    expect(a.draft.total).toBe(240000);
    const b = parse(prods, "bán bút cảm ứng Brevano x2 trả đủ");
    expect(b.ok, b.answer).toBe(true);
    expect(b.draft.items[0]).toMatchObject({ sku: "BUT", qty: 2 });
    expect(b.draft.total).toBe(160000);
    const c = parse(prods, "tạo phiếu thay pin Nerathis Bravik 2x");
    expect(c.ok).toBe(false);
    expect(c.draft).toBeNull();
  });
});
