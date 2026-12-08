// Bank Open API — VietQR + đối soát giao dịch, chạy trên máy chủ Tiệm Máy
// (repo-new, server mới tiemmay-api). KHÔNG đụng máy chủ cũ 0749.
//
// Tài liệu chính thức đã đọc:
//   - https://bankopenapi.com/tai-lieu (Tài liệu API — trạng thái endpoint)
//   - https://bankopenapi.com/tich-hop (REST API, webhook, sandbox và MCP)
//   - https://registry.npmjs.org/bankopenapi (SDK chính thức bankopenapi 0.6.0)
// Base URL: https://app.bankopenapi.com/api/v1
// Xác thực: header `Authorization: Bearer <API key>` — CHỈ gọi từ backend,
// API không mở CORS nên key không bao giờ lọt ra trình duyệt/app khách.
// Key tiền tố boa_test_ (sandbox) / boa_live_ (dữ liệu thật), giới hạn
// 100 request/phút/key (429 kèm Retry-After).
//
// Cấu hình (biến môi trường trên Render của service tiemmay-api — chỉ tên
// biến, KHÔNG ghi giá trị vào code/báo cáo/log):
//   BANKOPENAPI_API_KEY        (bắt buộc) key Bank Open API.
//   BANKOPENAPI_BASE_URL       (tùy chọn) mặc định https://app.bankopenapi.com/api/v1
//   BANKOPENAPI_ACCOUNT_NO     (tùy chọn) số TK nhận tiền, để hiển thị.
//   BANKOPENAPI_BANK_CODE      (tùy chọn) mã ngân hàng, để hiển thị.
//   BANKOPENAPI_ACCOUNT_NAME   (tùy chọn) tên chủ TK, để hiển thị.
// Lưu ý: tài khoản ngân hàng nhận tiền được LIÊN KẾT TRONG APP BankOpenAPI
// (chủ TK xác nhận bằng OTP ngân hàng); tạo payment request chỉ cần số tiền
// + mã đơn — Bank Open API tự dùng tài khoản đã liên kết đó. Ba biến
// ACCOUNT_NO / BANK_CODE / ACCOUNT_NAME chỉ để hiển thị/trạng thái, không
// phải tài khoản tạo QR. File env anh gửi chỉ có BANKOPENAPI_API_KEY, không
// có số TK / tên ngân hàng / tên chủ TK nên 3 biến này để trống mặc định.
//
// Cả 2 chức năng cửa hàng cần đều được API hỗ trợ:
//   (1) Tạo mã VietQR: POST /v1/payment-requests -> code chuyển khoản
//       (TT...), qr.payload (chuỗi VietQR chuẩn NAPAS), hostedUrl.
//   (2) Đối soát: GET /v1/payment-requests/{id} (trạng thái + giao dịch đã
//       khớp) và GET /v1/transactions (lịch sử giao dịch).
// Bank Open API KHÔNG có API chuyển tiền đi — chỉ nhận/đọc tiền về.

export const BANKOPENAPI_DEFAULT_BASE_URL = "https://app.bankopenapi.com/api/v1";

// Trạng thái Bank Open API trả về (chuỗi trạng thái theo tài liệu + SDK):
// pending = chờ tiền về, underpaid = nhận thiếu, paid = nhận đủ,
// cancelled = đã hủy, expired = hết hạn.
export const BANK_PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Chưa nhận tiền",
  underpaid: "Đã nhận một phần (thiếu tiền)",
  paid: "Đã nhận đủ tiền",
  cancelled: "Đã hủy yêu cầu",
  expired: "Đã hết hạn thanh toán",
};

export function paymentStatusLabel(status: string): string {
  return BANK_PAYMENT_STATUS_LABELS[status] ?? `Trạng thái: ${status}`;
}

export class BankOpenApiError extends Error {
  code: string;
  status?: number;
  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = "BankOpenApiError";
    this.code = code;
    this.status = status;
  }
}

export interface BankOpenApiConfig {
  /** Key đã được cấu hình chưa (chỉ boolean — không bao giờ lộ key). */
  configured: boolean;
  baseUrl: string;
  accountNo: string;
  bankCode: string;
  accountName: string;
}

export interface BankOpenApiStatus {
  configured: boolean;
  hasAccount: boolean;
  bankCode: string;
  accountName: string;
  /** Chỉ 4 số cuối số TK — đủ để nhận diện, không lộ toàn bộ số TK. */
  accountLast4: string;
}

export interface BankTransferInfo {
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  content: string;
}

export interface PaymentRequestResult {
  paymentRequestId: string;
  /** Mã chuyển khoản ngắn (vd TT7K3M9Q) — khách ghi vào nội dung CK. */
  code: string;
  status: string;
  statusLabel: string;
  amount: number;
  amountReceived: number;
  /** Chuỗi VietQR chuẩn NAPAS do Bank Open API trả (qr.payload). */
  qrPayload: string | null;
  /** Ảnh QR (PNG data URL) vẽ từ qrPayload ngay trên server — null nếu
   *  không có payload hoặc thư viện vẽ QR không khả dụng lúc chạy. */
  qrImageDataUrl: string | null;
  transfer: BankTransferInfo;
  /** Trang thanh toán có sẵn của Bank Open API (hiện VietQR + tự báo đã nhận). */
  hostedUrl: string | null;
  expiresAt: string | null;
}

export interface BankTransaction {
  id: string;
  type: "in" | "out" | "unknown";
  amount: number;
  content: string;
  bankAccountId: string | null;
  createdAt: string | null;
}

export interface PaymentCheckResult {
  paymentRequestId: string;
  status: string;
  statusLabel: string;
  paid: boolean;
  amountExpected: number;
  amountReceived: number;
  remaining: number;
  transactions: BankTransaction[];
}

export interface CreatePaymentRequestInput {
  amount: number;
  /** Mã tham chiếu của tiệm: mã đơn / mã phiếu (vd DH..., hoặc BAN-... khi chưa có đơn). */
  ref: string;
  description?: string;
  kind?: "order" | "ticket" | "debt";
}

export interface ListTransactionsInput {
  from?: string;
  to?: string;
  type?: "in" | "out";
  limit?: number;
}

export type BankFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface BankOpenApiDeps {
  env?: NodeJS.ProcessEnv;
  fetchFn?: BankFetch;
}

function readEnv(deps?: BankOpenApiDeps): NodeJS.ProcessEnv {
  return deps?.env ?? process.env;
}

function readApiKey(deps?: BankOpenApiDeps): string {
  return (readEnv(deps).BANKOPENAPI_API_KEY ?? "").trim();
}

export function getBankOpenApiConfig(deps?: BankOpenApiDeps): BankOpenApiConfig {
  const env = readEnv(deps);
  return {
    configured: readApiKey(deps).length > 0,
    baseUrl: (env.BANKOPENAPI_BASE_URL ?? "").trim() || BANKOPENAPI_DEFAULT_BASE_URL,
    accountNo: (env.BANKOPENAPI_ACCOUNT_NO ?? "").trim(),
    bankCode: (env.BANKOPENAPI_BANK_CODE ?? "").trim(),
    accountName: (env.BANKOPENAPI_ACCOUNT_NAME ?? "").trim(),
  };
}

/** Trạng thái an toàn để trả về client (không chứa key, số TK chỉ 4 số cuối). */
export function getBankOpenApiStatus(deps?: BankOpenApiDeps): BankOpenApiStatus {
  const cfg = getBankOpenApiConfig(deps);
  return {
    configured: cfg.configured,
    hasAccount: cfg.accountNo.length > 0,
    bankCode: cfg.bankCode,
    accountName: cfg.accountName,
    accountLast4: cfg.accountNo.length > 4 ? cfg.accountNo.slice(-4) : "",
  };
}

/** Chuẩn hóa mã chuyển khoản để đối soát: Bank Open API đọc mã không phân
 *  biệt hoa thường, bỏ qua dấu cách và ký tự đặc biệt. */
export function normalizeTransferCode(code: string): string {
  return (code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** API có thể bọc payload trong { data: {...} } — mở bọc nếu có. */
function unwrapData(body: unknown): Record<string, unknown> {
  const rec = asRecord(body);
  if (rec.data !== undefined && rec.data !== null && typeof rec.data === "object") {
    return asRecord(rec.data);
  }
  return rec;
}

function unwrapList(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  const rec = asRecord(body);
  if (Array.isArray(rec.data)) return rec.data as unknown[];
  if (Array.isArray(rec.transactions)) return rec.transactions as unknown[];
  if (Array.isArray(rec.items)) return rec.items as unknown[];
  return [];
}

function errorMessageFromBody(body: unknown): string {
  const rec = asRecord(body);
  const err = asRecord(rec.error);
  return asString(err.message) || asString(rec.message) || asString(err.code) || "";
}

function mapHttpError(status: number, bodyText: string): BankOpenApiError {
  let body: unknown = null;
  try {
    body = bodyText ? JSON.parse(bodyText) : null;
  } catch {
    body = null;
  }
  const detail = errorMessageFromBody(body);
  const suffix = detail ? ` (${detail})` : "";
  if (status === 401) {
    return new BankOpenApiError(
      "UNAUTHORIZED",
      `API key Bank Open API không đúng hoặc đã hết hạn — kiểm tra lại biến BANKOPENAPI_API_KEY trên máy chủ.${suffix}`,
      status,
    );
  }
  if (status === 403) {
    return new BankOpenApiError(
      "FORBIDDEN",
      `API key Bank Open API không có quyền thực hiện thao tác này.${suffix}`,
      status,
    );
  }
  if (status === 404) {
    return new BankOpenApiError(
      "NOT_FOUND",
      `Không tìm thấy yêu cầu thanh toán / giao dịch này trên Bank Open API.${suffix}`,
      status,
    );
  }
  if (status === 429) {
    return new BankOpenApiError(
      "RATE_LIMITED",
      `Gọi Bank Open API quá nhanh (giới hạn 100 request/phút) — chờ một lát rồi thử lại.${suffix}`,
      status,
    );
  }
  if (status >= 500) {
    return new BankOpenApiError(
      "UPSTREAM_ERROR",
      `Bank Open API đang lỗi (mã ${status}) — thử lại sau vài phút.${suffix}`,
      status,
    );
  }
  return new BankOpenApiError(
    "API_ERROR",
    `Bank Open API trả lỗi (mã ${status})${suffix}`,
    status,
  );
}

async function boaFetch(
  path: string,
  opts: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
    deps?: BankOpenApiDeps;
  },
): Promise<unknown> {
  const cfg = getBankOpenApiConfig(opts.deps);
  const apiKey = readApiKey(opts.deps);
  if (!apiKey) {
    throw new BankOpenApiError(
      "NOT_CONFIGURED",
      "Chưa cấu hình Bank Open API — thêm biến BANKOPENAPI_API_KEY vào biến môi trường của máy chủ tiemmay-api trên Render rồi deploy lại.",
    );
  }
  const fetchFn: BankFetch = opts.deps?.fetchFn ?? fetch;
  const headers: Record<string, string> = {
    // Key chỉ đi trong header Authorization của gọi server-to-server;
    // không bao giờ log header này, không bao giờ trả về client.
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  let res: Response;
  try {
    res = await fetchFn(`${cfg.baseUrl.replace(/\/$/, "")}${path}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new BankOpenApiError(
      "NETWORK_ERROR",
      "Không kết nối được tới Bank Open API — kiểm tra mạng của máy chủ rồi thử lại.",
    );
  }
  const text = await res.text();
  if (!res.ok) throw mapHttpError(res.status, text);
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new BankOpenApiError("API_ERROR", "Bank Open API trả về dữ liệu không phải JSON.");
  }
}

/**
 * Vẽ chuỗi VietQR (qr.payload) thành ảnh PNG data URL ngay trên server.
 * Dùng gói `qrcode` (đã có sẵn trong cây app, scripts/generate_qr.mjs cũng
 * dùng gói này). Import động + try/catch: nếu gói không khả dụng lúc chạy
 * (vd deploy chỉ cài dependencies) thì trả null để client dùng QR tĩnh dự
 * phòng từ thông tin chuyển khoản — server không được sập vì thiếu gói vẽ QR.
 */
export async function buildQrImageDataUrl(payload: string | null): Promise<string | null> {
  if (!payload) return null;
  try {
    const mod = (await import("qrcode")) as unknown as {
      toDataURL?: (text: string, opts?: Record<string, unknown>) => Promise<string>;
      default?: { toDataURL?: (text: string, opts?: Record<string, unknown>) => Promise<string> };
    };
    const toDataURL = mod.toDataURL ?? mod.default?.toDataURL;
    if (typeof toDataURL !== "function") return null;
    return await toDataURL(payload, { width: 512, margin: 1 });
  } catch {
    return null;
  }
}

function parseTransfer(raw: Record<string, unknown>, fallbackAmount: number, fallbackContent: string): BankTransferInfo {
  return {
    bankName: asString(raw.bankName ?? raw.bank_name),
    bankCode: asString(raw.bankCode ?? raw.bank_code),
    accountNumber: asString(raw.accountNumber ?? raw.account_number),
    accountName: asString(raw.accountName ?? raw.account_name),
    amount: asNumber(raw.amount) || fallbackAmount,
    content: asString(raw.content) || fallbackContent,
  };
}

function parseTransaction(raw: unknown): BankTransaction {
  const r = asRecord(raw);
  const typeRaw = asString(r.type ?? r.direction ?? r.kind).toLowerCase();
  const type: BankTransaction["type"] =
    typeRaw === "in" || typeRaw === "credit" || typeRaw === "received" || typeRaw === "incoming"
      ? "in"
      : typeRaw === "out" || typeRaw === "debit" || typeRaw === "sent" || typeRaw === "outgoing"
        ? "out"
        : "unknown";
  return {
    id: asString(r.id ?? r.transactionId ?? r.transaction_id),
    type,
    amount: asNumber(r.amount),
    content: asString(r.content ?? r.description ?? r.memo ?? r.note),
    bankAccountId: asString(r.bankAccountId ?? r.bank_account_id) || null,
    createdAt: asString(r.createdAt ?? r.created_at ?? r.occurredAt ?? r.occurred_at ?? r.timestamp) || null,
  };
}

/** Tạo yêu cầu thanh toán VietQR cho 1 đơn / phiếu / khoản thu nợ.
 *  Gọi POST /v1/payment-requests { amount, orderId, description }.
 *  Idempotency-Key = tiemmay-{ref}-{amount}: bấm tạo lại cùng đơn + cùng
 *  số tiền trong 24 giờ chỉ trả về yêu cầu cũ, không tạo trùng. */
export async function createPaymentRequest(
  input: CreatePaymentRequestInput,
  deps?: BankOpenApiDeps,
): Promise<PaymentRequestResult> {
  const amount = Math.trunc(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new BankOpenApiError("INVALID_AMOUNT", "Số tiền phải là số nguyên đồng lớn hơn 0.");
  }
  const ref = String(input.ref ?? "").trim();
  if (!ref) {
    throw new BankOpenApiError("INVALID_REF", "Thiếu mã đơn / mã phiếu để tạo mã QR.");
  }
  if (ref.length > 64) {
    throw new BankOpenApiError("INVALID_REF", "Mã đơn / mã phiếu quá dài (tối đa 64 ký tự).");
  }
  const description = String(input.description ?? "").slice(0, 200) || `Thanh toán ${ref}`;
  const idempotencyKey = `tiemmay-${normalizeTransferCode(ref) || "REF"}-${amount}`.slice(0, 128);

  const body = await boaFetch("/payment-requests", {
    method: "POST",
    body: { amount, orderId: ref, description },
    idempotencyKey,
    deps,
  });
  const r = unwrapData(body);
  const qr = asRecord(r.qr);
  const transfer = asRecord(r.transfer);
  const code = asString(r.code);
  const qrPayload = asString(qr.payload) || null;
  // Ảnh QR dự phòng: một số phản hồi có sẵn ảnh SVG/URL — ưu tiên payload
  // vẽ lại trên server, nếu không vẽ được thì client dùng transfer để vẽ
  // QR tĩnh (img.vietqr.io) với đúng mã chuyển khoản này.
  const qrImageDataUrl = await buildQrImageDataUrl(qrPayload);
  const status = asString(r.status) || "pending";
  return {
    paymentRequestId: asString(r.id),
    code,
    status,
    statusLabel: paymentStatusLabel(status),
    amount: asNumber(r.amount) || amount,
    amountReceived: asNumber(r.amountReceived ?? r.amount_received),
    qrPayload,
    qrImageDataUrl,
    transfer: parseTransfer(transfer, amount, code),
    hostedUrl: asString(r.hostedUrl ?? r.hosted_url) || null,
    expiresAt: asString(r.expiresAt ?? r.expires_at) || null,
  };
}

/** Kiểm tra 1 yêu cầu thanh toán: GET /v1/payment-requests/{id} — trạng thái
 *  + số tiền đã nhận + các giao dịch đã khớp. */
export async function getPaymentRequest(
  paymentRequestId: string,
  deps?: BankOpenApiDeps,
): Promise<PaymentCheckResult> {
  const id = String(paymentRequestId ?? "").trim();
  if (!id) {
    throw new BankOpenApiError("INVALID_ID", "Thiếu mã yêu cầu thanh toán để kiểm tra.");
  }
  const body = await boaFetch(`/payment-requests/${encodeURIComponent(id)}`, { deps });
  const r = unwrapData(body);
  const amountExpected = asNumber(r.amount);
  const amountReceived = asNumber(r.amountReceived ?? r.amount_received);
  const status = asString(r.status) || "pending";
  const txns = unwrapList(r.transactions).map(parseTransaction);
  return {
    paymentRequestId: id,
    status,
    statusLabel: paymentStatusLabel(status),
    paid: status === "paid" || (amountExpected > 0 && amountReceived >= amountExpected),
    amountExpected,
    amountReceived,
    remaining: Math.max(0, amountExpected - amountReceived),
    transactions: txns,
  };
}

/** Liệt kê giao dịch: GET /v1/transactions (phân trang cursor: limit,
 *  starting_after — theo tài liệu). Lọc theo tài khoản/loại/thời gian mà
 *  tài liệu không ghi rõ tên tham số nên lọc ở phía mình sau khi lấy về,
 *  không bịa tên tham số query. */
export async function listTransactions(
  input: ListTransactionsInput = {},
  deps?: BankOpenApiDeps,
): Promise<BankTransaction[]> {
  const limit = Math.min(100, Math.max(1, Math.trunc(input.limit ?? 50) || 50));
  const body = await boaFetch(`/transactions?limit=${limit}`, { deps });
  let txns = unwrapList(body).map(parseTransaction);
  if (input.type) txns = txns.filter((t) => t.type === input.type);
  if (input.from) {
    const from = Date.parse(input.from);
    if (Number.isFinite(from)) txns = txns.filter((t) => !t.createdAt || Date.parse(t.createdAt) >= from);
  }
  if (input.to) {
    const to = Date.parse(input.to);
    if (Number.isFinite(to)) txns = txns.filter((t) => !t.createdAt || Date.parse(t.createdAt) <= to);
  }
  return txns;
}

/** Đối soát 1 khoản thu: tìm giao dịch tiền VÀO khớp số tiền + mã chuyển
 *  khoản trong nội dung. Ưu tiên kiểm tra theo paymentRequestId (giao dịch
 *  Bank Open API đã khớp sẵn); nếu không có id thì quét lịch sử gần đây và
 *  khớp theo số tiền + mã (không phân biệt hoa thường / dấu cách / ký tự
 *  đặc biệt, đúng luật đọc mã của Bank Open API). */
export async function matchIncomingTransaction(
  input: { amount: number; code?: string; paymentRequestId?: string; from?: string; to?: string },
  deps?: BankOpenApiDeps,
): Promise<{ matched: boolean; transaction: BankTransaction | null; checked: number }> {
  const amount = Math.trunc(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new BankOpenApiError("INVALID_AMOUNT", "Số tiền đối soát phải là số nguyên đồng lớn hơn 0.");
  }
  if (input.paymentRequestId) {
    const check = await getPaymentRequest(input.paymentRequestId, deps);
    const hit = check.transactions.find(
      (t) => t.type !== "out" && t.amount === amount,
    );
    return { matched: Boolean(hit), transaction: hit ?? null, checked: check.transactions.length };
  }
  const code = normalizeTransferCode(input.code ?? "");
  const txns = await listTransactions({ from: input.from, to: input.to, type: "in", limit: 100 }, deps);
  const hit =
    txns.find(
      (t) =>
        t.amount === amount &&
        (code === "" || normalizeTransferCode(t.content).includes(code)),
    ) ?? null;
  return { matched: Boolean(hit), transaction: hit, checked: txns.length };
}
