// The site's tests in a real browser: the installed Chrome opens the page a local hub serves
// (wrangler dev, hub.ts), and a real pipe on this Windows PC is the PC on its list (pc.ts).
import { defineConfig } from "@playwright/test";

const PORT = 8941;
const DEVICES = `http://127.0.0.1:${PORT}`; // where a pipe reaches the hub; the site is on localhost

const vars = {
  CLIENT_TOKEN: "a-token-for-the-tests",
  SITE_HOST: "localhost",
  ACCESS_TEAM: DEVICES,
  ACCESS_AUD: "tests",
};

export default defineConfig({
  timeout: 120_000, // the page is some hundred files, slow to load on a busy PC
  expect: { timeout: 30_000 }, // a PC that comes back waits some seconds between its tries
  forbidOnly: Boolean(process.env.CI),
  workers: 1, // one PC, which one test takes offline
  reporter: "list",
  metadata: { hub: DEVICES },
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    locale: "en-US",
    trace: "retain-on-failure",
  },
  webServer: {
    command:
      `npx wrangler dev ../e2e/hub.ts -c wrangler.jsonc --port ${PORT} --persist-to ../e2e/.run/hub ` +
      Object.entries(vars).map(([name, value]) => `--var ${name}:${value}`).join(" "),
    cwd: "../worker",
    env: { WRANGLER_SEND_METRICS: "false" },
    url: `http://localhost:${PORT}`,
    timeout: 180_000,
  },
});
