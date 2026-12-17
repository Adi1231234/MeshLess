// The one-file installer for a new PC: its values, the install scripts this hub was deployed with
// (install/, bundled as text), then install/from-site.ps1, which runs them.
import fromSite from "../../../install/from-site.ps1";
import install from "../../../install/install.ps1";
import lib from "../../../install/lib.ps1";
import pipe from "../../../install/pipe.ps1";
import release from "../../../install/release.ps1";
import sas from "../../../install/sas.ps1";
import service from "../../../install/service.ps1";
import swap from "../../../install/swap.ps1";
import uninstall from "../../../install/uninstall.ps1";

const FILES = {
  "install.ps1": install, "lib.ps1": lib, "pipe.ps1": pipe, "release.ps1": release, "sas.ps1": sas,
  "service.ps1": service, "swap.ps1": swap, "uninstall.ps1": uninstall,
};

export type Values = { hub: string; id: string; code: string; adminKeys: string[] };

// PowerShell also takes the typographic quotes as single quotes, so they are doubled too.
const quote = (text: string) => `'${text.replace(/['\u2018-\u201B]/g, "$&$&")}'`;
const array = (items: string[]) => `@(${items.map(quote).join(", ")})`;

function hereString(text: string): string {
  if (/^['\u2018-\u201B]@/m.test(text)) throw new Error("an install script has a line that would end a here-string");
  return `@'\n${text}\n'@`;
}

// Built once, as the Worker loads: a script that cannot be embedded stops it there, not later.
const fileTable = Object.entries(FILES).map(([name, text]) => `    ${quote(name)} = ${hereString(text)}`).join("\n");

export function installerScript(v: Values): string {
  return [
    "\uFEFF# MeshLess installer for one PC. Run it on that PC; it asks for administrator rights.",
    "# It holds a one-time code for this PC, good until the PC first connects; it deletes itself once",
    "# MeshLess is installed.",
    `$Hub = ${quote(v.hub)}`,
    `$DeviceId = ${quote(v.id)}`,
    `$ClaimCode = ${quote(v.code)}`,
    `$AdminKey = ${array(v.adminKeys)}`,
    `$InstallFiles = [ordered]@{\n${fileTable}\n}`,
    fromSite,
  ].join("\n");
}
