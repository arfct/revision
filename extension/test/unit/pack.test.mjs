import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const extension = join(dirname(fileURLToPath(import.meta.url)), "../..");
const pack = (/** @type {string[]} */ ...args) => execFileSync("node", [join(extension, "scripts/pack.mjs"), ...args], { stdio: "pipe" });

test("the store package holds every file the manifest names, and nothing else of the repo's", () => {
  const dir = mkdtempSync(join(tmpdir(), "revision-pack-test-"));
  try {
    const out = join(dir, "a.zip");
    pack("--build", "52", "--out", out);
    const files = execFileSync("unzip", ["-Z1", out], { encoding: "utf8" }).trim().split("\n");
    const manifest = JSON.parse(execFileSync("unzip", ["-p", out, "manifest.json"], { encoding: "utf8" }));
    const source = JSON.parse(readFileSync(join(extension, "manifest.json"), "utf8"));
    assert.equal(manifest.version, `${source.version}.52`);
    for (const file of [manifest.background.service_worker, manifest.options_ui.page, ...Object.values(manifest.icons), "build/overlay.js", "build/recorder.js"]) assert.ok(files.includes(file), file);
    assert.deepEqual([...new Set(files.map((file) => file.split("/")[0]))].sort(), ["build", "icons", "manifest.json", "src"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the Mac's copy has the store's ID, and the store package has no key", () => {
  const dir = mkdtempSync(join(tmpdir(), "revision-pack-test-"));
  try {
    execFileSync("node", [join(extension, "scripts/stage.mjs"), "--build", "52", "--out", join(dir, "stage")]);
    const { key, version } = JSON.parse(readFileSync(join(dir, "stage/manifest.json"), "utf8"));
    const hash = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32);
    assert.equal(hash.replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16))), "bhkhmipagponeoimbacjnlipifnkifob");
    assert.match(version, /\.52$/);
    pack("--out", join(dir, "a.zip"));
    assert.equal(JSON.parse(execFileSync("unzip", ["-p", join(dir, "a.zip"), "manifest.json"], { encoding: "utf8" })).key, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a branch's build number is refused: the store's versions are whole numbers", () => {
  assert.throws(() => pack("--build", "52.3"));
});
