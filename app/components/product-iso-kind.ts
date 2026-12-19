import { accessoryGroupOf, normalizeText } from "@/shared/money-engine";

// Map loại hàng thật -> icon demo mẫu 2 + sim/glass của demo squircle
// toàn app 19/12 (cường lực/SIM có icon riêng, không mượn screen).

export type ProductIsoKind = "battery" | "screen" | "camera" | "cable" | "charger" | "ear" | "sim" | "glass";

/** Map loại hàng thật -> icon demo. */
export function productIsoKind(product: { kind: string; name: string }): ProductIsoKind {
  const { kind } = product;
  if (kind === "pin") return "battery";
  if (kind === "may_iphone" || kind === "may_android") return "screen";
  if (kind === "cuong_luc") return "glass";
  if (kind === "sim") return "sim";
  if (kind === "dich_vu") return "charger"; // tia sét sạc -> dịch vụ
  if (kind === "linh_kien") {
    const n = normalizeText(product.name);
    if (n.includes("camera")) return "camera";
    if (n.includes("man hinh") || n.startsWith("man ")) return "screen";
    if (n.includes("pin")) return "battery";
    if (n.includes("cap") || n.includes("day")) return "cable";
    return "camera"; // linh kiện máy khác (vỏ/loa...) -> gần nhất camera
  }
  // phu_kien: nhóm con theo tên bằng accessoryGroupOf sẵn có.
  switch (accessoryGroupOf(product)) {
    case "Dây/Cáp":
      return "cable";
    case "Bộ sạc":
    case "Củ sạc":
      return "charger";
    case "Tai nghe":
      return "ear";
    case "Sạc dự phòng":
      return "battery";
    case "SIM":
      return "sim";
    default:
      return "charger"; // Khác -> phụ kiện điện gần nhất
  }
}

