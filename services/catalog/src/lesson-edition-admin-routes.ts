import {
  Router,
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import type { Pool } from 'pg';
import { canPublishBlocks, manualReleaseAllowed, pilotLessonOptions, type AdminPilot } from './lesson-admin-pilot.js';
import { z } from 'zod';
import { classPage, releaseSelector } from "@spacex/contracts/dist/lesson-class-options.js";
import { classReleaseOwner, type ClassReleaseConfig } from "./lesson-class-release.js";
import { bearer, allowRoles, authenticate, principal, type AuthConfig } from '@spacex/auth';
import { authorLessonBlockV1Schema, lessonBaseRefSchema, LEGACY_LESSON_SLUGS } from '@spacex/contracts';
import { HttpError } from '@spacex/http';
import {
  createLessonEditionsService,
  LessonEditionError, type LessonReleaseRecord,
} from './lesson-editions.js';
import {
  createAuthoritativeBaseResolver, createReleaseTargetAuthorizer, type ManualReleasePolicy,
} from './lesson-base-authority.js';

export const LESSON_EDITION_ADMIN_BASE_PATH =
  '/api/v1/courses/:courseId/lessons/:lessonKey/editions' as const;

export interface LessonEditionAdminRoutesDeps {
  classRelease?: ClassReleaseConfig;
  enabled?: boolean;
  auth?: AuthConfig;
  pool?: Pool;
  portalOrigin?: string;
  manualPolicy?: ManualReleasePolicy;
  pilot?: AdminPilot;
}

const uuidSchema = z.uuid().toLowerCase();
const slugs = new Set<string>(Object.values(LEGACY_LESSON_SLUGS).flat());
const lessonKeySchema = z.union([uuidSchema, z.string().max(128).refine(key => slugs.has(key))]);
const positiveRevisionSchema = z.number().int().min(1).max(2_147_483_647);
const revisionParamSchema = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(positiveRevisionSchema);
const expectedRevisionSchema = z.number().int().min(0).max(2_147_483_646);
const reasonSchema = z.string().trim().min(1).max(500);

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');

const readAdminQuerySchema = z.strictObject({
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform((v) => Number(v))
    .refine((n) => n >= 1 && n <= 20)
    .optional(),
  includeWithdrawn: booleanQuerySchema.optional(),
  includeRevoked: booleanQuerySchema.optional(),
  revision: revisionParamSchema.optional(),
});

const saveDraftBodySchema = z.strictObject({
  expectedRevision: expectedRevisionSchema,
  expectedBaseRef: lessonBaseRefSchema,
  blocks: z.array(authorLessonBlockV1Schema).max(4),
});

const publishBodySchema = z.strictObject({
  draftRevision: positiveRevisionSchema,
  expectedRevision: expectedRevisionSchema.min(1),
});

const withdrawBodySchema = z.strictObject({
  reason: reasonSchema,
});

const classVersion = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(positiveRevisionSchema);
const classOptionQuery = z.strictObject({page:classVersion.pipe(classPage)});
const classTargetQuery = z.strictObject({classId:uuidSchema, expectedClassVersion:classVersion});

function publicRelease(row:LessonReleaseRecord) {
  const {id,courseId,lessonKey,revision,scope,classId,startsAt,endsAt,revokedAt}=row;
  return {id,courseId,lessonKey,revision,scope,classId,startsAt,endsAt,revokedAt};
}

const isoUtcDateOrNullSchema = z.iso.datetime({ offset: false, local: false })
  .refine(value => /T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value))
  .transform(value => new Date(value)).pipe(z.date()).nullable();

const releaseBodySchema = z.strictObject({
  revision: positiveRevisionSchema,
  expectedReleaseId: uuidSchema.nullable(),
  target: releaseSelector,
  reason: reasonSchema,
  revokeReason: reasonSchema.optional(),
  endsAt: isoUtcDateOrNullSchema.optional(),
});

const revokeBodySchema = z.strictObject({
  reason: reasonSchema,
});

function mapDomainError(err: unknown): HttpError {
  if (err instanceof HttpError) return err;
  if (err instanceof LessonEditionError) {
    switch (err.statusCode) {
      case 404: return new HttpError(404, err.kind, 'Lesson or edition not found');
      case 409: return new HttpError(409, err.kind, 'Lesson edition conflict');
      case 422: return new HttpError(422, err.kind, 'Lesson edition request cannot be processed');
      case 503: return new HttpError(503, err.kind, 'Lesson edition service unavailable');
    }
  }
  return new HttpError(500, 'INTERNAL_ERROR', 'Internal server error');
}

function badRequest(): HttpError {
  return new HttpError(400, 'BAD_REQUEST', 'Invalid request parameters or body');
}

function parseCourseAndLessonParams(
  req: Request,
): { courseId: string; lessonKey: string } {
  const courseId = uuidSchema.safeParse(req.params.courseId);
  const lessonKey = lessonKeySchema.safeParse(req.params.lessonKey);
  if (!courseId.success || !lessonKey.success) {
    throw badRequest();
  }
  return { courseId: courseId.data, lessonKey: lessonKey.data };
}

function assertEmptyQuery(req: Request): void {
  if (Object.keys(req.query).length > 0) {
    throw badRequest();
  }
}

function parseBody<T extends z.ZodType>(req: Request, schema: T): z.output<T> {
  if (!req.is('application/json')) throw badRequest();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw badRequest();
  return parsed.data;
}

function asyncHandler(
  handler: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next: NextFunction) => {
    handler(req, res).catch((err: unknown) => {
      next(mapDomainError(err));
    });
  };
}

export function registerLessonEditionAdminRoutes(
  app: Pick<Express, 'use'>,
  deps: LessonEditionAdminRoutesDeps = {},
): Router {
  const router = Router({ mergeParams: true });
  const isEnabled = deps.enabled === true;

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  if (!isEnabled) {
    router.use((_req, _res, next) => {
      next(new HttpError(404, 'NOT_FOUND', 'Not found'));
    });
    app.use(LESSON_EDITION_ADMIN_BASE_PATH, router);
    return router;
  }

  const { auth, pool, portalOrigin, manualPolicy, pilot } = deps;
  if (!auth || !pool || typeof pool.connect !== 'function') {
    router.use((_req, _res, next) => next(new HttpError(503, 'SERVICE_UNAVAILABLE', 'Admin service unavailable')));
    app.use(LESSON_EDITION_ADMIN_BASE_PATH, router);
    return router;
  }

  // Direct, introspected sessions only. Never accept an existing delegated context.
  router.use((_req, res, next) => {
    if (res.locals.principal?.delegation !== undefined) {
      throw new HttpError(403, 'FORBIDDEN', 'Direct session required');
    }
    next();
  });
  router.use(authenticate(auth), allowRoles('center_director'), (_req, res, next) => {
    const actor = principal(res);
    if (actor.delegation !== undefined || !actor.sid.trim() || !uuidSchema.safeParse(actor.sub).success) {
      throw new HttpError(403, 'FORBIDDEN', 'Direct director session required');
    }
    next();
  });

  // Match Portal checkOrigin against a configured origin, never Host or forwarded headers.
  const expected = portalOrigin && URL.parse(portalOrigin);
  const requireWriteOrigin: RequestHandler = (req, _res, next) => {
    if (!expected || !['https:', 'http:'].includes(expected.protocol) || expected.origin !== portalOrigin ||
        req.get('origin') !== expected.origin) {
      throw new HttpError(403, 'ORIGIN_DENIED', 'Origin not allowed');
    }
    next();
  };
  const resolveBase = createAuthoritativeBaseResolver();
  const authorizeReleaseTarget = createReleaseTargetAuthorizer({ manualPolicy: pilot ? (client, input) => manualReleaseAllowed(client, pilot, input.courseId, input.courseCode) : manualPolicy });
  const serviceFor = (res: Response, authorize = authorizeReleaseTarget) => createLessonEditionsService({
    actorId: principal(res).sub, pool, resolveBase, authorizeReleaseTarget: authorize,
    ...(pilot ? { authorizeCourse: (code: string) => pilot.codes.includes(code), canPublishBlocks: (blocks: readonly import("@spacex/contracts").AuthorLessonBlockV1[]) => canPublishBlocks(pilot, blocks) } : {}),
  });

  const classOwner = (req: Request) => {
    const {courseId,lessonKey}=parseCourseAndLessonParams(req);
    const config = deps.classRelease;
    if (!pilot || !config || !config.codes.every(code => pilot.codes.includes(code)))
      throw new HttpError(403, "CLASS_RELEASE_DENIED", "Class release not allowed");
    return classReleaseOwner(pool, config, courseId, lessonKey, bearer(req.get("authorization")));
  };
  router.get('/class-options',requireWriteOrigin,asyncHandler(async(req,res)=>{
    const query=classOptionQuery.safeParse(req.query);
    if(!query.success||req.body!==undefined)throw badRequest();
    const owner=await classOwner(req);
    res.json({data:await owner.options(query.data.page)});
  }));
  router.get('/class-target',requireWriteOrigin,asyncHandler(async(req,res)=>{
    const query=classTargetQuery.safeParse(req.query);
    if(!query.success||req.body!==undefined)throw badRequest();
    const owner=await classOwner(req);
    res.json({data:await owner.selected({scope:"class", ...query.data})});
  }));

  router.get('/', asyncHandler(async (req, res) => {
    const scope = parseCourseAndLessonParams(req);
    const parsed = readAdminQuerySchema.safeParse(req.query);
    if (!parsed.success || req.body !== undefined) throw badRequest();
    const query = parsed.data;
    const data = await serviceFor(res).readAdminEdition({
      ...scope, limit: query.limit ?? 10, includeWithdrawn: query.includeWithdrawn ?? false,
      includeRevoked: query.includeRevoked ?? false, revision: query.revision,
    });
    res.status(200).json({ data: {...data, releases:data.releases.map(publicRelease)} });
  }));

  router.put(
    '/draft',
    requireWriteOrigin,
    asyncHandler(async (req, res) => {
      const { courseId, lessonKey } = parseCourseAndLessonParams(req);
      assertEmptyQuery(req);
      const body = parseBody(req, saveDraftBodySchema);

      const service = serviceFor(res);
      const result = await service.saveDraftEdition({
        courseId,
        lessonKey,
        expectedRevision: body.expectedRevision,
        expectedBaseRef: body.expectedBaseRef,
        blocks: body.blocks,
      });

      res.status(200).json({ data: result });
    }),
  );

  router.post(
    '/publish',
    requireWriteOrigin,
    asyncHandler(async (req, res) => {
      const { courseId, lessonKey } = parseCourseAndLessonParams(req);
      assertEmptyQuery(req);
      const body = parseBody(req, publishBodySchema);

      const service = serviceFor(res);
      const result = await service.publishEdition({
        courseId,
        lessonKey,
        draftRevision: body.draftRevision,
        expectedRevision: body.expectedRevision,
      });

      res.status(200).json({ data: result });
    }),
  );

  router.post(
    '/:revision/withdraw',
    requireWriteOrigin,
    asyncHandler(async (req, res) => {
      const { courseId, lessonKey } = parseCourseAndLessonParams(req);
      assertEmptyQuery(req);

      const revisionParsed = revisionParamSchema.safeParse(req.params.revision);
      if (!revisionParsed.success) {
        throw badRequest();
      }
      const body = parseBody(req, withdrawBodySchema);

      const service = serviceFor(res);
      const result = await service.withdrawEdition({
        courseId,
        lessonKey,
        revision: revisionParsed.data,
        reason: body.reason,
      });

      res.status(200).json({ data: result });
    }),
  );

  router.post(
    '/releases',
    requireWriteOrigin,
    asyncHandler(async (req, res) => {
      const { courseId, lessonKey } = parseCourseAndLessonParams(req);
      assertEmptyQuery(req);
      const body = parseBody(req, releaseBodySchema);

      const target = body.target.scope === "class"
        ? await (await classOwner(req)).preflight(body.target)
        : { requested: body.target, authorize: authorizeReleaseTarget };
      const service = serviceFor(res, target.authorize);
      const result = await service.releaseEdition({
        courseId,
        lessonKey,
        revision: body.revision,
        expectedReleaseId: body.expectedReleaseId,
        target: target.requested,
        reason: body.reason,
        ...(body.revokeReason !== undefined
          ? { revokeReason: body.revokeReason }
          : {}),
        ...(body.endsAt !== undefined ? { endsAt: body.endsAt } : {}),
      });

      res.status(201).json({ data: publicRelease(result) });
    }),
  );

  router.post(
    '/releases/:releaseId/revoke',
    requireWriteOrigin,
    asyncHandler(async (req, res) => {
      const { courseId, lessonKey } = parseCourseAndLessonParams(req);
      assertEmptyQuery(req);

      const releaseIdParsed = uuidSchema.safeParse(req.params.releaseId);
      if (!releaseIdParsed.success) {
        throw badRequest();
      }
      const body = parseBody(req, revokeBodySchema);

      const service = serviceFor(res);
      const result = await service.revokeRelease({
        courseId,
        lessonKey,
        releaseId: releaseIdParsed.data,
        reason: body.reason,
      });

      res.status(200).json({ data: publicRelease(result) });
    }),
  );

  app.use(LESSON_EDITION_ADMIN_BASE_PATH, router);
  if (pilot) {
    const options = Router({ mergeParams: true });
    options.get("/", (_req, res, next) => {
      res.set("cache-control", "no-store");
      if (res.locals.principal?.delegation) return next(new HttpError(403, "FORBIDDEN", "Direct session required"));
      next();
    }, authenticate(auth), allowRoles("center_director"), asyncHandler(async (req, res) => {
      const actor=principal(res);
      if(actor.delegation!==undefined || !actor.sid.trim() || !uuidSchema.safeParse(actor.sub).success) throw new HttpError(403,"FORBIDDEN","Direct session required");
      assertEmptyQuery(req);
      const parsed=uuidSchema.safeParse(req.params.courseId);
      if(!parsed.success)throw badRequest();
      const id=parsed.data;
      const client=await pool.connect();
      try {
        const data=await pilotLessonOptions(client,pilot,id);
        if(!data)throw new HttpError(404,"NOT_FOUND","Not found");
        res.json({data:{...data,classReleaseAuthorized:deps.classRelease?.codes.includes(data.courseCode)===true}});
      } finally {client.release();}
    }));
    app.use("/api/v1/courses/:courseId/lesson-edition-options", options);
  }
  return router;
}
