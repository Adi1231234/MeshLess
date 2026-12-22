// What a copy of the devices (tools/backup) says of each: enough for the same PC to connect again.
import { fromBase64url, toBase64url } from "../enroll/sign";
import { cleanName } from "../manage/names";
import type { Device } from "../registry";

export type Kept = Pick<Device, "id" | "name" | "public_key" | "state" | "state_at">;

const KEY_BYTES = 32;

/** A device key in the one spelling the hub keeps. */
function isKey(value: unknown): value is string {
  const raw = typeof value === "string" ? fromBase64url(value) : null;
  return raw?.length === KEY_BYTES && toBase64url(raw) === value;
}

const isTime = (value: unknown): value is number => Number.isSafeInteger(value);

/** One device of a copy; null when anything in it is not as the hub writes it. A removal that was
 *  still waiting is dropped: an old copy must not uninstall a PC the moment it connects. */
function readKept(value: unknown): Kept | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, name, public_key, state, state_at } = value as Record<string, unknown>;
  if (typeof id !== "string" || !/^[\w.-]{1,64}$/.test(id)) return null;
  if (typeof name !== "string" || cleanName(name) !== name) return null;
  if (state === "uninstalled") return public_key === null && isTime(state_at) ? { id, name, public_key, state, state_at } : null;
  if (state !== null && state !== "removing") return null;
  return isKey(public_key) ? { id, name, public_key, state: null, state_at: null } : null;
}

/** The devices of a copy, or null when there are none or any of them cannot be read. */
export function readCopy(devices: unknown): Kept[] | null {
  if (!Array.isArray(devices) || devices.length === 0) return null;
  const kept = devices.map(readKept);
  return kept.every((device) => device !== null) ? kept : null;
}
