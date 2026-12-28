// Node-only subpath. Do not re-export through the browser-facing index.
import { createHash } from 'node:crypto';
import { authorLessonViewV1Schema, LEGACY_BASE_REF_VERSION, SQL_VIDEO_ASSET, SQL_VIDEO_PATH } from './lesson-blocks.js';
import { lessonContent, type Lesson } from './lesson-source.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertPlainJsonData(value: unknown, seen = new WeakSet<object>()): void {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('Non-finite number in canonical data');
    }
    return;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new TypeError('Circular reference');
    seen.add(value);
    for (const item of value) {
      if (item === undefined) {
        throw new TypeError('Undefined array element in canonical data');
      }
      assertPlainJsonData(item, seen);
    }
    seen.delete(value);
    return;
  }
  if (!isPlainObject(value) || Object.getOwnPropertySymbols(value).length > 0) {
    throw new TypeError('Non-plain value in canonical data');
  }
  if (seen.has(value)) throw new TypeError('Circular reference');
  seen.add(value);
  for (const key of Object.keys(value)) {
    const entry = value[key];
    if (entry !== undefined) assertPlainJsonData(entry, seen);
  }
  seen.delete(value);
}

function canonicalJsonStringify(value: unknown): string {
  assertPlainJsonData(value);
  const serialize = (node: unknown): string => {
    if (node === null || typeof node === 'boolean' || typeof node === 'string') {
      return JSON.stringify(node);
    }
    if (typeof node === 'number') return JSON.stringify(Object.is(node, -0) ? 0 : node);
    if (Array.isArray(node)) return `[${node.map(serialize).join(',')}]`;
    const obj = node as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${keys.map((k) => `${JSON.stringify(k)}:${serialize(obj[k])}`).join(',')}}`;
  };
  return serialize(value);
}

export function computeCanonicalFingerprint(canonicalSource: Record<string, unknown>): string {
  const payload = canonicalJsonStringify(canonicalSource);
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

/** Only pass a published server lesson. This digest conveys no access rights. */
export function createLessonBase(courseCode: string, lesson: Lesson,
  publication: { source: 'legacy' } | { source: 'catalog'; publishedVersion: number }, sqlVideo = false) {
  const version = publication.source === 'legacy'
    ? { source: 'legacy' as const, version: LEGACY_BASE_REF_VERSION }
    : { source: 'catalog' as const, publishedVersion: publication.publishedVersion };
  // Leave the original manifest (including the unauthenticated fallback) untouched.
  const local = sqlVideo === true && version.source === 'legacy' && courseCode === 'DEMO-SQL' && lesson.id === 'select';
  if (local && lesson.video) throw new Error("Conflicting SQL video");
  const selected = local ? { ...lesson, video: { title: "Chọn, lọc và sắp xếp dữ liệu SQL",
    source: SQL_VIDEO_PATH, protectedAsset: SQL_VIDEO_ASSET } } : lesson;
  const content = lessonContent(courseCode, selected, version.source);
  const contentFingerprint = computeCanonicalFingerprint({ ...version, ...content });
  const baseSnapshot = authorLessonViewV1Schema.parse({ ...content, baseRef: { ...version, contentFingerprint } });
  return { baseRef: baseSnapshot.baseRef, baseSnapshot };
}
