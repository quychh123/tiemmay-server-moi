import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useStore } from "@/lib/store-provider";
import { availableFilterYears } from "@/shared/money-engine";

// activeColor: màu nút đang chọn — mặc định tông app (chip năm dùng
// colors.foreground, chip tháng dùng colors.primary); Dashboard Android
// mẫu 2 truyền #b18be8 để khớp tông demo (chữ trắng trên nền tím).
// inactiveBg/inactiveText/inactiveBorder: màu chip KHÔNG chọn — mặc định
// tông app (colors.surface/foreground/border). Dashboard Android mẫu 2
// truyền màu mẫu (nền #192225, chữ #9aa9a5, viền #334144): nền/viền
// trùng mặc định vì theme app nay là tông tối mẫu 2; chỉ chữ khác
// (mẫu dùng mờ #9aa9a5, mặc định dùng foreground #eff5f2).
// (Trước đợt đồng đều tông 12/12: theme theo máy nên máy ở theme sáng
// chip mặc định sẽ trắng chói trên nền tối của Dashboard — bắt được ở
// probe Chrome headless 12/12; nay theme đã là mẫu 2 nên không còn
// trường hợp đó.)
export function PeriodBar({
  activeColor,
  inactiveBg,
  inactiveText,
  inactiveBorder,
}: {
  activeColor?: string;
  inactiveBg?: string;
  inactiveText?: string;
  inactiveBorder?: string;
}) {
  const colors = useColors();
  const { dataset, period, setPeriod } = useStore();
  const years = availableFilterYears(dataset?.orders ?? [], dataset?.cash ?? []);
  const inactiveBgColor = inactiveBg ?? colors.surface;
  const inactiveTextColor = inactiveText ?? colors.foreground;
  const inactiveBorderColor = inactiveBorder ?? colors.border;

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {years.map((y) => {
          const active = period.year === y;
          return (
            <Pressable
              key={y}
              onPress={() => setPeriod({ ...period, year: y })}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? (activeColor ?? colors.foreground) : inactiveBgColor,
                  borderColor: active ? (activeColor ?? colors.foreground) : inactiveBorderColor,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? (activeColor ? "#FFFFFF" : colors.background) : inactiveTextColor }]}>
                Năm {y}
              </Text>
            </Pressable>
          );
        })}

        <View style={[styles.sep, { backgroundColor: inactiveBorderColor }]} />

        <Pressable
          onPress={() => setPeriod({ ...period, month: "all" })}
          style={[
            styles.chip,
            {
              backgroundColor: period.month === "all" ? (activeColor ?? colors.primary) : inactiveBgColor,
              borderColor: period.month === "all" ? (activeColor ?? colors.primary) : inactiveBorderColor,
            },
          ]}
        >
          <Text
            style={[
              styles.chipText,
              { color: period.month === "all" ? "#FFFFFF" : inactiveTextColor },
            ]}
          >
            Cả năm
          </Text>
        </Pressable>

        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
          const active = period.month === m;
          return (
            <Pressable
              key={m}
              onPress={() => setPeriod({ ...period, month: m })}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? (activeColor ?? colors.primary) : inactiveBgColor,
                  borderColor: active ? (activeColor ?? colors.primary) : inactiveBorderColor,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? "#FFFFFF" : inactiveTextColor }]}>
                Thg {m}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function ToastBanner() {
  const colors = useColors();
  const { toast, clearToast } = useStore();
  if (!toast) return null;

  const bg =
    toast.type === "success"
      ? colors.success
      : toast.type === "error"
        ? colors.error
        : colors.foreground;

  return (
    <Pressable onPress={clearToast} style={[styles.toast, { backgroundColor: bg }]}>
      <Text style={styles.toastText}>{toast.text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Khong margin doc: container cua cac man da co gap rieng (Dashboard 14,
  // So quy 12); margin 6 lam khoang cach quanh chip thanh 20/18, lech voi
  // cac hang khac trong cung man.
  wrap: { marginVertical: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 12, fontWeight: "600" },
  sep: { width: 1, height: 18, marginHorizontal: 4 },
  toast: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  toastText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
});
