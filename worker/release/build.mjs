// Run by wrangler before it bundles the hub (wrangler.jsonc, "build"): writes latest.ps1, the release
// the installer names (values.ts). GitHub is asked here, once per deploy, with the sign-in of its own
// `gh`. Any failure stops the deploy, and the hub that runs stays as it is.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { installerValues, source } from "./values.ts";

const here = (path) => new URL(path, import.meta.url);

function latest() {
  const { repo, asset } = source(readFileSync(here("../../install/release.ps1"), "utf8"));
  const reply = execFileSync("gh", ["api", `repos/${repo}/releases/latest`], { encoding: "utf8" });
  return installerValues(JSON.parse(reply), asset);
}

// `wrangler dev` names none: a local hub needs no GitHub, and its installer finds the release itself.
const values = process.env.WRANGLER_COMMAND === "dev" ? "" : latest();
writeFileSync(here("latest.ps1"), values);
console.log(values || "The installer names no release.");
