// Service worker. Opens the overlay on a user gesture (toolbar button, context menu,
// Command-Shift-2 on a Mac, Alt+Shift+F elsewhere), captures the visible tab, answers the
// overlay, builds the envelope and sends it, and retries reports that did not arrive. It also
// makes every request to the local relay. Captures and page context pass between this browser
// and the Mac app, which is told which keys are the extension's: directly when the app is
// connected, else through the local relay, never both.

import { ext } from "./lib/shim.js";
import { detect, projectList } from "./lib/detect.js";
import { buildEnvelope, MAX_SCREENSHOTS } from "./lib/envelope.js";
import { answerContext, connect, contextRequest, currentPairing, explain, pollPairing, requestCapture, startPairing, tellShortcut, unpair } from "./lib/local.js";
import { connectMac, disconnectMac, explainMac, older, onMacClosed } from "./lib/mac.js";
import { dataUrlToBlob, deliver, flush, queue, sha256Hex } from "./lib/outbox.js";
import { originOf, originPattern } from "./lib/net.js";
import { RelayError, productsFor } from "./lib/products.js";
import { account, read, relayOrigin, write } from "./lib/settings.js";

const MENU_ID = "send-feedback";
const COMMAND = "send-feedback";
const VERSION = ext.runtime.getManifest().version;
const RETRY_DELAYS_MIN = [0.5, 2, 10, 30];

// Storage holds the relays' tokens. Scripts in pages, the overlay included, can't read it.
void ext.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

ext.runtime.onInstalled.addListener(() => {
  ext.contextMenus.create({ id: MENU_ID, title: "Send feedback on this page", contexts: ["page", "selection", "link", "image", "frame"] }, () => void ext.runtime.lastError);
  void retrySoon();
  void shareShortcut();
});
ext.runtime.onStartup.addListener(() => { void retrySoon(); void shareShortcut(); });
ext.windows.onFocusChanged.addListener(() => void shareShortcut());

ext.action.onClicked.addListener((tab) => void invoke(tab));
ext.contextMenus.onClicked.addListener((info, tab) => { if (info.menuItemId === MENU_ID && tab) void invoke(tab); });
ext.commands.onCommand.addListener((command, tab) => { if (command === COMMAND && tab) void invoke(tab, true); });

/** Each focus change says who has the keys now. The Mac app stops trusting an old answer. */
async function shareShortcut() {
  const { os } = await ext.runtime.getPlatformInfo();
  if (os !== "mac") return;
  const mac = await macLink();
  if ("bundled" in mac && mac.bundled) void reloadIfOld(mac.bundled);
  if (mac.state !== "ready") return;
  // Asked after connecting, so a quick switch sends what is true at the end of it.
  const [commands, focused] = await Promise.all([ext.commands.getAll(), ext.windows.getLastFocused().catch(() => null)]);
  const keys = focused?.focused ? commands.find((c) => c.name === COMMAND)?.shortcut ?? "" : "";
  await tellShortcut(mac, keys).catch(() => {});
}

/** The way to the Mac app. One is picked before anything is sent, so nothing arrives twice. @param {Promise<import("./lib/local.js").LocalRelay>} [relay] */
async function macLink(relay) {
  const direct = await connectMac();
  if (direct.state !== "ready") return relay ?? connect();
  await ext.storage.session.set({ macStep: 0 });
  return direct;
}

// When the app quits or updates, an alarm looks for it again, with the outbox's back-off.
// A click or a focus change finds it sooner.
const MAC_ALARM = "mac-link";
onMacClosed(async () => {
  const { macStep = 0 } = await ext.storage.session.get("macStep");
  await ext.storage.session.set({ macStep: macStep + 1 });
  await ext.alarms.create(MAC_ALARM, { delayInMinutes: RETRY_DELAYS_MIN[Math.min(macStep, RETRY_DELAYS_MIN.length - 1)] });
});

/** Clicks and messages being worked on. */
let working = 0;

/**
 * The Mac app replaces its unpacked copy on disk when it updates. Chrome runs the old one
 * until a reload, which waits until nothing is open or being sent, and is tried once for
 * each version in case Chrome loads another folder.
 * @param {string} bundled the version of the copy on disk
 */
async function reloadIfOld(bundled) {
  if (!older(VERSION, bundled)) return;
  if ((await ext.management.getSelf()).installType !== "development") return;
  if ((await read("reloadedFor")).reloadedFor === bundled) return;
  const tabs = await ext.tabs.query({});
  const open = await Promise.all(tabs.map((tab) => tab.id === undefined ? "absent" : overlayOpen(tab.id)));
  if (working || flushing || open.includes("open")) return void (await ext.alarms.create(MAC_ALARM, { delayInMinutes: RETRY_DELAYS_MIN[0] }));
  await write({ reloadedFor: bundled });
  ext.runtime.reload();
}

// Retries queued reports on an alarm, which wakes the worker after Chrome has stopped it.
// Back-off of 30 seconds, 2, 10 and then every 30 minutes; also on browser start and on
// every invocation. The step lives in session storage, which outlives the worker.
const RETRY_ALARM = "outbox-retry";
let flushing = false;
async function retrySoon(options = {}) {
  if (flushing) return;
  flushing = true;
  try {
    // A failure here says nothing about the reports, so they count as waiting.
    if (await flush(options).catch(() => 1)) return await scheduleRetry();
    await ext.alarms.clear(RETRY_ALARM);
    await ext.storage.session.set({ retryStep: 0 });
  } finally {
    flushing = false;
  }
}

async function scheduleRetry() {
  const { retryStep = 0 } = await ext.storage.session.get("retryStep");
  await ext.storage.session.set({ retryStep: retryStep + 1 });
  await ext.alarms.create(RETRY_ALARM, { delayInMinutes: RETRY_DELAYS_MIN[Math.min(retryStep, RETRY_DELAYS_MIN.length - 1)] });
}
ext.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RETRY_ALARM) void retrySoon();
  if (alarm.name === MAC_ALARM) void shareShortcut();
});

/** @param {number} tabId */
async function overlayOpen(tabId) {
  try {
    const answer = await ext.tabs.sendMessage(tabId, { type: "ping" });
    return answer?.open === true ? "open" : "loaded";
  } catch {
    return "absent";
  }
}

/**
 * The visible part of the window's active tab. Chrome sometimes fails right after a tab
 * switch, before the tab has painted ("image readback failed"), so it is tried 3 times.
 * @param {number} windowId
 */
async function capture(windowId) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ext.tabs.captureVisibleTab(windowId, { format: "png" });
    } catch (e) {
      // Chrome allows 2 captures per second; the waits also stay under that.
      if (attempt >= 3 || !/readback|MAX_CAPTURE|quota/i.test(String(/** @type {Error} */ (e).message))) throw e;
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
}

/**
 * One click. It answers the Mac app when that waits for this page's address. Otherwise it
 * opens the overlay, or closes it when it is open, or hands the page to the Mac app when
 * Chrome keeps extensions out of it. The shortcut opens the page's own Revision when it has
 * one: Chrome gives the keys to the extension before the page.
 * @param {chrome.tabs.Tab} tab @param {boolean} [byKeys]
 */
async function invoke(tab, byKeys = false) {
  if (tab.id === undefined) return;
  working++;
  try {
    const origin = originOf(tab.url);
    const connecting = connect();
    const [relay, mac] = await Promise.all([connecting, macLink(connecting)]);
    const wanted = mac.state === "ready" ? await contextRequest(mac).catch(() => null) : null;
    if (wanted) await sendContext(mac, relay, wanted, tab, origin);
    else if (byKeys && origin && (await openOwn(tab.id))) { /* The page's own sheet is open. */ }
    else if (!origin || !(await toggleOverlay(tab))) await handOver(mac, tab);
  } finally {
    working--;
  }
  void retrySoon();
}

/** Opens the feedback sheet of a page that embeds Revision. False when it has none. @param {number} tabId */
async function openOwn(tabId) {
  const func = () => {
    const own = /** @type {any} */ (window).Revision;
    if (typeof own?.open !== "function") return false;
    own.open();
    return true;
  };
  const [result] = await ext.scripting.executeScript({ target: { tabId }, world: "MAIN", func }).catch(() => []);
  return result?.result === true;
}

/** Returns false on a page that Chrome keeps extensions out of. @param {chrome.tabs.Tab} tab */
async function toggleOverlay(tab) {
  const id = /** @type {number} */ (tab.id);
  const state = await overlayOpen(id);
  if (state === "open") {
    await ext.tabs.sendMessage(id, { type: "close" });
    return true;
  }
  // The screenshot is taken before the overlay is injected, so it never shows the overlay.
  let shot;
  try {
    shot = await capture(tab.windowId);
  } catch (e) {
    await tell(id, "Chrome refused the screenshot", /** @type {Error} */ (e).message);
    return true;
  }
  if (state === "absent" && !(await inject(id))) return false;
  await badge(id, "", "");
  const { debugOpenShadow } = await read("debugOpenShadow");
  await ext.tabs.sendMessage(id, { type: "open", shot, capturedAt: new Date().toISOString(), openShadow: debugOpenShadow === true });
  return true;
}

/** Loads the overlay's script. False where Chrome refuses it, such as the Web Store. @param {number} tabId */
function inject(tabId) {
  return ext.scripting.executeScript({ target: { tabId }, files: ["build/overlay.js"] }).then(() => true, () => false);
}

/** @param {number} tabId @param {string} text @param {string} title */
async function badge(tabId, text, title) {
  await ext.action.setBadgeText({ tabId, text });
  await ext.action.setTitle({ tabId, title });
}

/** Says something on the toolbar button, and in a popup under it where Chrome can open one. @param {number} tabId @param {string} title @param {string} text */
async function tell(tabId, title, text) {
  await badge(tabId, "!", `${title}. ${text}`);
  try {
    await ext.action.setPopup({ tabId, popup: "src/notice.html?" + new URLSearchParams({ title, text }) });
    await ext.action.openPopup();
  } catch { /* Chrome before 127: the badge and title stay. */ }
  // The next click must reach onClicked again.
  await ext.action.setPopup({ tabId, popup: "" });
}

// ---- the Mac app

const REFUSED = "Chrome doesn't let extensions capture this page. Revision for Mac can.";

/** @typedef {import("./lib/local.js").Link} Link */

/** @param {Link} mac @param {chrome.tabs.Tab} tab */
async function handOver(mac, tab) {
  const id = /** @type {number} */ (tab.id);
  if (mac.state !== "ready") {
    const { state } = await connectMac();
    if (state === "down") return tell(id, "Revision for Mac isn't running", `${REFUSED} Open it, then click again.`);
    const off = mac.state === "off" ? "Connect to it in this extension's options." : explain(/** @type {import("./lib/local.js").LocalRelay} */ (mac));
    return tell(id, "This page can't be captured here", `${REFUSED} ${off}`);
  }
  if (!mac.capabilities?.includes("handoff")) return tell(id, "This page can't be captured here", `${REFUSED} Your local relay can't pass the page to it.`);
  try {
    await requestCapture(mac, tab);
    await badge(id, "", "Revision for Mac is capturing this window");
  } catch (e) {
    const { code, message } = /** @type {any} */ (e);
    if (code === "no_consumer") await tell(id, "Revision for Mac isn't running", `${REFUSED} Open it, then click again.`);
    else await tell(id, "This page can't be captured here", message);
  }
}

/** Gives the Mac app this page's address and the elements under its pins. The projects come from the local relay, when there is one. @param {Link} mac @param {import("./lib/local.js").LocalRelay} relay @param {any} wanted @param {chrome.tabs.Tab} tab @param {string | null} origin */
async function sendContext(mac, relay, wanted, tab, origin) {
  const id = /** @type {number} */ (tab.id);
  if (!origin || !((await overlayOpen(id)) !== "absent" || (await inject(id)))) {
    return tell(id, "Revision for Mac is waiting for a page", "Chrome doesn't let extensions read this one. Type its address in Revision for Mac.");
  }
  try {
    const page = await ext.tabs.sendMessage(id, { type: "context", points: wanted.points ?? [] });
    const projects = relay.state === "ready" ? await localProjects(relay, origin).catch(() => []) : [];
    const products = projects.filter((p) => p.signals.length).map((p) => ({ product: p.product, relay: "local", evidence: p.signals }));
    await answerContext(mac, wanted.id, { ...page, products });
    await badge(id, "✓", "Sent this page's address to Revision for Mac");
    setTimeout(() => void badge(id, "", "").catch(() => {}), 4000);
  } catch (e) {
    await tell(id, "Revision for Mac did not get this page", /** @type {Error} */ (e).message);
  }
}

// ---- where a report can go

/** @param {import("./lib/local.js").LocalRelay} relay @param {string} origin */
async function localProjects(relay, origin) {
  const [resolved, registered] = await Promise.all([relay.call(`/v2/products/resolve?origin=${encodeURIComponent(origin)}`), relay.call("/local/v1/projects")]);
  return projectList(resolved.products ?? [], registered.projects ?? []);
}

/** The overlay's view of both relays, the choice and recording for an origin. @param {string} origin @param {import("./lib/detect.js").Hints} hints */
async function stateFor(origin, hints) {
  const [localRelay, relay, person, recording, stored] = await Promise.all([connect(), relayOrigin(), account(), recordingOn(origin), read([`choice:${origin}`, "choice:last"])]);
  /** @type {{ state: string, text: string, error?: string }} */
  const local = { state: localRelay.state, text: explain(localRelay) };
  /** @type {{ relay: string | null, signedIn: boolean, login: string | null, error?: string }} */
  const hosted = { relay, signedIn: Boolean(relay && person.token), login: person.login };
  const [projects, products] = await Promise.all([
    localRelay.state === "ready" ? localProjects(localRelay, origin).catch((e) => { local.error = e.message; }) : undefined,
    hosted.signedIn ? productsFor(origin).catch((e) => {
      if (e instanceof RelayError && e.status === 401) Object.assign(hosted, { signedIn: false, error: "Your sign-in has expired. Sign in again." });
      else hosted.error = e.message;
    }) : undefined,
  ]);
  const found = detect({ projects: projects || [], ...products, relay, hints, remembered: stored[`choice:${origin}`], last: stored["choice:last"] });
  return { ...found, local, hosted, recording };
}

/** @param {string} origin */
const scriptId = (origin) => "recorder-" + origin.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");

/** @param {string} origin */
async function recordingOn(origin) {
  const { recording } = await read("recording");
  return Array.isArray(recording) && recording.includes(origin);
}

/**
 * Starts recording on an origin after its host permission was granted (from permit.html).
 * Registers the main-world recorder for future loads and injects it into open tabs now.
 * @param {string} origin
 */
async function startRecording(origin) {
  const granted = await ext.permissions.contains({ origins: [originPattern(origin)] });
  if (!granted) return { ok: false, error: "Permission was not granted." };
  const id = scriptId(origin);
  const existing = await ext.scripting.getRegisteredContentScripts({ ids: [id] });
  if (existing.length === 0) {
    await ext.scripting.registerContentScripts([{ id, matches: [originPattern(origin)], js: ["build/recorder.js"], runAt: "document_start", world: "MAIN", allFrames: false, persistAcrossSessions: true }]);
  }
  const { recording } = await read("recording");
  const list = Array.isArray(recording) ? recording : [];
  if (!list.includes(origin)) await write({ recording: [...list, origin] });
  for (const tab of await ext.tabs.query({})) {
    if (tab.id !== undefined && originOf(tab.url) === origin) {
      await ext.scripting.executeScript({ target: { tabId: tab.id }, files: ["build/recorder.js"], world: "MAIN" }).catch(() => {});
    }
  }
  return { ok: true };
}

/** @param {string} origin */
async function stopRecording(origin) {
  await ext.scripting.unregisterContentScripts({ ids: [scriptId(origin)] }).catch(() => {});
  const { recording } = await read("recording");
  const list = (Array.isArray(recording) ? recording : []).filter((o) => o !== origin);
  await write({ recording: list });
  // A hosted relay on this origin still needs the permission.
  if (origin !== (await relayOrigin())) await ext.permissions.remove({ origins: [originPattern(origin)] }).catch(() => false);
  return { ok: true };
}

/**
 * Reads React's development fibre for the element the overlay marked, in the page's
 * main world (activeTab allows it). Best effort: null for anything else.
 * @param {string} nonce
 */
function reactTarget(nonce) {
  const el = document.querySelector(`[data-revision-pick="${nonce}"]`);
  if (!el) return null;
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
  if (!key) return null;
  /** @type {any} */
  const fiber = /** @type {any} */ (el)[key];
  // Production builds have no _debugOwner field and minified names.
  if (!fiber || !("_debugOwner" in fiber)) return null;
  let component = null;
  let source = null;
  for (let f = fiber; f && (!component || !source); f = f.return) {
    if (!source && f._debugSource?.fileName) {
      const file = String(f._debugSource.fileName);
      const at = file.search(/\/(src|app|components|pages)\//);
      source = `${at >= 0 ? file.slice(at + 1) : file.split("/").pop()}:${f._debugSource.lineNumber}`;
    }
    const type = f.type;
    if (!component && type && typeof type !== "string") {
      const name = type.displayName || type.name || type.render?.displayName || type.render?.name || type.type?.displayName || type.type?.name;
      if (name) component = name;
    }
  }
  return component || source ? { component, source } : null;
}

/**
 * Builds the envelope from the overlay's draft and keeps it for sending. The overlay then
 * asks for each send with "deliver".
 * @param {any} draft
 */
async function prepare(draft) {
  const shots = draft.shots.slice(0, MAX_SCREENSHOTS);
  const blobs = shots.map((/** @type {{ dataUrl: string }} */ s) => dataUrlToBlob(s.dataUrl));
  const hashes = await Promise.all(blobs.map(sha256Hex));
  const envelope = buildEnvelope({
    id: draft.id,
    createdAt: new Date(),
    kind: draft.kind,
    message: draft.message,
    version: VERSION,
    notify: "status",
    shots: shots.map((/** @type {any} */ s, /** @type {number} */ i) => ({
      bytes: blobs[i].size,
      sha256: hashes[i],
      mediaType: blobs[i].type,
      width: s.width,
      height: s.height,
      scale: s.scale,
      route: s.route,
      capturedAt: s.capturedAt,
    })),
    notes: draft.notes,
    context: draft.context,
    keepQuery: draft.keepQuery === true,
  });
  const parts = shots.map((/** @type {any} */ s, /** @type {number} */ i) => ({ id: `shot-${i + 1}`, mediaType: blobs[i].type, dataUrl: s.dataUrl }));
  const { project, product } = draft.to;
  const waiting = /** @type {const} */ ({ state: "queued", tries: 0 });
  await queue(envelope, parts, {
    ...(project && { local: { ...waiting, product: project.product, root: project.root, signal: project.signals[0], register: !project.registered } }),
    ...(product && { hosted: { ...waiting, product: product.id, destination: draft.to.adapter, relay: await relayOrigin() ?? undefined } }),
  });
  await write({ "choice:last": { local: project?.root, hosted: product?.id, adapter: draft.to.adapter } });
  // Also covers a worker that stops between here and the send.
  await ext.alarms.create(RETRY_ALARM, { delayInMinutes: RETRY_DELAYS_MIN[0] });
}

/** @type {Record<string, (msg: any, sender: chrome.runtime.MessageSender) => Promise<unknown>>} */
const handlers = {
  async state(msg) { return stateFor(msg.origin, msg.hints); },
  async capture(_msg, sender) {
    if (!sender.tab?.windowId) throw new Error("No tab");
    return { shot: await capture(sender.tab.windowId), capturedAt: new Date().toISOString() };
  },
  async choose(msg) { await write({ [`choice:${msg.origin}`]: msg.choice }); },
  async prepare(msg) { await prepare(msg.draft); },
  async deliver(msg) { return deliver(msg.id, msg.where); },
  async react(msg, sender) {
    if (sender.tab?.id === undefined) return null;
    const [result] = await ext.scripting.executeScript({ target: { tabId: sender.tab.id, frameIds: [sender.frameId ?? 0] }, world: "MAIN", func: reactTarget, args: [msg.nonce] });
    return result?.result ?? null;
  },
  async options() { await ext.runtime.openOptionsPage(); return { ok: true }; },
  async permit(msg) {
    const url = ext.runtime.getURL(`src/permit.html?origin=${encodeURIComponent(msg.origin)}`);
    await ext.windows.create({ url, type: "popup", width: 420, height: 360 });
    return { ok: true };
  },
  async stopRecording(msg) { return stopRecording(msg.origin); },
};

/** For the extension's own pages only. A page's script that got hold of the overlay's channel can't pair or grant. @type {typeof handlers} */
const pageHandlers = {
  async startRecording(msg) { return startRecording(msg.origin); },
  async retry() { await retrySoon({ failed: true }); },
  async local() {
    const relay = await connect();
    return { state: relay.state, text: explain(relay), code: (await currentPairing())?.code };
  },
  async pair() { return startPairing(); },
  async pollPairing() {
    const answer = await pollPairing();
    if (answer.state === "approved") void shareShortcut();
    return answer;
  },
  async unpair() { await unpair(); },
  async mac() {
    const { state, app } = await connectMac();
    if (state === "ready") void shareShortcut();
    return { state, text: explainMac(state, app) };
  },
  async macOff() { disconnectMac(); },
};

ext.runtime.onMessage.addListener((msg, sender, reply) => {
  const own = sender.url?.startsWith(ext.runtime.getURL(""));
  const handler = handlers[msg?.type] ?? (own ? pageHandlers[msg?.type] : undefined);
  if (!handler) return false;
  working++;
  handler(msg, sender).then(
    (value) => reply({ ok: true, value }),
    (e) => reply({ ok: false, error: e instanceof Error ? e.message : String(e) }),
  ).finally(() => { working--; });
  return true;
});

// The Playwright test reaches the same entry point the command uses, for runs where the
// browser does not deliver the shortcut to the extension.
/** @type {any} */ (globalThis).revisionInvoke = invoke;
/** @type {any} */ (globalThis).revisionRetryNow = retrySoon;
