import React, { type ReactNode } from "react";
import { GlassPressable as Pressable } from "@/components/liquid-glass";
import { StyleSheet, Text, View } from "react-native";
import { SchemeColors } from "@/constants/theme";

interface ErrorBoundaryProps {
  children: ReactNode;
  /**
   * Nội dung thay thế khi component con lỗi. Mặc định: hiện khung lỗi
   * nhỏ + nút "Thử lại". Truyền fallback={null} để ẩn lặng phần lỗi
   * (dùng cho phần không thiết yếu — vd PeriodBar trên màn Giao dịch).
   */
  fallback?: ReactNode;
  /** Gọi khi bắt được lỗi (để log về sau; hiện tại chỉ nuốt lặng). */
  onError?: (error: Error) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * ErrorBoundary đầu tiên của app (12/12, đợt sửa màn Giao dịch trắng
 * trên Android thật sau OTA VC40).
 *
 * Trước đây app KHÔNG có error boundary nào: một lỗi render ở bất kỳ màn
 * nào cũng không được bắt, React unmount cả cây con đó — màn hình trắng
 * hoàn toàn, chỉ còn thanh tab (đúng ảnh anh gửi 12:31: tab Giao dịch
 * đã lên nhưng vùng nội dung trắng). Màn Giao dịch dùng toàn component
 * đã có (PeriodBar/ToastBanner/RefreshLatestButton đều dùng ở màn khác)
 * nên soi code không chứng minh được chỗ nào ném lỗi trên native; boundary
 * này đảm bảo lỗi ở phần phụ thuộc store chỉ làm mất đúng phần đó, màn
 * hình vẫn render được tiêu đề + nút điều hướng.
 *
 * Dùng class component vì React chỉ hỗ trợ error boundary qua
 * getDerivedStateFromError/componentDidCatch (không có hook tương đương).
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    this.props.onError?.(error);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <View style={styles.box}>
        <Text style={styles.text}>Phần này đang lỗi, các phần khác vẫn dùng được.</Text>
        <Pressable onPress={this.handleRetry} style={styles.retry}>
          <Text style={styles.retryText}>Thử lại</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderColor: SchemeColors.light.border,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    alignItems: "flex-start",
  },
  text: { fontSize: 13, lineHeight: 18 },
  retry: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryText: { fontSize: 13, fontWeight: "800" },
});
