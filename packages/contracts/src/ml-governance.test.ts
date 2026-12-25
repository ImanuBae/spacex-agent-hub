import { describe, expect, it } from "vitest";
import {
  ML_MODEL_DEFINITIONS,
  MlConsentCheckInput,
  MlConsentDecision,
  MlConsentPurpose,
  MlConsentRecordInput,
  MlModelKey,
  StudentMlConsentRecordInput,
} from "./index.js";

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const baseGrant = {
  enrollmentId: id(1),
  classId: id(2),
  modelKey: "knowledge-tracing" as const,
  purpose: "ML_PERSONALIZED_INFERENCE" as const,
  action: "GRANT" as const,
  expectedScopeSeq: 0,
  priorEventId: null,
  statementVersion: "ml-v1.0",
  statementText: "Tôi đồng ý cho phép sử dụng mô hình dự đoán kỹ năng cho đợt học này.",
  method: "WRITTEN" as const,
  validFrom: "2026-12-01T00:00:00.000Z",
  validUntil: "2027-06-01T00:00:00.000Z",
};

describe("M5 ML governance contracts", () => {
  it("maps all 5 runtime model keys across M1-M4 with default off", () => {
    expect(MlModelKey.options).toEqual([
      "nlu",
      "knowledge-tracing",
      "duration-estimator",
      "pace-reminder-bandit",
      "course-ranker",
    ]);
    expect(Object.keys(ML_MODEL_DEFINITIONS)).toEqual(MlModelKey.options);
    for (const def of Object.values(ML_MODEL_DEFINITIONS)) {
      expect(def.defaultMode).toBe("off");
    }
    expect(ML_MODEL_DEFINITIONS.nlu.service).toBe("conversation");
    expect(ML_MODEL_DEFINITIONS["course-ranker"].service).toBe("catalog");
  });

  it("keeps ML purposes strictly separate from CRM marketing/admissions/course notices", () => {
    expect(MlConsentPurpose.options).toEqual([
      "ML_PERSONALIZED_INFERENCE",
      "ML_DATA_COLLECTION",
      "ML_MODEL_TRAINING",
    ]);
    for (const legacy of ["ADMISSIONS", "MARKETING", "COURSE_NOTICES", "CHAT_SESSION"]) {
      expect(MlConsentPurpose.safeParse(legacy).success).toBe(false);
    }
  });

  it("accepts valid GRANT and REVOKE payloads with strict sequence/grant chaining", () => {
    expect(MlConsentRecordInput.safeParse(baseGrant).success).toBe(true);
    expect(
      MlConsentRecordInput.safeParse({
        ...baseGrant,
        action: "REVOKE",
        expectedScopeSeq: 1,
        priorEventId: id(10),
        grantEventId: id(10),
      }).success,
    ).toBe(true);
    expect(
      StudentMlConsentRecordInput.safeParse({
        ...baseGrant,
        personId: id(20),
        branchId: id(21),
        method: "STUDENT_PORTAL",
      }).success,
    ).toBe(true);
  });

  it("rejects forged fields, auto/system capture methods, and caller timestamps", () => {
    for (const extra of [{ allowed: true }, { status: "GRANTED" }, { actorId: id(99) }]) {
      expect(MlConsentRecordInput.safeParse({ ...baseGrant, ...extra }).success).toBe(false);
    }
    for (const badMethod of ["AUTO", "DEFAULT", "IMPLICIT", "ERASURE_SYSTEM", "WEB_FORM", "VERBAL"]) {
      expect(MlConsentRecordInput.safeParse({ ...baseGrant, method: badMethod }).success).toBe(false);
      expect(
        StudentMlConsentRecordInput.safeParse({
          ...baseGrant,
          personId: id(20),
          branchId: id(21),
          method: badMethod,
        }).success,
      ).toBe(false);
    }
    expect(
      StudentMlConsentRecordInput.safeParse({
        ...baseGrant,
        personId: id(20),
        branchId: id(21),
        method: "WRITTEN",
      }).success,
    ).toBe(false);
    expect(
      MlConsentCheckInput.safeParse({
        personId: id(20),
        branchId: id(21),
        enrollmentId: id(1),
        classId: id(2),
        modelKey: "nlu",
        purpose: "ML_PERSONALIZED_INFERENCE",
        at: "2026-12-25T00:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid validity windows and broken chain invariants", () => {
    expect(
      MlConsentRecordInput.safeParse({
        ...baseGrant,
        validFrom: "2026-12-01T00:00:00.000Z",
        validUntil: "2026-12-01T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(
      MlConsentRecordInput.safeParse({
        ...baseGrant,
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2028-01-02T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(MlConsentRecordInput.safeParse({ ...baseGrant, priorEventId: id(10) }).success).toBe(false);
    expect(MlConsentRecordInput.safeParse({ ...baseGrant, action: "REVOKE" }).success).toBe(false);
    expect(MlConsentRecordInput.safeParse({ ...baseGrant, grantEventId: id(10) }).success).toBe(false);
    expect(
      MlConsentRecordInput.safeParse({
        ...baseGrant,
        action: "REVOKE",
        expectedScopeSeq: 1,
        priorEventId: id(10),
        grantEventId: id(11),
      }).success,
    ).toBe(false);
    expect(
      MlConsentRecordInput.safeParse({
        ...baseGrant,
        expectedScopeSeq: 2,
        priorEventId: null,
      }).success,
    ).toBe(false);
  });

  it("validates strict MlConsentDecision shape", () => {
    const decision = {
      allowed: false,
      reason: "NO_CONSENT",
      scope: {
        personId: id(20),
        branchId: id(21),
        enrollmentId: id(1),
        classId: id(2),
        modelKey: "course-ranker",
        purpose: "ML_MODEL_TRAINING",
      },
      grantEventId: null,
      latestEventId: null,
      scopeSeq: 0,
      headDigest: null,
      personVersion: 1,
      statementVersion: null,
      validFrom: null,
      validUntil: null,
      checkedAt: "2026-12-25T10:00:00.000Z",
    };
    expect(MlConsentDecision.safeParse(decision).success).toBe(true);
    expect(MlConsentDecision.safeParse({ ...decision, extra: 1 }).success).toBe(false);
  });
});
