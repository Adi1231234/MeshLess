// Which view the address names: "#pc=<id>" for one PC's screen, nothing for the list. The address
// is the one record of it, so Back, Forward and a reload all show what it names (app.js).
const KEY = "pc";

export const routedPc = () => new URLSearchParams(location.hash.slice(1)).get(KEY);

const address = (id) => (id ? `#${new URLSearchParams({ [KEY]: id })}` : location.pathname + location.search);

// A screen opened from the list is an entry of its own, so Back returns to the list.
export const pushScreen = (id) => history.pushState({ fromList: true }, "", address(id));

// Whether the entry before this one is the list this screen was opened from (a reload keeps it).
export const openedFromList = () => Boolean(history.state?.fromList);

// The list in place of this entry: a screen that cannot be shown, or one reached without the list.
export const replaceWithList = () => history.replaceState(null, "", address(null));
