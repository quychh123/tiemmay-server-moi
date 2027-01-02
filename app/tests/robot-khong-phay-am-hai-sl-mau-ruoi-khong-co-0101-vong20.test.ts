// Hồi quy vòng 20 — sửa NO-GO checker vòng 19, hãng/token/loại
// KHÁC danh sách checker (mic Tecno Qorvane Ultra exact MIC-QORV,
// mic Itel Nalvora Wave vắng, cáp sạc Zorvinn): không phẩy năm,
// âm chữ, hai SL xN xM/N đơn vị xM/N đơn vị, M đơn vị, mẫu nhãn
// hai số/phân số trần/thập phân cách phẩy/SL không, mẫu đơn vị
// nhân rưỡi trần qty đúng hệ số, không có + đơn vị. Fail-safe
// chặn/chờ/red đạt; lặng sai qty/tổng/tên/SKU FAIL.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 5000, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const exact = product({ id: "MIC-QORV", sku: "MIC-QORV", name: "mic Tecno Qorvane Ultra", model: "Tecno Qorvane Ultra" });
const cap = product({ id: "PK-CAPZ", sku: "PK-CAPZ", name: "cáp sạc Zorvinn", kind: "phu_kien", model: "Zorvinn", cost: 50000, price: 120000, qty: 100 });
const E = "mic Tecno Qorvane Ultra";
const V = "mic Itel Nalvora Wave";
const imp = (t: string, p: any[] = [exact]) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [exact], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = [exact]) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "",
  "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic", "Nguồn: ", "Mã kho:",
  "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));

describe("v20 họ 1: không phẩy + đơn vị chặn mọi đường", () => {
  it.each(["không phẩy một viên", "không phẩy bảy con", "không phẩy năm lố", "không phẩy hai cặp",
    "khong phay nam cai", "ko phẩy năm cái", "không phần hai tá", "hai phẩy không cái"])(
    "mẫu+phiếu+nhập+bán %s", (s) => {
      expect(blocked(tpl(`${E} ${s}`)), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`${E} ${s}`)), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`${E} ${s}`)), `nhập ${s}`).toBe(true);
      expect(blocked(parse([cap], `bán cáp sạc Zorvinn ${s}`)), `bán ${s}`).toBe(true);
    });
  it("SALES phiếu không phẩy chặn, không lộ giá gốc", () => {
    const r = tkt(`${E} không phẩy năm tá`, [exact], false);
    expect(blocked(r)).toBe(true);
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).not.toContain("215.000");
  });
});

describe("v20 họ 2: âm chữ chặn như -N", () => {
  it.each(["âm ba con", "âm 3 chiếc", "âm mười viên", "âm hai", "am ba con", "âm một chục"])(
    "mẫu+phiếu+nhập exact/vắng+bán %s", (s) => {
      expect(blocked(tpl(`${E} ${s}`)), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`${E} ${s}`)), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`${E} ${s}`)), `nhập exact ${s}`).toBe(true);
      expect(blocked(imp(`${V} ${s}`, [])), `nhập vắng ${s}`).toBe(true);
      expect(blocked(parse([cap], `bán cáp sạc Zorvinn ${s}`)), `bán ${s}`).toBe(true);
    });
});

describe("v20 họ 3: hai SL xN xM / N đơn vị xM / phẩy ngăn chặn", () => {
  it.each(["x4 x2 viên", "x2, x3 cái", "4 viên x2", "bốn viên x2", "4 viên, 2 viên", "2 viên,3 viên"])(
    "mẫu+phiếu+nhập exact/vắng+bán %s", (s) => {
      expect(blocked(tpl(`${E} ${s}`)), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`${E} ${s}`)), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`${E} ${s}`)), `nhập exact ${s}`).toBe(true);
      expect(blocked(imp(`${V} ${s}`, [])), `nhập vắng ${s}`).toBe(true);
      expect(blocked(parse([cap], `bán cáp sạc Zorvinn ${s}`)), `bán ${s}`).toBe(true);
    });
  it("đối chứng SL rõ qty/tổng/SKU đúng, không chặn oan", () => {
    const r = imp(`${E} x3 cái`);
    expect(r.draft.preview.importQty).toBe(3);
    expect(r.draft.preview.sku).toBe("MIC-QORV");
    const b = parse([cap], "bán cáp sạc Zorvinn x2");
    expect(b.draft.items[0].qty).toBe(2);
    expect(b.draft.total).toBe(240000);
    const m = tpl(`${E} 2 cái`);
    expect(m.draft.ticket.parts[0].qty).toBe(2);
    expect(m.draft.total).toBe(900000);
    expect(m.draft.ticket.parts[0].sku).toBe("MIC-QORV");
  });
});

describe("v20 họ 4: mẫu nhãn hai số/phân số trần/thập phân cách phẩy/SL không", () => {
  it.each(["SL: 3 4", "số lượng: hai ba cái", "qty 2 3", "2/5", "5/6 tá", "¼ tá", "¾ con",
    "3 , 5 viên", ",5 viên", "SL: ko", "SL: chẳng", "SL: âm hai", "SL: không có"])(
    "mẫu exact %s chặn xác nhận", (s) => {
      expect(blocked(tpl(`${E} ${s}`)), s).toBe(true);
    });
  it.each(["3/4", ",5 viên", "2 , 5 viên", "¼ tá"])(
    "phiếu+nhập exact/vắng+bán %s chặn", (s) => {
      expect(blocked(tkt(`${E} ${s}`)), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`${E} ${s}`)), `nhập exact ${s}`).toBe(true);
      expect(blocked(imp(`${V} ${s}`, [])), `nhập vắng ${s}`).toBe(true);
      expect(blocked(parse([cap], `bán cáp sạc Zorvinn ${s}`)), `bán ${s}`).toBe(true);
    });
});

describe("v20 họ 5: mẫu đơn vị nhân rưỡi trần qty đúng hệ số", () => {
  it.each([["tá rưỡi", 18], ["chục rưỡi", 15], ["đôi rưỡi", 3], ["cặp rưỡi", 3], ["lố rưỡi", 18], ["ta ruoi", 18]] as any[])(
    "mẫu %s qty %s tổng/SKU đúng; nhập+bán qty đúng", (s, qty) => {
      const m = tpl(`${E} ${s}`);
      expect(m.draft.ticket.parts[0].qty, `mẫu ${s}`).toBe(qty);
      expect(m.draft.total, `mẫu ${s}`).toBe(450000 * qty);
      expect(m.draft.ticket.parts[0].sku).toBe("MIC-QORV");
      expect(imp(`${E} ${s}`).draft.preview.importQty, `nhập ${s}`).toBe(qty);
      expect(parse([cap], `bán cáp sạc Zorvinn ${s}`).draft.items[0].qty, `bán ${s}`).toBe(qty);
    });
  it.each(["cái rưỡi", "con rưỡi"])("đơn vị thường %s lẻ chặn mọi đường", (s) => {
    expect(blocked(tpl(`${E} ${s}`))).toBe(true);
    expect(blocked(tkt(`${E} ${s}`))).toBe(true);
    expect(blocked(imp(`${E} ${s}`))).toBe(true);
    expect(blocked(parse([cap], `bán cáp sạc Zorvinn ${s}`))).toBe(true);
  });
});

describe("v20 họ 6: không có + đơn vị chặn, phủ định thường không lặng sai", () => {
  it.each(["không có viên", "không có bộ", "không có lố", "không có đôi", "không có cặp",
    "không có hạt", "không có một cái"])(
    "mẫu+phiếu+nhập+bán %s", (s) => {
      expect(blocked(tpl(`${E} ${s}`)), `mẫu ${s}`).toBe(true);
      expect(blocked(tkt(`${E} ${s}`)), `phiếu ${s}`).toBe(true);
      expect(blocked(imp(`${E} ${s}`)), `nhập ${s}`).toBe(true);
      expect(blocked(parse([cap], `bán cáp sạc Zorvinn ${s}`)), `bán ${s}`).toBe(true);
    });
  it("Excel ô SL họ 1-6 đỏ, ô 2 vàng; phiếu ngoài kho hãng khác", () => {
    const xl: any = buildExcelPreview([["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ...["không phẩy năm cái", "âm ba con", "x2 x3 cái", "2 cái x3", "1/2", "½ tá",
        "không có tá", "tá rưỡi", "SL: 2 3", "2 , 5 con", "3 cái, 2 cái", "2"]
        .map((q) => ["Mic Tecno Qorvane Ultra", "Linh kiện", "MIC-QORV", q, "215000", ""])] as any, [exact] as any);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual(
      ["red", "red", "red", "red", "red", "red", "red", "red", "red", "red", "red", "yellow"]);
    expect(tkt("màn hình Itel Nalvora Wave", []).draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
  });
});
