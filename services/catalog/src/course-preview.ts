import type { CourseOutlineLesson, CourseOutlineModule, CurriculumModule } from "@spacex/contracts";

export const PREVIEW_CLIP_LIMIT_SECONDS = 90;
export const MAX_PREVIEW_CLIPS = 3;

function excerptText(body: string, maxChars: number) {
  const normalized = body.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  const cut = normalized.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut).trim() + "…";
}

function estimateLessonSeconds(learningHours: number | null | undefined, totalLessons: number, hasVideo: boolean) {
  if (learningHours && learningHours > 0 && totalLessons > 0) {
    const minutes = Math.round((learningHours * 60) / totalLessons);
    return Math.max(5, Math.min(120, minutes)) * 60;
  }
  return hasVideo ? 45 * 60 : 15 * 60;
}

export function buildCourseOutline(
  modules: CurriculumModule[],
  learningHours?: number | null,
): CourseOutlineModule[] {
  const publishedModules = modules
    .filter(module => module.published)
    .map(module => ({
      ...module,
      lessons: module.lessons
        .filter(lesson => lesson.published)
        .map(lesson => ({
          ...lesson,
          materials: lesson.materials.filter(material => material.published),
        })),
    }));

  const allLessons = publishedModules.flatMap(module => module.lessons);
  const totalLessons = allLessons.length;
  const totalVideos = allLessons.filter(lesson =>
    lesson.materials.some(material => material.kind === "video"),
  ).length;

  let videoIndex = 0;
  let lessonIndex = 0;

  return publishedModules.map(module => {
    const items: CourseOutlineLesson[] = module.lessons.map(lesson => {
      const video = lesson.materials.find(material => material.kind === "video");
      if (video) {
        const index = videoIndex++;
        const previewMode = index === 0 ? "full" : index <= MAX_PREVIEW_CLIPS ? "clip" : "locked";
        const hasExactDuration = typeof video.durationSeconds === "number" && video.durationSeconds > 0;
        const durationSeconds = hasExactDuration
          ? video.durationSeconds!
          : estimateLessonSeconds(learningHours, totalLessons, true);
        return {
          id: lesson.id,
          title: lesson.title,
          durationSeconds,
          durationEstimated: !hasExactDuration,
          hasVideo: true,
          previewMode,
          ...(previewMode === "clip" ? { previewLimitSeconds: PREVIEW_CLIP_LIMIT_SECONDS } : {}),
          ...(previewMode !== "locked" ? { videoUrl: video.url, videoTitle: video.title } : {}),
        };
      }

      const durationSeconds = estimateLessonSeconds(learningHours, totalLessons, false);
      if (totalVideos === 0) {
        const index = lessonIndex++;
        const previewMode = index === 0 ? "full" : index <= 2 ? "clip" : "locked";
        return {
          id: lesson.id,
          title: lesson.title,
          durationSeconds,
          durationEstimated: true,
          hasVideo: false,
          previewMode,
          ...(previewMode === "full" ? { excerpt: excerptText(lesson.body, 520) } : {}),
          ...(previewMode === "clip" ? { excerpt: excerptText(lesson.body, 220) } : {}),
        };
      }

      return {
        id: lesson.id,
        title: lesson.title,
        durationSeconds,
        durationEstimated: true,
        hasVideo: false,
        previewMode: "locked",
      };
    });

    return {
      title: module.title,
      lessons: items.map(item => item.title),
      items,
    };
  });
}
