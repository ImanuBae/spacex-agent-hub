import pg from "pg";
import { LearningMetadata } from "@spacex/contracts";
import catalog from "./open-courses.json" with { type: "json" };

// Suggested sequences, not admission requirements. Each skill is grounded in the public goal/title.
const paths = [
  [
    "AI Engineer",
    "ai|trí tuệ nhân tạo|machine learning",
    ["CODE-CS50P", "MATH-LINEAR-ALGEBRA", "DATA-CS50AI", "DATA-DEEP-LEARNING"],
  ],
  ["Data Analyst", "da|phân tích dữ liệu|data analysis", ["DATA-CS50SQL", "DATA-CS50R", "DATA-STATISTICS"]],
  ["Data Science", "khoa học dữ liệu", ["CODE-CS50P", "MATH-PROBABILITY", "DATA-COMPUTATIONAL"]],
  ["Web Developer", "web|lập trình web|web dev", ["CODE-CS50P", "DATA-CS50SQL", "CODE-CS50WEB"]],
  ["Computer Science", "it|khoa học máy tính|lập trình", ["CODE-CS50X", "CODE-ALGORITHMS", "CODE-ALGORITHMS-ADV"]],
  ["Toán cho AI", "toán|math", ["MATH-LINEAR-ALGEBRA", "MATH-CALCULUS", "MATH-PROBABILITY"]],
  ["An ninh mạng", "cybersecurity|bảo mật", ["CODE-CS50CYBER"]],
  [
    "Kinh doanh và công nghệ",
    "kinh doanh",
    ["BIZ-CS50BUSINESS", "BIZ-MICROECONOMICS", "BIZ-FINANCE", "BIZ-STARTUP", "BIZ-VENTURES"],
  ],
];
const originalSkills = {
  "CODE-CS50P": ["Python"],
  "DATA-CS50SQL": ["SQL"],
  "DATA-CS50R": ["R", "Trực quan hóa dữ liệu"],
  "CODE-CS50WEB": ["Django", "JavaScript"],
  "DATA-CS50AI": ["Tìm kiếm", "Học máy"],
  "MATH-LINEAR-ALGEBRA": ["Ma trận", "Không gian vector"],
};
// Public titles and learning goals only. Keep old metadata intact unless it is the exact original seed.
const enrichment = {
  "CODE-CS50X": ["Tư duy thuật toán", "cs50|cs50x|computer science basics|nhập môn máy tính"],
  "CODE-CS50P": ["Python", "python cơ bản|lập trình bằng python|cs50p|python programming|lập trình với python"],
  "DATA-CS50SQL": ["SQL", "database|sql cơ bản|cơ sở dữ liệu|truy vấn dữ liệu|thiết kế bảng|cơ sở dữ liệu quan hệ"],
  "CODE-CS50WEB": [
    "Django|JavaScript",
    "web development|làm website|xây dựng trang mạng|trang mạng|thiết kế ứng dụng web|js",
  ],
  "DATA-CS50AI": ["Tìm kiếm|Học máy", "artificial intelligence|ai với python|cs50ai|máy học"],
  "DATA-CS50R": ["R|Trực quan hóa dữ liệu", "data visualization|r programming|xử lý dữ liệu|phân tích số liệu"],
  "CODE-CS50CYBER": [
    "Bảo vệ tài khoản|Bảo vệ dữ liệu",
    "cyber security|an toàn thông tin|bảo mật tài khoản|an toàn mạng",
  ],
  "BIZ-CS50BUSINESS": ["Ra quyết định trong doanh nghiệp", "công nghệ cho kinh doanh|công nghệ trong doanh nghiệp"],
  "DATA-COMPUTATIONAL": ["Mô hình hóa dữ liệu|Tư duy tính toán", "computational thinking|mô hình dữ liệu với python"],
  "CODE-ALGORITHMS": ["Cấu trúc dữ liệu|Sắp xếp|Đồ thị|Quy hoạch động", "algorithms|dsa|thuật toán cơ bản"],
  "CODE-ALGORITHMS-ADV": ["Phân tích độ phức tạp|Thiết kế thuật toán", "thuật toán nâng cao|algorithm design"],
  "DATA-DEEP-LEARNING": ["Mạng nơ-ron|Huấn luyện mạng nơ-ron", "deep learning|neural networks|mạng nơ ron|mạng neuron"],
  "MATH-LINEAR-ALGEBRA": [
    "Ma trận|Không gian vector|Trị riêng|Phân rã ma trận",
    "linear algebra|đại số ma trận|vector",
  ],
  "MATH-CALCULUS": ["Đạo hàm|Tích phân|Chuỗi số", "calculus|giải tích|vi tích phân"],
  "MATH-PROBABILITY": ["Biến ngẫu nhiên|Suy luận xác suất", "probability|xác suất"],
  "DATA-STATISTICS": [
    "Ước lượng|Kiểm định giả thuyết|Hồi quy",
    "statistics|thống kê|regression|mô hình hồi quy|dự đoán bằng dữ liệu|kỹ thuật dự đoán bằng dữ liệu",
  ],
  "BIZ-MICROECONOMICS": ["Phân tích cung cầu|Hành vi người tiêu dùng", "microeconomics|kinh tế học vi mô|cung cầu"],
  "BIZ-FINANCE": [
    "Phân tích dòng tiền|Định giá|Quản lý rủi ro đầu tư",
    "finance|tài chính|dòng tiền|tài chính doanh nghiệp",
  ],
  "BIZ-STARTUP": ["Mô hình kinh doanh|Dự báo tài chính", "startup|khởi nghiệp|start up"],
  "BIZ-VENTURES": ["Phân khúc khách hàng|Lập kế hoạch kinh doanh", "business plan|kế hoạch kinh doanh|mở doanh nghiệp"],
};
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("BEGIN");
  let count = 0;
  for (const { code, name, goal } of catalog) {
    const id = code.slice(4);
    const tracks = [],
      aliases = [];
    for (const [title, synonyms, sequence] of paths) {
      const order = sequence.indexOf(id) + 1;
      if (!order) continue;
      tracks.push({ name: title, order });
      aliases.push(...synonyms.split("|"));
    }
    if (id === "CODE-CS50P") aliases.push("py", "pyhton", "phyton");
    const original = { tracks, aliases, language: "Tiếng Anh", skills: originalSkills[id] ?? [name] };
    const extra = enrichment[id];
    const learning = LearningMetadata.parse(
      extra
        ? {
            ...original,
            skills: extra[0].split("|"),
            aliases: [...aliases, ...extra[1].split("|")],
          }
        : original,
    );
    const result = await db.query(
      `UPDATE courses SET learning=$1 WHERE code=$2 AND name=$3 AND goal=$4
        AND (learning IS NULL OR learning=$5::jsonb) AND learning IS DISTINCT FROM $1::jsonb`,
      [learning, code, name, goal, original],
    );
    count += result.rowCount;
  }
  // Preserve custom metadata. Non-OER courses use their own public goal until reviewed.
  console.table((await db.query("SELECT code, field, level FROM courses WHERE learning IS NULL ORDER BY code")).rows);
  await db.query("COMMIT");
  console.log({ updated: count });
} finally {
  await db.end();
}
