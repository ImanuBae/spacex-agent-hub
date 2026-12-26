import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken, verifyAccessToken, type AuthConfig } from '@spacex/auth';
import type { Role } from '@spacex/contracts';
import { createLessonBase } from '@spacex/contracts/dist/lesson-base.server.js';
import { studentLessons } from '@spacex/contracts/dist/lesson-source.js';
import { createApp } from './app.js';
import { registerLessonEditionAdminRoutes, type LessonEditionAdminRoutesDeps } from './lesson-edition-admin-routes.js';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_SLUG = 'lists';
const LESSON_UUID = '22222222-2222-4222-8222-222222222222';
const ACTOR_A = '33333333-3333-4333-8333-333333333333';
const ACTOR_B = '44444444-4444-4444-8444-444444444444';
const RELEASE_ID = '55555555-5555-4555-8555-555555555555';
const CLASS_ID = '77777777-7777-4777-8777-777777777777';
const ALLOWED_ORIGIN = 'https://admin.spacex.example';

const basePath = (courseId = COURSE_ID, lessonKey = LESSON_SLUG) =>
  `/api/v1/courses/${courseId}/lessons/${lessonKey}/editions`;

const activeServers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    activeServers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        }),
    ),
  );
});

const base = createLessonBase('DEMO-PYTHON', studentLessons('DEMO-PYTHON')!.lessons[0], { source: 'legacy' });
const simulation = { schemaVersion: 1, id: LESSON_UUID, published: true, kind: 'simulation',
  templateVersion: 1, description: 'Trace sum', config: { template: 'python-sum-v1', numbers: [1, 2] } };
const draft = { expectedRevision: 0, expectedBaseRef: base.baseRef, blocks: [simulation] };
const publish = { draftRevision: 1, expectedRevision: 1 };
const release = { revision: 2, target: { scope: 'manual' }, expectedReleaseId: null, reason: 'Pilot' };
const now = new Date('2026-01-01T00:00:00Z');
const edition = {
  course_id: COURSE_ID, lesson_key: LESSON_SLUG, revision: 1, state: 'draft', schema_version: 1,
  base_ref: base.baseRef, base_snapshot: base.baseSnapshot, blocks: draft.blocks,
  author_id: ACTOR_A, created_at: now, published_at: null,
};
const published = { ...edition, revision: 2, state: 'published', published_at: now };
const manual = {
  id: RELEASE_ID, course_id: COURSE_ID, lesson_key: LESSON_SLUG, revision: 2, scope: 'manual',
  branch_id: null, package_id: null, class_id: null, run_key: null, starts_at: now, ends_at: null,
  revoked_at: null, revoked_by: null, revoke_reason: null, actor_id: ACTOR_B, reason: 'Pilot', created_at: now,
};

async function listen(server: Server) {
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  activeServers.push(server);
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

// Exercise Catalog's HTTP/error stack, signed sessions, real auth and P2a service.
// Only Identity's loopback introspection endpoint and pg responses are synthetic.
async function startHarness(options: {
  deps?: Partial<LessonEditionAdminRoutesDeps>;
  delegated?: boolean;
  identityStatus?: number;
  respond?: (sql: string, params: unknown[]) => unknown[];
} = {}) {
  const auth: AuthConfig = {
    secret: 'synthetic-lesson-editions-test-only-secret',
    issuer: 'local-identity', audience: 'local-catalog', identityUrl: '',
  };
  const introspect = vi.fn();
  auth.identityUrl = await listen(http.createServer(async (req, res) => {
    introspect(req.url);
    if (options.identityStatus) { res.writeHead(options.identityStatus).end(); return; }
    try {
      const data = await verifyAccessToken(req.headers.authorization!.slice(7), auth);
      res.setHeader('Content-Type', 'application/json').end(JSON.stringify({ data }));
    } catch { res.writeHead(401).end(); }
  }));
  const query = vi.fn(async (raw: string, params: unknown[] = []) => {
    const sql = raw.replace(/\s+/g, ' ').trim();
    const command = sql.split(' ')[0];
    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(command)) return { command, rows: [] };
    if (sql.includes('FROM courses')) return { command, rows: [{ id: COURSE_ID, code: 'DEMO-PYTHON' }] };
    return { command, rows: options.respond?.(sql, params) ?? [] };
  });
  const connect = vi.fn(async () => ({ query, release: vi.fn() }));
  const pool = { connect } as unknown as Pool;
  const app = createApp('lesson-edition-test', app => {
    if (options.delegated) {
      app.use((_req, res, next) => { res.locals.principal = { delegation: { source: 'service' } }; next(); });
    }
    registerLessonEditionAdminRoutes(app, { enabled: true, auth, pool, portalOrigin: ALLOWED_ORIGIN, ...options.deps });
  });
  const baseUrl = await listen(http.createServer(app));
  const as = async (role: Role = 'center_director', id = ACTOR_A) => ({
    authorization: 'Bearer ' + await signAccessToken({ id, role, branchIds: [] }, ACTOR_B, auth),
    origin: ALLOWED_ORIGIN,
  });
  const headers = await as();
  const call = (method: string, suffix = '', body?: unknown, custom: Record<string, string> = headers) =>
    sendJson(baseUrl, method, basePath() + suffix, { headers: custom, body });
  return { baseUrl, as, headers, call, query, connect, introspect };
}

async function sendJson(
  baseUrl: string,
  method: string,
  path: string,
  options?: {
    body?: unknown;
    headers?: Record<string, string>;
  },
) {
  const headers: Record<string, string> = { ...(options?.headers ?? {}) };
  let body: string | undefined;
  if (options?.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body });
  expect(response.headers.get('cache-control')).toBe('no-store');
  const text = await response.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { response, text, json };
}

describe('registerLessonEditionAdminRoutes', () => {
  it('defaults to disabled and ignores caller attempts to enable', async () => {
    const h = await startHarness({ deps: { enabled: undefined } });
    expect((await h.call('GET', '?enabled=true', undefined, { 'x-lesson-editions-enabled': 'true' })).response.status).toBe(404);
    expect((await h.call('PUT', '/draft', { ...draft, enabled: true })).response.status).toBe(404);
    expect(h.introspect).not.toHaveBeenCalled();
    expect(h.connect).not.toHaveBeenCalled();
  });

  it.each(['auth', 'pool'] as const)('fails closed when %s is unavailable', async key => {
    const h = await startHarness({ deps: { [key]: undefined } });
    expect((await h.call('GET')).response.status).toBe(503);
    expect((await h.call('PUT', '/draft', draft)).response.status).toBe(503);
    expect(h.connect).not.toHaveBeenCalled();
  });

  it('requires a real session for reads and writes even with asserted roles and identifiers', async () => {
    const h = await startHarness();
    expect((await h.call('GET', '', undefined, { 'x-role': 'center_director', 'x-actor-id': ACTOR_A })).response.status).toBe(401);
    expect((await h.call('PUT', '/draft', draft, { ...h.headers, authorization: 'Bearer invalid' })).response.status).toBe(401);
    expect(h.connect).not.toHaveBeenCalled();
  });

  it.each([401, 503])('honors live Identity status %i before opening storage', async identityStatus => {
    const h = await startHarness({ identityStatus });
    expect((await h.call('GET')).response.status).toBe(identityStatus);
    expect(h.introspect).toHaveBeenCalledWith('/api/v1/auth/introspect');
    expect(h.connect).not.toHaveBeenCalled();
  });

  it.each(['teacher', 'student', 'branch_director', 'ai_agent'] as const)('returns 403 for %s on GET and PUT', async role => {
    const h = await startHarness();
    const headers = await h.as(role);
    expect((await h.call('GET', '', undefined, headers)).response.status).toBe(403);
    expect((await h.call('PUT', '/draft', draft, headers)).response.status).toBe(403);
    expect(h.connect).not.toHaveBeenCalled();
  });

  it('rejects a delegated context even with a director session', async () => {
    const h = await startHarness({ delegated: true });
    expect((await h.call('GET')).response.status).toBe(403);
    expect((await h.call('POST', '/publish', publish)).response.status).toBe(403);
    expect(h.connect).not.toHaveBeenCalled();
  });

  it('denies writes without a pinned origin or with a missing, forged or mismatched Origin', async () => {
    const missing = await startHarness({ deps: { portalOrigin: undefined } });
    expect((await missing.call('PUT', '/draft', draft)).response.status).toBe(403);
    const h = await startHarness();
    for (const origin of ['', 'null', ALLOWED_ORIGIN + '.other.example']) {
      const headers = { authorization: h.headers.authorization, 'x-forwarded-host': 'admin.spacex.example',
        ...(origin && { origin }) };
      expect((await h.call('POST', '/publish', publish, headers)).response.status).toBe(403);
    }
    expect(h.connect).not.toHaveBeenCalled();
  });

  it('rejects malformed IDs, extra fields, actor injection, and invalid target/date inputs', async () => {
    const h = await startHarness();
    const headers = h.headers;
    const cases = [
      sendJson(h.baseUrl, 'GET', basePath('not-a-uuid', LESSON_SLUG), { headers }),
      sendJson(h.baseUrl, 'GET', basePath(COURSE_ID, 'a'.repeat(129)), { headers }),
      sendJson(h.baseUrl, 'GET', basePath(COURSE_ID, 'Invalid_Upper'), { headers }),
      sendJson(h.baseUrl, 'GET', `${basePath()}?actorId=${ACTOR_B}`, { headers }),
      sendJson(h.baseUrl, 'PUT', `${basePath()}/draft`, {
        headers,
        body: {
          actorId: ACTOR_B,
          expectedRevision: 0,
          expectedBaseRef: base.baseRef,
          blocks: [],
        },
      }),
      sendJson(h.baseUrl, 'PUT', `${basePath()}/draft`, {
        headers,
        body: {
          courseId: COURSE_ID,
          expectedRevision: 0,
          expectedBaseRef: base.baseRef,
          blocks: [],
        },
      }),
      sendJson(h.baseUrl, 'PUT', `${basePath()}/draft`, {
        headers,
        body: { expectedRevision: -1, expectedBaseRef: base.baseRef, blocks: [] },
      }),
      sendJson(h.baseUrl, 'PUT', `${basePath()}/draft`, {
        headers,
        body: { expectedBaseRef: base.baseRef, blocks: [] },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/0/withdraw`, {
        headers,
        body: { reason: 'superseded' },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/1/withdraw`, {
        headers,
        body: { revision: 1, reason: 'superseded' },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/releases/not-uuid/revoke`, {
        headers,
        body: { reason: 'rollback' },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/releases`, {
        headers,
        body: {
          revision: 1,
          expectedReleaseId: null,
          target: { scope: 'manual', classId: CLASS_ID },
          reason: 'extra field on manual target',
        },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/releases`, {
        headers,
        body: {
          revision: 1,
          expectedReleaseId: null,
          target: {
            scope: 'class',
            classId: CLASS_ID,
            runKey: '2026-fall',
            authorized: true,
          },
          reason: 'fake authority hint',
        },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/releases`, {
        headers,
        body: {
          revision: 1,
          expectedReleaseId: null,
          target: { scope: 'manual' },
          reason: 'bad offset date',
          endsAt: '2026-12-31T23:59:59+07:00',
        },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/releases`, {
        headers,
        body: {
          revision: 1,
          expectedReleaseId: null,
          target: { scope: 'manual' },
          reason: 'rollover date',
          endsAt: '2026-02-30T00:00:00Z',
        },
      }),
      sendJson(h.baseUrl, 'POST', `${basePath()}/publish?extra=1`, {
        headers,
        body: publish,
      }),
      h.call('GET', '?limit=21'), h.call('GET', '?revision=1&revision=2'),
      h.call('PUT', '/draft', { ...draft, expectedBaseRef: 'fake' }),
      h.call('PUT', '/draft', { ...draft, baseSnapshot: base.baseSnapshot }),
      h.call('PUT', '/draft', { ...draft, expectedRevision: null }),
      h.call('PUT', '/draft', { ...draft, blocks: [{ type: 'markdown' }] }),
      h.call('POST', '/publish', { ...publish, role: 'center_director' }),
      h.call('POST', '/publish', { ...publish, version: 1 }),
      h.call('POST', '/releases', { ...release, verified: true }),
      h.call('POST', '/releases', { ...release, startsAt: '2024-01-01T00:00:00Z' }),
    ];
    for (const item of await Promise.all(cases)) expect(item.response.status).toBe(400);
    expect(h.connect).not.toHaveBeenCalled();
  });

  it('uses the real revision head independently of filtered history and never revives a superseded draft', async () => {
    const h = await startHarness({ respond: sql => {
      if (sql.includes('LIMIT 1')) return [{ ...published, state: 'withdrawn' }];
      return sql.includes('FROM lesson_editions') ? [edition] : [];
    } });
    const read = await h.call('GET', '?limit=2&includeWithdrawn=false&includeRevoked=true&revision=1');
    expect(read.response.status).toBe(200);
    expect(read.json).toMatchObject({ data: {
      latestRevision: 2, latestState: 'withdrawn', activeDraft: null, base, editions: [{ revision: 1 }], releases: [],
    } });
    expect(h.query.mock.calls[3][1]).toEqual([COURSE_ID, LESSON_SLUG, 1, false, 2]);
    expect(h.query.mock.calls[4][1]).toEqual([COURSE_ID, LESSON_SLUG, 1, true, 2]);
    expect(h.query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
  });

  it('reads a current draft, saves and publishes under separate server actors without a release', async () => {
    let revision = 0;
    const h = await startHarness({ respond: (sql, params) => {
      if (sql.includes('MAX(revision)')) return [{ current_revision: revision }];
      if (sql.startsWith('INSERT INTO lesson_editions')) {
        revision++;
        return [{ ...(revision === 1 ? edition : published), author_id: params[6] }];
      }
      return sql.includes('FROM lesson_editions') && revision ? [edition] : [];
    } });
    const read = await h.call('GET');
    expect(read.json).toMatchObject({ data: { base, latestRevision: 0, activeDraft: null } });
    const saved = await h.call('PUT', '/draft', draft);
    expect(saved.json).toMatchObject({ data: { revision: 1, authorId: ACTOR_A, state: 'draft' } });
    expect((await h.call('GET')).json).toMatchObject({ data: { latestRevision: 1, activeDraft: { revision: 1 } } });
    const pub = await h.call('POST', '/publish', publish, await h.as('center_director', ACTOR_B));
    expect(pub.json).toMatchObject({ data: { revision: 2, authorId: ACTOR_B, state: 'published' } });
    expect(h.query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO lesson_releases'))).toBe(false);
  });

  it('denies manual release without policy, and rejects caller-supplied run or unconfigured class authority', async () => {
    const respond = () => [published];
    const h = await startHarness({ respond });
    expect((await h.call('POST', '/releases', release)).response.status).toBe(422);
    const pilot = await startHarness({ respond, deps: { manualPolicy: () => true } });
    const result = await pilot.call('POST', '/releases', {
      ...release, target: { scope: 'class', classId: CLASS_ID, runKey: 'v4' },
    });
    expect(result.response.status).toBe(400);
    expect((await pilot.call('POST','/releases',{...release,target:{scope:'class',classId:CLASS_ID,expectedClassVersion:1}})).response.status).toBe(403);
    expect(pilot.connect).not.toHaveBeenCalled();
    expect(h.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
  });

  it('permits a policy-approved manual release then revokes by exact lesson and withdraws', async () => {
    const manualPolicy = vi.fn(() => true);
    const h = await startHarness({ deps: { manualPolicy }, respond: sql => {
      if (sql.includes('FROM lesson_editions')) return [published];
      if (sql.startsWith('INSERT INTO lesson_releases') || sql.includes('WHERE id = $1')) {
        return [sql.startsWith('UPDATE') ? { ...manual, revoked_at: now, revoked_by: ACTOR_A, revoke_reason: 'Close' } : manual];
      }
      if (sql.startsWith('UPDATE lesson_editions')) return [{ ...published, state: 'withdrawn' }];
      return [];
    } });
    const headers = await h.as('center_director', ACTOR_B);
    const released = await h.call('POST', '/releases', { ...release, endsAt: '2099-01-01T00:00:00.000Z' }, headers);
    expect(released.response.status).toBe(201);
    expect(manualPolicy).toHaveBeenCalledWith(expect.anything(), {
      courseId: COURSE_ID, courseCode: 'DEMO-PYTHON', lessonKey: LESSON_SLUG, actorId: ACTOR_B,
    });
    const revoke = await h.call('POST', '/releases/' + RELEASE_ID + '/revoke', { reason: 'Close' });
    expect(revoke.json).toMatchObject({ data: { id: RELEASE_ID, scope: "manual" } });
    expect(h.query.mock.calls.at(-2)?.[1]).toEqual([RELEASE_ID, COURSE_ID, ACTOR_A, 'Close', LESSON_SLUG]);
    const withdrawn = await h.call('POST', '/2/withdraw', { reason: 'Archive' });
    expect(withdrawn.json).toMatchObject({ data: { state: 'withdrawn' } });
  });

  it('sanitizes database failures and maps missing, stale and forbidden inputs', async () => {
    const h = await startHarness({ respond: () => { throw new Error('TOP_SECRET_SQL_ANSWER_PAYLOAD'); } });
    const db = await h.call('GET');
    expect(db.response.status).toBe(503);
    expect(db.text).not.toContain('TOP_SECRET');
    const fresh = await startHarness();
    expect((await fresh.call('POST', '/2/withdraw', { reason: 'Missing' })).response.status).toBe(404);
    const stale = await fresh.call('PUT', '/draft', {
      ...draft, expectedBaseRef: { ...base.baseRef, contentFingerprint: '0'.repeat(64) },
    });
    expect(stale.response.status).toBe(409);
    expect(stale.json).toMatchObject({ error: { code: 'STALE_BASE' } });
    const forbidden = await fresh.call('PUT', '/draft', { ...draft, blocks: base.baseSnapshot.blocks });
    expect(forbidden.response.status).toBe(422);
    expect(forbidden.text).not.toContain('registrations');
  });
});

describe("runtime pilot gate",()=>{
 const renderers={simulation:false,questions:false,flashcards:false,practice:false};
 it("denies non-pilot course on locked domain read and write",async()=>{
  const h=await startHarness({deps:{pilot:{codes:["DEMO-SQL"],manualCodes:[],renderers}}});
  expect((await h.call("GET")).response.status).toBe(404);
  expect((await h.call("PUT","/draft",draft)).response.status).toBe(404);
  expect(h.query.mock.calls.some(([sql])=>sql.includes("INSERT INTO lesson_editions"))).toBe(false);
 });
 it("blocks renderer-unavailable publish and release on server even if client calls directly",async()=>{
  const h=await startHarness({deps:{pilot:{codes:["DEMO-PYTHON"],manualCodes:["DEMO-PYTHON"],renderers}},
   respond:sql=>sql.includes("MAX(revision)")?[{current_revision:1}]:sql.includes("FROM lesson_editions")?[edition]:[]});
  expect((await h.call("POST","/publish",publish)).response.status).toBe(422);
  expect(h.query.mock.calls.some(([sql])=>sql.includes("INSERT INTO lesson_editions"))).toBe(false);
  const h2=await startHarness({deps:{pilot:{codes:["DEMO-PYTHON"],manualCodes:["DEMO-PYTHON"],renderers}},
   respond:sql=>sql.includes("FROM lesson_editions")?[published]:[]});
  expect((await h2.call("POST","/releases",release)).response.status).toBe(422);
  expect(h2.query.mock.calls.some(([sql])=>sql.includes("INSERT INTO lesson_releases"))).toBe(false);
 });
 it("options require real direct director, use actual legacy manifest",async()=>{
  const h=await startHarness({deps:{pilot:{codes:["DEMO-PYTHON"],manualCodes:[],renderers}}});
  const path="/api/v1/courses/"+COURSE_ID+"/lesson-edition-options";
  expect((await sendJson(h.baseUrl,"GET",path,{headers:await h.as("teacher")})).response.status).toBe(403);
  const ok=await sendJson(h.baseUrl,"GET",path,{headers:h.headers});
  expect(ok.response.status).toBe(200);
  expect(ok.json).toMatchObject({data:{courseId:COURSE_ID,lessons:[{id:"lists"},{id:"loops"},{id:"csv"}],renderers,manualReleaseAuthorized:false}});
 });
});
it("requires a direct director, exact origin, strict GETs and class pilot before discovery", async()=>{
  const h=await startHarness();
  const path="/class-options?page=1";
  expect((await h.call("GET",path,undefined,await h.as("teacher"))).response.status).toBe(403);
  expect((await h.call("GET",path,undefined,{...h.headers,origin:"https://wrong.test"})).response.status).toBe(403);
  expect((await h.call("GET",path)).response.status).toBe(403);
  for (const suffix of [path+"&runKey=x","/class-options?page=0","/class-target?classId="+CLASS_ID+"&expectedClassVersion=1&packageId="+CLASS_ID])
    expect((await h.call("GET",suffix)).response.status).toBe(400);
  expect(h.connect).not.toHaveBeenCalled();
  const delegated=await startHarness({delegated:true});
  expect((await delegated.call("GET",path)).response.status).toBe(403);
});
