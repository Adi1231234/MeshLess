// The relay is free up to 1,000 GB a month, then billed, and Cloudflare has no spending cap for it.
// So the hub stops handing out relay credentials at 80% of that, and fails closed: when the use
// cannot be read there is no relay. Credentials already given run out within ./turn.ts's TTL.
import { turnEgressSince, type UsageEnv } from "./usage";

export type BudgetEnv = UsageEnv;

export const STOP_AT_BYTES = 800e9;
// Today and the 30 days before it: covers any billing month, inside GraphQL's 32-day range limit.
const WINDOW_DAYS = 30;
const RECHECK_MS = 60_000;

let last: { at: number; allowed: boolean } | undefined;

export async function withinFreeAllowance(env: BudgetEnv): Promise<boolean> {
  const now = Date.now();
  if (last && now - last.at < RECHECK_MS) return last.allowed;
  const since = new Date(now - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const used = await turnEgressSince(env, since);
  last = { at: now, allowed: used !== null && used < STOP_AT_BYTES };
  return last.allowed;
}
