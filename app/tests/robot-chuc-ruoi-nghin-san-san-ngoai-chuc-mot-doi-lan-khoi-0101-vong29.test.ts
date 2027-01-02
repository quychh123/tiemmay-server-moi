// Hồi quy builder vòng 29 — sửa NO-GO checker vòng 28: hệ số
// rưỡi+nghìn + chục/tá lẻ N, hedge sàn sàn/nửa vời/lèo tèo/kha
// khá/xêm xêm/lưng lửng/thường thường/bình bình/phân tán, ngoài/
// trong + chục/tá + chia/san/theo + tá/chục, đội/đối/đơi≠đôi +
// tam/lục/thập, đơn vị làn khói/chấm đen/vụ/keo + cuối cùng/đầu
// tiên. Hãng/token khác checker: mic Honor Zelvora Prime exact
// MIC-ZELV, mic Tecno Norvane Wave vắng, cáp sạc Zelvinn,
// pinZelvora22. Một implementation cổng SL dùng chung mẫu +
// phiếu + nhập exact/vắng + bán/SALES + form/Excel, không
// whitelist hãng/token/model; số exact chục rưỡi/nửa chục/chín
// mươi/hai trăm mười/hai miếng giữ qty đúng.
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
  expect(blocked(tpl(`mic Honor Zelvora Prime ${s}`, [exact])), `tpl ${s}`).toBe(true);
  expect(blocked(tkt(`mic Honor Zelvora Prime ${s}`, [exact])), `tkt ${s}`).toBe(true);
  expect(blocked(imp(`mic Honor Zelvora Prime ${s}`, [exact])), `imp ${s}`).toBe(true);
  expect(blocked(imp(`mic Tecno Norvane Wave ${s}`)), `vang ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán cáp sạc Zelvinn ${s}`)), `ban ${s}`).toBe(true);
  expect(formRed(`Mic Honor Zelvora Prime ${s}`), `form ${s}`).toBe(true);
};

describe("vòng 29 họ 1: hệ số rưỡi+nghìn + chục/tá lẻ N chặn mọi đường + form đỏ", () => {
  it.each([
    "chục rưỡi nghìn cái", "chục rưỡi ngàn cái", "lố rưỡi nghìn cái", "cặp rưỡi nghìn cái",
    "đôi rưỡi nghìn cái", "tá rưỡi nghìn cái", "hai chục rưỡi nghìn cái", "chục rưỡi trăm cái",
    "chục lẻ một cái", "chục lẻ hai cái", "chục lẻ ba cái", "chục lẻ năm cái",
    "tá lẻ một cái", "lố lẻ hai cái", "đôi lẻ một cái", "cặp lẻ ba cái", "chục lẻ một", "tá lẻ hai",
  ])("%s", (s) => allPaths(s));
});
describe("vòng 29 họ 2: hedge sàn sàn/nửa vời/lèo tèo chặn mọi đường + SALES", () => {
  it.each([
    "sàn sàn hai cái", "nửa vời hai cái", "sàn sàn ba cái", "nửa vời ba cái", "hai cái nửa vời",
    "ba cái sàn sàn", "lèo tèo hai cái", "kha khá hai cái", "xêm xêm hai cái", "lưng lửng hai cái",
    "thường thường hai cái", "bình bình hai cái", "phân tán hai cái", "rải ra hai cái",
    "hai cái lèo tèo", "hai cái kha khá", "hai cái xêm xêm", "hai cái lưng lửng",
    "rải rác hai cái", "lơ mơ hai cái", "mơ hồ hai cái", "chênh chênh hai cái", "nhỉnh nhỉnh hai cái",
  ])("%s", (s) => allPaths(s));
  it("SALES sàn sàn/nửa vời chặn không lộ giá gốc", () => {
    for (const s of ["sàn sàn hai cái", "nửa vời hai cái"]) {
      const sales = tkt(`mic Honor Zelvora Prime ${s}`, [exact], false);
      expect(blocked(sales), s).toBe(true);
      expect(sales.answer).not.toContain("215.000");
    }
  });
});
describe("vòng 29 họ 3: ngoài/trong chục-tá + chia/san/theo tá-chục chặn mọi đường", () => {
  it.each([
    "ngoài hai chục cái", "trong hai chục cái", "ngoài hai tá cái", "trong hai tá cái",
    "ngoài ba chục cái", "trong ba chục cái", "trong hai cái", "ngoài hai cái", "trong hai tá",
    "chia suất hai tá cái", "chia tổ hai chục cái", "chia suất hai chục cái", "san đều hai tá cái",
    "theo điểm bán hai tá cái", "chia đều hai tá cái", "chia ca hai tá cái", "theo quầy hai chục cái",
    "từng tổ hai tá cái", "phân phối hai tá cái", "hai tá cái chia suất", "hai chục cái san đều",
  ])("%s", (s) => allPaths(s));
});
describe("vòng 29 họ 4: đội/đối/đơi≠đôi + tam/lục/thập chặn mọi đường + SALES", () => {
  it.each([
    "một đội cái", "hai đội cái", "ba đội cái", "một đối cái", "hai đối cái", "ba đối cái",
    "hai đơi cái", "một đội", "hai đội", "tam cái", "lục cái", "hai lục cái", "thập cái", "thập",
  ])("%s", (s) => allPaths(s));
  it("SALES một đội chặn không lộ giá gốc", () => {
    const sales = tkt("mic Honor Zelvora Prime một đội cái", [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});
describe("vòng 29 họ 5: đơn vị làn khói/chấm đen/vụ/keo + cuối cùng chặn mọi đường", () => {
  it.each([
    "2 làn khói", "2 làn sương", "hai làn khói", "2 chấm đen", "2 chấm trắng", "2 chấm đỏ",
    "hai chấm đen", "một vụ cái", "hai vụ cái", "ba vụ cái", "một vụ hàng", "một keo cái",
    "hai keo cái", "hai cái cuối cùng", "ba cái cuối cùng", "hai cái đầu tiên", "một cơn cái",
  ])("%s", (s) => allPaths(s));
});
describe("vòng 29 đối chứng dương: exact giữ qty, guard thuộc tính/model/giảm giá", () => {
  it("chục rưỡi 15/nửa chục 5/chín mươi 90/hai trăm mười 210/hai miếng 2/mỗi loại 2", () => {
    expect(imp("mic Honor Zelvora Prime chục rưỡi", [exact]).draft.preview.importQty).toBe(15);
    expect(tpl("mic Honor Zelvora Prime nửa chục", [exact]).draft.ticket.parts[0].qty).toBe(5);
    expect(tkt("mic Honor Zelvora Prime chín mươi cái", [exact]).draft.ticket.parts[0].qty).toBe(90);
    expect(tkt("mic Honor Zelvora Prime hai trăm mười cái", [exact]).draft.ticket.parts[0].qty).toBe(210);
    expect(imp("mic Honor Zelvora Prime hai miếng", [exact]).draft.preview.importQty).toBe(2);
    expect(tpl("mic Honor Zelvora Prime mỗi loại hai cái", [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt("mic Honor Zelvora Prime một trăm lẻ một cái", [exact]).draft.ticket.parts[0].qty).toBe(101);
    expect(tkt("mic Honor Zelvora Prime tứ cái", [exact]).draft.ticket.parts[0].qty).toBe(4);
    expect(imp("mic Honor Zelvora Prime một đôi cái", [exact]).draft.preview.importQty).toBe(2);
    expect(imp("mic Honor Zelvora Prime hai tá cái", [exact]).draft.preview.importQty).toBe(24);
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinZelvora22", [pin22]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP22");
    expect(resolveRobotTicketTemplatePart(ds([pin22]) as any, { name: "pinZelvora22" })).toBeNull();
    const out = tkt("màn hình Tecno Norvane Wave");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]); const before = JSON.stringify(data);
    parseRobotCommand("nhập kho mic Honor Zelvora Prime chục rưỡi gốc 215000", { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Zelvinn 2 cái", { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel tiêu đề headerLine 4 + SL dạng mới đỏ kèm SKU, ô 2 vàng thiếu Giá khách", () => {
    const xl: any = buildExcelPreview([["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "sàn sàn hai", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "ngoài hai chục", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "một đội", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "tam", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "chục rưỡi nghìn", "215000", ""],
      ["pinZelvora22", "Linh kiện", "", "2", "215000", ""],
      ["Mic Honor Zelvora Prime", "Linh kiện", "MIC-ZELV", "2", "215000", ""]] as any, [exact, pin22] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual(["red", "red", "red", "red", "red", "red", "yellow"]);
  });
});
