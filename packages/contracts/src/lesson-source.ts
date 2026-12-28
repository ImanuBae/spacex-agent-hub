import { pythonLessonTitles, type CurriculumModule } from "./learning.js";
import {
  LESSON_BLOCK_SCHEMA_VERSION, SQL_VIDEO_ASSET, SQL_VIDEO_PATH,
  LESSON_VIEW_SCHEMA_VERSION,
  authorLessonViewV1Schema,
  buildLegacyBlockId,
  catalogBaseRefSchema,
  isAllowedLegacyLessonSlug,
  isLegacyCourseCode,
  legacyBaseRefSchema,
  type AuthorLessonBlockV1,
  type AuthorLessonViewV1,
  type AuthorTextBlockV1,
  type AuthorVideoBlockV1,
  type CatalogBaseRef,
  type LegacyBaseRef,
  type LessonBaseRef,
  type LessonResource,
} from "./lesson-blocks.js";

export type Lesson = {
  id: string; title: string; body: string;
  practice: string; module?: string; resources?: { id?: string; title: string; href: string }[];
  video?: { title: string; source: string } & ({ embed: string } | { mediaId: string; durationSeconds?: number } | { protectedAsset: typeof SQL_VIDEO_ASSET });
  example?: string; download?: { name: string; content: string };
};
export type LessonCourse = { lessons: Lesson[] };

const courses: Record<string, LessonCourse> = {
  "DEMO-PYTHON": { lessons: [
    {
      id: "lists", title: pythonLessonTitles.lists,
      body: "Danh sách lưu các giá trị theo thứ tự. Chỉ số bắt đầu từ 0, vì vậy registrations[0] là số lượt của ngày đầu tiên. Ví dụ bên dưới tính tổng số lượt đăng ký bằng cách cộng lần lượt giá trị của mỗi ngày.",
      example: "registrations = [3, 5, 2]\ntotal = 0\nfor count in registrations:\n    total += count\nprint(total, total / len(registrations))",
      practice: "Thêm một ngày có 4 lượt đăng ký. Trước khi chạy lại, thử tính tổng và trung bình bằng tay.",
      resources: [{ title: "Tài liệu Python · Kiểu dữ liệu", href: "https://docs.python.org/3/tutorial/introduction.html" },
        { title: "Bài giảng CS50P · Biến và hàm", href: "https://cs50.harvard.edu/python/weeks/0/" }],
      video: { title: "CS50P · Biến và hàm", embed: "https://video.cs50.io/JP7ITIXGpHk", source: "https://cs50.harvard.edu/python/weeks/0/" },
    },
    {
      id: "loops", title: pythonLessonTitles.loops,
      body: "Vòng lặp for xét từng phần tử trong danh sách. Dùng điều kiện if để chọn các ngày đạt ngưỡng. Đưa vòng lặp vào hàm để có thể tái sử dụng cho nhiều danh sách.",
      example: "def count_busy_days(registrations, minimum):\n    total = 0\n    for count in registrations:\n        if count >= minimum:\n            total += 1\n    return total",
      practice: "Chạy hàm với [3, 5, 2, 8] và ngưỡng 5. Thử lại với ngưỡng 8 và với danh sách rỗng.",
      resources: [{ title: "Tài liệu Python · Điều khiển luồng", href: "https://docs.python.org/3/tutorial/controlflow.html" },
        { title: "Bài giảng CS50P · Điều kiện", href: "https://cs50.harvard.edu/python/weeks/1/" },
        { title: "Bài giảng CS50P · Vòng lặp", href: "https://cs50.harvard.edu/python/weeks/2/" }],
      video: { title: "CS50P · Vòng lặp", embed: "https://video.cs50.io/-7xg8pGcP6w", source: "https://cs50.harvard.edu/python/weeks/2/" },
    },
    {
      id: "csv", title: pythonLessonTitles.csv,
      body: "csv.DictReader dùng hàng tiêu đề làm tên cột. Giá trị đọc vào là chuỗi, nên hãy chuyển số lượt sang số nguyên trước khi cộng.",
      example: "import csv\n\nwith open('dang-ky.csv', encoding='utf-8', newline='') as f:\n    rows = csv.DictReader(f)\n    print(sum(int(row['registrations']) for row in rows))",
      practice: "Tải tệp mẫu ở mục Tài nguyên. Sửa một dòng, chạy lại và kiểm tra số tổng thay đổi đúng như dự đoán.",
      resources: [{ title: "Tài liệu Python · CSV", href: "https://docs.python.org/3/library/csv.html" },
        { title: "Bài giảng CS50P · Đọc và ghi tệp", href: "https://cs50.harvard.edu/python/weeks/6/" }],
      video: { title: "CS50P · Đọc và ghi tệp", embed: "https://video.cs50.io/KD-Yoel6EVQ", source: "https://cs50.harvard.edu/python/weeks/6/" },
      download: { name: "dang-ky.csv", content: "day,registrations\n2026-11-01,3\n2026-11-02,5\n2026-11-03,2\n" },
    },
  ] },
  "DEMO-SQL": { lessons: [
    {
      id: "select", title: "Chọn, lọc và sắp xếp dữ liệu",
      body: "SELECT xác định các cột trả về. WHERE giữ những hàng đáp ứng điều kiện. Khi thứ tự kết quả có ý nghĩa, hãy dùng ORDER BY.",
      example: "WITH registrations(course, learner) AS (VALUES ('Python', 'An'), ('SQL', 'Bình'), ('SQL', 'Chi'))\nSELECT learner FROM registrations WHERE course = 'SQL' ORDER BY learner;",
      practice: "Đổi điều kiện thành Python, rồi thêm một lượt đăng ký Python để xem thứ tự thay đổi.",
    },
    {
      id: "join", title: "Nối bảng bằng JOIN",
      body: "JOIN ghép các hàng có khóa khớp nhau. LEFT JOIN giữ lại mọi hàng phía trái, kể cả khi bảng phải chưa có dữ liệu tương ứng.",
      example: "WITH courses(id, title) AS (VALUES (1, 'SQL'), (2, 'Python')),\nregistrations(course_id, learner) AS (VALUES (1, 'An'))\nSELECT title, learner FROM courses LEFT JOIN registrations\nON courses.id = registrations.course_id;",
      practice: "Chạy truy vấn với LEFT JOIN, rồi đổi thành INNER JOIN. Quan sát điều gì xảy ra với lớp Python.",
    },
    {
      id: "aggregate", title: "Đếm lượt đăng ký theo khóa học",
      body: "GROUP BY gom những hàng có cùng giá trị. COUNT(*) đếm số hàng của mỗi nhóm. ORDER BY giúp danh sách khóa học luôn ở cùng một thứ tự.",
      example: "WITH registrations(course) AS (VALUES ('Python'), ('SQL'), ('SQL'))\nSELECT course, COUNT(*) AS total\nFROM registrations GROUP BY course ORDER BY course;",
      practice: "Thêm một lượt Python, rồi đổi truy vấn để sắp xếp theo số lượt từ cao xuống thấp.",
    },
  ] },
};

export function studentLessons(code: string): LessonCourse | undefined {
  return Object.hasOwn(courses, code) ? structuredClone(courses[code]) : undefined;
}

/** The Portal and Catalog must select the same published materials. */
export function publishedLessons(modules: readonly CurriculumModule[]): Lesson[] {
  return modules.filter(module => module.published === true).flatMap(module =>
    module.lessons.filter(lesson => lesson.published === true).map(lesson => {
      const materials = lesson.materials.filter(item => item.published === true);
      const media = materials.find(item => item.kind === "video");
      return {
        id: lesson.id, title: lesson.title, body: lesson.body, practice: "", module: module.title,
        resources: materials.filter(item => item.kind === "link").map(({ id, title, url }) => ({ id, title, href: url })),
        ...(media && { video: { title: media.title, source: media.url, mediaId: media.id,
          ...(media.durationSeconds !== undefined && { durationSeconds: media.durationSeconds }) } }),
      };
    }));
}

export type LegacyLessonNormalizeOptions = {
  releaseId?: string;
  revision?: number;
};

function sourceBlockId(
  source: LessonBaseRef["source"],
  courseCode: string,
  lessonId: string,
  kind: "text" | "video",
  mediaId?: string,
) {
  if (source === "legacy") {
    if (!isLegacyCourseCode(courseCode)) throw new Error("Invalid legacy course");
    return buildLegacyBlockId({ courseCode, lessonId, kind, mediaId });
  }
  return `catalog:${courseCode}:${lessonId}:${kind}${mediaId ? ":" + mediaId : ""}`;
}

function buildSourceVideoBlock(
  source: LessonBaseRef["source"],
  courseCode: string,
  lessonId: string,
  video: NonNullable<Lesson["video"]>,
): AuthorVideoBlockV1 {
  if ("protectedAsset" in video) {
    if (source !== "legacy" || courseCode !== "DEMO-SQL" || lessonId !== "select" || video.source !== SQL_VIDEO_PATH ||
        "mediaId" in video || "embed" in video) throw new Error("Invalid protected video source");
    return { schemaVersion: LESSON_BLOCK_SCHEMA_VERSION, kind: "video", published: true,
      id: sourceBlockId(source, courseCode, lessonId, "video"), source: SQL_VIDEO_PATH,
      title: video.title, protectedAsset: video.protectedAsset };
  }
  if (("mediaId" in video) === ("embed" in video)) {
    throw new Error("Lesson video requires exactly one of mediaId or embed");
  }
  const normalizedSource = video.source;
  const title = video.title.trim();

  if ("mediaId" in video) {
    return {
      schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
      id: sourceBlockId(source, courseCode, lessonId, "video", video.mediaId),
      kind: "video",
      published: true,
      title,
      source: normalizedSource,
      mediaId: video.mediaId,
      ...(video.durationSeconds !== undefined && { durationSeconds: video.durationSeconds }),
    };
  }

  return {
    schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
    id: sourceBlockId(source, courseCode, lessonId, "video"),
    kind: "video",
    published: true,
    title,
    source: normalizedSource,
    embed: video.embed,
  };
}

/**
 * Pure adapter that normalizes a legacy Lesson into an AuthorLessonViewV1
 * using an externally supplied, trusted legacy baseRef.
 *
 * - Never invents hashes, practice blocks, or quiz blocks.
 * - Embeds legacy `practice` instruction text inside the `text` block's `instruction`.
 * - Preserves deterministic legacy block IDs, canonical block order, resources, and download.
 * - Does not verify authorization or live publication state; caller is responsible.
 */
export function normalizeLegacyLesson(
  courseCode: string,
  lesson: Lesson,
  baseRef: LegacyBaseRef,
  options?: LegacyLessonNormalizeOptions,
): AuthorLessonViewV1 {
  const validatedBaseRef = legacyBaseRefSchema.parse(baseRef);

  if (!isLegacyCourseCode(courseCode)) {
    throw new Error(`Unsupported legacy courseCode "${courseCode}"`);
  }
  if (!isAllowedLegacyLessonSlug(courseCode, lesson.id)) {
    throw new Error(
      `Lesson id "${lesson.id}" is not an allowed legacy slug for "${courseCode}"`,
    );
  }
  return normalizeSourceLesson(courseCode, lesson, validatedBaseRef, options);
}

/** Input is the already-authorized, published Lesson shape returned by the Portal BFF. */
export function normalizeCatalogLesson(
  courseCode: string,
  lesson: Lesson,
  baseRef: CatalogBaseRef,
): AuthorLessonViewV1 {
  return normalizeSourceLesson(courseCode, lesson, catalogBaseRefSchema.parse(baseRef));
}

function normalizeSourceLesson(
  courseCode: string,
  lesson: Lesson,
  baseRef: LessonBaseRef,
  options?: LegacyLessonNormalizeOptions,
): AuthorLessonViewV1 {
  return authorLessonViewV1Schema.parse({ ...lessonContent(courseCode, lesson, baseRef.source, options), baseRef });
}

/** Canonical P1 payload before attaching a server fingerprint. */
export function lessonContent(
  courseCode: string,
  lesson: Lesson,
  source: LessonBaseRef["source"],
  options?: LegacyLessonNormalizeOptions,
): Omit<AuthorLessonViewV1, "baseRef"> {
  const lessonId = source === "catalog" ? lesson.id.toLowerCase() : lesson.id;
  const blocks: AuthorLessonBlockV1[] = [];

  const trimmedBody = lesson.body.trim();
  if (!trimmedBody && (lesson.example?.trim() || lesson.practice.trim())) {
    throw new Error("Cannot preserve an example or instruction without a text body");
  }
  if (trimmedBody.length > 0) {
    const textBlock: AuthorTextBlockV1 = {
      schemaVersion: LESSON_BLOCK_SCHEMA_VERSION,
      id: sourceBlockId(source, courseCode, lessonId, "text"),
      kind: "text",
      published: true,
      body: trimmedBody,
    };

    if (lesson.example !== undefined && lesson.example.trim().length > 0) {
      textBlock.example = lesson.example;
    }
    if (lesson.practice.trim().length > 0) {
      textBlock.instruction = lesson.practice.trim();
    }

    blocks.push(textBlock);
  }

  if (lesson.video !== undefined) {
    blocks.push(buildSourceVideoBlock(source, courseCode, lessonId, lesson.video));
  }

  const candidate: Omit<AuthorLessonViewV1, "baseRef"> = {
    schemaVersion: LESSON_VIEW_SCHEMA_VERSION,
    courseCode,
    lessonId,
    title: lesson.title.trim(),
    blocks,
  };

  if (lesson.module !== undefined && lesson.module.trim().length > 0) {
    candidate.module = lesson.module.trim();
  }
  if (options?.releaseId !== undefined) {
    candidate.releaseId = options.releaseId;
  }
  if (options?.revision !== undefined) {
    candidate.revision = options.revision;
  }
  if (lesson.resources !== undefined && lesson.resources.length > 0) {
    candidate.resources = lesson.resources.map((resource) => {
      const mapped: LessonResource = {
        title: resource.title.trim(),
        href: resource.href,
      };
      if (resource.id !== undefined) {
        mapped.id = resource.id;
      }
      return mapped;
    });
  }
  if (lesson.download !== undefined) {
    candidate.download = {
      name: lesson.download.name.trim(),
      content: lesson.download.content,
    };
  }

  return candidate;
}
