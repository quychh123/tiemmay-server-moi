// Hồi quy vòng 16 (checker vòng 15 NO-GO, 02/01/2027): mẫu phiếu
// Nx+đơn vị qty 1 lặng/kẹt nguồn, nhập kho hậu tố hai ngăn cách
// X6-<chữ>-<chữ> + trần vàng SKU tự sinh lặng, phiếu "N X cái"
// cách chữ qty 1 lặng, nhập Nx+đơn vị tên dính SL. Một
// implementation không whitelist hãng/token/hậu tố/đơn vị: mẫu
// qua cùng cổng SL/model như phiếu câu lệnh, SKU không lấy hậu
// tố chuỗi gạch nối model, N X đơn vị là SL rõ, tên nhập bỏ
// nhãn SL + danh từ lặp.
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
const tpl = (name: string, prods: any[] = [], src = "", isAdmin = true) => parse(prods, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị:", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay loa", `Nguồn: ${src}`, "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n"), isAdmin);
const bareMax = product({ id: "LOA-ZELMAX", sku: "LOA-ZELMAX", name: "loa Oppo Zelvanta Max", model: "Oppo Zelvanta Max" });
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

describe("vòng 16 họ 1: mẫu phiếu Nx/N X/N+đơn vị vắng Ngoài kho, exact/trần/nguồn đúng qty/tổng/tên/SKU", () => {
  it.each([
    ["loa Tecno Pova Velora 2X cái", 2],
    ["loa Realme Narzo Velora 3X chiếc", 3],
    ["loa Motorola Edge Velora 2X bộ", 2],
    ["pin Nothing CMF Velora 2X cái", 2],
    ["màn hình Xiaomi Poco Velora 2 X cái", 2],
    ["camera sau Samsung Galaxy Nalvora 2 cái", 2],
    ["chân sạc Honor Magic Velora x2 cái", 2],
    ["mic OnePlus Nord Velora 4X pcs", 4],
    ["loa Wiko Zelvanta Alpha Beta Delta SL 3", 3],
    ["loa Infinix Hot Velora Pro 2 cái", 2],
  ])("mẫu %s vắng: Ngoài kho qty %i tổng đúng tên sạch", (name, qty) => {
    const m = tpl(name);
    expect(m.draft?.ticket?.parts?.[0]?.qty, m.answer).toBe(qty);
    expect(m.draft.total, m.answer).toBe(450000 * qty);
    expect(m.draft.ticket.parts[0].where, m.answer).toMatch(/ngoài kho/i);
    expect(m.draft.ticket.parts[0].name, m.answer).not.toMatch(/\d[xX]\b|\bSL\b/);
    expect(m.draft.ticket.parts[0].sku ?? "", m.answer).toBe("");
  });

  it("mẫu exact/trần ngắn/hậu tố+Nx/nguồn rõ/SALES đúng qty nguồn SKU", () => {
    const exact = product({ id: "LOA-POVVEL", sku: "LOA-POVVEL", name: "loa Tecno Pova Velora", model: "Tecno Pova Velora", qty: 5 });
    for (const name of ["loa Tecno Pova Velora 2X cái", "loa Tecno Pova Velora 2 cái", "loa Tecno Pova Velora 2 X cái"]) {
      const e = tpl(name, [exact]);
      expect(e.draft.ticket.parts[0].where, e.answer).toMatch(/^trong kho$/i);
      expect(e.draft.ticket.parts[0].sku, e.answer).toBe("LOA-POVVEL");
      expect(e.draft.ticket.parts[0].qty, e.answer).toBe(2);
      expect(e.draft.total, e.answer).toBe(900000);
    }
    const shortBare = product({ id: "LOA-POVA", sku: "LOA-POVA", name: "loa Tecno Pova", model: "Tecno Pova" });
    const b = tpl("loa Tecno Pova Velora 2X cái", [shortBare]);
    expect(b.draft.ticket.parts[0].where, b.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(b.draft.ticket.parts[0].qty, b.answer).toBe(2);
    expect(b.draft.ticket.parts[0].sku ?? "", b.answer).not.toBe("LOA-POVA");
    expect(`${b.answer} ${b.warnings.join(" ")}`).toContain("LOA-POVA");
    for (const s of ["X7-Ultra", "X7ultra2", "X7-Ultra-Plus"]) {
      const typed = `loa Oppo Zelvanta Max ${s} 2X cái`;
      const v = tpl(typed);
      expect(v.draft.ticket.parts[0].where, v.answer).toMatch(/ngoài kho/i);
      expect(v.draft.ticket.parts[0].qty, v.answer).toBe(2);
      expect(v.draft.total, v.answer).toBe(900000);
      expect(norm(v.draft.ticket.parts[0].name), v.answer).toContain(norm(s));
      const bb = tpl(typed, [bareMax]);
      expect(bb.draft.ticket.parts[0].where, bb.answer).toMatch(/chờ khớp|chưa chọn/i);
      expect(bb.draft.ticket.parts[0].qty, bb.answer).toBe(2);
      expect(`${bb.answer} ${bb.warnings.join(" ")}`).toContain("LOA-ZELMAX");
      const ex = product({ id: "LOA-ZELEX16", sku: "LOA-ZELEX16", name: `loa Oppo Zelvanta Max ${s}`, model: `Oppo Zelvanta Max ${s}`, qty: 5 });
      const ee = tpl(typed, [ex]);
      expect(ee.draft.ticket.parts[0].sku, ee.answer).toBe("LOA-ZELEX16");
      expect(ee.draft.ticket.parts[0].qty, ee.answer).toBe(2);
    }
    const outside = tpl("loa Tecno Pova Velora 2X cái", [exact], "Ngoài kho");
    expect(outside.draft.ticket.parts[0].where, outside.answer).toMatch(/ngoài kho/i);
    expect(outside.draft.ticket.parts[0].qty, outside.answer).toBe(2);
    expect(outside.draft.ticket.parts[0].sku ?? "", outside.answer).toBe("");
    const inside = tpl("loa Tecno Pova Velora 2X cái", [], "Trong kho");
    expect(inside.draft.ticket.parts[0].where, inside.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(inside.draft.ticket.parts[0].qty, inside.answer).toBe(2);
    const sales = tpl("loa Tecno Pova Velora 2X cái", [], "", false);
    expect(sales.draft.ticket.parts[0].qty, sales.answer).toBe(2);
    expect(sales.draft.ticket.parts[0].cost ?? null, sales.answer).toBeNull();
    expect(sales.answer).not.toContain("215.000");
    // Số đời + loại từ / đuôi XN+đơn vị không thành SL lặng.
    const ip = tpl("pin iPhone 12 cái");
    expect(ip.draft.ticket.parts[0].qty, ip.answer).toBe(1);
    const x43 = tpl("màn hình Vivo X43 cái");
    expect(x43.draft.ticket.parts[0].qty, x43.answer).toBe(1);
  });
});

describe("vòng 16 họ 2: hậu tố nhiều ngăn cách + trần đỏ nhắc ứng viên mọi đường, vắng tên đầy đủ, exact đúng SKU", () => {
  it.each([
    "X6-Pro-Max", "X6_Pro_Max", "X6.Pro.Max", "X6/Pro/Max", "X6+Pro+Max",
    "X6-Pro-Max-Ultra", "X7-Ultra-Plus", "X6-Fe-Max2", "Delta-Pro-Max",
  ])("loa Oppo Zelvanta Max %s: nhập trần đỏ, vắng không SKU hậu tố, phiếu/mẫu trần chờ vắng Ngoài, Excel/form đỏ", (s) => {
    const typed = `loa Oppo Zelvanta Max ${s}`;
    const iB = imp(typed, [bareMax]);
    expect(iB.draft?.preview?.checkStatus, iB.answer).toBe("red");
    expect(iB.draft.preview.sku ?? "", iB.answer).not.toBe("LOA-ZELMAX");
    expect(`${iB.answer} ${iB.warnings.join(" ")}`).toContain("LOA-ZELMAX");
    const iV = imp(typed);
    expect(iV.draft?.preview?.importQty, iV.answer).toBe(1);
    expect(norm(iV.draft.preview.name), iV.answer).toContain(norm(s));
    expect(norm(iV.draft.preview.sku ?? ""), iV.answer).not.toBe(norm(s.split(/[^A-Za-z0-9]+/).slice(-2).join("-")));
    for (const run of [tkt, tpl]) {
      const b = run(typed, [bareMax]);
      expect(b.draft.ticket.parts[0].where, b.answer).toMatch(/chờ khớp|chưa chọn/i);
      expect(b.draft.ticket.parts[0].sku ?? "", b.answer).not.toBe("LOA-ZELMAX");
      expect(`${b.answer} ${b.warnings.join(" ")}`).toContain("LOA-ZELMAX");
      const v = run(typed);
      expect(v.draft.ticket.parts[0].where, v.answer).toMatch(/ngoài kho/i);
      expect(v.draft.total, v.answer).toBe(450000);
    }
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      [typed, "Linh kiện", "", "1", "215000"],
    ] as any, [bareMax] as any);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("LOA-ZELMAX");
    const form: any = validateImportRow(
      { name: typed, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [bareMax]);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-ZELMAX");
  });

  it("hãng/loại khác hậu tố hai ngăn cách trần đỏ, exact đúng SKU, SKU ghi rõ đứng riêng vẫn nhận", () => {
    const bare = product({ id: "MH-NALPRO", sku: "MH-NALPRO", name: "màn hình Samsung Galaxy Nalvora Pro", model: "Samsung Galaxy Nalvora Pro" });
    const typed = "màn hình Samsung Galaxy Nalvora Pro X7-Ultra-Plus";
    const iB = imp(typed, [bare]);
    expect(iB.draft?.preview?.checkStatus, iB.answer).toBe("red");
    expect(`${iB.answer} ${iB.warnings.join(" ")}`).toContain("MH-NALPRO");
    const exact = product({ id: "MH-NALEX", sku: "MH-NALEX", name: typed, model: typed.replace(/^màn hình /, ""), qty: 5 });
    expect(imp(typed, [exact]).draft.preview.sku).toBe("MH-NALEX");
    expect(tkt(typed, [exact]).draft.ticket.parts[0].sku).toBe("MH-NALEX");
    expect(tpl(typed, [exact]).draft.ticket.parts[0].sku).toBe("MH-NALEX");
    const withSku = imp("loa Tecno Pova Velora mã LOA-NEW16");
    expect(withSku.draft?.preview?.sku, withSku.answer).toBe("LOA-NEW16");
  });
});

describe("vòng 16 họ 3: N X đơn vị cách chữ phiếu/nhập/mẫu qty/tổng đúng mọi hãng/loại", () => {
  it.each([
    ["loa Tecno Pova Velora 2 X chiếc", 2],
    ["pin Realme Narzo Velora 3 x bộ", 3],
    ["màn hình Motorola Edge Velora 2 × cái", 2],
    ["loa Nothing CMF Velora 4 X pcs", 4],
    ["mic Xiaomi Poco Velora 2 X cái mic", 2],
  ])("%s vắng: phiếu+nhập+mẫu qty %i tổng/tên sạch", (typed, qty) => {
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(qty);
    expect(t.draft.total, t.answer).toBe(450000 * qty);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
    expect(i.draft.preview.name, i.answer).not.toMatch(/\bSL\b/);
    const m = tpl(typed);
    expect(m.draft?.ticket?.parts?.[0]?.qty, m.answer).toBe(qty);
    expect(m.draft.total, m.answer).toBe(450000 * qty);
    expect(m.draft.ticket.parts[0].where, m.answer).toMatch(/ngoài kho/i);
  });

  it("N X đơn vị exact đúng SKU qty đúng, trần chờ nhắc SKU", () => {
    const exact = product({ id: "LOA-POVVEL", sku: "LOA-POVVEL", name: "loa Tecno Pova Velora", model: "Tecno Pova Velora", qty: 5 });
    const e = tkt("loa Tecno Pova Velora 2 X cái", [exact]);
    expect(e.draft.ticket.parts[0].sku, e.answer).toBe("LOA-POVVEL");
    expect(e.draft.ticket.parts[0].qty, e.answer).toBe(2);
    expect(e.draft.total, e.answer).toBe(900000);
    expect(imp("loa Tecno Pova Velora 2 X cái", [exact]).draft.preview.sku).toBe("LOA-POVVEL");
    const shortBare = product({ id: "LOA-POVA", sku: "LOA-POVA", name: "loa Tecno Pova", model: "Tecno Pova" });
    const b = tkt("loa Tecno Pova Velora 2 X cái", [shortBare]);
    expect(b.draft.ticket.parts[0].where, b.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(b.draft.ticket.parts[0].qty, b.answer).toBe(2);
    expect(`${b.answer} ${b.warnings.join(" ")}`).toContain("LOA-POVA");
  });
});

describe("vòng 16 họ 4: Nx+đơn vị + từ thừa sau đơn vị tên sạch mọi đường", () => {
  it.each([
    "loa Tecno Pova Velora 2X cái loa",
    "loa Tecno Pova Velora 2X chiếc loa",
    "loa Tecno Pova Velora 2X bộ loa",
    "loa Tecno Pova Velora 2X cái.",
    "pin Realme Narzo Velora 3X cái pin",
    "loa Motorola Edge Velora 2 X cái loa",
  ])("nhập %s: qty đúng tên không SL không danh từ lặp", (typed) => {
    const qty = typed.includes("3X") ? 3 : 2;
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
    expect(i.draft.preview.name, i.answer).not.toMatch(/\bSL\b/);
    const toks = i.draft.preview.name.toLowerCase().split(/\s+/);
    expect(toks[toks.length - 1], i.answer).not.toBe(toks[0]);
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(qty);
    expect(t.draft.total, t.answer).toBe(450000 * qty);
    expect(t.draft.ticket.parts[0].name, t.answer).not.toMatch(/\bSL\b/);
    const m = tpl(typed);
    expect(m.draft?.ticket?.parts?.[0]?.qty, m.answer).toBe(qty);
    expect(m.draft.total, m.answer).toBe(450000 * qty);
    expect(m.draft.ticket.parts[0].name, m.answer).not.toMatch(/\bSL\b/);
  });
});
