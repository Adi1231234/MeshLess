// "Add a PC": asks for its name, adds it to the hub and downloads the one file that installs
// MeshLess on it (worker/src/installer), then says how to run that file there.
import { setText } from "../i18n/text.js";
import { send } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { awaitArrival } from "./arrival.js";
import { ask } from "./ask.js";
import { changed } from "./changed.js";

// The hub names the file after the PC's id (MeshLess-front-desk.ps1): plain Latin letters, which a
// Win+R line takes as they are, with no right-to-left text to reorder it on screen.
const fileName = (reply) => reply.headers.get("Content-Disposition").match(/filename="([^"]+)"/)[1];
const idOf = (file) => file.match(/^MeshLess-(.+)\.ps1$/)[1];

// For Win+R. Windows runs no downloaded script by default (execution policy Restricted on
// Windows client; RemoteSigned refuses unsigned files from the internet, and "Run with
// PowerShell" obeys the policy). With Bypass "nothing is blocked and there are no warnings".
const command = (file) => `powershell -ExecutionPolicy Bypass -File "%USERPROFILE%\\Downloads\\${file}"`;

function save(blob, file) {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // after the browser has taken it
}

function showAdded(name, file) {
  const copy = $("added-copy");
  setText($("added-title"), "manage.added.title", { name });
  $("added-command").textContent = command(file);
  setText(copy, "manage.added.copy");
  copy.onclick = async () => {
    await navigator.clipboard.writeText(command(file));
    setText(copy, "manage.added.copied");
  };
  $("added").showModal();
}

async function addPc() {
  let name, file;
  const added = await ask({
    title: ["manage.add.title"], text: ["manage.add.text"], value: "", confirm: ["manage.add.confirm"],
    action: async (typed) => {
      const reply = await send("/api/installer", "POST", { name: typed });
      [name, file] = [typed, fileName(reply)];
      save(await reply.blob(), file);
    },
  });
  if (!added) return;
  changed();
  showAdded(name, file);
  awaitArrival(idOf(file));
}

export const setupAddPc = () => ($("add-pc").onclick = addPc);
