// Which view the address names: "#pc=<id>" for one PC's screen, "#term=<id>" for its terminal,
// "#files=<id>&path=/C:/Users" for its files in a folder, "#log=" for the event log of every PC and "#log=<id>" for one
// PC's, nothing for the list. The address is the one record of it, so Back, Forward and a reload all show what it names
// (app.js).
const SCREEN = "pc";
const LOG = "log";
const TERMINAL = "term";
const FILES = "files";
const FOLDER = "path";
const RESTORE = "restore";

const routed = () => new URLSearchParams(location.hash.slice(1));

export const routedPc = () => routed().get(SCREEN);

export const routedTerminal = () => routed().get(TERMINAL);

export const routedFiles = () => routed().get(FILES);

/** Whether the address asks to put back PCs from a copy ("#restore", restore/), on the list. */
export const routedRestore = () => routed().has(RESTORE);

/** The folder of the PC's files the address names ("/C:/Users"), or null for its first drive. */
export const routedFolder = () => routed().get(FOLDER);

/** The PC whose log the address names, "" for every PC's, null when it names no log. */
export const routedLog = () => routed().get(LOG);

const address = (key, id) => (key ? `#${new URLSearchParams({ [key]: id })}` : location.pathname + location.search);

/** The address of `folder` in the files of PC `id`, its slashes and colons left as they are so it
 *  reads as a path: "#files=pc-1&path=/C:/My%20Documents". */
export const filesAddress = (id, folder) =>
  `${address(FILES, id)}&${FOLDER}=${encodeURIComponent(folder).replace(/%2F/g, "/").replace(/%3A/g, ":")}`;

// A view opened from the list is an entry of its own, so Back returns to the list.
export const pushScreen = (id) => history.pushState({ fromList: true }, "", address(SCREEN, id));

export const pushLog = (id = "") => history.pushState({ fromList: true }, "", address(LOG, id));

// A PC's terminal or files, opened from its menu wherever that is (the list, its screen): app.js
// shows what the address now names, as it does after Back.
function go(key, id) {
  history.pushState({ fromList: true }, "", address(key, id));
  dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
}

export const goTerminal = (id) => go(TERMINAL, id);

export const goFiles = (id) => go(FILES, id);

// The log of another PC (its filter) in place of this entry, so Back still returns to the list.
export const replaceLog = (id) => history.replaceState(history.state, "", address(LOG, id));

// Each folder opened in the files is an entry of its own, so Back returns to the one before; the
// entry counts how many such entries are behind it (`depth`), to go back past them to the list.
export const pushFolder = (id, folder) =>
  history.pushState({ ...history.state, depth: (history.state?.depth ?? 0) + 1 }, "", filesAddress(id, folder));

export const replaceFolder = (id, folder) => history.replaceState(history.state, "", filesAddress(id, folder));

/** Back to the list this view was opened from, past the folders opened since. */
export const leaveToList = () => history.go(-1 - (history.state?.depth ?? 0));

// Whether the entries before this one lead back to the list this view was opened from (a reload
// keeps it).
export const openedFromList = () => Boolean(history.state?.fromList);

// The list in place of this entry: a screen that cannot be shown, or one reached without the list.
export const replaceWithList = () => history.replaceState(null, "", address(null));
