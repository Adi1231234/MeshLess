// The network an IP is in, as the limits on asking to join count it. An IPv4 address counts alone.
// Of an IPv6 one only the first 48 bits count, the most one customer of a provider is given: a
// single PC has 2^64 addresses to choose from, so a limit for each would limit nothing.

/** `ip` as Cloudflare writes it (`CF-Connecting-IP`): IPv6 shortened, zeros left out at `::`. */
export function networkOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  return [...ip.split("::")[0].split(":"), "0", "0"].slice(0, 3).join(":");
}
