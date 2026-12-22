import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { BACKENDS } from "../app/js/config.js";
import { hostingPolicy, readCspMode } from "./hosting-policy.mjs";
import { createStaticServer } from "./serve.mjs";

function directives(options) {
  return Object.fromEntries(hostingPolicy(options).split("; ").map(rule => {
    const [key, ...sources] = rule.split(" ");
    return [key, sources];
  }));
}

test("CSP ogranicza skrypty, ramki i obrazy, zachowuje dynamiczny WMS jako fetch", () => {
  const rules = directives();
  assert.deepEqual(rules["script-src"], ["'self'"]);
  assert.deepEqual(rules["frame-ancestors"], ["'none'"]);
  assert.deepEqual(rules["frame-src"], ["'self'", "https://serwis.wrosip.pl"]);
  assert.ok(rules["img-src"].includes("https://serwis.wrosip.pl"));
  assert.ok(rules["img-src"].includes(BACKENDS.Dzialki.baseUrl), "obrazy miejskich map własności");
  assert.ok(Object.values(BACKENDS).every(backend => rules["connect-src"].includes(backend.baseUrl)));
  assert.ok(rules["connect-src"].includes("https:"));
  assert.ok(!directives({ municipalHttps: false })["connect-src"].includes("https:"));
  assert.ok(!rules["img-src"].includes("https:"));
  for (const host of ["data:", "blob:", "https://mapy.geoportal.gov.pl", "https://*.tile.openstreetmap.org"]) {
    assert.ok(rules["img-src"].includes(host));
  }
});

test("CLI wybiera pojedynczy tryb i domyślnie pomija CSP", () => {
  assert.equal(readCspMode([]), null);
  assert.equal(readCspMode(["--port", "8188", "--csp-report-only"]), "report-only");
  assert.equal(readCspMode(["--csp-enforce"]), "enforce");
  assert.throws(() => readCspMode(["--csp-enforce", "--csp-report-only"]), /tylko jeden/);
});

test("serwer oddaje właściwe nagłówki CSP tylko dla HTML i rozróżnia polityki cache", async () => {
  for (const cspMode of [null, "report-only", "enforce"]) {
    const server = createStaticServer({ cspMode });
    server.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const origin = "http://127.0.0.1:" + server.address().port;
      const paths = ["/", "/index.html", "/js/main.js", "/data/gminy/bdl.json",
        "/vendor/dzialki/leaflet-1.9.4/leaflet.css", "/vendor/dzialki/pdf/jspdf.umd.min.js"];
      const responses = await Promise.all(paths.map(path => fetch(origin + path, { method: "HEAD" })));
      for (const [index, response] of responses.entries()) {
        const html = index < 2;
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("Content-Security-Policy-Report-Only"), html && cspMode === "report-only" ? hostingPolicy() : null);
        assert.equal(response.headers.get("Content-Security-Policy"), html && cspMode === "enforce" ? hostingPolicy() : null);
        assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
        assert.equal(response.headers.get("X-Frame-Options"), cspMode ? "DENY" : null);
        assert.equal(response.headers.get("Referrer-Policy"), cspMode ? "strict-origin-when-cross-origin" : null);
        assert.equal(response.headers.get("Permissions-Policy"), cspMode ? "camera=(), microphone=(), geolocation=()" : null);
      }
      assert.deepEqual(responses.map(response => response.headers.get("Cache-Control")), cspMode
        ? ["no-cache", "no-cache", null, "public, max-age=3600, must-revalidate",
          "public, max-age=31536000, immutable", "public, max-age=604800, must-revalidate"] : paths.map(() => null));
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }
});
