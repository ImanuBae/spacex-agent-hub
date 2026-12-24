import { describe, expect, it } from "vitest";
import { formatStudentLoginError, suggestEmailCorrection } from "./student-login-error";

describe("student login error formatting", () => {
  it("suggests .com for common .con email typos", () => {
    expect(suggestEmailCorrection("thca2712@gmail.con")).toBe("thca2712@gmail.com");
    expect(suggestEmailCorrection("  User@Outlook.CON  ")).toBe("user@outlook.com");
    expect(suggestEmailCorrection("thca2712@gmail.com")).toBeNull();
    expect(suggestEmailCorrection("student@school.con")).toBeNull();
  });

  it("formats OTP_INVALID for email request with typo hint", () => {
    const msg = formatStudentLoginError(
      "request",
      { code: "OTP_INVALID", message: "Invalid or expired verification" },
      "thca2712@gmail.con",
    );
    expect(msg).toContain("Không tìm thấy tài khoản hoặc đơn đăng ký đã xác nhận");
    expect(msg).toContain("thca2712@gmail.com");
  });

  it("formats OTP_INVALID for email request without typo hint", () => {
    const msg = formatStudentLoginError(
      "request",
      { code: "OTP_INVALID", message: "Invalid or expired verification" },
      "unknown@gmail.com",
    );
    expect(msg).toBe("Không tìm thấy tài khoản hoặc đơn đăng ký đã xác nhận cho email này. Vui lòng kiểm tra lại chính tả email.");
  });

  it("formats OTP_INVALID for code verification", () => {
    const msg = formatStudentLoginError(
      "verify",
      { code: "OTP_INVALID", message: "Invalid or expired verification" },
      "thca2712@gmail.com",
    );
    expect(msg).toBe("Mã xác minh sai hoặc đã hết hạn. Vui lòng kiểm tra lại hoặc yêu cầu mã mới.");
  });

  it("falls back to server message for other errors", () => {
    expect(formatStudentLoginError("request", { code: "OTP_RATE_LIMIT", message: "Thử lại sau." }, "a@gmail.com")).toBe("Thử lại sau.");
    expect(formatStudentLoginError("request", undefined, "a@gmail.com")).toBe("Chưa xác minh được đăng nhập.");
  });
});
