import { test, expect } from "@playwright/test";

// What assistive technology gets: Chromium's accessibility tree, which leaves out inert content.
// (Playwright's role locators and ARIA snapshots still include inert elements.)
async function accessibleNames(page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Accessibility.enable");
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  return nodes.filter(node => !node.ignored && node.name?.value).map(node => `${node.role.value}: ${node.name.value.trim()}`);
}

async function swipeUp(page, x, y, distance) {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - distance }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

test("loads locally without errors or third-party requests", async ({ page, baseURL }) => {
  const errors = [];
  const external = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", request => { if (new URL(request.url()).origin !== new URL(baseURL).origin) external.push(request.url()); });
  await page.goto("/");
  await expect(page.locator("#result-status")).toHaveText("Exact match");
  await expect(page.locator("#expression")).toHaveText("5 + 5 + 5 − 5");
  await expect(page.locator("#answer")).toHaveText("10.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test("typing and toggles update the result and recover from invalid settings", async ({ page }) => {
  await page.goto("/");
  for (const [index, digit] of [1, 3, 4, 6].entries()) await page.locator(`#digit-${index + 1}`).fill(String(digit));
  await expect(page.locator("#result-status")).toHaveText("Exact match");
  await page.getByRole("checkbox", { name: "Allow parentheses" }).uncheck();
  await expect(page.locator("#result-status")).toHaveText("Closest result");
  for (const name of ["addition", "subtraction", "multiplication", "division"]) await page.getByRole("checkbox", { name: `Allow ${name}` }).uncheck();
  await expect(page.locator("#expression")).toHaveText("Enable at least one operation.");
  await page.getByRole("checkbox", { name: "Allow addition" }).check();
  await expect(page.locator("#answer")).toHaveText("14");
  await page.locator("#digit-1").fill("");
  await expect(page.locator("#expression")).toHaveText("Choose four digits from 0 to 9.");
  await expect(page.locator("#digit-1")).toHaveAttribute("aria-invalid", "true");
  await page.locator("#digit-1").fill("1");
  await page.getByRole("button", { name: "Find a solution" }).click();
  await expect(page.locator("#answer")).toHaveText("14");
});

test("digits support arrow buttons, keyboard input, and mouse or touch dragging", async ({ page, isMobile }) => {
  await page.goto("/");
  const digit = page.locator("#digit-1");
  await digit.fill("9");
  await page.getByRole("button", { name: "Increase first digit" }).click();
  await expect(digit).toHaveValue("0");
  await digit.press("ArrowDown");
  await expect(digit).toHaveValue("9");
  await digit.fill("5");
  const box = await digit.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (isMobile) {
    await swipeUp(page, x, y, 56);
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 56, { steps: 5 });
    await page.mouse.up();
  }
  await expect(digit).toHaveValue("7");
  await page.getByRole("button", { name: "Shuffle" }).click();
  for (const input of await page.locator(".digit-input").all()) await expect(input).toHaveValue(/^[0-9]$/);
});

test("digit arrows have large tap targets and let the page scroll", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Requires a touchscreen");
  await page.goto("/");
  const digit = page.locator("#digit-1");
  const increase = page.getByRole("button", { name: "Increase first digit" });
  const decrease = page.getByRole("button", { name: "Decrease first digit" });
  await increase.tap();
  await expect(digit).toHaveValue("6");
  await decrease.tap();
  await expect(digit).toHaveValue("5");

  const box = await increase.boundingBox();
  const before = await page.evaluate(() => scrollY);
  await swipeUp(page, box.x + box.width / 2, box.y + box.height / 2, 100);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  await expect(digit).toHaveValue("5");
  for (const arrow of [increase, decrease]) {
    const target = await arrow.boundingBox();
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
  }
});

test("Cloudflare serves security headers and hides repository files", async ({ request }) => {
  const response = await request.get("/");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-security-policy"]).toContain("connect-src 'none'");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  for (const path of ["/.git/config", "/package.json", "/README.md", "/tests/solver.test.mjs", "/not-a-page"]) {
    const missing = await request.get(path);
    expect(missing.status()).toBe(404);
  }
});

test("screen readers hear one summary after the digits settle", async ({ page }) => {
  // Paused fake time makes the 600 ms settling delay deterministic.
  await page.clock.install({ time: new Date("2026-01-01T08:00:00") });
  await page.goto("/");
  await page.clock.pauseAt(new Date("2026-01-01T09:00:00"));
  // A single live region, silent on load, so the result panel's own changes stay quiet.
  await expect(page.locator("[aria-live], [role='status'], [role='alert']")).toHaveCount(1);
  const status = page.getByRole("status");
  await expect(status).toHaveText("");
  await status.evaluate(element => {
    window.announcements = [];
    new MutationObserver(() => window.announcements.push(element.textContent))
      .observe(element, { childList: true, characterData: true, subtree: true });
  });
  const digit = page.locator("#digit-1");
  for (let step = 0; step < 4; step++) await digit.press("ArrowUp");
  await expect(digit).toHaveValue("9");
  await page.clock.runFor(599);
  expect(await page.evaluate(() => window.announcements)).toEqual([]);
  await page.clock.runFor(1);
  expect(await page.evaluate(() => window.announcements)).toHaveLength(1);
  // Spoken words instead of symbols, which screen readers read inconsistently.
  await expect(status).toHaveText(/^Exact match: [0-9a-z ]+ equals 10\.$/);

  // Invalid settings keep the explanation and the way out.
  await page.locator("#digit-1").fill("0");
  for (const index of [2, 3, 4]) await page.locator(`#digit-${index}`).fill("0");
  for (const name of ["addition", "subtraction", "multiplication"]) await page.getByRole("checkbox", { name: `Allow ${name}` }).uncheck();
  await page.clock.runFor(600);
  await expect(status).toHaveText("Check your inputs. No defined result. Every expression with these settings divides by zero. Try another operation.");
});

test("a shared link restores the puzzle and the address follows changes", async ({ page }) => {
  await page.goto("/#digits=1158&ops=asd&parens=on");
  for (const [index, digit] of [1, 1, 5, 8].entries()) await expect(page.locator(`#digit-${index + 1}`)).toHaveValue(String(digit));
  await expect(page.getByRole("checkbox", { name: "Allow multiplication" })).not.toBeChecked();
  await expect(page.locator("#result-status")).toHaveText("Exact match");
  await expect(page.locator("#expression")).not.toContainText("×");

  await page.locator("#digit-4").press("ArrowUp");
  await page.getByRole("checkbox", { name: "Allow parentheses" }).uncheck();
  await expect(page).toHaveURL(/#digits=1159&ops=asd&parens=off$/);
  const expression = await page.locator("#expression").textContent();
  await page.reload();
  await expect(page.locator("#digit-4")).toHaveValue("9");
  await expect(page.getByRole("checkbox", { name: "Allow parentheses" })).not.toBeChecked();
  await expect(page.locator("#expression")).toHaveText(expression);

  // In-page links scroll as usual but keep the puzzle in the address.
  for (const name of [/Let’s solve it/, "The rules", /Back to top/]) {
    await page.getByRole("link", { name }).click();
    await expect(page).toHaveURL(/#digits=1159&ops=asd&parens=off$/);
  }
  await page.locator(".skip-link").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#digits=1159&ops=asd&parens=off$/);
  await expect(page.locator("#digit-4")).toHaveValue("9");
});

test("malformed or partial links use the defaults, not the previous puzzle", async ({ page }) => {
  const defaults = async () => {
    for (const input of await page.locator(".digit-input").all()) await expect(input).toHaveValue("5");
    for (const name of ["addition", "subtraction", "multiplication", "division", "parentheses"]) {
      await expect(page.getByRole("checkbox", { name: `Allow ${name}` })).toBeChecked();
    }
  };
  await page.goto("/#digits=12x4&ops=zz&parens=on");
  await defaults();
  await expect(page.locator("#result-status")).toHaveText("Exact match");
  await page.evaluate(() => { location.hash = "digits=1158&ops=a&parens=off"; });
  await expect(page.locator("#digit-4")).toHaveValue("8");
  await page.evaluate(() => { location.hash = "digits=12&ops=zz&parens=?"; });
  await defaults();
  await page.evaluate(() => { location.hash = "digits=2468"; });
  await expect(page.locator("#digit-4")).toHaveValue("8");
  await expect(page.getByRole("checkbox", { name: "Allow division" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Allow parentheses" })).toBeChecked();
});

test("Copy link copies the current puzzle and its feedback is not overwritten", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.clock.install({ time: new Date("2026-01-01T08:00:00") });
  await page.goto("/");
  await page.clock.pauseAt(new Date("2026-01-01T09:00:00"));
  const status = page.getByRole("status");
  const copied = new URL("/#digits=7555&ops=asm&parens=on", baseURL).href;
  await page.locator("#digit-1").fill("7");
  await page.getByRole("checkbox", { name: "Allow division" }).uncheck();
  // Copied before the edits settle: the link, and now the address, show the current puzzle.
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(copied);
  await expect(page).toHaveURL(copied);
  await page.clock.runFor(1000);
  await expect(status).toHaveText("Link to this puzzle copied.");
  await page.clock.runFor(1000);
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();

  // An incomplete puzzle is neither copied nor written to the address.
  await page.locator("#digit-1").fill("");
  await page.clock.runFor(1000);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Check the digits" })).toBeVisible();
  await expect(status).toHaveText("Choose four digits from 0 to 9 before copying a link.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(copied);
  await expect(page).toHaveURL(copied);
});

test("puzzle mode hides the answer until a hint or reveal is asked for", async ({ page }) => {
  await page.goto("/");
  const status = page.locator("#result-status");
  const expression = page.locator("#expression");
  await page.getByRole("checkbox", { name: "Hide the answer until I ask" }).check();
  await expect(status).toHaveText("Your turn");
  await expect(expression).toHaveText("Make 10 with 5, 5, 5 and 5.");
  await expect(page.locator("#answer")).toHaveText("?");
  await expect(page.locator(".result-panel")).not.toContainText("5 + 5 + 5 − 5");
  await expect(page.getByRole("status")).toHaveText("Your turn. Make 10 with 5, 5, 5 and 5.");
  await expect(page).toHaveURL(/#digits=5555&ops=asmd&parens=on&mode=puzzle$/);

  await page.getByRole("button", { name: "Show a hint" }).click();
  await expect(status).toHaveText("Hint");
  await expect(expression).toHaveText("Start with 5 + 5.");
  await expect(page.getByRole("button", { name: "Show a hint" })).toBeHidden();
  await expect(expression).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("Hint: Start with 5 plus 5.");

  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await expect(status).toHaveText("Exact match");
  await expect(expression).toHaveText("5 + 5 + 5 − 5");
  await page.getByRole("button", { name: "Hide the answer" }).click();
  await expect(status).toHaveText("Hint");

  // A new puzzle starts hidden again, without the earlier hint; "Find a solution" reveals it.
  await page.locator("#digit-1").press("ArrowDown");
  await expect(status).toHaveText("Your turn");
  await expect(page.getByRole("button", { name: "Show a hint" })).toBeVisible();
  await page.getByRole("button", { name: "Find a solution" }).click();
  await expect(status).toHaveText("Exact match");

  await page.getByRole("checkbox", { name: "Hide the answer until I ask" }).uncheck();
  await expect(page.locator("#puzzle-actions")).toBeHidden();
  await expect(page).toHaveURL(/#digits=4555&ops=asmd&parens=on$/);
});

test("visitors can enter, correct and solve a puzzle themselves", async ({ page }) => {
  await page.goto("/#digits=1158&ops=asmd&parens=on");
  const field = page.getByLabel("Your solution");
  const message = page.locator("#attempt-message");
  const status = page.locator("#result-status");
  await expect(field).toBeHidden();
  await page.getByRole("checkbox", { name: "Hide the answer until I ask" }).check();
  await expect(field).toBeVisible();

  // Enter checks the attempt; it must not find a solution and give the answer away.
  await field.fill("8+5-1-1");
  await field.press("Enter");
  await expect(message).toHaveText("That makes 11, not 10.");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(status).toHaveText("Your turn");
  await expect(page.locator("#answer")).toHaveText("?");
  await expect(page.locator("#all-solutions")).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("That makes 11, not 10.");
  await field.press("Backspace");
  await expect(message).toHaveText("");
  await expect(page.getByRole("status")).toHaveText("");

  // As typed on a German keyboard, with a colon for division.
  await field.fill("8:(1-1:5)");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(message).toHaveText("Correct! That makes 10.");
  await expect(status).toHaveText("Solved");
  await expect(page.locator("#expression")).toHaveText("8 ÷ (1 − 1 ÷ 5)");
  await expect(page.locator("#answer")).toHaveText("10.");
  await expect(page.getByRole("button", { name: "Show a hint" })).toBeHidden();
  await expect(page.locator("#all-solutions")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Solved: 8 divided by open bracket 1 minus 1 divided by 5 close bracket equals 10.");

  // The next puzzle starts empty and hidden.
  await page.locator("#digit-4").press("ArrowDown");
  await expect(status).toHaveText("Your turn");
  await expect(field).toHaveValue("");
  await expect(message).toHaveText("");
  await expect(page.locator("#all-solutions")).toBeHidden();
  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await expect(field).toBeHidden();
});

test("a solution can be entered with the keys alone", async ({ page }) => {
  await page.goto("/#digits=1158&ops=asmd&parens=on&mode=puzzle");
  const field = page.getByLabel("Your solution");
  const keys = page.locator("#keys");
  const press = name => keys.getByRole("button", { name, exact: true }).first().click();
  for (const name of ["8", "Divided by", "Open bracket", "1", "Minus", "1", "Divided by", "5", "5", "Delete", "Close bracket"]) await press(name);
  await expect(field).toHaveValue("8÷(1−1÷5)");
  // The phone's keyboard stays closed.
  await expect(field).not.toBeFocused();
  for (const key of await keys.getByRole("button").all()) expect((await key.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.locator("#result-status")).toHaveText("Solved");

  // Keys insert at the caret, and switched-off rules have no key.
  await field.fill("8+5");
  await field.press("ArrowLeft");
  await press("1");
  await expect(field).toHaveValue("8+15");
  await page.getByRole("checkbox", { name: "Allow multiplication" }).uncheck();
  await page.getByRole("checkbox", { name: "Allow parentheses" }).uncheck();
  for (const name of ["Times", "Open bracket", "Close bracket"]) await expect(keys.getByRole("button", { name })).toBeDisabled();
});

test("correcting a solution or asking for a hint never puts Reveal under the finger", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/#digits=1158&ops=asmd&parens=on&mode=puzzle");
  const status = page.locator("#result-status");
  await page.getByLabel("Your solution").fill("8+8+5+5");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.locator("#attempt-message")).toContainText("Missing");
  // Tap twice at the same place, near the lower edge of Delete.
  const key = page.locator("#delete-key");
  await key.scrollIntoViewIfNeeded();
  const box = await key.boundingBox();
  for (let tap = 0; tap < 2; tap++) await page.mouse.click(box.x + 10, box.y + box.height - 4);
  await expect(page.getByLabel("Your solution")).toHaveValue("8+8+5");
  await expect(page.locator("#attempt-message")).toHaveText("");
  await expect(status).toHaveText("Your turn");

  const hint = page.getByRole("button", { name: "Show a hint" });
  await hint.scrollIntoViewIfNeeded();
  const target = await hint.boundingBox();
  for (let tap = 0; tap < 2; tap++) await page.mouse.click(target.x + 10, target.y + target.height / 2);
  await expect(status).toHaveText("Hint");

  // Holding Enter repeats the key press.
  await page.getByRole("button", { name: "Shuffle" }).click();
  await hint.focus();
  for (let press = 0; press < 3; press++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(status).toHaveText("Hint");
});

test("an edited solution is not announced as wrong any more", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T08:00:00") });
  await page.goto("/#digits=1158&ops=asmd&parens=on&mode=puzzle");
  await page.clock.pauseAt(new Date("2026-01-01T09:00:00"));
  const field = page.getByLabel("Your solution");
  await field.fill("8+5-1-1");
  await field.press("Enter");
  await field.press("Backspace");
  await page.clock.runFor(1000);
  await expect(page.getByRole("status")).toHaveText("");
  await field.press("1");
  await field.press("Enter");
  await page.clock.runFor(1000);
  await expect(page.getByRole("status")).toHaveText("That makes 11, not 10.");
});

test("the closest result counts as solved when ten is out of reach", async ({ page }) => {
  await page.goto("/#digits=1111&ops=asmd&parens=on&mode=puzzle");
  await page.getByLabel("Your solution").fill("1+1+1+1");
  await page.getByLabel("Your solution").press("Enter");
  await expect(page.locator("#attempt-message")).toHaveText("Well done! Ten isn’t reachable, and 4 is as close as it gets.");
  await expect(page.locator("#result-status")).toHaveText("Solved");
  await expect(page.locator("#result-note")).toHaveText("No exact ten with these settings. Off by 6.");
});

test("a shared puzzle-mode link opens hidden, also when ten is out of reach", async ({ page }) => {
  await page.goto("/#digits=1111&ops=asmd&parens=on&mode=puzzle");
  await expect(page.getByRole("checkbox", { name: "Hide the answer until I ask" })).toBeChecked();
  await expect(page.locator("#result-status")).toHaveText("Your turn");
  await page.getByRole("button", { name: "Show a hint" }).click();
  await expect(page.locator("#expression")).toHaveText("Ten isn’t reachable with these settings. Get as close as you can.");
  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await expect(page.locator("#result-status")).toHaveText("Closest result");
  await expect(page.locator("#answer")).toHaveText("4");
});

test("puzzle mode protects the answer immediately, before changes settle", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T08:00:00") });
  await page.goto("/#digits=1158&ops=asmd&parens=on");
  await page.clock.pauseAt(new Date("2026-01-01T09:00:00"));
  const status = page.getByRole("status");

  // Turning the mode on puts it in the address at once, and it stays there while a digit is missing.
  await page.getByRole("checkbox", { name: "Hide the answer until I ask" }).check();
  await expect(page).toHaveURL(/#digits=1158&ops=asmd&parens=on&mode=puzzle$/);
  await page.locator("#digit-1").fill("");
  await page.clock.runFor(1000);
  await expect(page).toHaveURL(/#digits=1158&ops=asmd&parens=on&mode=puzzle$/);
  await page.locator("#digit-1").fill("1");

  // Hiding a revealed answer clears its spoken summary at once.
  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await page.clock.runFor(600);
  await expect(status).toContainText("equals 10");
  await page.getByRole("button", { name: "Hide the answer" }).click();
  await expect(status).toHaveText("");
  await page.clock.runFor(600);
  await expect(status).toHaveText("Your turn. Make 10 with 1, 1, 5 and 8.");

  // Copy feedback is not an answer, so asking for a hint leaves it until the hint arrives.
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(status).toHaveText(/^(Link to this puzzle copied|Copying failed)/);
  await page.getByRole("button", { name: "Show a hint" }).click();
  await expect(status).toHaveText(/^(Link to this puzzle copied|Copying failed)/);
  await page.clock.runFor(600);
  await expect(status).toHaveText("Hint: Start with 1 divided by 5.");

  // An invalid edit after revealing clears the spoken answer at once.
  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await page.clock.runFor(600);
  await expect(status).toContainText("equals 10");
  await page.locator("#digit-2").fill("");
  await expect(status).toHaveText("");
});

test("on a fresh page, puzzle mode reaches the address even while a digit is missing", async ({ page }) => {
  await page.goto("/");
  await page.locator("#digit-1").fill("");
  await page.getByRole("checkbox", { name: "Hide the answer until I ask" }).check();
  await expect(page).toHaveURL(/#digits=5555&ops=asmd&parens=on&mode=puzzle$/);
});

// The second case replaces the opening puzzle in the same tab before following the links.
for (const [opening, replacement] of [["#digits=1158&ops=asmd&parens=on&mode=puzzle", null],
  ["#digits=2468&ops=asmd&parens=on", "digits=1158&ops=asmd&parens=on&mode=puzzle"]]) {
  test(`the puzzle cannot be changed or lost before the script is ready (${replacement ? "replaced" : "opened"})`, async ({ page }) => {
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route("**/src/js/solver.mjs", async route => {
      await held;
      await route.continue();
    });
    await page.goto(`/${opening}`, { waitUntil: "commit" });
    const controls = page.locator(".puzzle-inputs");
    await expect(controls).toHaveAttribute("inert", "");
    // Screen readers can read why the controls are idle; Copy link and Shuffle are not offered yet.
    await expect(page.locator("#result-status")).toHaveText("Loading…");
    await expect.poll(() => accessibleNames(page)).toContain("StaticText: LOADING…");
    expect((await accessibleNames(page)).filter(name => /^button: (Copy link|Shuffle)/.test(name))).toEqual([]);
    await expect(page.locator("#hide-answer").click({ timeout: 1000 })).rejects.toThrow();
    if (replacement) await page.evaluate(hash => { location.hash = hash; }, replacement);
    // In-page links scroll while the solver is still loading, but the address keeps the puzzle.
    await page.locator(".skip-link").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: "The rules" }).click();
    await expect(page.locator("#how-it-works")).toBeInViewport();
    await expect(page).toHaveURL(/#digits=1158&ops=asmd&parens=on&mode=puzzle$/);
    release();
    await expect(controls).not.toHaveAttribute("inert");
    // Chromium updates its accessibility tree asynchronously.
    await expect.poll(() => accessibleNames(page)).toEqual(expect.arrayContaining(["button: Copy link", "button: Shuffle"]));
    await expect(page.locator("#hide-answer")).toBeChecked();
    await expect(page.locator("#digit-4")).toHaveValue("8");
    await expect(page.locator("#result-status")).toHaveText("Your turn");
    await expect(page).toHaveURL(/#digits=1158&ops=asmd&parens=on&mode=puzzle$/);
  });
}

test("a puzzle link is not lost when the address changes again right away", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#result-status")).toHaveText("Exact match");
  // Saving the previous puzzle can land between following a link and its hashchange event.
  await page.evaluate(() => {
    location.hash = "digits=1158&ops=asmd&parens=on&mode=puzzle";
    history.replaceState(null, "", "#digits=5555&ops=asmd&parens=on");
    // Once the answer is hidden, the address must already say so, not only after it settles.
    addEventListener("hashchange", () => { window.addressAfterLink = location.hash; });
  });
  await expect(page.locator("#expression")).toHaveText("Make 10 with 1, 1, 5 and 8.");
  expect(await page.evaluate(() => window.addressAfterLink)).toBe("#digits=1158&ops=asmd&parens=on&mode=puzzle");
});

test("a solver that fails to load says so", async ({ page }) => {
  await page.route("**/src/js/solver.mjs", route => route.abort());
  await page.goto("/");
  await expect(page.locator("#result-status")).toHaveText("Couldn’t load");
  await expect(page.locator("#expression")).toHaveText("The solver didn’t load. Check your connection and reload the page.");
  await expect.poll(() => accessibleNames(page)).toContain("StaticText: The solver didn’t load. Check your connection and reload the page.");
  await expect(page.locator(".puzzle-inputs")).toHaveAttribute("inert", "");
});

// Chromium reports these on the window, not on the script element.
for (const [problem, body] of [
  ["has a syntax error", "export const ="],
  ["misses an export", "export const solve = null;"],
  ["throws while starting", 'export const solve = null, allSolutions = null; throw new Error("broken");'],
]) {
  test(`a solver that ${problem} says so`, async ({ page }) => {
    await page.route("**/src/js/solver.mjs", route => route.fulfill({ contentType: "text/javascript", body }));
    await page.goto("/");
    await expect(page.locator("#result-status")).toHaveText("Couldn’t load");
    await expect(page.locator(".puzzle-inputs")).toHaveAttribute("inert", "");
  });
}

test("reloading after a failed load reopens the shared puzzle", async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route("**/src/js/solver.mjs", async route => { await held; await route.abort(); });
  const puzzle = /#digits=1158&ops=asmd&parens=on&mode=puzzle$/;
  await page.goto("/#digits=1158&ops=asmd&parens=on&mode=puzzle", { waitUntil: "commit" });
  // In-page links must not cost the puzzle, neither while loading nor after the failure.
  await page.getByRole("link", { name: "The rules" }).click();
  await expect(page.locator("#how-it-works")).toBeInViewport();
  await expect(page).toHaveURL(puzzle);
  release();
  await expect(page.locator("#result-status")).toHaveText("Couldn’t load");
  await page.getByRole("link", { name: /Let’s solve it/ }).click();
  await expect(page).toHaveURL(puzzle);
  await page.unroute("**/src/js/solver.mjs");
  await page.reload();
  await expect(page.locator("#result-status")).toHaveText("Your turn");
  await expect(page.locator("#expression")).toHaveText("Make 10 with 1, 1, 5 and 8.");
});

test("Shuffle only hides puzzles that can make ten", async ({ page }) => {
  await page.goto("/#digits=5555&ops=asmd&parens=on");
  // Every shuffle starts at 1111, which cannot make ten.
  await page.evaluate(() => { Math.random = () => 0.11115; });
  const shuffle = page.getByRole("button", { name: "Shuffle" });
  const hint = page.getByRole("button", { name: "Show a hint" });
  await shuffle.click();
  await expect(page.locator("#result-status")).toHaveText("Closest result");
  await page.getByRole("checkbox", { name: "Hide the answer until I ask" }).check();
  await shuffle.click();
  await hint.click();
  await expect(page.locator("#expression")).toContainText("Start with");
  // Multiplication alone makes ten only from 1, 1, 2 and 5.
  for (const name of ["addition", "subtraction", "division"]) await page.getByLabel(`Allow ${name}`).uncheck();
  await shuffle.click();
  await hint.click();
  await expect(page.locator("#expression")).toContainText("Start with");
  // Subtraction without parentheses never makes ten: Shuffle must still finish.
  await page.getByLabel("Allow subtraction").check();
  for (const name of ["multiplication", "parentheses"]) await page.getByLabel(`Allow ${name}`).uncheck();
  await shuffle.click();
  await expect(page.locator("#result-status")).toHaveText("Your turn");
});

test("a lost shared puzzle stays hidden when the opening script fails", async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route("**/src/js/opening.js", route => route.abort());
  await page.route("**/src/js/solver.mjs", async route => { await held; await route.continue(); });
  await page.goto("/#digits=5555&ops=asmd&parens=on&mode=puzzle", { waitUntil: "commit" });
  await page.getByRole("link", { name: "The rules" }).click();
  await expect(page).toHaveURL(/#how-it-works$/);
  release();
  await expect(page.locator("#result-status")).toHaveText("Your turn");
  await expect(page).toHaveURL(/&mode=puzzle$/);
});

test("a later script error does not replace a working result", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#result-status")).toHaveText("Exact match");
  // Same-origin, so the page's CSP allows it; the file does not exist. The window listener
  // runs in the capture phase, before this script's own error handler resolves.
  await page.evaluate(() => new Promise(resolve => {
    const script = document.createElement("script");
    script.src = "/missing.js";
    script.addEventListener("error", resolve);
    document.head.append(script);
  }));
  await expect(page.locator("#result-status")).toHaveText("Exact match");
  await expect(page.locator("#expression")).toHaveText("5 + 5 + 5 − 5");
});

test("all solutions open on request, follow changes, and stay hidden in puzzle mode", async ({ page }) => {
  await page.goto("/#digits=1234&ops=a&parens=on");
  const box = page.locator("#all-solutions");
  await box.getByText("Show all solutions").click();
  await expect(box.locator("summary")).toHaveText("1 distinct solution");
  await expect(box.getByRole("listitem")).toHaveText(["1 + 2 + 3 + 4"]);

  // New settings close the list and recompute it when opened again.
  await page.getByRole("checkbox", { name: "Allow multiplication" }).check();
  await expect(box).not.toHaveAttribute("open");
  await box.getByText("Show all solutions").click();
  await expect(box.locator("summary")).toHaveText(/^\d+ distinct solutions$/);
  expect(await box.getByRole("listitem").count()).toBeGreaterThan(1);

  await page.getByRole("checkbox", { name: "Hide the answer until I ask" }).check();
  await expect(box).toBeHidden();
  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await expect(box).toBeVisible();

  // Hiding the answer again removes the opened list from the page, not just from view.
  await box.getByText("Show all solutions").click();
  await expect(box.getByRole("listitem").first()).toBeVisible();
  await page.getByRole("button", { name: "Hide the answer" }).click();
  await expect(box).toBeHidden();
  await expect(box.locator("li")).toHaveCount(0);
  await expect(box).not.toHaveAttribute("open");
  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await expect(box.locator("summary")).toHaveText("Show all solutions");

  await page.locator("#digit-1").fill("1");
  for (const index of [2, 3, 4]) await page.locator(`#digit-${index}`).fill("1");
  await expect(page.getByRole("button", { name: "Reveal the answer" })).toBeVisible();
  await page.getByRole("button", { name: "Reveal the answer" }).click();
  await expect(page.locator("#result-status")).toHaveText("Closest result");
  await expect(box).toBeHidden();
});

test("a digit can be dragged right after using its arrow button", async ({ page }) => {
  await page.goto("/");
  // The digit is not focused yet, so pressing on it focuses and selects it before the drag.
  await page.getByRole("button", { name: "Increase first digit" }).focus();
  await page.keyboard.press("Enter");
  const digit = page.locator("#digit-1");
  await expect(digit).toHaveValue("6");
  const box = await digit.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 64, { steps: 8 });
  await page.mouse.up();
  await expect(digit).toHaveValue("8");
});
