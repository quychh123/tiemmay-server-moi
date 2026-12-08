// PROBE — Bank Open API, luồng thật qua procedure tRPC với fetch MOCK
// (không gọi API thật, không tiền thật, key giả).
// Luồng: tạo mã QR cho đơn -> kiểm tra lúc chưa có tiền (pending) ->
// giả lập tiền vào (đổi mock) -> kiểm tra lại (paid) -> đối soát khớp.
// Probe này PHẢI FAIL trên code cũ (chưa có router `bank` / module
// server/bankopenapi.ts) và PASS trên code mới.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("PROBE Bank Open API — tạo QR rồi đối soát tiền về", () => {
  beforeEach(() => {
    process.env.BANKOPENAPI_API_KEY = "boa_test_dummy_key_for_probe_only";
  });

  afterEach(() => {
    delete process.env.BANKOPENAPI_API_KEY;
    vi.unstubAllGlobals();
  });

  it("tạo QR -> chưa thấy tiền -> tiền vào -> đã nhận đủ -> đối soát khớp", async () => {
    // Trạng thái giả lập của Bank Open API: tiền chưa về, rồi tiền về.
    const state = { paid: false };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/payment-requests") && init?.method === "POST") {
          return jsonResponse(
            {
              id: "pr_probe_1",
              code: "TT7K3M9Q",
              status: "pending",
              amount: 1500000,
              amountReceived: 0,
              orderId: "DH-PROBE-001",
              qr: { payload: "00020101021238570010A00000072701270006970422001101234567890520400005303704540515000005802VN5908TIEM MAY6008HA NOI62620108TT7K3M9Q6304ABCD" },
              transfer: {
                bankName: "Ngân hàng TMCP Quân đội",
                bankCode: "MB",
                accountNumber: "0123456789",
                accountName: "TIEM MAY",
                amount: 1500000,
                content: "TT7K3M9Q",
              },
              hostedUrl: "https://app.bankopenapi.com/pay/pr_probe_1",
            },
            201,
          );
        }
        if (url.includes("/payment-requests/pr_probe_1")) {
          return jsonResponse({
            id: "pr_probe_1",
            status: state.paid ? "paid" : "pending",
            amount: 1500000,
            amountReceived: state.paid ? 1500000 : 0,
            transactions: state.paid
              ? [
                  {
                    id: "txn_probe_1",
                    type: "in",
                    amount: 1500000,
                    content: "NGUYEN VAN A TT7K3M9Q",
                    created_at: "2026-12-08T01:30:00.000Z",
                  },
                ]
              : [],
          });
        }
        if (url.includes("/transactions")) {
          return jsonResponse({
            data: state.paid
              ? [
                  {
                    id: "txn_probe_1",
                    type: "in",
                    amount: 1500000,
                    content: "NGUYEN VAN A TT7K3M9Q",
                    created_at: "2026-12-08T01:30:00.000Z",
                  },
                ]
              : [],
          });
        }
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );

    const ctx: TrpcContext = {
      user: null,
      internalUser: { id: 1, username: "admin", displayName: "Admin", role: "ADMIN" },
      req: { protocol: "https", headers: {} } as TrpcContext["req"],
      res: {} as TrpcContext["res"],
    };
    const caller = appRouter.createCaller(ctx);

    // 1. Tạo mã QR cho đơn 1.500.000đ.
    const qr = await caller.bank.createPaymentQr({
      amount: 1500000,
      ref: "DH-PROBE-001",
      kind: "order",
      description: "Thanh toán DH-PROBE-001",
    });
    expect(qr.code).toBe("TT7K3M9Q");
    expect(qr.qrPayload).toContain("TT7K3M9Q");
    expect(qr.qrImageDataUrl?.startsWith("data:image/png;base64,")).toBe(true);
    expect(qr.transfer.accountNumber).toBe("0123456789");
    expect(qr.transfer.content).toBe("TT7K3M9Q");

    // 2. Kiểm tra lúc chưa có tiền: chưa trả.
    const before = await caller.bank.checkPayment({ paymentRequestId: qr.paymentRequestId });
    expect(before.paid).toBe(false);
    expect(before.amountReceived).toBe(0);
    expect(before.remaining).toBe(1500000);

    // 3. Giả lập tiền vào tài khoản (đổi trạng thái mock).
    state.paid = true;

    // 4. Kiểm tra lại: đã nhận đủ.
    const after = await caller.bank.checkPayment({ paymentRequestId: qr.paymentRequestId });
    expect(after.paid).toBe(true);
    expect(after.amountReceived).toBe(1500000);
    expect(after.remaining).toBe(0);
    expect(after.transactions).toHaveLength(1);

    // 5. Đối soát theo số tiền + mã: khớp đúng giao dịch đó.
    const match = await caller.bank.matchPayment({ amount: 1500000, code: "TT7K3M9Q" });
    expect(match.matched).toBe(true);
    expect(match.transaction?.id).toBe("txn_probe_1");
  });
});
