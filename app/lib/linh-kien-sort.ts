// Sắp xếp hiển thị tab Linh kiện (file anh gửi 31/12: nhóm Pin →
// Màn hình → Camera → Cổng sạc → Loa/Mic → Vỏ/Lưng → Keo/Vật tư →
// khác; trong nhóm theo đời model 7 Plus → … → 17 Pro Max →
// Galaxy S22…S24 Ultra → Oppo Reno 11 → Đa model; cùng model
// Zin → Chính hãng → Pisen → Linh kiện → Incell).
//
// Một implementation duy nhất cho cả Android + Windows: chỉ đổi
// thứ tự hiển thị, không đổi tên/SKU/tồn/giá/vốn, không gộp hai
// SKU khác nhau. Khớp model/nhóm/loại theo TOKEN nguyên vẹn, không
// substring: "Pisen" không phải Pin, "X92"/"1100mAh" không phải
// model X/11 như code mẫu includes() của file. Viết tắt prm/XSM/
// IP13P/IP13PM và SKU PIN-IP13PM/PIN-IP11PRM/PIN-IPXSM đều hiểu.
// Model mới ngoài bảng (18 Pro Max, Galaxy S25, Reno 12…) suy hạng
// theo đời, tự vào đúng vị trí, không xuống cuối.
import type { Product } from "@/shared/money-engine";

type Sortable = Pick<Product, "id" | "sku" | "name" | "model" | "brand" | "kind">;

const plain = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

/** Tách token + mở viết tắt dính chữ-số thành token model chuẩn. */
function tokensOf(s: unknown): string[] {
  const out: string[] = [];
  for (const tok of plain(s).split(/[^a-z0-9]+/).filter(Boolean)) {
    const ip = tok.match(/^ip(\d+)(prm|pm|pro|max|plus|mini|e|p)?$/);
    if (ip) {
      out.push(ip[1]);
      if (ip[2] === "prm" || ip[2] === "pm") out.push("pro", "max");
      else if (ip[2] === "p") out.push("pro");
      else if (ip[2]) out.push(ip[2]);
      continue;
    }
    const ipX = tok.match(/^ip(xsmax|xsm|xs|xr|x|se\d*)$/);
    if (ipX) {
      out.push(...expandX(ipX[1]));
      continue;
    }
    const num = tok.match(/^(\d+)(prm|pm|plus|mini|pro|max|e|p)$/);
    if (num) {
      out.push(num[1]);
      if (num[2] === "prm" || num[2] === "pm") out.push("pro", "max");
      else if (num[2] === "p") out.push("pro");
      else out.push(num[2]);
      continue;
    }
    if (tok === "prm" || tok === "pm") { out.push("pro", "max"); continue; }
    if (tok === "xsm" || tok === "xsmax") { out.push("xs", "max"); continue; }
    out.push(tok);
  }
  return out;
}
function expandX(t: string): string[] {
  if (t === "xsm" || t === "xsmax") return ["xs", "max"];
  return [t];
}

/** Token từ SKU: bỏ tiền tố nhóm (PIN/MH/CAM/CS/LOA/VO/CL/OP…) và
 * mã hãng dính đầu đoạn model (IP13PM, SS S23ULTRA, OP RENO11). */
function skuTokens(sku: string): string[] {
  const parts = plain(sku).split(/[^a-z0-9]+/).filter(Boolean);
  const rest = parts.length > 1 ? parts.slice(1) : parts;
  const out: string[] = [];
  for (const part of rest) {
    // Mã hãng 2 chữ dính model: ip13pm/sss23ultra/opreno11/xmnote13
    const brandGlued = part.match(/^(ip|ss|op|xm|vv|hw|hn|nk|tc|if)(.+)$/);
    const body = brandGlued && /\d/.test(brandGlued[2]) ? brandGlued[2] : part;
    // Token SE năm nguyên vẹn (vòng 44): SKU IPSE20245 từng tách
    // se+20245 rồi hạng SE trần 0.2 lặng sai vị trí. Chỉ SE trần/
    // SE2/SE3/SE + đúng 4 chữ năm 2016-2999 là token SE có hạng
    // (vòng 56: SE2102/SE2112 từng hạng 900 sau 94/104 vì trần
    // năm 2099 + đời flagship 3 chữ 103/104 bị regex 1-2 số loại);
    // SE202/SE20245/SE2024x giữ nguyên token lạ, hạng 900.
    if (/^se\d/.test(body) && !/^se(?:[23]|(?:20(?:1[6-9]|[2-9]\d)|2[1-9]\d{2}))$/.test(body)) {
      out.push(body);
      continue;
    }
    if (/^se(?:[23]|(?:20(?:1[6-9]|[2-9]\d)|2[1-9]\d{2}))$/.test(body)) { out.push(body); continue; }
    const glued = body.match(/^([a-z]+)(\d+)(prm|pm|plus|mini|pro|max|ultra|e|p)?$/);
    if (glued && glued[1] !== "s" && glued[1] !== "x") {
      out.push(glued[1], glued[2]);
      if (glued[3] === "prm" || glued[3] === "pm") out.push("pro", "max");
      else if (glued[3] === "p") out.push("pro");
      else if (glued[3]) out.push(glued[3]);
      continue;
    }
    const sGen = body.match(/^s(\d+)(ultra)?$/);
    if (sGen) {
      out.push(`s${sGen[1]}`);
      if (sGen[2]) out.push("ultra");
      continue;
    }
    out.push(...tokensOf(body));
  }
  return out;
}

const hasSeq = (toks: string[], seq: string[]) =>
  toks.some((_, i) => seq.every((w, j) => toks[i + j] === w));

// Bảng đời chuẩn theo file anh gửi (hạng nhỏ đứng trước).
const MODEL_TABLE: Array<[string[], number]> = [
  [["7", "plus"], 1], [["8", "plus"], 2], [["x"], 3], [["xs"], 4],
  [["xs", "max"], 5], [["xr"], 6], [["11"], 7], [["11", "pro"], 8],
  [["11", "pro", "max"], 9], [["12"], 10], [["12", "pro"], 11],
  [["12", "pro", "max"], 12], [["13"], 13], [["13", "pro"], 14],
  [["13", "pro", "max"], 15], [["14"], 16], [["14", "plus"], 17],
  [["14", "pro"], 18], [["14", "pro", "max"], 19], [["15"], 20],
  [["15", "plus"], 21], [["15", "pro"], 22], [["15", "pro", "max"], 23],
  [["16"], 24], [["16", "plus"], 25], [["16", "pro"], 26],
  [["16", "pro", "max"], 27], [["17"], 28], [["17", "pro"], 29],
  [["17", "pro", "max"], 30],
  [["galaxy", "s22"], 100], [["galaxy", "s23"], 101],
  [["galaxy", "s23", "ultra"], 102], [["galaxy", "s24"], 103],
  [["galaxy", "s24", "ultra"], 104],
  [["oppo", "reno", "11"], 200], [["da", "model"], 999],
];

type ModelInfo = { rank: number; len: number };
function modelRankFromTokens(toks: string[]): ModelInfo | null {
  if (hasSeq(toks, ["da", "model"])) return { rank: 999, len: 2 };
  // Galaxy S<đời> (Ultra): bảng file + đời mới suy tiếp (S25…).
  for (let i = 0; i < toks.length; i++) {
    const m = toks[i].match(/^s(\d{2})$/);
    const galaxyCtx = toks[i - 1] === "galaxy" || toks[i - 1] === "samsung"
      || toks.includes("galaxy") || toks.includes("samsung");
    if (m && galaxyCtx) {
      const gen = Number(m[1]);
      const ultra = toks[i + 1] === "ultra";
      const hit = MODEL_TABLE.find(([seq]) => hasSeq(toks, seq) && seq[0] === "galaxy");
      const len = ultra ? 3 : 2;
      if (hit) return { rank: hit[1], len };
      if (gen > 24) return { rank: 104 + (gen - 24) * 2 - 1 + (ultra ? 1 : 0), len };
      if (gen < 22) return { rank: 100 - (22 - gen) * 2 + (ultra ? 1 : 0), len };
    }
  }
  // Oppo Reno <đời>: Reno 11 = 200, đời mới suy tiếp.
  for (let i = 0; i + 1 < toks.length; i++) {
    if (toks[i] === "reno" && /^\d+$/.test(toks[i + 1])) {
      return { rank: 200 + (Number(toks[i + 1]) - 11), len: 3 };
    }
  }
  // iPhone X/XS/XS Max/XR token nguyên vẹn (X92 không khớp X).
  if (hasSeq(toks, ["xs", "max"])) return { rank: 5, len: 2 };
  if (toks.includes("xs")) return { rank: 4, len: 1 };
  if (toks.includes("xr")) return { rank: 6, len: 1 };
  // Đời số + hậu tố: khớp cụm dài nhất, đời ngoài bảng suy hạng
  // theo đời (18 Pro Max sau 17 Pro Max, 12 mini giữa 12/12 Pro,
  // SE 2020/2022 đúng mốc năm, 6s/7/8 trước 7 Plus/8 Plus).
  let best: { rank: number; len: number } | null = null;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    // SE dính số lạ (SE202/SE20245/SE2024x/SE1899/SE9999) hoặc
    // SE + số không phải năm 4 chữ hợp lệ (SE 202/SE 20245/
    // SE 2024x) là token lạ hạng 900, không lặng thành SE trần;
    // len 2 để thắng tên/SKU SE trần thiếu năm như token cụ thể.
    if (/^se\d/.test(t) && !/^se(?:[23]|(?:20(?:1[6-9]|[2-9]\d)|2[1-9]\d{2}))$/.test(t)) {
      if (!best || 2 > best.len) best = { rank: 900, len: 2 };
      continue;
    }
    if (t === "se" && /^\d/.test(toks[i + 1] || "")
      && !/^(?:20(?:1[6-9]|[2-9]\d)|2[1-9]\d{2})$/.test(toks[i + 1] || "")) {
      if (!best || 2 > best.len) best = { rank: 900, len: 2 };
      continue;
    }
    if (t === "se" || /^se(?:20(?:1[6-9]|[2-9]\d)|2[1-9]\d{2})$/.test(t) || t === "se2" || t === "se3") {
      // Hạng SE theo NĂM đời nhất quán (vòng 42: SE 2024 từng
      // đứng trước 14 vì mọi SE >= 2022 chung hạng 15.5): SE ra
      // đầu năm, đứng ngay trước đời flagship cùng năm đó
      // (SE 2020 trước 12, SE 2022 trước 14, SE 2024 trước 16 —
      // sau 15 Pro Max, không trước 14). Đời flagship của năm Y
      // là Y-2008; hạng SE = hạng bản thường đời đó trừ 0.5.
      // SE trần không năm là SE 2016, trước 7 Plus. Năm ghi rõ
      // (SE 2024/SE2024/SE2/SE3, kể cả chỉ trong SKU) cụ thể hơn
      // tên "SE" trần nên len 2 thắng tên thiếu năm, tên đầy đủ
      // thắng SKU SE trần — như SKU cụ thể thắng tên rút gọn.
      const explicitYear = t === "se2" ? 2020 : t === "se3" ? 2022
        : /^se((?:20(?:1[6-9]|[2-9]\d)|2[1-9]\d{2}))$/.test(t) ? Number(t.slice(2))
        : /^(?:20(?:1[6-9]|[2-9]\d)|2[1-9]\d{2})$/.test(toks[i + 1] || "") ? Number(toks[i + 1]) : null;
      const year = explicitYear ?? 2016;
      const gen = year - 2008;
      const base = gen >= 18 ? 31 + (gen - 18) * 4
        : gen === 17 ? 28
        : gen >= 14 ? 16 + (gen - 14) * 4
        : gen >= 11 ? 7 + (gen - 11) * 3
        : gen === 8 ? 1.5 : gen === 7 ? 0.5 : 0.7;
      const rank = year <= 2016 ? 0.2 : base - 0.5;
      const len = explicitYear != null ? 2 : 1;
      if (!best || len > best.len) best = { rank, len };
      continue;
    }
    if (!/^\d{1,3}$/.test(t)) continue;
    const gen = Number(t);
    // Model tương lai ngoài bảng suy hạng theo đời không trần
    // (đời 3 chữ 100+ cùng công thức, cụm dài hơn thắng số lẻ)
    // (vòng 52: trần 30 làm 31 Pro Max/32 hạng 900 nên SE 2040
    // đứng trước 31 Pro Max; SE năm Y trước flagship Y-2008,
    // SE 2040 sau 31 Pro Max trước 32, đời 31/32/… tự vào vị
    // trí). Số 1-2 chữ là đời; dung lượng/năm 4 chữ đã loại.
    if (gen < 5) continue;
    const next = toks[i + 1] || "";
    const next2 = toks[i + 2] || "";
    // Số là dung lượng/model Android khác (10000mAh đã loại ở
    // regex 1-2 số; "Note 13"/"Reno 11" đã xử lý trên; số sau
    // series hãng khác không phải đời iPhone).
    if (["note", "reno", "spark", "hot", "magic", "find", "mate", "nova", "a", "v", "y"].includes(toks[i - 1] || "")) continue;
    let variant = 0; let len = 1;
    if (next === "pro" && next2 === "max") { variant = 3; len = 3; }
    else if (next === "pro") { variant = 2; len = 2; }
    else if (next === "plus") { variant = 1; len = 2; }
    else if (next === "mini") { variant = 0.5; len = 2; }
    else if (next === "e") { variant = 0.5; len = 2; }
    else if (next === "air") { variant = 0.5; len = 2; }
    else if (next === "s" && gen <= 6) { variant = 0.5; len = 2; }
    const tableHit = MODEL_TABLE.find(([seq]) =>
      seq.length === len && seq.every((w, j) => toks[i + j] === w));
    let rank: number;
    if (tableHit) rank = tableHit[1];
    else if (gen >= 18) rank = 31 + (gen - 18) * 4 + [0, 1, 2, 3][Math.floor(variant)] + (variant % 1);
    else if (gen === 17) rank = 28 + variant;
    else if (gen >= 14) rank = 16 + (gen - 14) * 4 + variant;
    else if (gen >= 11) rank = 7 + (gen - 11) * 3 + (variant === 1 ? 0.5 : variant) + (variant % 1 && variant < 1 ? 0 : 0);
    else if (gen === 8) rank = variant === 1 ? 2 : 1.5;
    else if (gen === 7) rank = variant === 1 ? 1 : 0.5;
    else rank = gen - 7 + variant; // 5/6/6s trước 7 Plus
    if (!best || len > best.len) best = { rank, len };
  }
  if (best) return best;
  if (toks.includes("x")) return { rank: 3, len: 1 };
  return null;
}

/** Hạng model: cụm model CỤ THỂ hơn thắng (như file anh gửi gộp
 * cả SKU vào text rồi khớp cụm dài nhất): tên rút gọn "13" + SKU
 * PIN-IP13PM là 13 Pro Max, không đứng trước 13 Pro; tên đầy đủ
 * "13 Pro Max" + SKU ngắn vẫn theo tên. Cùng độ cụ thể thì tên. */
export function linhKienModelRank(p: Sortable): number {
  const fromName = modelRankFromTokens(tokensOf(`${p.brand || ""} ${p.model || ""} ${p.name || ""}`));
  const fromSku = modelRankFromTokens(skuTokens(p.sku || ""));
  if (fromName && fromSku) return fromSku.len > fromName.len ? fromSku.rank : fromName.rank;
  return (fromName ?? fromSku)?.rank ?? 900;
}

export function linhKienGroupRank(p: Sortable): number {
  const toks = tokensOf(`${p.name || ""} ${p.model || ""}`);
  const skuHead = plain(p.sku || "").split(/[^a-z0-9]+/).filter(Boolean)[0] || "";
  // Keo/vật tư là nhóm Keo/Vật tư kể cả tên ghi chỗ dán ("keo dán
  // pin/màn hình"): danh từ đầu keo/vật tư/ron + SKU KEO thắng
  // chữ pin/màn phía sau, không lên nhóm Pin/Màn hình.
  if (toks[0] === "keo" || toks[0] === "ron" || hasSeq(toks, ["vat", "tu"]) || skuHead === "keo") return 7;
  if (p.kind === "pin") return 1;
  if (toks.includes("pin") || skuHead === "pin") return 1;
  if (hasSeq(toks, ["man", "hinh"]) || toks.includes("man") || skuHead === "mh") return 2;
  if (toks.includes("camera") || toks.includes("cam") || skuHead === "cam") return 3;
  if (hasSeq(toks, ["cong", "sac"]) || hasSeq(toks, ["chan", "sac"]) || skuHead === "cs") return 4;
  if (toks.includes("loa") || toks.includes("mic") || skuHead === "loa" || skuHead === "mic") return 5;
  if (toks.includes("vo") || toks.includes("lung") || skuHead === "vo") return 6;
  if (toks.includes("keo") || hasSeq(toks, ["vat", "tu"]) || toks.includes("ron")) return 7;
  return 99;
}

export function linhKienQualityRank(p: Sortable): number {
  const toks = tokensOf(`${p.name || ""} ${p.model || ""}`);
  if (toks.includes("zin")) return 1;
  if (hasSeq(toks, ["chinh", "hang"])) return 2;
  if (toks.includes("pisen")) return 3;
  if (hasSeq(toks, ["linh", "kien"])) return 4;
  if (toks.includes("incell")) return 5;
  return 99;
}

export const isLinhKienItem = (p: Pick<Product, "kind">) =>
  p.kind === "pin" || p.kind === "linh_kien";

export function compareLinhKien(a: Sortable, b: Sortable): number {
  return (
    linhKienGroupRank(a) - linhKienGroupRank(b) ||
    linhKienModelRank(a) - linhKienModelRank(b) ||
    linhKienQualityRank(a) - linhKienQualityRank(b) ||
    String(a.name || "").localeCompare(String(b.name || ""), "vi", { numeric: true }) ||
    String(a.sku || "").localeCompare(String(b.sku || ""), "vi") ||
    String(a.id || "").localeCompare(String(b.id || ""))
  );
}

/** Sắp dãy con linh kiện ngay tại vị trí cũ của chúng (như
 * sortAccessoriesInPlace): món nhóm khác giữ nguyên vị trí, tab
 * Linh kiện hiện đúng thứ tự chuẩn ở cả Android + Windows. */
export function sortLinhKienInPlace<T extends Sortable>(list: T[]): T[] {
  const slots: number[] = [];
  const items: T[] = [];
  list.forEach((p, i) => {
    if (isLinhKienItem(p)) {
      slots.push(i);
      items.push(p);
    }
  });
  items.sort(compareLinhKien);
  slots.forEach((pos, j) => {
    list[pos] = items[j];
  });
  return list;
}
