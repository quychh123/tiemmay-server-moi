import React from "react";
import { OBSIDIAN, OBSIDIAN_FORM } from "@/lib/obsidian";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { formatMoneyInput, parseMoneyInput } from "@/shared/money-engine";

interface MoneyInputProps {
  label?: string;
  value: number;
  onChangeValue: (n: number) => void;
  placeholder?: string;
  helperText?: string;
  // Form gọn (phiếu Android mẫu 2, 13/12): input cao 29 thay vì 44.
  // Mặc định false → web + mọi chỗ khác giữ nguyên.
  compact?: boolean;
  // 20/12: ô giá pin khóa gõ tay (giá lấy từ kho).
  editable?: boolean;
}

export function MoneyInput({
  label,
  value,
  onChangeValue,
  placeholder = "0",
  helperText,
  compact = false,
  editable = true,
}: MoneyInputProps) {
  const colors = useColors();
  const phoneDark = colors.foreground === OBSIDIAN.ink;
  const display = value > 0 ? formatMoneyInput(value) : "";

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text style={[compact ? styles.labelCompact : styles.label, { color: colors.muted }, phoneDark && { fontSize: OBSIDIAN_FORM.labelFont, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase", color: "#3D4652" }]}>{label}</Text>
      ) : null}
      <View
        style={[
          compact ? styles.inputBoxCompact : styles.inputBox,
          phoneDark ? { backgroundColor: OBSIDIAN.inputBg, borderColor: OBSIDIAN.inputRim, borderRadius: OBSIDIAN_FORM.inputRadius, height: OBSIDIAN_FORM.inputHeight, paddingHorizontal: OBSIDIAN_FORM.inputPaddingH } : { backgroundColor: colors.background, borderColor: colors.border },
        ]}
      >
        <TextInput
          editable={editable}
          value={display}
          onChangeText={(txt) => onChangeValue(Math.max(0, parseMoneyInput(txt) ?? 0))}
          keyboardType="numeric"
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          style={[compact ? styles.inputCompact : styles.input, { color: colors.foreground }]}
        />
        <Text style={[compact ? styles.suffixCompact : styles.suffix, { color: colors.muted }]}>đ</Text>
      </View>
      {helperText ? <Text style={[styles.helper, { color: colors.muted }]}>{helperText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontSize: 12, fontWeight: "600" },
  labelCompact: { fontSize: 10.5, fontWeight: "600" },
  inputBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 44 },
  inputBoxCompact: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 29,
  },
  input: {
    flex: 1,
    // L1 (11/12): <input> web có min-content ~170px mặc định; không có
    // minWidth 0 thì ô không co đủ trong hàng hẹp (390px) và đẩy hậu tố
    // "đ" tràn khỏi inputBox. minWidth 0 cho phép TextInput co đúng.
    minWidth: 0,
    fontSize: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    // 13/12 chữ lệch (ảnh máy thật stamp 1253): TextInput Android không có
    // textAlignVertical/paddingVertical thì chữ bị đẩy lên + cắt phần trên
    // trong ô ngắn. Căn giữa dọc + bỏ padding dọc (giữ nguyên cao/cỡ chữ).
    textAlignVertical: "center",
    paddingVertical: 0,
  },
  inputCompact: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    // 13/12 chữ lệch — như `input` (ô compact cao 29 dễ lộ nhất).
    textAlignVertical: "center",
    paddingVertical: 0,
  },
  suffix: { fontSize: 14, fontWeight: "700", marginLeft: 6 },
  suffixCompact: { fontSize: 11, fontWeight: "700", marginLeft: 4 },
  helper: { fontSize: 11 },
});
