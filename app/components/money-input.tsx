import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { formatMoneyInput, parseMoneyInput } from "@/shared/money-engine";

interface MoneyInputProps {
  label?: string;
  value: number;
  onChangeValue: (n: number) => void;
  placeholder?: string;
  helperText?: string;
}

export function MoneyInput({
  label,
  value,
  onChangeValue,
  placeholder = "0",
  helperText,
}: MoneyInputProps) {
  const colors = useColors();
  const display = value > 0 ? formatMoneyInput(value) : "";

  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, { color: colors.muted }]}>{label}</Text> : null}
      <View
        style={[
          styles.inputBox,
          { backgroundColor: colors.background, borderColor: colors.border },
        ]}
      >
        <TextInput
          value={display}
          onChangeText={(txt) => onChangeValue(Math.max(0, parseMoneyInput(txt) ?? 0))}
          keyboardType="numeric"
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.foreground }]}
        />
        <Text style={[styles.suffix, { color: colors.muted }]}>đ</Text>
      </View>
      {helperText ? <Text style={[styles.helper, { color: colors.muted }]}>{helperText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontSize: 12, fontWeight: "600" },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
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
  },
  suffix: { fontSize: 14, fontWeight: "700", marginLeft: 6 },
  helper: { fontSize: 11 },
});
