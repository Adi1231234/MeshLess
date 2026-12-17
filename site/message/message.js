// A message on a PC's screen, in a box with an OK button over whatever is open there (`message`
// on its control channel). It can close itself after some seconds, and the dialog can wait for
// it to be closed, by the person at the PC or by that timeout (Windows tells them apart not).
import "./markup.js"; // the sheet, before this looks for it
import { $ } from "../lib/dom.js";
import { openSheet } from "../tools/sheet.js";

const dialog = $("message");
let sheet = null; // the dialog's current opening (tools/sheet.js)

dialog.querySelector("form").onsubmit = async (event) => {
  event.preventDefault();
  const mine = sheet, send = $("message-send");
  const wait = $("message-wait").checked;
  const params = { text: $("message-text").value, seconds: Number($("message-seconds").value) || 0, wait };
  send.disabled = true;
  mine.say(wait ? "message.waiting" : "message.sending");
  try {
    const { answer } = await mine.call("message", params);
    mine.say(answer === "closed" ? "message.closed" : "message.sent");
  } catch (error) {
    mine.fail(error);
  } finally {
    if (mine.mine()) send.disabled = false;
  }
};
$("message-close").onclick = () => dialog.close();

export function showMessage(device) {
  $("message-send").disabled = false;
  sheet = openSheet(dialog, device, "message.title");
}
