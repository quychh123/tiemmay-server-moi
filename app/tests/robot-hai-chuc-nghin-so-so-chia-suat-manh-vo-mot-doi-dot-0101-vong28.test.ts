// Hồi quy vòng 28 — NO-GO checker vòng 27: chục+nghìn/ngàn/tá
// (hai chục nghìn qty 20), hedge sơ sơ/qua loa/mấp mé/thiếu chút,
// chia suất/tổ/lượt, đơn vị+danh từ 2 mảnh vỡ/suất ăn/nắm tay,
// một đồi (đồi≠đôi) + đợt. Hãng/token khác checker: mic Honor
// Zelvora Prime exact MIC-ZELV, mic Tecno Norvane Wave vắng, cáp
// sạc Zelvinn, pinZelvora22.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";
const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const imp = (t: string, p: any[] = []) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = []) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "", "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic", "Nguồn: ", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const exact = product({ id: "MIC-ZELV", sku: "MIC-ZELV", name: "mic Honor Zelvora Prime", model: "Honor Zelvora Prime", qty: 5000 });
const cap = product({ id: "PK-CAPZELV", sku: "PK-CAPZELV", name: "cáp sạc Zelvinn", kind: "phu_kien", model: "Zelvinn", cost: 50000, price: 120000, qty: 100 });
const pin22 = product({ id: "PIN-IP22", sku: "PIN-IP22", name: "Pin iPhone 22", model: "iPhone 22", kind: "pin", qty: 6 });
const blocked = (r: any) => !r.draft || r.ok === false || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "") || r.draft?.preview?.checkStatus === "red" || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const formRed = (nm: string) => { const f: any = validateImportRow({ name: nm, kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-ZELV" } as any, [exact] as any); return f.checkStatus === "red"; };
const allPaths = (s: string) => {
  expect(blocked(tpl(`mic Honor Zelvora Prime ${s}`, [exact])), `mẫu ${s}`).toBe(true);
  expect(blocked(tkt(`mic Honor Zelvora Prime ${s}`, [exact])), `phiếu ${s}`).toBe(true);
  expect(blocked(imp(`mic Honor Zelvora Prime ${s}`, [exact])), `nhập exact ${s}`).toBe(true);
  expect(blocked(imp(`mic Tecno Norvane Wave ${s}`)), `nhập vắng ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán cáp sạc Zelvinn ${s}`)), `bán ${s}`).toBe(true);
  expect(formRed(`Mic Honor Zelvora Prime ${s}`), `form ${s}`).toBe(true);
};

describe("vòng 28 họ 1: chục hệ số nhân trước nghìn/ngàn/tá chặn mọi đường", () => {
  it.each(["hai chục nghìn cái", "ba chục nghìn cái", "năm chục ngàn cái", "một chục nghìn cái", "chục nghìn cái", "chục ngàn cái", "hai chục tá cái", "chục tá cái", "hai chục trăm cái", "hai tá nghìn cái", "hai chục đôi cái", "hai chục cặp cái"])("%s", allPaths);
  it("SALES hai chục ngàn chặn không lộ giá gốc", () => {
    const sales = tkt("mic Honor Zelvora Prime hai chục ngàn cái", [exact], false);
    expect(blocked(sales)).toBe(true); expect(sales.answer).not.toContain("215.000");
  });
});
describe("vòng 28 họ 2: hedge sơ/qua/mấp mé/chút chặn mọi đường", () => {
  it.each(["sơ sơ hai cái", "qua loa hai cái", "tương đối hai cái", "mấp mé hai cái", "ngấp nghé hai cái", "thiếu chút hai cái", "dư chút hai cái", "hòm hòm hai cái", "vừa vừa hai cái", "sơ qua hai cái", "sơ lược hai cái", "qua quýt hai cái", "đại thể hai cái", "sơ sài hai cái", "hai cái sơ sơ", "hai cái qua loa", "hai cái ngấp nghé", "hai cái lưng chừng"])("%s", allPaths);
  it("SALES sơ sơ chặn không lộ giá gốc", () => {
    const sales = tkt("mic Honor Zelvora Prime sơ sơ hai cái", [exact], false);
    expect(blocked(sales)).toBe(true); expect(sales.answer).not.toContain("215.000");
  });
});
describe("vòng 28 họ 3: chia + bên chặn mọi đường", () => {
  it.each(["chia suất hai cái", "chia tổ hai cái", "chia lượt hai cái", "chia ca hai cái", "chia nơi hai cái", "chia vùng hai cái", "chia quầy hai cái", "chia nhóm hai cái", "hai cái chia suất", "hai cái chia tổ"])("%s", allPaths);
});
describe("vòng 28 họ 4: đơn vị + danh từ theo sau chặn mọi đường", () => {
  it.each(["2 mảnh vỡ", "2 mảnh giấy", "2 vụn bánh", "2 vệt sơn", "2 mảng tường", "2 khoảnh đất", "2 thửa ruộng", "2 suất ăn", "2 khẩu phần", "2 bước chân", "2 vốc tay", "2 ôm củi", "2 gánh nước", "2 nắm tay"])("%s", allPaths);
  it("hai nắm tay + SALES chặn tên không dính không lộ giá gốc", () => {
    expect(blocked(tpl("mic Honor Zelvora Prime hai nắm tay", [exact]))).toBe(true);
    expect(blocked(imp("mic Tecno Norvane Wave hai nắm tay"))).toBe(true);
    const sales = tkt("mic Honor Zelvora Prime 2 nắm tay", [exact], false);
    expect(blocked(sales)).toBe(true); expect(sales.answer).not.toContain("215.000");
  });
});
describe("vòng 28 họ 5: đồi≠đôi + đợt nguyên văn chặn mọi đường", () => {
  it.each(["một đồi cái", "hai đồi cái", "một đồi", "hai đợt cái", "ba đợt cái", "hai đợt hàng"])("%s", allPaths);
  it("SALES một đồi chặn không lộ giá gốc", () => {
    const sales = tkt("mic Honor Zelvora Prime một đồi cái", [exact], false);
    expect(blocked(sales)).toBe(true); expect(sales.answer).not.toContain("215.000");
  });
});
describe("vòng 28 đối chứng dương + Excel + pin dính + ngoài kho", () => {
  it("số exact chục rưỡi/nửa chục/chín mươi/hai trăm mười/hai miếng/mỗi loại qty đúng; giảm giá không chặn oan", () => {
    expect(imp("mic Honor Zelvora Prime chục rưỡi", [exact]).draft.preview.importQty).toBe(15);
    expect(tpl("mic Honor Zelvora Prime nửa chục", [exact]).draft.ticket.parts[0].qty).toBe(5);
    expect(tkt("mic Honor Zelvora Prime chín mươi cái", [exact]).draft.ticket.parts[0].qty).toBe(90);
    expect(tkt("mic Honor Zelvora Prime hai trăm mười cái", [exact]).draft.ticket.parts[0].qty).toBe(210);
    expect(imp("mic Honor Zelvora Prime hai miếng", [exact]).draft.preview.importQty).toBe(2);
    expect(tpl("mic Honor Zelvora Prime mỗi loại hai cái", [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Honor Zelvora Prime hai cái mỗi loại", [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(blocked(tpl("mic Honor Zelvora Prime mười nghìn cái", [exact]))).toBe(true);
    expect(blocked(tpl("mic Honor Zelvora Prime cỡ hai cái", [exact]))).toBe(true);
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinZelvora22", [pin22]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP22");
    const form: any = validateImportRow({ name: "pinZelvora22", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [pin22] as any);
    expect(form.checkStatus).toBe("red");
    expect(resolveRobotTicketTemplatePart(ds([pin22]) as any, { name: "pinZelvora22" })).toBeNull();
    const out = tkt("màn hình Tecno Norvane Wave");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]); const before = JSON.stringify(data);
    parseRobotCommand("nhập kho mic Honor Zelvora Prime chục rưỡi gốc 215000", { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Zelvinn 2 cái", { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel tiêu đề + SL dạng mới đỏ kèm SKU; ô 2 vàng thiếu Giá khách vẫn nhập", () => {
    const xl: any = buildExcelPreview([["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "sơ sơ hai", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "hai chục nghìn", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "chia suất hai", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "2 mảnh vỡ", "215000", ""],
      ["pinZelvora22", "Linh kiện", "", "2", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "2", "215000", ""]] as any, [exact, pin22] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual(["red", "red", "red", "red", "red", "yellow"]);
  });
});
