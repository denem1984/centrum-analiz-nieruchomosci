import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { BACKENDS } from "../app/js/config.js";
import { hostingPolicy } from "./hosting-policy.mjs";
import { createStaticServer } from "./serve.mjs";

test("CSP ogranicza skrypty i ramki oraz zachowuje publiczne API", () => {
  const rules = Object.fromEntries(hostingPolicy().split("; ").map(rule => {
    const [key, ...sources] = rule.split(" ");
    return [key, sources];
  }));
  assert.deepEqual(rules["script-src"], ["'self'"]);
  assert.deepEqual(rules["frame-ancestors"], ["'none'"]);
  assert.ok(Object.values(BACKENDS).every(backend => rules["connect-src"].includes(backend.baseUrl)));
  assert.match(hostingPolicy(), /img-src [^;]*data: blob:/);
});

test("serwer dodaje CSP tylko do dokumentów HTML po włączeniu Report-Only", async () => {
  for (const cspReportOnly of [false, true]) {
    const server = createStaticServer({ cspReportOnly });
    server.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const origin = "http://127.0.0.1:" + server.address().port;
      const html = await fetch(origin, { method: "HEAD" });
      assert.equal(html.status, 200);
      assert.equal(html.headers.get("Content-Security-Policy-Report-Only"), cspReportOnly ? hostingPolicy() : null);
      assert.equal(html.headers.get("Content-Security-Policy"), null);
      const js = await fetch(origin + "/js/main.js", { method: "HEAD" });
      assert.equal(js.status, 200);
      assert.equal(js.headers.get("Content-Security-Policy-Report-Only"), null);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }
});
