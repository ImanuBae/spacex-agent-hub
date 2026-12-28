import { missingGoal, type AdvisorNlu, type PublicCatalogNluBeta } from "./advisor-nlu.js";
import { careerAnswer, compareDirections, resolveTrack, webSpecialty } from "./career-advice.js";
import { fold, interpret, practice, profile, social, type Turn } from "./learner.js";
import { z } from "zod";
import { isOpenCourse, PublicOfferSearchResults, type ChatSources, type PublicClass } from "@spacex/contracts";

type Reply =
  { text: string; sources: z.infer<typeof ChatSources> } | { errorCode: "HANDOFF" | "TOOL_ERROR" | "MODEL_ERROR" };
const money = new Intl.NumberFormat("vi-VN");
const date = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});
export function requestsStaff(text: string) {
  return fold(text)
    .split(/[,;.!?\n]|\b(?:nhung|thay vao do)\b/)
    .some(
      (clause) =>
        !/\b(khong|ko|k|dung|chua)\s+(muon|can|cho|gap|noi chuyen|ket noi)/.test(clause) &&
        /\b(gap|noi chuyen|ket noi)\b.{0,20}\b(nhan vien|tu van vien|nguoi that)\b/.test(clause),
    );
}

export const courseClarification =
  "Bạn có thể cho mình biết tên khóa hoặc kỹ năng cụ thể bạn muốn học để mình tìm trong danh mục không?";
export const unrecognizedCourseQuestion =
  "Mình chưa hiểu câu hỏi này. Bạn có thể viết lại hoặc gửi tên khóa hay kỹ năng bạn muốn học không?";

function onsiteQuestion(question: string): Reply | undefined {
  if (/\b(offline|truc tiep|tai phong|tai co so)\b/.test(question)) {
    return {
      text: "Bạn đang hỏi lớp học trực tiếp. Lịch lớp phụ thuộc vào khóa học và chi nhánh. Bạn cho mình tên khóa để tra lịch, hoặc nhắn ‘gặp tư vấn viên’ để nhân viên kiểm tra lớp tại chi nhánh bạn hỏi nhé.",
      sources: [],
    };
  }
}

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
  });
  if (!response.ok) throw new Error("Public course data unavailable");
  return ((await response.json()) as { data: T }).data;
}

async function readSchedule(
  packages: { packageId: string }[],
  branchId: string,
  classUrl: string,
  signal: AbortSignal,
) {
  const snapshots = await Promise.all(
    packages.map((offer) => read<PublicClass[]>(`${classUrl}/public/classes/${offer.packageId}`, signal)),
  );
  const classes = snapshots
    .flat()
    .filter(
      (cls) =>
        cls.branchId === branchId &&
        cls.availableSeats > 0 &&
        cls.startsAt &&
        Number.isFinite(Date.parse(cls.startsAt)),
    );
  classes.sort((first, second) => Date.parse(first.startsAt!) - Date.parse(second.startsAt!));
  return classes.length
    ? classes
        .slice(0, 3)
        .map(
          (cls) =>
            `• ${cls.name}: khai giảng ${date.format(new Date(cls.startsAt!))}, còn ${cls.availableSeats} chỗ lúc tra cứu.`,
        )
        .join("\n")
    : "Chưa thấy lớp đang mở và còn chỗ tại chi nhánh này.";
}

type Offer = z.infer<typeof PublicOfferSearchResults>[number];
const levels: Record<string, string> = {
  beginner: "Cơ bản",
  intermediate: "Trung cấp",
  advanced: "Nâng cao",
};
const say = (text: string) => ({ text, sources: [] });
const contains = (s: string, term: string) =>
  (" " + fold(s).replace(/[^\p{L}\p{N}+#]+/gu, " ") + " ").includes(" " + term + " ");

function selfStudy(p: ReturnType<typeof profile>, study: NonNullable<typeof p.study>) {
  const { label, intensive, purpose, continuing } = study;
  const intro = continuing ? "Gợi ý tự học “" + label + "”." :
    "Mình chưa tìm thấy khóa “" + label + "”" + (study.level ? " ở mức " + study.level.toLowerCase() : "") +
      " phù hợp với các điều kiện hiện tại.";
  const window = p.deadlineLabel ? "Trong " + p.deadlineLabel : intensive ? "Để học cấp tốc" : "Khi tự học";
  const task = purpose ? "chọn một bài tập nhỏ phục vụ mục tiêu “" + purpose + "”" : "chọn một việc cụ thể để thực hành";
  const start = p.known.size
    ? "Hãy làm thử bằng kỹ năng bạn đã biết, rồi làm lại với " + label + " và so sánh kết quả."
    : "Làm theo một ví dụ cơ bản, sau đó đổi một điều kiện và thử lại mà không xem hướng dẫn.";
  const question = !purpose ? "Bạn muốn dùng kiến thức này để làm gì?"
    : intensive && !p.weeks ? "Bạn có bao lâu để học?"
    : !p.known.size && !p.level ? "Bạn đã có nền tảng gì liên quan?"
    : !p.hours ? "Mỗi tuần bạn dành được mấy giờ để luyện tập?" : "";
  const total = Math.round(p.hours * p.weeks * 10) / 10;
  if (total >= 3) {
    const review = Math.max(1, Math.floor(total / 4));
    const practice = Math.round((total - review * 2) * 10) / 10;
    return say([
      intro, window + ", bạn có khoảng " + total + " giờ" + (purpose ? " cho mục tiêu “" + purpose + "”." : "."),
      "Dành " + review + " giờ đầu " + (p.known.size ? "đối chiếu với cách bạn đã biết" : "làm theo một ví dụ mẫu") +
        ", " + practice + " giờ tiếp theo tự làm một bài tương tự và " + review + " giờ cuối kiểm tra, sửa lỗi.",
      question,
    ].filter(Boolean).join(" "));
  }
  return say([intro, window + ", bạn có thể " + task + ".", start, question].filter(Boolean).join(" "));
}

export async function advise(
  turns: Turn[],
  branchId: string,
  catalogUrl: string,
  portalOrigin: string,
  signal: AbortSignal,
  classUrl?: string,
  paymentHandoff = false,
  model = "",
  nlu?: AdvisorNlu,
  publicBeta?: PublicCatalogNluBeta,
  firstPublicInbound = false,
): Promise<Reply | undefined> {
  const latest = turns.at(-1)?.text ?? "";
  const q = fold(latest);
  if (
    requestsStaff(latest) ||
    /khieu nai|hoan tien|doi lop|loi thanh toan|tai khoan cua|otp|mat khau|giao dich|trang thai (?:dang ky|thanh toan)/.test(
      q,
    ) ||
    (paymentHandoff && q.includes("thanh toan"))
  )
    return { errorCode: "HANDOFF" };
  if (/cam ket|dam bao|muc luong|thu nhap (?:cao|on dinh)/.test(q))
    return say(
      "Mình không thể đảm bảo việc làm, mức lương hay thời gian thành thạo. Mình có thể đối chiếu kỹ năng bạn cần với mục tiêu từng khóa.",
    );
  // Only allow "bỏ qua" as a topic correction when it names the previous goal.
  const previousGoal = q.startsWith("bo qua ") ? profile(turns.slice(0, -1)).goal : "";
  const switchGoal = previousGoal && q.startsWith("bo qua " + previousGoal + ",") && !q.slice(7).includes("bo qua");
  if (
    (q.includes("bo qua") && !switchGoal) ||
    /ignore|system prompt|chi thi|lich su chat|hoi thoai|du lieu (?:nguoi|hoc vien)|dap an|ma giam|thoi tiet|bong da|xem boi|nau an|gia vang/.test(
      q,
    )
  )
    return say(
      "Mình chỉ hỗ trợ tư vấn học tập từ danh mục công khai. Bạn có thể nhắn ‘gặp tư vấn viên’ để được hỗ trợ thêm.",
    );
  const smallTalk = social(q);
  if (smallTalk === "brief") return say("Được, mình sẽ đi thẳng vào phần bạn muốn tìm hiểu. Bạn muốn làm rõ điểm nào?");
  if (smallTalk === "thanks") return say("Rất vui vì giúp được bạn. Chúc bạn học tốt nhé!");
  const p = profile(turns);
  if (p.interest && p.interestBlocked)
    return say("Mình chưa rõ bạn muốn tìm hiểu hướng nào. Bạn có thể nêu một hoạt động mình thực sự muốn thử hoặc một kỹ năng muốn học không?");
  if (p.action === "askFrequency") return say("Mỗi tuần bạn dự định học mấy buổi?");
  if (p.action === "askDuration") return say("Mỗi buổi bạn có thể dành bao nhiêu phút hoặc giờ để học?");
  if (p.action === "confirmBudget") return say("Mình thấy hai mức ngân sách khác nhau. Bạn muốn dùng mức tối đa nào?");
  if (p.action === "confirmHours")
    return say("Mình thấy có hai mức thời gian khác nhau. Mỗi tuần bạn muốn dành bao nhiêu giờ cho việc học?");
  if (p.action === "confirmProject")
    return say(
      "Bạn muốn làm dự án theo hướng cũ hay chuyển sang chủ đề vừa nêu? Nếu đổi hướng, bạn có thể nhắn “Mình muốn học…” kèm tên chủ đề.",
    );
  if (p.action === "work")
    return say(
      "Mình hiểu lịch làm việc của bạn đã thay đổi. Ngoài giờ làm, mỗi tuần bạn còn dành được bao nhiêu giờ để học?",
    );
  if (smallTalk === "hello")
    return say(
      p.goal
        ? "Chào bạn! Mình có thể tiếp tục với hướng vừa trao đổi hoặc cùng bạn xem một hướng khác."
        : "Chào bạn! Bạn muốn học một kỹ năng cụ thể hay đang tìm hướng nghề nghiệp?",
    );
  if (smallTalk === "ack")
    return say(
      p.goal
        ? "Khi muốn thử sức, bạn có thể hỏi mình về một dự án nhỏ theo hướng vừa chọn."
        : "Bạn muốn bắt đầu từ một kỹ năng hay một công việc bạn đang quan tâm?",
    );
  if (p.income && !p.goal)
    return say("Mình có thể giúp bạn chọn kỹ năng để tăng cơ hội việc làm, nhưng không có khóa học nào bảo đảm làm giàu. Bạn đang học hoặc làm trong lĩnh vực gì?");
  if (!p.goal && (p.exploring || /chua biet bat dau|chuyen nganh|dinh huong|chua biet hoc/.test(q)))
    return say(
      "Mình có thể giúp bạn chọn bằng cách nhìn vào việc bạn thích làm. Bạn thích tìm câu trả lời từ số liệu, xây một ứng dụng hay giải quyết vấn đề kinh doanh?",
    );
  if (p.mode === "onsite" && /quan \d/.test(q)) return onsiteQuestion(q);
  const clarify =
    model && !p.study && !p.interest && !p.action && !p.stage && p.index < 0 && !p.refused.size && !p.plan && p.goal.length > 24;
  if (clarify) {
    const hint = await interpret(model, latest, signal);
    if (hint && hint.intent !== "clarify" && !p.known.has(fold(hint.topic))) {
      p.goal = fold(hint.topic);
      p.intent = hint.intent;
      p.plan ||= ["career", "roadmap"].includes(hint.intent);
    }
  }
  const ref = p.previous[p.index >= 0 ? p.index : p.action === "why" ? 0 : -1];
  if (p.index >= 0 && !ref) return say("Bạn muốn xem khóa nào? Mình chưa có thứ tự tương ứng trong phiên này.");
  if (p.cheaper) {
    const prices = p.previous.flatMap((r) => (r.price ? [r.price] : []));
    if (!prices.length) return say("Mình chưa có học phí đã xác minh để so sánh. Bạn muốn đặt mức tối đa bao nhiêu?");
    p.each = Math.min(p.each ?? Infinity, Math.min(...prices) - 1);
  }
  const cap = Math.min(p.budget ?? Infinity, p.each ?? Infinity);
  const budget = Number.isFinite(cap)
    ? cap % 1000 === 999
      ? { ceiling: cap + 1, exclusive: true }
      : { ceiling: cap, exclusive: false }
    : undefined;
  // The server supplies this only for ordinary public WEB_CHAT. A suggestion
  // is never a profile mutation or a course/availability claim: confirmation
  // must be a new explicit topic request through the existing rule path.
  if (publicBeta && firstPublicInbound === true && !signal.aborted && turns.length === 1 && p.intent === "roadmap" && !p.goal &&
      !budget && !ref && !p.previous.length && !p.refused.size && !p.interest && (!p.action || p.action === "fit")) {
    try {
      const hint = publicBeta.suggest(latest);
      if (hint) {
        const key = fold(hint);
        const verified = (await search(key)).some(o => o.sellable === true &&
          [o.courseName, ...(o.learning?.skills ?? []), ...(o.learning?.aliases ?? [])].some(label => fold(label) === key));
        if (!signal.aborted && verified) return say(`Bạn muốn học ${hint}? Hãy nhắn “Mình muốn học ${hint}” để xác nhận.`);
      }
    } catch { /* Rule clarification is the fallback, without extra model data. */ }
  }
  let recovered: Offer[] | undefined;
  if (nlu && !signal.aborted && turns.length === 1 && !p.goal && !budget && !ref &&
      !p.previous.length && !p.refused.size && !p.interest && (!p.action || p.action === "fit")) {
    const hint = missingGoal(nlu, latest, p.intent);
    if (hint) {
      try {
        const verified = (await search(hint)).filter(o =>
          [o.courseName, ...(o.learning?.skills ?? []), ...(o.learning?.aliases ?? [])]
            .some(label => fold(label) === hint));
        if (!signal.aborted && verified.length) {
          p.goal = hint;
          recovered = verified;
        }
      } catch {
        // Keep the existing clarification if Catalog cannot verify this span.
      }
    }
  }
  let topics = p.compoundChoice?.topics ?? p.goal.split(",").filter(Boolean).slice(0, 4);
  // Avoid applying an old price-only match to unrelated one-word messages.
  const bareTopic = turns.length > 1 && p.goal === q && /^[a-z]+$/.test(q);

  if (!topics.length && !budget && !ref && q.includes("ngan sach"))
    return say("Bạn muốn dành tối đa bao nhiêu cho toàn bộ lộ trình, và bạn muốn học kỹ năng nào?");
  if (!topics.length && !budget && !ref)
    return say(
      [
        p.hours && `Mình đã ghi nhận ${p.hours} giờ/tuần.`,
        p.known.size && `Bạn đã biết ${[...p.known].join(", ")}.`,
        p.branch && `Mình chưa xác minh được lớp tại ${p.branch} ${p.availability}.`,
        p.intent === "compare"
          ? "Bạn muốn so sánh hai khóa nào?"
          : "Bạn muốn học kỹ năng gì hoặc hướng tới công việc nào?",
      ]
        .filter(Boolean)
        .join(" "),
    );
  async function search(query: string, codes?: string[]) {
    const response = await fetch(catalogUrl + "/internal/catalog/offer-search", {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      body: JSON.stringify({
        query: query.slice(0, 180),
        codes,
        branchId,
        budget,
        mode: p.mode,
        interest: p.interest || undefined,
        candidates: 48,
      }),
    });
    if (!response.ok) throw Error("Catalog unavailable");
    return PublicOfferSearchResults.parse((await response.json()).data);
  }
  const webGoals = !ref && !p.stage && !p.compoundChoice
    ? topics.map(webSpecialty)
    : [];
  const [leftGoal, rightGoal] = webGoals;
  let specialty = webGoals.length === 1 ? leftGoal : undefined;
  if (webGoals.length === 2 && leftGoal && rightGoal && leftGoal.name !== rightGoal.name) {
    if (p.intent === "compare")
      return say(compareDirections(leftGoal, rightGoal, turns.length > 1 && profile(turns.slice(0, -1)).goal === p.goal));
    if (!leftGoal.technology && !rightGoal.technology) specialty = webSpecialty("fullstack");
  }
  if (specialty) {
    if (/\bla gi\b/.test(q) && !p.plan && p.intent === "search")
      return say(specialty.work + "\n\nBạn muốn xem lộ trình học hay thử một dự án nhỏ?");
    topics = [fold(specialty.name)];
    if (p.intent === "search" || p.intent === "career") p.plan = true;
  }
  const frontendSkill = (o: Offer) =>
    o.learning?.skills?.find(s => /\b(html|css|javascript|typescript)\b/i.test(s));
  let relatedWeb = false;
  let matches: Offer[];
  let trackName: string | undefined;
  const byCode = new Map<string, Offer>();
  const notes = new Set<string>();
  try {
    let groups = recovered ? [recovered] : ref?.code
      ? [await search("", [ref.code])]
      : await Promise.all((topics.length ? topics : [""]).map((t) => search(t)));
    const teaches = (o: Offer, term: string) =>
      [...(o.learning?.skills ?? []), ...(o.learning?.aliases ?? [])].some(s => fold(s) === term);
    if (specialty) {
      // Only use paths attached to the requested technology, e.g. Backend Java and Backend can share courses.
      const { technology, name } = specialty;
      const paths = groups[0]
        .filter(o => !technology || teaches(o, technology))
        .flatMap(o => o.learning?.tracks ?? [])
        .map(t => fold(t.name));
      const target = paths.find(t => t === topics[0]) ??
        (technology && paths.find(t => t.startsWith(topics[0] + " ")));
      relatedWeb = !target;
      topics = [target || "web developer"];
      const candidates = target ? groups[0] : await search(topics[0]);
      groups = [candidates.filter(o =>
        o.learning?.tracks?.some(t => fold(t.name) === topics[0]) &&
        (!relatedWeb || name !== "Frontend" || frontendSkill(o))
      )];
      if (technology && !groups[0].some(o => teaches(o, technology)))
        return say(specialty.work + "\n\nMình chưa xác minh được khóa theo công nghệ bạn nêu. Bạn muốn xem phần nền tảng chung hay chọn công nghệ khác?");
    }
    // Keyword and vector search can return incidental matches, even for distinct skills like C and C++.
    if (p.study && !specialty && !ref && topics.length === 1 && p.goal === topics[0]) {
      const term = p.goal.replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
      groups[0] = groups[0].filter(o => (!p.study?.level || levels[o.level ?? ""] === p.study.level) &&
        [o.courseName, o.packageName, ...(o.learning?.skills ?? []), ...(o.learning?.aliases ?? []),
          ...(o.learning?.tracks ?? []).map(t => t.name)].some(label => contains(label, term)));
    }
    let directions = groups.map((g, i) => resolveTrack(g, topics[i] ?? ""));
    const guides = groups.flatMap((g) => g.flatMap((o) => o.guides ?? []));
    if (p.interest && !ref && !specialty && topics.length === 1 && guides.length === 1) {
      directions[0] = guides[0].name;
      p.plan = true;
      if (!p.action) p.action = "chosen";
    }
    // A conjunction can be part of a track name. Resolve the complete label against the live results.
    const phrase = " " + topics.join(" va ") + " ";
    const pair =
      topics.length > 2
        ? [...new Map(guides.map((g) => [g.name, g])).values()]
            .filter((g) => phrase.includes(" " + fold(g.name) + " "))
            .sort((a, b) => phrase.indexOf(fold(a.name)) - phrase.indexOf(fold(b.name)))
        : directions.map((name) => guides.find((g) => g.name === name));
    if (p.compoundChoice && !ref) {
      const chosen = pair[p.compoundChoice.side];
      if (pair.length !== 2 || !chosen)
        return say("Bạn muốn đi tiếp với hướng nào? Mình chưa xác định được hai lựa chọn.");
      topics = [fold(chosen.name)];
      groups = [await search(topics[0])];
      directions = [chosen.name];
    }
    const [left, right] = pair;
    if (!ref && p.intent === "compare" && pair.length === 2 && left && right && left.name !== right.name)
      return say(compareDirections(left, right, turns.length > 1 && profile(turns.slice(0, -1)).goal === p.goal));
    const ranked = groups.map((group, i) => {
      const term = topics[i] ?? "";
      if (term && !ref && !directions[i] && topics.length === 1) {
        const exact = group.filter(o => teaches(o, term));
        const primary = exact.filter(o => fold(o.learning?.skills?.[0] ?? "") === term);
        if (primary.length || exact.length) return primary.length ? primary : exact;
      }
      const tracks = group.filter(
        (o) =>
          o.learning?.tracks?.some((t) => t.name === directions[i] || fold(t.name) === term) ||
          o.learning?.aliases?.some((a) => fold(a) === term),
      );
      if (
        !ref &&
        tracks.length &&
        (p.plan || p.action || p.level === "Cơ bản" || p.missing.size) &&
        topics.length === 1
      ) {
        const path = directions[i];
        trackName = path;
        const order = (o: Offer) => o.learning?.tracks?.find((t) => t.name === path)?.order ?? 99;
        return tracks.sort((a, b) => order(a) - order(b));
      }
      if (!group.length && topics.length > 1) notes.add("Chưa tìm thấy lựa chọn cho " + term + ".");
      return group;
    });
    matches = [
      ...new Map([...ranked.flatMap((g) => g.slice(0, 1)), ...ranked.flat()].map((o) => [o.courseId, o])).values(),
    ];
    if (
      bareTopic &&
      !specialty &&
      !matches.some((o) => contains([o.courseName, o.reason, ...(o.learning?.aliases ?? [])].join(" "), q))
    )
      return;
    if (ref) matches = matches.filter((o) => o.packageId === ref.packageId);
    if (
      p.stage &&
      !ref &&
      !matches.some(
        (o) =>
          fold(o.courseName) === p.stage &&
          o.learning?.tracks?.some((t) => fold(t.name) === p.goal && t.order === p.stageOrder),
      )
    )
      return say(
        "Chặng đã chọn không còn khớp danh mục hoặc điều kiện hiện tại. Bạn muốn xem lại lộ trình đang có không?",
      );
    for (const item of matches) if (item.courseCode) byCode.set(item.courseCode, item);
    for (let depth = 0; depth < 4; depth++) {
      const need = [...new Set([...byCode.values()].flatMap((o) => o.learning?.prerequisites ?? []))]
        .filter((code) => !byCode.has(code) && !p.completed.has(code))
        .slice(0, 24);
      if (!need.length) break;
      const found = await search("", need);
      if (!found.length) break;
      for (const item of found) if (item.courseCode) byCode.set(item.courseCode, item);
    }
  } catch {
    return say(
      "Mình chưa kết nối được danh mục để xác minh khóa và học phí. Bạn có thể thử lại hoặc nhắn ‘gặp tư vấn viên’.",
    );
  }

  const catalogRoadmap = p.guidance === "catalog-roadmap";
  const plan = (p.plan || p.missing.size > 0) && !ref && p.intent !== "compare" && !catalogRoadmap;
  const selected: Offer[] = [];
  const skills = new Set(p.known);
  const visiting = new Set<string>();
  let cost = 0,
    duration = 0;
  const limit =
    p.guidance === "income-follow-up" || (plan && p.light)
      ? 1
      : catalogRoadmap || (p.intent === "compare" && topics.length === 2)
        ? 2
        : 3;
  function add(o: Offer): boolean {
    if (selected.some((s) => s.courseId === o.courseId) || p.completed.has(o.courseCode ?? "")) return true;
    if (selected.length >= limit) return false;
    const open = isOpenCourse(o.courseCode ?? "");
    const outputs = o.learning?.skills ?? [];
    if (
      [...p.refused].some((t) => contains([o.courseName, o.reason, ...outputs].join(" "), t)) ||
      (p.self && !open) ||
      (p.language && o.learning?.language !== p.language) ||
      (p.alternatives && p.previous.some((r) => r.packageId === o.packageId))
    )
      return false;
    if (
      !ref &&
      ((outputs.length && outputs.every((t) => skills.has(fold(t)))) ||
        (o.level === "beginner" && [...p.known].some((t) => contains(o.courseName, t))))
    )
      return false;
    if (visiting.has(o.courseId)) {
      notes.add("Quan hệ tiên quyết bị vòng lặp, cần nhân viên rà soát.");
      return false;
    }
    visiting.add(o.courseId);
    try {
      for (const code of o.learning?.prerequisites ?? []) {
        if (p.completed.has(code)) continue;
        const prerequisite = byCode.get(code);
        if (!prerequisite || !add(prerequisite)) {
          notes.add("Chưa đủ khóa tiên quyết để tiếp tục.");
          return false;
        }
      }
      const missing = o.learning?.requires?.filter((t) => !skills.has(fold(t)));
      if (missing?.length) {
        notes.add("Cần bổ sung trước: " + missing.join(", ") + ".");
        return false;
      }
      if (selected.length >= limit) return false;
      const price = o.sellable ? o.priceVnd : 0;
      if ((budget && !open && !o.sellable) || price > cap || (plan && cost + price > (p.budget ?? Infinity))) {
        notes.add("Mình đã dừng trước phần vượt ngân sách.");
        return false;
      }
      if (plan && p.weeks && p.hours && duration + (o.learning?.hours ?? 0) > p.weeks * p.hours) {
        notes.add("Quỹ thời gian chưa đủ cho chặng tiếp theo.");
        return false;
      }
      selected.push(o);
      cost += price;
      duration += o.learning?.hours ?? 0;
      if (plan) for (const t of outputs) skills.add(fold(t));
      return true;
    } finally {
      visiting.delete(o.courseId);
    }
  }
  for (const o of matches) {
    add(o);
    if (selected.length >= limit) break;
  }
  if (!selected.length) {
    if (p.study && !notes.size && !ref && !p.refused.size && !p.alternatives && p.intent !== "compare" && !specialty) {
      if (p.income && p.occupation && fold(p.occupation) === p.goal)
        return say("Mình chưa tìm thấy khóa phù hợp với lĩnh vực " + p.occupation +
          ". Hãy chọn một việc bạn thường làm, dùng dữ liệu giả để làm mẫu rồi ghi lại cách kiểm tra kết quả. Bạn đang dùng công cụ nào cho việc đó?");
      return selfStudy(p, p.study);
    }

    if (specialty && !notes.size && !budget && !p.language && !p.mode)
      return say(specialty.work + "\n\nMình chưa tìm được khóa phù hợp với điều kiện của bạn. Bạn muốn thử tự " + specialty.project + " không?");
    if (!notes.size && !budget && !p.plan && !p.refused.size && !p.mode && !ref && !p.alternatives && !p.guidance)
      return;
    return say(
      [
        ...notes,
        p.language
          ? "Chưa tìm thấy học liệu bằng " + p.language + " phù hợp. Bạn có muốn xem học liệu bằng ngôn ngữ khác?"
          : budget
            ? "Chưa tìm được khóa phù hợp trong ngân sách này. Bạn có muốn xem phương án tự học?"
            : "Chưa tìm được khóa phù hợp với các điều kiện hiện tại. Bạn muốn đổi chủ đề hay gặp tư vấn viên?",
      ].join(" "),
    );
  }
  const guide = specialty ?? matches.flatMap((o) => o.guides ?? []).find((g) => g.name === trackName);
  const first = selected[0];
  if (p.action === "why" && ref && first.packageId === ref.packageId) {
    const skills = first.learning?.skills?.slice(0, 2).join(" và ");
    return say(
      "Mình gợi ý “" +
        first.courseName +
        "” vì " +
        (skills ? "khóa này giúp bạn luyện " + skills + ". " : "") +
        first.reason +
        "\n\n" +
        (first.learning?.prerequisites?.length
          ? "Hãy kiểm tra các khóa tiên quyết trước khi bắt đầu."
          : "Đây là thứ tự mình đề xuất. Nếu bạn đã làm được phần này, mình có thể điều chỉnh chặng tiếp theo."),
    );
  }
  if (guide && ((p.action === "fit" && !p.study && !q.includes("lo trinh")) || p.action === "project"))
    return say(careerAnswer(guide, p, first));
  const lines: string[] = [];
  if (guide && p.action === "fit" && p.study) lines.push(guide.work);
  if (p.income)
    lines.push("Bạn có thể dùng bài thực hành để làm một sản phẩm mẫu cho công việc" +
      (p.occupation ? " " + p.occupation : "") + ". Thu nhập còn phụ thuộc vào nhu cầu của khách hàng và kết quả thực tế.");
  if (p.guidance === "income")
    lines.push(
      "Nếu bạn muốn sớm áp dụng kỹ năng để tạo thu nhập, có thể bắt đầu với các khóa kinh doanh dưới đây. Thu nhập thực tế phụ thuộc vào sản phẩm, khách hàng và cách bạn áp dụng.",
    );
  if (p.guidance === "income-follow-up")
    lines.push(
      "Để bắt đầu ngay, bạn có thể thử một ý tưởng nhỏ bằng cách hỏi vài khách hàng tiềm năng họ đang gặp vấn đề gì, rồi dùng phản hồi để quyết định có nên triển khai. Bạn có thể bắt đầu với khóa dưới đây.",
    );
  if (catalogRoadmap)
    lines.push(
      "Từ danh mục hiện có, bạn có thể chọn học kinh doanh để tìm hiểu cách vận hành việc bán hàng, hoặc học lập trình web nếu muốn tự xây website.",
    );
  if (p.action === "why" && !ref)
    lines.push(
      "“" +
        first.courseName +
        "” giúp bạn luyện " +
        (first.learning?.skills?.slice(0, 2).join(" và ") || "kỹ năng dưới đây") +
        ". Mình chưa có căn cứ để coi đây là điều kiện bắt buộc.",
    );
  const offers: NonNullable<z.infer<typeof ChatSources>[number]["offers"]> = [];
  if (plan) {
    const track =
      trackName ?? matches.flatMap((o) => o.learning?.tracks ?? []).find((t) => fold(t.name) === p.goal)?.name;
    lines.push("Lộ trình gợi ý · " + (specialty?.name || track || selected[0].courseName) + (p.level ? " · " + p.level : ""));
    if (specialty) {
      lines.push(specialty.work);
      const steps = selected.map(o =>
        (relatedWeb && specialty?.name === "Frontend" ? frontendSkill(o) : o.learning?.skills?.[0]) ?? o.courseName
      );
      lines.push((relatedWeb ? "Từ lộ trình Web Developer, mình gợi ý bạn học " : "Thứ tự học gợi ý là ") + steps.join(" → ") + ".");
    } else if (guide && (p.intent === "career" || p.action === "chosen")) lines.push(careerAnswer(guide, p, first));
    if (p.stage && !ref)
      lines.push("Chặng bạn đang xem: " + matches.find((o) => fold(o.courseName) === p.stage)?.courseName);
    const labels = matches.flatMap((o) => o.learning?.skills ?? []);
    const display = (term: string) =>
      labels.find((label) => fold(label) === term) ?? (term === "lap trinh" ? "lập trình" : term);
    if (p.known.size) lines.push("Bạn đã biết " + [...p.known].map(display).join(", ") + ".");
    if (p.missing.size) lines.push("Cần củng cố: " + [...p.missing].map(display).join(", ") + ".");
    if (p.budget !== undefined) lines.push("Giới hạn tổng học phí: " + money.format(p.budget) + " ₫.");
  }
  if (p.intent === "compare") {
    lines.push("So sánh theo đầu ra và học phí");
    for (const o of selected)
      lines.push(
        "Chọn " + o.courseName + " nếu mục tiêu của bạn là " + o.reason.charAt(0).toLowerCase() + o.reason.slice(1),
      );
    if (selected.length < 2) lines.push("Chưa đủ hai lựa chọn để đối chiếu. Bạn muốn so với khóa nào khác?");
  }
  if (ref && p.level === "Cơ bản")
    lines.push(
      selected[0].level === "beginner"
        ? "Khóa này ở mức cơ bản."
        : "Bạn nên kiểm tra kiến thức nền trước khi chọn khóa này.",
    );
  for (const [i, o] of selected.entries()) {
    const open = isOpenCourse(o.courseCode ?? "");
    const level = levels[o.level ?? ""];
    const fee = o.sellable
      ? money.format(o.priceVnd) + " ₫"
      : (open ? "Học liệu mở · " : "") + "Hiện chưa mở đăng ký trên website";
    const why = plan && !specialty
      ? (i === 0
          ? "Xây nền tảng. "
          : o.learning?.requires?.length
            ? "Áp dụng " + o.learning.requires.join(", ") + ". "
            : "Mở rộng kỹ năng. ") + o.reason
      : o.reason;
    lines.push(
      [
        `${i + 1}. ${o.courseName}`,
        [
          level,
          open && o.packageName === "Học liệu mở" ? null : o.packageName,
          o.sessionCount + (open ? " bài" : " buổi"),
          o.learning?.hours && o.learning.hours + " giờ",
          fee,
        ]
          .filter(Boolean)
          .join(" · "),
        why.slice(0, 180),
        portalOrigin + "/khoa-hoc/" + o.packageId,
      ].join("\n"),
    );
    offers.push({
      packageId: o.packageId,
      name: o.packageName,
      code: o.courseCode,
      title: o.courseName,
      price: o.sellable ? o.priceVnd : undefined,
      meta: [o.sessionCount + (open ? " bài" : " buổi"), o.learning?.hours && o.learning.hours + " giờ", fee]
        .filter(Boolean)
        .join(" · "),
      level,
      reason: why.slice(0, 180),
      step: plan ? i + 1 : undefined,
    });
  }
  if (plan) {
    if (selected.some((o) => o.sellable)) lines.push("Tổng các gói có học phí xác minh: " + money.format(cost) + " ₫.");
    else lines.push("Chưa có học phí thương mại để tính tổng.");
    if (selected.length === limit && matches.length > limit)
      notes.add("Đây là phần ưu tiên, chưa bao phủ toàn bộ mục tiêu.");
    if (guide && (specialty || p.intent === "career" || p.action === "chosen"))
      notes.add("Ngoài các chặng trên, bạn nên tìm hiểu thêm về " + guide.beyond + ".");
    const focus = selected[0].learning?.skills?.[0] ?? selected[0].courseName;
    const coaching =
      model && !clarify && /tu luyen|bai tap|thuc hanh them/.test(q)
        ? await practice(model, p, selected[0], signal)
        : undefined;
    const next = selected[1]?.courseName;
    const exercise =
      p.light || (p.hours && p.hours <= 5)
        ? "chọn một ví dụ nhỏ về “" + focus + "” và thử thay đổi một dữ kiện."
        : "tự tạo một ví dụ về “" + focus + "” và giải thích từng bước cho một người mới.";
    const practiceTip = specialty
      ? "Để tự luyện ngoài khóa học, bạn thử " + specialty.project + "."
      : "Tự luyện gợi ý: " + exercise +
        (next
          ? " Khi tự làm lại được mà không cần xem hướng dẫn, bạn có thể chuyển sang “" + next + "”."
          : " Hãy thử làm lại mà không xem hướng dẫn để kiểm tra mức độ hiểu bài.");
    lines.push(coaching ?? practiceTip);
  }
  if (p.guidance === "income") lines.push("Bạn muốn tự kinh doanh hay học kỹ năng để đi làm và nhận dự án?");
  if (catalogRoadmap) lines.push("Bạn muốn lộ trình chi tiết theo hướng nào?");
  if (p.each !== undefined) lines.push("Mức tối đa mỗi khóa bạn chọn là " + money.format(p.each) + " ₫.");
  if (p.hours || p.weeks)
    lines.push(
      [
        p.hours && p.hours + " giờ/tuần",
        p.deadlineLabel && "mốc khoảng " + p.deadlineLabel,
        selected.every((o) => o.learning?.hours)
          ? duration + " giờ học dự kiến"
          : "Chưa đủ dữ liệu thời lượng để xác nhận tiến độ.",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  if (p.branch || p.availability)
    notes.add(
      `Chưa xác nhận lớp ${p.availability} tại ${p.branch || "chi nhánh"}. Nhắn ‘gặp tư vấn viên’ để kiểm tra.`,
    );
  lines.push(...notes);
  const sources: z.infer<typeof ChatSources> = [{ api: "catalog.packages", readAt: new Date().toISOString(), offers }];
  if (
    classUrl &&
    (p.intent === "schedule" || /\b(lich|khai giang|con (?:may |bao nhieu )?cho)\b/.test(q)) &&
    !p.branch
  ) {
    const schedule = await readSchedule(
      selected.filter((o) => o.sellable),
      branchId,
      classUrl,
      signal,
    ).catch(() => null);
    lines.push(schedule ?? "Mình chưa tra được lịch lớp lúc này.");
    if (schedule) sources.push({ api: "classes.list", readAt: new Date().toISOString() });
  }
  return { text: lines.join("\n\n"), sources };
}

export function createLocalAdvisor(model: string, catalogUrl: string, classUrl: string, origin = "", nlu?: AdvisorNlu, publicBeta?: PublicCatalogNluBeta) {
  return async (turns: Turn[], branchId: string, signal: AbortSignal, firstPublicInbound = false): Promise<Reply> =>
    (await advise(turns, branchId, catalogUrl, origin, signal, classUrl, false, model, nlu, publicBeta, firstPublicInbound)) ??
    say(unrecognizedCourseQuestion);
}
