// The PC list: one card per PC, the connected ones first.
import { api } from "./api.js";
import { $ } from "./dom.js";
import { i18next } from "./i18n/i18next.js";
import { reasonOf, setText } from "./i18n/text.js";
import { setupActions } from "./manage/actions.js";
import { deviceStatus } from "./manage/state.js";

const label = (device) => device.name || device.id;
const connectedFirst = (a, b) =>
  b.online - a.online || label(a).localeCompare(label(b), i18next.resolvedLanguage, { numeric: true });

function card(device, index, onOpen) {
  const item = $("card").content.firstElementChild.cloneNode(true);
  const button = item.querySelector("button");
  item.style.setProperty("--i", index); // staggers the cards' entrance
  button.querySelector(".name").textContent = label(device);
  setText(button.querySelector(".label"), ...deviceStatus(device));
  button.classList.toggle("online", device.online && !device.state);
  button.disabled = !device.online || Boolean(device.state); // one being removed is not opened
  button.onclick = () => onOpen({ id: device.id, name: label(device) });
  item.dataset.state = device.state ?? "";
  setupActions(item.querySelector(".more"), { ...device, name: label(device) });
  return item;
}

function showSummary(devices) {
  if (!devices.length) return setText($("summary"), "list.empty");
  const online = devices.filter((device) => device.online).length;
  setText($("summary"), "list.summary", { online, count: devices.length });
}

export async function listDevices(onOpen) {
  $("refresh").setAttribute("aria-busy", "true");
  try {
    const devices = (await api("/api/devices")).sort(connectedFirst);
    $("devices").replaceChildren(...devices.map((device, index) => card(device, index, onOpen)));
    showSummary(devices);
  } catch (error) {
    setText($("summary"), "list.failed", { reason: reasonOf(error) });
  } finally {
    $("refresh").removeAttribute("aria-busy");
  }
}
