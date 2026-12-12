import { describe, expect, it } from "vitest";
import { studentDestination, studentLoginPath } from "./student-destination";

describe("return from learner OTP", () => {
  const course = "/student/hoc-lieu/OER-CODE-CS50P";
  const lesson = course + "/838b5055-126b-4474-a824-ba7bfc96e714";
  it.each([course, lesson, "/student/hoc-lieu/DEMO-PYTHON/lists"])("preserves %s", path => {
    const login = new URL(studentLoginPath(path), "https://portal.test");
    expect(studentDestination(login.searchParams.get("next"))).toBe(path);
  });
  it.each(["https://elsewhere.test", "//elsewhere.test", "/dashboard", course + "/unknown",
    "/student/hoc-lieu/%2e%2e", "/student/hoc-lieu/%2F", "/student/hoc-lieu/%5c", course + "?next=/dashboard",
    "/student/hoc-lieu/%", lesson + "/extra"])("drops invalid destination %s", path => {
    expect(studentDestination(path)).toBe("/student");
  });
});
