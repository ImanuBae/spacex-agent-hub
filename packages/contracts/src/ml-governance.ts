import { createHash } from "node:crypto";
import { z } from "zod";

export const MlModelKey = z.enum([
  "nlu",
  "knowledge-tracing",
  "duration-estimator",
  "pace-reminder-bandit",
  "course-ranker",
]);
export type MlModelKey = z.infer<typeof MlModelKey>;

export const MlModelGroup = z.enum(["M1", "M2", "M3", "M4"]);
export type MlModelGroup = z.infer<typeof MlModelGroup>;

export const ML_MODEL_DEFINITIONS: Readonly<
  Record<
    MlModelKey,
    Readonly<{
      group: MlModelGroup;
      service: "conversation" | "catalog";
      defaultMode: "off";
    }>
  >
> = Object.freeze({
  nlu: Object.freeze({ group: "M1", service: "conversation", defaultMode: "off" }),
  "knowledge-tracing": Object.freeze({ group: "M2", service: "catalog", defaultMode: "off" }),
  "duration-estimator": Object.freeze({ group: "M3", service: "catalog", defaultMode: "off" }),
  "pace-reminder-bandit": Object.freeze({ group: "M3", service: "catalog", defaultMode: "off" }),
  "course-ranker": Object.freeze({ group: "M4", service: "catalog", defaultMode: "off" }),
});

// Strictly separate from CRM ADMISSIONS / MARKETING / COURSE_NOTICES and Chat session consent: true.
export const MlConsentPurpose = z.enum([
  "ML_PERSONALIZED_INFERENCE",
  "ML_DATA_COLLECTION",
  "ML_MODEL_TRAINING",
]);
export type MlConsentPurpose = z.infer<typeof MlConsentPurpose>;

export const MlConsentAction = z.enum(["GRANT", "REVOKE"]);
export type MlConsentAction = z.infer<typeof MlConsentAction>;

// Explicit human capture methods only. No AUTO / DEFAULT / IMPLICIT values allowed.
export const MlConsentCaptureMethod = z.enum([
  "STUDENT_PORTAL",
  "WRITTEN",
  "VERIFIED_REPRESENTATIVE",
]);
export type MlConsentCaptureMethod = z.infer<typeof MlConsentCaptureMethod>;

// Ledger method also allows internal ERASURE_SYSTEM for system revocation during anonymization.
// Never accepted on API inputs.
export const MlConsentLedgerMethod = z.enum([
  "STUDENT_PORTAL",
  "WRITTEN",
  "VERIFIED_REPRESENTATIVE",
  "ERASURE_SYSTEM",
]);
export type MlConsentLedgerMethod = z.infer<typeof MlConsentLedgerMethod>;

export const MlConsentScope = z.strictObject({
  personId: z.uuid(),
  branchId: z.uuid(),
  enrollmentId: z.uuid(),
  classId: z.uuid(),
  modelKey: MlModelKey,
  purpose: MlConsentPurpose,
});
export type MlConsentScope = z.infer<typeof MlConsentScope>;

const MAX_CONSENT_WINDOW_MS = 366 * 86400_000;
const StatementVersion = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,49}$/);
const StatementText = z.string().trim().min(10).max(2000);
const Sha256Hex = z.string().regex(/^[a-f0-9]{64}$/);

const recordBaseShape = {
  enrollmentId: z.uuid(),
  classId: z.uuid(),
  modelKey: MlModelKey,
  purpose: MlConsentPurpose,
  action: MlConsentAction,
  expectedScopeSeq: z.int().nonnegative(),
  priorEventId: z.uuid().nullable(),
  grantEventId: z.uuid().nullable().optional(),
  statementVersion: StatementVersion,
  statementText: StatementText,
  validFrom: z.iso.datetime(),
  validUntil: z.iso.datetime(),
};

type RecordInvariantInput = {
  action: "GRANT" | "REVOKE";
  expectedScopeSeq: number;
  priorEventId: string | null;
  grantEventId?: string | null;
  validFrom: string;
  validUntil: string;
};

function refineRecordInvariants(value: RecordInvariantInput, ctx: z.RefinementCtx) {
  const fromMs = Date.parse(value.validFrom);
  const untilMs = Date.parse(value.validUntil);
  if (!Number.isFinite(fromMs) || !Number.isFinite(untilMs) || fromMs >= untilMs) {
    ctx.addIssue({
      code: "custom",
      path: ["validUntil"],
      message: "validUntil must be strictly after validFrom",
    });
  } else if (untilMs - fromMs > MAX_CONSENT_WINDOW_MS) {
    ctx.addIssue({
      code: "custom",
      path: ["validUntil"],
      message: "Consent validity window must not exceed 366 days",
    });
  }
  if (value.expectedScopeSeq === 0) {
    if (value.priorEventId !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["priorEventId"],
        message: "priorEventId must be null when expectedScopeSeq is 0",
      });
    }
    if (value.action !== "GRANT") {
      ctx.addIssue({
        code: "custom",
        path: ["action"],
        message: "Cannot revoke before an active grant exists",
      });
    }
  } else if (value.priorEventId === null) {
    ctx.addIssue({
      code: "custom",
      path: ["priorEventId"],
      message: "priorEventId is required when expectedScopeSeq > 0",
    });
  }
  if (value.action === "GRANT" && value.grantEventId !== undefined && value.grantEventId !== null) {
    ctx.addIssue({
      code: "custom",
      path: ["grantEventId"],
      message: "grantEventId must be omitted or null for GRANT",
    });
  }
  if (value.action === "REVOKE") {
    if (!value.grantEventId) {
      ctx.addIssue({
        code: "custom",
        path: ["grantEventId"],
        message: "grantEventId is required for REVOKE",
      });
    } else if (value.grantEventId !== value.priorEventId) {
      ctx.addIssue({
        code: "custom",
        path: ["grantEventId"],
        message: "grantEventId must match priorEventId for REVOKE",
      });
    }
  }
}

export const MlConsentRecordInput = z
  .strictObject({
    ...recordBaseShape,
    method: MlConsentCaptureMethod,
  })
  .superRefine(refineRecordInvariants);
export type MlConsentRecordInput = z.infer<typeof MlConsentRecordInput>;

export const StudentMlConsentRecordInput = z
  .strictObject({
    personId: z.uuid(),
    branchId: z.uuid(),
    ...recordBaseShape,
    method: z.literal("STUDENT_PORTAL"),
  })
  .superRefine(refineRecordInvariants);
export type StudentMlConsentRecordInput = z.infer<typeof StudentMlConsentRecordInput>;

export const MlConsentQuery = z.strictObject({
  enrollmentId: z.uuid().optional(),
  classId: z.uuid().optional(),
  modelKey: MlModelKey.optional(),
  purpose: MlConsentPurpose.optional(),
});
export type MlConsentQuery = z.infer<typeof MlConsentQuery>;

// No caller-supplied timestamp `at`: CRM evaluates against its authoritative clock.
export const MlConsentCheckInput = MlConsentScope.extend({
  expectedGrantEventId: z.uuid().optional(),
  expectedScopeSeq: z.int().positive().optional(),
  expectedHeadDigest: Sha256Hex.optional(),
  expectedPersonVersion: z.int().positive().optional(),
}).strict();
export type MlConsentCheckInput = z.infer<typeof MlConsentCheckInput>;

export const MlConsentDenyReason = z.enum([
  "NO_CONSENT",
  "REVOKED",
  "EXPIRED",
  "NOT_YET_VALID",
  "SCOPE_MISMATCH",
  "SUBJECT_NOT_FOUND",
  "SUBJECT_NOT_LEARNER",
  "SUBJECT_ERASED",
  "SUBJECT_MERGED",
  "PRIVACY_LOCKED",
  "REPLAY_STALE_GRANT",
  "REPLAY_STALE_HEAD",
  "IDENTITY_UNVERIFIED",
  "COHORT_UNVERIFIED",
  "MODEL_MODE_OFF",
  "INVALID_ARTIFACT",
  "ARTIFACT_QUARANTINED",
  "CONSENT_SERVICE_UNAVAILABLE",
]);
export type MlConsentDenyReason = z.infer<typeof MlConsentDenyReason>;

export const MlConsentDecision = z.strictObject({
  allowed: z.boolean(),
  reason: MlConsentDenyReason.optional(),
  scope: MlConsentScope,
  grantEventId: z.uuid().nullable(),
  latestEventId: z.uuid().nullable(),
  scopeSeq: z.int().nonnegative(),
  headDigest: Sha256Hex.nullable(),
  personVersion: z.int().positive().nullable(),
  statementVersion: z.string().nullable(),
  validFrom: z.iso.datetime().nullable(),
  validUntil: z.iso.datetime().nullable(),
  checkedAt: z.iso.datetime(),
});
export type MlConsentDecision = z.infer<typeof MlConsentDecision>;

export const MlConsentEventView = z.strictObject({
  eventId: z.uuid(),
  personId: z.uuid(),
  branchId: z.uuid(),
  enrollmentId: z.uuid(),
  classId: z.uuid(),
  modelKey: MlModelKey,
  purpose: MlConsentPurpose,
  scopeSeq: z.int().positive(),
  action: MlConsentAction,
  priorEventId: z.uuid().nullable(),
  grantEventId: z.uuid().nullable(),
  personVersion: z.int().positive(),
  statementVersion: z.string(),
  statementSha256: Sha256Hex,
  method: MlConsentLedgerMethod,
  actorId: z.uuid(),
  validFrom: z.iso.datetime(),
  validUntil: z.iso.datetime(),
  headDigest: Sha256Hex,
  recordedAt: z.iso.datetime(),
});
export type MlConsentEventView = z.infer<typeof MlConsentEventView>;

export const MlConsentStateView = z.strictObject({
  scope: MlConsentScope,
  status: z.enum(["NOT_GRANTED", "GRANTED", "REVOKED", "EXPIRED", "NOT_YET_VALID"]),
  allowedNow: z.boolean(),
  scopeSeq: z.int().nonnegative(),
  latestEventId: z.uuid().nullable(),
  grantEventId: z.uuid().nullable(),
  headDigest: Sha256Hex.nullable(),
  personVersion: z.int().positive().nullable(),
  statementVersion: z.string().nullable(),
  method: MlConsentLedgerMethod.nullable(),
  validFrom: z.iso.datetime().nullable(),
  validUntil: z.iso.datetime().nullable(),
  recordedAt: z.iso.datetime().nullable(),
});
export type MlConsentStateView = z.infer<typeof MlConsentStateView>;

export const ModelLiveStatusView = z.strictObject({
  modelName: MlModelKey,
  configuredMode: z.enum(["off", "shadow", "on"]),
  effectiveStatus: z.enum(["on", "fallback", "off"]),
  artifactLoaded: z.boolean(),
  artifactVersion: z.string().nullable(),
  artifactSha256: z.string().nullable(),
  artifactDataset: z.enum(["synthetic", "live"]).nullable(),
  schemaVersion: z.string().nullable(),
  invocations: z.int().nonnegative(),
  modelApplied: z.int().nonnegative(),
  shadow: z.strictObject({
    evaluated: z.int().nonnegative(),
    changed: z.int().nonnegative(),
    notCompared: z.int().nonnegative(),
  }).optional(),
  fallbacks: z.int().nonnegative(),
  errors: z.int().nonnegative(),
  deniedNoConsent: z.int().nonnegative(),
  ineligibleData: z.int().nonnegative(),
  lastLatencyMs: z.number().finite().nonnegative().nullable(),
  lastOutcome: z.enum(["applied", "fallback", "error", "denied", "ineligible"]).nullable(),
  lastFallbackReason: z.string().nullable(),
  lastCheckedAt: z.string().nullable(),
});
export type ModelLiveStatusView = z.infer<typeof ModelLiveStatusView>;

export type ApprovedMlConsentPolicy = Readonly<{
  modelKey: Extract<MlModelKey, "knowledge-tracing" | "duration-estimator" | "pace-reminder-bandit">;
  purpose: "ML_PERSONALIZED_INFERENCE";
  title: string;
  statementVersion: string;
  statementText: string;
  statementSha256: string;
}>;

const buildPolicy = (
  modelKey: ApprovedMlConsentPolicy["modelKey"],
  title: string,
  statementVersion: string,
  statementText: string,
): ApprovedMlConsentPolicy =>
  Object.freeze({
    modelKey,
    purpose: "ML_PERSONALIZED_INFERENCE",
    title,
    statementVersion,
    statementText,
    statementSha256: createHash("sha256").update(statementText, "utf8").digest("hex"),
  });

export const APPROVED_ML_CONSENT_POLICIES: readonly ApprovedMlConsentPolicy[] = Object.freeze([
  buildPolicy(
    "knowledge-tracing",
    "M2 · Ước lượng mức nắm vững kỹ năng",
    "ml-m2-inf-v1",
    "Tôi đồng ý để SpaceX Agent Hub sử dụng lịch sử trả lời quiz trong lớp đã ghi danh của tôi nhằm ước lượng mức độ nắm vững kỹ năng (M2) và đề xuất bài ôn tập cá nhân hóa. Tôi có thể thu hồi bất kỳ lúc nào; khi thu hồi hệ thống tự động quay về quy tắc ôn tập cũ.",
  ),
  buildPolicy(
    "duration-estimator",
    "M3a · Ước lượng thời lượng học hôm nay",
    "ml-m3a-inf-v1",
    "Tôi đồng ý để SpaceX Agent Hub sử dụng thông tin bài học còn lại trong lộ trình đã ghi danh của tôi nhằm ước lượng thời lượng học cần thiết (M3a). Tôi có thể thu hồi bất kỳ lúc nào; khi thu hồi hệ thống tự động dùng tổng thời lượng video theo quy tắc cũ.",
  ),
  buildPolicy(
    "pace-reminder-bandit",
    "M3b · Gợi ý nhịp học và khung giờ nhắc",
    "ml-m3b-inf-v1",
    "Tôi đồng ý để SpaceX Agent Hub sử dụng thống kê hoàn thành lịch học 7 ngày gần nhất trong lớp đã ghi danh nhằm gợi ý nhịp học và khung giờ nhắc đọc-duy nhất (M3b), không tự ý sửa lịch của tôi. Tôi có thể thu hồi bất kỳ lúc nào.",
  ),
]);

export const MlSystemStatusResponse = z.strictObject({
  checkedAt: z.string(),
  models: z.array(ModelLiveStatusView),
  governance: z.strictObject({
    reachable: z.boolean(),
    ledgerTableReady: z.boolean(),
    activeGrants: z.int().nonnegative().nullable(),
    totalEvents: z.int().nonnegative().nullable(),
    policiesCount: z.int().nonnegative(),
  }),
  unavailableServices: z.array(z.string()),
});
export type MlSystemStatusResponse = z.infer<typeof MlSystemStatusResponse>;
