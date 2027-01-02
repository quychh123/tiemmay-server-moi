// Hồi quy vòng 31 — sửa NO-GO checker vòng 30: Hán-Việt nhị/ngũ/
// thất/bát/cửu + tá/chục mẫu qty 1, vị trí đuôi ở giữa/bên trái/
// phía trước/trên cùng mẫu+nhập qty 2 + nhập vắng tên dính giá,
// lượng từ nhiều/vài/mấy/bao nhiêu/nghe nói/cứ mỗi + số, đơn vị
// đo/thời gian lít/phút/giây/ngày/kg/ml/cm mẫu qty 1, phép tính/
// gạch nối 2+3/hai-cái mẫu qty 1, hộp sữa/thêm/không hai tá/kép
// nhập+bán. Hãng/token khác checker: mic Tecno Qelvora Ultra
// exact MIC-QELV, mic Infinix Norqane Wave vắng, cáp sạc Qelvinn,
// pinQelvora26. Fail-safe chặn/chờ/red/warn-chặn đạt; lặng sai
// qty/tổng/tên/SKU FAIL. Guard chục rưỡi/nửa tá/hai miếng/128 GB/
// giảm giá/bao nhiêu hỏi giá giữ nguyên.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";
const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const exact = product({ id: "MIC-QELV", sku: "MIC-QELV", name: "mic Tecno Qelvora Ultra", model: "Tecno Qelvora Ultra", qty: 5000 });
const cap = product({ id: "PK-CAPQELV", sku: "PK-CAPQELV", name: "cáp sạc Qelvinn", kind: "phu_kien", model: "Qelvinn", cost: 50000, price: 120000, qty: 100 });
const pin26 = product({ id: "PIN-IP26", sku: "PIN-IP26", name: "Pin iPhone 26", model: "iPhone 26", kind: "pin", qty: 6 });
const imp = (t: string, p: any[] = [exact]) => parse(p, `nhập kho ${t} gốc 215000`);
const impV = (t: string) => parse([], `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [exact], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = [exact]) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "", "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic", "Nguồn: ", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const ban = (t: string) => parse([cap], `bán cáp sạc Qelvinn ${t}`);
const blocked = (r: any) => !r.draft || r.ok === false || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "") || r.draft?.preview?.checkStatus === "red" || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const formRed = (nm: string) => { const f: any = validateImportRow({ name: nm, kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-QELV" } as any, [exact] as any); return f.checkStatus === "red"; };
const allBlocked = (s: string) => {
  expect(blocked(tpl(`mic Tecno Qelvora Ultra ${s}`)), `tpl ${s}`).toBe(true);
  expect(blocked(tkt(`mic Tecno Qelvora Ultra ${s}`)), `tkt ${s}`).toBe(true);
  expect(blocked(imp(`mic Tecno Qelvora Ultra ${s}`)), `imp ${s}`).toBe(true);
  expect(blocked(impV(`mic Infinix Norqane Wave ${s}`)), `impV ${s}`).toBe(true);
  expect(blocked(ban(s)), `ban ${s}`).toBe(true);
  expect(formRed(`Mic Tecno Qelvora Ultra ${s}`), `form ${s}`).toBe(true);
};

describe("vòng 31 họ 1: Hán-Việt + tá/chục/lố/đôi/cặp/bậc không lặng qty 1/12", () => {
  it.each(["nhị tá cái", "ngũ tá cái", "thất tá cái", "bát tá cái", "cửu tá cái", "nhất tá cái", "lục tá cái", "thập tá cái", "bách tá cái", "nhị chục cái", "ngũ chục cái", "thất chục cái", "nhị lố cái", "cửu lố cái", "ngũ đôi cái", "nhất đôi cái", "nhị cặp cái", "lục cặp cái", "nhị nghìn cái", "nhị trăm cái", "2 nhị tá cái", "nhị ba tá cái"])("%s chặn mọi đường + form đỏ", allBlocked);
  it("bát tá phiếu không qty 12, SALES nhị tá chặn không lộ giá gốc", () => {
    expect(blocked(tkt("mic Tecno Qelvora Ultra bát tá cái"))).toBe(true);
    const sales = tkt("mic Tecno Qelvora Ultra nhị tá cái", [exact], false);
    expect(blocked(sales)).toBe(true); expect(sales.answer).not.toContain("215.000");
  });
});
describe("vòng 31 họ 2: vị trí đuôi ở giữa/bên trái/phía trước không lặng qty 2 + tên dính giá", () => {
  it.each(["hai cái ở giữa", "ba cái ở giữa", "hai cái bên trái", "hai cái bên phải", "hai cái phía trước", "hai cái phía sau", "hai cái trên cùng", "hai cái dưới cùng", "hai cái ở trên", "hai cái ở dưới", "hai cái phía trên", "hai cái phía dưới", "hai cái bên trên", "hai cái bên dưới", "hai cái ở đầu", "hai cái ở cuối", "hai cái chính giữa", "hai cái ngay giữa", "hai cái giữa chừng", "hai cái ở giữa chừng", "hai cái phía trái", "hai cái phía phải", "hai cái ở phía trước", "hai cái ở bên trái", "hai cái cạnh", "ba cái bên phải"])("%s chặn mọi đường + form đỏ", allBlocked);
});
describe("vòng 31 họ 3: nhiều/vài/mấy/bao nhiêu/nghe nói/cứ mỗi + số không lặng qty exact", () => {
  it.each(["bao nhiêu hai cái", "bao nhiêu ba cái", "bao nhiêu hai tá cái", "bao nhiêu tiền hai cái", "nghe nói hai cái", "nghe nói ba cái", "nghe nói hai tá cái", "nghe đồn hai cái", "nghe bảo hai cái", "nghe đâu hai cái", "đồn rằng hai cái", "gần giống hai cái", "giống như hai cái", "tựa như hai cái", "cứ mỗi hai cái", "cứ mỗi ba cái", "cứ mỗi hai tá cái", "cứ việc hai cái", "cứ hai cái", "nhiều hai cái", "nhiều hai tá cái", "vài hai cái", "mấy hai cái", "mấy hai tá cái"])("%s chặn mọi đường + form đỏ", allBlocked);
  it("SALES nghe nói hai chặn không lộ giá gốc; bao nhiêu hỏi giá giữ nguyên", () => {
    const sales = tkt("mic Tecno Qelvora Ultra nghe nói hai cái", [exact], false);
    expect(blocked(sales)).toBe(true); expect(sales.answer).not.toContain("215.000");
    const ask = parse([exact], "mic Tecno Qelvora Ultra bao nhiêu tiền");
    expect(ask.answer).toContain("200.000");
    const ask2 = parse([exact], "mic Tecno Qelvora Ultra giá bao nhiêu");
    expect(ask2.answer).toContain("200.000");
  });
});
describe("vòng 31 họ 4: đơn vị đo/thời gian lít/phút/giây/ngày/kg/ml/cm không lặng qty 1", () => {
  it.each(["2 lít nước", "hai lít nước", "2 lít cái", "hai lít cái", "2 lít dầu", "2 phút cái", "hai phút cái", "2 giây cái", "hai giây cái", "hai ngày cái", "2 ngày cái", "hai tuần cái", "hai tháng cái", "hai năm cái", "2 kg gạo", "hai kg cái", "2 kg đường", "2 ml nước", "hai ml cái", "2 cm cái", "hai cm cái", "2 cm", "2 inch cái", "hai hz cái", "2 gb cái", "hai mah cái", "2 mm cái", "2 ohm cái", "hai m cái", "2 l cái", "hai g cái"])("%s chặn mọi đường + form đỏ", allBlocked);
});
describe("vòng 31 họ 5: phép tính/gạch nối 2+3/hai-cái không lặng qty 1 + tên dính", () => {
  it.each(["2+3 cái", "3+2 cái", "2+hai cái", "hai+ba cái", "2+3", "hai-cái", "ba-cái", "2-cái", "3-cái", "hai - cái", "2 - cái"])("%s chặn mọi đường + form đỏ", allBlocked);
});
describe("vòng 31 họ 6: hộp sữa/thêm/không hai tá/kép không lặng qty nhập/bán/vắng", () => {
  it.each(["2 hộp sữa", "hai hộp sữa", "hai hộp cái", "2 hộp đựng", "hai cái kép", "hai cái đơn", "hai cái bộ", "hai cái thêm", "ba cái thêm", "hai tá thêm cái", "thêm hai cái", "thêm hai tá cái", "không hai tá cái", "không hai chục cái", "không hai cái", "chẳng hai tá cái", "chưa hai tá cái"])("%s chặn mọi đường + form đỏ", allBlocked);
});
describe("vòng 31 đối chứng dương + guard thuộc tính/model/giảm giá", () => {
  it("số exact chục rưỡi/nửa chục/nửa tá/chín mươi/hai trăm mười/hai miếng qty đúng", () => {
    expect(imp("mic Tecno Qelvora Ultra chục rưỡi").draft.preview.importQty).toBe(15);
    expect(tkt("mic Tecno Qelvora Ultra nửa chục cái").draft.ticket.parts[0].qty).toBe(5);
    expect(tkt("mic Tecno Qelvora Ultra nửa tá cái").draft.ticket.parts[0].qty).toBe(6);
    expect(tkt("mic Tecno Qelvora Ultra chín mươi cái").draft.ticket.parts[0].qty).toBe(90);
    expect(tkt("mic Tecno Qelvora Ultra hai trăm mười cái").draft.ticket.parts[0].qty).toBe(210);
    expect(imp("mic Tecno Qelvora Ultra hai miếng").draft.preview.importQty).toBe(2);
    expect(imp("mic Tecno Qelvora Ultra hai hộp").draft.preview.importQty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra mỗi loại hai cái").draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra 128 GB").draft.ticket.parts[0].qty).toBe(1);
    expect(tpl("mic Tecno Qelvora Ultra 128 GB hai cái").draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra giảm hai trăm nghìn hai cái").draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra chắc chắn hai cái").draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra không còn nợ hai cái").draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra thêm vào giỏ hai cái").draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra hẹn hai ngày hai cái").draft.ticket.parts[0].qty).toBe(2);
    expect(blocked(tpl("mic Tecno Qelvora Ultra nửa nghìn cái"))).toBe(true);
    expect(blocked(tpl("mic Tecno Qelvora Ultra ~2 cái"))).toBe(true);
    expect(blocked(tpl("mic Tecno Qelvora Ultra hai cái thứ hai"))).toBe(true);
    expect(blocked(tpl("mic Tecno Qelvora Ultra mỗi bên hai tá cái"))).toBe(true);
    expect(blocked(tpl("mic Tecno Qelvora Ultra 2 ổ bánh"))).toBe(true);
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinQelvora26", [pin26]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP26");
    expect(resolveRobotTicketTemplatePart(ds([pin26]) as any, { name: "pinQelvora26" })).toBeNull();
    const out = tkt("màn hình Infinix Norqane Wave", []);
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]); const before = JSON.stringify(data);
    parseRobotCommand("nhập kho mic Tecno Qelvora Ultra chục rưỡi gốc 215000", { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Qelvinn 2 cái", { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel tiêu đề + SL dạng mới đỏ kèm SKU, ô 2 vàng thiếu Giá khách vẫn nhập", () => {
    const xl: any = buildExcelPreview([["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "nhị tá", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "hai cái ở giữa", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "bao nhiêu hai", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "2 lít", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "2+3 cái", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "không hai tá cái", "215000", ""],
      ["pinQelvora26", "Linh kiện", "", "2", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "2", "215000", ""]] as any, [exact, pin26] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual(["red", "red", "red", "red", "red", "red", "red", "yellow"]);
  });
});
