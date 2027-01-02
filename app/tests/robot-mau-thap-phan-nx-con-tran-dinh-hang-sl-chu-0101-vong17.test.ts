// Hồi quy vòng 17 — sửa NO-GO checker vòng 16, hãng/token/loại
// KHÁC checker (Samsung Nalvora Kite, Tecno Zorva Ultra, Honor
// Magic Kelma, pin Qorvane/iPhone 13, OnePlus Nord Kite;
// loa/mic/màn hình/cáp loa/pin) mọi đường mẫu phiếu + phiếu câu
// lệnh + nhập kho + Excel + form Kho + resolver tab Phiếu:
// (1) mẫu SL thập phân/phân số/phẩy/rưỡi chặn xác nhận, tên sạch;
// (2) N X con/N X trần/N X X đơn vị qty đúng tổng đúng tên sạch;
// (3) tên dính hãng/loại/series exact đúng SKU, trần/thương hiệu
// dính nhắc ứng viên, không Ngoài kho/vàng SKU tự sinh lặng;
// (4) SL chữ mẫu/phiếu/nhập qty đúng tên sạch.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const imp = (t: string, p: any[] = []) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = [], adm = true) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay loa", "Nguồn: ", "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n"), adm);

const exact = product({ id: "LOA-NALKITE", sku: "LOA-NALKITE", name: "loa Samsung Nalvora Kite", model: "Samsung Nalvora Kite", qty: 5 });
const bare = product({ id: "LOA-ZORULTRA", sku: "LOA-ZORULTRA", name: "loa Tecno Zorva Ultra", model: "Tecno Zorva Ultra" });
const pin13 = product({ id: "PIN-IP13", sku: "PIN-IP13", name: "Pin iPhone 13", model: "iPhone 13", kind: "pin" });
const oneplus = product({ id: "LOA-NORDKITE", sku: "LOA-NORDKITE", name: "loa OnePlus Nord Kite", model: "OnePlus Nord Kite" });

describe("vòng 17 họ 1: mẫu SL thập phân/phân số/phẩy/rưỡi chặn xác nhận", () => {
  it.each([
    "màn hình Honor Magic Kelma 3.5X chiếc",
    "màn hình Honor Magic Kelma 0,5X bộ",
    "màn hình Honor Magic Kelma 1.5 cái",
    "màn hình Honor Magic Kelma SL: 1.5",
    "màn hình Honor Magic Kelma x2.5 chiếc",
    "màn hình Honor Magic Kelma 1/2 cái",
    "màn hình Honor Magic Kelma hai phẩy năm bộ",
    "màn hình Honor Magic Kelma 2 bộ rưỡi",
    "loa Samsung Nalvora Kite 2.5X con",
  ])("mẫu %s: ok=false, cảnh báo số lượng lẻ chặn xác nhận, qty 1, tên sạch không dính số", (name) => {
    const m = tpl(name);
    expect(m.ok, m.answer).toBe(false);
    expect(m.warnings.join(" "), m.answer).toMatch(/số lượng lẻ .* chặn xác nhận/);
    expect(m.draft.ticket.parts[0].qty, m.answer).toBe(1);
    expect(m.draft.ticket.parts[0].name, m.answer).not.toMatch(/\d+[.,]\d+|phẩy|rưỡi|1\/2/);
    expect(m.draft.total, m.answer).toBe(450000);
  });
  it("phiếu + nhập thập phân cùng câu chặn draft null; thập phân thuộc tính mẫu không chặn oan", () => {
    expect(tkt("màn hình Honor Magic Kelma 3.5X chiếc").draft).toBeNull();
    expect(imp("màn hình Honor Magic Kelma 3.5X chiếc").draft).toBeNull();
    const spec = tpl("cáp loa Samsung Nalvora Kite 1.5m");
    expect(spec.warnings.join(" "), spec.answer).not.toMatch(/số lượng lẻ/);
    expect(spec.draft.ticket.parts[0].qty, spec.answer).toBe(1);
    expect(spec.draft.ticket.parts[0].name, spec.answer).toContain("1.5m");
  });
});

describe("vòng 17 họ 2+4: N X con/trần/XX + SL chữ qty đúng mọi đường", () => {
  it.each([
    ["mic Samsung Nalvora Kite 4 X con", 4],
    ["mic Samsung Nalvora Kite 2 x", 2],
    ["mic Samsung Nalvora Kite 3 X X chiếc", 3],
    ["mic Samsung Nalvora Kite 2 X cục", 2],
    ["loa Samsung Nalvora Kite bốn X con", 4],
    ["loa Samsung Nalvora Kite năm chiếc", 5],
    ["loa Samsung Nalvora Kite mười một X cái", 11],
    ["loa Samsung Nalvora Kite hai mươi hai cái", 22],
    ["loa Samsung Nalvora Kite sáu X bộ", 6],
  ])("%s: mẫu+phiếu qty %i tổng đúng tên sạch Ngoài kho, nhập qty đúng tên sạch", (typed, qty) => {
    for (const r of [tpl(typed), tkt(typed)]) {
      expect(r.draft.ticket.parts[0].qty, r.answer).toBe(qty);
      expect(r.draft.total, r.answer).toBe(450000 * qty);
      expect(r.draft.ticket.parts[0].where, r.answer).toBe("ngoài kho");
      expect(r.draft.ticket.parts[0].name.toLowerCase(), r.answer).not.toMatch(/x con|x chiếc|x bộ|x cục|bốn|năm|mười|sáu|hai mươi/);
    }
    const r = imp(typed);
    expect(r.draft.preview.importQty, r.answer).toBe(qty);
    expect(r.draft.preview.name.toLowerCase(), r.answer).not.toMatch(/x con|x chiếc|x bộ|x cục|bốn|năm|mười|sáu|hai mươi/);
    expect(r.draft.preview.checkStatus, r.answer).not.toBe("red");
  });
  it("SL chữ + dính hãng exact SALES: qty 2 đúng SKU, không lộ giá gốc", () => {
    const s = tkt("loaSamsung Nalvora Kite hai X cái", [exact], false);
    expect(s.draft.ticket.parts[0].qty, s.answer).toBe(2);
    expect(s.draft.ticket.parts[0].sku, s.answer).toBe("LOA-NALKITE");
    expect(s.draft.ticket.parts[0].where, s.answer).toBe("trong kho");
    expect(s.draft.total, s.answer).toBe(900000);
    expect(s.answer).not.toContain("215.000");
  });
});

describe("vòng 17 họ 3: tên dính hãng/loại/series exact đúng SKU mọi đường", () => {
  it.each([
    "loaSamsung Nalvora Kite",
    "loa SamsungNalvora Kite",
    "loa Samsung NalvoraKite",
    "loaSamsungNalvoraKite",
    "loasamsung nalvora kite",
    "loa samsungnalvora kite",
    "loa samsung nalvorakite",
    "LOASAMSUNG NALVORA KITE",
    "loaSamsung Nalvora Kite 2X cái",
  ])("exact %s: mẫu+phiếu Trong kho LOA-NALKITE, nhập đúng SKU không sinh trùng", (name) => {
    const qty = name.includes("2X") ? 2 : 1;
    for (const r of [tpl(name, [exact]), tkt(name, [exact])]) {
      expect(r.draft.ticket.parts[0].sku, r.answer).toBe("LOA-NALKITE");
      expect(r.draft.ticket.parts[0].where, r.answer).toBe("trong kho");
      expect(r.draft.ticket.parts[0].qty, r.answer).toBe(qty);
      expect(r.draft.ticket.parts[0].name, r.answer).toBe("loa Samsung Nalvora Kite");
      expect(r.draft.total, r.answer).toBe(450000 * qty);
    }
    const r = imp(name, [exact]);
    expect(r.draft.preview.sku, r.answer).toBe("LOA-NALKITE");
    expect(r.draft.preview.importQty, r.answer).toBe(qty);
    expect(r.draft.preview.checkStatus, r.answer).not.toBe("red");
  });
  it("resolver tab Phiếu + Excel + form Kho exact dính: đúng SKU/đỏ nhắc SKU, ghi SKU thì không lệch tên", () => {
    const res = resolveRobotTicketTemplatePart(ds([exact]) as any, { name: "loaSamsungNalvoraKite", request: "Thay loa" });
    expect(res?.product.sku).toBe("LOA-NALKITE");
    expect(res?.inStock).toBe(true);
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["loa SamsungNalvora Kite", "Linh kiện", "", "1", "215000"],
      ["loaSamsungNalvoraKite", "Linh kiện", "LOA-NALKITE", "2", "215000"],
    ] as any, [exact] as any);
    expect(xl.rows[0].checkStatus).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("LOA-NALKITE");
    expect(xl.rows[1].sku).toBe("LOA-NALKITE");
    expect(xl.rows[1].checkStatus).not.toBe("red");
    const form = validateImportRow({ name: "loa SamsungNalvora Kite", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true }, [exact]);
    expect(form.checkStatus).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-NALKITE");
    const formSku = validateImportRow({ name: "loa SamsungNalvora Kite", kind: "linh_kien", sku: "LOA-NALKITE", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true }, [exact]);
    expect(formSku.sku).toBe("LOA-NALKITE");
    expect(formSku.nameMismatch).toBe(false);
    expect(formSku.checkStatus).not.toBe("red");
  });
  it("dính hãng + hậu tố trần: mẫu+phiếu chờ nhắc LOA-ZORULTRA, nhập/Excel/form đỏ nhắc SKU", () => {
    for (const r of [tpl("loa TecnoZorva Ultra X7-Pro-Max", [bare]), tkt("loa TecnoZorva Ultra X7-Pro-Max", [bare])]) {
      expect(r.draft.ticket.parts[0].where, r.answer).toMatch(/chờ|chưa chọn/i);
      expect(r.draft.ticket.parts[0].sku ?? "", r.answer).not.toBe("LOA-ZORULTRA");
      expect(`${r.answer} ${r.warnings.join(" ")}`).toContain("LOA-ZORULTRA");
    }
    const r = imp("loa TecnoZorva Ultra X7-Pro-Max", [bare]);
    expect(r.draft.preview.checkStatus, r.answer).toBe("red");
    expect(`${r.answer} ${r.warnings.join(" ")} ${r.draft.preview.errors.join(" ")}`).toContain("LOA-ZORULTRA");
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["loa TecnoZorva Ultra X7-Pro-Max", "Linh kiện", "", "1", "215000"],
    ] as any, [bare] as any);
    expect(xl.rows[0].checkStatus).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("LOA-ZORULTRA");
    const form = validateImportRow({ name: "loa TecnoZorva Ultra X7-Pro-Max", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true }, [bare]);
    expect(form.checkStatus).toBe("red");
    expect(form.errors.join(" ")).toContain("LOA-ZORULTRA");
  });
  it("pin thương hiệu dính + số đời trần: mẫu+phiếu chờ nhắc PIN-IP13, nhập chặn, Excel/form đỏ nhắc SKU", () => {
    for (const typed of ["pinQorvane 13", "pin Qorvane 13", "pinQorvane iPhone 13"]) {
      for (const r of [tpl(typed, [pin13]), tkt(typed, [pin13])]) {
        expect(r.draft.ticket.parts[0].where, `${typed}: ${r.answer}`).toMatch(/chờ|chưa chọn/i);
        expect(`${r.answer} ${r.warnings.join(" ")}`, typed).toContain("PIN-IP13");
      }
      const r = imp(typed, [pin13]);
      expect(r.draft, `${typed}: ${r.answer}`).toBeNull();
      expect(r.answer, typed).toContain("PIN-IP13");
    }
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["pinQorvane 13", "Pin", "", "1", "215000"],
    ] as any, [pin13] as any);
    expect(xl.rows[0].checkStatus).toBe("red");
    expect(xl.rows[0].errors.join(" ")).toContain("PIN-IP13");
    const form = validateImportRow({ name: "pinQorvane 13", kind: "pin", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true }, [pin13]);
    expect(form.checkStatus).toBe("red");
    expect(form.errors.join(" ")).toContain("PIN-IP13");
  });
  it("đối chứng không tách oan: OnePlus/iPhone exact đúng SKU, pinIphone 13 đúng PIN-IP13", () => {
    expect(tkt("loa OnePlus Nord Kite", [oneplus]).draft.ticket.parts[0].sku).toBe("LOA-NORDKITE");
    expect(tpl("loaOnePlus Nord Kite", [oneplus]).draft.ticket.parts[0].sku).toBe("LOA-NORDKITE");
    const taiDay = product({ id: "PK-TAIDay", sku: "PK-TAIDay", name: "tai nghe dây", kind: "phu_kien", qty: 5 });
    const sale = parse([taiDay], "bán PK-TAIDay");
    expect(sale.ok, sale.answer).toBe(true);
    expect(sale.draft.items[0]?.sku, sale.answer).toBe("PK-TAIDay");
    const p = tpl("pinIphone 13", [pin13]);
    expect(p.draft.ticket.parts[0].sku, p.answer).toBe("PIN-IP13");
    expect(p.draft.ticket.parts[0].where, p.answer).toBe("trong kho");
  });
});
