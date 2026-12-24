import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "./pc.ts";

const NAME = "round trip.bin";
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

test("a file goes up and comes down unchanged", async ({ page, pc }) => {
  // A test cannot click the browser's own "save as" window, so the page gets a file in the
  // browser's private storage in its place, which it writes in the same way.
  await page.addInitScript(() => {
    const save = async ({ suggestedName }: { suggestedName: string }) =>
      (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true });
    Object.assign(window, { showSaveFilePicker: save });
  });
  const folder = mkdtempSync(join(tmpdir(), "meshless-e2e-"));
  try {
    const bytes = randomBytes(8 * 1024 * 1024 + 12_345); // several windows of blocks, and part of one
    await page.goto(`/#files=${pc.id}&path=/${encodeURI(folder.replaceAll("\\", "/"))}`);
    await expect(page.locator("#files")).toHaveAttribute("data-state", "empty");
    const transfers = page.locator("#files-transfers-list li");

    await page.locator("#files-pick").setInputFiles({ name: NAME, mimeType: "", buffer: bytes });
    await expect(transfers).toHaveAttribute("data-state", "done");
    expect(readdirSync(folder)).toEqual([NAME]);
    expect(sha256(readFileSync(join(folder, NAME)))).toBe(sha256(bytes));

    await page.locator(`#files-entries tr[data-name="${NAME}"] .check input`).check();
    await page.locator("#files-on-chosen").getByRole("button", { name: "Download" }).click();
    await expect(transfers).toHaveCount(2);
    await expect(page.locator("#files-transfers-list li[data-state=done]")).toHaveCount(2);
    const saved = await page.evaluate(async (name) => {
      const folder = await navigator.storage.getDirectory();
      const file = await (await folder.getFileHandle(name)).getFile();
      return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))];
    }, NAME);
    expect(Buffer.from(saved).toString("hex")).toBe(sha256(bytes));
  } finally {
    rmSync(folder, { recursive: true });
  }
});
