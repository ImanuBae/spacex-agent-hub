import { CareerGuide, type LearningMetadata } from "@spacex/contracts";

// Editorial advice only. The live course metadata determines which tracks are available.
const guides = CareerGuide.array().parse([
    {
        name: "AI Engineer",
        work: "Biến một mô hình thành tính năng dùng được, đo lỗi và thử lại khi dữ liệu thay đổi.",
        fit: "viết chương trình, thử nghiệm và lần theo nguyên nhân dự đoán sai",
        challenge: "mô hình tốt trên dữ liệu mẫu vẫn có thể sai khi gặp dữ liệu mới",
        project: "phân loại phản hồi giả lập thành nhóm chủ đề. So sánh một quy tắc đơn giản với một mô hình nhỏ trên cùng tập kiểm tra",
        review: "bạn đo được số dự đoán đúng trên dữ liệu chưa dùng để học và giải thích được hai lỗi tiêu biểu",
        beyond: "đóng gói, theo dõi và bảo trì mô hình trong ứng dụng",
    },
    {
        name: "Data Analyst",
        work: "Chuyển câu hỏi kinh doanh thành chỉ số, kiểm tra dữ liệu và giải thích điều nên làm tiếp.",
        fit: "tìm nguyên nhân từ số liệu và trình bày kết quả cho người ra quyết định",
        challenge: "một biểu đồ đúng vẫn có thể gây hiểu nhầm nếu chọn sai mẫu số",
        project: "dùng bảng đơn hàng giả lập để tìm lý do doanh thu giảm. Tách số đơn và giá trị trung bình, rồi viết một đề xuất ngắn",
        review: "tổng doanh thu khớp dữ liệu gốc, có biểu đồ theo thời gian và nêu được một giả thuyết cần kiểm chứng",
        beyond: "trao đổi yêu cầu và trình bày báo cáo cho một nhóm nghiệp vụ",
    },
    {
        name: "Data Science",
        work: "Đặt giả thuyết, xây mô hình dự đoán và kiểm tra mức độ đáng tin của kết quả.",
        fit: "thử nhiều giả thuyết và lý giải độ bất định bằng thống kê",
        challenge: "cần phân biệt tín hiệu thật với kết quả tình cờ hoặc dữ liệu bị lộ giữa các tập",
        project: "dự đoán nhu cầu theo tuần từ số liệu giả lập. So với cách lấy tuần trước làm dự báo và giữ riêng các tuần cuối để kiểm tra",
        review: "bạn so sánh được sai số của hai cách và giải thích khi nào mô hình kém hơn",
        beyond: "thiết kế thí nghiệm và kiểm tra độ lệch của mẫu",
    },
    {
        name: "Web Developer",
        work: "Xây giao diện, xử lý yêu cầu ở máy chủ và lưu dữ liệu cho một chức năng hoàn chỉnh.",
        fit: "biến nhu cầu của người dùng thành sản phẩm có thể tương tác",
        challenge: "cần xử lý cả tình huống dữ liệu sai và kết nối bị gián đoạn",
        project: "làm trang quản lý việc học. Cho phép thêm, sửa, lọc công việc theo trạng thái và lưu lại sau khi tải trang",
        review: "một người khác dùng được luồng chính, dữ liệu không mất khi tải lại và biểu mẫu báo lỗi rõ ràng",
        beyond: "kiểm thử tích hợp, khả năng tiếp cận và vận hành ứng dụng",
    },
    {
        name: "Computer Science",
        work: "Đây là nền tảng để phân tích bài toán, chọn cấu trúc dữ liệu và đánh giá thuật toán.",
        fit: "tìm hiểu vì sao một cách giải chạy đúng và hiệu quả hơn cách khác",
        challenge: "cần diễn giải lập luận ngay cả khi chương trình đã chạy",
        project: "viết hai cách tìm một phần tử trong danh sách và đếm số lần so sánh khi kích thước danh sách tăng",
        review: "hai cách cho cùng kết quả, kể cả khi danh sách rỗng, và bạn giải thích được chi phí xử lý",
        beyond: "chọn một nhánh ứng dụng như phần mềm hoặc dữ liệu để thực hành",
    },
    {
        name: "Toán cho AI",
        work: "Đây là hướng bổ trợ để hiểu cách biểu diễn dữ liệu và cách mô hình điều chỉnh dự đoán.",
        fit: "liên hệ công thức với hình vẽ và ví dụ số",
        challenge: "dễ nhớ thao tác nhưng khó giải thích ý nghĩa của từng đại lượng",
        project: "dùng hai đặc trưng giả lập để tính một điểm số bằng vector trọng số. Thay đổi một trọng số và vẽ lại kết quả",
        review: "bạn tính lại được bằng tay và giải thích vì sao điểm thay đổi",
        beyond: "chuyển ví dụ toán sang chương trình nhỏ để đối chiếu",
    },
    {
        name: "An ninh mạng",
        work: "Bắt đầu bằng nhận diện rủi ro và chọn biện pháp bảo vệ tài khoản, dữ liệu và hệ thống.",
        fit: "xem xét tình huống bất thường và giải thích cách phòng tránh",
        challenge: "một khóa nhập môn chỉ giúp làm quen với lĩnh vực",
        project: "lập bảng rủi ro cho một lớp học trực tuyến giả định, chọn ba loại dữ liệu cần bảo vệ và đề xuất biện pháp phòng ngừa",
        review: "mỗi rủi ro có mức ảnh hưởng, cách phòng ngừa và cách xác nhận biện pháp có hiệu quả",
        beyond: "thực hành phòng vệ trên môi trường học tập được phép",
    },
    {
        name: "Kinh doanh và công nghệ",
        work: "Chọn vấn đề của khách hàng, ước tính chi phí và thử một giải pháp công nghệ ở quy mô nhỏ.",
        fit: "kết hợp nhu cầu thị trường với quyết định sản phẩm",
        challenge: "giả định doanh thu cần được kiểm chứng trước khi đầu tư",
        project: "lập kế hoạch một trang cho dịch vụ học nhóm giả định, mô tả khách hàng, chi phí và hai kịch bản nhu cầu",
        review: "bạn chỉ ra được giả định làm thay đổi quyết định và cách thu thập bằng chứng để kiểm chứng",
        beyond: "thử nghiệm với nhóm người dùng đồng ý tham gia",
    },
]);

export function guidanceFor(learning?: LearningMetadata | null) {
    return guides.filter(guide => learning?.tracks?.some(track => track.name === guide.name));
}

// Activity phrases are exploratory hints. Ambiguous or negative statements must not force a direction.
const interests: Record<string,string[]> = {
    "Data Analyst": ["bao cao","bieu do","phan tich so lieu","so lieu","dashboard","so sach"],
    "Data Science": ["du doan","du bao","thu nghiem gia thuyet","mo hinh thong ke"],
    "AI Engineer": ["ung dung ai","dua mo hinh vao ung dung","huan luyen mo hinh","xay chatbot"],
    "Web Developer": ["trang web","website","giao dien","lam web","ung dung web","mot ung dung"],
    "Computer Science": ["cau truc du lieu","giai thuat","tu duy logic","thuat toan"],
    "Toán cho AI": ["cong thuc","ma tran","toan ung dung"],
    "An ninh mạng": ["bao ve du lieu","bao ve tai khoan","bao mat","an toan mang"],
    "Kinh doanh và công nghệ": ["khoi nghiep","kinh doanh","thi truong","khach hang"],
};
export function interestTrack(query: string) {
    // Do not infer a direction from negation, uncertainty, or invisible format controls.
    // eslint-disable-next-line no-control-regex -- explicit permitted whitespace; reject other Unicode controls
    if (/\p{C}/u.test(query.replace(/[\u0009-\u000D\p{Z}]/gu, ""))) return;
    const phrase = " " + query.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d")
        .replace(/[\p{P}\p{S}\p{Z}\s]+/gu, " ").trim() + " ";
    if (/ (khong|ko|k|hok|hong|dung|tranh|chua|chang|cha|ghet|phan van|co le|neu|gia su|tu choi) /.test(phrase)) return;
    const hits = guides.filter(g => interests[g.name]?.some(term => phrase.includes(" "+term+" ")));
    return hits.length === 1 ? hits[0].name : undefined;
}
