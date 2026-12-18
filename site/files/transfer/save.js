// Where downloads go. Where the browser lets the page write files (Chrome or Edge on a computer)
// the person picks where, a file or, for several, a folder, and the bytes go straight there, so a
// file of any size is never held here; in a folder each keeps its name unless one is there, as
// "report (2).pdf". Elsewhere (a phone, Firefox, Safari) each is kept until its end and handed to
// the browser's own download as one Blob.
import { freeName } from "../edit/names.js";

// A file written once its first bytes come, so one cancelled while waiting leaves nothing.
function written(open, drop = async () => {}) {
  let writing = null;
  const stream = () => (writing ??= open());
  return {
    write: async (bytes) => (await stream()).write(bytes),
    close: async () => (await stream()).close(),
    abort: async () => {
      if (!writing) return;
      await (await writing).abort(); // a picked file is left as it was before
      await drop();
    },
  };
}

function kept(name) {
  const parts = [];
  return {
    write: (bytes) => parts.push(bytes),
    close: () => {
      const link = Object.assign(document.createElement("a"), { download: name });
      link.href = URL.createObjectURL(new Blob(parts));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000); // the browser has it by then
    },
    abort: () => (parts.length = 0),
  };
}

async function intoFolder(names) {
  const folder = await showDirectoryPicker({ mode: "readwrite" });
  const held = [];
  for await (const name of folder.keys()) held.push({ name });
  return names.map((name) => {
    const free = freeName(name, held, false);
    held.push({ name: free });
    const open = async () => (await folder.getFileHandle(free, { create: true })).createWritable();
    return written(open, () => folder.removeEntry(free));
  });
}

/** Resolves with a {write, close, abort} for each of the files `names`, or null when the person
 *  closed the picker. Called in the click itself: the browser opens its picker only for one. */
export async function saveAll(names) {
  try {
    if (names.length === 1 && window.showSaveFilePicker) {
      const handle = await showSaveFilePicker({ suggestedName: names[0] });
      return [written(() => handle.createWritable())];
    }
    if (names.length > 1 && window.showDirectoryPicker) return await intoFolder(names);
  } catch (error) {
    if (error.name === "AbortError") return null;
    throw error;
  }
  return names.map(kept);
}
