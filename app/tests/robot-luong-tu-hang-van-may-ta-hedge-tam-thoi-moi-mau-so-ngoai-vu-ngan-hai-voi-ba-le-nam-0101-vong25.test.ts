// Hồi quy vòng 25 — sửa NO-GO checker vòng 24: lượng từ hàng/cả
// +vạn/triệu, mấy/vài ba/một ít+tá, một tí/túi/thùng/chuyến,
// hedge tạm thời/phỏng đoán/tương đương/ít ra/cao-thấp nhất/
// chưa-không rõ-biết + đổ xuống/or hơn, mỗi màu/mẫu/hãng/bên/
// phía hai, số ngoại cấu trúc ký tự (Armenian/Sinhala/Ethiopic/
// Canadian/Runic/Coptic...) + token Latin lạ few/dozen/fyra/
// kaksi/tri, đơn vị vụ/ngăn/phân/thước/gang/đời/tầng, hai với/
// cùng/lẫn/thêm/cộng ba + 2 tá rồi/và thêm 3, hai điểm/lẻ năm
// + lẻ dở dang. Một implementation cổng SL plain + validator
// nguyên văn/plain, không whitelist token/hãng/đơn vị: token lạ
// ở vị trí SL + ký tự khác hệ Latin chặn hỏi rõ mọi đường mẫu +
// phiếu + nhập exact/vắng + bán/SALES + form/Excel. Hãng/token
// khác checker: mic Samsung Velqessa Prime exact MIC-VELQ, mic
// Itel Norqane Wave vắng, cáp sạc Velqinn, pinVelqessa19. Guard
// chục rưỡi/nửa chục/một đôi rưỡi/một trăm lẻ một/mỗi loại/
// thuộc tính/model/giảm giá/không còn nợ qty đúng không chặn oan.
import { describe, expect, it } from "vitest";
import { buildExcelPreview } from "../features/ai-bot/excel-import";
import { parseRobotCommand, resolveRobotTicketTemplatePart } from "../features/ai-bot/robot-intent";
import { validateImportRow } from "../lib/import-validator";

const product = (o: any) => ({ id: "x", sku: "X", name: "M", kind: "linh_kien", model: "", brand: "", color: "", imei: "", cost: 100000, price: 200000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o });
const ds = (products: any[]) => ({ rev: 1, storeId: "clone", storeName: "Clone", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] });
const parse = (p: any[], cmd: string, adm = true) => parseRobotCommand(cmd, { dataset: ds(p), isAdmin: adm, period: { year: 2027, month: 1 } } as any) as any;
const exact = product({ id: "MIC-VELQ", sku: "MIC-VELQ", name: "mic Samsung Velqessa Prime", model: "Samsung Velqessa Prime", qty: 5000 });
const cap = product({ id: "PK-CAPVEL", sku: "PK-CAPVEL", name: "cáp sạc Velqinn", kind: "phu_kien", model: "Velqinn", cost: 50000, price: 120000, qty: 100 });
const pin19 = product({ id: "PIN-IP19", sku: "PIN-IP19", name: "Pin iPhone 19", model: "iPhone 19", kind: "pin", qty: 6 });
const E = "mic Samsung Velqessa Prime";
const V = "mic Itel Norqane Wave";
const imp = (t: string, p: any[] = []) => parse(p, `nhập kho ${t} gốc 215000`);
const tkt = (t: string, p: any[] = [], adm = true) => parse(p, `tạo phiếu thay ${t} cho anh Hùng gốc 215000 khách 450000`, adm);
const tpl = (name: string, p: any[] = []) => parse(p, ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: ", "", "Linh kiện 1", `Tên linh kiện: ${name}`, "Yêu cầu thay: Thay mic", "Nguồn: ", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000"].join("\n"));
const sell = (t: string) => parse([cap], `bán cáp sạc Velqinn ${t}`);
const blocked = (r: any) => !r.draft || r.ok === false
  || /chờ|chưa chọn/i.test(r.draft?.ticket?.parts?.[0]?.where ?? "")
  || r.draft?.preview?.checkStatus === "red"
  || /số lượng lẻ|chặn xác nhận|không hợp lệ/.test((r.warnings ?? []).join(" "));
const formStatus = (nm: string) => (validateImportRow(
  { name: nm, kind: "linh_kien", importQty: 1, cost: 215000, price: null, sku: "MIC-VELQ" } as any,
  [exact] as any) as any).checkStatus;
const allPaths = (s: string) => {
  expect(blocked(tpl(`${E} ${s}`, [exact])), `tpl ${s}`).toBe(true);
  expect(blocked(tkt(`${E} ${s}`, [exact])), `tkt ${s}`).toBe(true);
  expect(blocked(imp(`${E} ${s}`, [exact])), `impE ${s}`).toBe(true);
  expect(blocked(imp(`${V} ${s}`)), `impV ${s}`).toBe(true);
  expect(blocked(sell(s)), `sell ${s}`).toBe(true);
  expect(formStatus(`Mic Samsung Velqessa Prime ${s}`), `form ${s}`).toBe("red");
};

describe("vòng25 họ1: hàng/cả vạn/triệu/tỷ + mấy/vài ba/một ít tá + một tí/túi/thùng chặn mọi đường", () => {
  it("hàng/cả + vạn/triệu/tỷ + đơn vị/trần chặn mẫu+phiếu+nhập+bán+form", () => {
    for (const s of ["hàng vạn cái", "hàng triệu cái", "cả vạn cái", "hàng tỷ cái", "cả triệu cái", "cả tỷ cái", "hàng vạn"])
      allPaths(s);
  });
  it("mấy/vài ba/một ít + tá/chục/hộp/lố/cặp/đôi/túi/thùng chặn, SALES không lộ giá gốc", () => {
    for (const s of ["mấy tá", "vài ba tá", "một ít tá", "mấy chục", "vài ba chục", "một ít chục",
      "mấy hộp", "vài ba hộp", "mấy lố", "vài cặp", "mấy đôi", "mấy túi", "vài thùng", "mấy hộp cái"])
      allPaths(s);
    const sales = tkt(`${E} mấy tá`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
  it("một tí/tẹo/xíu/nhúm/vốc/ôm/gánh/bịch/túi/thùng/chuyến/giỏ/khay/xô + cái chặn", () => {
    for (const s of ["một tí cái", "một tẹo cái", "một xíu cái", "một nhúm cái", "một vốc cái",
      "một ôm cái", "một gánh cái", "một bịch cái", "một túi cái", "một thùng cái", "một chuyến cái",
      "một giỏ cái", "một khay cái", "một xô cái", "hai túi cái", "túi cái", "thùng cái"])
      allPaths(s);
  });
});

describe("vòng25 họ2: hedge tạm thời/phỏng đoán/ít ra/cao nhất/chưa rõ + đổ xuống/or hơn chặn", () => {
  it("hedge + số + đơn vị chặn mẫu+phiếu+nhập+bán+form, SALES không lộ giá gốc", () => {
    for (const s of ["tạm thời hai cái", "phỏng đoán hai cái", "tương đương hai cái", "gần bằng hai cái",
      "ít ra hai cái", "cao nhất hai cái", "thấp nhất hai cái", "chẳng quá hai cái", "chưa rõ hai cái",
      "không rõ hai cái", "chưa biết hai cái", "không biết hai cái", "ước tính hai cái", "dự kiến hai cái",
      "hy vọng hai cái", "mong là hai cái", "tạm thời ba cái", "cao nhất ba cái"])
      allPaths(s);
    const sales = tkt(`${E} tạm thời hai cái`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
  it("số + đơn vị + đổ xuống, số hoặc/hay hơn/ít hơn/kém chặn", () => {
    for (const s of ["hai cái đổ xuống", "ba cái đổ xuống", "hai tá đổ xuống",
      "hai hoặc hơn cái", "hai hoặc ít hơn cái", "hai hoặc nhiều hơn cái", "hai hoặc kém cái", "hai hay hơn cái"])
      allPaths(s);
  });
});

describe("vòng25 họ3: mỗi màu/mẫu/hãng/bên/phía hai chặn, nhập vắng tên không dính", () => {
  it("mỗi biến thể/bên/máy/ngày/lần + số + đơn vị chặn mọi đường", () => {
    for (const s of ["mỗi màu hai cái", "mỗi mẫu hai cái", "mỗi hãng hai cái", "mỗi bên hai cái",
      "mỗi phía hai cái", "mỗi máy hai cái", "mỗi ngày hai cái", "mỗi lần hai cái", "mỗi màu một cái"])
      allPaths(s);
  });
  it("số + đơn vị + mỗi màu/mẫu/bên/máy/hộp chặn mẫu+nhập vắng+form", () => {
    for (const s of ["hai cái mỗi màu", "hai cái mỗi mẫu", "hai cái mỗi bên", "hai cái mỗi máy", "hai cái mỗi hộp"])
      allPaths(s);
  });
});

describe("vòng25 họ4: số ngoại cấu trúc ký tự + token Latin lạ chặn mọi đường", () => {
  it("Armenian/Sinhala/Ethiopic/Canadian/Runic/Coptic/Syriac/Thaana/Nko/Cherokee chặn + SALES", () => {
    for (const s of ["երկու", "දෙක", "ሁለት", "ᐃᓂᖅ", "ᛏᚹᛟ", "ⲃⲁⲩ", "ܬܪܝܢ", "ދެ", "߁ߊ߲߬", "ᏔᎵ", "երկու cái", "2երկու"])
      allPaths(s);
    const sales = tkt(`${E} երկու`, [exact], false);
    expect(blocked(sales)).toBe(true);
    expect(sales.answer).not.toContain("215.000");
  });
  it("few/several/many/some/dozen/fyra/kaksi/tri/pet/pair/couple/handful/lots/plenty + đơn vị chặn", () => {
    for (const s of ["few cái", "several cái", "many cái", "some cái", "dozen cái", "two dozen",
      "fyra cái", "fem cái", "kaksi cái", "kolme cái", "iki cái", "üç cái", "bir cái", "jeden cái",
      "dva cái", "pet cái", "pair cái", "couple cái", "handful cái", "lots cái", "plenty cái", "tri cái",
      "few tá", "several hộp", "dozen tá", "two pairs", "three dozen"])
      allPaths(s);
  });
});

describe("vòng25 họ5: đơn vị vụ/ngăn/phân/thước/gang/đời/tầng chặn, thuộc tính giữ nguyên", () => {
  it("2/hai/ba + vụ/ngăn/phân/thước/gang/đời/tầng chặn mọi đường tên không dính", () => {
    for (const s of ["2 vụ", "2 ngăn", "2 phân", "2 thước", "2 gang", "2 đời", "2 tầng",
      "hai vụ", "hai ngăn", "hai đời", "hai tầng", "ba vụ", "ba ngăn", "ba tầng",
      "2 vu", "2 ngan", "2 phan", "2 thuoc", "2 tang", "hai ngan"])
      allPaths(s);
  });
  it("thuộc tính 2 lớp/sim/mắt/đen/đầu mẫu qty 1, ngăn kéo/tầng lớp/gang tay giữ nguyên", () => {
    for (const s of ["2 lớp", "2 sim", "3 mắt", "2 đen", "2 đầu"]) {
      const r = tpl(`${E} ${s}`, [exact]);
      expect(r.draft.ticket.parts[0].qty, s).toBe(1);
      expect(r.draft.ticket.parts[0].where, s).toBe("trong kho");
      expect(r.warnings, s).toEqual([]);
    }
    expect(tpl(`${E} 2 ngăn kéo`, [exact]).draft.ticket.parts[0].qty).toBe(1);
    expect(tpl(`${E} 2 tầng lớp`, [exact]).draft.ticket.parts[0].qty).toBe(1);
  });
});

describe("vòng25 họ6: hai với/cùng/lẫn/thêm/cộng ba + số thừa rồi/và thêm chặn", () => {
  it("hai số nối với/cùng/lẫn/thêm/cộng/nữa/tiếp/rồi/trừ/nhân/chia chặn mẫu+phiếu+nhập+bán+form", () => {
    for (const s of ["hai với ba cái", "hai cùng ba cái", "hai lẫn ba cái", "hai thêm ba cái",
      "2 cộng 3 cái", "hai cộng ba cái", "hai nữa ba cái", "hai tiếp ba cái", "hai rồi ba cái",
      "hai trừ ba cái", "hai nhân ba cái", "hai chia ba cái", "2 với 3 cái"])
      allPaths(s);
  });
  it("số thừa sau đơn vị rồi/và thêm/nữa/tiếp chặn, hai món thật giữ nguyên", () => {
    for (const s of ["2 tá rồi 3", "2 tá và thêm 3", "2 tá rồi ba", "hai tá rồi ba",
      "2 hộp rồi 3", "2 cái rồi 3", "2 tá nữa 3", "2 tá tiếp 3"])
      allPaths(s);
    // Hai món thật trong một cụm vẫn fail-safe chặn hỏi rõ như
    // trước vòng 25 (không lặng chọn một số), không đổi hành vi.
    expect(blocked(tkt(`${E} 2 tá và 3 cái cáp sạc`, [exact]))).toBe(true);
  });
});

describe("vòng25 họ7: hai điểm/lẻ năm + lẻ dở dang chặn, một trăm lẻ một = 101 giữ nguyên", () => {
  it("điểm/lẻ thập phân + mươi/mười lẻ + lẻ dở dang chặn mọi đường", () => {
    for (const s of ["hai điểm năm cái", "hai lẻ năm cái", "hai trăm lẻ cái", "hai mươi lẻ cái",
      "mười lẻ cái", "hai mươi lẻ một cái", "mười lẻ một cái", "hai lẻ cái", "ba lẻ hai cái",
      "một lẻ năm cái", "một trăm linh cái", "mười linh một cái", "hai điểm năm tá"])
      allPaths(s);
  });
  it("một trăm lẻ/linh một = 101, hai trăm lẻ năm = 205, một nghìn lẻ một mẫu = 1001", () => {
    expect(tpl(`${E} một trăm lẻ một cái`, [exact]).draft.ticket.parts[0].qty).toBe(101);
    expect(tkt(`${E} một trăm lẻ một cái`, [exact]).draft.ticket.parts[0].qty).toBe(101);
    expect(tpl(`${E} một trăm linh một cái`, [exact]).draft.ticket.parts[0].qty).toBe(101);
    expect(tpl(`${E} hai trăm lẻ năm cái`, [exact]).draft.ticket.parts[0].qty).toBe(205);
    expect(tpl(`${E} một nghìn lẻ một cái`, [exact]).draft.ticket.parts[0].qty).toBe(1001);
    expect(formStatus(`Mic Samsung Velqessa Prime một trăm lẻ một cái`)).not.toBe("red");
  });
});

describe("vòng25 guard: số exact/thuộc tính/model/giảm giá/không còn nợ qty đúng", () => {
  it("chục rưỡi 15, nửa chục 5, một đôi rưỡi 3, hai tá rưỡi nhập 30, số chữ ghép qty đúng", () => {
    expect(imp(`${E} chục rưỡi`, [exact]).draft.preview.importQty).toBe(15);
    expect(sell("chục rưỡi").draft.cart?.items?.[0]?.qty ?? sell("chục rưỡi").draft.items?.[0]?.qty).toBe(15);
    expect(tpl(`${E} nửa chục`, [exact]).draft.ticket.parts[0].qty).toBe(5);
    expect(imp(`${E} một đôi rưỡi`, [exact]).draft.preview.importQty).toBe(3);
    expect(imp(`${E} hai tá rưỡi`, [exact]).draft.preview.importQty).toBe(30);
    expect(tpl(`${E} mười hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(12);
    expect(tkt(`${E} hai mươi lăm cái`, [exact]).draft.ticket.parts[0].qty).toBe(25);
    expect(tpl(`${E} một nửa tá`, [exact]).draft.ticket.parts[0].qty).toBe(6);
    expect(tpl(`${E} tá rưỡi`, [exact]).draft.ticket.parts[0].qty).toBe(18);
    expect(sell("một chục cái").draft.cart?.items?.[0]?.qty ?? sell("một chục cái").draft.items?.[0]?.qty).toBe(10);
  });
  it("mỗi loại/chỉ/chắc chắn/ngoài-trong kho/khay sim/hàng chính hãng/cả hai qty 2", () => {
    expect(tpl(`${E} mỗi loại hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} hai cái mỗi loại`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} chỉ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} chắc chắn hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} ngoài kho hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} trong kho hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} khay sim hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} hàng chính hãng hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt(`${E} cả hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} tạm thời hết hàng hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} một sim cái`, [exact]).draft.ticket.parts[0].qty).toBe(1);
    expect(tpl(`${E} đen cái`, [exact]).draft.ticket.parts[0].qty).toBe(1);
    expect(formStatus(`Mic Samsung Velqessa Prime đen cái`)).not.toBe("red");
    expect((validateImportRow(
      { name: "Cáp sạc Velqinn cái", kind: "phu_kien", importQty: 1, cost: 50000, price: null, sku: "PK-CAPVEL" } as any,
      [cap] as any) as any).checkStatus).not.toBe("red");
  });
  it("giảm giá/không còn nợ/bảo hành/model qty-tổng đúng", () => {
    expect(parse([cap], "bán cáp sạc Velqinn 2 cái giảm 50%").draft.total).toBe(120000);
    expect(parse([cap], "bán cáp sạc Velqinn 2 cái không còn nợ").draft.total).toBe(240000);
    expect(tpl(`${E} không còn nợ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt(`${E} không còn nợ hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tpl(`${E} giảm hai trăm nghìn hai cái`, [exact]).draft.ticket.parts[0].qty).toBe(2);
    expect(tkt(`${E} BH 6 tháng`, [exact]).draft).toBeTruthy();
    expect(tpl(`${E} 128 GB`, [exact]).draft.ticket.parts[0].qty).toBe(1);
    const lot = imp(`${E} 2 cái, 430k cả lô`, [exact]);
    expect(lot.draft.preview.importQty).toBe(2);
    expect(lot.draft.preview.cost).toBe(215000);
  });
  it("pin dính model cổng ứng viên; phiếu ngoài kho; không ghi kho/tiền trước xác nhận", () => {
    const r = imp("pinVelqessa19", [pin19]);
    expect(r.draft.preview.checkStatus).toBe("red");
    expect(`${r.answer} ${(r.warnings ?? []).join(" ")}`).toContain("PIN-IP19");
    const form: any = validateImportRow(
      { name: "pinVelqessa19", kind: "linh_kien", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
      [pin19] as any);
    expect(form.checkStatus).toBe("red");
    expect(resolveRobotTicketTemplatePart(ds([pin19]) as any, { name: "pinVelqessa19" })).toBeNull();
    const out = tkt("màn hình Itel Norqane Wave");
    expect(out.draft.ticket.parts[0].where).toMatch(/ngoài kho/i);
    const data: any = ds([{ ...exact }]);
    const before = JSON.stringify(data);
    parseRobotCommand(`nhập kho ${E} hai tá rưỡi gốc 215000`, { dataset: data, isAdmin: true, period: { year: 2027, month: 1 } } as any);
    parseRobotCommand("bán cáp sạc Velqinn 2 cái", { dataset: ds([cap]), isAdmin: true, period: { year: 2027, month: 1 } } as any);
    expect(JSON.stringify(data)).toBe(before);
  });
  it("Excel tiêu đề + ô SL họ vòng 25 đỏ kèm SKU, ô 2 vàng thiếu Giá khách", () => {
    const cells = ["hàng vạn cái", "mấy tá", "một túi cái", "tạm thời hai cái", "mỗi màu hai",
      "երկու", "few cái", "2 vụ", "2 ngăn", "2 đời", "hai với ba cái", "2 tá rồi 3",
      "hai lẻ năm cái", "hai trăm lẻ cái", "hai cái đổ xuống"];
    const xl: any = buildExcelPreview([["BANG GIA"], ["Ghi chu"], [""],
      ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc", "Giá khách"],
      ...cells.map((c) => ["Mic Samsung Velqessa Prime", "Linh kiện", "MIC-VELQ", c, "215000", ""]),
      ["pinVelqessa19", "Linh kiện", "", "2", "215000", ""],
      ["Mic Samsung Velqessa Prime", "Linh kiện", "MIC-VELQ", "2", "215000", ""]] as any,
      [exact, pin19] as any);
    expect(xl.headerLine).toBe(4);
    expect(xl.rows.map((r: any) => r.checkStatus)).toEqual(
      [...cells.map(() => "red"), "red", "yellow"]);
    expect(xl.rows[0].sku).toBe("MIC-VELQ");
  });
});
