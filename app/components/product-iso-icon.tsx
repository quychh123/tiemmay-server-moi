import React from "react";
import { SquircleIcon } from "@/components/squircle-icon";
import { productIsoKind } from "@/components/product-iso-kind";
import { useIsPhoneFrame } from "@/components/phone-frame";
import { V45ProductTile } from "@/components/v45-ui";

// Phone/Android giữ Squircle mẫu 2; Windows V45 dùng tile màu demo,
// không còn hộp Squircle xám. testID product-iso-icon-<kind> giữ ở phone.
export function ProductIsoIcon({
  product,
  size = 50,
}: {
  product: { kind: string; name: string };
  size?: number;
}) {
  const isPhone = useIsPhoneFrame();
  const kind = productIsoKind(product);
  if (!isPhone) return <V45ProductTile kind={kind} size={size} />;
  return <SquircleIcon name={kind} size={size} testID={`product-iso-icon-${kind}`} />;
}
