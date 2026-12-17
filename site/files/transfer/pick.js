// What to upload, as sendAll takes it ({items: [{file, path}], folders}), from the two buttons
// (files, or a folder with everything in it) or from what is dropped on the view. A dropped
// folder is read through its entries, so its empty folders come too.
import { $ } from "../../lib/dom.js";

const fromInput = (input) => ({
  items: [...input.files].map((file) => ({ file, path: file.webkitRelativePath || file.name })),
  folders: [],
});

const promised = (call) => new Promise((resolve, reject) => call(resolve, reject));

async function walk(entry, path, found) {
  if (entry.isFile) return found.items.push({ file: await promised((ok, no) => entry.file(ok, no)), path });
  found.folders.push(path);
  const reader = entry.createReader();
  for (;;) { // a folder's entries come a batch at a time, until an empty one
    const batch = await promised((ok, no) => reader.readEntries(ok, no));
    if (!batch.length) return;
    await Promise.all(batch.map((inner) => walk(inner, `${path}/${inner.name}`, found)));
  }
}

async function fromDrop(transfer) {
  // The entries are read at once: the drop's data is gone after this event.
  const entries = [...transfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return fromInput(transfer);
  const found = { items: [], folders: [] };
  await Promise.all(entries.map((entry) => walk(entry, entry.name, found)));
  return found;
}

const carriesFiles = (event) => event.dataTransfer?.types.includes("Files");

/** Calls `onPicked(promised picks)` for each pick; `canTake()` says whether a drop is welcome now. */
export function setupPickers(onPicked, canTake) {
  for (const [button, input] of [["files-upload", "files-pick"], ["files-upload-folder", "files-pick-folder"]]) {
    $(button).onclick = () => $(input).click();
    $(input).onchange = () => {
      onPicked(Promise.resolve(fromInput($(input))));
      $(input).value = ""; // so the same file picked again is a change again
    };
  }
  const view = $("files");
  const dragging = (on) => view.toggleAttribute("data-dragging", on);
  view.addEventListener("dragover", (event) => {
    if (!carriesFiles(event) || !canTake()) return;
    event.preventDefault();
    dragging(true);
  });
  view.addEventListener("dragleave", (event) => view.contains(event.relatedTarget) || dragging(false));
  view.addEventListener("drop", (event) => {
    dragging(false);
    if (!carriesFiles(event) || !canTake()) return;
    event.preventDefault();
    onPicked(fromDrop(event.dataTransfer));
  });
}
