// The files view of one PC: its drives and folders, opened on the first drive's root. It connects
// twice at once, the `files` channel for the folders (session.js) and a `control` call for the
// drives (disks.js); a lost channel or a failed start leaves a Try again button. Leaving the view
// closes the channel and cancels every transfer. Going into a folder is no history entry.
import { i18next } from "../i18n/i18next.js";
import { clearText, setText } from "../i18n/text.js";
import { $, showView } from "../lib/dom.js";
import { showWhere } from "./browse/crumbs.js";
import { entriesOf } from "./browse/entries.js";
import { setupListing, showEntries } from "./browse/listing.js";
import { child, driveRoot } from "./browse/path.js";
import { drives } from "./disks.js";
import { makeFolder } from "./edit/edit.js";
import { openItemMenu } from "./edit/item-menu.js";
import { filesReason } from "./explain.js";
import { connect } from "./session.js";
import { getFile } from "./transfer/get.js";
import { setupPickers } from "./transfer/pick.js";
import { putPicked } from "./transfer/put.js";
import { cancelAll } from "./transfer/transfers.js";

const view = $("files");

// The PC on show and, once connected, its session: {device, client, close, disks, folder,
// entries, reload, lost}. A newer one (Try again, another PC) makes an older one's answers stale.
let here = null;

function setState(state, status = null, values = {}) {
  view.dataset.state = state;
  for (const control of view.querySelectorAll("[data-ready]")) control.disabled = state !== "ready";
  if (status) setText($("files-status"), status, values);
  else clearText($("files-status"));
}

const ready = (session) => session === here && !session.lost && Boolean(session.client);

function draw(session) {
  showWhere(session.folder, session.disks, go);
  showEntries(session.entries);
}

async function go(folder) {
  const session = here;
  session.folder = folder;
  const stale = () => session !== here || session.folder !== folder || session.lost;
  // A crumb that had the focus is drawn again; the focus goes to the folder it opened.
  const fromCrumbs = $("files-crumbs").contains(document.activeElement);
  setState("ready", "files.loading");
  try {
    session.entries = await entriesOf(session.client, folder);
    if (stale()) return;
    setState("ready", session.entries.length ? null : "files.empty");
  } catch (error) {
    if (stale()) return;
    session.entries = [];
    setState("ready", "files.failed", { reason: filesReason(error) });
  }
  draw(session);
  if (fromCrumbs) $("files-crumbs").querySelector("[aria-current]").focus();
}

async function start(device) {
  here?.close?.();
  const session = (here = { device, entries: [], lost: false });
  session.reload = (folder = session.folder) => ready(session) && session.folder === folder && go(folder);
  setState("connecting", "files.connecting", { name: device.name });
  const lost = () => {
    session.lost = true;
    if (session === here) setState("lost", "files.lost", { name: device.name });
  };
  const [link, disks] = await Promise.allSettled([connect(device.id, lost), drives(device.id)]);
  if (session !== here || session.lost) return link.value?.close();
  const failed = link.reason ?? disks.reason;
  if (failed) {
    link.value?.close();
    return setState("failed", "files.connectFailed", { name: device.name, reason: filesReason(failed) });
  }
  Object.assign(session, link.value, { disks: disks.value });
  go(driveRoot(disks.value[0]?.path ?? "C:"));
}

/** Shows the files of `device` ({id, name}). */
export function showFiles(device) {
  showView("files");
  setText($("files-title"), "files.title", { name: device.name });
  start(device);
}

/** Leaves the view: its channel closes and its transfers stop. */
export function endFiles() {
  here?.close?.();
  here = null;
  cancelAll();
}

// What is left after each action shows its own failures is a fault of the page, for the console.
const opened = (entry) => (entry.dir ? go(child(here.folder, entry.name)) : getFile(here, entry).catch(console.error));
setupListing(opened, (entry) => openItemMenu(here, entry));
setupPickers((picked) => putPicked(here, picked).catch(console.error), () => ready(here));
$("files-mkdir").onclick = () => makeFolder(here);
$("files-refresh").onclick = () => here.reload();
$("files-retry").onclick = () => start(here.device);
i18next.on("languageChanged", () => ready(here) && draw(here)); // sizes and dates in its numbers
