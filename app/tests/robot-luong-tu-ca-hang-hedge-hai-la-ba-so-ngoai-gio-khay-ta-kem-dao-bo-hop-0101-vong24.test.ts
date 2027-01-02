// Hồi quy vòng 24 — sửa NO-GO checker vòng 23: lượng từ
// cả/hàng/vô số/đống/mớ/loạt, hedge chưa đầy/thừa/dư ra/hình
// như/tối đa là, hai là ba, số ngoại 二つ/三只/三件/Thai/Hindi,
// đơn vị giỏ/khay/giờ/lần/ký, tá kèm/rưỡi thừa + đôi/cặp và +
// đảo bộ/hộp. Hãng/token khác checker: mic Realme Qelvessa
// Orbit exact MIC-QELV, mic Itel Zelvane Wave vắng, cáp sạc
// Qelvinn, pinQelvessa16. Fail-safe chặn/chờ/red/warn-chặn
// đạt; lặng sai qty/tổng/tên/SKU FAIL. Guard thuộc tính/model/
// giảm giá/phủ định thường/bao nhiêu qty/tổng/SKU đúng.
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
const exact = product({ id: "MIC-QELV", sku: "MIC-QELV", name: "mic Realme Qelvessa Orbit", model: "Realme Qelvessa Orbit", qty: 5000 });
const cap = product({ id: "PK-CAPQEL", sku: "PK-CAPQEL", name: "cáp sạc Qelvinn", kind: "phu_kien", model: "Qelvinn", cost: 50000, price: 120000, qty: 100 });
const pin16 = product({ id: "PIN-IP16", sku: "PIN-IP16", name: "Pin iPhone 16", model: "iPhone 16", kind: "pin", qty: 6 });
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const E = "mic Realme Qelvessa Orbit";
const A = "mic Itel Zelvane Wave";
const C = "cáp sạc Qelvinn";
const allPaths = (s: string) => {
  expect(blocked(tpl(`${E} ${s}`, [exact])), `tpl ${s}`).toBe(true);
  expect(blocked(tkt(`${E} ${s}`, [exact])), `tkt ${s}`).toBe(true);
  expect(blocked(imp(`${E} ${s}`, [exact])), `impE ${s}`).toBe(true);
  expect(blocked(imp(`${A} ${s}`)), `impA ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán ${C} ${s}`)), `ban ${s}`).toBe(true);
};

describe("vòng 24 họ 1: lượng từ cả/hàng/vô số/đống/mớ/loạt chặn mọi đường", () => {
  it.each([
    "hàng loạt cái", "cả mớ cái", "một mớ cái", "một loạt cái", "đầy cái",
    "cả đống cái", "một đống cái", "vô số cái", "cả chục cái", "hàng chục cái",
    "hàng trăm cái", "cả trăm cái", "vô vàn cái", "hàng ngàn cái", "cả tá cái",
    "hàng tá cái", "cả lố cái", "một hàng cái", "cả hàng cái", "vô số", "hàng trăm",
  ])("%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
  it("SALES phiếu hàng trăm cái chặn, không lộ giá gốc", () => {
    const sales = tkt(`${E} hàng trăm cái`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});

describe("vòng 24 họ 2: hedge chưa đầy/thừa/dư ra/hình như/tối đa là chặn mọi đường", () => {
  it.each([
    "chưa đầy hai cái", "còn thừa hai cái", "thừa ra hai cái", "còn sót hai cái",
    "sót lại hai cái", "kém hai cái", "chưa được hai cái", "không được hai cái",
    "đại khái hai cái", "hình như hai cái", "dường như hai cái", "có vẻ hai cái",
    "chắc là hai cái", "có lẽ hai cái", "có thể hai cái", "tối đa là hai cái",
    "ít nhất là hai cái", "phần lớn hai cái", "hai cái dư ra", "hai cái trở ra",
    "hai cái dư thừa", "dư ra hai cái", "có khả năng hai cái", "phần đông hai cái",
    "hai cái còn sót", "hình như 2 cái",
  ])("%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 24 họ 3: hai là ba chặn mọi đường", () => {
  it.each(["hai hoặc ba là cái", "hai là ba cái", "hai là 3 cái", "2 là ba cái", "ba là hai cái", "hai hoặc là ba là cái"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 24 họ 4: số ngoại mọi hệ chữ chặn mọi đường, vắng tên không dính", () => {
  it.each(["二つ", "三只", "三件", "สองอัน", "दो", "三つ", "两只", "สามอัน", "तीन", "два", "δύο", "三本", "二台", "two cái", "dos cái"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
  it.each(["2つ", "2件", "2只", "2本", "2台"])("%s nhập vắng chặn tên không dính", (s) => {
    expect(blocked(imp(`${A} ${s}`)), s).toBe(true);
    expect(blocked(tpl(`${E} ${s}`, [exact])), s).toBe(true);
  });
});

describe("vòng 24 họ 5: đơn vị giỏ/khay/giờ/lần/ký chặn mọi đường", () => {
  it.each(["2 giỏ", "2 giờ", "2 lần", "2 ký", "2 khay", "hai giỏ", "hai khay", "2 ly", "2 chai", "2 ngày", "2 tuần", "2 tháng"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 24 họ 6: tá kèm/rưỡi thừa + đôi/cặp và + đảo bộ/hộp chặn mọi đường", () => {
  it.each([
    "2 tá kèm 3", "hai tá kèm ba", "tá rưỡi 3", "2 tá rưỡi 3", "2 đôi và 3",
    "2 cặp và 3", "bộ hai", "hộp hai", "2 tá kèm theo 3", "2 đôi kèm 3",
    "2 bộ và 3", "2 hộp và 3", "2 chục kèm 3", "tá rưỡi và 3", "2 tá rưỡi và 3",
    "cái hai", "con hai", "chiếc hai", "hộp ba cái", "bộ hai cái",
  ])("%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 24 guard + đối chứng dương", () => {
  it("số chữ ghép/một nửa tá/hai tá rưỡi/một trăm qty-tổng-SKU đúng", () => {
    expect(tpl(`${E} mười hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(12);
    expect(tkt(`${E} hai mươi lăm cái`, [exact]).draft.ticket.parts[0].qty).toBe(25);
    expect(tpl(`${E} một nửa tá`, [exact]).draft.ticket.parts[0].qty).toBe(6);
    const r = imp(`${E} hai tá rưỡi`, [exact]);
    expect(r.draft.preview.importQty).toBe(30);
    expect(r.draft.preview.sku).toBe("MIC-QELV");
    expect(tkt(`${E} một trăm cái`, [exact]).draft.ticket.parts[0].qty).toBe(100);
  });
  it("cả hai/hàng chính hãng/khay sim/chỉ-mỗi loại/ngoài-trong kho/giảm giá/không còn nợ qty đúng", () => {
    expect(tkt(`${E} cả hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} hàng chính hãng hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} khay sim hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} chỉ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} mỗi loại hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} ngoài kho hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} trong kho hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} giảm 50% hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} giảm 50k hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} không còn nợ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} giỏ hàng hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} có thể thay hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    const lot = imp(`${E} 2 cái, 430k cả lô`, [exact]);
    expect(lot.draft.preview.importQty).toBe(2);
    expect(lot.draft.preview.cost).toBe(215000);
    expect(tkt(`${E} BH 6 tháng`, [exact]).draft).toBeTruthy();
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinQelvessa16", [pin16]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP16");
    expect(resolveRobotTicketTemplatePart(ds([pin16]) as any, { name: "pinQelvessa16" })).toBeNull();
    const out = tkt("màn hình Itel Zelvane Wave");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]);
    const before = JSON.stringify(data);
    parseRobotCommand(`nhập kho ${E} hai tá rưỡi gốc 215000`, { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand(`bán ${C} 2 cái`, { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel ô SL họ vòng 24 đỏ kèm SKU, ô 2 vàng; form tên dính đỏ, tên sạch vàng", () => {
    const forms = ["hàng trăm", "cả chục", "hình như 2", "hai là ba", "三只", "2つ", "2 khay", "2 giỏ", "2 giờ", "2 đôi và 3", "2 tá kèm 3", "bộ hai", "vô số"];
    const xl: any = buildExcelPreview([
      ["BANG GIA"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ...forms.map((s) => ["Mic Realme Qelvessa Orbit", "Linh kiện", "MIC-QELV", s, "215000", ""]),
      ["Mic Realme Qelvessa Orbit", "Linh kiện", "MIC-QELV", "2", "215000", ""],
    ] as any, [exact] as any);
    expect(xl.headerLine).toBe(3);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual([...forms.map(() => "red"), "yellow"]);
    for (const s of ["hàng trăm cái", "hình như hai cái", "三只", "2 khay", "hai là ba cái", "2 đôi và 3", "hộp hai", "vô số cái"]) {
      const f: any = validateImportRow({ name: `Mic Realme Qelvessa Orbit ${s}`, kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-QELV" } as any, [exact] as any);
      expect(f.checkStatus, s).toBe("red");
    }
    const clean: any = validateImportRow({ name: "Mic Realme Qelvessa Orbit", kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-QELV" } as any, [exact] as any);
    expect(clean.checkStatus).toBe("yellow");
  });
});
