// Every page that can be shared carries the tags a link preview is built from.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../site/${file}`, import.meta.url));
const ORIGIN = "https://revision.fyi";
// scripts/site-card.mjs writes this, so a chat app fetches the card again when it changes.
const CARD = `${ORIGIN}/img/card.png?v=${createHash("sha256").update(read("img/card.png")).digest("hex").slice(0, 8)}`;
const PAGES = { "index.html": "/", "setup.html": "/setup", "docs.html": "/docs", "agents.html": "/agents", "download.html": "/download", "privacy.html": "/privacy", "support.html": "/support" };

for (const file of [...Object.keys(PAGES), "r/index.html"]) {
  test(`${file} has link preview tags that match its title and description`, () => {
    const html = read(file).toString("utf8");
    const meta = (name) => html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`))?.[1];
    assert.equal(meta("og:title"), html.match(/<title>([^<]*)<\/title>/)?.[1]);
    assert.ok(meta("description"));
    assert.equal(meta("og:description"), meta("description"));
    assert.equal(meta("og:site_name"), "Revision");
    assert.equal(meta("og:image"), CARD);
    assert.ok(meta("og:image:alt"));
    assert.equal(meta("twitter:card"), "summary_large_image");
    // A status page has one file for every id, so it names no address of its own.
    const address = PAGES[file] && ORIGIN + PAGES[file];
    assert.equal(meta("og:url"), address);
    assert.equal(html.match(/<link rel="canonical" href="([^"]*)">/)?.[1], address);
  });
}

test("the card is the size the tags say", () => {
  const png = read("img/card.png");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});
