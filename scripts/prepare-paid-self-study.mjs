import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { center, branchDirector, branchId, portalOrigin, cutoff, capacity } = JSON.parse(readFileSync(0, "utf8"));
const origin = new URL(portalOrigin);
assert.equal(origin.protocol, "https:", "The published learning link must use HTTPS");
assert.match(branchId, /^[a-f0-9-]{36}$/);
assert(Date.parse(cutoff) > Date.now());
assert(Number.isInteger(capacity) && capacity >= 1 && capacity <= 500);
const courses = JSON.parse(readFileSync(new URL("../services/catalog/scripts/open-courses.json", import.meta.url), "utf8"));
assert.equal(new Set(courses.map(course => course.code)).size, 20);
const tuition = 2000;
const policy = "Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.";
const previousPolicy = "Học liệu mở phi thương mại. Giá hiển thị chỉ dùng trong demo.";

async function api(path, { token, method = "GET", data } = {}) {
  const response = await fetch("http://gateway:4000/api/v1/" + path, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { ...(token && { authorization: "Bearer " + token }), ...(data && { "content-type": "application/json" }) },
    body: data && JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok) throw Error(path + " HTTP " + response.status + " " + (body.error?.code ?? ""));
  return body.data;
}

async function login(credentials, role) {
  const session = await api("auth/login", { method: "POST", data: credentials });
  assert.equal(session.user.role, role);
  return session.accessToken;
}

const manager = await login(center, "center_director");
const director = await login(branchDirector, "branch_director");
const branch = await api("branches/" + branchId, { token: director });
assert(branch.active && branch.kind === "branch");
const offers = await api("public-offers");
const targets = [];
for (const { code, lessons } of courses) {
  const offer = offers.find(row => row.courseCode === code && row.packageCode === code + "-ONLINE");
  assert(offer && offer.priceVnd === tuition && offer.sessionCount === lessons.length && offer.deliveryModes.includes("online"));
  const detail = await api("public-offers/" + offer.packageId + "?outline=1");
  assert.equal(detail.outline.flatMap(module => module.lessons).length, lessons.length);
  targets.push(offer);
}

const opened = [];
for (const offer of targets) {
  const pkg = await api("packages/" + offer.packageId, { token: manager });
  const course = await api("courses/" + offer.courseId, { token: manager });
  if (course.policyText === previousPolicy) {
    const { id, code, name, goal, level, deliveryModes, branchIds, status } = course;
    await api("courses/" + id, { token: manager, method: "PUT", data: {
      code, name, goal, level, deliveryModes, branchIds, status, priceVnd: tuition, policyText: policy,
      description: course.description.replace(previousPolicy, "").trim(),
    } });
  }
  if (!pkg.selfStudy) {
    await api("packages/" + pkg.id, { token: manager, method: "PUT", data: {
      courseId: pkg.courseId, code: pkg.code, name: "Gói tự học online", sessionCount: pkg.sessionCount,
      priceVnd: tuition, status: pkg.status, selfStudy: true, policyText: policy,
    } });
  }
  const code = "SELF-STUDY-" + offer.courseCode;
  const classes = await api("classes?packageId=" + pkg.id, { token: director });
  let cls = classes.find(item => item.code === code);
  if (!cls) {
    cls = await api("classes", { token: director, method: "POST", data: {
      code, name: "Tự học online · " + offer.courseName, courseId: offer.courseId, packageId: pkg.id, branchId,
      mode: "online", teacherId: null, roomId: null, onlineUrl: new URL("/student/hoc-lieu/" + offer.courseCode, origin).href,
      capacity, minimumSize: 0, registrationClosesAt: cutoff, decisionAt: cutoff, sessions: [],
    } });
  }
  assert(cls.selfPaced && cls.branchId === branchId && cls.mode === "online" && cls.sessions.length === 0);
  for (const status of ["PLANNED", "OPEN"]) {
    if (status === "PLANNED" ? cls.status !== "DRAFT" : cls.status !== "PLANNED") continue;
    cls = await api("classes/" + cls.id + "/status", { token: director, method: "POST", data: { status, version: cls.version } });
  }
  assert.equal(cls.status, "OPEN");
  const registration = await api("public-checkouts/classes/" + pkg.id);
  assert(registration.some(item => item.id === cls.id && item.selfPaced && item.availableSeats > 0));
  opened.push({ packageCode: pkg.code, classCode: cls.code, availableSeats: cls.available, cutoff: cls.registrationClosesAt });
}
console.log(JSON.stringify({ priceVnd: tuition, branch: branch.code, opened }, null, 2));
