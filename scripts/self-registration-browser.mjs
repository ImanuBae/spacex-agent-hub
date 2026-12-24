import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright-core";
import QRCode from "qrcode";
import { finishStudentLogin, staffLogin, studentLogin } from "./n8n06-portal.mjs";
import { parseN8nOutput } from "./n8n-output.mjs";
import { fixtureLearner, pythonLmsBrowser } from "./python-lms-browser.mjs";

const wait = async (probe, label, timeout = 35000) => {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const result = await probe();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  throw new Error(label + " timed out");
};

async function workflows(h, registrationWorker, notificationWorker) {
  const records = [];
  for (const name of ["registration", "adjustment"]) {
    const manifest = JSON.parse(await readFile(`workflows/n8n/${name}-manifest.json`, "utf8"));
    records.push(...manifest.workflows.filter(row => ["WF-05", "WF-06", "WF-07", "WF-10"].includes(row.workflowId)));
  }
  const collection = "/home/node/.n8n/self-registration";
  h.compose("exec", "-T", "n8n", "mkdir", "-p", collection);
  const cli = (...args) => h.compose("exec", "-T", "-e", "N8N_RUNNERS_BROKER_PORT=5689", "n8n", "n8n", ...args);
  async function copy(name, bytes) {
    const file = path.join(h.directory, name);
    await writeFile(file, bytes, { mode: 0o600 });
    const remote = collection + "/" + name;
    h.compose("cp", file, "n8n:" + remote);
    return remote;
  }
  const credentials = records.map(record => {
    const worker = record.workflowId === "WF-10" ? notificationWorker : registrationWorker;
    return { id: record.credentialId, name: record.credential, type: "httpCustomAuth",
      data: { json: JSON.stringify({ body: { clientId: worker.id, clientSecret: worker.clientSecret } }) } };
  });
  cli("import:credentials", "--input=" + await copy("checkout-credentials-private.json", JSON.stringify(credentials)));
  const mapping = { 4002: h.iamPort, 4004: h.classesPort, 4005: h.crmPort, 4006: h.bridgePort, 4008: h.enrollmentPort, 4009: h.paymentPort, 4010: h.ports.notification };
  const bindings = [];
  for (const record of records) {
    const canonical = await readFile(record.file, "utf8");
    assert.equal(createHash("sha256").update(canonical).digest("hex"), record.sha256);
    const binding = canonical.replace(/http:\/\/host\.docker\.internal:(\d+)\//g, (_, port) => {
      assert(mapping[port], "Workflow host port mapped");
      return `http://${h.backendHost}:${mapping[port]}/`;
    });
    for (const workflow of JSON.parse(binding)) {
      // Give test requests headroom on a shared Docker Desktop host.
      for (const node of workflow.nodes) {
        const options = node.parameters?.options;
        if (node.type === "n8n-nodes-base.httpRequest" && options?.timeout === 5000) options.timeout = 15000;
      }
      bindings.push(workflow);
    }
  }
  cli("import:workflow", "--input=" + await copy("checkout-workflow-bindings.json", JSON.stringify(bindings)));
  let executions = 0;
  return async (wf, entityId) => {
    const job = await wait(async () => (await h.pool.query(`SELECT id,status FROM automation_jobs
      WHERE workflow_id=$1 AND entity->>'id'=$2 AND status<>'DONE' ORDER BY created_at DESC LIMIT 1`, [wf, entityId])).rows[0], wf + " broker job");
    let result = job;
    for (let run = 0; run < 4; run++) {
      await wait(async () => {
        const { rows } = await h.pool.query(`SELECT COALESCE(lease_expires_at,next_attempt_at,clock_timestamp())<=clock_timestamp() AS ready
          FROM automation_jobs WHERE id=$1`, [job.id]);
        return rows[0]?.ready;
      }, wf + " original job lease or retry deadline", 75000);
      const output = cli("execute", "--id=" + records.find(record => record.workflowId === wf).id, "--rawOutput");
      await writeFile(path.join(h.directory, `checkout-${wf}-${++executions}-execution-private.log`), output, { mode: 0o600 });
      assert(!parseN8nOutput(output).data.resultData.error, wf + " returned a workflow error");
      result = (await h.pool.query("SELECT status,error_code FROM automation_jobs WHERE id=$1", [job.id])).rows[0];
      if (result.status === "DONE" || result.status === "DEAD") break;
    }
    assert.equal(result.status, "DONE", wf + " did not complete: " + result.error_code);
  };
}

export async function selfRegistrationAcceptance({ h, api, offer, customer, staff, director, branch, password, worker, adjustmentWorker, edgesOnly, headed, lmsAdmin }) {
  const selections = await Promise.all([offer(), offer(), offer(), offer(), offer({ status: "PLANNED" })]);
  if (!edgesOnly) {
    await h.runNode([path.join(h.root, "node_modules/tsx/dist/cli.mjs"), "src/db/seed.ts"],
      { ...h.hostEnv, DATABASE_URL: h.domainUrls.catalog }, path.join(h.root, "services/catalog"), "checkout-catalog-seed.log");
    const python = (await api("catalog", "/api/v1/public-offers")).find(row => row.packageCode === "DEMO-PYTHON-8");
    assert(python?.sellable);
    selections[0] = await offer({ seededOffer: python, capacity: 1 });
    await offer({ seededOffer: python });
  }
  const granted = lmsAdmin && await fixtureLearner(api, branch, staff, "DEMO quyền học liệu", "quyen-hoc-lieu@automation.test");
  const openCode = "OER-CODE-CS50P", openLesson = randomUUID();
  const protectedText = "SYNTHETIC_COURSE_BODY";
  const protectedUrl = "https://example.test/private-lesson.webm";
  const draftTitle = "SYNTHETIC_DRAFT_LESSON";
  let openOffer;
  if (granted) {
    h.portalEnvironment.STUDENT_COURSE_GRANTS = JSON.stringify({ [granted.id]: ["DEMO-PYTHON", openCode] });
    const course = await api("catalog", "/api/v1/courses", "POST", {
      code: openCode, name: "Lập trình Python", level: "beginner", deliveryModes: ["online"],
      description: "Video và tài liệu tiếng Anh từ Harvard CS50.", goal: "Viết chương trình Python với hàm và kiểm thử.",
      status: "active", priceVnd: 1000,
    }, undefined, 201);
    openOffer = await api("catalog", "/api/v1/packages", "POST", {
      courseId: course.id, code: openCode + "-ONLINE", name: "Học liệu mở", sessionCount: 1, status: "active", priceVnd: 1000,
    }, undefined, 201);
    await api("catalog", "/api/v1/courses/" + course.id + "/curriculum", "PUT", {
      version: 0, publish: true, modules: [{
        id: randomUUID(), title: "Hàm và biến", published: true, lessons: [{
          id: openLesson, title: "Hàm trong Python", published: true, body: protectedText,
          materials: [{ id: randomUUID(), title: "Video riêng", kind: "video", published: true, url: protectedUrl }],
        }, { id: randomUUID(), title: draftTitle, published: false, body: protectedText, materials: [] }],
      }],
    });
  }
  const staffPeople = await customer();
  const origin = await h.startPortal();
  const execute = await workflows(h, worker, adjustmentWorker);
  const browser = await chromium.launch({ channel: "msedge", headless: !headed, slowMo: headed ? 650 : 0 });
  const checks = [];
  const screenshots = [];
  const screen = async (page, name) => {
    const file = "checkout-" + name + ".png";
    const bytes = await page.screenshot({
      path: path.join(h.directory, file), animations: "disabled",
      mask: [page.locator(".checkout-summary code, .checkout-qr, .student-course-heading .muted"), page.getByText(/^[^@\s]+@automation\.test$/i)],
    });
    screenshots.push({ file, sha256: createHash("sha256").update(bytes).digest("hex") });
  };
  const fit = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const email = "nguoi-hoc-moi@automation.test";
  const learnerRow = async id => (await h.pools.enrollment.query("SELECT * FROM enrollments WHERE confirmation_id=$1", [id])).rows[0];
  const checkoutHeading = (p, title) => p.getByRole("heading", { name: title, exact: true }).waitFor();
  async function classPickerInViewport(page) {
    const choice = page.locator("#course-registration input[name=class]:enabled").first();
    await choice.waitFor();
    await wait(() => choice.evaluate(element => {
      const box = element.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight;
    }), "Registration link scrolls to the class picker");
  }
  async function publicLearning() {
    const offerPath = "/khoa-hoc/" + openOffer.id;
    const coursePath = "/student/hoc-lieu/" + openCode;
    const libraryUrl = origin + "/api/student-library?course=" + openCode;
    const publicUrl = origin + "/api/v1/public-offers/" + openOffer.id + "?outline=1";
    const guest = await browser.newContext();
    try {
      const desktop = await guest.newPage();
      const mobile = await browser.newPage({ ...devices["Pixel 7"], defaultBrowserType: "chromium" });
      try {
        for (const [name, page] of [["desktop", desktop], ["mobile", mobile]]) {
          const response = await page.goto(origin + offerPath);
          for (const section of ["Mô tả", "Dành cho ai", "Bạn sẽ đạt được gì?", "Nội dung khóa học", "Khóa học liên quan"]) {
            await checkoutHeading(page, section);
          }
          await page.getByText("Hàm và biến · 1 bài").click();
          await page.getByText("Hàm trong Python", { exact: true }).waitFor();
          assert(await fit(page));
          for (const value of [protectedText, protectedUrl, draftTitle, openLesson]) assert(!(await response.text()).includes(value));
          assert.equal(await page.getByText(/học phí|giá mô phỏng/i).count(), 0);
          assert.equal(await page.locator("#course-registration").count(), 0);
          await screen(page, "public-oer-" + name);
        }
      } finally { await mobile.close(); }
      const detail = await desktop.request.get(publicUrl);
      assert.equal(detail.status(), 200);
      const detailBody = await detail.text();
      const { data } = JSON.parse(detailBody);
      assert.deepEqual(data.outline, [{ title: "Hàm và biến", lessons: ["Hàm trong Python"] }]);
      assert.equal(data.sellable, false);
      const flight = await desktop.request.get(origin + offerPath, { headers: { RSC: "1" } });
      assert.match(flight.headers()["content-type"], /^text\/x-component/);
      const flightBody = await flight.text();
      for (const value of [protectedText, protectedUrl, draftTitle, openLesson]) {
        assert(!detailBody.includes(value));
        assert(!flightBody.includes(value));
      }
      assert.equal((await desktop.request.get(libraryUrl + "&lesson=" + openLesson)).status(), 401);
      const classes = await desktop.request.get(origin + "/api/v1/public-checkouts/classes/" + openOffer.id);
      assert.deepEqual((await classes.json()).data, []);
      await desktop.getByRole("link", { name: "Đăng nhập để mở học liệu" }).click();
      await desktop.waitForURL(url => url.pathname === "/student/login" && url.searchParams.get("next") === coursePath);
      await desktop.getByRole("link", { name: "Đăng ký học", exact: true }).click();
      await checkoutHeading(desktop, "Gói học có lớp còn chỗ");
      assert.equal(await desktop.locator(`a[href="${offerPath}"]`).count(), 0);
      await desktop.locator(`a[href="/khoa-hoc/${selections[0].packageId}#course-registration"]`).click();
      await classPickerInViewport(desktop);
      await screen(desktop, "registration-from-oer");
    } finally { await guest.close(); }
    for (const destination of [coursePath, coursePath + "/" + openLesson]) {
      const page = await browser.newPage();
      try {
        await page.goto(origin + destination);
        await page.waitForURL(url => url.pathname === "/student/login" && url.searchParams.get("next") === destination);
        await finishStudentLogin(page, origin, h, granted, destination);
        await checkoutHeading(page, "Hàm trong Python");
        assert.equal((await page.request.get(libraryUrl + "&lesson=" + openLesson)).status(), 200);
      } finally { await page.close(); }
    }
    checks.push("OER public HTML and API expose titles only, with consultation, no checkout, and exact course and lesson redirects after OTP");
  }
  async function openClass(page) {
    const url = "https://example.test/demo";
    await page.context().route(url, route => route.fulfill({ body: "DEMO online class", contentType: "text/plain" }));
    const nextClass = page.locator(".student-next");
    await nextClass.getByText("Buổi tiếp theo", { exact: false }).waitFor();
    const link = nextClass.getByRole("link", { name: "Vào lớp", exact: true });
    assert.equal(await link.getAttribute("href"), url);
    const popup = page.waitForEvent("popup");
    await link.press("Enter");
    const tab = await popup;
    await tab.waitForURL(url);
    await tab.getByText("DEMO online class", { exact: true }).waitFor();
    await tab.close();
    await page.context().unroute(url);
  }
  let transactionId = 260000000;
  async function receipt(reference, amount, replay = false) {
    const timestamp = String(Math.floor(Date.now()/1000)), body = JSON.stringify({
      id: ++transactionId, accountNumber: h.checkout.account, transferType: "in", transferAmount: amount, code: reference,
    });
    const headers = { "content-type": "application/json", "x-sepay-timestamp": timestamp,
      "x-sepay-signature": "sha256=" + createHmac("sha256", h.checkout.sePaySecret).update(timestamp + ".").update(body).digest("hex") };
    for (let i = 0; i < (replay ? 2 : 1); i++) {
      const response = await fetch(h.urls.payment + "/webhooks/sepay", { method: "POST", headers, body });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { success: true });
    }
    const { rows: [{ n }] } = await h.pools.payment.query("SELECT count(*)::int AS n FROM payment_ledger WHERE transaction_id=$1", [String(transactionId)]);
    assert.equal(n, 1);
    return { deliveries: replay ? 2 : 1, status: 200, ledgerCount: n };
  }
  async function otpCode(address) {
    return wait(async () => {
      const { rows } = await h.pools.notification.query(`SELECT m.body FROM notification_mailbox m JOIN notification_intents i ON i.id=m.intent_id
        WHERE m.recipient=$1 AND i.template='OTP' ORDER BY m.created_at DESC LIMIT 1`, [address]);
      return rows[0]?.body.match(/\b\d{6}\b/)?.[0];
    }, "isolated OTP mailbox");
  }
  async function deadline(service, wf, principal, route) {
    const { accessToken } = await h.iamCall("/internal/iam/machine/token", {
      clientId: principal.id, clientSecret: principal.clientSecret, audience: "automation-bridge",
      scopes: [wf === "WF-07" ? "automation:authorize" : "automation:claim"], workflows: [wf], ttlSeconds: 60,
    });
    return api(service, route, "POST", {}, accessToken);
  }
  async function paymentPage(page, selection, address, pathFromList = false) {
    const route = "/khoa-hoc/" + selection.packageId;
    if (pathFromList) {
      await page.getByRole("link", { name: "Xem khóa học", exact: true }).click();
      await page.waitForURL(url => url.origin === origin && url.pathname === "/khoa-hoc");
      const search = page.getByRole("searchbox", { name: "Tìm theo tên, mã khóa, mã gói hoặc mã lớp" });
      await search.fill(selection.className);
      await page.getByRole("status").filter({ hasText: /^1 gói học$/ }).waitFor();
      await page.reload();
      assert.equal(await search.inputValue(), selection.className);
      await page.locator('a.course-detail-link[href^="' + route + '?"]').click();
      await page.waitForURL(url => url.origin === origin && url.pathname === route);
    } else await page.goto(origin + route);
    await checkoutHeading(page, selection.course.name);
    await checkoutHeading(page, "Bạn sẽ đạt được gì?");
    await page.locator(".offer-heading").getByText(selection.course.goal, { exact: true }).waitFor();
    await page.getByRole("link", { name: "Đăng ký học", exact: true }).click();
    await page.waitForURL(url => url.origin === origin && url.pathname === route && url.hash === "#course-registration");
    await page.locator('input[name="class"][value="' + selection.classId + '"]').check();
    if (pathFromList) {
      assert.equal(await page.getByRole("radio").count(), 2);
      await screen(page, "python-class-selected");
    }
    await page.getByRole("button", { name: "Đăng ký học", exact: true }).click();
    await page.getByLabel("Họ và tên").fill("Học viên kiểm thử");
    const emailInput = page.getByRole("textbox", { name: /^Email\b/ });
    await emailInput.fill("email-sai");
    await page.getByLabel("Số điện thoại").fill("0901234567");
    await page.getByLabel("Năm sinh").fill("2001");
    await page.getByLabel("Địa chỉ").fill("Địa chỉ kiểm thử");
    await page.getByLabel("Ghi chú").fill("Học vào cuối tuần");
    await page.getByRole("button", { name: "Kiểm tra đăng ký" }).click();
    await page.getByText("Nhập email hợp lệ.").waitFor();
    assert.equal(await page.getByLabel("Họ và tên").inputValue(), "Học viên kiểm thử");
    await emailInput.fill(address);
    await page.getByRole("button", { name: "Kiểm tra đăng ký" }).click();
    await checkoutHeading(page, "Kiểm tra đăng ký");
    await page.getByText(address, { exact: true }).waitFor();
    const confirm = page.getByRole("button", { name: "Xác nhận và thanh toán" });
    assert(await confirm.isDisabled());
    await page.getByRole("checkbox").check();
    const confirmed = page.waitForResponse(response => /\/public-checkouts\/[^/]+\/confirm$/.test(response.url()));
    await confirm.dblclick();
    const response = await confirmed;
    assert.equal(response.status(), 202);
    const { id } = (await response.json()).data;
    const body = response.request().postDataJSON(), headers = { "x-checkout-key": response.request().headers()["x-checkout-key"], origin };
    assert.equal((await page.request.post(response.url(), { headers, data: body })).status(), 202);
    assert.equal((await page.request.get(`${origin}/api/v1/public-checkouts/${id}`)).status(), 400);
    const { enrollment_id: enrollmentId } = (await h.pools.enrollment.query("SELECT enrollment_id FROM self_registrations WHERE id=$1", [id])).rows[0];
    await execute("WF-05", enrollmentId);
    await checkoutHeading(page, "Chờ thanh toán");
    assert.equal((await learnerRow(id)).status, "HELD");
    assert.deepEqual((await h.pools["class-schedule"].query("SELECT class_id, status FROM holds WHERE enrollment_id=$1", [enrollmentId])).rows,
      [{ class_id: selection.classId, status: "HELD" }]);
    const qr = page.getByRole("img", { name: "VietQR thanh toán qua SePay" });
    await qr.waitFor();
    const src = new URL(await qr.getAttribute("src"));
    assert.equal(src.host, "vietqr.app");
    assert.equal(src.searchParams.get("bank"), "MB");
    assert.equal(src.searchParams.get("acc"), h.checkout.account);
    const amount = Number(src.searchParams.get("amount")), reference = src.searchParams.get("des");
    assert.equal(amount, selection.package.priceVnd);
    assert.match(reference, /^SX[A-F0-9]{12}$/);
    await page.getByText("Hạn giữ chỗ", { exact: true }).waitFor();
    await page.reload();
    await checkoutHeading(page, "Chờ thanh toán");
    assert.equal(await qr.getAttribute("src"), src.href);
    assert(await fit(page));
    assert.equal((await h.pools.payment.query("SELECT count(*)::int AS n FROM payment_requests WHERE enrollment_id=$1", [enrollmentId])).rows[0].n, 1);
    return { id, enrollmentId, reference, amount };
  }
  try {
    let pythonEvidence;
    if (openOffer) {
      await publicLearning();
      console.log("PASS OER public HTML, RSC and API, class picker and OTP return to course and lesson");
    }
    const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const desktop = await desktopContext.newPage();
    const mobile = await browser.newPage({ ...devices["Pixel 7"], defaultBrowserType: "chromium" });
    const exceptions = [];
    for (const page of [desktop, mobile]) {
      page.setDefaultTimeout(25000);
      page.on("pageerror", error => exceptions.push(error.name));
      await page.route(/^https:\/\/vietqr\.app\/img\?/, async route => {
        const png = await QRCode.toBuffer("ISOLATED BROWSER FIXTURE " + new URL(route.request().url()).searchParams.get("des"), { width: 220 });
        await route.fulfill({ body: png, contentType: "image/png" });
      });
      if (edgesOnly) continue;
      await page.goto(origin);
      const open = page.getByRole("button", { name: "Kênh tư vấn", exact: true });
      const spacex = page.getByRole("button", { name: "Mở chat SpaceX Agent Hub" });
      const dialog = page.getByRole("dialog", { name: "Tư vấn khóa học" });
      await wait(async () => {
        if (await dialog.isVisible()) return true;
        if (!(await spacex.isVisible())) await open.press("Enter");
        if (await spacex.isVisible()) await spacex.press("Enter");
        return false;
      }, "Consultation dialog");
      await dialog.getByRole("button", { name: "Bắt đầu tư vấn" }).click();
      const editor = dialog.getByRole("textbox", { name: "Tin nhắn" });
      await editor.fill("Tôi muốn hỏi lịch học.");
      await editor.press("Enter");
      await dialog.getByText("Tôi muốn hỏi lịch học.", { exact: true }).waitFor();
      if (page === mobile) {
        await editor.focus();
        await page.setViewportSize({ width: 390, height: 450 });
        await wait(() => editor.evaluate(element => {
          const viewport = window.visualViewport, box = element.getBoundingClientRect();
          return !!viewport && viewport.height <= 451 && box.top >= viewport.offsetTop - 1 && box.bottom <= viewport.offsetTop + viewport.height + 1;
        }), "Composer remains visible in a shortened viewport", 10000);
        await page.setViewportSize({ width: 390, height: 844 });
      }
      await screen(page, page === desktop ? "desktop-chat" : "mobile-chat");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert(await open.evaluate(button => button === document.activeElement));
      await open.click();
      await spacex.click();
      await dialog.getByText("Tôi muốn hỏi lịch học.", { exact: true }).waitFor();
      await dialog.getByRole("button", { name: "Đóng tư vấn" }).click();
      assert(await fit(page));
    }
    if (!edgesOnly) {
      checks.push("Desktop/mobile chat, keyboard, close/reopen and shortened mobile viewport");
      console.log("PASS Sandbox desktop and mobile");

      if (!openOffer) {
        await mobile.goto(origin + "/student/login");
        await mobile.getByRole("link", { name: "Đăng ký học", exact: true }).click();
        await checkoutHeading(mobile, "Gói học có lớp còn chỗ");
        await mobile.locator(`a[href="/khoa-hoc/${selections[0].packageId}#course-registration"]`).click();
        await classPickerInViewport(mobile);
        await screen(mobile, "mobile-registration-class-picker");
        checks.push("Mobile registration entry jumps to the selected package's class picker");
      }

      for (const [index, page] of [desktop, mobile].entries()) {
        const order = await paymentPage(page, selections[index], email, index === 0);
        await screen(page, index === 0 ? "desktop-payment" : "mobile-payment");
        if (index === 0) {
          const review = await browser.newPage();
          try {
            await review.route(/^https:\/\/vietqr\.app\/img\?/, route => route.abort());
            await staffLogin(review, origin, director, password, "enrollments");
            const registration = review.locator(`[data-enrollment-id="${order.enrollmentId}"]`);
            await registration.getByText("Học viên kiểm thử", { exact: true }).waitFor();
            await registration.getByText("Đang giữ chỗ, chờ thanh toán", { exact: true }).filter({ visible: true }).waitFor();
            await registration.getByRole("button", { name: "Xem trạng thái" }).click();
            const details = review.locator(".enrollment-result");
            for (const value of [email, "0901234567", order.reference]) await details.getByText(value, { exact: true }).waitFor();
            const { packageId, classId } = selections[index];
            const publicClass = (await api("class-schedule", `/public/classes/${packageId}?classId=${classId}`))[0];
            const classResponse = await review.request.get(`${origin}/api/v1/classes/${classId}`);
            assert.equal(classResponse.status(), 200);
            const cls = (await classResponse.json()).data;
            assert.equal(publicClass.availableSeats, cls.available);
            assert.equal(cls.available, cls.capacity - cls.committed - cls.held);
            checks.push("Full class-code search survives reload, a signed-in director sees public registration contacts, and public and staff seat counts match");
          } finally { await review.close(); }
        }
        const replay = await receipt(order.reference, order.amount, true);
        await checkoutHeading(page, "Đang xác nhận chỗ");
        assert.equal(await page.getByRole("button", { name: "Gửi mã xác minh email" }).count(), 0);
        await execute("WF-06", order.enrollmentId);
        await checkoutHeading(page, "Đăng ký thành công");
        await screen(page, index === 0 ? "desktop-success" : "mobile-success");
        const enrollment = await learnerRow(order.id);
        assert.equal(enrollment.status, "CONFIRMED");
        const intentId = await wait(async () => (await h.pools.notification.query("SELECT id FROM notification_intents WHERE enrollment_id=$1 AND template='ENROLLMENT_CONFIRMED'", [order.enrollmentId])).rows[0]?.id, "confirmed notification intent");
        await deadline("notification", "WF-10", adjustmentWorker, "/internal/notification/deadlines");
        await execute("WF-10", intentId);
        const currentIntent = async () => (await h.pools.notification.query("SELECT status,error_code FROM notification_intents WHERE id=$1", [intentId])).rows[0];
        assert.equal((await currentIntent()).error_code, "AWAITING_VERIFIED_EMAIL");
        assert.equal((await h.pools.identity.query("SELECT count(*)::int AS n FROM accounts WHERE email=$1", [email])).rows[0].n, index);
        assert.equal((await h.pools.identity.query("SELECT count(*)::int AS n FROM learner_identities WHERE enrollment_id=$1", [order.enrollmentId])).rows[0].n, 0);
        await page.getByRole("button", { name: "Gửi mã xác minh email" }).click();
        const input = page.getByLabel("Mã xác minh");
        await input.waitFor();
        if (index === 0) {
          const firstCode = await otpCode(email);
          await input.fill(firstCode === "000000" ? "000001" : "000000");
          await page.getByRole("button", { name: "Xác minh và đăng nhập" }).click();
          await page.getByText("Mã xác minh sai hoặc đã hết hạn.").waitFor();
          const sent = page.waitForResponse(response => response.url().endsWith("/checkout-request") && response.ok());
          await page.getByRole("button", { name: "Gửi lại mã" }).click();
          await sent;
          await page.reload();
          await input.waitFor();
        }
        if (lmsAdmin && index === 0) {
          // Install existing device progress before the newly verified student's first course render.
          await page.route("**/api/student-session/checkout-verify", async route => {
            const verified = await route.fetch();
            assert(verified.ok());
            const { rows: [account] } = await h.pools.identity.query("SELECT id FROM accounts WHERE email=$1", [email]);
            await page.evaluate(id => localStorage.setItem("spacex-student-learning:" + id, JSON.stringify({
              "DEMO-PYTHON": { last: "lists", at: 1700000000000, lessons: { loops: { completed: true, completedAt: 1700000000000 } } },
            })), account.id);
            await route.fulfill({ response: verified });
          }, { times: 1 });
        }
        await input.fill(await otpCode(email));
        await page.getByRole("button", { name: "Xác minh và đăng nhập" }).click();
        await page.waitForURL(origin + "/student/hoc-lieu/" + encodeURIComponent(selections[index].course.code));
        await checkoutHeading(page, selections[index].course.name);
        assert(await fit(page));
        await screen(page, index === 0 ? "desktop-student" : "mobile-student");
        await page.goto(origin + "/student/yeu-cau");
        const card = page.locator(`[data-enrollment-id="${order.enrollmentId}"]`);
        await card.getByRole("heading", { name: selections[index].className, exact: true }).waitFor();
        await card.getByRole("button", { name: "Xem lịch và link lớp" }).click();
        await card.locator(".student-calendar time").first().waitFor();
        await openClass(page);
        if (index === 0) {
          const schedule = await page.request.get(origin + "/api/v1/student/class-schedule/" + order.enrollmentId);
          assert.equal(schedule.status(), 200);
          const { data: cls } = await schedule.json();
          assert.equal(cls.classId, selections[index].classId);
          assert.equal(cls.sessions.length, selections[index].package.sessionCount);
          await screen(page, "python-schedule");
          const library = origin + "/api/student-library?course=DEMO-PYTHON";
          const learning = await page.request.get(library);
          assert.equal(learning.status(), 200);
          const { data } = await learning.json();
          assert.equal(data.courseCode, "DEMO-PYTHON");
          assert(data.lessons.some(lesson => lesson.id === "lists"));
          const student = lmsAdmin && (await h.pools.identity.query("SELECT id,email FROM accounts WHERE email=$1", [email])).rows[0];
          await page.goto(origin + "/student/hoc-lieu");
          await page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Python cơ bản", exact: true }) })
            .getByRole("link", { name: /^(Mở học liệu|Tiếp tục học)$/ }).click();
          await page.getByRole("heading", { name: "Biến, kiểu dữ liệu và danh sách" }).waitFor();
          await page.getByRole("button", { name: "Tài nguyên", exact: true }).click();
          await page.getByRole("link", { name: /Tài liệu Python · Kiểu dữ liệu/ }).waitFor();
          await screen(page, "python-library");
          await page.goto(origin + "/student/yeu-cau");

          const other = await browser.newPage();
          await studentLogin(other, origin, h, await fixtureLearner(api, branch, staff, "DEMO học viên khác", "hoc-vien-khac@automation.test"));
          const orderEndpoint = origin + "/api/v1/student/order-payments/" + order.enrollmentId;
          const deniedOrder = await other.request.get(orderEndpoint);
          assert([403, 404].includes(deniedOrder.status()));
          const deniedLibrary = await other.request.get(library);
          assert.equal(deniedLibrary.status(), 403);
          await other.goto(origin + "/student/hoc-lieu/DEMO-PYTHON/lists");
          await other.getByRole("alert").filter({ hasText: "Bạn chưa được cấp quyền vào học liệu này." }).waitFor();
          await screen(other, "python-library-denied");
          const registration = (await h.pools.enrollment.query("SELECT count(*)::int AS n FROM enrollments WHERE learner_id=$1 AND class_id=$2 AND status='CONFIRMED'",
            [enrollment.learner_id, cls.classId])).rows[0].n;
          assert.equal(registration, 1);
          assert.deepEqual((await h.pools["class-schedule"].query("SELECT status FROM holds WHERE enrollment_id=$1", [order.enrollmentId])).rows, [{ status: "COMMITTED" }]);
          const full = await browser.newPage();
          try {
            await full.goto(origin + "/khoa-hoc/" + selections[0].packageId + "#course-registration");
            const choice = full.locator(`input[name=class][value="${cls.classId}"]`);
            await choice.waitFor();
            assert(await choice.isDisabled());
            const rejected = await full.request.post(origin + "/api/v1/public-checkouts/preview", {
              headers: { origin, "x-checkout-key": randomUUID() }, data: { packageId: selections[0].packageId, classId: cls.classId },
            });
            assert.equal(rejected.status(), 409);
            assert.equal((await rejected.json()).error.code, "CLASS_UNAVAILABLE");
            await screen(full, "python-class-full");
          } finally { await full.close(); }
          const payment = await page.request.get(orderEndpoint);
          assert.equal(payment.status(), 200);
          const { data: settled } = await payment.json();
          assert.equal(settled.status, "SETTLED");
          assert.equal(settled.transactions.length, 1);
          pythonEvidence = { course: data.courseCode, scheduleSessions: cls.sessions.length, held: "HELD", seat: "COMMITTED",
            payment: settled.status, enrollment: enrollment.status, confirmedEnrollments: registration, replay, deniedOrder: deniedOrder.status(), deniedLibrary: deniedLibrary.status() };
          console.log("PASS DEMO-PYTHON Edge checkout, callback replay, OTP, full class and account isolation");
          if (student) {
            const lms = await pythonLmsBrowser({ h, browser, page, other, granted, student, courseId: selections[0].courseId,
              lmsAdmin, password, origin, screen });
            assert.deepEqual(exceptions, []);
            return { checks, python: pythonEvidence, lms, screenshots, moneyMoved: false };
          }
          await other.close();
        }
        await wait(async () => (await h.pools.notification.query("SELECT due_at<=clock_timestamp() AS due FROM notification_intents WHERE id=$1", [intentId])).rows[0].due, "deferred notification due");
        await deadline("notification", "WF-10", adjustmentWorker, "/internal/notification/deadlines");
        await execute("WF-10", intentId);
        assert.equal((await currentIntent()).status, "SENT");
        assert.equal(await page.locator("[data-enrollment-id]").count(), index + 1);
        await page.goto(origin + "/student/thong-bao");
        await page.getByText("Xác nhận đăng ký học", { exact: true }).nth(index).waitFor();
        assert.equal(await page.getByText("Xác nhận đăng ký học", { exact: true }).count(), index + 1);
        await page.getByRole("button", { name: "Đánh dấu tất cả đã đọc" }).click();
        await page.getByRole("button", { name: "Đánh dấu đã đọc", exact: true }).first().waitFor({ state: "hidden" });
        await page.reload();
        await page.getByText("Xác nhận đăng ký học", { exact: true }).nth(index).waitFor();
        assert.equal(await page.getByRole("button", { name: "Đánh dấu đã đọc", exact: true }).count(), 0);
        assert.equal((await h.pools.identity.query("SELECT count(*)::int AS n FROM accounts WHERE email=$1", [email])).rows[0].n, 1);
        assert.equal((await h.pools.identity.query("SELECT count(*)::int AS n FROM learner_identities WHERE enrollment_id=$1", [order.enrollmentId])).rows[0].n, 1);
        console.log(index === 0 ? "PASS Desktop new learner, SePay, mailbox OTP and WF-10" : "PASS Mobile existing learner and both enrollments");
      }
      checks.push("Real WF-05/WF-06, signed SePay webhook replay, UI readback and same QR after reload");
      checks.push("Mailbox OTP, wrong code, resend/reload, one account for two orders, WF-10 verification race, student schedule and portal notices");

      const student = (await h.pools.identity.query("SELECT id,email FROM accounts WHERE email=$1", [email])).rows[0];
      await desktop.getByRole("button", { name: "Đăng xuất", exact: true }).click();
      await studentLogin(desktop, origin, h, student);
      await desktop.goto(origin + "/student/yeu-cau");
      await desktop.locator("[data-enrollment-id]").nth(1).waitFor();
      assert.equal(await desktop.locator("[data-enrollment-id]").count(), 2);
      await openClass(desktop);
      await mobile.getByRole("button", { name: "Mở menu học viên" }).click();
      await mobile.getByRole("button", { name: "Đăng xuất", exact: true }).click();
      await studentLogin(mobile, origin, h, student);
      await mobile.goto(origin + "/student/yeu-cau");
      await mobile.locator("[data-enrollment-id]").nth(1).waitFor();
      await openClass(mobile);
      checks.push("Returning student OTP login, next schedule and class link opens a new tab on desktop and mobile");
    }

    const expired = await paymentPage(desktop, selections[2], "het-han@automation.test");
    await h.pools["class-schedule"].query("UPDATE holds SET expires_at=clock_timestamp()-interval '1 second' WHERE enrollment_id=$1", [expired.enrollmentId]);
    await h.pools.enrollment.query("UPDATE enrollments SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1", [expired.enrollmentId]);
    await h.pools.payment.query("UPDATE payment_requests SET expires_at=clock_timestamp()-interval '1 second' WHERE enrollment_id=$1", [expired.enrollmentId]);
    await checkoutHeading(desktop, "Hết hạn");
    await screen(desktop, "desktop-expired");
    assert.equal(await desktop.getByRole("img", { name: "VietQR thanh toán qua SePay" }).count(), 0);
    await deadline("enrollment", "WF-07", worker, "/internal/enrollment/deadlines");
    await execute("WF-07", expired.enrollmentId);
    assert.equal((await learnerRow(expired.id)).status, "EXPIRED");
    const expiredHolds = (await h.pools["class-schedule"].query("SELECT status FROM holds WHERE enrollment_id=$1", [expired.enrollmentId])).rows;
    assert.equal(expiredHolds.length, 1);
    assert(["EXPIRED", "CANCELLED"].includes(expiredHolds[0].status));
    const expiredClass = await api("class-schedule", "/api/v1/classes/" + selections[2].classId);
    assert.equal(expiredClass.available, 3);
    await receipt(expired.reference, expired.amount - 1);
    await checkoutHeading(desktop, "Cần đối soát");
    await screen(desktop, "desktop-review");
    checks.push("Server-driven hold expiry, WF-07 closure and late mismatched transfer review");

    await mobile.goto(origin + "/khoa-hoc/" + selections[4].packageId);
    await mobile.getByText("Hiện chưa có lớp đang mở phù hợp với gói này.").waitFor();
    await wait(async () => {
      if (await mobile.getByRole("dialog", { name: "Tư vấn khóa học" }).isVisible()) return true;
      await mobile.getByRole("button", { name: "Hỏi tư vấn" }).click();
      return false;
    }, "Unavailable-class consultation dialog");
    checks.push("Unavailable class explains the reason and opens Sandbox in place");

    const staffPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await staffPage.route(/^https:\/\/vietqr\.app\/img\?/, route => route.abort());
    await staffLogin(staffPage, origin, staff, password, "enrollments");
    for (const [label, value] of [["Người liên hệ", staffPeople.contactId], ["Học viên", staffPeople.learnerId], ["Người trả tiền", staffPeople.payerId],
      ["Lớp học", selections[3].classId], ["Gói học", selections[3].packageId]]) await staffPage.getByLabel(label, { exact: true }).selectOption(value);
    await staffPage.getByRole("button", { name: "Xem báo giá và điều khoản" }).click();
    await staffPage.getByRole("checkbox").check();
    const confirmed = staffPage.waitForResponse(response => /\/enrollment-confirmations\/[^/]+\/confirm$/.test(response.url()));
    await staffPage.getByRole("button", { name: "Xác nhận mua" }).click();
    const response = await confirmed;
    assert(response.ok());
    const { id } = (await response.json()).data;
    const { enrollment_id: staffOrderId } = (await h.pools.enrollment.query("SELECT enrollment_id FROM confirmations WHERE id=$1", [id])).rows[0];
    await execute("WF-05", staffOrderId);
    const payment = (await h.pools.payment.query("SELECT reference,amount_due FROM payment_requests WHERE enrollment_id=$1", [staffOrderId])).rows[0];
    assert.match(payment.reference, /^SX[A-F0-9]{12}$/);
    await receipt(payment.reference, Number(payment.amount_due));
    await execute("WF-06", staffOrderId);
    await staffPage.getByRole("button", { name: "Tra cứu trạng thái", exact: true }).click();
    await staffPage.locator(".enrollment-result").getByRole("definition").filter({ hasText: "Đã xác nhận chỗ học" }).waitFor();
    checks.push("Staff Portal purchase and confirmed seat through the same SePay workflow");
    assert.deepEqual(exceptions, []);
    return { checks, screenshots, ...(pythonEvidence && { python: pythonEvidence }),
      expired: { enrollment: "EXPIRED", hold: expiredHolds[0].status, seatsAvailable: expiredClass.available, qrVisible: false, lateTransfer: "REVIEW" },
      desktop: true, mobile: true, externalQrImage: "intercepted for fictitious account", moneyMoved: false };
  } finally { await browser.close(); }
}

export async function onlineCartAcceptance({ h, api, offer, worker, adjustmentWorker }) {
  const [first, second, overlap, offline] = await Promise.all([
    offer({ priceVnd: 120000, courseCode: "DEMO-PYTHON" }),
    offer({ priceVnd: 80000, courseCode: "OER-CART-TEST", selfPaced: true }),
    offer(), offer({ mode: "onsite" }),
  ]);
  const items = [first, overlap].map(({ packageId, classId }) => ({ packageId, classId }));
  for (const selection of [first, second]) {
    await api("catalog", "/api/v1/courses/" + selection.courseId + "/curriculum", "PUT", {
      version: 0, publish: true, modules: [{
        id: randomUUID(), title: "Bài học thử", published: true,
        lessons: [{ id: randomUUID(), title: selection.course.code + " mở khóa", published: true, body: "Synthetic content", materials: [] }],
      }],
    });
  }
  const origin = await h.startPortal();
  const execute = await workflows(h, worker, adjustmentWorker);
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const email = "gio-hang-online@automation.test";
  const root = "/api/v1/public-checkouts";
  let checkoutKey, checkoutId, order;
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    async function checkStorefront(name, selector, widths = [390, 1440]) {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await page.locator(selector).scrollIntoViewIfNeeded();
        if (selector.startsWith("#cart-main") || name === "catalog") {
          assert.equal(await page.locator(".public-portal-cta:visible").count(), 1);
        }
        assert(await page.evaluate(async () => {
          await document.fonts.ready;
          const bodyFont = getComputedStyle(document.body).fontFamily.split(",")[0].trim();
          const fonts = await document.fonts.load(`500 16px ${bodyFont}`, "Tiếng Việt · Đăng ký · ₫");
          return fonts.length > 0 && fonts.every(font => font.status === "loaded") && document.documentElement.scrollWidth <= innerWidth;
        }), `${name} needs loaded Vietnamese fonts and a layout that fits at ${width}px`);
        const { root: { nodeId: documentId } } = await cdp.send("DOM.getDocument");
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: documentId, selector });
        const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
        assert(fonts.length && fonts.every(font => font.isCustomFont), `${name} fell back to a system font at ${width}px`);
        await page.screenshot({ path: path.join(h.directory, `storefront-${name}-${width}.png`), animations: "disabled",
          mask: [page.locator(".checkout-summary code, .checkout-qr"), page.getByText(email, { exact: true })] });
      }
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await page.route("https://vietqr.app/**", async route => {
      const png = await QRCode.toBuffer("ISOLATED ONLINE CART", { width: 220 });
      await route.fulfill({ body: png, contentType: "image/png" });
    });
    await page.goto(origin);
    await checkStorefront("landing", ".relay-hero h1");
    await page.goto(origin + "/lien-he");
    await checkStorefront("contact", ".contact-hero h1");
    await page.goto(origin + "/khoa-hoc");
    await page.getByRole("heading", { name: "Danh mục khóa học" }).waitFor();
    await checkStorefront("catalog", ".course-intro h1", [320, 390, 768, 1440]);
    await page.getByRole("button", { name: "Lớp offline" }).click();
    await page.locator(`a[href="/khoa-hoc/${offline.packageId}?mode=onsite#course-registration"]`).click();
    await page.locator("#course-registration").getByRole("button", { name: "Đăng ký học", exact: true }).click();
    await page.getByRole("heading", { name: "Thông tin học viên", exact: true }).waitFor();
    const rejectedOffline = await page.request.post(origin + root + "/preview", {
      headers: { origin, "x-checkout-key": randomUUID() }, data: { items: [{ packageId: offline.packageId, classId: offline.classId }] },
    });
    assert.equal(rejectedOffline.status(), 409);
    assert.equal((await rejectedOffline.json()).error.code, "ONLINE_CLASS_REQUIRED");
    for (const selection of items) {
      await page.goto(origin + "/khoa-hoc/" + selection.packageId);
      if (selection === items[0]) await checkStorefront("course", ".offer-heading h1");
      await page.getByRole("button", { name: "Thêm vào giỏ hàng" }).click();
    }
    await page.getByRole("link", { name: "Giỏ hàng (2)" }).click();
    await page.getByRole("heading", { name: "Giỏ hàng", exact: true }).waitFor();
    await page.getByRole("alert").getByText(/trùng lịch/).waitFor();
    await checkStorefront("cart", "#cart-main h1");
    const cartPage = page.locator("#cart-main");
    const continueButton = cartPage.getByRole("button", { name: "Nhập thông tin học viên" });
    assert(await continueButton.isDisabled());
    const rejected = await page.request.post(origin + root + "/preview", { headers: { origin, "x-checkout-key": randomUUID() }, data: { items } });
    assert.equal(rejected.status(), 409);
    assert.equal((await rejected.json()).error.code, "CLASS_SCHEDULE_CONFLICT");
    await page.getByRole("button", { name: `Bỏ ${overlap.package.name} khỏi giỏ` }).click();
    await page.goto(origin + "/khoa-hoc/" + second.packageId);
    await page.getByRole("button", { name: "Thêm vào giỏ hàng" }).click();
    await page.getByRole("link", { name: "Giỏ hàng (2)" }).click();
    await page.getByText("Tự học theo tiến độ riêng", { exact: true }).waitFor();
    await continueButton.click();
    await checkStorefront("registration", "#cart-main #checkout-title");
    await cartPage.getByLabel("Họ và tên").fill("Học viên giỏ online");
    await cartPage.getByLabel("Email", { exact: false }).fill(email);
    await cartPage.getByLabel("Số điện thoại").fill("0901234567");
    const preview = page.waitForResponse(response => response.url().endsWith(root + "/preview") && response.request().method() === "POST");
    await cartPage.getByRole("button", { name: "Kiểm tra đăng ký" }).click();
    const previewResponse = await preview;
    assert.equal(previewResponse.status(), 201);
    const draft = (await previewResponse.json()).data;
    assert.equal(draft.amountDue, 200000);
    assert.equal(draft.items.length, 2);
    checkoutId = draft.id;
    checkoutKey = (await previewResponse.request().allHeaders())["x-checkout-key"];
    const requestedLines = previewResponse.request().postDataJSON().items;
    const expectedJourneys = await page.evaluate(packageIds => packageIds.map(packageId =>
      sessionStorage.getItem("hub-interest-view:" + packageId)), [first.packageId, second.packageId]);
    assert(expectedJourneys.every(id => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)));
    assert.equal(new Set(expectedJourneys).size, 2);
    assert.deepEqual(Object.fromEntries(requestedLines.map(line => [line.packageId, line.journeyId])),
      Object.fromEntries([first, second].map((item, i) => [item.packageId, expectedJourneys[i]])));
    const savedCart = async () => (await h.pools.enrollment.query("SELECT cart_items FROM self_registrations WHERE id=$1", [checkoutId])).rows[0].cart_items;
    const beforeReplay = await savedCart();
    assert.deepEqual(beforeReplay.map(line => [line.offer.packageId, line.offer.cls.id, line.offer.journeyId]),
      requestedLines.map(line => [line.packageId, line.classId, line.journeyId]));
    const previewHeaders = { origin, "x-checkout-key": checkoutKey };
    const replayed = await page.request.post(origin + root + "/preview", { headers: previewHeaders,
      data: { items: requestedLines.map(line => ({ ...line, journeyId: randomUUID() })) } });
    assert.equal(replayed.status(), 201);
    assert.equal((await replayed.json()).data.id, checkoutId);
    assert.deepEqual(await savedCart(), beforeReplay);
    const stale = await page.request.post(origin + root + "/preview", { headers: previewHeaders,
      data: { items: requestedLines.map((line, i) => i ? line : { ...line, classId: randomUUID() }) } });
    assert.equal(stale.status(), 409);
    assert.equal((await stale.json()).error.code, "OFFER_CHANGED");
    const duplicate = await page.request.post(origin + root + "/preview", {
      headers: { origin, "x-checkout-key": randomUUID() }, data: { items: [requestedLines[0], requestedLines[0]] } });
    assert.equal(duplicate.status(), 409);
    assert.equal((await duplicate.json()).error.code, "DUPLICATE_CART_PACKAGE");
    const wrongBrowser = await page.request.get(origin + root + "/" + checkoutId, { headers: { "x-checkout-key": randomUUID() } });
    assert.equal(wrongBrowser.status(), 404);
    assert.deepEqual(await savedCart(), beforeReplay);
    await checkStorefront("review", "#cart-main #checkout-title");
    await cartPage.getByRole("checkbox").check();
    const confirmed = page.waitForResponse(response => response.url().endsWith(root + "/" + checkoutId + "/confirm"));
    await cartPage.getByRole("button", { name: "Xác nhận và thanh toán" }).click();
    assert.equal((await confirmed).status(), 202);
    const proof = { "x-checkout-key": checkoutKey };
    const { cart_items: lines } = (await h.pools.enrollment.query("SELECT cart_items FROM self_registrations WHERE id=$1", [checkoutId])).rows[0];
    const ids = lines.map(line => line.enrollment_id);
    const runCartJobs = async workflow => {
      for (const id of ids) {
        const job = (await h.pool.query(`SELECT status FROM automation_jobs WHERE workflow_id=$1 AND entity->>'id'=$2
          ORDER BY created_at DESC LIMIT 1`, [workflow, id])).rows[0];
        if (job?.status !== "DONE") await execute(workflow, id);
      }
    };
    const readOrder = async () => (await (await page.request.get(origin + root + "/" + checkoutId, { headers: proof })).json()).data;
    assert.equal((await readOrder()).status, "PREPARING");
    assert.equal((await readOrder()).payment, null);
    await runCartJobs("WF-05");
    const qr = cartPage.getByRole("img", { name: "VietQR thanh toán qua SePay" });
    await qr.waitFor();
    assert.equal(await qr.count(), 1);
    order = await readOrder();
    assert.equal(order.status, "AWAITING_PAYMENT");
    assert.equal(order.payment.amountDue, 200000);
    assert.equal(new URL(order.payment.qrImageUrl).searchParams.get("amount"), "200000");
    await checkStorefront("vietqr", "#cart-main .checkout-payment h3", [320, 390, 768, 1440]);
    const receiptId = 260121601;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ id: receiptId, accountNumber: h.checkout.account, transferType: "in", transferAmount: 200000, code: order.payment.reference });
    const signature = createHmac("sha256", h.checkout.sePaySecret).update(timestamp + ".").update(body).digest("hex");
    for (let replay = 0; replay < 2; replay++) {
      const response = await fetch(h.urls.payment + "/webhooks/sepay", { method: "POST", headers: {
        "content-type": "application/json", "x-sepay-timestamp": timestamp, "x-sepay-signature": "sha256=" + signature,
      }, body });
      assert.equal(response.status, 200);
    }
    const { rows: allocations } = await h.pools.payment.query(`SELECT a.amount::int,p.enrollment_id
      FROM payment_ledger l JOIN payment_allocations a ON a.ledger_id=l.id JOIN payment_requests p ON p.id=a.payment_id
      WHERE l.transaction_id=$1 ORDER BY a.amount`, [String(receiptId)]);
    assert.deepEqual(allocations.map(row => row.amount), [80000, 120000]);
    assert.deepEqual(new Set(allocations.map(row => row.enrollment_id)), new Set(ids));
    assert.equal((await h.pools.payment.query("SELECT count(*)::int AS n FROM payment_ledger WHERE transaction_id=$1", [String(receiptId)])).rows[0].n, 1);
    assert.equal((await readOrder()).status, "CONFIRMING");
    await runCartJobs("WF-06");
    await cartPage.getByRole("button", { name: "Gửi mã xác minh email" }).click();
    await cartPage.getByLabel("Mã xác minh").waitFor();
    await checkStorefront("otp", "#cart-main .checkout-verification h3");
    const code = await wait(async () => {
      const { rows } = await h.pools.notification.query(`SELECT m.body FROM notification_mailbox m JOIN notification_intents i ON i.id=m.intent_id
        WHERE m.recipient=$1 AND i.template='OTP'`, [email]);
      assert(rows.length <= 1);
      return rows[0]?.body.match(/\b\d{6}\b/)?.[0];
    }, "single cart verification email");
    await cartPage.getByLabel("Mã xác minh").fill(code);
    await cartPage.getByRole("button", { name: "Xác minh và đăng nhập" }).click();
    await page.waitForURL(origin + "/student/hoc-lieu");
    for (const selection of [first, second]) {
      const lesson = await page.request.get(origin + "/api/student-library?course=" + selection.course.code);
      assert.equal(lesson.status(), 200);
      assert((await lesson.text()).includes(selection.course.code + " mở khóa"));
    }
    assert.equal((await readOrder()).status, "CONFIRMED");
    const receipt = { items: 2, conflictingSchedule: 409, offlineUsesSingleRegistration: true,
      distinctPerItemJourneys: true, immutableJourneyReplay: true, staleSelectionRejected: true, duplicatePackageRejected: true, wrongBrowserDenied: true,
      ledgerEntries: 1, allocations: [80000, 120000], verificationEmails: 1, coursesOpened: 2 };
    await writeFile(path.join(h.directory, "online-cart-result.json"), JSON.stringify(receipt, null, 2));
    return receipt;
  } finally { await browser.close(); }
}
