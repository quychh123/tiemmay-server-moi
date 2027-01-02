// Hồi quy vòng 18 — sửa NO-GO checker vòng 17, hãng/token/loại
// KHÁC checker (Samsung Nalvora Kite, Tecno Zorva Ultra, Honor
// Magic Kelma, pin Zelvanta XR/SE): thập phân cách x/con/viên +
// phân số chữ mọi đường, N X mọi đơn vị nhân tá/chục/đôi/cặp +
// dấu sao/X lặp/0/100-1000/đơn vị lạ/lố, pin thương hiệu dính
// model, SL chữ mẫu tá/chục/cặp + chữ dính đơn vị. Assert
// qty/tổng/tên/SKU/nguồn, không chỉ substring.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const imp = (t: string, p: any[] = []) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = [], req = "Thay loa") => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, `Yêu cầu thay: ${req}`, "Nguồn: ", "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const kite = product({ id: "LOA-NALKITE", sku: "LOA-NALKITE", name: "loa Samsung Nalvora Kite", model: "Samsung Nalvora Kite", qty: 500 });
const pinXr = product({ id: "PIN-IPXR", sku: "PIN-IPXR", name: "Pin iPhone XR", model: "iPhone XR", kind: "pin" });
const pinSe = product({ id: "PIN-IPSE", sku: "PIN-IPSE", name: "Pin iPhone SE", model: "iPhone SE", kind: "pin" });
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));

describe("v18 họ 1: thập phân cách x/con/viên + phân số chữ mọi đường", () => {
  it.each(["3.5 x chiếc", "0,5 con", "1.5 viên", "2.5 x hạt", "2.5 x", "2.5X", ".5 cái",
    "ba phần tư cái", "một nửa viên", "nửa con", "rưỡi tấm"])(
    "phiếu Kite %s vắng: chặn, không qty 1/3 lặng", (s) => {
      expect(blocked(tkt(`loa Samsung Nalvora Kite ${s}`)), s).toBe(true);
    });
  it.each(["3.5 x con", "2,5 viên", "2.5 x tá", ".5X con", "2.5", "rưỡi viên", "một nửa cái"])(
    "mẫu Kite %s: cảnh báo chặn xác nhận tên sạch", (s) => {
      const r = tpl(`loa Samsung Nalvora Kite ${s}`);
      expect(blocked(r), s).toBe(true);
      expect(r.draft.ticket.parts[0].name).not.toMatch(/2[.,]5|\.5|rưỡi|nửa/);
    });
  it.each(["3.5 hạt", "2.5 x que", "2.5 x", "1,5 con"])(
    "nhập Kite %s: chặn/red, không vàng qty 1 tên dính", (s) => {
      expect(blocked(imp(`loa Samsung Nalvora Kite ${s}`)), s).toBe(true);
    });
  it("phiếu exact + SALES thập phân cách x chặn, không lộ giá gốc; thuộc tính không chặn oan", () => {
    expect(blocked(tkt("loa Samsung Nalvora Kite 2.5 x con", [kite]))).toBe(true);
    const s = tkt("loa Samsung Nalvora Kite 2.5 x con", [kite], false);
    expect(blocked(s)).toBe(true);
    expect(s.answer).not.toContain("215.000");
    for (const a of ["6.5 inch", "22.5W", "3.5mm", "1.5m", "2.5A"]) {
      const m = tpl(`loa Samsung Nalvora Kite ${a}`);
      expect(m.warnings.join(" "), a).not.toMatch(/số lượng lẻ/);
      expect(m.draft.ticket.parts[0].qty, a).toBe(1);
    }
  });
});

describe("v18 họ 2: N X mọi đơn vị nhân đúng + sao/X lặp/0/100+/đơn vị lạ", () => {
  it.each([["3 X hạt", 3], ["3 X que", 3], ["3 X đôi", 6], ["3 X tá", 36], ["3 X chục", 30],
    ["2 X cặp", 4], ["hai X tá", 24], ["3 * con", 3], ["3 X X con", 3], ["3 X X X viên", 3]])(
    "mẫu+phiếu+nhập Kite %s qty %i tổng/tên đúng", (s, qty) => {
      const m = tpl(`loa Samsung Nalvora Kite ${s}`);
      expect(m.draft.ticket.parts[0].qty, `mẫu ${s}`).toBe(qty);
      expect(m.draft.total, `mẫu ${s}`).toBe(450000 * qty);
      expect(m.draft.ticket.parts[0].name).toBe("loa Samsung Nalvora Kite");
      const t = tkt(`loa Samsung Nalvora Kite ${s}`);
      expect(t.draft.ticket.parts[0].qty, `phiếu ${s}`).toBe(qty);
      expect(t.draft.total, `phiếu ${s}`).toBe(450000 * qty);
      const i = imp(`loa Samsung Nalvora Kite ${s}`);
      expect(i.draft.preview.importQty, `nhập ${s}`).toBe(qty);
      expect(i.draft.preview.name).toBe("loa Samsung Nalvora Kite");
    });
  it("exact N X tá đúng SKU mọi đường; SALES qty đúng không lộ giá gốc", () => {
    const m = tpl("loa Samsung Nalvora Kite 2 X tá", [kite]);
    expect(m.draft.ticket.parts[0]).toMatchObject({ qty: 24, sku: "LOA-NALKITE", where: "trong kho" });
    expect(m.draft.total).toBe(10800000);
    const t = tkt("loa Samsung Nalvora Kite 2 X tá", [kite], false);
    expect(t.draft.ticket.parts[0]).toMatchObject({ qty: 24, sku: "LOA-NALKITE" });
    expect(t.answer).not.toContain("215.000");
    const i = imp("loa Samsung Nalvora Kite 2 X tá", [kite]);
    expect(i.draft.preview).toMatchObject({ importQty: 24, sku: "LOA-NALKITE" });
  });
  it.each(["0 X viên", "0 X tá", "0 hạt", "0 X"])("phiếu+mẫu Kite %s chặn SL 0", (s) => {
    expect(blocked(tkt(`loa Samsung Nalvora Kite ${s}`)), s).toBe(true);
    expect(blocked(tpl(`loa Samsung Nalvora Kite ${s}`)), s).toBe(true);
  });
  it("SL 100/101/1000 không cắt 99 mẫu+phiếu+nhập", () => {
    const m = tpl("loa Samsung Nalvora Kite 1000 cái", [kite]);
    expect(m.draft.ticket.parts[0]).toMatchObject({ qty: 1000, sku: "LOA-NALKITE" });
    expect(m.draft.total).toBe(450000000);
    expect(tpl("loa Samsung Nalvora Kite một trăm lẻ một cái").draft.ticket.parts[0].qty).toBe(101);
    expect(tkt("loa Samsung Nalvora Kite một nghìn cái").draft.ticket.parts[0].qty).toBe(1000);
    expect(tkt("loa Samsung Nalvora Kite 100 X con").draft.total).toBe(45000000);
    expect(imp("loa Samsung Nalvora Kite 100 cái", [kite]).draft.preview.importQty).toBe(100);
  });
  it("nhập SL đầu/giữa câu tên sạch; đơn vị lạ + dấu nhân lố chặn, hai lố qty đúng", () => {
    const head = imp("3 X mic Tecno Zorva Ultra");
    expect(head.draft.preview.importQty).toBe(3);
    expect(head.draft.preview.name).toBe("mic Tecno Zorva Ultra");
    const mid = imp("mic 3 X Tecno Zorva Ultra");
    expect(mid.draft.preview.importQty).toBe(3);
    expect(mid.draft.preview.name).toBe("mic Tecno Zorva Ultra");
    for (const r of [tpl("loa Samsung Nalvora Kite 2 X thùng"),
      tkt("loa Samsung Nalvora Kite 2 X thùng"),
      imp("loa Samsung Nalvora Kite 2 X thùng")]) {
      expect(blocked(r)).toBe(true);
    }
    for (const r of [tpl("loa Samsung Nalvora Kite 2 X lố"),
      tkt("loa Samsung Nalvora Kite 2 X lố"),
      imp("loa Samsung Nalvora Kite 2 X lố")]) {
      expect(blocked(r)).toBe(true);
    }
    expect(tpl("loa Samsung Nalvora Kite hai lố").draft.ticket.parts[0].qty).toBe(24);
    expect(tkt("loa Samsung Nalvora Kite hai lố").draft.ticket.parts[0].qty).toBe(24);
  });
});

describe("v18 họ 3: pin thương hiệu dính model qua cổng ứng viên mọi đường", () => {
  it("nhập pinZelvantaXR / pin ZelvantaXR + PIN-IPXR: chặn/red nhắc ứng viên", () => {
    for (const typed of ["pinZelvantaXR", "pin ZelvantaXR"]) {
      const r = imp(typed, [pinXr]);
      const ok = !r.draft || r.draft.preview.sku === "PIN-IPXR"
        || r.draft.preview.checkStatus === "red"
        || `${r.answer} ${r.warnings.join(" ")}`.includes("PIN-IPXR");
      expect(ok, `${typed}: ${r.answer}`).toBe(true);
      expect(r.draft?.preview?.checkStatus).not.toBe("yellow");
    }
  });
  it("form + Excel pinZelvantaXR/pinZelvantaSE đỏ nhắc SKU ứng viên", () => {
    const form: any = validateImportRow({ name: "pinZelvantaXR", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any, [pinXr] as any);
    expect(form.checkStatus).toBe("red");
    expect(form.errors.join(" ")).toContain("PIN-IPXR");
    const xl: any = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["pinZelvantaSE", "Linh kiện", "", "1", "215000"]] as any, [pinSe] as any);
    expect(xl.rows[0].checkStatus).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("PIN-IPSE");
  });
  it("mẫu + phiếu pinZelvantaXR chờ nhắc PIN-IPXR; resolver không tự khớp bỏ qua token", () => {
    const m = tpl("pinZelvantaXR", [pinXr], "Thay pin");
    expect(m.draft.ticket.parts[0].where).toMatch(/chờ|chưa chọn/i);
    expect(m.warnings.join(" ")).toContain("PIN-IPXR");
    const t = tkt("pinZelvantaXR", [pinXr]);
    expect(t.draft.ticket.parts[0].where).toMatch(/chờ|chưa chọn/i);
    expect(t.warnings.join(" ")).toContain("PIN-IPXR");
    // Resolver tab Phiếu: không tự điền SKU bỏ qua thương hiệu
    // lạ (null = chờ chọn nguồn/mã như dạng cách pin Zelvanta XR).
    expect(resolveRobotTicketTemplatePart(ds([pinXr]) as any, { name: "pinZelvantaXR" })).toBeNull();
    expect(resolveRobotTicketTemplatePart(ds([pinXr]) as any, { name: "pin Zelvanta XR" })).toBeNull();
  });
});

describe("v18 họ 4: SL chữ mẫu tá/chục/cặp/đôi + chữ dính đơn vị", () => {
  it.each([["ba tá", 36], ["ba chục", 30], ["ba đôi", 6], ["ba cặp", 6], ["ba * viên", 3],
    ["mười lăm tá", 180], ["một lố", 12]])(
    "mẫu Kite %s qty %i tổng đúng tên sạch như phiếu+nhập", (s, qty) => {
      const m = tpl(`loa Samsung Nalvora Kite ${s}`);
      expect(m.draft.ticket.parts[0].qty, s).toBe(qty);
      expect(m.draft.total, s).toBe(450000 * qty);
      expect(m.draft.ticket.parts[0].name).toBe("loa Samsung Nalvora Kite");
      expect(tkt(`loa Samsung Nalvora Kite ${s}`).draft.ticket.parts[0].qty, s).toBe(qty);
      expect(imp(`loa Samsung Nalvora Kite ${s}`).draft.preview.importQty, s).toBe(qty);
    });
  it.each(["baviên", "bacon", "bốncái"])(
    "mẫu+phiếu+nhập Kite %s qty đúng tên sạch", (s) => {
      const qty = s.startsWith("bốn") ? 4 : 3;
      const m = tpl(`loa Samsung Nalvora Kite ${s}`);
      expect(m.draft.ticket.parts[0].qty, `mẫu ${s}`).toBe(qty);
      expect(m.draft.ticket.parts[0].name).toBe("loa Samsung Nalvora Kite");
      const t = tkt(`loa Samsung Nalvora Kite ${s}`);
      expect(t.draft.ticket.parts[0].qty, `phiếu ${s}`).toBe(qty);
      expect(t.draft.total, `phiếu ${s}`).toBe(450000 * qty);
      const i = imp(`loa Samsung Nalvora Kite ${s}`);
      expect(i.draft.preview.importQty, `nhập ${s}`).toBe(qty);
      expect(i.draft.preview.name).toBe("loa Samsung Nalvora Kite");
    });
});
