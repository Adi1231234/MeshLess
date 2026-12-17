// One direct WebRTC connection from this browser to a PC, introduced by the hub, carrying one
// data channel by its label ("screen" here; docs/protocol.md lists them). The same messages as
// pipe/internal/forward.
import { TextError } from "../i18n/text.js";
import { api } from "../lib/api.js";

const CONNECT_MS = 20000;

function hubSocket() {
  const ws = new WebSocket(new URL("/ws/client", location.origin.replace(/^http/, "ws")));
  return new Promise((resolve, reject) => {
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new TextError("error.hubRefused"));
  });
}

// Resolves with {channel, close} once the channel to `target` on `device` is open.
export async function openChannel(device, target, onEnd) {
  const ice = await api("/api/ice");
  const ws = await hubSocket();
  const to = `device:${device}`;
  const session = crypto.randomUUID();
  const send = (message) => ws.send(JSON.stringify({ to, session, ...message }));
  const pc = new RTCPeerConnection({ iceServers: ice });
  // Candidates wait until the offer is out: the PC cannot use one before its description.
  const held = [];
  let offered = false;
  pc.onicecandidate = ({ candidate }) => {
    if (!candidate) return;
    const message = { type: "candidate", candidate: candidate.toJSON() };
    offered ? send(message) : held.push(message);
  };
  const channel = pc.createDataChannel(target);
  channel.binaryType = "arraybuffer";
  await pc.setLocalDescription(await pc.createOffer());
  send({ type: "offer", sdp: pc.localDescription, ice });
  offered = true;
  held.forEach(send);
  let timer;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new TextError("error.noPath")), CONNECT_MS);
      channel.onopen = resolve;
      // The hub went away (a deploy, a dropped network) before the path was up: no answer is coming.
      ws.onclose = () => reject(new TextError("error.hubLost"));
      ws.onmessage = ({ data }) => {
        const m = JSON.parse(data);
        if (m.type === "answer") pc.setRemoteDescription(m.sdp).catch(reject);
        // One candidate this browser cannot use leaves the others, so it is only logged.
        else if (m.type === "candidate" && m.candidate) pc.addIceCandidate(m.candidate).catch(console.warn);
        else if (m.type === "error") reject(m.error === "unreachable" ? new TextError("error.unreachable") : new Error(m.error));
      };
    });
  } catch (error) {
    pc.close();
    throw error;
  } finally {
    clearTimeout(timer);
    ws.close(); // the hub is needed only until the path is up
  }
  pc.onconnectionstatechange = () => ["failed", "closed"].includes(pc.connectionState) && onEnd();
  return { channel, close: () => pc.close() };
}
