// "Add a PC": downloads the one file that installs MeshLess on it (worker/src/installer), then says
// how to run that file there. The file adds nothing to the list: once installed, the PC asks to
// join, and the request shows on the list to approve (join/).
import "./markup.js"; // the sheet that shows how to install it
import { setText } from "../i18n/text.js";
import { send } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { ask } from "./ask.js";

// The hub names the file (MeshLess-setup.ps1): plain Latin letters, which a Win+R line takes as
// they are, with no right-to-left text to reorder it on screen.
const fileName = (reply) => reply.headers.get("Content-Disposition").match(/filename="([^"]+)"/)[1];

// For Win+R. Windows runs no downloaded script by default (execution policy Restricted on
// Windows client; RemoteSigned refuses unsigned files from the internet, and "Run with
// PowerShell" obeys the policy). With Bypass "nothing is blocked and there are no warnings".
const command = (file) => `powershell -ExecutionPolicy Bypass -File "%USERPROFILE%\\Downloads\\${file}"`;

function save(blob, file) {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // after the browser has taken it
}

function showAdded(file) {
  const copy = $("added-copy");
  $("added-command").textContent = command(file);
  setText(copy, "manage.added.copy");
  copy.onclick = async () => {
    await navigator.clipboard.writeText(command(file));
    setText(copy, "manage.added.copied");
  };
  $("added").showModal();
}

async function addPc() {
  let file;
  const added = await ask({
    title: ["manage.add.title"], text: ["manage.add.text"], confirm: ["manage.add.confirm"],
    action: async () => {
      const reply = await send("/api/installer", "POST", {});
      file = fileName(reply);
      save(await reply.blob(), file);
    },
  });
  if (added) showAdded(file);
}

export const setupAddPc = () => ($("add-pc").onclick = addPc);
