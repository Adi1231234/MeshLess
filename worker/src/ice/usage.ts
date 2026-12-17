// The relay's billed use (bytes TURN sent to peers) since a date, from Cloudflare's GraphQL
// analytics API. null when it cannot be read.

export interface UsageEnv {
  TURN_ACCOUNT_ID?: string;
  TURN_USAGE_TOKEN?: string; // an API token with Account Analytics Read
}

const QUERY = `query($account: string!, $since: Date!) { viewer { accounts(filter: { accountTag: $account }) {
  callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $since }) { sum { egressBytes } } } } }`;

type Body = { data?: { viewer?: { accounts?: { callsTurnUsageAdaptiveGroups: { sum: { egressBytes: number } }[] }[] } }; errors?: unknown[] | null };

export async function turnEgressSince(env: UsageEnv, since: string): Promise<number | null> {
  if (!env.TURN_ACCOUNT_ID || !env.TURN_USAGE_TOKEN) return null;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.TURN_USAGE_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: QUERY, variables: { account: env.TURN_ACCOUNT_ID, since } }),
  }).catch(() => null);
  const body = response?.ok ? ((await response.json().catch(() => null)) as Body | null) : null;
  const groups = body?.data?.viewer?.accounts?.[0]?.callsTurnUsageAdaptiveGroups;
  if (!groups || body?.errors?.length) return null;
  return groups.reduce((sum, group) => sum + group.sum.egressBytes, 0);
}
