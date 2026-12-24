// apps/admin-portal/lib/roles.ts

export type UserRole =
  | "center_director"
  | "branch_director"
  | "admissions"
  | "accountant"
  | "teacher"
  | "student"
  | "ai_agent";

export interface MenuItem {
  label: string;
  href: string;
  icon?: string;
}

// Định nghĩa danh sách menu theo phân quyền từ tài liệu
export function getMenuByRole(role: UserRole): MenuItem[] {
  switch (role) {
    case "center_director":
      return [
        { label: "Tổng quan", href: "/dashboard/overview" },
        { label: "Phân tích khóa học", href: "/dashboard/course-analytics" },
        { label: "Tiến độ học tập", href: "/dashboard/study-progress" },
        { label: "Hộp thư", href: "/dashboard/mailbox" },
        { label: "Lead & đăng ký", href: "/dashboard/leads" },
        { label: "Đăng ký học", href: "/dashboard/enrollments" },
        { label: "Điều chỉnh quyền lợi", href: "/dashboard/adjustments" },
        { label: "Đổi lịch và hủy lớp", href: "/dashboard/class-changes" },
        { label: "Thông báo học viên", href: "/dashboard/notifications" },
        { label: "Khóa học & gói", href: "/dashboard/courses" },
        { label: "Lớp học và lịch", href: "/dashboard/schedule" },
        { label: "Giờ rảnh và nghỉ", href: "/dashboard/availability" },
        { label: "Tài chính", href: "/dashboard/finance" },
        { label: "Đối soát", href: "/dashboard/reconciliation" },
        { label: "Tổ chức", href: "/dashboard/organization" },
        { label: "Vận hành", href: "/dashboard/operations" },
        { label: "Audit", href: "/dashboard/audit" },
      ];
    case "branch_director":
      return [
        { label: "Tổng quan chi nhánh", href: "/dashboard/overview" },
        { label: "Phân tích khóa học", href: "/dashboard/course-analytics" },
        { label: "Tiến độ học tập", href: "/dashboard/study-progress" },
        { label: "Hộp thư", href: "/dashboard/mailbox" },
        { label: "Lead & đăng ký", href: "/dashboard/leads" },
        { label: "Đăng ký học", href: "/dashboard/enrollments" },
        { label: "Điều chỉnh quyền lợi", href: "/dashboard/adjustments" },
        { label: "Đổi lịch và hủy lớp", href: "/dashboard/class-changes" },
        { label: "Thông báo học viên", href: "/dashboard/notifications" },
        { label: "Khóa học & gói", href: "/dashboard/courses" },
        { label: "Lớp học và lịch", href: "/dashboard/schedule" },
        { label: "Giờ rảnh và nghỉ", href: "/dashboard/availability" },
        { label: "Tài chính chi nhánh", href: "/dashboard/finance" },
        { label: "Đối soát", href: "/dashboard/reconciliation" },
      ];
    case "admissions":
      return [
        { label: "Hộp thư", href: "/dashboard/mailbox" },
        { label: "Lead & đăng ký", href: "/dashboard/leads" },
        { label: "Đăng ký học", href: "/dashboard/enrollments" },
        { label: "Điều chỉnh quyền lợi", href: "/dashboard/adjustments" },
        { label: "Thông báo học viên", href: "/dashboard/notifications" },
        { label: "Xem khóa học", href: "/dashboard/courses" },
        { label: "Xem lịch", href: "/dashboard/schedule" },
      ];
    case "accountant":
      return [
        { label: "Thanh toán", href: "/dashboard/finance" },
        { label: "Đối soát", href: "/dashboard/reconciliation" },
        { label: "Hoàn tiền", href: "/dashboard/refunds" },
        { label: "Điều chỉnh quyền lợi", href: "/dashboard/adjustments" },
      ];
    case "teacher":
      return [
        { label: "Lịch dạy", href: "/dashboard/schedule" },
        { label: "Giờ rảnh", href: "/dashboard/availability" },
        { label: "Danh sách lớp", href: "/dashboard/classes" },
        { label: "Đổi lịch và hủy lớp", href: "/dashboard/class-changes" },
      ];
    case "student":
    case "ai_agent":
    default:
      return []; // Student Portal ở giai đoạn sau, ai_agent không dùng Admin Portal
  }
}

export const roleLabels: Record<UserRole, string> = {
  center_director: "Giám đốc trung tâm",
  branch_director: "Giám đốc chi nhánh",
  admissions: "Tuyển sinh",
  accountant: "Kế toán",
  teacher: "Giáo viên",
  student: "Học viên",
  ai_agent: "AI Agent",
};
