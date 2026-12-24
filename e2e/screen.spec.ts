import { expect, isService, test } from "./pc.ts";

test("the screen opens and shows a picture", async ({ page, pc }) => {
  test.skip(!isService, "only the installed service can show the screen");
  await page.goto("/");
  await pc.card(page).click();
  await expect(page.locator("#viewer")).toHaveAttribute("data-state", "live");
  // The first canvas is the picture; the PC's pointer is drawn on one after it.
  const colours = () => page.locator("#screen canvas").first().evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    return new Set(new Uint32Array(data.buffer)).size;
  });
  await expect.poll(colours).toBeGreaterThan(1); // one colour is a blank picture
});
