// The direct connection to Revision for Mac: Chrome native messaging, through a helper in the
// app. It carries the handoffs of docs/protocols/local-agent.md section 6 as the local relay
// does, so what handles them (lib/local.js) takes either connection.
//
// An open port keeps the service worker running. Nothing here opens one again by itself: the
// worker's events do (a click, a focus change, the browser's start, an alarm).

import { ext } from "./shim.js";

const HOST = "com.artifact.revision";
/** The app and its helper drop a longer message, and Chrome drops one from the app. */
const MAX_BYTES = 1024 * 1024;
const TIMEOUT = 5000;

/**
 * @typedef {"off" | "missing" | "down" | "ready"} MacState
 * @typedef {{ state: MacState, app?: string, bundled?: string, capabilities?: string[],
 *   call: (path: string, options?: { method?: string, body?: object }) => Promise<any> }} MacLink
 */

/** @type {Promise<MacLink> | null} */
let link = null;
/** @type {chrome.runtime.Port | null} */
let port = null;
/** Called when an open connection ends, and when one couldn't be made. */
let closed = () => {};
/** @param {() => void} callback */
export const onMacClosed = (callback) => { closed = callback; };

const failure = (/** @type {string} */ message, /** @type {string} */ code, status = 0) => Object.assign(new Error(message), { status, code });

/** @param {MacState} state @returns {MacLink} */
const without = (state) => ({ state, call: () => Promise.reject(failure(explainMac(state), state)) });

/** What a person can do about the connection. @param {MacState} state @param {string} [app] the app's version */
export function explainMac(state, app) {
  switch (state) {
    case "off": return "Not connected.";
    case "missing": return "Revision for Mac wasn't found. Install it and open it once, then check again.";
    case "down": return "Revision for Mac isn't running. Open it, then check again.";
    default: return `Connected to Revision for Mac${app ? ` ${app}` : ""}.`;
  }
}

/** The open connection, or a new one. Callers that ask at once share it. @returns {Promise<MacLink>} */
export function connectMac() {
  return link ??= open().then((made) => {
    if (made.state !== "ready") link = null;
    return made;
  });
}

export function disconnectMac() {
  port?.disconnect();
  port = link = null;
}

/** @returns {Promise<MacLink>} */
async function open() {
  if (!(await ext.permissions.contains({ permissions: ["nativeMessaging"] })) || !ext.runtime.connectNative) return without("off");
  const own = port = ext.runtime.connectNative(HOST);
  /** @type {Map<number, { resolve: (body: any) => void, reject: (error: Error) => void }>} */
  const waiting = new Map();
  let last = 0;
  /** @type {MacState} */
  let ended = "down";
  const end = () => {
    for (const { reject } of waiting.values()) reject(failure(explainMac(ended), ended));
    waiting.clear();
    if (port !== own) return;
    port = link = null;
    closed();
  };
  own.onDisconnect.addListener(() => {
    // Chrome has no code for this, only the sentence.
    if (/not found|forbidden/i.test(ext.runtime.lastError?.message ?? "")) ended = "missing";
    end();
  });
  own.onMessage.addListener((/** @type {any} */ message) => {
    const request = waiting.get(message?.id);
    if (!request) return;
    waiting.delete(message.id);
    if (message.status < 300) request.resolve(message.body);
    else request.reject(failure(message.body?.message ?? `Revision for Mac answered ${message.status}.`, message.body?.error ?? "refused", message.status));
  });
  /** @type {MacLink["call"]} */
  const call = (path, { method = "GET", body } = {}) => new Promise((resolve, reject) => {
    const id = ++last;
    const message = { id, method, path, ...(body && { body }) };
    if (new TextEncoder().encode(JSON.stringify(message)).length > MAX_BYTES) return reject(failure("This page's details are too large to pass on.", "too_large"));
    waiting.set(id, { resolve, reject });
    setTimeout(() => { if (waiting.delete(id)) reject(failure("Revision for Mac didn't answer.", "timeout")); }, TIMEOUT);
    try {
      own.postMessage(message);
    } catch {
      waiting.delete(id);
      reject(failure(explainMac("down"), "down"));
    }
  });
  try {
    const { version } = ext.runtime.getManifest();
    const { app, bundled, capabilities } = await call("/hello", { method: "POST", body: { name: "revision-extension", version } });
    return { state: "ready", app, bundled, capabilities, call };
  } catch {
    // Something that opens but doesn't answer is closed, so the next event starts afresh.
    if (port === own) {
      own.disconnect();
      end();
    }
    return without(ended);
  }
}

/** Whether version `a` comes before `b`, part by part. @param {string} a @param {string} b */
export function older(a, b) {
  const [x, y] = [a, b].map((version) => version.split(".").map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}
