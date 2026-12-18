// The menu of what is selected, of the folder, or of the drives: a list of actions that opens at
// the click (place.js) or under the button that opened it, and on a phone rises from the bottom
// with a title saying what it is for. The arrows move in it, Esc or a click outside closes it,
// and the focus goes back to where it was.
import { clearText, setText } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { place } from "./place.js";

const menu = $("files-menu");
const list = $("files-menu-items");
const PHONE = matchMedia("(max-width: 479px)"); // the width at which a sheet rises from the bottom
let back = null; // what had the focus before the menu opened

function close() {
  menu.hidePopover();
  back?.focus({ preventScroll: true });
}

function item({ label: [key, values = {}], icon, danger = false, run }) {
  const button = document.createElement("button");
  Object.assign(button, { type: "button", role: "menuitem", tabIndex: -1, className: danger ? "danger" : "" });
  button.innerHTML = `<svg class="i"><use href="#i-${icon}"/></svg><span></span>`;
  setText(button.lastChild, key, values);
  button.onclick = () => {
    close(); // before the action, which may open a dialog that takes the focus
    run();
  };
  return button;
}

function pointOf(element) {
  const box = element.getBoundingClientRect();
  return { x: document.dir === "rtl" ? box.right : box.left, y: box.bottom };
}

/** Opens a menu of `items` ([{label: [key, values], icon, danger, run}]) at `at`, a point {x, y}
 *  or the element it opens under; `title` ([key, values]) heads it on a phone. */
export function openMenu(items, at, [key, values] = []) {
  back = document.activeElement;
  if (key) setText($("files-menu-title"), key, values);
  else clearText($("files-menu-title"));
  list.replaceChildren(...items.map(item));
  menu.style.removeProperty("left");
  menu.style.removeProperty("top");
  menu.showPopover();
  if (!PHONE.matches) {
    const size = { width: menu.offsetWidth, height: menu.offsetHeight };
    const room = { width: innerWidth, height: innerHeight };
    const { left, top } = place(at instanceof Element ? pointOf(at) : at, size, room, document.dir === "rtl");
    Object.assign(menu.style, { left: `${left}px`, top: `${top}px` });
  }
  list.firstElementChild?.focus();
}

const STEPS = { ArrowDown: 1, ArrowUp: -1 };

menu.addEventListener("keydown", (event) => {
  const items = [...list.children];
  const at = items.indexOf(document.activeElement);
  const to = { Home: 0, End: items.length - 1 }[event.key] ?? (event.key in STEPS ? at + STEPS[event.key] : null);
  if (event.key === "Tab") close();
  if (to === null) return;
  event.preventDefault();
  items.at(to % items.length)?.focus();
});
menu.addEventListener("contextmenu", (event) => event.preventDefault());
// Closed by Esc or a click outside: the focus goes back, unless the click put it somewhere else.
menu.addEventListener("toggle", (event) => {
  if (event.newState === "closed" && (menu.contains(document.activeElement) || document.activeElement === document.body)) {
    back?.focus({ preventScroll: true });
  }
});
