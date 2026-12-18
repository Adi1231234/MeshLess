// Approve or reject a PC asking to join (POST /api/enroll/approve and /reject, docs/protocol.md).
// A request that shares its computer's name or its IP with another may be someone else's PC, so
// it is approved only after a plain confirm that says so; one that shares nothing is approved at
// once. The hub then pushes the requests and the PC list as they are (list/live.js).
import { clearText, setText } from "../i18n/text.js";
import { send } from "../lib/api.js";
import { ask } from "../manage/ask.js";
import { explain as explainChange } from "../manage/explain.js";
import { warningOf } from "./rows.js";

// The hub's 404 and 409 here are of the request, not of a PC.
const BY_STATUS = { 404: "join.refused.gone", 409: "join.refused.changed" };
const explain = (error) => (BY_STATUS[error.status] ? [BY_STATUS[error.status]] : explainChange(error));

const path = (answer, request) => `/api/enroll/${answer}?id=${encodeURIComponent(request.id)}`;

async function approveAtOnce(item, request) {
  const buttons = item.querySelectorAll(".join-actions .btn");
  const error = item.querySelector(".join-error");
  buttons.forEach((button) => (button.disabled = true));
  clearText(error);
  try {
    await send(path("approve", request), "POST", {});
  } catch (failure) {
    setText(error, ...explain(failure));
  } finally {
    buttons.forEach((button) => (button.disabled = false));
  }
}

function approve(item, request) {
  const warning = warningOf(request.shared);
  if (!warning) return approveAtOnce(item, request);
  return ask({
    title: ["join.confirm.title", { name: request.computer }], text: [warning], confirm: ["join.confirm.approve"],
    action: () => send(path("approve", request), "POST", { confirm: true }), explain,
  });
}

const reject = (request) => ask({
  title: ["join.rejectAsk.title", { name: request.computer }], text: ["join.rejectAsk.text"],
  confirm: ["join.rejectAsk.confirm"], danger: true, action: () => send(path("reject", request), "POST"), explain,
});

export function setupAnswer(item, request) {
  item.querySelector(".approve").onclick = () => approve(item, request);
  item.querySelector(".reject").onclick = () => reject(request);
}
