import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test(`keyboard keeps the selected search result visible at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.route("**/api/search?*", (route) =>
      route.fulfill({
        json: {
          partial: true,
          results: Array.from({ length: 8 }, (_, i) => ({
            id: i + 1,
            title: "It " + i,
            type: "movie",
            year: null,
            hasReviews: false,
            poster_path: null,
          })),
        },
      }),
    );
    await page.goto(process.env.SEARCH_TEST_URL ?? "http://localhost:3000/");
    if (width < 768)
      await page.getByRole("button", { name: "Open menu" }).click();
    const search = page.getByRole("combobox", { name: "Search movies and TV" });
    await search.fill("It");
    const options = page.getByRole("listbox").getByRole("option");
    await expect(options).toHaveCount(8);
    for (let i = 0; i < 8; i++) await search.press("ArrowDown");
    await expect(options.last()).toHaveAttribute("aria-selected", "true");
    await expect(options.last()).toBeInViewport({ ratio: 0.99, timeout: 2000 });
    for (let i = 0; i < 7; i++) await search.press("ArrowUp");
    await expect(options.first()).toBeInViewport({ ratio: 0.99 });
    await search.press("Escape");
    await expect(search).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeFocused();
  });
}
