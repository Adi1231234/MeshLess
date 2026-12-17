// One direct WebRTC connection from this browser to a PC, introduced by the hub, carrying one
// data channel to a target on that PC ("screen", "tcp:<port>"). The same messages as
// pipe/internal/forward.
import { TextError } from "./i18n/text.js";

const CONNECT_MS = 20000;

function hubSocket(hub) {
  const ws = new WebSocket(`${hub.replace(/^http/, "ws")}/ws/client`);
  return new Promise((resolve, reject) => {
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new TextError("error.hubRefused"));
  });
}

// Resolves with {channel, close} once the channel to `target` on `device` is open.
export async function openChannel(hub, device, target, onEnd) {
  const ice = await (await fetch(`${hub}/api/ice`)).json();
  const ws = await hubSocket(hub);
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
  try {
    await new Promise((resolve, reject) => {
      setTimeout(() => reject(new TextError("error.noPath")), CONNECT_MS);
      channel.onopen = resolve;
      ws.onmessage = async ({ data }) => {
        if (data === "pong") return;
        const m = JSON.parse(data);
        if (m.type === "answer") await pc.setRemoteDescription(m.sdp);
        else if (m.type === "candidate" && m.candidate) await pc.addIceCandidate(m.candidate);
        else if (m.type === "error") reject(m.error === "unreachable" ? new TextError("error.unreachable") : new Error(m.error));
      };
    });
  } catch (error) {
    pc.close();
    throw error;
  } finally {
    ws.close(); // the hub is needed only until the path is up
  }
  pc.onconnectionstatechange = () => ["failed", "closed"].includes(pc.connectionState) && onEnd();
  return { channel, close: () => pc.close() };
}
