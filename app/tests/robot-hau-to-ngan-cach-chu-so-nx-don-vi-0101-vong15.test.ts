// Hồi quy vòng 15 (checker vòng 14 NO-GO, 02/01/2027): mẫu phiếu
// trần + hậu tố ngăn cách/chữ-số (X6-Pro/X6se2...) khớp lặng SKU
// trần tên cắt, mẫu vắng hậu tố chữ-số kẹt Chưa chọn nguồn, phiếu
// Nx+đơn vị catalog vắng kẹt nguồn. Một implementation cấu trúc,
// không whitelist hậu tố/token/hãng: khóa mẫu/phiếu nhận hậu tố
// ngăn cách/chữ-số như X6se, trần nhắc SKU không khớp lặng, vắng
// tự Ngoài kho, Nx+đơn vị vắng tự Ngoài kho qty/tổng đúng.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (products: any[], cmd: string, isAdmin = true) =>
  parseRobotCommand(cmd, { dataset: ds(products), isAdmin, period: { year: 2027, month: 1 } } as any) as any;
const imp = (typed: string, prods: any[] = []) => parse(prods, `nhập kho ${typed} gốc 215000`);
const tkt = (typed: string, prods: any[] = [], isAdmin = true) =>
  parse(prods, `tạo phiếu thay ${typed} cho anh Hùng gốc 215000 khách 450000`, isAdmin);
const tpl = (name: string, prods: any[] = [], src = "") => parse(prods, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị:", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay loa", `Nguồn: ${src}`, "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const bareMax = product({ id: "LOA-ZELMAX", sku: "LOA-ZELMAX", name: "loa Oppo Zelvanta Max", model: "Oppo Zelvanta Max" });
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

const SUFFIXES = ["X6-Pro", "X6_Pro", "X6.Pro", "X6/Pro", "X6+Pro", "X6-Se", "X6-Se2", "X6-Pro2",
  "X6+Se2", "X6.Se2", "X6se2", "X6s2e", "X6pro2", "X6a1b2", "X6 Pro", "X6 Se2"];

describe("vòng 15 họ 1+2: hậu tố ngăn cách/chữ-số vắng Ngoài kho, trần nhắc SKU, exact đúng mọi đường", () => {
  it.each(SUFFIXES)("loa Oppo Zelvanta Max %s: nhập/phiếu/mẫu vắng-trần-exact + Excel/form trần", (s) => {
    const typed = `loa Oppo Zelvanta Max ${s}`;
    const exact = product({ id: "LOA-ZELEX", sku: "LOA-ZELEX", name: typed, model: typed.replace(/^loa /, ""), qty: 5 });
    // Nhập kho: vắng qty 1 tên giữ hậu tố, trần đỏ nhắc SKU trần
    // không cộng trần, exact đúng SKU.
    const iV = imp(typed);
    expect(iV.draft?.preview?.importQty, iV.answer).toBe(1);
    expect(norm(iV.draft.preview.name), iV.answer).toContain(norm(s));
    const iB = imp(typed, [bareMax]);
    expect(iB.draft?.preview?.checkStatus, iB.answer).toBe("red");
    expect(iB.draft.preview.sku ?? "", iB.answer).not.toBe("LOA-ZELMAX");
    expect(`${iB.answer} ${iB.warnings.join(" ")}`).toContain("LOA-ZELMAX");
    expect(imp(typed, [exact]).draft.preview.sku).toBe("LOA-ZELEX");
    // Phiếu câu lệnh + mẫu phiếu: vắng tự Ngoài kho qty 1 tổng
    // 450.000đ tên giữ hậu tố, trần Chưa chọn nguồn nhắc SKU
    // không Trong kho SKU trần, exact Trong kho đúng SKU.
    for (const run of [tkt, tpl]) {
      const v = run(typed);
      expect(v.draft?.ticket?.parts?.[0]?.qty, v.answer).toBe(1);
      expect(v.draft.total, v.answer).toBe(450000);
      expect(v.draft.ticket.parts[0].where, v.answer).toMatch(/ngoài kho/i);
      expect(norm(v.draft.ticket.parts[0].name), v.answer).toContain(norm(s));
      const b = run(typed, [bareMax]);
      expect(b.draft?.ticket?.parts?.[0]?.qty, b.answer).toBe(1);
      expect(b.draft.total, b.answer).toBe(450000);
      expect(b.draft.ticket.parts[0].where, b.answer).toMatch(/chờ khớp|chưa chọn/i);
      expect(b.draft.ticket.parts[0].sku ?? "", b.answer).not.toBe("LOA-ZELMAX");
      expect(norm(b.draft.ticket.parts[0].name), b.answer).toContain(norm(s));
      expect(`${b.answer} ${b.warnings.join(" ")}`).toContain("LOA-ZELMAX");
      const e = run(typed, [exact]);
      expect(e.draft.ticket.parts[0].where, e.answer).toMatch(/^trong kho$/i);
      expect(e.draft.ticket.parts[0].sku, e.answer).toBe("LOA-ZELEX");
      expect(e.draft.total, e.answer).toBe(450000);
    }
    // Excel + form Kho: trần đỏ nhắc ứng viên, exact ghi SKU nhập đúng.
    const xlBare: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      [typed, "Linh kiện", "", "1", "215000"],
    ] as any, [bareMax] as any);
    expect(xlBare.rows[0].checkStatus, JSON.stringify(xlBare.rows[0])).toBe("red");
    expect(xlBare.rows[0].errors.join(" ")).toContain("LOA-ZELMAX");
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      [typed, "Linh kiện", "", "1", "215000"],
      [typed, "Linh kiện", "LOA-ZELEX", "1", "215000"],
    ] as any, [bareMax, exact] as any);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("LOA-ZELEX");
    expect(xl.rows[1].checkStatus, JSON.stringify(xl.rows[1])).not.toBe("red");
    expect(xl.rows[1].sku).toBe("LOA-ZELEX");
    const form: any = validateImportRow(
      { name: typed, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [bareMax]);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-ZELMAX");
  });

  it("nhập trần cạnh exact hậu tố khác: X6-Pro/X6s2e/X6-Se preview đỏ nhắc trần, X6se2 đúng exact", () => {
    const exactSe2 = product({ id: "LOA-ZELEX", sku: "LOA-ZELEX", name: "loa Oppo Zelvanta Max X6se2", model: "Oppo Zelvanta Max X6se2", qty: 5 });
    for (const tail of ["X6-Pro", "X6s2e", "X6-Se"]) {
      const r = imp(`loa Oppo Zelvanta Max ${tail}`, [bareMax, exactSe2]);
      expect(r.draft?.preview?.checkStatus, r.answer).toBe("red");
      expect(r.draft.preview.sku ?? "", r.answer).not.toBe("LOA-ZELMAX");
      expect(r.draft.preview.importQty, r.answer).toBe(1);
      expect(`${r.answer} ${r.warnings.join(" ")}`).toContain("LOA-ZELMAX");
    }
    const ok = imp("loa Oppo Zelvanta Max X6se2", [bareMax, exactSe2]);
    expect(ok.draft.preview.sku, ok.answer).toBe("LOA-ZELEX");
    expect(ok.draft.preview.importQty, ok.answer).toBe(1);
  });

  it("hãng/token/series khác checker cùng luật hậu tố ngăn cách/chữ-số", () => {
    const cases: Array<[string, string]> = [
      ["loa Samsung Galaxy Nalvora Pro X6-Pro", "LOA-GALNALPRO"],
      ["loa Tecno Zorva Ultra X6se2", "LOA-ZORVAULTRA"],
      ["loa OnePlus Nord Zelvanta Pro X6s2e", "LOA-NORDZELPRO"],
      ["loa Wiko Zelvanta Alpha Beta Max X6-Se2", "LOA-WIKZELMAX"],
      ["loa Zelvanta Max X6pro2", "LOA-ZELMAX2"],
      ["màn hình Honor Magic Kelma X6a1b2", "MH-KELMA"],
    ];
    for (const [typed, bareSku] of cases) {
      const bareName = typed.replace(/\s+X\d+[^\s]*$/, "");
      const bare = product({ id: bareSku, sku: bareSku, name: bareName, model: bareName.replace(/^(loa|màn hình) /, "") });
      const exact = product({ id: `${bareSku}EX`, sku: `${bareSku}EX`, name: typed, model: typed.replace(/^(loa|màn hình) /, ""), qty: 5 });
      const v = tkt(typed);
      expect(v.draft?.ticket?.parts?.[0]?.where, `${typed}: ${v.answer}`).toMatch(/ngoài kho/i);
      expect(v.draft.total, v.answer).toBe(450000);
      const b = tpl(typed, [bare]);
      expect(b.draft.ticket.parts[0].where, `${typed}: ${b.answer}`).toMatch(/chờ khớp|chưa chọn/i);
      expect(b.draft.ticket.parts[0].sku ?? "", b.answer).not.toBe(bareSku);
      expect(`${b.answer} ${b.warnings.join(" ")}`).toContain(bareSku);
      expect(tkt(typed, [exact]).draft.ticket.parts[0].sku, typed).toBe(`${bareSku}EX`);
      expect(imp(typed, [bare]).draft.preview.checkStatus, typed).toBe("red");
    }
  });

  it("exact khác dạng gõ ngăn cách/dính vẫn đúng SKU phiếu + mẫu", () => {
    const pairs: Array<[string, string]> = [
      ["loa Oppo Zelvanta Max X6-Pro", "loa Oppo Zelvanta Max X6pro"],
      ["loa Oppo Zelvanta Max X6pro", "loa Oppo Zelvanta Max X6 Pro"],
      ["loa Oppo Zelvanta Max X6-Se2", "loa Oppo Zelvanta Max X6se2"],
      ["loa Oppo Zelvanta Max X6se2", "loa Oppo Zelvanta Max X6-Se2"],
    ];
    for (const [typed, catName] of pairs) {
      const exact = product({ id: "LOA-ZELXFORM", sku: "LOA-ZELXFORM", name: catName, model: catName.replace(/^loa /, ""), qty: 5 });
      expect(tkt(typed, [exact]).draft.ticket.parts[0].sku, `${typed} vs ${catName}`).toBe("LOA-ZELXFORM");
      expect(tpl(typed, [exact]).draft.ticket.parts[0].sku, `${typed} vs ${catName}`).toBe("LOA-ZELXFORM");
      expect(imp(typed, [exact]).draft?.preview?.sku, `${typed} vs ${catName}`).toBe("LOA-ZELXFORM");
    }
  });
});

describe("vòng 15 họ 3: phiếu Nx+đơn vị vắng tự Ngoài kho qty/tổng đúng, exact/trong kho giữ luật", () => {
  it.each([
    ["loa Oppo Zelvanta Delta 2X cái", 2],
    ["loa Oppo Zelvanta Delta 2x chiếc", 2],
    ["loa Oppo Zelvanta Delta x2 cái", 2],
    ["loa Oppo Zelvanta Delta 3X cái", 3],
    ["loa Wiko Zelvanta Alpha Beta Gamma Delta Epsilon Zeta Delta 2X cái", 2],
    ["loa OnePlus Nord Zelvanta Pro 2X cái", 2],
    ["loa Motorola Moto Zelvanta 2X cái", 2],
    ["loa Honor Magic Zelvanta 2X cái", 2],
    ["loa iQOO Neo Zelvanta 2X cái", 2],
    ["loa Oppo Reno Zelvanta 2X cái", 2],
    ["loa Tecno Spark Zelvanta 2X cái", 2],
  ])("%s vắng: phiếu Ngoài kho qty %i tổng đúng tên sạch + nhập qty đúng", (typed, qty) => {
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(qty);
    expect(t.draft.total, t.answer).toBe(450000 * qty);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
    expect(t.draft.ticket.parts[0].name, t.answer).not.toMatch(/\d[xX]\b/);
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
    expect(i.draft.preview.name, i.answer).not.toMatch(/\d[xX]$/);
  });

  it("exact trọn cụm trong kho đúng SKU qty 2, hết tồn Chưa chọn nguồn, ghi trong kho vắng chờ, trần series ngắn chờ nhắc SKU", () => {
    const typed = "loa Oppo Zelvanta Delta 2X cái";
    const exact = product({ id: "LOA-ZELDELTA", sku: "LOA-ZELDELTA", name: "loa Oppo Zelvanta Delta", model: "Oppo Zelvanta Delta", qty: 5 });
    const e = tkt(typed, [exact]);
    expect(e.draft.ticket.parts[0].where, e.answer).toMatch(/^trong kho$/i);
    expect(e.draft.ticket.parts[0].sku).toBe("LOA-ZELDELTA");
    expect(e.draft.ticket.parts[0].qty).toBe(2);
    expect(e.draft.total).toBe(900000);
    const out = tkt(typed, [{ ...exact, qty: 0 }]);
    expect(out.draft.ticket.parts[0].where, out.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(`${out.answer} ${out.warnings.join(" ")}`).toMatch(/Hết hàng/);
    const inside = parse([], "tạo phiếu thay loa trong kho Oppo Zelvanta Delta 2X cái cho anh Hùng gốc 215000 khách 450000");
    expect(inside.draft?.ticket?.parts?.[0]?.where, inside.answer).toMatch(/chờ khớp|chưa chọn/i);
    const shortBare = product({ id: "LOA-ZEL", sku: "LOA-ZEL", name: "loa Oppo Zelvanta", model: "Oppo Zelvanta" });
    const v = tkt(typed, [shortBare]);
    expect(v.draft?.ticket?.parts?.[0]?.where, v.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(v.draft.ticket.parts[0].qty).toBe(2);
    expect(v.draft.ticket.parts[0].sku ?? "").not.toBe("LOA-ZEL");
    expect(`${v.answer} ${v.warnings.join(" ")}`).toContain("LOA-ZEL");
  });

  it("đuôi hậu tố + Nx+đơn vị vắng Ngoài kho qty 2, trần chờ nhắc SKU, exact đúng SKU; không đơn vị chặn", () => {
    for (const s of ["X6se2", "X6-Pro", "X6-Se2", "X6s2e"]) {
      const typed = `loa Oppo Zelvanta Max ${s} 2X cái`;
      const v = tkt(typed);
      expect(v.draft?.ticket?.parts?.[0]?.qty, `${typed}: ${v.answer}`).toBe(2);
      expect(v.draft.total, v.answer).toBe(900000);
      expect(v.draft.ticket.parts[0].where, v.answer).toMatch(/ngoài kho/i);
      expect(norm(v.draft.ticket.parts[0].name), v.answer).toContain(norm(s));
      const b = tkt(typed, [bareMax]);
      expect(b.draft.ticket.parts[0].where, `${typed}: ${b.answer}`).toMatch(/chờ khớp|chưa chọn/i);
      expect(b.draft.ticket.parts[0].qty, b.answer).toBe(2);
      expect(b.draft.ticket.parts[0].sku ?? "", b.answer).not.toBe("LOA-ZELMAX");
      expect(`${b.answer} ${b.warnings.join(" ")}`).toContain("LOA-ZELMAX");
      const exact = product({ id: "LOA-ZELEX2", sku: "LOA-ZELEX2", name: `loa Oppo Zelvanta Max ${s}`, model: `Oppo Zelvanta Max ${s}`, qty: 5 });
      const e = tkt(typed, [exact]);
      expect(e.draft.ticket.parts[0].sku, `${typed}: ${e.answer}`).toBe("LOA-ZELEX2");
      expect(e.draft.ticket.parts[0].qty, e.answer).toBe(2);
      expect(imp(typed).draft?.preview?.importQty, typed).toBe(2);
      expect(tkt(`loa Oppo Zelvanta Max ${s} 2X`).draft, s).toBeNull();
    }
    expect(tkt("loa Oppo Zelvanta Delta 2X").draft).toBeNull();
  });

  it("XN+hậu tố+đơn vị vắng chặn hỏi rõ, exact qty 1 đúng SKU; SALES không lộ giá gốc; hai model chặn", () => {
    for (const s of ["X6se2", "X6-Pro", "X6-Se2"]) {
      const typed = `loa Oppo Zelvanta Max ${s} cái`;
      expect(tkt(typed).draft, `${typed}`).toBeNull();
      const exact = product({ id: "LOA-ZELUNIT", sku: "LOA-ZELUNIT", name: `loa Oppo Zelvanta Max ${s}`, model: `Oppo Zelvanta Max ${s}`, qty: 5 });
      const e = tkt(typed, [exact]);
      expect(e.draft?.ticket?.parts?.[0]?.sku, `${typed}: ${e.answer}`).toBe("LOA-ZELUNIT");
      expect(e.draft.ticket.parts[0].qty, e.answer).toBe(1);
    }
    const sales = tkt("loa Oppo Zelvanta Delta 2X cái", [], false);
    expect(sales.answer).not.toContain("215.000");
    expect(sales.draft?.ticket?.parts?.[0]?.cost ?? null).toBeNull();
    expect(sales.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const two = parse([], "tạo phiếu thay loa Oppo Zelvanta Max X6se2 và mic Sony Brivon Ultra X3 cho anh Hùng gốc 215000 khách 450000");
    expect(two.draft, two.answer).toBeNull();
  });
});
