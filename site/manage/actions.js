// Each card's "more" button (and the one on a PC's screen or terminal) opens a sheet with what can
// be done to that PC, by where it stands: its tools (tools/menu.js) when connected; rename it or
// remove it (which uninstalls MeshLess from it); keep one whose removal still waits
// for it to connect; or take it off the list, which a PC that is not connected (gone, perhaps)
// always offers, and one that never connected offers instead of removing it.
import { clearText, setLabel, setText } from "../i18n/text.js";
import { send } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { TOOLS } from "../tools/menu.js";
import { ask } from "./ask.js";
import { deviceStatus, standing } from "./state.js";

const at = (route, device) => `${route}?id=${encodeURIComponent(device.id)}`;
const named = (key, device) => [key, { name: device.name }];

const rename = (device) => ask({
  title: named("manage.rename.title", device), value: device.name, confirm: ["manage.rename.confirm"],
  action: (name) => send(at("/api/devices", device), "PATCH", { name }),
});

const remove = (device) => ask({
  title: named("manage.remove.title", device), text: ["manage.remove.text"],
  confirm: ["manage.remove.confirm"], danger: true,
  action: () => send(at("/api/devices/uninstall", device), "POST"),
});

const keep = (device) => ask({
  title: named("manage.keep.title", device), text: ["manage.keep.text"], confirm: ["manage.keep.confirm"],
  action: () => send(at("/api/devices/uninstall", device), "DELETE"),
});

const FORGET_TEXTS = { uninstalled: "manage.forget.uninstalled", never: "manage.forget.never" };

const forget = (device) => ask({
  title: named("manage.forget.title", device),
  text: [FORGET_TEXTS[standing(device)] ?? "manage.forget.installed"],
  confirm: ["manage.forget.confirm"], danger: true,
  action: () => send(at("/api/devices", device), "DELETE"),
});

const RENAME = ["manage.menu.rename", rename];
const REMOVE = ["manage.menu.remove", remove, "danger"];
const FORGET_ONLY = ["manage.menu.forgetOnly", forget, "danger"];
const FORGET = ["manage.menu.forget", forget, "danger"];

const ACTIONS = {
  online: [...TOOLS, RENAME, REMOVE],
  offline: [RENAME, REMOVE, FORGET_ONLY],
  never: [RENAME, FORGET],
  removing: [["manage.menu.keep", keep], FORGET_ONLY],
  uninstalled: [FORGET],
};

function actionButton(device, [label, act, kind = ""]) {
  const button = Object.assign(document.createElement("button"), { type: "button", className: `btn ${kind}` });
  setText(button, label);
  // The hub pushes the list as it changed (list/live.js).
  button.onclick = () => {
    $("pc-menu").close();
    act(device);
  };
  return button;
}

// The MeshLess version the PC said it runs when it last connected; none from an older one.
function showVersion(line, version) {
  line.hidden = !version;
  if (version) setText(line, "manage.version", { version });
  else clearText(line);
}

export function openMenu(device) {
  $("pc-menu-title").textContent = device.name;
  setText($("pc-menu-state"), ...deviceStatus(device));
  showVersion($("pc-menu-version"), device.version);
  $("pc-menu-actions").replaceChildren(...ACTIONS[standing(device)].map((a) => actionButton(device, a)));
  $("pc-menu").showModal();
}

export function setupActions(button, device) {
  setLabel(button, ...named("manage.actionsFor", device));
  button.onclick = () => openMenu(device);
}
