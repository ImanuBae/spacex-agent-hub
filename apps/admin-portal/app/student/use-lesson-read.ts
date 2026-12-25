"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LessonSelection } from "@spacex/contracts/dist/lesson-reader.js";
import { resolveReaderMode, type ReaderState } from "../../lib/lesson-blocks-reader";

const loading: ReaderState = { kind: "loading" };

// Mounted for one account/course/lesson only. Keep the selected entitlement
// across retries and renewals, never infer one from the position of a choice.
export function useLessonRead(accountId: string, courseCode: string, lessonId: string | undefined, deny: () => void) {
  const [state, setState] = useState<ReaderState>(loading);
  const [attempt, setAttempt] = useState(0);
  const selection = useRef<LessonSelection | undefined>(undefined);
  const cancel = useRef<() => void>(() => {});
  const [canChange, setCanChange] = useState(false);

  // Next keeps prior routes in hidden React Activity trees. Back navigation
  // must recheck the same choice before the previous lesson can paint.
  useLayoutEffect(() => () => {
    cancel.current();
    setState(loading);
  }, []);

  useEffect(() => {
    if (!lessonId) return;
    const id = lessonId;
    let disposed = false;
    let legacy = false;
    let controller: AbortController | undefined;
    let refresh: ReturnType<typeof setTimeout>;
    let deadline: ReturnType<typeof setTimeout>;
    function pause() {
      controller?.abort();
      clearTimeout(refresh);
    }
    function dispose() {
      disposed = true;
      pause();
      clearTimeout(deadline);
    }
    cancel.current = dispose;

    async function load() {
      if (disposed || document.hidden || legacy) return;
      pause();
      const request = new AbortController();
      controller = request;
      const timeout = setTimeout(() => request.abort("timeout"), 16000);
      const query = { courseCode, lessonId: id, selection: selection.current };
      let next: ReaderState = { kind: "error" };
      let status = 0;
      try {
        const response = await fetch("/api/student-library/lesson", {
          method: "POST", cache: "no-store", redirect: "error", signal: request.signal,
          headers: { "content-type": "application/json", "x-lesson-account": accountId },
          body: JSON.stringify(query),
        });
        status = response.status;
        const body = status === 200 || status === 404 ? await response.json() : undefined;
        next = resolveReaderMode(status, body, { accountId, ...query }, Date.now());
      } catch {
        // Network, parse and timeout failures cannot enable the old reader.
      } finally { clearTimeout(timeout); }
      if (disposed || controller !== request || document.hidden ||
          (request.signal.aborted && request.signal.reason !== "timeout")) return;
      clearTimeout(deadline);
      if (next.kind === "denied") {
        dispose();
        deny();
        if (status === 401) window.dispatchEvent(new Event("hub:unauthorized"));
        return;
      }
      if (next.kind === "disabled") legacy = true;
      if (next.kind === "choose") setCanChange(true);
      if (next.kind === "ready") {
        selection.current = next.selection;
        const remaining = next.until - Date.now();
        if (remaining <= 0) { setState({ kind: "error" }); return; }
        // Renew early so an unchanged scope preserves playback and card state.
        // The hard deadline clears protected content even if renewal is in flight.
        if (remaining > 5000) refresh = setTimeout(load, remaining - 4000);
        deadline = setTimeout(() => {
          if (disposed) return;
          setState(loading);
          void load();
        }, remaining);
      }
      setState(next);
    }

    function hide() {
      if (legacy || disposed) return;
      pause();
      setState(previous => previous.kind === "ready" ? { ...previous, active: false } : loading);
    }
    function visibility() { if (document.hidden) hide(); else void load(); }
    function restore(event: PageTransitionEvent) { if (event.persisted) visibility(); }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    void load();
    return () => {
      dispose();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [accountId, courseCode, lessonId, attempt, deny]);

  function request(choice?: LessonSelection) {
    cancel.current();
    selection.current = choice;
    setState(loading);
    setAttempt(n => n + 1);
  }
  return { state, canChange, request, retry: () => request(selection.current) };
}
