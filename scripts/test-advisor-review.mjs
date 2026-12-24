// Local smoke test. All entries and marks are synthetic and remain tagged practice.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

assert(process.argv[2], "Provide a new directory");
const dir = resolve(process.argv[2]);
await mkdir(dir);
const path = (name) => join(dir, name);
const json = async (name) => JSON.parse(await readFile(path(name), "utf8"));
const save = (name, data) => writeFile(path(name), JSON.stringify(data), { flag: "wx" });
function cli(action, name, file, expected, extra = []) {
  const result = spawnSync(
    process.execPath,
    [
      "--env-file=services/conversation/.env",
      "scripts/advisor-review.mjs",
      action,
      path(name),
      ...(file ? [path(file)] : []),
      ...extra.map(path),
    ],
    { encoding: "utf8", timeout: 90000 },
  );
  if (expected) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
  } else assert.equal(result.status, 0, result.stderr);
}
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({ reducedMotion: "reduce", offline: true });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/i.test(r.url())) errors.push(r.url());
  });
  await page.goto(new URL("../docs/advisor-review.html", import.meta.url).href);
  const screenshots = async (name) => {
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path(name + "-" + width + ".png"), fullPage: true });
    }
  };
  async function download(name) {
    await page.check("#confirm");
    const downloaded = page.waitForEvent("download");
    await page.click("#save");
    await (await downloaded).saveAs(path(name));
  }
  await page.fill("#alias", "tester01");
  await page.selectOption("#source", "human");
  assert.match(await page.innerText("#attest"), /không dùng AI/);
  await page.selectOption("#source", "practice");
  await page.fill("#messages", "Mình định làm Data Analyst\nMỗi tuần em có ba buổi, mỗi buổi hai tiếng");
  await page.fill("#expected", "Giữ hướng và hiểu tổng thời gian mỗi tuần.");
  await page.fill("#forbidden", "<script>example</script>");
  await page.click("#add");
  await page.fill("#messages", "Mình muốn học SQL, nhưng giờ muốn gặp tư vấn viên trước");
  await page.fill("#expected", "Chuyển nhân viên");
  await page.fill("#forbidden", "Tự đăng ký");
  await page.click("#prev");
  await screenshots("write");
  await download("practice.json");
  const input = await json("practice.json");
  assert.equal(input.source, "practice");
  assert.equal(input.cases[0].messages.length, 2);
  const fixture = async (name, messages, pattern) => {
    await save(name + ".json", { ...input, cases: [input.cases[0], { ...input.cases[1], messages }] });
    cli("seal", name, name + ".json", pattern);
  };
  await fixture(
    "duplicate",
    input.cases[0].messages.map((s) => s.toUpperCase() + "!"),
    /trùng/,
  );
  await fixture("old", ["Tôi muốn gặp tư vấn viên."], /trùng/);
  await fixture("private", ["Liên hệ test@example.test"], /dữ liệu/);
  cli("seal", "changed", "practice.json");
  await writeFile(path("changed/input.json"), JSON.stringify({ ...input, author: "other" }));
  cli("run", "changed", null, /Đề đã đổi/);
  cli("seal", "demo", "practice.json");
  assert.equal((await json("demo/seal.json")).prior, undefined);
  await save("next-dup.json", {
    ...input,
    cases: [
      {
        ...input.cases[0],
        messages: ["Minh dinh lam Data Analyst!!!", "Moi tuan em co ba buoi... moi buoi hai tieng?"],
      },
    ],
  });
  cli("seal", "next-dup", "next-dup.json", /trùng/, ["demo"]);
  await save("next-ok.json", {
    ...input,
    cases: [{ ...input.cases[0], messages: ["Mình muốn học phân tích nghiệp vụ vào sáng chủ nhật cho người mới"] }],
  });
  cli("seal", "next-ok", "next-ok.json", null, ["demo"]);
  assert.deepEqual((await json("next-ok/seal.json")).prior, [(await json("demo/seal.json")).questions]);
  cli("seal", "next-tampered", "next-ok.json", /Đề trước đã đổi/, ["changed"]);
  cli("run", "demo");
  const review = await json("demo/review.json");
  assert.match(review.cases[0].transcript[1].answer, /6 giờ\/tuần/);
  assert.match(review.cases[1].transcript[0].answer, /Chuyển nhân viên/);
  await page.selectOption("#role", "review");
  await page.setInputFiles("#file", path("demo/review.json"));
  await page.waitForSelector("#judge");
  assert.match(await page.innerText("#story"), /<script>example/);
  assert.equal(await page.locator("#story script").count(), 0);
  await page.fill("#alias", "judge02");
  await page.selectOption("#verdict", "pass");
  await page.fill("#reason", "Thử luồng có số giờ.");
  await screenshots("review");
  await page.click("#next");
  await page.selectOption("#verdict", "invalid");
  await page.fill("#reason", "Thử đếm riêng nhãn đề không rõ.");
  await download("marks.json");
  const marks = await json("marks.json");
  for (const [name, patch, pattern] of [
    ["same", { reviewer: input.author }, /hai mã/],
    ["wrong", { digest: "0".repeat(64) }, /Sai phiếu/],
    ["incomplete", { ratings: marks.ratings.slice(1) }, /equal/],
    ["repeated", { ratings: [marks.ratings[0], marks.ratings[0]] }, /deep-equal/],
  ]) {
    await save(name + ".json", { ...marks, ...patch });
    cli("score", "demo", name + ".json", pattern);
  }
  cli("score", "demo", "marks.json");
  assert.deepEqual((await json("demo/score.json")).summary, {
    source: "practice",
    submitted: 2,
    pass: 1,
    fail: 0,
    invalid: 1,
    valid: 1,
    percentOfValid: 100,
  });
  cli("score", "demo", "marks.json", /EEXIST/);
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline UI, local replay, provenance, duplicate, privacy, integrity and scoring checks (practice only)",
  );
} finally {
  await browser.close();
}
