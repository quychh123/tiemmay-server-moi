// Hồi quy vòng 14 (checker vòng 13 NO-GO, 02/01/2027): series
// NĂM TỪ/DÀI + XN thành SL lặng nhân qty/tổng, Nx sau series dài
// và sau đuôi XN+hậu tố (X6 Max/FE 2X) không chặn tên dính/cắt,
// hãng con Galaxy/Redmi/Pixel + series lạ XN phiếu/mẫu vắng kẹt
// Chưa chọn nguồn tên cắt + mẫu trần khớp lặng SKU trần, hậu tố
// XN hai chữ X6se/fe/gt kẹt nguồn. Một implementation cấu trúc,
// không whitelist series/hãng con/hậu tố/token: khóa + cổng mơ
// hồ + guard đuôi nhận series dài tùy ý neo loại/hãng, hãng con
// là một phần khóa, hậu tố XN cụm chữ tùy ý; đuôi XN không thành
// SL, Nx bằng chứng qty đúng tên sạch SKU/không thì chặn, vắng
// tự Ngoài kho, trần nhắc SKU không khớp lặng, exact đúng SKU.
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
const tpl = (name: string, src = "") => ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị:", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay loa", `Nguồn: ${src}`, "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n");
const bareOf = (typed: string, sku: string) => product({
  id: sku, sku, name: typed.replace(/\s+X\d+[a-zA-Z]*$/, ""),
  model: typed.replace(/^loa\s+/i, "").replace(/\s+X\d+[a-zA-Z]*$/, ""),
});
const exactOf = (typed: string, sku: string) => product({
  id: sku, sku, name: typed, model: typed.replace(/^loa\s+/i, ""), qty: 5,
});

describe("vòng 14 họ 1: series 1/2/3/4/5/6/7 từ + XN qty 1, vắng Ngoài kho, trần nhắc, exact đúng SKU", () => {
  it.each([
    "loa Tecno Nalvora X6",
    "loa Tecno Nalvora Max X6",
    "loa Tecno Nalvora Turbo Max X6",
    "loa Tecno Nalvora Alpha Turbo Max X6",
    "loa Tecno Nalvora Alpha Beta Turbo Max X6",
    "loa Tecno Nalvora Alpha Beta Gamma Turbo Max X6",
    "loa Tecno Nalvora Alpha Beta Gamma Delta Turbo Max X6",
    "loa Nalvora Alpha Beta Gamma Delta Turbo Max X6",
  ])("%s vắng: nhập qty 1 tổng 215.000đ tên đầy đủ + phiếu/mẫu Ngoài kho qty 1 tổng 450.000đ", (typed) => {
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.answer, i.answer).toContain("tổng tiền nhập 215.000đ");
    expect(i.draft.preview.name, i.answer).toMatch(/Max X6|Nalvora X6/);
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
    expect(t.draft.ticket.parts[0].name, t.answer).toMatch(/Nalvora/);
    expect(t.draft.ticket.parts[0].name, t.answer).toMatch(/X6/);
    expect(t.draft.ticket.parts[0].sku ?? "", t.answer).toBe("");
    const m = parse([], tpl(typed));
    expect(m.draft?.ticket?.parts?.[0]?.where, m.answer).toMatch(/ngoài kho/i);
    expect(m.draft.total, m.answer).toBe(450000);
  });

  it.each([
    "loa Tecno Nalvora Alpha Beta Turbo Max X6",
    "loa Tecno Nalvora Alpha Beta Gamma Delta Turbo Max X6",
  ])("%s trần/exact: trần đỏ/Chưa chọn nguồn nhắc SKU không cộng/khớp trần, exact qty 1 đúng SKU mọi đường", (typed) => {
    const bare = bareOf(typed, "LOA-NALVORA-BARE");
    const exact = exactOf(typed, "LOA-NALVORA-X6");
    const iBare = imp(typed, [bare]);
    expect(iBare.draft?.preview?.importQty, iBare.answer).toBe(1);
    expect(iBare.draft.preview.sku ?? "", iBare.answer).not.toBe("LOA-NALVORA-BARE");
    expect(iBare.draft.preview.checkStatus, iBare.answer).toBe("red");
    expect(iBare.draft.preview.errors.join(" "), iBare.answer).toContain("LOA-NALVORA-BARE");
    const tBare = tkt(typed, [bare]);
    expect(tBare.draft?.ticket?.parts?.[0]?.qty, tBare.answer).toBe(1);
    expect(tBare.draft.ticket.parts[0].where, tBare.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(tBare.draft.ticket.parts[0].sku ?? "", tBare.answer).not.toBe("LOA-NALVORA-BARE");
    expect(`${tBare.answer} ${tBare.warnings.join(" ")}`).toContain("LOA-NALVORA-BARE");
    const mBare = parse([bare], tpl(typed));
    expect(mBare.draft?.ticket?.parts?.[0]?.where, mBare.answer).not.toBe("trong kho");
    expect(mBare.draft.ticket.parts[0].sku ?? "", mBare.answer).not.toBe("LOA-NALVORA-BARE");
    const iExact = imp(typed, [exact]);
    expect(iExact.draft?.preview?.importQty, iExact.answer).toBe(1);
    expect(iExact.draft.preview.sku, iExact.answer).toBe("LOA-NALVORA-X6");
    expect(iExact.draft.preview.afterQty, iExact.answer).toBe(6);
    const tExact = tkt(typed, [exact]);
    expect(tExact.draft?.ticket?.parts?.[0]?.qty, tExact.answer).toBe(1);
    expect(tExact.draft.ticket.parts[0].where, tExact.answer).toMatch(/trong kho/i);
    expect(tExact.draft.ticket.parts[0].sku, tExact.answer).toBe("LOA-NALVORA-X6");
    const mExact = parse([exact], tpl(typed));
    expect(mExact.draft?.ticket?.parts?.[0]?.sku, mExact.answer).toBe("LOA-NALVORA-X6");
  });

  it.each([
    "loa Tecno Nalvora Alpha Beta Gamma Delta 2X",
    "loa Tecno Nalvora Alpha Beta Gamma Delta x2",
    "loa Tecno Nalvora Alpha Beta Gamma Delta 2x",
    "loa Honor Magic Nalvora RSR Porsche Design 2X",
  ])("Nx/xN sau series dài không bằng chứng %s: nhập + phiếu chặn hỏi rõ draft null", (typed) => {
    expect(imp(typed).draft, imp(typed).answer).toBeNull();
    expect(tkt(typed).draft, tkt(typed).answer).toBeNull();
  });

  it("Nx series dài có bằng chứng đơn vị/trần/exact: qty 2 tên trọn cụm đúng SKU/tổng", () => {
    const typed = "loa Tecno Nalvora Alpha Beta Gamma Delta";
    const unit = imp(`${typed} 2X cái`);
    expect(unit.draft?.preview?.importQty, unit.answer).toBe(2);
    expect(unit.answer, unit.answer).toContain("tổng tiền nhập 430.000đ");
    expect(unit.draft.preview.name, unit.answer).toMatch(/Delta/);
    expect(unit.draft.preview.name, unit.answer).not.toMatch(/\d[xX]$/);
    const bare = bareOf(`${typed} X6`, "LOA-NALDELTA");
    const iBare = imp(`${typed} 2X`, [bare]);
    expect(iBare.draft?.preview?.importQty, iBare.answer).toBe(2);
    expect(iBare.draft.preview.sku, iBare.answer).toBe("LOA-NALDELTA");
    const tBare = tkt(`${typed} 2X`, [bare]);
    expect(tBare.draft?.ticket?.parts?.[0]?.qty, tBare.answer).toBe(2);
    expect(tBare.draft.ticket.parts[0].sku, tBare.answer).toBe("LOA-NALDELTA");
    expect(tBare.draft.ticket.parts[0].name, tBare.answer).toMatch(/Delta/);
    expect(tBare.draft.total, tBare.answer).toBe(900000);
    // Exact X6 + gõ 2X (khác số đuôi): chặn hỏi rõ fail-safe
    // hoặc qty 2 đúng SKU exact — không lặng sai SKU/tên/tổng
    // (đúng luật probe checker vòng 13).
    const exact = exactOf(`${typed} X6`, "LOA-NALDELTAX6");
    const iExact = imp(`${typed} 2X`, [exact]);
    if (iExact.draft) {
      expect(iExact.draft.preview.importQty, iExact.answer).toBe(2);
      expect(iExact.draft.preview.sku, iExact.answer).toBe("LOA-NALDELTAX6");
    }
    const tExact = tkt(`${typed} 2X`, [exact]);
    if (tExact.draft) {
      expect(tExact.draft.ticket.parts[0].qty, tExact.answer).toBe(2);
      expect(tExact.draft.ticket.parts[0].sku, tExact.answer).toBe("LOA-NALDELTAX6");
      expect(tExact.draft.ticket.parts[0].name, tExact.answer).toMatch(/Delta/);
      expect(tExact.draft.total, tExact.answer).toBe(900000);
    }
  });
});

describe("vòng 14 họ 1b: Nx sau đuôi XN+hậu tố / X6se cùng luật bằng chứng", () => {
  it.each([
    "loa Oppo Nalvora X6 Max 2X", "loa Oppo Nalvora X6 FE 2X",
    "loa Oppo Nalvora X6 Pro 2X", "loa Oppo Nalvora X6 Ultra x2",
    "loa Oppo Nalvora X6se 2X", "loa Oppo Nalvora X6 Max Pro 2X",
  ])("không bằng chứng %s: nhập + phiếu chặn hỏi rõ draft null", (typed) => {
    expect(imp(typed).draft, imp(typed).answer).toBeNull();
    expect(tkt(typed).draft, tkt(typed).answer).toBeNull();
  });

  it("đơn vị/trần/exact đuôi+hậu tố: qty 2 tên sạch đúng SKU/tổng nhập + phiếu", () => {
    const unit = imp("loa Oppo Nalvora X6 Max 2X cái");
    expect(unit.draft?.preview?.importQty, unit.answer).toBe(2);
    expect(unit.answer, unit.answer).toContain("tổng tiền nhập 430.000đ");
    expect(unit.draft.preview.name, unit.answer).toMatch(/X6 Max/);
    expect(unit.draft.preview.name, unit.answer).not.toMatch(/\d[xX]$/);
    const unitT = tkt("loa Oppo Nalvora X6 Max 2X cái");
    expect(unitT.draft?.ticket?.parts?.[0]?.qty, unitT.answer).toBe(2);
    expect(unitT.draft.ticket.parts[0].where, unitT.answer).toMatch(/ngoài kho/i);
    expect(unitT.draft.ticket.parts[0].name, unitT.answer).toMatch(/X6 Max/);
    expect(unitT.draft.total, unitT.answer).toBe(900000);
    const bare = exactOf("loa Oppo Nalvora X6 Max", "LOA-NALX6MAX");
    const iBare = imp("loa Oppo Nalvora X6 Max 2X", [bare]);
    expect(iBare.draft?.preview?.importQty, iBare.answer).toBe(2);
    expect(iBare.draft.preview.sku, iBare.answer).toBe("LOA-NALX6MAX");
    const tBare = tkt("loa Oppo Nalvora X6 Max 2X", [bare]);
    expect(tBare.draft?.ticket?.parts?.[0]?.qty, tBare.answer).toBe(2);
    expect(tBare.draft.ticket.parts[0].sku, tBare.answer).toBe("LOA-NALX6MAX");
    expect(tBare.draft.total, tBare.answer).toBe(900000);
    const exact = exactOf("loa Oppo Nalvora X6 Max X2", "LOA-NALX6MAXX2");
    const iExact = imp("loa Oppo Nalvora X6 Max 2X", [exact]);
    expect(iExact.draft?.preview?.importQty, iExact.answer).toBe(2);
    expect(iExact.draft.preview.sku, iExact.answer).toBe("LOA-NALX6MAXX2");
    const tExact = tkt("loa Oppo Nalvora X6 Max 2X", [exact]);
    expect(tExact.draft?.ticket?.parts?.[0]?.qty, tExact.answer).toBe(2);
    expect(tExact.draft.ticket.parts[0].sku, tExact.answer).toBe("LOA-NALX6MAXX2");
    expect(tExact.draft.ticket.parts[0].name, tExact.answer).toMatch(/X6 Max/);
    const bareSe = exactOf("loa Oppo Nalvora X6se", "LOA-NALX6SE");
    const tSe = tkt("loa Oppo Nalvora X6se 2X", [bareSe]);
    expect(tSe.draft?.ticket?.parts?.[0]?.qty, tSe.answer).toBe(2);
    expect(tSe.draft.ticket.parts[0].sku, tSe.answer).toBe("LOA-NALX6SE");
    expect(tSe.draft.total, tSe.answer).toBe(900000);
  });

  it.each([
    "loa Tecno Nalvora Alpha Beta Gamma Max X6 cái",
    "loa Samsung Galaxy Nalvora Pro X6 cái",
    "loa Oppo Nalvora Max X6se cái",
    "loa Oppo Nalvora X6 Max X2 cái",
  ])("XN hoa+đơn vị %s: chặn hỏi rõ nhập + phiếu, exact mới qty 1", (typed) => {
    expect(imp(typed).draft, imp(typed).answer).toBeNull();
    expect(tkt(typed).draft, tkt(typed).answer).toBeNull();
  });

  it("XN+đơn vị exact catalog: qty 1 đúng SKU, đơn vị là loại từ", () => {
    const exact = exactOf("loa Samsung Galaxy Nalvora Pro X6", "LOA-GALNALX6");
    const i = imp("loa Samsung Galaxy Nalvora Pro X6 cái", [exact]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.sku, i.answer).toBe("LOA-GALNALX6");
  });
});

describe("vòng 14 họ 2: hãng con Galaxy/Redmi/Pixel + series lạ XN mọi đường", () => {
  it.each([
    "loa Samsung Galaxy Nalvora X6", "loa Samsung Galaxy Nalvora Pro X6",
    "loa Xiaomi Redmi Nalvora X6", "loa Xiaomi Redmi Note Nalvora Pro Plus X6",
    "loa Google Pixel Nalvora Pro X6", "loa Samsung Galaxy Z Fold Nalvora X6",
  ])("%s vắng: nhập qty 1 tên đầy đủ + phiếu/mẫu tự Ngoài kho qty 1 tổng 450.000đ tên đầy đủ", (typed) => {
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.name, i.answer).toMatch(/Nalvora/);
    expect(i.draft.preview.name, i.answer).toMatch(/X6/);
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
    expect(t.draft.ticket.parts[0].name, t.answer).toMatch(/Nalvora/);
    expect(t.draft.ticket.parts[0].name, t.answer).toMatch(/X6/);
    const m = parse([], tpl(typed));
    expect(m.draft?.ticket?.parts?.[0]?.where, m.answer).toMatch(/ngoài kho/i);
    expect(m.draft.total, m.answer).toBe(450000);
  });

  it("trần hãng con: nhập đỏ + phiếu/mẫu Chưa chọn nguồn nhắc SKU, không khớp trần lặng; exact đúng SKU", () => {
    const typed = "loa Samsung Galaxy Nalvora Pro X6";
    const bare = bareOf(typed, "LOA-GALNAL");
    const exact = exactOf(typed, "LOA-GALNALX6");
    const iBare = imp(typed, [bare]);
    expect(iBare.draft?.preview?.importQty, iBare.answer).toBe(1);
    expect(iBare.draft.preview.sku ?? "", iBare.answer).not.toBe("LOA-GALNAL");
    expect(iBare.draft.preview.checkStatus, iBare.answer).toBe("red");
    expect(iBare.draft.preview.errors.join(" "), iBare.answer).toContain("LOA-GALNAL");
    for (const r of [tkt(typed, [bare]), parse([bare], tpl(typed))]) {
      expect(r.draft?.ticket?.parts?.[0]?.qty, r.answer).toBe(1);
      expect(r.draft.ticket.parts[0].where, r.answer).toMatch(/chờ khớp|chưa chọn/i);
      expect(r.draft.ticket.parts[0].sku ?? "", r.answer).not.toBe("LOA-GALNAL");
      expect(`${r.answer} ${r.warnings.join(" ")}`).toContain("LOA-GALNAL");
    }
    expect(imp(typed, [exact]).draft.preview.sku).toBe("LOA-GALNALX6");
    expect(tkt(typed, [exact]).draft.ticket.parts[0].sku).toBe("LOA-GALNALX6");
    expect(parse([exact], tpl(typed)).draft.ticket.parts[0].sku).toBe("LOA-GALNALX6");
  });

  it("Nx hãng con: vắng chặn, đơn vị/trần/exact qty 2 tên sạch đúng SKU", () => {
    expect(imp("loa Samsung Galaxy Nalvora Pro 2X").draft).toBeNull();
    expect(tkt("loa Google Pixel Nalvora Pro 2X").draft).toBeNull();
    const unit = tkt("loa Samsung Galaxy Nalvora Pro 2X cái");
    expect(unit.draft?.ticket?.parts?.[0]?.qty, unit.answer).toBe(2);
    expect(unit.draft.ticket.parts[0].name, unit.answer).toMatch(/Galaxy Nalvora Pro/);
    expect(unit.draft.total, unit.answer).toBe(900000);
    const bare = bareOf("loa Samsung Galaxy Nalvora Pro X6", "LOA-GALNAL");
    const tBare = tkt("loa Samsung Galaxy Nalvora Pro 2X", [bare]);
    expect(tBare.draft?.ticket?.parts?.[0]?.qty, tBare.answer).toBe(2);
    expect(tBare.draft.ticket.parts[0].sku, tBare.answer).toBe("LOA-GALNAL");
    const exact = exactOf("loa Samsung Galaxy Nalvora Pro X6", "LOA-GALNALX6");
    const tExact = tkt("loa Samsung Galaxy Nalvora Pro 2X", [exact]);
    if (tExact.draft) {
      expect(tExact.draft.ticket.parts[0].qty, tExact.answer).toBe(2);
      expect(tExact.draft.ticket.parts[0].sku, tExact.answer).toBe("LOA-GALNALX6");
      expect(tExact.draft.ticket.parts[0].name, tExact.answer).toMatch(/Nalvora/);
    }
  });

  it("trong kho hãng con: vắng Chưa chọn nguồn, exact Trong kho đúng SKU", () => {
    const t = tkt("loa trong kho Samsung Galaxy Nalvora Pro X6");
    expect(t.draft?.ticket?.parts?.[0]?.where, t.answer).toMatch(/chờ khớp|chưa chọn/i);
    const exact = exactOf("loa Samsung Galaxy Nalvora Pro X6", "LOA-GALNALX6");
    expect(tkt("loa trong kho Samsung Galaxy Nalvora Pro X6", [exact])
      .draft.ticket.parts[0].sku).toBe("LOA-GALNALX6");
  });
});

describe("vòng 14 họ 3: hậu tố XN cụm chữ tùy ý mọi đường", () => {
  it.each([
    "loa Oppo Nalvora Max X6se", "loa Oppo Nalvora Max X6fe",
    "loa Oppo Nalvora Max X6gt", "loa Oppo Nalvora Max X6rs",
    "loa Oppo Nalvora Max X6SE", "loa Oppo Nalvora Max X6abc",
    "loa Oppo Nalvora Max X6b",
  ])("%s vắng: nhập qty 1 + phiếu/mẫu Ngoài kho qty 1 tên giữ hậu tố", (typed) => {
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.name, i.answer).toMatch(/X6[a-zA-Z]+/);
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
    expect(t.draft.ticket.parts[0].name, t.answer).toMatch(/X6[a-zA-Z]+/i);
    const m = parse([], tpl(typed));
    expect(m.draft?.ticket?.parts?.[0]?.where, m.answer).toMatch(/ngoài kho/i);
  });

  it("trần/exact X6se: trần nhắc SKU không khớp lặng, exact đúng SKU nhập + phiếu + mẫu", () => {
    const typed = "loa Oppo Nalvora Max X6se";
    const bare = bareOf(typed, "LOA-NALMAX");
    const exact = exactOf(typed, "LOA-NALMAXX6SE");
    const iBare = imp(typed, [bare]);
    expect(iBare.draft?.preview?.importQty, iBare.answer).toBe(1);
    expect(iBare.draft.preview.sku ?? "", iBare.answer).not.toBe("LOA-NALMAX");
    expect(iBare.draft.preview.checkStatus, iBare.answer).toBe("red");
    for (const r of [tkt(typed, [bare]), parse([bare], tpl(typed))]) {
      expect(r.draft.ticket.parts[0].where, r.answer).toMatch(/chờ khớp|chưa chọn/i);
      expect(r.draft.ticket.parts[0].sku ?? "", r.answer).not.toBe("LOA-NALMAX");
      expect(`${r.answer} ${r.warnings.join(" ")}`).toContain("LOA-NALMAX");
    }
    expect(imp(typed, [exact]).draft.preview.sku).toBe("LOA-NALMAXX6SE");
    expect(tkt(typed, [exact]).draft.ticket.parts[0].sku).toBe("LOA-NALMAXX6SE");
    expect(parse([exact], tpl(typed)).draft.ticket.parts[0].sku).toBe("LOA-NALMAXX6SE");
  });
});

describe("vòng 14 Excel/form/SALES/đối chứng SL đầy đủ/hai model", () => {
  it("Excel + form Kho series dài/hãng con/X6se: trần đỏ nhắc ứng viên, exact SKU nhập đúng", () => {
    const cases: Array<[string, string, string]> = [
      ["Loa Tecno Nalvora Alpha Beta Turbo Max X6", "LOA-NALBARE", "LOA-NALX6"],
      ["Loa Samsung Galaxy Nalvora Pro X6", "LOA-GALNAL", "LOA-GALNALX6"],
      ["Loa Oppo Nalvora Max X6se", "LOA-NALMAX", "LOA-NALMAXX6SE"],
    ];
    for (const [name, bareSku, exactSku] of cases) {
      const bare = bareOf(name.toLowerCase(), bareSku);
      const exact = exactOf(name.toLowerCase(), exactSku);
      const xl: any = buildExcelPreview([
        ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
        [name, "Linh kiện", "", "1", "215000"],
        [name, "Linh kiện", exactSku, "1", "215000"],
      ] as any, [bare, exact] as any);
      expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
      expect(xl.rows[0].errors.join(" ")).toContain(bareSku);
      expect(xl.rows[1].checkStatus, JSON.stringify(xl.rows[1])).not.toBe("red");
      expect(xl.rows[1].sku).toBe(exactSku);
      const form: any = validateImportRow(
        { name: name.toLowerCase(), kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [bare]);
      expect(form.checkStatus, JSON.stringify(form)).toBe("red");
      expect(form.errors.join(" ")).toContain(bareSku);
    }
  });

  it("SALES không lộ giá gốc series dài + hãng con", () => {
    for (const typed of [
      "loa Tecno Nalvora Alpha Beta Turbo Max X6",
      "loa Samsung Galaxy Nalvora Pro X6",
    ]) {
      const s = tkt(typed, [], false);
      expect(s.answer, s.answer).not.toContain("215.000");
      expect(s.draft?.ticket?.parts?.[0]?.cost ?? null).toBeNull();
      expect(s.draft.ticket.parts[0].where, s.answer).toMatch(/ngoài kho/i);
    }
  });

  it("đối chứng SL sau model đầy đủ vẫn qty đúng (Find X8 Pro x2, 13 Pro Max x2)", () => {
    const find = imp("loa Oppo Find X8 Pro x2");
    expect(find.draft?.preview?.importQty, find.answer).toBe(2);
    const iphone = imp("pin iPhone 13 Pro Max x2");
    expect(iphone.draft?.preview?.importQty, iphone.answer).toBe(2);
  });

  it("hai model series dài/hậu tố trong một phiếu: chặn hỏi rõ, không trộn tên", () => {
    const t = parse([], "tạo phiếu thay loa Tecno Nalvora Alpha Beta Gamma Delta X6 và mic Sony Brivon Ultra X3 cho anh Hùng gốc 215000 khách 450000");
    expect(t.draft, t.answer).toBeNull();
  });
});
