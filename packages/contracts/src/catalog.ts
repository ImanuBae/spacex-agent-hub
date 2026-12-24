import { z } from "zod";

export const maxTuitionVnd = 1_000_000_000;
export const tuitionValidationMessage = "Học phí phải là số nguyên từ 0 đến 1.000.000.000 đồng.";
const tuitionVnd = z.number(tuitionValidationMessage).int(tuitionValidationMessage)
  .min(0, tuitionValidationMessage).max(maxTuitionVnd, tuitionValidationMessage);

const labels = z.array(z.string().trim().min(1).max(80)).max(24);
export const LearningMetadata = z.object({
  tracks: z.array(z.object({ name: z.string().trim().min(1).max(80), order: z.int().positive().max(100) }).strict()).max(12).optional(),
  aliases: labels.optional(), skills: labels.optional(), requires: labels.optional(),
  prerequisites: labels.optional(), related: labels.optional(), audience: labels.optional(),
  hours: z.number().positive().max(10000).optional(), language: z.string().trim().min(1).max(40).optional(),
}).strict();
export type LearningMetadata = z.infer<typeof LearningMetadata>;

export const CourseInput = z.object({
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).default(""),
  policyText: z.string().trim().max(10000).default(""),
  goal: z.string().trim().min(1).max(500),
  learning: LearningMetadata.optional(),
  field: z.string().trim().max(80).optional(),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  deliveryModes: z.array(z.enum(["onsite", "online"])).min(1),
  branchIds: z.array(z.string().uuid()).default([]),
  priceVnd: tuitionVnd,
  status: z.enum(["draft", "active", "closed"]).default("draft"),
}).strict();
export type CourseInput = z.infer<typeof CourseInput>;

export const PublicOfferSearch = z.object({
  interest: z.boolean().optional(),
  candidates: z.int().min(1).max(60).optional(),
  codes: z.array(z.string().min(1).max(50)).min(1).max(24).optional(),
  mode: z.enum(["online", "onsite"]).optional(),
  query: z.string().trim().max(600),
  branchId: z.uuid(),
  budget: z.object({ ceiling: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), exclusive: z.boolean() }).strict().optional(),
}).strict();
export type PublicOfferSearch = z.infer<typeof PublicOfferSearch>;

const advice = z.string().trim().min(1).max(280);
export const CareerGuide = z.object({
  name: z.string().trim().min(1).max(80),
  work: advice, fit: advice, challenge: advice, project: advice, review: advice, beyond: advice,
}).strict();
export type CareerGuide = z.infer<typeof CareerGuide>;

export const PublicOfferSearchResults = z.array(z.object({
  courseId: z.uuid(), courseName: z.string().min(1).max(200), courseCode: z.string().optional(),
  packageId: z.uuid(), packageName: z.string().min(1).max(200),
  priceVnd: z.number().int().nonnegative(), sessionCount: z.number().int().positive(), sellable: z.boolean(),
  guides: z.array(CareerGuide).max(12).optional(),
  learning: LearningMetadata.nullish(), level: z.string().optional(), deliveryModes: z.array(z.string()).optional(),
  reason: z.string().max(180),
})).max(60);

// A package is an offer belonging to one course; its price is center-wide.
export const CoursePackageInput = z.object({
  courseId: z.string().uuid(),
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(200),
  sessionCount: z.number().int().positive(),
  selfStudy: z.boolean().optional(),
  policyText: z.string().trim().max(10000).default(""),
  priceVnd: tuitionVnd,
  status: z.enum(["draft", "active", "closed"]).default("draft"),
}).strict();
export type CoursePackageInput = z.infer<typeof CoursePackageInput>;

export const ListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
