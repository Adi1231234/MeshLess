// Who reached which device: a client's first offer of a session is logged as a "session" entry
// with the client's actor and the channel it said it opens, and what the device later reports of
// that session (a command run, a file sent: signal/device-event.ts) is logged as done by the same
// actor.
import type { DeviceEvent } from "../signal/device-event";
import type { Signal } from "../signal/protocol";
import { DEVICE } from "../sockets";
import type { EventLog } from "./log";

const SESSION = "session";

export class Sessions {
  constructor(private log: EventLog) {}

  /** `offer` was passed on to its device, from a client opened by `actor`. */
  offered(offer: Signal, actor: string | null): void {
    if (offer.session && this.log.ofSession(offer.session, SESSION)) return;
    this.log.record({
      device: offer.to.slice(DEVICE.length), type: SESSION, actor, session: offer.session,
      detail: offer.channel === undefined ? null : { channel: offer.channel },
    });
  }

  reported(device: string, { event, session, detail }: DeviceEvent): void {
    const actor = session === null ? null : (this.log.ofSession(session, SESSION)?.actor ?? null);
    this.log.record({ device, type: `device.${event}`, actor, session, detail });
  }
}
