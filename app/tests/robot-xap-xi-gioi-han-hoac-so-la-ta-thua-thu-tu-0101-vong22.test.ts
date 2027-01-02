// Hồi quy vòng 22 — sửa NO-GO checker vòng 21: xấp xỉ/giới hạn/
// phủ định mềm, hoặc/hay hai số, số lạ/đơn vị đo, số trần sau
// tá/lố/chục + phần tư, thứ tự. Hãng/token KHÁC checker vòng
// 21: mic Tecno Nalvora Ultra exact MIC-NALV, mic Itel Qorvane
// Wave vắng, cáp sạc Qorvinn. Luật: fail-safe chặn/chờ/red/
// warn-chặn đạt; lặng sai qty/tổng/tên/SKU FAIL; guard model/
// ngày/giảm giá/tiền/thuộc tính/phủ định thường qty đúng.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 215000, price: 450000, qty: 5000, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const exact = product({ id: "MIC-NALV", sku: "MIC-NALV", name: "mic Tecno Nalvora Ultra", model: "Tecno Nalvora Ultra" });
const cap = product({ id: "PK-CAPQOR", sku: "PK-CAPQOR", name: "cáp sạc Qorvinn", kind: "phu_kien", model: "Qorvinn", cost: 50000, price: 120000, qty: 100 });
const imp = (t: string, p: any[] = [exact]) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [exact], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = [exact]) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic", "Nguồn: ", "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const allPaths = (s: string) => {
  expect(blocked(tpl(`mic Tecno Nalvora Ultra ${s}`)), `mẫu ${s}`).toBe(true);
  expect(blocked(tkt(`mic Tecno Nalvora Ultra ${s}`)), `phiếu ${s}`).toBe(true);
  expect(blocked(imp(`mic Tecno Nalvora Ultra ${s}`)), `nhập exact ${s}`).toBe(true);
  expect(blocked(imp(`mic Itel Qorvane Wave ${s}`, [])), `nhập vắng ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán cáp sạc Qorvinn ${s}`)), `bán ${s}`).toBe(true);
};

describe("vòng22 họ1: xấp xỉ/giới hạn/phủ định mềm chặn mọi đường", () => {
  it.each(["khoảng hai cái", "chừng 2 cái", "tầm hai cái", "gần hai cái", "xấp xỉ hai cái",
    "ước chừng hai cái", "tối đa hai cái", "tối thiểu hai cái", "ít nhất hai cái",
    "nhiều nhất hai cái", "không quá hai cái", "hơn hai cái", "dưới hai cái", "trên hai cái",
    "chưa tới hai cái", "chưa đến hai cái", "hai cái trở lên", "hai cái trở xuống",
    "hai cái đổ lại", "thiếu hai cái", "mất hai cái", "giảm hai cái", "bớt hai cái",
    "thiếu 2 con", "mất 2 tá", "khoảng x2 cái", "SL: tối đa hai"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn, không lặng qty đúng số", allPaths);
  it("SALES phiếu khoảng hai cái chặn, không lộ giá gốc", () => {
    const sales = tkt("mic Tecno Nalvora Ultra khoảng hai cái", [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});

describe("vòng22 họ2: hoặc/hay hai số chặn mọi đường", () => {
  it.each(["hai hoặc ba cái", "2 hoặc 3 cái", "2 hay 3 cái", "ba hay bốn cái",
    "hai cái hoặc ba cái", "2 con hay 3 con"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn, không lặng chọn số sau", allPaths);
});

describe("vòng22 họ3: số lạ/đơn vị đo chặn mọi đường", () => {
  it.each(["II cái", "III cái", "IV cái", "2e1 cái", "1e2 cái", "3e0 cái", "2 kg", "2 lít",
    "2 ml", "2 g", "1st cái", "2nd cái", "3rd cái", "chia đôi cái", "chia ba cái",
    "二 cái", "三 cái", "(2) cái", "[2] cái"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn, không qty 1/vàng/giỏ lặng", allPaths);
});

describe("vòng22 họ4: số trần sau tá/lố/chục + phần tư chặn mọi đường", () => {
  it.each(["2 tá 3", "hai tá ba", "3 lố 2", "hai chục ba", "phần tư cái", "phần ba cái"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn, tên không dính số thừa", allPaths);
  it("nhập vắng 2 tá 3 chặn, tên không dính 3", () => {
    const r = imp("mic Itel Qorvane Wave 2 tá 3", []);
    expect(blocked(r)).toBe(true);
    expect(r.draft?.preview?.name ?? "").not.toContain("Wave 3");
  });
});

describe("vòng22 họ5: thứ tự chặn mọi đường", () => {
  it.each(["thứ hai cái", "thứ ba cái", "thứ 2 cái", "thứ nhất cái"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn, không lặng thành qty", allPaths);
});

describe("vòng22 guard: SL rõ/model/giảm/tiền/thuộc tính/phủ định thường không chặn oan", () => {
  it("số chữ ghép + tá rưỡi + một nửa tá qty/tổng/SKU đúng", () => {
    const a = tpl("mic Tecno Nalvora Ultra mười hai cái");
    expect(a.draft.ticket.parts[0].qty).toBe(12);
    expect(a.draft.ticket.parts[0].sku).toBe("MIC-NALV");
    expect(a.draft.total).toBe(5400000);
    expect(tkt("mic Tecno Nalvora Ultra hai mươi lăm cái").draft.ticket.parts[0].qty).toBe(25);
    expect(tpl("mic Tecno Nalvora Ultra một nửa tá").draft.ticket.parts[0].qty).toBe(6);
    expect(imp("mic Tecno Nalvora Ultra hai tá rưỡi").draft.preview.importQty).toBe(30);
    expect(tkt("mic Tecno Nalvora Ultra hai tá rưỡi").draft.ticket.parts[0].qty).toBe(30);
    expect(imp("mic Tecno Nalvora Ultra 2 cái").draft.preview.importQty).toBe(2);
  });
  it("giảm giá/tiền + thuộc tính dính số không chặn oan", () => {
    expect(tkt("mic Tecno Nalvora Ultra hai cái giảm 50%").draft.ticket.parts[0].qty).toBe(2);
    expect(tkt("mic Tecno Nalvora Ultra hai cái giảm 400k").draft.ticket.parts[0].qty).toBe(2);
    const ban = parse([cap], "bán cáp sạc Qorvinn 2 cái giảm 50k");
    expect(ban.ok).toBe(true);
    expect(ban.draft.items[0].qty).toBe(2);
    const can = product({ id: "PK-CAN5", sku: "PK-CAN5", name: "cân điện tử 5kg", kind: "phu_kien", qty: 10 });
    const r = parse([can], "bán cân điện tử 5kg");
    expect(r.ok).toBe(true);
    expect(r.draft.items[0].sku).toBe("PK-CAN5");
    const binh = product({ id: "PK-BINH", sku: "PK-BINH", name: "bình nước 1,5 lít", kind: "phu_kien", qty: 10 });
    expect(parse([binh], "bán bình nước 1,5 lít").ok).toBe(true);
  });
  it("phiếu ngoài kho hãng khác + không ghi kho/tiền trước xác nhận", () => {
    const out = tkt("màn hình Itel Qorvane Wave", []);
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]);
    const before = JSON.stringify(data);
    parseRobotCommand("nhập kho mic Tecno Nalvora Ultra khoảng hai cái gốc 215000",
      { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Qorvinn thứ hai cái",
      { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel ô SL họ vòng 22 đỏ kèm SKU, ô 2 vàng thiếu Giá khách vẫn nhập", () => {
    const forms = ["khoảng 2", "tối đa 2", "2 hoặc 3", "II", "2e1", "2 kg", "2nd", "thứ hai", "2 tá 3", "phần tư"];
    const xl: any = buildExcelPreview([
      ["BANG GIA THANG 1"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ...forms.map((f) => ["Mic Tecno Nalvora Ultra", "Linh kiện", "MIC-NALV", f, "215000", ""]),
      ["Mic Tecno Nalvora Ultra", "Linh kiện", "MIC-NALV", "2", "215000", ""],
    ] as any, [exact] as any);
    expect(xl.rows.map((r: any) => r.checkStatus))
      .toEqual([...forms.map(() => "red"), "yellow"]);
  });
});
