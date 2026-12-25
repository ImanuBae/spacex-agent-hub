"use client";

import React, { useId, useState, type ReactNode } from "react";
import type { StudentLessonViewV1 } from "@spacex/contracts/dist/lesson-blocks.js";
import { sectionLabel, type ReaderSection } from "../../lib/lesson-blocks-reader";
import { LessonFlashcards } from "./LessonFlashcards";
import { LessonSimulation } from "./LessonSimulation";

// One navigation for the existing course controls and verified extra sections.
// The parent keys this subtree by account, entitlement, base and release.
export function LessonBlocksReader({
  view,
  sections,
  selected,
  active,
  onSelect,
  children,
}: {
  view?: StudentLessonViewV1;
  sections: ReaderSection[];
  selected: ReaderSection;
  active: boolean;
  onSelect: (section: ReaderSection) => void;
  children?: ReactNode;
}) {
  const uid = useId();
  const [visited, setVisited] = useState<ReadonlySet<ReaderSection>>(() => new Set([selected]));
  const select = (section: ReaderSection) => {
    setVisited((previous) => new Set([...previous, selected, section]));
    onSelect(section);
  };
  const simulation = view?.blocks.find((block) => block.kind === "simulation");
  const cards = view?.blocks.find((block) => block.kind === "flashcards");
  return (
    <>
      <nav aria-label="Nội dung bài học" className="sp-lesson-tabs sp-lbr-nav">
        {sections.map((section) => (
          <button
            type="button"
            key={section}
            id={uid + "-" + section + "-button"}
            aria-pressed={section === selected}
            aria-controls={uid + "-" + section + "-panel"}
            className="sp-button sp-lbr-button"
            onClick={() => select(section)}
          >
            {sectionLabel[section]}
          </button>
        ))}
      </nav>
      {sections.map((section) => {
        const shown = selected === section;
        const mounted = shown || visited.has(section);
        return (
          <div
            key={section}
            id={uid + "-" + section + "-panel"}
            role="region"
            aria-labelledby={uid + "-" + section + "-button"}
            hidden={!shown}
            className="sp-lbr-panel"
          >
            {mounted && section === "simulation" && simulation && (
              <LessonSimulation block={simulation} active={active && shown} />
            )}
            {mounted && section === "flashcards" && cards && (
              <LessonFlashcards block={cards} active={active && shown} />
            )}
            {shown && children}
          </div>
        );
      })}
    </>
  );
}
