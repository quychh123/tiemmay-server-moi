import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { newIdemKey, useStoreData } from "@/lib/store-provider";
import {
  BOT_DRAFT_EXPIRE_MS, formatVnd,
  type BotCartDraft, type BotTicketDraft, type PaymentMethod,
} from "@/shared/money-engine";

/**
 * Hộp yêu cầu khách từ app riêng (26/12): đơn nháp + phiếu nháp nằm trong
 * dataset chung nên Android + Windows cùng nhận diện. Nhân viên xác nhận
 * mới checkout thu đủ (đường tiền sẵn có, consumed một lần) hoặc lưu phiếu
 * thật. Chữ khách render bằng <Text> (không HTML) nên injection vô hại.
 * SALES không thấy vốn/lời (nháp không chứa cost, dataset đã lọc role).
 *
 * Checker NO-GO 26/12:
 * - N1: chỉ hiện tối đa 10 yêu cầu/lần (cũ nhất trước) + nút Xem thêm, hộp
 *   không ngập thẻ khi nhiều nháp; nháp chờ quá 7 ngày ẩn (hết hạn phía
 *   server, không xóa lịch sử).
 * - V1: thẻ hiện giá lúc khách gửi vs giá kho hiện tại; xác nhận thu đủ
 *   theo giá hiện tại (server kiểm lại), giá đổi có dòng cảnh báo rõ.
 */
const PAGE_SIZE = 10;

export function CustomerRequests({ wide = false }: { wide?: boolean }) {
  const colors = useColors();
  const { dataset, checkout, confirmBotTicketDraft, cancelBotDraft, notify } = useStoreData();
  const [method, setMethod] = useState<PaymentMethod>("tien_mat");
  const [busyId, setBusyId] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const keysRef = useRef(new Map<string, string>());

  const now = Date.now();
  const fresh = (d: { status: string; createdAt: number }) =>
    d.status === "open" && now - d.createdAt <= BOT_DRAFT_EXPIRE_MS;
  const orderDrafts = (dataset?.botDrafts ?? []).filter(fresh);
  const ticketDrafts = (dataset?.botTicketDrafts ?? []).filter(fresh);
  const all: Array<{ kind: "order"; draft: BotCartDraft } | { kind: "ticket"; draft: BotTicketDraft }> = [
    ...orderDrafts.map((draft) => ({ kind: "order" as const, draft })),
    ...ticketDrafts.map((draft) => ({ kind: "ticket" as const, draft })),
  ].sort((a, b) => a.draft.createdAt - b.draft.createdAt);
  if (!all.length) return null;
  const visible = all.slice(0, visibleCount);

  const keyFor = (id: string) => {
    if (!keysRef.current.has(id)) keysRef.current.set(id, newIdemKey());
    return keysRef.current.get(id)!;
  };

  /** Tổng theo giá kho HIỆN TẠI; món đã xóa khỏi kho thì null (không đoán). */
  const currentOrderTotal = (draft: BotCartDraft): number | null => {
    let total = 0;
    for (const i of draft.items) {
      const prod = dataset?.products.find((p) => p.id === i.productId);
      if (!prod) return null;
      total += Math.trunc(prod.price) * i.qty;
    }
    return total;
  };
  const currentTicketTotal = (draft: BotTicketDraft): number | null => {
    let total = Math.max(0, Math.trunc(draft.template.labor));
    for (const part of draft.template.parts) {
      if (!part.productId) { total += Math.max(0, Math.trunc(part.price)); continue; }
      const prod = dataset?.products.find((p) => p.id === part.productId);
      if (!prod) return null;
      total += Math.max(0, Math.trunc(prod.price));
    }
    return Math.max(0, total - Math.max(0, Math.trunc(draft.template.discount)));
  };

  const confirmOrder = async (draft: BotCartDraft) => {
    if (busyId) return;
    const currentTotal = currentOrderTotal(draft);
    if (currentTotal === null) {
      notify("error", "Có món trong yêu cầu không còn trong kho. Hãy kiểm tra kho hoặc Bỏ qua yêu cầu.");
      return;
    }
    setBusyId(draft.id);
    try {
      await checkout({
        items: draft.items.map((i) => ({ productId: i.productId, qty: i.qty })),
        customerName: draft.customerName ?? "",
        customerPhone: draft.customerPhone ?? "",
        method,
        // Thu đủ theo giá hiện tại đã hiện trên thẻ; server kiểm lại lần
        // cuối, giá vừa đổi nữa thì báo rõ để làm mới (không thu sai giá).
        paidAmount: currentTotal,
        botDraftId: draft.id,
        idempotencyKey: keyFor(draft.id),
      });
    } catch {
      // store-provider đã hiện lỗi tiếng Việt; giữ khóa để bấm lại không trùng.
    } finally {
      setBusyId("");
    }
  };

  const confirmTicket = async (draftId: string) => {
    if (busyId) return;
    setBusyId(draftId);
    try {
      await confirmBotTicketDraft(draftId);
      notify("success", "Đã lưu phiếu sửa. Anh kiểm tra bảo hành/giá công trong Sửa chữa.");
    } catch {
      // lỗi đã hiện qua toast
    } finally {
      setBusyId("");
    }
  };

  return (
    <View
      testID="customer-requests"
      style={[s.box, wide && s.boxWide, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[s.title, { color: colors.foreground }]}>
        Yêu cầu khách từ app riêng ({all.length})
      </Text>
      <Text style={[s.muted, { color: colors.muted }]}>
        Chưa thu tiền, chưa trừ kho. Xác nhận mới thanh toán/lưu phiếu.
        {all.length > visible.length ? ` Đang hiện ${visible.length}/${all.length} yêu cầu cũ nhất.` : ""}
      </Text>
      <View style={s.row}>
        {([["tien_mat", "Tiền mặt"], ["chuyen_khoan", "Chuyển khoản"]] as Array<[PaymentMethod, string]>).map(([m, label]) => (
          <Pressable
            key={m}
            testID={`customer-request-method-${m}`}
            onPress={() => setMethod(m)}
            style={[s.chip, { borderColor: colors.border, backgroundColor: method === m ? colors.primary : colors.background }]}
          >
            <Text style={{ color: method === m ? "#fff" : colors.foreground, fontWeight: "800" }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {visible.map(({ kind, draft: d }) => kind === "order" ? (() => {
        const currentTotal = currentOrderTotal(d);
        const priceChanged = currentTotal !== null && currentTotal !== d.total;
        return (
          <View key={d.id} testID={`customer-order-draft-${d.id}`} style={[s.card, { borderColor: colors.border }]}>
            <Text style={[s.bold, { color: colors.foreground }]}>
              Mua hàng · {d.customerName || "Khách"}{d.customerPhone ? ` · ${d.customerPhone}` : ""}
            </Text>
            {d.items.map((i) => {
              const prod = dataset?.products.find((p) => p.id === i.productId);
              const nowPrice = prod ? Math.trunc(prod.price) : null;
              return (
                <Text key={i.productId} style={{ color: colors.foreground }}>
                  {i.name} ({i.sku}) × {i.qty} · {formatVnd(i.price * i.qty)}
                  {nowPrice !== null && nowPrice !== i.price ? ` → giá hiện tại ${formatVnd(nowPrice * i.qty)}` : ""}
                  {nowPrice === null ? " · món không còn trong kho" : ""}
                </Text>
              );
            })}
            {priceChanged ? (
              <Text testID={`customer-order-price-changed-${d.id}`} style={s.warn}>
                Giá đã thay đổi: lúc khách gửi {formatVnd(d.total)} → giá hiện tại {formatVnd(currentTotal)}.
                Xác nhận sẽ thu đủ {formatVnd(currentTotal)} theo giá hiện tại.
              </Text>
            ) : (
              <Text style={[s.bold, { color: colors.foreground }]}>
                Tổng thu đủ: {formatVnd(currentTotal ?? d.total)}
              </Text>
            )}
            <View style={s.row}>
              <Pressable
                testID={`customer-order-confirm-${d.id}`}
                disabled={busyId === d.id}
                onPress={() => void confirmOrder(d)}
                style={[s.primary, { backgroundColor: colors.primary }]}
              >
                <Text style={s.primaryText}>
                  {busyId === d.id ? "Đang xử lý…" : priceChanged ? "Xác nhận thu đủ theo giá hiện tại" : "Xác nhận thu đủ"}
                </Text>
              </Pressable>
              <Pressable
                testID={`customer-order-cancel-${d.id}`}
                disabled={busyId === d.id}
                onPress={() => void cancelBotDraft(d.id, "order").catch(() => {})}
                style={[s.ghost, { borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "800" }}>Bỏ qua</Text>
              </Pressable>
            </View>
          </View>
        );
      })() : (() => {
        const currentTotal = currentTicketTotal(d);
        const priceChanged = currentTotal !== null && currentTotal !== d.total;
        return (
          <View key={d.id} testID={`customer-ticket-draft-${d.id}`} style={[s.card, { borderColor: colors.border }]}>
            <Text style={[s.bold, { color: colors.foreground }]}>
              Sửa chữa · {d.customerName || "Khách"}{d.customerPhone ? ` · ${d.customerPhone}` : ""}
            </Text>
            <Text style={{ color: colors.foreground }}>
              {d.model}{d.imei ? ` · IMEI ${d.imei}` : ""}
            </Text>
            <Text style={{ color: colors.foreground }}>Lỗi: {d.fault}</Text>
            {d.condition ? <Text style={{ color: colors.foreground }}>Tình trạng: {d.condition}</Text> : null}
            <Text style={{ color: colors.foreground }}>Hạng mục: {d.template.label}</Text>
            <Text style={[s.bold, { color: colors.foreground }]}>
              Giá dự kiến lúc khách gửi: {formatVnd(d.total)} · Đã thu 0đ
            </Text>
            {priceChanged ? (
              <Text testID={`customer-ticket-price-changed-${d.id}`} style={s.warn}>
                Giá linh kiện đã thay đổi: giá hiện tại {formatVnd(currentTotal)} (chưa gồm tiền công tiệm báo khi tiếp nhận).
                Lưu phiếu sẽ lấy giá hiện tại.
              </Text>
            ) : null}
            <View style={s.row}>
              <Pressable
                testID={`customer-ticket-confirm-${d.id}`}
                disabled={busyId === d.id}
                onPress={() => void confirmTicket(d.id)}
                style={[s.primary, { backgroundColor: colors.primary }]}
              >
                <Text style={s.primaryText}>{busyId === d.id ? "Đang xử lý…" : "Lưu phiếu sửa"}</Text>
              </Pressable>
              <Pressable
                testID={`customer-ticket-cancel-${d.id}`}
                disabled={busyId === d.id}
                onPress={() => void cancelBotDraft(d.id, "ticket").catch(() => {})}
                style={[s.ghost, { borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "800" }}>Bỏ qua</Text>
              </Pressable>
            </View>
          </View>
        );
      })())}

      {all.length > visible.length ? (
        <Pressable
          testID="customer-requests-more"
          onPress={() => setVisibleCount((c) => c + PAGE_SIZE)}
          style={[s.ghost, { borderColor: colors.border, alignSelf: "flex-start" }]}
        >
          <Text style={{ color: colors.foreground, fontWeight: "800" }}>
            Xem thêm yêu cầu (còn {all.length - visible.length})
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16, padding: 14, marginVertical: 8, gap: 8 },
  boxWide: { marginHorizontal: 0 },
  title: { fontSize: 16, fontWeight: "800" },
  muted: { fontSize: 12.5 },
  bold: { fontWeight: "800" },
  warn: { fontWeight: "800", color: "#b45309", lineHeight: 20 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 5 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: { minHeight: 48, justifyContent: "center", borderWidth: 1, borderRadius: 999, paddingHorizontal: 14 },
  primary: { minHeight: 48, justifyContent: "center", borderRadius: 12, paddingHorizontal: 16 },
  primaryText: { color: "#fff", fontWeight: "800" },
  ghost: { minHeight: 48, justifyContent: "center", borderWidth: 1, borderRadius: 12, paddingHorizontal: 16 },
});
