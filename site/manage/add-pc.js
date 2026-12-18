// "Add a PC": downloads the one file that installs MeshLess on it (worker/src/installer), then says
// how to run that file there. The hub's INSTALLER setting (GET /api/installer) decides which file:
// "code" asks for the PC's name first and adds it to the list with a one-time code in the file;
// "approval" adds nothing, and the PC asks to join once installed (join/).
import "./markup.js"; // the sheet that shows how to install it
import { setText } from "../i18n/text.js";
import { api, send } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { ask } from "./ask.js";

// The hub names the file after the PC's id (MeshLess-front-desk.ps1): plain Latin letters, which a
// Win+R line takes as they are, with no right-to-left text to reorder it on screen.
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

// Asked once; a failed ask is asked again on the next click.
let asked = null;
function installerMode() {
  asked ??= api("/api/installer").then(({ mode }) => mode, (error) => ((asked = null), Promise.reject(error)));
  return asked;
}

// The sheet for either file: a PC added under its name, or a PC that will ask to join.
function showAdded(name, file) {
  const copy = $("added-copy");
  const approval = name === undefined;
  if (approval) setText($("added-title"), "manage.added.approvalTitle");
  else setText($("added-title"), "manage.added.title", { name });
  setText($("added-allow"), approval ? "manage.added.approvalAllow" : "manage.added.allow");
  $("added-offline").hidden = $("added-secret").hidden = approval;
  $("added-ask").hidden = !approval;
  $("added-command").textContent = command(file);
  setText(copy, "manage.added.copy");
  copy.onclick = async () => {
    await navigator.clipboard.writeText(command(file));
    setText(copy, "manage.added.copied");
  };
  $("added").showModal();
}

async function addWithCode() {
  let name, file;
  const added = await ask({
    title: ["manage.add.title"], text: ["manage.add.text"], value: "", confirm: ["manage.add.confirm"],
    action: async (typed) => {
      const reply = await send("/api/installer", "POST", { name: typed });
      [name, file] = [typed, fileName(reply)];
      save(await reply.blob(), file);
    },
  });
  // The hub pushes the list with the new PC in it, and again when it connects (list/live.js).
  if (added) showAdded(name, file);
}

async function addByApproval() {
  let file;
  const added = await ask({
    title: ["manage.add.title"], text: ["manage.add.approvalText"], confirm: ["manage.add.confirm"],
    action: async () => {
      const reply = await send("/api/installer", "POST", {});
      file = fileName(reply);
      save(await reply.blob(), file);
    },
  });
  if (added) showAdded(undefined, file);
}

const addPc = async () => ((await installerMode()) === "approval" ? addByApproval() : addWithCode());

export const setupAddPc = () => ($("add-pc").onclick = addPc);
