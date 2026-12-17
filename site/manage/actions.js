// Each card's "more" button opens a sheet with what can be done to that PC, by its state:
// rename it or remove it (which uninstalls MeshLess from it); keep one whose removal still waits
// for it to connect; or take it off the list.
import { send } from "../api.js";
import { $ } from "../dom.js";
import { ask } from "./ask.js";
import { changed } from "./changed.js";
import { stateText } from "./state.js";

const at = (route, device) => `${route}?id=${encodeURIComponent(device.id)}`;

const rename = (device) => ask({
  title: `שינוי השם של ${device.name}`, value: device.name, confirm: "שמירה",
  action: (name) => send(at("/api/devices", device), "PATCH", { name }),
});

const remove = (device) => ask({
  title: `להסיר את ${device.name}?`,
  text: "MeshLess יוסר מהמחשב הזה, והמחשב יימחק מהרשימה. אם הוא לא מחובר עכשיו, ההסרה תקרה כשיתחבר.",
  confirm: "הסרה", danger: true,
  action: () => send(at("/api/devices/uninstall", device), "POST"),
});

const keep = (device) => ask({
  title: `להשאיר את ${device.name}?`, text: "ההסרה שממתינה תבוטל, ו-MeshLess יישאר על המחשב.",
  confirm: "להשאיר",
  action: () => send(at("/api/devices/uninstall", device), "DELETE"),
});

const forget = (device) => ask({
  title: `למחוק את ${device.name} מהרשימה?`,
  text: device.state === "uninstalled"
    ? "MeshLess כבר הוסר מהמחשב הזה."
    : "MeshLess יישאר מותקן על המחשב, אבל לא יוכל להתחבר יותר.",
  confirm: "מחיקה מהרשימה", danger: true,
  action: () => send(at("/api/devices", device), "DELETE"),
});

const ACTIONS = {
  none: [["שינוי שם", rename], ["הסרת המחשב", remove, "danger"]],
  removing: [["להשאיר את המחשב", keep], ["מחיקה מהרשימה בלבד", forget, "danger"]],
  uninstalled: [["מחיקה מהרשימה", forget, "danger"]],
};

function actionButton(device, [label, act, kind = ""]) {
  const button = Object.assign(document.createElement("button"), { type: "button", className: `btn ${kind}` });
  button.textContent = label;
  button.onclick = async () => {
    $("pc-menu").close();
    if (await act(device)) changed();
  };
  return button;
}

function openMenu(device) {
  $("pc-menu-title").textContent = device.name;
  $("pc-menu-state").textContent = stateText(device) ?? (device.online ? "מחובר" : "לא מחובר");
  $("pc-menu-actions").replaceChildren(...ACTIONS[device.state ?? "none"].map((a) => actionButton(device, a)));
  $("pc-menu").showModal();
}

export function setupActions(button, device) {
  button.setAttribute("aria-label", `פעולות על ${device.name}`);
  button.onclick = () => openMenu(device);
}
