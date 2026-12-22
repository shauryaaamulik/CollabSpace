import { expect, test } from "@playwright/test";
import { register, unique } from "./helpers";

test("sign out, wrong password, sign in", async ({ browser }) => {
  const name = `User${unique()}`;
  const page = await register(browser, name);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByText("I already have an account").click();
  await page.fill("input[name=email]", `${name.toLowerCase()}@example.com`);
  await page.fill("input[name=password]", "wrong-password");
  await page.click("button.primary");
  await expect(page.getByText("wrong email or password")).toBeVisible();
  await page.fill("input[name=password]", "password123");
  await page.click("button.primary");
  await expect(page.getByText("New sheet")).toBeVisible();
});

test("changing the name updates the account page", async ({ browser }) => {
  const page = await register(browser, `Name${unique()}`);
  await page.goto("/account");
  await page.fill("input[name=name]", "Renamed Person");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Renamed Person" })).toBeVisible();
});

test("the home page fits a phone", async ({ browser }) => {
  const page = await register(browser, `Phone${unique()}`);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
