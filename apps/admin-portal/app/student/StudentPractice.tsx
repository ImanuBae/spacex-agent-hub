"use client";

import { useState, type FormEvent } from "react";
import type { LibraryCourse } from "../../lib/student-portal";
import { useLibrary } from "./portal-data";
import { useStudent } from "./StudentShell";
import StudentQuiz, { type QuizQuestion } from "./StudentQuiz";
import { ResourceState, StudentHeading, StudentPanel } from "./StudentUI";
import StudentUnavailable from "./StudentUnavailable";
import "./student-practice.css";

type Paper = { quiz: QuizQuestion[]; quizRevision: string };
type Task = { title: string; prompt: string };
type Course = LibraryCourse & { practice?: Paper & { task: Task; exam?: Paper } };

function Exercise({ course, task }: { course: string; task: Task }) {
  const [feedback, setFeedback] = useState<{ correct: boolean; explanation: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answer = Number(new FormData(event.currentTarget).get("answer"));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/student-library?task&course=" + encodeURIComponent(course), {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(answer),
      });
      if (response.status === 401) window.dispatchEvent(new Event("hub:unauthorized"));
      if (!response.ok) throw new Error();
      setFeedback((await response.json()).data);
    } catch {
      setError("Chưa kiểm tra được kết quả. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="sp-exercise" onSubmit={submit}>
    <p>{task.prompt}</p>
    <div className="sp-actions">
      <label>Kết quả<input name="answer" type="number" required step="1" disabled={busy}
        onChange={() => setFeedback(undefined)} /></label>
      <button className="sp-button sp-primary" disabled={busy}>{busy ? "Đang chấm…" : "Kiểm tra kết quả"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {feedback && <p role="status" className="sp-quiz-feedback" data-correct={feedback.correct}>
      <strong>{feedback.correct ? "Đúng. " : "Chưa đúng. "}</strong>{feedback.explanation}
    </p>}
  </form>;
}

function MockExam({ course, exam }: { course: Course; exam: Paper }) {
  const { account } = useStudent();
  const key = `student-practice:${account.id}:${course.courseCode}:${exam.quizRevision}`;
  const [score, setScore] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved !== null && /^\d+$/.test(saved) && Number(saved) <= exam.quiz.length) return Number(saved);
    } catch { /* Browser storage is optional. */ }
    return null;
  });
  const [saved, setSaved] = useState(true);
  function grade(value: number) {
    setScore(value);
    try {
      localStorage.setItem(key, String(value));
      setSaved(true);
    } catch { setSaved(false); }
  }
  const rows = [
    { name: "Minh Anh", points: 9 }, { name: "Bảo Trân", points: 8 },
    { name: "Quốc Huy", points: 7 }, { name: "Hải Yến", points: 5 },
    ...(score === null ? [] : [{ name: "Bạn", points: score }]),
  ].sort((a, b) => b.points - a.points);
  const rank = (points: number) => rows.findIndex(r => r.points === points) + 1;
  return <StudentPanel title="Thi thử SQL" className="sp-stack-panel sp-lesson-content">
    <details className="sp-practice-entry">
      <summary>{course.courseName}<span>Làm đề {exam.quiz.length} câu</span></summary>
      <StudentQuiz course={course.courseCode} questions={exam.quiz} revision={exam.quizRevision} onExam={grade} />
    </details>
    <div className="sp-leaderboard" id="xep-hang">
      <h3>Bảng xếp hạng mô phỏng</h3>
      <p role="status">{score === null ? "Nộp bài thi thử để xem thứ hạng của bạn." :
        `Bạn đứng hạng ${rank(score)}/${rows.length} với ${score}/${exam.quiz.length} câu đúng.`} Bảng dùng điểm mẫu của bốn học viên giả định.</p>
      <table aria-label="Xếp hạng thi thử SQL">
        <thead><tr><th>Hạng</th><th>Học viên</th><th>Điểm</th></tr></thead>
        <tbody>{rows.map(({ name, points }) => <tr key={name} data-me={name === "Bạn"}>
          <td>{rank(points)}</td><th scope="row">{name}</th><td>{points}/{exam.quiz.length}</td>
        </tr>)}</tbody>
      </table>
      <small>{saved ? "Điểm thi thử gần nhất chỉ lưu trên trình duyệt này." : "Trình duyệt không lưu được điểm. Kết quả chỉ hiện trong lần xem này."}</small>
    </div>
  </StudentPanel>;
}

export default function StudentPractice({ section }: { section: "assignments" | "exams" }) {
  const { data, error, reload } = useLibrary<Course[]>();
  if (!data) return <ResourceState loading error={error} retry={reload} />;
  const courses = data.filter(c => c.practice);
  if (!courses.length) return <StudentUnavailable section={section} />;
  const tasks = section === "assignments";
  return <>
    <StudentHeading title={tasks ? "Bài tập" : "Kiểm tra & bài thi"}
      subtitle={tasks ? "Mở từng bài, nhập kết quả để tự kiểm tra. Bài demo không gửi cho giảng viên." :
        "Điểm demo không tính vào tiến độ hay kết quả học chính thức."}>
      {!tasks && courses.some(c => c.practice?.exam) && <a className="sp-button" href="#xep-hang">Xem xếp hạng</a>}
    </StudentHeading>
    <StudentPanel title={tasks ? "Bài thực hành" : "Quiz tự luyện"} className="sp-lesson-content"
      href={tasks ? "/student/bai-thi" : "/student/bai-tap"} label={tasks ? "Làm quiz" : "Mở bài tập"}>
      {courses.map(({ courseCode, courseName, practice }) => practice && <details key={courseCode} className="sp-practice-entry">
        <summary>{tasks ? practice.task.title : courseName}<span>{tasks ? courseName : practice.quiz.length + " câu"}</span></summary>
        {tasks ? <Exercise course={courseCode} task={practice.task} /> :
          <StudentQuiz course={courseCode} questions={practice.quiz} revision={practice.quizRevision} />}
      </details>)}
    </StudentPanel>
    {!tasks && courses.map(course => course.practice?.exam &&
      <MockExam key={course.courseCode} course={course} exam={course.practice.exam} />)}
  </>;
}
