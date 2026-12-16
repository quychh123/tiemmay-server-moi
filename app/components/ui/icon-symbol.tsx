import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { SymbolWeight, SymbolViewProps } from "expo-symbols";
import { ComponentProps } from "react";
import { type ColorValue, type StyleProp, type TextStyle } from "react-native";

type IconMapping = Partial<Record<Extract<SymbolViewProps["name"], string>, ComponentProps<typeof MaterialIcons>["name"]>>;
export type IconSymbolName = keyof typeof MAPPING;
type MaterialIconColor = ComponentProps<typeof MaterialIcons>["color"];

const MAPPING = {
  "house.fill": "home",
  "paperplane.fill": "send",
  "chevron.left.forwardslash.chevron.right": "code",
  "chevron.right": "chevron-right",
  "chevron.left": "chevron-left",
  "cart.fill": "point-of-sale",
  "bolt.fill": "bolt",
  "bell.fill": "notifications",
  "doc.text.fill": "receipt-long",
  "wrench.and.screwdriver.fill": "build",
  "banknote.fill": "account-balance-wallet",
  "shippingbox.fill": "inventory-2",
  "person.2.fill": "groups",
  "externaldrive.fill": "backup",
  "gearshape.fill": "settings",
  "gearshape": "settings",
  "sun.max": "light-mode",
  "plus": "add",
  "minus": "remove",
  "trash.fill": "delete",
  "checkmark.circle.fill": "check-circle",
  "exclamationmark.triangle.fill": "warning",
  "arrow.counterclockwise": "restore",
  "arrow.clockwise": "refresh",
  "qrcode": "qr-code-2",
  "magnifyingglass": "search",
  "xmark": "close",
  "lock.fill": "lock",
  "icloud.fill": "cloud-done",
  "square.and.arrow.up": "file-upload",
  "square.and.arrow.down": "file-download",
  "chart.bar.fill": "bar-chart",
  "creditcard.fill": "payments",
} satisfies IconMapping;

export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: ColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color as MaterialIconColor} size={size} name={MAPPING[name]} style={style} />;
}
