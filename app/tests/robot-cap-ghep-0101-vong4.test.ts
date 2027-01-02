// Hồi quy vòng 4 (01/01/2027): họ cáp ghép hai danh từ loại —
// checker vòng 3 NO-GO 7/54 (cáp loa/mic/chân sạc không ghi SL bị
// đọc "một cặp" nhập 2 tổng nhân đôi; ứng viên tên ngắn cáp trần
// không được hỏi khi câu ghi token lạ, phiếu tách Loa + Cáp hai
// dòng). Cụm cáp + danh từ loại là MỘT loại linh kiện một dòng:
// SL mặc định đúng 1, token lạ + ứng viên cùng họ/model kể cả tên
// ngắn cáp trần/X trần hỏi chọn/món mới nhất quán nhập kho câu
// lệnh/phiếu/mẫu phiếu/Excel/form Kho, không whitelist mới.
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

// Mọi ghép cáp + danh từ loại của họ linh kiện sẵn có.
const COMPOUNDS = [
  "cáp loa", "cáp mic", "cáp micro", "cáp chân sạc", "cáp cụm sạc", "cáp cổng sạc",
  "cáp camera", "cáp cam", "cáp camera trước", "cáp camera sau", "cáp cam trước",
  "cáp rung", "cáp vân tay", "cáp cảm biến", "cáp cảm biến vân tay",
  "cáp cảm biến vân tay siêu âm", "cáp nút nguồn", "cáp phím nguồn",
  "cáp nút âm lượng", "cáp nút home", "cáp nút", "cáp phím",
  "cáp màn hình", "cáp màn", "cáp mh", "cáp kính lưng", "cáp lưng", "cáp kính",
  "cáp kính camera", "cáp vỏ máy", "cáp vỏ", "cáp khung viền", "cáp khung",
  "cáp khay sim", "cáp khay thẻ", "cáp wifi", "cáp ăng ten", "cáp anten",
  "cáp face id", "cáp ic", "cáp flash", "cáp đèn flash", "cáp ốc vít", "cáp ốc",
  "cáp ron", "cáp gioăng", "cáp main", "cáp mainboard", "cáp lưới loa",
  "cáp loa trong", "cáp loa ngoài", "cáp loa nghe",
];
const MODELS = ["Samsung A34", "Oppo A58", "Vivo Y36", "iPhone XR"];
const TOKENS = ["Wexora", "Bravon7", "Yultek", "Zorvinn"];
const HEADER = ["Hàng hóa", "Nhóm", "SKU", "Số lượng", "Giá gốc"];

describe("vòng 4: cáp ghép không ghi SL nhập đúng 1, phiếu đúng 1 dòng", () => {
  it(`ma trận ${COMPOUNDS.length} cụm cáp ghép × nhập không SL + phiếu = ${COMPOUNDS.length * 2} câu lệnh`, () => {
    let commands = 0;
    COMPOUNDS.forEach((compound, i) => {
      const model = MODELS[i % MODELS.length];
      const imp = parse([], `nhập kho ${compound} ${model} gốc 215000`);
      commands++;
      expect(imp.draft, `nhập ${compound} ${model} :: ${imp.answer}`).not.toBeNull();
      expect(imp.draft.kind).toBe("linh_kien");
      expect(imp.draft.qty, `SL ${compound}`).toBe(1);
      expect(imp.answer).toContain("nhập 1 ·");
      expect(imp.answer).toContain("tổng tiền nhập 215.000đ");
      expect(imp.answer).toContain("tồn sau nhập 1");
      const tkt = parse([], `tạo phiếu thay ${compound} ${model} cho anh Hùng gốc 215000 khách 450000`);
      commands++;
      const parts = tkt.draft?.ticket?.parts ?? [];
      expect(parts.length, `phiếu ${compound} :: ${tkt.answer}`).toBe(1);
      expect(parts[0].qty).toBe(1);
      expect(parts[0].where).toBe("ngoài kho");
      expect(tkt.draft.total).toBe(450000);
    });
    console.log(`MA TRAN VONG4 SL: ${COMPOUNDS.length} cum cap ghep x nhap+phieu = ${commands} cau lenh`);
    expect(commands).toBe(COMPOUNDS.length * 2);
  });

  it("SL rõ/cặp thật vẫn đúng, cáp sạc phụ kiện không bị cướp", () => {
    const cases: Array<[string, number]> = [
      ["nhập kho 3 cáp loa Samsung A34 gốc 215000", 3],
      ["nhập kho cáp loa Samsung A34 x3 gốc 215000", 3],
      ["nhập kho hai cáp loa Samsung A34 gốc 215000", 2],
      ["nhập kho một cáp loa Samsung A34 gốc 215000", 1],
      ["nhập kho một cáp đèn flash Samsung A34 gốc 215000", 1],
      ["nhap kho mot cap loa Samsung A34 goc 215000", 1],
      ["nhập kho một cặp cáp loa Samsung A34 gốc 215000", 2],
      ["nhập kho 2 cặp cáp loa Samsung A34 gốc 215000", 4],
      ["nhập kho một cặp loa Samsung A34 gốc 215000", 2],
      ["nhập kho cặp loa Samsung A34 gốc 215000", 2],
      ["nhập kho đôi loa Samsung A34 gốc 215000", 2],
      ["nhap kho cap loa Samsung A34 goc 215000", 1],
      ["nhap kho cap mic Samsung A34 goc 215000", 1],
      ["nhập kho cáp sạc Samsung A34 gốc 40000 bán 90000", 1],
    ];
    for (const [cmd, qty] of cases) {
      const r = parse([], cmd);
      expect(r.draft?.qty, `${cmd} :: ${r.answer}`).toBe(qty);
    }
    expect(parse([], "nhập kho cáp sạc iPhone gốc 50000").draft?.kind).toBe("phu_kien");
    const tkt = parse([], "tạo phiếu thay 2 cáp loa Samsung A34 cho anh Hùng gốc 215000 khách 450000");
    expect(tkt.draft.ticket.parts).toHaveLength(1);
    expect(tkt.draft.ticket.parts[0].qty).toBe(2);
    expect(tkt.draft.total).toBe(900000);
    // Cặp đèn pin phụ kiện là cặp thật, không bị cụm cáp ghép cướp
    // (audit vòng 19): kèm một cặp/cặp đèn pin nạp đúng 2.
    const phone = product({ id: "ph", sku: "M-PH", name: "Mirandel Sovani 128GB xám", kind: "may_android", model: "Mirandel Sovani", imei: "860000000009903", cost: 4300000, price: 5490000, qty: 1 });
    const den = product({ id: "den", sku: "PK-DEN", name: "Đèn pin Quistrel", kind: "phu_kien", model: "Quistrel", cost: 80000, price: 210000, qty: 9 });
    for (const cmd of ["bán Mirandel Sovani kèm một cặp đèn pin trả đủ",
      "bán Mirandel Sovani kèm cặp đèn pin trả đủ"]) {
      const r = parse([phone, den], cmd);
      expect(r.ok, `${cmd} :: ${r.warnings}`).toBe(true);
      expect(r.draft.items[0]).toMatchObject({ sku: "PK-DEN", qty: 2 });
    }
  });
});

describe("vòng 4: token lạ + ứng viên tên ngắn cáp trần hỏi mọi đường", () => {
  it(`ma trận ${COMPOUNDS.length} cụm × token lạ × ứng viên cáp trần × nhập+phiếu+Excel+form`, () => {
    let checks = 0;
    COMPOUNDS.forEach((compound, i) => {
      const model = MODELS[i % MODELS.length];
      const token = TOKENS[i % TOKENS.length];
      const sku = `CAP4-${i}`;
      const cand = product({ id: sku, sku, name: `cáp ${model}`, model });
      const imp = parse([cand], `nhập kho ${compound} ${token} ${model} gốc 215000`);
      checks++;
      expect(imp.draft, `nhập ${compound} ${token} ${model} :: ${imp.answer}`).toBeNull();
      expect(imp.answer).toContain(sku);
      const tkt = parse([cand], `tạo phiếu thay ${compound} ${token} ${model} cho anh Hùng gốc 215000 khách 450000`);
      checks++;
      const parts = tkt.draft?.ticket?.parts ?? [];
      expect(parts.length, `phiếu ${compound} :: ${tkt.answer}`).toBe(1);
      expect(parts[0].where).toBe("chờ khớp mã kho");
      expect(tkt.warnings.join(" ")).toContain(sku);
      expect(tkt.warnings.filter((w: string, j: number) => tkt.warnings.indexOf(w) !== j)).toEqual([]);
      const form: any = validateImportRow(
        { name: `${compound} ${token} ${model}`, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
        [cand]);
      checks++;
      expect(form.checkStatus, `form ${compound}`).toBe("red");
      expect(form.errors.join(" ")).toContain(sku);
      const xl: any = buildExcelPreview(
        [HEADER, [`${compound} ${token} ${model}`, "Linh kiện", "", 1, 215000]], [cand]);
      checks++;
      expect(xl.rows[0].checkStatus, `excel ${compound}`).toBe("red");
      expect(xl.rows[0].errors.join(" ")).toContain(sku);
    });
    console.log(`MA TRAN VONG4 UNG VIEN CAP TRAN: ${COMPOUNDS.length} cum x token la x nhap+phieu+Excel+form = ${checks} kiem`);
    expect(checks).toBe(COMPOUNDS.length * 4);
  });

  it("ứng viên tên ngắn X trần (loa/mic/chân sạc/camera/rung/vân tay/nút nguồn) hỏi nhập+phiếu+Excel+form+mẫu", () => {
    const SHORT: Array<[string, string]> = [
      ["cáp loa", "loa"], ["cáp mic", "mic"], ["cáp chân sạc", "chân sạc"],
      ["cáp chân sạc", "sạc"], ["cáp camera", "camera"], ["cáp rung", "rung"],
      ["cáp vân tay", "vân tay"], ["cáp nút nguồn", "nút nguồn"],
      ["cáp màn hình", "màn hình"], ["cáp kính lưng", "lưng"],
      ["cáp khay sim", "khay sim"], ["cáp wifi", "wifi"],
    ];
    let checks = 0;
    SHORT.forEach(([compound, short], i) => {
      const model = MODELS[i % MODELS.length];
      const token = TOKENS[i % TOKENS.length];
      const sku = `SHORT4-${i}`;
      const cand = product({ id: sku, sku, name: `${short} ${model}`, model });
      const imp = parse([cand], `nhập kho ${compound} ${token} ${model} gốc 215000`);
      checks++;
      expect(imp.draft, `nhập ${compound} kho ${short} :: ${imp.answer}`).toBeNull();
      expect(imp.answer).toContain(sku);
      const tkt = parse([cand], `tạo phiếu thay ${compound} ${token} ${model} cho anh Hùng gốc 215000 khách 450000`);
      checks++;
      expect(tkt.draft.ticket.parts).toHaveLength(1);
      expect(tkt.draft.ticket.parts[0].where).toBe("chờ khớp mã kho");
      expect(tkt.warnings.join(" ")).toContain(sku);
      const form: any = validateImportRow(
        { name: `${compound} ${token} ${model}`, kind: "linh_kien", sku: "", importQty: 1, cost: 215000, price: null, skuAutoGenerate: true } as any,
        [cand]);
      checks++;
      expect(form.checkStatus).toBe("red");
      expect(form.errors.join(" ")).toContain(sku);
      const xl: any = buildExcelPreview(
        [HEADER, [`${compound} ${token} ${model}`, "Linh kiện", "", 1, 215000]], [cand]);
      checks++;
      expect(xl.rows[0].checkStatus).toBe("red");
      expect(xl.rows[0].errors.join(" ")).toContain(sku);
      expect(resolveRobotTicketTemplatePart(ds([cand]) as any,
        { device: model, name: `${compound} ${token} ${model}` })).toBeNull();
      checks++;
      const tpl = ["THÔNG TIN PHIẾU", "Khách hàng: Anh Hùng", `Thiết bị: ${model}`, "",
        "Linh kiện 1", `Tên linh kiện: ${compound} ${token} ${model}`,
        `Yêu cầu thay: Thay ${compound}`, "Nguồn:", "Mã kho:",
        "Giá gốc: 215000", "Giá khách: 450000"].join("\n");
      const r = parse([cand], tpl);
      checks++;
      expect(r.draft?.ticket?.parts?.[0]?.where, `mẫu ${compound} :: ${r.answer}`).toBe("chờ khớp mã kho");
      expect(r.warnings.join(" ")).toContain(sku);
    });
    console.log(`MA TRAN VONG4 UNG VIEN X TRAN: ${SHORT.length} cap x nhap+phieu+Excel+form+mau = ${checks} kiem`);
    expect(checks).toBe(SHORT.length * 6);
  });

  it("đối chứng: ứng viên đầy đủ/đúng token khớp SKU, khác loại không hỏi, không token tên ngắn là món mới 1 dòng", () => {
    const full = product({ id: "CAPLOA-XR", sku: "CAPLOA-XR", name: "cáp loa iPhone XR", model: "iPhone XR" });
    const fullTok = product({ id: "CAPLOA-W", sku: "CAPLOA-W", name: "cáp loa Wexora iPhone XR", model: "iPhone XR", brand: "Wexora" });
    const capMic = product({ id: "CAPMIC-XR", sku: "CAPMIC-XR", name: "cáp mic iPhone XR", model: "iPhone XR" });
    const capShort = product({ id: "CAP-XR", sku: "CAP-XR", name: "cáp iPhone XR", model: "iPhone XR" });
    // Đầy đủ không token: nhập cộng tồn đúng SKU, phiếu trong kho, mẫu khớp.
    expect(parse([full], "nhập kho cáp loa iPhone XR gốc 215000").draft?.sku).toBe("CAPLOA-XR");
    const tktFull = parse([full], "tạo phiếu thay cáp loa iPhone XR cho anh Hùng gốc 215000 khách 450000");
    expect(tktFull.draft.ticket.parts).toHaveLength(1);
    expect(tktFull.draft.ticket.parts[0].where).toBe("trong kho");
    expect(resolveRobotTicketTemplatePart(ds([full]) as any,
      { device: "iPhone XR", name: "cáp loa iPhone XR" })?.product.sku).toBe("CAPLOA-XR");
    // Đúng token: khớp món mang token mọi đường câu lệnh.
    expect(parse([fullTok], "nhập kho cáp loa Wexora iPhone XR gốc 215000").draft?.sku).toBe("CAPLOA-W");
    const tktTok = parse([fullTok], "tạo phiếu thay cáp loa Wexora iPhone XR cho anh Hùng gốc 215000 khách 450000");
    expect(tktTok.draft.ticket.parts[0].where).toBe("trong kho");
    expect(tktTok.draft.ticket.parts[0].sku).toBe("CAPLOA-W");
    // Khác loại ghép (cáp mic) không phải ứng viên của cáp loa.
    const impOther = parse([capMic], "nhập kho cáp loa Wexora iPhone XR gốc 215000");
    expect(impOther.draft?.qty, impOther.answer).toBe(1);
    expect(impOther.answer).not.toContain("CAPMIC-XR");
    const tktOther = parse([capMic], "tạo phiếu thay cáp loa Wexora iPhone XR cho anh Hùng gốc 215000 khách 450000");
    expect(tktOther.draft.ticket.parts).toHaveLength(1);
    expect(tktOther.draft.ticket.parts[0].where).toBe("ngoài kho");
    // Không token + ứng viên tên ngắn: món ghép mới SL 1/phiếu Ngoài
    // kho 1 dòng, không cộng tồn/lấy SKU tên ngắn lặng.
    const impShort = parse([capShort], "nhập kho cáp loa iPhone XR gốc 215000");
    expect(impShort.draft?.qty).toBe(1);
    expect(impShort.draft?.sku).toBe("");
    const tktShort = parse([capShort], "tạo phiếu thay cáp loa iPhone XR cho anh Hùng gốc 215000 khách 450000");
    expect(tktShort.draft.ticket.parts).toHaveLength(1);
    expect(tktShort.draft.ticket.parts[0].where).toBe("ngoài kho");
    // Gõ "món mới" xác nhận rõ: không hỏi lại ứng viên tên ngắn.
    const impNew = parse([capShort], "nhập kho cáp loa Wexora iPhone XR món mới gốc 215000");
    expect(impNew.draft?.qty, impNew.answer).toBe(1);
    // SALES phiếu token lạ ứng viên tên ngắn: không lộ giá gốc.
    const sales = parse([product({ ...capShort, cost: 123456 })],
      "tạo phiếu thay cáp loa Wexora iPhone XR cho anh Hùng gốc 215000 khách 450000", false);
    expect(sales.answer).not.toContain("123.456");
    expect(sales.draft.ticket.parts[0].cost).toBeNull();
  });
});

describe("vòng 4: SL mặc định mọi alias + ghép dây/cụm/bẹ không nhân đôi lặng", () => {
  it("mọi alias loại linh kiện nhập không ghi SL đều nhập đúng 1", () => {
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
    let commands = 0;
    ALIASES.forEach((alias, i) => {
      const model = MODELS[i % MODELS.length];
      const imp = parse([], `nhập kho ${alias} ${model} gốc 215000`);
      commands++;
      expect(imp.draft?.qty, `nhập ${alias} ${model} :: ${imp.answer}`).toBe(1);
    });
    console.log(`MA TRAN VONG4 SL MAC DINH: ${ALIASES.length} alias nhap khong SL = ${commands} cau lenh`);
    expect(commands).toBe(ALIASES.length);
  });

  it("ghép dây/cụm/bẹ: một dòng SL 1 (vòng 6: cụm là đầu ghép như cáp/dây, không ứng viên thì món mới một dòng)", () => {
    for (const compound of ["dây loa", "dây mic", "dây camera", "dây rung", "bẹ sạc", "cụm loa", "cụm mic", "cụm rung", "cụm chân sạc"]) {
      const imp = parse([], `nhập kho ${compound} Samsung A34 gốc 215000`);
      expect(imp.draft?.qty, `${compound} :: ${imp.answer}`).toBe(1);
      const tkt = parse([], `tạo phiếu thay ${compound} Samsung A34 cho anh Hùng gốc 215000 khách 450000`);
      expect(tkt.draft?.ticket?.parts?.length, `phiếu ${compound} :: ${tkt.answer}`).toBe(1);
      expect(tkt.draft?.ticket?.parts?.[0]?.qty, `phiếu ${compound} :: ${tkt.answer}`).toBe(1);
    }
  });
});
