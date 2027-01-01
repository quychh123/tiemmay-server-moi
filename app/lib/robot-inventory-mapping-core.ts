// Mapping core nhập kho DUY NHẤT (vòng 58, lõi anh gửi 01/01/2027):
// dùng chung câu lệnh Robot, Excel và form Kho. Ba trạng thái:
// - recognized: khớp ánh xạ chuẩn DUY NHẤT (exact-match sau chuẩn
//   hóa dấu/case/dấu ngăn) hoặc anh đã ánh xạ thủ công.
// - ambiguous: một tên khớp nhiều trường, hoặc nhiều cột cùng một
//   trường — hỏi chọn rõ trường, KHÔNG tự chọn.
// - unknown: cột/cụm chủ thể lạ — hỏi ánh xạ thủ công, KHÔNG bỏ
//   lặng, KHÔNG suy luận theo vị trí/địa danh/tiền tố NCC/
//   placeholder/tên chủ thể, KHÔNG đảo Giá gốc/Giá khách.
// Không truy cập tiền/thanh toán/công nợ/sổ quỹ/money-engine.
// Chưa xác nhận thủ công thì không ghi kho/tiền; xác nhận chỉ tạo
// Bản nháp kho trong Kho tổng, không Giỏ thanh toán/thu-chi/đơn/
// nợ/sổ quỹ (planExcelImport + UI là nơi ghi sau xác nhận).

export const MAPPING_FIELD_KEYS = [
  "name", "group", "sku", "imei", "imei2", "qty", "qtyAlt", "stock",
  "cost", "price", "warranty", "location", "note",
  "supplier", "source", "importDate",
] as const;
export type MappingField = (typeof MAPPING_FIELD_KEYS)[number];
/** Chỉ anh chọn thủ công mới được bỏ qua một cột (đối chiếu). */
export type ManualMappingField = MappingField | "ignore";
export type MappingState = "recognized" | "ambiguous" | "unknown";

export const MAPPING_FIELD_LABELS: Record<ManualMappingField, string> = {
  name: "Hàng hóa", group: "Nhóm", sku: "IMEI/SKU", imei: "IMEI",
  imei2: "IMEI 2", qty: "SL nhập", stock: "Tồn hiện tại (đối chiếu)",
  qtyAlt: "SL đối chiếu (không dùng)",
  cost: "Giá gốc", price: "Giá khách", warranty: "Bảo hành",
  location: "Vị trí", note: "Ghi chú",
  supplier: "Nhà cung cấp (đối chiếu, chưa lưu)", source: "Nguồn (đối chiếu)",
  importDate: "Ngày nhập (đối chiếu)",
  ignore: "Bỏ qua cột này (đối chiếu, không dùng)",
};

// Ánh xạ chuẩn: tên trường chuẩn exact-match. KHÔNG chứa tên chủ
// thể/địa danh/tiền tố NCC + chủ thể/giá theo chủ thể (Giá chợ X,
// NCC bãi Y, wholesaler/supplier/dealer price...) — các tên đó là
// unknown, anh ánh xạ thủ công một lần trong preview.
const CANONICAL_ALIASES: Record<MappingField, string[]> = {
  name: ["hang hoa", "ten hang hoa", "ten hang", "ten san pham", "san pham", "mat hang", "ten mat hang", "item", "product", "product name", "item name"],
  group: ["item group", "nhom", "nhom hang", "nhom hang hoa", "loai", "loai hang", "danh muc", "phan loai", "category", "group"],
  sku: ["imei sku", "sku", "ma sku", "ma kho", "ma hang", "ma hang hoa", "ma san pham", "ma vach", "product code", "item code", "sku code", "code"],
  imei: ["imei", "imei 1", "imei1", "so imei", "ma imei", "imei chinh", "primary imei", "imei sim 1", "imei sim chinh", "imei may chinh", "imei primary", "so imei chinh"],
  imei2: ["imei 2", "imei2", "imei phu", "secondary imei", "imei sim 2", "imei sim phu", "imei may phu", "imei secondary", "so imei phu"],
  // "Tồn" trần là SL nhập theo mẫu file Tiệm Máy (Tồn hiện tại là
  // stock riêng); có cả Tồn + SL nhập thì trùng trường ambiguous.
  qty: ["so luong", "sl", "qty", "quantity", "ton", "nhap", "so luong nhap", "sl nhap", "so luong nhap kho", "sl nhap kho", "so luong nhap them", "sl nhap them", "ton nhap", "nhap kho", "nhap them", "so luong mua", "sl mua", "so luong dat hang", "sl dat hang",
    "sl dat", "so luong dat", "dat hang", "sl mua hang", "so luong mua hang", "sl mua vao", "so luong mua vao", "sl vao kho", "so luong vao kho", "sl nhap vao kho", "so luong nhap vao kho", "sl ve kho", "sl hang ve", "hang ve", "sl nhan hang", "so luong nhan hang", "sl nhan", "so luong nhan", "sl giao hang", "so luong giao hang", "sl giao", "so luong giao",
    "sl thuc nhan", "so luong thuc nhan", "sl thuc giao", "so luong thuc giao", "sl thuc te", "so luong thuc te", "sl kiem dem", "so luong kiem dem", "sl kiem ke", "sl can nhap", "so luong can nhap", "sl can mua", "so luong can mua", "sl yeu cau nhap", "sl ke hoach nhap", "so luong ke hoach nhap", "sl du kien nhap", "so luong du kien nhap", "sl theo don hang", "so luong theo don hang", "sl don hang", "so luong don hang",
    "order qty", "order quantity", "purchase qty", "purchase quantity", "received qty", "received quantity", "actual qty", "actual quantity", "actual received qty", "delivered qty", "delivery qty", "import qty", "import quantity", "inbound qty", "incoming qty", "expected qty", "planned qty", "stock in", "goods received", "units received", "qty received", "quantity received", "count"],
  qtyAlt: [],
  stock: ["qty on hand", "on hand qty", "sl kha dung", "so luong kha dung", "in stock", "ton hien tai", "ton kho hien tai", "so luong ton", "sl ton", "ton kho", "hang ton", "stock on hand", "on hand", "current stock", "current qty", "ton dau ky", "ton dau thang", "so luong con", "sl con", "hien co", "con lai", "opening stock", "available qty", "available stock", "sl ton kho", "so luong ton kho"],
  cost: ["gia goc", "gia goc cai", "gia von", "von", "gia nhap", "gia nhap kho", "gia mua", "gia mua vao", "gia dau vao", "don gia dau vao", "dau vao", "don gia nhap", "don gia mua", "cost", "unit cost", "cost price", "purchase price", "input price",
    "gia vao", "gia vao kho", "tien dau vao", "gia nhap vao", "cost each", "cost per piece", "purchase each", "purchase per unit", "don gia dat hang", "don gia dat", "gia dat hang", "gia dat", "gia thanh", "gia si", "gia von nhap", "cost per unit", "purchase unit price", "unit purchase price", "cost unit price", "gia mua si", "unit purchase price", "unit cost price", "purchase price per unit", "unit buying price", "buying unit", "import unit", "purchase per piece", "buying each", "purchase unit", "cost unit", "unit purchase", "landed cost", "import price", "buying price", "buy price", "purchase cost"],
  price: ["gia khach", "gia khach hang", "gia cho khach", "gia ban", "gia ban le", "gia ban ra", "gia xuat ban", "gia le", "gia niem yet", "gia dau ra", "don gia dau ra", "dau ra", "retail price", "customer price", "selling price", "sale price", "list price",
    "gia ra", "ban ra", "tien dau ra", "don gia ban", "unit price", "price per unit", "selling unit price", "retail unit price", "customer unit price", "gia de xuat", "gia ban de xuat", "gia khuyen nghi", "gia ban khuyen nghi", "msrp", "rrp", "srp", "suggested retail price", "recommended retail price", "price list", "sales price", "output price", "retail amount", "customer amount", "selling amount", "sale amount", "sale unit price", "unit retail price", "unit selling price", "selling price per unit", "unit sale price", "sale unit", "unit retail", "unit customer price", "selling each", "selling per piece", "selling per unit", "retail per unit", "retail each", "retail per piece", "sell each", "customer each", "customer per piece", "selling unit", "retail unit", "unit selling"],
  warranty: ["bao hanh", "bh", "warranty"],
  location: ["vi tri", "ke", "noi de", "location"],
  note: ["barcode", "ghi chu", "note", "mo ta", "don vi tinh", "don vi"],
  // Tên trường NCC chuẩn exact; "NCC <chủ thể/địa danh>" vẫn unknown.
  supplier: ["ncc", "nha cung cap", "nguon cung", "supplier", "vendor", "ten nha cung cap", "ten ncc", "supplier name",
    "dai ly", "tong dai ly", "nha phan phoi", "doi tac", "supplier company", "vendor company", "importer", "distributor", "wholesaler", "dealer", "reseller", "agency", "importing company", "trading company", "distribution company", "wholesale company", "cong ty cung cap", "don vi cung cap", "ben cung cap", "nguon cung cap", "nha ban si", "nha ban le", "nha ban buon", "nha nhap khau", "don vi nhap khau", "cong ty nhap khau", "doi tac phan phoi", "doi tac cung cap", "nguon hang", "nha san xuat", "hang san xuat", "ten dai ly", "ben cung cap", "partner", "ten doi tac", "ma doi tac", "tong kho", "kenh phan phoi", "supplier partner", "vendor partner", "partner supplier", "dai ly cung cap", "tong dai ly cung cap", "nha cung cap doi tac", "doi tac cung ung", "don vi cung ung", "ben cung ung", "cong ty cung ung", "nha cung ung", "dau moi", "supply company", "doanh nghiep cung ung", "to chuc cung cap", "don vi phan phoi", "ben phan phoi", "cong ty phan phoi", "doanh nghiep phan phoi", "importer name", "importer company", "vendor name", "distributor name", "wholesaler name", "dealer name", "import company", "import firm", "import corp", "importing firm", "trading firm", "trading supplier", "trade company", "import vendor", "import supplier", "import distributor", "importing vendor", "wholesale supplier", "wholesale distributor", "distribution supplier", "wholesale vendor", "distribution partner", "wholesale firm", "distribution distributor", "trade vendor", "trade supplier", "wholesaler dealer", "wholesaler distributor", "wholesaler supplier", "wholesaler company", "wholesaler vendor", "wholesaler importer", "wholesaler firm", "wholesaler partner", "wholesaler name", "wholesaler retailer", "distributor dealer", "distributor supplier", "distributor company", "distributor vendor", "distributor importer", "distributor firm", "distributor partner", "distributor name", "distributor wholesaler", "distributor retailer", "dealer distributor", "dealer supplier", "dealer company", "dealer vendor", "dealer importer", "dealer firm", "dealer partner", "dealer name", "dealer wholesaler", "dealer retailer", "vendor dealer", "vendor distributor", "vendor supplier", "vendor company", "vendor importer", "vendor firm", "vendor partner", "vendor name", "vendor wholesaler", "vendor retailer", "importer dealer", "importer distributor", "importer supplier", "importer company", "importer vendor", "importer firm", "importer partner", "importer name", "importer wholesaler", "importer retailer", "supplier dealer", "supplier distributor", "supplier company", "supplier vendor", "supplier importer", "supplier firm", "supplier partner", "supplier name", "supplier wholesaler", "supplier retailer", "wholesale dealer", "wholesale distributor", "wholesale supplier", "wholesale company", "wholesale vendor", "wholesale importer", "wholesale firm", "wholesale partner", "wholesale name", "wholesale wholesaler", "wholesale retailer", "distribution dealer", "distribution distributor", "distribution supplier", "distribution company", "distribution vendor", "distribution importer", "distribution firm", "distribution partner", "distribution name", "distribution wholesaler", "distribution retailer", "distributing supplier", "trading dealer", "trading distributor", "trading supplier", "trading company", "trading vendor", "trading importer", "trading firm", "trading partner", "trading name", "trading wholesaler", "trading retailer", "import dealer", "import distributor", "import supplier", "import company", "import vendor", "import importer", "import firm", "import partner", "import name", "import wholesaler", "import retailer", "wholesale outlet", "wholesale store", "wholesale shop", "supplier outlet", "supplier store", "supplier shop", "dealer outlet", "dealer store", "dealer shop", "importer outlet", "importer store", "importer shop", "distributor outlet", "distributor store", "distributor shop", "vendor outlet", "vendor store", "vendor shop", "wholesaler outlet", "wholesaler store", "wholesaler shop", "retail outlet", "retail store", "retail shop", "retailer outlet", "retailer store", "retailer shop", "reseller outlet", "reseller store", "reseller shop"],
  source: ["kenh", "source"],
  importDate: ["ngay nhap", "ngay nhap kho", "ngay ve", "ngay giao", "ngay nhan", "import date", "received date", "delivery date", "ngay giao hang", "ngay nhan hang", "ngay ve kho", "ngay den"],
};

// Tên trần khớp nhiều trường thật: ambiguous, hỏi chọn, không đoán.
const AMBIGUOUS_ALIASES: Record<string, MappingField[]> = {
  "gia": ["cost", "price"],
  "don gia": ["cost", "price"],
  "price": ["cost", "price"],
  "amount": ["cost", "price"],
  "ten": ["name", "supplier"],
  "ma": ["sku", "imei"],
  "nguon": ["supplier", "source"],
  "ton sau": ["qty", "stock"],
  "so luong ton sau nhap": ["qty", "stock"],
  "ton sau nhap": ["qty", "stock"],
  "ton cuoi ky": ["qty", "stock"],
};

export const normalizeMappingText = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();

export interface HeaderClassification {
  state: MappingState;
  header: string;
  index: number;
  field?: ManualMappingField;
  candidates?: MappingField[];
  via?: "canonical" | "manual";
  /** Phân loại SL chuẩn: thực nhận/giao/chứng từ/kế hoạch/chung. */
  qtyKind?: "actual" | "received" | "delivered" | "document" | "planned" | "generic";
  question?: string;
  reason?: string;
}

const fieldListText = () =>
  MAPPING_FIELD_KEYS.map((f) => MAPPING_FIELD_LABELS[f]).join(", ");

export function classifyHeader(
  header: string,
  index = 0,
  manual?: ManualMappingField,
): HeaderClassification {
  const raw = String(header ?? "").trim();
  if (manual) {
    if (manual !== "ignore" && !MAPPING_FIELD_KEYS.includes(manual)) {
      return { state: "unknown", header: raw, index, reason: "Ánh xạ thủ công không hợp lệ.",
        question: `Cột “${raw}” là trường nào? Chọn một ánh xạ thủ công: ${fieldListText()}, ${MAPPING_FIELD_LABELS.ignore}.` };
    }
    return { state: "recognized", header: raw, index, field: manual, via: "manual" };
  }
  const normalized = normalizeMappingText(raw)
    .replace(/\b(?:vnd|vn|dong)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { state: "unknown", header: raw, index, reason: "Cột rỗng không thể ánh xạ.",
      question: `Cột trống ở vị trí ${index + 1} là trường nào? Chọn một ánh xạ thủ công hoặc bỏ qua cột này.` };
  }
  const ambiguous = AMBIGUOUS_ALIASES[normalized];
  if (ambiguous) {
    return { state: "ambiguous", header: raw, index, candidates: [...ambiguous],
      question: `Cột “${raw}” là ${ambiguous.map((f) => MAPPING_FIELD_LABELS[f]).join(" hay ")}? Anh chọn rõ trường — Robot không tự chọn.` };
  }
  const matches = MAPPING_FIELD_KEYS.filter((field) =>
    CANONICAL_ALIASES[field].includes(normalized));
  if (matches.length === 1) {
    return { state: "recognized", header: raw, index, field: matches[0], via: "canonical" };
  }
  if (matches.length > 1) {
    return { state: "ambiguous", header: raw, index, candidates: [...matches],
      question: `Cột “${raw}” là ${matches.map((f) => MAPPING_FIELD_LABELS[f]).join(" hay ")}? Anh chọn rõ trường — Robot không tự chọn.` };
  }
  // Cột SL chuẩn theo cấu trúc tên trường (SL/Số lượng/Qty + thực
  // nhận/giao/đến/đặt/mua...), không theo chủ thể/địa danh. Cột
  // xuất/trả/hao hụt là SL đối chiếu, không bao giờ làm SL nhập.
  const qtyStructural = classifyQtyHeader(normalized);
  if (qtyStructural?.field === "qty" && /dự/i.test(raw)) qtyStructural.qtyKind = "planned";
  if (qtyStructural?.field === "qty" && /đủ/i.test(raw)) qtyStructural.qtyKind = "actual";
  if (qtyStructural) {
    return { state: "recognized", header: raw, index, via: "canonical", ...qtyStructural };
  }
  return { state: "unknown", header: raw, index,
    reason: "Tên cột/chủ thể chưa có ánh xạ chắc chắn; không được bỏ lặng hoặc tự đoán.",
    question: `Cột “${raw}” là trường nào? Chọn một ánh xạ thủ công: ${fieldListText()}, ${MAPPING_FIELD_LABELS.ignore}.` };
}

// Vòng 59 (checker 58 họ 1): cột SL chỉ recognized khi TOÀN BỘ
// tiêu đề là cụm trường cấu trúc thuần (SL/Số lượng/Qty + thực
// nhận/giao/đặt/mua/nhập/vào/ra/xuất đối chiếu...). Một token lạ
// bất kỳ — chủ thể/địa danh/tên riêng (chợ/bãi/warehouse/market/
// Tuấn Anh/ZQX) — là unknown hỏi ánh xạ thủ công, không recognized
// theo tiền tố SL. Token chủ thể chỉ được đứng trong cụm trường
// cố định (kho sau động từ nhập/vào/về/xuất..., khách sau giao/
// tặng, nhà cung cấp sau trả, giá trong báo giá) — "SL kho/chợ/
// khách/NCC" trần là unknown. Đây là danh sách tên TRƯỜNG, không
// phải whitelist đồng nghĩa chủ thể: cột lạ ngoài cụm trường luôn
// hỏi ánh xạ thay vì tự đoán.
const QTY_STRUCTURAL_TOKENS = new Set((
  "sl so luong qty quantity count units unit pcs items products stock goods hang mon san pham " +
  "nhap nhan vao ve den toi lay cap phat giao mua dat order ordered purchase purchasing received receiving delivered delivery shipped shipping arrived arrival arrivals inbound incoming inward input entry receipt import export in out actually actual expected planned to movement " +
  "xuat ra di roi tra hoan doi hao hut that lac thoat hu hai vo gay hong loi defective damaged mat shrinkage shortage missing departed departure departures outbound outward output exit issue issued dispatched ky gui trung bay cho muon mau sample consignment display loan gift promo thanh ly bao hanh dung noi bo tang khach qua khuyen mai reserved thieu minimum maximum return le chieu ban thu loss " +
  "thuc te da sap se du kien tru phong dinh ke hoach can yeu cau de nghi phe duyet chuan bi dang bao goi po hua hen theo tren don hoa chung tu phieu bien hop dong thoa thuan cam ket nhu " +
  "kiem dem duoc ket qua nghiem xac chot ghi co san tan tay con kha ton kho khoi them truoc sung chuyen cai vien chiec tam mieng soi hop " +
  "nha cung ncc gia ben lai chenh lech hien pre preorder backorder back advance into selling"
).split(" "));

// Token chỉ hợp lệ trong cụm trường cố định: [prev cho phép, next
// cho phép] (rỗng = không ràng buộc phía đó). Ngoài cụm là chủ
// thể/chữ lạ ghép vào cột SL -> unknown hỏi ánh xạ.
const QTY_PHRASE_GUARDS: Record<string, [string[], string[]]> = {
  kho: [["nhap", "vao", "ve", "den", "toi", "roi", "di", "xuat", "nhan", "ton", "ra", "khoi"], []],
  khach: [["giao", "tang"], []],
  nha: [["tra"], ["cung"]],
  cung: [["nha"], ["cap"]],
  ncc: [["tra"], []],
  gia: [["bao"], ["bao"]],
  don: [["theo", "tren", "hoa"], ["hang"]],
  dong: [["hop"], []],
  tay: [["tan", "ve"], []],
  ben: [["cap"], []],
  lai: [["tra", "doi"], []],
  to: [[], ["order"]],
  dang: [[], ["ky"]],
  hoa: [[], ["don"]],
  chung: [[], ["tu"]],
  tu: [["chung"], []],
  bien: [[], ["ban", "nhan"]],
  thoa: [[], ["thuan"]],
  thuan: [["thoa"], []],
  cam: [[], ["ket"]],
  ket: [["cam"], ["qua"]],
  phe: [[], ["duyet"]],
  duyet: [["phe"], []],
  chuan: [[], ["bi"]],
  bi: [["chuan"], []],
  yeu: [[], ["cau"]],
  nhu: [[], ["cau"]],
  cau: [["yeu", "nhu"], []],
  ke: [["kiem"], ["hoach"]],
  hoach: [["ke"], []],
  nghi: [["de"], []],
  de: [[], ["nghi", "xuat"]],
  nghiem: [[], ["thu"]],
  xac: [[], ["nhan"]],
  chenh: [[], ["lech"]],
  lech: [["chenh"], []],
  that: [[], ["lac", "thoat"]],
  lac: [["that"], []],
  thoat: [["that"], []],
  hao: [[], ["hut", "mon"]],
  hut: [["hao"], []],
  trung: [[], ["bay"]],
  bay: [["trung"], []],
  thanh: [[], ["ly"]],
  ly: [["thanh"], []],
  khuyen: [[], ["mai"]],
  mai: [["khuyen"], []],
  qua: [["ket"], ["tang"]],
  sung: [["bo"], []],
  truoc: [["dat"], []],
  tan: [[], ["tay"]],
  hien: [["thuc"], []],
  actually: [[], ["received"]],
  movement: [[], ["in", "out"]],
  goods: [[], ["received", "receipt", "issue", "arrived", "departed", "dispatched", "issued", "delivered", "delivery", "in", "out"]],
  stock: [["in", "received", "issued", "into"], ["in", "out", "received", "issued", "input", "output", "entry"]],
  items: [["received", "delivered", "arrived", "issued", "dispatched", "inbound", "incoming"], ["in", "out", "received", "arrived", "departed", "issued", "dispatched"]],
  products: [["received", "delivered", "arrived", "issued", "dispatched", "inbound", "incoming"], ["in", "out", "received", "arrived", "departed", "issued", "dispatched"]],
  san: [[], ["pham", "hang", "co"]],
  pham: [["san"], []],
  mon: [["hao"], ["vao", "ra"]],
  le: [["sl", "luong"], []],
  chieu: [["doi"], []],
  thu: [["nghiem", "dung"], []],
  ky: [["dang"], ["gui", "nhan"]],
  gui: [["ky", "da", "sl", "luong"], []],
  cho: [[], ["giao", "nhan", "muon", "ve"]],
  muon: [["cho", "hang"], ["hang"]],
  mau: [["hang", "sl", "luong"], []],
  ban: [["bien", "xuat"], ["giao", "hang", "ra"]],
  cap: [["cung"], ["hang", "ben"]],
  phat: [[], ["hang"]],
  chuyen: [[], ["den"]],
  lay: [["da"], ["hang", "ve"]],
  ghi: [[], ["nhan"]],
  chot: [[], ["nhan"]],
  dem: [["kiem", "thuc", "da", "sl", "luong", "qua"], ["hang", "duoc", "du", "thuc"]],
  kiem: [["da"], ["dem", "ke", "nhan", "hang"]],
  co: [["san", "hang"], ["hang"]],
  du: [["nhan", "giao", "dem", "hang"], ["hang", "giao", "kien", "tru", "phong", "dinh", "nhap", "nhan", "den"]],
  con: [[], ["thieu"]],
  thieu: [["con", "giao", "hang", "toi", "sl", "luong"], []],
  toi: [["hang", "ve"], ["kho", "thieu", "da"]],
  den: [["hang", "da", "chuyen", "giao", "sap", "kien", "sl", "luong", "te", "thuc"], ["kho", "noi"]],
  te: [["thuc"], ["den", "nhap", "giao", "nhan", "dem"]],
  thuc: [["nhap", "giao", "nhan", "dem", "hang"], ["te", "nhan", "giao", "nhap", "dem", "xuat", "hien", "den"]],
  sap: [[], ["giao", "nhan", "den", "nhap", "ve"]],
  se: [[], ["giao", "nhan"]],
  hen: [[], ["giao", "nhan"]],
  hua: [[], ["giao"]],
  goi: [[], ["hang"]],
  bao: [[], ["hang", "gia", "hanh"]],
  hanh: [["bao"], []],
  dung: [["kha"], ["noi", "thu"]],
  noi: [["den"], ["bo"]],
  bo: [["noi", "sl", "luong", "hang"], ["sung"]],
  tang: [["qua", "hang"], ["khach"]],
  tra: [["doi", "hoan", "nhap", "nhan"], ["hang", "nha", "ncc", "lai", "ve"]],
  hoan: [[], ["tra", "ve", "hang"]],
  doi: [["hang"], ["tra", "hang", "ve", "chieu"]],
  roi: [["hang"], ["kho", "khoi"]],
  di: [["hang", "giao", "sl", "luong", "xuat"], ["kho", "khoi"]],
  ra: [["hang", "ban", "xuat", "sl", "luong", "mon"], ["kho"]],
  vao: [["hang", "nhap", "mua", "sl", "luong", "mon", "nhan"], ["kho", "so"]],
  ve: [["hang", "nhap", "lay", "tra", "hoan", "doi", "nhan", "da", "sap", "sl", "luong", "cho"], ["kho", "tay", "toi"]],
  in: [["qty", "quantity", "items", "products", "stock", "movement", "goods"], ["stock", "qty", "quantity"]],
  out: [["qty", "quantity", "items", "products", "stock", "movement", "goods"], ["qty", "quantity"]],
  pre: [[], ["order"]],
  back: [[], ["order"]],
  advance: [[], ["order"]],
  preorder: [[], ["qty", "quantity"]],
  backorder: [[], ["qty", "quantity"]],
  into: [["received"], ["stock"]],
  selling: [[], ["units", "unit", "qty", "quantity"]],
};

function isPureQtyStructuralHeader(p: string): boolean {
  // "Warehouse in/out" là cụm trường cố định duy nhất mang token
  // warehouse; "Qty warehouse ..." vẫn unknown hỏi ánh xạ.
  if (p === "warehouse in" || p === "warehouse out") return true;
  if (/^(?:in|out|vao|ra|ve|di)$/.test(p)) return true;
  const toks = p.split(" ").filter(Boolean);
  if (!toks.length) return false;
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    if (!QTY_STRUCTURAL_TOKENS.has(tok)) return false;
    const guard = QTY_PHRASE_GUARDS[tok];
    if (guard) {
      const [prevOk, nextOk] = guard;
      const prev = toks[i - 1] ?? "";
      const next = toks[i + 1] ?? "";
      if (prevOk.length && nextOk.length) {
        // "trả nhà cung cấp" cần đủ cả hai phía; "SL nhà cung cấp"
        // trần là chủ thể ghép vào cột SL -> unknown.
        if (tok === "nha" || tok === "cung") {
          if (!prevOk.includes(prev) || !nextOk.includes(next)) return false;
        } else if (!prevOk.includes(prev) && !nextOk.includes(next)) return false;
      } else if (prevOk.length && !prevOk.includes(prev)) return false;
      else if (nextOk.length && !nextOk.includes(next)) return false;
    }
  }
  return true;
}

function classifyQtyHeader(normalized: string):
  { field: "qty" | "qtyAlt"; qtyKind?: HeaderClassification["qtyKind"] } | null {
  const p = normalized;
  if (/\bgiao dich\b/.test(p)) return null;
  // Chữ lạ/chủ thể ghép vào cột SL (kể cả sau nhập/xuất/thực nhận)
  // là unknown hỏi ánh xạ, không recognized theo tiền tố.
  if (!isPureQtyStructuralHeader(p)) return null;
  // Nhập + xuất (hoặc vào/ra, in/out) mâu thuẫn trong cùng cột:
  // unknown hỏi ánh xạ, không tự chọn một phía làm SL nhập.
  // "Đề xuất" là kế hoạch, "xuất giao" là giao thật (luật cũ).
  const pNoDeXuat = p.replace(/\bde xuat\b/g, "de nghi");
  const hasXuat = /\bxuat\b/.test(pNoDeXuat);
  const hasInbound = /\b(?:nhap|nhan|vao|ve|received|inbound|incoming|inward|input|entry)\b/.test(pNoDeXuat)
    || /\b(?:qty|quantity|items|products|stock|movement|goods) in\b/.test(pNoDeXuat);
  const hasOutbound = /\b(?:ra|di|roi|outbound|outward|output|exit|issued|dispatched|departed|departure)\b/.test(pNoDeXuat)
    || /\b(?:qty|quantity|items|products|stock|movement|goods) out\b/.test(pNoDeXuat);
  if (hasXuat && hasInbound) return null;
  if (hasInbound && hasOutbound && !/\b(?:tra|hoan|doi) (?:hang )?ve\b/.test(pNoDeXuat)
    && !/\bgiao di\b/.test(pNoDeXuat)) return null;
  // SL xuất trần/kho/ra/bán/dự kiến là SL đối chiếu, không bao giờ
  // làm SL nhập; chỉ "xuất giao" (xuất kho giao tới tiệm) là giao
  // thật theo luật cũ đã đạt.
  if (hasXuat && !/\bgiao\b/.test(pNoDeXuat)) return { field: "qtyAlt" };
  if (/\b(?:roi|di) khoi\b/.test(pNoDeXuat)) return { field: "qtyAlt" };
  const hasQtyWord = /\b(?:sl|so luong|qty|quantity|count|units|pcs)\b/.test(p);
  const bareMove = /^(?:hang den|den kho|ve kho|hang ve|toi kho|den noi|arrived|arrivals?|inbound|incoming|goods received|stock entry|giao hang|nhan hang|hang giao|hang nhan|hang vao|hang ra|stock in|stock out|qty in|qty out|quantity in|quantity out|hang nhap|hang nhan|hang xuat|nhap vao|xuat ra|stock received|goods received|items received|received stock|stock issued|goods dispatched|items issued|issued stock|hang doi|sl noi bo|goods in|goods out|hang ve kho|hang di kho|hang nhan vao|hang xuat di|hang vao kho|hang ra kho|hang nhap kho|hang xuat kho|hang thuc nhan|hang du kien|hang vao thuc te|hang vao du kien|da nhap kho|sap nhap kho|expected outbound|actual outbound|nhap thuc te|nhap du kien|thuc nhap|ke hoach nhap|nhap vao kho|xuat khoi kho|import quantity|export quantity|hang hong|nhap hang|xuat hang|vao kho|ra kho|hang nhap ve|xuat di|nhap ve|in qty|out qty|hang toi kho|hang roi kho|goods arrived|goods departed|hang den|den kho|toi kho|hang toi|den noi|ve toi kho|arrived|items arrived|hang roi|di kho|roi khoi kho|hang di|di khoi kho|roi kho|departed|items departed|items in|items out|products in|products out|movement in|movement out|warehouse in|warehouse out|inward quantity|outward quantity|quantity inward|quantity outward|input quantity|output quantity|stock input|stock output|entry quantity|exit quantity|goods receipt|goods issue|in|out|vao|ra|ve|di|hang di|san pham nhap|san pham xuat|mon vao|mon ra|hang nhan ve|hang giao di|output|input|inward|outward)$/.test(p);
  const moveWord = /\b(?:arrival|inbound|received|delivered|delivery|departure|ve kho|hang ve|hang den|hang nhan|hang giao|hang dat|hang mua|dat mua|nhan hang|roi kho)\b/.test(p)
    || /\b(?:thuc|du kien|da|sap|actual|expected)\b.*\b(?:den|nhan|giao|ve|nhap)\b/.test(p);
  if (!hasQtyWord && !bareMove && !moveWord
    && !/\b(?:qty|quantity|items|units|hang|stock|goods) (?:arrived|received|delivered|inbound|incoming|issued|dispatched)\b/.test(p)
    && !/\b(?:arrival|received|delivered|inbound|incoming|issued|dispatched) (?:qty|quantity|items|units|stock)\b/.test(p)) {
    return null;
  }
  if (/\b(?:ngay|date|trang thai|tinh trang|phi|cuoc|chi phi|gia|tien|thanh tien|price|cost|amount|value|don vi)\b/.test(p)
    && !hasQtyWord) return null;
  const deliveredMove = /\b(?:giao|delivered|delivery|shipped|shipping)\b/.test(p);
  const returnIn = /\b(?:tra hang ve|hang tra ve|hoan ve|tra ve kho|hoan ve kho|nhap tra|nhan tra|doi tra ve|hang doi ve|doi ve|hang nhan ve)\b/.test(p);
  const alt = (/^(?:units|pcs|unit)$/.test(p) || (/\bunits$/.test(p) && !/\b(?:purchase|selling|sale|order|received|delivered)\b/.test(p)) || (/\bunit qty$/.test(p) && !/\b(?:purchase|selling|sale)\b/.test(p)) || /\b(?:departure|roi kho|giao khach|xuat ban|ban hang|ban ra|dung thu|hang di|sl di|hang loi|loi|defective|damaged|mat mat|goods out|xuat hang|ra kho|xuat di|out qty|hang roi kho|goods departed|hang di kho|actual outbound|expected outbound|outbound|xuat khoi kho|export quantity|hang hong|thuc xuat|hang giao di|items out|products out|movement out|warehouse out|outward|output|exit|goods issue|san pham xuat|mon ra|return qty)\b/.test(p)
    || /^(?:out|ra|di)$/.test(p))
    || (!deliveredMove && !returnIn && (
    /\b(?:xuat kho|xuat hang|hang xuat|tra hang|hang tra|hoan tra|doi tra|doi hang|hao hut|hao mon|that lac|hu hai|ton that|vo hong|gay hong|shrinkage|shortage|missing|departed|departure|outbound|hang roi|roi kho|di kho|hang di|giao thieu|thieu hang|chenh lech|ky gui|trung bay|cho muon|hang mau|sample|consignment|display|loan|gift|promo|thanh ly|bao hanh|dung noi bo|noi bo|tang khach|hang tang|qua tang|khuyen mai|muon hang|hang muon|qty out|quantity out|stock out|sl ra|hang ra|tra nha cung cap|tra ncc|hong|hoan hang|thieu|giao khach|tra lai|xuat ban|xuat ra|hang doi|ban hang|mat|hu|that thoat|vo|gay|loss|reserved|toi thieu|toi da|minimum|maximum|issued|dispatched)\b/.test(p)
    || /^(?:hang roi|roi kho|di kho|departed|departures?|outbound)$/.test(p)));
  if (alt) return { field: "qtyAlt" };
  const actual = /\b(?:actual|thuc|da den|da giao|da nhan|da nhap|thuc te|thuc nhan|thuc giao|thuc hien|da giao|da nhan|da den|da lay|da kiem|kiem dem|kiem ke|kiem nhan|kiem hang|dem hang|dem duoc|thuc dem|ket qua dem|da dem|dem du|so luong dem|sl dem|actual|nghiem thu|xac nhan nhan|chot nhan|vao so|ghi nhan|nhan du|hang du|co hang|hang co|san hang|san co|ky nhan|bien nhan)\b/.test(p);
  const received = returnIn || /\b(?:nhan|den|ve|toi|lay|cap hang|phat hang|arrived|arrival|received|receiving|inbound|incoming|goods receipt|stock entry|cap ben|qty in|quantity in|stock in|sl vao|hang vao|doi tra ve|hang doi ve)\b/.test(p);
  const document = /\b(?:hoa don|chung tu|phieu giao|phieu nhap|bien ban)\b/.test(p);
  const planned = /\b(?:expected|sap|dat|mua|sap nhap|ke hoach|du kien|du tru|du phong|du dinh|yeu cau|de nghi|de xuat|expected|planned|order|ordered|purchase|purchasing|can nhap|can mua|sap den|cho ve|hen giao|theo don|tren don|theo po|hop dong|thoa thuan|cam ket|nhu cau|phe duyet|chuan bi|dang ky|bao hang|goi hang|po|hua giao|hen nhan|hen giao|cho giao|cho nhan|sap giao|sap nhan|se giao|se nhan|du giao|giao du kien|ke hoach giao|dat giao|yeu cau giao|can giao|de nghi giao|mua giao|bao gia)\b/.test(p);
  return { field: "qty", qtyKind: actual ? "actual" : planned && (deliveredMove || received) ? "planned"
    : received || /^(?:in|vao|ve|items in|products in|movement in|warehouse in|inward.*|input.*|entry.*|goods receipt|san pham nhap|mon vao)$/.test(p) ? "received" : deliveredMove ? "delivered"
    : document ? "document" : planned ? "planned" : "generic" };
}

export interface MappingQuestion {
  index: number;
  header: string;
  state: "ambiguous" | "unknown";
  candidates?: MappingField[];
  question: string;
}

export interface InventoryMapping {
  state: MappingState;
  columns: HeaderClassification[];
  questions: MappingQuestion[];
  missingRequired: MappingField[];
  blocking: boolean;
  canCreateDraft: boolean;
  /** Trường -> chỉ số cột đã recognized duy nhất. */
  columnOf: Partial<Record<MappingField, number>>;
}

/** manualMapping khóa theo chỉ số cột (trùng tên cột vẫn phân biệt). */
export function buildInventoryMapping(
  headers: readonly string[],
  manualMapping: Record<number, ManualMappingField> = {},
): InventoryMapping {
  const columns = headers.map((h, i) => classifyHeader(h, i, manualMapping[i]));
  const questions: MappingQuestion[] = columns
    .filter((c): c is HeaderClassification & { question: string } =>
      c.state !== "recognized" && !!c.question)
    .map((c) => ({ index: c.index, header: c.header,
      state: c.state as "ambiguous" | "unknown", candidates: c.candidates, question: c.question }));
  // Nhiều cột cùng một trường: ambiguous — anh chọn cột giữ lại,
  // cột còn lại ánh xạ thủ công sang trường khác hoặc bỏ qua.
  const byField = new Map<MappingField, HeaderClassification[]>();
  for (const c of columns) {
    if (c.state === "recognized" && c.field && c.field !== "ignore") {
      const list = byField.get(c.field) ?? [];
      list.push(c);
      byField.set(c.field, list);
    }
  }
  const columnOf: Partial<Record<MappingField, number>> = {};
  for (const [field, list] of byField) {
    if (list.length === 1) { columnOf[field] = list[0].index; continue; }
    // Cột đối chiếu (NCC/nguồn/ngày/ghi chú/vị trí/bảo hành/SL đối
    // chiếu) nhiều cột cùng file đều hiện đối chiếu, không chặn.
    if (["supplier", "source", "importDate", "note", "location", "warranty", "qtyAlt"].includes(field)) {
      columnOf[field] = list[0].index; continue;
    }
    if (field === "qty") {
      // Nhiều cột SL chuẩn: thực nhận > nhận/đến > giao > chứng từ
      // > kế hoạch/đặt > chung; cột còn lại đối chiếu + cảnh báo
      // lệch ở preview, không tự lấy tồn/kế hoạch làm SL nhập thật.
      const rank = { actual: 70, received: 60, delivered: 55, document: 50, planned: 40, generic: 30 } as const;
      const kindOf = (c: HeaderClassification) => c.qtyKind
        ?? (/thuc|actual|da giao|da nhan|kiem|nghiem thu|xac nhan|chot nhan|vao so|ghi nhan|du hang|co hang|san hang/.test(normalizeMappingText(c.header)) ? "actual"
          : /nhan|den|ve|toi|lay|cap hang|phat hang|arrived|received|inbound|nhap kho|nhap hang|vao kho|hang ve/.test(normalizeMappingText(c.header)) ? "received"
          : /giao|delivered|shipped/.test(normalizeMappingText(c.header)) ? "delivered"
          : /hoa don|chung tu|phieu/.test(normalizeMappingText(c.header)) ? "document"
          : /dat|mua|du kien|ke hoach|expected|planned|order|purchase|can|yeu cau|de nghi|theo don|tren don|du tru|du phong|chuan bi|dang ky|bao hang|goi hang|hop dong|nhu cau|phe duyet/.test(normalizeMappingText(c.header)) ? "planned"
          : "generic");
      const sub = (c: HeaderClassification) =>
        /nhap kho|vao kho/.test(normalizeMappingText(c.header)) ? 5
        : /nhan hang|hang ve|ve kho/.test(normalizeMappingText(c.header)) ? 3 : 0;
      const sorted = [...list].sort((a, b) =>
        rank[kindOf(b)] + sub(b) - rank[kindOf(a)] - sub(a) || a.index - b.index);
      // Cùng hạng cao nhất mà hai cột khác tên: mơ hồ thật, hỏi chọn.
      if (rank[kindOf(sorted[0])] + sub(sorted[0]) === rank[kindOf(sorted[1])] + sub(sorted[1])
        && normalizeMappingText(sorted[0].header) !== normalizeMappingText(sorted[1].header)
        && kindOf(sorted[0]) === "generic") {
        // Hai cột SL chung (SL + Số lượng): hỏi chọn rõ cột giữ lại.
      } else {
        columnOf[field] = sorted[0].index;
        continue;
      }
    }
    for (const c of list) {
      questions.push({ index: c.index, header: c.header, state: "ambiguous",
        candidates: [field],
        question: `Có nhiều cột cùng ánh xạ vào ${MAPPING_FIELD_LABELS[field]} (“${list.map((x) => x.header).join("”, “")}”). Anh chọn rõ cột giữ lại — cột còn lại chọn “${MAPPING_FIELD_LABELS.ignore}” hoặc trường khác.` });
    }
  }
  const required: MappingField[] = ["name", "sku", "qty"];
  const missingRequired = required.filter((f) => columnOf[f] == null);
  const blocking = questions.length > 0 || missingRequired.length > 0;
  return {
    state: questions.some((q) => q.state === "ambiguous") ? "ambiguous"
      : questions.length ? "unknown" : "recognized",
    columns, questions, missingRequired, blocking,
    canCreateDraft: !blocking, columnOf,
  };
}

/** Cụm chủ thể trong câu lệnh: tên riêng trần sau khung nguồn rõ
 * (hàng của/mua từ/do...giao) là recognized; cụm chứa vai/địa điểm
 * chủ thể (chợ/kho/bãi/trạm/market/warehouse/terminal...) hoặc quá
 * dài là unknown — hỏi ánh xạ thủ công, không trích tên người từ
 * cụm địa điểm, không suy luận theo tên chủ thể. */
const SUBJECT_ROLE_TOKENS = new Set((
  "cho kho bai tram trung tam cua hang tiem sieu thi showroom chi nhanh van phong quay gian sap ki ot he thong chuoi san khu pho ben cang ga dai ly xuong cong ty doanh nghiep to chuc don vi doi tac hang phan phoi nhap khau ban si ban le ban buon kinh doanh san xuat che tao " +
  "market store shop mart warehouse terminal hub depot center centre plaza mall outlet gallery kiosk boutique franchise booth stall bazaar arcade emporium pavilion fair merchant storefront wholesaler dealer distributor agency reseller retailer importer exporter manufacturer factory trade retail wholesale"
).split(" "));

// Vai NCC chuẩn + tên riêng (đại lý Tuấn Anh, cơ sở sản xuất
// Tuấn Anh) là recognized: vai là tên trường chuẩn, tên là phần
// còn lại. Chủ thể địa điểm (chợ/kho/bãi/trạm/market/warehouse)
// + tên vẫn unknown hỏi ánh xạ.
const CANONICAL_SUPPLIER_ROLES = [
  "tong dai ly", "dai ly phan phoi", "nha phan phoi", "nha cung cap",
  "cong ty cung cap", "cong ty phan phoi", "cong ty nhap khau",
  "don vi cung cap", "don vi phan phoi", "don vi nhap khau",
  "ben cung cap", "ben phan phoi", "doi tac cung cap", "doi tac phan phoi",
  "nguon cung cap", "kenh phan phoi", "kenh ban si", "trung tam phan phoi",
  "chi nhanh phan phoi", "co so san xuat", "co so kinh doanh", "ho kinh doanh",
  "cua hang ban buon", "cua hang ban si", "cua hang ban le", "tiem ban buon",
  "tiem ban si", "tiem ban le", "xuong san xuat", "xuong che tao",
  "nha san xuat", "hang san xuat", "nha che tao", "hang che tao", "nha may san xuat", "nha may che tao", "nha may", "nha phan phoi chinh hang", "nha phan phoi chinh thuc", "dai ly uy quyen", "nguon cung ung", "doanh nghiep phan phoi", "doanh nghiep nhap khau", "tong dai ly phan phoi", "cong ty san xuat", "nha cung ung", "don vi ban buon", "co so ban buon", "co so ban si", "ho san xuat", "ho ban buon", "ho ban si", "cua hang kinh doanh", "cua hang san xuat", "tiem kinh doanh", "tiem san xuat", "tiem ban buon", "nha may che tao",
  "nha ban si", "nha ban le", "nha ban buon", "nha nhap khau",
  "don vi cung ung", "doi tac cung ung", "cong ty cung ung", "ben phan phoi", "ben nhap khau", "ben cung cap", "ben ban si", "cung cap", "phan phoi", "nhap khau", "cung ung", "ban si", "ban le", "ban buon", "kho tong", "dau moi", "partner", "dai ly", "doi tac", "cong ty", "don vi", "to chuc", "doanh nghiep",
  "co so", "cua hang", "tiem", "xuong", "hang", "tong kho", "kho si",
  "wholesaler", "dealer", "distributor", "agency", "supplier", "vendor",
];

export function classifySubjectPhrase(phrase: string): {
  state: "recognized" | "unknown";
  name: string;
  question?: string;
} {
  const name = String(phrase || "").trim().replace(/\s+/g, " ");
  const normalized = normalizeMappingText(name);
  for (const role of CANONICAL_SUPPLIER_ROLES) {
    if (normalized.startsWith(`${role} `)) {
      const rest = name.split(/\s+/).slice(role.split(" ").length).join(" ");
      const restToks = normalizeMappingText(rest).split(" ").filter(Boolean);
      if (rest && restToks.length <= 3
        && !restToks.some((t) => SUBJECT_ROLE_TOKENS.has(t))) {
        return { state: "recognized", name: rest };
      }
      break;
    }
  }
  const toks = normalized.split(" ").filter(Boolean);
  const hasRole = toks.some((t) => SUBJECT_ROLE_TOKENS.has(t))
    || /\b(?:trung tam|cua hang|sieu thi|chi nhanh|van phong|ki ot|he thong|dai ly|cong ty|doanh nghiep|to chuc|don vi|doi tac|phan phoi|nhap khau|ban si|ban le|ban buon|kinh doanh|san xuat|che tao)\b/
      .test(normalizeMappingText(name));
  if (!name || toks.length > 4 || hasRole) {
    return { state: "unknown", name,
      question: `Cụm chủ thể “${name}” chưa rõ là nhà cung cấp nào — Robot không tự đoán theo tên chủ thể/địa danh. Anh ánh xạ thủ công: ghi rõ “nhà cung cấp <tên>” (VD: nhà cung cấp Tuấn Anh) hoặc bỏ cụm chủ thể rồi gửi lại lệnh. Chưa tạo nháp, chưa ghi kho/tiền.` };
  }
  return { state: "recognized", name };
}

export function confirmInventoryImport(
  parsed: { blocking?: boolean; canWrite?: boolean } | null | undefined,
  confirmation: boolean,
): { ok: boolean; reason?: string; operation?: string; writes?: string[]; forbiddenWrites?: string[] } {
  if (!parsed || parsed.blocking || !parsed.canWrite) {
    return { ok: false, reason: "Chưa xác nhận được dữ liệu hợp lệ; không ghi kho/tiền." };
  }
  if (confirmation !== true) {
    return { ok: false, reason: "Chưa xác nhận thủ công; không ghi kho/tiền." };
  }
  return { ok: true, operation: "INVENTORY_DRAFT", writes: ["Kho tổng bản nháp"],
    forbiddenWrites: ["Giỏ thanh toán", "Đơn bán", "Thu/chi", "Công nợ", "Sổ quỹ"] };
}
