"use client";
import React, { useState } from "react";
import {
  studentFlashcardsBlockSchema,
  type StudentFlashcardsBlockV1,
} from "@spacex/contracts/dist/lesson-blocks.js";
import {
  createFlashcardsState,
  getFlashcardsStatusText,
  reduceFlashcards,
  type FlashcardsState,
  type FlashcardOutcome,
} from "../../lib/lesson-interactions";

function Deck({ initial, active }: { initial: FlashcardsState; active: boolean }) {
  const [state, setState] = useState(initial);
  const card = state.cards.find((item) => item.id === state.currentCardId);
  const revision = state.revision,
    cardId = state.currentCardId;
  const flip = () => {
    if (active && cardId) setState((current) => reduceFlashcards(current, { type: "flip", cardId, revision }));
  };
  const rate = (rating: FlashcardOutcome) => {
    if (active && cardId)
      setState((current) => reduceFlashcards(current, { type: "rate", cardId, revision, rating }));
  };
  const reset = () => {
    if (active) setState((current) => reduceFlashcards(current, { type: "reset", revision }));
  };
  const review = () => {
    if (active) setState((current) => reduceFlashcards(current, { type: "restartReview", revision }));
  };
  return (
    <section className="sp-p5a" aria-label="Thẻ ghi nhớ" hidden={!active}>
      <p role="status" aria-live="polite">
        {getFlashcardsStatusText(state)}
      </p>
      {card && !state.completed ? (
        <>
          <div className="sp-p5a-card">
            <strong>{state.face === "front" ? "Mặt trước" : "Mặt sau"}</strong>
            <p>{state.face === "front" ? card.front : card.back}</p>
          </div>
          <div className="sp-p5a-controls">
            {state.face === "front" ? (
              <button type="button" className="sp-button" onClick={flip}>
                Lật thẻ
              </button>
            ) : (
              <>
                <button type="button" className="sp-button" onClick={() => rate("remember")}>
                  Đã nhớ
                </button>
                <button type="button" className="sp-button" onClick={() => rate("review")}>
                  Ôn lại
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {state.queue.some((id) => state.outcomes[id] === "review") && (
            <button type="button" className="sp-button" onClick={review}>
              Ôn lại thẻ đã chọn
            </button>
          )}
        </>
      )}
      <div className="sp-p5a-controls">
        <button type="button" className="sp-button" onClick={reset}>
          Xem lại tất cả
        </button>
      </div>
    </section>
  );
}
/** Parent scope/revision key unmounts the whole component. Changes inside same scope are also reset. */
export function LessonFlashcards({ block, active }: { block: StudentFlashcardsBlockV1; active: boolean }) {
  const parsed = studentFlashcardsBlockSchema.safeParse(block);
  if (!parsed.success)
    return (
      <p role="alert" hidden={!active}>
        Không tải được thẻ ghi nhớ.
      </p>
    );
  const result = createFlashcardsState(parsed.data);
  if (!result.ok)
    return (
      <p role="alert" hidden={!active}>
        Không tải được thẻ ghi nhớ.
      </p>
    );
  return <Deck key={JSON.stringify(parsed.data)} initial={result.state} active={active} />;
}
