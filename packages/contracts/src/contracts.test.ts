import { describe, expect, it } from "vitest";
import { TokenClaims } from "./auth.js";
import { CourseInput, CoursePackageInput, ListQuery } from "./catalog.js";
import {
  ClassRegistrationCandidate,
  ClassRegistrationEligibilityQuery,
  isClassCandidateRegisterable,
  isClassEligibilityScheduleValid,
} from "./classes.js";

const course = { code: "OFFICE", name: "Tin học văn phòng", goal: "Sử dụng Office",
  level: "beginner", deliveryModes: ["onsite"], priceVnd: 1500000 };
it("accepts a center-wide course price and defaults draft status", () => {
  expect(CourseInput.parse(course).status).toBe("draft");
});
it("rejects negative/fractional prices and uncontracted branch prices", () => {
  expect(CourseInput.safeParse({ ...course, priceVnd: -1 }).success).toBe(false);
  expect(CourseInput.safeParse({ ...course, priceVnd: 1.5 }).success).toBe(false);
  expect(CourseInput.safeParse({ ...course, branchPrices: {} }).success).toBe(false);
});
it("requires a package to reference a course and have positive session count", () => {
  expect(CoursePackageInput.safeParse({ code: "A", name: "A", sessionCount: 0, priceVnd: 1 }).success).toBe(false);
});
it("limits list size", () => {
  expect(ListQuery.parse({})).toEqual({ page: 1, pageSize: 20 });
  expect(ListQuery.safeParse({ pageSize: 1000 }).success).toBe(false);
});
it("supports branch lists and rejects obsolete role names", () => {
  expect(TokenClaims.safeParse({ sub: "user-1", role: "branch_director",
    branchIds: ["b428c292-02e9-480d-9813-51cb7d5b5885"], exp: 2000000000 }).success).toBe(true);
  expect(TokenClaims.safeParse({ sub: "user-1", role: "admin", branchIds: [], exp: 2000000000 }).success).toBe(false);
});

describe("class registration eligibility contracts", () => {
  const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const baseMs = Date.parse("2026-12-25T10:00:00.000Z");
  const candidate = {
    classId: id(1), courseId: id(2), packageId: id(3), branchId: id(4),
    mode: "online" as const, status: "OPEN" as const, version: 1,
    selfPaced: false, sessionCount: 2,
    sessions: [
      { startsAt: "2026-12-27T10:00:00.000Z", endsAt: "2026-12-27T12:00:00.000Z" },
      { startsAt: "2026-12-27T12:00:00.000Z", endsAt: "2026-12-27T14:00:00.000Z" },
    ],
    capacity: 10, availableSeats: 3,
    registrationClosesAt: "2026-12-26T10:00:00.000Z",
    ready: true, registerable: true,
  };

  it("validates strict non-PII eligibility query and rejects duplicates or oversized batches", () => {
    expect(ClassRegistrationEligibilityQuery.safeParse({
      requestId:id(8), branchId: id(4), mode: "online", offers: [{ courseId: id(2), packageId: id(3) }],
    }).success).toBe(true);
    expect(ClassRegistrationEligibilityQuery.safeParse({
      requestId:id(8), branchId: id(4), offers: [],
    }).success).toBe(false);
    expect(ClassRegistrationEligibilityQuery.safeParse({
      branchId: id(4),
      offers: Array.from({ length: 61 }, (_, i) => ({ courseId: id(2), packageId: id(100 + i) })),
    }).success).toBe(false);
    expect(ClassRegistrationEligibilityQuery.safeParse({
      requestId:id(8), branchId: id(4), offers: [{ courseId: id(2), packageId: id(3) }, { courseId: id(2), packageId: id(3) }],
    }).success).toBe(false);
    expect(ClassRegistrationEligibilityQuery.safeParse({
      requestId:id(8), branchId: id(4), offers: [{ courseId: id(2), packageId: id(3) }], learnerId: id(9),
    }).success).toBe(false);
  });

  it("rejects unknown or PII fields on eligibility candidates", () => {
    expect(ClassRegistrationCandidate.safeParse(candidate).success).toBe(true);
    for (const extra of [
      { learnerId: id(9) }, { actorId: id(9) }, { teacherId: id(9) }, { roomId: id(9) },
      { onlineUrl: "https://example.test" }, { holds: [] }, { name: "Secret" }, { missingConditions: [] },
    ]) {
      expect(ClassRegistrationCandidate.safeParse({ ...candidate, ...extra }).success).toBe(false);
    }
  });

  it("checks schedule validity and registerability including adjacent and self-paced classes", () => {
    expect(isClassEligibilityScheduleValid(candidate, baseMs)).toBe(true);
    expect(isClassCandidateRegisterable(candidate, baseMs)).toBe(true);
    // Overlapping or out-of-order sessions
    expect(isClassEligibilityScheduleValid({
      ...candidate,
      sessions: [
        { startsAt: "2026-12-27T10:00:00.000Z", endsAt: "2026-12-27T13:00:00.000Z" },
        { startsAt: "2026-12-27T12:00:00.000Z", endsAt: "2026-12-27T14:00:00.000Z" },
      ],
    }, baseMs)).toBe(false);
    // Wrong session count, inverted session, before cutoff, already started
    expect(isClassEligibilityScheduleValid({ ...candidate, sessionCount: 3 }, baseMs)).toBe(false);
    expect(isClassEligibilityScheduleValid({
      ...candidate,
      sessionCount: 1,
      sessions: [{ startsAt: "2026-12-27T12:00:00.000Z", endsAt: "2026-12-27T11:00:00.000Z" }],
    }, baseMs)).toBe(false);
    expect(isClassEligibilityScheduleValid({
      ...candidate,
      registrationClosesAt: "2026-12-27T10:00:00.000Z",
    }, baseMs)).toBe(false);
    expect(isClassEligibilityScheduleValid(candidate, Date.parse("2026-12-27T10:00:00.000Z"))).toBe(false);
    // Self-paced online with 0 sessions
    expect(isClassCandidateRegisterable({ ...candidate, selfPaced: true, sessions: [] }, baseMs)).toBe(true);
    expect(isClassEligibilityScheduleValid({ ...candidate, selfPaced: true, mode: "onsite", sessions: [] }, baseMs)).toBe(false);
    expect(isClassEligibilityScheduleValid({ ...candidate, selfPaced: true }, baseMs)).toBe(false);
    // Closed, unready, sold out, expired cutoff, over-capacity
    expect(isClassCandidateRegisterable({ ...candidate, status: "PLANNED" }, baseMs)).toBe(false);
    expect(isClassCandidateRegisterable({ ...candidate, ready: false }, baseMs)).toBe(false);
    expect(isClassCandidateRegisterable({ ...candidate, availableSeats: 0 }, baseMs)).toBe(false);
    expect(isClassCandidateRegisterable({ ...candidate, availableSeats: 11 }, baseMs)).toBe(false);
    expect(isClassCandidateRegisterable(candidate, Date.parse("2026-12-26T10:00:00.000Z"))).toBe(false);
  });
});
