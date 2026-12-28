"use client";
import React, { useEffect, useEffectEvent, useId, useReducer, useRef, useState } from "react";
import { PracticeChecker } from "./PracticeChecker";
import { type StudentLessonViewV1, type StudentPracticeBlockV1 } from "@spacex/contracts/dist/lesson-blocks.js";
import {
  activeConfig,
  cleared,
  loadOwnerPractice,
  MAX_DRAFT_BYTES,
  practiceReducer,
  preparePracticeRequest,
  type OwnerScope,
} from "../../lib/practice-owner";

type PracticeProps = {
  block: StudentPracticeBlockV1;
  view: StudentLessonViewV1;
  scope: OwnerScope;
  accountId: string;
  parentValidUntil: string;
  active: boolean;
  onStale: () => void;
  onDenied: () => void;
  onDirty: (dirty: boolean) => void;
};

// The parent keys this panel by account, selection, lesson and immutable release.
// Revalidate on every parent renewal. Changing tabs alone must not discard a fresh draft.
export function PracticePanel({
  block,
  view,
  scope,
  accountId,
  parentValidUntil,
  active,
  onStale,
  onDenied,
  onDirty,
}: PracticeProps) {
  const [s, dispatch] = useReducer(practiceReducer, undefined, () => cleared());
  const [copy, setCopy] = useState("");
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);
  const id = useId();
  const verify = useEffectEvent(async (signal: AbortSignal) => {
    const request = preparePracticeRequest(scope, block);
    if (!request || document.hidden || !active || signal.aborted) return;
    const ticket = ++seq.current;
    setCopy("");
    dispatch({ type: "begin", request: ticket, now: Date.now() });
    const value = await loadOwnerPractice(request, block, parentValidUntil, signal, accountId);
    if (signal.aborted || ticket !== seq.current || document.hidden || !active) return;
    dispatch({ type: "resolved", request: ticket, value, now: Date.now() });
    if (value.kind === "stale") onStale();
    if (value.kind === "denied") onDenied();
  });
  useEffect(() => {
    if (!active) return;
    const ac = new AbortController();
    queueMicrotask(() => { if (!ac.signal.aborted) void verify(ac.signal); });
    return () => { ac.abort(); dispatch({ type: "pause" }); };
  }, [active, parentValidUntil, retry]);
  const expires = s.result?.expiresAtMs;
  useEffect(() => {
    if (expires === undefined) return;
    const timer = window.setTimeout(
      () => {
        seq.current++;
        setCopy("");
        dispatch({ type: "clear", kind: "expired" });
      },
      Math.max(0, Math.min(Date.parse(parentValidUntil), expires) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [parentValidUntil, expires]);
  const config = activeConfig(s);
  const dirty = !!config && s.draft !== config.starter;
  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    function leave(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", leave);
    return () => {
      onDirty(false);
      window.removeEventListener("beforeunload", leave);
    };
  }, [dirty, onDirty]);
  async function copyDraft() {
    if (!active || document.hidden || !activeConfig(s, Date.now())) return;
    const ticket = seq.current;
    try {
      await navigator.clipboard.writeText(s.draft);
      if (ticket === seq.current) setCopy("Đã sao chép bản nháp.");
    } catch {
      if (ticket === seq.current) setCopy("Hãy chọn và sao chép thủ công.");
    }
  }
  if (!active) return null;
  const text = {
    idle: "Đang tải…",
    loading: "Đang xác minh quyền truy cập…",
    ready: "",
    hidden: "Đã tạm dừng",
    denied: "Bạn không còn quyền học.",
    stale: "Bài học đã thay đổi.",
    unavailable: "Chưa tải được mẫu. Vui lòng thử lại.",
    expired: "Quyền xem mẫu đã hết hạn.",
  }[s.kind];
  return (
    <section aria-label="Thực hành có hướng dẫn" className="sp-lesson-practice">
      <h3>Thực hành có hướng dẫn · {block.engine === "monty-python" ? "Python" : "SQL"}</h3>
      <p>{block.task}</p>
      <p className="sp-muted">
        Tự đối chiếu với ví dụ bên dưới. Trang này chưa hỗ trợ chạy mã, chấm điểm hay xác nhận hoàn thành.
      </p>
      {text && <p role="status">{text}</p>}
      {(s.kind === "unavailable" || s.kind === "expired") && (
        <button className="sp-button" type="button" onClick={() => setRetry((n) => n + 1)}>
          Thử tải lại
        </button>
      )}
      {config && (
        <>
          <label htmlFor={id}>
            Bản nháp trên thiết bị · {new TextEncoder().encode(s.draft).byteLength}/{MAX_DRAFT_BYTES} byte
          </label>
          <textarea
            id={id}
            value={s.draft}
            rows={8}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={id + "-help"}
            onChange={(e) => {
              setCopy("");
              dispatch({ type: "edit", draft: e.target.value, now: Date.now() });
            }}
          />
          <p id={id + "-help"} className="sp-muted">
            Mã chỉ nằm trong bộ nhớ của trang và không gửi lên máy chủ. Hãy sao chép trước khi rời bài hoặc khi
            quyền học hết hạn.
          </p>
          <div className="sp-lesson-footer">
            <button
              className="sp-button"
              type="button"
              onClick={() => {
                setCopy("");
                dispatch({ type: "reset", now: Date.now() });
              }}
            >
              Đặt lại mẫu
            </button>
            <button className="sp-button" type="button" onClick={() => void copyDraft()}>
              Sao chép mã
            </button>
          </div>
          {copy && <p role="status">{copy}</p>}
          {config.checker && s.result?.parentValidUntil === parentValidUntil && (
            <PracticeChecker key={s.request} config={config} scope={{
              view, accountId, boundAccountId: s.result.boundAccountId, parentValidUntil, active,
              expected: { ...scope, blockId: block.id },
            }} />
          )}
          <h4>Ví dụ để tự đối chiếu</h4>
          <ol>
            {config.publicChecks.map((row, i) => (
              <li key={i}>
                <code>{JSON.stringify(row)}</code>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
