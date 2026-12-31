import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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

test("a branch's build number is refused: the store's versions are whole numbers", () => {
  assert.throws(() => pack("--build", "52.3"));
});
