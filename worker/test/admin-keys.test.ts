// ADMIN_KEY holds one key per line; the installer gives each to the PC as its own admin_keys entry,
// single-quoted so that nothing in a key runs as PowerShell.
import { describe, expect, it } from "vitest";
import { adminKeys } from "../src/installer/admin-keys";
import { installerScript } from "../src/installer/script";

const ONE = "ssh-ed25519 AAAAone operator";
const TWO = "sk-ssh-ed25519@openssh.com AAAAtwo operator";

const adminKeyLine = (secret: string) =>
  installerScript({ hub: "https://hub.example.workers.dev", id: "pc-1", code: "c", adminKeys: adminKeys(secret) })
    .split("\n").filter((line) => line.startsWith("$AdminKey"));

describe("the installer's admin keys", () => {
  it("writes one key as a one-item array", () => {
    expect(adminKeyLine(ONE)).toEqual([`$AdminKey = @('${ONE}')`]);
  });

  it("writes each line as its own key", () => {
    expect(adminKeyLine(`${ONE}\n${TWO}`)).toEqual([`$AdminKey = @('${ONE}', '${TWO}')`]);
  });

  it("skips blank lines and the spaces and carriage returns around a key", () => {
    expect(adminKeyLine(`\n  ${ONE}  \r\n\r\n \n${TWO}\r\n\n`)).toEqual([`$AdminKey = @('${ONE}', '${TWO}')`]);
  });

  it("has no key when every line is blank", () => {
    expect(adminKeys(" \n\r\n")).toEqual([]);
    expect(adminKeys(undefined)).toEqual([]);
  });

  it("doubles every quote that would end a key's string", () => {
    expect(adminKeyLine("ssh-ed25519 AAAA x'); Remove-Item C:\\x; ('\nssh-ed25519 AAAA \u2019y")).toEqual([
      "$AdminKey = @('ssh-ed25519 AAAA x''); Remove-Item C:\\x; (''', 'ssh-ed25519 AAAA \u2019\u2019y')",
    ]);
  });
});
