// The folder on show in a session: opening one (an entry of the history when the person opens it,
// so Back returns to the one before), listing it, and the changes made to it shown at once. Each
// answer counts only while its session is the current one and still on that folder.
import { $ } from "../../lib/dom.js";
import { pushFolder } from "../../lib/route.js";
import { filesReason } from "../explain.js";
import { clearSelection, drawSelection, selectNames } from "../select/grid.js";
import { retry, showState } from "../state.js";
import { getFiles } from "../transfer/get.js";
import { currentCrumb, showWhere } from "./crumbs.js";
import { entriesOf } from "./entries.js";
import { showEntries } from "./listing.js";
import { child, crumbs } from "./path.js";

const UPLOAD = { label: ["files.upload"], icon: "upload", run: () => $("files-pick").click() };
const EMPTY = { text: ["files.empty"], hint: ["files.emptyHint"], action: UPLOAD };

/** Shows the session's folder and its entries again. */
export function draw(session) {
  showWhere(session.folder, session.disks, (folder) => session.navigate(folder));
  if (crumbs(session.folder).length < 2) $("files-up").disabled = true;
  showEntries(session.entries);
}

// Lists the folder on show, then selects `select`, given the focus when `focus`.
async function list(session, select = [], focus = false) {
  const { folder } = session;
  const stale = () => !session.ready() || session.folder !== folder;
  showState("loading", { text: ["files.loading"] });
  let failed = false;
  try {
    const entries = await entriesOf(session.client, folder);
    if (stale()) return;
    session.entries = entries;
    showState(entries.length ? "ready" : "empty", entries.length ? {} : EMPTY);
  } catch (error) {
    if (stale()) return;
    session.entries = [];
    failed = true;
    showState("failed", { icon: "alert", text: ["files.failed", { reason: filesReason(error) }], action: retry(() => session.reload()) });
  }
  draw(session);
  if (select.length) selectNames(select, focus);
  else if (focus) session.entries.length ? drawSelection(true) : $(failed ? "files-note-action" : "files-up").focus();
}

// Opens `folder`. Come up from a folder inside it, that one is selected, as Explorer does.
function go(session, folder) {
  const crumbFocused = $("files-crumbs").contains(document.activeElement);
  const focus = $("files-pane").contains(document.activeElement) || $("files-up") === document.activeElement;
  const from = crumbs(session.folder ?? folder);
  const at = from.findIndex((step) => step.path === folder);
  const below = at < 0 ? null : from[at + 1];
  session.folder = folder;
  session.entries = [];
  clearSelection();
  showState("loading", { text: ["files.loading"] });
  draw(session);
  if (crumbFocused) currentCrumb().focus();
  return list(session, below ? [below.name] : [], focus);
}

/** The session of `device`, whose answers count while `isCurrent(session)`: what the actions
 *  call on it, before it is connected. */
export function sessionOf(device, isCurrent) {
  const session = { device, entries: [], lost: false };
  const ready = () => isCurrent(session) && !session.lost && Boolean(session.client);
  return Object.assign(session, {
    ready,
    go: (folder) => go(session, folder),
    navigate: (folder) => (pushFolder(device.id, folder), go(session, folder)),
    reload: ({ select = [] } = {}) => ready() && list(session, select, true),
    open: (entry) => (entry.dir ? session.navigate(child(session.folder, entry.name)) : getFiles(session, [entry]).catch(console.error)),
    upsert: (folder, entry) => {
      if (!ready() || session.folder !== folder) return;
      session.entries = [...session.entries.filter((one) => one.name !== entry.name), entry];
      if (session.entries.length === 1) showState("ready");
      showEntries(session.entries);
    },
    selectIn: (folder, names) => ready() && session.folder === folder && names.length && selectNames(names, false),
  });
}
