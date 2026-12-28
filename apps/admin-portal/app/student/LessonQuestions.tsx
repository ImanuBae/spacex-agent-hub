"use client";
import React, { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { StudentQuestionsBlockV1 } from "@spacex/contracts/dist/lesson-blocks.js";
import { z } from "zod";
import {
  validateStudent,
  initial,
  select,
  complete,
  prepare,
  begin,
  failure,
  accept,
  type Scope,
  type Selection,
} from "../../lib/lesson-questions-state";
import { submitLessonGrade, type Submit } from "../../lib/lesson-grade-client";
export type LessonQuestionsProps = {
  block: unknown;
  scope: unknown;
  selection: unknown;
  accountId: string;
  onDenied: () => void;
  onStale: () => void;
  authorized: boolean;
  active?: boolean;
  validUntil: string;
  onSubmit?: Submit;
  createKey?: () => string;
};
const fresh = (expiry: number) => Number.isFinite(expiry) && expiry > Date.now();
const secureKey = () => crypto.randomUUID();
export function LessonQuestions(props: LessonQuestionsProps) {
  const parsed = validateStudent(props.block, props.scope, props.selection);
  const expiry = z.iso.datetime().safeParse(props.validUntil).success ? Date.parse(props.validUntil) : NaN;
  // Parent controls hard expiry and remounts on account, selection or release change.
  // UI authorization is only visibility; the BFF re-verifies real access for each grade.
  if (props.authorized !== true || !props.accountId || !parsed || !fresh(expiry)) return null;

  return (
    <ScopedQuestions
      accountId={props.accountId}
      onDenied={props.onDenied}
      onStale={props.onStale}
      {...parsed}
      validUntil={expiry}
      active={props.active !== false}
      onSubmit={props.onSubmit ?? submitLessonGrade}
      createKey={props.createKey ?? secureKey}
    />
  );
}
function ScopedQuestions({
  accountId,
  onDenied,
  onStale,
  block,
  scope,
  selection,
  active,
  validUntil,
  onSubmit,
  createKey,
}: Pick<LessonQuestionsProps, "accountId" | "onDenied" | "onStale"> & {
  block: StudentQuestionsBlockV1;
  scope: Scope;
  selection: Selection;
  active: boolean;
  validUntil: number;
  onSubmit: Submit;
  createKey: () => string;
}) {
  const prefix = useId(),
    [state, setState] = useState(initial);
  const seq = useRef(0),
    flightRef = useRef<AbortController | null>(null),
    expiryRef = useRef(validUntil);
  useEffect(() => {
    expiryRef.current = validUntil;
  }, [validUntil]);
  useEffect(
    () => () => {
      flightRef.current?.abort();
      flightRef.current = null;
    },
    [],
  );
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!active || document.hidden || flightRef.current || Date.now() >= expiryRef.current) return;
    let attempt;
    try {
      attempt = prepare(block, scope, selection, state, createKey);
    } catch {
      setState((s) => ({ ...s, error: true }));
      return;
    }
    if (!attempt) return;
    const controller = new AbortController(),
      flight = ++seq.current;
    flightRef.current = controller;
    setState((s) => begin(s, attempt, flight));
    try {
      const outcome = await onSubmit(
        { accountId, request: attempt.request, idempotencyKey: attempt.key },
        controller.signal,
      );
      if (controller.signal.aborted || flightRef.current !== controller || Date.now() >= expiryRef.current) return;
      if (outcome.kind === "denied") {
        onDenied();
        return;
      }
      if (outcome.kind === "stale") {
        onStale();
        return;
      }
      if (outcome.kind === "ok") setState((s) => accept(s, flight, block, outcome.result));
      else setState((s) => failure(s, flight, outcome.kind === "error" ? null : outcome.kind));
    } catch {
      if (!controller.signal.aborted && flightRef.current === controller && Date.now() < expiryRef.current)
        setState((s) => failure(s, flight));
    } finally {
      if (flightRef.current === controller) flightRef.current = null;
    }
  };
  if (!active) return null;
  if (state.blocked)
    return (
      <p role="alert" className="sp-muted">
        {state.blocked === "denied"
          ? "Bạn không còn quyền truy cập bài học."
          : state.blocked === "stale"
            ? "Phiên bản bài học đã thay đổi. Tải lại trước khi làm bài."
            : "Chưa thể sử dụng phần câu hỏi. Tải lại bài học."}
      </p>
    );
  return (
    <section aria-label="Câu hỏi bài học" className="sp-practice-quiz sp-lesson-questions">
      <form onSubmit={submit}>
        {block.questions.map((q, i) => (
          <fieldset key={q.id} disabled={state.flight !== null || state.result !== null}>
            <legend>
              {i + 1}. {q.prompt}
            </legend>
            {q.choices.map((c) => (
              <label key={c.id} htmlFor={prefix + q.id + c.id}>
                <input
                  type="radio"
                  id={prefix + q.id + c.id}
                  name={prefix + q.id}
                  checked={state.selections[q.id.toLowerCase()] === c.id.toLowerCase()}
                  onChange={() => setState((s) => select(s, block, q.id, c.id))}
                />
                {c.text}
              </label>
            ))}
            {state.result && (
              <p className="sp-muted" role="status">
                {state.result.feedback[i]?.correct ? "Đúng" : "Chưa đúng"}{" "}
                {state.result.feedback[i]?.explanation ?? ""}
              </p>
            )}
          </fieldset>
        ))}
        {state.error && (
          <p className="sp-muted" role="alert">
            Không thể chấm lúc này. Thử lại.
          </p>
        )}
        {state.result ? (
          <>
            <p role="status">
              Kết quả {state.result.score}/{state.result.total}
            </p>
            <button type="button" className="sp-button" onClick={() => setState(initial())}>
              Làm lại
            </button>
          </>
        ) : (
          <button className="sp-button" type="submit" disabled={!complete(block, state) || state.flight !== null}>
            {state.flight !== null ? "Đang chấm…" : "Kiểm tra"}
          </button>
        )}
      </form>
    </section>
  );
}
