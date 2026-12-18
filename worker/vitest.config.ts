// The hub's tests run inside the Workers runtime (Miniflare), with its Durable Object and SQLite,
// through Cloudflare's Vitest plugin. Secrets are test values.
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig, type Plugin } from "vitest/config";

// wrangler bundles the install scripts as text ("rules" in wrangler.jsonc); Vite needs telling.
const ps1AsText: Plugin = {
  name: "ps1-as-text",
  transform: (code, id) => (id.endsWith(".ps1") ? `export default ${JSON.stringify(code)};` : undefined),
};

export default defineConfig({
  plugins: [
    ps1AsText,
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          CLIENT_TOKEN: "test-client-token",
          DEVICE_HUB: "https://hub.example.workers.dev",
          ADMIN_KEY: "ssh-ed25519 AAAAtest operator",
          // The tests choose the installer themselves, whatever the deploy hands out: "code" here,
          // "approval" passed by the tests of that mode.
          INSTALLER: "code",
        },
      },
    }),
  ],
});
