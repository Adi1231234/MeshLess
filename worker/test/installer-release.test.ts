// The release the installer names, so that a new PC does not ask GitHub's API: found as the hub is
// deployed (worker/release), and put above install/from-site.ps1, which reads the two values. Here
// the deploy found test/lib/latest-release.txt (vitest.config.ts).
import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import releasePs1 from "../../install/release.ps1";
import { installerValues, source, type Release } from "../release/values";
import { installerScript } from "../src/installer/script";
import { asClient, HUB } from "./lib/hub";

const SHA256 = "0123456789abcdef".repeat(4);
const LINES = ["$PipeVersion = 'v9.8.7'", `$PipeSha256 = '${SHA256}'`];
const program = { name: "MeshLess-pipe.exe", state: "uploaded", digest: `sha256:${SHA256}` };
const values = (change: Partial<Release>) =>
  installerValues({ tag_name: "v9.8.7", assets: [program], ...change }, program.name);

it("hands out an installer that names the release and its SHA-256, once each, above what reads them", async () => {
  const script = await (await SELF.fetch(`${HUB}/api/installer`, { method: "POST", headers: asClient })).text();
  expect(script.split("\n").filter((line) => /^\s*\$Pipe(Version|Sha256) = /.test(line))).toEqual(LINES);
  expect(script.indexOf(LINES[1])).toBeLessThan(script.indexOf("-Version $PipeVersion -Sha256 $PipeSha256"));
});

it("names neither when the hub has no release, so the PC finds the latest itself", () => {
  const script = installerScript({ hub: "https://h", adminKeys: ["k"], release: "" });
  expect(script).not.toMatch(/^\$Pipe(Version|Sha256) = /m);
});

it("takes the tag and the SHA-256 from GitHub's reply about the program the installer downloads", () => {
  expect(source(releasePs1)).toEqual({ repo: expect.stringMatching(/^[\w-]+\/MeshLess$/), asset: program.name });
  expect(values({}).split("\n")).toEqual(LINES);
});

it("refuses a release no PC could install, which stops the deploy", () => {
  expect(() => values({ assets: [] })).toThrow("release v9.8.7 has no MeshLess-pipe.exe");
  expect(() => values({ assets: [{ ...program, state: "starter" }] })).toThrow("has no MeshLess-pipe.exe");
  expect(() => values({ assets: [{ ...program, digest: null }] })).toThrow("no SHA-256");
  expect(() => values({ assets: [{ ...program, digest: `sha256:${SHA256}00` }] })).toThrow("no SHA-256");
  expect(() => values({ tag_name: "v1'; evil" })).toThrow("not a tag");
  expect(() => source("")).toThrow("no $PipeRepo");
});
