import { expect, test } from "./pc.ts";

test("the list follows a PC going offline and coming back", async ({ page, pc }) => {
  await page.goto("/");
  const card = pc.card(page);
  await expect(card).toHaveClass(/online/);
  await expect(card).toBeEnabled();
  pc.stop();
  await expect(card).not.toHaveClass(/online/);
  await expect(card).toBeDisabled();
  await expect(card).toContainText("Not connected since");
  pc.start();
  await expect(card).toHaveClass(/online/);
  await expect(card).toBeEnabled();
});
