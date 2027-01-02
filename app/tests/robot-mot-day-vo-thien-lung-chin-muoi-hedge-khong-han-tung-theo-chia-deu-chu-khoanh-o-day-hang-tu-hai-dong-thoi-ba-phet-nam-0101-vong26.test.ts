// Hồi quy vòng 26 — sửa NO-GO checker vòng 25: một dãy/vô thiên
// lủng/hằng hà + chín mười kề nhau (mười ≠ mươi), hedge không
// hẳn/không phải/sắp/giới hạn/tối thiểu là/hai cái kém/chẵn,
// từng/theo/chia đều/một màu/mỗi cửa hàng, chữ khoanh Ⓑ + số
// ngoại trước danh từ, đơn vị ô/dãy/hàng/dòng/kệ/tủ (tủ ≠ tứ),
// hai đồng thời/thành/ra/bằng/chuyển/song song ba, hai phết năm
// + mười mười một. Một implementation cổng SL plain + validator
// nguyên văn/plain, không whitelist token/hãng/đơn vị: hai số
// nối token lạ + ký tự bao quanh/ngoài Latin ở mọi vị trí SL
// chặn hỏi rõ mọi đường mẫu + phiếu + nhập exact/vắng + bán/
// SALES + form/Excel. Hãng/token khác checker: mic Vivo
// Zelqane Nova exact MIC-ZELN, mic Itel Norqane Wave vắng, cáp
// sạc Norqinn, pinZelqane19. Guard chục rưỡi/nửa chục/một đôi
// rưỡi/chín mươi/hai mươi hai/một trăm lẻ một/mỗi loại/thuộc
// tính/model/giảm giá/không còn nợ qty đúng không chặn oan.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const exact = product({ id: "MIC-ZELN", sku: "MIC-ZELN", name: "mic Vivo Zelqane Nova", model: "Vivo Zelqane Nova", qty: 5000 });
const cap = product({ id: "PK-CAPNORQ", sku: "PK-CAPNORQ", name: "cáp sạc Norqinn", kind: "phu_kien", model: "Norqinn", cost: 50000, price: 120000, qty: 100 });
const pin19 = product({ id: "PIN-IP19", sku: "PIN-IP19", name: "Pin iPhone 19", model: "iPhone 19", kind: "pin", qty: 6 });
const E = "mic Vivo Zelqane Nova";
const V = "mic Itel Norqane Wave";
const imp = (t: string, p: any[] = []) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = []) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "", "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic", "Nguồn: ", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const sell = (t: string) => parse([cap], `bán cáp sạc Norqinn ${t}`);
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const formStatus = (nm: string) => (validateImportRow(
  { name: nm, kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-ZELN" } as any,
  [exact] as any) as any).checkStatus;
const allPaths = (s: string) => {
  expect(blocked(tpl(`${E} ${s}`, [exact])), `tpl ${s}`).toBe(true);
  expect(blocked(tkt(`${E} ${s}`, [exact])), `tkt ${s}`).toBe(true);
  expect(blocked(imp(`${E} ${s}`, [exact])), `impE ${s}`).toBe(true);
  expect(blocked(imp(`${V} ${s}`)), `impV ${s}`).toBe(true);
  expect(blocked(sell(s)), `sell ${s}`).toBe(true);
  expect(formStatus(`Mic Vivo Zelqane Nova ${s}`), `form ${s}`).toBe("red");
};

describe("vòng26 họ1: một dãy/vô thiên lủng/hằng hà + chín mười chặn mọi đường, chín mươi giữ nguyên", () => {
  it("một/hai dãy, vô thiên lủng, hằng hà (sa số) chặn mẫu+phiếu+nhập+bán+form", () => {
    for (const s of ["một dãy cái", "hai dãy cái", "một dãy", "vô thiên lủng cái",
      "hằng hà sa số cái", "hằng hà cái", "hàng hà cái", "vô thiên lủng", "hằng hà",
      "một cụm cái", "hai cụm cái", "một tràng cái"])
      allPaths(s);
  });
  it("chín/bảy/sáu/năm/bốn/ba/hai/một mười chặn, SALES không lộ giá gốc", () => {
    for (const s of ["chín mười cái", "bảy mười cái", "sáu mười cái", "năm mười cái",
      "bốn mười cái", "ba mười cái", "hai mười cái", "một mười cái", "chín mười"])
      allPaths(s);
    const sales = tkt(`${E} chín mười cái`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});

describe("vòng26 họ2: hedge không hẳn/không phải/sắp/giới hạn/tối thiểu là/kém/chẵn chặn mọi đường", () => {
  it("không/đâu/chẳng/chưa phải, không/chưa hẳn, không đúng, sắp/sắp sửa/chuẩn bị, giới hạn, tối thiểu (là)", () => {
    for (const s of ["không phải hai cái", "đâu phải hai cái", "chẳng phải hai cái",
      "chưa phải hai cái", "chưa hẳn hai cái", "không hẳn hai cái", "không hẳn ba cái",
      "không đúng hai cái", "sắp hai cái", "sắp sửa hai cái", "chuẩn bị hai cái",
      "giới hạn hai cái", "tối thiểu là hai cái", "tối thiểu hai cái", "không hẳn hai"])
      allPaths(s);
    const sales = tkt(`${E} không hẳn hai cái`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
  it("hai cái kém/chẵn chặn, nhập vắng tên không dính", () => {
    for (const s of ["hai cái kém", "hai cái chẵn"]) allPaths(s);
  });
});

describe("vòng26 họ3: từng/theo/chia đều/một màu/mỗi cửa hàng chặn, mỗi loại mẫu qty 2 giữ nguyên", () => {
  it("từng/theo biến thể, chia đều/chia hai màu, một màu/mẫu, mỗi cụm hai-ba từ", () => {
    for (const s of ["từng màu hai cái", "từng mẫu hai cái", "từng hãng hai cái",
      "từng bên hai cái", "từng phía hai cái", "theo màu hai cái", "theo mẫu hai cái",
      "theo hãng hai cái", "theo từng màu hai cái", "chia đều hai cái",
      "chia hai màu hai cái", "hai cái chia hai màu", "hai cái chia đều",
      "hai cái một màu", "hai cái một mẫu", "mỗi cửa hàng hai cái",
      "mỗi cơ sở hai cái", "mỗi cửa hàng cơ sở hai cái"])
      allPaths(s);
  });
});

describe("vòng26 họ4: chữ khoanh + số ngoại trước danh từ chặn mọi vị trí", () => {
  it("Ⓑ/Ⓒ/ⓑ/ⓩ cái chặn mẫu+phiếu+nhập+bán+form, SALES không lộ giá gốc", () => {
    for (const s of ["Ⓑ cái", "Ⓒ cái", "ⓑ cái", "ⓩ cái", "🅰 cái", "🅱 cái"]) allPaths(s);
    const sales = tkt(`${E} Ⓑ cái`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
  it("số ngoại trước danh từ phiếu+nhập+bán+mẫu+form chặn không qty 1", () => {
    for (const s of ["երկու", "දෙක", "ሁለት", "два", "दो"]) {
      expect(blocked(parse([exact], `tạo phiếu thay ${s} ${E} cho anh Hùng gốc 215000 khách 450000`)), `tkt ${s}`).toBe(true);
      expect(blocked(parse([exact], `nhập kho ${s} ${E} gốc 215000`)), `imp ${s}`).toBe(true);
      expect(blocked(parse([cap], `bán ${s} cáp sạc Norqinn`)), `sell ${s}`).toBe(true);
      expect(blocked(tpl(`${s} ${E}`, [exact])), `tpl ${s}`).toBe(true);
      expect(formStatus(`${s} Mic Vivo Zelqane Nova`), `form ${s}`).toBe("red");
    }
  });
});

describe("vòng26 họ5: đơn vị ô/dãy/hàng/dòng/kệ/tủ chặn, thuộc tính giữ nguyên", () => {
  it("2/hai ô/dãy/hàng/dòng/kệ/tủ + không dấu ke/o/hang/dong/tu chặn mọi đường", () => {
    for (const s of ["2 ô", "hai ô", "2 dãy", "2 hàng", "hai hàng", "2 dòng",
      "hai dòng", "2 kệ", "hai kệ", "2 tủ", "hai tủ",
      "2 ke", "2 o", "2 hang", "2 dong", "2 tu"])
      allPaths(s);
  });
});

describe("vòng26 họ6: hai số nối token lạ chặn, không lặng chọn số sau", () => {
  it("đồng thời/thành/ra/bằng/chuyển/song song/gộp/ngang/thay vì/qua/lại/về/lên/xuống/màu", () => {
    for (const s of ["hai đồng thời ba cái", "hai thành ba cái", "hai ra ba cái",
      "hai bằng ba cái", "hai chuyển ba cái", "hai song song ba cái",
      "hai gộp ba cái", "hai ngang ba cái", "hai thay vì ba cái",
      "hai qua ba cái", "hai lại ba cái", "hai về ba cái", "hai lên ba cái",
      "hai xuống ba cái", "hai màu ba cái", "ba đồng thời hai cái"])
      allPaths(s);
  });
});

describe("vòng26 họ7: hai phết năm + mười mười một chặn, một trăm lẻ một giữ nguyên", () => {
  it("phết thập phân + mười lặp đầu chặn mọi đường", () => {
    for (const s of ["hai phết năm cái", "ba phết năm cái", "hai phết năm",
      "mười mười một cái", "mười mười hai cái", "mười mười cái", "hai mươi mười cái"])
      allPaths(s);
  });
});

describe("vòng26 guard: số exact/thuộc tính/model/giảm giá/không còn nợ/mỗi loại qty đúng", () => {
  it("chục rưỡi 15/nửa chục 5/một đôi rưỡi 3/chín mươi 90/hai mươi hai 22/101 qty-tổng-SKU đúng", () => {
    expect(imp(`${E} chục rưỡi`, [exact]).draft.preview.importQty).toBe(15);
    expect(tpl(`${E} nửa chục`, [exact]).draft.ticket.parts[0].qty).toBe(5);
    expect(imp(`${E} một đôi rưỡi`, [exact]).draft.preview.importQty).toBe(3);
    expect(tkt(`${E} chín mươi cái`, [exact]).draft.ticket.parts[0].qty).toBe(90);
    expect(tkt(`${E} hai mươi hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(22);
    expect(tpl(`${E} một trăm lẻ một cái`, [exact]).draft.ticket.parts[0].qty).toBe(101);
    expect(tkt(`${E} một trăm lẻ một cái`, [exact]).draft.ticket.parts[0].qty).toBe(101);
    expect(imp(`${E} hai tá rưỡi`, [exact]).draft.preview.importQty).toBe(30);
    expect(tpl(`${E} một trăm mười cái`, [exact]).draft.ticket.parts[0].qty).toBe(110);
    expect(tpl(`${E} mười một cái`, [exact]).draft.ticket.parts[0].qty).toBe(11);
  });
  it("mỗi loại/chỉ/chắc chắn/không còn nợ/sắp-tạm thời hết hàng/giảm giá/hàng chính hãng qty 2", () => {
    expect(tpl(`${E} mỗi loại hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} hai cái mỗi loại`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} không còn nợ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt(`${E} không còn nợ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} sắp hết hàng hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} tạm thời hết hàng hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} giảm hai trăm nghìn hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} hàng chính hãng hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(parse([cap], "bán cáp sạc Norqinn 2 cái giảm 50%").draft.total).toBe(120000);
    expect(parse([cap], "bán cáp sạc Norqinn 2 cái không còn nợ").draft.total).toBe(240000);
  });
  it("thuộc tính 2 lớp/sim/mắt/đen/đầu + 128 GB + BH 6 tháng không chặn oan", () => {
    for (const s of ["2 lớp", "2 mắt", "2 đầu"])
      expect(tpl(`${E} ${s}`, [exact]).draft.ticket.parts[0].qty, s).toBe(1);
    expect(tpl(`${E} 128 GB`, [exact]).draft.ticket.parts[0].qty).toBe(1);
    expect(tpl(`${E} 128 GB hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt(`${E} BH 6 tháng`, [exact]).draft).toBeTruthy();
    expect(tpl(`${E} đen cái`, [exact]).draft.ticket.parts[0].qty).toBe(1);
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinZelqane19", [pin19]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP19");
    const form: any = validateImportRow(
      { name: "pinZelqane19", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
      [pin19] as any);
    expect(form.checkStatus).toBe("red");
    expect(resolveRobotTicketTemplatePart(ds([pin19]) as any, { name: "pinZelqane19" })).toBeNull();
    const out = tkt("màn hình Itel Norqane Wave");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]);
    const before = JSON.stringify(data);
    parseRobotCommand(`nhập kho ${E} hai tá rưỡi gốc 215000`, { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Norqinn 2 cái", { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel tiêu đề headerLine 4 + ô SL họ vòng 26 đỏ kèm SKU, ô 2 vàng thiếu Giá khách", () => {
    const slForms = ["chín mười", "không hẳn hai", "từng màu hai", "hai đồng thời ba",
      "2 ô", "2 dãy", "Ⓑ", "một dãy", "vô thiên lủng", "giới hạn hai",
      "hai phết năm", "hai cái một màu", "hai cái chẵn", "mười mười một"];
    const xl: any = buildExcelPreview([["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ...slForms.map((sl) => ["Mic Vivo Zelqane Nova", "Linh kiện", "MIC-ZELN", sl, "215000", ""]),
      ["pinZelqane19", "Linh kiện", "", "2", "215000", ""],
      ["Mic Vivo Zelqane Nova", "Linh kiện", "MIC-ZELN", "2", "215000", ""]] as any,
      [exact, pin19] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus))
      .toEqual([...slForms.map(() => "red"), "red", "yellow"]);
    expect(xl.rows[0].sku).toBe("MIC-ZELN");
  });
});
