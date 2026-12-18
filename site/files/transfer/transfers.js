// The transfers panel: one row (row.js) for each file or folder on its way, which stays once over,
// done or not, until it is closed or the finished ones are cleared, so what happened can be seen.
// Its header says how many are left and folds it away. Leaving the view cancels them all.
import { setText } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { filesReason } from "../explain.js";
import { transferRow } from "./row.js";

const panel = $("files-transfers");
const list = $("files-transfers-list");
const fold = $("files-transfers-fold");
const running = new Set(); // each transfer's AbortController

const isOver = (row) => !["waiting", "running"].includes(row.dataset.state);

function update() {
  const rows = [...list.children];
  const left = rows.filter((row) => !isOver(row)).length;
  panel.hidden = !rows.length;
  setText($("files-transfers-left"), "files.transfer.left", { count: left });
  $("files-transfers-clear").hidden = rows.length === left;
}

// Rows taken away keep the focus in the panel if what they took had it (`had`), on `next`'s button
// or else the fold; with the panel gone it goes back to the folder.
function removeRows(rows, had, next) {
  rows.forEach((row) => row.remove());
  update();
  if (!had) return;
  if (!panel.hidden) return (next?.isConnected ? next.querySelector("button") : fold).focus();
  ($("files-entries").querySelector('tr[tabindex="0"]') ?? $("files-upload")).focus();
}

function setFolded(folded) {
  panel.toggleAttribute("data-folded", folded);
  fold.setAttribute("aria-expanded", !folded);
}

/** A transfer called `what` ([key, {name}]) of `total` bytes, waiting in the panel: {signal,
 *  run(work)}; `run` starts `work(signal, onProgress)` and resolves true once it has succeeded. */
export function queue(what, total, icon) {
  const stop = new AbortController();
  const { row, progress, over, button } = transferRow(what, total, icon);
  const end = (state, text) => {
    over(state, text);
    running.delete(stop);
    button.onclick = () => removeRows([row], row.contains(document.activeElement), row.nextElementSibling ?? row.previousElementSibling);
    update();
  };
  button.onclick = () => stop.abort();
  stop.signal.onabort = () => row.dataset.state === "waiting" && end("cancelled", ["files.transfer.cancelled"]);
  list.append(row);
  running.add(stop);
  setFolded(false);
  update();
  const run = async (work) => {
    if (stop.signal.aborted) return false;
    progress(0);
    try {
      await work(stop.signal, progress);
      end("done", ["files.transfer.done"]);
      return true;
    } catch (error) {
      if (stop.signal.aborted) end("cancelled", ["files.transfer.cancelled"]);
      else end("failed", ["files.transfer.failed", { reason: filesReason(error) }]);
      return false;
    }
  };
  return { signal: stop.signal, run };
}

/** Cancels every transfer, and empties the panel. */
export function cancelAll() {
  running.forEach((stop) => stop.abort());
  list.replaceChildren();
  update();
}

$("files-transfers-clear").onclick = () => {
  const had = $("files-transfers-clear") === document.activeElement; // it goes with them
  removeRows([...list.children].filter(isOver), had);
};
fold.onclick = () => setFolded(!panel.hasAttribute("data-folded"));

// The list keeps room at its end as tall as the panel, so its last rows scroll out from under it.
const room = () => $("files").style.setProperty("--transfers-room", `${panel.offsetHeight}px`);
new ResizeObserver(room).observe(panel);
