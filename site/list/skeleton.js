// The grey cards on show until the list comes: as many as the list had last time in this browser,
// so the cards then take their places one for one and the list keeps its size. Three ghosts that
// became two cards made the list jump as it appeared.
const KEY = "meshless.pc-count";
const FIRST_VISIT = 3;

function remembered() {
  try {
    const count = Number.parseInt(localStorage.getItem(KEY), 10);
    return Number.isInteger(count) && count >= 0 ? count : FIRST_VISIT;
  } catch {
    return FIRST_VISIT; // storage blocked
  }
}

export function drawSkeleton(list) {
  const ghost = () => Object.assign(document.createElement("li"), { className: "ghost" });
  list.replaceChildren(...Array.from({ length: remembered() }, ghost));
}

export function rememberCount(count) {
  try {
    localStorage.setItem(KEY, String(count));
  } catch {
    // storage full or blocked: the next visit draws the first visit's number
  }
}
