// Where a download goes. Where the browser lets the page write a file (showSaveFilePicker, on a
// computer's Chrome or Edge) the person picks it and the bytes go straight there, so a file of
// any size is never held here. Elsewhere (a phone, Firefox, Safari) they are kept until the end
// and handed to the browser's own download as one Blob.

function picked(handle) {
  const writing = handle.createWritable();
  return {
    write: async (bytes) => (await writing).write(bytes),
    close: async () => (await writing).close(),
    abort: async () => (await writing).abort(), // the file is left as it was before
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

/** Resolves with {write, close, abort} for a file named `name`, or null when the person closed
 *  the picker. Called in the click itself: the browser opens its picker only for one. */
export async function saveTo(name) {
  if (!window.showSaveFilePicker) return kept(name);
  try {
    return picked(await showSaveFilePicker({ suggestedName: name }));
  } catch (error) {
    if (error.name === "AbortError") return null;
    throw error;
  }
}
