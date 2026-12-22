// A copy of the hub's devices, as tools/backup writes it. The hub checks each device itself
// (worker/src/restore/copy.ts); here only what the page shows of it is read.

/** The copy in `text`: when it was taken (ms) and its devices; null when it is not one. */
export function readCopy(text) {
  let copy;
  try {
    copy = JSON.parse(text);
  } catch {
    return null;
  }
  const takenAt = Date.parse(copy?.taken_at);
  const devices = copy?.devices;
  const named = Array.isArray(devices) && devices.length > 0 && devices.every((device) => typeof device?.name === "string");
  return named && !Number.isNaN(takenAt) ? { takenAt, devices } : null;
}

/** The names of `devices`, only those with one of `ids` when given, as one line. */
export const namesOf = (devices, ids) =>
  devices.filter(({ id }) => !ids || ids.includes(id)).map(({ name }) => name).join(", ");
