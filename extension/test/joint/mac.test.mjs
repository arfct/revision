// Revision for Mac and the extension it carries, connected directly: the built app, its helper
// and its extension folder, and Playwright's Chromium with its own profile. No local relay runs.
// Run with: npm run test:mac. It needs Xcode, and shows the app's menu bar item for a moment.
//
// Everything is under a temporary home, so the real one's browsers and settings aren't touched.
// The app can't record the screen here, so the page's context is asked for by the app's own
// code in its test bundle (DirectTests), as after a capture.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { ARTIFACTS, LOCAL_PORT, PAGES, startPages } from "../e2e/harness.mjs";
import { startLocal } from "../stub-local.mjs";

const ID = "bhkhmipagponeoimbacjnlipifnkifob";
const project = fileURLToPath(new URL("../../../apple/FeedbackCapture", import.meta.url));
// Short: the path of the app's socket has a limit.
const home = mkdtempSync(join(tmpdir(), "r-"));
const support = join(home, "Library/Application Support");
const profile = join(support, "Chromium");
const hostManifest = join(profile, "NativeMessagingHosts/com.artifact.revision.json");
const installed = join(support, "Revision/Browser Extension");
const derived = process.env.JOINT_DERIVED_DATA ?? join(home, "Build");
const app = join(derived, "Build/Products/Debug/Revision.app");
const env = { ...process.env, CFFIXED_USER_HOME: home, REVISION_HOME: join(home, "no-relay") };
/** @type {import("playwright").BrowserContext} */
let browser;
/** @type {{ close: () => Promise<unknown> }} */
let pages;
/** @type {import("node:child_process").ChildProcess | undefined} */
let running;

const pause = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** @template T @param {string} what @param {() => T | Promise<T>} check @param {number} [seconds] @returns {Promise<NonNullable<T>>} */
async function until(what, check, seconds = 15) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(100)) {
    const found = await check();
    if (found) return found;
  }
  throw new Error(`Timed out: ${what}`);
}
/** @param {string} command @param {string[]} args @param {NodeJS.ProcessEnv} [more] @returns {Promise<{ code: number | null, out: string }>} */
const run = (command, args, more = {}) => new Promise((resolve) => {
  const child = spawn(command, args, { cwd: project, env: { ...process.env, ...more } });
  let out = "";
  child.stdout.on("data", (chunk) => (out += chunk));
  child.stderr.on("data", (chunk) => (out += chunk));
  child.on("close", (code) => resolve({ code, out }));
});
const xcode = ["-project", "FeedbackCapture.xcodeproj", "-scheme", "FeedbackCapture", "-destination", "platform=macOS", "-derivedDataPath", derived];

/** @param {string} extension */
async function open(extension) {
  browser = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: !process.env.HEADED, viewport: { width: 1280, height: 800 }, env: /** @type {any} */ (env),
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  browser.setDefaultTimeout(8000);
  await worker();
}
const worker = async () => browser.serviceWorkers()[0] ?? browser.waitForEvent("serviceworker");
function startApp() {
  running = spawn(join(app, "Contents/MacOS/Revision"), [], { env, stdio: "ignore" });
}
async function quitApp() {
  const child = running;
  running = undefined;
  if (child?.exitCode === null) await new Promise((resolve) => { child.on("close", resolve); child.kill(); });
}
async function options() {
  const page = await browser.newPage();
  await page.goto(`chrome-extension://${ID}/src/options.html`);
  return page;
}
/** Clicks the toolbar button. @param {import("playwright").Page} page */
async function click(page) {
  const cdp = await /** @type {import("playwright").Browser} */ (browser.browser()).newBrowserCDPSession();
  const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] });
  await page.bringToFront();
  await cdp.send(/** @type {any} */ ("Extensions.triggerAction"), { id: ID, targetId: targetInfos.find((t) => t.url === page.url())?.targetId });
  await cdp.detach();
}
const title = async () => (await worker()).evaluate(async () => chrome.action.getTitle({ tabId: (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id }));
const clickUntil = (/** @type {import("playwright").Page} */ page, /** @type {string} */ wanted, seconds = 60) => until(wanted, async () => {
  await click(page);
  await pause(700);
  return (await title()).startsWith(wanted);
}, seconds);

before(async () => {
  mkdirSync(profile, { recursive: true });
  assert.equal((await run("xcodegen", ["generate"])).code, 0);
  const built = await run("xcodebuild", ["build-for-testing", ...xcode]);
  assert.equal(built.code, 0, built.out.slice(-3000));
  pages = await startPages();

  await open(join(app, "Contents/Resources/Extension"));
});
after(async () => {
  await browser?.close();
  await quitApp();
  await pages?.close();
  rmSync(home, { recursive: true, force: true });
});

test("without the permission nothing connects, and the button asks Chrome for it", async () => {
  const page = await options();
  await page.getByText("Not connected.", { exact: true }).waitFor();
  await page.locator("#mac").screenshot({ path: join(ARTIFACTS, "mac-off.png") });
  assert.equal(await (await worker()).evaluate(() => typeof chrome.runtime.connectNative), "undefined");
  await page.getByRole("button", { name: "Connect to Revision for Mac" }).click();
  await pause(1000);
  await page.getByText("Not connected.", { exact: true }).waitFor();
  await browser.close();

  // Chrome's prompt can't be answered from a test. A copy that has the permission from the
  // start leaves it granted in this profile, which the app's own copy then uses.
  const granted = join(home, "granted");
  cpSync(join(app, "Contents/Resources/Extension"), granted, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(granted, "manifest.json"), "utf8"));
  delete manifest.optional_permissions;
  manifest.permissions.push("nativeMessaging");
  // For the test with a relay as well.
  manifest.host_permissions = [`http://127.0.0.1:${LOCAL_PORT}/*`];
  writeFileSync(join(granted, "manifest.json"), JSON.stringify(manifest));
  await open(granted);
  await browser.close();
  await open(join(app, "Contents/Resources/Extension"));
});

test("the options page connects the extension to the running app", async () => {
  const page = await options();
  await page.getByText("Revision for Mac wasn't found.").waitFor();

  startApp();
  await until("the app registers its helper", () => existsSync(hostManifest));
  const { path, allowed_origins } = JSON.parse(readFileSync(hostManifest, "utf8"));
  assert.equal(path, join(app, "Contents/Helpers/revision-extension-host"));
  assert.deepEqual(allowed_origins, [`chrome-extension://${ID}/`]);
  await until("the app listens", () => existsSync(join(support, "Revision/Link/s")));
  await page.getByRole("button", { name: "Check again" }).click();
  await page.getByText(/^Connected to Revision for Mac \d/).waitFor();
  await page.locator("#mac").screenshot({ path: join(ARTIFACTS, "mac-connected.png") });
  await page.close();
});

test("a page Chrome keeps extensions out of goes to the app", async () => {
  const page = await browser.newPage();
  await page.goto("chrome://version/");
  await clickUntil(page, "Revision for Mac is capturing this window");
  await page.close();
});

test("with a paired local relay as well, a handoff takes only the direct way", async () => {
  const relay = await startLocal({ port: LOCAL_PORT });
  Object.assign(relay, { approveAll: true, macWaiting: true });
  const settings = await options();
  try {
    await settings.locator("#port").fill(String(LOCAL_PORT));
    await settings.getByRole("button", { name: "Turn on" }).click();
    await settings.getByRole("button", { name: "Pair", exact: true }).click();
    await settings.getByText("Paired with the local relay.", { exact: true }).waitFor();
    const page = await browser.newPage();
    await page.goto("chrome://version/");
    await clickUntil(page, "Revision for Mac is capturing this window");
    assert.deepEqual(relay.log.filter((r) => r.path.startsWith("/local/v1/handoffs")), []);

    // Without the app, the relay's way still works.
    await quitApp();
    await clickUntil(page, "Revision for Mac is capturing this window");
    assert.ok(relay.handoffs.some((h) => h.kind === "capture"));
    startApp();
    await page.close();
  } finally {
    await settings.evaluate(() => chrome.storage.local.set({ localOn: false }));
    await settings.close();
    await relay.close();
  }
});

test("the app quits and comes back, and a stopped worker connects again", async () => {
  await quitApp();
  const page = await browser.newPage();
  await page.goto("chrome://version/");
  await clickUntil(page, "Revision for Mac isn't running");
  startApp();
  await clickUntil(page, "Revision for Mac is capturing this window");

  await (await worker()).evaluate(() => { /** @type {any} */ (globalThis).before = true; });
  const cdp = await /** @type {import("playwright").Browser} */ (browser.browser()).newBrowserCDPSession();
  const target = (await cdp.send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker" && t.url.includes(ID));
  await cdp.send("Target.closeTarget", { targetId: target?.targetId ?? "" });
  await until("the worker stops", async () => !(await cdp.send("Target.getTargets")).targetInfos.some((t) => t.targetId === target?.targetId));
  await click(page);
  const settings = await options();
  await settings.getByText(/^Connected to Revision for Mac \d/).waitFor();
  assert.equal(await (await worker()).evaluate(() => /** @type {any} */ (globalThis).before), undefined);
  await settings.close();
  await page.close();
});

test("the helper refuses another origin, and ends without the app", async () => {
  const helper = join(app, "Contents/Helpers/revision-extension-host");
  assert.equal((await run(helper, ["chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/"], env)).code, 2);
  assert.equal((await run(helper, [], env)).code, 2);
  await quitApp();
  assert.equal((await run(helper, [`chrome-extension://${ID}/`], env)).code, 1);
});

test("captures, keys and a page's context reach the app's code once each", async () => {
  await quitApp();
  const mac = run("xcodebuild", ["test-without-building", ...xcode, "-only-testing:FeedbackCaptureTests/DirectTests"], {
    TEST_RUNNER_DIRECT_SUPPORT: support, TEST_RUNNER_DIRECT_PAGE: `${PAGES}/form.html`,
    TEST_RUNNER_DIRECT_BROWSER: execFileSync("plutil", ["-extract", "CFBundleIdentifier", "raw", join(chromium.executablePath(), "../../Info.plist")], { encoding: "utf8" }).trim(),
  });
  const page = await browser.newPage();
  await page.goto("chrome://version/");
  await clickUntil(page, "Revision for Mac is capturing this window", 90);
  await (await worker()).evaluate(() => { /** @type {any} */ (chrome.windows.onFocusChanged).dispatch(1); });
  await page.goto(`${PAGES}/form.html`);
  await until("the app asks for the page", () => existsSync(join(support, "asked")));
  await click(page);
  const { code, out } = await mac;
  assert.equal(code, 0, out.slice(-4000));
  assert.match(out, /Test run with 1 test .*passed/);
  assert.equal(await page.locator("revision-overlay").count(), 0);
  // With nothing asked, a click opens the overlay as before.
  await click(page);
  await page.locator("revision-overlay").waitFor({ state: "attached" });
  await page.close();
});

test("an update of the app renews the loaded copy, and the extension reloads into it", async () => {
  await browser.close();
  cpSync(join(app, "Contents/Resources/Extension"), installed, { recursive: true });
  const file = join(installed, "manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...manifest, version: "0.9" }));
  await open(installed);
  const version = async () => (await worker()).evaluate(() => chrome.runtime.getManifest().version);
  assert.equal(await version(), "0.9");
  // As for anyone who loads an unpacked extension. Without it Chrome drops one that reloads.
  const settings = await browser.newPage();
  await settings.goto("chrome://extensions");
  await settings.evaluate(() => /** @type {any} */ (chrome).developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  await settings.close();
  startApp();
  await until("the folder is renewed", () => JSON.parse(readFileSync(file, "utf8")).version === manifest.version);
  await until("the extension reloads", async () => {
    const page = await browser.newPage();
    try {
      await page.goto(`chrome-extension://${ID}/src/options.html`);
      return (await page.evaluate(() => chrome.runtime.getManifest().version)) === manifest.version;
    } catch { return false; } finally { await page.close(); }
  }, 60);
});

test("the app in the build is signed throughout", () => {
  execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "pipe" });
});
