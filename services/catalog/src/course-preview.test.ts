import { describe, expect, it } from "vitest";
import type { CurriculumModule } from "@spacex/contracts";
import { buildCourseOutline, MAX_PREVIEW_CLIPS, PREVIEW_CLIP_LIMIT_SECONDS } from "./course-preview.js";
import { DEFAULT_COURSE_RATING, summarizeRatings } from "./reviews.js";

function makeVideoLesson(index: number, durationSeconds?: number) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    title: `Bài ${index}`,
    published: true,
    body: `Nội dung chi tiết bài ${index}`,
    materials: [
      {
        id: `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        title: `Video ${index}`,
        kind: "video" as const,
        url: `https://cdn.example.com/lesson-${index}.mp4`,
        published: true,
        ...(durationSeconds ? { durationSeconds } : {}),
      },
    ],
  };
}

describe("buildCourseOutline", () => {
  it("makes first video free, next clips limited previews, and locks remaining videos without leaking URLs", () => {
    const modules: CurriculumModule[] = [
      {
        id: "20000000-0000-4000-8000-000000000001",
        title: "Phần 1",
        published: true,
        lessons: [
          makeVideoLesson(1, 1800),
          makeVideoLesson(2, 1200),
          makeVideoLesson(3),
          makeVideoLesson(4),
          makeVideoLesson(5, 2400),
        ],
      },
    ];

    const outline = buildCourseOutline(modules, 5);
    expect(outline).toHaveLength(1);
    expect(outline[0].lessons).toEqual(["Bài 1", "Bài 2", "Bài 3", "Bài 4", "Bài 5"]);

    const items = outline[0].items!;
    expect(items[0]).toMatchObject({
      previewMode: "full",
      durationSeconds: 1800,
      durationEstimated: false,
      videoUrl: "https://cdn.example.com/lesson-1.mp4",
    });
    expect(items[1]).toMatchObject({
      previewMode: "clip",
      previewLimitSeconds: PREVIEW_CLIP_LIMIT_SECONDS,
      durationSeconds: 1200,
      durationEstimated: false,
      videoUrl: "https://cdn.example.com/lesson-2.mp4",
    });
    expect(items[2]).toMatchObject({
      previewMode: "clip",
      previewLimitSeconds: PREVIEW_CLIP_LIMIT_SECONDS,
      durationSeconds: 3600,
      durationEstimated: true,
      videoUrl: "https://cdn.example.com/lesson-3.mp4",
    });
    expect(items[MAX_PREVIEW_CLIPS].previewMode).toBe("clip");
    expect(items[MAX_PREVIEW_CLIPS + 1]).toMatchObject({
      previewMode: "locked",
      durationSeconds: 2400,
      durationEstimated: false,
      hasVideo: true,
    });
    expect(items[MAX_PREVIEW_CLIPS + 1].videoUrl).toBeUndefined();
  });

  it("provides excerpts and estimated durations for text-only practice courses", () => {
    const modules: CurriculumModule[] = [
      {
        id: "30000000-0000-4000-8000-000000000001",
        title: "Chọn mô hình dịch vụ",
        published: true,
        lessons: [1, 2, 3, 4].map(i => ({
          id: `40000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
          title: `Bài thực hành ${i}`,
          published: true,
          body: `Nội dung thực hành bài ${i}. `.repeat(15),
          materials: [],
        })),
      },
    ];

    const outline = buildCourseOutline(modules);
    const items = outline[0].items!;
    expect(items[0].previewMode).toBe("full");
    expect(items[0].excerpt).toBeTruthy();
    expect(items[0].durationSeconds).toBe(900);
    expect(items[1].previewMode).toBe("clip");
    expect(items[2].previewMode).toBe("clip");
    expect(items[3].previewMode).toBe("locked");
    expect(items[3].excerpt).toBeUndefined();
  });
});

describe("summarizeRatings", () => {
  it("defaults to 5 stars when a course has no reviews yet", () => {
    expect(summarizeRatings([])).toEqual({
      ratingAverage: DEFAULT_COURSE_RATING,
      ratingCount: 0,
      ratingBreakdown: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
    });
  });

  it("computes rounded average and star breakdown from submitted reviews", () => {
    expect(summarizeRatings([5, 4, 5])).toEqual({
      ratingAverage: 4.7,
      ratingCount: 3,
      ratingBreakdown: { "1": 0, "2": 0, "3": 0, "4": 1, "5": 2 },
    });
  });
});
