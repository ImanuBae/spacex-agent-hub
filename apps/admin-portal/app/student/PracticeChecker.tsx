"use client";
import { useCallback, useState, useSyncExternalStore } from "react";
import type { LessonPracticeConfig } from "@spacex/contracts/dist/lesson-actions.js";
import {
  currentTemplate,
  evaluateFixedPractice,
  parseNumbers,
  UI_NOTICE,
  type Context,
} from "../../lib/practice-checker";

export function PracticeChecker({
  config,
  scope,
}: {
  config: LessonPracticeConfig;
  scope: Omit<Context, "documentVisible" | "now">;
}) {
  const deadline = Math.min(Date.parse(config.validUntil), Date.parse(scope.parentValidUntil));
  const subscribe = useCallback((notify: () => void) => {
    if (typeof document === "undefined") return () => {};
    const timer = Number.isFinite(deadline)
      ? window.setTimeout(notify, Math.max(0, deadline - Date.now()))
      : undefined;
    document.addEventListener("visibilitychange", notify);
    window.addEventListener("pageshow", notify);
    window.addEventListener("focus", notify);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", notify);
      window.removeEventListener("pageshow", notify);
      window.removeEventListener("focus", notify);
    };
  }, [deadline]);
  const snapshot = useCallback(() => {
    if (typeof document === "undefined") return null;
    const value = currentTemplate(config, {
      ...scope, documentVisible: !document.hidden, now: Date.now(),
    });
    return typeof value === "string" ? value : null;
  }, [config, scope]);
  const template = useSyncExternalStore(subscribe, snapshot, () => null);
  if (!template) return null;
  const key = JSON.stringify([
    scope.accountId, scope.boundAccountId, scope.expected.selection, scope.expected.courseCode,
    scope.expected.lessonId, scope.expected.releaseId, scope.expected.revision,
    scope.expected.blockId, config.checker?.baseFingerprint, config.validUntil, scope.parentValidUntil,
  ]);
  return <CheckerControls key={key} config={config} scope={scope} template={template} />;
}

function CheckerControls({
  config, scope, template,
}: {
  config: LessonPracticeConfig;
  scope: Omit<Context, "documentVisible" | "now">;
  template: "list-sum-average" | "filter-sort-demo";
}) {
  const [numbers, setNumbers] = useState("");
  const [track, setTrack] = useState("SQL");
  const [sort, setSort] = useState("asc");
  const [result, setResult] = useState("");
  const python = template === "list-sum-average";
  function check() {
    const value = evaluateFixedPractice(
      config,
      { ...scope, documentVisible: !document.hidden, now: Date.now() },
      python ? { kind: template, numbers: parseNumbers(numbers) } : { kind: template, track, sort },
    );
    if (!value.ok) {
      setResult(value.reason === "input" ? "Hãy kiểm tra lại dữ liệu mẫu." : "");
      return;
    }
    setResult(
      value.kind === "list-sum-average"
        ? `Số phần tử ${value.count} · Tổng ${value.sum} · Trung bình ${value.average.toLocaleString("vi-VN", { maximumFractionDigits: 4 })}`
        : value.rows.map((row) => row.name).join(", "),
    );
  }
  return (
    <section aria-label="Kiểm tra mẫu">
      <h4>Kiểm tra mẫu</h4>
      <p className="sp-muted">{UI_NOTICE}</p>
      {python ? (
        <label>
          Nhập từ 1 đến 20 số nguyên từ −10000 đến 10000, cách nhau bằng dấu phẩy
          <input
            maxLength={160}
            autoComplete="off"
            spellCheck={false}
            placeholder="3, 5, 2, 4"
            value={numbers}
            onChange={(e) => {
              setResult("");
              setNumbers(e.target.value);
            }}
          />
        </label>
      ) : (
        <>
          <p>Ba dòng giả lập gồm An (Python), Bình (SQL) và Chi (SQL).</p>
          <label>
            Lọc theo khóa học
            <select
              value={track}
              onChange={(e) => {
                setResult("");
                setTrack(e.target.value);
              }}
            >
              <option>Python</option>
              <option>SQL</option>
            </select>
          </label>
          <label>
            Sắp xếp theo tên
            <select
              value={sort}
              onChange={(e) => {
                setResult("");
                setSort(e.target.value);
              }}
            >
              <option value="asc">Tăng dần</option>
              <option value="desc">Giảm dần</option>
            </select>
          </label>
        </>
      )}
      <button className="sp-button" type="button" onClick={check}>
        Kiểm tra mẫu
      </button>
      <p role="status" aria-live="polite">
        {result}
      </p>
    </section>
  );
}
