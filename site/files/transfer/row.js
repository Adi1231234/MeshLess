// One transfer's row in the panel: what it is, a bar, and how far it is ("4 MB of 30 MB · 2 MB/s ·
// 13 sec left", rate.js), drawn at most once a frame however often the bytes move. It is waiting,
// running, done, cancelled or failed (data-state); its button cancels it, or once over, closes it.
import { setLabel, setText } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { size, speed, timeLeft } from "../browse/format.js";
import { meter } from "./rate.js";

/** A row for `what` ([key, {name}]) of `total` bytes, its icon `icon`: {row, button,
 *  progress(bytes) (running from the first call), over(state, [key, values])}. */
export function transferRow(what, total, icon) {
  const row = $("files-transfer").content.firstElementChild.cloneNode(true);
  row.querySelector("use").setAttribute("href", `#i-${icon}`);
  const name = row.querySelector(".what");
  setText(name, ...what);
  const amount = row.querySelector(".amount");
  const bar = row.querySelector(".meter span");
  const button = row.querySelector("button");
  setLabel(button, "files.transfer.cancel", { name: what[1].name });
  setText(amount, "files.transfer.waiting");

  const sample = meter();
  let bytes = 0;
  let drawing = false;
  const draw = () => {
    drawing = false;
    if (row.dataset.state !== "running") return; // over meanwhile
    bar.style.inlineSize = `${total ? (100 * bytes) / total : 100}%`;
    const now = sample(performance.now(), bytes);
    const done = { done: size(bytes), total: size(total) };
    if (now.speed === null) setText(amount, "files.transfer.progress", done);
    else setText(amount, "files.transfer.rate", { ...done, speed: speed(now.speed), left: timeLeft(now.left(total)) });
  };
  const progress = (now) => {
    row.dataset.state = "running";
    bytes = now;
    if (drawing) return;
    drawing = true;
    requestAnimationFrame(draw);
  };
  const over = (state, text) => {
    row.dataset.state = state;
    if (state === "done") bar.style.inlineSize = "100%";
    setText(amount, ...text);
    setLabel(button, "files.transfer.dismiss", { name: what[1].name });
  };
  return { row, progress, over, button };
}
