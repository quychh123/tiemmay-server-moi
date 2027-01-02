// Chọn file Excel Android (SAF) + dòng tiêu đề trên header thật
// (01/01/2027): cây cũ native chỉ setError không mở bộ chọn; file
// "Danh-muc-pin-iPhone-da-sap-xep-v2.xlsx" có dòng tiêu đề
// "DANH MUC PIN IPHONE (ĐÃ SẮP XẾP THEO ĐỜI MÁY)" trên header thật
// bị lấy làm header → cột tiêu đề unknown chặn, 0/13 hợp lệ.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildExcelPreview, crc32, editExcelGridCell, parseCsvGrid, parseExcelGrid,
  planExcelImport, type ExcelGrid,
} from "../features/ai-bot/excel-import";
import {
  base64ByteLength, base64ToBytes, fileNameFromSafUri, filterPickEntries,
  listSafFiles, readSafFileBytes, readSafFileText, type SafModule,
} from "../lib/pick-file";

const product = (o: any) => ({
  id: "x", sku: "X", name: "M", kind: "pin", model: "", brand: "", color: "",
  imei: "", cost: 300000, price: 650000, qty: 3, status: "trong_kho", rev: 1, createdAt: 1, ...o,
});
const pins = Array.from({ length: 13 }, (_, i) => product({
  id: `pin${i}`, sku: `PIN-IP${7 + i}`, name: `Pin iPhone ${7 + i}`,
  model: `iPhone ${7 + i}`, cost: 150000 + i * 10000, price: 400000 + i * 20000, qty: 2,
}));
const HEADER = ["Hàng hóa", "Nhóm", "IMEI/SKU", "SL nhập", "Giá gốc"];
const DATA: ExcelGrid = pins.map((p) => [p.name, "Pin", p.sku, 2, p.cost]);
const TITLE = "DANH MUC PIN IPHONE (ĐÃ SẮP XẾP THEO ĐỜI MÁY)";

describe("Excel dòng tiêu đề phía trên header thật", () => {
  it("1 dòng tiêu đề + header + 13 pin thiếu Giá khách: 13 hợp lệ, không hỏi ánh xạ cột tiêu đề", () => {
    const prev = buildExcelPreview([[TITLE], HEADER, ...DATA], pins);
    expect(prev.summary).toMatchObject({ totalRows: 13, validRows: 13, errorRows: 0 });
    expect(prev.mappingCore.questions).toEqual([]);
    expect(prev.mappingCore.blocking).toBe(false);
    expect(prev.mapping.map((m) => m.header)).not.toContain(TITLE);
    expect(prev.headerLine).toBe(2);
    expect(prev.skippedTitleLines).toEqual([TITLE]);
    expect(prev.rows[0].line).toBe(3);
    expect(planExcelImport(prev, pins, { updatePrice: false })).toHaveLength(13);
  });

  it("3 dòng tiêu đề/phụ đề/trống + header: vẫn 13 hợp lệ", () => {
    const grid: ExcelGrid = [[TITLE], ["Cập nhật 01/01/2027 — giá chưa gồm công thay"], [""], HEADER, ...DATA];
    const prev = buildExcelPreview(grid, pins);
    expect(prev.summary).toMatchObject({ totalRows: 13, validRows: 13, errorRows: 0 });
    expect(prev.mappingCore.questions).toEqual([]);
    expect(prev.skippedTitleLines).toHaveLength(2);
  });

  it("tiêu đề gộp ô lặp lại mọi cột + header: bỏ qua dòng tiêu đề", () => {
    const prev = buildExcelPreview([[TITLE, TITLE, TITLE, TITLE, TITLE], HEADER, ...DATA], pins);
    expect(prev.summary.validRows).toBe(13);
    expect(prev.mappingCore.questions).toEqual([]);
  });

  it("header ngay dòng 1: giữ nguyên, không bỏ dòng nào", () => {
    const prev = buildExcelPreview([HEADER, ...DATA], pins);
    expect(prev.summary).toMatchObject({ totalRows: 13, validRows: 13 });
    expect(prev.headerLine).toBe(1);
    expect(prev.skippedTitleLines).toEqual([]);
    expect(prev.rows[0].line).toBe(2);
  });

  it("tiêu đề + header, không dữ liệu: 0 dòng, không hỏi ánh xạ cột tiêu đề", () => {
    const prev = buildExcelPreview([[TITLE], HEADER], pins);
    expect(prev.summary).toMatchObject({ totalRows: 0, validRows: 0, errorRows: 0 });
    expect(prev.mappingCore.questions).toEqual([]);
  });

  it("toàn tiêu đề, không header thật: lỗi tiếng Việt rõ, chưa nhập gì", () => {
    expect(() => buildExcelPreview([[TITLE], ["Danh mục nội bộ — không bán"]], pins))
      .toThrow(/Không tìm thấy dòng tiêu đề cột/);
  });

  it("cột lạ THẬT trong header vẫn unknown hỏi ánh xạ (luật 6), tiêu đề không bị hỏi", () => {
    const prev = buildExcelPreview(
      [[TITLE], [...HEADER, "Cột lạ XYZ"], ...DATA.map((r) => [...r, "x"])], pins);
    expect(prev.mappingCore.blocking).toBe(true);
    expect(prev.mappingCore.questions.map((q) => q.header)).toEqual(["Cột lạ XYZ"]);
    expect(planExcelImport(prev, pins, { updatePrice: false })).toEqual([]);
  });

  it("header dòng 1 có cột lạ: không nhảy xuống dòng dữ liệu, cột lạ vẫn hỏi", () => {
    const prev = buildExcelPreview(
      [[...HEADER, "Giá bãi điều vận"], ...DATA.map((r) => [...r, 1000])], pins);
    expect(prev.headerLine).toBe(1);
    expect(prev.mappingCore.questions.map((q) => q.header)).toContain("Giá bãi điều vận");
  });

  it("mã mới thiếu Giá khách sau dòng tiêu đề: vàng vẫn nhập được", () => {
    const prev = buildExcelPreview(
      [[TITLE], HEADER, ["Pin iPhone 17 Pro Max", "Pin", "PIN-IP17PM-MOI", 3, 420000]], pins);
    expect(prev.summary).toMatchObject({ totalRows: 1, validRows: 1, errorRows: 0 });
    expect(prev.rows[0].checkStatus).toBe("yellow");
    expect(prev.rows[0].warnings.join(" ")).toMatch(/Thiếu giá khách/);
    expect(planExcelImport(prev, pins, { updatePrice: false })).toHaveLength(1);
  });

  it("CSV dán/chọn: tiêu đề + header + dữ liệu, cả dấu phẩy lẫn chấm phẩy", () => {
    const csv = [TITLE, HEADER.join(","), ...DATA.map((r) => r.join(","))].join("\n");
    const prev = buildExcelPreview(parseCsvGrid(csv), pins);
    expect(prev.summary).toMatchObject({ totalRows: 13, validRows: 13 });
    const csvSemi = [TITLE, HEADER.join(";"), ...DATA.map((r) => r.join(";"))].join("\n");
    const prevSemi = buildExcelPreview(parseCsvGrid(csvSemi), pins);
    expect(prevSemi.summary).toMatchObject({ totalRows: 13, validRows: 13 });
  });

  it("xlsx thật (bytes): tiêu đề + header + 13 pin qua parseExcelGrid", async () => {
    const bytes = buildXlsx([[TITLE], HEADER, ...DATA]);
    const grid = await parseExcelGrid("Danh-muc-pin-iPhone-da-sap-xep-v2.xlsx", bytes);
    const prev = buildExcelPreview(grid, pins);
    expect(prev.summary).toMatchObject({ totalRows: 13, validRows: 13, errorRows: 0 });
    expect(prev.mappingCore.questions).toEqual([]);
  });

  it("sửa Giá khách trong preview file có tiêu đề: cột mới ghi vào dòng header, không ghi vào dòng tiêu đề", () => {
    const grid: ExcelGrid = [[TITLE], HEADER, ["Pin iPhone 17 Pro Max", "Pin", "PIN-IP17PM-MOI", 3, 420000]];
    const prev = buildExcelPreview(grid, pins);
    const next = editExcelGridCell(grid, prev, prev.rows[0].line, "price", "850000");
    expect(next[0]).toEqual([TITLE]);
    expect(next[1]).toContain("Giá khách");
    const prev2 = buildExcelPreview(next, pins);
    expect(prev2.rows[0].price).toBe(850000);
    expect(prev2.summary.validRows).toBe(1);
  });
});

// Zip stored tối thiểu để dựng .xlsx thật trong test (cùng định dạng
// buildTemplateXlsx của app).
function buildXlsx(rows: ExcelGrid): Uint8Array {
  const enc = new TextEncoder();
  const colName = (i: number) => String.fromCharCode(65 + i);
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sheetRows = rows.map((row, r) =>
    `<row r="${r + 1}">${row.map((c, i) => typeof c === "number"
      ? `<c r="${colName(i)}${r + 1}"><v>${c}</v></c>`
      : `<c r="${colName(i)}${r + 1}" t="inlineStr"><is><t>${esc(String(c))}</t></is></c>`).join("")}</row>`).join("");
  const entries = [
    { name: "[Content_Types].xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`) },
    { name: "_rels/.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: "xl/workbook.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Pin" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`) },
    { name: "xl/worksheets/sheet1.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`) },
  ];
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, e.data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, e.data.length, true);
    cen.setUint32(24, e.data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + e.data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(eocd.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let pos = 0;
  for (const c of all) { out.set(c, pos); pos += c.length; }
  return out;
}

describe("helper chọn file SAF dùng chung", () => {
  it("decode tên file từ content:// uri (kể cả dấu tiếng Việt + khoảng trắng)", () => {
    expect(fileNameFromSafUri(
      "content://com.android.externalstorage.documents/tree/primary%3ADownload/document/primary%3ADownload%2FDanh-muc-pin-v2.xlsx",
    )).toBe("Danh-muc-pin-v2.xlsx");
    expect(fileNameFromSafUri(
      "content://com.android.externalstorage.documents/tree/primary%3ADownload/document/primary%3ADownload%2FB%E1%BA%A3ng%20gi%C3%A1%20pin.csv",
    )).toBe("Bảng giá pin.csv");
    expect(fileNameFromSafUri("content://x/document/primary%3Asao-luu.hqbak")).toBe("sao-luu.hqbak");
  });

  it("lọc đuôi: bỏ thư mục con/.bak/không đuôi, khử trùng, sắp tên", () => {
    const base = "content://x/tree/primary%3ADownload/document/primary%3ADownload%2F";
    const files = filterPickEntries([
      `${base}b.XLSX`, `${base}a.csv`, `${base}anh.jpg`, `${base}c.xlsx.bak`,
      `${base}ThuMucCon`, `${base}a.csv`, `${base}d.xls`,
    ], ["xlsx", "xls", "csv"]);
    expect(files.map((f) => f.name)).toEqual(["a.csv", "b.XLSX", "d.xls"]);
    expect(files[1].ext).toBe("xlsx");
  });

  it("base64 → bytes: magic PK, khoảng trắng, data:, sai định dạng báo tiếng Việt", () => {
    const bytes = base64ToBytes(Buffer.from("PK\x03\x04hello").toString("base64"));
    expect([...bytes.slice(0, 2)]).toEqual([0x50, 0x4b]);
    expect(base64ToBytes("aGVs bG8=\n")).toEqual(new Uint8Array([104, 101, 108, 108, 111]));
    expect(base64ToBytes("data:application/octet-stream;base64,aGk=")).toEqual(new Uint8Array([104, 105]));
    expect(base64ToBytes("")).toEqual(new Uint8Array(0));
    expect(() => base64ToBytes("!!!")).toThrow(/không đúng định dạng/);
    expect(base64ByteLength(Buffer.from("12345").toString("base64"))).toBe(5);
  });

  const mockSaf = (over: Partial<SafModule["StorageAccessFramework"]> = {}, read = vi.fn(async () => "")): SafModule => ({
    StorageAccessFramework: {
      requestDirectoryPermissionsAsync: vi.fn(async () => ({ granted: true as const, directoryUri: "content://tree/dl" })),
      readDirectoryAsync: vi.fn(async () => [
        "content://x/document/primary%3ADownload%2Fpin.xlsx",
        "content://x/document/primary%3ADownload%2Fanh.jpg",
      ]),
      ...over,
    },
    readAsStringAsync: read as SafModule["readAsStringAsync"],
    EncodingType: { UTF8: "utf8", Base64: "base64" },
  });

  it("SAF granted: liệt kê đúng file Excel", async () => {
    const r = await listSafFiles(mockSaf(), ["xlsx", "xls", "csv"]);
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.files.map((f) => f.name)).toEqual(["pin.xlsx"]);
  });

  it("SAF hủy/không cấp quyền: cancelled, không lỗi đỏ", async () => {
    const r = await listSafFiles(mockSaf({
      requestDirectoryPermissionsAsync: vi.fn(async () => ({ granted: false as const })),
    }), ["xlsx"]);
    expect(r).toEqual({ status: "cancelled" });
  });

  it("SAF thư mục không có file Excel: empty để báo + chọn thư mục khác", async () => {
    const r = await listSafFiles(mockSaf({
      readDirectoryAsync: vi.fn(async () => ["content://x/document/primary%3ADownload%2Fanh.jpg"]),
    }), ["xlsx", "csv"]);
    expect(r.status).toBe("empty");
  });

  it("SAF nhớ thư mục: liệt kê nhanh không mở bộ chọn; mất quyền thì mở lại bộ chọn", async () => {
    const request = vi.fn(async () => ({ granted: true as const, directoryUri: "content://tree/new" }));
    const okMod = mockSaf({ requestDirectoryPermissionsAsync: request });
    const r1 = await listSafFiles(okMod, ["xlsx"], { directoryUri: "content://tree/dl" });
    expect(r1.status).toBe("ok");
    expect(request).not.toHaveBeenCalled();

    let calls = 0;
    const lostMod = mockSaf({
      requestDirectoryPermissionsAsync: request,
      readDirectoryAsync: vi.fn(async () => {
        calls++;
        if (calls === 1) throw new Error("permission revoked");
        return ["content://x/document/primary%3ADownload%2Fpin.xlsx"];
      }),
    });
    const r2 = await listSafFiles(lostMod, ["xlsx"], { directoryUri: "content://tree/dl" });
    expect(r2.status).toBe("ok");
    expect(request).toHaveBeenCalled();
  });

  it("SAF đọc file: base64→bytes, rỗng/lỗi đọc báo tiếng Việt", async () => {
    const entry = { uri: "content://x/pin.xlsx", name: "pin.xlsx", ext: "xlsx" };
    const ok = mockSaf({}, vi.fn(async () => Buffer.from("PKdata").toString("base64")));
    expect([...(await readSafFileBytes(ok, entry)).slice(0, 2)]).toEqual([0x50, 0x4b]);
    const empty = mockSaf({}, vi.fn(async () => ""));
    await expect(readSafFileBytes(empty, entry)).rejects.toThrow(/trống/);
    const bad = mockSaf({}, vi.fn(async () => { throw new Error("io"); }));
    await expect(readSafFileBytes(bad, entry)).rejects.toThrow(/Chưa đọc được file pin\.xlsx/);
    const text = mockSaf({}, vi.fn(async () => "{\"a\":1}"));
    await expect(readSafFileText(text, { ...entry, name: "sao-luu.json", ext: "json" }))
      .resolves.toBe("{\"a\":1}");
  });

  it("3 đường chọn file dùng chung helper, không native module mới", () => {
    const root = join(__dirname, "..");
    const excel = readFileSync(join(root, "components/robot-excel-import.tsx"), "utf8");
    const image = readFileSync(join(root, "components/product-image-admin.tsx"), "utf8");
    const backup = readFileSync(join(root, "app/(tabs)/backup.tsx"), "utf8");
    const pkg = readFileSync(join(root, "package.json"), "utf8");
    expect(excel).not.toContain("chưa có bộ chọn file native");
    expect(excel).toContain("robot-excel-file-list");
    expect(image).toContain("product-image-file-list");
    expect(backup).toContain("backup-file-list");
    expect(pkg).not.toContain("expo-document-picker");
  });
});
