// Hồi quy builder vòng 30 — sửa NO-GO checker vòng 29: nửa+bậc
// nghìn/trăm + một trăm chục + lố hai/ba, ký hiệu ~≈><≥≤≠±+
// trước số, thứ tự/kế tiếp/tiếp theo đuôi, mỗi bên/tổ/nhóm +
// tá/chục, đơn vị ổ/cây/chai + danh từ + hedge lẻ tẻ/rời rạc/
// kém/ước/phỏng. Hãng/token khác checker: mic Tecno Qelvora
// Ultra exact MIC-QELV, mic Infinix Norqane Wave vắng, cáp sạc
// Qelvinn, pinQelvora26. Một implementation cổng SL dùng chung
// mẫu + phiếu + nhập exact/vắng + bán/SALES + form/Excel,
// không whitelist hãng/token/model; số exact chục rưỡi/nửa
// chục/nửa tá/chín mươi/hai trăm mười/hai miếng giữ qty đúng.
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
const exact = product({ id: "MIC-QELV", sku: "MIC-QELV", name: "mic Tecno Qelvora Ultra", model: "Tecno Qelvora Ultra", qty: 5000 });
const cap = product({ id: "PK-CAPQELV", sku: "PK-CAPQELV", name: "cáp sạc Qelvinn", kind: "phu_kien", model: "Qelvinn", cost: 50000, price: 120000, qty: 100 });
const pin26 = product({ id: "PIN-IP26", sku: "PIN-IP26", name: "Pin iPhone 26", model: "iPhone 26", kind: "pin", qty: 6 });
const blocked = (r: any) => !r.draft || r.ok === false || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "") || r.draft?.preview?.checkStatus === "red" || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const formRed = (nm: string) => { const f: any = validateImportRow({ name: nm, kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-QELV" } as any, [exact] as any); return f.checkStatus === "red"; };
const allPaths = (s: string) => {
  expect(blocked(tpl(`mic Tecno Qelvora Ultra ${s}`, [exact])), `tpl ${s}`).toBe(true);
  expect(blocked(tkt(`mic Tecno Qelvora Ultra ${s}`, [exact])), `tkt ${s}`).toBe(true);
  expect(blocked(imp(`mic Tecno Qelvora Ultra ${s}`, [exact])), `imp ${s}`).toBe(true);
  expect(blocked(imp(`mic Infinix Norqane Wave ${s}`)), `vang ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán cáp sạc Qelvinn ${s}`)), `ban ${s}`).toBe(true);
  expect(formRed(`Mic Tecno Qelvora Ultra ${s}`), `form ${s}`).toBe(true);
};

describe("vòng 30 họ 1: nửa+bậc + trăm chục + lố N chặn mọi đường + form đỏ", () => {
  it.each([
    "nửa nghìn cái", "nửa trăm cái", "nửa ngàn cái", "hai nửa nghìn cái", "một nửa nghìn cái",
    "nửa hai cái", "nửa mười cái", "một trăm chục cái", "hai trăm tá cái", "một trăm lố cái",
    "một trăm đôi cái", "trăm chục cái", "nghìn tá cái", "một trăm chục",
    "lố hai cái", "lố ba cái", "tá hai cái", "chục hai cái", "đôi hai cái", "cặp hai cái", "lố mười cái",
  ])("%s", (s) => allPaths(s));
  it("SALES nửa nghìn chặn không lộ giá gốc", () => {
    const sales = tkt("mic Tecno Qelvora Ultra nửa nghìn cái", [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});
describe("vòng 30 họ 2: ký hiệu trước/sau số chặn mọi đường + form đỏ", () => {
  it.each([
    "~2 cái", "≈2 cái", ">2 cái", "<2 cái", "≥2 cái", "≤2 cái", "≠2 cái", "±2 cái", "+2 cái",
    "~hai cái", "≈hai cái", ">hai cái", "<hai cái", "~ 2 cái", "≃2 cái", "≡2 cái", "≪2 cái",
    "^2 cái", "#2 cái", "@2 cái", "%2 cái", "/2 cái", "|2 cái", "=2 cái", "(2 cái",
    "2~ cái", "hai cái ~", "~2",
  ])("%s", (s) => allPaths(s));
});
describe("vòng 30 họ 3: thứ tự/kế tiếp/tiếp theo đuôi chặn mọi đường + form đỏ", () => {
  it.each([
    "hai cái thứ nhất", "ba cái thứ hai", "hai cái thứ năm", "hai cái thứ 2", "hai tá thứ nhất",
    "hai cái kế tiếp", "hai cái tiếp theo", "hai cái liền kề", "hai cái sát bên", "hai cái kề bên",
    "hai cái gần bên", "hai cái bên cạnh", "hai cái kế bên", "hai cái tiếp nối", "hai cái sau cùng",
    "hai cái áp chót", "hai cái đầu",
  ])("%s", (s) => allPaths(s));
});
describe("vòng 30 họ 4: mỗi bên/tổ/nhóm + tá/chục chặn mọi đường + form đỏ", () => {
  it.each([
    "mỗi bên hai tá cái", "mỗi tổ hai chục cái", "mỗi nhóm hai tá cái", "mỗi quầy hai chục cái",
    "mỗi ca hai tá cái", "mỗi điểm hai chục cái", "hai tá mỗi tổ cái", "hai chục mỗi cửa hàng cái",
    "mỗi cửa hàng hai tá cái", "mỗi bên hai lố cái", "mỗi bên hai đôi cái", "mỗi khu vực hai tá cái",
    "mỗi máy hai tá cái", "mỗi ngày hai chục cái", "hai lố mỗi bên cái",
  ])("%s", (s) => allPaths(s));
});
describe("vòng 30 họ 5: ổ/cây/chai + danh từ, hedge lẻ tẻ/kém/ước/phỏng chặn mọi đường", () => {
  it.each([
    "2 ổ bánh", "2 ổ khóa", "2 ổ điện", "2 ổ cắm", "2 ổ cứng", "2 cây bút", "hai cây kéo",
    "2 chai nước", "hai chai xịt", "lẻ tẻ hai cái", "hai cái lẻ tẻ", "rời rạc hai cái",
    "kém hai tá cái", "ước hai tá cái", "phỏng hai tá cái", "thiếu hụt hai cái", "lác đác hai cái",
    "vụn vặt hai cái", "linh tinh hai cái", "lộn xộn hai cái", "lẻ loi hai cái", "ước chừng hai cái",
  ])("%s", (s) => allPaths(s));
  it("SALES lẻ tẻ/phỏng chặn không lộ giá gốc", () => {
    for (const s of ["lẻ tẻ hai cái", "phỏng hai tá cái"]) {
      const sales = tkt(`mic Tecno Qelvora Ultra ${s}`, [exact], false);
      expect(blocked(sales), s).toBe(true);
      expect(sales.answer).not.toContain("215.000");
    }
  });
});
describe("vòng 30 đối chứng dương + Excel + pin dính + không ghi trước xác nhận", () => {
  it("số exact chục rưỡi/nửa chục/nửa tá/chín mươi/hai trăm mười/hai miếng qty đúng", () => {
    expect(imp("mic Tecno Qelvora Ultra chục rưỡi", [exact]).draft.preview.importQty).toBe(15);
    expect(tkt("mic Tecno Qelvora Ultra nửa chục cái", [exact]).draft.ticket.parts[0].qty).toBe(5);
    expect(tkt("mic Tecno Qelvora Ultra nửa tá cái", [exact]).draft.ticket.parts[0].qty).toBe(6);
    expect(tkt("mic Tecno Qelvora Ultra chín mươi cái", [exact]).draft.ticket.parts[0].qty).toBe(90);
    expect(tkt("mic Tecno Qelvora Ultra hai trăm mười cái", [exact]).draft.ticket.parts[0].qty).toBe(210);
    expect(imp("mic Tecno Qelvora Ultra hai miếng", [exact]).draft.preview.importQty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra mỗi loại hai cái", [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(imp("mic Tecno Qelvora Ultra hai mươi chục cái", [exact]).draft.preview.importQty).toBe(200);
    expect(imp("mic Tecno Qelvora Ultra mười tá cái", [exact]).draft.preview.importQty).toBe(120);
    expect(imp("mic Tecno Qelvora Ultra một đôi cái", [exact]).draft.preview.importQty).toBe(2);
    expect(imp("mic Tecno Qelvora Ultra hai tá cái", [exact]).draft.preview.importQty).toBe(24);
    expect(tpl("mic Tecno Qelvora Ultra 128 GB hai cái", [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra giảm hai trăm nghìn hai cái", [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl("mic Tecno Qelvora Ultra chắc chắn hai cái", [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(imp("mic Tecno Qelvora Ultra ×2", [exact]).draft.preview.importQty).toBe(2);
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinQelvora26", [pin26]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP26");
    const form: any = validateImportRow({ name: "pinQelvora26", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [pin26] as any);
    expect(form.checkStatus).toBe("red");
    expect(resolveRobotTicketTemplatePart(ds([pin26]) as any, { name: "pinQelvora26" })).toBeNull();
    const out = tkt("màn hình Infinix Norqane Wave");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]); const before = JSON.stringify(data);
    parseRobotCommand("nhập kho mic Tecno Qelvora Ultra chục rưỡi gốc 215000", { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Qelvinn 2 cái", { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel tiêu đề + SL dạng mới đỏ kèm SKU; ô 2 vàng thiếu Giá khách vẫn nhập", () => {
    const xl: any = buildExcelPreview([["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "nửa nghìn", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "~2", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "hai cái thứ hai", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "mỗi bên hai tá", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "lẻ tẻ hai", "215000", ""],
      ["pinQelvora26", "Linh kiện", "", "2", "215000", ""],
      ["Mic Tecno Qelvora Ultra", "Linh kiện", "MIC-QELV", "2", "215000", ""]] as any, [exact, pin26] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual(["red", "red", "red", "red", "red", "red", "yellow"]);
  });
});
