import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

/** Chrome's port to a made-up Revision for Mac. */
class Port {
  /** @param {(message: any) => object | null} answer null says nothing */
  constructor(answer) {
    /** @type {any[]} */ this.sent = [];
    /** @type {((m?: any) => void)[]} */ this.messages = [];
    /** @type {((m?: any) => void)[]} */ this.ends = [];
    this.onMessage = { addListener: (/** @type {any} */ f) => this.messages.push(f) };
    this.onDisconnect = { addListener: (/** @type {any} */ f) => this.ends.push(f) };
    this.answer = answer;
  }
  postMessage(/** @type {any} */ message) {
    this.sent.push(message);
    const reply = this.answer(message);
    if (reply) queueMicrotask(() => this.messages.forEach((f) => f({ id: message.id, ...reply })));
  }
  disconnect() { this.closed = true; }
  /** The helper ends. */
  end(message = "Native host has exited.") {
    chrome.runtime.lastError = { message };
    this.ends.forEach((f) => f());
  }
}
const hello = { status: 200, body: { app: "1.0", bundled: "1.0.9", capabilities: ["handoff", "shortcut"] } };
/** @type {Port[]} */
let ports = [];
let granted = true;
/** @type {(message: any) => object | null} */
let answer;
let ended = 0;
/** @type {any} */
const chrome = {
  storage: { session: { get: async () => ({}), set: async () => {} } },
  permissions: { contains: async () => granted },
  runtime: { getManifest: () => ({ version: "1.0.8" }), connectNative: () => { const port = new Port((m) => answer(m)); ports.push(port); return port; } },
};
Object.assign(globalThis, { chrome });
const { connectMac, disconnectMac, older, onMacClosed } = await import("../../src/lib/mac.js");
const { contextRequest, requestCapture, tellShortcut } = await import("../../src/lib/local.js");
onMacClosed(() => { ended++; });

beforeEach(() => {
  disconnectMac();
  ports = [];
  ended = 0;
  granted = true;
  answer = (m) => m.path === "/hello" ? hello : { status: 200, body: {} };
});

test("without the permission nothing is opened", async () => {
  granted = false;
  assert.equal((await connectMac()).state, "off");
  assert.equal(ports.length, 0);
});

test("callers share one connection, and one that ended is made again when asked", async () => {
  const [a, b] = await Promise.all([connectMac(), connectMac()]);
  assert.equal(a, b);
  assert.deepEqual([a.state, a.app, a.bundled, ports.length], ["ready", "1.0", "1.0.9", 1]);
  assert.deepEqual(ports[0].sent[0], { id: 1, method: "POST", path: "/hello", body: { name: "revision-extension", version: "1.0.8" } });
  ports[0].end();
  assert.deepEqual([ended, ports.length], [1, 1], "nothing reconnects by itself");
  assert.notEqual(await connectMac(), a);
  assert.equal(ports.length, 2);
});

test("a missing app and one that isn't running are told apart", async () => {
  answer = () => { queueMicrotask(() => ports.at(-1)?.end("Specified native messaging host not found.")); return null; };
  assert.equal((await connectMac()).state, "missing");
  answer = () => { queueMicrotask(() => ports.at(-1)?.end()); return null; };
  assert.equal((await connectMac()).state, "down");
});

test("the handoffs of the local relay go over it unchanged", async () => {
  const mac = await connectMac();
  answer = (m) => m.method === "GET" ? { status: 200, body: { handoffs: [{ id: "h1", kind: "context" }] } } : { status: 201, body: { id: "h2" } };
  assert.equal((await contextRequest(mac)).id, "h1");
  await requestCapture(mac, { url: undefined });
  await tellShortcut(mac, "⇧⌘2");
  const [, , capture, shortcut] = ports[0].sent;
  assert.equal(capture.path, "/local/v1/handoffs");
  assert.equal(capture.body.kind, "capture");
  assert.equal(shortcut.body.keys, "⇧⌘2");
});

test("refusals, an end and a message over 1 MB reject the call", async () => {
  const mac = await connectMac();
  answer = () => ({ status: 404, body: { error: "not_found", message: "Gone." } });
  await assert.rejects(mac.call("/x"), { message: "Gone.", status: 404, code: "not_found" });
  await assert.rejects(mac.call("/x", { method: "POST", body: { text: "é".repeat(600_000) } }), { code: "too_large" });
  answer = () => null;
  const waiting = mac.call("/x");
  ports[0].messages.forEach((f) => { f(null); f({ id: 999 }); f("text"); });
  ports[0].end();
  await assert.rejects(waiting, { code: "down" });
});

test("versions compare part by part", () => {
  assert.equal(older("1.0.9", "1.0.10"), true);
  assert.equal(older("1.0", "1.0.1"), true);
  assert.equal(older("1.0", "1.0.0"), false);
  assert.equal(older("1.1", "1.0.99"), false);
});
