import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { staffLogin, studentLogin } from "./n8n06-portal.mjs";

const code = "DEMO-PYTHON";
const coursePath = "/student/hoc-lieu/" + code;
const videoUrl = "https://media.example.test/python-demo.webm";

export async function fixtureLearner(api, branch, staff, label, email) {
  const person = await api("crm", "/api/v1/crm/people", "POST",
    { branchId: branch, kind: "LEARNER", fullName: label, email }, staff.accessToken, 201, randomUUID());
  const { accountId } = await api("identity", "/api/v1/learner-identities", "POST",
    { learnerId: person.id, branchId: branch, email, name: label }, undefined, 201);
  return { id: accountId, email };
}

export async function pythonLmsBrowser({ h, browser, page, other, granted, student, courseId, lmsAdmin, password, origin, screen }) {
  const endpoint = origin + "/api/student-library?course=" + code;
  const adminEndpoint = origin + "/api/v1/courses/" + courseId + "/curriculum";
  async function read(client, url) {
    const response = await client.request.get(url);
    assert.equal(response.status(), 200);
    return (await response.json()).data;
  }
  function patch(client, version, change, from = origin) {
    return client.request.patch(endpoint, { headers: { origin: from }, data: { version, change } });
  }
  async function waitProgress(client, predicate, label) {
    let progress;
    await h.eventually(async () => {
      progress = (await read(client, endpoint)).progress;
      return predicate(progress);
    }, label);
    return progress;
  }
  const legacy = await waitProgress(page, row => row.lessons.loops?.completed && row.last === "lists", "legacy Python progress import");
  assert.equal(legacy.lessons.loops.completedAt, 1700000000000);

  const sysAdmin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await staffLogin(sysAdmin, origin, lmsAdmin, password, "courses");
  await sysAdmin.locator(".catalog-course").filter({ has: sysAdmin.getByRole("heading", { name: "Python cơ bản", exact: true }) })
    .getByRole("button", { name: "Giáo trình", exact: true }).click();
  const dialog = sysAdmin.getByRole("dialog", { name: "Giáo trình Python cơ bản", exact: true });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const input = (name) => dialog.getByLabel(name, { exact: true });
  await button("Thêm module").click();
  await input("Tên module").fill("Kiểm tra dữ liệu");
  await input("Xuất bản module").check();
  await button("Thêm bài học").click();
  await input("Tên bài học").fill("Kiểm tra giá trị đầu vào");
  await input("Nội dung bài học").fill("Dùng một điều kiện để xác nhận dữ liệu trước khi xử lý.");
  await input("Xuất bản bài học").check();
  for (const [index, title, url, publish] of [
    [0, "Tài liệu tham khảo", "https://example.test/python/reference", true],
    [1, "Bài thực hành", "https://example.test/python/practice", true],
    [2, "Video kiểm tra dữ liệu", videoUrl, true],
    [3, "Tài nguyên bản nháp", "https://example.test/python/draft", false],
  ]) {
    await button("Thêm học liệu").click();
    await input("Tên học liệu").nth(index).fill(title);
    await input("Địa chỉ HTTPS").nth(index).fill(url);
    if (url === videoUrl) await input("Loại học liệu").nth(index).selectOption("video");
    if (publish) await input("Xuất bản học liệu").nth(index).check();
  }
  await button("Lên · Bài thực hành").click();
  await button("Thêm bài học").click();
  await input("Tên bài học").nth(1).fill("Bài học chưa xuất bản");
  await input("Nội dung bài học").nth(1).fill("Nội dung dành riêng cho người soạn giáo trình.");
  await button("Lên · Bài học chưa xuất bản").click();
  await button("Thêm module").click();
  await input("Tên module").nth(1).fill("Bắt đầu");
  await button("Lên · Bắt đầu").click();
  await button("Lưu bản nháp").click();
  await dialog.getByText("Đã lưu bản nháp.", { exact: true }).waitFor();
  const before = await read(sysAdmin, adminEndpoint);
  assert.deepEqual(before.modules.map(module => module.title), ["Bắt đầu", "Kiểm tra dữ liệu"]);
  assert.deepEqual(before.modules[1].lessons.map(lesson => lesson.title), ["Bài học chưa xuất bản", "Kiểm tra giá trị đầu vào"]);
  const [draft, published] = before.modules[1].lessons;
  const media = published.materials.find(material => material.kind === "video");
  assert.deepEqual(published.materials.slice(0, 2).map(material => material.title), ["Bài thực hành", "Tài liệu tham khảo"]);
  assert.equal((await page.request.get(endpoint + "&lesson=" + published.id)).status(), 404);
  const internal = h.urls.catalog + "/internal/learning/" + courseId + "/" + student.id;
  assert.equal((await page.request.get(internal)).status(), 403);
  assert.equal((await other.request.get(adminEndpoint)).status(), 403);
  await button("Xuất bản giáo trình").click();
  await dialog.getByText("Đã xuất bản giáo trình.", { exact: true }).waitFor();
  await screen(sysAdmin, "lms-admin-published");
  for (const width of [768, 390]) {
    await sysAdmin.setViewportSize({ width, height: 844 });
    assert(await sysAdmin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await screen(sysAdmin, "lms-admin-" + width);
  }
  const catalog = await read(sysAdmin, adminEndpoint);
  assert.equal(catalog.publishedVersion, catalog.version);
  const publishedData = await read(page, endpoint + "&lesson=" + published.id);
  assert(!publishedData.lessonIds.includes(draft.id));
  assert(!JSON.stringify(publishedData).includes("example.test/python/draft"));
  assert.equal((await page.request.get(endpoint + "&lesson=" + draft.id)).status(), 404);
  assert.equal((await patch(page, legacy.version, { kind: "open", lessonId: draft.id })).status(), 404);
  assert.equal((await other.request.get(endpoint)).status(), 403);
  assert.equal((await patch(other, legacy.version, { kind: "open", lessonId: published.id })).status(), 403);
  assert.equal((await patch(page, legacy.version, { kind: "open", lessonId: published.id }, "https://other.example.test")).status(), 403);
  const draftPage = await page.context().newPage();
  try {
    await draftPage.goto(origin + coursePath + "/" + draft.id);
    await draftPage.getByText("Không tìm thấy bài học", { exact: true }).waitFor();
    await screen(draftPage, "lms-draft-denied");
  } finally { await draftPage.close(); }

  const fixture = await readFile(path.join(h.root, "scripts/fixtures/python-demo-video.webm"));
  const playback = client => client.route(videoUrl, route => {
    const headers = { "accept-ranges": "bytes" };
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? "");
    if (!range) return route.fulfill({ headers, body: fixture, contentType: "video/webm" });
    const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), fixture.length - 1) : fixture.length - 1;
    if (start > end) return route.fulfill({ status: 416, headers: { ...headers, "content-range": "bytes */" + fixture.length } });
    return route.fulfill({
      status: 206, body: fixture.subarray(start, end + 1), contentType: "video/webm",
      headers: { ...headers, "content-range": "bytes " + start + "-" + end + "/" + fixture.length },
    });
  });
  await playback(page);
  await page.goto(origin + coursePath);
  await page.getByRole("link", { name: /Kiểm tra giá trị đầu vào/ }).click();
  await page.getByRole("heading", { name: published.title, exact: true }).waitFor();
  await waitProgress(page, row => row.last === published.id, "published Python lesson saved as current");
  await page.getByRole("button", { name: "Tài nguyên", exact: true }).click();
  await page.getByRole("link", { name: /Bài thực hành/ }).waitFor();
  await page.getByRole("button", { name: "Video", exact: true }).click();
  const player = page.locator("video.sp-native-video");
  await player.waitFor();
  await page.waitForFunction(() => document.querySelector("video.sp-native-video")?.seekable.length > 0 &&
    document.querySelector("video.sp-native-video").seekable.end(0) > 12);
  await player.evaluate(video => { video.currentTime = 12; });
  await waitProgress(page, row => row.lessons[published.id]?.seconds === 12, "Python video seek saved at 12 seconds");
  await page.getByRole("button", { name: "Đánh dấu đã học xong", exact: true }).click();
  await page.getByRole("button", { name: "Đã học xong", exact: true }).waitFor();
  await screen(page, "lms-progress");
  await page.reload();
  await page.getByRole("button", { name: "Đã học xong", exact: true }).waitFor();

  const secondBrowser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const second = await secondBrowser.newPage({ viewport: { width: 390, height: 844 } });
    await studentLogin(second, origin, h, student);
    await playback(second);
    await second.goto(origin + coursePath);
    await second.getByRole("heading", { name: published.title, exact: true }).waitFor();
    await second.getByRole("button", { name: "Đã học xong", exact: true }).waitFor();
    await second.getByRole("button", { name: "Video", exact: true }).click();
    await second.waitForFunction(() => Math.abs((document.querySelector("video.sp-native-video")?.currentTime ?? 0) - 12) < 1);
    await screen(second, "lms-resume-browser-2");

    const initial = (await read(page, endpoint)).progress;
    const changes = [
      { kind: "video", lessonId: published.id, mediaId: media.id, seconds: 14 },
      { kind: "video", lessonId: published.id, mediaId: media.id, seconds: 16 },
    ];
    const outcomes = await Promise.all([patch(page, initial.version, changes[0]), patch(second, initial.version, changes[1])]);
    assert.deepEqual(outcomes.map(response => response.status()).sort(), [200, 409]);
    const winner = outcomes.findIndex(response => response.ok());
    const duplicate = await patch(page, initial.version, changes[winner]);
    assert.equal(duplicate.status(), 200);
    const result = (await read(second, endpoint)).progress;
    assert.equal(result.version, initial.version + 1);
    assert.equal(result.lessons[published.id].seconds, changes[winner].seconds);
    assert.equal(result.lessons[published.id].completed, true);
    const row = (await h.pools.catalog.query("SELECT version,progress FROM course_learning_progress WHERE course_id=$1 AND account_id=$2", [courseId, student.id])).rows[0];
    assert.equal(row.version, result.version);
    assert.equal(row.progress.last, published.id);
    assert.equal(row.progress.lessons[published.id].seconds, result.lessons[published.id].seconds);
  } finally { await secondBrowser.close(); }

  const grantedPage = await browser.newPage();
  await studentLogin(grantedPage, origin, h, granted);
  assert.deepEqual(await read(grantedPage, origin + "/api/v1/student/enrollments"), []);
  assert((await read(grantedPage, endpoint)).lessonIds.includes(published.id));
  await grantedPage.close();
  return {
    draftRead: 404, draftWrite: 404, unauthorizedRead: 403, unauthorizedWrite: 403, unauthorizedAdmin: 403, privateCatalog: 403,
    legacyImported: true, completionReloaded: true, videoResumedSeconds: 12, independentBrowser: true, configuredGrant: true,
    concurrentWrites: [200, 409], duplicateUpdate: 200, duplicateVersionUnchanged: true, validOriginEnforced: true,
  };
}
