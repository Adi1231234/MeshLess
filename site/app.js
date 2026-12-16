// The page: the PCs, and one PC's screen through noVNC over a direct data channel.
import RFB from "https://cdn.jsdelivr.net/npm/@novnc/novnc@1.7.0/core/rfb.js";
import { openChannel } from "./peer.js";

const hub = location.origin;
const $ = (id) => document.getElementById(id);
let token = localStorage.getItem("meshless-token");
let current = null; // {rfb, close} of the screen on show

async function api(path) {
  const reply = await fetch(hub + path, { headers: { Authorization: `Bearer ${token}` } });
  if (reply.status === 401) {
    localStorage.removeItem("meshless-token");
    token = null;
    throw new Error("unauthorized");
  }
  return reply.json();
}

function status(text) {
  $("status").textContent = text;
}

async function listDevices() {
  const devices = await api("/api/devices");
  $("devices").replaceChildren(...devices.map((device) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.textContent = device.name || device.id;
    button.disabled = !device.online;
    button.className = device.online ? "online" : "offline";
    button.onclick = () => showScreen(device);
    item.append(button);
    return item;
  }));
}

function endScreen() {
  current?.rfb.disconnect();
  current?.close();
  current = null;
}

async function showScreen(device) {
  endScreen();
  status(`מתחבר ל-${device.name}...`);
  try {
    const link = await openChannel(hub, token, device.id, "screen", () => status(`החיבור ל-${device.name} נסגר`));
    // No await between the channel opening and noVNC taking it: the server speaks first, and a
    // message that comes before noVNC listens is lost.
    const rfb = new RFB($("screen"), link.channel);
    rfb.scaleViewport = true;
    rfb.showDotCursor = true; // the picture has no mouse pointer of its own
    rfb.addEventListener("connect", () => status(device.name));
    rfb.addEventListener("disconnect", () => status(`המסך של ${device.name} נסגר`));
    current = { rfb, close: link.close };
  } catch (error) {
    status(`${device.name}: ${error.message}`);
  }
}

async function start() {
  token ??= prompt("Client token");
  if (!token) return status("צריך את ה-token כדי להמשיך");
  localStorage.setItem("meshless-token", token);
  try {
    await listDevices();
    status("בחר מחשב");
  } catch (error) {
    status(error.message);
  }
}

$("refresh").onclick = () => listDevices().catch((error) => status(error.message));
$("disconnect").onclick = () => { endScreen(); status("בחר מחשב"); };
$("cad").onclick = () => current?.rfb.sendCtrlAltDel(); // the lock screen wants it before typing
start();
