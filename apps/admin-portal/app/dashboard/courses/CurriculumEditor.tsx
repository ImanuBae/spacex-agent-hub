"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Curriculum, CurriculumLesson, CurriculumMaterial, CurriculumModule } from "@spacex/contracts";
import { api, OperationError } from "../../../lib/services/classes";
import { ErrorMessage, Field, OperationDialog } from "../components/OperationUI";

function place<T>(items: T[], index: number, step: number) {
  const copy = items.slice();
  [copy[index], copy[index + step]] = [copy[index + step], copy[index]];
  return copy;
}

function Order({ index, count, item, move }: { index: number; count: number; item: string; move: (step: number) => void }) {
  return <div className="ops-actions" role="group" aria-label={"Thứ tự " + item}>
    <button type="button" disabled={index === 0} onClick={() => move(-1)}>Lên<span className="sr-only"> · {item}</span></button>
    <button type="button" disabled={index + 1 === count} onClick={() => move(1)}>Xuống<span className="sr-only"> · {item}</span></button>
  </div>;
}

const item = () => ({ id: crypto.randomUUID(), title: "", published: false });

export default function CurriculumEditor({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const route = "courses/" + courseId + "/curriculum";
  const [curriculum, setCurriculum] = useState<Curriculum>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void api<Curriculum>(route).then(({ data }) => {
      if (active) { setCurriculum(data); setError(undefined); }
    }, failure => { if (active) setError(failure); });
    return () => { active = false; };
  }, [route, attempt]);

  function revise(modules: CurriculumModule[]) {
    setMessage("");
    setCurriculum(current => current && { ...current, modules });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!curriculum || busy) return;
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const publish = button?.value === "publish";
    setBusy(true); setError(undefined); setMessage("");
    try {
      const { data } = await api<Curriculum>(route, "PUT", { version: curriculum.version, modules: curriculum.modules, publish });
      setCurriculum(data);
      setMessage(publish ? "Đã xuất bản giáo trình." : "Đã lưu bản nháp.");
    } catch (failure) { setError(failure); }
    finally { setBusy(false); }
  }
  return <OperationDialog title="Giáo trình Python cơ bản" onClose={onClose} drawer>
    <div data-ui="curriculum-editor">
      <ErrorMessage error={error} retry={!curriculum || (error instanceof OperationError && error.code === "LEARNING_VERSION_CHANGED")
        ? () => setAttempt(n => n + 1) : undefined} />
      {!curriculum && !error && <p role="status">Đang tải giáo trình…</p>}
      {curriculum && <form onSubmit={save}>
        <fieldset disabled={busy} className="curriculum-fields">
          <div className="curriculum-toolbar">
            <p className="muted">{curriculum.publishedVersion === null ? "Chưa có bản xuất bản" : "Bản xuất bản " + curriculum.publishedVersion}</p>
            <div className="ops-actions">
              <button type="button" onClick={() => revise([...curriculum.modules, { ...item(), lessons: [] }])}>Thêm module</button>
              <button type="submit" value="draft">Lưu bản nháp</button>
              <button className="primary" type="submit" value="publish">Xuất bản giáo trình</button>
            </div>
            <p role="status">{busy ? "Đang lưu…" : message}</p>
          </div>
          {curriculum.modules.map((module, index) => {
            function edit(patch: Partial<CurriculumModule>) {
              revise(curriculum!.modules.map(row => row.id === module.id ? { ...row, ...patch } : row));
            }
            return <details className="curriculum-row" key={module.id} open>
              <summary>{module.title || "Module mới"}</summary>
              <Order index={index} count={curriculum.modules.length} item={module.title || "module mới"} move={step => revise(place(curriculum.modules, index, step))} />
              <Field name={module.id} label="Tên module"><input id={module.id} value={module.title} required maxLength={160} onChange={e => edit({ title: e.target.value })} /></Field>
              <label className="curriculum-check"><input type="checkbox" checked={module.published} onChange={e => edit({ published: e.target.checked })} /> Xuất bản module</label>
              {module.lessons.map((lesson, position) => <LessonForm key={lesson.id} lesson={lesson} index={position} count={module.lessons.length}
                edit={patch => edit({ lessons: module.lessons.map(row => row.id === lesson.id ? { ...row, ...patch } : row) })}
                move={step => edit({ lessons: place(module.lessons, position, step) })} />)}
              <button type="button" onClick={() => edit({ lessons: [...module.lessons, { ...item(), body: "", materials: [] }] })}>Thêm bài học</button>
            </details>;
          })}
        </fieldset>
      </form>}
    </div>
  </OperationDialog>;
}

function LessonForm({ lesson, index, count, edit, move }: {
  lesson: CurriculumLesson; index: number; count: number; edit: (patch: Partial<CurriculumLesson>) => void; move: (step: number) => void;
}) {
  return <details className="curriculum-row" open>
    <summary>{lesson.title || "Bài học mới"}</summary>
    <Order index={index} count={count} item={lesson.title || "bài học mới"} move={move} />
    <Field name={lesson.id} label="Tên bài học"><input id={lesson.id} value={lesson.title} required maxLength={160} onChange={e => edit({ title: e.target.value })} /></Field>
    <Field name={lesson.id + "-body"} label="Nội dung bài học"><textarea id={lesson.id + "-body"} value={lesson.body} required maxLength={8000} rows={4} onChange={e => edit({ body: e.target.value })} /></Field>
    <label className="curriculum-check"><input type="checkbox" checked={lesson.published} onChange={e => edit({ published: e.target.checked })} /> Xuất bản bài học</label>
    {lesson.materials.map((material, position) => {
      function update(patch: Partial<CurriculumMaterial>) {
        edit({ materials: lesson.materials.map(row => row.id === material.id ? { ...row, ...patch } : row) });
      }
      return <fieldset key={material.id} className="curriculum-row">
        <legend>{material.title || "Học liệu mới"}</legend>
        <Order index={position} count={lesson.materials.length} item={material.title || "học liệu mới"}
          move={step => edit({ materials: place(lesson.materials, position, step) })} />
        <Field name={material.id} label="Tên học liệu"><input id={material.id} value={material.title} required maxLength={160} onChange={e => update({ title: e.target.value })} /></Field>
        <Field name={material.id + "-kind"} label="Loại học liệu">
          <select id={material.id + "-kind"} value={material.kind} onChange={e => update({ kind: e.target.value === "video" ? "video" : "link" })}>
            <option value="link">Liên kết</option><option value="video">Video phát trực tiếp (MP4/WebM)</option>
          </select>
        </Field>
        <Field name={material.id + "-url"} label="Địa chỉ HTTPS"><input id={material.id + "-url"} type="url" value={material.url} required maxLength={2048} onChange={e => update({ url: e.target.value })} /></Field>
        {material.kind === "video" && (
          <Field name={material.id + "-duration"} label="Thời lượng video (giây, không bắt buộc)">
            <input
              id={material.id + "-duration"}
              type="number"
              min={1}
              max={86400}
              value={material.durationSeconds ?? ""}
              onChange={e => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number.parseInt(raw, 10) : undefined;
                update({ durationSeconds: parsed && parsed > 0 ? parsed : undefined });
              }}
            />
          </Field>
        )}
        <label className="curriculum-check"><input type="checkbox" checked={material.published} onChange={e => update({ published: e.target.checked })} /> Xuất bản học liệu</label>
      </fieldset>;
    })}
    <button type="button" onClick={() => edit({ materials: [...lesson.materials, { ...item(), kind: "link", url: "" }] })}>Thêm học liệu</button>
  </details>;
}
