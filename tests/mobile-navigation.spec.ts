import { test, expect } from "@playwright/test";

// Run against a local dev server (or set MISFITS_TEST_URL for a test deployment).
test.use({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true });

test("mobile search is directly accessible, and menu and search are exclusive", async ({ page }) => {
  await page.goto(process.env.MISFITS_TEST_URL || "http://localhost:3000", { waitUntil: "domcontentloaded" });
  const search = page.getByRole("button", { name: "Open search" });
  await expect(search).toBeVisible();
  await search.click();
  const field = page.getByRole("combobox", { name: "Search movies and TV" });
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
  await expect(field).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("button", { name: "Movies", exact: true })).toBeVisible();
  await search.click();
  await expect(page.locator("#mobile-menu")).toBeHidden();
  await expect(field).toBeVisible();
  const header = page.locator("header").first();
  expect(await header.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
