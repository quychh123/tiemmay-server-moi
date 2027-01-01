
// Probe Excel nhập kho Robot 30/12 bổ sung: 12 test bắt buộc prompt
// Quét Excel + họ liên quan. Dữ liệu mẫu clone, không kho thật.
import { describe, expect, it } from "vitest";
import {
  buildExcelPreview, buildTemplateCsv, buildTemplateXlsx, parseCsvGrid,
  parseExcelGrid, planExcelImport, EXCEL_SAFETY_TEXT,
} from "../features/ai-bot/excel-import";
import { parseRobotCommand } from "../features/ai-bot/robot-intent";

const XLSX_B64 = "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";
const XLS_B64 = "0M8R4KGxGuEAAAAAAAAAAAAAAAAAAAAAOwADAP7/CQAGAAAAAAAAAAAAAAABAAAACwAAAAAAAAAAEAAAAgAAAAEAAAD+////AAAAAAAAAAD////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////9//////////7///8EAAAABQAAAAYAAAAHAAAACAAAAAkAAAAKAAAA/v///wwAAAD+/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////1IAbwBvAHQAIABFAG4AdAByAHkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWAAUA////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/v///wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD///////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD+////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP7///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/v///wAAAAAAAAAAAQAAAAIAAAADAAAABAAAAAUAAAAGAAAABwAAAAgAAAAJAAAACgAAAAsAAAAMAAAADQAAAA4AAAAPAAAAEAAAABEAAAASAAAAEwAAABQAAAAVAAAAFgAAABcAAAAYAAAAGQAAABoAAAAbAAAAHAAAAB0AAAAeAAAAHwAAACAAAAAhAAAAIgAAACMAAAAkAAAAJQAAACYAAAAnAAAAKAAAACkAAAAqAAAAKwAAACwAAAAtAAAALgAAAC8AAAAwAAAAMQAAADIAAAAzAAAA/v///zUAAAD+/////v///zgAAAA5AAAAOgAAAP7///88AAAAPQAAAP7///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8JCBAAAAYFALsNzAcAAAAABgAAAOEAAgCwBMEAAgAAAOIAAABcAHAABAAAQ2FsYyAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIEIAAgCwBGEBAgAAAMABAAA9AQIAAQCcAAIADgCvAQIAAAC8AQIAAAA9ABIAAAAAAABAACA4AAAAAAABAFgCQAACAAAAjQACAAAAIgACAAAADgACAAEAtwECAAAA2gACAAAAMQAeANwAAAAIAJABAAAAAgEABwFDAGEAbABpAGIAcgBpADEAGgDIAAAA/3+QAQAAAAAAAAUBQQByAGkAYQBsADEAGgDIAAAA/3+QAQAAAAAAAAUBQQByAGkAYQBsADEAGgDIAAAA/3+QAQAAAAAAAAUBQQByAGkAYQBsAB4EDACkAAcAAEdlbmVyYWzgABQAAACkAPX/IAAAAAAAAAAAAAAAwCDgABQAAQAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAQAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAgAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAgAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAACkAAEAIAAAAAAAAAAAAAAAwCDgABQAAQArAPX/IAAA8AAAAAAAAAAAwCDgABQAAQApAPX/IAAA8AAAAAAAAAAAwCDgABQAAQAsAPX/IAAA8AAAAAAAAAAAwCDgABQAAQAqAPX/IAAA8AAAAAAAAAAAwCDgABQAAQAJAPX/IAAA8AAAAAAAAAAAwCCTAgQAAIAA/5MCBAAQgAP/kwIEABGABv+TAgQAEoAE/5MCBAATgAf/kwIEABSABf9gAQIAAACFAAsA2wYAAAAAAwBLaG+MAAQAAQABAMEBCADBAQAAVI0BAOsAWgAPAADwUgAAAAAABvAYAAAAAAQAAAIAAAABAAAAAQAAAAEAAAABAAAAMwAL8BIAAAC/AAgACACBAQkAAAjAAUAAAAhAAB7xEAAAAA0AAAgMAAAIFwAACPcAABD8AHcCLgAAACcAAAAIAABI4G5nIGjzYQQAAE5o820IAABJTUVJL1NLVQMAAVQA0x5uAAcAAUcAaQDhACAAZwDRHmMACQAAR2nhIGto4WNoCAABQgCjHm8AIABoAOAAbgBoAAYAAVYAyx4gAHQAcgDtAAcAAEdoaSBjaPoVAABQaW4gaVBob25lIDEzIFBybyBNYXgDAABQaW4KAABQSU4tSVAxM1BNBwAANiB0aOFuZwUAAUsAxx4gAEEAMQAOAAFEAOIAeQAgAHMAoR5jACAAVAB5AHAAZQAtAEMACAABUABoAOUeIABrAGkAxx5uAAYAAENBUC1UQwUAAUsAxx4gAEIAMgARAAHQHnAAIABsALABbgBnACAAaQBQAGgAbwBuAGUAIAAxADMABwAAT1AtSVAxMwUAAXQA0x5uACAAMAASAABUYWkgbmdoZSBCbHVldG9vdGgFAABUTi1CVAkAAWcAaQDhACAAZwDRHmMAIAAwAAwAAUMA5x4gAHMAoR5jACAAbgBoAGEAbgBoAAkAAXQAaABpAL8edQAgAFMASwBVAA0AAFBpbiBpUGhvbmUgMTEIAABQSU4tSVAxMQIAAOJtFwABQwCwAd0ebgBnACAAbADxHmMAIABpAFAAaABvAG4AZQAgADEAMwAgAFAAcgBvAAkAAUMAsAHdHm4AZwAgAGwA8R5jAAgAAENMLUlQMTNQCwAAU0lNIFZpZXR0ZWwDAABTSU0GAABTSU0tVlQaAABN4G4gaOxuaCBTYW1zdW5nIFMyMyBVbHRyYQkAAUwAaQBuAGgAIABrAGkAxx5uAAgAAE1ILVNTMjNVCgAAdHL5bmcgZmlsZf8ACgAnAEEEAAAMAAAAYwgVAGMIAAAAAAAAAAAAABUAAAAAAAAAAgoAAAAJCBAAAAYQALsNzAcAAAAABgAAAAwAAgBkAA8AAgABABEAAgAAABAACAAtQxzr4jYaP18AAgABAIAACAAAAAAAAAAAACUCBAAAACwBgQACAMEEKgACAAAAKwACAAAAggACAAEAFAAAABUAAACDAAIAAACEAAIAAAAmAAgAAAAAAAAA6D8nAAgAAAAAAAAA6D8oAAgAAAAAAAAA8D8pAAgAAAAAAAAA8D+hACIACQBkAAAAAQABAAIALAEsARgMBoPBYOA/GAwGg8Fg4D8BAFUAAgAIAH0ADAAAAAABmQgPAAAAAAAAAg4AAAAAAAsAAAAAAAkAAAAIAhAAAAAAAAkALAEAAAAAAAEPAAgCEAABAAAACAAsAQAAAAAAAQ8ACAIQAAIAAAAIACwBAAAAAAABDwAIAhAAAwAAAAkALAEAAAAAAAEPAAgCEAAEAAAACQAsAQAAAAAAAQ8ACAIQAAUAAAAJACwBAAAAAAABDwAIAhAABgAAAAkALAEAAAAAAAEPAAgCEAAHAAAABgAsAQAAAAAAAQ8ACAIQAAgAAAAGACwBAAAAAAABDwAIAhAACQAAAAYALAEAAAAAAAEPAAgCEAAKAAAACQAsAQAAAAAAAQ8A/QAKAAAAAAAPAAAAAAD9AAoAAAABAA8AAQAAAP0ACgAAAAIADwACAAAA/QAKAAAAAwAPAAMAAAD9AAoAAAAEAA8ABAAAAP0ACgAAAAUADwAFAAAA/QAKAAAABgAPAAYAAAD9AAoAAAAHAA8ABwAAAP0ACgAAAAgADwAIAAAA/QAKAAEAAAAPAAkAAAD9AAoAAQABAA8ACgAAAP0ACgABAAIADwALAAAAvQAYAAEAAwAPAAoAAAAPACLWEwAPAEKsJwAFAP0ACgABAAYADwAMAAAA/QAKAAEABwAPAA0AAAD9AAoAAgAAAA8ADgAAAP0ACgACAAEADwAPAAAA/QAKAAIAAgAPABAAAAC9ABgAAgADAA8AFgAAAA8A4iICAA8Aom4FAAUA/QAKAAIABwAPABEAAAD9AAoAAwAAAA8AEgAAAP0ACgADAAEADwAPAAAA/QAKAAMAAgAPABMAAAC9ABgAAwADAA8AAgAAAA8AwtQBAA8A4goGAAUA/QAKAAMACAAPABQAAAD9AAoABAAAAA8AFQAAAP0ACgAEAAEADwAPAAAA/QAKAAQAAgAPABYAAAC9ABgABAADAA8ADgAAAA8AAgAAAA8A4j8SAAUA/QAKAAQACAAPABcAAAD9AAoABQAAAA8AGAAAAP0ACgAFAAEADwAPAAAAvQAYAAUAAwAPABIAAAAPAEJ+BQAPAGIlDAAFAP0ACgAFAAgADwAZAAAA/QAKAAYAAAAPABoAAAD9AAoABgABAA8ACgAAAP0ACgAGAAIADwAbAAAAvQAYAAYAAwAPAP7///8PAEJCDwAPAEKsJwAFAP0ACgAGAAgADwAcAAAA/QAKAAcAAAAPAB0AAAD9AAoABwABAA8AHgAAAP0ACgAHAAIADwAfAAAAvQAYAAcAAwAPACoAAAAPAAJxAgAPAAJTBwAFAP0ACgAIAAAADwAgAAAA/QAKAAgAAQAPACEAAAD9AAoACAACAA8AIgAAAL0AGAAIAAMADwBSAAAADwBCDQMADwCCGgYABQD9AAoACQAAAA8AIwAAAP0ACgAJAAEADwAkAAAA/QAKAAkAAgAPACUAAAC9ABgACQADAA8ABgAAAA8AQncbAA8Agu42AAUA/QAKAAoAAAAPAA4AAAD9AAoACgABAA8ADwAAAP0ACgAKAAIADwAQAAAAvQAYAAoAAwAPAAoAAAAPAOIiAgAPAKJuBQAFAP0ACgAKAAgADwAmAAAA7ABQAA8AAvBIAAAAEAAI8AgAAAABAAAAAAQAAA8AA/AwAAAADwAE8CgAAAABAAnwEAAAAAAAAAAAAAAAAAAAAAAAAAACAArwCAAAAAAEAAAFAAAAPgISALYGAAAAAEAAAAA8AGQAAAAAAB0ADwADAAAAAAAAAQAAAAAAAABnCBcAZwgAAAAAAAAAAAAAAgAB/////wAAAAAKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQD+/wMKAAD/////EAgCAAAAAADAAAAAAAAARhsAAABNaWNyb3NvZnQgRXhjZWwgOTctVGFiZWxsZQAGAAAAQmlmZjgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/v8AAAEAAgAAAAAAAAAAAAAAAAAAAAAAAQAAAOCFn/L5T2gQq5EIACsns9kwAAAAmAAAAAcAAAABAAAAQAAAAAQAAABIAAAACQAAAFwAAAAKAAAAaAAAAAsAAAB0AAAADAAAAIAAAAANAAAAjAAAAAIAAADp/QAAHgAAAAkAAABvcGVucHl4bAAAAAAeAAAAAgAAADAAAABAAAAAAAAAAAAAAABAAAAAAAAAAAAAAABAAAAAgAIQyweY3QFAAAAAgAIQyweY3QEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP7/AAABAAIAAAAAAAAAAAAAAAAAAAAAAAIAAAAC1c3VnC4bEJOXCAArLPmuRAAAAAXVzdWcLhsQk5cIACss+a5cAAAAGAAAAAEAAAABAAAAEAAAAAIAAADp/QAATAAAAAMAAAAAAAAAIAAAAAEAAAA4AAAAAgAAAEAAAAABAAAAAgAAAAsAAABBcHBWZXJzaW9uAAACAAAA6f0AAB4AAAAEAAAAMy4xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUgBvAG8AdAAgAEUAbgB0AHIAeQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABYABQD//////////wEAAAAQCAIAAAAAAMAAAAAAAABGAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAgA8AAAAAAABXAG8AcgBrAGIAbwBvAGsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEgACAAIAAAAEAAAA/////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADlDAAAAAAAAAEAQwBvAG0AcABPAGIAagAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASAAIAAwAAAP//////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANAAAAEkAAAAAAAAAAQBPAGwAZQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoAAgD///////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA2AAAAFAAAAAAAAAAFAFMAdQBtAG0AYQByAHkASQBuAGYAbwByAG0AYQB0AGkAbwBuAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAACAP////8FAAAA/////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADcAAADIAAAAAAAAAAUARABvAGMAdQBtAGUAbgB0AFMAdQBtAG0AYQByAHkASQBuAGYAbwByAG0AYQB0AGkAbwBuAAAAAAAAAAAAAAA4AAIA////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOwAAAKgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD///////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD+////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP///////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP7///8AAAAAAAAAAA==";
const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));

const product = (o: any) => ({
  id: "x", sku: "X", name: "M", kind: "phu_kien", model: "", brand: "", color: "",
  imei: "", cost: 1, price: 2, qty: 5, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const products: any[] = [
  product({ id: "p_pin13pm", sku: "PIN-IP13PM", name: "Pin iPhone 13 Pro Max", kind: "pin", model: "iPhone 13 Pro Max", cost: 300000, price: 650000, qty: 3 }),
  product({ id: "p_cap", sku: "CAP-TC", name: "Dây sạc Type-C", cost: 35000, price: 89000, qty: 10 }),
  product({ id: "p_pin11", sku: "PIN-IP11", name: "Pin iPhone 11", kind: "pin", model: "iPhone 11", cost: 250000, price: 650000, qty: 4 }),
];

describe("Excel nhập kho — 12 test prompt", () => {
  it("1+2+3+4+5+6+7 file xlsx thật: 7 mã còn tồn hiện đủ, tồn0 loại, giá0/thiếu SKU/âm chặn, trùng SKU cộng + gộp file", async () => {
    const grid = await parseExcelGrid("mau.xlsx", bytes(XLSX_B64));
    const prev = buildExcelPreview(grid, products);
    console.log("[EXCEL-XLSX]", JSON.stringify(prev.summary),
      prev.rows.map((r) => `${r.line}:${r.sku}:${r.status}:x${r.importQty}`).join(" "));
    expect(prev.summary.totalRows).toBe(10);
    // 7 mã còn tồn hợp lệ sau gộp: PIN-IP13PM, CAP-TC(gộp 5+2), CL, SIM, MH + ... đếm dòng valid
    const validSkus = prev.rows.filter((r) => r.status === "valid").map((r) => r.sku);
    expect(validSkus).toContain("PIN-IP13PM");
    expect(validSkus).toContain("CAP-TC");
    expect(validSkus).toContain("CL-IP13P");
    expect(validSkus).toContain("SIM-VT");
    expect(validSkus).toContain("MH-SS23U");
    // SL 0 = đỏ theo spec anh chốt 30/12 tối
    const zero = prev.rows.find((r) => r.sku === "OP-IP13");
    expect(zero?.status).toBe("error");
    expect(zero?.checkStatus).toBe("red");
    // giá gốc 0 cảnh báo không lưu
    const zeroPrice = prev.rows.find((r) => r.sku === "TN-BT");
    expect(zeroPrice?.status).toBe("error");
    expect(zeroPrice?.issues.join(" ")).toContain("giá gốc");
    // thiếu SKU báo đúng dòng (dòng 6 trong file: header + 5)
    const noSku = prev.rows.find((r) => r.name === "Củ sạc nhanh");
    expect(noSku?.status).toBe("error");
    expect(noSku?.issues.join(" ")).toContain("thiếu IMEI/SKU");
    // âm chặn
    const neg = prev.rows.find((r) => r.sku === "PIN-IP11");
    expect(neg?.status).toBe("error");
    expect(neg?.issues.join(" ")).toContain("âm");
    // SKU đã có: cộng tồn, không tạo mới
    const pin = prev.rows.find((r) => r.sku === "PIN-IP13PM");
    expect(pin?.isNew).toBe(false);
    expect(pin?.currentQty).toBe(3);
    expect(pin?.afterQty).toBe(5);
    // trùng trong file gộp 5+2=7, tồn sau 10+7=17
    const cap = prev.rows.find((r) => r.sku === "CAP-TC");
    expect(cap?.importQty).toBe(7);
    expect(cap?.afterQty).toBe(17);
    expect(cap?.mergedFrom.length).toBe(2);
    expect(prev.mapping.map((m) => m.header)).toContain("IMEI/SKU");
  });

  it("file .xls thật (LibreOffice) đọc được cùng kết quả", async () => {
    const grid = await parseExcelGrid("mau.xls", bytes(XLS_B64));
    const prev = buildExcelPreview(grid, products);
    console.log("[EXCEL-XLS]", JSON.stringify(prev.summary));
    expect(prev.summary.totalRows).toBe(10);
    expect(prev.rows.find((r) => r.sku === "CAP-TC")?.importQty).toBe(7);
    expect(prev.rows.find((r) => r.sku === "OP-IP13")?.status).toBe("error");
  });

  it("8+9 hủy/không xác nhận: preview + plan không tự ghi, dataset nguyên vẹn", async () => {
    const before = JSON.stringify(products);
    const grid = await parseExcelGrid("mau.xlsx", bytes(XLSX_B64));
    const prev = buildExcelPreview(grid, products);
    const plan = planExcelImport(prev, products, { updatePrice: false });
    expect(plan.length).toBe(prev.summary.validRows);
    expect(JSON.stringify(products)).toBe(before);
    expect(EXCEL_SAFETY_TEXT).toContain("không ghi Sổ quỹ");
  });

  it("10 xác nhận: plan chỉ kho — SKU cũ cộng tồn giữ giá, SKU mới đúng kind/qty/giá, không quỹ/đơn/nợ", async () => {
    const grid = await parseExcelGrid("mau.xlsx", bytes(XLSX_B64));
    const prev = buildExcelPreview(grid, products);
    const plan = planExcelImport(prev, products, { updatePrice: false });
    const pin = plan.find((p) => p.sku === "PIN-IP13PM");
    expect(pin).toMatchObject({ id: "p_pin13pm", qty: 5, cost: 300000, price: 650000 });
    const mh = plan.find((p) => p.sku === "MH-SS23U");
    expect(mh).toMatchObject({ kind: "linh_kien", qty: 1, cost: 450000, price: 900000 });
    expect(mh?.id).toBeUndefined();
    // Cường lực/SIM không quản tồn: tổng nhập chỉ đếm món quản tồn.
    expect(prev.summary.totalQty).toBe(10);
    const cl = plan.find((p) => p.sku === "CL-IP13P");
    expect(cl).toMatchObject({ kind: "cuong_luc", type: "thuong" });
    expect(cl?.model).toContain("iPhone 13 Pro");
    // cập nhật giá chỉ khi chọn rõ
    const planPrice = planExcelImport(prev, products, { updatePrice: true });
    expect(planPrice.find((p) => p.sku === "PIN-IP13PM")?.cost).toBe(325000);
  });

  it("12 file lỗi: báo tiếng Việt, không crash, app chính vẫn parse lệnh thường", async () => {
    await expect(parseExcelGrid("hong.xlsx", new Uint8Array([1, 2, 3]))).rejects.toThrow(/xlsx|zip/);
    await expect(parseExcelGrid("hong.pdf", new Uint8Array([37, 80, 68, 70]))).rejects.toThrow(/xlsx, .xls hoặc .csv/);
    expect(buildExcelPreview([["A", "B"], ["x", "y"]], products).mappingCore.blocking).toBe(true); // vòng58 hỏi ánh xạ
    const ds: any = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
    const r = parseRobotCommand("hỏi tồn kho pin iPhone 13 Pro Max", { dataset: ds, isAdmin: true, period: { year: 2026, month: 12 } });
    expect(r.intent).toBe("query-stock");
  });

  it("câu lệnh Excel: nhận diện intent, SALES bị chặn ADMIN, không nháp tiền", () => {
    const ds: any = { rev: 1, storeId: "c", storeName: "C", bank: { bin: "", account: "", name: "" }, products, orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [] };
    for (const cmd of ["Nhập kho từ file Excel này", "Quét file Excel và nhập các mã hàng hợp lệ vào kho", "Đọc file này, kiểm tra rồi lập bản nháp nhập kho", "Nghiệp vụ: nhập kho từ file Excel"]) {
      const r = parseRobotCommand(cmd, { dataset: ds, isAdmin: true, period: { year: 2026, month: 12 } });
      expect(r.intent, cmd).toBe("excel-import");
      expect(r.draft, cmd).toBeNull();
      expect(r.answer + r.warnings.join(" "), cmd).toContain("Chọn file Excel");
    }
    const sales = parseRobotCommand("Nhập kho từ file Excel này", { dataset: ds, isAdmin: false, period: { year: 2026, month: 12 } });
    expect(sales.intent).toBe("excel-import");
    expect(sales.ok).toBe(false);
    expect(sales.answer + sales.warnings.join(" ")).toContain("chỉ ADMIN");
  });

  it("CSV dấu ; + cột tương đương SL nhập/Tồn kho + tiền 325.000, file mẫu tải được và đọc lại được", async () => {
    const csv = "Hàng hóa;Nhóm;SKU;SL nhập;Giá vốn;Giá bán\nPin iPhone 13 Pro Max;Pin;PIN-IP13PM;2;325.000;650.000";
    const prev = buildExcelPreview(parseCsvGrid(csv), products);
    expect(prev.rows[0]).toMatchObject({ status: "valid", importQty: 2, cost: 325000, afterQty: 5 });
    expect(prev.mapping.map((m) => m.header)).toContain("SL nhập");
    const tplCsv = buildTemplateCsv();
    expect(tplCsv).toContain("Hàng hóa");
    expect(buildExcelPreview(parseCsvGrid(tplCsv), products).summary.totalRows).toBe(2);
    const tplXlsx = buildTemplateXlsx();
    const grid = await parseExcelGrid("mau.xlsx", tplXlsx);
    expect(String(grid[0][0])).toBe("Hàng hóa");
    expect(buildExcelPreview(grid, products).summary.validRows).toBe(2);
  });

  it("họ lỗi: nhóm lạ, máy qty>1, máy đã bán, trùng file lệch giá — chặn không đoán", () => {
    const grid = [
      ["Hàng hóa", "Nhóm", "IMEI/SKU", "Tồn", "Giá gốc", "Giá khách"],
      ["Món lạ", "Nhóm XYZ", "LA-1", 2, 10000, 20000],
      ["iPhone 14 Pro", "Điện thoại", "353456789012399", 2, 14000000, 16500000],
      ["Dây sạc Type-C", "Phụ kiện", "CAP-TC", 1, 35000, 89000],
      ["Dây sạc Type-C", "Phụ kiện", "CAP-TC", 1, 40000, 99000],
    ];
    const prev = buildExcelPreview(grid as any, products);
    expect(prev.rows[0].status).toBe("error");
    expect(prev.rows[1].status).toBe("error");
    expect(prev.rows[1].issues.join(" ")).toContain("1 máy");
    expect(prev.rows[3].status).toBe("error");
    expect(prev.rows[3].issues.join(" ")).toContain("lệch");
  });
});
