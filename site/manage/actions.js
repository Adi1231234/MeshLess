// Each card's "more" button opens a sheet with what can be done to that PC, by its state:
// rename it or remove it (which uninstalls MeshLess from it); keep one whose removal still waits
// for it to connect; or take it off the list.
import { setLabel, setText } from "../i18n/text.js";
import { send } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { ask } from "./ask.js";
import { changed } from "./changed.js";
import { deviceStatus } from "./state.js";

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

const forget = (device) => ask({
  title: named("manage.forget.title", device),
  text: [device.state === "uninstalled" ? "manage.forget.uninstalled" : "manage.forget.installed"],
  confirm: ["manage.forget.confirm"], danger: true,
  action: () => send(at("/api/devices", device), "DELETE"),
});

const ACTIONS = {
  none: [["manage.menu.rename", rename], ["manage.menu.remove", remove, "danger"]],
  removing: [["manage.menu.keep", keep], ["manage.menu.forgetOnly", forget, "danger"]],
  uninstalled: [["manage.menu.forget", forget, "danger"]],
};

function actionButton(device, [label, act, kind = ""]) {
  const button = Object.assign(document.createElement("button"), { type: "button", className: `btn ${kind}` });
  setText(button, label);
  button.onclick = async () => {
    $("pc-menu").close();
    if (await act(device)) changed();
  };
  return button;
}

function openMenu(device) {
  $("pc-menu-title").textContent = device.name;
  setText($("pc-menu-state"), ...deviceStatus(device));
  $("pc-menu-actions").replaceChildren(...ACTIONS[device.state ?? "none"].map((a) => actionButton(device, a)));
  $("pc-menu").showModal();
}

export function setupActions(button, device) {
  setLabel(button, ...named("manage.actionsFor", device));
  button.onclick = () => openMenu(device);
}
