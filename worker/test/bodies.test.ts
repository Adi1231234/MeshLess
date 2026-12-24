// A body that is JSON but not an object (null, a number, a list) is a request without fields:
// a 400 that says which field is missing, never an exception.
import { beforeAll, expect, it } from "vitest";
import { fromSite, signedIn } from "./lib/access";

let token = "";
beforeAll(async () => { token = await signedIn(); });

it.each(["null", "7", "[]", "\"pc\""])("answers 400 to the body %s", async (body) => {
  const reply = await fromSite(token, "/api/devices?id=pc-1", { method: "PATCH", body });
  expect(reply.status).toBe(400);
  expect(await reply.text()).toBe("name: 1-64 characters");
});
