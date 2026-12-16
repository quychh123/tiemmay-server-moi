import React, { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { useColors } from "@/hooks/use-colors";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { trpc } from "@/lib/trpc";
import { toVietnameseErrorMessage } from "@/lib/error-message";

/** Đổi PIN (bổ sung 15/12): endpoint auth.changeCredentials đã có sẵn,
 * bắt buộc mật khẩu + PIN hiện tại, PIN mới 4 số kiểm tra qua server,
 * không lưu PIN thô trên máy. */
export function ChangePinCard() {
  const colors = useColors();
  const isPhone = useIsPhoneFrame();
  const [focused, setFocused] = useState("");
  const change = trpc.auth.changeCredentials.useMutation();
  const [currentPassword, setCurrentPassword] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState(false);

  const submit = async () => {
    setMsg(""); setOk(false);
    if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(newPin)) { setMsg("PIN phải đúng 4 số."); return; }
    if (newPin !== confirmPin) { setMsg("PIN mới nhập lại chưa khớp."); return; }
    try {
      await change.mutateAsync({ currentPassword, currentPin, pin: newPin });
      setCurrentPassword(""); setCurrentPin(""); setNewPin(""); setConfirmPin("");
      setOk(true); setMsg("Đã đổi PIN. Lần mở khóa sau dùng PIN mới.");
    } catch (e) {
      setMsg(toVietnameseErrorMessage(e, "Thông tin hiện tại không đúng"));
    }
  };

  const field = (testID: string, value: string, set: (v: string) => void, placeholder: string, pin = false) => (
    <>
      {isPhone ? <Text style={{ color: "rgba(55,65,85,0.64)", fontSize: 11, fontWeight: "800", letterSpacing: 0.77, textTransform: "uppercase", marginTop: 4 }}>{placeholder}</Text> : null}
      <TextInput testID={testID} value={value} onChangeText={(v) => set(pin ? v.replace(/\D/g, "").slice(0, 4) : v)}
        onFocus={() => setFocused(testID)} onBlur={() => setFocused("")}
        placeholder={placeholder} placeholderTextColor={isPhone ? "rgba(55,65,85,0.64)" : colors.muted} secureTextEntry
        keyboardType={pin ? "number-pad" : "default"} autoCapitalize="none"
        style={[styles.input, { color: colors.foreground, borderColor: isPhone ? (focused === testID ? "rgba(49,87,213,0.55)" : "rgba(100,116,139,0.18)") : colors.border, backgroundColor: isPhone ? "rgba(255,255,255,0.55)" : colors.surface, ...(isPhone ? { borderRadius: 16, height: 48, paddingHorizontal: 14 } : null) }]} />
    </>
  );

  return (
    <View testID="change-pin-card" style={[styles.card, { backgroundColor: isPhone ? "rgba(255,255,255,0.62)" : colors.surface, borderColor: isPhone ? "rgba(100,116,139,0.18)" : colors.border, ...(isPhone ? { borderRadius: 24, padding: 16 } : null) }]}>
      <Text style={[styles.title, { color: colors.foreground }]}>Đổi mã PIN</Text>
      <Text style={[styles.sub, { color: isPhone ? "rgba(55,65,85,0.64)" : colors.muted }]}>Nhập mật khẩu + PIN hiện tại rồi đặt PIN mới 4 số.</Text>
      {field("change-pin-current-password", currentPassword, setCurrentPassword, "Mật khẩu hiện tại")}
      {field("change-pin-current", currentPin, setCurrentPin, "PIN hiện tại (4 số)", true)}
      {field("change-pin-new", newPin, setNewPin, "PIN mới (4 số)", true)}
      {field("change-pin-confirm", confirmPin, setConfirmPin, "Nhập lại PIN mới", true)}
      {msg ? <Text style={[styles.msg, { color: ok ? colors.success : colors.error }]}>{msg}</Text> : null}
      <Pressable testID="change-pin-submit" accessibilityRole="button" disabled={change.isPending}
        onPress={() => void submit()} style={[styles.btn, { backgroundColor: isPhone ? "#3157d5" : colors.glassProminent, opacity: change.isPending ? 0.6 : 1, ...(isPhone ? { borderRadius: 17, paddingVertical: 14, marginTop: 6 } : null) }]}>
        <Text style={[styles.btnText, isPhone && { color: "#FFFFFF", fontWeight: "900" }]}>{change.isPending ? "Đang đổi..." : "Đổi PIN"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  title: { fontSize: 14.5, fontWeight: "800" },
  sub: { fontSize: 12 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 40, fontSize: 13.5 },
  msg: { fontSize: 12.5, fontWeight: "700" },
  btn: { borderRadius: 999, paddingVertical: 10, alignItems: "center" },
  btnText: { color: "#1C1917", fontWeight: "800", fontSize: 13.5 },
});
