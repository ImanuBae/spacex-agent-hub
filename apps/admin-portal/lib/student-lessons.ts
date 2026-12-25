// Server entry point. Client previews import the lesson manifest directly, never this quiz bank.
export { studentLessons, publishedLessons, type Lesson, type LessonCourse } from "@spacex/contracts/dist/lesson-source.js";
export { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";

export const quizVersion = 1;
const pythonQuiz = [
  // Stable identifiers are independent of the order and wording of the questions.
  { id: "first-index", skill: "python.list.index",
    prompt: "Với danh sách counts = [3, 5, 2], counts[0] trả về giá trị nào?", choices: ["0", "3", "5"], answer: 1,
    explanation: "Chỉ số 0 trỏ tới phần tử đầu tiên, có giá trị 3." },
  { id: "threshold", skill: "python.condition",
    prompt: "Điều kiện nào lọc các ngày có ít nhất 5 lượt đăng ký?", choices: ["count == 5", "count > 5", "count >= 5"], answer: 2,
    explanation: "Toán tử >= lấy cả trường hợp bằng 5 và lớn hơn 5." },
  { id: "csv-number", skill: "python.csv",
    prompt: "Cần làm gì với cột registrations khi tính tổng các dòng đọc bằng csv.DictReader?", choices: ["Chuyển mỗi giá trị sang số nguyên", "Nối trực tiếp các chuỗi", "Sắp xếp các dòng trước khi cộng"], answer: 0,
    explanation: "CSV trả giá trị ở dạng chuỗi. Dùng int để lấy số trước khi cộng." },
];

export function studentQuiz(code: string) {
  return code === "DEMO-PYTHON" ? pythonQuiz : [];
}
