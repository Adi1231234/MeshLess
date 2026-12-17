// Where the view is: the drive picker (each drive with its free space) and the way down from the
// drive's root as buttons, the folder on show last and marked as the current location.
import { setText } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { size } from "./format.js";
import { crumbs, driveOf, driveRoot } from "./path.js";

function driveOption({ path, free }) {
  const option = new Option("", path);
  if (free === undefined) option.textContent = path;
  else setText(option, "files.driveFree", { drive: path, free: size(free) });
  return option;
}

const SEPARATOR = '<svg class="i mirror" aria-hidden="true"><use href="#i-go"/></svg>';

function crumb({ name, path }, index, last, go) {
  const item = document.createElement("li");
  if (index) item.innerHTML = SEPARATOR;
  const place = document.createElement(last ? "span" : "button");
  place.textContent = name;
  place.dir = "auto";
  if (last) Object.assign(place, { ariaCurrent: "location", tabIndex: -1 }); // the focus's place after a crumb
  else Object.assign(place, { type: "button", onclick: () => go(path) });
  item.append(place);
  return item;
}

/** Shows `folder` on one of `disks` ([{path, free}]); `go(folder)` opens another. */
export function showWhere(folder, disks, go) {
  const picker = $("files-drive");
  const drive = driveOf(folder);
  const listed = disks.some((disk) => disk.path === drive) ? disks : [...disks, { path: drive }];
  picker.replaceChildren(...listed.map(driveOption));
  picker.value = drive;
  picker.onchange = () => go(driveRoot(picker.value));
  const way = crumbs(folder);
  $("files-crumbs").replaceChildren(...way.map((step, i) => crumb(step, i, i === way.length - 1, go)));
}
