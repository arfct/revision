// The Chrome Web Store package: dist/revision-extension-<version>.zip at the repo's root,
// or the path given. It holds only what Chrome loads: the manifest, icons/, src/ and build/.
//
//   npm run pack:store -- [--build <number>] [--out <file>]
//
// The store refuses a version that isn't higher than the last one, so the package's version
// is the manifest's two parts with the build number after them: 1.0.52.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CONTENTS, stage } from "./stage.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({ options: { build: { type: "string" }, out: { type: "string" } } });
const dir = mkdtempSync(join(tmpdir(), "revision-pack-"));
let out;
try {
  const version = stage(dir, { build: values.build });
  out = resolve(values.out ?? join(root, `../dist/revision-extension-${version}.zip`));
  mkdirSync(dirname(out), { recursive: true });
  rmSync(out, { force: true });
  execFileSync("zip", ["-qrX", out, ...CONTENTS], { cwd: dir });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(out);
