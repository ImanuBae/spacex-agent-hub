import type { Express } from "express";
import { z } from "zod";
import { allowRoles, authenticate, bearer, checkBranch, iamRequest, principal, type AuthConfig } from "@spacex/auth";
import { InsightsFilter, type CatalogInsightsSource, type InsightEnrollment, type InsightIdentity, type InsightMovement } from "@spacex/contracts";
import { HttpError } from "@spacex/http";
import { courseInsights } from "./course-insights.js";

export type InsightsConfig = { enrollment: string; payment: string; sourceClientId: string; sourceClientSecret: string;
  catalog?: string; catalogSecret?: string };
const shift = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const unavailable = () => new HttpError(503, "INSIGHTS_UNAVAILABLE", "Chưa tải được báo cáo. Hãy thử lại.");
function readPeriod(value: unknown) {
  const f = InsightsFilter.parse(value), today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  if (f.end > today || Date.parse(f.end) - Date.parse(f.start) >= 366 * 86400000)
    throw new HttpError(400, "INVALID_REPORT_PERIOD", "Chọn tối đa 366 ngày, kết thúc không quá hôm nay.");
  return f;
}

export function registerInsights(app: Express, auth: AuthConfig, config: InsightsConfig) {
  async function source<T>(audience: "enrollment" | "payment", f: InsightsFilter): Promise<T> {
    const token = z.object({ accessToken: z.string() }).parse(await iamRequest(auth.identityUrl, "/internal/iam/machine/token", "", {
      clientId: config.sourceClientId, clientSecret: config.sourceClientSecret, audience,
      scopes: ["reporting:source"], workflows: ["WF-11"], ttlSeconds: 60,
    })).accessToken;
    const query = new URLSearchParams({ start: f.start, end: f.end, dataset: f.dataset });
    const response = await fetch(config[audience] + "/internal/reporting/course-source?" + query, {
      headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000), redirect: "error",
    });
    if (!response.ok) throw unavailable();
    return (await response.json()).data;
  }
  async function catalog<T>(path: string, body: object): Promise<T> {
    if (!config.catalog || !config.catalogSecret || Buffer.byteLength(config.catalogSecret) < 32) throw unavailable();
    const response = await fetch(config.catalog + "/internal/insights/" + path, {
      method: "POST", body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { "content-type": "application/json", "x-catalog-learning-secret": config.catalogSecret },
    });
    if (!response.ok) {
      if (response.status === 404) throw new HttpError(404, "NOT_FOUND", "Không tìm thấy học viên trong phạm vi quản lý.");
      if (response.status === 409) throw new HttpError(409, "PLAN_CHANGED", "Lịch đã thay đổi. Hãy tải lại.");
      throw unavailable();
    }
    return (await response.json()).data;
  }
  async function identities(token: string, branchId?: string): Promise<InsightIdentity[]> {
    const response = await fetch(auth.identityUrl + "/api/v1/learner-identities" + (branchId ? "?branchId=" + branchId : ""), {
      headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000), redirect: "error",
    });
    if (!response.ok) throw unavailable();
    return (await response.json()).data;
  }
  const directors = [authenticate(auth), allowRoles("center_director", "branch_director")];
  app.get("/api/v1/reports/courses", ...directors, async (req, res) => {
    const f = readPeriod(req.query), user = principal(res);
    if (f.branchId) checkBranch(user, f.branchId);
    const branches = f.branchId ? [f.branchId] : user.role === "center_director" ? null : user.branchIds;
    const days = Math.round((Date.parse(f.end) - Date.parse(f.start)) / 86400000) + 1;
    const period = { ...f, start: shift(f.start, -days), end: shift(f.end, 7) };
    const [offers, orders, money, people] = await Promise.all([
      catalog<CatalogInsightsSource>("source", period), source<InsightEnrollment[]>("enrollment", f),
      source<InsightMovement[]>("payment", { ...f, start: period.start }), identities(bearer(req.get("authorization")), f.branchId),
    ]);
    res.set("cache-control", "no-store").json({ data: courseInsights(f, offers, orders, money, people, branches) });
  });
  async function studyScope(f: InsightsFilter, token: string, branches: string[] | null) {
    const [enrollments, people] = await Promise.all([source<InsightEnrollment[]>("enrollment", f), identities(token, f.branchId)]);
    return { enrollments: enrollments.filter(e => e.dataset === f.dataset && e.confirmedAt &&
      (branches === null || branches.includes(e.branchId))), identities: people, center: branches === null };
  }
  app.get("/api/v1/reports/study{/:accountId}", ...directors, async (req, res) => {
    const f = readPeriod(req.query), user = principal(res);
    if (f.branchId) checkBranch(user, f.branchId);
    const branches = f.branchId ? [f.branchId] : user.role === "center_director" ? null : user.branchIds;
    const accountId = z.uuid().optional().parse(req.params.accountId);
    const scope = await studyScope(f, bearer(req.get("authorization")), branches);
    res.set("cache-control", "no-store").json({ data: await catalog("study", { filter: f, ...scope, accountId }) });
  });
  app.post("/api/v1/reports/study/:accountId/suggest", ...directors, async (req, res) => {
    const { filter, version, limit } = z.strictObject({ filter: InsightsFilter, version: z.int().nonnegative(), limit: z.int().positive().max(1000) }).parse(req.body);
    readPeriod(filter);
    const user = principal(res);
    if (filter.branchId) checkBranch(user, filter.branchId);
    const branches = filter.branchId ? [filter.branchId] : user.role === "center_director" ? null : user.branchIds;
    const scope = await studyScope(filter, bearer(req.get("authorization")), branches);
    res.set("cache-control", "no-store").json({ data: await catalog("suggest", {
      filter, ...scope, accountId: z.uuid().parse(req.params.accountId), version, limit, actor: user.sub,
    }) });
  });
}
