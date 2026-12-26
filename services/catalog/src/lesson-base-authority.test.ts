import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { computeCanonicalFingerprint, createLessonBase } from '@spacex/contracts/dist/lesson-base.server.js';
import { normalizeCatalogLesson, publishedLessons, studentLessons } from '@spacex/contracts/dist/lesson-source.js';
import { BaseAuthorityError, createAuthoritativeBaseResolver, createReleaseTargetAuthorizer } from './lesson-base-authority.js';

const MANAGED_UUID = '550e8400-e29b-41d4-a716-446655440000';

function mockClient(rows: Record<string, unknown>[] = [], error?: Error) {
  const query = error ? vi.fn().mockRejectedValue(error) : vi.fn().mockResolvedValue({ rows });
  return { client: { query } as unknown as PoolClient, query };
}

const scope = { courseId: MANAGED_UUID, courseCode: 'OER-TEST', lessonKey: 'bcce8400-e29b-41d4-a716-446655440000' };
const actorId = '3cce8400-e29b-41d4-a716-446655440000';
const resolve = createAuthoritativeBaseResolver();
const uuid = (prefix: number) => prefix + '0000000-e29b-41d4-a716-446655440000';

function makePublishedModules(body = '  Hello base  ', videoUrl = 'https://cdn.example.com/v1.mp4') {
  return [{
    id: uuid(1), title: '  Core Module  ', published: true,
    lessons: [{
      id: scope.lessonKey, title: '  Async Patterns  ', published: true, body,
      materials: [
        { id: uuid(2), title: 'never include', published: false, kind: 'link' as const, url: 'https://example.com/draft' },
        { id: uuid(3), title: '  Intro  ', published: true, kind: 'video' as const, url: videoUrl, durationSeconds: 25 },
        { id: uuid(4), title: '  Docs  ', published: true, kind: 'link' as const, url: 'https://docs.example.com/async' },
      ],
    }],
  }];
}
function published(modules: unknown, version = 3) {
  return mockClient([{ published_version: version, published_modules: modules }]);
}

describe('createAuthoritativeBaseResolver (managed)', () => {
  it('uses read-only FOR SHARE parameterized query and maps only published entities', async () => {
    const { client, query } = mockClient([{ published_version: 3, published_modules: makePublishedModules() }]);
    const res = await resolve(client, scope);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toBe('SELECT published_version, published_modules FROM course_curricula WHERE course_id = $1 FOR SHARE');
    expect(sql).not.toMatch(/draft/i);
    expect(params).toEqual([MANAGED_UUID]);
    expect(res).not.toBeNull();
    expect(res!.baseRef).toMatchObject({ source: 'catalog', publishedVersion: 3 });
    expect(res!.baseRef.contentFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(res!.baseSnapshot).not.toHaveProperty('releaseId');
    expect(res!.baseSnapshot).not.toHaveProperty('revision');
    const snap = res!.baseSnapshot;
    expect(snap.title).toBe('Async Patterns');
    expect(snap.module).toBe('Core Module');
    expect(snap.blocks).toMatchObject([
      { kind: 'text', published: true, body: 'Hello base' },
      { kind: 'video', published: true, mediaId: uuid(3), title: 'Intro', source: 'https://cdn.example.com/v1.mp4', durationSeconds: 25 },
    ]);
    expect(snap.resources).toEqual([{ id: uuid(4), title: 'Docs', href: 'https://docs.example.com/async' }]);
    expect(JSON.stringify(snap)).not.toContain('never include');
    const portal = publishedLessons(makePublishedModules())[0];
    expect(createLessonBase(scope.courseCode, portal, { source: 'catalog', publishedVersion: 3 })).toEqual(res);
  });

  it('returns null for absent curriculum, draft modules, draft lessons and unknown course scopes', async () => {
    expect(await resolve(mockClient().client, scope)).toBeNull();
    expect(await resolve(mockClient([{ published_version: null, published_modules: [] }]).client, scope)).toBeNull();
    const mods = makePublishedModules();
    mods[0].published = false;
    expect(await resolve(published(mods).client, scope)).toBeNull();
    mods[0].published = true;
    mods[0].lessons[0].published = false;
    expect(await resolve(published(mods).client, scope)).toBeNull();
    const { client, query } = published(makePublishedModules());
    expect(await resolve(client, { ...scope, courseCode: 'DEMO-SQL' })).toBeNull();
    expect(await resolve(client, { ...scope, courseId: 'DEMO-PYTHON' })).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('normalizes UUID aliases once and does not treat truthy non-booleans as publication', async () => {
    const modules = makePublishedModules();
    modules[0].lessons[0].id = scope.lessonKey.toUpperCase();
    const resolved = await resolve(published(modules).client, scope);
    if (resolved?.baseRef.source !== 'catalog') throw new Error('Expected a published managed base');
    const lesson = publishedLessons(modules)[0];
    expect(normalizeCatalogLesson(scope.courseCode, lesson, resolved.baseRef)).toEqual(resolved.baseSnapshot);
    expect(resolved.baseSnapshot.lessonId).toBe(scope.lessonKey);
    Object.assign(modules[0].lessons[0].materials[1], { published: 'false' });
    expect(publishedLessons(modules)[0].video).toBeUndefined();
    Object.assign(modules[0].lessons[0], { published: 'false' });
    expect(publishedLessons(modules)).toEqual([]);
    await expect(resolve(published(modules).client, scope)).rejects.toMatchObject({ code: 'MALFORMED_SOURCE' });
  });

  it('supports managed and legacy Python side by side and keeps text-only lessons', async () => {
    const modules = makePublishedModules();
    modules[0].lessons[0].materials = [];
    const { client } = published(modules);
    const res = await resolve(client, { ...scope, courseCode: 'DEMO-PYTHON' });
    expect(res?.baseRef.source).toBe('catalog');
    expect(res?.baseSnapshot.blocks.map(block => block.kind)).toEqual(['text']);
  });

  it('changes fingerprint on changed content/media at same version and stays stable across key order', async () => {
    const hash = async (modules: unknown, version = 3) =>
      (await resolve(published(modules, version).client, scope))!.baseRef.contentFingerprint;
    const digest = await hash(makePublishedModules());
    expect(await hash(makePublishedModules('Other'))).not.toBe(digest);
    expect(await hash(makePublishedModules(undefined, 'https://example.org/v2.mp4'))).not.toBe(digest);
    expect(await hash(makePublishedModules(), 4)).not.toBe(digest);
    const changed = makePublishedModules();
    changed[0].lessons[0].materials[0].title = 'still hidden';
    expect(await hash(changed)).toBe(digest);
    expect(computeCanonicalFingerprint({ b: 1, a: { z: 2, y: 3 } })).toBe(computeCanonicalFingerprint({ a: { y: 3, z: 2 }, b: 1 }));
    expect(() => computeCanonicalFingerprint({ d: new Date() })).toThrow(TypeError);
  });

  it('rejects ambiguous UUIDs, unsupported content, bad URLs and malformed versions', async () => {
    const dup = makePublishedModules();
    dup[0].lessons.push({ ...dup[0].lessons[0], id: scope.lessonKey.toUpperCase(), materials: [] });
    const unknown = makePublishedModules();
    Object.assign(unknown[0].lessons[0].materials[1], { kind: 'quiz', answer: 'private' });
    for (const modules of [dup, unknown, makePublishedModules('x', 'http://insecure.example.org/v.mp4')]) {
      await expect(resolve(published(modules).client, scope)).rejects.toBeInstanceOf(BaseAuthorityError);
    }
    await expect(resolve(published(makePublishedModules(), 0).client, scope)).rejects.toMatchObject({ code: 'MALFORMED_SOURCE' });
    await expect(resolve(mockClient([{}, {}]).client, scope)).rejects.toMatchObject({ code: 'DUPLICATE_SOURCE' });
    await expect(resolve(mockClient([], new Error('internal secret')).client, scope))
      .rejects.toMatchObject({ code: 'DEPENDENCY_ERROR', message: 'Failed to query published curriculum' });
  });
});

describe('createAuthoritativeBaseResolver (legacy)', () => {
  it.each(['DEMO-PYTHON', 'DEMO-SQL'])('uses the original %s manifest for a real course UUID', async courseCode => {
    const { client, query } = mockClient();
    const lessons = studentLessons(courseCode)!.lessons;
    expect(lessons).toHaveLength(3);
    for (const lesson of lessons) {
      const res = await resolve(client, { ...scope, courseCode, lessonKey: lesson.id });
      expect(res).toEqual(createLessonBase(courseCode, lesson, { source: 'legacy' }));
      expect(res?.baseSnapshot.blocks.map(b => b.kind)).toEqual(lesson.video ? ['text', 'video'] : ['text']);
      expect(res?.baseSnapshot.blocks[0]).toMatchObject({ example: lesson.example, instruction: lesson.practice });
      if (lesson.id === 'csv') {
        expect(res?.baseSnapshot.download).toEqual(lesson.download);
        expect(res?.baseRef.contentFingerprint).toBe('84ebc2e91a35293314f8251b6399916dd7e386c88e799abc9510eadec3fa1368');
      }
    }
    lessons[0].title = 'mutated';
    expect(studentLessons(courseCode)!.lessons[0].title).not.toBe('mutated');
    expect(query).not.toHaveBeenCalled();
  });

  it('never guesses legacy slugs across courses or from arbitrary keys', async () => {
    const { client, query } = mockClient();
    for (const lessonKey of ['join', 'lists ', 'CSV', '__proto__']) {
      expect(await resolve(client, { ...scope, courseCode: 'DEMO-PYTHON', lessonKey })).toBeNull();
    }
    expect(query).not.toHaveBeenCalled();
  });
});

describe('createReleaseTargetAuthorizer', () => {
  const baseInput = { ...scope, actorId };
  const manual = { ...baseInput, requestedTarget: { scope: 'manual' as const } };
  it('denies manual and class targets by default', async () => {
    const { client } = mockClient();
    const authorize = createReleaseTargetAuthorizer();
    expect(await authorize(client, manual)).toBeNull();
    expect(await authorize(client, { ...baseInput, requestedTarget: { scope: 'class', classId: uuid(1), runKey: 'v1' } })).toBeNull();
  });

  it('authorizes manual only via an explicit trusted policy, without passing request flags', async () => {
    const { client } = mockClient();
    const manualPolicy = vi.fn((_client, input) => input.actorId === actorId);
    const authorize = createReleaseTargetAuthorizer({ manualPolicy });
    expect(await authorize(client, manual)).toEqual({ scope: 'manual', courseId: scope.courseId });
    expect(manualPolicy).toHaveBeenCalledWith(client, baseInput);
    expect(await authorize(client, { ...manual, actorId: uuid(2) })).toBeNull();
    const forged = { ...manual, requestedTarget: { ...manual.requestedTarget, verified: true } };
    expect(await authorize(client, forged)).toBeNull();
  });

  it('never treats an ID, a schedule, a mutable version or a self-attested proof as a class run', async () => {
    const { client } = mockClient();
    const manualPolicy = vi.fn(() => true);
    const authorize = createReleaseTargetAuthorizer({ manualPolicy });
    for (const runKey of [uuid(1), 'fall-2026', 'v4']) {
      const requestedTarget = { scope: 'class' as const, classId: uuid(1), runKey, immutable: true };
      expect(await authorize(client, { ...baseInput, requestedTarget })).toBeNull();
    }
    expect(manualPolicy).not.toHaveBeenCalled();
  });
});

it('gates only legacy SQL select, binding author and reader to the new fingerprint', async()=>{
  const local={...scope,courseCode:'DEMO-SQL',lessonKey:'select'};
  const lesson=studentLessons(local.courseCode)!.lessons.find(x=>x.id==='select')!;
  const {client,query}=mockClient();
  try{
    for(const flag of [undefined,'1','true','false']){
      vi.stubEnv('LESSON_SQL_VIDEO_ENABLED',flag);
      const resolved=await resolve(client,local);
      expect(resolved).toEqual(createLessonBase(local.courseCode,lesson,{source:'legacy'},flag==='true'));
      const other=await resolve(client,{...local,lessonKey:'join'});
      expect(other!.baseSnapshot.blocks.some(b=>b.kind==='video')).toBe(false);
    }
    expect(query).not.toHaveBeenCalled();
  }finally{vi.unstubAllEnvs();}
});
