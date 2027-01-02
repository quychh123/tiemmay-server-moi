// Hồi quy vòng 27 — sửa NO-GO checker vòng 26: số lớn/ngữ pháp
// số mười nghìn/một trăm nghìn/mười trăm/một nghìn mười nhập
// qty 1 + một rừng, hedge gần tới/sắp tới/na ná/cỡ/không đạt/
// không chắc hẳn/có lẻ/dư dả/ngót nghét, phân bổ san đều/chia
// đôi/theo điểm bán/phân phối/cấp phát, đơn vị mẩu/trang/bản/
// đoạn dây, không phết/điểm năm. Hãng/token khác checker: mic
// Oppo Vexlora Wave exact MIC-VEXL, mic Realme Norvessa Lite
// vắng, cáp sạc Vexlinn, pinVexlora21. Một implementation cổng
// SL plain + nguyên văn validator, không whitelist.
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
  bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const parse = (p: any[], cmd: string, adm = true) =>
  parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const exact = product({ id: "MIC-VEXL", sku: "MIC-VEXL", name: "mic Oppo Vexlora Wave", model: "Oppo Vexlora Wave", qty: 5000 });
const cap = product({ id: "PK-CAPVEXL", sku: "PK-CAPVEXL", name: "cáp sạc Vexlinn", kind: "phu_kien", model: "Vexlinn", cost: 50000, price: 120000, qty: 100 });
const pin21 = product({ id: "PIN-IP21", sku: "PIN-IP21", name: "Pin iPhone 21", model: "iPhone 21", kind: "pin", qty: 6 });
const E = "mic Oppo Vexlora Wave";
const A = "mic Realme Norvessa Lite";
const imp = (t: string, p: any[] = []) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [], adm = true) =>
  parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = []) => parse(p, [
  "THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic",
  "Nguồn: ", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000",
].join("\n"));
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const formRed = (nm: string) => {
  const f: any = validateImportRow(
    { name: nm, kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-VEXL" } as any,
    [exact] as any);
  return f.checkStatus === "red";
};
const allBlocked = (s: string) => {
  expect(blocked(tpl(`${E} ${s}`, [exact])), `mẫu ${s}`).toBe(true);
  expect(blocked(tkt(`${E} ${s}`, [exact])), `phiếu ${s}`).toBe(true);
  expect(blocked(imp(`${E} ${s}`, [exact])), `nhập ${s}`).toBe(true);
  expect(blocked(imp(`${A} ${s}`)), `vắng ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán cáp sạc Vexlinn ${s}`)), `bán ${s}`).toBe(true);
  expect(formRed(`Mic Oppo Vexlora Wave ${s}`), `form ${s}`).toBe(true);
};

describe("vòng 27 họ 1: số lớn/ngữ pháp số + một rừng không lặng qty 1/10/100", () => {
  it.each([
    "mười nghìn cái", "một trăm nghìn cái", "mười trăm cái",
    "hai trăm trăm cái", "ba trăm trăm cái", "mười nghìn mười cái",
    "một triệu mười cái", "một nghìn lẻ mười cái", "hai mươi nghìn cái",
    "nghìn nghìn cái", "một rừng cái", "hai rừng cái",
  ])("mẫu+phiếu+nhập+vắng+bán+form %s chặn", (s) => allBlocked(s));
  it("một nghìn mười/hai nghìn lẻ năm/một nghìn cái nhập exact+vắng+bán chặn; phiếu/mẫu qty đúng; SALES chặn", () => {
    for (const s of ["một nghìn mười cái", "hai nghìn lẻ năm cái", "một nghìn cái"]) {
      expect(blocked(imp(`${E} ${s}`, [exact])), s).toBe(true);
      expect(blocked(imp(`${A} ${s}`)), s).toBe(true);
      expect(blocked(parse([cap], `bán cáp sạc Vexlinn ${s}`)), s).toBe(true);
    }
    expect(tpl(`${E} một nghìn mười cái`, [exact]).draft.ticket.parts[0].qty).toBe(1010);
    expect(tkt(`${E} một nghìn cái`, [exact]).draft.ticket.parts[0].qty).toBe(1000);
    const sales = tkt(`${E} mười nghìn cái`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});

describe("vòng 27 họ 2: hedge gần tới/cỡ/không đạt/có lẻ không lặng qty 2", () => {
  it.each([
    "gần tới hai cái", "sắp tới hai cái", "suýt tới hai cái", "na ná hai cái",
    "gần đạt hai cái", "sắp đạt hai cái", "chưa đạt hai cái", "cỡ hai cái",
    "không đạt hai cái", "không chắc hẳn hai cái", "chưa chắc chắn hai cái",
    "hầu như không hai cái", "chưa hẳn tới hai cái", "sắp sửa tới hai cái",
    "chưa đủ hẳn hai cái", "không hoàn toàn hai cái", "hai cái có lẻ",
    "hai cái dư dả", "hai cái ngót nghét", "hai cái gần đủ", "hai cái sắp đủ",
  ])("mẫu+phiếu+nhập+vắng+bán+form %s chặn", (s) => allBlocked(s));
  it("SALES cỡ/không đạt chặn không lộ giá gốc; vỏn vẹn/duy nhất mẫu qty 2, nhập vắng chặn tên không dính", () => {
    for (const s of ["cỡ hai cái", "không đạt hai cái"]) {
      const sales = tkt(`${E} ${s}`, [exact], false);
      expect(blocked(sales), s).toBe(true);
      expect(sales.answer).not.toContain("215.000");
    }
    expect(tpl(`${E} vỏn vẹn hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} duy nhất hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(blocked(imp(`${A} vỏn vẹn hai cái`))).toBe(true);
    expect(blocked(imp(`${A} hai cái dư dả`))).toBe(true);
  });
});

describe("vòng 27 họ 3: phân bổ san đều/chia đôi/theo điểm bán/phân phối không lặng qty một SKU", () => {
  it.each([
    "san đều hai cái", "chia đôi hai cái", "hai cái san đều",
    "theo điểm bán hai cái", "theo khu vực hai cái", "theo chi nhánh hai cái",
    "phân phối hai cái", "cấp phát hai cái", "điều phối hai cái",
  ])("mẫu+phiếu+nhập+vắng+bán+form %s chặn", (s) => allBlocked(s));
});

describe("vòng 27 họ 4: đơn vị mẩu/trang/bản/đoạn dây không lặng qty 1", () => {
  it.each([
    "2 mẩu", "hai mẩu", "2 trang", "2 bản", "hai bản", "2 đoạn dây",
    "2 khúc dây", "2 lát cắt", "2 phiến mỏng", "2 tảng đá",
    "2 giọt nước", "2 nhánh cây", "2 cọng dây",
  ])("mẫu+phiếu+nhập+vắng+bán+form %s chặn", (s) => allBlocked(s));
});

describe("vòng 27 họ 5: không phết/điểm năm không lặng qty 5", () => {
  it.each(["không phết năm cái", "không điểm năm cái", "chẳng phết năm cái", "ko điểm năm cái"])(
    "mẫu+phiếu+nhập+vắng+bán+form %s chặn", (s) => allBlocked(s));
});

describe("vòng 27 guard exact + Excel + pin dính + ngoài kho + không ghi trước xác nhận", () => {
  it("chục rưỡi/nửa chục/chín mươi/hai trăm mười/hai miếng/mỗi loại qty đúng, SKU/tổng đúng", () => {
    expect(imp(`${E} chục rưỡi`, [exact]).draft.preview.importQty).toBe(15);
    expect(tpl(`${E} nửa chục`, [exact]).draft.ticket.parts[0].qty).toBe(5);
    expect(tkt(`${E} chín mươi cái`, [exact]).draft.ticket.parts[0].qty).toBe(90);
    const t210 = tkt(`${E} hai trăm mười cái`, [exact]);
    expect(t210.draft.ticket.parts[0].qty).toBe(210);
    expect(t210.draft.ticket.parts[0].sku).toBe("MIC-VEXL");
    expect(imp(`${E} hai miếng`, [exact]).draft.preview.importQty).toBe(2);
    expect(tpl(`${E} mỗi loại hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} hai cái mỗi loại`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} giảm hai trăm nghìn hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt(`${E} 128 GB hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
  });
  it("Excel tiêu đề + SL dạng vòng 27 đỏ kèm SKU, ô 2 vàng thiếu Giá khách vẫn nhập", () => {
    const xl: any = buildExcelPreview([
      ["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Mic Oppo Vexlora Wave", "Linh kiện", "MIC-VEXL", "mười nghìn", "215000", ""],
      ["Mic Oppo Vexlora Wave", "Linh kiện", "MIC-VEXL", "gần tới hai", "215000", ""],
      ["Mic Oppo Vexlora Wave", "Linh kiện", "MIC-VEXL", "san đều hai", "215000", ""],
      ["Mic Oppo Vexlora Wave", "Linh kiện", "MIC-VEXL", "cỡ hai", "215000", ""],
      ["Mic Oppo Vexlora Wave mười nghìn cái", "Linh kiện", "MIC-VEXL", "2", "215000", ""],
      ["pinVexlora21", "Linh kiện", "", "2", "215000", ""],
      ["Mic Oppo Vexlora Wave", "Linh kiện", "MIC-VEXL", "2", "215000", ""],
    ] as any, [exact, pin21] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus))
      .toEqual(["red", "red", "red", "red", "red", "red", "yellow"]);
  });
  it("pin dính model cổng ứng viên + resolver null; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinVexlora21", [pin21]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP21");
    const form: any = validateImportRow(
      { name: "pinVexlora21", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
      [pin21] as any);
    expect(form.checkStatus).toBe("red");
    expect(resolveRobotTicketTemplatePart(ds([pin21]) as any, { name: "pinVexlora21" })).toBeNull();
    const out = tkt("màn hình Realme Norvessa Lite");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]);
    const before = JSON.stringify(data);
    parseRobotCommand(`nhập kho ${E} chục rưỡi gốc 215000`,
      { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Vexlinn 2 cái",
      { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
});
