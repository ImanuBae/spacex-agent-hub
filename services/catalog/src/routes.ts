import type { Express } from "express";
import { and, count, desc, eq, ilike, sql } from "drizzle-orm";
import { z } from "zod";
import { authenticateDomain, principal, allowRoles, authConfig, verifyCommand, bearer, type AuthConfig } from "@spacex/auth";
import { CourseInput, CoursePackageInput, ListQuery, PublicOfferSearch, type CurriculumModule, type PublicOfferDetail } from "@spacex/contracts";
import { HttpError } from "./app.js";
import { db, pool } from "./db/client.js";
import { coursePackages, courses } from "./db/schema.js";
import { registerLearningRoutes } from "./learning.js";
import { registerLessonStudentRead, practicePins } from "./lesson-student-read.js";
import { registerLessonEditionAdminRoutes } from "./lesson-edition-admin-routes.js";
import { classReleaseConfig } from "./lesson-class-release.js";
import { parseAdminPilot } from "./lesson-admin-pilot.js";
import { effectiveOffer, publicOfferColumns } from "./public-offers.js";
import type { OfferRanker } from "./offer-ranker.js";
import { searchPublicOffers } from "./offer-search.js";
import { guidanceFor, interestTrack } from "./career-guides.js";
import { registerInterest } from "./interest.js";
import { registerStudyInsights } from "./study-insights.js";
import { buildCourseOutline } from "./course-preview.js";
import { loadCourseReviews, registerCourseReviews } from "./reviews.js";
import type { LiveCatalogModels } from "./live-ml.js";
import { requireServiceSecret } from "@spacex/http";

const IdParam = z.string().uuid();
const CatalogQuery = ListQuery.extend({
    courseId: z.uuid().optional(), status: z.enum(["draft", "active", "closed"]).optional(),
    search: z.string().trim().max(100).optional(), goal: z.string().trim().max(500).optional(),
    branchId: z.uuid().optional(), mode: z.enum(["onsite", "online"]).optional(),
    level: z.enum(["beginner", "intermediate", "advanced"]).optional(),
    minPriceVnd: z.coerce.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    maxPriceVnd: z.coerce.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    sellable: z.enum(["true", "false"]).default("false"),
}).refine(q => q.minPriceVnd === undefined || q.maxPriceVnd === undefined || q.minPriceVnd <= q.maxPriceVnd, { path: ["maxPriceVnd"], message: "Ngân sách tối đa phải từ ngân sách tối thiểu trở lên" });

// Drizzle có thể bọc lỗi Postgres trong error.cause, nên đọc cả hai chỗ.
function pgErrorCode(error: unknown): string | undefined {
    const e = error as { code?: string; cause?: { code?: string } } | null;
    return e?.cause?.code ?? e?.code;
}

// POST/PUT gói học: 23505 = trùng code (409), 23503 = courseId không tồn tại (404).
function throwPackageError(error: unknown): never {
    const code = pgErrorCode(error);
    if (code === "23505") {
        throw new HttpError(409, "CONFLICT", "Package code already exists");
    }
    if (code === "23503") {
        throw new HttpError(404, "NOT_FOUND", "Course not found");
    }
    throw error;
}


export function registerCatalogRoutes(app: Express, config: AuthConfig = authConfig(), enrollmentUrl = process.env.ENROLLMENT_URL, embeddingOrigin?: string, ranker?: OfferRanker, classUrl?: string, classEligibilitySecret?: string, liveModels?: LiveCatalogModels) {
    const lessonSecret = process.env.LESSON_READ_SECRET;
    registerLessonStudentRead(app, pool, {
        enabled: process.env.LESSON_READ_ENABLED === "true",
        gradeEnabled: process.env.LESSON_GRADE_ENABLED === "true",
        practiceEnabled: process.env.LESSON_PRACTICE_CONFIG_ENABLED === "true",
        checkerPins: practicePins(process.env),
        secret: [config.secret, classEligibilitySecret, process.env.CATALOG_LEARNING_SECRET].includes(lessonSecret)
            ? undefined : lessonSecret,
        identityUrl: config.identityUrl, enrollmentUrl, classUrl,
        seatSecret: process.env.LESSON_SEAT_SECRET, manualGrants: process.env.STUDENT_COURSE_GRANTS,
    });
    const adminPilot = parseAdminPilot(process.env);
    if (adminPilot) registerLessonEditionAdminRoutes(app, { enabled: true, auth: config, pool, portalOrigin: process.env.PORTAL_ORIGIN, pilot: adminPilot,
        classRelease: classReleaseConfig(process.env, adminPilot.codes, classUrl, [config.secret, classEligibilitySecret]) });
    registerInterest(app, pool);
    registerStudyInsights(app, pool);
    registerCourseReviews(app, pool);
    app.get("/internal/ml/status", (req, res) => {
        if (liveModels?.mlConsentSecret) {
            requireServiceSecret(liveModels.mlConsentSecret, req.get("x-ml-consent-secret"));
        }
        res.set("cache-control", "no-store").json({
            data: { service: "catalog", models: liveModels ? liveModels.statusSnapshots() : [] },
        });
    });
    async function liveQuote(id: string, branchId: string) {
        const { rows } = await pool.query("SELECT p.id AS \"packageId\",p.course_id AS \"courseId\",p.price_vnd AS \"priceVnd\",p.session_count AS \"sessionCount\",p.policy_version AS \"packageVersion\",c.policy_version AS \"courseVersion\",p.policy_text AS \"packagePolicy\",c.policy_text AS \"coursePolicy\",p.effective_at AS \"effectiveAt\",statement_timestamp() AS \"quotedAt\" FROM course_packages p JOIN courses c ON c.id=p.course_id WHERE p.id=$1 AND p.status='active' AND c.status='active' AND (c.code NOT LIKE 'OER-%' OR p.self_study) AND p.effective_at<=statement_timestamp() AND c.effective_at<=statement_timestamp() AND (cardinality(c.branch_ids)=0 OR $2::uuid=ANY(c.branch_ids))", [id, branchId]);
        if (!rows[0]) throw new HttpError(409, "NOT_SELLABLE", "Offer inactive or outside branch");
        return { ...rows[0], priceVnd: Number(rows[0].priceVnd), currency: "VND" };
    }
    app.get("/api/v1/public-offers{/:id}", async (req, res) => {
        const id = IdParam.optional().parse(req.params.id);
        const searchQuery = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
        const branchQuery = !id && searchQuery
            ? (IdParam.safeParse(req.query.branchId).data ?? IdParam.safeParse(process.env.CHAT_BRANCH_ID).data)
            : undefined;
        if (!id && searchQuery && branchQuery && ranker) {
            try {
                const ranked = await searchPublicOffers(pool, { query: searchQuery, branchId: branchQuery, candidates: 48 }, embeddingOrigin, ranker, classUrl, classEligibilitySecret);
                if (!ranked.length) {
                    res.json({ data: [] });
                    return;
                }
                const rankedIds = ranked.map(item => item.packageId);
                const { rows } = await pool.query(`SELECT ${publicOfferColumns},
                    COALESCE(r.rating_avg, 5)::float AS "ratingAverage",
                    COALESCE(r.rating_count, 0)::int AS "ratingCount"
                  FROM course_packages p JOIN courses c ON c.id=p.course_id
                  LEFT JOIN (
                    SELECT course_id, ROUND(AVG(rating)::numeric, 1)::float AS rating_avg, COUNT(*)::int AS rating_count
                    FROM course_reviews
                    GROUP BY course_id
                  ) r ON r.course_id=c.id
                  WHERE p.status='active' AND c.status='active' AND ${effectiveOffer}
                  AND p.id = ANY($1::uuid[])`, [rankedIds]);
                const byPackageId = new Map(rows.map(row => [row.packageId as string, {
                    ...row,
                    priceVnd: Number(row.priceVnd),
                    ratingAverage: Number(row.ratingAverage ?? 5),
                    ratingCount: Number(row.ratingCount ?? 0),
                }]));
                res.json({ data: rankedIds.map(pkgId => byPackageId.get(pkgId)).filter((item): item is NonNullable<typeof item> => Boolean(item)) });
                return;
            } catch {
                // Fall back transparently to SQL listing below.
            }
        }
        const { rows } = await pool.query(`SELECT ${publicOfferColumns},
            COALESCE(r.rating_avg, 5)::float AS "ratingAverage",
            COALESCE(r.rating_count, 0)::int AS "ratingCount"
          FROM course_packages p JOIN courses c ON c.id=p.course_id
          LEFT JOIN (
            SELECT course_id, ROUND(AVG(rating)::numeric, 1)::float AS rating_avg, COUNT(*)::int AS rating_count
            FROM course_reviews
            GROUP BY course_id
          ) r ON r.course_id=c.id
          WHERE p.status<>'draft' AND c.status<>'draft' AND ${effectiveOffer}
          AND ($1::uuid IS NULL AND p.status='active' AND c.status='active' OR p.id=$1)
          ORDER BY c.name,p.name,p.id`, [id ?? null]);
        const offers = rows.map(row => ({
            ...row,
            priceVnd: Number(row.priceVnd),
            ratingAverage: Number(row.ratingAverage ?? 5),
            ratingCount: Number(row.ratingCount ?? 0),
        }));
        if (id && !offers.length) throw new HttpError(404, "NOT_FOUND", "Không tìm thấy gói học.");
        if (id && req.query.outline === "1") {
            const [{ rows: curricula }, reviewData] = await Promise.all([
                pool.query<{ published_modules: CurriculumModule[] }>(
                    "SELECT published_modules FROM course_curricula WHERE course_id=$1 AND published_version IS NOT NULL", [rows[0].courseId]),
                loadCourseReviews(pool, rows[0].courseId),
            ]);
            const outline: PublicOfferDetail["outline"] = buildCourseOutline(
                curricula[0]?.published_modules ?? [],
                offers[0].learning?.hours,
            );
            res.json({
                data: {
                    ...offers[0],
                    ratingAverage: reviewData.ratingAverage,
                    ratingCount: reviewData.ratingCount,
                    ratingBreakdown: reviewData.ratingBreakdown,
                    reviews: reviewData.reviews,
                    outline,
                },
            });
            return;
        }
        res.json({ data: id ? offers[0] : offers });
    });
    app.post("/internal/catalog/offer-search", async (req, res) => {
        const input = PublicOfferSearch.parse(req.body);
        const suggested = input.interest && !input.codes ? interestTrack(input.query) : undefined;
        const data = await searchPublicOffers(pool, suggested ? { ...input, query: suggested } : input, embeddingOrigin, ranker, classUrl, classEligibilitySecret);
        if ((input.candidates ?? 3) > 3 && !input.codes) {
            const seen = new Set<string>();
            for (const offer of data) {
                const guides = guidanceFor(offer.learning).filter(g => !seen.has(g.name) && (!input.interest || g.name === suggested));
                if (guides.length) offer.guides = guides;
                for (const guide of guides) seen.add(guide.name);
            }
        }
        res.json({ data });
    });
    app.get("/public/catalog/quotes/:id", async (req, res) => {
        res.json({ data: await liveQuote(IdParam.parse(req.params.id), IdParam.parse(req.query.branchId)) });
    });
    for (const kind of ["enrollment", "class"] as const) app.get(`/internal/catalog/${kind}-quote/:id`, async (req, res) => {
        const user = await verifyCommand(config, bearer(req.get("authorization")), kind === "class" ? "class-schedule" : "enrollment", kind === "class" ? "classes:enroll" : "enrollment:write");
        if (user.delegation?.entity?.type !== "enrollment") throw new HttpError(403, "FORBIDDEN", "Enrollment job required");
        const id = IdParam.parse(req.params.id), branchId = user.delegation.branchId;
        res.json({ data: await liveQuote(id, branchId) });
    });
    app.get("/internal/catalog/adjustments/:id/quote", async (req, res) => {
        const id = IdParam.parse(req.params.id), token = bearer(req.get("authorization"));
        const u = await verifyCommand(config, token, "enrollment", "enrollment:adjust"), d = u.delegation;
        if (d?.operation !== "enrollment.adjust" || d.workflowId !== "WF-09" || d.entity?.type !== "adjustment" || d.entity.id !== id || d.inputRef !== id) throw new HttpError(403, "FORBIDDEN", "Adjustment is outside the delegated offer");
        if (!enrollmentUrl) throw new HttpError(503, "SOURCE_UNAVAILABLE", "Enrollment authority required");
        let response: Response;
        try { response = await fetch(`${enrollmentUrl}/internal/enrollment/adjustments/${id}/authority`, { headers: { authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(4000) }); }
        catch { throw new HttpError(503, "SOURCE_UNAVAILABLE", "Enrollment authority unavailable"); }
        if (!response.ok) throw new HttpError(response.status >= 500 ? 503 : 403, "SOURCE_DENIED", "Enrollment authority rejected");
        const payload = z.object({ data: z.object({ id: IdParam, branchId: IdParam, type: z.enum(["TRANSFER", "RESUME", "WAITLIST"]), targetPackageId: IdParam }) }).parse(await response.json());
        if (payload.data.id !== id || payload.data.branchId !== d.branchId) throw new HttpError(403, "FORBIDDEN", "Adjustment is outside the delegated offer");
        res.json({ data: await liveQuote(payload.data.targetPackageId, d.branchId) });
    });
    app.use("/api/v1", authenticateDomain(config, "catalog", "catalog:read", /^\/(courses|packages)$|^\/packages\/[^/]+\/quote$/), allowRoles("center_director", "branch_director", "admissions", "teacher", "ai_agent"));
    app.use("/api/v1", (req, res, next) => {
        const delegation = principal(res).delegation;
        if (delegation) {
            if ((req.query.status !== undefined && req.query.status !== "active") || (req.query.sellable !== undefined && req.query.sellable !== "true"))
                throw new HttpError(403, "FORBIDDEN", "Only active offers are delegated");
        }
        next();
    });
    app.use("/api/v1", (req, res, next) => {
        if (["GET", "HEAD"].includes(req.method)) { next(); return; }
        allowRoles("center_director")(req, res, next);
    });
    registerLearningRoutes(app, pool, process.env.CATALOG_LEARNING_SECRET, undefined, liveModels);
    app.post("/api/v1/courses", async (req, res) => {
        const input = CourseInput.parse(req.body);
        try {
            const [row] = await db.insert(courses).values(input).returning();
            res.status(201).json({ data: row });
        } catch (error) {
            if (pgErrorCode(error) === "23505") {
                throw new HttpError(409, "CONFLICT", "Course code already exists");
            }
            throw error;
        }
    });

    app.get("/api/v1/courses", async (req, res) => {
        const delegation = principal(res).delegation;
        const { page, pageSize, status, search, branchId, mode, level, goal, minPriceVnd, maxPriceVnd, sellable } = CatalogQuery.parse(delegation ? { ...req.query, branchId: delegation.branchId, status: "active", sellable: "true" } : req.query);
        const budget = minPriceVnd !== undefined || maxPriceVnd !== undefined;
        const where = and(status ? eq(courses.status, status) : undefined, search ? ilike(courses.name, `%${search}%`) : undefined, goal ? ilike(courses.goal, `%${goal}%`) : undefined, level ? eq(courses.level, level) : undefined, branchId ? sql`(cardinality(${courses.branchIds})=0 OR ${branchId}::uuid=ANY(${courses.branchIds}))` : undefined, mode ? sql`${mode}=ANY(${courses.deliveryModes})` : undefined,
            sellable === "true" ? eq(courses.status, "active") : undefined,
            budget || sellable === "true" ? sql`EXISTS(SELECT 1 FROM course_packages p WHERE p.course_id=${courses.id} AND p.status='active'
                AND p.price_vnd>=${minPriceVnd ?? 0} AND p.price_vnd<=${maxPriceVnd ?? Number.MAX_SAFE_INTEGER}
                AND (${sellable}='false' OR (p.price_vnd>0 AND (${courses.code} NOT LIKE 'OER-%' OR p.self_study))))` : undefined);
        const rows = await db
            .select()
            .from(courses)
            .where(where)
            .orderBy(desc(courses.createdAt), desc(courses.id))
            .limit(pageSize)
            .offset((page - 1) * pageSize);
        const [totalRow] = await db.select({ total: count() }).from(courses).where(where);
        res.json({ data: delegation?.source === "guest" ? rows.map(r => ({ id: r.id, name: r.name, description: r.description, goal: r.goal, level: r.level, deliveryModes: r.deliveryModes, policyText: r.policyText, policyVersion: r.policyVersion })) : rows, pagination: { page, pageSize, total: totalRow?.total ?? 0 }, readAt: new Date().toISOString() });
    });

    app.get("/api/v1/courses/:id", async (req, res) => {
        const id = IdParam.parse(req.params.id);
        const [row] = await db.select().from(courses).where(eq(courses.id, id));
        if (!row) {
            throw new HttpError(404, "NOT_FOUND", "Course not found");
        }
        res.json({ data: row });
    });

    app.put("/api/v1/courses/:id", async (req, res) => {
        const id = IdParam.parse(req.params.id);
        const input = CourseInput.parse(req.body);
        try {
            const [row] = await db
                .update(courses)
                .set({ ...input, updatedAt: new Date() })
                .where(eq(courses.id, id))
                .returning();
            if (!row) {
                throw new HttpError(404, "NOT_FOUND", "Course not found");
            }
            res.json({ data: row });
        } catch (error) {
            if (pgErrorCode(error) === "23505") {
                throw new HttpError(409, "CONFLICT", "Course code already exists");
            }
            throw error;
        }
    });

    app.post("/api/v1/packages", async (req, res) => {
        const input = CoursePackageInput.parse(req.body);
        try {
            const [row] = await db.insert(coursePackages).values(input).returning();
            res.status(201).json({ data: row });
        } catch (error) {
            throwPackageError(error);
        }
    });

    app.get("/api/v1/packages", async (req, res) => {
        const delegation = principal(res).delegation;
        const { page, pageSize, courseId, status, search, minPriceVnd, maxPriceVnd, sellable, goal, branchId, mode, level } = CatalogQuery.parse(delegation ? { ...req.query, branchId: delegation.branchId, status: "active", sellable: "true" } : req.query);
        const where = and(courseId ? eq(coursePackages.courseId, courseId) : undefined, status ? eq(coursePackages.status, status) : undefined, search ? ilike(coursePackages.name, `%${search}%`) : undefined,
            minPriceVnd !== undefined ? sql`${coursePackages.priceVnd}>=${minPriceVnd}` : undefined,
            maxPriceVnd !== undefined ? sql`${coursePackages.priceVnd}<=${maxPriceVnd}` : undefined,
            sellable === "true" ? eq(coursePackages.status, "active") : undefined,
            sql`EXISTS(SELECT 1 FROM courses c WHERE c.id=${coursePackages.courseId}
              AND (${sellable}='false' OR (c.status='active' AND ${coursePackages.priceVnd}>0 AND (c.code NOT LIKE 'OER-%' OR ${coursePackages.selfStudy})))
              AND (${goal ?? null}::text IS NULL OR c.goal ILIKE ${`%${goal ?? ""}%`})
              AND (${level ?? null}::text IS NULL OR c.level=${level ?? null})
              AND (${mode ?? null}::text IS NULL OR ${mode ?? null}=ANY(c.delivery_modes))
              AND (${branchId ?? null}::uuid IS NULL OR cardinality(c.branch_ids)=0 OR ${branchId ?? null}::uuid=ANY(c.branch_ids)))`);
        const rows = await db
            .select()
            .from(coursePackages)
            .where(where)
            .orderBy(desc(coursePackages.createdAt), desc(coursePackages.id))
            .limit(pageSize)
            .offset((page - 1) * pageSize);
        const [totalRow] = await db.select({ total: count() }).from(coursePackages).where(where);
        res.json({ data: delegation?.source === "guest" ? rows.map(r => ({ id: r.id, courseId: r.courseId, name: r.name, sessionCount: r.sessionCount, priceVnd: r.priceVnd, policyText: r.policyText, policyVersion: r.policyVersion })) : rows, pagination: { page, pageSize, total: totalRow?.total ?? 0 }, readAt: new Date().toISOString() });
    });

    app.get("/api/v1/packages/:id", async (req, res) => {
        const id = IdParam.parse(req.params.id);
        const [row] = await db.select().from(coursePackages).where(eq(coursePackages.id, id));
        if (!row) {
            throw new HttpError(404, "NOT_FOUND", "Package not found");
        }
        res.json({ data: row });
    });

    for (const [resource, entity] of [["courses", "courses"], ["packages", "course_packages"]]) {
        app.get(`/api/v1/${resource}/:id/history`, async (req, res) => {
            const id = IdParam.parse(req.params.id);
            const { rows } = await pool.query("SELECT version,effective_at AS \"effectiveAt\",snapshot FROM offer_history WHERE entity=$1 AND entity_id=$2 ORDER BY version DESC", [entity, id]);
            if (!rows.length) throw new HttpError(404, "NOT_FOUND", "Offer not found");
            res.json({ data: rows });
        });
    }
    app.get("/api/v1/packages/:id/quote", async (req, res) => {
        const id = IdParam.parse(req.params.id);
        const branchId = principal(res).delegation?.branchId ?? null;
        const { rows } = await pool.query("SELECT p.id AS \"packageId\",p.course_id AS \"courseId\",p.price_vnd AS \"priceVnd\",p.session_count AS \"sessionCount\",p.policy_version AS \"packageVersion\",c.policy_version AS \"courseVersion\",p.policy_text AS \"packagePolicy\",c.policy_text AS \"coursePolicy\",p.effective_at AS \"effectiveAt\",statement_timestamp() AS \"quotedAt\" FROM course_packages p JOIN courses c ON c.id=p.course_id WHERE p.id=$1 AND p.status='active' AND c.status='active' AND (c.code NOT LIKE 'OER-%' OR p.self_study) AND ($2::uuid IS NULL OR cardinality(c.branch_ids)=0 OR $2::uuid=ANY(c.branch_ids))", [id, branchId]);
        if (!rows[0] && branchId) throw new HttpError(403, "FORBIDDEN", "Offer outside delegated branch or inactive");
        if (!rows[0]) throw new HttpError(409, "NOT_SELLABLE", "Course/package not active");
        res.json({ data: { ...rows[0], priceVnd: Number(rows[0].priceVnd), currency: "VND" } });
    });

    app.put("/api/v1/packages/:id", async (req, res) => {
        const id = IdParam.parse(req.params.id);
        const input = CoursePackageInput.parse(req.body);
        try {
            const [row] = await db
                .update(coursePackages)
                .set({ ...input, updatedAt: new Date() })
                .where(eq(coursePackages.id, id))
                .returning();
            if (!row) {
                throw new HttpError(404, "NOT_FOUND", "Package not found");
            }
            res.json({ data: row });
        } catch (error) {
            throwPackageError(error);
        }
    });
}
