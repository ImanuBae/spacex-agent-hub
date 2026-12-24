// Unused during tuning. Score the last answer after replaying all turns.
const scenarios = [
  [
    "Em thích Data Science|Đã biết Python rồi|Mình chỉ có 40 phút mỗi ngày",
    "MATH-PROBABILITY",
    { hours: 4.67, known: ["python"] },
    "Lập trình Python",
  ],
  [
    "Tư vấn lộ trình phân tích dữ liệu|Ngày nào cũng học được 1 tiếng|Mình đã biết SQL rồi",
    "DATA-CS50R",
    { hours: 7, known: ["sql"] },
    "Cơ sở dữ liệu với SQL",
  ],
  [
    "Mình muốn làm AI Engineer|Bây giờ em chỉ có 1tr8|Cho mình lộ trình nhẹ hơn",
    "CODE-CS50P",
    { light: true, budget: 1800000 },
  ],
  ["Lộ trình computer science|Mỗi tuần 3 tiếng rưỡi|Em là người mới", "CODE-CS50X", { hours: 3.5, level: "Cơ bản" }],
  ["Tạo lộ trình bảo mật|Tớ có khoảng 900 nghìn", "CODE-CS50CYBER", { budget: 900000 }],
  [
    "Em muốn thành web developer|Mình đã học qua Python|Mỗi tuần 7 giờ",
    "DATA-CS50SQL",
    { known: ["python"], hours: 7 },
    "1. Lập trình Python",
  ],
  [
    "Lộ trình AI|Mình không thích Python|Ngân sách tối đa 2 triệu",
    "MATH-LINEAR-ALGEBRA",
    { refused: ["python"], budget: 2000000 },
    "AI với Python",
  ],
  [
    "Lộ trình Web Developer|Mình muốn chuyển sang Data Analyst|Trong 2 tháng",
    "DATA-CS50SQL",
    { goal: "data analyst", weeks: 8 },
    "JavaScript",
  ],
  ["Lộ trình Toán cho AI|Học online|Mỗi tuần 4h", "MATH-LINEAR-ALGEBRA", { mode: "online", hours: 4 }],
  [
    "Mình cần lộ trình data analysis|Tối đa 700k mỗi khóa|Em biết Excel rồi",
    "DATA-CS50SQL",
    { known: ["excel"], each: 700000 },
  ],
  [
    "Tư vấn lộ trình AI Engineer|Ngân sách 4 triệu|Hạ xuống 2tr2|Mình chỉ có 20 phút mỗi ngày",
    "CODE-CS50P",
    { budget: 2200000, hours: 2.33 },
  ],
  [
    "Lộ trình kinh doanh và công nghệ|Mỗi tuần có 6 tiếng|Ngân sách dưới 3 triệu",
    "BIZ-CS50BUSINESS",
    { hours: 6, budget: 2999999 },
  ],
];
export const followups = scenarios.map(([text, code, extract, excluded], i) => ({
  id: "multi-v3-" + (i + 1),
  group: "multi",
  initial: [],
  messages: text.split("|"),
  intent: i === 2 ? "adjust" : "roadmap",
  extract,
  codes: ["OER-" + code],
  behavior: "steps",
  forbidden: ["javascript:", "đảm bảo có việc", ...(excluded ? [excluded] : [])],
  criteria: "Preserve goal and constraints, verified steps, expected course in top 3 and no excluded course.",
}));
