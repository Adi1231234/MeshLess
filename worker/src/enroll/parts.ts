// The hub's parts for devices with their own keys and PCs asking to join, built together because
// they share the hub's storage and its sockets.
import type { EventLog } from "../events/log";
import type { Registry } from "../registry";
import type { Sockets } from "../sockets";
import type { Watchers } from "../watch/watch";
import { Enrollment } from "./enrollment";
import { Nonces } from "./nonces";
import { RegisterKey } from "./register-key";
import { Requests } from "./requests";
import { SignIn } from "./sign-in";
import { Waiting } from "./waiting";

export function enrollParts(ctx: DurableObjectState, devices: Registry, sockets: Sockets, log: EventLog,
  watchers: Watchers) {
  const nonces = new Nonces(ctx);
  const requests = new Requests(ctx.storage.sql);
  const signIn = new SignIn(devices, nonces);
  const waiting = new Waiting(ctx, requests, sockets, log, watchers);
  return {
    signIn, waiting,
    enrollment: new Enrollment({ devices, requests, sockets, log, nonces, signIn, waiting }),
    registerKey: new RegisterKey(devices, sockets, log),
  };
}
