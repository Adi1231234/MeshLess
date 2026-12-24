// The log view: what the hub recorded, newest first, of every PC or of the one picked (GET
// /api/events, docs/protocol.md). It shows a page of entries; "Show older" adds the page before
// it. A new entry the hub pushes (list/live.js) goes on top the moment it is recorded.
import "./markup.js"; // the view, before this looks for it
import { clearText, reasonOf, setText } from "../i18n/text.js";
import { api } from "../lib/api.js";
import { $, showView } from "../lib/dom.js";
import { replaceLog } from "../lib/route.js";
import { listedPcs } from "../list/devices.js";
import { EVENT_LOGGED } from "../list/live.js";
import { drawEntry } from "./entry.js";
import { OPENED } from "./reported.js";

const PAGE = 50;

let pc = ""; // the PC picked, "" for every PC
let asking = null; // the page asked for last; a newer ask (another PC picked) cancels it
let pushed = []; // entries pushed while the first page was on its way

const isShown = () => document.body.dataset.view === "log";
const matches = (entry) => pc === "" || entry.device === pc;

function showStatus() {
  if ($("log-entries").children.length) clearText($("log-status"));
  else setText($("log-status"), "events.empty");
}

function addOnTop(entry) {
  if (!matches(entry)) return;
  // The hub lists what was opened in place of its session, which it pushed before.
  const row = (data, value) => $("log-entries").querySelector(`[data-${data}="${CSS.escape(value)}"]`);
  if (OPENED.includes(entry.type)) row("session", entry.session)?.remove();
  if (row("id", entry.id)) return;
  $("log-entries").prepend(drawEntry(entry));
  showStatus();
}

// The filter: every PC on the list, and the one the address names even if it is off the list now
// (its log stays, under its id).
function showPcs() {
  const every = new Option("", "");
  setText(every, "events.allPcs");
  const pcs = listedPcs().map((device) => new Option(device.name, device.id));
  if (pc && !pcs.some((option) => option.value === pc)) pcs.push(new Option(pc, pc));
  $("log-pc").replaceChildren(every, ...pcs);
  $("log-pc").value = pc;
}

async function load(before = null) {
  asking?.abort();
  const ask = (asking = new AbortController());
  const query = new URLSearchParams({ limit: PAGE, ...(pc && { id: pc }), ...(before && { before }) });
  const older = $("log-older");
  older.hidden = true;
  if (!before) {
    pushed = [];
    $("log-entries").replaceChildren();
    setText($("log-status"), "events.loading");
  }
  try {
    const entries = await api(`/api/events?${query}`, { signal: ask.signal });
    $("log-entries").append(...entries.map(drawEntry));
    if (!before) pushed.forEach(addOnTop);
    older.hidden = entries.length < PAGE;
    older.onclick = () => load(entries.at(-1).id);
    showStatus();
  } catch (error) {
    if (!ask.signal.aborted) setText($("log-status"), "events.failed", { reason: reasonOf(error) });
  } finally {
    if (asking === ask) asking = null;
  }
}

export function showLog(id) {
  pc = id;
  showView("log");
  showPcs();
  load();
}

export function setupLog() {
  $("log-pc").onchange = () => {
    pc = $("log-pc").value;
    replaceLog(pc);
    load();
  };
  addEventListener(EVENT_LOGGED, ({ detail: entry }) => {
    if (!isShown()) return;
    if (asking && !$("log-entries").children.length) pushed.push(entry);
    else addOnTop(entry);
  });
}
