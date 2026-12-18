// The PCs asking to join, above the PC list, as the hub pushes them (list/live.js), oldest first.
// A push keeps the card of a request that did not change, so an answer under way (its buttons,
// its error line) is not lost when another request comes or goes.
import "./markup.js"; // the card, before this looks for it
import { detailRow } from "../i18n/shown.js";
import { renderTexts, setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { setupAnswer } from "./answer.js";
import { joinRows, stateOf, warningOf } from "./rows.js";

function card(request) {
  const item = $("join-card").content.firstElementChild.cloneNode(true);
  renderTexts(item);
  item.querySelector(".join-computer").textContent = request.computer;
  item.classList.toggle("online", request.online); // its dot pulses (style.css)
  setText(item.querySelector(".join-state .label"), stateOf(request));
  item.querySelector(".join-details").replaceChildren(...joinRows(request).flatMap(detailRow));
  const warning = warningOf(request.shared);
  const warn = item.querySelector(".join-warn");
  warn.hidden = !warning;
  if (warning) setText(warn.querySelector(".label"), warning);
  setupAnswer(item, request);
  return item;
}

// The cards on show, by request id: each card and the details it was drawn from.
let shown = new Map();

function keptOrNew(request) {
  const details = JSON.stringify(request);
  const kept = shown.get(request.id);
  return kept?.details === details ? kept : { details, item: card(request) };
}

export function showRequests(requests) {
  const cards = requests.map(keptOrNew);
  const list = $("joining");
  const items = cards.map(({ item }) => item);
  if (items.length !== list.children.length || items.some((item, i) => item !== list.children[i])) {
    list.replaceChildren(...items);
  }
  list.hidden = items.length === 0;
  shown = new Map(requests.map((request, i) => [request.id, cards[i]]));
}
