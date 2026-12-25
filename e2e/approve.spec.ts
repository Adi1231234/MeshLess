// A PC is approved only under an id the person sees: while the hub has not said which id the name
// in the field gives, or could not be asked, the dialog cannot be confirmed.
import { type Page, type Route } from "@playwright/test";
import { askToJoin } from "./asking.ts";
import { expect, test } from "./pc.ts";

/** Holds every check of a name until the test says how it ends. */
async function heldChecks(page: Page) {
  const held: Route[] = [];
  await page.route("**/api/enroll/name?*", (route) => void held.push(route));
  return async (name: string) => {
    const asked = () => held.findIndex((r) => new URL(r.request().url()).searchParams.get("name") === name);
    await expect.poll(asked).toBeGreaterThanOrEqual(0);
    return held.splice(asked(), 1)[0];
  };
}

for (const [language, retryText] of [["he", "לבדוק שוב את המזהה"], ["en", "Check the id again"]]) {
  test(`a PC is approved only once its id is shown (${language})`, async ({ page, pc }, { project }) => {
    const computer = `ASKS-${language}-${Date.now()}`.toUpperCase();
    const leave = await askToJoin(project.metadata.hub, computer);
    const check = await heldChecks(page);
    const approvals: { deviceId: string }[] = [];
    page.on("request", (r) => void (r.url().includes("/api/enroll/approve") && approvals.push(r.postDataJSON())));
    const [ok, id, retry, field] = ["#ask-ok", "#ask-note code", "#ask-retry", "#ask-input"].map((s) => page.locator(s));

    await page.goto("/");
    await page.locator("#language").selectOption(language);
    await page.locator("#joining li", { hasText: computer }).locator(".approve").click();

    const first = await check(computer); // slow: nothing is known yet
    await expect(ok).toBeDisabled();
    await expect(retry).toBeHidden();
    await first.abort("timedout");
    await expect(retry).toHaveText(retryText);
    await expect(page.locator("#ask-error")).not.toBeEmpty();
    await expect(ok).toBeDisabled();
    await expect(id).toHaveCount(0);
    await field.press("Enter");

    await retry.click();
    const again = await check(computer);
    await expect(retry).toBeHidden();
    await expect(ok).toBeDisabled();
    await again.continue();
    await expect(id).toHaveText(computer.toLowerCase());
    await expect(page.locator("#ask-error")).toBeEmpty();
    await expect(ok).toBeEnabled();

    await field.fill(`${computer} old`);
    await expect(id).toBeHidden(); // it is of the name before
    await expect(ok).toBeDisabled();
    const old = await check(`${computer} old`);
    await field.fill(`${computer} new`);
    const latest = await check(`${computer} new`);
    await old.continue().catch(() => {}); // the page has dropped it
    await field.press("Enter");
    await expect(ok).toBeDisabled();
    await expect(id).toBeHidden();
    await latest.continue();
    const given = `${computer} new`.toLowerCase().replace(" ", "-");
    await expect(id).toHaveText(given);
    await expect(id).toBeVisible();
    expect(approvals).toEqual([]); // neither Enter approved anything

    await ok.click();
    await expect(page.locator("#devices .card", { hasText: `${computer} new` })).toBeVisible();
    expect(approvals).toMatchObject([{ deviceId: given }]);
    leave();
    await page.evaluate((gone) => fetch(`/api/devices?id=${gone}`, { method: "DELETE" }), given);
    await expect(pc.card(page)).toHaveCount(1);
    await expect(page.locator("#devices .card", { hasText: computer })).toHaveCount(0);
  });
}
