// The PC the tests see: a real pipe on this Windows PC, let in by a click on the page. On CI it is
// the installed service, as on a real PC, since only SYSTEM can show the screen; elsewhere it is a
// plain process, so nothing is installed on a developer's PC. Its config and key stay in .run/
// beside the hub's storage, so the hub knows it again in the next run.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { expect, type Page, test as base } from "@playwright/test";

const RUN = join(import.meta.dirname, ".run");
const EXE = join(RUN, "MeshLess-pipe.exe"); // `npm test` builds it
const CONFIG = join(RUN, "pipe.json");

export const isService = Boolean(process.env.CI);

class Pc {
  private process?: ChildProcess;

  constructor(hub: string) {
    if (existsSync(CONFIG)) return;
    writeFileSync(CONFIG, JSON.stringify({ hub }));
    if (isService) this.service("install");
  }

  start() {
    if (isService) this.service("start");
    else this.process = spawn(EXE, ["serve", "--config", CONFIG], { stdio: "ignore" });
  }

  stop() {
    if (isService) this.service("stop");
    else this.process?.kill();
  }

  /** The id the hub gave it, which the pipe keeps in its config. */
  get id(): string {
    return JSON.parse(readFileSync(CONFIG, "utf8")).id;
  }

  /** Its card on the page's list. */
  card(page: Page) {
    return page.locator("#devices .card", { hasText: hostname() });
  }

  private service(action: string) {
    execFileSync(EXE, ["service", action, "--config", CONFIG]);
  }
}

export const test = base.extend<object, { pc: Pc }>({
  pc: [async ({ browser }, use, { project }) => {
    const pc = new Pc(project.metadata.hub);
    pc.start();
    const page = await browser.newPage({ baseURL: project.use.baseURL });
    await page.goto("/");
    const approve = page.locator("#joining .approve");
    const online = pc.card(page).and(page.locator(".online"));
    await expect(approve.or(online)).toBeVisible();
    if (await approve.isVisible()) {
      await approve.click();
      await page.locator("#ask-ok").click(); // under its Windows name, by which card() finds it
    }
    await expect(online).toBeVisible();
    await page.close();
    await use(pc);
    pc.stop();
  }, { scope: "worker", timeout: 120_000 }],
});
export { expect };
