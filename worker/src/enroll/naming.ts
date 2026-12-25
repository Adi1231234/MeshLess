// What approving a PC that asks to join would make of a name: the id it gets for ever, and which
// PCs it could be mistaken for. The approval and the site's preview of it (GET /api/enroll/name)
// both read this, so the site shows exactly what the hub will do.
import { baseId, cleanName, freeId, hasLatin } from "../manage/names";
import type { Device, Registry } from "../registry";
import { sharedOf, type Shared } from "./listed";
import type { JoinRequest } from "./requests";

/** A PC on the hub with the name given ("name") or with the asking PC's Windows name ("computer"). */
export type Existing = { id: string; name: string; same: "name" | "computer" };
export type Naming = {
  name: string; id: string;
  /** The name has no Latin letter to make an id of, so the id says nothing of it ("pc-2"). */
  generic: boolean;
  /** The id the name asks for is, or was, another PC's, so a number was added to it. */
  numbered: boolean;
  shared: Shared[]; existing: Existing[];
};

/** Null when the name is not a valid one. Without a `name` the PC's Windows name is its name. */
export function namingOf(asked: JoinRequest, name: unknown, all: JoinRequest[], devices: Registry): Naming | null {
  const clean = cleanName(name ?? asked.computer);
  if (clean === null) return null;
  const id = freeId(clean, (taken) => devices.get(taken) !== undefined || devices.isRetired(taken, asked.key));
  return {
    name: clean, id, generic: !hasLatin(clean), numbered: id !== baseId(clean),
    shared: sharedOf(asked, all), existing: existingOf(clean, asked.computer, devices.all()),
  };
}

function existingOf(name: string, computer: string, devices: Device[]): Existing[] {
  return devices.flatMap((device) => {
    const same = goesBy(device, name) ? "name" : goesBy(device, computer) ? "computer" : null;
    return same ? [{ id: device.id, name: device.name, same } as const] : [];
  });
}

/** Whether the PC is known by `name`, case aside: as its name, its Windows name or its id. */
function goesBy(device: Device, name: string): boolean {
  const is = (own: string | null) => own?.toLowerCase() === name.toLowerCase();
  return is(device.name) || is(device.computer) || (hasLatin(name) && device.id === baseId(name));
}
