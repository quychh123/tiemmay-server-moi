// Hồi quy vòng 6 (builder sửa NO-GO checker vòng 5, 01/01/2027):
// 4 họ lặng sai — token X<số>/<số>X/gạch thành SL, SL chữ sau
// loại, ứng viên trần đầu ghép flex/cụm/bẹ/mạch/vỉ/bo, cụm ba
// từ tách dòng phiếu. Assert qty + tổng tiền + SKU ứng viên ở
// nhập/phiếu/mẫu phiếu/Excel/form, không whitelist token mới.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({
  id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "",
  imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const ds = (products: any[]) => ({
  rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" },
  products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
});
const parse = (products: any[], cmd: string, isAdmin = true) =>
  parseRobotCommand(cmd, { dataset: ds(products), isAdmin, period: { year: 2027, month: 1 } } as any) as any;
const formOf = (name: string, cand: any) => validateImportRow(
  { name, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
  [cand]) as any;
const excelOf = (name: string, cand: any) => buildExcelPreview(
  [["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"], [name, "Linh kiện", "", "1", "215000"]] as any, [cand] as any) as any;

describe("vòng 6 họ 1: token chứa số mọi dạng không thành SL", () => {
  const TOKENS = ["X2", "X3", "X9", "2X", "3X", "9X", "Qorvane-3", "Trelma_4", "Qorvane-12", "Bravon-7"];
  it.each(TOKENS)("loa %s phiếu ×1 tổng 450.000đ + nhập 1 tổng 215.000đ", (tok) => {
    const tkt = parse([], `tạo phiếu thay loa ${tok} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
    expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(1);
    expect(tkt.answer).toContain("tổng dự kiến 450.000đ");
    const imp = parse([], `nhập kho loa ${tok} Samsung A34 gốc 215000`);
    expect(imp.draft?.preview?.importQty, imp.answer).toBe(1);
    expect(imp.answer).toContain("tổng tiền nhập 215.000đ");
  });
  it.each(["mic X9", "cáp loa 3X", "flex mic Qorvane-12", "camera Trelma_4"])(
    "%s phiếu+nhập qty 1", (typed) => {
      const tkt = parse([], `tạo phiếu thay ${typed} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(1);
      const imp = parse([], `nhập kho ${typed} Samsung A34 gốc 215000`);
      expect(imp.draft?.preview?.importQty, imp.answer).toBe(1);
    });
  it("ứng viên loa trần + token số: nhập hỏi SKU, phiếu chờ khớp nhắc SKU, form/Excel đỏ, mẫu không tự khớp", () => {
    const cand = product({ id: "LOA-A34", sku: "LOA-A34", name: "loa Samsung A34", model: "Samsung A34" });
    for (const tok of ["X2", "2X", "Qorvane-3"]) {
      const imp = parse([cand], `nhập kho loa ${tok} Samsung A34 gốc 215000`);
      expect(imp.draft, imp.answer).toBeNull();
      expect(imp.answer).toContain("LOA-A34");
      const tkt = parse([cand], `tạo phiếu thay loa ${tok} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft.ticket.parts[0].where, tkt.answer).not.toBe("ngoài kho");
      expect(tkt.warnings.join(" ")).toContain("LOA-A34");
      const form = formOf(`loa ${tok} Samsung A34`, cand);
      expect(form.checkStatus, JSON.stringify(form)).toBe("red");
      expect(form.errors.join(" ")).toContain("LOA-A34");
      const xl = excelOf(`Loa ${tok} Samsung A34`, cand);
      expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
      expect(JSON.stringify(xl.rows[0])).toContain("LOA-A34");
      const mau: any = resolveRobotTicketTemplatePart(ds([cand]) as any,
        { device: "Samsung A34", name: `loa ${tok} Samsung A34` });
      expect(mau, JSON.stringify(mau)).toBeNull();
    }
  });
  it("đối chứng x2/2x đúng vị trí SL vẫn qty 2", () => {
    const tkt = parse([], "tạo phiếu thay loa Samsung A34 x2 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(2);
    expect(tkt.answer).toContain("tổng dự kiến 900.000đ");
    const imp = parse([], "nhập kho loa Samsung A34 x2 gốc 215000");
    expect(imp.draft?.preview?.importQty, imp.answer).toBe(2);
    const imp2 = parse([], "nhập kho 2x loa Samsung A34 gốc 215000");
    expect(imp2.draft?.preview?.importQty, imp2.answer).toBe(2);
  });
});

describe("vòng 6 họ 2: SL chữ sau loại đọc đúng qty + tổng, tên không dính số chữ", () => {
  const CASES: Array<[string, string, number]> = [
    ["loa hai cái", "Samsung A34", 2], ["pin hai cái", "iPhone XS", 2],
    ["loa hai bộ", "Samsung A34", 2], ["mic hai bộ", "Samsung A34", 2],
    ["cáp loa hai bộ", "Samsung A34", 2], ["dây loa hai chiếc", "Samsung A34", 2],
    ["flex mic ba bộ", "Samsung A34", 3], ["màn hình hai tấm", "Samsung A34", 2],
    ["camera hai cái", "Samsung A34", 2], ["cáp loa hai", "Samsung A34", 2],
    ["loa ba", "Samsung A34", 3], ["loa hai cặp", "Samsung A34", 4],
    ["loa mười một cái", "Samsung A34", 11],
  ];
  it.each(CASES)("%s %s phiếu qty đúng + tổng, nhập qty đúng + tổng tiền nhập", (typed, model, qty) => {
    const tkt = parse([], `tạo phiếu thay ${typed} ${model} cho anh Hùng gốc 215000 khách 450000`);
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
    expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(qty);
    expect(tkt.draft.ticket.parts[0].name, tkt.answer).not.toMatch(/\bHai\b|\bBa\b/);
    const imp = parse([], `nhập kho ${typed} ${model} gốc 215000`);
    expect(imp.draft?.preview?.importQty, imp.answer).toBe(qty);
  });
  it("tổng tiền phiếu/nhập theo qty sau loại", () => {
    const tkt = parse([], "tạo phiếu thay loa hai cái Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.answer).toContain("tổng dự kiến 900.000đ");
    const imp = parse([], "nhập kho cáp loa hai bộ Samsung A34 gốc 215000");
    expect(imp.answer).toContain("tổng tiền nhập 430.000đ");
  });
  it("ứng viên loa trần + SL chữ sau loại: phiếu trong kho đúng SKU qty 2, nhập cộng tồn đúng SKU", () => {
    const cand = product({ id: "LOA-A34", sku: "LOA-A34", name: "loa Samsung A34", model: "Samsung A34" });
    const tkt = parse([cand], "tạo phiếu thay loa hai cái Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft.ticket.parts[0].sku, tkt.answer).toBe("LOA-A34");
    expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(2);
    const imp = parse([cand], "nhập kho loa hai cái Samsung A34 gốc 215000");
    expect(imp.draft?.preview?.sku, imp.answer).toBe("LOA-A34");
    expect(imp.draft.preview.importQty, imp.answer).toBe(2);
  });
  it("đối chứng tên khách số chữ + cáp hai đầu không thành SL", () => {
    const a = parse([], "tạo phiếu cho anh Hai thay hai pin iPhone XS gốc 215000 khách 450000");
    expect(a.draft.ticket.parts[0].qty, a.answer).toBe(2);
    const b = parse([], "tạo phiếu cho chị Bảy thay loa Samsung A34 gốc 215000 khách 450000");
    expect(b.draft.ticket.parts[0].qty, b.answer).toBe(1);
    const c = parse([], "nhập kho cáp hai đầu Samsung A34 gốc 215000");
    if (c.draft) expect(c.draft.preview.importQty, c.answer).toBe(1);
  });
});

describe("vòng 6 họ 3: đầu ghép mới + ứng viên trần mọi đầu hỏi 5 đường", () => {
  const HEADS: Array<[string, string]> = [
    ["cáp", "CAP"], ["dây", "DAY"], ["flex", "FLEX"], ["cụm", "CUM"],
    ["bẹ", "BE"], ["mạch", "MACH"], ["vỉ", "VI"], ["bo", "BO"],
  ];
  const XS = ["mic", "loa", "camera", "rung"];
  it("ma trận 8 đầu gõ × 8 đầu ứng viên trần × token lạ: nhập/phiếu/form/Excel/mẫu hỏi đúng SKU", () => {
    let checks = 0;
    HEADS.forEach(([typedHead], hi) => {
      HEADS.forEach(([candHead, candCode], ci) => {
        const x = XS[(hi + ci) % XS.length];
        const sku = `${candCode}-A34`;
        const cand = product({ id: sku, sku, name: `${candHead} Samsung A34`, model: "Samsung A34" });
        const typed = `${typedHead} ${x} Qorvane Samsung A34`;
        const imp = parse([cand], `nhập kho ${typed} gốc 215000`);
        expect(imp.draft, `${typed} kho ${candHead} :: ${imp.answer}`).toBeNull();
        expect(imp.answer, typed).toContain(sku);
        const tkt = parse([cand], `tạo phiếu thay ${typed} cho anh Hùng gốc 215000 khách 450000`);
        expect(tkt.draft?.ticket?.parts?.length, `${typed} :: ${tkt.answer}`).toBe(1);
        expect(tkt.draft.ticket.parts[0].where, tkt.answer).not.toBe("ngoài kho");
        expect(tkt.warnings.join(" "), typed).toContain(sku);
        const form = formOf(typed, cand);
        expect(form.checkStatus, `${typed} form ${JSON.stringify(form)}`).toBe("red");
        expect(form.errors.join(" "), typed).toContain(sku);
        const xl = excelOf(typed, cand);
        expect(xl.rows[0].checkStatus, `${typed} excel ${JSON.stringify(xl.rows[0])}`).toBe("red");
        expect(JSON.stringify(xl.rows[0]), typed).toContain(sku);
        const mau: any = resolveRobotTicketTemplatePart(ds([cand]) as any,
          { device: "Samsung A34", name: typed });
        expect(mau, `${typed} mẫu ${JSON.stringify(mau)}`).toBeNull();
        checks += 5;
      });
    });
    console.log(`MA TRAN VONG6 DAU GHEP: 8x8x5 = ${checks} kiem`);
    expect(checks).toBe(320);
  });
  it("đối chứng dương: đúng token khớp SKU, không ứng viên món mới, món mới rõ không hỏi lại", () => {
    const cand = product({ id: "FLEXMIC-A34", sku: "FLEXMIC-A34", name: "flex mic Qorvane Samsung A34", model: "Samsung A34" });
    const imp = parse([cand], "nhập kho flex mic Qorvane Samsung A34 gốc 215000");
    expect(imp.draft?.preview?.sku, imp.answer).toBe("FLEXMIC-A34");
    const tkt = parse([cand], "tạo phiếu thay flex mic Qorvane Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft.ticket.parts[0].sku, tkt.answer).toBe("FLEXMIC-A34");
    for (const typed of ["flex mic", "cụm mic", "bẹ mic", "mạch mic", "vỉ mic", "bo mic", "cụm loa", "cụm chân sạc"]) {
      const impNew = parse([], `nhập kho ${typed} Samsung A34 gốc 215000`);
      expect(impNew.draft?.preview?.importQty, `${typed} :: ${impNew.answer}`).toBe(1);
      const tktNew = parse([], `tạo phiếu thay ${typed} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
      expect(tktNew.draft?.ticket?.parts?.length, `${typed} :: ${tktNew.answer}`).toBe(1);
      expect(tktNew.draft.ticket.parts[0].qty, tktNew.answer).toBe(1);
    }
    const flexCand = product({ id: "FLEX-A34", sku: "FLEX-A34", name: "flex Samsung A34", model: "Samsung A34" });
    const impExplicit = parse([flexCand], "nhập kho flex mic Qorvane Samsung A34 món mới gốc 215000");
    expect(impExplicit.draft, impExplicit.answer).not.toBeNull();
  });
});

describe("vòng 6 họ 4: cụm ba từ + đảo model giữa một dòng phiếu", () => {
  const THREE = [
    "cáp nối loa", "dây nối loa", "cáp flex loa", "dây flex loa", "cáp nối mic",
    "cáp flex camera", "cáp dây loa", "cáp loa dây", "dây cáp loa", "flex nối mic",
    "cụm nối loa", "cáp nối rung",
  ];
  it.each(THREE)("phiếu thay %s Samsung A34 một dòng ×1 tổng 450.000đ, nhập 1", (typed) => {
    const tkt = parse([], `tạo phiếu thay ${typed} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
    expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(1);
    expect(tkt.answer).toContain("tổng dự kiến 450.000đ");
    const imp = parse([], `nhập kho ${typed} Samsung A34 gốc 215000`);
    expect(imp.draft?.preview?.importQty, imp.answer).toBe(1);
  });
  it.each([
    "loa Samsung A34 cáp", "mic Samsung A34 flex", "cáp Samsung A34 loa",
    "flex Samsung A34 mic", "loa Samsung A34 dây",
  ])("đảo model giữa %s phiếu một dòng ×1", (typed) => {
    const tkt = parse([], `tạo phiếu thay ${typed} cho anh Hùng gốc 215000 khách 450000`);
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(1);
    expect(tkt.draft.ticket.parts[0].qty, tkt.answer).toBe(1);
  });
  it("cụm ba từ + token lạ + ứng viên trần: nhập hỏi SKU, phiếu chờ khớp, form/Excel đỏ", () => {
    const cand = product({ id: "FLEX-A34", sku: "FLEX-A34", name: "flex Samsung A34", model: "Samsung A34" });
    for (const typed of ["cáp nối loa Qorvane Samsung A34", "cáp flex loa Qorvane Samsung A34", "loa Samsung A34 cáp Qorvane Samsung A34"]) {
      const imp = parse([cand], `nhập kho ${typed} gốc 215000`);
      expect(imp.draft, `${typed} :: ${imp.answer}`).toBeNull();
      expect(imp.answer, typed).toContain("FLEX-A34");
      const tkt = parse([cand], `tạo phiếu thay ${typed} cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft?.ticket?.parts?.length, `${typed} :: ${tkt.answer}`).toBe(1);
      expect(tkt.draft.ticket.parts[0].where, tkt.answer).not.toBe("ngoài kho");
      expect(tkt.warnings.join(" "), typed).toContain("FLEX-A34");
      const form = formOf(typed, cand);
      expect(form.checkStatus, `${typed} form ${JSON.stringify(form)}`).toBe("red");
      const xl = excelOf(typed, cand);
      expect(xl.rows[0].checkStatus, `${typed} excel ${JSON.stringify(xl.rows[0])}`).toBe("red");
    }
  });
  it("hai món thật ngăn dấu phẩy không gộp lặng thành một dòng", () => {
    const tkt = parse([], "tạo phiếu thay loa Samsung A34, cáp Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft?.ticket?.parts?.length, tkt.answer).toBe(2);
  });
});
