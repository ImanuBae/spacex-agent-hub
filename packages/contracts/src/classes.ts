import { z } from "zod";
import { ListQuery } from "./catalog.js";

export const SessionInput = z
  .object({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime() })
  .strict()
  .refine((s) => Date.parse(s.startsAt) < Date.parse(s.endsAt), {
    path: ["endsAt"],
    message: "End must follow start",
  });
export const ClassInput = z
  .object({
    code: z.string().trim().min(1).max(50),
    name: z.string().trim().min(1).max(200),
    courseId: z.uuid(),
    packageId: z.uuid(),
    branchId: z.uuid(),
    teacherId: z.uuid().nullable(),
    mode: z.enum(["online", "onsite"]),
    roomId: z.uuid().nullable(),
    onlineUrl: z
      .url()
      .max(1000)
      .refine((v) => v.startsWith("https://"), "Use HTTPS")
      .nullable(),
    capacity: z.number().int().min(1).max(500),
    minimumSize: z.number().int().min(0).max(500),
    registrationClosesAt: z.iso.datetime(),
    decisionAt: z.iso.datetime(),
    sessions: z.array(SessionInput).max(100),
  })
  .strict()
  .refine((v) => v.minimumSize <= v.capacity, {
    path: ["minimumSize"],
    message: "Minimum exceeds capacity",
  });
export type ClassInput = z.infer<typeof ClassInput>;
export const ClassUpdate = z
  .object({ version: z.number().int().positive(), input: ClassInput })
  .strict();
export const ClassTransition = z
  .object({
    version: z.number().int().positive(),
    status: z.enum(["PLANNED", "OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
    reason: z.string().trim().max(1000).default(""),
  })
  .strict().refine(v => v.status !== "CANCELLED" || v.reason.length > 0, { path: ["reason"], message: "Nhập lý do hủy lớp" });
export const ClassQuery = ListQuery.extend({
  courseId: z.uuid().optional(),
  packageId: z.uuid().optional(),
  branchId: z.uuid().optional(),
  mode: z.enum(["online", "onsite"]).optional(),
  status: z.enum(["DRAFT", "PLANNED", "OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  sellable: z.enum(["true", "false"]).default("false"),
  sort: z.enum(["code", "registrationClosesAt"]).default("code"),
})
  .strict()
  .refine((q) => !q.from || !q.to || Date.parse(q.from) < Date.parse(q.to), {
    path: ["to"],
    message: "End must follow start",
  });
export const RoomInput = z
  .object({
    branchId: z.uuid(),
    name: z.string().trim().min(1).max(100),
    capacity: z.number().int().min(1).max(500),
    active: z.boolean().default(true),
  })
  .strict();
export const HoldInput = z
  .object({
    classId: z.uuid(),
    packageId: z.uuid(),
    learnerId: z.uuid(),
    enrollmentId: z.uuid(),
  })
  .strict();
export type HoldInput = z.infer<typeof HoldInput>;
// Enrollment owns the future workflow. Commit is a separate internal endpoint,
// unavailable through Gateway or the Portal BFF, authenticated by a service secret.
export const HoldStatus = z.enum(["HELD", "CANCELLED", "EXPIRED", "COMMITTED"]);
export type HoldView = HoldInput & {
  id: string;
  actorId: string;
  operationKey: string;
  status: z.infer<typeof HoldStatus>;
  expiresAt: string;
  serverTime: string;
};
export type ClassView = ClassInput & {
  id: string;
  selfPaced?: boolean;
  status: "DRAFT" | "PLANNED" | "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  version: number;
  committed: number;
  held: number;
  available: number;
  serverTime: string;
  missingConditions: string[];
};
export type DemoFixture = {
  id: string;
  learnerId: string;
  enrollmentId: string;
  label: string;
  branchId: string;
};

export const TeacherTimeInput = z.object({
  teacherId: z.uuid(),
  kind: z.enum(["AVAILABLE", "LEAVE"]),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  reason: z.string().trim().max(1000).default(""),
}).strict().refine(v => Date.parse(v.startsAt) < Date.parse(v.endsAt), {
  path: ["endsAt"], message: "Giờ kết thúc phải sau giờ bắt đầu",
}).refine(v => v.kind !== "LEAVE" || v.reason.length > 0, {
  path: ["reason"], message: "Nhập lý do đề nghị nghỉ",
});
export const TeacherTimeDecision = z.object({
  version: z.number().int().positive(),
  status: z.enum(["APPROVED", "REJECTED", "CANCELLED"]),
  reason: z.string().trim().min(1).max(1000),
}).strict();
export type TeacherTimeView = z.infer<typeof TeacherTimeInput> & {
  id: string; branchId: string; accountId: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  version: number; decisionReason: string;
};

export const ClassEligibilityScope = z.object({
  courseId: z.uuid(),
  packageId: z.uuid(),
}).strict();
export type ClassEligibilityScope = z.infer<typeof ClassEligibilityScope>;

export const ClassRegistrationEligibilityQuery = z.object({
  requestId: z.uuid(),
  branchId: z.uuid(),
  mode: z.enum(["online", "onsite"]).optional(),
  offers: z.array(ClassEligibilityScope).min(1).max(60),
}).strict().refine(
  v => new Set(v.offers.map(o => o.packageId)).size === v.offers.length,
  { path: ["offers"], message: "Duplicate packageId in eligibility query" },
);
export type ClassRegistrationEligibilityQuery = z.infer<typeof ClassRegistrationEligibilityQuery>;

export const ClassEligibilitySession = z.object({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
}).strict();

export const ClassRegistrationCandidate = z.object({
  classId: z.uuid(),
  courseId: z.uuid(),
  packageId: z.uuid(),
  branchId: z.uuid(),
  mode: z.enum(["online", "onsite"]),
  status: z.enum(["DRAFT", "PLANNED", "OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  version: z.number().int().positive(),
  selfPaced: z.boolean(),
  sessionCount: z.number().int().positive(),
  sessions: z.array(ClassEligibilitySession).max(100),
  capacity: z.number().int().min(1).max(500),
  availableSeats: z.number().int().min(0).max(500),
  registrationClosesAt: z.iso.datetime(),
  ready: z.boolean(),
  registerable: z.boolean(),
}).strict();
export type ClassRegistrationCandidate = z.infer<typeof ClassRegistrationCandidate>;

export const OfferRegistrationEligibility = z.object({
  courseId: z.uuid(),
  packageId: z.uuid(),
  branchId: z.uuid(),
  registerable: z.boolean(),
  classes: z.array(ClassRegistrationCandidate).max(20),
}).strict();
export type OfferRegistrationEligibility = z.infer<typeof OfferRegistrationEligibility>;

export const ClassRegistrationEligibilityResponse = z.object({
  requestId: z.uuid(),
  branchId: z.uuid(),
  mode: z.enum(["online", "onsite"]).optional(),
  serverTime: z.iso.datetime(),
  offers: z.array(OfferRegistrationEligibility).min(1).max(60),
}).strict();
export type ClassRegistrationEligibilityResponse = z.infer<typeof ClassRegistrationEligibilityResponse>;

export function isClassEligibilityScheduleValid(
  cls: Pick<ClassRegistrationCandidate, "mode" | "selfPaced" | "sessionCount" | "sessions" | "registrationClosesAt">,
  referenceMs: number,
): boolean {
  const closesMs = Date.parse(cls.registrationClosesAt);
  if (!Number.isFinite(closesMs) || !Number.isFinite(referenceMs)) return false;
  if (cls.selfPaced) return cls.mode === "online" && cls.sessions.length === 0;
  if (cls.sessions.length !== cls.sessionCount || cls.sessions.length === 0) return false;
  let prevEnd = -Infinity;
  for (const s of cls.sessions) {
    const start = Date.parse(s.startsAt);
    const end = Date.parse(s.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return false;
    if (start < prevEnd || start <= closesMs || start <= referenceMs) return false;
    prevEnd = end;
  }
  return true;
}

export function isClassCandidateRegisterable(
  cls: Omit<ClassRegistrationCandidate, "registerable">,
  referenceMs: number,
): boolean {
  const closesMs = Date.parse(cls.registrationClosesAt);
  return cls.status === "OPEN" &&
    cls.ready === true &&
    cls.availableSeats > 0 &&
    cls.availableSeats <= cls.capacity &&
    Number.isFinite(closesMs) &&
    closesMs > referenceMs &&
    isClassEligibilityScheduleValid(cls, referenceMs);
}
