// Lỗi hiện trên màn hình phải là câu tiếng Việt — không bao giờ hiện JSON zod
// thô hay mã thô (UNAUTHORIZED, Failed to fetch, ...).
// (12/12, đợt gộp giao dịch: đăng nhập PIN trống/sai định dạng hiện JSON zod
// vì catch gán e.message làm lỗi hiển thị. 1 luật = 1 implementation: mọi chỗ
// gán lỗi exception ra màn hình đều đi qua helper này.)
const PIN_MESSAGE = "PIN phải gồm đúng 4 chữ số";

const VIETNAMESE_DIACRITICS =
  /[àáâãèéêìíòóôõùúýăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝĂĐĨŨƠƯẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼẾỀỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪỬỮỰỲỴỶỸ]/;

function pinIssueInJson(raw: string): boolean | null {
  // true: JSON zod có issue ở trường pin; false: JSON zod không liên quan
  // pin; null: không phải JSON.
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const issues = Array.isArray(parsed)
      ? parsed
      : (parsed as { issues?: unknown } | null)?.issues;
    if (!Array.isArray(issues)) return null;
    return issues.some(
      (i) =>
        i !== null &&
        typeof i === "object" &&
        Array.isArray((i as { path?: unknown }).path) &&
        ((i as { path: unknown[] }).path as unknown[]).includes("pin"),
    );
  } catch {
    return null;
  }
}

export function toVietnameseErrorMessage(e: unknown, fallback: string): string {
  const raw = e instanceof Error ? e.message : "";
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const pinJson = pinIssueInJson(trimmed);
  if (pinJson === true) return PIN_MESSAGE;
  if (pinJson === false) return fallback;
  // JSON zod không parse được nhưng vẫn mang dấu vết zod.
  if (trimmed.includes("invalid_format") || trimmed.includes('"path"')) {
    return trimmed.includes('"pin"') ? PIN_MESSAGE : fallback;
  }
  // Mã thô / lỗi kỹ thuật tiếng Anh -> câu chung.
  if (
    /^(UNAUTHORIZED|FORBIDDEN|BAD_REQUEST|INTERNAL_SERVER_ERROR|NOT_FOUND|CONFLICT|TIMEOUT|Failed to fetch|NetworkError|Network request failed|Load failed)/i.test(
      trimmed,
    )
  ) {
    return fallback;
  }
  if (/login required|đăng nhập lại/i.test(trimmed)) return fallback;
  // Câu tiếng Việt server đã trả thì giữ nguyên; còn lại dùng fallback.
  return VIETNAMESE_DIACRITICS.test(trimmed) ? trimmed : fallback;
}
