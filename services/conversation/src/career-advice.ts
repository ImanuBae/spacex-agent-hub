import type { CareerGuide, PublicOfferSearchResults } from "@spacex/contracts";
import type { z } from "zod";
import { fold, type profile } from "./learner.js";

type Offer = z.infer<typeof PublicOfferSearchResults>[number];
type Learner = ReturnType<typeof profile>;

// Related web skills are a starting point, not a promise of specialist course content.
const webGuides = {
  backend: {
    name: "Backend",
    work: "Backend xử lý yêu cầu ở máy chủ, kiểm tra dữ liệu và trả kết quả qua API.",
    fit: "viết logic xử lý, truy vấn dữ liệu và tìm nguyên nhân lỗi",
    challenge: "cần xử lý cả dữ liệu sai và những yêu cầu trùng lặp",
    project: "viết API thêm và xem công việc, lưu vào cơ sở dữ liệu và từ chối tên trống",
    review: "bạn đọc lại được công việc đã lưu và yêu cầu sai không tạo thêm bản ghi",
    beyond: "thiết kế REST API, phân quyền và triển khai ứng dụng",
  },
  frontend: {
    name: "Frontend",
    work: "Frontend tập trung vào giao diện và tương tác trên trình duyệt. Nếu mới học, hãy bắt đầu với HTML, CSS rồi đến JavaScript.",
    fit: "thiết kế giao diện và quan sát cách người dùng thao tác",
    challenge: "giao diện cần dễ dùng trên nhiều kích thước màn hình",
    project: "làm giao diện thêm và lọc công việc bằng JavaScript",
    review: "bạn thao tác được bằng bàn phím và dùng được trang trên điện thoại",
    beyond: "bố cục thích ứng, khả năng tiếp cận và gọi API từ trình duyệt",
  },
  fullstack: {
    name: "Fullstack",
    work: "Fullstack kết nối giao diện với máy chủ và cơ sở dữ liệu. Hãy tập làm trọn một tính năng nhỏ trước.",
    fit: "theo sát một thao tác từ lúc bấm nút đến khi dữ liệu được lưu",
    challenge: "cần tìm được lỗi phát sinh ở trình duyệt, máy chủ hay cơ sở dữ liệu",
    project: "làm trang thêm công việc, gửi dữ liệu qua API rồi hiển thị danh sách đã lưu",
    review: "tải lại trang vẫn thấy công việc vừa thêm và biểu mẫu báo rõ lỗi nhập liệu",
    beyond: "HTML, CSS, kiểm thử tích hợp và triển khai ứng dụng",
  },
} satisfies Record<string, CareerGuide>;

export function webSpecialty(term: string): (CareerGuide & { technology?: string }) | undefined {
  const role = term
    .replace(/\b(back|front|server|full)[ -](end|side|stack)\b/g, "$1$2")
    .replace(/\b(?:lap trinh(?: vien)?|ky su|dev(?:eloper|elopment)?|engineer|web|vi tri|huong|nghe|nen|cho(?: nguoi)?|ngon ngu|sao|hon|cach|nhu|zero|tiep)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  if (role === "backend" || role === "frontend" || role === "fullstack") return webGuides[role];
  if (/^(?:backend va frontend|frontend va backend)$/.test(role)) return webGuides.fullstack;
  const [name, technology] = role.split(/ (?:bang |(?:su )?dung )?(.+)/);
  if ((name === "backend" || name === "frontend" || name === "fullstack") && technology)
    return { ...webGuides[name], technology };
  if (/^(?:serverside|(?:xu ly du lieu )?(?:phia )?(?:may chu|server)|(?:viet |tao |phat trien )?(?:rest(?:ful)? )?api va (?:viec )?co so du lieu)$/.test(role))
    return webGuides.backend;
}

export function resolveTrack(group: Offer[], term: string) {
  if (!term) return;
  const names = new Map<string, number>();
  for (const offer of group) {
    const alias = offer.learning?.aliases?.some((a) => fold(a) === term);
    for (const track of offer.learning?.tracks ?? []) {
      if (fold(track.name) === term) return track.name;
      if (alias) names.set(track.name, (names.get(track.name) ?? 0) + 1);
    }
  }
  const [best, second] = [...names].sort((a, b) => b[1] - a[1]);
  // A course nickname alone is not a career choice.
  if (best && best[1] > 1 && best[1] !== second?.[1]) return best[0];
}

export function compareDirections(a: CareerGuide, b: CareerGuide, again: boolean) {
  if (again)
    return (
      "Để chọn giữa " +
      a.name +
      " và " +
      b.name +
      ", hãy thử hai bài nhỏ trên dữ liệu giả lập.\n\n" +
      [a, b].map((g) => "Với " + g.name + ", " + g.project + ".").join("\n\n") +
      "\n\nSau khi thử, bạn thích phần nào đến mức muốn tự tìm cách cải thiện kết quả?"
    );
  return (
    [a, b]
      .map(
        (g) =>
          "Chọn " + g.name + " nếu bạn thích " + g.fit + ". " + g.work + " Điểm cần cân nhắc là " + g.challenge + ".",
      )
      .join("\n\n") + "\n\nTrong hai kiểu công việc này, bạn muốn thử hướng thứ nhất hay thứ hai trước?"
  );
}

export function careerAnswer(guide: CareerGuide, learner: Learner, start: Offer) {
  const { name, work, fit, challenge, project, review, beyond } = guide;
  const skill = start.learning?.skills?.[0];
  const step = "Bạn có thể bắt đầu với “" + start.courseName + "”" + (skill ? " để luyện " + skill : "") + ".";
  if (learner.action === "project") {
    const size =
      learner.light || (learner.hours && learner.hours <= 5)
        ? "Với quỹ thời gian hiện tại, hãy thử một trường hợp nhỏ trước khi mở rộng."
        : "Khi đưa vào portfolio, hãy ghi rõ bài toán, cách làm và điều bạn sẽ cải thiện.";
    return [
      "Dự án tự luyện cho " + name + " — " + project + ".",
      size,
      "Bài tự kiểm tra đạt khi " + review + ".",
      "Đây là gợi ý thực hành riêng, ngoài đề cương khóa học.",
    ].join("\n\n");
  }
  if (learner.action === "fit") {
    const context =
      learner.level === "Cơ bản"
        ? "Bạn chưa cần quyết định ngay. Hãy thử một bài nhỏ để xem mình thích phần việc nào."
        : "Để kiểm tra mức độ phù hợp, bạn có thể thử một dự án nhỏ trước.";
    return [
      name + " phù hợp nếu bạn thích " + fit + ". " + work,
      "Điểm cần cân nhắc là " + challenge + ".",
      (learner.mathConcern
        ? "Nếu còn ngại toán, hãy bắt đầu bằng ví dụ có số nhỏ, thử giải thích kết quả bằng lời rồi mới viết công thức."
        : context) +
        " " +
        step,
      "Khi tìm hiểu sâu hơn, bạn nên luyện thêm " + beyond + ".",
    ].join("\n\n");
  }
  return work + " Hướng này phù hợp nếu bạn thích " + fit + ".";
}
