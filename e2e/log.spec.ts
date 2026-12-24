// The activity log says what a person opened on a PC, one entry a visit, on the page it was open on
// all along (the hub's push) and on one opened later (its list).
import { type Page } from "@playwright/test";
import { expect, isService, test } from "./pc.ts";

const opened = (page: Page) => page.locator("#log-entries .what", { hasText: / opened$|^Connection from/ });

test("each visit to a PC is one entry that names what was opened", async ({ page, pc, context }) => {
  const log = await context.newPage();
  await log.goto(`/#log=${pc.id}`);
  await expect(log.locator("#log-entries li").first()).toBeVisible();
  const before = await opened(log).allTextContents();
  const said: string[] = [];
  const visit = async (address: string, live: () => Promise<void>, entry: string) => {
    await page.goto("about:blank"); // a visit of its own, not a change of the address
    await page.goto(address);
    await live();
    said.unshift(entry);
    await expect(opened(log)).toHaveText([...said, ...before]);
  };
  const state = (view: string, value: string | RegExp) => () =>
    expect(page.locator(view)).toHaveAttribute("data-state", value);

  await visit(`/#files=${pc.id}`, state("#files", /^(ready|empty)$/), "Files opened");
  await visit(`/#term=${pc.id}`, state("#terminal", "live"), "Terminal opened");
  if (isService) await visit(`/#pc=${pc.id}`, state("#viewer", "live"), "Screen opened");
  await visit("/", async () => {
    await page.getByRole("button", { name: /^Actions for/ }).click();
    await page.locator("#pc-menu-actions").getByRole("button", { name: "Computer details" }).click();
  }, "Computer details, message or power window opened");

  await log.reload();
  await expect(opened(log)).toHaveText([...said, ...before]);
});
