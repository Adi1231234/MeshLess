// This computer's clipboard text, read for a paste the person asked for (never otherwise).
// Chrome asks the person's permission for it once per site, Firefox and Safari show a Paste
// button each time; refused, a note says how to allow it and nothing is pasted from it.
import { showKeysHint } from "../keyboard/hint.js";

export async function readLocalText() {
  try {
    return await navigator.clipboard.readText();
  } catch {
    showKeysHint("clipboard.denied");
    return "";
  }
}
