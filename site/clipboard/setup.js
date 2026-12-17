// Copy and paste between this computer and the PC, text in both directions (site/README.md).
import { onScreenState } from "../screen/screen.js";
import { pasteWithCtrlV } from "./ctrl-v.js";
import { copyFromPc, setupCopyFromPc } from "./from-pc.js";
import { pasteFromPhone } from "./phone.js";

export function setupClipboard(currentRfb) {
  pasteWithCtrlV(currentRfb);
  pasteFromPhone(currentRfb);
  setupCopyFromPc();
  // A screen is live once per connection, each with a noVNC of its own.
  onScreenState((state) => state === "live" && copyFromPc(currentRfb()));
}
