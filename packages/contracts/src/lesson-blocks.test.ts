import { describe, expect, it } from "vitest";
import { createLessonBase } from "./lesson-base.server.js";
import { studentLessons } from "./lesson-source.js";
import {
  SQL_VIDEO_ASSET, SQL_VIDEO_PATH,
  MAX_AUTHOR_BLOCKS_TOTAL_BYTES,
  MAX_PRACTICE_STARTER_BYTES,
  authorLessonViewV1Schema,
  buildLegacyBlockId,
  studentLessonViewV1Schema,
  toStudentLessonView,
  type AuthorLessonViewV1,
} from "./lesson-blocks.js";

const VALID_SHA256 = "a".repeat(64);
const MANAGED_LESSON_UUID = "550e8400-e29b-41d4-a716-446655440000";

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const entry of Object.values(value as Record<string, unknown>)) {
      deepFreeze(entry);
    }
  }
  return value;
}

function makeManagedAuthorFixture(): AuthorLessonViewV1 {
  return {
    schemaVersion: 1,
    courseCode: "CS-MANAGED-101",
    lessonId: MANAGED_LESSON_UUID,
    title: "Data Filtering & Loops",
    module: "Week 2",
    baseRef: {
      source: "catalog",
      publishedVersion: 3,
      contentFingerprint: VALID_SHA256,
    },
    releaseId: "a1000000-0000-4000-8000-000000000001",
    revision: 4,
    blocks: [
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000002",
        kind: "text",
        published: true,
        body: "  Read through the loop accumulator pattern carefully.  ",
        example: "total = sum([1, 2, 3])",
        instruction: "Try tracing each iteration before running code.",
      },
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000003",
        kind: "video",
        published: true,
        title: "Loop Walkthrough",
        source: "https://media.example.edu",
        mediaId: "a1000000-0000-4000-8000-000000000004",
        durationSeconds: 320,
        captions: [
          {
            lang: "en",
            label: "English",
            url: "https://media.example.edu/captions/en.vtt",
          },
          {
            lang: "vi",
            label: "Vietnamese",
            url: "https://media.example.edu/captions/vi.vtt",
          },
        ],
      },
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000005",
        kind: "simulation",
        published: true,
        templateVersion: 1,
        description: "Step through summing bounded integers in Python.",
        config: {
          template: "python-sum-v1",
          numbers: [1, -5, 12, 40],
        },
      },
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000006",
        kind: "questions",
        published: true,
        quizId: "a1000000-0000-4000-8000-000000000007",
        questions: [
          {
            id: "a1000000-0000-4000-8000-000000000008",
            prompt: "What does sum([2, 4, 6]) return?",
            choices: [
              { id: "a1000000-0000-4000-8000-000000000009", text: "10" },
              { id: "a1000000-0000-4000-8000-000000000010", text: "12" },
              { id: "a1000000-0000-4000-8000-000000000011", text: "246" },
            ],
            correctChoiceId: "a1000000-0000-4000-8000-000000000010",
            skill: "python.lists.sum",
            explanation: "2 + 4 + 6 equals 12.",
          },
        ],
      },
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000012",
        kind: "flashcards",
        published: true,
        cards: [
          {
            id: "a1000000-0000-4000-8000-000000000013",
            front: "What is an accumulator?",
            back: "A variable updated across loop iterations to combine results.",
          },
        ],
      },
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000014",
        kind: "practice",
        published: true,
        engine: "monty-python",
        engineVersion: "0.4.2",
        task: "Return the sum of positive integers in nums.",
        starter: "def sum_positive(nums):\n    return 0\n",
        datasetId: "demo-csv-dang-ky-v1",
        publicChecks: [
          ["case-1", 1, 2, 3, true, null],
          ["case-2", -1, 0, 5, false, null],
        ],
      },
    ],
    resources: [
      {
        id: "a1000000-0000-4000-8000-000000000015",
        title: "Python Built-in Functions",
        href: "https://docs.python.org/3/library/functions.html",
      },
    ],
    download: {
      name: "sample-data.csv",
      content: "id,value\n1,10\n2,20\n",
    },
  };
}

describe("lesson-blocks contracts", () => {
  it("accepts all six block kinds, sql-filter-v1, embed video, sqlite-wasm practice, and empty blocks", () => {
    const managed = authorLessonViewV1Schema.parse(makeManagedAuthorFixture());
    expect(managed.blocks).toHaveLength(6);
    expect(managed.blocks[0]?.kind).toBe("text");
    if (managed.blocks[0]?.kind === "text") {
      expect(managed.blocks[0].body).toBe(
        "Read through the loop accumulator pattern carefully.",
      );
    }

    const sqlAndEmbed = authorLessonViewV1Schema.parse({
      schemaVersion: 1,
      courseCode: "CS-SQL-201",
      lessonId: MANAGED_LESSON_UUID,
      title: "SQL Filtering",
      baseRef: {
        source: "catalog",
        publishedVersion: 1,
        contentFingerprint: VALID_SHA256,
      },
      blocks: [
        {
          schemaVersion: 1,
          id: "a1000000-0000-4000-8000-000000000016",
          kind: "video",
          published: true,
          title: "CS50 SQL Lecture",
          source: "https://cs50.harvard.edu",
          embed: "https://video.cs50.io/abc123-def456",
        },
        {
          schemaVersion: 1,
          id: "a1000000-0000-4000-8000-000000000017",
          kind: "simulation",
          published: true,
          templateVersion: 1,
          description: "Filter order records by status and amount.",
          config: {
            template: "sql-filter-v1",
            datasetId: "demo-orders-v1",
            columns: ["id", "customer", "amount"],
          },
        },
        {
          schemaVersion: 1,
          id: "a1000000-0000-4000-8000-000000000018",
          kind: "practice",
          published: true,
          engine: "sqlite-wasm",
          engineVersion: "3.45.1",
          task: "Select paid orders over 100.",
          starter: "SELECT id, amount FROM orders;\n",
          datasetId: "demo-orders-v1",
          publicChecks: [["expected-count", 3]],
        },
      ],
    });
    expect(sqlAndEmbed.blocks).toHaveLength(3);

    const emptyLesson = authorLessonViewV1Schema.parse({
      schemaVersion: 1,
      courseCode: "DEMO-SQL",
      lessonId: "select",
      title: "Empty Lesson",
      baseRef: {
        source: "legacy",
        version: 1,
        contentFingerprint: VALID_SHA256,
      },
      blocks: [],
    });
    expect(emptyLesson.blocks).toEqual([]);
  });

  it("rejects unknown extra fields at top level, baseRef, blocks, and nested structures", () => {
    const base = makeManagedAuthorFixture();

    expect(
      authorLessonViewV1Schema.safeParse({
        ...base,
        unexpectedTopLevel: true,
      }).success,
    ).toBe(false);

    expect(
      authorLessonViewV1Schema.safeParse({
        ...base,
        baseRef: {
          ...base.baseRef,
          verifiedPublished: true,
        },
      }).success,
    ).toBe(false);

    const practiceWithHiddenTest = structuredClone(base);
    const practiceBlock = practiceWithHiddenTest.blocks[5];
    expect(practiceBlock?.kind).toBe("practice");
    (practiceBlock as Record<string, unknown>).hiddenTests = ["assert 1 == 1"];
    expect(authorLessonViewV1Schema.safeParse(practiceWithHiddenTest).success).toBe(
      false,
    );

    const simWithHtml = structuredClone(base);
    const simBlock = simWithHtml.blocks[2];
    expect(simBlock?.kind).toBe("simulation");
    (simBlock as Record<string, unknown>).html = "<div>unsafe</div>";
    expect(authorLessonViewV1Schema.safeParse(simWithHtml).success).toBe(false);

    const resourceWithExtra = structuredClone(base);
    if (resourceWithExtra.resources?.[0]) {
      (resourceWithExtra.resources[0] as Record<string, unknown>).target = "_blank";
    }
    expect(authorLessonViewV1Schema.safeParse(resourceWithExtra).success).toBe(false);
  });

  it("rejects duplicate IDs, duplicate kinds, out-of-order blocks, and duplicate nested IDs", () => {
    const base = makeManagedAuthorFixture();

    const duplicateBlockKind = structuredClone(base);
    duplicateBlockKind.blocks = [
      duplicateBlockKind.blocks[0]!,
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000019",
        kind: "text",
        published: true,
        body: "Second text block is forbidden.",
      },
    ];
    expect(authorLessonViewV1Schema.safeParse(duplicateBlockKind).success).toBe(false);

    const duplicateBlockId = structuredClone(base);
    duplicateBlockId.blocks[1]!.id = duplicateBlockId.blocks[0]!.id;
    expect(authorLessonViewV1Schema.safeParse(duplicateBlockId).success).toBe(false);

    const outOfOrder = structuredClone(base);
    outOfOrder.blocks = [outOfOrder.blocks[1]!, outOfOrder.blocks[0]!];
    expect(authorLessonViewV1Schema.safeParse(outOfOrder).success).toBe(false);

    const duplicateChoiceId = structuredClone(base);
    const qBlock = duplicateChoiceId.blocks[3];
    if (qBlock?.kind === "questions") {
      qBlock.questions[0]!.choices[1]!.id = "a1000000-0000-4000-8000-000000000009";
    }
    expect(authorLessonViewV1Schema.safeParse(duplicateChoiceId).success).toBe(false);

    const duplicateQuestionId = structuredClone(base);
    const qBlock2 = duplicateQuestionId.blocks[3];
    if (qBlock2?.kind === "questions") {
      qBlock2.questions.push(structuredClone(qBlock2.questions[0]!));
    }
    expect(authorLessonViewV1Schema.safeParse(duplicateQuestionId).success).toBe(false);

    const duplicateFlashcardId = structuredClone(base);
    const fcBlock = duplicateFlashcardId.blocks[4];
    if (fcBlock?.kind === "flashcards") {
      fcBlock.cards.push({ id: "a1000000-0000-4000-8000-000000000013", front: "Dup", back: "Dup" });
    }
    expect(authorLessonViewV1Schema.safeParse(duplicateFlashcardId).success).toBe(false);

    const duplicateCaptionLang = structuredClone(base);
    const vBlock = duplicateCaptionLang.blocks[1];
    if (vBlock?.kind === "video" && vBlock.captions) {
      vBlock.captions[1]!.lang = "en";
    }
    expect(authorLessonViewV1Schema.safeParse(duplicateCaptionLang).success).toBe(false);

    const duplicateResourceId = structuredClone(base);
    duplicateResourceId.resources?.push({
      id: "a1000000-0000-4000-8000-000000000015",
      title: "Duplicate Resource",
      href: "https://docs.python.org/3/",
    });
    expect(authorLessonViewV1Schema.safeParse(duplicateResourceId).success).toBe(false);
  });

  it("enforces legacy/catalog scope cross-checks, dataset checks, and deterministic legacy IDs", () => {
    const validLegacy = authorLessonViewV1Schema.safeParse({
      schemaVersion: 1,
      courseCode: "DEMO-PYTHON",
      lessonId: "lists",
      title: "Lists",
      baseRef: {
        source: "legacy",
        version: 1,
        contentFingerprint: VALID_SHA256,
      },
      blocks: [
        {
          schemaVersion: 1,
          id: buildLegacyBlockId({
            courseCode: "DEMO-PYTHON",
            lessonId: "lists",
            kind: "text",
          }),
          kind: "text",
          published: true,
          body: "Python lists store ordered items.",
        },
      ],
    });
    expect(validLegacy.success).toBe(true);

    // Cross-course slug mismatch
    expect(
      authorLessonViewV1Schema.safeParse({
        schemaVersion: 1,
        courseCode: "DEMO-PYTHON",
        lessonId: "select",
        title: "Wrong Course",
        baseRef: {
          source: "legacy",
          version: 1,
          contentFingerprint: VALID_SHA256,
        },
        blocks: [],
      }).success,
    ).toBe(false);

    // Catalog requires valid UUID, rejects legacy slug
    expect(
      authorLessonViewV1Schema.safeParse({
        schemaVersion: 1,
        courseCode: "DEMO-PYTHON",
        lessonId: "lists",
        title: "Slug in Catalog",
        baseRef: {
          source: "catalog",
          publishedVersion: 1,
          contentFingerprint: VALID_SHA256,
        },
        blocks: [],
      }).success,
    ).toBe(false);

    // Legacy block ID cannot belong to another lesson or catalog lesson
    expect(
      authorLessonViewV1Schema.safeParse({
        schemaVersion: 1,
        courseCode: "DEMO-PYTHON",
        lessonId: "loops",
        title: "Mismatched Block Scope",
        baseRef: {
          source: "legacy",
          version: 1,
          contentFingerprint: VALID_SHA256,
        },
        blocks: [
          {
            schemaVersion: 1,
            id: "legacy:DEMO-PYTHON:lists:text",
            kind: "text",
            published: true,
            body: "Copied from lists.",
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      authorLessonViewV1Schema.safeParse({
        schemaVersion: 1,
        courseCode: "CS-MANAGED-101",
        lessonId: MANAGED_LESSON_UUID,
        title: "Legacy Block ID in Catalog",
        baseRef: {
          source: "catalog",
          publishedVersion: 1,
          contentFingerprint: VALID_SHA256,
        },
        blocks: [
          {
            schemaVersion: 1,
            id: "legacy:DEMO-PYTHON:lists:text",
            kind: "text",
            published: true,
            body: "Not allowed in catalog.",
          },
        ],
      }).success,
    ).toBe(false);

    // SQL simulation column must belong to declared dataset
    const badSqlSim = makeManagedAuthorFixture();
    badSqlSim.blocks = [
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000020",
        kind: "simulation",
        published: true,
        templateVersion: 1,
        description: "Invalid column for dataset.",
        config: {
          template: "sql-filter-v1",
          datasetId: "demo-orders-v1",
          columns: ["id", "cohort"],
        },
      },
    ];
    expect(authorLessonViewV1Schema.safeParse(badSqlSim).success).toBe(false);

    // Practice dataset must match engine
    const badPracticeDataset = makeManagedAuthorFixture();
    const pBlock = badPracticeDataset.blocks[5];
    if (pBlock?.kind === "practice") {
      pBlock.datasetId = "demo-orders-v1";
    }
    expect(authorLessonViewV1Schema.safeParse(badPracticeDataset).success).toBe(
      false,
    );
  });

  it("enforces strict URLs, finite numbers, simulation safety, correctChoiceId, and UTF-8 byte limits", () => {
    const base = makeManagedAuthorFixture();

    // Non-finite numeric in publicChecks
    const nonFinite = structuredClone(base);
    const pBlock = nonFinite.blocks[5];
    if (pBlock?.kind === "practice") {
      pBlock.publicChecks = [[Number.POSITIVE_INFINITY]];
    }
    expect(authorLessonViewV1Schema.safeParse(nonFinite).success).toBe(false);

    // Practice starter > 8 KiB UTF-8 using multi-byte characters
    const oversizeStarter = structuredClone(base);
    const pBlock2 = oversizeStarter.blocks[5];
    if (pBlock2?.kind === "practice") {
      pBlock2.starter = "ế".repeat(Math.ceil(MAX_PRACTICE_STARTER_BYTES / 3) + 1);
    }
    expect(authorLessonViewV1Schema.safeParse(oversizeStarter).success).toBe(false);

    // Author block total > 48 KiB UTF-8
    const oversizeTotal = authorLessonViewV1Schema.safeParse({
      schemaVersion: 1,
      courseCode: "CS-MANAGED-101",
      lessonId: MANAGED_LESSON_UUID,
      title: "Oversized Lesson",
      baseRef: {
        source: "catalog",
        publishedVersion: 1,
        contentFingerprint: VALID_SHA256,
      },
      blocks: [
        {
          schemaVersion: 1,
          id: "a1000000-0000-4000-8000-000000000021",
          kind: "text",
          published: true,
          body: "ế".repeat(8000),
          example: "ế".repeat(8000),
          instruction: "ế".repeat(4000),
        },
      ],
    });
    expect(MAX_AUTHOR_BLOCKS_TOTAL_BYTES).toBe(49_152);
    expect(oversizeTotal.success).toBe(false);

    // Video embed security checks
    for (const badEmbed of [
      "http://video.cs50.io/abc123",
      "https://evil.video.cs50.io/abc123",
      "https://user:pass@video.cs50.io/abc123",
      "https://@video.cs50.io/abc123",
      "https://video.cs50.io:8443/abc123",
      "https://video.cs50.io/",
      "https://video.cs50.io/safe/../escape",
      "https://video.cs50.io/%2e%2e/escape",
    ]) {
      const badVideo = structuredClone(base);
      badVideo.blocks = [
        {
          schemaVersion: 1,
          id: "a1000000-0000-4000-8000-000000000022",
          kind: "video",
          published: true,
          title: "Bad Embed",
          source: "https://cs50.harvard.edu",
          embed: badEmbed,
        },
      ];
      expect(authorLessonViewV1Schema.safeParse(badVideo).success).toBe(false);
    }

    // Video specifying both mediaId and embed fails
    const bothMediaAndEmbed = structuredClone(base);
    bothMediaAndEmbed.blocks = [
      {
        schemaVersion: 1,
        id: "a1000000-0000-4000-8000-000000000023",
        kind: "video",
        published: true,
        title: "Both",
        source: "https://cs50.harvard.edu",
        mediaId: "a1000000-0000-4000-8000-000000000024",
        embed: "https://video.cs50.io/abc123",
      },
    ];
    expect(authorLessonViewV1Schema.safeParse(bothMediaAndEmbed).success).toBe(
      false,
    );

    // Simulation description rejects HTML/SVG/URL
    const badSimDesc = structuredClone(base);
    if (badSimDesc.blocks[2]?.kind === "simulation") {
      badSimDesc.blocks[2].description = "<svg onload=alert(1)>Sum numbers";
    }
    expect(authorLessonViewV1Schema.safeParse(badSimDesc).success).toBe(false);

    // Invalid correctChoiceId
    const badAnswerRef = structuredClone(base);
    if (badAnswerRef.blocks[3]?.kind === "questions") {
      badAnswerRef.blocks[3].questions[0]!.correctChoiceId = "a1000000-0000-4000-8000-000000000025";
    }
    expect(authorLessonViewV1Schema.safeParse(badAnswerRef).success).toBe(false);
  });

  it("prevents answer, grading, starter, dataset, check, and draft leaks and never mutates input", () => {
    const authorFixture = makeManagedAuthorFixture();
    authorFixture.blocks[2]!.published = false; // draft simulation
    authorFixture.blocks[4]!.published = false; // draft flashcards

    const snapshotBefore = structuredClone(authorFixture);
    deepFreeze(authorFixture);

    const studentView = toStudentLessonView(authorFixture);

    // Input was untouched
    expect(authorFixture).toEqual(snapshotBefore);

    // Draft blocks filtered out
    expect(studentView.blocks.map((b) => b.kind)).toEqual([
      "text",
      "video",
      "questions",
      "practice",
    ]);

    // No published flag on any student block
    for (const block of studentView.blocks) {
      expect("published" in block).toBe(false);
    }

    // Questions omit correctChoiceId, skill, explanation
    const studentQuestions = studentView.blocks.find((b) => b.kind === "questions");
    expect(studentQuestions?.kind).toBe("questions");
    if (studentQuestions?.kind === "questions") {
      const q0 = studentQuestions.questions[0]!;
      expect("correctChoiceId" in q0).toBe(false);
      expect("skill" in q0).toBe(false);
      expect("explanation" in q0).toBe(false);
      expect(q0.choices).toHaveLength(3);
    }

    // Practice contains only metadata: engine, engineVersion, task
    const studentPractice = studentView.blocks.find((b) => b.kind === "practice");
    expect(studentPractice).toEqual({
      schemaVersion: 1,
      id: "a1000000-0000-4000-8000-000000000014",
      kind: "practice",
      engine: "monty-python",
      engineVersion: "0.4.2",
      task: "Return the sum of positive integers in nums.",
    });

    // Strict student schema rejects leaked fields directly
    const leakedStudentQuestions = structuredClone(studentView);
    const leakedQBlock = leakedStudentQuestions.blocks.find(
      (b) => b.kind === "questions",
    );
    if (leakedQBlock?.kind === "questions") {
      (leakedQBlock.questions[0] as Record<string, unknown>).correctChoiceId =
        "a1000000-0000-4000-8000-000000000010";
    }
    expect(studentLessonViewV1Schema.safeParse(leakedStudentQuestions).success).toBe(
      false,
    );

    const leakedStudentPractice = structuredClone(studentView);
    const leakedPBlock = leakedStudentPractice.blocks.find(
      (b) => b.kind === "practice",
    );
    if (leakedPBlock?.kind === "practice") {
      (leakedPBlock as Record<string, unknown>).starter = "print(1)";
    }
    expect(studentLessonViewV1Schema.safeParse(leakedStudentPractice).success).toBe(
      false,
    );

    // All-draft lesson projects to empty blocks array
    const allDraft = makeManagedAuthorFixture();
    for (const block of allDraft.blocks) {
      block.published = false;
    }
    expect(toStudentLessonView(allDraft).blocks).toEqual([]);
  });

  it("accepts each kind alone or missing and projects only the specified keys", () => {
    const fixture = makeManagedAuthorFixture();
    for (const block of fixture.blocks) {
      const single = toStudentLessonView({ ...fixture, blocks: [block] });
      expect(single.blocks.map(item => item.kind)).toEqual([block.kind]);
      const rest = fixture.blocks.filter(item => item.kind !== block.kind);
      expect(toStudentLessonView({ ...fixture, blocks: rest }).blocks).toHaveLength(5);
    }
    const dto = toStudentLessonView(fixture);
    const serialized = JSON.stringify(dto);
    for (const secret of ["correctChoiceId", "skill", "explanation", "python.lists.sum",
      "2 + 4 + 6 equals 12.", "def sum_positive", "case-1", "demo-csv-dang-ky-v1", "publicChecks", "starter"]) {
      expect(serialized).not.toContain(secret);
    }
    const q = dto.blocks.find(block => block.kind === "questions")!;
    expect(Object.keys(q.questions[0]!).sort()).toEqual(["choices", "id", "prompt"]);
    for (const key of ["correctChoiceId", "answer", "skill", "explanation", "hint", "rubric"]) {
      const questions = [{ ...q.questions[0], [key]: "private" }];
      expect(studentLessonViewV1Schema.safeParse({ ...dto, blocks: [{ ...q, questions }] }).success).toBe(false);
    }
    const p = dto.blocks.find(block => block.kind === "practice")!;
    for (const key of ["starter", "datasetId", "publicChecks", "hiddenTests", "published"]) {
      expect(studentLessonViewV1Schema.safeParse({ ...dto, blocks: [{ ...p, [key]: [] }] }).success).toBe(false);
    }
  });

  it("rejects invalid or reused IDs, duplicate labels and partial releases", () => {
    const view = makeManagedAuthorFixture();
    for (const update of [{ revision: undefined }, { releaseId: undefined }, { releaseId: "bad" },
      { schemaVersion: 2 }, { blocks: [{ ...view.blocks[0], kind: "unknown" }] },
      { blocks: [{ ...view.blocks[2], id: "legacy:DEMO-SQL:select:simulation" }] },
      { blocks: [{ ...view.blocks[1], mediaId: "not-uuid" }] },
      { blocks: [{ ...view.blocks[1], mediaId: undefined }] },
      { resources: [{ title: "A", href: "https://example.org" }, { title: "B", href: "https://example.org" }] },
    ]) expect(authorLessonViewV1Schema.safeParse({ ...view, ...update }).success).toBe(false);
    const quiz = view.blocks.find(block => block.kind === "questions")!;
    const question = quiz.questions[0]!;
    const repeated = { ...question, id: "12345678-1111-4222-8333-111111111111" };
    quiz.questions.push(repeated);
    expect(authorLessonViewV1Schema.safeParse(view).success).toBe(false);
    quiz.questions.pop();
    question.choices[0]!.text = "  " + question.choices[1]!.text;
    expect(authorLessonViewV1Schema.safeParse(view).success).toBe(false);
    question.choices[0]!.text = "unique";
    question.id = view.blocks[0]!.id.toUpperCase();
    expect(authorLessonViewV1Schema.safeParse(view).success).toBe(false);
  });

  it("rejects invalid input without echoing private answer material in a projection error", () => {
    const view = makeManagedAuthorFixture();
    const quiz = view.blocks.find(block => block.kind === "questions")!;
    quiz.questions[0]!.correctChoiceId = "private-grading-data";
    expect(() => toStudentLessonView(view)).toThrow(/^Invalid author lesson view$/);
  });

  it("rejects ambiguous embed hosts, credentials, hidden path changes and non-CSV downloads", () => {
    const view = makeManagedAuthorFixture();
    const video = view.blocks.find(block => block.kind === "video")!;
    const valid = (block: unknown) => authorLessonViewV1Schema.safeParse({ ...view, blocks: [block] }).success;
    for (const source of ["https://@example.org", "https:///example.org", "https://a:b@example.org",
      "https://example.org\\path", "https://example.org/\nfile", "data:text/plain,hello", "//example.org"]) {
      expect(valid({ ...video, source })).toBe(false);
    }
    for (const embed of ["https://%76ideo.cs50.io/id", "https://video.cs50.io/./id",
      "https://video.cs50.io:443/id", "https://video.cs50.io/id?url=https://example.org",
      "https://video.cs50.io.evil.test/id", "https://video.cs50.io/id#fragment"]) {
      expect(valid({ ...video, mediaId: undefined, embed })).toBe(false);
    }
    for (const name of ["../sheet.csv", "file.csv.exe", "file.html"]) {
      expect(authorLessonViewV1Schema.safeParse({ ...view, download: { name, content: "x" } }).success).toBe(false);
    }
  });

});

it("permits only the exact protected SQL video and keeps legacy, HTTPS media and embeds distinct", () => {
  const lesson=studentLessons("DEMO-SQL")!.lessons.find(item=>item.id==="select")!;
  const old=createLessonBase("DEMO-SQL",lesson,{source:"legacy"});
  const enabled=createLessonBase("DEMO-SQL",lesson,{source:"legacy"},true);
  expect(old.baseRef).not.toEqual(enabled.baseRef);
  expect(createLessonBase("DEMO-SQL",lesson,{source:"legacy"},false)).toEqual(old);
  expect(old.baseSnapshot.blocks.map(b=>b.kind)).toEqual(["text"]);
  expect(lesson.video).toBeUndefined();
  const block=enabled.baseSnapshot.blocks.find(b=>b.kind==="video")!;
  expect(block.protectedAsset).toEqual(SQL_VIDEO_ASSET);
  const student=toStudentLessonView(enabled.baseSnapshot);
  const projected=student.blocks.find(b=>b.kind==="video")!;
  expect(projected.source).toBe(SQL_VIDEO_PATH);
  expect(projected).not.toHaveProperty("mediaId");
  expect(projected).not.toHaveProperty("embed");
  for (const patch of [
    {source:"https://example.test/sql.mp4"}, {source:SQL_VIDEO_PATH+"?key=other"},
    {embed:"https://video.cs50.io/abc"}, {mediaId:MANAGED_LESSON_UUID}, {protectedAsset:undefined},
    {id:MANAGED_LESSON_UUID}, {durationSeconds:39},
    ...[{size:1},{version:2},{sha256:VALID_SHA256},{key:"other"},{file:"alternate.mp4"}].map(change=>({protectedAsset:{...SQL_VIDEO_ASSET,...change}}))
  ]) {
    expect(authorLessonViewV1Schema.safeParse({...enabled.baseSnapshot,blocks:[{...block,...patch}]}).success).toBe(false);
    expect(studentLessonViewV1Schema.safeParse({...student,blocks:[{...projected,...patch}]}).success).toBe(false);
  }
  expect(studentLessonViewV1Schema.safeParse({...student,lessonId:"join"}).success).toBe(false);
  expect(studentLessonViewV1Schema.safeParse({...makeManagedAuthorFixture(),blocks:[projected]}).success).toBe(false);
});
