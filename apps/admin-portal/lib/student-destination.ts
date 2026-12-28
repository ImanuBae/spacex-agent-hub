import { isAllowedLegacyLessonSlug, isValidUuid } from "@spacex/contracts/dist/lesson-blocks.js";

const library = "/student/hoc-lieu";

export function studentCoursePath(code: string) {
  return `${library}/${encodeURIComponent(code)}`;
}

export function studentDestination(path: string | null) {
  if (path && /^\/khoa-hoc\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\?favorite=1$/i.test(path)) return path;
  if (path === library) return path;
  if (!path?.startsWith(library + "/") || /[?#]/.test(path)) return "/student";
  const [course, lesson, ...rest] = path.slice(library.length + 1).split("/");
  if (!course || rest.length) return "/student";
  try {
    const code = decodeURIComponent(course);
    if (code.length > 50 || code === "." || code === ".." || /[/\\%?#\u0000-\u001f\u007f]/.test(code)) return "/student";
    if (lesson !== undefined && !isValidUuid(lesson) && !isAllowedLegacyLessonSlug(code, lesson)) return "/student";
    return studentCoursePath(code) + (lesson ? "/" + lesson : "");
  } catch {
    return "/student";
  }
}

export function studentLoginPath(path: string) {
  const destination = studentDestination(path);
  return destination === "/student" ? "/student/login" : `/student/login?next=${encodeURIComponent(destination)}`;
}
