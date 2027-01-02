// Hồi quy vòng 13 (checker vòng 12 NO-GO, 02/01/2027): series lạ
// HAI/BA TỪ + đuôi XN hoa từng thành SL lặng nhân qty/tổng mọi
// đường (Vista Pro X4 nhập 4/phiếu ×4), catalog trần cộng SKU
// trần, mẫu phiếu vắng kẹt Chưa chọn nguồn/trần khớp lặng, Nx/xN
// sau series hai từ không chặn, hậu tố X6b kẹt nguồn, "trong kho"
// giữa loại-model bị bỏ qua, exact X2 + gõ 2X phiếu Chưa chọn
// nguồn tên dính không SKU. Một implementation cấu trúc, không
// whitelist series/hãng/token: khóa model + cổng mơ hồ nhận
// series nhiều từ/hậu tố XNb cùng luật một từ, XN không thành
// SL, trần hỏi ứng viên, mẫu vắng tự Ngoài kho, trong kho mọi
// vị trí giữ Chưa chọn nguồn/ứng viên/exact đúng SKU.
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

const bare = product({ id: "LOA-KELMAMAX", sku: "LOA-KELMAMAX", name: "loa Honor Kelma Max", model: "Honor Kelma Max" });
const exact = product({ id: "LOA-KELMAMAXX3", sku: "LOA-KELMAMAXX3", name: "loa Honor Kelma Max X3", model: "Honor Kelma Max X3", qty: 5 });
const exact2 = product({ id: "LOA-KELMAMAXX2", sku: "LOA-KELMAMAXX2", name: "loa Honor Kelma Max X2", model: "Honor Kelma Max X2", qty: 5 });

describe("vòng 13 họ 1: series hai từ + XN hoa qty 1 tên đầy đủ, phiếu Ngoài kho", () => {
  it.each([
    "màn hình Tecno Zorva Pro X5", "loa Honor Kelma Max X3", "pin Sony Brivon Ultra X2",
    "camera Realme Tovix Lite X4", "mic Vivo Nalpro Neo X7", "rung Nokia Selvi Plus X6",
    "chân sạc Infinix Dorva Air X3", "kính lưng Itel Mirva Prime X4",
  ])("%s nhập qty 1 tổng 215.000đ + phiếu Ngoài kho qty 1 tổng 450.000đ", (typed) => {
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.answer, i.answer).toContain("tổng tiền nhập 215.000đ");
    expect(i.draft.preview.name, i.answer).toMatch(/X\d/);
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
    expect(t.draft.ticket.parts[0].name, t.answer).toMatch(/X\d/);
    expect(t.draft.ticket.parts[0].sku ?? "", t.answer).toBe("");
  });

  it.each([
    "loa Honor Kelma Max Pro X3", "loa Kelma Max X3", "mic Zorva Lite X5",
  ])("series ba từ/không hãng %s nhập + phiếu qty 1 tên đầy đủ", (typed) => {
    const i = imp(typed);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.name, i.answer).toMatch(/X\d/);
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.total, t.answer).toBe(450000);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
  });

  it("catalog trần hai từ + X3: nhập đỏ nhắc ứng viên không cộng trần, phiếu Chưa chọn nguồn nhắc SKU", () => {
    const i = imp("loa Honor Kelma Max X3", [bare]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.sku ?? "", i.answer).not.toBe("LOA-KELMAMAX");
    expect(i.draft.preview.checkStatus, i.answer).toBe("red");
    expect(i.draft.preview.errors.join(" "), i.answer).toContain("LOA-KELMAMAX");
    const t = tkt("loa Honor Kelma Max X3", [bare]);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(t.draft.ticket.parts[0].sku ?? "", t.answer).not.toBe("LOA-KELMAMAX");
    expect(t.draft.total, t.answer).toBe(450000);
    expect(`${t.answer} ${t.warnings.join(" ")}`).toContain("LOA-KELMAMAX");
  });

  it("catalog exact hai từ X3: nhập + phiếu + mẫu qty 1 đúng SKU trong kho", () => {
    const i = imp("loa Honor Kelma Max X3", [exact]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.sku, i.answer).toBe("LOA-KELMAMAXX3");
    expect(i.draft.preview.afterQty, i.answer).toBe(6);
    const t = tkt("loa Honor Kelma Max X3", [exact]);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/trong kho/i);
    expect(t.draft.ticket.parts[0].sku, t.answer).toBe("LOA-KELMAMAXX3");
    expect(t.draft.total, t.answer).toBe(450000);
    const m = parse([exact], tpl("Loa Honor Kelma Max X3"));
    expect(m.draft?.ticket?.parts?.[0]?.where, m.answer).toMatch(/trong kho/i);
    expect(m.draft.ticket.parts[0].sku, m.answer).toBe("LOA-KELMAMAXX3");
  });

  it("mẫu phiếu hai từ: vắng catalog Ngoài kho, trần Chưa chọn nguồn nhắc SKU không khớp trần", () => {
    const noCat = parse([], tpl("Loa Honor Kelma Max X3"));
    expect(noCat.draft?.ticket?.parts?.[0]?.where, noCat.answer).toMatch(/ngoài kho/i);
    expect(noCat.draft.total, noCat.answer).toBe(450000);
    const withBare = parse([bare], tpl("Loa Honor Kelma Max X3"));
    expect(withBare.draft?.ticket?.parts?.[0]?.where, withBare.answer).not.toBe("trong kho");
    expect(withBare.draft.ticket.parts[0].sku ?? "", withBare.answer).not.toBe("LOA-KELMAMAX");
    expect(`${withBare.answer} ${withBare.warnings.join(" ")}`).toContain("LOA-KELMAMAX");
  });

  it("Excel + form Kho hai từ: trần đỏ nhắc ứng viên, exact SKU nhập đúng", () => {
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["Loa Honor Kelma Max X3", "Linh kiện", "", "1", "215000"],
      ["Loa Honor Kelma Max X3", "Linh kiện", "LOA-KELMAMAXX3", "1", "215000"],
    ] as any, [bare, exact] as any);
    expect(xl.rows[0].checkStatus, JSON.stringify(xl.rows[0])).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("LOA-KELMAMAX");
    expect(xl.rows[1].checkStatus, JSON.stringify(xl.rows[1])).not.toBe("red");
    expect(xl.rows[1].sku).toBe("LOA-KELMAMAXX3");
    const form: any = validateImportRow(
      { name: "loa Honor Kelma Max X3", kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [bare]);
    expect(form.checkStatus, JSON.stringify(form)).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-KELMAMAX");
  });
});

describe("vòng 13 họ 2: Nx/xN sau series hai từ cùng luật một từ", () => {
  it.each(["loa Honor Kelma Max 2X", "loa Honor Kelma Max x2", "loa Honor Kelma Max 2x"])(
    "không bằng chứng %s: nhập + phiếu chặn hỏi rõ draft null", (typed) => {
      expect(imp(typed).draft, imp(typed).answer).toBeNull();
      expect(tkt(typed).draft, tkt(typed).answer).toBeNull();
    });

  it.each([["loa Honor Kelma Max 2X cái", 2], ["loa Honor Kelma Max 2x chiếc", 2]] as const)(
    "Nx/xN + đơn vị %s: qty đúng tên trọn cụm tổng đúng nhập + phiếu", (typed, qty) => {
      const i = imp(typed);
      expect(i.draft?.preview?.importQty, i.answer).toBe(qty);
      expect(i.draft.preview.name, i.answer).toContain("Kelma Max");
      expect(i.draft.preview.name, i.answer).not.toMatch(/\d[xX]$/);
      expect(i.answer, i.answer).toContain("tổng tiền nhập 430.000đ");
      const t = tkt(typed);
      expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(qty);
      expect(t.draft.ticket.parts[0].name, t.answer).toContain("Kelma Max");
      expect(t.draft.ticket.parts[0].name, t.answer).not.toMatch(/\d[xX]$/i);
      expect(t.draft.total, t.answer).toBe(900000);
    });

  it("catalog trần hai từ + 2X: qty 2 đúng SKU trần nhập + phiếu trong kho", () => {
    const i = imp("loa Honor Kelma Max 2X", [bare]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(2);
    expect(i.draft.preview.sku, i.answer).toBe("LOA-KELMAMAX");
    expect(i.draft.preview.afterQty, i.answer).toBe(5);
    const t = tkt("loa Honor Kelma Max 2X", [bare]);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/trong kho/i);
    expect(t.draft.ticket.parts[0].sku, t.answer).toBe("LOA-KELMAMAX");
    expect(t.draft.total, t.answer).toBe(900000);
  });

  it("exact X2 hai từ + gõ 2X: qty 2 đúng SKU tên X2 nhập + phiếu", () => {
    const i = imp("loa Honor Kelma Max 2X", [exact2]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(2);
    expect(i.draft.preview.sku, i.answer).toBe("LOA-KELMAMAXX2");
    const t = tkt("loa Honor Kelma Max 2X", [exact2]);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/trong kho/i);
    expect(t.draft.ticket.parts[0].sku, t.answer).toBe("LOA-KELMAMAXX2");
    expect(t.draft.ticket.parts[0].name, t.answer).toContain("X2");
    expect(t.draft.total, t.answer).toBe(900000);
  });

  it("exact X2 một từ + gõ 2X phiếu: qty 2 đúng SKU tên sạch", () => {
    const ex1 = product({ id: "LOA-KELMAX2", sku: "LOA-KELMAX2", name: "loa Honor Kelma X2", model: "Honor Kelma X2", qty: 5 });
    const t = tkt("loa Honor Kelma 2X", [ex1]);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(2);
    expect(t.draft.ticket.parts[0].sku, t.answer).toBe("LOA-KELMAX2");
    expect(t.draft.ticket.parts[0].name, t.answer).not.toMatch(/\d[xX]$/i);
    expect(t.draft.total, t.answer).toBe(900000);
  });

  it("XN hoa + đơn vị hai từ: vắng catalog chặn, exact qty 1 đúng SKU", () => {
    expect(imp("loa Honor Kelma Max X3 cái").draft).toBeNull();
    expect(tkt("loa Honor Kelma Max X3 cái").draft).toBeNull();
    const i = imp("loa Honor Kelma Max X3 cái", [exact]);
    expect(i.draft?.preview?.importQty, i.answer).toBe(1);
    expect(i.draft.preview.sku, i.answer).toBe("LOA-KELMAMAXX3");
  });
});

describe("vòng 13 họ 3: hậu tố XNb + trong kho mọi vị trí + đối chứng", () => {
  it("X3b vắng catalog phiếu + mẫu Ngoài kho qty 1; trần Chưa chọn nguồn nhắc SKU; nhập trần đỏ", () => {
    const t = tkt("loa Honor Kelma X3b");
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].where, t.answer).toMatch(/ngoài kho/i);
    expect(t.draft.total, t.answer).toBe(450000);
    const m = parse([], tpl("Loa Honor Kelma X3b"));
    expect(m.draft?.ticket?.parts?.[0]?.where, m.answer).toMatch(/ngoài kho/i);
    const bare1 = product({ id: "LOA-KELMA", sku: "LOA-KELMA", name: "loa Honor Kelma", model: "Honor Kelma" });
    const tb = tkt("loa Honor Kelma X3b", [bare1]);
    expect(tb.draft?.ticket?.parts?.[0]?.where, tb.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(`${tb.answer} ${tb.warnings.join(" ")}`).toContain("LOA-KELMA");
    const ib = imp("loa Honor Kelma X3b", [bare1]);
    expect(ib.draft?.preview?.importQty, ib.answer).toBe(1);
    expect(ib.draft.preview.checkStatus, ib.answer).toBe("red");
    expect(ib.draft.preview.errors.join(" "), ib.answer).toContain("LOA-KELMA");
  });

  it.each([
    "trong kho loa Honor Kelma Max X3",
    "loa trong kho Honor Kelma Max X3",
    "loa Honor Kelma Max X3 trong kho",
  ])("ghi rõ trong kho %s vắng catalog: Chưa chọn nguồn tên đầy đủ qty 1", (typed) => {
    const t = tkt(typed);
    expect(t.draft?.ticket?.parts?.[0]?.qty, t.answer).toBe(1);
    expect(t.draft.ticket.parts[0].where, t.answer).not.toMatch(/ngoài kho/i);
    expect(t.draft.ticket.parts[0].name, t.answer).toContain("Kelma Max X3");
    expect(t.draft.total, t.answer).toBe(450000);
  });

  it("trong kho giữa loại-model + exact: trong kho đúng SKU; + trần: Chưa chọn nguồn nhắc SKU", () => {
    const t = tkt("loa trong kho Honor Kelma Max X3", [exact]);
    expect(t.draft?.ticket?.parts?.[0]?.where, t.answer).toMatch(/trong kho/i);
    expect(t.draft.ticket.parts[0].sku, t.answer).toBe("LOA-KELMAMAXX3");
    expect(t.draft.total, t.answer).toBe(450000);
    const tb = tkt("loa trong kho Honor Kelma Max X3", [bare]);
    expect(tb.draft?.ticket?.parts?.[0]?.where, tb.answer).toMatch(/chờ khớp|chưa chọn/i);
    expect(tb.draft.ticket.parts[0].sku ?? "", tb.answer).not.toBe("LOA-KELMAMAX");
    expect(`${tb.answer} ${tb.warnings.join(" ")}`).toContain("LOA-KELMAMAX");
  });

  it("mẫu phiếu nguồn Trong kho / tên ghi trong kho giữa: Chưa chọn nguồn, không tự Ngoài kho", () => {
    const m1 = parse([], tpl("Loa Honor Kelma Max X3", "Trong kho"));
    expect(m1.draft?.ticket?.parts?.[0]?.where, m1.answer).not.toMatch(/ngoài kho/i);
    const m2 = parse([], tpl("Loa trong kho Honor Kelma Max X3"));
    expect(m2.draft?.ticket?.parts?.[0]?.where, m2.answer).not.toMatch(/ngoài kho/i);
    expect(m2.draft.total, m2.answer).toBe(450000);
  });

  it("hai model hai từ chặn tách phiếu; hai món hai từ chặn nhập; SALES không lộ giá gốc", () => {
    expect(parse([], "tạo phiếu thay loa Honor Kelma Max X3, mic Vivo Nalpro Neo X7 cho anh Hùng gốc 215000 khách 450000").draft).toBeNull();
    expect(parse([], "nhập kho loa Honor Kelma Max X3, mic Vivo Nalpro Neo X7 gốc 215000").draft).toBeNull();
    const s = tkt("loa Honor Kelma Max X3", [], false);
    expect(s.draft?.ticket?.parts?.[0]?.where, s.answer).toMatch(/ngoài kho/i);
    expect(s.answer, s.answer).not.toContain("215.000");
  });

  it("đối chứng SL thật sau model đầy đủ hậu tố: x2 vẫn qty 2", () => {
    const i = imp("pin iPhone 13 Pro Max x2");
    expect(i.draft?.preview?.importQty, i.answer).toBe(2);
    const i2 = imp("loa Honor Find X8 Pro x2");
    expect(i2.draft?.preview?.importQty, i2.answer).toBe(2);
  });
});
