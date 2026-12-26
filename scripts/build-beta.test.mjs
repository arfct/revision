import assert from "node:assert/strict";
import test from "node:test";
import { prefix } from "./build-beta.mjs";

test("prefix moves root-absolute links under the base", () => {
  assert.equal(prefix('<a href="/">x</a><a href="/setup?mock=1">y</a>'), '<a href="/beta/">x</a><a href="/beta/setup?mock=1">y</a>');
  assert.equal(prefix('<script type="module" src="/site.js"></script>'), '<script type="module" src="/beta/site.js"></script>');
});

test("prefix leaves relative, fragment, protocol-relative and absolute URLs alone", () => {
  const html = '<a href="docs">a</a><a href="#top">b</a><a href="//example.com/x">c</a><a href="https://feedback.artifact.com/docs">d</a>';
  assert.equal(prefix(html), html);
});

test("prefix moves the canonical and link preview addresses, and leaves the same address in a link alone", () => {
  assert.equal(prefix('<link rel="canonical" href="https://revision.fyi/docs">'), '<link rel="canonical" href="https://revision.fyi/beta/docs">');
  assert.equal(prefix('<meta property="og:image" content="https://revision.fyi/img/card.png">'), '<meta property="og:image" content="https://revision.fyi/beta/img/card.png">');
  const link = '<a href="https://revision.fyi/docs">x</a>';
  assert.equal(prefix(link), link);
});
