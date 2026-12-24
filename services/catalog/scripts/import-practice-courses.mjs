import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { CourseInput, CoursePackageInput, CurriculumInput, isOpenCourse } from "@spacex/contracts";
import courses from "./practice-courses.json" with { type: "json" };

const priceVnd = 2000;
const policyText = "Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.";
const published = (title) => ({ id: randomUUID(), title, published: true });
function prepare(item) {
  const { code, name, field, level, goal, tracks, skills, aliases, audience } = item;
  assert(isOpenCourse(code) && item.lessons.length === 5 && item.modules.length === 2);
  const course = CourseInput.parse({
    code, name, field, level, goal, priceVnd, policyText, deliveryModes: ["online"], branchIds: [], status: "active",
    description: audience + " Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.",
    learning: { tracks, skills, aliases, language: "Tiếng Việt" },
  });
  const lessons = item.lessons.map(({ title, body, exercise, check, url }) => ({
    ...published(title),
    body: [body, "Thực hành", exercise, "Tự kiểm tra", check].join("\n\n"),
    materials: [{ ...published("Đọc thêm · " + new URL(url).hostname), kind: "link", url }],
  }));
  const curriculum = CurriculumInput.parse({
    version: 0, publish: true,
    modules: item.modules.map((title, i) => ({ ...published(title), lessons: i ? lessons.slice(3) : lessons.slice(0, 3) })),
  });
  return { course, curriculum, packageCode: code + "-ONLINE", label: item.label };
}

const plans = courses.map(prepare);
assert.equal(new Set(plans.map(p => p.course.code)).size, 14);
assert.equal(plans.length, 14);
console.log("Validated 14 courses and 70 lessons");
if (process.argv[2] === "--import") {
  // The Catalog import job only creates new courses. Keep existing curricula and item IDs intact.
  assert(process.env.DATABASE_URL, "DATABASE_URL is required");
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("BEGIN");
    let created = 0;
    for (const { course, curriculum, packageCode, label } of plans) {
      const { code, name, description, field, level, goal, learning } = course;
      const result = await db.query(
        `INSERT INTO courses(code,name,description,field,level,goal,learning,delivery_modes,price_vnd,status,policy_text)
         VALUES ($1,$2,$3,$4,$5,$6,$7,ARRAY['online'],$8,'active',$9)
         ON CONFLICT(code) DO NOTHING RETURNING id`,
        [code, name, description, field, level, goal, learning, priceVnd, policyText],
      );
      if (!result.rowCount) {
        const { rows: [saved] } = await db.query(
          `SELECT c.name, c.learning, l.published_modules AS modules FROM courses c
           JOIN course_packages p ON p.course_id=c.id JOIN course_curricula l ON l.course_id=c.id
           WHERE c.code=$1 AND p.code=$2 AND p.price_vnd=$3 AND p.self_study AND p.status='active' AND c.status='active'`,
          [code, packageCode, priceVnd],
        );
        assert(saved?.name === name, "Existing course differs: " + code);
        assert.deepEqual(saved.learning, learning);
        const withoutIds = modules => JSON.parse(JSON.stringify(modules, (k, v) => k === "id" ? undefined : v));
        assert.deepEqual(withoutIds(saved.modules), withoutIds(curriculum.modules));
        continue;
      }
      const courseId = result.rows[0].id;
      const pkg = CoursePackageInput.parse({
        courseId, code: packageCode, name: "Tự học · " + label, sessionCount: 5, priceVnd, policyText, status: "active",
      });
      await db.query(
        `INSERT INTO course_packages(course_id,code,name,session_count,price_vnd,policy_text,status,self_study)
         VALUES ($1,$2,$3,$4,$5,$6,'active',true)`,
        [courseId, pkg.code, pkg.name, pkg.sessionCount, priceVnd, policyText],
      );
      await db.query(
        `INSERT INTO course_curricula(course_id,version,modules,published_version,published_modules)
         VALUES ($1,1,$2,1,$2)`, [courseId, JSON.stringify(curriculum.modules)],
      );
      created++;
    }
    await db.query("COMMIT");
    console.log(JSON.stringify({ created, unchanged: plans.length - created }));
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { await db.end(); }
  process.exit(0);
}
if (!["--preflight", "--open-classes"].includes(process.argv[2])) process.exit(0);

// Credentials stay on stdin. Use the same gateway and role checks as prepare-paid-self-study.
const { branchDirector, branchId, portalOrigin, cutoff, capacity } = JSON.parse(readFileSync(0, "utf8"));
assert.equal(new URL(portalOrigin).protocol, "https:");
assert(Date.parse(cutoff) > Date.now() && Number.isInteger(capacity) && capacity > 0 && capacity <= 500);
async function api(path, token, data, method = data ? "POST" : "GET") {
  const response = await fetch("http://gateway:4000/api/v1/" + path, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { ...(token && { authorization: "Bearer " + token }), ...(data && { "content-type": "application/json" }) },
    body: data && JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok) throw Error(method + " " + path + " HTTP " + response.status + " " + (body.error?.code ?? ""));
  return body.data;
}
async function login(credentials, role) {
  const session = await api("auth/login", null, credentials);
  assert.equal(session.user.role, role);
  return session.accessToken;
}
const director = await login(branchDirector, "branch_director");
const branch = await api("branches/" + branchId, director);
assert(branch.active && branch.kind === "branch");
const offers = await api("public-offers");
console.log(JSON.stringify({ existing: offers.length, capacity, cutoff, priceVnd }));
if (process.argv[2] === "--preflight") process.exit(0);

for (const { course, curriculum, packageCode } of plans) {
  const pkg = offers.find(row => row.courseCode === course.code && row.packageCode === packageCode);
  assert(pkg?.selfStudy && pkg.priceVnd === priceVnd && pkg.sessionCount === 5);
  const { courseId, packageId } = pkg;
  const offer = await api("public-offers/" + packageId + "?outline=1");
  assert(offer.sellable && offer.selfStudy && offer.priceVnd === priceVnd && offer.courseCode === course.code);
  assert.deepEqual(offer.outline, curriculum.modules.map(m => ({ title: m.title, lessons: m.lessons.map(l => l.title) })));
  const code = "SELF-STUDY-" + course.code;
  const classes = await api("classes?packageId=" + packageId, director);
  const onlineUrl = new URL("/student/hoc-lieu/" + course.code, portalOrigin).href;
  let cls = classes.find(row => row.code === code) ?? await api("classes", director, {
    code, name: "Tự học online · " + course.name, courseId, packageId, branchId,
    mode: "online", teacherId: null, roomId: null, onlineUrl, capacity, minimumSize: 0,
    registrationClosesAt: cutoff, decisionAt: cutoff, sessions: [],
  });
  assert(cls.selfPaced && cls.branchId === branchId && cls.packageId === packageId && cls.courseId === courseId &&
    cls.mode === "online" && cls.onlineUrl === onlineUrl && cls.sessions.length === 0);
  for (const [from, status] of [["DRAFT", "PLANNED"], ["PLANNED", "OPEN"]]) {
    if (cls.status === from)
      cls = await api("classes/" + cls.id + "/status", director, { status, version: cls.version });
  }
  assert.equal(cls.status, "OPEN");
  const registration = await api("public-checkouts/classes/" + packageId);
  assert(registration.some(row => row.id === cls.id && row.selfPaced && row.availableSeats > 0));
  console.log(JSON.stringify({ code: course.code, packageId, status: cls.status }));
}
