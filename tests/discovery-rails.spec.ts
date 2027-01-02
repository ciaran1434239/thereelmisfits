import { test, expect } from "@playwright/test";
const base = process.env.MISFITS_TEST_URL || "http://localhost:3000";
test("home rail arrows work, collection navigation and visible next-card cue", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const section = page.locator("#in-cinemas");
  await expect(
    section.getByRole("link", { name: "See all In cinemas" }),
  ).toHaveAttribute("href", /\/discover\/in-cinemas/);
  const track = section.locator(".shelf-track");
  const count = await track.locator(":scope > a").count();
  test.skip(count < 5, "Needs a cinema list with at least five verified films");
  const next = section.getByRole("button", { name: "Scroll In cinemas right" });
  await expect(next).toBeEnabled();
  const previous = section.getByRole("button", {
    name: "Scroll In cinemas left",
  });
  await expect(previous).toBeDisabled();
  expect(await track.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );
  await next.click();
  await expect
    .poll(() => track.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await expect(previous).toBeEnabled();
  await previous.click();
  await expect
    .poll(async () => Math.round(await track.evaluate((el) => el.scrollLeft)))
    .toBe(0);
  await section.getByRole("link", { name: "See all In cinemas" }).click();
  await expect(
    page.getByRole("heading", { name: "In cinemas", exact: true }),
  ).toBeVisible();
});
test("mobile rows fit viewport with a swipeable track", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const track = page.locator("#in-cinemas .shelf-track");
  await expect(track).toBeVisible();
  test.skip(
    (await track.locator(":scope > a").count()) < 2,
    "Needs two verified films",
  );
  expect(await track.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  await track.evaluate((el) =>
    el.scrollBy({ left: el.clientWidth, behavior: "instant" }),
  );
  await expect
    .poll(() => track.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
});
