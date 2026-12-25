// Approve or reject a PC asking to join (POST /api/enroll/approve and /reject, docs/protocol.md).
// Approving asks for its name, showing the permanent id the hub would make of it and whom it could
// be mistaken for (naming.js); the hub gives that id or refuses. The hub then pushes the requests
// and the PC list as they are (list/live.js).
import { setText } from "../i18n/text.js";
import { api, send } from "../lib/api.js";
import { ask } from "../manage/ask.js";
import { explain as explainChange } from "../manage/explain.js";
import { namingLines } from "./naming.js";

// The hub's 404 and 409 here are of the request, not of a PC.
const BY_STATUS = { 404: "join.refused.gone", 409: "join.refused.changed" };
const explain = (error) => (BY_STATUS[error.status] ? [BY_STATUS[error.status]] : explainChange(error));

const path = (answer, request) => `/api/enroll/${answer}?id=${encodeURIComponent(request.id)}`;

function line({ key, values, warn = false }) {
  const p = document.createElement("p");
  p.classList.toggle("warn", warn);
  setText(p, key, values);
  return p;
}

function idLine(id) {
  const code = Object.assign(document.createElement("code"), { dir: "ltr", textContent: id });
  return [line({ key: "join.naming.id" }), code];
}

/** What approving under `name` would do, as the hub says it (ask.js shows it). */
async function check(request, name, signal) {
  const naming = await api(`${path("name", request)}&name=${encodeURIComponent(name)}`, { signal });
  const { lines, confirm } = namingLines(naming, request.computer);
  return {
    note: [...idLine(naming.id), ...lines.map(line)],
    confirm: [confirm ? "join.confirm.approve" : "join.approve"],
    body: { name, deviceId: naming.id, confirm },
  };
}

const approve = (request) => ask({
  title: ["join.confirm.title", { name: request.computer }], text: ["join.naming.text"], value: request.computer,
  confirm: ["join.approve"], retry: ["join.naming.retry"], check: (name, signal) => check(request, name, signal),
  action: (_, { body }) => send(path("approve", request), "POST", body), explain,
});

const reject = (request) => ask({
  title: ["join.rejectAsk.title", { name: request.computer }], text: ["join.rejectAsk.text"],
  confirm: ["join.rejectAsk.confirm"], danger: true, action: () => send(path("reject", request), "POST"), explain,
});

export function setupAnswer(item, request) {
  item.querySelector(".approve").onclick = () => approve(request);
  item.querySelector(".reject").onclick = () => reject(request);
}
