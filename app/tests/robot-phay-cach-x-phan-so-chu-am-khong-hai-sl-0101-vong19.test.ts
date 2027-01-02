// Hồi quy vòng 19 — sửa NO-GO checker vòng 18, hãng/token/loại
// KHÁC checker (mic Tecno Zorva Ultra, loa Honor Magic Kelma,
// cáp Quistrel, pin iPhone 12/Honor X6): phẩy thập phân cách x
// nhập kho, phân số/phẩy chữ + đơn vị nhân phiếu, âm/không chữ,
// hai số SL mơ hồ — mọi đường mẫu/phiếu/nhập/bán + Excel.
// Assert qty/tổng/tên/SKU/nguồn/chặn, không chỉ substring.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const imp = (t: string, p: any[] = []) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = []) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic", "Nguồn: ", "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const mic = product({ id: "MIC-ZORULT", sku: "MIC-ZORULT", name: "mic Tecno Zorva Ultra", model: "Tecno Zorva Ultra", qty: 5000 });
const pin12 = product({ id: "PIN-IP12", sku: "PIN-IP12", name: "Pin iPhone 12", model: "iPhone 12", kind: "pin", qty: 9 });
const loaX6 = product({ id: "LOA-HONX6", sku: "LOA-HONX6", name: "loa Honor X6", model: "Honor X6", qty: 50 });
const cap = product({ id: "PK-CAPQUI", sku: "PK-CAPQUI", name: "cáp sạc Quistrel", kind: "phu_kien", model: "Quistrel", cost: 50000, price: 120000, qty: 100 });
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));

describe("v19 họ 1: phẩy/chấm thập phân cách x + trần mọi đường", () => {
  it.each(["3,5 x hạt", "1,5 x que", "0,5 x tấm", "2,5 x hộp", "4,5 x cây", "2,5 x",
    "2,5 cái", "1,5 tá", "2,5 chục", "3.5 x con", "2,5"])(
    "nhập mic Zorva %s vắng + exact: chặn/red, không vàng qty phần lẻ tên dính", (s) => {
      expect(blocked(imp(`mic Tecno Zorva Ultra ${s}`)), `vắng ${s}`).toBe(true);
      expect(blocked(imp(`mic Tecno Zorva Ultra ${s}`, [mic])), `exact ${s}`).toBe(true);
    });
  it.each(["3,5 x viên", "1,5 x", "2,5 tá", "2,5"])(
    "mẫu + phiếu + bán mic/cáp %s: chặn nhất quán, SALES không lộ giá gốc", (s) => {
      expect(blocked(tpl(`mic Tecno Zorva Ultra ${s}`, [mic])), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`mic Tecno Zorva Ultra ${s}`, [mic])), `phiếu ${s}`).toBe(true);
      expect(blocked(parse([cap], `bán cáp sạc Quistrel ${s}`)), `bán ${s}`).toBe(true);
      const sales = tkt(`mic Tecno Zorva Ultra ${s}`, [mic], false);
      expect(blocked(sales), `SALES ${s}`).toBe(true);
      expect(sales.answer).not.toContain("215.000");
    });
  it("thập phân trần trước gốc chặn; tiền phẩy nghìn + thuộc tính phẩy không chặn oan", () => {
    expect(blocked(parse([], "nhập kho mic Tecno Zorva Ultra 2,5 gốc 215000"))).toBe(true);
    expect(blocked(parse([], "tạo phiếu thay mic Tecno Zorva Ultra 1,5 gốc 215000 khách 450000 cho anh Hùng"))).toBe(true);
    const money = parse([mic], "nhập kho mic Tecno Zorva Ultra 2 cái gốc 215,000");
    expect(money.draft.preview.importQty).toBe(2);
    expect(money.draft.preview.sku).toBe("MIC-ZORULT");
    expect(money.draft.preview.name).toBe("mic Tecno Zorva Ultra");
    for (const a of ["6,5 inch", "22,5W", "3,5mm", "1,5m"]) {
      const m = tpl(`mic Tecno Zorva Ultra ${a}`, [mic]);
      expect(m.warnings.join(" "), a).not.toMatch(/số lượng lẻ/);
      expect(m.draft.ticket.parts[0].qty, a).toBe(1);
      expect(m.draft.ticket.parts[0].sku, a).toBe("MIC-ZORULT");
    }
  });
});

describe("v19 họ 2: phân số/phẩy chữ + đơn vị nhân mọi đường", () => {
  it.each(["một phần ba tá", "ba phần năm chục", "một phần hai lố", "hai phần ba cặp",
    "ba phẩy năm tá", "một phẩy năm chục", "hai phẩy năm lố", "ba phẩy năm cặp",
    "1/2 tá", "3/4 chục", "1/2 x cái", "2/5 đôi"])(
    "mẫu + phiếu + nhập exact mic %s: chặn hỏi rõ, không nhân sai qty/tổng", (s) => {
      expect(blocked(tpl(`mic Tecno Zorva Ultra ${s}`, [mic])), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`mic Tecno Zorva Ultra ${s}`, [mic])), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`mic Tecno Zorva Ultra ${s}`, [mic])), `nhập ${s}`).toBe(true);
      expect(blocked(imp(`mic Tecno Zorva Ultra ${s}`)), `nhập vắng ${s}`).toBe(true);
    });
  it("phẩy chữ trần trước gốc chặn; bán phân số chữ + tá chặn", () => {
    expect(blocked(parse([], "tạo phiếu thay mic Tecno Zorva Ultra hai phẩy năm gốc 215000 khách 450000 cho anh Hùng"))).toBe(true);
    expect(blocked(parse([cap], "bán cáp sạc Quistrel một phần hai tá"))).toBe(true);
    expect(blocked(parse([cap], "bán cáp sạc Quistrel hai phẩy năm chục"))).toBe(true);
  });
});

describe("v19 họ 3: âm/không chữ mọi đường", () => {
  it.each(["-2 viên", "-3 hạt", "-1 tá", "-2", "không viên", "không hạt", "không que",
    "không chục", "không lố", "không đôi", "không cặp", "không một tá", "không hộp"])(
    "mẫu + phiếu + nhập exact mic %s: chặn, không qty dương/1/12 lặng", (s) => {
      expect(blocked(tpl(`mic Tecno Zorva Ultra ${s}`, [mic])), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`mic Tecno Zorva Ultra ${s}`, [mic])), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`mic Tecno Zorva Ultra ${s}`, [mic])), `nhập ${s}`).toBe(true);
    });
  it("bán âm/không chặn; phủ định thường không chặn oan", () => {
    expect(blocked(parse([cap], "bán cáp sạc Quistrel -2 cái"))).toBe(true);
    expect(blocked(parse([cap], "bán cáp sạc Quistrel không cái"))).toBe(true);
    expect(blocked(parse([cap], "bán cáp sạc Quistrel không tá"))).toBe(true);
    const m = tpl("mic Tecno Zorva Ultra không bảo hành", [mic]);
    expect(m.warnings.join(" ")).not.toMatch(/số lượng lẻ/);
    // Đồng âm không phải SL 0/hai số: không còn nợ, 10 tấm món.
    expect(parse([], "bán điện thoại iPhone 13 không còn nợ").intent).toBe("sale-phone");
    const cl = product({ id: "CL-IP13PM", sku: "CL-IP13PM", name: "Cường lực iPhone 13 Pro Max chống nhìn trộm", kind: "phu_kien", model: "iPhone 13 Pro Max", cost: 40000, price: 120000, qty: 9 });
    const impCl = parse([cl], "Nhập kho 10 tấm cường lực iPhone 13 Pro Max, vốn 40k.");
    expect(impCl.ok).toBe(true);
    expect(impCl.draft.preview.importQty).toBe(10);
    expect(impCl.draft.preview.sku).toBe("CL-IP13PM");
  });
});

describe("v19 họ 4: hai số SL mơ hồ mọi đường + đối chứng model/SL rõ", () => {
  it.each(["4 X 5 viên", "5 X 4 viên", "4 viên 5 viên", "bốn viên năm viên",
    "bốn X năm viên", "4 viên năm viên", "bốn viên 5 viên", "x4 5 viên",
    "một cặp hai viên", "hai tá ba viên"])(
    "mẫu + phiếu + nhập exact mic %s: chặn hỏi rõ nhất quán", (s) => {
      expect(blocked(tpl(`mic Tecno Zorva Ultra ${s}`, [mic])), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`mic Tecno Zorva Ultra ${s}`, [mic])), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`mic Tecno Zorva Ultra ${s}`, [mic])), `nhập ${s}`).toBe(true);
    });
  it("bán hai SL chặn; model + SL rõ qty/tổng/SKU đúng không chặn oan", () => {
    expect(blocked(parse([cap], "bán cáp sạc Quistrel 2 cái 3 cái"))).toBe(true);
    expect(blocked(parse([cap], "bán cáp sạc Quistrel 2 X 3 cái"))).toBe(true);
    const p12 = tkt("pin iPhone 12 x2", [pin12]);
    expect(p12.draft.ticket.parts[0].qty).toBe(2);
    expect(p12.draft.ticket.parts[0].sku).toBe("PIN-IP12");
    expect(p12.draft.total).toBe(400000);
    const micX2 = tkt("mic Tecno Zorva Ultra x2 cái", [mic]);
    expect(micX2.draft.ticket.parts[0].qty).toBe(2);
    expect(micX2.draft.ticket.parts[0].sku).toBe("MIC-ZORULT");
    expect(micX2.draft.total).toBe(900000);
    const x6m = tpl("loa Honor X6 3 cái", [loaX6]);
    expect(x6m.draft.ticket.parts[0].qty).toBe(3);
    expect(x6m.draft.ticket.parts[0].sku).toBe("LOA-HONX6");
    expect(x6m.draft.total).toBe(1350000);
    const x6t = tkt("loa Honor X6 3 cái", [loaX6]);
    expect(x6t.draft.ticket.parts[0].qty).toBe(3);
    expect(x6t.draft.ticket.parts[0].sku).toBe("LOA-HONX6");
  });
});

describe("v19 nửa đơn vị nhân parity + Excel SL mơ hồ đỏ", () => {
  it.each([["nửa tá", 6], ["nửa chục", 5], ["nửa lố", 6]])(
    "mẫu + phiếu + nhập exact mic %s qty %i tổng đúng SKU/nguồn", (s, qty) => {
      const m = tpl(`mic Tecno Zorva Ultra ${s}`, [mic]);
      expect(m.draft.ticket.parts[0].qty, `mẫu ${s}`).toBe(qty);
      expect(m.draft.total, `mẫu ${s}`).toBe(450000 * (qty as number));
      expect(m.draft.ticket.parts[0].sku, `mẫu ${s}`).toBe("MIC-ZORULT");
      const t = tkt(`mic Tecno Zorva Ultra ${s}`, [mic]);
      expect(t.draft.ticket.parts[0].qty, `phiếu ${s}`).toBe(qty);
      expect(t.draft.total, `phiếu ${s}`).toBe(450000 * (qty as number));
      const i = imp(`mic Tecno Zorva Ultra ${s}`, [mic]);
      expect(i.draft.preview.importQty, `nhập ${s}`).toBe(qty);
      expect(i.draft.preview.sku, `nhập ${s}`).toBe("MIC-ZORULT");
      expect(i.draft.preview.name, `nhập ${s}`).toBe("mic Tecno Zorva Ultra");
    });
  it("nửa đôi/cặp mẫu + nhập qty 1 tên sạch; phiếu nửa đôi chặn fail-safe không qty 2", () => {
    for (const s of ["nửa đôi", "nửa cặp"]) {
      const m = tpl(`mic Tecno Zorva Ultra ${s}`, [mic]);
      expect(m.draft.ticket.parts[0].qty, `mẫu ${s}`).toBe(1);
      expect(m.draft.total, `mẫu ${s}`).toBe(450000);
      const i = imp(`mic Tecno Zorva Ultra ${s}`, [mic]);
      expect(i.draft.preview.importQty, `nhập ${s}`).toBe(1);
      expect(i.draft.preview.name, `nhập ${s}`).toBe("mic Tecno Zorva Ultra");
      expect(blocked(tkt(`mic Tecno Zorva Ultra ${s}`, [mic])), `phiếu ${s}`).toBe(true);
    }
  });
  it("Excel ô SL phẩy cách x/không/hai SL/phân số chữ/âm đỏ rõ", () => {
    const xl: any = buildExcelPreview([
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"],
      ["mic Tecno Zorva Ultra", "Linh kiện", "MIC-ZORULT", "2,5 x cái", "215000"],
      ["mic Tecno Zorva Ultra", "Linh kiện", "MIC-ZORULT", "không tá", "215000"],
      ["mic Tecno Zorva Ultra", "Linh kiện", "MIC-ZORULT", "2 cái 3 cái", "215000"],
      ["mic Tecno Zorva Ultra", "Linh kiện", "MIC-ZORULT", "một phần hai tá", "215000"],
      ["mic Tecno Zorva Ultra", "Linh kiện", "MIC-ZORULT", "-2 cái", "215000"],
      ["mic Tecno Zorva Ultra", "Linh kiện", "MIC-ZORULT", "2", "215000"],
    ] as any, [mic] as any);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual(["red", "red", "red", "red", "red", "yellow"]);
  });
});
