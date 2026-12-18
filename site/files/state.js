// What the view is doing, on the view as data-state for the stylesheet: connecting, loading,
// ready, empty, failed (the folder could not be listed), lost (the connection ended) or broken
// (it could not start). The controls that need the connection ([data-ready]) work only while it
// is up. A note in the pane says what is the matter and offers what to do about it; it takes the
// focus when the pane had it, as the rows that had it may be gone.
import { clearText, setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";

const CONNECTED = ["loading", "ready", "empty", "failed"];
const show = (element, text) => (text ? setText(element, ...text) : clearText(element));

/** Shows `state`, and the note `note`: {icon, text: [key, values], hint, action: {label, icon, run}}. */
export function showState(state, { icon = "folder", text, hint, action } = {}) {
  const view = $("files");
  const had = $("files-pane").contains(document.activeElement);
  view.dataset.state = state;
  for (const control of view.querySelectorAll("[data-ready]")) control.disabled = !CONNECTED.includes(state);
  $("files-table").ariaBusy = String(state === "connecting" || state === "loading");
  $("files-note-icon").setAttribute("href", `#i-${icon}`);
  show($("files-status"), text);
  show($("files-hint"), hint);
  const button = $("files-note-action");
  button.hidden = !action;
  if (!action) return;
  button.querySelector("use").setAttribute("href", `#i-${action.icon}`);
  setText(button.lastChild, ...action.label);
  button.onclick = action.run;
  if (had) button.focus();
}

/** The view's state now. */
export const stateNow = () => $("files").dataset.state;

/** A note's Try again. */
export const retry = (run) => ({ label: ["files.retry"], icon: "refresh", run });
