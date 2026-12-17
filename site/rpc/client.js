// JSON-RPC 2.0 calls to a PC (its "control" channel, docs/protocol.md): each call a line with an
// id of its own, each answer matched to its call by that id, in whatever order they come.
import { lineReader } from "./lines.js";

/** The PC's error: `code` 1 asks to confirm first (`data` is the plan), 2 is a failure. */
export class RpcError extends Error {
  constructor({ code, message, data }) {
    super(message);
    Object.assign(this, { code, data });
  }
}

export const CONFIRM_FIRST = 1;

/** `send` writes one line to the PC; the client's `receive` takes each message from it. */
export function rpcClient(send) {
  const waiting = new Map();
  let lastId = 0;
  let ended = null;

  const settle = (answer) => {
    const call = waiting.get(answer.id);
    if (!call) return; // an answer to no call of ours, or a notification
    waiting.delete(answer.id);
    if (answer.error) call.reject(new RpcError(answer.error));
    else call.resolve(answer.result);
  };

  return {
    receive: lineReader((line) => settle(JSON.parse(line))),
    call(method, params) {
      if (ended) return Promise.reject(ended);
      const id = ++lastId;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        try {
          send(`${JSON.stringify({ jsonrpc: "2.0", id, method, ...(params && { params }) })}\n`);
        } catch (error) {
          waiting.delete(id);
          reject(error);
        }
      });
    },
    /** The channel closed: every call still waiting, and any made later, fails with `error`. */
    end(error) {
      ended ??= error;
      for (const call of waiting.values()) call.reject(ended);
      waiting.clear();
    },
  };
}
