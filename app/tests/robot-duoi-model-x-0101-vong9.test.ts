// Hồi quy vòng 9 (builder sửa NO-GO checker vòng 8, 01/01/2027):
// đuôi model X<số> cuối cụm món nhập kho thành SL lặng (Oppo Find
// X8 nhập 8 tổng 1.720.000đ tên cắt "loa Oppo Find", phiếu đúng
// ×1). Guard cấu trúc một implementation không whitelist model:
// hãng/series + XN, hãng + series lạ + XN, loại + token lạ/mã trần
// XN cuối cụm đều là đuôi model qty 1 tên đầy đủ mọi loại/hãng;
// SL thật sau model đầy đủ (x2/hai cái/2x/SL/lead) vẫn qty đúng.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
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
const parse = (products: any[], cmd: string, isAdmin = true) =>
  parseRobotCommand(cmd, { dataset: ds(products), isAdmin, period: { year: 2027, month: 1 } } as any) as any;
const tkt = (typed: string, prods: any[] = []) =>
  parse(prods, `tạo phiếu thay ${typed} cho anh Hùng gốc 215000 khách 450000`);
const imp = (typed: string, prods: any[] = []) =>
  parse(prods, `nhập kho ${typed} gốc 215000`);
const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;
const expectQtyName = (typed: string, qty: number, tail: string) => {
  const t = tkt(typed);
  expect(t.draft?.ticket?.parts?.length, t.answer).toBe(1);
  expect(t.draft.ticket.parts[0].qty, t.answer).toBe(qty);
  expect(t.draft.ticket.parts[0].name, t.answer).toContain(tail);
  expect(t.answer).toContain(`tổng dự kiến ${vnd(qty * 450000)}`);
  const i = imp(typed);
  expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
  expect(i.draft.preview.name, i.answer).toContain(tail);
  expect(i.answer).toContain(`tổng tiền nhập ${vnd(qty * 215000)}`);
};

describe("vòng 9: đuôi model X<số> mọi loại linh kiện — phiếu+nhập qty 1 tên đầy đủ", () => {
  it.each([
    "loa", "mic", "camera", "rung", "pin", "màn hình", "cáp loa",
    "flex mic", "vân tay", "kính lưng", "khay sim", "face id",
    "nút nguồn", "chân sạc", "wifi", "ron", "ic", "main", "khung",
    "anten", "flash", "vỏ", "cụm cáp nối dây flex loa",
  ])("%s Oppo Find X8 qty 1 tổng đúng tên giữ X8", (type) => {
    expectQtyName(`${type} Oppo Find X8`, 1, "X8");
  });
  it("ca checker nguyên văn camera Wexora–4 Oppo Find X8 nhập 1 không phải 8", () => {
    expectQtyName("camera Wexora–4 Oppo Find X8", 1, "Find X8");
    const i = imp("camera Wexora–4 Oppo Find X8");
    expect(i.draft.preview.name).toBe("camera Wexora_4 Oppo Find X8");
    expect(i.answer).not.toContain("1.720.000đ");
  });
});

describe("vòng 9: đuôi model mọi hãng/series/mã trần — không whitelist model", () => {
  it.each([
    ["loa Oppo Find X7", "X7"], ["loa Oppo Reno X8", "X8"],
    ["loa Huawei Mate X6", "X6"], ["loa Honor Magic X5", "X5"],
    ["loa Tecno Spark X7", "X7"], ["loa Infinix Hot X4", "X4"],
    ["loa Xiaomi Note X3", "X3"], ["loa Sony Xperia X1", "X1"],
    ["loa Asus Zenfone X9", "X9"], ["loa Sharp Aquos X8", "X8"],
    ["loa ZTE Blade X9", "X9"], ["loa Poco X6", "X6"],
    ["loa Honor X9", "X9"], ["loa Honor X9b", "X9"],
    ["mic Vivo X43", "X43"], ["mic Vivo X200", "X200"],
    ["loa Wiko X3", "X3"], ["loa Masstel X2", "X2"],
    ["loa LG Velvet X5", "X5"], ["loa Oppo Zorp X8", "X8"],
    ["loa Samsung Galaxy X2", "X2"], ["loa Nokia X20", "X20"],
    ["loa Find X8", "X8"], ["loa Zantix Find X8", "X8"],
    ["loa Qorvane X8", "X8"], ["camera Wexora X9", "X9"],
    ["loa X8", "X8"], ["mic X9", "X9"], ["camera X5", "X5"],
    ["rung X7", "X7"],
  ] as const)("%s phiếu+nhập qty 1 tên giữ đuôi model", (typed, tail) => {
    expectQtyName(typed, 1, tail);
  });
});

describe("vòng 9: SL thật sau model đầy đủ vẫn qty đúng, tên không mất đuôi", () => {
  it.each([
    ["loa Oppo Find X8 x2", 2], ["loa Oppo Find X8 hai cái", 2],
    ["loa Oppo Find X8 2 cái", 2], ["loa Oppo Find X8 2x", 2],
    ["loa Oppo Find X8 ba bộ", 3], ["loa Find X8 x2", 2],
    ["loa Qorvane X8 x2", 2], ["loa Samsung A34 x2", 2],
    ["loa Samsung A34 X2", 2], ["pin XS X2", 2],
    ["loa Oppo A58 x3", 3], ["loa Qorvane x2 Samsung A34", 2],
    ["mic trong x2 Samsung A34", 2],
    ["loa Qorvane hai cái Samsung A34", 2],
  ] as const)("%s qty %i phiếu+nhập tổng đúng", (typed, qty) => {
    expectQtyName(typed, qty, typed.includes("Find") ? "X8" : typed.includes("Qorvane X8") ? "X8" : "");
  });
  it("SL nhãn/lead sau/trước model Find X8 nhập qty 2 tên đầy đủ", () => {
    for (const cmd of [
      "nhập kho loa Oppo Find X8 SL 2 gốc 215000",
      "nhập kho 2 loa Oppo Find X8 gốc 215000",
      "nhập kho hai loa Oppo Find X8 gốc 215000",
      "nhập kho loa Oppo Find X8 Pro x2 gốc 215000",
    ]) {
      const i = parse([], cmd);
      expect(i.draft?.preview?.importQty, i.answer).toBe(2);
      expect(i.draft.preview.name, i.answer).toContain("Find X8");
      expect(i.answer).toContain("tổng tiền nhập 430.000đ");
    }
  });
  it("đối chứng phụ kiện/model chữ catalog: bao da x2, Honor Win có SKU x2, pin x2 có model máy", () => {
    const bao = imp("bao da Meridian Sol x2");
    expect(bao.draft?.preview?.importQty, bao.answer).toBe(2);
    const win = product({ id: "PIN-HNWIN", sku: "PIN-HNWIN", name: "pin Honor Win", model: "Honor Win", kind: "pin", qty: 99 });
    const wi = imp("pin Honor Win x2", [win]);
    expect(wi.draft?.preview?.importQty, wi.answer).toBe(2);
    expect(wi.draft.preview.sku).toBe("PIN-HNWIN");
    const pin2 = parse([], "tạo phiếu iPhone 13 Pro thay pin x2 khách 850k");
    expect(pin2.draft.ticket.parts[0].qty, pin2.answer).toBe(2);
  });
});

describe("vòng 9: ứng viên trần/exact đuôi model — không cộng tồn lặng, form/Excel đỏ nhắc SKU", () => {
  const candTran = product({ id: "LOA-FIND", sku: "LOA-FIND", name: "loa Oppo Find", model: "Oppo Find" });
  const candExact = product({ id: "LOA-FX8", sku: "LOA-FX8", name: "loa Oppo Find X8", model: "Oppo Find X8", qty: 99 });
  it("ứng viên loa Oppo Find trần: nhập nháp mới qty 1 tên đầy đủ không SKU trần, phiếu ngoài kho, form/Excel đỏ, mẫu không tự khớp", () => {
    const i = imp("loa Oppo Find X8", [candTran]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.name).toBe("loa Oppo Find X8");
    expect(i.draft.preview.sku ?? "").not.toBe("LOA-FIND");
    const t = tkt("loa Oppo Find X8", [candTran]);
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].sku, t.answer).not.toBe("LOA-FIND");
    const form: any = validateImportRow(
      { name: "loa Oppo Find X8", kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
      [candTran]);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-FIND");
    const xl: any = buildExcelPreview(
      [["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"], ["loa Oppo Find X8", "Linh kiện", "", "1", "215000"]] as any,
      [candTran] as any);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(JSON.stringify(xl.rows[0])).toContain("LOA-FIND");
    expect(resolveRobotTicketTemplatePart(ds([candTran]) as any,
      { device: "Oppo Find X8", name: "loa Oppo Find X8" })).toBeNull();
  });
  it("ứng viên exact loa Oppo Find X8: nhập đúng SKU qty 1, phiếu trong kho qty 1", () => {
    const i = imp("loa Oppo Find X8", [candExact]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.sku).toBe("LOA-FX8");
    const t = tkt("loa Oppo Find X8", [candExact]);
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].sku).toBe("LOA-FX8");
  });
});
