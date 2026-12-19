import React from "react";
import { SquircleIcon } from "@/components/squircle-icon";
import { productIsoKind } from "@/components/product-iso-kind";

// Icon món hàng mẫu 2: dùng chung khung squircle-icon (một
// implementation duy nhất), giữ testID product-iso-icon-<kind>.
export function ProductIsoIcon({
  product,
  size = 50,
}: {
  product: { kind: string; name: string };
  size?: number;
}) {
  const kind = productIsoKind(product);
  return <SquircleIcon name={kind} size={size} testID={`product-iso-icon-${kind}`} />;
}
