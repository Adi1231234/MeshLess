// The files view of one PC, opened on the folder its address names or the first drive's root. It
// connects twice at once, the `files` channel for the folders (session.js) and a `control` call
// for the drives (disks.js); a lost channel or a failed start leaves a Try again. Each folder
// opened is an entry of the history, so Back returns to the one before over the same connection.
// Leaving the view closes the channel and cancels every transfer.
import "./markup.js"; // the view, before anything looks for its elements
import { i18next } from "../i18n/i18next.js";
import { setText } from "../i18n/text.js";
import { $, showView } from "../lib/dom.js";
import { replaceFolder } from "../lib/route.js";
import { entryItems, folderItems } from "./actions/actions.js";
import { showChosen } from "./actions/toolbar.js";
import { draw, sessionOf } from "./browse/folder.js";
import { setupListing } from "./browse/listing.js";
import { crumbs, driveRoot } from "./browse/path.js";
import { drives } from "./disks.js";
import { makeFolder, remove, rename } from "./edit/edit.js";
import { filesReason } from "./explain.js";
import { openMenu } from "./menu/menu.js";
import { drawSelection, selectedEntries, setupGrid } from "./select/grid.js";
import { connect } from "./session.js";
import { retry, showState } from "./state.js";
import { setupPickers } from "./transfer/pick.js";
import { putPicked } from "./transfer/put.js";
import { cancelAll } from "./transfer/transfers.js";

// The PC on show and, once connected, its session: {device, client, close, disks, folder,
// entries, lost} and what the actions call on it. A newer one makes an older one's answers stale.
let here = null;

const ready = (session) => Boolean(session?.ready());
async function start(device, folder) {
  here?.close?.();
  const session = (here = sessionOf(device, (one) => one === here));
  showState("connecting", { icon: "monitor", text: ["files.connecting", { name: device.name }] });
  const lost = () => {
    session.lost = true;
    const again = retry(() => start(device, session.folder));
    if (session === here) showState("lost", { icon: "alert", text: ["files.lost", { name: device.name }], action: again });
  };
  const [link, disks] = await Promise.allSettled([connect(device.id, lost), drives(device.id)]);
  if (session !== here || session.lost) return link.value?.close();
  const failed = link.reason ?? disks.reason;
  if (failed) {
    link.value?.close();
    const text = ["files.connectFailed", { name: device.name, reason: filesReason(failed) }];
    return showState("broken", { icon: "alert", text, action: retry(() => start(device, folder)) });
  }
  Object.assign(session, link.value, { disks: disks.value });
  const root = driveRoot(disks.value[0]?.path ?? "C:");
  if (!folder) replaceFolder(device.id, root);
  session.go(folder ?? root);
}

/** Shows the files of `device` ({id, name}) in `folder`, or its first drive's root. */
export function showFiles(device, folder) {
  showView("files");
  setText($("files-title"), "files.title", { name: device.name });
  if (here?.device.id === device.id && ready(here)) return here.go(folder ?? driveRoot(crumbs(here.folder)[0].name));
  start(device, folder);
}

/** Leaves the view: its channel closes and its transfers stop. */
export function endFiles() {
  here?.close?.();
  here = null;
  cancelAll();
}

function goUp() {
  const way = here && ready(here) ? crumbs(here.folder) : [];
  if (way.length > 1) here.navigate(way.at(-2).path);
}

const entryMenu = (at) => {
  const chosen = selectedEntries();
  const title = chosen.length === 1 ? ["files.menu.one", { name: chosen[0].name }] : ["files.chosen", { count: chosen.length }];
  openMenu(entryItems(here, chosen), at, title);
};

setupListing(drawSelection);
setupGrid({
  open: (entry) => ready(here) && here.open(entry),
  menu: (at, empty) => ready(here) && (empty ? openMenu(folderItems(here), at, ["files.menu.folder"]) : entryMenu(at)),
  act: (command) => {
    const chosen = selectedEntries();
    if (!ready(here) || !chosen.length) return;
    if (command === "delete") remove(here, chosen).catch(console.error);
    if (command === "rename" && chosen.length === 1) rename(here, chosen[0]).catch(console.error);
  },
  up: goUp,
  onChange: (chosen) => showChosen(here, chosen),
});
setupPickers((picked) => putPicked(here, picked).catch(console.error), () => ready(here));
$("files-mkdir").onclick = () => makeFolder(here).catch(console.error);
$("files-refresh").onclick = () => here?.reload();
$("files-up").onclick = goUp;
i18next.on("languageChanged", () => ready(here) && draw(here)); // sizes and dates in its numbers
