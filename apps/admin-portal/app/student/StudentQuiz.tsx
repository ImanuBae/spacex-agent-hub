"use client";

import { useRef, useState, type FormEvent } from "react";

export type QuizQuestion = { prompt: string; choices: string[] };
type Result = { score: number; feedback: { correct: boolean; explanation: string }[] };

export default function StudentQuiz({ course, questions, revision, onExam, onDenied }: {
  course: string; questions: QuizQuestion[]; revision?: string; onExam?: (score: number) => void; onDenied?: () => void;
}) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      attempt.current ??= crypto.randomUUID();
      const response = await fetch("/api/student-library?course=" + encodeURIComponent(course) + (onExam ? "&exam" : ""), {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": attempt.current,
            ...(revision !== undefined ? { "x-quiz-revision": revision } : {}) },
        body: JSON.stringify(answers),
      });
      if (response.status === 401) window.dispatchEvent(new Event("hub:unauthorized"));
      if (response.status === 403) { onDenied?.(); setError("Bạn không còn quyền truy cập quiz này."); return; }
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Chấm quiz chưa thành công.");
      setResult(body.data);
      onExam?.(body.data.score);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chấm quiz chưa thành công.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="sp-practice-quiz" aria-busy={busy} onSubmit={submit}>
    <h3>{onExam ? "Thi thử" : "Quiz tự luyện"} {questions.length} câu</h3>
    <p className="sp-muted">Bạn có thể xem lời giải sau khi nộp và làm lại. Điểm tự luyện không tính vào kết quả học chính thức.</p>
    {questions.map((question, index) => <fieldset key={question.prompt} disabled={busy || Boolean(result)}>
      <legend>{index + 1}. {question.prompt}</legend>
      {question.choices.map((choice, option) => <label key={choice}>
        <input type="radio" name={`answer-${index}`} checked={answers[index] === option}
          onChange={() => setAnswers(previous => previous.map((answer, position) => position === index ? option : answer))} />
        {choice}
      </label>)}
      {result && <p className="sp-quiz-feedback" data-correct={result.feedback[index].correct}>
        <strong>{result.feedback[index].correct ? "Đúng. " : "Chưa đúng. "}</strong>{result.feedback[index].explanation}
      </p>}
    </fieldset>)}
    {error && <p role="alert">{error}</p>}
    {result ? <div className="sp-actions">
      <strong role="status">Đúng {result.score}/{questions.length} câu</strong>
      <button type="button" className="sp-button" onClick={() => { attempt.current = null; setResult(undefined); setAnswers(questions.map(() => null)); }}>Làm lại</button>
    </div> : <button type="submit" className="sp-button sp-primary" disabled={busy || answers.includes(null)}>
      {busy ? "Đang chấm…" : onExam ? "Nộp bài thi thử" : "Nộp quiz tự luyện"}
    </button>}
  </form>;
}
