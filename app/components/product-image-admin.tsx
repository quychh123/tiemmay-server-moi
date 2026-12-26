import React, { useMemo, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useStoreData } from "@/lib/store-provider";
import { formatVnd } from "@/shared/money-engine";

const MAX_EDGE = 1200;
const MAX_BYTES = 1_500_000;

/** Nén/resize ảnh anh chụp/chọn trên web/Windows: canvas → JPEG ≤1200px,
 * giảm chất lượng tới khi ≤1,5MB. Server kiểm lại magic bytes/kích thước. */
async function compressWebImage(file: File): Promise<{ mimeType: "image/jpeg"; dataBase64: string }> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
  }
  if (file.size <= 0 || file.size > 15_000_000) throw new Error("Ảnh gốc quá lớn. Anh chọn ảnh dưới 15MB.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt chưa nén được ảnh. Anh thử lại.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let quality = 0.85;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  const bytesOf = (u: string) => Math.floor(((u.length - u.indexOf(",") - 1) * 3) / 4);
  while (bytesOf(dataUrl) > MAX_BYTES && quality > 0.4) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  if (bytesOf(dataUrl) > MAX_BYTES) throw new Error("Ảnh sau nén vẫn quá 1,5MB. Anh chụp lại gần hơn rồi chọn lại.");
  return { mimeType: "image/jpeg", dataBase64: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}

/**
 * Ảnh sản phẩm cho app khách — chỉ ADMIN. Chọn đúng SKU, chụp/chọn ảnh
 * thật, thay/xóa. Android APK hiện tại chưa có module chọn ảnh native nên
 * không hard-import qua OTA (luật ExpoClipboard): chọn ảnh trên
 * Windows/web, Android xem/xóa được; APK sau thêm module mới mở chụp trực
 * tiếp. Server là chốt cuối: quyền ADMIN + magic bytes + audit.
 */
export function ProductImageAdmin() {
  const colors = useColors();
  const { isAdmin } = useIsAdmin();
  const { dataset, setProductImage, notify } = useStoreData();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);

  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (dataset?.products ?? [])
      .filter((p) => ["phu_kien", "cuong_luc", "sim", "dich_vu", "pin", "linh_kien"].includes(p.kind) && p.sku?.trim())
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
      .slice(0, 30);
  }, [dataset?.products, query]);
  const selected = (dataset?.products ?? []).find((p) => p.id === selectedId) ?? null;

  if (!isAdmin) return null;

  const pickWeb = () => {
    if (!selected || busy) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp";
    input.setAttribute("capture", "environment");
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setBusy(true);
      try {
        const image = await compressWebImage(file);
        await setProductImage({ productId: selected.id, image });
      } catch (e) {
        notify("error", e instanceof Error ? e.message : "Chưa lưu được ảnh sản phẩm.");
      } finally {
        setBusy(false);
      }
    };
    input.click();
  };

  return (
    <View testID="product-image-admin" style={[s.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[s.title, { color: colors.foreground }]}>Ảnh sản phẩm cho app khách</Text>
      <Text style={{ color: colors.muted, fontSize: 12.5 }}>
        Anh tự chụp/chọn ảnh thật theo đúng SKU. Hệ thống nén tối đa 1200px, khách chỉ xem ảnh + giá khách.
      </Text>
      <TextInput
        testID="product-image-search"
        value={query}
        onChangeText={setQuery}
        placeholder="Tìm SKU/tên món để gắn ảnh…"
        placeholderTextColor={colors.muted}
        style={[s.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
        {products.map((p) => (
          <Pressable
            key={p.id}
            testID={`product-image-pick-${p.sku}`}
            onPress={() => setSelectedId(p.id)}
            style={[s.chip, { borderColor: colors.border, backgroundColor: selectedId === p.id ? colors.primary : colors.background }]}
          >
            <Text style={{ color: selectedId === p.id ? "#fff" : colors.foreground, fontWeight: "700" }}>
              {p.sku} · {p.name}{p.image ? " · đã có ảnh" : ""}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {selected ? (
        <View style={s.detail}>
          {selected.image ? (
            <Image
              testID="product-image-current"
              accessibilityLabel={`Ảnh ${selected.name} ${selected.sku}`}
              source={{ uri: `data:${selected.image.mimeType};base64,${selected.image.dataBase64}` }}
              resizeMode="cover"
              style={s.preview}
            />
          ) : (
            <View testID="product-image-none" style={[s.preview, s.none, { borderColor: colors.border }]}>
              <Text style={{ color: colors.muted, fontWeight: "800" }}>Chưa có ảnh</Text>
            </View>
          )}
          <View style={{ flex: 1, minWidth: 180, gap: 6 }}>
            <Text style={{ color: colors.foreground, fontWeight: "800" }}>{selected.name}</Text>
            <Text style={{ color: colors.muted }}>{selected.sku} · Giá khách {formatVnd(selected.price)}</Text>
            {Platform.OS === "web" ? (
              <Pressable testID="product-image-upload" disabled={busy} onPress={pickWeb}
                style={[s.primary, { backgroundColor: colors.primary }]}>
                <Text style={s.primaryText}>{busy ? "Đang lưu ảnh…" : selected.image ? "Thay ảnh" : "Chụp/chọn ảnh"}</Text>
              </Pressable>
            ) : (
              <Text style={{ color: colors.muted, fontSize: 12.5 }}>
                Chụp/chọn ảnh trên Windows hoặc web. Bản APK sau sẽ mở chụp trực tiếp trên điện thoại.
              </Text>
            )}
            {selected.image ? (
              <Pressable testID="product-image-delete" disabled={busy}
                onPress={() => void setProductImage({ productId: selected.id, image: null }).catch(() => {})}
                style={[s.ghost, { borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground, fontWeight: "800" }}>Xóa ảnh</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : (
        <Text style={{ color: colors.muted }}>Chọn một món ở trên để gắn ảnh.</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16, padding: 14, marginVertical: 8, gap: 8 },
  title: { fontSize: 16, fontWeight: "800" },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 48, justifyContent: "center", borderWidth: 1, borderRadius: 999, paddingHorizontal: 14 },
  detail: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-start" },
  preview: { width: 120, height: 120, borderRadius: 16, backgroundColor: "#f1f5f9" },
  none: { alignItems: "center", justifyContent: "center", borderWidth: 1 },
  primary: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 12, paddingHorizontal: 16 },
  primaryText: { color: "#fff", fontWeight: "800" },
  ghost: { minHeight: 48, justifyContent: "center", alignItems: "center", borderWidth: 1, borderRadius: 12, paddingHorizontal: 16 },
});
