// Bank Open API — unit test + test procedure tRPC (mock fetch, KHÔNG gọi
// API thật, KHÔNG dùng key live thật — key trong file này là chuỗi giả).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";
import {
  BankOpenApiError,
  buildQrImageDataUrl,
  createPaymentRequest,
  getBankOpenApiStatus,
  getPaymentRequest,
  listTransactions,
  matchIncomingTransaction,
  normalizeTransferCode,
  type BankFetch,
} from "../server/bankopenapi";

const DUMMY_KEY = "boa_test_dummy_key_for_tests_only";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function internalCaller() {
  const ctx: TrpcContext = {
    user: null,
    internalUser: { id: 1, username: "admin", displayName: "Admin", role: "ADMIN" },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
  return appRouter.createCaller(ctx);
}

const PAYMENT_REQUEST_BODY = {
  id: "pr_test_123",
  code: "TT7K3M9Q",
  status: "pending",
  amount: 1500000,
  amountReceived: 0,
  orderId: "DH-TEST-001",
  description: "Thanh toán DH-TEST-001",
  qr: { payload: "00020101021238570010A00000072701270006970422001101234567890520400005303704540515000005802VN5908TIEM MAY6008HA NOI62620108TT7K3M9Q6304ABCD" },
  transfer: {
    bankName: "Ngân hàng TMCP Quân đội",
    bankCode: "MB",
    accountNumber: "0123456789",
    accountName: "TIEM MAY",
    amount: 1500000,
    content: "TT7K3M9Q",
  },
  hostedUrl: "https://app.bankopenapi.com/pay/pr_test_123",
  expiresAt: "2026-12-09T00:00:00.000Z",
};

const TRANSACTIONS_BODY = {
  data: [
    {
      id: "txn_1",
      type: "in",
      amount: 1500000,
      content: "NGUYEN VAN A chuyen tien TT7K3M9Q",
      bank_account_id: "ba_1",
      created_at: "2026-12-08T01:00:00.000Z",
    },
    {
      id: "txn_2",
      type: "in",
      amount: 200000,
      content: "Mua cap sac",
      bank_account_id: "ba_1",
      created_at: "2026-12-08T02:00:00.000Z",
    },
    {
      id: "txn_3",
      type: "out",
      amount: 500000,
      content: "Rut tien",
      bank_account_id: "ba_1",
      created_at: "2026-12-08T03:00:00.000Z",
    },
  ],
};

describe("Bank Open API — hàm tạo QR / đối soát (mock fetch)", () => {
  beforeEach(() => {
    process.env.BANKOPENAPI_API_KEY = DUMMY_KEY;
    delete process.env.BANKOPENAPI_ACCOUNT_NO;
    delete process.env.BANKOPENAPI_BANK_CODE;
    delete process.env.BANKOPENAPI_ACCOUNT_NAME;
  });

  afterEach(() => {
    delete process.env.BANKOPENAPI_API_KEY;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("tạo yêu cầu thanh toán: đúng URL + Bearer + Idempotency-Key, trả code/QR/transfer", async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const fetchFn: BankFetch = async (url, init) => {
      seen.push({ url, init });
      return jsonResponse(PAYMENT_REQUEST_BODY, 201);
    };
    const result = await createPaymentRequest(
      { amount: 1500000, ref: "DH-TEST-001", description: "Thanh toán DH-TEST-001" },
      { fetchFn },
    );
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe("https://app.bankopenapi.com/api/v1/payment-requests");
    const headers = seen[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${DUMMY_KEY}`);
    expect(headers["Idempotency-Key"]).toBe("tiemmay-DHTEST001-1500000");
    expect(JSON.parse(String(seen[0]?.init?.body))).toEqual({
      amount: 1500000,
      orderId: "DH-TEST-001",
      description: "Thanh toán DH-TEST-001",
    });
    expect(result.paymentRequestId).toBe("pr_test_123");
    expect(result.code).toBe("TT7K3M9Q");
    expect(result.statusLabel).toBe("Chưa nhận tiền");
    expect(result.transfer.accountNumber).toBe("0123456789");
    expect(result.transfer.content).toBe("TT7K3M9Q");
    expect(result.qrPayload).toContain("TT7K3M9Q");
    expect(result.qrImageDataUrl?.startsWith("data:image/png;base64,")).toBe(true);
    expect(result.hostedUrl).toBe("https://app.bankopenapi.com/pay/pr_test_123");
  });

  it("vẽ ảnh QR từ chuỗi payload thật (thư viện qrcode)", async () => {
    const url = await buildQrImageDataUrl("00020101021238570010A0000007270127000697042200110123456789");
    expect(url?.startsWith("data:image/png;base64,")).toBe(true);
    expect((url ?? "").length).toBeGreaterThan(500);
    expect(await buildQrImageDataUrl(null)).toBeNull();
  });

  it("chưa cấu hình key -> lỗi tiếng Việt NOT_CONFIGURED, không gọi mạng", async () => {
    delete process.env.BANKOPENAPI_API_KEY;
    const fetchFn: BankFetch = async () => {
      throw new Error("must not be called");
    };
    await expect(createPaymentRequest({ amount: 100000, ref: "DH-1" }, { fetchFn })).rejects.toMatchObject({
      code: "NOT_CONFIGURED",
    });
    try {
      await createPaymentRequest({ amount: 100000, ref: "DH-1" }, { fetchFn });
      throw new Error("expected throw");
    } catch (e) {
      expect(e instanceof BankOpenApiError).toBe(true);
      expect((e as Error).message).toContain("BANKOPENAPI_API_KEY");
    }
  });

  it("số tiền <= 0 hoặc thiếu mã đơn -> lỗi kiểm tra đầu vào (không gọi API)", async () => {
    const fetchFn: BankFetch = async () => {
      throw new Error("must not be called");
    };
    await expect(createPaymentRequest({ amount: 0, ref: "DH-1" }, { fetchFn })).rejects.toMatchObject({
      code: "INVALID_AMOUNT",
    });
    await expect(createPaymentRequest({ amount: 1000, ref: "  " }, { fetchFn })).rejects.toMatchObject({
      code: "INVALID_REF",
    });
  });

  it("API trả 401 -> lỗi tiếng Việt nói rõ key sai/hết hạn", async () => {
    const fetchFn: BankFetch = async () =>
      jsonResponse({ error: { code: "unauthorized", message: "Invalid API key" } }, 401);
    await expect(createPaymentRequest({ amount: 100000, ref: "DH-1" }, { fetchFn })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    try {
      await createPaymentRequest({ amount: 100000, ref: "DH-1" }, { fetchFn });
      throw new Error("expected throw");
    } catch (e) {
      expect((e as Error).message).toContain("API key");
    }
  });

  it("API trả 429 -> lỗi tiếng Việt RATE_LIMITED", async () => {
    const fetchFn: BankFetch = async () => jsonResponse({ error: { code: "rate_limited" } }, 429);
    await expect(createPaymentRequest({ amount: 100000, ref: "DH-1" }, { fetchFn })).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("kiểm tra yêu cầu: pending -> chưa trả; paid -> đã trả đủ + giao dịch khớp", async () => {
    const pendingFn: BankFetch = async () =>
      jsonResponse({ ...PAYMENT_REQUEST_BODY, status: "pending", amountReceived: 0, transactions: [] });
    const before = await getPaymentRequest("pr_test_123", { fetchFn: pendingFn });
    expect(before.paid).toBe(false);
    expect(before.remaining).toBe(1500000);
    expect(before.statusLabel).toBe("Chưa nhận tiền");

    const paidFn: BankFetch = async () =>
      jsonResponse({
        ...PAYMENT_REQUEST_BODY,
        status: "paid",
        amountReceived: 1500000,
        transactions: [TRANSACTIONS_BODY.data[0]],
      });
    const after = await getPaymentRequest("pr_test_123", { fetchFn: paidFn });
    expect(after.paid).toBe(true);
    expect(after.remaining).toBe(0);
    expect(after.transactions).toHaveLength(1);
    expect(after.transactions[0]?.content).toContain("TT7K3M9Q");
  });

  it("kiểm tra yêu cầu không tồn tại -> 404 tiếng Việt NOT_FOUND", async () => {
    const fetchFn: BankFetch = async () => jsonResponse({ error: { code: "not_found" } }, 404);
    await expect(getPaymentRequest("pr_khong_co", { fetchFn })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("liệt kê giao dịch: lọc loại + khoảng thời gian ở phía mình", async () => {
    const fetchFn: BankFetch = async () => jsonResponse(TRANSACTIONS_BODY);
    const all = await listTransactions({}, { fetchFn });
    expect(all).toHaveLength(3);
    const incoming = await listTransactions({ type: "in" }, { fetchFn });
    expect(incoming).toHaveLength(2);
    const after2h = await listTransactions({ from: "2026-12-08T02:30:00.000Z" }, { fetchFn });
    expect(after2h.map((t) => t.id)).toEqual(["txn_3"]);
  });

  it("đối soát theo số tiền + mã: khớp khi khách ghi 'tt 7k3m9q' (hoa thường/dấu cách)", async () => {
    const fetchFn: BankFetch = async () => jsonResponse(TRANSACTIONS_BODY);
    const hit = await matchIncomingTransaction({ amount: 1500000, code: "tt 7k3m9q" }, { fetchFn });
    expect(hit.matched).toBe(true);
    expect(hit.transaction?.id).toBe("txn_1");
    const missAmount = await matchIncomingTransaction({ amount: 1500001, code: "TT7K3M9Q" }, { fetchFn });
    expect(missAmount.matched).toBe(false);
    const missCode = await matchIncomingTransaction({ amount: 1500000, code: "TTXXXXXX" }, { fetchFn });
    expect(missCode.matched).toBe(false);
  });

  it("đối soát theo paymentRequestId: dùng giao dịch Bank Open API đã khớp sẵn", async () => {
    const fetchFn: BankFetch = async () =>
      jsonResponse({
        ...PAYMENT_REQUEST_BODY,
        status: "paid",
        amountReceived: 1500000,
        transactions: [TRANSACTIONS_BODY.data[0]],
      });
    const hit = await matchIncomingTransaction(
      { amount: 1500000, paymentRequestId: "pr_test_123" },
      { fetchFn },
    );
    expect(hit.matched).toBe(true);
    expect(hit.transaction?.id).toBe("txn_1");
  });

  it("chuẩn hóa mã chuyển khoản theo luật đọc mã của Bank Open API", () => {
    expect(normalizeTransferCode("tt 7k3m9q")).toBe("TT7K3M9Q");
    expect(normalizeTransferCode("TT-7K3M9Q!")).toBe("TT7K3M9Q");
  });

  it("status: chưa cấu hình thì configured=false; có key + TK thì chỉ lộ 4 số cuối", () => {
    delete process.env.BANKOPENAPI_API_KEY;
    expect(getBankOpenApiStatus().configured).toBe(false);
    process.env.BANKOPENAPI_API_KEY = DUMMY_KEY;
    process.env.BANKOPENAPI_ACCOUNT_NO = "0123456789";
    process.env.BANKOPENAPI_BANK_CODE = "MB";
    process.env.BANKOPENAPI_ACCOUNT_NAME = "TIEM MAY";
    const st = getBankOpenApiStatus();
    expect(st.configured).toBe(true);
    expect(st.hasAccount).toBe(true);
    expect(st.accountLast4).toBe("6789");
    expect(JSON.stringify(st)).not.toContain("0123456789");
    expect(JSON.stringify(st)).not.toContain(DUMMY_KEY);
  });
});

describe("Bank Open API — procedure tRPC (mock fetch toàn cục)", () => {
  beforeEach(() => {
    process.env.BANKOPENAPI_API_KEY = DUMMY_KEY;
  });

  afterEach(() => {
    delete process.env.BANKOPENAPI_API_KEY;
    vi.unstubAllGlobals();
  });

  it("bank.status + bank.createPaymentQr + bank.checkPayment qua caller", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/payment-requests") && url.includes("api/v1")) {
        return jsonResponse(PAYMENT_REQUEST_BODY, 201);
      }
      return jsonResponse({ ...PAYMENT_REQUEST_BODY, status: "paid", amountReceived: 1500000, transactions: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const caller = internalCaller();

    const status = await caller.bank.status();
    expect(status.configured).toBe(true);

    const qr = await caller.bank.createPaymentQr({
      amount: 1500000,
      ref: "DH-TEST-001",
      kind: "order",
    });
    expect(qr.code).toBe("TT7K3M9Q");
    expect(qr.qrImageDataUrl?.startsWith("data:image/png;base64,")).toBe(true);

    const check = await caller.bank.checkPayment({ paymentRequestId: "pr_test_123" });
    expect(check.paid).toBe(true);
    expect(check.amountReceived).toBe(1500000);
  });

  it("bank.createPaymentQr khi chưa cấu hình key -> PRECONDITION_FAILED tiếng Việt", async () => {
    delete process.env.BANKOPENAPI_API_KEY;
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("must not be called");
    }));
    const caller = internalCaller();
    await expect(
      caller.bank.createPaymentQr({ amount: 100000, ref: "DH-1", kind: "order" }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    try {
      await caller.bank.createPaymentQr({ amount: 100000, ref: "DH-1", kind: "order" });
      throw new Error("expected throw");
    } catch (e) {
      expect((e as Error).message).toContain("BANKOPENAPI_API_KEY");
    }
  });

  it("bank.listTransactions + bank.matchPayment qua caller", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(TRANSACTIONS_BODY)));
    const caller = internalCaller();
    const txns = await caller.bank.listTransactions({ type: "in" });
    expect(txns).toHaveLength(2);
    const match = await caller.bank.matchPayment({ amount: 1500000, code: "TT7K3M9Q" });
    expect(match.matched).toBe(true);
    expect(match.transaction?.id).toBe("txn_1");
    const noMatch = await caller.bank.matchPayment({ amount: 999999, code: "TT7K3M9Q" });
    expect(noMatch.matched).toBe(false);
  });
});
