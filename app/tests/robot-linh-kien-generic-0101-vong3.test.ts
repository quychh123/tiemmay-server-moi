// Hồi quy vòng 3 (01/01/2027): họ loại linh kiện generic/rút gọn
// + token lạ — checker vòng 2 NO-GO 7/49 (loa/vỏ/màn/lưng/khay
// thẻ + Qorvex/NexCell9 ở nhập kho câu lệnh lặng thành điện
// thoại/SKU mới). Một implementation họ linh kiện nhận MỌI alias
// PART_TYPES (đầy đủ + rút gọn tự nhiên) nhất quán nhập kho câu
// lệnh/phiếu/mẫu phiếu/Excel/form Kho: token phân biệt lạ bất kỳ
// + ứng viên cùng loại/model thì hỏi chọn/xác nhận món mới, không
// whitelist thương hiệu/token, không lặng xếp điện thoại; món mới
// thật không ứng viên vẫn nhập được cảnh báo một lần.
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

// Mọi alias loại linh kiện code đã có + dạng rút gọn tự nhiên.
const ALIASES = [
  "pin", "keo", "keo dán", "vật tư", "màn hình", "màn", "mh", "face id",
  "cảm biến vân tay siêu âm", "cảm biến vân tay", "vân tay", "kính camera",
  "camera trước", "cam trước", "camera sau", "cam sau", "camera", "cam",
  "lưới loa", "loa trong", "loa ngoài", "loa nghe", "loa", "mic", "micro",
  "chân sạc", "cụm sạc", "cổng sạc", "đuôi sạc", "sạc", "ron", "gioăng",
  "kính lưng", "nắp lưng", "lưng", "kính mắt", "mặt kính", "kính",
  "khung viền", "khung máy", "khung", "vỏ máy", "vỏ", "rung",
  "nút nguồn", "phím nguồn", "nút âm lượng", "phím âm lượng", "nút home",
  "phím home", "nút", "phím", "khay sim", "khay thẻ", "wifi", "ăng ten",
  "anten", "cảm biến", "main", "mainboard", "bo mạch", "ic nguồn", "ic",
  "đèn flash", "flash", "đèn nền", "ốc vít", "ốc", "cáp màn hình", "cáp màn",
  "cáp nguồn", "cáp âm lượng", "cáp wifi", "cáp",
];
const MODELS = ["iPhone 12", "Samsung A55", "Vivo V30", "Nothing Phone 2a"];
const TOKENS = ["Qorvex", "Jilano", "NexCell9"];

describe("vòng 3: mọi alias loại linh kiện × token lạ × nhập kho + phiếu hỏi ứng viên", () => {
  it(`ma trận ${ALIASES.length} alias × token lạ × nhập+phiếu = ${ALIASES.length * 2} câu lệnh, model xoay ${MODELS.length} hãng`, () => {
    let commands = 0;
    ALIASES.forEach((alias, i) => {
      const model = MODELS[i % MODELS.length];
      const token = TOKENS[i % TOKENS.length];
      const sku = `LK3-${i}`;
      const cand = product({
        id: sku, sku, name: `${alias} ${model}`, model,
        kind: alias === "pin" ? "pin" : "linh_kien",
      });
      const imp = parse([cand], `nhập kho ${alias} ${token} ${model} gốc 215000`);
      commands++;
      expect(imp.draft, `nhập ${alias} ${token} ${model} :: ${imp.answer}`).toBeNull();
      expect(imp.answer).toContain(sku);
      const tkt = parse([cand], `tạo phiếu thay ${alias} ${token} ${model} cho anh Hùng gốc 215000 khách 450000`);
      commands++;
      const part = tkt.draft?.ticket?.parts?.[0];
      expect(part?.where, `phiếu ${alias} ${token} ${model} :: ${tkt.answer}`).not.toBe("trong kho");
      expect(tkt.warnings.join(" ")).toContain(sku);
      expect(tkt.warnings.filter((w: string, j: number) => tkt.warnings.indexOf(w) !== j)).toEqual([]);
    });
    console.log(`MA TRAN VONG3: ${ALIASES.length} alias x token la x nhap+phieu = ${commands} cau lenh, ${MODELS.length} model`);
    expect(commands).toBe(ALIASES.length * 2);
  });

  it("generic/rút gọn: token trước loại + sau model cũng hỏi/chặn, không thành điện thoại", () => {
    const loa = product({ id: "LOA12", sku: "LOA-IP12", name: "loa iPhone 12", model: "iPhone 12" });
    const before = parse([loa], "nhập kho Qorvex loa iPhone 12 gốc 215000");
    expect(before.draft === null
      || (before.draft.preview?.checkStatus === "red" && before.draft.preview.errors.join(" ").includes("LOA-IP12")),
    before.answer).toBe(true);
    expect(before.draft?.kind ?? "linh_kien").not.toMatch(/^may_/);
    const after = parse([loa], "nhập kho loa iPhone 12 Qorvex gốc 215000");
    expect(after.draft === null
      || (after.draft.preview?.checkStatus === "red" && after.draft.preview.errors.join(" ").includes("LOA-IP12")),
    after.answer).toBe(true);
    expect(after.draft?.kind ?? "linh_kien").not.toMatch(/^may_/);
  });

  it("đối chứng dương generic: kho đúng token thì nhập+phiếu khớp đúng SKU đó; món mới/xác nhận không hỏi lại", () => {
    const loa = product({ id: "LOA12", sku: "LOA-IP12", name: "loa iPhone 12", model: "iPhone 12" });
    const loaQ = product({ id: "LOAQ", sku: "LOA-IP12-QORVEX", name: "loa Qorvex iPhone 12", brand: "Qorvex", model: "iPhone 12" });
    expect(parse([loa, loaQ], "nhập kho loa Qorvex iPhone 12 gốc 215000").draft?.sku).toBe("LOA-IP12-QORVEX");
    const tkt = parse([loa, loaQ], "tạo phiếu thay loa Qorvex iPhone 12 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft?.ticket?.parts?.[0]?.sku, tkt.answer).toBe("LOA-IP12-QORVEX");
    expect(parse([loa], "nhập kho loa Qorvex iPhone 12 món mới gốc 215000").ok).toBe(true);
    expect(parse([loa], "nhập kho loa Qorvex iPhone 12 mã LOA-IP12 gốc 215000").draft?.sku).toBe("LOA-IP12");
    expect(parse([loa], "nhập kho loa iPhone 12 gốc 215000").draft?.sku).toBe("LOA-IP12");
  });

  it("món mới thật không ứng viên: generic nhập được linh_kien vàng cảnh báo một lần, phiếu Ngoài kho", () => {
    for (const alias of ["loa", "vỏ", "màn", "lưng", "khay thẻ", "cam", "sạc", "kính", "khung", "nút", "phím", "cáp", "ốc", "mh", "ic", "keo"]) {
      const imp = parse([], `nhập kho ${alias} Qorvex iPhone 12 gốc 215000`);
      expect(imp.ok, `nhập mới ${alias} :: ${imp.answer}`).toBe(true);
      expect(imp.draft?.kind, `nhập mới ${alias}`).toBe("linh_kien");
      expect(imp.warnings.filter((w: string) => w.includes("Thiếu giá khách")), alias).toHaveLength(1);
      const tkt = parse([], `tạo phiếu thay ${alias} Qorvex iPhone 12 cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft?.ticket?.parts?.[0]?.where, `phiếu mới ${alias} :: ${tkt.answer}`).toBe("ngoài kho");
    }
  });

  it("Excel/form generic token lạ đỏ nhắc ứng viên; tên khớp ứng viên chưa SKU đỏ nhắc ứng viên (ca kèm loa/pin)", () => {
    const HEADER = ["Hàng hóa", "Nhóm", "IMEI/SKU", "SL nhập", "Giá gốc"];
    for (const alias of ["loa", "vỏ", "màn", "lưng", "khay thẻ", "cam", "sạc", "kính", "khung", "nút", "phím", "cáp", "ốc", "mh", "ic", "keo"]) {
      const cand = product({ id: "LK3-X", sku: "LK3-X", name: `${alias} iPhone 12`, model: "iPhone 12" });
      const xl: any = buildExcelPreview([HEADER, [`${alias} Qorvex iPhone 12`, "Linh kiện", "", 1, 215000]], [cand]);
      expect(xl.rows[0].checkStatus, `Excel ${alias}`).toBe("red");
      expect(xl.rows[0].errors.join(" "), `Excel ${alias}`).toContain("LK3-X");
      const form = validateImportRow(
        { name: `${alias} Qorvex iPhone 12`, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
        [cand]);
      expect(form.checkStatus, `form ${alias}`).toBe("red");
      expect(form.errors.join(" "), `form ${alias}`).toContain("LK3-X");
    }
    const loa = product({ id: "LOA12", sku: "LOA-IP12", name: "Loa iPhone 12", model: "iPhone 12" });
    const xlExact: any = buildExcelPreview([HEADER, ["Loa iPhone 12", "Linh kiện", "", 1, 215000]], [loa]);
    expect(xlExact.rows[0].checkStatus).toBe("red");
    expect(xlExact.rows[0].errors.join(" ")).toContain("LOA-IP12");
    expect(xlExact.rows[0].errors.join(" ")).toContain("cộng tồn");
    const xlSku: any = buildExcelPreview([HEADER, ["Loa iPhone 12", "Linh kiện", "LOA-IP12", 1, 215000]], [loa]);
    expect(xlSku.rows[0].checkStatus).not.toBe("red");
    const xlNewSku: any = buildExcelPreview([HEADER, ["Loa Qorvex iPhone 12", "Linh kiện", "LOA-IP12-QORVEX", 1, 215000]], [loa]);
    expect(xlNewSku.rows[0].checkStatus).not.toBe("red");
    const pin = product({ id: "p", sku: "PIN-IPXS", name: "XS", kind: "pin" });
    const xlPin: any = buildExcelPreview([HEADER, ["Pin iPhone XS", "Pin", "", 1, 215000]], [pin]);
    expect(xlPin.rows[0].errors.join(" ")).toContain("PIN-IPXS");
  });

  it("mẫu phiếu/tab Phiếu generic token lạ: không tự khớp trần, Chưa chọn nguồn + ứng viên", () => {
    const loa = product({ id: "LOA12", sku: "LOA-IP12", name: "loa iPhone 12", model: "iPhone 12" });
    expect(resolveRobotTicketTemplatePart(ds([loa]) as any,
      { device: "iPhone 12", name: "Loa Qorvex iPhone 12" })).toBeNull();
    const khay = product({ id: "KHAY12", sku: "KHAY-IP12", name: "khay sim iPhone 12", model: "iPhone 12" });
    const tpl = ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", "Thiết bị: iPhone 12", "",
      "Linh kiện 1", "Tên linh kiện: Khay thẻ Qorvex iPhone 12", "Yêu cầu thay: Thay khay thẻ",
      "Nguồn:", "Mã kho:", "Giá gốc: 215000", "Giá khách: 450000"].join("\n");
    const r = parse([khay], tpl);
    expect(r.draft?.ticket?.parts?.[0]?.where, r.answer).toBe("chờ khớp mã kho");
    expect(r.warnings.join(" ")).toContain("KHAY-IP12");
  });

  it("guard phụ kiện/màu: loa bluetooth/ốp lưng/sạc dự phòng/cáp sạc phụ kiện, iPhone màu cam là máy", () => {
    expect(parse([], "nhập kho loa bluetooth JBL gốc 500000").draft?.kind).toBe("phu_kien");
    expect(parse([], "nhập kho ốp lưng iPhone 12 gốc 50000").draft?.kind).toBe("phu_kien");
    expect(parse([], "nhập kho sạc dự phòng 10000mAh gốc 130000").draft?.kind).toBe("phu_kien");
    expect(parse([], "nhập kho cáp sạc iPhone gốc 50000").draft?.kind).toBe("phu_kien");
    expect(parse([], "nhập kho iPhone 12 màu cam gốc 8000000").draft?.kind).toBe("may_iphone");
    const cl = parse([], "tạo phiếu thay kính cường lực iPhone 12 cho anh Hùng gốc 30000 khách 100000");
    expect(cl.draft?.ticket?.parts?.some((x: any) => /^kính/i.test(x.name)) ?? false).toBe(false);
  });
});
