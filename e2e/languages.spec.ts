import { expect, test } from "./pc.ts";

const LANGUAGES = { he: "rtl", en: "ltr", ar: "rtl", ru: "ltr" };

test("the page speaks each of its languages and remembers the chosen one", async ({ page, pc }) => {
  await page.goto("/");
  const seen = new Set<string>();
  for (const [code, direction] of Object.entries(LANGUAGES)) {
    await page.locator("#language").selectOption(code);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(page.locator("html")).toHaveAttribute("dir", direction);
    seen.add(await pc.card(page).locator(".state .label").innerText());
  }
  expect(seen.size).toBe(4); // "Connected", four ways
});
