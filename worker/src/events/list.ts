// GET /api/events?id=<id>&before=<entry id>&limit=<n>: the log, newest first (docs/protocol.md).
import { reply } from "../reply";
import { type EventLog, MAX_LIST } from "./log";

/** A whole number from 1 up, or null when the parameter is absent; NaN when it is not one. */
function count(value: string | null): number | null {
  if (value === null) return null;
  return /^[1-9]\d{0,14}$/.test(value) ? Number(value) : Number.NaN;
}

export function listEvents(log: EventLog, url: URL): Response {
  const before = count(url.searchParams.get("before"));
  const limit = count(url.searchParams.get("limit"));
  if (Number.isNaN(before)) return reply.badRequest("before: an entry's id");
  if (Number.isNaN(limit) || (limit ?? 0) > MAX_LIST) return reply.badRequest(`limit: 1 to ${MAX_LIST}`);
  return Response.json(log.list(url.searchParams.get("id") || null, before, limit ?? undefined));
}
