// The site's files: index.html names each under this deploy's version, and only that version's
// files are kept by the browser.
import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { siteFile } from "../src/site/files";

const SITE = "https://site.example.com";
const get = (path: string, headers: HeadersInit = {}) => siteFile(new Request(`${SITE}${path}`, { headers }), env);

it("names the page's own files under the version, and nothing else", async () => {
  const page = await get("/");
  const html = await page.text();
  const version = env.VERSION.id;
  expect(html).toContain(`<script type="module" src="/v/${version}/app.js">`);
  expect(html).toContain(`href="/v/${version}/style.css"`);
  expect(html).toContain('href="/api/devices"');
  expect(html).toContain('href="https://cdn.jsdelivr.net"');
  expect(html).toContain('<use href="#i-');
  expect(page.headers.get("ETag")).toBeNull();
});

it("keeps this version's files for a year, and no other version's", async () => {
  const current = await get(`/v/${env.VERSION.id}/app.js`);
  expect(current.status).toBe(200);
  expect(current.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  expect(await current.text()).toContain("listDevices");

  const older = await get("/v/an-older-version/app.js");
  expect(older.status).toBe(200);
  expect(older.headers.get("Cache-Control")).not.toContain("immutable");
});

it("still keeps this version's file when the browser asks whether it changed", async () => {
  const path = `/v/${env.VERSION.id}/app.js`;
  const etag = (await get(path)).headers.get("ETag") ?? "";
  const same = await get(path, { "If-None-Match": etag });
  expect(same.status).toBe(304);
  expect(same.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
});

it("lets no page put the site in a frame, under any address index.html answers at", async () => {
  for (const path of ["/", "/index.html", `/v/${env.VERSION.id}/`, "/v/an-older-version/"]) {
    const page = await get(path);
    expect(page.headers.get("Content-Security-Policy"), path).toBe("frame-ancestors 'none'");
  }
});

it("answers a HEAD for the page, and a browser that still has it, as it answers a GET", async () => {
  const page = await get("/");
  await page.text();
  const head = await siteFile(new Request(`${SITE}/`, { method: "HEAD" }), env);
  expect([head.status, head.body]).toEqual([200, null]);
  expect([...head.headers]).toEqual([...page.headers]);

  const etag = (await env.ASSETS.fetch(new Request(`${SITE}/`, { method: "HEAD" }))).headers.get("ETag") ?? "";
  expect((await get("/", { "If-None-Match": etag })).status).toBe(304);
});
