"use client";
import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  studentSimulationBlockSchema,
  type StudentSimulationBlockV1,
} from "@spacex/contracts/dist/lesson-blocks.js";
import {
  createSimulationState,
  getPythonSumStatusText,
  getPythonSumTimerInstruction,
  getSqlFilterOptions,
  getSqlFilterStatusText,
  getSqlFilterTimerInstruction,
  reducePythonSum,
  reduceSqlFilter,
  type PythonSumAction,
  type PythonSumState,
  type SqlFilterAction,
  type SqlFilterState,
  type SqlCellValue,
} from "../../lib/lesson-interactions";

const TICK_INTERVAL_MS = 1000;
const display = (value: SqlCellValue) =>
  value === null ? "NULL" : typeof value === "boolean" ? (value ? "TRUE" : "FALSE") : String(value);

/** Active tab and document visibility fence every timer; reduced motion disables autoplay. */
function usePlayback(
  active: boolean,
  shouldRun: boolean,
  revision: number,
  visibility: (visible: boolean) => void,
  tick: (revision: number) => void,
  pause: () => void,
) {
  const [reduced, setReduced] = useState(false);
  const activeRef = useRef(active);
  useLayoutEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => {
      setReduced(media.matches);
      if (media.matches) pause();
    };
    changed();
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, [pause]);
  useEffect(() => {
    const changed = () => visibility(active && !document.hidden);
    changed();
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, [active, visibility]);
  useEffect(() => {
    if (!active || !shouldRun || reduced || document.hidden) return;
    const timer = window.setInterval(() => {
      if (activeRef.current && !document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        tick(revision);
    }, TICK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [active, shouldRun, reduced, revision, tick]);
  return reduced;
}
function Controls({
  playing,
  reduced,
  previousDisabled,
  nextDisabled,
  previous,
  next,
  play,
  pause,
  reset,
}: {
  playing: boolean;
  reduced: boolean;
  previousDisabled: boolean;
  nextDisabled: boolean;
  previous: () => void;
  next: () => void;
  play: () => void;
  pause: () => void;
  reset: () => void;
}) {
  return (
    <div className="sp-p5a-controls">
      <button type="button" className="sp-button" disabled={previousDisabled} onClick={previous}>
        Bước trước
      </button>
      <button type="button" className="sp-button" disabled={nextDisabled} onClick={next}>
        Bước tiếp
      </button>
      <button
        type="button"
        className="sp-button"
        disabled={!playing && (reduced || nextDisabled)}
        onClick={playing ? pause : play}
      >
        {playing ? "Tạm dừng" : "Phát"}
      </button>
      <button type="button" className="sp-button" onClick={reset}>
        Đặt lại
      </button>
      {reduced && <span className="sp-muted">Chế độ giảm chuyển động: dùng các bước thủ công.</span>}
    </div>
  );
}
export function parseBoundedNumbers(input: string): number[] | null {
  const tokens = input.split(",").map((v) => v.trim());
  if (tokens.length < 1 || tokens.length > 20 || tokens.some((v) => !/^[-+]?\d{1,5}$/.test(v))) return null;
  const out = tokens.map(Number);
  return out.every((v) => Number.isInteger(v) && Math.abs(v) <= 10000)
    ? out.map((v) => (Object.is(v, -0) ? 0 : v))
    : null;
}
function Python({ initial, active }: { initial: PythonSumState; active: boolean }) {
  const [state, set] = useState(initial),
    [draft, setDraft] = useState(initial.numbers.join(", ")),
    [addition, setAddition] = useState("4"),
    [error, setError] = useState("");
  const uid = useId();
  const action = useCallback((a: PythonSumAction) => set((s) => reducePythonSum(s, a)), []);
  const visibility = useCallback((visible: boolean) => action({ type: "setVisibility", visible }), [action]);
  const tick = useCallback((revision: number) => action({ type: "tick", revision, isVisible: true }), [action]);
  const pause = useCallback(() => action({ type: "pause" }), [action]);
  const timer = getPythonSumTimerInstruction(state),
    reduced = usePlayback(active, timer.shouldRun, timer.revision, visibility, tick, pause);
  const current = state.steps[state.stepIndex]!;
  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (!active) return;
    const values = parseBoundedNumbers(draft);
    if (!values) {
      setError("Nhập từ 1 đến 20 số nguyên trong khoảng -10000 đến 10000.");
      return;
    }
    setError("");
    action({ type: "setNumbers", numbers: values, revision: state.revision });
  };
  const append = (event: FormEvent) => {
    event.preventDefault();
    if (!active) return;
    const values = parseBoundedNumbers(addition);
    if (!values || values.length !== 1 || state.numbers.length >= 20) {
      setError("Nhập một số nguyên hợp lệ; danh sách tối đa 20 số.");
      return;
    }
    setError("");
    setDraft([...state.numbers, values[0]!].join(", "));
    action({ type: "appendNumber", value: values[0]!, revision: state.revision });
  };
  const cmd = (type: "previous" | "next" | "play" | "pause" | "reset") => () => {
    if (active) action({ type, revision: state.revision });
  };
  return (
    <section className="sp-p5a" aria-label="Mô phỏng Python" hidden={!active}>
      <p>{state.description}</p>
      <form className="sp-p5a-form" onSubmit={apply}>
        <label htmlFor={uid + "-numbers"}>Danh sách số nguyên</label>
        <input id={uid + "-numbers"} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={160} />
        <button type="submit" className="sp-button">
          Áp dụng danh sách
        </button>
      </form>
      <form className="sp-p5a-form" onSubmit={append}>
        <label htmlFor={uid + "-add"}>Số cần thêm</label>
        <input
          id={uid + "-add"}
          value={addition}
          onChange={(e) => setAddition(e.target.value)}
          type="number"
          min={-10000}
          max={10000}
          step={1}
        />
        <button type="submit" className="sp-button">
          Thêm số
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="sp-p5a-controls" aria-label="Danh sách hiện tại">
        {state.numbers.map((v, i) => (
          <span key={i} className="sp-p5a-cell" data-current={current.index === i ? "true" : undefined}>
            {v}
          </span>
        ))}
      </div>
      <p role="status" aria-live="polite">
        {getPythonSumStatusText(state)}
      </p>
      <p>
        <code>{current.expression}</code>
      </p>
      <div className="sp-p5a-table-scroll" tabIndex={0} role="region" aria-label="Bảng từng bước Python">
        <table>
          <caption>Tổng tích lũy đến bước hiện tại</caption>
          <thead>
            <tr>
              <th scope="col">Bước</th>
              <th scope="col">Giá trị</th>
              <th scope="col">Tổng trước</th>
              <th scope="col">Tổng sau</th>
            </tr>
          </thead>
          <tbody>
            {state.steps.slice(0, state.stepIndex + 1).map((step) => (
              <tr key={step.step} aria-current={step.step === current.step ? "step" : undefined}>
                <th scope="row">{step.step}</th>
                <td>{step.currentValue ?? "—"}</td>
                <td>{step.previousTotal}</td>
                <td>{step.runningTotal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Controls
        playing={state.isPlaying}
        reduced={reduced}
        previousDisabled={state.stepIndex === 0}
        nextDisabled={state.stepIndex === state.steps.length - 1}
        previous={cmd("previous")}
        next={cmd("next")}
        play={cmd("play")}
        pause={cmd("pause")}
        reset={cmd("reset")}
      />
    </section>
  );
}
function Sql({ initial, active }: { initial: SqlFilterState; active: boolean }) {
  const [state, set] = useState(initial);
  const uid = useId();
  const action = useCallback((a: SqlFilterAction) => set((s) => reduceSqlFilter(s, a)), []);
  const visibility = useCallback((visible: boolean) => action({ type: "setVisibility", visible }), [action]);
  const tick = useCallback((revision: number) => action({ type: "tick", revision, isVisible: true }), [action]);
  const pause = useCallback(() => action({ type: "pause" }), [action]);
  const timer = getSqlFilterTimerInstruction(state),
    reduced = usePlayback(active, timer.shouldRun, timer.revision, visibility, tick, pause);
  const filterColumn = state.filter?.column ?? "",
    values = filterColumn ? getSqlFilterOptions(state, filterColumn) : [];
  const filterValue = state.filter ? values.findIndex((v) => Object.is(v, state.filter!.value)) : -1;
  const selectColumn = (column: string) => {
    if (!active) return;
    if (!column) {
      action({ type: "setFilter", filter: null, revision: state.revision });
      return;
    }
    const value = getSqlFilterOptions(state, column)[0];
    if (value !== undefined) action({ type: "setFilter", filter: { column, value }, revision: state.revision });
  };
  const sortColumn = (column: string) => {
    if (active)
      action({
        type: "setSort",
        sort: column ? { column, direction: state.sort?.direction ?? "asc" } : null,
        revision: state.revision,
      });
  };
  const cmd = (type: "previous" | "next" | "play" | "pause" | "reset") => () => {
    if (active) action({ type, revision: state.revision });
  };
  const current = state.steps[state.stepIndex];
  return (
    <section className="sp-p5a" aria-label="Mô phỏng SQL" hidden={!active}>
      <p>
        {state.description} · Bộ dữ liệu tổng hợp mẫu: {state.datasetId}
      </p>
      <div className="sp-p5a-form">
        <label htmlFor={uid + "-filter"}>Cột WHERE</label>
        <select id={uid + "-filter"} value={filterColumn} onChange={(e) => selectColumn(e.target.value)}>
          <option value="">Không lọc</option>
          {state.columns.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label htmlFor={uid + "-value"}>Giá trị WHERE</label>
        <select
          id={uid + "-value"}
          disabled={!state.filter}
          value={String(filterValue)}
          onChange={(e) => {
            const v = values[Number(e.target.value)];
            if (active && state.filter && v !== undefined)
              action({
                type: "setFilter",
                filter: { column: state.filter.column, value: v },
                revision: state.revision,
              });
          }}
        >
          {!state.filter && <option value="-1">Chưa chọn</option>}
          {values.map((v, i) => (
            <option value={String(i)} key={i}>
              {display(v)}
            </option>
          ))}
        </select>
      </div>
      <div className="sp-p5a-form">
        <label htmlFor={uid + "-sort"}>Cột ORDER BY</label>
        <select id={uid + "-sort"} value={state.sort?.column ?? ""} onChange={(e) => sortColumn(e.target.value)}>
          <option value="">Giữ nguyên</option>
          {state.columns.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label htmlFor={uid + "-direction"}>Thứ tự</label>
        <select
          id={uid + "-direction"}
          disabled={!state.sort}
          value={state.sort?.direction ?? "asc"}
          onChange={(e) => {
            if (active && state.sort && (e.target.value === "asc" || e.target.value === "desc"))
              action({
                type: "setSort",
                sort: { column: state.sort.column, direction: e.target.value },
                revision: state.revision,
              });
          }}
        >
          <option value="asc">Tăng dần</option>
          <option value="desc">Giảm dần</option>
        </select>
      </div>
      <p role="status" aria-live="polite">
        {getSqlFilterStatusText(state)}
      </p>
      <p>
        <code>{current.clause}</code>
      </p>
      <div className="sp-p5a-table-scroll" tabIndex={0} role="region" aria-label="Bảng dữ liệu SQL">
        <table>
          <caption>{current.rows.length} dòng · dữ liệu tổng hợp</caption>
          <thead>
            <tr>
              {state.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {current.rows.map((row, i) => (
              <tr key={current.matchedIds[i] ?? i}>
                {state.columns.map((c) => (
                  <td key={c}>{display(row[c] ?? null)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Controls
        playing={state.isPlaying}
        reduced={reduced}
        previousDisabled={state.stepIndex === 0}
        nextDisabled={state.stepIndex === 2}
        previous={cmd("previous")}
        next={cmd("next")}
        play={cmd("play")}
        pause={cmd("pause")}
        reset={cmd("reset")}
      />
    </section>
  );
}
export function LessonSimulation({
  block,
  active,
}: {
  block: StudentSimulationBlockV1;
  active: boolean;
}): ReactNode {
  const parsed = studentSimulationBlockSchema.safeParse(block);
  if (!parsed.success)
    return (
      <p role="alert" hidden={!active}>
        Không tải được mô phỏng.
      </p>
    );
  const result = createSimulationState(parsed.data);
  if (!result.ok)
    return (
      <p role="alert" hidden={!active}>
        Mô phỏng chưa được hỗ trợ.
      </p>
    );
  const key = JSON.stringify(parsed.data);
  return result.state.kind === "python-sum-v1" ? (
    <Python key={key} initial={result.state} active={active} />
  ) : (
    <Sql key={key} initial={result.state} active={active} />
  );
}
