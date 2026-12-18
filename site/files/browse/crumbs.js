// Where the view is: the way down from the drive's root as buttons, the folder on show last and
// marked as the current location. The drive comes first; with more than one it opens a menu of
// them, each with its free space. A long way scrolls, the folder on show in sight. What is dropped
// on the view goes to that folder, so the drop target names it.
import { setLabel, setText } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { openMenu } from "../menu/menu.js";
import { size } from "./format.js";
import { crumbs, driveOf, driveRoot } from "./path.js";

const SEPARATOR = '<svg class="i mirror" aria-hidden="true"><use href="#i-go"/></svg>';
const DRIVE = '<svg class="i" aria-hidden="true"><use href="#i-drive"/></svg>';

function driveItem({ path, free }, go) {
  const label = free === undefined ? ["files.driveName", { drive: path }] : ["files.driveFree", { drive: path, free: size(free) }];
  return { label, icon: "drive", run: () => go(driveRoot(path)) };
}

function stepOf({ name, path }, current, go) {
  const place = document.createElement(current ? "span" : "button");
  place.textContent = name;
  place.dir = "auto";
  if (current) Object.assign(place, { ariaCurrent: "location", tabIndex: -1 }); // the focus's place after a crumb
  else Object.assign(place, { type: "button", onclick: () => go(path) });
  return place;
}

// With one drive it is a crumb like the others, else a button for the menu of drives.
function driveStep(step, current, disks, go) {
  if (disks.length < 2) return stepOf(step, current, go);
  const place = Object.assign(document.createElement("button"), { type: "button", textContent: step.name });
  if (current) place.ariaCurrent = "location";
  place.ariaHasPopup = "menu";
  setLabel(place, "files.drives", { drive: step.name });
  place.onclick = () => openMenu(disks.map((disk) => driveItem(disk, go)), place, ["files.drivesTitle"]);
  return place;
}

/** Shows `folder` on one of `disks` ([{path, free}]); `go(folder)` opens another. */
export function showWhere(folder, disks, go) {
  const list = $("files-crumbs");
  const drive = driveOf(folder);
  const listed = disks.some((disk) => disk.path === drive) ? disks : [...disks, { path: drive }];
  const way = crumbs(folder);
  list.replaceChildren(...way.map((step, i) => {
    const current = i === way.length - 1;
    const item = document.createElement("li");
    item.innerHTML = i ? SEPARATOR : "";
    item.append(i ? stepOf(step, current, go) : driveStep(step, current, listed, go));
    if (!i) item.lastChild.insertAdjacentHTML("afterbegin", DRIVE);
    return item;
  }));
  list.scrollTo({ left: document.dir === "rtl" ? -list.scrollWidth : list.scrollWidth });
  setText($("files-drop-text"), "files.dropInto", { folder: way.at(-1).name });
}

/** The crumb of the folder on show, for the focus after one was used. */
export const currentCrumb = () => $("files-crumbs").querySelector("[aria-current]");
