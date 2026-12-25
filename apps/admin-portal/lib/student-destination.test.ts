import { describe, expect, it } from "vitest";
import { studentDestination, studentLoginPath } from "./student-destination";

describe("return from learner OTP", () => {
  const course = "/student/hoc-lieu/OER-CODE-CS50P";
  const lesson = course + "/838b5055-126b-4474-a824-ba7bfc96e714";
  it.each([course, lesson, "/student/hoc-lieu/DEMO-PYTHON/lists"])("preserves %s", path => {
    const login = new URL(studentLoginPath(path), "https://portal.test");
    expect(studentDestination(login.searchParams.get("next"))).toBe(path);
  });
  it("returns to the exact public course to confirm a favorite after OTP", () => {
    const target = "/khoa-hoc/838b5055-126b-4474-a824-ba7bfc96e714?favorite=1";
    expect(studentDestination(new URL(studentLoginPath(target), "https://portal.test").searchParams.get("next"))).toBe(target);
    expect(studentDestination(target + "&next=https://elsewhere.test")).toBe("/student");
  });
  it.each(["https://elsewhere.test", "//elsewhere.test", "/dashboard", course + "/unknown",
    "/student/hoc-lieu/%2e%2e", "/student/hoc-lieu/%2F", "/student/hoc-lieu/%5c", course + "?next=/dashboard",
    "/student/hoc-lieu/%", lesson + "/extra"])("drops invalid destination %s", path => {
    expect(studentDestination(path)).toBe("/student");
  });
});

describe("exact lesson scope after OTP", () => {
  const prefix = "/student/hoc-lieu/";
  const validId = "838b5055-126b-4474-a824-ba7bfc96e714";
  it.each([
    prefix + "DEMO-PYTHON/loops", prefix + "DEMO-PYTHON/csv", prefix + "DEMO-SQL/select",
    prefix + "DEMO-SQL/join", prefix + "DEMO-SQL/aggregate", prefix + "DEMO-SQL",
    prefix + "SOME-CATALOG-COURSE/" + validId, prefix + "DEMO-SQL/" + validId,
    prefix + "OER-CODE-CS50P/" + validId.toUpperCase(), "/student/hoc-lieu",
  ])("round-trips exact %s", path => {
    const login = new URL(studentLoginPath(path), "https://portal.test");
    expect(login.pathname).toBe("/student/login");
    expect(studentDestination(login.searchParams.get("next"))).toBe(path);
  });
  it("canonicalizes encoded course segment without widening routes", () => {
    expect(studentDestination(prefix + "%44EMO-SQL/select")).toBe(prefix + "DEMO-SQL/select");
    // Existing general course codes are not artificially restricted to six-component lesson contract.
    expect(studentDestination(prefix + "Khoa%20hoc")).toBe(prefix + "Khoa%20hoc");
  });
  it.each([
    prefix + "DEMO-SQL/lists", prefix + "DEMO-SQL/loops", prefix + "DEMO-SQL/csv",
    prefix + "DEMO-PYTHON/select", prefix + "DEMO-PYTHON/join", prefix + "DEMO-PYTHON/aggregate",
    prefix + "OER-CODE-CS50P/select", prefix + "OER-CODE-CS50P/lists", prefix + "OTHER/select",
    prefix + "demo-sql/select", prefix + "DEMO-SQL/SELECT", prefix + "DEMO-SQL/%73elect",
    prefix + "DEMO-SQL/select/", prefix + "DEMO-SQL//select", prefix + "DEMO-SQL/../select",
    prefix + "DEMO-SQL/%2e%2e", prefix + "%252e%252e", prefix + "%252F", prefix + "%255C",
    prefix + "DEMO-SQL%3Fnext%3Dhttps%3A%2F%2Fevil.test/select", prefix + "DEMO-SQL%23x/select",
    prefix + "DEMO-SQL/select?next=/dashboard", prefix + "DEMO-SQL/select#fragment",
    prefix + "DEMO-SQL/select?favorite=1", prefix + "DEMO-SQL/838b5055-126b-0474-0824-ba7bfc96e714",
    prefix + "DEMO-SQL/" + validId + "#fragment", "https://portal.test" + prefix + "DEMO-SQL/select",
    "//portal.test" + prefix + "DEMO-SQL/select", "/khoa-hoc/" + validId + "?favorite=0",
    "/khoa-hoc/" + validId + "?favorite=1#fragment", "/khoa-hoc/" + validId + "?favorite=1&favorite=1",
  ])("rejects unsafe or mismatched %s", path => {
    expect(studentDestination(path)).toBe("/student");
    expect(studentLoginPath(path)).toBe("/student/login");
  });
});
