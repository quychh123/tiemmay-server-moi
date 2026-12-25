import { useRouter } from "expo-router";
import { OBSIDIAN } from "@/lib/obsidian";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { V45, v45Card } from "@/components/v45-ui";

// Cổng chặn màn chỉ-ADMIN (08/12, đợt tổng thể Dashboard + quyền SALES):
// Dashboard, Sổ quỹ, Kho, Đối chiếu, Sao lưu chứa giá vốn/lời/số dư két nên
// SALES không được mở — kể cả đi bằng đường URL trực tiếp (chỉ ẩn tab ở
// _layout là chưa đủ, SALES gõ /cashbook vẫn vào được). Bọc toàn bộ nội dung
// màn trong <AdminOnlyGate>; SALES thấy thông báo + nút về Bán hàng, ADMIN
// thấy màn bình thường. Trong lúc chưa đọc xong role thì hiện spinner để
// ADMIN không bị lóe thông báo.
export function AdminOnlyGate({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const router = useRouter();
  const { isAdmin, roleLoaded } = useIsAdmin();
  const isPhone = useIsPhoneFrame();

  if (!roleLoaded) {
    return (
      <ScreenContainer>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 60 }}>
          <ActivityIndicator size="large" color={isPhone ? colors.primary : V45.purple2} />
        </View>
      </ScreenContainer>
    );
  }

  if (!isAdmin) {
    return (
      <ScreenContainer>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 }}>
          <View style={isPhone ? { alignItems: "center", gap: 12 } : { ...v45Card(colors), width: "100%", maxWidth: 520, alignItems: "center", gap: 12, padding: 24 }}>
          <Text style={{ color: isPhone ? colors.foreground : V45.text, fontSize: isPhone ? 25 : 18, fontWeight: "700", letterSpacing: -0.3, textAlign: "center" }}>
            Chỉ tài khoản ADMIN xem được màn này
          </Text>
          <Text style={{ color: isPhone ? colors.muted : V45.muted, fontSize: 13, textAlign: "center" }}>
            Tài khoản bán hàng chỉ dùng Bán hàng, Đơn hàng và Sửa chữa.
          </Text>
          <Pressable
            onPress={() => router.replace("/(tabs)/sales")}
            style={{ marginTop: 8, paddingHorizontal: 18, minHeight: isPhone ? 48 : 38, justifyContent: "center", borderRadius: 999, backgroundColor: isPhone ? OBSIDIAN.cta : "#7C3AED" }}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>Về Bán hàng</Text>
          </Pressable>
          </View>
        </View>
      </ScreenContainer>
    );
  }

  return <>{children}</>;
}
