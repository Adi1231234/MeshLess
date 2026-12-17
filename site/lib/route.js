// Which view the address names: "#pc=<id>" for one PC's screen, "#term=<id>" for its terminal,
// "#files=<id>" for its files, "#log=" for the event log of every PC and "#log=<id>" for one PC's, nothing for the list. The
// address is the one record of it, so Back, Forward and a reload all show what it names (app.js).
const SCREEN = "pc";
const LOG = "log";
const TERMINAL = "term";
const FILES = "files";

const routed = () => new URLSearchParams(location.hash.slice(1));

export const routedPc = () => routed().get(SCREEN);

export const routedTerminal = () => routed().get(TERMINAL);

export const routedFiles = () => routed().get(FILES);

/** The PC whose log the address names, "" for every PC's, null when it names no log. */
export const routedLog = () => routed().get(LOG);

const address = (key, id) => (key ? `#${new URLSearchParams({ [key]: id })}` : location.pathname + location.search);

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

// Whether the entry before this one is the list this view was opened from (a reload keeps it).
export const openedFromList = () => Boolean(history.state?.fromList);

// The list in place of this entry: a screen that cannot be shown, or one reached without the list.
export const replaceWithList = () => history.replaceState(null, "", address(null));
