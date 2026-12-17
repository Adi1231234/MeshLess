// The PC list: one card per PC, the connected ones first.
import { i18next } from "../i18n/i18next.js";
import { reasonOf, setText } from "../i18n/text.js";
import { api } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { setupActions } from "../manage/actions.js";
import { deviceStatus, standing } from "../manage/state.js";

const connectedFirst = (a, b) =>
  b.online - a.online || a.name.localeCompare(b.name, i18next.resolvedLanguage, { numeric: true });

function card(device, index, onOpen) {
  const item = $("card").content.firstElementChild.cloneNode(true);
  const button = item.querySelector("button");
  item.style.setProperty("--i", index); // staggers the cards' entrance
  button.querySelector(".name").textContent = device.name;
  setText(button.querySelector(".label"), ...deviceStatus(device));
  const openable = standing(device) === "online"; // one being removed is not opened
  button.classList.toggle("online", openable);
  button.disabled = !openable;
  button.onclick = () => onOpen(device);
  item.dataset.state = device.state ?? "";
  setupActions(item.querySelector(".more"), device);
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
