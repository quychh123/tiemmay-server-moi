// Hồi quy vòng 12 (checker vòng 11 NO-GO, 02/01/2027): hai họ
// cùng gốc hoa/thường + series lạ, một implementation không
// whitelist token/thương hiệu/model/series.
// (1) Nx hoa 2X/3X không catalog từng qty đúng nhưng tên dính
// token SL + SKU tự sinh sai lặng (nhập + phiếu): cổng mơ hồ quét
// NX hoa cùng luật Nx thường — bằng chứng catalog/detectModel/
// đơn vị thì qty đúng tên sạch đúng SKU, không bằng chứng chặn
// hỏi rõ draft null. Tên nháp không dính token SL ở cuối.
// (2) Phiếu linh kiện XN series lạ catalog vắng từng kẹt "Chưa
// chọn nguồn/chờ khớp mã kho": khóa model cấu trúc loại + hãng +
// series + đuôi XN là model rõ — tự Ngoài kho · Chờ mua linh
// kiện giá tay/tổng dự kiến, không sinh SKU/trừ tồn. Giữ Chưa
// chọn nguồn cho ứng viên trần chưa khớp, hết tồn, ghi rõ trong
// kho mà không mã.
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

describe("vòng 12 họ 1: Nx hoa không bằng chứng chặn hỏi rõ, không lặng sai tên/SKU", () => {
  it.each([
    "loa Realme Zentro 2X", "mic Infinix Halvo 3X", "camera Qorvexa 2X",
    "rung Bravik 4X", "pin Tecno Mirlo 2X", "chân sạc Sony Velmo 3X",
    "màn hình Nokia Pirto 2X", "loa Honor Selva 10X",
  ])("nhập + phiếu %s: draft null chặn hỏi rõ", (typed) => {
    const i = imp(typed);
    expect(i.draft, i.answer).toBeNull();
    expect(i.answer).toMatch(/Chưa rõ|chặn hỏi rõ/);
    const t = tkt(typed);
    expect(t.draft, t.answer).toBeNull();
    expect(t.answer).toMatch(/Chưa rõ|chặn hỏi rõ/);
  });

  it.each([
    ["loa Realme Zentro 2X cái", 2], ["loa Infinix Halvo 3X chiếc", 3],
    ["mic Tecno Mirlo 2X bộ", 2], ["rung Sony Velmo 4X cái", 4],
  ] as const)("Nx hoa + đơn vị %s: qty %i tên sạch tổng đúng (nhập + phiếu)", (typed, qty) => {
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
    expect(i.draft.preview.name, i.answer).not.toMatch(/\d[xX]$/);
    expect(i.answer).toContain(`tổng tiền nhập ${(qty * 215000).toLocaleString("vi-VN")}đ`);
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(qty);
    expect(t.draft.ticket.parts[0].name, t.answer).not.toMatch(/\d[xX]$/i);
    expect(t.draft.total, t.answer).toBe(qty * 450000);
  });

  it("catalog trần + Nx hoa: qty đúng tên sạch đúng SKU trần (nhập + phiếu trong kho)", () => {
    const bare = product({ id: "LOA-ZENTRO", sku: "LOA-ZENTRO", name: "loa Realme Zentro", model: "Realme Zentro" });
    const i = imp("loa Realme Zentro 3X", [bare]);
    expect(i.draft?.preview?.sku, i.answer).toBe("LOA-ZENTRO");
    expect(i.draft.preview.importQty, i.answer).toBe(3);
    expect(i.draft.preview.name, i.answer).not.toMatch(/\d[xX]$/);
    expect(i.answer).toContain("tổng tiền nhập 645.000đ");
    const t = tkt("loa Realme Zentro 2X", [bare]);
    expect(t.draft?.ticket?.parts?.[0]?.where, t.answer).toBe("trong kho");
    expect(t.draft.ticket.parts[0].sku, t.answer).toBe("LOA-ZENTRO");
    expect(t.draft.ticket.parts[0].qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].name, t.answer).not.toMatch(/\d[xX]$/i);
  });

  it("catalog exact XN + Nx hoa cùng số: qty đúng đúng SKU exact, tên giữ đuôi XN", () => {
    const exact = product({ id: "LOA-ZENTROX3", sku: "LOA-ZENTROX3", name: "loa Realme Zentro X3", model: "Realme Zentro X3" });
    const i = imp("loa Realme Zentro 3X", [exact]);
    expect(i.draft?.preview?.sku, i.answer).toBe("LOA-ZENTROX3");
    expect(i.draft.preview.importQty, i.answer).toBe(3);
    expect(i.draft.preview.name, i.answer).toContain("X3");
  });

  it("form + Excel Nx hoa: catalog trần đỏ nhắc ứng viên, exact SKU nhập đúng, vắng catalog đỏ thiếu SKU", () => {
    const bare = product({ id: "LOA-ZENTRO", sku: "LOA-ZENTRO", name: "loa Realme Zentro", model: "Realme Zentro" });
    const form: any = validateImportRow(
      { name: "loa Realme Zentro 2X", kind: "linh_kien", sku: "", importQty: 2, cost: 215000, price: null, skuAutoGenerate: true } as any, [bare]);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-ZENTRO");
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["Loa Realme Zentro 2X", "Linh kiện", "", "2", "215000"],
      ["Loa Realme Zentro 2X", "Linh kiện", "LOA-ZENTRO", "2", "215000"],
    ] as any, [bare] as any);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("LOA-ZENTRO");
    expect(xl.rows[1].checkStatus, JSON.stringify(xl.rows[1])).not.toBe("red");
    expect(xl.rows[1].sku).toBe("LOA-ZENTRO");
    expect(xl.rows[1].importQty).toBe(2);
    const xlNoCat: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["Loa Realme Zentro 2X", "Linh kiện", "", "2", "215000"],
    ] as any, [] as any);
    expect(xlNoCat.rows[0].checkStatus).toBe("red");
  });
});

describe("vòng 12 họ 2: phiếu XN series lạ catalog vắng tự Ngoài kho chờ mua", () => {
  it.each([
    "màn hình Realme Zentro X5", "loa Infinix Halvo X3", "mic Tecno Mirlo X2",
    "pin Sony Velmo X4", "camera Nokia Pirto X6", "chân sạc Honor Selva X2",
    "rung Vivo Nalto X3", "kính lưng Oppo Jentro X2", "mic Halvo X2",
  ])("phiếu %s: Ngoài kho, qty 1, giá tay, tổng dự kiến, không SKU", (typed) => {
    const t = tkt(typed);
    const part = t.draft?.ticket?.parts?.[0];
    expect(part, t.answer).toBeTruthy();
    expect(part.where, t.answer).toBe("ngoài kho");
    expect(part.qty, t.answer).toBe(1);
    expect(part.sku, t.answer).toBe("");
    expect(part.productId, t.answer).toBeNull();
    expect(part.cost, t.answer).toBe(215000);
    expect(part.sale, t.answer).toBe(450000);
    expect(part.name, t.answer).toMatch(/X\d/);
    expect(t.draft.total, t.answer).toBe(450000);
    expect(t.answer).toContain("Ngoài kho · Chờ mua linh kiện");
    expect(t.warnings.join(" ")).not.toMatch(/Chưa chọn nguồn|Chờ khớp mã kho/);
  });

  it("hai món cùng khóa cấu trúc XN: hai dòng Ngoài kho đúng tên", () => {
    const t = parse([], "tạo phiếu thay loa Realme Zentro X5 gốc 215000 khách 450000, mic Realme Zentro X5 gốc 215000 khách 450000 cho anh Hùng");
    expect(t.draft?.ticket?.parts?.length, t.answer).toBe(2);
    for (const p of t.draft.ticket.parts) {
      expect(p.where, t.answer).toBe("ngoài kho");
      expect(p.name, t.answer).toContain("X5");
      expect(p.sku, t.answer).toBe("");
    }
    expect(t.draft.total, t.answer).toBe(900000);
  });

  it("đối chứng ứng viên trần: Chưa chọn nguồn nhắc SKU, không tự Ngoài kho/khớp trần", () => {
    const bare = product({ id: "LOA-ZENTRO", sku: "LOA-ZENTRO", name: "loa Realme Zentro", model: "Realme Zentro" });
    const t = tkt("loa Realme Zentro X5", [bare]);
    const part = t.draft?.ticket?.parts?.[0];
    expect(part, t.answer).toBeTruthy();
    expect(part.where, t.answer).toBe("chờ khớp mã kho");
    expect(part.sku, t.answer).toBe("");
    expect(part.name, t.answer).toContain("X5");
    expect(t.warnings.join(" ")).toContain("LOA-ZENTRO");
    expect(t.answer + t.warnings.join(" ")).toContain("Chưa chọn nguồn");
  });

  it("đối chứng exact trong kho / hết tồn / ghi rõ trong kho không mã", () => {
    const exact = product({ id: "LOA-ZENTROX5", sku: "LOA-ZENTROX5", name: "loa Realme Zentro X5", model: "Realme Zentro X5" });
    const inStock = tkt("loa Realme Zentro X5", [exact]);
    expect(inStock.draft?.ticket?.parts?.[0]?.where, inStock.answer).toBe("trong kho");
    expect(inStock.draft.ticket.parts[0].sku).toBe("LOA-ZENTROX5");
    const out = tkt("loa Realme Zentro X5", [{ ...exact, qty: 0 }]);
    expect(out.draft?.ticket?.parts?.[0]?.where, out.answer).toBe("chờ khớp mã kho");
    expect(out.warnings.join(" ")).toContain("Hết hàng");
    expect(out.warnings.join(" ")).toContain("LOA-ZENTROX5");
    const inKho = parse([], "tạo phiếu thay loa Realme Zentro X5 trong kho cho anh Hùng gốc 215000 khách 450000");
    expect(inKho.draft?.ticket?.parts?.[0]?.where, inKho.answer).toBe("chờ khớp mã kho");
    expect(inKho.answer + inKho.warnings.join(" ")).toContain("Chưa chọn nguồn");
  });

  it("mẫu phiếu tab Phiếu: XN series lạ vắng catalog Ngoài kho, ứng viên trần Chưa chọn nguồn", () => {
    const tpl = [
      "THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị:", "",
      "Linh kiện 1", "Tên linh kiện: Loa Realme Zentro X5", "Yêu cầu thay: Thay loa",
      "Nguồn:", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000",
    ].join("\n");
    const noCat = parse([], tpl);
    expect(noCat.draft?.ticket?.parts?.[0]?.where, noCat.answer).toBe("ngoài kho");
    expect(noCat.draft.total, noCat.answer).toBe(450000);
    const bare = product({ id: "LOA-ZENTRO", sku: "LOA-ZENTRO", name: "loa Realme Zentro", model: "Realme Zentro" });
    const withBare = parse([bare], tpl);
    expect(withBare.draft?.ticket?.parts?.[0]?.where, withBare.answer).toBe("chờ khớp mã kho");
    expect(withBare.warnings.join(" ")).toContain("LOA-ZENTRO");
  });

  it("SALES phiếu XN series lạ: Ngoài kho không lộ giá gốc", () => {
    const t = tkt("loa Realme Zentro X5", [], false);
    expect(t.draft?.ticket?.parts?.[0]?.where, t.answer).toBe("ngoài kho");
    expect(t.draft.ticket.parts[0].cost, t.answer).toBeNull();
    expect(t.answer).not.toContain("215.000");
  });
});
