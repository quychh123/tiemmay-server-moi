import React, { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { formatVnd, type Product } from "@/shared/money-engine";
import { LocalRuleBot } from "./BotProvider";
import { BOT_LABEL, BOT_SUBLABEL, type BotRepairTemplate } from "./bot.types";
import { botEnabledOnPlatform } from "./bot-context";

/** Panel Bot nội bộ — CHỈ Android. Windows (web) không render Bot. */
export function BotSalesPanel({
  products,
  onAddToCart,
  onGoCheckout,
}: {
  products: readonly Product[];
  onAddToCart: (product: Product, qty: number) => Promise<void>;
  onGoCheckout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [skuText, setSkuText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => LocalRuleBot.sellableProducts(products), [products]);
  const selected = items.find((p) => p.id === selectedId) ?? null;
  if (!botEnabledOnPlatform(Platform.OS)) return null;

  const pickBySku = () => {
    const found = LocalRuleBot.findBySku(products, skuText);
    if (!found) {
      setMessage(LocalRuleBot.skuError());
      return;
    }
    setSelectedId(found.id);
    setQty(1);
    setMessage("");
  };

  return (
    <View style={styles.wrap}>
      <Pressable style={styles.openBtn} onPress={() => setOpen((v) => !v)} accessibilityLabel="Chat Bot AI">
        <Text style={styles.openBtnText}>Chat Bot AI</Text>
      </Pressable>
      {open ? (
        <View style={styles.panel}>
          <Text style={styles.title}>{BOT_LABEL}</Text>
          <Text style={styles.sub}>{BOT_SUBLABEL}</Text>
          <View style={styles.row}>
            <TextInput
              style={styles.input}
              value={skuText}
              onChangeText={setSkuText}
              placeholder="Gõ SKU chính xác"
              autoCapitalize="characters"
            />
            <Pressable style={styles.smallBtn} onPress={pickBySku}>
              <Text style={styles.smallBtnText}>Nhận diện</Text>
            </Pressable>
          </View>
          {items.slice(0, 12).map((p) => (
            <Pressable
              key={p.id}
              style={[styles.item, selectedId === p.id && styles.itemActive]}
              onPress={() => { setSelectedId(p.id); setQty(1); setMessage(""); }}
            >
              <Text style={styles.itemName}>{p.name}</Text>
              <Text style={styles.itemMeta}>{p.sku || "Chưa SKU"} · {formatVnd(p.price)} · Còn {p.qty}</Text>
            </Pressable>
          ))}
          {selected ? (
            <View style={styles.detail}>
              <Text style={styles.detailText}>
                Anh đang chọn {selected.name}. Em đã nhận diện mã {selected.sku || "—"}, giá {formatVnd(selected.price)} và tồn kho hiện tại còn {selected.qty} món.
              </Text>
              <View style={styles.row}>
                <Pressable style={styles.qtyBtn} onPress={() => setQty((q) => Math.max(1, q - 1))}><Text style={styles.qtyText}>−</Text></Pressable>
                <Text style={styles.qtyNum}>{qty}</Text>
                <Pressable style={styles.qtyBtn} onPress={() => setQty((q) => q + 1)}><Text style={styles.qtyText}>+</Text></Pressable>
                <Text style={styles.detailText}>Thành tiền: {formatVnd(selected.price * qty)}</Text>
              </View>
              <Pressable
                style={styles.primaryBtn}
                disabled={busy}
                onPress={async () => {
                  setBusy(true);
                  try {
                    await onAddToCart(selected, qty);
                    setMessage("Đã thêm vào giỏ app chính. Anh kiểm tra và xác nhận thanh toán bên dưới.");
                  } catch (e) {
                    setMessage(e instanceof Error ? e.message : "Không thêm được vào giỏ, hãy thử lại.");
                  } finally { setBusy(false); }
                }}
              >
                <Text style={styles.primaryBtnText}>Thêm vào giỏ bán nhanh</Text>
              </Pressable>
              <Pressable style={styles.ghostBtn} onPress={onGoCheckout}>
                <Text style={styles.ghostBtnText}>Đưa sang thanh toán app chính</Text>
              </Pressable>
            </View>
          ) : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export function BotRepairPanel({
  products,
  onFillTicket,
}: {
  products: readonly Product[];
  onFillTicket: (template: BotRepairTemplate, discount: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modelText, setModelText] = useState("");
  const [discountText, setDiscountText] = useState("0");
  const [message, setMessage] = useState("");
  const templates = useMemo(() => LocalRuleBot.repairTemplates(products, modelText), [products, modelText]);
  const selected = templates.find((t) => t.id === selectedId) ?? null;
  const discount = Math.max(0, Math.trunc(Number(discountText.replace(/[^\d]/g, "")) || 0));
  const totals = selected ? LocalRuleBot.repairTotals(selected, discount) : null;
  if (!botEnabledOnPlatform(Platform.OS)) return null;

  return (
    <View style={styles.wrap}>
      <Pressable style={styles.openBtn} onPress={() => setOpen((v) => !v)} accessibilityLabel="Chat Bot AI sửa chữa">
        <Text style={styles.openBtnText}>Chat Bot AI sửa chữa</Text>
      </Pressable>
      {open ? (
        <View style={styles.panel}>
          <Text style={styles.title}>{BOT_LABEL}</Text>
          <Text style={styles.sub}>{BOT_SUBLABEL}</Text>
          <TextInput
            style={styles.input}
            value={modelText}
            onChangeText={setModelText}
            placeholder="Đời máy, ví dụ iPhone 12"
            accessibilityLabel="Đời máy để Bot chọn pin đúng model"
          />
          {templates.map((t) => (
            <Pressable
              key={t.id}
              style={[styles.item, selectedId === t.id && styles.itemActive]}
              onPress={() => { setSelectedId(t.id); setMessage(""); }}
            >
              <Text style={styles.itemName}>{t.title}</Text>
              <Text style={styles.itemMeta}>
                {t.warehouseProduct ? `Trong kho: ${t.warehouseProduct.name} · ${formatVnd(t.warehouseProduct.price)}` : "Không linh kiện kho"}
                {t.externalPart ? ` · Ngoài kho: ${t.externalPart.name} · ${formatVnd(t.externalPart.sale)} (báo khách trước)` : ""}
                {` · Tiền công ${formatVnd(t.laborFee)}`}
              </Text>
            </Pressable>
          ))}
          {selected && totals ? (
            <View style={styles.detail}>
              <Text style={styles.detailText}>Tạm tính: {formatVnd(totals.subtotal)}</Text>
              <View style={styles.row}>
                <Text style={styles.detailText}>Giảm giá hợp lệ:</Text>
                <TextInput style={styles.input} value={discountText} onChangeText={setDiscountText} keyboardType="numeric" />
              </View>
              <Text style={styles.detailText}>Tổng sau giảm: {formatVnd(totals.total)}</Text>
              <Text style={styles.detailText}>Đã thu: 0đ · Còn lại dự kiến: {formatVnd(totals.total)}</Text>
              <Text style={styles.detailText}>Trạng thái thanh toán: Chưa thu · Trạng thái phiếu: Chờ khách duyệt</Text>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => {
                  if (!totals.discountValid) {
                    setMessage("Giảm giá lớn hơn tổng phiếu, không điền được.");
                    return;
                  }
                  onFillTicket(selected, discount);
                  setMessage("Bot đã điền nội dung vào phiếu. Anh kiểm tra/sửa trước khi lưu.");
                }}
              >
                <Text style={styles.primaryBtnText}>Điền nội dung vào phiếu</Text>
              </Pressable>
            </View>
          ) : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 10, gap: 8 },
  openBtn: { minHeight: 48, borderRadius: 14, backgroundColor: "#0A7AFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  openBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#D7E3F4", padding: 14, gap: 10 },
  title: { color: "#0A0B0F", fontSize: 16, fontWeight: "800" },
  sub: { color: "#3D525C", fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: "#B9CBE4", borderRadius: 12, paddingHorizontal: 12, color: "#0A0B0F", backgroundColor: "#FFFFFF" },
  smallBtn: { minHeight: 48, borderRadius: 12, backgroundColor: "#E4EFFD", alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  smallBtnText: { color: "#0A4FA3", fontWeight: "700" },
  item: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#D7E3F4", padding: 12, gap: 2 },
  itemActive: { borderColor: "#0A7AFF", backgroundColor: "#EEF5FF" },
  itemName: { color: "#0A0B0F", fontSize: 15, fontWeight: "700" },
  itemMeta: { color: "#3D525C", fontSize: 13 },
  detail: { gap: 8 },
  detailText: { color: "#0A0B0F", fontSize: 14 },
  qtyBtn: { width: 48, height: 48, borderRadius: 12, backgroundColor: "#E4EFFD", alignItems: "center", justifyContent: "center" },
  qtyText: { color: "#0A4FA3", fontSize: 20, fontWeight: "800" },
  qtyNum: { color: "#0A0B0F", fontSize: 16, fontWeight: "800", minWidth: 28, textAlign: "center" },
  primaryBtn: { minHeight: 48, borderRadius: 14, backgroundColor: "#0A7AFF", alignItems: "center", justifyContent: "center" },
  primaryBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  ghostBtn: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: "#0A7AFF", alignItems: "center", justifyContent: "center" },
  ghostBtnText: { color: "#0A4FA3", fontSize: 15, fontWeight: "700" },
  message: { color: "#0A4FA3", fontSize: 14, fontWeight: "600" },
});
