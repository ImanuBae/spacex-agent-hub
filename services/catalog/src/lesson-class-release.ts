import { isDeepStrictEqual } from "node:util";
import type { Pool } from "pg";
import { z } from "zod";
import { HttpError } from "@spacex/http";
import { hasManagedLearning, isAllowedLegacyLessonSlug, isValidUuid } from "@spacex/contracts";
import {
  classOption,
  classOptions,
  classPilotCodes,
  classTarget,
  type ReleaseSelector,
} from "@spacex/contracts/dist/lesson-class-options.js";
import type { ReleaseTargetAuthorizer } from "./lesson-editions.js";

const denied = () => new HttpError(403, "CLASS_RELEASE_DENIED", "Class release not allowed");
const stale = () => new HttpError(409, "CLASS_CHANGED", "Refresh class selection");
const unavailable = () => new HttpError(503, "CLASS_UNAVAILABLE", "Class service unavailable");
const id = z.uuid().toLowerCase();
const pageSize = 25;
const row = classOption
  .extend({ courseId: id, packageId: id, branchId: id, teacherId: id.nullable(), selfPaced: z.boolean() })
  .strip();
const detail = z.object({ data: row });
const list = z.object({
  data: z.array(row).max(pageSize),
  pagination: z.strictObject({
    page: z.int().positive(),
    pageSize: z.literal(pageSize),
    total: z.int().nonnegative(),
  }),
});
const authority = z.strictObject({
  data: z.strictObject({
    classId: id,
    courseId: id,
    packageId: id,
    branchId: id,
    classRunId: z.uuidv4().toLowerCase(),
    selfPaced: z.literal(false),
    status: classOption.shape.status,
    version: classOption.shape.version,
    readAt: z.iso.datetime(),
  }),
});

type ClassSelector = Extract<ReleaseSelector, { scope: "class" }>;
export type ClassReleaseConfig = { url: string; secret: string; codes: readonly string[] };
export function classReleaseConfig(
  env: Record<string, string | undefined>,
  pilot: readonly string[],
  url: string | undefined,
  otherSecrets: (string | undefined)[],
): ClassReleaseConfig | undefined {
  const codes = classPilotCodes(
    env.LESSON_ADMIN_CLASS_RELEASE_ENABLED,
    env.LESSON_ADMIN_CLASS_RELEASE_COURSES,
    pilot,
  );
  const secret = env.CLASS_RUN_AUTHORITY_SECRET;
  const origin = url && URL.parse(url);
  if (
    !codes.length ||
    !origin ||
    !["https:", "http:"].includes(origin.protocol) ||
    origin.origin !== url?.replace(/\/$/, "") ||
    !secret ||
    secret !== secret.trim() ||
    Buffer.byteLength(secret) < 32 ||
    otherSecrets.includes(secret) ||
    Object.keys(env).some((k) => k.endsWith("_SECRET") && k !== "CLASS_RUN_AUTHORITY_SECRET" && env[k] === secret)
  )
    return;
  return { url: origin.origin, secret, codes };
}

// Never forward the caller token to the internal route, or the service credential to the public route.
async function get<T>(url: string, init: RequestInit, schema: z.ZodType<T>): Promise<T> {
  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(2000),
    });
    if (response.status === 401 || response.status === 403) throw denied();
    if (response.status === 404) throw stale();
    if (response.status !== 200) throw unavailable();
    return schema.parse(await response.json());
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw unavailable();
  }
}

export async function classReleaseOwner(
  pool: Pick<Pool, "query">,
  cfg: ClassReleaseConfig | undefined,
  courseId: string,
  lessonKey: string,
  token: string,
) {
  if (!cfg || !token) throw denied();
  const courses = await pool.query("SELECT code FROM courses WHERE id=$1", [courseId]);
  const code = courses.rows[0]?.code;
  if (
    courses.rows.length !== 1 ||
    !cfg.codes.includes(code) ||
    !(isValidUuid(lessonKey) ? hasManagedLearning(code) : isAllowedLegacyLessonSlug(code, lessonKey))
  )
    throw denied();
  const { url, secret } = cfg;
  const headers = { authorization: "Bearer " + token };
  const base = url + "/api/v1/classes";
  async function options(page: number) {
    const chunks = await Promise.all(
      (["OPEN", "IN_PROGRESS"] as const).map(async (status) => {
        const query = new URLSearchParams({ courseId, status, page: String(page), pageSize: String(pageSize) });
        const { data, pagination } = await get(base + "?" + query, { headers }, list);
        const left = pagination.total - (page - 1) * pageSize;
        if (
          pagination.page !== page ||
          data.length !== Math.max(0, Math.min(left, pageSize)) ||
          data.some((c) => c.courseId !== courseId || c.status !== status)
        )
          throw unavailable();
        const items = data
          .filter((c) => !c.selfPaced && c.teacherId)
          .map(({ id, code, name, status, version }) => ({ id, code, name, status, version }));
        return { items, more: left > pageSize };
      }),
    );
    const result = classOptions.safeParse({
      page,
      items: chunks.flatMap((c) => c.items),
      hasMore: chunks.some((c) => c.more),
    });
    if (!result.success) throw unavailable();
    return result.data;
  }
  async function verify(selector: ClassSelector) {
    const { data: c } = await get(base + "/" + selector.classId, { headers }, detail);
    if (c.id !== selector.classId || c.courseId !== courseId || !c.teacherId || c.selfPaced) throw denied();
    if (c.version !== selector.expectedClassVersion) throw stale();
    const scope = { classId: c.id, courseId, packageId: c.packageId, branchId: c.branchId };
    const { data: proof } = await get(
      url + "/internal/classes/lesson-run-authority",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-class-run-authority-secret": secret },
        body: JSON.stringify(scope),
      },
      authority,
    );
    const { classRunId, readAt, ...confirmed } = proof;
    const age = Date.now() - Date.parse(readAt);
    if (
      age < 0 ||
      age > 60000 ||
      !isDeepStrictEqual(confirmed, { ...scope, selfPaced: false, version: c.version, status: c.status })
    )
      throw stale();
    return { c, target: { scope: "class" as const, ...scope, runKey: classRunId }, at: Date.parse(readAt) };
  }
  async function selected(selector: ClassSelector) {
    const { c, target, at } = await verify(selector);
    const slots = await pool.query(
      `SELECT p.id AS package_id,r.id,r.revision
      FROM course_packages p LEFT JOIN lesson_releases r ON r.course_id=p.course_id AND r.lesson_key=$2
      AND r.scope='class' AND r.branch_id=$3 AND r.package_id=p.id AND r.class_id=$5 AND r.run_key=$6
      AND r.revoked_at IS NULL WHERE p.course_id=$1 AND p.id=$4 LIMIT 2`,
      [courseId, lessonKey, c.branchId, c.packageId, c.id, target.runKey],
    );
    if (slots.rows.length !== 1 || slots.rows[0].package_id !== c.packageId || Date.now() - at > 60000)
      throw stale();
    const result = classTarget.safeParse({
      classId: c.id,
      code: c.code,
      name: c.name,
      status: c.status,
      version: c.version,
      activeReleaseId: slots.rows[0].id,
      activeRevision: slots.rows[0].revision,
    });
    if (!result.success) throw unavailable();
    return result.data;
  }
  async function preflight(selector: ClassSelector) {
    const before = await verify(selector);
    const requested = { scope: "class" as const, classId: selector.classId, runKey: before.target.runKey };
    // Called only after Catalog locks course and edition. The domain also locks the exact package
    // and matches the unrevoked slot, including elapsed releases, before replacing it.
    const authorize: ReleaseTargetAuthorizer = async (_client, input) => {
      if (
        input.courseId !== courseId ||
        input.courseCode !== code ||
        input.lessonKey !== lessonKey ||
        !isDeepStrictEqual(input.requestedTarget, requested)
      )
        return null;
      const after = await verify(selector);
      const age = Date.now() - before.at;
      if (
        age < 0 ||
        age > 60000 ||
        after.at < before.at ||
        !isDeepStrictEqual(before.target, after.target) ||
        !isDeepStrictEqual(before.c, after.c)
      )
        return null;
      return after.target;
    };
    return { requested, authorize };
  }
  return { options, selected, preflight };
}
