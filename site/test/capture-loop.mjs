// Runs the loop the home page tells and pictures each step: the real Chrome extension marks a
// sample app, the real local relay takes the report, and Claude Code picks it up and edits the
// app. Nothing is stubbed. Writes loop-*.png and loop.json to the folder named.
//   (cd extension && npm ci && npm run build)
//   SCALE=2 node site/test/capture-loop.mjs <folder> [claude command]
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOCAL_PORT, inOverlay, setUp } from "../../extension/test/e2e/harness.mjs";
import { RELAY, run } from "../../local/test/helpers.mjs";
import { call } from "../../local/lib/client.mjs";

const out = path.resolve(process.argv[2] ?? "site/test/artifacts");
const claude = process.argv[3] ?? "claude";
mkdirSync(out, { recursive: true });
// A short path: the send panel names the folder.
const dir = realpathSync(mkdtempSync("/tmp/loop-"));
const home = path.join(dir, "home");
const root = path.join(dir, "orbit");
cpSync(fileURLToPath(new URL("orbit", import.meta.url)), root, { recursive: true });
const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
git("init", "-q"); git("add", "."); git("commit", "-qm", "Draft 1");

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what, check, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(200)) { const found = await check(); if (found) return found; }
  throw new Error(`Timed out: ${what}`);
}

// The project's dev server, in the project's folder: the relay finds the project from it.
const server = path.join(dir, "serve.mjs");
writeFileSync(server, `import { createServer } from "node:http"; import { existsSync, readFileSync } from "node:fs";
const s = createServer((q, r) => { const f = "." + (q.url === "/" ? "/index.html" : q.url.split("?")[0]); existsSync(f) ? r.writeHead(200, { "Content-Type": f.endsWith(".js") ? "text/javascript" : f.endsWith(".css") ? "text/css" : "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(readFileSync(f)) : r.writeHead(404).end(); }).listen(0, "127.0.0.1", () => console.log(s.address().port));`);
const dev = spawn(process.execPath, [server], { cwd: root });
const url = `http://localhost:${Number(await new Promise((resolve) => dev.stdout.once("data", resolve)))}/`;

const env = await setUp({ hosted: false, signedIn: false });
await env.local.close();
const relay = run(["start", "--port", String(LOCAL_PORT)], { home, cwd: dir });
let agent;
try {
  await until("the relay starts", () => relay.out.includes("Files:"), 10);
  const options = await env.context.newPage();
  await options.goto(`chrome-extension://${env.extensionId}/src/options.html`);
  await options.locator("#port").fill(String(LOCAL_PORT));
  await options.getByRole("button", { name: "Turn on" }).click();
  await options.getByRole("button", { name: "Pair", exact: true }).click();
  const code = await until("a code", async () => /^\d{3}-\d{3}$/.exec((await options.locator("#pairing-code").textContent()) ?? "")?.[0], 10);
  await run(["approve", code], { home, cwd: dir }).done;
  await options.getByText("Paired with the local relay.", { exact: true }).waitFor();
  await options.close();

  // The agent waits first, as it would in a terminal beside the work.
  const config = path.join(dir, "mcp.json");
  writeFileSync(config, JSON.stringify({ mcpServers: { revision: { command: process.execPath, args: [RELAY, "mcp"], env: { REVISION_HOME: home } } } }));
  agent = spawn(claude, ["-p", "Wait for the next Revision report on this project, claim it, look at its screenshot, make the changes it asks for in the code, then reply on the report, set it to fix_proposed and release it. Keep watching until one arrives.",
    "--mcp-config", config, "--strict-mcp-config", "--permission-mode", "acceptEdits", "--allowedTools", "mcp__revision", "Read", "Edit", "Write", "Glob", "Grep", "--output-format", "json"], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  let said = "";
  agent.stdout.on("data", (chunk) => (said += chunk));
  const ended = new Promise((resolve) => agent.on("close", resolve));
  await until("the agent listens", async () => (await call(home, "c", "GET", "/local/v1/projects")).projects[0]?.listening === 1, 120);

  const page = await env.context.newPage();
  const shot = (name) => page.screenshot({ path: path.join(out, `loop-${name}.png`) });
  await page.goto(url);
  await shot("before");
  const place = async (selector) => { const b = await page.locator(selector).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; };
  const cta = await place(".cta"), blocked = await place(".card:nth-of-type(3) .tag"), card = await place(".card:nth-of-type(3)"), first = await place(".card:nth-of-type(1)");
  await env.invoke(page);
  await inOverlay(page, ".why").getByText("This page is served from").waitFor();
  const canvas = await inOverlay(page, "canvas").boundingBox();
  const on = (x, y) => [canvas.x + (x / 1280) * canvas.width, canvas.y + (y / 800) * canvas.height];
  const draw = async (points) => {
    await page.mouse.move(...on(...points[0])); await page.mouse.down();
    for (const p of points.slice(1)) await page.mouse.move(...on(...p));
    await page.mouse.up();
  };
  await inOverlay(page, '[data-tool="pen"]').click();
  // A loop round the third card, and an arrow from it to the first place.
  await draw(Array.from({ length: 45 }, (_, i) => { const a = -2.4 + (i / 41) * 2 * Math.PI, d = 1 + 0.05 * (i / 41); return [card.x + card.w * 0.54 * d * Math.cos(a), card.y + card.h * 0.60 * d * Math.sin(a)]; }));
  const y = card.y + card.h * 0.95;
  await draw(Array.from({ length: 24 }, (_, i) => { const t = i / 23; return [card.x - card.w * 0.25 + (first.x - card.x + card.w * 0.25) * t, y + 52 * Math.sin(t * Math.PI) - 8 * t]; }));
  await draw([[first.x + 26, y + 10], [first.x, y - 8], [first.x + 6, y + 24]]);
  await inOverlay(page, '[data-tool="comment"]').click();
  for (const [at, text] of [[cta, "Nothing happens when I click this."], [blocked, "Blocked since when? Show the date."]]) {
    await page.mouse.click(...on(at.x + at.w / 2 - 2, at.y)); // the right end, clear of the words
    await inOverlay(page, "#fb-note").fill(text);
    await inOverlay(page, '[data-action="save-note"]').click();
  }
  await inOverlay(page, "#fb-message").fill("Blocked projects should come first.");
  await shot("marked");
  const sent = Date.now();
  await inOverlay(page, '[data-action="send"]').click();
  await inOverlay(page, ".done-text").getByText("Sent to the local agent for orbit.").waitFor();
  await shot("sent");
  const report = await until("the agent proposes the change", async () => {
    if (agent.exitCode !== null) throw new Error(`The agent ended early.\n${said}`);
    const [r] = (await call(home, "c", "GET", "/v2/reports?product=orbit")).reports;
    return r?.status === "fix_proposed" && r;
  }, 900);
  const seconds = Math.round((Date.now() - sent) / 1000);
  await ended;
  const after = await env.context.newPage();
  await after.goto(url);
  await after.screenshot({ path: path.join(out, "loop-after.png") });
  const full = await call(home, "c", "GET", `/v2/reports/${report.id}`);
  writeFileSync(path.join(out, "loop.json"), JSON.stringify({ seconds, date: new Date(sent).toISOString(), diff: git("diff"), status: git("status", "--short"), report: full, agent: JSON.parse(said) }, null, 2));
  await after.getByRole("button", { name: "New project" }).first().click({ timeout: 5000 });
  await after.waitForTimeout(400);
  await after.screenshot({ path: path.join(out, "loop-after-click.png") });
  console.log(`${seconds} s from Send to fix_proposed. Project: ${root}`);
} finally {
  agent?.kill(); relay.child.kill(); dev.kill();
  await env.context.close(); await env.stub.close(); await env.pages.close();
}
