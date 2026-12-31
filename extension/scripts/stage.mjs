// What Chrome loads, copied into a folder: the manifest, icons/, src/ and build/. pack.mjs
// zips one for the store. Run by itself it makes the copy Revision for Mac carries, in
// stage/, which the Xcode project puts into the app:
//
//   npm run stage:mac -- [--build <number>]
//
// The Mac's copy has the store item's public key in its manifest, so Chrome gives it the
// store's ID. The store's package has no key: the store adds its own.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const CONTENTS = ["manifest.json", "icons", "src", "build"];

/**
 * Fills the empty folder `dir` and returns the version in its manifest.
 * @param {string} dir @param {{ build?: string, key?: string }} [options]
 * @returns {string}
 */
export function stage(dir, { build, key } = {}) {
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  if (build) {
    if (!/^\d+$/.test(build) || Number(build) > 65535) throw new Error(`--build is a whole number up to 65535, not ${build}`);
    manifest.version = `${manifest.version}.${build}`;
  }
  if (key) manifest.key = key;
  for (const file of ["overlay.js", "recorder.js"]) if (!existsSync(join(root, "build", file))) throw new Error(`The extension isn't built: build/${file} is missing. Run npm run build in extension/.`);
  mkdirSync(dir, { recursive: true });
  for (const name of CONTENTS.slice(1)) cpSync(join(root, name), join(dir, name), { recursive: true, filter: (path) => !path.endsWith(".DS_Store") });
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest.version;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { build: { type: "string" }, out: { type: "string" } } });
  const out = values.out ?? join(root, "stage");
  rmSync(out, { recursive: true, force: true });
  console.log(out, stage(out, { build: values.build, key: readFileSync(join(root, "store-key.txt"), "utf8").trim() }));
}
