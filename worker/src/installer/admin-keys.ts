// ADMIN_KEY holds the SSH public keys every new PC trusts, one per line; blank lines are skipped.
export const adminKeys = (secret = ""): string[] =>
  secret.split("\n").map((line) => line.trim()).filter(Boolean);
