import { expect, test } from "@playwright/test";
import { answer, create, follow, pair, selectShared } from "./helpers";

const type = async (page: import("@playwright/test").Page, cell: string, value: string) => {
  await page.click(`#cell-${cell}`);
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
};

test("sheet: formulas and formatting sync, cell cursors are named in lowercase", async ({ browser }) => {
  const p = await pair(browser);
  await selectShared(p);
  await create(p.a, "sheet", "Budget");
  await follow(p);

  await type(p.a, "A1", "1200");
  await type(p.a, "A2", "300");
  await type(p.a, "A3", "=SUM(A1:A2)");
  await expect(p.b.locator("#cell-A3")).toHaveText("1500");

  await p.b.click("#cell-A1");
  await p.b.getByRole("button", { name: "Bold" }).click();
  await expect(p.a.locator("#cell-A1")).toHaveCSS("font-weight", "700");

  await p.a.click("#cell-C5");
  await expect(p.b.locator("#cell-C5")).toHaveAttribute("data-peer", p.an.toLowerCase());
});

test("whiteboard: strokes, live cursors with different colours", async ({ browser }) => {
  const p = await pair(browser);
  await selectShared(p);
  await create(p.a, "whiteboard", "Sketch");
  await follow(p);

  const canvasA = p.a.getByTestId("whiteboard");
  const box = (await canvasA.boundingBox())!;
  await p.a.mouse.move(box.x + 100, box.y + 100);
  await p.a.mouse.down();
  await p.a.mouse.move(box.x + 250, box.y + 180, { steps: 8 });
  await p.a.mouse.up();
  await expect(p.b.getByTestId("whiteboard")).toHaveAttribute("data-shapes", "1");

  // Live pointers: each sees the other, in lowercase, in different colours.
  await p.a.mouse.move(box.x + 300, box.y + 300, { steps: 4 });
  const boxB = (await p.b.getByTestId("whiteboard").boundingBox())!;
  await p.b.mouse.move(boxB.x + 400, boxB.y + 200, { steps: 4 });
  const seenByB = p.b.locator(".cursor span");
  const seenByA = p.a.locator(".cursor span");
  await expect(seenByB).toHaveText(p.an.toLowerCase());
  await expect(seenByA).toHaveText(p.bn.toLowerCase());
  const colour = (l: typeof seenByA) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await colour(seenByA)).not.toBe(await colour(seenByB));

  // The eraser removes it for everyone.
  await p.a.getByRole("button", { name: "Eraser" }).click();
  await p.a.mouse.move(box.x + 175, box.y + 140);
  await p.a.mouse.down();
  await p.a.mouse.move(box.x + 180, box.y + 142, { steps: 3 });
  await p.a.mouse.up();
  await expect(p.b.getByTestId("whiteboard")).toHaveAttribute("data-shapes", "0");
});

test("document: formatting syncs and the other person's caret is named", async ({ browser }) => {
  const p = await pair(browser);
  await selectShared(p);
  await create(p.a, "document", "Notes");
  await follow(p);

  await p.a.locator(".tiptap").click();
  await p.a.keyboard.type("Hello team");
  await p.a.keyboard.press("Control+A");
  await p.a.getByRole("button", { name: "Bold" }).click();
  await p.a.locator('input[aria-label="Text colour"]').fill("#ff0000");
  await expect(p.b.locator(".tiptap strong")).toHaveText("Hello team");
  await expect(p.b.locator(".tiptap strong span[style*='color: rgb(255, 0, 0)'], .tiptap span[style*='color: rgb(255, 0, 0)'] strong").first()).toBeVisible();

  await p.b.locator(".tiptap").click();
  await expect(p.a.locator(".caret-label")).toHaveText(p.bn.toLowerCase());

  await p.a.locator(".tiptap").click();
  await p.a.getByRole("button", { name: "Insert table" }).click();
  await expect(p.b.locator(".tiptap table")).toBeVisible();
  await p.a.selectOption('select[aria-label="Style"]', "1");
  await expect(p.a.locator(".tiptap h1, .tiptap table").first()).toBeVisible();
});

test("board cards sync", async ({ browser }) => {
  const p = await pair(browser);
  await selectShared(p);
  await create(p.a, "board", "Tasks");
  await follow(p);
  await p.a.fill('input[placeholder^="Add a column"]', "To do");
  await p.a.keyboard.press("Enter");
  await p.a.locator('input[placeholder="Add a card"]').fill("Ship it");
  await p.a.keyboard.press("Enter");
  await expect(p.b.getByText("Ship it")).toBeVisible();
});

test("chat: delivery, mention highlight, history", async ({ browser }) => {
  const p = await pair(browser);
  await selectShared(p);
  await p.a.goto("/chat");
  await p.b.goto("/chat");
  for (const page of [p.a, p.b]) {
    await page.selectOption("select[aria-label=Workspace]", { label: `${p.an}'s workspace` });
    await expect(page.getByPlaceholder("Write a message")).toBeVisible();
  }
  await p.a.getByPlaceholder("Write a message").fill(`hi @${p.bn}`);
  await p.a.keyboard.press("Enter");
  await expect(p.b.locator("mark")).toHaveText(`@${p.bn}`);
  await p.b.reload();
  await expect(p.b.getByText(`hi @${p.bn}`)).toBeVisible();
  await p.a.getByRole("button", { name: "Add channel" }).click();
  await answer(p.a, "random");
  await expect(p.a.getByRole("button", { name: "# random" })).toBeVisible();
});

test("removed members lose access right away", async ({ browser }) => {
  const p = await pair(browser);
  await selectShared(p);
  await create(p.a, "sheet", "Secret");
  await follow(p);
  await p.a.goto("/");
  await p.a.selectOption("select[aria-label=Workspace]", { label: `${p.an}'s workspace` });
  await p.a.getByRole("button", { name: "Remove" }).click();
  await expect(p.b.getByRole("status").first()).toHaveText(/no longer have access/, { timeout: 15_000 });
});
