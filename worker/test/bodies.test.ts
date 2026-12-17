// A body that is JSON but not an object (null, a number, a list) is a request without fields:
// a 400 that says which field is missing, never an exception.
import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import { asClient, HUB } from "./lib/hub";

const send = (method: string, path: string, body: string) =>
  SELF.fetch(`${HUB}${path}`, { method, headers: asClient, body });

it.each(["null", "7", "[]", "\"pc\""])("answers 400 to the body %s", async (body) => {
  for (const [method, path] of [["POST", "/api/devices"], ["PATCH", "/api/devices?id=pc-1"], ["POST", "/api/installer"]]) {
    const reply = await send(method, path, body);
    expect(reply.status, `${method} ${path}`).toBe(400);
    expect(await reply.text()).toBe("name: 1-64 characters");
  }
});
