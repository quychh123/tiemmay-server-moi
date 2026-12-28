// Kênh nháp Robot -> màn app chính (28/12): Robot chỉ đặt bản nháp ở đây
// rồi điều hướng; màn đích (form phiếu/giỏ Bán nhanh/form Kho/modal Sổ
// quỹ) tự điền và người dùng xác nhận lưu/thanh toán theo luật live.
// Nháp chỉ nằm trong bộ nhớ phiên, không ghi server/kho/quỹ.
import type { RobotDraft } from "./robot-intent";

export interface RobotPendingAction {
  id: string;
  draft: RobotDraft;
  warnings: string[];
  at: number;
}

let pending: RobotPendingAction | null = null;
const listeners = new Set<(a: RobotPendingAction | null) => void>();

export function setRobotPendingAction(action: RobotPendingAction): void {
  pending = action;
  listeners.forEach((fn) => fn(pending));
}

export function peekRobotPendingAction(): RobotPendingAction | null {
  return pending;
}

/** Màn đích lấy nháp đúng loại của mình, lấy xong xóa để không điền trùng. */
export function takeRobotPendingAction(type: RobotDraft["type"]): RobotPendingAction | null {
  if (!pending || pending.draft.type !== type) return null;
  const action = pending;
  pending = null;
  listeners.forEach((fn) => fn(null));
  return action;
}

export function subscribeRobotPendingAction(fn: (a: RobotPendingAction | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
