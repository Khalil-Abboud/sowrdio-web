import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
async function open(mobile = false) {
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1100, height: 670 },
    hasTouch: mobile,
    isMobile: mobile,
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.stack);
  });
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log(m.text().slice(0, 200));
  });
  await page.goto(process.env.URL || "http://127.0.0.1:5173/");
  await page.waitForSelector("#play:enabled");
  return page;
}
async function shot(page, name) {
  await page.screenshot({ path: "test-results/" + name + ".jpg", quality: 80 });
}
try {
  const p = await open();
  await shot(p, "home");
  await p.click("#shop");
  await p.click("#back");
  await p.click("#records");
  await p.click("#back");
  await p.fill("#name", "Spark");
  await p.click("#play");
  await p.waitForSelector("#hud");
  await p.mouse.move(840, 340);
  await p.keyboard.press("q");
  await p.waitForFunction(() =>
    document.querySelector("#count").textContent.includes("."),
  );
  await shot(p, "game");
  console.log("Desktop dash OK");
  const m = await open(true);
  await shot(m, "mobile");
  await m.tap("#play");
  await m.waitForSelector("#hud");
  const session = await m.context().newCDPSession(m);
  const touch = async (type, x) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 570 }] : [],
    });
  await touch("touchStart", 80);
  await touch("touchMove", 140);
  await m.waitForSelector("#stick");
  await shot(m, "touch");
  await touch("touchEnd");
  await m.tap("#dash");
  await m.waitForFunction(() =>
    document.querySelector("#count").textContent.includes("."),
  );
  await m.tap("#strike");
  console.log("Touch OK");
  await m.close();
  await p.close();
  if (!process.env.SOLO) {
    const pages = await Promise.all([open(), open()]);
    const ids = [];
    for (const [i, page] of pages.entries()) {
      page.on("websocket", (ws) => {
        ids.push(ws.url().split("?")[0]);
      });
      await page.selectOption("#mode", "online");
      await page.waitForSelector("#mode:enabled");
      console.log(await page.textContent("#help"));
      assert.equal(await page.inputValue("#mode"), "online");
      await page.fill("#name", "Test" + i);
      await page.click("#play");
      await page.waitForSelector("#hud");
    }
    assert.equal(ids.length, 2);
    assert.equal(ids[0], ids[1]);
    console.log("Same room OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
