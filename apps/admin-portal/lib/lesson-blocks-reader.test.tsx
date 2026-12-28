import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { studentLessonViewV1Schema, toStudentLessonView } from "@spacex/contracts/dist/lesson-blocks.js";
import { LessonBlocksReader } from "../app/student/LessonBlocksReader";
import { availableSections, buildLessonViewKey, lessonFromView, resolveReaderMode } from "./lesson-blocks-reader";

const id = (n: number) => `a1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rawFixture = () => ({
  schemaVersion: 1,
  courseCode: "CS-MANAGED-101",
  lessonId: id(1),
  title: "Bài học dữ liệu",
  baseRef: { source: "catalog", publishedVersion: 3, contentFingerprint: "a".repeat(64) },
  releaseId: id(2),
  revision: 4,
  blocks: [
    {
      schemaVersion: 1,
      id: id(3),
      kind: "practice",
      engine: "monty-python",
      engineVersion: "0.4.2",
      task: "Thực hành tổng số",
    },
    { schemaVersion: 1, id: id(4), kind: "flashcards", cards: [{ id: id(5), front: "Q", back: "A" }] },
    {
      schemaVersion: 1,
      id: id(6),
      kind: "questions",
      quizId: id(7),
      questions: [
        {
          id: id(8),
          prompt: "Chọn số",
          choices: [
            { id: id(9), text: "1" },
            { id: id(10), text: "2" },
          ],
        },
      ],
    },
    {
      schemaVersion: 1,
      id: id(11),
      kind: "simulation",
      templateVersion: 1,
      description: "Tổng Python",
      config: { template: "python-sum-v1", numbers: [3, 5, 2] },
    },
    {
      schemaVersion: 1,
      id: id(12),
      kind: "video",
      title: "Video",
      source: "https://media.example.edu/video",
      mediaId: id(13),
    },
    {
      schemaVersion: 1,
      id: id(14),
      kind: "text",
      body: "Nội dung <script>doNotRun()</script>",
      example: "print(123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890)",
      instruction: "Luyện tập",
    },
  ].reverse(),
  resources: [{ id: id(15), title: "Tài liệu Python", href: "https://docs.example.edu" }],
  download: { name: "sample.csv", content: "id,value\n1,10\n" },
});
const makeView = () => studentLessonViewV1Schema.parse(rawFixture());
const now = 1800000000000;
const scope = "account-A|class-entitlement-1";
const target = { accountId: id(16), courseCode: "CS-MANAGED-101", lessonId: id(1) };
const selection = { scope: "enrollment" as const, enrollmentId: id(17) };
const success = () => ({
  data: { kind: "lesson", selection, lesson: makeView(), validUntil: new Date(now + 60000).toISOString() },
});

describe("Student lesson response and scope", () => {
  it("validates all six kinds without mounting unavailable actions", () => {
    expect(makeView().blocks).toHaveLength(6);
    const result = resolveReaderMode(200, success(), target, now);
    expect(result.kind).toBe("ready");
    if (result.kind !== "ready") throw new Error("missing view");
    const lesson = lessonFromView(result.view);
    expect(availableSections(lesson, result.view, true)).toEqual([
      "text",
      "video",
      "simulation",
      "flashcards",
      "resources",
      "quiz",
      "notes",
    ]);
    expect(availableSections(lesson, undefined, false)).toEqual(["text", "video", "resources", "notes"]);
    expect(lesson.practice).toBe("Luyện tập");
    expect(lesson.download?.name).toBe("sample.csv");
    expect(lesson.resources?.[0].title).toBe("Tài liệu Python");
    expect(lesson.video).toHaveProperty("mediaId", id(13));
  });
  it("requires a release, the corresponding block and explicit server capabilities", () => {
    const view = makeView(), lesson = lessonFromView(view);
    const actions = { grade: true, practice: false };
    const read = resolveReaderMode(200, {data: {...success().data, actions}}, target, now);
    expect(read.kind === "ready" && read.actions).toEqual(actions);
    expect(availableSections(lesson, view, false, actions)).toContain("questions");
    expect(availableSections(lesson, view, false, actions)).not.toContain("practice");
    expect(availableSections(lesson, view, false, {grade:false,practice:true})).toContain("practice");
    expect(availableSections(lesson, {...view, releaseId:undefined, revision:undefined}, false, actions)).not.toContain("questions");
    expect(availableSections(lesson, {...view, blocks:[]}, false, actions)).not.toContain("questions");
    expect(resolveReaderMode(200, {data: {...success().data, actions:{...actions,runner:true}}}, target, now).kind).toBe("error");
  });
  it("keys exact content fingerprint, version, account/entitlement scope, release and revision", () => {
    const view = makeView(),
      key = buildLessonViewKey(view, scope);
    const update = (x: object) => studentLessonViewV1Schema.parse({ ...rawFixture(), ...x });
    for (const changed of [
      update({ baseRef: { source: "catalog", publishedVersion: 3, contentFingerprint: "b".repeat(64) } }),
      update({ baseRef: { source: "catalog", publishedVersion: 4, contentFingerprint: "a".repeat(64) } }),
      update({ releaseId: "a1000000-0000-4000-8000-000000000099" }),
      update({ revision: 5 }),
    ])
      expect(buildLessonViewKey(changed, scope)).not.toBe(key);
    expect(buildLessonViewKey(view, "account-B|class-entitlement-1")).not.toBe(key);
    expect(buildLessonViewKey(view, "account-A|class-entitlement-2")).not.toBe(key);
    expect(() => buildLessonViewKey(view, "")).toThrow();
  });

  it("rejects author-only fields, unknown versions, mismatched identity and duplicate kinds", () => {
    const view = makeView();
    const injected = view.blocks.map((block) =>
      block.kind === "questions" ? { ...block, correctChoiceId: id(8) } : block,
    );
    for (const extra of [
      { authorId: id(2) },
      { schemaVersion: 2 },
      { blocks: injected },
      { blocks: [view.blocks[0], view.blocks[0]] },
    ]) {
      expect(
        resolveReaderMode(200, { data: { ...success().data, lesson: { ...view, ...extra } } }, target, now).kind,
      ).toBe("error");
    }
    for (const extra of [
      { accountId: "" },
      { courseCode: "OTHER" },
      { lessonId: id(20) },
      { selection: { scope: "manual" as const } },
      { selection: { ...selection, enrollmentId: id(18) } },
    ]) {
      expect(resolveReaderMode(200, success(), { ...target, ...extra }, now).kind).toBe("error");
    }
  });
  it("requires the exact feature-off code and never downgrades a selected entitlement", () => {
    const disabled = { error: { code: "LESSON_READ_DISABLED" } };
    expect(resolveReaderMode(404, disabled, target, now).kind).toBe("disabled");
    expect(resolveReaderMode(404, disabled, { ...target, selection }, now).kind).toBe("missing");
    expect(resolveReaderMode(404, { error: { code: "NOT_FOUND" } }, target, now).kind).toBe("missing");
    for (const status of [401, 403]) expect(resolveReaderMode(status, disabled, target, now).kind).toBe("denied");
    for (const status of [409, 503]) expect(resolveReaderMode(status, disabled, target, now).kind).toBe("error");
  });
  it("rejects expired and overlong responses", () => {
    for (const clock of [now - 1, now + 60000, NaN]) {
      expect(resolveReaderMode(200, success(), target, clock).kind).toBe("error");
    }
  });
  it("never selects automatically from a truncated choice and rejects duplicated choices", () => {
    const data = { kind: "choose", choices: [selection], truncated: true };
    expect(resolveReaderMode(200, { data }, target, now)).toEqual(data);
    expect(resolveReaderMode(200, { data }, { ...target, selection }, now).kind).toBe("error");
    expect(resolveReaderMode(200, { data: { ...data, choices: [selection, selection] } }, target, now).kind).toBe(
      "error",
    );
  });
  it("renders a single native navigation with labelled regions and escaped content", () => {
    const view = makeView();
    const lesson = lessonFromView(view);
    const html = renderToStaticMarkup(
      <LessonBlocksReader
        sections={availableSections(lesson, view, true)}
        selected="text"
        view={view}
        active
        onSelect={() => {}}
      >
        <p>{lesson.body}</p>
      </LessonBlocksReader>,
    );
    expect(html.match(/<nav/g)).toHaveLength(1);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("aria-controls=");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toMatch(/Lật thẻ|Bước tiếp|Thực hành tổng số|Chọn số/);
  });
  it("preserves video-only and resource-only lessons without creating content", () => {
    const raw = rawFixture();
    const video = studentLessonViewV1Schema.parse({
      ...raw,
      blocks: raw.blocks.filter((b) => b.kind === "video"),
    });
    expect(availableSections(lessonFromView(video), video, false)).toEqual(["video", "resources", "notes"]);
    const empty = studentLessonViewV1Schema.parse({ ...raw, blocks: [] });
    expect(availableSections(lessonFromView(empty), empty, false)).toEqual(["resources", "notes"]);
  });
});

it("keeps a protected SQL video out of the managed checkpoint branch",()=>{
  const lesson=studentLessons("DEMO-SQL")!.lessons.find(item=>item.id==="select")!;
  const original=lessonFromView(toStudentLessonView(createLessonBase("DEMO-SQL",lesson,{source:"legacy"}).baseSnapshot));
  expect(original.video).toBeUndefined();
  const view=toStudentLessonView(createLessonBase("DEMO-SQL",lesson,{source:"legacy"},true).baseSnapshot);
  const mapped=lessonFromView(view);
  expect(mapped.video).toHaveProperty("protectedAsset");
  expect(mapped.video).not.toHaveProperty("mediaId");
  expect(mapped.video).not.toHaveProperty("embed");
  expect(availableSections(mapped,view,false)).toContain("video");
});
