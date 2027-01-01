// Nhập kho bằng Excel cho Robot AI (prompt 30/12 bổ sung).
// Module riêng, thuần JS/TS: không native module mới (APK VC19 qua
// OTA vẫn chạy), không gọi money-engine, không ghi quỹ/đơn/nợ.
// Robot chỉ đọc file + lập bản xem trước; app chính (upsertProduct
// qua store-provider, ADMIN) là nơi duy nhất ghi kho sau xác nhận.
//
// Hỗ trợ: .csv (dấu , ; tab), .xlsx (zip + XML, inflate bằng
// DecompressionStream có guard — web/Windows/Android WebView mới;
// thiếu thì báo rõ và gợi dán CSV), .xls BIFF8 cơ bản (CFB + SST).
import type { Product, ProductKind } from "@/shared/money-engine";
import { IMPORT_PRICE_WARNING, normalizeImportCode, validateImportRow, type ImportCheckStatus } from "@/lib/import-validator";
import {
  buildInventoryMapping, MAPPING_FIELD_LABELS,
  type InventoryMapping, type ManualMappingField,
} from "@/lib/robot-inventory-mapping-core";
export type { InventoryMapping, ManualMappingField } from "@/lib/robot-inventory-mapping-core";

export type ExcelCell = string | number;
export type ExcelGrid = ExcelCell[][];

export interface ExcelPreviewRow {
  line: number;
  name: string;
  group: string;
  sku: string;
  imei: string;
  /** Mọi IMEI của máy (cột IMEI 1 + IMEI 2) đã chuẩn hóa. */
  imeis?: string[];
  kind: ProductKind | null;
  existingId: string | null;
  isNew: boolean;
  currentQty: number;
  importQty: number;
  afterQty: number;
  cost: number | null;
  price: number | null;
  warranty: string;
  location: string;
  note: string;
  status: "valid" | "error" | "skipped";
  /** Trạng thái kiểm tra xanh/vàng/đỏ của validator chung. */
  checkStatus: ImportCheckStatus;
  /** Lỗi đỏ thật (chỉ dòng đỏ mới có) — UI hiện đỏ. */
  errors: string[];
  /** Thông tin xám (SKU đã có cộng tồn, lấy giá hiện tại, đã gộp
   * dòng trùng) — không phải lỗi, UI không được hiện đỏ. */
  info: string[];
  /** Gộp errors + info cho nơi đọc cũ; UI preview dùng errors/
   * warnings/info tách riêng, không truyền issues thành errors. */
  issues: string[];
  /** Cảnh báo vàng rút gọn (không đỏ/chặn): thiếu giá khách vẫn
   * nhập được cả mã mới lẫn SKU đã có (spec anh chốt 30/12 tối). */
  warnings: string[];
  mergedFrom: number[];
  priceDiff: boolean;
  costDiff?: boolean;
  groupMismatch?: boolean;
  /** Giá lấy từ kho hiện tại vì file thiếu/trống (không đỏ oan). */
  priceFromExisting?: boolean;
  costFromExisting?: boolean;
}

export interface ExcelPreview {
  mapping: { field: string; header: string }[];
  /** Mapping core vòng 58: recognized/ambiguous/unknown từng cột.
   * blocking=true (còn cột unknown/ambiguous/trùng trường/thiếu
   * trường bắt buộc) thì plan rỗng, không ghi kho — UI hỏi anh
   * ánh xạ thủ công rồi dựng lại preview. */
  mappingCore: InventoryMapping;
  /** Chỉ số cột theo trường (cost/price có thể thiếu nếu file không
   * có cột giá — sửa preview sẽ tự thêm cột). */
  columns: Partial<Record<string, number>>;
  rows: ExcelPreviewRow[];
  summary: {
    totalRows: number;
    validRows: number;
    warningRows: number;
    errorRows: number;
    skippedRows: number;
    newSkus: number;
    existingSkus: number;
    totalQty: number;
    totalCost: number;
  };
}

export const EXCEL_SAFETY_TEXT =
  "Bản xem trước chưa làm thay đổi dữ liệu. Chỉ sau khi bấm Xác nhận nhập kho, số lượng tồn mới được cập nhật. Chức năng này không tạo đơn bán, không ghi Sổ quỹ, không tạo công nợ và không tự thanh toán.";

const plainText = (s: string) =>
  String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function parseExcelMoney(value: ExcelCell | undefined): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : null;
  let s = String(value).trim().toLowerCase().replace(/[−–—]/g, "-")
    .replace(/đ|vnd|vnđ/g, "").trim();
  if (!s) return null;
  // Âm kế toán "(210.000)"/"210.000-" là giá âm thật, validator đỏ.
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1).trim(); }
  if (/[\d.,]\s*-$/.test(s)) { sign = -1; s = s.replace(/\s*-$/, ""); }
  let mult = 1;
  if (/tr(ieu|iệu)?$/.test(s)) { mult = 1_000_000; s = s.replace(/tr(ieu|iệu)?$/, ""); }
  else if (/k$/.test(s)) { mult = 1_000; s = s.replace(/k$/, ""); }
  s = s.replace(/\s/g, "");
  // 325.000 / 325,000 = nghìn; 16,5 (kèm tr/k) = thập phân.
  if (mult > 1 && /^\d+[.,]\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? sign * Math.round(n * mult) : null;
}

export function parseExcelQty(value: ExcelCell | undefined): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  // SL âm ghi dạng chuỗi ("-2", "−2", "–2", "- 2", "(2)", "2-",
  // "x-2") là số âm thật để validator đỏ chặn — plainText nuốt dấu
  // trừ từng biến "-2" thành qty 2 cộng tồn lặng. Cấm trị tuyệt đối.
  let raw = String(value).trim().replace(/[−–—]/g, "-");
  let sign = 1;
  if (/^\(.*\)$/.test(raw)) { sign = -1; raw = raw.slice(1, -1).trim(); }
  if (/^[x×]\s*-/i.test(raw)) { sign = -1; raw = raw.replace(/^[x×]\s*-\s*/i, "x"); }
  else if (/^-/.test(raw)) { sign = -1; raw = raw.replace(/^-\s*/, ""); }
  else if (/^\d[\d.,]*\s*-$/.test(raw)) { sign = -1; raw = raw.replace(/\s*-$/, ""); }
  else raw = raw.replace(/^\+\s*/, "");
  // SL dạng tự nhiên trong file: "2", "x2", "×2", "2 cái/chiếc/
  // viên/bộ". SL ghi chữ ("hai") là file sai định dạng: đỏ như
  // checker vòng 1 đã chốt, không tự đọc thành số.
  // SL số nguyên dạng thập phân từ file xuất hệ thống ("2.0",
  // "2,0", "2.00 cái", "2pcs") đọc đúng 2 — plainText biến dấu
  // chấm thành khoảng trắng từng làm "2.0" đỏ oan không đọc được.
  // SL lẻ thật ("2.5"/"2,5") vẫn đỏ như cũ, không cắt thành 2.
  // SL phân cách nghìn "1.000"/"10.000"/"1,000 cái" đọc đúng
  // 1000/10000 như giá tiền — trước đây intDecimal đọc "1.000"
  // thành thập phân nguyên 1, cộng tồn thiếu lặng 999. Thập phân
  // nguyên "2.0"/"2,00" (đuôi không đủ 3 số) vẫn đọc 2 ở dưới,
  // SL lẻ "2.5"/"2,5" vẫn đỏ.
  const thousands = raw.replace(/[×✕✖]/g, "x")
    .match(/^x?\s*(\d{1,3}(?:[.,]\d{3})+)\s*(?:cai|cái|chiec|chiếc|vien|viên|bo|bộ|mon|món|tam|tấm|mieng|miếng|soi|sợi|con|pcs|pc|pieces|piece)?$/i);
  if (thousands) return sign * Number(thousands[1].replace(/[.,]/g, ""));
  const intDecimal = raw.replace(/[×✕✖]/g, "x")
    .match(/^x?\s*(\d+)[.,]0+\s*(?:cai|cái|chiec|chiếc|vien|viên|bo|bộ|mon|món|tam|tấm|mieng|miếng|soi|sợi|con|pcs|pc|pieces|piece)?$/i);
  if (intDecimal) return sign * Number(intDecimal[1]);
  const t = plainText(raw.replace(/[×✕✖]/g, "x"));
  const m = t.match(/^x?\s*(\d+(?:[.,]\d+)?)\s*(?:cai|chiec|vien|bo|mon|tam|mieng|soi|con|pcs|pc|pieces|piece)?$/);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return Number.isFinite(n) ? sign * n : null;
}

/** Ô có ghi nhưng không đọc được thành số: trống ngữ nghĩa giá
 * ("", "-", "N/A", "chưa có", "liên hệ", "pending"...) là thiếu
 * dữ liệu — Giá khách thiếu vàng đúng câu spec, SKU cũ giữ giá
 * cũ/mã mới trống. Cụm "chờ/chưa ... báo giá" và EN
 * "pending/awaiting price/quotation" là thiếu giá theo CẤU TRÚC
 * cụm, bất kể chủ thể đứng trước là ai — không whitelist tên chủ
 * thể/địa danh (vòng 58 chấm dứt vòng lặp đồng nghĩa). Rác kèm
 * số/chữ lạ không có cụm thiếu giá ("abc", "210k5", "chợ X" trần)
 * vẫn là dữ liệu sai đỏ ở validator chung. */
function unreadableCell(value: ExcelCell | undefined, parsed: number | null): string | undefined {
  if (parsed != null || value == null) return undefined;
  const raw = String(value).trim();
  if (!raw) return undefined;
  const plain = plainText(raw);
  if (!plain) return undefined;
  const compact = plain.replace(/ /g, "");
  if ([
    "na", "khong", "khongco", "chuaco", "chuacapnhat", "dangcapnhat",
    "capnhatsau", "bosungsau", "chuacogia", "khongcogia", "chuadatgia",
    "chuanhap", "chuaxacdinh", "khongxacdinh", "chuaro", "khongro",
    "chuabiet", "trong", "botrong", "detrong", "null", "none", "nil",
    "tbd", "pending", "chua", "lienhe", "gialienhe", "lienhebaogia",
    "vuilonglienhe", "call", "callme", "inbox", "ib", "contact",
    "contactus", "chuabaogia", "baogiasau", "sebaogia", "dangbaogia",
    "chuaniemyet", "niemyetsau", "chuacongbogia", "congbogiasau",
    "thoathuan", "giathoathuan", "thuongluong", "giathuongluong",
    "hoigia", "priceonrequest", "por", "baosau", "giabaosau",
    "giacapnhatsau", "capnhatgiasau", "tuythoidiem", "giatuythoidiem",
    "theothoidiem", "giatheothoidiem", "baogia", "theothitruong",
    "giatheothitruong", "dangchobaogia", "chobaogia", "dangcho",
    "callforprice", "callforpricing", "contactforprice",
    "contactforpricing", "priceuponrequest", "awaitingquote",
    "waitingforquote", "pendingquote", "pendingquotation", "poa",
    "tba", "tbc", "rfq", "priceonapplication", "onapplication",
    "uponapplication", "tobeadvised", "tobeannounced", "tobeconfirmed",
    "dinhgiasau", "sedinhgia", "chuadinhgia", "inboxgia", "giainbox",
    "ibgia", "giaib", "pmgia", "giapm", "dm", "dmforprice",
    "dmforpricing", "dmprice", "pricedm", "priceininbox",
    "inboxforprice", "messageforprice", "textforprice", "chatforprice",
    "pricepending", "pricingpending", "sapcogia", "giadukien",
    "giathamkhao", "giauoctinh", "dangxingia", "xingia", "xinbaogia",
  ].includes(compact)) return undefined;
  if (/\d/.test(raw)) return raw;
  // Cụm thiếu giá theo cấu trúc, chủ thể phía trước bất kỳ:
  // "... chờ/chưa/đang/sắp báo giá", "... pending/awaiting
  // price/quotation", "giá thương lượng/thỏa thuận/liên hệ...".
  if (/(?:cho|chua|dang|sap|se|doi)\b[^.;]*\bbao gia(?: khach| ban| sau)?$/.test(plain)
    || /\bbao gia (?:sau|khi nhap|khi mua)$/.test(plain)
    || /\b(?:pending|awaiting|waiting)\b[^.;]*\b(?:price|pricing|quote|quotation)$/.test(plain)
    || /\b(?:price|pricing)\b[^.;]*\b(?:pending|awaiting|waiting|on request|upon request|on application|upon application)$/.test(plain)
    || /\b(?:cho|doi|dang cho|sap|chuan bi) (?:duoc )?(?:duyet|phe duyet)(?: gia)?$/.test(plain)
    || /^(?:gia )?(?:thuong luong|thoa thuan|lien he|lien lac|tu van|hoi gia|xin gia|xin bao gia|dang xin gia|cho xin gia|chua niem yet|chua cong bo|chua xac dinh|chua ro|khong ro|cap nhat sau|gia cap nhat sau|tuy thoi diem|theo thoi diem|theo thi truong|du kien|uoc tinh|tham khao|dinh gia sau|chua dinh gia)(?: (?:sau|nhe|nha|a))?$/.test(plain)
    || /^(?:gia tot )?(?:lien he|lien lac)(?: (?:shop|em|anh|chi|minh|toi|truc tiep|de biet gia|bao gia))?$/.test(plain)
    || /^(?:inbox|dm|pm|ib|call|contact|nhan tin|nhan|gui tin nhan|gui tin)(?: (?:shop|em|anh|chi|minh|toi|gia|bao gia|for price|for pricing|nhe|nha|a|di))?$/.test(plain)
    || /^(?:price|pricing|gia) (?:via|qua|trong) (?:dm|inbox|message|messenger|zalo)$/.test(plain)
    || /^(?:direct message|message|text|chat|ask)(?: us)? for (?:price|pricing)$/.test(plain)
    || /^(?:gia )?(?:du kien|uoc tinh|tham khao)(?: sau)?$/.test(plain)
    || /\b(?:gia )?(?:thuong luong|thoa thuan)$/.test(plain)
    || /^(?:lien he truc tiep de biet gia|gia pending|se co gia|chot gia sau|len gia sau|gia cho xac nhan|dang cho xac nhan gia|pending approval|price pending approval|doi duyet gia ban|dang chuan bi duyet gia ban|dang hoi gia|dang cho xin gia|dm us for price|nhan tin hoi gia|gia se cap nhat|nhan shop bao gia|ib de biet gia|dm de biet gia|inbox de biet gia|hoi gia qua inbox|zalo bao gia|messenger bao gia|chat de biet gia|lien he inbox|dang cap nhat gia|gia theo ngay|hoi shop de biet gia|lien he shop de biet gia|nhan em nhe|ib shop a|lien he shop nhe|hoi gia shop nhe|dm shop nhe|nhan shop nha|inbox em a|ib gia nhe|gia ib nhe|gia lien he shop|hoi shop bao gia|gia se bao sau|bao gia sau nhe|chua cap nhat gia|gia dang cap nhat|de gia sau|hoi gia qua zalo|chua xac dinh gia|gia tot nhat lien he shop|gia inbox nhe|pricing to be confirmed|cho cap nhat gia|chua chot gia ban|bao gia sau khi nhap|dang cho gia|awaiting approval|chua duyet gia ban|gia dang cho xac nhan|cho phe duyet gia ban|dang cho duyet gia ban|gia chua chot|doi xin gia|chua xin duoc gia|ben ban chua co gia|nha ban si chua co gia|dang xin gia nha phan phoi|doi bao gia tu nha phan phoi|ho kinh doanh bao gia vao ngay mai|xuong che tao chua gui gia)$/.test(plain)
    || /^(?:price to be confirmed|nhan tin de biet gia|comment bao gia|cho dinh gia|dang dinh gia|gia rieng|bao gia rieng|tu van gia|hoi shop|price tba|tba price|request for quotation|inbox shop nhe|inbox em nhe|pm shop nha|inbox shop nha|nhan shop nhe|chua bao gia ban le|gia khach chua bao|chua chot gia khach|bao gia khach sau|chua co gia khach)$/.test(plain)
    || /^(?:chua co gia(?: ban)?|gia theo yeu cau|gia thay doi theo ngay|gia dang cho cap nhat|chua chot gia|gia tam tinh|gia chua co dinh|cho niem yet gia|please call for pricing|contact us for price|inbox de bao gia|lien he de (?:duoc )?bao gia)$/.test(plain)) {
    return undefined;
  }
  return raw;
}

/** Ánh xạ nhóm ghi trong file dạng tự nhiên toàn họ (không chỉ
 * khớp exact vài chữ): "Pin iPhone"→pin, "Ốp lưng"→phụ kiện,
 * "Máy"→điện thoại, "Màn hình"→linh kiện, "Cáp sạc"→phụ kiện,
 * "Dịch vụ vệ sinh"→dịch vụ... Thứ tự ưu tiên danh từ nhóm đứng
 * đầu/cụm rõ: Pin iPhone là pin không phải máy, Ốp lưng iPhone
 * là phụ kiện, Dịch vụ vệ sinh loa là dịch vụ không phải loa.
 * Nhóm lạ không nhận diện được trả null — validator đỏ khi SKU
 * đã có (lệch/không rõ nhóm), không lặng cộng tồn theo SKU. */
export function excelGroupToKind(group: string, name: string): ProductKind | null {
  const g = plainText(group);
  if (!g) return null;
  const androidName = /samsung|android|oppo|xiaomi|redmi|vivo|realme|huawei|honor|nokia|tecno|infinix/.test(plainText(name));
  const phone = () => (androidName || /android|samsung/.test(g) ? "may_android" : "may_iphone") as ProductKind;
  // Danh từ nhóm đứng đầu thắng tính từ phía sau: "Linh kiện sửa
  // chữa" là linh kiện (không phải dịch vụ vì chữ "sửa chữa" từng
  // thắng trước làm dòng màn đỏ oan lệch nhóm), "Phụ kiện điện
  // thoại" phụ kiện, "Pin điện thoại" pin, "Dịch vụ sửa chữa"
  // dịch vụ, "Điện thoại" máy. Sạc dự phòng/pin dự phòng là phụ
  // kiện, không phải pin; khay SIM là linh kiện, không phải SIM.
  if (/^(?:sac|pin) du phong\b/.test(g)) return "phu_kien";
  if (/^dich vu\b/.test(g)) return "dich_vu";
  // Danh từ kind cụ thể trong cụm thắng vỏ chung Linh kiện/Phụ
  // kiện đứng đầu: "Linh kiện pin"/"Phụ kiện pin" là pin (từng
  // đỏ oan lệch nhóm với SKU PIN-IPXS vì vỏ "linh kien" thắng),
  // "Linh kiện cường lực" cường lực, "Phụ kiện SIM" SIM. Phụ
  // kiện cụ thể chứa chữ pin làm bổ ngữ ("cáp sạc pin") vẫn phụ
  // kiện; khay SIM là linh kiện. Lệch nhóm thật (Ốp lưng + SKU
  // pin) không chứa danh từ pin nên vẫn đỏ ở validator.
  if (/cuong luc|kinh cuong/.test(g)) return "cuong_luc";
  if (/khay sim/.test(g)) return "linh_kien";
  if (/\bsim\b|the sim/.test(g) && !/op lung|bao da/.test(g)) return "sim";
  if (/\bpin\b/.test(g)
    && !/op lung|bao da|cap sac|day sac|cu sac|bo sac|tai nghe|loa bluetooth|dan ppf|the nho|adapter|chuot|ban phim|gia do|mieng dan/.test(g)) return "pin";
  if (/^linh kien\b/.test(g)) return "linh_kien";
  // Phụ tùng (thay thế) là họ linh kiện: "Phụ tùng thay thế" +
  // SKU pin/màn là nhóm tự nhiên đúng kind, từng không nhận diện
  // được rồi đỏ oan. Danh từ cụ thể trong cụm (pin/cường lực/SIM
  // ở trên) vẫn thắng vỏ phụ tùng như vỏ linh kiện.
  if (/^phu tung\b/.test(g)) return "linh_kien";
  if (/^phu kien\b/.test(g)) return "phu_kien";
  if (/^(?:dien thoai|may|iphone|android|samsung|smartphone)\b/.test(g)) return phone();
  // Không có danh từ đầu rõ: danh từ kind rõ nhất trong cụm thắng
  // "sửa chữa"/"điện thoại" là tính từ đi kèm (Màn hình sửa chữa,
  // Ốp lưng điện thoại, Cáp sạc sửa chữa...); chỉ khi không có
  // danh từ kind nào khác thì "sửa chữa" mới là dịch vụ và "điện
  // thoại/máy" mới là máy — lệch nhóm thật vẫn đỏ ở validator.
  if (/linh kien|phu tung/.test(g)) return "linh_kien";
  if (/phu kien/.test(g)) return "phu_kien";
  if (/cuong luc|kinh cuong/.test(g)) return "cuong_luc";
  if (/(?:sac|pin) du phong|op lung|bao da|cap sac|day sac|cu sac|bo sac|tai nghe|loa bluetooth|dan ppf|\bppf\b|the nho|adapter|chuot|ban phim|gia do|mieng dan/.test(g)) return "phu_kien";
  if (/khay sim|man hinh|loa trong|loa ngoai|camera|rung|face id|chan sac|kinh lung|vo may|mic\b|ron\b|nut nguon|van tay|cam bien|main\b/.test(g)) return "linh_kien";
  if (/\bpin\b/.test(g)) return "pin";
  if (/\bsim\b|the sim/.test(g)) return "sim";
  if (/dich vu|ve sinh|ep kinh|cai phan mem|backup|sua chua/.test(g)) return "dich_vu";
  if (/dien thoai|\bmay\b|iphone|android|samsung|smartphone/.test(g)) return phone();
  if (/\bop\b/.test(g)) return "phu_kien";
  if (/\bloa\b/.test(g)) return "linh_kien";
  return null;
}

export function buildExcelPreview(
  grid: ExcelGrid,
  products: readonly Product[],
  manualMapping: Record<number, ManualMappingField> = {},
): ExcelPreview {
  const clean = grid.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
  if (!clean.length) throw new Error("File trống — không có dòng dữ liệu nào.");
  const header = clean[0].map((c) => String(c ?? "").trim());
  // Mapping core DUY NHẤT (vòng 58): recognized exact-match chuẩn
  // hoặc anh ánh xạ thủ công; ambiguous/unknown/trùng trường hỏi
  // chọn rõ trường trong preview, không tự chọn/bỏ lặng/đảo giá.
  const mappingCore = buildInventoryMapping(header, manualMapping);
  const colOf = new Map<string, number>(
    Object.entries(mappingCore.columnOf).map(([f, i]) => [f, i as number]),
  );
  const mapping = mappingCore.columns.map((c) => ({
    field: c.state === "recognized" && c.field
      ? (c.field === "qty" && mappingCore.columnOf.qty !== c.index
          ? "SL đối chiếu (không dùng)" : MAPPING_FIELD_LABELS[c.field])
      : c.state === "ambiguous"
        ? "Mơ hồ — cần chọn trường (đối chiếu, không dùng)"
        : "Chưa ánh xạ — cần chọn trường (đối chiếu, không dùng)",
    header: c.header,
  }));
  // Thiếu trường bắt buộc mà không còn cột nào để ánh xạ: file sai
  // cấu trúc thật, báo rõ như cũ. Còn cột unknown/ambiguous thì
  // trả preview hỏi ánh xạ, không ném lỗi đỏ oan.
  if (mappingCore.missingRequired.length && !mappingCore.questions.length) {
    const label = MAPPING_FIELD_LABELS[mappingCore.missingRequired[0]];
    throw new Error(`File thiếu cột "${label}" — anh kiểm tra hàng tiêu đề rồi quét lại. Chưa nhập gì vào kho.`);
  }
  const imeiCols = mappingCore.columns
    .filter((c) => c.field === "imei" || c.field === "imei2")
    .map((c) => ({ i: c.index, label: c.field === "imei2" ? "IMEI 2" : "IMEI" }));
  const supplierCols = mappingCore.columns
    .filter((c) => c.field === "supplier" || c.field === "source").map((c) => c.index);
  const importDateCols = mappingCore.columns
    .filter((c) => c.field === "importDate").map((c) => c.index);
  const get = (row: ExcelCell[], field: string): ExcelCell | undefined => {
    const i = colOf.get(field);
    return i == null ? undefined : row[i];
  };
  const bySku = new Map<string, Product>();
  for (const p of products) {
    if (p.sku?.trim()) bySku.set(p.sku.trim().toUpperCase(), p);
    if (p.imei?.trim()) bySku.set(p.imei.trim().toUpperCase(), p);
  }
  // Phương án A vòng 59 (lỗi thật): cột giá CÓ trong file nhưng
  // unknown/ambiguous/trùng trường (Giá bãi điều vận, Giá chợ ven
  // rạch, Dispatch terminal price, Giá mơ hồ, hai cột Giá gốc)
  // mà trường Giá gốc/Giá khách tương ứng chưa ánh xạ được thì
  // dòng phải ĐỎ chặn "cột giá chưa nhận diện — anh ánh xạ thủ
  // công", không ghi valid + "file thiếu giá gốc — đã lấy giá gốc
  // hiện tại" lặng dùng giá cũ thay cột giá trong file. Phân
  // biệt file THẬT SỰ thiếu cột giá (không cột giá lạ nào) + SKU
  // đã có: vẫn lấy giá hiện tại như luật cũ đã đạt. Cột lạ không
  // mang dấu hiệu giá (NCC/chủ thể) không kích hoạt nhánh này.
  const unresolvedPriceCols = mappingCore.columns.filter((c) =>
    (c.state !== "recognized"
      && (c.candidates?.some((f) => f === "cost" || f === "price")
        || /\b(?:gia|price|cost|amount|tien|von|retail|wholesale|selling|sale|purchase|buying|landed|msrp|rrp|srp)\b/
          .test(plainText(c.header))))
    || ((c.field === "cost" || c.field === "price")
      && mappingCore.columnOf[c.field] !== c.index));
  const costColUnmapped = !colOf.has("cost") && unresolvedPriceCols.length > 0;
  // Chỉ cột Giá khách lạ (Giá gốc đã rõ): giữ luật thiếu Giá khách
  // vàng vẫn nhập + blocking hỏi ánh xạ, không đỏ oan placeholder
  // chờ báo giá. Cả hai phía giá đều lạ thì đỏ cả hai, không lấy
  // giá cũ phía nào.
  const priceColUnmapped = !colOf.has("price") && unresolvedPriceCols.length > 0
    && costColUnmapped;
  const unresolvedPriceHeaders = unresolvedPriceCols.map((c) => `"${c.header}"`).join(", ");

  const rawRows: ExcelPreviewRow[] = [];
  for (let r = 1; r < clean.length && !mappingCore.missingRequired.length; r++) {
    const row = clean[r];
    const line = r + 1;
    const name = String(get(row, "name") ?? "").trim();
    const group = String(get(row, "group") ?? "").trim();
    const sku = String(get(row, "sku") ?? "").trim();
    // Validator DÙNG CHUNG với câu lệnh Robot + form Kho trực tiếp
    // (lib/import-validator): xanh/vàng/đỏ, thiếu Giá khách vàng
    // vẫn nhập được, đỏ chỉ thiếu tên/SKU, SL 0/âm, giá gốc sai.
    const qtyParsed = parseExcelQty(get(row, "qty"));
    const costParsed = parseExcelMoney(get(row, "cost"));
    const priceParsed = parseExcelMoney(get(row, "price"));
    const v = validateImportRow({
      name, group, kind: excelGroupToKind(group, name), sku,
      imei: String(get(row, "imei") ?? "").trim(),
      imeis: imeiCols.map((c) => String(row[c.i] ?? "").trim()).filter(Boolean),
      importQty: qtyParsed,
      cost: costParsed,
      price: priceParsed,
      // Ô ghi chữ rác khác trống thật: validator đỏ, không lặng
      // lấy giá cũ/coi như thiếu giá khách vàng.
      qtyUnreadable: unreadableCell(get(row, "qty"), qtyParsed),
      costUnreadable: unreadableCell(get(row, "cost"), costParsed),
      priceUnreadable: unreadableCell(get(row, "price"), priceParsed),
      // SKU đã có: xác nhận mặc định giữ giá đang lưu, chỉ áp giá
      // file khi bật Cập nhật giá/sửa preview — validator cảnh báo
      // rõ kèm số, không lặng giữ/bỏ giá trong file.
      keepExistingPriceUnlessUpdate: true,
    }, products);
    const errors: string[] = v.errors.map((e) => `Dòng ${line}: ${e}`);
    const priceColErrors: string[] = [];
    if (costColUnmapped) {
      priceColErrors.push(`Dòng ${line}: cột giá chưa nhận diện — anh ánh xạ thủ công cột ${unresolvedPriceHeaders} thành Giá gốc rồi nhập lại, không tự lấy giá gốc hiện tại thay cột giá có trong file.`);
    }
    if (priceColUnmapped) {
      priceColErrors.push(`Dòng ${line}: cột giá chưa nhận diện — anh ánh xạ thủ công cột ${unresolvedPriceHeaders} thành Giá khách rồi nhập lại, không tự lấy giá khách hiện tại thay cột giá có trong file.`);
    }
    errors.push(...priceColErrors);
    const rowWarnings = v.warnings.filter((w) =>
      !(costColUnmapped && /Giá gốc trong file|thấp hơn giá gốc/.test(w))
      && !(priceColUnmapped && (w === IMPORT_PRICE_WARNING
        || /Giá khách trong file|thấp hơn giá gốc/.test(w))));
    const info: string[] = [];
    // Hai cột SL rõ lệch số: cảnh báo vàng rõ hai cột + cột dùng
    // (SL nhập/nhận thật), không lặng cộng tồn theo SL đặt/mua.
    const qtyWarnings: string[] = [];
    for (const c of mappingCore.columns) {
      if ((c.field === "qty" && mappingCore.columnOf.qty !== c.index) || c.field === "qtyAlt") {
        const altQty = parseExcelQty(row[c.index]);
        if (altQty != null && qtyParsed != null && altQty !== qtyParsed) {
          qtyWarnings.push(`Dòng ${line}: hai cột số lượng lệch nhau — "${header[c.index]}" ghi ${altQty}, số lượng nhập lấy cột "${header[mappingCore.columnOf.qty ?? -1] ?? "SL nhập"}" (${qtyParsed}); anh kiểm tra lại trước khi xác nhận.`);
          info.push(`Dòng ${line}: cột "${header[c.index]}" chỉ đối chiếu, không dùng làm số lượng nhập.`);
        } else if (altQty != null && qtyParsed != null) {
          info.push(`Dòng ${line}: cột "${header[c.index]}" ghi ${altQty} khớp cột số lượng nhập — chỉ đối chiếu.`);
        }
      }
    }
    if (colOf.has("stock")) {
      const fileStock = parseExcelQty(get(row, "stock"));
      if (fileStock != null) {
        info.push(`Dòng ${line}: tồn hiện tại trong file ${fileStock} — chỉ đối chiếu, số lượng nhập lấy cột SL nhập (${qtyParsed ?? v.importQty}).`);
      }
    }
    for (const sc of supplierCols) {
      if (String(row[sc] ?? "").trim()) {
        info.push(`Dòng ${line}: nhà cung cấp trong file "${String(row[sc]).trim()}" (cột "${header[sc]}") — chỉ đối chiếu, chưa lưu nhà cung cấp vào kho.`);
      }
    }
    for (const dc of importDateCols) {
      if (String(row[dc] ?? "").trim()) {
        info.push(`Dòng ${line}: ngày nhập trong file "${String(row[dc]).trim()}" (cột "${header[dc]}") — chỉ đối chiếu, lịch sử ghi lúc anh xác nhận nhập kho.`);
      }
    }
    if (v.imeis.length > 1) info.push(`Dòng ${line}: máy có ${v.imeis.length} IMEI (${v.imeis.join(", ")}) — đối chiếu trùng cả IMEI 1 và IMEI 2.`);
    if (v.costFromExisting && !costColUnmapped) info.push(`Dòng ${line}: file thiếu giá gốc — đã lấy giá gốc hiện tại trong kho.`);
    if (v.priceFromExisting && !priceColUnmapped) info.push(`Dòng ${line}: file thiếu giá khách — đã lấy giá khách hiện tại trong kho.`);
    if (!v.isNew && v.checkStatus !== "red" && !priceColErrors.length) {
      info.push("SKU đã có trong kho — cộng tồn vào mã hiện tại, không tạo SKU mới.");
    }
    if ((v.kind === "cuong_luc" || v.kind === "sim" || v.kind === "dich_vu") && v.checkStatus !== "red" && !priceColErrors.length) {
      info.push("Nhóm không quản tồn theo luật Tiệm Máy — nhập chỉ cập nhật danh mục/giá, tồn không cộng.");
    }
    const issues: string[] = [...errors, ...info];
    rawRows.push({
      line, name: v.name, group: v.group || group, sku: v.sku, imei: v.imei, imeis: v.imeis, kind: v.kind,
      existingId: v.existingId, isNew: v.isNew,
      currentQty: v.currentQty, importQty: v.importQty, afterQty: v.afterQty,
      cost: costColUnmapped ? null : v.cost, price: priceColUnmapped ? null : v.price,
      warranty: String(get(row, "warranty") ?? "").trim(),
      location: String(get(row, "location") ?? "").trim(),
      note: String(get(row, "note") ?? "").trim(),
      status: v.checkStatus === "red" || priceColErrors.length ? "error" : "valid",
      checkStatus: priceColErrors.length ? "red"
        : v.checkStatus === "green" && qtyWarnings.length ? "yellow" : v.checkStatus,
      errors, info, issues, warnings: [...rowWarnings, ...qtyWarnings], mergedFrom: [line],
      priceDiff: priceColUnmapped ? false : v.priceDiff,
      costDiff: costColUnmapped ? false : v.costDiff, groupMismatch: v.groupMismatch,
      priceFromExisting: priceColUnmapped ? false : v.priceFromExisting,
      costFromExisting: costColUnmapped ? false : v.costFromExisting,
    });
  }

  // Gộp SKU trùng trong cùng file (chỉ dòng hợp lệ): cộng số lượng,
  // hiện rõ các dòng đã gộp; giá/tên lệch nhau thì chặn, không đoán.
  // Điện thoại mỗi IMEI đúng 1 máy: 2 dòng trùng IMEI qty 1+1 KHÔNG
  // được gộp thành máy qty 2 cùng IMEI lọt validator — dòng trùng
  // IMEI/điện thoại đỏ, plan không tạo máy qty >1.
  const merged: ExcelPreviewRow[] = [];
  const validBySku = new Map<string, ExcelPreviewRow>();
  // Trùng IMEI chuẩn hóa chéo MỌI dòng/SKU (vòng 19 nặng: 2 dòng
  // SKU khác DT-IP14-MOI/MOI2 cùng IMEI cột riêng cách khoảng
  // trắng từng valid cả hai, plan 2 máy cùng IMEI): IMEI lấy từ
  // cột IMEI riêng hoặc SKU là IMEI 15 số, bỏ khoảng trắng/dấu
  // ngăn trước đối chiếu — dòng trùng sau đỏ, plan tối đa 1 máy.
  const validByImei = new Map<string, ExcelPreviewRow>();
  const rowImeis = (r: ExcelPreviewRow) => [...new Set(
    [...(r.imeis ?? []), r.imei || "", r.sku]
      .map((x) => normalizeImportCode(x || ""))
      .filter((x) => /^\d{15}$/.test(x)),
  )];
  const isPhoneRow = (r: ExcelPreviewRow) =>
    r.kind === "may_iphone" || r.kind === "may_android" || /^\d{15}$/.test(normalizeImportCode(r.sku));
  for (const row of rawRows) {
    if (row.status !== "valid") { merged.push(row); continue; }
    const imeiKeys = rowImeis(row);
    const dupKey = imeiKeys.find((k) => validByImei.has(k));
    if (dupKey) {
      const dupImeiRow = validByImei.get(dupKey)!;
      row.status = "error";
      row.checkStatus = "red";
      const msg = `Dòng ${row.line}: IMEI ${dupKey} trùng dòng ${dupImeiRow.line} (SKU ${dupImeiRow.sku}) — mỗi IMEI chỉ 1 máy, không nhập 2 máy cùng IMEI dù khác SKU/định dạng ghi/IMEI 1 hay IMEI 2; anh kiểm tra lại file.`;
      row.errors.push(msg);
      row.issues.push(msg);
      merged.push(row);
      continue;
    }
    for (const k of imeiKeys) validByImei.set(k, row);
    // Khóa gộp chuẩn hóa bỏ khoảng trắng/dấu ngăn: IMEI ghi
    // "3500 0000 0000 099" trùng "350000000000099" là một máy,
    // dòng trùng đỏ — không bypass bằng định dạng.
    const key = normalizeImportCode(row.sku);
    const prev = validBySku.get(key);
    if (!prev) { validBySku.set(key, row); merged.push(row); continue; }
    if (isPhoneRow(row) || isPhoneRow(prev)) {
      row.status = "error";
      row.checkStatus = "red";
      const msg = `Dòng ${row.line}: IMEI/SKU điện thoại ${row.sku} trùng dòng ${prev.line} — mỗi IMEI chỉ 1 máy, không gộp số lượng; anh kiểm tra lại file, tách mỗi máy một IMEI riêng.`;
      row.errors.push(msg);
      row.issues.push(msg);
      merged.push(row);
      continue;
    }
    if (prev.cost !== row.cost || prev.price !== row.price || plainText(prev.name) !== plainText(row.name)) {
      row.status = "error";
      row.checkStatus = "red";
      const msg = `Dòng ${row.line}: SKU ${row.sku} trùng dòng ${prev.line} nhưng tên/giá lệch nhau — anh sửa giá ngay trong preview cho thống nhất, không cần sửa file quét lại.`;
      row.errors.push(msg);
      row.issues.push(msg);
      merged.push(row);
      continue;
    }
    prev.importQty += row.importQty;
    prev.afterQty = (prev.kind === "cuong_luc" || prev.kind === "sim" || prev.kind === "dich_vu")
      ? prev.afterQty : prev.currentQty + prev.importQty;
    prev.mergedFrom.push(row.line);
    const msg = `SKU trùng trong file: đã gộp dòng ${prev.mergedFrom.join(" + ")}, cộng số lượng thành ${prev.importQty}.`;
    prev.info.push(msg);
    prev.issues.push(msg);
    // Kiểm lại dòng ĐÃ GỘP: điện thoại qty sau gộp >1 là đỏ (phòng
    // thủ cả khi kind suy sai mà SKU là IMEI).
    if (isPhoneRow(prev) && prev.importQty > 1) {
      prev.status = "error";
      prev.checkStatus = "red";
      const m2 = `Dòng ${prev.line}: điện thoại mỗi IMEI là 1 máy — số lượng sau gộp ${prev.importQty} không hợp lệ, tách mỗi máy một dòng IMEI riêng.`;
      prev.errors.push(m2);
      prev.issues.push(m2);
    }
  }

  const valid = merged.filter((r) => r.status === "valid");
  return {
    mapping,
    mappingCore,
    columns: Object.fromEntries(colOf),
    rows: merged,
    summary: {
      totalRows: clean.length - 1,
      validRows: valid.length,
      warningRows: merged.filter((r) => r.warnings.length > 0).length,
      errorRows: merged.filter((r) => r.status === "error").length,
      skippedRows: merged.filter((r) => r.status === "skipped").length,
      newSkus: valid.filter((r) => r.isNew).length,
      existingSkus: valid.filter((r) => !r.isNew).length,
      // Chỉ đếm sản phẩm quản tồn; cường lực/SIM/dịch vụ không cộng tồn.
      totalQty: valid.filter((r) => r.kind !== "cuong_luc" && r.kind !== "sim" && r.kind !== "dich_vu")
        .reduce((s, r) => s + r.importQty, 0),
      totalCost: valid.reduce((s, r) => s + (r.cost ?? 0) * r.importQty, 0),
    },
  };
}

export interface ExcelImportPlanItem {
  id?: string;
  name: string;
  kind: ProductKind;
  sku: string;
  imei?: string;
  imeis?: string[];
  model?: string;
  type?: string;
  cost: number;
  price: number;
  qty: number;
  note?: string;
}

/** Sửa giá gốc/giá khách một dòng ngay trong preview: trả grid MỚI
 * (grid gốc nguyên vẹn, hủy preview không đổi gì), caller dựng lại
 * preview từ grid mới — summary/gộp trùng/hợp lệ tự tính lại, không
 * bắt sửa file quét lại. File thiếu cột giá thì tự thêm cột tiêu đề. */
export function editExcelGridCell(
  grid: ExcelGrid,
  preview: ExcelPreview,
  line: number,
  field: "cost" | "price",
  value: string,
): ExcelGrid {
  const cleanIdx = grid
    .map((r, i) => (r.some((c) => String(c ?? "").trim() !== "") ? i : -1))
    .filter((i) => i >= 0);
  const targetRow = cleanIdx[line - 1];
  if (targetRow == null) return grid;
  const next = grid.map((r) => [...r]);
  let col = preview.columns[field];
  if (col == null) {
    col = Math.max(...next.map((r) => r.length), 0);
    next[cleanIdx[0]][col] = field === "price" ? "Giá khách" : "Giá gốc";
  }
  while (next[targetRow].length <= col) next[targetRow].push("");
  next[targetRow][col] = value;
  return next;
}

/** Kế hoạch ghi kho sau xác nhận: chỉ dòng valid; SKU cũ cộng tồn,
 * giữ giá hiện tại trừ khi updatePrice; không quỹ/đơn/nợ. */
export function planExcelImport(
  preview: ExcelPreview,
  products: readonly Product[],
  opts: { updatePrice: boolean; editedLines?: readonly number[] },
): ExcelImportPlanItem[] {
  // Mapping còn unknown/ambiguous/trùng trường: chưa xác nhận ánh
  // xạ thủ công thì không ghi kho/tiền, plan rỗng.
  if (preview.mappingCore?.blocking) return [];
  const edited = new Set(opts.editedLines ?? []);
  const byId = new Map(products.map((p) => [p.id, p]));
  // Phòng thủ cuối: plan không bao giờ chứa 2 máy cùng IMEI
  // chuẩn hóa (preview đã đỏ dòng trùng; preview dựng nơi khác
  // lọt valid cả hai thì plan vẫn tối đa 1 máy/IMEI).
  const planImeis = new Set<string>();
  return preview.rows.filter((r) => {
    if (r.status !== "valid" || !r.kind) return false;
    const imeiKeys = [...new Set([...(r.imeis ?? []), r.imei || "", r.sku]
      .map((x) => normalizeImportCode(x || ""))
      .filter((x) => /^\d{15}$/.test(x)))];
    if (imeiKeys.some((k) => planImeis.has(k))) return false;
    for (const k of imeiKeys) planImeis.add(k);
    return true;
  }).map((r) => {
    const existing = r.existingId ? byId.get(r.existingId) : undefined;
    // IMEI ghi có khoảng trắng/dấu ngăn vẫn là IMEI 15 số: plan
    // ghi mã chuẩn không khoảng trắng, không tạo máy SKU rác.
    const normalizedSku = normalizeImportCode(r.sku);
    const isImei = /^\d{15}$/.test(normalizedSku);
    const extraImeis = (r.imeis ?? []).filter((x) => x && x !== r.imei);
    const noteParts = [
      extraImeis.length ? `IMEI 2: ${extraImeis.join(", ")}` : "",
      r.location ? `Vị trí: ${r.location}` : "",
      r.warranty ? `Bảo hành: ${r.warranty}` : "",
      r.note,
    ].filter(Boolean);
    const item: ExcelImportPlanItem = {
      ...(existing ? { id: existing.id } : {}),
      name: existing ? existing.name : r.name,
      kind: r.kind as ProductKind,
      sku: isImei ? normalizedSku : r.sku,
      ...(r.imei ? { imei: r.imei } : isImei ? { imei: normalizedSku } : existing?.imei ? { imei: existing.imei } : {}),
      ...((r.imeis?.length ?? 0) > 1 ? { imeis: r.imeis } : {}),
      // Giá anh sửa tay trong preview là ý rõ ràng: dùng giá đã sửa
      // cho đúng dòng đó kể cả khi không bật Cập nhật giá toàn file.
      cost: existing && !opts.updatePrice && !edited.has(r.line) ? existing.cost : (r.cost ?? 0),
      price: existing && !opts.updatePrice && !edited.has(r.line) ? existing.price : (r.price ?? 0),
      qty: r.afterQty,
      ...(noteParts.length ? { note: noteParts.join(" · ") } : existing?.note ? { note: existing.note } : {}),
    };
    if (existing?.model) item.model = existing.model;
    if (existing?.type) item.type = existing.type;
    if (!existing && r.kind === "cuong_luc") {
      item.type = /chong nhin trom/.test(plainText(r.name)) ? "cnt" : "thuong";
      item.model = r.name.replace(/cường lực|cuong luc/i, "").replace(/chống nhìn trộm|chong nhin trom/i, "").trim() || r.name;
    }
    return item;
  });
}

// ---------- CSV ----------
export function parseCsvGrid(text: string): ExcelGrid {
  const src = String(text || "").replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/)[0] || "";
  const delim = [";", "\t", ","].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: ExcelGrid = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  if (!rows.length) throw new Error("File CSV trống hoặc không đọc được.");
  return rows;
}

export const EXCEL_TEMPLATE_HEADERS = ["Hàng hóa", "Nhóm", "IMEI/SKU", "SL nhập", "Giá gốc", "Giá khách", "Bảo hành", "Vị trí", "Ghi chú"];
export const EXCEL_TEMPLATE_ROWS: ExcelCell[][] = [
  EXCEL_TEMPLATE_HEADERS,
  ["Pin iPhone 13 Pro Max", "Pin", "PIN-IP13PM", 2, 325000, 650000, "6 tháng", "Kệ A1", "Ví dụ — xóa dòng mẫu trước khi nhập"],
  ["Dây sạc Type-C", "Phụ kiện", "CAP-TC", 10, 35000, 89000, "", "Kệ B2", ""],
];

export function buildTemplateCsv(): string {
  const esc = (c: ExcelCell) => {
    const s = String(c);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + EXCEL_TEMPLATE_ROWS.map((r) => r.map(esc).join(",")).join("\r\n");
}

// ---------- ZIP (đọc xlsx + ghi file mẫu, không dependency) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as any).DecompressionStream;
  if (!DS) {
    throw new Error("Máy này chưa giải nén được file .xlsx (thiếu DecompressionStream). Anh dùng Windows/web, hoặc lưu file thành .csv rồi chọn lại — kho chưa thay đổi.");
  }
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DS("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("File .xlsx không đúng định dạng zip — anh kiểm tra lại file.");
  const count = view.getUint16(eocd + 10, true);
  let off = view.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(off, true) !== 0x02014b50) break;
    const method = view.getUint16(off + 10, true);
    const compSize = view.getUint32(off + 20, true);
    const nameLen = view.getUint16(off + 28, true);
    const extraLen = view.getUint16(off + 30, true);
    const commentLen = view.getUint16(off + 32, true);
    const localOff = view.getUint32(off + 42, true);
    const name = dec.decode(bytes.slice(off + 46, off + 46 + nameLen));
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = bytes.slice(dataStart, dataStart + compSize);
    out.set(name, method === 0 ? comp : method === 8 ? await inflateRaw(comp) : (() => { throw new Error("File .xlsx dùng cách nén lạ — anh lưu lại file bằng Excel rồi thử lại."); })());
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function zipStored(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, e.data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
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

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xmlUnescape = (s: string) => s
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, "&");

export function buildTemplateXlsx(): Uint8Array {
  const enc = new TextEncoder();
  const colName = (i: number) => String.fromCharCode(65 + i);
  const sheetRows = EXCEL_TEMPLATE_ROWS.map((row, r) =>
    `<row r="${r + 1}">${row.map((c, i) => typeof c === "number"
      ? `<c r="${colName(i)}${r + 1}"><v>${c}</v></c>`
      : `<c r="${colName(i)}${r + 1}" t="inlineStr"><is><t>${xmlEscape(String(c))}</t></is></c>`).join("")}</row>`).join("");
  return zipStored([
    { name: "[Content_Types].xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`) },
    { name: "_rels/.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: "xl/workbook.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Nhap kho" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`) },
    { name: "xl/worksheets/sheet1.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`) },
  ]);
}

export async function parseXlsxGrid(bytes: Uint8Array): Promise<ExcelGrid> {
  const entries = await unzipEntries(bytes);
  const dec = new TextDecoder();
  const shared: string[] = [];
  const ssXml = entries.get("xl/sharedStrings.xml");
  if (ssXml) {
    const xml = dec.decode(ssXml);
    for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      shared.push([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescape(t[1])).join(""));
    }
  }
  const sheetName = [...entries.keys()].find((k) => /^xl\/worksheets\/sheet1\.xml$/.test(k))
    ?? [...entries.keys()].find((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k));
  if (!sheetName) throw new Error("File .xlsx không có sheet dữ liệu.");
  const xml = dec.decode(entries.get(sheetName)!);
  const grid: ExcelGrid = [];
  for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: ExcelCell[] = [];
    for (const c of rowMatch[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)) {
      const attrs = c[1] ?? c[3] ?? "";
      const inner = c[2] ?? "";
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? "";
      let col = 0;
      for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64);
      col = Math.max(0, col - 1);
      const type = /t="([^"]+)"/.exec(attrs)?.[1];
      let value: ExcelCell = "";
      if (type === "inlineStr") {
        value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescape(t[1])).join("");
      } else {
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
        if (type === "s") value = shared[Number(v)] ?? "";
        else if (type === "str" || type === "e") value = xmlUnescape(v);
        else if (v !== "") value = Number(v);
      }
      while (cells.length < col) cells.push("");
      cells[col] = value;
    }
    grid.push(cells);
  }
  if (!grid.length) throw new Error("Sheet đầu tiên trong file .xlsx trống.");
  return grid;
}

// ---------- XLS BIFF8 cơ bản ----------
function cfbWorkbookStream(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorSize = 1 << view.getUint16(30, true);
  const miniSectorSize = 1 << view.getUint16(32, true);
  const numFat = view.getUint32(44, true);
  const firstDir = view.getUint32(48, true);
  const miniCutoff = view.getUint32(56, true);
  const firstMiniFat = view.getUint32(60, true);
  const numMiniFat = view.getUint32(64, true);
  const firstDifat = view.getUint32(68, true);
  const sector = (id: number) => bytes.slice(512 + id * sectorSize, 512 + (id + 1) * sectorSize);
  const difat: number[] = [];
  for (let i = 0; i < 109; i++) {
    const v = view.getUint32(76 + i * 4, true);
    if (v < 0xfffffffa) difat.push(v);
  }
  let nextDifat = firstDifat;
  while (nextDifat < 0xfffffffa && difat.length < numFat + 109) {
    const sec = sector(nextDifat);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    for (let i = 0; i < sectorSize / 4 - 1; i++) {
      const v = sv.getUint32(i * 4, true);
      if (v < 0xfffffffa) difat.push(v);
    }
    nextDifat = sv.getUint32(sectorSize - 4, true);
  }
  const fat: number[] = [];
  for (const id of difat.slice(0, numFat || difat.length)) {
    const sec = sector(id);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    for (let i = 0; i < sectorSize / 4; i++) fat.push(sv.getUint32(i * 4, true));
  }
  const chain = (start: number, table: number[], read: (id: number) => Uint8Array, size?: number) => {
    const parts: Uint8Array[] = [];
    let id = start, guard = 0;
    while (id < 0xfffffffa && guard++ < 100000) { parts.push(read(id)); id = table[id]; }
    const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let pos = 0;
    for (const p of parts) { all.set(p, pos); pos += p.length; }
    return size != null ? all.slice(0, size) : all;
  };
  const dirBytes = chain(firstDir, fat, sector);
  const dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  type Entry = { name: string; type: number; start: number; size: number };
  const entries: Entry[] = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameLen = dirView.getUint16(off + 64, true);
    if (!nameLen) continue;
    const name = new TextDecoder("utf-16le").decode(dirBytes.slice(off, off + nameLen - 2));
    entries.push({
      name, type: dirBytes[off + 66],
      start: dirView.getUint32(off + 116, true),
      size: dirView.getUint32(off + 120, true),
    });
  }
  const root = entries.find((e) => e.type === 5);
  const wb = entries.find((e) => /^(Workbook|Book)$/i.test(e.name));
  if (!wb) throw new Error("File .xls không có luồng Workbook — anh lưu lại bằng Excel (.xlsx) rồi thử lại.");
  if (wb.size >= miniCutoff || !root) return chain(wb.start, fat, sector, wb.size);
  const miniStream = chain(root.start, fat, sector, root.size);
  const miniFat: number[] = [];
  let mf = firstMiniFat, guard = 0;
  while (mf < 0xfffffffa && guard++ < numMiniFat + 1) {
    const sec = sector(mf);
    const sv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength);
    for (let i = 0; i < sectorSize / 4; i++) miniFat.push(sv.getUint32(i * 4, true));
    mf = fat[mf];
  }
  return chain(wb.start, miniFat, (id) => miniStream.slice(id * miniSectorSize, (id + 1) * miniSectorSize), wb.size);
}

function decodeRk(rk: number): number {
  const mult100 = rk & 1;
  const isInt = rk & 2;
  let value: number;
  if (isInt) value = (rk >> 2);
  else {
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint32(4, rk & 0xfffffffc, true);
    value = dv.getFloat64(0, true);
  }
  return mult100 ? value / 100 : value;
}

export function parseXlsGrid(bytes: Uint8Array): ExcelGrid {
  const stream = cfbWorkbookStream(bytes);
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const records: { id: number; data: Uint8Array }[] = [];
  let off = 0;
  while (off + 4 <= stream.length) {
    const id = view.getUint16(off, true);
    const len = view.getUint16(off + 2, true);
    records.push({ id, data: stream.slice(off + 4, off + 4 + len) });
    off += 4 + len;
  }
  const readSstString = (data: Uint8Array, pos: number): { text: string; next: number } => {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const cch = dv.getUint16(pos, true);
    const flags = data[pos + 2];
    let p = pos + 3;
    let richRuns = 0, extSize = 0;
    if (flags & 0x08) { richRuns = dv.getUint16(p, true); p += 2; }
    if (flags & 0x04) { extSize = dv.getUint32(p, true); p += 4; }
    const is16 = flags & 0x01;
    const byteLen = cch * (is16 ? 2 : 1);
    const raw = data.slice(p, p + byteLen);
    const text = is16 ? new TextDecoder("utf-16le").decode(raw) : new TextDecoder("windows-1258").decode(raw);
    return { text, next: p + byteLen + richRuns * 4 + extSize };
  };
  const sst: string[] = [];
  for (let i = 0; i < records.length; i++) {
    if (records[i].id !== 0x00fc) continue;
    // Ghép CONTINUE đơn giản: nối byte (đủ cho file kho thông thường;
    // chuỗi cắt giữa CONTINUE có cờ mã hóa riêng là ca hiếm).
    let data = records[i].data;
    while (records[i + 1]?.id === 0x003c) {
      const merged = new Uint8Array(data.length + records[i + 1].data.length);
      merged.set(data); merged.set(records[i + 1].data, data.length);
      data = merged; i++;
    }
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const total = dv.getUint32(4, true);
    let pos = 8;
    for (let n = 0; n < total && pos < data.length; n++) {
      try {
        const { text, next } = readSstString(data, pos);
        sst.push(text); pos = next;
      } catch { break; }
    }
    break;
  }
  const grid: ExcelGrid = [];
  let inFirstSheet = false;
  const setCell = (r: number, c: number, v: ExcelCell) => {
    while (grid.length <= r) grid.push([]);
    while (grid[r].length <= c) grid[r].push("");
    grid[r][c] = v;
  };
  for (const rec of records) {
    const dv = new DataView(rec.data.buffer, rec.data.byteOffset, rec.data.byteLength);
    if (rec.id === 0x0809) { // BOF
      const type = rec.data.length >= 4 ? dv.getUint16(2, true) : 0;
      if (type === 0x0010) {
        if (inFirstSheet) break;
        inFirstSheet = true;
      }
      continue;
    }
    if (!inFirstSheet) continue;
    if (rec.id === 0x00fd && rec.data.length >= 10) { // LABELSST
      setCell(dv.getUint16(0, true), dv.getUint16(2, true), sst[dv.getUint32(6, true)] ?? "");
    } else if (rec.id === 0x0203 && rec.data.length >= 14) { // NUMBER
      setCell(dv.getUint16(0, true), dv.getUint16(2, true), dv.getFloat64(6, true));
    } else if (rec.id === 0x027e && rec.data.length >= 10) { // RK
      setCell(dv.getUint16(0, true), dv.getUint16(2, true), decodeRk(dv.getUint32(6, true)));
    } else if (rec.id === 0x00bd && rec.data.length >= 6) { // MULRK
      const r = dv.getUint16(0, true), c0 = dv.getUint16(2, true);
      const c1 = dv.getUint16(rec.data.length - 2, true);
      for (let c = c0; c <= c1; c++) {
        const p = 4 + (c - c0) * 6;
        if (p + 6 <= rec.data.length) setCell(r, c, decodeRk(dv.getUint32(p + 2, true)));
      }
    } else if (rec.id === 0x0204 && rec.data.length >= 8) { // LABEL
      const cch = dv.getUint16(6, true);
      setCell(dv.getUint16(0, true), dv.getUint16(2, true),
        new TextDecoder("windows-1258").decode(rec.data.slice(8, 8 + cch)));
    } else if (rec.id === 0x0006 && rec.data.length >= 14) { // FORMULA numeric
      const v = dv.getFloat64(6, true);
      if (Number.isFinite(v)) setCell(dv.getUint16(0, true), dv.getUint16(2, true), v);
    }
  }
  if (!grid.length) throw new Error("File .xls không đọc được sheet đầu tiên — anh lưu lại thành .xlsx/.csv rồi thử lại. Kho chưa thay đổi.");
  return grid;
}

export async function parseExcelGrid(fileName: string, bytes: Uint8Array): Promise<ExcelGrid> {
  const name = fileName.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    return parseCsvGrid(new TextDecoder("utf-8").decode(bytes));
  }
  if (name.endsWith(".xlsx")) return parseXlsxGrid(bytes);
  if (name.endsWith(".xls")) return parseXlsGrid(bytes);
  // Không đuôi rõ: nhận diện theo magic bytes.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return parseXlsxGrid(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return parseXlsGrid(bytes);
  throw new Error("Chỉ nhận file .xlsx, .xls hoặc .csv — anh chọn lại file Excel.");
}

export function isExcelImportCommand(plainCmd: string): boolean {
  if (/\b(excel|xlsx|xls|csv)\b/.test(plainCmd)
    && /\b(nhap kho|quet|doc file|lap ban nhap|chon file|file nay)\b/.test(plainCmd)) return true;
  // "Đọc file này, kiểm tra rồi lập bản nháp nhập kho" — không chữ Excel.
  return /\b(doc|quet) file nay\b/.test(plainCmd)
    && /\b(nhap kho|ban nhap|kiem tra)\b/.test(plainCmd);
}
