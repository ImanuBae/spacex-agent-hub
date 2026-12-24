import { z } from "zod";

export const InterestSource = z.enum(["home", "catalog", "search", "advisor", "direct", "unknown"]);
export const OfferAvailability = z.enum(["available", "full", "no_class", "closed", "unknown", "open"]);
export const InterestView = z.strictObject({
  id: z.uuid(), packageId: z.uuid(), source: InterestSource,
  visitor: z.uuid().nullable(), session: z.uuid().nullable(),
}).refine(v => !!v.visitor === !!v.session);
export const InsightsFilter = z.strictObject({
  start: z.iso.date(), end: z.iso.date(), courseId: z.uuid().optional(), packageId: z.uuid().optional(),
  branchId: z.uuid().optional(), classId: z.uuid().optional(), source: InterestSource.optional(),
  dataset: z.enum(["live", "synthetic"]).default("live"),
}).refine(p => p.start <= p.end && Date.parse(p.end) - Date.parse(p.start) < 740 * 86400000);
export type InsightsFilter = z.infer<typeof InsightsFilter>;
export type InterestView = z.infer<typeof InterestView>;
export type InterestSource = z.infer<typeof InterestSource>;
export type OfferAvailability = z.infer<typeof OfferAvailability>;
export type InsightEnrollment = {
  id: string; learnerId: string | null; branchId: string; classId: string; courseId: string; packageId: string;
  previewAt: string | null; orderedAt: string | null; confirmedAt: string | null; journeyId: string | null;
  effectiveAt: string | null; dataset: "live" | "synthetic";
  currentClassId?: string; currentCourseId?: string; currentPackageId?: string;
};
export type InsightIdentity = { accountId: string; learnerId: string; branchId: string; name: string };
export type InsightMovement = { id: string; enrollmentId: string | null; branchId: string | null;
  at: string; received: string; refunded: string; dataset: "live" | "synthetic" };
export type CatalogInsightsSource = {
  measuredSince: string;
  courses: { id: string; name: string }[];
  packages: { id: string; courseId: string; name: string }[];
  views: { id: string; courseId: string; packageId: string; accountId: string | null; visitorId: string | null;
    sessionId: string | null; source: InterestSource; availability: OfferAvailability; at: string; dataset: "live" | "synthetic" }[];
  favorites: { accountId: string; courseId: string; active: boolean; at: string; dataset: "live" | "synthetic" }[];
  activities: { accountId: string; courseId: string; at: string; sessionId: string }[];
  measurable: string[];
};
export type CourseInsights = {
  updatedAt: string; measuredSince: string; coveredDays: number; periodDays: number;
  scope: string; favoriteScope: string; funnelAvailable: boolean; unassignedReceived: string;
  totals: { views: number | null; viewers: number | null; favorites: number | null; confirmed: number; net: string };
  previous: CourseInsights["totals"];
  daily: { day: string; views: number; viewers: number; favorites: number; added: number; removed: number }[];
  courses: { id: string; name: string; views: number; viewers: number; confirmed: number; received: string; refunded: string; net: string }[];
  packages: { id: string; courseId: string; name: string }[];
  viewers: { accounts: number; browsers: number; identifiedViews: number; average: number | null;
    once: number; twice: number; often: number; returning: number; returnRate: number | null };
  funnel: { eligible: number; preview: number; ordered: number; confirmed: number; pending: number; rate: number | null; unlinked: number; open: number };
  sources: { source: InterestSource; views: number; eligible: number; confirmed: number; rate: number | null }[];
  availability: { courseId: string; name: string; available: number; full: number; no_class: number; closed: number; unknown: number; open: number }[];
  activation: { courseId: string; name: string; eligible: number; started: number; rate: number | null; sessions: { zero: number; once: number; twice: number; often: number } }[];
};
export type StudyInsights = {
  updatedAt: string; days: { day: string; full: number; partial: number; zero: number; unscheduled: number;
    planned: number; done: number; rate: number | null; provisional: boolean }[];
  totals: { full: number; learners: number; planned: number; done: number; fullRate: number | null; completionRate: number | null };
  learners: { accountId: string; name: string; support: boolean; lastCompleted: string | null;
    days: { day: string; planned: number; done: number; closed: boolean }[] }[];
  groups: { id: string; name: string; full: number; learners: number; rate: number | null }[];
};
