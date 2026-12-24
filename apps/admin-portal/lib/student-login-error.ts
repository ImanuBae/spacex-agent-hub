const commonConDomains = /^([^@\s]+)@(gmail|yahoo|hotmail|outlook|icloud|live|proton)\.con$/i;

export function suggestEmailCorrection(email: string): string | null {
  const normalized = email.trim().toLowerCase();
  const match = commonConDomains.exec(normalized);
  return match ? `${match[1]}@${match[2]}.com` : null;
}

export function formatStudentLoginError(
  action: "request" | "verify",
  error: { code?: string; message?: string } | undefined,
  email: string,
): string {
  if (error?.code === "OTP_INVALID") {
    if (action === "request") {
      const suggestion = suggestEmailCorrection(email);
      const base = "Không tìm thấy tài khoản hoặc đơn đăng ký đã xác nhận cho email này. Vui lòng kiểm tra lại chính tả email.";
      return suggestion ? `${base} Có phải bạn định nhập ${suggestion}?` : base;
    }
    return "Mã xác minh sai hoặc đã hết hạn. Vui lòng kiểm tra lại hoặc yêu cầu mã mới.";
  }
  return error?.message ?? "Chưa xác minh được đăng nhập.";
}
