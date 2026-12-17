// The transfers on their way, one row each in the view's panel: what goes where, how much of it is
// there, and a Cancel button. A finished or cancelled one goes after a few seconds; a failed one
// stays with the reason until it is closed. Leaving the view cancels them all.
import { setText } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { filesReason } from "../explain.js";
import { size } from "../browse/format.js";

const GONE_AFTER = 4000;
const running = new Set(); // each transfer's AbortController

function progress(row, total) {
  let bytes = 0;
  let drawing = false;
  const draw = () => {
    drawing = false;
    if (row.dataset.state) return; // over meanwhile
    row.querySelector("progress").value = total ? bytes / total : 1;
    setText(row.querySelector(".amount"), "files.transfer.progress", { done: size(bytes), total: size(total) });
  };
  draw();
  return (now) => { // drawn at most once a frame, however often the bytes move
    bytes = now;
    if (drawing) return;
    drawing = true;
    requestAnimationFrame(draw);
  };
}

function finish(row, text, stays) {
  row.querySelector("progress").remove();
  row.dataset.state = stays ? "failed" : "done";
  setText(row.querySelector(".amount"), ...text);
  const button = row.querySelector("button");
  setText(button.querySelector(".label"), "files.transfer.dismiss");
  button.onclick = () => row.remove();
  if (!stays) setTimeout(() => row.remove(), GONE_AFTER);
}

/** Shows a transfer called `what` ([key, values]) of `total` bytes while `work(signal,
 *  onProgress)` runs; resolves true once it has succeeded. */
export async function track(what, total, work) {
  const row = $("files-transfer").content.firstElementChild.cloneNode(true);
  setText(row.querySelector(".what"), ...what);
  const stop = new AbortController();
  const button = row.querySelector("button");
  setText(button.querySelector(".label"), "files.transfer.cancel");
  button.onclick = () => stop.abort();
  $("files-transfers").append(row);
  running.add(stop);
  try {
    await work(stop.signal, progress(row, total));
    finish(row, ["files.transfer.done"], false);
    return true;
  } catch (error) {
    if (stop.signal.aborted) finish(row, ["files.transfer.cancelled"], false);
    else finish(row, ["files.transfer.failed", { reason: filesReason(error) }], true);
    return false;
  } finally {
    running.delete(stop);
  }
}

/** Cancels every transfer, and clears the panel of the ones over. */
export function cancelAll() {
  running.forEach((stop) => stop.abort());
  $("files-transfers").replaceChildren();
}
