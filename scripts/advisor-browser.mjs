import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const dir = process.argv[2];
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const [name, width, height] of [
    ["desktop", 1440, 960],
    ["mobile", 390, 844],
    ["tablet", 820, 1050],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: name === "desktop" ? "no-preference" : "reduce",
      isMobile: name === "mobile",
    });
    let sent = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/chat/messages")) sent++;
    });
    page.setDefaultTimeout(45000);
    try {
      await page.goto(process.argv[3] === "--local" ? "http://localhost:3000/" : "http://127.0.0.1:45839/", {
        waitUntil: "domcontentloaded",
      });
      const section = page.locator("#roadmap");
      const select = section.getByRole("combobox");
      await select.selectOption({ label: "AI Engineer" });
      await section.locator(".relay-stage").nth(1).press("Enter");
      await section.scrollIntoViewIfNeeded();
      await page.waitForTimeout(700);
      await section.screenshot({ path: dir + "/" + name + "-roadmap.png" });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await section.getByRole("button", { name: "Tư vấn lộ trình" }).click();
      const panel = page.locator("#consultation-chat");
      const input = panel.getByRole("textbox");
      await panel.getByText("Bắt đầu tư vấn", { exact: true }).click();
      assert.match(await input.inputValue(), /AI Engineer · chặng 2 · Đại số tuyến tính/);
      assert.equal(sent, 0);
      let started;
      const send = async () => {
        started = performance.now();
        await panel.getByRole("button", { name: "Gửi", exact: true }).click();
      };
      await send();
      await panel.locator(".advisor-choice").first().waitFor();
      console.log(name, "first reply ms", Math.round(performance.now() - started));
      assert.match(await panel.innerText(), /Chặng bạn đang xem: Đại số tuyến tính/);
      await panel.getByRole("button", { name: "Đóng tư vấn" }).click();
      await section.getByText("Tùy chỉnh lộ trình cho tôi").click();
      assert.equal(await panel.locator("[data-sender=GUEST]").count(), 1);
      await input.fill(
        process.argv.includes("--vietnamese")
          ? "Em đã biết Python rồi, ngân sách hai triệu. Mỗi tuần em có hai buổi, mỗi buổi hai tiếng rưỡi."
          : "Mình biết Python rồi, ngân sách 2 triệu, mỗi tuần 5 giờ.",
      );
      await send();
      await panel.locator("[data-sender=AI]").nth(1).waitFor();
      console.log(name, "adjusted reply ms", Math.round(performance.now() - started));
      const latest = panel.locator("[data-sender=AI]").nth(1);
      if (process.argv[3] === "--local") {
        assert.match(await latest.innerText(), /Tự luyện gợi ý/);
      }
      assert.match(await latest.innerText(), /5 giờ\/tuần/);
      assert.doesNotMatch(await latest.innerText(), /Lập trình Python/);
      await latest.locator("summary").first().click();
      const link = latest.getByText("Xem chi tiết", { exact: true }).first();
      await link.scrollIntoViewIfNeeded();
      await page.screenshot({ path: dir + "/" + name + "-chat.png" });
      if (process.argv[4] === "--career") {
        const ask = async (text, expected) => {
          const index = await panel.locator("[data-sender=AI]").count();
          await input.fill(text);
          await send();
          const answer = panel.locator("[data-sender=AI]").nth(index);
          await answer.waitFor();
          assert.match(await answer.innerText(), expected);
          return answer;
        };
        const comparison = await ask("Mình phân vân giữa Data Analyst và Data Science", /Chọn Data Analyst/);
        assert.match(await comparison.innerText(), /Chọn Data Science/);
        await page.screenshot({ path: dir + "/" + name + "-compare.png" });
        const chosen = await ask("Mình chọn hướng thứ hai", /Lộ trình gợi ý · Data Science/);
        assert.match(await chosen.innerText(), /5 giờ\/tuần/);
        assert.match(await chosen.innerText(), /2\.000\.000/);
        await ask("Vì sao nên học khóa đầu tiên?", /Mình gợi ý/);
        await ask("Gợi ý một dự án cho portfolio", /Dự án tự luyện cho Data Science/);
        await page.screenshot({ path: dir + "/" + name + "-project.png" });
        const thanks = await ask("Cảm ơn bạn nhé!", /Chúc bạn/);
        assert.equal(await thanks.locator(".advisor-choice").count(), 0);
        // Inspect the earlier card after multiple turns, preserving its original package.
        await link.scrollIntoViewIfNeeded();
      }
      await link.click();
      await page.waitForURL("**/khoa-hoc/*");
      await page.getByRole("heading", { name: "Đại số tuyến tính" }).first().waitFor();
      console.log(name, sent, page.url());
    } catch (e) {
      console.error(
        name,
        e.message,
        (
          await page
            .locator("#consultation-chat")
            .innerText()
            .catch(() => "")
        ).slice(-700),
      );
      await page.screenshot({ path: dir + "/" + name + "-failure.png" });
      process.exitCode = 1;
    } finally {
      if (process.argv[3] === "--local") {
        const res = await page.request.post("http://localhost:3000/api/chat/revoke", {
          headers: { origin: "http://localhost:3000" },
          data: {},
        });
        if (!res.ok() && res.status() !== 401) throw Error("Cannot revoke test session");
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}
