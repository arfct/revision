// The Chrome Web Store package: dist/revision-extension-<version>.zip at the repo's root,
// or the path given. It holds only what Chrome loads: the manifest, icons/, src/ and build/.
//
//   npm run pack:store -- [--build <number>] [--out <file>]
//
// The store refuses a version that isn't higher than the last one, so the package's version
// is the manifest's two parts with the build number after them: 1.0.52.

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({ options: { build: { type: "string" }, out: { type: "string" } } });
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
if (values.build) {
  if (!/^\d+$/.test(values.build) || Number(values.build) > 65535) throw new Error(`--build is a whole number up to 65535, not ${values.build}`);
  manifest.version = `${manifest.version}.${values.build}`;
}
const out = resolve(values.out ?? join(root, `../dist/revision-extension-${manifest.version}.zip`));
const stage = mkdtempSync(join(tmpdir(), "revision-pack-"));
try {
  for (const name of ["icons", "src", "build"]) cpSync(join(root, name), join(stage, name), { recursive: true, filter: (path) => !path.endsWith(".DS_Store") });
  writeFileSync(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  mkdirSync(dirname(out), { recursive: true });
  rmSync(out, { force: true });
  execFileSync("zip", ["-qrX", out, "manifest.json", "icons", "src", "build"], { cwd: stage });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
console.log(out);
