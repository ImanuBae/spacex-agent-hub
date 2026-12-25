import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  studentFlashcardsBlockSchema,
  studentSimulationBlockSchema,
} from "@spacex/contracts/dist/lesson-blocks.js";
import { LessonFlashcards } from "../app/student/LessonFlashcards";
import { LessonSimulation, parseBoundedNumbers } from "../app/student/LessonSimulation";
const id = (n: number) => `a1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const deck = studentFlashcardsBlockSchema.parse({
  schemaVersion: 1,
  id: id(1),
  kind: "flashcards",
  cards: [{ id: id(2), front: "Câu hỏi A", back: "Đáp án bí mật mặt sau" }],
});
const python = studentSimulationBlockSchema.parse({
  schemaVersion: 1,
  id: id(3),
  kind: "simulation",
  description: "Python",
  templateVersion: 1,
  config: { template: "python-sum-v1", numbers: [3, 5, 2] },
});
const sql = studentSimulationBlockSchema.parse({
  schemaVersion: 1,
  id: id(4),
  kind: "simulation",
  description: "SQL",
  templateVersion: 1,
  config: { template: "sql-filter-v1", datasetId: "demo-students-v1", columns: ["score", "completed"] },
});
describe("P5a rendering", () => {
  it("shows front and flip only; no back or ratings until flip", () => {
    const s = renderToStaticMarkup(<LessonFlashcards block={deck} active />);
    expect(s).toContain("Câu hỏi A");
    expect(s).toContain("Lật thẻ");
    expect(s).not.toContain("Đáp án bí mật mặt sau");
    expect(s).not.toContain("Đã nhớ</button>");
    expect(s).toContain('aria-live="polite"');
  });
  it("bounded number parser denies malformed and huge values", () => {
    expect(parseBoundedNumbers("3, -5, +2")).toEqual([3, -5, 2]);
    for (const x of ["", "1,", "1.5", "1e3", "10001", "-10001", "Infinity", Array(21).fill("1").join(",")])
      expect(parseBoundedNumbers(x)).toBeNull();
  });
  it("Python starts at step zero with text and a table and labelled controls", () => {
    const s = renderToStaticMarkup(<LessonSimulation block={python} active />);
    expect(s).toContain("Bước 0/3");
    expect(s).toContain("<table>");
    expect(s).toContain("Danh sách số nguyên");
    expect(s).toContain("Số cần thêm");
    expect(s).not.toContain("Bước 3/3");
  });
  it("SQL projects only approved columns, with NULL and boolean values and no arbitrary input", () => {
    const s = renderToStaticMarkup(<LessonSimulation block={sql} active />);
    expect(s).toContain("NULL");
    expect(s).toContain("TRUE");
    expect(s).toContain("FALSE");
    expect(s).not.toContain("STU-");
    expect(s).not.toContain("Học viên");
    expect(s).not.toContain("<textarea");
    expect(s).toContain("Cột WHERE");
    expect(s).toContain("Cột ORDER BY");
  });
  it("malformed or hidden blocks fail closed or are hidden", () => {
    const x = renderToStaticMarkup(
      <LessonSimulation block={{ ...python, unsafe: "secret" } as typeof python} active />,
    );
    expect(x).toContain('role="alert"');
    expect(x).not.toContain("secret");
    expect(renderToStaticMarkup(<LessonFlashcards block={deck} active={false} />)).toContain('hidden=""');
  });
});
