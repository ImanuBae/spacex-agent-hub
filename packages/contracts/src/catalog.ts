import { z } from "zod";

export const CourseInput = z.object({
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).default(""),
  policyText: z.string().trim().max(10000).default(""),
  goal: z.string().trim().min(1).max(500),
  field: z.string().trim().max(80).optional(),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  deliveryModes: z.array(z.enum(["onsite", "online"])).min(1),
  branchIds: z.array(z.string().uuid()).default([]),
  priceVnd: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  status: z.enum(["draft", "active", "closed"]).default("draft"),
}).strict();
export type CourseInput = z.infer<typeof CourseInput>;

export const PublicOfferSearch = z.object({
  query: z.string().trim().max(600),
  branchId: z.uuid(),
  budget: z.object({ ceiling: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), exclusive: z.boolean() }).strict().optional(),
}).strict();
export type PublicOfferSearch = z.infer<typeof PublicOfferSearch>;

export const PublicOfferSearchResults = z.array(z.object({
  courseId: z.uuid(), courseName: z.string().min(1).max(200),
  packageId: z.uuid(), packageName: z.string().min(1).max(200),
  priceVnd: z.number().int().nonnegative(), sessionCount: z.number().int().positive(), sellable: z.boolean(),
  reason: z.string().max(180),
})).max(3);

// A package is an offer belonging to one course; its price is center-wide.
export const CoursePackageInput = z.object({
  courseId: z.string().uuid(),
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(200),
  sessionCount: z.number().int().positive(),
  selfStudy: z.boolean().optional(),
  policyText: z.string().trim().max(10000).default(""),
  priceVnd: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  status: z.enum(["draft", "active", "closed"]).default("draft"),
}).strict();
export type CoursePackageInput = z.infer<typeof CoursePackageInput>;

export const ListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
