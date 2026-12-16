// The PC list: one card per PC, the connected ones first.
import { api } from "./api.js";
import { $ } from "./dom.js";

const label = (device) => device.name || device.id;
const connectedFirst = (a, b) =>
  b.online - a.online || label(a).localeCompare(label(b), "he", { numeric: true });

function card(device, index, onOpen) {
  const item = $("card").content.firstElementChild.cloneNode(true);
  const button = item.querySelector("button");
  item.style.setProperty("--i", index); // staggers the cards' entrance
  button.querySelector(".name").textContent = label(device);
  button.querySelector(".label").textContent = device.online ? "מחובר" : "לא מחובר";
  button.classList.toggle("online", device.online);
  button.disabled = !device.online;
  button.onclick = () => onOpen({ id: device.id, name: label(device) });
  return item;
}

function summary(devices) {
  if (!devices.length) return "עוד אין כאן מחשבים";
  const online = devices.filter((device) => device.online).length;
  return `מחוברים עכשיו: ${online} מתוך ${devices.length}`;
}

export async function listDevices(onOpen) {
  $("refresh").setAttribute("aria-busy", "true");
  try {
    const devices = (await api("/api/devices")).sort(connectedFirst);
    $("devices").replaceChildren(...devices.map((device, index) => card(device, index, onOpen)));
    $("summary").textContent = summary(devices);
  } catch (error) {
    $("summary").textContent = `לא הצלחתי לטעון את הרשימה: ${error.message}`;
  } finally {
    $("refresh").removeAttribute("aria-busy");
  }
}
