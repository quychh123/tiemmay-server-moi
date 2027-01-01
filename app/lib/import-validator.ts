// Validator nhập kho DÙNG CHUNG một bộ cho cả 3 đường (spec anh
// chốt 30/12 tối: demo và app chính không dùng hai bộ parser khác
// nhau): nhập kho bằng câu lệnh Robot, bằng file Excel, và nhập
// trực tiếp tại form Kho. Chỉ kiểm tra + lập bản xem trước 9 cột;
// không ghi kho/tiền/quỹ/đơn/nợ — chỉ khi anh bấm "Xác nhận nhập
// kho" app chính mới cập nhật Kho tổng.
//
// Trạng thái kiểm tra:
// - Xanh: nhận diện đủ, SKU hợp lệ, số lượng + giá gốc hợp lệ.
// - Vàng: thiếu Giá khách nhưng vẫn cho nhập kho (không chặn);
//   giá vốn/giá khách mới khác giá đang lưu cũng vàng để anh kiểm
//   tra, cảnh báo nói rõ xác nhận sẽ giữ giá đang lưu hay áp giá mới.
// - Đỏ: thiếu Hàng hóa (kể cả SKU đã có), thiếu SKU không thể đối
//   chiếu, số lượng 0/âm, giá gốc sai/thiếu ở hàng hóa thường,
//   nhóm ghi lệch nhóm thật của SKU đã có, dữ liệu không đọc được.
// Dịch vụ giá gốc 0 là vốn thật hợp lệ (vệ sinh máy vốn 0): trống
// hoặc ghi rõ 0 đều không đỏ; hàng hóa thường thiếu/trống/0 giá gốc
// vẫn đỏ theo spec. Giá gốc âm đỏ mọi nhóm.
import { formatVnd, PRODUCT_KIND_LABELS, type Product, type ProductKind } from "@/shared/money-engine";

export type ImportCheckStatus = "green" | "yellow" | "red";

export interface ImportRowInput {
  name: string;
  /** Nhóm ghi trong file/câu lệnh (Excel); kind suy từ nhóm nếu có. */
  group?: string;
  kind?: ProductKind | null;
  sku?: string;
  /** IMEI máy ghi riêng (cột IMEI Excel/form Kho/câu lệnh): ghi
   * rõ mà không phải 15 số là lỗi dữ liệu thật, đỏ chặn — cấm
   * lặng nhập máy IMEI rác "12345" vào kho. Trống = chưa ghi. */
  imei?: string;
  /** Mọi IMEI của cùng một máy (Excel cột IMEI 1 + IMEI 2): kiểm
   * định dạng/trùng máy cũ cho TỪNG IMEI qua validator chung —
   * IMEI 2 trùng máy khác/dòng khác không lặng plan 2 máy. */
  imeis?: string[];
  existingId?: string | null;
  /** Số lượng nhập; null = chưa ghi/không đọc được. */
  importQty: number | null;
  cost: number | null;
  price: number | null;
  /** Form Kho/câu lệnh món mới: SKU sẽ tự sinh khi lưu nên thiếu
   * SKU chỉ vàng; file Excel thiếu SKU là đỏ (không đối chiếu). */
  skuAutoGenerate?: boolean;
  /** Excel: SKU đã có thì xác nhận mặc định GIỮ giá gốc/giá khách
   * đang lưu, chỉ áp giá trong file khi bật Cập nhật giá hoặc sửa
   * giá trong preview — cảnh báo phải nói rõ, không lặng giữ/bỏ
   * giá. Câu lệnh/form Kho: giá ghi trong bản nháp là giá sẽ áp
   * khi xác nhận. */
  keepExistingPriceUnlessUpdate?: boolean;
  /** Ô file có ghi chữ nhưng không đọc được thành số (Giá gốc/
   * Giá khách/SL ghi "abc"): dữ liệu sai định dạng là ĐỎ, phân
   * biệt với trống thật (thiếu) — cấm lặng thay giá cũ/trống.
   * Giá trị là nguyên văn ô ghi để báo rõ dòng nào sai. */
  costUnreadable?: string;
  priceUnreadable?: string;
  qtyUnreadable?: string;
  /** Tên gốc người ghi (câu lệnh Robot khớp món đã có theo catalog
   * nên name là tên thật của SKU): chỉ dùng đối chiếu biến thể
   * clone/zin/lô với SKU thật, không xét lệch tên đầy đủ bằng bộ
   * đồng nghĩa hẹp hơn catalog Robot (phím nguồn/nút nguồn...). */
  variantName?: string;
}

export interface ValidatedImportRow {
  name: string;
  group: string;
  kind: ProductKind | null;
  sku: string;
  imei: string;
  /** Mọi IMEI hợp lệ của máy (IMEI 1 + IMEI 2) để đối chiếu trùng
   * chéo giữa các dòng file; imei là IMEI đầu tiên. */
  imeis: string[];
  existingId: string | null;
  isNew: boolean;
  currentQty: number;
  importQty: number;
  afterQty: number;
  cost: number | null;
  price: number | null;
  checkStatus: ImportCheckStatus;
  errors: string[];
  warnings: string[];
  priceFromExisting: boolean;
  costFromExisting: boolean;
  priceDiff: boolean;
  costDiff: boolean;
  /** Nhóm ghi trong file/câu lệnh lệch nhóm thật của SKU đã có. */
  groupMismatch: boolean;
  /** Tên ghi lệch tên/model thật của SKU đã có. */
  nameMismatch: boolean;
}

export const IMPORT_PRICE_WARNING = "Thiếu giá khách — vẫn có thể nhập kho";
export const IMPORT_DRAFT_LABEL = "Nhập kho tổng → Bản nháp kho";

const NO_STOCK_KINDS: ProductKind[] = ["cuong_luc", "sim", "dich_vu"];

/** Chuẩn hóa mã SKU/IMEI trước đối chiếu: bỏ khoảng trắng/dấu
 * ngăn cách ("3500 0000 0000 099" ≡ "350000000000099",
 * "PIN IPXS" ≡ "PIN-IPXS") — trùng IMEI không bypass bằng định
 * dạng ghi khác nhau ở bất kỳ đường nào. */
export const normalizeImportCode = (v: string) =>
  String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function findImportExisting(
  products: readonly Product[],
  input: Pick<ImportRowInput, "sku" | "existingId">,
): Product | null {
  if (input.existingId) {
    const byId = products.find((p) => p.id === input.existingId);
    if (byId) return byId;
  }
  const sku = normalizeImportCode(String(input.sku || ""));
  if (!sku) return null;
  return products.find(
    (p) => normalizeImportCode(p.sku || "") === sku
      || normalizeImportCode(p.imei || "") === sku,
  ) ?? null;
}

const plainName = (s: string) =>
  String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase();

/** Hãng điện thoại + mã hãng trong SKU kho thật (PIN-SSA04 =
 * Samsung A04, PIN-OPA16 = Oppo A16, MH-XMNOTE13 = Xiaomi/Redmi
 * Note 13): món tên ngắn chỉ ghi model ("A04", ô model/brand
 * trống) vẫn suy được hãng/model từ chính dữ liệu món (tên/model/
 * brand/SKU) để câu lệnh ghi đầy đủ hãng ("pin Samsung A04") khớp
 * đúng SKU đã có, không tự sinh trùng — cùng gốc pin iPhone XS
 * tên ngắn, tổng quát mọi hãng. Một implementation dùng chung
 * validator (lệch tên/hãng) + Robot (khớp catalog/phiếu). */
export const BRAND_TOKEN_CANON: Record<string, string> = {
  iphone: "iphone", ip: "iphone", apple: "iphone",
  samsung: "samsung", galaxy: "samsung",
  xiaomi: "xiaomi", redmi: "xiaomi", poco: "xiaomi", mi: "xiaomi",
  oppo: "oppo", vivo: "vivo", realme: "realme", huawei: "huawei",
  honor: "honor", nokia: "nokia", tecno: "tecno", infinix: "infinix",
  oneplus: "oneplus", google: "google", pixel: "google",
  motorola: "motorola", moto: "motorola", nothing: "nothing",
  iqoo: "iqoo", asus: "asus", sony: "sony", lg: "lg", htc: "htc",
  zte: "zte", nubia: "nubia", lenovo: "lenovo", meizu: "meizu",
  itel: "itel", vsmart: "vsmart", bphone: "bphone", bkav: "bphone",
  sharp: "sharp", hmd: "hmd", vertu: "vertu", redmagic: "redmagic",
  blackshark: "blackshark", masstel: "masstel", mobell: "mobell",
  wiko: "wiko", cmf: "cmf", rog: "rog", tcl: "tcl", fairphone: "fairphone",
  alcatel: "alcatel", coolpad: "coolpad", gionee: "gionee",
  micromax: "micromax", lava: "lava", blu: "blu", ulefone: "ulefone",
  doogee: "doogee", blackview: "blackview", oukitel: "oukitel",
  cubot: "cubot", umidigi: "umidigi", leeco: "leeco", razer: "razer",
};
/** Hãng con thật -> hãng mẹ khách vẫn gọi kèm (ZTE Nubia
 * RedMagic, Vivo iQOO, Nothing CMF, Asus ROG, Xiaomi Black
 * Shark, Lenovo Motorola, HMD Nokia): token hãng mẹ là token
 * của món hãng con, nhưng KHÔNG ngược lại — món hãng mẹ/dòng
 * riêng (Vivo V40, Oppo Nord, HMD Skyline) không nhận tên hãng
 * con/anh em (iQOO V40, Oppo Nord là OnePlus, Nokia Skyline
 * đều lệch). Honor/Realme/OnePlus đã tách hãng riêng, không
 * coi Huawei/Oppo là hãng mẹ để tránh lặng vào SKU lệch hãng. */
export const BRAND_ANCESTORS: Record<string, string[]> = {
  redmagic: ["nubia", "zte"],
  nubia: ["zte"],
  iqoo: ["vivo"],
  cmf: ["nothing"],
  rog: ["asus"],
  blackshark: ["xiaomi"],
  motorola: ["lenovo"],
  nokia: ["hmd"],
};
/** Tên hãng ghi trong câu/file có phải chính hãng của món hoặc
 * hãng mẹ của nó không (ZTE/Nubia cho RedMagic đạt, Samsung
 * cho Pixel/Reno không đạt). */
export function isBrandAncestorOrSelf(
  statedCanon: string | null | undefined,
  productBrand: string | null | undefined,
): boolean {
  if (!statedCanon || !productBrand) return false;
  return statedCanon === productBrand
    || (BRAND_ANCESTORS[productBrand] ?? []).includes(statedCanon);
}
/** Cặp hãng mẹ-con khách gọi kèm CẢ HAI tên (Oppo OnePlus Ace 5,
 * Huawei Honor Magic, Oppo Realme GT): hãng mẹ chỉ là token kèm
 * khi hãng con cũng được ghi rõ trong cùng câu/tên file — hãng
 * mẹ đứng một mình với model hãng con (Oppo Nord/Ace/13s, Huawei
 * Magic, Oppo GT) vẫn lệch hãng, không lặng vào SKU hãng con.
 * Các cặp đã là ancestor ở trên (ZTE Nubia, Vivo iQOO, HMD
 * Nokia...) hãng mẹ một mình đã là token của món; bảng này bổ
 * sung hãng đã tách riêng (OnePlus/Realme khỏi Oppo, Honor khỏi
 * Huawei) chỉ cho dạng ghi đủ chuỗi mẹ-con. */
export const BRAND_PAIR_PARENTS: Record<string, string[]> = {
  ...BRAND_ANCESTORS,
  oneplus: ["oppo"],
  realme: ["oppo"],
  honor: ["huawei"],
};
export function isBrandPairParent(
  statedCanon: string | null | undefined,
  productBrand: string | null | undefined,
): boolean {
  if (!statedCanon || !productBrand) return false;
  return (BRAND_PAIR_PARENTS[productBrand] ?? []).includes(statedCanon);
}
// Mã hãng ghi đầy đủ trong SKU suy thẳng từ bảng alias trên
// (PIN-ZTEA75 = ZTE A75, PIN-LGK... , PIN-HTCU...): hãng nào có
// tên gọi thật trong BRAND_TOKEN_CANON thì SKU ghi tên hãng đó
// đều đọc được, không liệt kê tay từng hãng rồi sót ZTE. Mã rút
// gọn 2 chữ theo quy ước kho (SS/XM/OP...) thêm riêng; mã rút gọn
// mơ hồ (RM = Redmi hay Realme) KHÔNG tự suy hãng.
const BRAND_SKU_CODES: Array<[string, string]> = ([
  ...Object.entries(BRAND_TOKEN_CANON)
    .map(([alias, canon]): [string, string] => [alias.toUpperCase(), canon]),
  ["SS", "samsung"], ["XM", "xiaomi"], ["OP", "oppo"], ["VV", "vivo"],
  ["HW", "huawei"], ["HN", "honor"], ["NK", "nokia"], ["TC", "tecno"],
  // Mã rút gọn quy ước kho vòng 18: RM=Realme (PIN-RMNOTE60 tên
  // "Note 60" — câu "Realme Note 60" từng tự sinh trùng, "Xiaomi
  // Note 60" lệch hãng vẫn không khớp), IF=Infinix, IQ=iQOO.
  ["RM", "realme"], ["IF", "infinix"], ["IQ", "iqoo"],
] as Array<[string, string]>).sort((a, b) => b[0].length - a[0].length);
/** Mọi tên gọi của một hãng là token của món thuộc hãng đó:
 * Xiaomi ≡ Redmi ≡ POCO ≡ Mi (dòng con khách gọi thật), Samsung
 * ≡ Galaxy, Google ≡ Pixel, Motorola ≡ Moto, iPhone ≡ Apple.
 * Suy từ chính hãng của món (tên/model/brand/SKU), không hardcode
 * từng món: pin tên ngắn "13C"/PIN-XM13C khớp "pin Redmi 13C",
 * "pin Mi 13C", "pin POCO X6" (kho "X6"/PIN-XMX6), "pin Xiaomi
 * Redmi Note 13 Pro" — lệch hãng (Oppo 13C) vẫn không khớp. */
const BRAND_ALIAS_TOKENS: Record<string, string[]> = {};
for (const [alias, canon] of Object.entries(BRAND_TOKEN_CANON)) {
  (BRAND_ALIAS_TOKENS[canon] ??= []).push(alias);
}
const SKU_KIND_PREFIXES = new Set([
  "PIN", "OP", "CL", "MH", "CAP", "CU", "SDP", "TN", "LOA", "CAM",
  "RUNG", "FACE", "CS", "SIM", "PPF", "DV", "DT", "LK", "PK",
]);
const MODEL_SERIES_WORDS = [
  "note", "reno", "find", "mate", "magic", "spark", "camon", "pova",
  "hot", "nova", "pura", "ace", "nord", "edge", "zenfone", "xperia",
  "narzo", "aquos", "blade", "galaxy", "pixel", "moto", "poco",
  "redmi", "fold", "flip", "zero", "joy", "live", "active", "star", "mix", "air",
  "smart", "phone", "neo", "razr", "pulse", "civi", "legion", "rog",
  "velvet", "wing", "desire", "butterfly", "turbo", "power", "play",
  "stylus", "slim", "fusion", "open", "gt", "phantom", "focus",
  "axon", "pop", "lucky", "vibe", "throne",
];
/** Dòng con (series) không mơ hồ -> hãng thật: Edge=Motorola,
 * Reno/Find=Oppo, Mate/Nova/Pura=Huawei, Magic=Honor,
 * Spark/Camon/Pova=Tecno, Hot/Smart=Infinix, Nord=OnePlus,
 * Zenfone/ROG=Asus, Xperia=Sony, Narzo=Realme, Aquos=Sharp,
 * Blade=ZTE, Legion=Lenovo, Joy/Live/Active/Star/Aris=Vsmart,
 * Phone (đầu tên + số)=Nothing. Series mơ hồ nhiều hãng
 * (Note/GT/Fold/Flip/Neo/Ace) không có trong bảng, không suy. */
const SERIES_BRAND: Record<string, string> = {
  edge: "motorola", reno: "oppo", find: "oppo",
  mate: "huawei", nova: "huawei", pura: "huawei",
  magic: "honor", spark: "tecno", camon: "tecno", pova: "tecno",
  hot: "infinix", smart: "infinix", nord: "oneplus",
  zenfone: "asus", rog: "asus", xperia: "sony",
  narzo: "realme", aquos: "sharp", blade: "zte",
  legion: "lenovo", joy: "vsmart", live: "vsmart",
  active: "vsmart", star: "vsmart", aris: "vsmart",
  phone: "nothing", razr: "motorola", pulse: "hmd",
  mix: "xiaomi", civi: "xiaomi", velvet: "lg", wing: "lg",
  desire: "htc", butterfly: "htc",
  // Series một hãng thật (vòng 25: Phantom=Tecno, Focus=Nubia,
  // Axon=ZTE, Pop=Tecno, Lucky=Meizu): tên/SKU chỉ ghi series
  // vẫn suy đúng hãng, câu kèm hãng khớp SKU thật — series mơ
  // hồ nhiều hãng (Flip/Fold/Note/GT/Neo) vẫn không suy trần,
  // chỉ suy hãng con khi mã SKU là hãng mẹ của series đó
  // (ZTE+Flip/Focus=Nubia, xem PARENT_CHILD_SERIES dưới).
  phantom: "tecno", focus: "nubia", axon: "zte",
  pop: "tecno", lucky: "meizu", vibe: "lenovo",
};
/** Series mơ hồ toàn cục nhưng thuộc hãng con khi mã SKU/tên ghi
 * hãng mẹ: ZTE ghi mã cho dòng Nubia Flip/Focus/Neo (PIN-
 * ZTEFLIP2 tên "Flip 2" câu "pin Nubia Flip 2"/"ZTE Nubia
 * Flip 2" từng tự sinh trùng vì brand suy cứng ZTE, token
 * Nubia không thuộc món). Flip trần/Samsung/Vivo không suy
 * Nubia; chỉ bằng chứng hãng mẹ trong chính SKU mới suy. */
const PARENT_CHILD_SERIES: Record<string, Record<string, string>> = {
  zte: { flip: "nubia", focus: "nubia", neo: "nubia" },
  vivo: { iqoo: "iqoo" },
  oppo: { nord: "oneplus", ace: "oneplus", open: "oneplus" },
  asus: { rog: "rog" },
  nothing: { cmf: "cmf" },
  xiaomi: { blackshark: "blackshark" },
  lenovo: { moto: "motorola", motorola: "motorola" },
  hmd: { nokia: "nokia" },
  nubia: { redmagic: "redmagic" },
};
/** Tách phần model còn lại trong SKU (A04/S23ULTRA/NOTE13/13PROMAX/
 * XSMAX) thành token model như câu lệnh ghi. */
const MODEL_WORD_TOKENS = new Set([
  ...MODEL_SERIES_WORDS,
  "pro", "max", "plus", "ultra", "mini", "lite", "turbo", "prime",
  "neo", "fe", "air", "xl", "se", "xs", "xr", "x", "fold", "flip",
]);
function skuModelTokens(rest: string): string[] {
  let t = rest.toLowerCase();
  // Series + chữ model + số dính (NORDCE4 = Nord CE 4,
  // SMARTPHONE8 = Smart Phone 8): tách series kể cả khi sau
  // series là chữ rồi mới tới số — trước đây chỉ tách khi số
  // dính ngay sau series nên "nordce4" thành token lạ, mã OP
  // đọc cứng Oppo, câu "OnePlus Nord CE 4" tự sinh SKU trùng
  // và tên rớt số. Series + hậu tố chữ không số (PULSEPRO)
  // tách ở vòng hậu tố dưới.
  for (const w of [...MODEL_SERIES_WORDS].sort((a, b) => b.length - a.length)) {
    // Series + chữ đơn + hậu tố model dính (PHANTOMVFOLD =
    // Phantom V Fold, FOCUS2/FLIP2 ở vòng chữ+số dưới): tách
    // series kể cả khi phần còn lại không có số — trước đây
    // "phantomvfold" tách thành phantomv+fold, mã TC không
    // nhận Tecno rồi fallback đọc TC là tiền tố TCL, câu
    // "pin Tecno Phantom V Fold" tự sinh SKU trùng.
    if (t.startsWith(w) && /^(?:\d|[a-z]{1,5}\d|[a-z](?:fold|flip|pro|max|plus|ultra|lite|mini|air|neo|note)|(?:fold|flip|pro|max|plus|ultra|lite|mini|air|neo|note)\b)/.test(t.slice(w.length))) { t = `${w} ${t.slice(w.length)}`; break; }
  }
  // Hậu tố dính chuỗi (12PROPLUS = 12 Pro+, 9PROXL, 12PROMAX) tách
  // hết mọi hậu tố model, không để "12proplus" một token lạ làm câu
  // "Realme 12 Pro+" trượt SKU đã có rồi tự sinh trùng.
  t = t
    .replace(/(\d+[a-z]?)(promax|proplus|proxl|maxplus|pro|max|plus|mini|ultra|lite|turbo|prime|neo|fe|xl|note|fold|flip|air|power|play|stylus|slim|fusion)(promax|proplus|pro|max|plus|mini|ultra|lite|turbo|prime|neo|fe|xl|note|fold|flip|air|power|play)?\b/g,
      (_m, a, b, c) => `${a} ${b}${c ? ` ${c}` : ""}`)
    .replace(/([a-z]\d+)(ultra|plus|pro|max|mini|lite|fe|xl|turbo|note|fold|flip|air|power|play|stylus|slim|fusion)\b/g, "$1 $2")
    // Số + chữ model ngắn dính (60XE = 60 XE, 21NOTE ở trên):
    // tách để token khớp tên kho ghi tách mọi hãng/model.
    .replace(/(\d+)(xe|se|fe|xl)\b/g, "$1 $2")
    .replace(/\b(promax|proplus|proxl)\b/g, (m) => m === "promax" ? "pro max" : m === "proplus" ? "pro plus" : "pro xl")
    .replace(/\bxsmax\b/g, "xs max").replace(/\bxsm\b/g, "xs max")
    .replace(/(\d)(?:prm|pm)\b/g, "$1 pro max");
  // Model chữ+số dính trong SKU (SMART9/NEO10/PHONE2/NOTE60):
  // tách chữ>=2 + số thành token như câu lệnh ghi ("Smart 9",
  // "Neo 10", "Phone 2") — trước đây "smart9" một token lạ nên
  // mã hãng rút gọn IF/IQ không suy được hãng, câu kèm hãng tự
  // sinh SKU trùng. Mã chữ-số-chữ (Y19S/X9C/A04S) giữ nguyên.
  const toks = t.split(/[^a-z0-9]+/).filter(Boolean)
    .flatMap((tok) => {
      const m = tok.match(/^([a-z]{2,})(\d+)$/);
      if (m) return [m[1], m[2]];
      // Model toàn chữ dính hậu tố biến thể (PULSEPRO = Pulse
      // Pro, EDGEPRO, NORDLITE): tách hậu tố model ở cuối để
      // token khớp tên kho ghi tách + câu lệnh kèm hãng —
      // trước đây "pulsepro" một token lạ nên mã HMD không suy
      // được hãng, "pin HMD Pulse Pro" tự sinh SKU trùng.
      const suf = tok.match(/^([a-z]{3,}?)(promax|proplus|proxl|ultra|plus|mini|lite|turbo|prime|pro|max|neo|air|fold|flip|fe|xl|note|power|play|stylus|slim|fusion)$/);
      if (suf) {
        const tail = suf[2] === "promax" ? ["pro", "max"]
          : suf[2] === "proplus" ? ["pro", "plus"]
          : suf[2] === "proxl" ? ["pro", "xl"] : [suf[2]];
        // Series + chữ đơn dính hậu tố (phantomv+fold): chữ đơn
        // là token model riêng (Phantom V Fold), không dính
        // vào series thành token lạ phantomv.
        const head = suf[1].match(/^([a-z]{3,})([a-z])$/);
        if (head && MODEL_WORD_TOKENS.has(head[1])) return [head[1], head[2], ...tail];
        return [suf[1], ...tail];
      }
      return [tok];
    });
  if (toks.length === 1 && !/\d/.test(toks[0])) {
    // Model toàn chữ dính trong SKU (IPAIR, ZTENUBIANEO, SSFOLD):
    // tách theo từ model/hãng đã biết dài nhất trước.
    const words = [...MODEL_WORD_TOKENS, ...Object.keys(BRAND_TOKEN_CANON)]
      .sort((a, b) => b.length - a.length);
    const out: string[] = [];
    let restWord = toks[0];
    while (restWord) {
      const hit = words.find((w) => restWord.startsWith(w));
      if (!hit) { out.push(restWord); break; }
      out.push(hit); restWord = restWord.slice(hit.length);
    }
    if (out.length > 1 || MODEL_WORD_TOKENS.has(out[0])) return out;
  }
  return toks;
}
export interface DerivedBrandModel {
  brand: string | null;
  tokens: Set<string>;
  /** Token model suy từ chính dữ liệu món (phần model còn lại
   * trong SKU sau mã hãng, hoặc ô model bỏ alias hãng): model
   * toàn chữ bất kỳ (Win trong PIN-HNWIN tên "Win") cũng suy
   * được, không dựa danh sách hậu tố FE/Ultra/Lite/Air. */
  modelTokens: string[];
}
export function deriveBrandModel(
  p: Pick<Product, "name" | "model" | "brand" | "sku">,
): DerivedBrandModel {
  const tokens = new Set<string>();
  let brand: string | null = null;
  let modelTokens: string[] = [];
  const addBrandTokens = (canon: string) => {
    for (const alias of BRAND_ALIAS_TOKENS[canon] ?? [canon]) tokens.add(alias);
    // Hãng mẹ của hãng con là token của món (ZTE/Nubia cho
    // RedMagic, Vivo cho iQOO): câu ghi đầy đủ chuỗi hãng mẹ/con
    // khớp SKU thật, không tự sinh trùng. Một chiều, xem
    // BRAND_ANCESTORS.
    for (const anc of BRAND_ANCESTORS[canon] ?? []) {
      for (const alias of BRAND_ALIAS_TOKENS[anc] ?? [anc]) tokens.add(alias);
    }
    if (canon === "blackshark") { tokens.add("black"); tokens.add("shark"); }
    if (canon === "redmagic") { tokens.add("red"); tokens.add("magic"); }
  };
  // Token tên/model kho dính chữ-số/hậu tố (CE4/PulsePro) tách
  // như SKU/câu lệnh mọi hãng/dòng con.
  const splitModelTok = (tok: string): string[] => {
    const m = tok.match(/^([a-z]{2,})(\d+)$/);
    if (m) return [m[1], m[2]];
    const suf = tok.match(/^([a-z]{3,}?)(ultra|plus|mini|lite|turbo|prime|pro|max|neo|air|fold|flip|fe|xl|note|power|play|stylus|slim|fusion)$/);
    return suf ? [suf[1], suf[2]] : [tok];
  };
  const text = plainName(`${p.brand || ""} ${p.model || ""} ${p.name || ""}`);
  {
    // Tên ghi chuỗi hãng mẹ/con ("ZTE Nubia RedMagic 9 Pro",
    // "Vivo iQOO Z9", "Asus ROG Phone 8"): hãng thật là hãng
    // con sâu nhất, hãng mẹ là token kèm — trước đây token hãng
    // đầu tiên thắng nên SKU mã hãng mẹ (PIN-ZTEREDMAGIC9PRO)
    // không suy được model, câu ghi đủ chuỗi tự sinh trùng.
    // Hãng không liên quan nhau trong tên (Samsung Pixel) giữ
    // hãng đầu như cũ, không tự hòa giải lệch hãng.
    const found: string[] = [];
    if (/\bblack shark\b/.test(text)) found.push("blackshark");
    if (/\bred magic\b/.test(text)) found.push("redmagic");
    for (const t of text.split(/[^a-z0-9]+/).filter(Boolean)) {
      const canon = BRAND_TOKEN_CANON[t];
      if (canon && !found.includes(canon)) found.push(canon);
    }
    if (found.length) {
      brand = [...found].sort((a, b) =>
        found.filter((x) => isBrandAncestorOrSelf(x, b)).length
        - found.filter((x) => isBrandAncestorOrSelf(x, a)).length)[0];
      addBrandTokens(brand);
    }
  }
  // SKU: bỏ tiền tố nhóm (PIN/OP/MH...) rồi đọc mã hãng + model
  // còn lại. Chỉ nhận khi phần model còn lại trông như model thật
  // (chứa số, hoặc XS/XR/SE) — SKU lạ không bịa hãng/model.
  const segments = String(p.sku || "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const rest = (segments.length > 1 && SKU_KIND_PREFIXES.has(segments[0])
    ? segments.slice(1) : segments).join("");
  if (rest) {
    for (const [code, canon] of BRAND_SKU_CODES) {
      if (!rest.startsWith(code)) continue;
      const modelRest = rest.slice(code.length);
      // Model toàn chữ (Air/Fold/Flip/Neo) cũng là model thật khi
      // phần còn lại tách được thành từ model hoặc trùng token
      // tên/model của chính món (PIN-IPAIR tên "Air") — trước đây
      // chỉ nhận model chứa số/XS/XR/SE nên pin iPhone Air tự sinh
      // trùng. SKU lạ phần còn lại không phải từ model/tên món thì
      // vẫn không bịa hãng.
      let modelToks = skuModelTokens(modelRest);
      const nameToks = new Set(text.split(/[^a-z0-9]+/).filter(Boolean));
      // Tên/model kho là bằng chứng tách model trong SKU: lõi
      // tên ghép lại đúng phần model còn lại (Phantom V Fold
      // ≡ PHANTOMVFOLD) thì token model là token tên kho ghi
      // tách, không phụ thuộc từ vựng series — SKU lạ phần
      // còn lại không trùng lõi tên vẫn không bịa hãng.
      const headStripEv = new Set(["pin", "op", "lung", "cuong", "luc", "man", "hinh", "cap", "day", "cu", "sac", "tai", "nghe", "loa", "camera", "sim", "linh", "kien", "phu", "dich", "vu"]);
      const nameCoreEv = text.split(/[^a-z0-9]+/)
        .filter((t) => t && !headStripEv.has(t) && !BRAND_TOKEN_CANON[t]);
      const nameEvidence = nameCoreEv.length > 0
        && nameCoreEv.join("") === modelRest.toLowerCase();
      if (nameEvidence) modelToks = nameCoreEv;
      const wordModel = nameEvidence || (modelToks.length > 0 && (modelToks.every(
        (t) => MODEL_WORD_TOKENS.has(t) || BRAND_TOKEN_CANON[t] || nameToks.has(t))
        // Tên kho ghi dính một token ("PulsePro"/"NordCE4") mà
        // SKU tách thành nhiều token model: ghép lại trùng tên
        // món thì vẫn là model thật của chính món đó.
        || nameToks.has(modelToks.join(""))));
      if (!modelRest || !(/\d/.test(modelRest) || /^(XS|XR|X|SE)/.test(modelRest) || wordModel)) continue;
      // Mã hãng rút gọn ngắn xung đột series không mơ hồ mà mã
      // cũng là dãy con của hãng series (PIN-OPNORD5: OP đọc cứng
      // Oppo làm "pin OnePlus Nord 5" tự sinh trùng, "pin Oppo
      // Nord 5" lặng khớp SKU OnePlus): series thắng, bỏ suy mã
      // ngắn để khối series dưới suy đúng hãng. Mã hãng ghi đầy
      // đủ trong SKU (OPPO...) hoặc mã ngắn không thuộc hãng
      // series (SS+Nord) vẫn giữ hãng theo mã rõ.
      const seriesCanon = SERIES_BRAND[modelToks[0]];
      if (code.length <= 2 && seriesCanon && seriesCanon !== canon) {
        const codeLow = code.toLowerCase();
        const isSubseqOfSeries = Object.entries(BRAND_TOKEN_CANON)
          .some(([alias, c]) => {
            if (c !== seriesCanon || alias[0] !== codeLow[0]) return false;
            let i = 0;
            for (const ch of alias) if (ch === codeLow[i]) i++;
            return i === codeLow.length;
          });
        if (isSubseqOfSeries) break;
      }
      // Hãng con/dòng con trong chính SKU + mẫu model hãng con
      // (vòng 23: PIN-ZTEREDMAGIC9PRO tên "RedMagic 9 Pro" câu
      // "ZTE Nubia RedMagic 9 Pro", PIN-OP12R tên "12R" câu
      // "OnePlus 12R", PIN-VOZ9 tên "Z9" câu "iQOO Z9" đều tự
      // sinh trùng): mã SKU là hãng mẹ/mã mơ hồ (ZTE/OP/VO) mà
      // phần model ghi rõ hãng con (REDMAGIC/IQOO/CMF/ROG/
      // BLACKSHARK/ONEPLUS...) hoặc đúng mẫu model dòng con
      // (OP + số/R trần là OnePlus, không phải Oppo A/Reno/Find;
      // Vivo + Z/Neo/số trần là iQOO, không phải Vivo V/Y/X;
      // ZTE + Z là Nubia) thì hãng thật là hãng con, hãng mẹ là
      // token kèm. Tên ghi rõ hãng anh em đã tách (Oppo 12R)
      // không bị mẫu model ghi đè; lệch hãng (Oppo Nord/Oppo
      // 12R cho SKU OnePlus, iQOO V40 cho SKU Vivo) vẫn không
      // khớp vì hãng mẹ chỉ vào token một chiều.
      const modelRestLow = modelRest.toLowerCase();
      let effective = canon;
      // Hậu tố biến thể dính sau số/model mọi hãng con (Turbo/Pro/
      // Plus/Ultra/Lite/FE/Air/Power/Play/Stylus/Slim/Fusion...):
      // mẫu model hãng con phải nhận cả hậu tố, không chỉ trần —
      // PIN-VOZ10TURBO (iQOO Z10 Turbo) từng trượt mẫu Z\\d+ trần
      // rồi tự sinh trùng, PIN-OP13S (OnePlus 13s) trượt mẫu
      // số+R/T nên đọc cứng Oppo và Oppo 13s lặng vào SKU.
      const SUF = "(?:pro|max|plus|ultra|turbo|lite|mini|fe|air|power|play|stylus|slim|fusion|note)*";
      const subPrefix = ["redmagic", "blackshark", "oneplus", "realme", "honor", "iqoo", "nubia", "cmf", "rog",
        "narzo", "galaxy", "pixel", "moto", "redmi", "poco", "blade", "aquos", "xperia",
        "zenfone", "magic", "mate", "nova", "pura", "reno", "find", "nord", "edge", "razr",
        "spark", "camon", "pova", "hot", "smart", "legion", "pulse", "mix", "civi",
        "velvet", "wing", "desire", "butterfly", "phantom", "focus",
        "axon", "pop", "lucky", "flip", "fold"]
        .find((w) => modelRestLow.startsWith(w)
          && (modelRestLow.length === w.length || /[0-9]/.test(modelRestLow[w.length])
            || /^(?:pro|max|plus|ultra|turbo|lite|mini|fe|air|power|play|ce|gt)/.test(modelRestLow.slice(w.length))));
      const subBrand = subPrefix
        ? (BRAND_TOKEN_CANON[subPrefix] && !SERIES_BRAND[subPrefix]
          ? BRAND_TOKEN_CANON[subPrefix] : SERIES_BRAND[subPrefix])
        : null;
      // Series thuộc hãng con của hãng mẹ ghi trong SKU
      // (ZTE+Flip/Focus=Nubia): hãng thật là hãng con, hãng
      // mẹ là token kèm — câu "Nubia Flip 2"/"ZTE Nubia
      // Flip 2" cùng khớp, lệch hãng Samsung Flip 2 không.
      const parentChild = PARENT_CHILD_SERIES[canon]?.[modelToks[0]];
      if (parentChild && (!brand || brand === canon || brand === parentChild)) {
        effective = parentChild;
      } else if (subBrand && subBrand !== canon
        && (isBrandAncestorOrSelf(canon, subBrand) || code.length <= 3
          || ["oppo", "vivo", "zte", "xiaomi", "asus", "nothing", "huawei", "samsung",
            "google", "motorola", "lenovo", "hmd", "sharp", "sony", "tecno", "infinix",
            "honor", "realme", "oneplus", "nokia", "lg", "htc"].includes(canon))) {
        effective = subBrand;
      } else if (!brand || isBrandAncestorOrSelf(brand, "oneplus") || brand === "oneplus") {
        // OP + số trần/hậu tố chữ OnePlus (13/13s/13T/12R/11R/10T)
        // + Ace/Open là OnePlus; Oppo thật là A/K/F/Reno/Find.
        if (canon === "oppo" && code === "OP"
          && (new RegExp(`^\\d+(?:r|t|s)?${SUF}$`).test(modelRestLow)
            || /^ace\d/.test(modelRestLow) || /^open\b/.test(modelRestLow))) effective = "oneplus";
      }
      if (effective === canon && canon === "vivo"
        && new RegExp(`^(?:z\\d+|neo\\d*|u\\d+|\\d+)${SUF}$`).test(modelRestLow)
        && (!brand || brand === "vivo" || brand === "iqoo")) effective = "iqoo";
      // ZTE + Z/Neo/Flip/Focus là Nubia (Neo 3/Z70/Flip 2/
      // Focus 2), Blade/Axon là ZTE trần.
      if (effective === canon && canon === "zte"
        && /^(?:z\d|neo\d|flip\d|focus\d)/.test(modelRestLow)
        && (!brand || brand === "zte" || brand === "nubia")) effective = "nubia";
      // HMD ghi mã cho dòng Nokia (mã HMD + tên "G42"): mẫu
      // model Nokia G/C/X/XR + số (G42/C32/X30/XR21) là hãng
      // con Nokia, HMD là hãng mẹ token kèm — câu "Nokia G42"/
      // "HMD Nokia G42" cùng khớp SKU thật, từng tự sinh trùng
      // cả hai vì brand suy cứng HMD. Model HMD riêng (Pulse/
      // Skyline/Fusion/Crest) không theo mẫu này, "Nokia
      // Skyline" vẫn lệch hãng.
      if (effective === canon && canon === "hmd"
        && /^(?:xr|g|c|x)\d/.test(modelRestLow)
        && (!brand || brand === "hmd" || brand === "nokia")) effective = "nokia";
      if (!brand) brand = effective;
      else if (brand !== effective && isBrandAncestorOrSelf(brand, effective)) brand = effective;
      if (brand === effective || isBrandAncestorOrSelf(effective, brand)) {
        addBrandTokens(brand);
        for (const t of modelToks) tokens.add(t);
        // Token model thật của món: bỏ alias hãng/hãng mẹ lẫn
        // trong phần còn lại (PIXEL9PRO -> 9 pro, REDMAGIC9PRO
        // -> 9 pro), giữ mọi token chữ/số còn lại kể cả model
        // toàn chữ ngoài từ vựng (WIN -> win).
        modelTokens = modelToks.filter((t) =>
          !isBrandAncestorOrSelf(BRAND_TOKEN_CANON[t], brand));
      }
      break;
    }
    // Mã hãng rút gọn 2-3 chữ chưa liệt kê (VO=Vivo trong
    // PIN-VOV40 tên "V40", IF=Infinix trong PIN-IFHOT50 tên
    // "Hot 50" từng tự sinh SKU trùng khi câu ghi kèm hãng, bỏ
    // hãng lại khớp): chỉ suy khi phần model còn lại trong SKU
    // khớp ĐÚNG token tên/model của chính món và mã là dãy con
    // (chữ đầu = chữ đầu hãng) của đúng MỘT hãng — mã mơ hồ
    // nhiều hãng (RM=Realme/Redmagic/Redmi, MO=Motorola/Mobell)
    // không suy, SKU lạ model không trùng tên món không bịa hãng.
    if (!brand && rest.length >= 3) {
      const headStrip = new Set(["pin", "op", "lung", "cuong", "luc", "man", "hinh", "cap", "day", "cu", "sac", "tai", "nghe", "loa", "camera", "sim", "linh", "kien", "phu", "dich", "vu"]);
      const nameCore = text.split(/[^a-z0-9]+/).filter((t) => t && !headStrip.has(t) && !BRAND_TOKEN_CANON[t]);
      const modelCore = plainName(p.model || "").split(/[^a-z0-9]+/).filter((t) => t && !BRAND_TOKEN_CANON[t]);
      for (const codeLen of [2, 3]) {
        const code = rest.slice(0, codeLen).toLowerCase();
        const modelRest = rest.slice(codeLen);
        if (!/^[a-z]+$/.test(code) || !modelRest) continue;
        let modelToks = skuModelTokens(modelRest);
        // Lõi tên ghép đúng phần model SKU thì token tên kho
        // là cách tách chuẩn (Phantom V Fold ≡ PHANTOMVFOLD).
        if (nameCore.join("") === modelRest.toLowerCase()) modelToks = nameCore;
        else if (modelCore.join("") === modelRest.toLowerCase()) modelToks = modelCore;
        // Khóa model chuẩn hóa HAI PHÍA cùng một hàm: tên kho ghi
        // tách/dính mọi dạng (Z10 Turbo/X Fold5/21 Note/60 XE)
        // ghép lại rồi tách như phần model trong SKU
        // (Z10TURBO/XFOLD5/21NOTE/60XE) — so token thô từng trượt
        // vì fold5->[fold,5] mà xfold5->[xfold,5], 21note một
        // token lạ, nên mã VO/MZ không suy được hãng rồi tự sinh
        // trùng. Chỉ nhận khi khóa hai phía trùng đúng, SKU lạ
        // model không trùng tên món vẫn không bịa hãng.
        const canonToks = (a: string[]) => skuModelTokens(a.join(""));
        const eq = (a: string[]) => {
          // Chuẩn hóa CẢ HAI phía: token tên bằng chứng giữ
          // dạng kho ghi (x + fold5) còn SKU tách (x + fold +
          // 5) — so một phía từng làm VOXFOLD5 mất hãng Vivo.
          const ca = canonToks(a);
          const cb = canonToks(modelToks);
          return ca.length === cb.length && ca.every((t, i) => t === cb[i]);
        };
        if (!eq(nameCore) && !eq(modelCore)) continue;
        // Model toàn chữ (X Flip trong VOXFLIP) chỉ suy khi tên
        // lõi có từ series/biến thể model thật, tránh mã+chữ
        // thường (VO+XANH tên "Xanh") bịa hãng.
        if (!/\d/.test(modelRest)
          && !nameCore.concat(modelCore).some((t) => MODEL_SERIES_WORDS.includes(t)
            || ["fold", "flip", "note", "neo", "ace", "edge", "open", "phone"].includes(t))) continue;
        const isSubseq = (alias: string) => {
          if (alias[0] !== code[0]) return false;
          let i = 0;
          for (const ch of alias) if (ch === code[i]) i++;
          return i === code.length;
        };
        // Mã là tiền tố đúng một hãng (AL=Alcatel) thắng dãy con
        // yếu của hãng khác (AL⊂Apple): tiền tố là quy ước mã
        // kho mạnh nhất. Không hãng nào tiền tố thì dãy con
        // phải duy nhất như cũ (VO=Vivo, FP=Fairphone).
        const prefixCanons = [...new Set(Object.entries(BRAND_TOKEN_CANON)
          .filter(([alias]) => alias.startsWith(code)).map(([, canon]) => canon))];
        const canons = prefixCanons.length === 1 ? prefixCanons
          : [...new Set(Object.entries(BRAND_TOKEN_CANON)
            .filter(([alias]) => isSubseq(alias)).map(([, canon]) => canon))];
        if (canons.length !== 1) continue;
        // Mã rút gọn dãy con là suy yếu: series đầu model chỉ
        // hãng khác thì series thắng (PIN-SHXPERIA1 tên
        // "Xperia 1": SH dãy con duy nhất của Sharp nhưng
        // Xperia là dòng Sony — suy Sharp làm câu "pin Sony
        // Xperia 1" tự sinh trùng). Bỏ suy mã, khối series
        // dưới suy đúng hãng.
        const seriesBrandFb = SERIES_BRAND[modelToks[0]]
          || PARENT_CHILD_SERIES[canons[0]]?.[modelToks[0]];
        if (seriesBrandFb && seriesBrandFb !== canons[0]
          && !isBrandAncestorOrSelf(canons[0], seriesBrandFb)) continue;
        brand = seriesBrandFb && isBrandAncestorOrSelf(canons[0], seriesBrandFb)
          ? seriesBrandFb : canons[0];
        // Mã hãng mẹ rút gọn + mẫu model hãng con (VO + Z9/Neo/
        // số trần là iQOO của Vivo, vòng 23): hãng thật là hãng
        // con, hãng mẹ là token kèm một chiều như khối mã rõ.
        const modelRestLow = modelRest.toLowerCase();
        const SUF2 = "(?:pro|max|plus|ultra|turbo|lite|mini|fe|air|power|play|stylus|slim|fusion|note)*";
        if (brand === "vivo"
          && new RegExp(`^(?:z\\d+|neo\\d*|u\\d+|\\d+)${SUF2}$`).test(modelRestLow)) brand = "iqoo";
        if (brand === "zte" && /^(?:z\d|neo\d|flip\d|focus\d)/.test(modelRestLow)) brand = "nubia";
        if (brand === "hmd" && /^(?:xr|g|c|x)\d/.test(modelRestLow)) brand = "nokia";
        if (brand === "oppo"
          && (new RegExp(`^\\d+(?:r|t|s)?${SUF2}$`).test(modelRestLow)
            || /^ace\d/.test(modelRestLow) || /^open\b/.test(modelRestLow))) brand = "oneplus";
        addBrandTokens(brand);
        for (const t of modelToks) tokens.add(t);
        modelTokens = modelToks.filter((t) =>
          !isBrandAncestorOrSelf(BRAND_TOKEN_CANON[t], brand));
        break;
      }
    }
  }
  if (!brand) {
    // Dòng con (series) đứng đầu tên/model hoặc trong SKU sau mã
    // hãng rút gọn mơ hồ suy hãng thật (vòng 20: PIN-MOEDGE60PRO
    // tên "Edge 60 Pro" — MO là Motorola hay Mobell nên fallback
    // mã mơ hồ không suy, câu "pin Motorola Edge 60 Pro" tự sinh
    // SKU trùng trong khi Moto G75/G86 Power đã đúng; Edge là
    // dòng con Motorola). Tổng quát mọi hãng/dòng con không mơ
    // hồ: Reno/Find=Oppo, Mate/Nova/Pura=Huawei, Magic=Honor,
    // Spark/Camon/Pova=Tecno, Hot/Smart=Infinix, Nord=OnePlus,
    // Zenfone/ROG=Asus, Xperia=Sony, Narzo=Realme, Aquos=Sharp,
    // Blade=ZTE, Legion=Lenovo, Joy/Live/Active/Star/Aris=
    // Vsmart, Phone (đầu tên + số)=Nothing. Series mơ hồ nhiều
    // hãng (Note/GT/Fold/Flip/Neo/Ace) KHÔNG suy. Series phải
    // đứng đầu lõi tên (Edge 60 Pro) — hậu tố model cũ (S7 Edge)
    // không suy Motorola oan; mã hãng rõ trong SKU đã set brand
    // ở trên nên không bị series ghi đè lệch hãng.
    const headStrip = new Set(["pin", "op", "lung", "cuong", "luc", "man", "hinh", "cap", "day", "cu", "sac", "tai", "nghe", "loa", "camera", "sim", "linh", "kien", "phu", "dich", "vu", "hop", "cay", "soi", "vien", "cai", "chiec", "tam", "mieng"]);
    const coreToks = text.split(/[^a-z0-9]+/).filter((t) => t && !headStrip.has(t))
      .flatMap(splitModelTok);
    let seriesBrand: string | null = null;
    let seriesModelToks: string[] = [];
    const first = coreToks[0] || "";
    if (SERIES_BRAND[first]
      && (coreToks.length === 1 || /\d/.test(coreToks[1])
        // Series + chữ model ngắn + số (Nord CE 4, GT Neo 5):
        // token thứ hai là chữ, số ở token sau vẫn là model.
        || (/^[a-z]{1,5}$/.test(coreToks[1] || "") && coreToks.slice(2).some((t) => /\d/.test(t)))
        || /^(?:pro|max|plus|phone|ultra|lite)$/.test(coreToks[1]))) {
      seriesBrand = SERIES_BRAND[first];
      seriesModelToks = coreToks.filter((t) => BRAND_TOKEN_CANON[t] !== seriesBrand);
    } else if (rest) {
      // Tên chỉ ghi số/model ngắn, series nằm trong SKU sau mã
      // rút gọn ("60 Pro"/PIN-MOEDGE60PRO, "6 Pro"/
      // PIN-HOMAGIC6PRO): mã trước series phải là dãy con của
      // đúng hãng series (MO⊂Motorola) hoặc không có mã.
      for (let codeLen = 0; codeLen <= 3 && !seriesBrand; codeLen++) {
        const code = rest.slice(0, codeLen).toLowerCase();
        const rem = rest.slice(codeLen).toLowerCase();
        const series = Object.keys(SERIES_BRAND)
          .find((w) => rem.startsWith(w) && /\d/.test(rem[w.length] || ""));
        if (!series) continue;
        const canon = SERIES_BRAND[series];
        const isSubseq = (alias: string) => {
          if (!code) return true;
          if (alias[0] !== code[0]) return false;
          let i = 0;
          for (const ch of alias) if (ch === code[i]) i++;
          return i === code.length;
        };
        if (!Object.entries(BRAND_TOKEN_CANON)
          .some(([alias, c]) => c === canon && isSubseq(alias))) continue;
        seriesBrand = canon;
        seriesModelToks = skuModelTokens(rem)
          .filter((t) => BRAND_TOKEN_CANON[t] !== canon);
      }
    }
    if (seriesBrand) {
      brand = seriesBrand;
      addBrandTokens(brand);
      if (!modelTokens.length && seriesModelToks.length) {
        modelTokens = seriesModelToks;
        for (const t of modelTokens) tokens.add(t);
      }
    }
  }
  if (brand && !modelTokens.length) {
    // Ô model ghi rõ ("Honor Win"/"Win" kèm hãng ở brand/tên):
    // token model là phần còn lại sau alias hãng, không bịa từ
    // tên món tự do khi ô model trống.
    const modelFieldToks = plainName(p.model || "").split(/[^a-z0-9]+/).filter(Boolean)
      .flatMap(splitModelTok)
      .filter((t) => BRAND_TOKEN_CANON[t] !== brand);
    if (modelFieldToks.length) {
      modelTokens = modelFieldToks;
      for (const t of modelTokens) tokens.add(t);
    }
  }
  if (brand) addBrandTokens(brand);
  return { brand, tokens, modelTokens };
}


/** Token lõi tên món để đối chiếu tên ghi trong file với tên thật
 * của SKU đã có: bỏ danh từ nhóm/hãng (Pin iPhone XS ≡ XS, Ốp
 * lưng 13 prm ≡ 13 prm, Cáp Type-C ≡ Type-C), mở viết tắt model
 * (prm→pro max, xsm/xs m→xs max, se2→se 2020, 6s+→6s plus).
 * Biến thể zin/clone/màu/dung lượng giữ lại: tên đầy đủ hơn tên
 * kho (superset) hoặc tên họ ngắn hơn (subset) là hợp lệ, hai
 * lõi không chứa nhau (13 prm vs XS, vệ sinh loa vs vệ sinh máy)
 * là lệch tên — đỏ, không cộng tồn lặng vào SKU khác món. */
const NAME_HEAD_TOKENS = new Set((
  "pin op lung bao da cuong luc kinh man hinh camera rung face id chan sac " +
  "cap sac day sac cu sac bo sac tai nghe sac du phong sim dich vu ep kinh dan ppf dien thoai may " +
  "linh kien phu kien"
).split(" "));
function nameCoreTokens(raw: string): Set<string> {
  // "11 thường"/"A04 thường" là bản base: bỏ "thường" sau model
  // (không bỏ khi theo sau là Pro/Max/Plus — đó là ghi mâu thuẫn).
  let t = ` ${plainName(raw).replace(/\+/g, " plus ")
    .replace(/\b(\d{1,2}|[a-z]\d{1,3}|xs|xr|se)\s+thuong\b(?!\s+(?:pro|max|plus|mini|ultra)\b)/g, "$1")} `;
  t = t
    // Đồng nghĩa linh kiện thật: phím nguồn ≡ nút nguồn, ăng ten
    // ≡ anten, bo mạch ≡ main, gioăng ≡ ron, micro ≡ mic.
    .replace(/\bblack shark\b/g, "blackshark")
    .replace(/\bred magic\b/g, "redmagic")
    .replace(/\bang ten\b/g, "anten")
    .replace(/\bbo mach\b/g, "main")
    .replace(/\bgioang\b/g, "ron")
    .replace(/\bmicro\b/g, "mic")
    .replace(/\bphim\b/g, "nut")
    // Tên dính hãng/model (ip6s+, iphone6splus, ipse2022, ipxs,
    // 14promax, xsmax) là cùng model ghi gọn — tách như câu lệnh
    // Robot đã khớp, validator không đỏ oan lệch tên.
    .replace(/\b(?:iphone|ip)(?=\d|xs|xr|se)/g, "")
    .replace(/\bse(2020|2022)\b/g, "se $1")
    .replace(/\bse\s+([23])\b/g, (_, g) => `se ${g === "2" ? "2020" : "2022"}`)
    .replace(/\bxsmax\b/g, "xs max")
    .replace(/(\d)(promax|proplus|proxl)\b/g,
      (_, d, w) => `${d} ${w === "promax" ? "pro max" : w === "proplus" ? "pro plus" : "pro xl"}`)
    .replace(/\bse([23])\b/g, (_, g) => `se ${g === "2" ? "2020" : "2022"}`)
    .replace(/\bx\s+s\s+max\b/g, "xs max")
    .replace(/\bxs\s+m\b/g, "xs max")
    .replace(/\bxsm\b/g, "xs max")
    .replace(/(\d)(?:prm|pm)\b/g, "$1 pro max")
    .replace(/\bprm\b/g, "pro max")
    .replace(/\b(proplus|proxl|promax)\b/g, (m) => m === "proplus" ? "pro plus" : m === "proxl" ? "pro xl" : "pro max")
    .replace(/(\ds)(plus|pro|max|mini|ultra|lite|fe|xl|turbo|note|fold|flip|air|power|play|stylus|slim|fusion)\b/g, "$1 $2")
    .replace(/(\d)(plus|pro|max|mini|ultra|lite|fe|xl|turbo|note|fold|flip|air|power|play|stylus|slim|fusion)\b/g, "$1 $2")
    .replace(/(\d)(xe|se)\b/g, "$1 $2")
    .replace(/\b([a-z])(fold|flip)(\d)/g, "$1 $2 $3")
    // Series dính số (Neo10/Razr60/GT7/Smart9/Nord5...) cùng khóa
    // hai phía tên file + tên kho như câu lệnh Robot. Series +
    // chữ + số (Nord CE4 = Nord CE 4) và model chữ dính hậu tố
    // (PulsePro = Pulse Pro) cũng về cùng khóa hai phía.
    .replace(/\b(magic|reno|mate|spark|hot|camon|narzo|zenfone|xperia|nord|ace|edge|nova|pura|note|pova|zero|aquos|blade|legion|joy|live|active|star|aris|pixel|galaxy|flip|fold|mix|neo|razr|gt|smart|rog|phone|pulse|civi|phantom|focus|axon|pop|lucky)(?=\d|[a-z]{1,5}\d)/g, "$1 ")
    .replace(/\b([a-z]{2,})(\d{1,3})\b/g, "$1 $2")
    .replace(/\b([a-z]{3,}?)(ultra|plus|mini|lite|turbo|prime|pro|max|neo|air|fold|flip|note|power|play|stylus|slim|fusion)\b/g,
      // Token hãng dính hậu tố (OnePlus) không tách thành one+plus.
      (m, pre, suf) => (m === "oneplus" ? m : `${pre} ${suf}`));
  const ALIAS: Record<string, string> = {
    vina: "vinaphone", mobi: "mobifone", vt: "viettel",
  };
  return new Set(
    t.replace(/[^a-z0-9]+/g, " ").split(" ")
      .map((x) => ALIAS[x] || x)
      .filter((x) => x && !NAME_HEAD_TOKENS.has(x)),
  );
}
const isSubset = (a: Set<string>, b: Set<string>) => [...a].every((x) => b.has(x));

/** Biến thể chất lượng/nguồn gốc của linh kiện (clone/zin/bóc
 * máy/loại tốt/loại 1-2/cao cấp/hàng cũ/hàng lô/OEM/thay thế/
 * tương thích) là giá/vốn khác nhau thật: tên ghi biến thể lệch
 * biến thể của SKU đã có thì không cộng tồn lặng. Zin ≡ bóc máy
 * ≡ chính hãng; clone ≡ copy/fake. "Củ sạc" không phải hàng cũ,
 * "lô" chỉ tính khi ghi hàng lô/theo lô/cuối tên. */
const VARIANT_LABELS: Record<string, string> = {
  zin: "zin/bóc máy", clone: "clone", oem: "OEM", tot: "loại tốt",
  loai1: "loại 1", loai2: "loại 2", cao_cap: "cao cấp",
  cu: "hàng cũ", lo: "hàng lô", thay_the: "thay thế",
  tuong_thich: "tương thích", cnt: "chống nhìn trộm",
};
function variantTokens(raw: string): Set<string> {
  // "cả lô" là cụm tổng tiền cả lô, không phải biến thể hàng lô.
  const t = ` ${plainName(raw).replace(/[^a-z0-9]+/g, " ").replace(/\bca lo\b/g, " ").trim()} `;
  const out = new Set<string>();
  if (/\b(?:zin|boc may|chinh hang)\b/.test(t)) out.add("zin");
  if (/\b(?:clone|copy|fake)\b/.test(t)) out.add("clone");
  if (/\boem\b/.test(t)) out.add("oem");
  if (/\b(?:loai tot|hang tot)\b/.test(t) || /\btot\s*$/.test(t.trim())) out.add("tot");
  if (/\b(?:loai 1|loai a)\b/.test(t)) out.add("loai1");
  if (/\b(?:loai 2|loai b)\b/.test(t)) out.add("loai2");
  if (/\bcao cap\b/.test(t)) out.add("cao_cap");
  if (/\bhang cu\b/.test(t) || /\bcu\s*$/.test(t.trim())) out.add("cu");
  if (/\b(?:hang lo|theo lo|ban lo)\b/.test(t) || /\blo\s*$/.test(t.trim())) out.add("lo");
  if (/\bthay the\b/.test(t)) out.add("thay_the");
  if (/\btuong thich\b/.test(t)) out.add("tuong_thich");
  if (/\bchong nhin trom\b/.test(t)) out.add("cnt");
  return out;
}

export function validateImportRow(
  input: ImportRowInput,
  products: readonly Product[],
): ValidatedImportRow {
  const existing = findImportExisting(products, input);
  const inputName = String(input.name || "").trim();
  // Preview hiện tên thật của SKU đã có để anh đối chiếu, nhưng
  // thiếu Hàng hóa vẫn đỏ kể cả SKU đã có (spec anh chốt: chỉ chặn
  // thiếu Hàng hóa/SKU/SL 0-âm/thiếu Giá gốc/file sai định dạng —
  // tự lấy tên kho thay tên trống là nhập lặng, không được).
  const name = existing?.name || inputName;
  const kind = existing?.kind ?? input.kind ?? null;
  // Preview hiện NHÓM THẬT của SKU đã có, không hiện nhóm ghi sai
  // trong file (nhóm Pin + SKU ốp từng hiện "Pin" rồi cộng tồn ốp
  // lặng). Mã mới hiện nhóm file ghi/nhóm suy từ kind.
  const group = existing
    ? PRODUCT_KIND_LABELS[existing.kind]
    : String(input.group || "").trim() || (kind ? PRODUCT_KIND_LABELS[kind] : "");
  // SKU đã có hiện mã thật trong kho (file ghi "PIN IPXS"/chữ
  // thường vẫn preview + plan đúng mã chuẩn, không ghi đè định dạng).
  const sku = existing?.sku || String(input.sku || "").trim();
  const errors: string[] = [];
  const warnings: string[] = [];

  // Vòng 59 (checker 58 họ 2, lõi anh rule 4): SKU/IMEI đối chiếu
  // không duy nhất — catalog có >1 món cùng SKU (hoặc SKU khớp
  // IMEI món khác) thì đỏ chặn mọi đường câu lệnh/Excel/form, kể
  // cả khi đã chọn existingId/món đầu: không cộng tồn lặng vào
  // món đầu, không bỏ món còn lại. Anh xử lý trùng mã trong Kho
  // rồi nhập lại. Chuẩn hóa mã bỏ khoảng trắng/dấu ngăn như cũ.
  const skuCode = normalizeImportCode(sku);
  const dupCandidates = skuCode
    ? products.filter((p) => normalizeImportCode(p.sku || "") === skuCode
      || normalizeImportCode(p.imei || "") === skuCode)
    : [];
  if (dupCandidates.length > 1) {
    errors.push(
      `SKU ${sku} không duy nhất trong kho: có ${dupCandidates.length} món cùng SKU/IMEI (${dupCandidates.map((p) => `${p.name} tồn ${p.qty}`).join("; ")}) — anh kiểm tra/xử lý trùng mã trong Kho rồi nhập lại, không cộng tồn lặng vào món đầu/bỏ món còn lại.`,
    );
  }

  if (!inputName) errors.push("thiếu Hàng hóa.");
  // Tên ghi lệch tên/model thật của SKU đã có: đỏ, không cộng tồn
  // lặng vào món khác (tên "13 prm" + SKU PIN-IPXS từng cộng tồn
  // pin XS không một cảnh báo). Tên đầy đủ hợp lệ ("Pin iPhone
  // XS" cho món tên "XS") không đỏ oan — xem nameCoreTokens.
  let nameMismatch = false;
  if (existing && inputName) {
    const inputCore = nameCoreTokens(inputName);
    const existingCore = nameCoreTokens(`${existing.name} ${existing.model || ""}`);
    // Token hãng ĐÚNG hãng thật của SKU (iPhone/ZTE/Samsung ghi
    // đầy đủ cho món tên ngắn) không phải lệch tên; hãng khác vẫn
    // bắt ở brandDiff dưới đây từ chính token đầu vào.
    const derivedEarly = deriveBrandModel(existing);
    if (derivedEarly.brand) {
      for (const core of [inputCore, existingCore]) {
        // Ghi đủ chuỗi mẹ-con ("Oppo OnePlus Ace 5" + SKU
        // SKU Ace 5): hãng mẹ là token kèm hợp lệ khi hãng
        // con cũng ghi rõ; hãng mẹ một mình ("Oppo Ace 5")
        // vẫn lệch hãng ở brandDiff dưới.
        const childStated = [...core].some(
          (x) => BRAND_TOKEN_CANON[x] === derivedEarly.brand);
        for (const x of [...core]) {
          if (isBrandAncestorOrSelf(BRAND_TOKEN_CANON[x], derivedEarly.brand)
            || (childStated && isBrandPairParent(BRAND_TOKEN_CANON[x], derivedEarly.brand))) core.delete(x);
        }
      }
    }
    // Lõi chứa nhau (subset/superset) KHÔNG tự hợp lệ khi phần
    // thừa/thiếu là hậu tố model (XS Max + SKU XS, XS + SKU XSM,
    // 11 + SKU 11PRM, 11 Pro + SKU 11 từng cộng tồn lặng), hãng
    // khác hãng thật của SKU (Oppo A04 + PIN-SSA04), năm đời ghi
    // rõ mà SKU không có đời đó (SE 2022 + SKU SE trần), hoặc tên
    // ghi khớp đúng một món KHÁC cùng nhóm đang có trong kho
    // (SE + SKU SE 2022 khi kho có SE trần riêng). Tên đầy đủ hợp
    // lệ ("Pin iPhone XS"/"Pin Samsung A04" cho món tên ngắn),
    // tên thiếu danh từ/hãng, tên họ ngắn khi kho không có món
    // họ riêng (SE + SE 2022) không đỏ oan.
    const diff = new Set([
      ...[...inputCore].filter((x) => !existingCore.has(x)),
      ...[...existingCore].filter((x) => !inputCore.has(x)),
    ]);
    const VARIANT_DIFF = new Set(["pro", "max", "plus", "mini", "ultra", "fe", "lite", "turbo", "prime", "neo", "air", "xl", "fold", "flip", "note", "fusion", "stylus", "power", "play", "civi", "slim", "xe", "se", "gt", "ce"]);
    const derived = derivedEarly;
    const brandDiff = [...diff].some((x) => {
      const canon = BRAND_TOKEN_CANON[x];
      return Boolean(canon && derived.brand && !isBrandAncestorOrSelf(canon, derived.brand));
    });
    const yearDiff = [...inputCore].some((x) => /^(2020|2022)$/.test(x) && !existingCore.has(x));
    const coresEqual = inputCore.size === existingCore.size
      && [...inputCore].every((x) => existingCore.has(x));
    const headOf = (raw: string) => new Set(
      plainName(raw).split(/[^a-z0-9]+/).filter((x) => NAME_HEAD_TOKENS.has(x)));
    const inputHead = headOf(inputName);
    const otherExact = !coresEqual && products.some((p) => p.id !== existing.id && p.kind === existing.kind
      && (() => {
        const core = nameCoreTokens(`${p.name} ${p.model || ""}`);
        if (derived.brand) {
          for (const x of [...core]) {
            if (isBrandAncestorOrSelf(BRAND_TOKEN_CANON[x], derived.brand)) core.delete(x);
          }
        }
        // Danh từ đầu khác hẳn (ốp lưng vs dán PPF, Face ID vs ốp)
        // là món khác dù lõi model trùng — không tính khớp món khác.
        const otherHead = headOf(`${p.name} ${p.model || ""}`);
        const headOk = !inputHead.size || !otherHead.size
          || [...inputHead].some((x) => otherHead.has(x));
        return headOk && core.size > 0 && core.size === inputCore.size
          && [...core].every((x) => inputCore.has(x));
      })());
    nameMismatch = inputCore.size > 0 && existingCore.size > 0 && (
      (!isSubset(inputCore, existingCore) && !isSubset(existingCore, inputCore))
      // Thiếu/thừa SỐ ĐỜI model (Flip + SKU Flip 2, Note +
      // Note 13, Focus + Focus 2) là subset mơ hồ như thừa
      // hậu tố Pro/Max: đỏ, không cộng tồn lặng vào đời có
      // số. Năm đời SE 2020/2022 và dung lượng 64-1024 là
      // thuộc tính ghi thiếu hợp lệ như cũ, không đỏ oan.
      || [...diff].some((x) => VARIANT_DIFF.has(x) || /^[a-z]$/.test(x)
        || (/^\d{1,3}$/.test(x) && !["64", "128", "256", "512"].includes(x)))
      || brandDiff || yearDiff || otherExact
    );
    if (nameMismatch) {
      errors.push(
        `tên ghi "${inputName}" lệch tên thật của SKU ${sku} ("${existing.name}") — kiểm tra lại Hàng hóa/SKU trong file, không cộng tồn lặng vào món khác.`,
      );
    }
    // Biến thể clone/zin/bóc máy/lô... lệch giữa tên ghi (kèm nhóm
    // ghi cụ thể như "Pin clone"; vỏ chung "Linh kiện zin/Phụ tùng
    // zin" là nhóm hợp lệ vòng 12, không tính) và món thật của
    // SKU: hai phía ghi biến thể khác nhau là đỏ; một phía ghi,
    // phía kia trần là vàng cảnh báo rõ trước xác nhận — cấm cộng
    // tồn lặng vào biến thể khác (XS clone + PIN-IPXS từng valid
    // không một chữ clone). Đúng biến thể (zin ≡ bóc máy) im lặng.
    const groupPlainForVariant = plainName(String(input.group || ""))
      .replace(/\s+/g, " ").trim();
    const genericShellForVariant = !groupPlainForVariant
      || /^(?:hang )?(?:linh kien|phu kien|phu tung)(?: (?:zin|thay the|sua chua|dien thoai|chinh hang|boc may|cu|moi|tot|loai tot|hang zin|nguyen zin|chat luong|cao cap|gia re|du phong|trong kho|ngoai kho|trong|ngoai))*$/.test(groupPlainForVariant);
    const variantInputName = String(input.variantName || inputName);
    const inputVariants = new Set([
      ...variantTokens(variantInputName),
      ...(genericShellForVariant ? [] : variantTokens(groupPlainForVariant)),
    ]);
    const existingVariants = variantTokens(
      `${existing.name} ${existing.model || ""} ${String(existing.sku || "").replace(/[^A-Za-z0-9]+/g, " ")}`);
    const variantDiff = [...inputVariants].filter((x) => !existingVariants.has(x));
    const variantMissing = [...existingVariants].filter((x) => !inputVariants.has(x));
    if (!nameMismatch && (variantDiff.length || variantMissing.length)) {
      const label = (xs: string[]) => xs.map((x) => VARIANT_LABELS[x] || x).join(", ");
      if (inputVariants.size && existingVariants.size) {
        nameMismatch = true;
        errors.push(
          `tên ghi "${variantInputName}" biến thể "${label(variantDiff)}" lệch biến thể thật của SKU ${sku} ("${existing.name}", biến thể "${label(variantMissing)}") — kiểm tra lại Hàng hóa/SKU, không cộng tồn lặng vào biến thể khác.`,
        );
      } else if (variantDiff.length) {
        warnings.push(
          `Tên ghi "${variantInputName}" có biến thể "${label(variantDiff)}" lệch tên thật của SKU ${sku} ("${existing.name}" không ghi biến thể này) — kiểm tra lại biến thể trước khi xác nhận, không cộng tồn lặng vào biến thể khác.`,
        );
      } else {
        warnings.push(
          `Tên ghi "${variantInputName}" không ghi biến thể, nhưng SKU ${sku} là "${existing.name}" (biến thể "${label(variantMissing)}") — kiểm tra lại biến thể trước khi xác nhận, không cộng tồn lặng vào biến thể khác.`,
        );
      }
    }
  }
  // Nhóm ghi lệch nhóm thật của SKU đã có: đỏ, không cộng tồn lặng
  // vào nhóm khác. iPhone/Android cùng họ điện thoại (file ghi
  // "Điện thoại" cho máy Android không phải lệch nhóm). Nhóm ghi
  // rõ mà không nhận diện được (kind null) khi SKU đã có cũng đỏ:
  // không biết nhóm ghi là gì thì không lặng cộng tồn theo SKU.
  const phoneFamily = (k: ProductKind | null | undefined) => k === "may_iphone" || k === "may_android";
  // Vỏ nhóm chung chứa đúng nhóm thật không phải lệch: pin là
  // linh kiện, cường lực/SIM là phụ kiện — file ghi "Linh kiện"
  // cho SKU pin hay "Phụ kiện" cho SKU cường lực/SIM không đỏ
  // oan. Ngược lại vỏ sai họ ("Phụ kiện" + SKU pin, "Linh kiện"
  // + SKU ốp) vẫn lệch đỏ như cũ.
  const groupText = String(input.group || "").trim();
  // Chỉ vỏ chung chung mới chứa: "Màn hình"/"Loa trong" là linh
  // kiện cụ thể, ghi cho SKU pin vẫn lệch đỏ; "Linh kiện (sửa
  // chữa/điện thoại/thay thế)" mới là vỏ chứa pin. Form/câu lệnh
  // không ghi chữ nhóm thì kind là vỏ đã chọn, vẫn chứa.
  const groupPlain = plainName(groupText).replace(/\s+/g, " ").trim();
  // Vỏ họ linh kiện/phụ tùng/phụ kiện + tính từ chất lượng/nguồn
  // gốc (zin, thay thế, sửa chữa, chính hãng, bóc máy, cũ/mới...)
  // là nhóm tự nhiên chứa đúng danh từ/kind thật: "Linh kiện zin"
  // + SKU pin và "Phụ tùng thay thế" + SKU pin từng đỏ oan lệch/
  // không nhận diện nhóm, trong khi pin là linh kiện/phụ tùng
  // thay thế thật. Tính từ cụ thể chỉ loại linh kiện khác (màn
  // hình/loa/camera/ốp lưng...) không nằm trong vỏ chung nên
  // lệch nhóm thật vẫn đỏ như cũ.
  const genericGroup = !groupPlain
    || /^(?:hang )?(?:linh kien|phu kien|phu tung)(?: (?:zin|thay the|sua chua|dien thoai|chinh hang|boc may|cu|moi|tot|loai tot|hang zin|nguyen zin|chat luong|cao cap|gia re|du phong|trong kho|ngoai kho|trong|ngoai))*$/.test(groupPlain);
  const containerOf = (inputKind: ProductKind, existingKind: ProductKind) => genericGroup && (
    (inputKind === "linh_kien" && existingKind === "pin")
    || (inputKind === "phu_kien" && (existingKind === "cuong_luc" || existingKind === "sim")));
  const groupMismatch = Boolean(
    existing && input.kind && input.kind !== existing.kind
    && !(phoneFamily(input.kind) && phoneFamily(existing.kind))
    && !containerOf(input.kind, existing.kind),
  );
  if (groupMismatch) {
    errors.push(
      `nhóm ghi "${groupText || PRODUCT_KIND_LABELS[input.kind!]}" lệch nhóm thật của SKU ${sku} (${PRODUCT_KIND_LABELS[existing!.kind]}) — sửa nhóm trong file cho đúng rồi nhập lại, không cộng tồn lặng vào nhóm khác.`,
    );
  } else if (existing && groupText && !input.kind) {
    errors.push(
      `nhóm ghi "${groupText}" không nhận diện được, nhóm thật của SKU ${sku} là ${PRODUCT_KIND_LABELS[existing.kind]} — sửa nhóm trong file cho đúng rồi nhập lại, không cộng tồn lặng.`,
    );
  }
  if (!sku && !existing) {
    if (input.skuAutoGenerate) {
      warnings.push("Chưa có mã SKU — Kho tự sinh mã khi lưu, kiểm lại trước khi lưu.");
    } else {
      errors.push("thiếu IMEI/SKU.");
    }
  }
  const qty = input.importQty;
  if (input.qtyUnreadable) {
    errors.push(`số lượng ghi "${input.qtyUnreadable}" không đọc được — sửa thành số nguyên lớn hơn 0 rồi nhập lại.`);
  } else if (qty == null || !Number.isFinite(qty)) errors.push("thiếu Tồn/Số lượng nhập.");
  else if (qty <= 0) errors.push(`số lượng nhập bằng 0/âm (${qty}) — chặn nhập.`);
  else if (!Number.isInteger(qty)) errors.push("số lượng phải là số nguyên lớn hơn 0.");

  let cost = input.cost;
  let price = input.price;
  const isService = kind === "dich_vu";
  // Giá ghi chữ rác ("abc") là dữ liệu sai định dạng: đỏ, cấm lặng
  // lấy giá cũ (giá gốc rác SKU đã có) hay coi như trống vàng
  // (giá khách rác) — phân biệt trống thật với ghi rác.
  if (input.costUnreadable) {
    errors.push(`giá gốc ghi "${input.costUnreadable}" không đọc được — sửa thành số tiền rồi nhập lại, không tự lấy giá cũ thay thế.`);
    cost = null;
  }
  if (input.priceUnreadable) {
    errors.push(`giá khách ghi "${input.priceUnreadable}" không đọc được — sửa thành số tiền hoặc để trống rồi nhập lại.`);
    price = null;
  }
  const costFromExisting = Boolean(!input.costUnreadable && existing && (cost == null || cost === 0) && existing.cost > 0);
  const priceFromExisting = Boolean(!input.priceUnreadable && existing && (price == null || price === 0) && existing.price > 0);
  if (costFromExisting) cost = existing!.cost;
  if (priceFromExisting) price = existing!.price;
  // Dịch vụ vốn 0 thật (vệ sinh máy): trống hoặc ghi rõ 0 đều là
  // giá gốc 0 hợp lệ cả 3 đường câu lệnh/Excel/form — không ép
  // nhập vốn giả làm sai lời. Hàng hóa thường thiếu/trống/0 giá
  // gốc vẫn đỏ theo spec; giá gốc âm đỏ mọi nhóm kể cả dịch vụ.
  if (isService && (cost == null || cost === 0)) cost = 0;

  if (cost != null && cost < 0) errors.push("giá gốc âm.");
  else if (!input.costUnreadable && !isService && (cost == null || cost === 0)) errors.push("giá gốc thiếu/bằng 0.");
  if (price != null && price < 0) errors.push("giá khách âm.");
  else if (price == null || price === 0 || priceFromExisting) {
    // Thiếu Giá khách không chặn nhập (cả mã mới lẫn SKU đã có):
    // để trống giá khách hoặc giữ giá cũ, cảnh báo vàng đúng câu
    // spec kể cả khi đã lấy giá khách hiện tại (mapping core 58).
    if (!errors.length) warnings.push(IMPORT_PRICE_WARNING);
    price = price ?? null;
  }
  // Giá vốn/giá khách mới khác giá đang lưu: cảnh báo vàng kèm số
  // cả hai phía và nói rõ xác nhận sẽ GIỮ giá đang lưu (Excel mặc
  // định) hay ÁP giá mới (câu lệnh/form) — không lặng giữ/bỏ giá
  // trong file (checker §4.6: preview hiện giá file 450k nhưng
  // plan giữ giá cũ 0 mà không nói rõ).
  const keepOld = Boolean(input.keepExistingPriceUnlessUpdate);
  const costDiff = Boolean(existing && !costFromExisting && cost != null && cost >= 0
    && (cost > 0 || isService) && cost !== existing.cost);
  if (costDiff) {
    warnings.push(keepOld
      ? `Giá gốc trong file ${formatVnd(cost!)} khác giá gốc đang lưu ${formatVnd(existing!.cost)} — xác nhận sẽ GIỮ giá gốc đang lưu; bật Cập nhật giá hoặc sửa giá gốc trong preview để áp giá trong file.`
      : `Giá gốc mới ${formatVnd(cost!)} khác giá gốc đang lưu ${formatVnd(existing!.cost)} — xác nhận nhập kho sẽ áp giá gốc mới.`);
  }
  if (cost != null && price != null && cost > 0 && price > 0 && price < cost) {
    warnings.push("Giá khách thấp hơn giá gốc — anh kiểm tra lại.");
  }
  const priceDiff = Boolean(existing && !priceFromExisting && price != null && price > 0 && price !== existing.price);
  if (priceDiff) {
    warnings.push(keepOld
      ? `Giá khách trong file ${formatVnd(price!)} khác giá khách đang lưu ${formatVnd(existing!.price)} — xác nhận sẽ GIỮ giá khách đang lưu; bật Cập nhật giá hoặc sửa giá khách trong preview để áp giá trong file.`
      : `Giá khách mới ${formatVnd(price!)} khác giá khách đang lưu ${formatVnd(existing!.price)} — xác nhận nhập kho sẽ áp giá khách mới.`);
  }

  const isPhone = kind === "may_iphone" || kind === "may_android";
  // IMEI máy ghi rõ phải đúng 15 số (bỏ khoảng trắng/dấu ngăn):
  // cột IMEI Excel "12345" + SKU máy mới từng valid vào plan lặng
  // nhập máy IMEI rác. Áp cả 3 đường qua validator chung; IMEI
  // trùng máy khác đang có cũng đỏ, không cộng lặng máy khác.
  const imeiRaws = [...(input.imeis?.length ? input.imeis : [input.imei || ""])]
    .map((x) => String(x || "").trim()).filter(Boolean);
  const imeiNorms = imeiRaws.map((x) => normalizeImportCode(x));
  const imeiRaw = imeiRaws[0] || "";
  const imeiNorm = imeiNorms[0] || "";
  const skuNorm = normalizeImportCode(sku);
  let imeiFormatBad = false;
  imeiRaws.forEach((rawImei, idx) => {
    if (!/^\d{15}$/.test(imeiNorms[idx])) {
      imeiFormatBad = true;
      errors.push(`IMEI ghi "${rawImei}" không đúng định dạng 15 số — sửa đúng IMEI máy rồi nhập lại, không nhập máy IMEI rác.`);
    }
  });
  if (!imeiFormatBad && isPhone && /^\d+$/.test(skuNorm) && !/^\d{15}$/.test(skuNorm)) {
    errors.push(`IMEI/SKU máy ghi "${sku}" không đúng định dạng IMEI 15 số — sửa đúng IMEI máy rồi nhập lại.`);
  }
  if (new Set(imeiNorms.filter((x) => /^\d{15}$/.test(x))).size
    !== imeiNorms.filter((x) => /^\d{15}$/.test(x)).length) {
    errors.push("IMEI 1 và IMEI 2 ghi trùng nhau — một máy hai IMEI phải khác nhau, kiểm tra lại.");
  }
  for (const oneImei of imeiNorms) {
    if (!/^\d{15}$/.test(oneImei)) continue;
    const dupImei = products.find((x) => x.id !== existing?.id
      && normalizeImportCode(x.imei || "") === oneImei);
    if (dupImei) {
      errors.push(`IMEI ${oneImei} trùng máy đã có trong kho (${dupImei.sku || dupImei.name}) — không nhập trùng IMEI, kiểm tra lại.`);
    }
  }
  if (isPhone && qty != null && qty > 1) {
    errors.push("điện thoại mỗi IMEI là 1 máy — tách mỗi máy một dòng IMEI riêng.");
  }
  if (existing && existing.status === "da_ban") {
    errors.push(`SKU ${sku} là máy đã bán — không cộng tồn, kiểm tra lại IMEI/SKU.`);
  }
  if (existing && isPhone && existing.qty > 0) {
    errors.push(`máy ${sku} đã có trong kho — không nhập trùng IMEI.`);
  }
  if (!existing && !kind) {
    errors.push(`nhóm "${group || "(trống)"}" chưa rõ — ghi đúng nhóm (Điện thoại/Phụ kiện/Cường lực/SIM/Dịch vụ/Pin/Linh kiện), Robot không tự đoán.`);
  }

  const importQty = qty != null && qty > 0 ? qty : 0;
  const currentQty = existing ? existing.qty : 0;
  const afterQty = kind && NO_STOCK_KINDS.includes(kind)
    ? (existing ? existing.qty : 1)
    : currentQty + importQty;
  return {
    name, group, kind, sku,
    imei: /^\d{15}$/.test(imeiNorm) ? imeiNorm : (existing?.imei || ""),
    imeis: imeiNorms.filter((x) => /^\d{15}$/.test(x)),
    existingId: existing?.id ?? null,
    isNew: !existing,
    currentQty, importQty, afterQty,
    cost, price,
    checkStatus: errors.length ? "red" : warnings.length ? "yellow" : "green",
    errors, warnings, priceFromExisting, costFromExisting, priceDiff, costDiff, groupMismatch, nameMismatch,
  };
}
