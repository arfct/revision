import assert from "node:assert/strict";
import test from "node:test";
import worker from "../beta/worker.js";

const env = { ASSETS: { fetch: async (request) => new Response(new URL(request.url).pathname) } };
const get = (path) => worker.fetch(new Request(`https://revision.fyi${path}`), env);

test("a path outside /beta redirects to the same path under it", async () => {
  for (const [from, to] of [["/", "/beta/"], ["/?a=1", "/beta/?a=1"], ["/docs", "/beta/docs"], ["/betamax", "/beta/betamax"], ["//example.com/x", "/beta//example.com/x"]]) {
    const res = await get(from);
    assert.equal(res.status, 302, from);
    assert.equal(res.headers.get("Location"), `https://revision.fyi${to}`);
  }
});

test("a path under /beta is served, not redirected", async () => {
  for (const [path, asset] of [["/beta", "/beta"], ["/beta/", "/beta/"], ["/beta/docs", "/beta/docs"], ["/beta/r/some-id", "/beta/r/"]]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.equal(await res.text(), asset);
  }
});
