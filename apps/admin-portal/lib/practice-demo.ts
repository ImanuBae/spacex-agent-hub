import { studentQuiz } from "./student-lessons";

type Bank = ReturnType<typeof studentQuiz>;
type Practice = {
  task: { title: string; prompt: string; answer: number; explanation: string };
  quiz: Bank;
  exam?: Bank;
};

function question(id: string, prompt: string, choices: string[], answer: number, explanation: string) {
  return { id, skill: id.split("-")[0], prompt, choices, answer, explanation };
}

const courses: Record<string, Practice> = {
  "OER-DATA-CS50SQL": {
    task: {
      title: "Tính doanh thu từ đơn đã thanh toán",
      prompt: "Bảng orders có bốn dòng (status, amount) gồm ('paid', 120), ('cancelled', 70), ('paid', 180) và ('paid', 50). Viết truy vấn SUM chỉ lấy các dòng paid. Tổng thu là bao nhiêu nghìn đồng?",
      answer: 350, explanation: "SELECT SUM(amount) FROM orders WHERE status = 'paid' cộng 120, 180 và 50, được 350 nghìn đồng.",
    },
    quiz: [
      question("sql-filter", "Mệnh đề nào lọc các dòng trước khi nhóm?", ["HAVING", "WHERE", "ORDER BY"], 1, "WHERE lọc từng dòng trước khi GROUP BY tạo nhóm."),
      question("sql-count", "Cột email có 5 dòng, trong đó 2 dòng là NULL. COUNT(email) trả về bao nhiêu?", ["5", "2", "3"], 2, "COUNT(email) chỉ đếm ba giá trị khác NULL."),
      question("sql-sort", "Cú pháp nào đưa đơn hàng mới nhất lên đầu?", ["ORDER BY created_at DESC", "GROUP BY created_at", "ORDER BY created_at ASC"], 0, "DESC sắp xếp thời điểm từ mới đến cũ."),
    ],
    exam: [
      question("sql-id", "Muốn mỗi đơn hàng có một mã duy nhất và không để trống, nên đặt ràng buộc nào cho order_id?", ["DEFAULT", "PRIMARY KEY", "CHECK (order_id > 0)"], 1, "Khóa chính vừa duy nhất vừa không nhận NULL."),
      question("sql-null", "Điều kiện nào tìm đơn chưa có ngày giao?", ["shipped_at = NULL", "shipped_at = 0", "shipped_at IS NULL"], 2, "IS NULL kiểm tra giá trị còn thiếu."),
      question("sql-values", "Cột city lần lượt có Hà Nội, Huế, Huế. SELECT DISTINCT city trả về mấy dòng?", ["2", "3", "1"], 0, "DISTINCT chỉ giữ một dòng cho mỗi thành phố."),
      question("sql-left", "Cần liệt kê mọi khách hàng, kể cả người chưa có đơn. Sau FROM customers nên dùng gì?", ["INNER JOIN orders", "LEFT JOIN orders", "CROSS JOIN orders"], 1, "LEFT JOIN giữ tất cả dòng bên trái kể cả khi không khớp."),
      question("sql-total", "Đơn A có 2 sản phẩm, đơn B có 3. INNER JOIN đơn với từng dòng sản phẩm theo mã đơn cho mấy dòng?", ["2", "6", "5"], 2, "Mỗi dòng sản phẩm khớp một đơn. Tổng cộng có 2 + 3 dòng."),
      question("sql-group", "Đã có SELECT channel, SUM(amount) FROM sales. Cần thêm gì để tính riêng từng kênh?", ["GROUP BY channel", "ORDER BY amount", "WHERE amount > 0"], 0, "GROUP BY tạo một nhóm cho mỗi kênh bán hàng."),
      question("sql-having", "Sau khi nhóm theo khách hàng, chọn những người có ít nhất 3 đơn bằng cách nào?", ["WHERE COUNT(*) >= 3", "LIMIT 3", "HAVING COUNT(*) >= 3"], 2, "HAVING lọc theo kết quả tổng hợp của từng nhóm."),
      question("sql-avg", "AVG(amount) cho ba giá trị 20, NULL, 40 bằng bao nhiêu?", ["20", "30", "60"], 1, "AVG bỏ qua NULL nên chia 60 cho 2."),
      question("sql-write", "Câu lệnh nào chỉ đổi trạng thái đơn số 7?", ["UPDATE orders SET status = 'paid' WHERE id = 7", "UPDATE orders SET status = 'paid'", "DELETE FROM orders WHERE id = 7"], 0, "WHERE giới hạn những dòng được cập nhật theo id."),
      question("sql-index", "Với bảng lớn thường lọc theo customer_id, cấu trúc nào có thể giúp tìm nhanh các đơn của một khách?", ["Một cột ghi chú", "Một VIEW chứa mọi đơn", "Chỉ mục trên customer_id"], 2, "Chỉ mục giúp bộ máy truy vấn xác định nhanh các dòng phù hợp khi điều kiện đủ chọn lọc."),
    ],
  },
  "OER-DATA-EXCEL": {
    task: {
      title: "Tổng hợp đơn hàng theo kênh",
      prompt: "Nhập vào A2:B5 bốn cặp kênh và doanh thu (nghìn đồng) gồm Web 120, Shop 90, Web 80 và Web 160. Dùng SUMIF để tính doanh thu Web.",
      answer: 360, explanation: '=SUMIF(A2:A5,"Web",B2:B5) cộng 120 + 80 + 160 = 360.',
    },
    quiz: [
      question("excel-total", "B2 là số lượng, C2 là đơn giá. Công thức nào tính thành tiền?", ["=SUM(B2:C2)", "=B2*C2", "=B2/C2"], 1, "Thành tiền bằng số lượng nhân với đơn giá."),
      question("excel-ref", "Khi kéo công thức xuống, tham chiếu nào giữ nguyên cả cột và hàng?", ["B2", "B$2", "$B$2"], 2, "Dấu $ trước tên cột và số hàng cố định cả hai."),
      question("excel-pivot", "Trong PivotTable, đặt Doanh thu ở vùng nào để tính tổng theo kênh?", ["Values", "Filters", "Rows"], 0, "Đặt Kênh vào Rows, Doanh thu vào Values và chọn Sum."),
    ],
  },
  "OER-DATA-POWERBI": {
    task: {
      title: "Kiểm tra bộ lọc trên báo cáo",
      prompt: "Nạp ba dòng Channel, Amount gồm Web 250, Shop 180 và Web 150. Tạo thước đo SUM(Sales[Amount]), thêm thẻ Card rồi chọn Web trên slicer. Thẻ hiển thị số nào?",
      answer: 400, explanation: "Bộ lọc Web giữ hai dòng có giá trị 250 và 150. Tổng trên thẻ là 400.",
    },
    quiz: [
      question("powerbi-type", "Cần giữ số 0 đầu mã 0019. Chọn kiểu dữ liệu nào trong Power Query?", ["Whole number", "Text", "Decimal number"], 1, "Kiểu Text giữ nguyên các ký tự của mã."),
      question("powerbi-query", "Nên loại các dòng trống ở đâu trước khi nạp vào mô hình?", ["Power Query", "Slicer", "Card"], 0, "Power Query lưu bước làm sạch và chạy lại khi làm mới."),
      question("powerbi-sum", "Thước đo DAX nào tính tổng cột Amount trong bảng Sales?", ["COUNT(Sales[Amount])", "MAX(Sales[Amount])", "SUM(Sales[Amount])"], 2, "SUM cộng các giá trị trong ngữ cảnh lọc hiện tại."),
    ],
  },
  "OER-CODE-CS50P": {
    task: {
      title: "Lọc và cộng các đơn lớn",
      prompt: "Viết hàm Python nhận danh sách [60, 110, 95, 170, 100]. Chỉ cộng những số lớn hơn hoặc bằng 100. Hàm trả về bao nhiêu?",
      answer: 380, explanation: "sum(x for x in orders if x >= 100) cộng 110, 170 và 100, được 380.",
    },
    quiz: studentQuiz("DEMO-PYTHON"),
  },
  "OER-DATA-PANDAS": {
    task: {
      title: "Đối chiếu số đơn sau khi ghép bảng",
      prompt: "Bảng đơn hàng có bốn mã khách A, A, B, C. Bảng khách có một dòng cho A và một dòng cho B. Ghép hai bảng theo mã khách bằng inner join. Kết quả có bao nhiêu dòng?",
      answer: 3, explanation: "Hai đơn của A và một đơn của B khớp. Đơn của C không có dòng tương ứng.",
    },
    quiz: [
      question("pandas-read", "Hàm nào đọc tệp CSV vào DataFrame?", ["pd.read_csv", "pd.concat", "pd.merge"], 0, "read_csv đọc các dòng và cột từ tệp phân cách."),
      question("pandas-mask", "Biểu thức nào lấy các dòng có amount lớn hơn 100?", ["df['amount'] > 100", "df[df['amount'] > 100]", "df.head(100)"], 1, "Đặt điều kiện trong df[...] để lấy các dòng có giá trị True."),
      question("pandas-group", "Cách nào tính tổng amount theo channel?", ["df['amount'].sum()", "df.groupby('channel').size()", "df.groupby('channel')['amount'].sum()"], 2, "groupby chia nhóm theo kênh trước khi cộng amount."),
    ],
  },
};

export function practiceDemo(accountId: string, course: string) {
  if (!accountId || accountId !== process.env.STUDENT_PRACTICE_ACCOUNT_ID || !Object.hasOwn(courses, course)) return;
  return courses[course];
}
