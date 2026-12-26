import { randomUUID } from "node:crypto";
import type { StudyCourse, StudyDay, StudyGrant, StudyItem, StudyPreview, StudySettings } from "@spacex/contracts";

export type Course = StudyCourse & { version: number; grant: StudyGrant;
  videoSeconds?: Map<string, number>;
  lessonMeta?: Map<string, { words: number; links: number; difficulty: number }>;
  reviews?: { id: string; lessonId: string; after: string }[] };
export type Ref = Pick<StudyItem, "courseId" | "lessonId">;
export const key = (item: Ref) => item.courseId + "/" + item.lessonId;
export const localTime = (ms = Date.now()) => new Date(ms + 7 * 3600000).toISOString().slice(0, 16);
export const shift = (day: string, days = 1) => new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);
export const valid = (day: StudyDay) => day.paused ? [] : day.items.filter(i => !i.exempt);

export function schedule(settings: StudySettings, courses: Course[], from: string, history: StudyDay[] = [],
  assumeToday = false, firstOnly = false): StudyPreview {
  const { weekdays, limit, deadline, courseIds } = settings;
  if (!weekdays.length || !Number.isSafeInteger(limit) || limit <= 0) throw new RangeError("Chọn ngày rảnh và số bài mỗi ngày.");
  const start = settings.start > from ? settings.start : from;
  const free = (day: string) => weekdays.includes(new Date(day).getUTCDay());
  const warnings = new Set<string>();
  const ordered = courseIds.flatMap(id => courses.filter(c => c.id === id));
  const known = new Set(settings.known);
  const debt = new Map<string, string>();
  const skip = new Set<string>();
  for (const day of history) for (const i of valid(day)) {
    if (i.done) debt.delete(key(i));
    else if (assumeToday && !day.closed) skip.add(key(i));
    else debt.set(key(i), i.id);
  }
  const queue: StudyItem[] = [];
  const expires = new Map<string, string>();
  for (const c of ordered) {
    const hours = c.learning?.hours;
    if (c.lessons.some(lesson => !lesson.done) && (hours === undefined || !Number.isFinite(hours) || hours <= 0))
      warnings.add(`${c.name} chưa có dữ liệu thời lượng khóa học. Lịch vẫn tính theo số bài/ngày.`);
    for (const code of c.learning?.prerequisites ?? []) {
      if (!ordered.slice(0, ordered.indexOf(c)).some(p => p.code === code) &&
          !courses.some(p => p.code === code && p.lessons.length && p.lessons.every(l => l.done)))
        warnings.add(`${c.name} cần học trước khóa ${code}.`);
    }
    for (const skill of c.learning?.requires ?? []) if (!known.has(skill)) warnings.add(`${c.name} cần kỹ năng ${skill}.`);
    c.learning?.skills?.forEach(s => known.add(s));
    if (c.expiresAt) expires.set(c.id, localTime(Date.parse(c.expiresAt) - 1).slice(0, 10));
    for (const review of c.reviews ?? []) {
      const ref = { courseId: c.id, lessonId: review.lessonId };
      if (review.after <= start && !skip.has(key(ref)) && c.lessons.some(l => l.id === review.lessonId && l.done))
        queue.push({ ...ref, id: randomUUID(), reviewId: review.id, done: false, curriculum: c.version,
          enrollmentId: c.grant.enrollmentId, classId: c.grant.classId, branchId: c.grant.branchId, kind: "review", original: debt.get(key(ref)) });
    }
    for (const lesson of c.lessons) {
      const ref = { courseId: c.id, lessonId: lesson.id };
      if (lesson.done || skip.has(key(ref))) continue;
      const original = debt.get(key(ref));
      queue.push({ ...ref, id: randomUUID(), done: false, curriculum: c.version, original,
        enrollmentId: c.grant.enrollmentId,
        classId: c.grant.classId, branchId: c.grant.branchId,
        kind: original ? "makeup" : "new" });
    }
  }
  queue.sort((a, b) => priority[a.kind] - priority[b.kind]);
  const total = queue.length, required = Math.ceil(total / limit);
  const span = Math.max(0, (Date.parse(deadline) - Date.parse(start)) / 86400000 + 1);
  let available = Math.floor(span / 7) * weekdays.length;
  for (let offset = 0; offset < span % 7; offset++) if (free(shift(start, offset))) available++;
  if (required > available) warnings.add(`Cần thêm ${required - available} buổi` +
    (available ? ` hoặc tăng lên ${Math.ceil(total / available)} bài/ngày.` : ". Hãy dời hạn hoàn thành."));
  const days: StudyPreview["days"] = [];
  let missed = false, remaining = available, cursor = 0;
  for (let d = start; cursor < queue.length; d = shift(d)) {
    if (!free(d)) continue;
    const count = Math.min(limit, Math.ceil((queue.length - cursor) / Math.max(1, remaining--)));
    const items: StudyItem[] = [];
    while (items.length < count && cursor < queue.length) {
      const item = queue[cursor++], end = expires.get(item.courseId);
      if (end && d > end) {
        missed = true;
        warnings.add(`${ordered.find(c => c.id === item.courseId)?.name} hết quyền ngày ${end}. Đã loại các bài vượt hạn.`);
      } else items.push(item);
    }
    if (items.length) days.push({ day: d, items });
    if (firstOnly) break;
  }
  return { days, finish: missed ? null : days.at(-1)?.day ?? null, warnings: [...warnings], required, available, total };
}
const priority = { makeup: 0, review: 1, new: 2 };

export function overlapSeconds(intervals: [number, number][]) {
  let last = 0, duration = 0;
  for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
    duration += Math.max(0, end - Math.max(start, last));
    last = Math.max(end, last);
  }
  return Math.floor(duration / 1000);
}
