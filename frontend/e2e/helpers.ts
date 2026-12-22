import { expect, type Browser, type Page } from "@playwright/test";

export const unique = () => Math.random().toString(36).slice(2, 8);

export async function register(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/");
  await page.fill("input[name=name]", name);
  await page.fill("input[name=email]", `${name.toLowerCase()}@example.com`);
  await page.fill("input[name=password]", "password123");
  await page.click("button.primary");
  await expect(page.getByText("New sheet")).toBeVisible();
  return page;
}

/** Fills the in-page dialog that replaced browser prompts. */
export async function answer(page: Page, value?: string) {
  const dialog = page.locator("dialog[open]");
  if (value !== undefined) await dialog.locator("input[name=value]").fill(value);
  await dialog.locator("button.primary, button.danger").click();
}

export async function create(page: Page, kind: string, title: string) {
  await page.goto("/");
  await page.getByText(`New ${kind}`, { exact: true }).click();
  await answer(page, title);
  await page.waitForURL(/file\?id=/);
  await expect(page.getByRole("status").first()).toHaveText(/Saved/);
}

export type Pair = { a: Page; b: Page; an: string; bn: string };

/** Two signed-in users where the first has shared a workspace with the second. */
export async function pair(browser: Browser): Promise<Pair> {
  const id = unique();
  const an = `Asha${id}`;
  const bn = `Ben${id}`;
  const b = await register(browser, bn);
  const a = await register(browser, an);
  await a.fill('input[placeholder="Email of an existing account"]', `${bn.toLowerCase()}@example.com`);
  await a.getByRole("button", { name: "Add person" }).click();
  await expect(a.getByText(`${bn.toLowerCase()}@example.com · editor`)).toBeVisible();
  return { a, b, an, bn };
}

/** Opens the same file for the second user, once the first has created it. */
export async function follow({ a, b, an }: Pair) {
  await b.goto(a.url());
  await expect(b.getByRole("status").first()).toHaveText(/Saved/);
}

export async function selectShared(p: Pair) {
  await p.b.goto("/");
  await p.b.selectOption("select[aria-label=Workspace]", { label: `${p.an}'s workspace` });
  await p.a.selectOption("select[aria-label=Workspace]", { label: `${p.an}'s workspace` });
}
