// The PC list: one card per PC, the connected ones first. A refresh keeps the card of a PC whose
// details did not change, so the list does not redraw (or lose focus) when nothing happened, and
// no card fades out and in again.
import { i18next } from "../i18n/i18next.js";
import { reasonOf, setText } from "../i18n/text.js";
import { api } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { setupActions } from "../manage/actions.js";
import { deviceStatus, standing } from "../manage/state.js";
import { rememberCount } from "./skeleton.js";

const connectedFirst = (a, b) =>
  b.online - a.online || a.name.localeCompare(b.name, i18next.resolvedLanguage, { numeric: true });

const canOpen = (device) => standing(device) === "online"; // one being removed is not opened

function card(device, index, onOpen) {
  const item = $("card").content.firstElementChild.cloneNode(true);
  const button = item.querySelector("button");
  item.style.setProperty("--i", index); // staggers the cards' entrance (list.css)
  button.querySelector(".name").textContent = device.name;
  setText(button.querySelector(".label"), ...deviceStatus(device));
  const openable = canOpen(device);
  button.classList.toggle("online", openable);
  button.disabled = !openable;
  button.onclick = () => onOpen(device);
  item.dataset.state = device.state ?? "";
  setupActions(item.querySelector(".more"), device);
  return item;
}

// The cards on show, by PC id: each card, its PC and the details it was drawn from. None while
// the skeleton cards are on show (skeleton.js): the first cards take their place as they are.
let shown = null;

// The listed PC with this id, if its screen can be opened now.
export function openablePc(id) {
  const device = shown?.get(id)?.device;
  return device && canOpen(device) ? device : null;
}

function keptOrNew(device, index, onOpen) {
  const details = JSON.stringify(device);
  const kept = shown?.get(device.id);
  if (kept?.details === details) return kept;
  const item = card(device, index, onOpen);
  if (shown && !kept) {
    // A PC new to the list rises in once (list.css); a changed one is drawn again in its place.
    item.classList.add("enter");
    item.addEventListener("animationend", () => item.classList.remove("enter"), { once: true });
  }
  return { details, item, device };
}

function showCards(devices, cards) {
  const list = $("devices");
  const items = cards.map(({ item }) => item);
  if (items.length !== list.children.length || items.some((item, i) => item !== list.children[i])) {
    list.replaceChildren(...items);
  }
  shown = new Map(devices.map((device, i) => [device.id, cards[i]]));
  rememberCount(devices.length);
}

function showSummary(devices) {
  if (!devices.length) return setText($("summary"), "list.empty");
  // Two numbers, each with the plural forms of its own count (in Hebrew "two" is a form of its own).
  const online = devices.filter((device) => device.online).length;
  setText($("summary"), "list.summary", {
    computers: { key: "list.computers", values: { count: devices.length } },
    connected: { key: "list.connected", values: { count: online } },
  });
}

function draw(devices, onOpen) {
  devices.sort(connectedFirst);
  showCards(devices, devices.map((device, index) => keptOrNew(device, index, onOpen)));
  showSummary(devices);
}

/** The PCs on the list now, in its order. */
export const listedPcs = () => [...(shown?.values() ?? [])].map(({ device }) => device);

// The list asked for last. Refreshes overlap (the button, coming back from a screen, a change made
// here), and an older answer that came back after a newer one drew the list as it was before.
let asking = null;

// The list as the hub pushed it (live.js): newer than any answer still on its way.
export function showDevices(devices, onOpen) {
  asking?.abort();
  draw(devices, onOpen);
}

export async function listDevices(onOpen) {
  asking?.abort();
  const ask = (asking = new AbortController());
  $("refresh").setAttribute("aria-busy", "true");
  try {
    draw(await api("/api/devices", { signal: ask.signal }), onOpen);
  } catch (error) {
    if (ask.signal.aborted) return;
    setText($("summary"), "list.failed", { reason: reasonOf(error) });
    if (!shown) $("devices").replaceChildren(); // no list is coming: the skeleton goes, not shimmers on
  } finally {
    if (asking === ask) $("refresh").removeAttribute("aria-busy");
  }
}
