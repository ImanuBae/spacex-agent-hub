import { describe, expect, expectTypeOf, it } from "vitest";
import {
  studentLessonViewV1Schema,
  type AuthorLessonBlockV1,
  type AuthorLessonViewV1,
  type StudentLessonViewV1,
  type StudentLessonBlockV1,
  type LegacyBaseRef,
} from "@spacex/contracts";
import {
  composeLegacyReleaseLessonView,
  normalizeCatalogLesson,
  normalizeCatalogLessonView,
  normalizeLegacyLesson,
  normalizeLegacyLessonForStudent,
  toStudentLessonView,
} from "./lesson-view";
import { createLessonBase, studentLessons, type Lesson } from "./student-lessons";

it("uses the server manifest digest and the P1 adapter for all six legacy lessons", () => {
  for (const code of ["DEMO-PYTHON", "DEMO-SQL"]) {
    const lessons = studentLessons(code)!.lessons;
    expect(lessons).toHaveLength(3);
    for (const lesson of lessons) {
      const { baseSnapshot, baseRef } = createLessonBase(code, lesson, { source: "legacy" });
      if (baseRef.source !== "legacy") throw new Error("Expected legacy source");
      expect(normalizeLegacyLesson(code, lesson, baseRef)).toEqual(baseSnapshot);
      if (lesson.id === "csv") {
        expect(baseRef.contentFingerprint).toBe("84ebc2e91a35293314f8251b6399916dd7e386c88e799abc9510eadec3fa1368");
      }
    }
  }
});

const LEGACY_FINGERPRINT = "1".repeat(64);
const CATALOG_FINGERPRINT = "2".repeat(64);
const CATALOG_LESSON_UUID = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";

const TRUSTED_LEGACY_BASE_REF: LegacyBaseRef = {
  source: "legacy",
  version: 1,
  contentFingerprint: LEGACY_FINGERPRINT,
};

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const entry of Object.values(value as Record<string, unknown>)) {
      deepFreeze(entry);
    }
  }
  return value;
}

describe("admin-portal lesson-view adapter", () => {
  it("normalizes all three DEMO-PYTHON legacy lessons with deterministic IDs, order, video embeds, and csv download", () => {
    const course = studentLessons("DEMO-PYTHON");
    expect(course).toBeDefined();
    if (!course) {
      throw new Error("Expected DEMO-PYTHON lessons fixture");
    }

    const ids = course.lessons.map((lesson) => lesson.id);
    expect(ids).toEqual(["lists", "loops", "csv"]);

    for (const lesson of course.lessons) {
      const snapshot = structuredClone(lesson);
      const baseRefSnapshot = structuredClone(TRUSTED_LEGACY_BASE_REF);

      const authorView = normalizeLegacyLesson(
        "DEMO-PYTHON",
        lesson,
        TRUSTED_LEGACY_BASE_REF,
      );

      // Non-mutation of existing lesson fixture and baseRef
      expect(lesson).toEqual(snapshot);
      expect(TRUSTED_LEGACY_BASE_REF).toEqual(baseRefSnapshot);

      expect(authorView.schemaVersion).toBe(1);
      expect(authorView.courseCode).toBe("DEMO-PYTHON");
      expect(authorView.lessonId).toBe(lesson.id);
      expect(authorView.baseRef).toEqual(TRUSTED_LEGACY_BASE_REF);

      // Exact deterministic order: text then video; never invents practice or quiz blocks
      expect(authorView.blocks.map((block) => block.kind)).toEqual([
        "text",
        "video",
      ]);

      const textBlock = authorView.blocks[0];
      expect(textBlock?.kind).toBe("text");
      if (textBlock?.kind === "text") {
        expect(textBlock.id).toBe(`legacy:DEMO-PYTHON:${lesson.id}:text`);
        expect(textBlock.published).toBe(true);
        expect(textBlock.body).toBe(lesson.body.trim());
        expect(textBlock.instruction).toBe(lesson.practice.trim());
        if (lesson.example !== undefined && lesson.example.trim().length > 0) {
          expect(textBlock.example).toBe(lesson.example.trim());
        }
      }

      const videoBlock = authorView.blocks[1];
      expect(videoBlock?.kind).toBe("video");
      if (videoBlock?.kind === "video") {
        expect(videoBlock.id).toBe(`legacy:DEMO-PYTHON:${lesson.id}:video`);
        expect(videoBlock.published).toBe(true);
        expect(videoBlock.source).toBe(lesson.video?.source);
        expect(videoBlock.embed).toBe(lesson.video && "embed" in lesson.video ? lesson.video.embed : undefined);
        expect(videoBlock.mediaId).toBeUndefined();
      }

      if (lesson.id === "csv") {
        expect(authorView.download).toBeDefined();
        expect(authorView.download?.name).toBe("dang-ky.csv");
        expect(authorView.download?.content).toBe(lesson.download?.content);
      }

      const studentView = toStudentLessonView(authorView);
      expect(studentLessonViewV1Schema.safeParse(studentView).success).toBe(true);
      expect(studentView.resources).toEqual(lesson.resources);
      expect(studentView.download).toEqual(lesson.download);
      expect(studentView).toEqual(normalizeLegacyLessonForStudent("DEMO-PYTHON", lesson, TRUSTED_LEGACY_BASE_REF));
      expect(studentView.blocks.map((block) => block.kind)).toEqual([
        "text",
        "video",
      ]);
    }
  });

  it("normalizes all three DEMO-SQL legacy lessons with text-only blocks and no invented video or practice", () => {
    const course = studentLessons("DEMO-SQL");
    expect(course).toBeDefined();
    if (!course) {
      throw new Error("Expected DEMO-SQL lessons fixture");
    }

    const ids = course.lessons.map((lesson) => lesson.id);
    expect(ids).toEqual(["select", "join", "aggregate"]);

    for (const lesson of course.lessons) {
      const studentView = normalizeLegacyLessonForStudent(
        "DEMO-SQL",
        lesson,
        TRUSTED_LEGACY_BASE_REF,
      );

      expect(studentView.courseCode).toBe("DEMO-SQL");
      expect(studentView.lessonId).toBe(lesson.id);
      expect(studentView.blocks).toHaveLength(1);

      const textBlock = studentView.blocks[0];
      expect(textBlock?.kind).toBe("text");
      if (textBlock?.kind === "text") {
        expect(textBlock.id).toBe(`legacy:DEMO-SQL:${lesson.id}:text`);
        expect(textBlock.body).toBe(lesson.body.trim());
        expect(textBlock.instruction).toBe(lesson.practice.trim());
        if (lesson.example !== undefined && lesson.example.trim().length > 0) {
          expect(textBlock.example).toBe(lesson.example.trim());
        }
      }
    }
  });

  it("preserves native mediaId video, resources, and empty content without inventing fields or mutating input", () => {
    const nativeVideoLesson: Lesson = deepFreeze({
      id: "lists",
      title: "Native Media Lists",
      module: "Module 1",
      body: "Lists hold ordered values.",
      practice: "Print the second item.",
      video: {
        title: "Native Recording",
        source: "https://media.example.edu",
        mediaId: "a3000000-0000-4000-8000-000000000001",
      },
      resources: [
        {
          id: "a3000000-0000-4000-8000-000000000002",
          title: "Python Lists Docs",
          href: "https://docs.python.org/3/tutorial/datastructures.html",
        },
      ],
    });

    const normalized = normalizeLegacyLesson(
      "DEMO-PYTHON",
      nativeVideoLesson,
      deepFreeze({ ...TRUSTED_LEGACY_BASE_REF }),
    );

    const videoBlock = normalized.blocks[1];
    expect(videoBlock?.kind).toBe("video");
    if (videoBlock?.kind === "video") {
      expect(videoBlock.id).toBe(
        "legacy:DEMO-PYTHON:lists:video:a3000000-0000-4000-8000-000000000001",
      );
      expect(videoBlock.mediaId).toBe("a3000000-0000-4000-8000-000000000001");
      expect(videoBlock.embed).toBeUndefined();
    }
    expect(normalized.resources).toEqual([
      {
        id: "a3000000-0000-4000-8000-000000000002",
        title: "Python Lists Docs",
        href: "https://docs.python.org/3/tutorial/datastructures.html",
      },
    ]);

    const emptyLegacyLesson: Lesson = deepFreeze({
      id: "select",
      title: "Placeholder SQL Lesson",
      body: "   ",
      practice: "   ",
    });

    const emptyNormalized = normalizeLegacyLesson(
      "DEMO-SQL",
      emptyLegacyLesson,
      TRUSTED_LEGACY_BASE_REF,
    );
    expect(emptyNormalized.blocks).toEqual([]);
  });

  it("composes release extension blocks in canonical order, forbids overriding legacy source blocks, and strips private/draft fields", () => {
    const course = studentLessons("DEMO-PYTHON");
    const listsLesson = course?.lessons.find((lesson) => lesson.id === "lists");
    expect(listsLesson).toBeDefined();
    if (!listsLesson) {
      throw new Error("Expected DEMO-PYTHON lists lesson");
    }

    const legacyBase = deepFreeze(
      normalizeLegacyLesson("DEMO-PYTHON", listsLesson, TRUSTED_LEGACY_BASE_REF),
    );

    const extensions: readonly AuthorLessonBlockV1[] = deepFreeze([
      {
        schemaVersion: 1,
        id: "a3000000-0000-4000-8000-000000000003",
        kind: "practice",
        published: true,
        engine: "monty-python",
        engineVersion: "0.4.2",
        task: "Return the sum of items in a list.",
        starter: "def solve(items):\n    return 0\n",
        datasetId: "demo-csv-dang-ky-v1",
        publicChecks: [["basic", 1, 2, 3]],
      },
      {
        schemaVersion: 1,
        id: "a3000000-0000-4000-8000-000000000004",
        kind: "questions",
        published: true,
        quizId: "a3000000-0000-4000-8000-000000000005",
        questions: [
          {
            id: "a3000000-0000-4000-8000-000000000006",
            prompt: "Which index accesses the first element?",
            choices: [
              { id: "a3000000-0000-4000-8000-000000000007", text: "0" },
              { id: "a3000000-0000-4000-8000-000000000008", text: "1" },
            ],
            correctChoiceId: "a3000000-0000-4000-8000-000000000007",
            skill: "python.lists.indexing",
            explanation: "Python lists are zero-indexed.",
          },
        ],
      },
      {
        schemaVersion: 1,
        id: "a3000000-0000-4000-8000-000000000009",
        kind: "flashcards",
        published: false,
        cards: [
          {
            id: "a3000000-0000-4000-8000-000000000010",
            front: "append()",
            back: "Adds an item to the end of a list.",
          },
        ],
      },
    ]);

    const composed = composeLegacyReleaseLessonView(legacyBase, extensions, {
      releaseId: "a3000000-0000-4000-8000-000000000011",
      revision: 2,
    });

    expect(composed.releaseId).toBe("a3000000-0000-4000-8000-000000000011");
    expect(composed.revision).toBe(2);
    expect(composed.blocks.map((block) => block.kind)).toEqual([
      "text",
      "video",
      "questions",
      "flashcards",
      "practice",
    ]);

    const studentView = toStudentLessonView(composed);
    expect(studentView.blocks.map((block) => block.kind)).toEqual([
      "text",
      "video",
      "questions",
      "practice",
    ]);

    const qBlock = studentView.blocks.find((b) => b.kind === "questions");
    if (qBlock?.kind === "questions") {
      expect("correctChoiceId" in qBlock.questions[0]!).toBe(false);
      expect("explanation" in qBlock.questions[0]!).toBe(false);
      expect("skill" in qBlock.questions[0]!).toBe(false);
    }

    const pBlock = studentView.blocks.find((b) => b.kind === "practice");
    expect(pBlock).toEqual({
      schemaVersion: 1,
      id: "a3000000-0000-4000-8000-000000000003",
      kind: "practice",
      engine: "monty-python",
      engineVersion: "0.4.2",
      task: "Return the sum of items in a list.",
    });

    // Attempting to override legacy text block across release must throw
    expect(() =>
      composeLegacyReleaseLessonView(
        legacyBase,
        [
          {
            schemaVersion: 1,
            id: "a3000000-0000-4000-8000-000000000012",
            kind: "text",
            published: true,
            body: "Replacement text",
          },
        ],
        { releaseId: "a3000000-0000-4000-8000-000000000011", revision: 3 },
      ),
    ).toThrow(/Cannot override legacy source block kind "text"/);
  });

  it("validates and projects a native managed catalog lesson fixture and rejects invalid scope", () => {
    const catalogFixture: AuthorLessonViewV1 = deepFreeze({
      schemaVersion: 1,
      courseCode: "MANAGED-SQL-101",
      lessonId: CATALOG_LESSON_UUID,
      title: "Managed SQL Filtering",
      module: "Unit 1",
      baseRef: {
        source: "catalog",
        publishedVersion: 5,
        contentFingerprint: CATALOG_FINGERPRINT,
      },
      releaseId: "a3000000-0000-4000-8000-000000000013",
      revision: 5,
      blocks: [
        {
          schemaVersion: 1,
          id: "a3000000-0000-4000-8000-000000000014",
          kind: "text",
          published: true,
          body: "Use WHERE clauses to narrow query results.",
        },
        {
          schemaVersion: 1,
          id: "a3000000-0000-4000-8000-000000000015",
          kind: "simulation",
          published: true,
          templateVersion: 1,
          description: "Inspect filtered rows from demo-students-v1.",
          config: {
            template: "sql-filter-v1",
            datasetId: "demo-students-v1",
            columns: ["id", "name", "score"],
          },
        },
        {
          schemaVersion: 1,
          id: "a3000000-0000-4000-8000-000000000016",
          kind: "practice",
          published: true,
          engine: "sqlite-wasm",
          engineVersion: "3.45.1",
          task: "Select students with score >= 80.",
          starter: "SELECT id, name FROM students;\n",
          datasetId: "demo-students-v1",
          publicChecks: [["min-score", 80]],
        },
      ],
    });

    const normalized = normalizeCatalogLessonView(catalogFixture);
    expect(normalized.lessonId).toBe(CATALOG_LESSON_UUID);
    expect(normalized.baseRef).toEqual({
      source: "catalog",
      publishedVersion: 5,
      contentFingerprint: CATALOG_FINGERPRINT,
    });

    const studentView = toStudentLessonView(normalized);
    expect(studentView.blocks.map((block) => block.kind)).toEqual([
      "text",
      "simulation",
      "practice",
    ]);
    const studentPractice = studentView.blocks[2];
    expect(studentPractice).toEqual({
      schemaVersion: 1,
      id: "a3000000-0000-4000-8000-000000000016",
      kind: "practice",
      engine: "sqlite-wasm",
      engineVersion: "3.45.1",
      task: "Select students with score >= 80.",
    });

    // Rejects legacy slug inside catalog lesson
    expect(() =>
      normalizeCatalogLessonView({
        ...catalogFixture,
        lessonId: "select",
      }),
    ).toThrow();
  });

  it("requires a projected student view and discriminates the six typed variants", () => {
    expectTypeOf<AuthorLessonViewV1>().not.toMatchTypeOf<StudentLessonViewV1>();
    expectTypeOf<AuthorLessonBlockV1>().not.toMatchTypeOf<StudentLessonBlockV1>();
    expectTypeOf<StudentLessonBlockV1["kind"]>().toEqualTypeOf<
      "text" | "video" | "simulation" | "questions" | "flashcards" | "practice"
    >();
  });

  it("maps an existing Portal managed Lesson without losing native video, module, resources or code indentation", () => {
    const mediaId = "5da1b0c3-41cc-4e79-a1b1-ab0123456789";
    const lesson: Lesson = {
      id: CATALOG_LESSON_UUID, title: "Managed", module: "M".repeat(160), body: "Read", practice: "",
      example: "    print(10)\n",
      video: { title: "Video", mediaId, source: "https://example.edu/media/lesson.webm" },
      resources: [{ title: "Notes", id: "fe190b7b-287e-4b34-83b0-00aaaabbbccc", href: "https://example.edu/notes" }],
    };
    const ref = { source: "catalog", publishedVersion: 7, contentFingerprint: CATALOG_FINGERPRINT } as const;
    const read = () => toStudentLessonView(normalizeCatalogLesson("OER-TEST", deepFreeze(lesson), ref));
    const view = read();
    expect(view).toEqual(read());
    expect(view.module).toBe(lesson.module);
    expect(view.resources).toEqual(lesson.resources);
    expect(view.blocks).toHaveLength(2);
    expect(view.blocks[0]).toMatchObject({ kind: "text", example: lesson.example });
    expect(view.blocks[1]).toMatchObject({ kind: "video", ...lesson.video });
    expect(view.blocks[1]?.id).toBe(`catalog:OER-TEST:${lesson.id}:video:${mediaId}`);
    expect(() => normalizeCatalogLesson("OER-TEST", { ...lesson, id: "lists" }, ref)).toThrow();
    expect(studentLessonViewV1Schema.safeParse({ ...view, courseCode: "OER-OTHER" }).success).toBe(false);
  });

  it("rejects wrong course, unsafe source, ambiguous video, and a forged base reference", () => {
    const lesson = studentLessons("DEMO-PYTHON")!.lessons[0]!;
    const normalize = (input: Lesson) => normalizeLegacyLesson("DEMO-PYTHON", input, TRUSTED_LEGACY_BASE_REF);
    expect(() => normalizeLegacyLesson("DEMO-SQL", lesson, TRUSTED_LEGACY_BASE_REF)).toThrow();
    expect(() => normalizeLegacyLesson("constructor", lesson, TRUSTED_LEGACY_BASE_REF)).toThrow();
    expect(() => normalize({ ...lesson, body: " " })).toThrow();
    const video = { title: "Ref", source: "https://cs50.harvard.edu", embed: "https://video.cs50.io/-abc" };
    expect(() => normalize({ ...lesson, video: { ...video, source: "cs50.harvard.edu" } })).toThrow();
    expect(() => normalize({ ...lesson, video: { ...video, mediaId: CATALOG_LESSON_UUID } })).toThrow();
    const forged = { ...TRUSTED_LEGACY_BASE_REF, hasAccess: true };
    expect(() => normalizeLegacyLesson("DEMO-PYTHON", lesson, forged)).toThrow();
  });

  it("does not allow a release to add missing base video or reuse a previous release", () => {
    const lesson = studentLessons("DEMO-SQL")!.lessons[0]!;
    const base = normalizeLegacyLesson("DEMO-SQL", lesson, TRUSTED_LEGACY_BASE_REF);
    const release = { releaseId: "a35f914c-92dc-496b-8b93-511bb3ea78d5", revision: 1 };
    const video = {
      kind: "video", id: CATALOG_LESSON_UUID, schemaVersion: 1, published: true, title: "Other",
      source: "https://example.org", embed: "https://video.cs50.io/abc",
    } as const;
    expect(() => composeLegacyReleaseLessonView(base, [video], release)).toThrow();
    const composed = composeLegacyReleaseLessonView(base, [], release);
    expect(() => composeLegacyReleaseLessonView(composed, [], { ...release, revision: 2 })).toThrow();
  });

});
