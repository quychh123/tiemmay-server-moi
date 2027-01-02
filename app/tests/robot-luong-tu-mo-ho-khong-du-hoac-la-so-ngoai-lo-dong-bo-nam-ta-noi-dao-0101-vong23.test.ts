// Hồi quy vòng 23 — sửa NO-GO checker vòng 22: lượng từ mơ hồ,
// không đủ/còn/dư/độ/gần như, hoặc là/hay là, số ngoại/unicode
// 三個/두 개/②, đơn vị lô/đống/bó/nắm, tá nối từ nối + đảo
// tá/chục. Hãng/token khác checker: mic Honor Xelvora Wave
// exact MIC-XELV, mic Wiko Zelvane Pulse vắng, cáp sạc Xelvinn,
// pinXelvora16. Fail-safe chặn/chờ/red/warn-chặn đạt; lặng sai
// qty/tổng/tên/SKU FAIL. Guard thuộc tính/model/giảm giá/phủ
// định thường qty/tổng/SKU đúng.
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
const exact = product({ id: "MIC-XELV", sku: "MIC-XELV", name: "mic Honor Xelvora Wave", model: "Honor Xelvora Wave", qty: 5000 });
const cap = product({ id: "PK-CAPXEL", sku: "PK-CAPXEL", name: "cáp sạc Xelvinn", kind: "phu_kien", model: "Xelvinn", cost: 50000, price: 120000, qty: 100 });
const pin16 = product({ id: "PIN-IP16", sku: "PIN-IP16", name: "Pin iPhone 16", model: "iPhone 16", kind: "pin", qty: 6 });
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const E = "mic Honor Xelvora Wave";
const A = "mic Wiko Zelvane Pulse";
const C = "cáp sạc Xelvinn";
const allPaths = (s: string) => {
  expect(blocked(tpl(`${E} ${s}`, [exact])), `tpl ${s}`).toBe(true);
  expect(blocked(tkt(`${E} ${s}`, [exact])), `tkt ${s}`).toBe(true);
  expect(blocked(imp(`${E} ${s}`, [exact])), `impE ${s}`).toBe(true);
  expect(blocked(imp(`${A} ${s}`)), `impA ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán ${C} ${s}`)), `ban ${s}`).toBe(true);
};

describe("vòng 23 họ 1: lượng từ mơ hồ chặn mọi đường", () => {
  it.each(["nhiều cái", "dăm cái", "chút cái", "đôi ba cái", "nhiều con", "dăm viên", "một chút cái", "đôi ba con"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 23 họ 2: không đủ/còn/dư/độ/gần như chặn mọi đường", () => {
  it.each([
    "không đủ hai cái", "chưa đủ hai cái", "không đầy hai cái", "không tới hai cái",
    "ngoài hai cái", "trong vòng hai cái", "hai cái trở đi", "còn lại hai cái",
    "độ hai cái", "gần như hai cái", "hầu như hai cái", "suýt soát hai cái",
    "coi như hai cái", "xem như hai cái", "còn hai cái", "dư hai cái",
    "hai cái thiếu", "hai cái mất", "hai cái dư", "không đủ 2 cái",
  ])("%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
  it("SALES phiếu không đủ hai cái chặn, không lộ giá gốc", () => {
    const sales = tkt(`${E} không đủ hai cái`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});

describe("vòng 23 họ 3: hoặc là/hay là hai số chặn mọi đường", () => {
  it.each(["hai hoặc là ba cái", "2 hay là 3 cái", "hai hoặc là ba", "2 hay là 3"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 23 họ 4: số ngoại/unicode chặn mọi đường parity", () => {
  it.each(["三個", "두 개", "② cái", "三个", "두개", "세 개", "③ cái", "๒ cái"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 23 họ 5: đơn vị lô/đống/bó/nắm + giây/phút/độ/‰ chặn mọi đường", () => {
  it.each(["2 lô", "2 đống", "2 bó", "2 nắm", "hai lô", "2 giây", "2 phút", "2 độ", "2 ‰"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
  it("lố/bộ/tá có dấu qty đúng nhập/bán, hai lố/hai tá mẫu qty đúng, tá rưỡi mẫu 18", () => {
    expect(imp(`${E} 2 lố`, [exact]).draft.preview.importQty).toBe(24);
    expect(parse([cap], `bán ${C} 2 lố`).draft.cart?.[0]?.qty ?? parse([cap], `bán ${C} 2 lố`).draft.items?.[0]?.qty).toBe(24);
    expect(imp(`${E} 2 bộ`, [exact]).draft.preview.importQty).toBe(2);
    expect(imp(`${E} 2 tá`, [exact]).draft.preview.importQty).toBe(24);
    expect(tpl(`${E} hai lố`, [exact]).draft.ticket.parts[0].qty).toBe(24);
    expect(tpl(`${E} hai tá`, [exact]).draft.ticket.parts[0].qty).toBe(24);
    expect(tpl(`${E} tá rưỡi`, [exact]).draft.ticket.parts[0].qty).toBe(18);
    // Mẫu hai tá rưỡi chặn fail-safe như vòng 19–22 (nhập/phiếu qty 30 đúng).
    expect(blocked(tpl(`${E} hai tá rưỡi`, [exact]))).toBe(true);
    expect(tkt(`${E} hai tá rưỡi`, [exact]).draft.ticket.parts[0].qty).toBe(30);
  });
});

describe("vòng 23 họ 6: tá nối từ nối + đảo tá/chục chặn mọi đường", () => {
  it.each([
    "2 tá lẻ 3", "2 tá với 3", "2 tá và 3", "2 tá cộng 3", "2 tá dư 3",
    "2 chục và 3", "hai tá và ba", "tá hai", "chục hai", "lố hai",
  ])("%s mẫu+phiếu+nhập exact/vắng+bán chặn", (s) => allPaths(s));
});

describe("vòng 23 guard: thuộc tính/model/giảm giá/phủ định thường không chặn oan", () => {
  it("số chữ ghép + một nửa tá + hai tá rưỡi nhập qty/tổng/SKU đúng", () => {
    const m12 = tpl(`${E} mười hai cái`, [exact]);
    expect(m12.draft.ticket.parts[0].qty).toBe(12);
    expect(m12.draft.ticket.parts[0].sku).toBe("MIC-XELV");
    expect(tkt(`${E} hai mươi lăm cái`, [exact]).draft.ticket.parts[0].qty).toBe(25);
    expect(tpl(`${E} một nửa tá`, [exact]).draft.ticket.parts[0].qty).toBe(6);
    expect(imp(`${E} hai tá rưỡi`, [exact]).draft.preview.importQty).toBe(30);
  });
  it("ngoài/trong kho + SL rõ, chỉ/mỗi loại hai cái, giảm giá, không còn nợ qty đúng", () => {
    expect(tpl(`${E} ngoài kho hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} trong kho hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} chỉ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} mỗi loại hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} giảm 50% hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt(`${E} không còn nợ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    const sale = parse([cap], `bán ${C} hai cái giảm 50k`);
    expect(blocked(sale)).toBe(false);
    // Hỏi giá "bao nhiêu" không phải lượng từ nhiều.
    // Mic ngoài là thuộc tính linh kiện: SL + model sau đơn vị qty rõ.
    const micNgoai = tkt("mic ngoài hai cái Samsung A34");
    expect(micNgoai.draft.ticket.parts).toHaveLength(1);
    expect(micNgoai.draft.ticket.parts[0].qty).toBe(2);
    const ask = parse([exact], `${E} giá bao nhiêu`);
    expect(ask.answer).toContain("200.000");
    expect(ask.draft).toBeNull();
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho ROOTFIX; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinXelvora16", [pin16]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP16");
    const form: any = validateImportRow({ name: "pinXelvora16", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [pin16] as any);
    expect(form.checkStatus).toBe("red");
    expect(resolveRobotTicketTemplatePart(ds([pin16]) as any, { name: "pinXelvora16" })).toBeNull();
    const out = tkt("màn hình Wiko Zelvane Pulse");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]);
    const before = JSON.stringify(data);
    parseRobotCommand(`nhập kho ${E} hai tá rưỡi gốc 215000`, { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand(`bán ${C} 2 cái`, { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
});

describe("vòng 23 Excel + form Kho", () => {
  it("Excel SL họ vòng 23 đỏ kèm SKU, ô 2 vàng thiếu Giá khách vẫn nhập", () => {
    const forms = ["nhiều", "dăm", "chút", "đôi ba", "không đủ 2", "còn 2", "dư 2", "độ 2",
      "gần như 2", "2 hoặc là 3", "三個", "두 개", "②", "2 lô", "2 đống", "2 bó",
      "2 nắm", "2 giây", "2 tá và 3", "tá hai"];
    const xl: any = buildExcelPreview([
      ["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ...forms.map((q) => ["Mic Honor Xelvora Wave", "Linh kiện", "MIC-XELV", q, "215000", ""]),
      ["Mic Honor Xelvora Wave", "Linh kiện", "MIC-XELV", "2", "215000", ""],
    ] as any, [exact] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual([...forms.map(() => "red"), "yellow"]);
  });
  it("form Kho tên dính cụm SL mơ hồ đỏ, tên sạch vàng thiếu Giá khách", () => {
    for (const nm of [`${A} 2 lô`, `${A} 2 bó`, `${A} nhiều cái`, `${A} 三個`, `${A} hai tá và 3`]) {
      const f: any = validateImportRow({ name: nm, kind: "linh_kien", importQty: 2, cost: 215000, price: null, skuAutoGenerate: true } as any, [] as any);
      expect(f.checkStatus, nm).toBe("red");
    }
    const ok: any = validateImportRow({ name: A, kind: "linh_kien", importQty: 2, cost: 215000, price: null, skuAutoGenerate: true } as any, [] as any);
    expect(ok.checkStatus).toBe("yellow");
  });
});
