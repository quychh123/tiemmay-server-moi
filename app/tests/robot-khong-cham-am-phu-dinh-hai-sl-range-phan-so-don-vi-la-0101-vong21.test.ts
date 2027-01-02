// Hồi quy vòng 21 — sửa NO-GO checker vòng 20: 0/chấm phẩy,
// âm/phủ định, hai SL dấu ; / + nhân, range/nhãn hai số, phân
// số chấm cuối/thập phân dấu lạ/phần trăm, không có + số, đơn
// vị lạ/nhân đôi mẫu + phiếu. Hãng/token KHÁC checker vòng 20:
// mic Tecno Qorvane Ultra exact MIC-QORV, mic Itel Nalvora Wave
// vắng, cáp sạc Zorvinn. Luật: fail-safe chặn/chờ/red/warn-chặn
// đạt; lặng sai qty/tổng/tên/SKU FAIL; guard model/ngày/giảm/
// tiền nhóm nghìn/thuộc tính/số chữ ghép qty đúng.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 215000, price: 450000, qty: 5000, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const exact = product({ id: "MIC-QORV", sku: "MIC-QORV", name: "mic Tecno Qorvane Ultra", model: "Tecno Qorvane Ultra" });
const cap = product({ id: "PK-CAPZ", sku: "PK-CAPZ", name: "cáp sạc Zorvinn", kind: "phu_kien", model: "Zorvinn", cost: 50000, price: 120000, qty: 100 });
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
  expect(blocked(tpl(`mic Tecno Qorvane Ultra ${s}`)), `mẫu ${s}`).toBe(true);
  expect(blocked(tkt(`mic Tecno Qorvane Ultra ${s}`)), `phiếu ${s}`).toBe(true);
  expect(blocked(imp(`mic Tecno Qorvane Ultra ${s}`)), `nhập exact ${s}`).toBe(true);
  expect(blocked(imp(`mic Itel Nalvora Wave ${s}`, [])), `nhập vắng ${s}`).toBe(true);
  expect(blocked(parse([cap], `bán cáp sạc Zorvinn ${s}`)), `bán ${s}`).toBe(true);
};

describe("vòng21 họ1: 0/chấm phẩy mọi dạng đầu-cuối chặn mọi đường", () => {
  it.each(["0 chấm 5 cái", "chẳng phẩy ba cái", "ko chấm 2 tá", "ba chấm năm con", "3 chấm 5 cái",
    "phẩy 5 cái", "chấm năm cái", "năm chấm cái", "0 phẩy cái", "không phẩy tá"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", allPaths);
  it("SALES phiếu 0 chấm 5 tá chặn, không lộ giá gốc", () => {
    const sales = tkt("mic Tecno Qorvane Ultra 0 chấm 5 tá", [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
});

describe("vòng21 họ2: âm/phủ định mọi dạng chặn mọi đường", () => {
  it.each(["âm con", "âm chiếc", "dưới 0 cái", "dưới không tá", "hết tá", "hết hai cái",
    "chưa có cái", "chưa có 2 con", "không hề có hai tá", "chẳng có ba cái", "ko có 2 cái",
    "trừ tá", "trừ đi hai cái"])("%s mẫu+phiếu+nhập exact/vắng+bán chặn", allPaths);
});

describe("vòng21 họ3: hai SL mọi dấu ngăn ; / + và nhân chặn mọi đường", () => {
  it.each(["2 con; 3 con", "hai cái + ba cái", "2 tá / 3 tá", "x2 + x3 cái", "x2 cái; x3 cái",
    "2 cái và 3 cái", "ba cái nhân hai", "2 nhân 3 cái", "x2 / x3 cái", "2 con, x3"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn, không vàng chọn một số", allPaths);
  it("đối chứng SL rõ x3 cái/2 cái qty/tổng/SKU đúng", () => {
    const a = tpl("mic Tecno Qorvane Ultra x3 cái");
    expect(a.draft.ticket.parts[0].qty).toBe(3);
    expect(a.draft.ticket.parts[0].sku).toBe("MIC-QORV");
    expect(a.draft.total).toBe(1350000);
    expect(imp("mic Tecno Qorvane Ultra 2 cái").draft.preview.importQty).toBe(2);
  });
});

describe("vòng21 họ4: range/nhãn hai số mọi dấu + hai số chữ liền chặn", () => {
  it.each(["SL: hai-ba cái", "qty: hai;ba", "số lượng 2/3 cái", "2–3 con", "2..3 cái",
    "hai tới ba cái", "ba bốn cái", "2 ba cái", "hai 3 cái", "SL: 2,3 cái", "qty 2+3", "SL: hai đến ba"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", allPaths);
});

describe("vòng21 họ5: phân số chấm cuối/thập phân dấu lạ/phần trăm chặn", () => {
  it.each(["3/4.", "2•5 con", "3 . 5 tá", "25% tá", "50%", "hai mươi phần trăm cái", "1/2 két", "2:5 tá"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", allPaths);
});

describe("vòng21 họ6: không có + số chặn nhập/bán/mẫu/phiếu", () => {
  it.each(["không có ba tá", "chẳng có 2 con", "không có 3 con"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn", allPaths);
});

describe("vòng21 họ7: đơn vị lạ sau số + nhân/gấp đôi chặn mẫu/phiếu/mọi đường", () => {
  it.each(["2 thùng", "3 bịch", "hai két", "2 xấp", "4 cuộn", "nhân ba cái", "gấp ba con",
    "gấp đôi", "2 gói", "5 túi", "hai bao", "3 vỉ"])(
    "%s mẫu+phiếu+nhập exact/vắng+bán chặn, không bỏ số qty 1", allPaths);
});

describe("vòng21 guard: model/ngày/giảm/tiền/thuộc tính/số chữ ghép không chặn oan", () => {
  it("số chữ ghép + tá rưỡi mẫu qty/tổng/SKU đúng; hai tá rưỡi nhập qty 30", () => {
    expect(tpl("mic Tecno Qorvane Ultra mười hai cái").draft.ticket.parts[0].qty).toBe(12);
    expect(tpl("mic Tecno Qorvane Ultra hai mươi lăm cái").draft.ticket.parts[0].qty).toBe(25);
    expect(tpl("mic Tecno Qorvane Ultra một trăm cái").draft.ticket.parts[0].qty).toBe(100);
    const ruoi = tpl("mic Tecno Qorvane Ultra tá rưỡi");
    expect(ruoi.draft.ticket.parts[0].qty).toBe(18);
    expect(ruoi.draft.total).toBe(8100000);
    expect(ruoi.draft.ticket.parts[0].sku).toBe("MIC-QORV");
    expect(imp("mic Tecno Qorvane Ultra hai tá rưỡi").draft.preview.importQty).toBe(30);
    expect(tkt("mic Tecno Qorvane Ultra hai mươi lăm cái").draft.ticket.parts[0].qty).toBe(25);
  });
  it("thuộc tính/màu/giảm mẫu qty đúng warnings rỗng", () => {
    for (const s of ["2 lớp", "2 sim", "3 mắt", "128 GB", "2 đen", "2 đầu", "giảm 50%", "hết hàng"]) {
      const r = tpl(`mic Tecno Qorvane Ultra ${s}`);
      expect(r.draft.ticket.parts[0].qty, s).toBe(1);
      expect(r.draft.ticket.parts[0].where, s).toBe("trong kho");
      expect(r.warnings, s).toEqual([]);
    }
    const am = tpl("loa âm thanh 2 cái", []);
    expect(am.draft.ticket.parts[0].qty).toBe(2);
    // "camera sau hai cái": sau là phía sau, không phải sáu.
    expect(parse([], "tạo phiếu thay camera sau hai cái Samsung A34 cho anh Hùng gốc 215000 khách 450000")
      .draft.ticket.parts[0].qty).toBe(2);
    // Số đời model sau series + SL chữ rõ không phải hai SL.
    expect(parse([], "tạo phiếu thay loa Sony Xperia 10 hai cái cho anh Hùng gốc 215000 khách 450000")
      .draft.ticket.parts[0].qty).toBe(2);
    expect(parse([], "tạo phiếu thay loa Redmi Note 13 hai cái cho anh Hùng gốc 215000 khách 450000")
      .draft.ticket.parts[0].qty).toBe(2);
  });
  it("ngày hẹn/phân số giảm/tiền nhóm nghìn/bảo hành không chặn oan", () => {
    expect(tkt("mic Tecno Qorvane Ultra cho anh Hùng hẹn trả 30/12").draft.ticket.parts[0].qty).toBe(1);
    expect(parse([exact], "tạo phiếu thay mic Tecno Qorvane Ultra cho anh Hùng hẹn 30/12. gốc 215000 khách 450000")
      .draft.ticket.parts[0].qty).toBe(1);
    expect(tkt("mic Tecno Qorvane Ultra cho anh Hùng bao test 7 ngày").draft.ticket.parts[0].qty).toBe(1);
    const tien = imp("mic Tecno Qorvane Ultra 2 cái gốc 215.000");
    expect(tien.draft.preview.importQty).toBe(2);
    const giam = parse([cap], "bán cáp sạc Zorvinn 2 cái giảm 50%");
    expect(giam.draft.total).toBe(120000);
    expect(parse([cap], "bán cáp sạc Zorvinn 2 cái không còn nợ").draft.total).toBe(240000);
  });
  it("phiếu ngoài kho hãng khác + không ghi kho/tiền trước xác nhận", () => {
    const out = tkt("màn hình Itel Nalvora Wave", []);
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]);
    const before = JSON.stringify(data);
    parseRobotCommand("nhập kho mic Tecno Qorvane Ultra hai tá rưỡi gốc 215000",
      { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Zorvinn 2 cái",
      { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel ô SL họ1-7 đỏ kèm SKU, ô 2 vàng thiếu giá khách vẫn nhập", () => {
    const cells = ["0 chấm 5 cái", "âm tá", "hết cái", "2 cái; 3 cái", "x2 cái; x3 cái", "SL: 2-3 cái",
      "hai ba cái", "1/2.", "50% cái", "không có hai cái", "2 két", "nhân đôi cái"];
    const xl: any = buildExcelPreview([
      ["BANG GIA THANG 1"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ...cells.map((c) => ["Mic Tecno Qorvane Ultra", "Linh kiện", "MIC-QORV", c, "215000", ""]),
      ["Mic Tecno Qorvane Ultra", "Linh kiện", "MIC-QORV", "2", "215000", ""],
    ] as any, [exact] as any);
    expect(xl.headerLine).toBe(3);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual([...cells.map(() => "red"), "yellow"]);
  });
});
