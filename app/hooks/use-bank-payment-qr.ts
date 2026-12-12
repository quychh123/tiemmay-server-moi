import { useCallback, useState } from "react";
import { trpc } from "@/lib/trpc";
import type { PaymentRequestResult } from "@/server/bankopenapi";
import { formatVnd } from "@/shared/money-engine";
import { toVietnameseErrorMessage } from "@/lib/error-message";

/**
 * Trạng thái tạo mã VietQR + kiểm tra tiền về qua Bank Open API, dùng chung
 * cho màn Bán hàng (bán hàng) và màn Đơn hàng (thu nợ). Chỉ gọi tRPC của
 * máy chủ Tiệm Máy bên mình — key Bank Open API không bao giờ xuống client.
 * Việc ghi sổ tiền vẫn do luồng checkout / thu nợ sẵn có làm; hook này chỉ
 * tạo mã QR và KIỂM TRA tiền về, không tự ghi tiền.
 */
export function useBankPaymentQr() {
  const utils = trpc.useUtils();
  const statusQuery = trpc.bank.status.useQuery(undefined, { staleTime: 60_000 });

  const [boaQr, setBoaQr] = useState<PaymentRequestResult | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);
  const [checkPaid, setCheckPaid] = useState(false);

  const createQr = useCallback(
    async (input: { amount: number; ref: string; description?: string; kind: "order" | "ticket" | "debt" }) => {
      setCreating(true);
      setCreateError(null);
      setCheckMessage(null);
      setCheckPaid(false);
      try {
        const result = await utils.client.bank.createPaymentQr.mutate(input);
        setBoaQr(result);
        return result;
      } catch (e) {
        const msg = toVietnameseErrorMessage(e, "Không tạo được mã QR — thử lại sau.");
        setCreateError(msg);
        return null;
      } finally {
        setCreating(false);
      }
    },
    [utils],
  );

  const check = useCallback(async () => {
    if (!boaQr) return false;
    setChecking(true);
    setCheckMessage(null);
    try {
      const result = await utils.client.bank.checkPayment.query({
        paymentRequestId: boaQr.paymentRequestId,
      });
      setCheckPaid(result.paid);
      setCheckMessage(
        result.paid
          ? `Đã nhận đủ ${formatVnd(result.amountReceived)} — bấm Thanh toán / Xác nhận thu để ghi sổ.`
          : result.amountReceived > 0
            ? `Mới nhận ${formatVnd(result.amountReceived)}, còn thiếu ${formatVnd(result.remaining)} (${result.statusLabel}).`
            : `Chưa thấy tiền về (${result.statusLabel}) — kiểm tra lại khách đã chuyển khoản đúng nội dung ${boaQr.code} chưa.`,
      );
      return result.paid;
    } catch (e) {
      const msg = toVietnameseErrorMessage(e, "Không kiểm tra được — thử lại sau.");
      setCheckMessage(msg);
      return false;
    } finally {
      setChecking(false);
    }
  }, [boaQr, utils]);

  const reset = useCallback(() => {
    setBoaQr(null);
    setCreateError(null);
    setCheckMessage(null);
    setCheckPaid(false);
  }, []);

  return {
    configured: statusQuery.data?.configured ?? false,
    statusLoading: statusQuery.isLoading,
    boaQr,
    creating,
    createError,
    checking,
    checkMessage,
    checkPaid,
    createQr,
    check,
    reset,
  };
}
