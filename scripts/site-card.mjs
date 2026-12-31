// Renders site/img/card.png, the 1200 x 630 picture a shared link shows, from the
// hero wordmark in site/index.html and site/site.css. Run it after either changes:
//   node scripts/site-card.mjs
// Needs Google Chrome; CHROME names another binary.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(root, "site");
const out = path.join(site, "img", "card.png");
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const home = readFileSync(path.join(site, "index.html"), "utf8");
const block = (pattern, what) => {
  const found = home.match(pattern);
  if (!found) throw new Error(`site/index.html has no ${what}`);
  return found[0];
};
const word = block(/<!-- hero:start -->[\s\S]*<!-- hero:end -->/, "hero block");
const strata = block(/<div class="strata"[\s\S]*?<\/div><\/div>/, "run of drafts");
const tagline = block(/<p class="tagline">[^<]*<\/p>/, "tagline");

// The word holds at weight 900: a still has no pass. Labels are larger than on the page because a card is shown small.
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="${pathToFileURL(site)}/">
<link rel="stylesheet" href="site.css"><style>
html, body { width: 1200px; height: 630px; overflow: hidden; }
.hero { margin: 0; border: 0; width: 1200px; height: 630px; --pad: 56px; --fs: 192px; }
.tol i u { animation: none; }
.extrude { padding-top: 84px; }
.extrude .noz { top: -40px; }
.extrude .noz::after { font-size: 17px; padding: 8px 10px 6px; }
.hero .tagline { font-size: 72px; margin-top: 26px; }
.strata { position: absolute; left: 0; right: 0; bottom: 0; margin: 0; font-size: 17px; }
</style></head><body><section class="hero"><div class="extrude"><span class="w tol">${word}</span></div>${tagline}${strata}</section></body></html>`;

const work = mkdtempSync(path.join(tmpdir(), "revision-card-"));
try {
  const page = path.join(work, "card.html");
  writeFileSync(page, html);
  execFileSync(chrome, [
    "--headless=new", "--hide-scrollbars", "--allow-file-access-from-files", "--force-device-scale-factor=1",
    "--window-size=1200,630", "--virtual-time-budget=4000", `--user-data-dir=${path.join(work, "profile")}`,
    `--screenshot=${out}`, pathToFileURL(page).href,
  ], { stdio: "ignore", timeout: 60_000 });
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
const png = readFileSync(out);
console.log(`Wrote ${path.relative(root, out)}: ${png.readUInt32BE(16)} x ${png.readUInt32BE(20)}, ${png.length} bytes.`);

// Chat apps keep a card by its address, so the address changes with the picture.
const version = createHash("sha256").update(png).digest("hex").slice(0, 8);
for (const file of [...readdirSync(site).filter((name) => name.endsWith(".html")), "r/index.html"]) {
  const page = path.join(site, file), before = readFileSync(page, "utf8");
  const after = before.replace(/(\/img\/card\.png)(\?v=[0-9a-f]+)?"/g, `$1?v=${version}"`);
  if (after !== before) writeFileSync(page, after);
}
