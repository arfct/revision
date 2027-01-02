import { pageBackground, pageTheme } from "./page-theme.js";
import { RED, SHEET } from "./quantum.js";
// <feedback-widget product="…" relay="https://feedback.example.com">
//
// The feedback sheet for web pages. Two ways in:
//
// - A site with no bundler loads the copy the relay serves, which points at
//   that relay by default and loads /v1/screenshot.js when it first captures:
//     <script type="module" src="https://feedback.example.com/v1/feedback.js"></script>
//   One line without the element, and with a button: embed.js beside this file.
// - An app with a bundler copies this file in unchanged except for paths and
//   sends fixes back here. The default capture loads `modern-screenshot` with
//   a dynamic import, so the app adds that package and the bundler splits it out.
//
//   const sheet = document.querySelector("feedback-widget");
//   sheet.meta = () => ({ version, build });   // merged over the defaults
//   sheet.capture = async () => blob;          // optional: canvas apps
//   sheet.open();
//
// <feedback-widget> uses its relay attribute or the origin serving /v1/feedback.js.
// On a screenshot, a tap places a numbered comment and a drag comments on an
// area; placing another pin moves the current draft. The same field starts as
// a whole-screen message. Draw holds the pen, box and redaction tools. One send is
// one report. The sheet opens on the product's reviewMode: the comment tool
// unless the relay says markup, which opens on the pen. mode="pins" or
// mode="markup" changes only that opening tool, never where a report goes.
// The local attribute uses the disk-backed local server without GitHub sign-in.
// With a signed-in sender who can push and a product assignee in the relay's
// settings, holding Send (or right-clicking it) opens a menu: Send, or Send and
// assign, which files the issue assigned to that login.
// Events: `feedback-sent` (detail: { issue, number, title, as, review?, assignee?, assigned? }, or
// { entry, number, title, as: "inbox", screenshot } when the product keeps reports in the relay's inbox).
//
// Types for TypeScript apps are in feedback.d.ts beside this file. The file
// itself passes `checkJs` with `strict`, so copying it into a TS app is clean.

// Every string the widget's inbox sent state shows. Replace the copy here, in one edit.
const INBOX_COPY = {
  label: "Feedback sent",
  /** @param {number} number @param {boolean} signedIn */
  sent: (number, signedIn) => signedIn ? `Report ${number}. If it becomes an issue, you are mentioned there.` : `Report ${number}.`,
};

/** @typedef {{ x: number, y: number }} Point */
/** A screenshot comment: a point, or a region when it has a size. Normalized 0..1. @typedef {{ x: number, y: number, w?: number, h?: number, text: string }} Note */
/** @typedef {{ tool: "pen", points: Point[] } | { tool: "box" | "redact", from: Point, to: Point }} Shape */
/** @typedef {"comment" | "pen" | "box" | "redact"} Tool */
/** @typedef {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} Context2D */

const TOKEN_KEY = "token";
const LOGIN_KEY = "login";
const DRAFT_KEY = "draft";
const POPUP_PREFIX = "feedback-signin-";
const moduleUrl = new URL(import.meta.url);
const servedOrigin = moduleUrl.pathname === "/v1/feedback.js" ? moduleUrl.origin : null;
const SIGNIN_RELAY = "feedback:signin-relay";

/** @param {string} key @param {string} origin */
function scoped(key, origin) {
  return `feedback:${origin}:${key}`;
}
const MAX_IMAGE_BYTES = 9.5 * 1024 * 1024;
const INK = "#ff3b30";
// The theme: the accent fills comment markers and the sheet's filled buttons, and the on-accent colour is
// their text and edge. A page sets --revision-accent and --revision-on-accent on the widget or any ancestor.
// The defaults are Revision red and ink. A page may set an accent too light to read on white, so every accent
// fill keeps an on-accent edge.
const NOTE_EDGE = "#0b0d12";
// A press that moves less than this many CSS pixels is a tap, not a drag.
const TAP_SLOP = 8;
// Holding Send this long opens its menu instead of sending.
const LONG_PRESS_MS = 500;
const MAX_NOTES = 20;
const MAX_NOTE_CHARS = 3000;

// Storage can throw (private mode, blocked site data); the sheet works without it.
/** @param {() => Storage} area */
function store(area) {
  return {
    /** @param {string} key */
    get(key) {
      try { return area().getItem(key); } catch { return null; }
    },
    /** @param {string} key @param {string | null} value */
    set(key, value) {
      try {
        if (value === null) area().removeItem(key);
        else area().setItem(key, value);
      } catch { /* unavailable */ }
    },
  };
}
const storage = store(() => localStorage);
const session = store(() => sessionStorage);

// The relay's callback lands on the app with the token in the fragment. Store
// it, strip it from the address bar, and close the sign-in popup if this is one.
function absorbSignIn() {
  if (!location.hash.includes("feedback_")) return;
  const params = new URLSearchParams(location.hash.slice(1));
  const token = params.get("feedback_token");
  if (!token && !params.has("feedback_error")) return;
  const relay = session.get(SIGNIN_RELAY);
  if (token && relay) {
    storage.set(scoped(TOKEN_KEY, relay), token);
    storage.set(scoped(LOGIN_KEY, relay), params.get("feedback_login"));
  }
  session.set(SIGNIN_RELAY, null);
  history.replaceState(history.state, "", location.pathname + location.search);
  if (window.name.startsWith(POPUP_PREFIX) && window.opener) window.close();
}

const STYLE = SHEET + `
:host { --fb-note: var(--revision-accent, ${RED}); --fb-note-edge: var(--revision-on-accent, ${NOTE_EDGE}); color-scheme: light; }
:host([data-feedback-page-theme="light"]) { color-scheme: dark; }
dialog { --fb-bg: var(--surface-dp01); --fb-stage: color-mix(in srgb, var(--on-surface) 8%, var(--surface)); box-sizing: border-box; width: min(560px, 100vw - 32px); max-height: calc(100svh - 32px); padding: 0; border: none; border-radius: var(--shape-medium);
  background: var(--fb-bg); box-shadow: var(--shadow-24); overflow: hidden; }
dialog::backdrop { background: var(--scrim); }
@media (max-width: 600px) {
  dialog { width: 100vw; max-width: 100vw; margin: auto 0 0; border-radius: var(--shape-medium) var(--shape-medium) 0 0; max-height: 100svh; }
}
form { display: flex; flex-direction: column; padding: var(--space-16); max-height: inherit; box-sizing: border-box; overflow-y: auto; }
.compose { display: grid; gap: var(--space-12); grid-template-columns: minmax(0, 1fr); grid-template-areas: "header" "stage" "panel"; }
.compose > header { grid-area: header; }
.stage { grid-area: stage; }
.panel { grid-area: panel; display: flex; flex-direction: column; gap: var(--space-12); min-width: 0; }
.done { display: flex; flex-direction: column; gap: var(--space-12); }
header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); }
button { touch-action: manipulation; }
/* A 36px button keeps a 44px target. Rows of buttons are 8px apart, so two targets never overlap. */
.q-btn { flex: none; overflow: visible; }
.q-btn::after { content: ""; position: absolute; inset: min(0px, (100% - 44px) / 2) 0; }
.q-btn[aria-pressed="true"], .q-btn[aria-expanded="true"] { background: var(--fb-note); color: var(--fb-note-edge); border-color: var(--fb-note-edge); }
.close { margin-right: calc(-1 * var(--space-8)); }
.q-field { width: 100%; }
.q-field__box { height: auto; }
/* Quantum's field is for one line. The message keeps its own height and wraps. */
.q-field .q-field__input { display: block; height: 88px; padding: 10px var(--space-12); line-height: 24px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: break-word; }
.q-field__input::placeholder { color: var(--text-medium); }
canvas:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.stage { position: relative; border: 1px solid var(--divider); border-radius: var(--shape-small); overflow: hidden; background: var(--fb-stage); }
.frame { position: relative; margin: auto; }
.frame canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
.stage .empty { display: grid; place-items: center; gap: var(--space-8); padding: var(--space-24); color: var(--text-medium); }
.hint { margin: 0; }
.tools { display: flex; gap: var(--space-8); flex-wrap: wrap; align-items: center; }
.draw-tools { display: contents; }
.composer { display: grid; gap: var(--space-8); }
.note-editor { padding: var(--space-12); margin: 5px; border: 1.5px solid var(--fb-note-edge); border-radius: var(--shape-small); box-shadow: 0 0 0 3px var(--fb-note), 0 0 0 4.5px var(--fb-note-edge); }
.note-editor label { font-weight: 500; }
.note-editor .q-field .q-field__input { height: 72px; }
.editor-actions { display: flex; gap: var(--space-8); }
.note-list { display: grid; margin: 0; padding: 0; list-style: none; }
.note-list li { display: flex; align-items: center; gap: var(--space-8); min-height: 44px; }
.note-list li.active { font-weight: 500; }
.num { flex: none; display: inline-grid; place-items: center; min-width: 24px; height: 24px; border-radius: 12px; box-sizing: border-box; border: 1.5px solid var(--fb-note-edge); background: var(--fb-note); color: var(--fb-note-edge); font-weight: 700; font-size: 13px; }
.num.area { border-radius: 3px; }
.note-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.marks { position: absolute; inset: 0; pointer-events: none; }
/* Ink, accent, ink: the accent line keeps an ink edge on both sides, so it reads on any screenshot. */
.region { position: absolute; box-sizing: border-box; border: 3px solid var(--fb-note); background: color-mix(in srgb, var(--fb-note) 10%, transparent); box-shadow: 0 0 0 1.5px var(--fb-note-edge), inset 0 0 0 1.5px var(--fb-note-edge); }
.region.active { background: color-mix(in srgb, var(--fb-note) 22%, transparent); }
/* A 44px target around a 28px dot; a region's badge sits on its top-left corner. */
.mark { position: absolute; box-sizing: border-box; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0; border: 0; border-radius: 50%; display: grid; place-items: center; pointer-events: auto; background: none; cursor: pointer; }
.mark span { box-sizing: border-box; display: grid; place-items: center; width: 28px; height: 28px; border: 2px solid var(--fb-note-edge); border-radius: 50%; background: var(--fb-note); color: var(--fb-note-edge); font: 700 14px/1 var(--font-sans); letter-spacing: 0; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.7), 0 1px 4px rgb(0 0 0 / 0.4); }
.mark.area span { border-radius: 3px; }
/* The comment being edited: a second accent band and ink edge round the marker. */
.mark.active span { box-shadow: 0 0 0 3px var(--fb-note), 0 0 0 5px var(--fb-note-edge), 0 1px 4px 5px rgb(0 0 0 / 0.4); }
.sender { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); }
.policy { margin: 0; }
.policy a { color: inherit; text-underline-offset: 2px; }
/* Red is a fill with an ink edge and ink text, in place of Quantum's white on red. */
.primary { --q-fill: var(--fb-note); color: var(--fb-note-edge); border: 1.5px solid var(--fb-note-edge); }
/* Long-pressing Send opens its menu above the button. */
.send { position: relative; display: grid; }
.send .primary { -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
.send-menu { position: absolute; left: 0; right: 0; bottom: calc(100% + 8px); z-index: 2; display: grid; max-width: none; }
.send-menu button { width: 100%; border: 0; background: none; font: inherit; letter-spacing: inherit; text-align: start; }
.status { margin: 0; }
.status:empty { display: none; }
.done p { margin: 0; }
.done a { color: inherit; font-weight: 500; text-underline-offset: 2px; }
a:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* With a screenshot the sheet fills the viewport: the screenshot beside the panel on wide screens, above it on narrow ones. */
.surface { inset: 0; width: 100vw; max-width: none; height: 100dvh; max-height: none; margin: 0; border-radius: 0; }
.surface form { height: 100%; padding: 0; overflow: hidden; }
.surface .compose { height: 100%; gap: 0; grid-template-columns: minmax(0, 1fr) min(24rem, 40vw); grid-template-rows: auto minmax(0, 1fr); grid-template-areas: "stage header" "stage panel"; }
.surface .compose > header { padding: max(12px, env(safe-area-inset-top)) var(--space-16) var(--space-4); background: var(--fb-bg); }
.surface .stage { display: grid; place-items: center; min-height: 0; border: 0; border-radius: 0; container-type: size; }
.surface .frame { width: min(calc(100cqw - 32px), calc((100cqh - 32px) * var(--frame-ratio))); aspect-ratio: var(--frame-ratio); }
.surface .panel { overflow-y: auto; padding: var(--space-8) var(--space-16) max(16px, env(safe-area-inset-bottom)); }
@media (max-width: 720px) {
  .surface form { overflow-y: auto; }
  .surface .compose { height: auto; min-height: 100%; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto 1fr; grid-template-areas: "header" "stage" "panel"; }
  .surface .compose > header { position: sticky; top: 0; z-index: 1; padding-bottom: var(--space-8); }
  .surface .stage { height: 58dvh; transition: height 0.15s; }
  /* While a comment is open, the screenshot shrinks so the editor below it stays above the keyboard. */
  .surface.editing .stage { height: 34dvh; }
  .surface.editing .hint, .surface.editing .tools { display: none; }
  .surface .frame { width: min(calc(100cqw - 16px), calc((100cqh - 16px) * var(--frame-ratio))); }
  .surface .panel { overflow: visible; }
}
[hidden] { display: none !important; }
`;

// Material Symbols Outlined "close" at weight 300, as Quantum draws it. Quantum loads the web font, which a page's policy may refuse.
const CLOSE = `<svg viewBox="0 -960 960 960" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="m250.92-218.92-32-32L448-480 218.92-709.08l32-32L480-512l229.08-229.08 32 32L512-480l229.08 229.08-32 32L480-448 250.92-218.92Z"/></svg>`;

const TEMPLATE = `
<dialog class="q-text q-text--sm q-text--primary" aria-labelledby="fb-title">
  <form method="dialog" novalidate>
    <div class="compose">
      <header>
        <h2 id="fb-title" class="q-title q-title--sm q-weight--medium">Page review</h2>
        <button type="button" class="close q-icon-btn q-state q-focusable" data-action="close" aria-label="Close">${CLOSE}</button>
      </header>
      <div class="stage">
        <div class="frame">
          <canvas tabindex="0"></canvas>
          <div class="marks"></div>
        </div>
        <div class="empty" hidden>
          <span>No screenshot</span>
          <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-action="capture-screen">Capture screen</button>
        </div>
      </div>
      <div class="panel">
        <p class="hint q-text q-text--sm q-text--secondary" id="fb-hint"></p>
        <div class="tools" role="toolbar" aria-label="Screenshot tools">
          <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-tool="comment" aria-pressed="true">Comment</button>
          <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-action="draw" aria-expanded="false" aria-controls="fb-draw">Draw</button>
          <span class="draw-tools" id="fb-draw" hidden>
            <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-tool="pen" aria-pressed="false">Pen</button>
            <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-tool="box" aria-pressed="false">Box</button>
            <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-tool="redact" aria-pressed="false">Redact</button>
            <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-action="undo" disabled>Undo</button>
          </span>
        </div>
        <div class="composer">
          <label for="fb-message" class="visually-hidden">Message about the whole screen</label>
          <div class="q-field q-field--outline"><div class="q-field__box"><textarea id="fb-message" class="q-field__input" placeholder="What happened?" maxlength="5000" enterkeyhint="done"></textarea></div></div>
          <div class="editor-actions" hidden>
            <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-action="save-note">Save</button>
            <button type="button" class="q-btn q-btn--outline q-state q-focusable" data-action="remove-note">Remove</button>
          </div>
        </div>
        <ol class="note-list" aria-label="Comments on the screenshot" hidden></ol>
        <p class="status q-text q-text--sm q-text--secondary" role="status"></p>
        <div class="send">
          <div class="send-menu q-menu" role="menu" aria-label="Send options" hidden>
            <button type="button" class="q-menu__item q-focusable" role="menuitem" data-action="send"></button>
            <button type="button" class="q-menu__item q-focusable" role="menuitem" data-action="send-assign"></button>
          </div>
          <button type="submit" class="primary q-btn q-btn--solid q-btn--lg q-state q-on-fill q-focusable">Save review</button>
        </div>
        <div class="sender q-text q-text--sm q-text--secondary"></div>
        <p class="policy q-text q-text--sm q-text--secondary" hidden>Handled by Revision. <a target="_blank" rel="noopener">Privacy policy</a></p>
      </div>
    </div>
    <div class="done" hidden>
      <header>
        <p class="done-text">Sent.</p>
        <button type="button" class="close q-icon-btn q-state q-focusable" data-action="close" aria-label="Close">${CLOSE}</button>
      </header>
      <a class="issue-link" target="_blank" rel="noopener" hidden></a>
      <a class="review-link" target="_blank" rel="noopener" hidden>Open screenshot review</a>
    </div>
  </form>
</dialog>
`;

class FeedbackWidget extends HTMLElement {
  /** Optional: returns a Blob of the app's current screen. @type {(() => Promise<Blob | null>) | null} */
  capture = null;
  /** Optional: an object or a function returning one, merged over the default meta. @type {Record<string, unknown> | (() => Record<string, unknown>) | null} */
  meta = null;

  #shadow = this.attachShadow({ mode: "open" });
  /** @type {ImageBitmap | null} */
  #image = null;
  /** Drawings and redactions, burned into the uploaded image. @type {Shape[]} */
  #shapes = [];
  /** @type {Shape | null} */
  #draft = null;
  /** @type {Tool} */
  #tool = "comment";
  #sending = false;
  #defaultMode = "pins";
  /** Comments on the screenshot, sent as data and never burned in. @type {Note[]} */
  #notes = [];
  /** The note in the editor, or -1. */
  #editing = -1;
  /** Whether the note in the editor was placed just now, so cancelling discards it. */
  #fresh = false;
  #wholeMessage = "";
  /** The keyboard cursor, normalized. */
  #cursor = { x: 0.5, y: 0.5 };
  #showCursor = false;
  /** A press with the comment tool: a tap until it moves past TAP_SLOP, then a region. @type {{ id: number, x: number, y: number, at: Point, region: Note | null } | null} */
  #press = null;
  #opening = false;
  /** The login "Send and assign" assigns to, from the relay's settings. @type {string | null} */
  #assignee = null;
  /** The relay's privacy policy, from its settings. Empty hides the line. */
  #privacy = "";
  /** The product the relay named for this origin, for a widget with no product attribute. */
  #knownProduct = "";
  /** False when the product's settings leave the sign-in row out. */
  #offersSignIn = true;
  /** Whether the signed-in sender can push to the product's repo, from whoami. */
  #canWrite = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  #holdTimer = null;
  /** Set when a long press opened the menu, so the click that ends the press doesn't send. */
  #held = false;

  /** Send and assign needs a signed-in sender who can push; the relay checks again. */
  get #canAssign() {
    return !this.#local && Boolean(this.#assignee) && this.#canWrite && Boolean(storage.get(this.#tokenKey));
  }

  get #local() { return this.hasAttribute("local"); }
  get #review() {
    const mode = this.getAttribute("mode");
    if (mode === "pins" || mode === "markup") return mode === "pins";
    return this.hasAttribute("review") || this.#defaultMode === "pins";
  }

  connectedCallback() {
    if (this.#shadow.childElementCount) return;
    // A constructed stylesheet works under a Content-Security-Policy that refuses inline styles.
    const style = new CSSStyleSheet();
    style.replaceSync(STYLE);
    this.#shadow.adoptedStyleSheets = [style];
    this.#shadow.innerHTML = TEMPLATE;
    this.#bind();
    // Outside the shadow root a key's target is this element, not the text field, so a page's
    // single-key shortcuts would fire while someone types here.
    for (const type of ["keydown", "keypress", "keyup"]) this.addEventListener(type, (e) => e.stopPropagation());
    window.addEventListener("storage", this.#onStorage);
    if (!this.#local && session.get(this.#draftKey) !== null) this.open();
  }

  disconnectedCallback() {
    window.removeEventListener("storage", this.#onStorage);
  }

  get #relay() {
    const value = this.getAttribute("relay") || servedOrigin;
    if (!value) return "";
    try {
      const url = new URL(value, location.href);
      if (this.#local && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return "";
      return ["http:", "https:"].includes(url.protocol) ? url.origin : "";
    } catch { return ""; }
  }

  /** The product attribute, or the one the relay knows this page's origin by. */
  get #product() { return this.getAttribute("product") || this.#knownProduct; }

  get #tokenKey() { return scoped(TOKEN_KEY, this.#relay); }
  get #loginKey() { return scoped(LOGIN_KEY, this.#relay); }
  get #draftKey() { return scoped(DRAFT_KEY, this.#relay); }

  /** Elements in this sheet's own shadow root. @param {string} selector @returns {any} */
  #$(selector) {
    return this.#shadow.querySelector(selector);
  }

  /** Captures the screen first, so the sheet itself isn't in the screenshot, then shows the sheet. */
  async open() {
    const dialog = this.#$("dialog");
    if (dialog.open || this.#opening) return;
    this.#opening = true;
    try {
      await this.#openSheet(dialog);
    } finally {
      this.#opening = false;
    }
  }

  /** @param {HTMLDialogElement} dialog */
  async #openSheet(dialog) {
    this.#reset();
    const [blob] = await Promise.all([this.#captureDefault().catch(() => null), this.#loadSettings()]);
    await this.#setImage(blob);
    const draft = this.#local ? null : session.get(this.#draftKey);
    if (draft !== null) {
      this.#$("#fb-message").value = draft;
      session.set(this.#draftKey, null);
    }
    const submit = this.#$(".compose .primary");
    submit.textContent = this.#sendLabel;
    submit.disabled = !this.#relay;
    if (!this.#relay) this.#status(this.#local ? "Set the relay to your local feedback server’s loopback URL." : "Set the widget’s relay attribute to the feedback server’s URL.");
    this.#renderSender();
    this.#$(".policy").hidden = !this.#privacy;
    if (this.#privacy) this.#$(".policy a").href = this.#privacy;
    this.dataset.feedbackPageTheme = pageTheme();
    dialog.showModal();
    this.#redraw();
    // On touch screens, focusing the field would raise the keyboard before the tester has looked at the screenshot.
    if (this.#image) this.#$("canvas").focus({ preventScroll: true });
    else if (matchMedia("(pointer: fine)").matches) this.#$("#fb-message").focus({ preventScroll: true });
    else this.#$(".close").focus({ preventScroll: true });
    this.#verifySender();
  }

  close() {
    this.#closeMenu();
    this.#$("dialog").close();
  }

  get #sendLabel() { return this.#review ? "Save review" : "Send"; }

  #openMenu() {
    if (!this.#canAssign || this.#sending) return;
    const menu = this.#$(".send-menu");
    menu.querySelector('[data-action="send"]').textContent = this.#sendLabel;
    menu.querySelector('[data-action="send-assign"]').textContent = `${this.#sendLabel} and assign to @${this.#assignee}`;
    menu.hidden = false;
    menu.querySelector('[data-action="send-assign"]').focus({ preventScroll: true });
  }

  #closeMenu() {
    if (this.#holdTimer) clearTimeout(this.#holdTimer);
    this.#holdTimer = null;
    this.#$(".send-menu").hidden = true;
  }

  async #loadSettings() {
    this.#defaultMode = "pins";
    this.#assignee = null;
    this.#privacy = "";
    if (this.#local || !this.#relay) return;
    const query = new URLSearchParams(this.#product ? { product: this.#product } : {});
    try {
      const res = await fetch(this.#relay + "/v1/settings?" + query, { cache: "no-store", signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const settings = await res.json();
        if (typeof settings.product === "string") this.#knownProduct = settings.product;
        this.#offersSignIn = settings.signIn !== false;
        this.#defaultMode = settings.reviewMode === "markup" ? "markup" : "pins";
        this.#assignee = typeof settings.assignee === "string" && settings.assignee ? settings.assignee : null;
        this.#privacy = typeof settings.privacy === "string" && settings.privacy.startsWith("https://") ? settings.privacy : "";
      }
    } catch { /* Without settings the sheet opens on pins. */ }
  }

  async #captureDefault() {
    if (this.capture) return await this.capture();
    const { domToBlob } = await import("modern-screenshot");
    // modern-screenshot waits for every image on the page to load, and a lazy
    // image below the fold never starts, so each would hold the capture for
    // the library's 30-second timeout. Its clones load eagerly anyway.
    for (const img of document.querySelectorAll("img")) {
      if (img.loading === "lazy" && !img.complete) img.loading = "eager";
    }
    // A viewport-sized render with the page shifted up by the scroll offset:
    // content lands where the tester saw it, and fixed elements (a rail, a
    // header) stay at their viewport positions instead of the page's top.
    return domToBlob(document.documentElement, {
      backgroundColor: pageBackground(),
      scale: Math.min(window.devicePixelRatio || 1, 2),
      width: window.innerWidth,
      height: window.innerHeight,
      style: { marginTop: `-${window.scrollY}px`, marginLeft: `-${window.scrollX}px` },
      filter: (node) => node !== this && !(node instanceof Element && node.hasAttribute("data-revision-ignore")),
    });
  }

  async #captureScreen() {
    // preferCurrentTab is Chrome's; other browsers ignore it.
    /** @type {DisplayMediaStreamOptions & { preferCurrentTab?: boolean }} */
    const options = { video: { displaySurface: "browser" }, preferCurrentTab: true };
    const stream = await navigator.mediaDevices.getDisplayMedia(options);
    try {
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context2d(canvas).drawImage(video, 0, 0);
      return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    } finally {
      stream.getTracks().forEach((t) => t.stop());
    }
  }

  /** @param {Blob | null} blob */
  async #setImage(blob) {
    this.#image?.close();
    this.#image = blob ? await createImageBitmap(blob).catch(() => null) : null;
    this.#shapes = [];
    this.#draft = null;
    this.#notes = [];
    this.#press = null;
    this.#showCursor = false;
    this.#cursor = { x: 0.5, y: 0.5 };
    if (this.#editing < 0) this.#wholeMessage = this.#$("#fb-message").value;
    this.#hideEditor();
    const image = this.#image;
    const canvas = this.#$("canvas");
    this.#$(".empty").hidden = Boolean(image);
    for (const selector of [".frame", ".tools", ".hint"]) this.#$(selector).hidden = !image;
    if (image) {
      canvas.width = image.width;
      canvas.height = image.height;
    }
    const dialog = this.#$("dialog");
    dialog.classList.toggle("surface", Boolean(image));
    if (image) dialog.style.setProperty("--frame-ratio", String(image.width / image.height));
    this.#$("#fb-title").textContent = this.#review ? "Page review" : "Send feedback";
    this.#$("#fb-message").placeholder = image ? "Anything about the whole screen?" : "What happened?";
    canvas.setAttribute("aria-label", "Screenshot. Tap or click a spot to comment on it, or drag across an area. With the keyboard, move with the arrow keys and press Enter to comment.");
    this.#renderNotes();
    this.#selectTool(this.#review ? "comment" : "pen");
  }

  #reset() {
    this.#$("dialog").removeAttribute("aria-label");
    this.#$(".compose").hidden = false;
    this.#$(".done").hidden = true;
    this.#editing = -1;
    this.#wholeMessage = "";
    this.#$("#fb-message").value = "";
    this.#status("");
    this.#sending = false;
    this.#$(".compose .primary").disabled = false;
    this.#$('[data-action="undo"]').disabled = true;
    this.#closeMenu();
    this.#held = false;
  }

  #bind() {
    const root = this.#shadow;
    root.addEventListener("click", (e) => {
      const target = /** @type {HTMLElement} */ (e.target).closest("button");
      if (!target) return;
      if (target.dataset.tool) this.#selectTool(/** @type {Tool} */ (target.dataset.tool));
      if (target.dataset.note !== undefined) this.#edit(Number(target.dataset.note));
      const action = target.dataset.action;
      if (action === "close") this.close();
      if (action === "draw") this.#selectTool(this.#tool === "comment" ? "pen" : "comment");
      if (action === "save-note" && this.#commitEditor()) this.#focusCanvas();
      if (action === "remove-note") this.#removeEditing();
      if (action === "undo") this.#undo();
      if (action === "sign-in") this.#signIn();
      if (action === "sign-out") this.#endSignIn();
      if (action === "send" || action === "send-assign") {
        this.#closeMenu();
        this.#send(action === "send-assign");
      }
      if (action === "capture-screen") this.#captureScreen().then((b) => this.#setImage(b)).catch(() => this.#status("The screen wasn't captured."));
    });
    this.#$("form").addEventListener("submit", /** @param {SubmitEvent} e */ (e) => {
      e.preventDefault();
      this.#send(false);
    });
    // A tap sends. A long press, a right-click or the context-menu key opens the menu with Send and assign.
    const submit = this.#$(".compose .primary");
    submit.addEventListener("pointerdown", /** @param {PointerEvent} e */ (e) => {
      this.#held = false;
      if (!this.#canAssign || e.button !== 0) return;
      this.#holdTimer = setTimeout(() => {
        this.#holdTimer = null;
        this.#held = true;
        this.#openMenu();
      }, LONG_PRESS_MS);
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
      submit.addEventListener(type, () => {
        if (this.#holdTimer) clearTimeout(this.#holdTimer);
        this.#holdTimer = null;
      });
    }
    submit.addEventListener("click", /** @param {MouseEvent} e */ (e) => {
      if (!this.#held) return;
      this.#held = false;
      e.preventDefault();
    });
    submit.addEventListener("contextmenu", /** @param {MouseEvent} e */ (e) => {
      if (!this.#canAssign) return;
      e.preventDefault();
      this.#openMenu();
    });
    // A press anywhere outside the menu and the button closes it.
    this.#$("dialog").addEventListener("pointerdown", /** @param {PointerEvent} e */ (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      if (!target.closest(".send")) this.#closeMenu();
    });
    // Escape closes an open comment before it closes the sheet.
    this.#$("dialog").addEventListener("cancel", /** @param {Event} e */ (e) => {
      if (!this.#$(".send-menu").hidden) {
        e.preventDefault();
        this.#closeMenu();
        submit.focus();
        return;
      }
      if (this.#editing < 0) return;
      e.preventDefault();
      this.#cancelEditor();
    });
    this.#$("#fb-message").addEventListener("keydown", /** @param {KeyboardEvent} e */ (e) => {
      if (this.#editing < 0) return;
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (this.#commitEditor()) this.#focusCanvas();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.#cancelEditor();
      }
    });
    // Keep the editor in sight when an on-screen keyboard resizes the visual viewport.
    window.visualViewport?.addEventListener("resize", () => {
      if (this.#editing >= 0) this.#$(".note-editor").scrollIntoView({ block: "nearest" });
    });
    const canvas = this.#$("canvas");
    canvas.addEventListener("keydown", /** @param {KeyboardEvent} e */ (e) => {
      if (this.#tool !== "comment" || !this.#image) return;
      const step = e.shiftKey ? 0.05 : 0.01;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.#showCursor = false;
        this.#tapAt({ ...this.#cursor });
        return;
      }
      const { x, y } = this.#cursor;
      if (e.key === "ArrowLeft") this.#cursor.x = Math.max(0, x - step);
      else if (e.key === "ArrowRight") this.#cursor.x = Math.min(1, x + step);
      else if (e.key === "ArrowUp") this.#cursor.y = Math.max(0, y - step);
      else if (e.key === "ArrowDown") this.#cursor.y = Math.min(1, y + step);
      else return;
      e.preventDefault();
      this.#showCursor = true;
      this.#redraw();
    });
    canvas.addEventListener("blur", () => {
      if (!this.#showCursor) return;
      this.#showCursor = false;
      this.#redraw();
    });
    canvas.addEventListener("pointerdown", /** @param {PointerEvent} e */ (e) => this.#pointerDown(e));
    canvas.addEventListener("pointermove", /** @param {PointerEvent} e */ (e) => this.#pointerMove(e));
    canvas.addEventListener("pointerup", /** @param {PointerEvent} e */ (e) => this.#pointerUp(e));
    canvas.addEventListener("pointercancel", () => {
      this.#press = null;
      this.#draft = null;
      this.#redraw();
    });
  }

  /** Comment is the default tool; Draw holds the pen, box and redaction. @param {Tool} tool */
  #selectTool(tool) {
    if (tool !== "comment" && !this.#commitEditor()) return;
    this.#tool = tool;
    const drawing = tool !== "comment";
    this.#$("#fb-draw").hidden = !drawing;
    this.#$('[data-action="draw"]').setAttribute("aria-expanded", String(drawing));
    this.#$("#fb-hint").textContent = drawing
      ? "Drag on the screenshot to draw. Redactions hide that part of the image. Choose Comment to go back."
      : "Comment on the whole screen, or tap a spot or drag across an area to pin your comment.";
    for (const b of this.#shadow.querySelectorAll("[data-tool]")) b.setAttribute("aria-pressed", String(b.getAttribute("data-tool") === tool));
    this.#redraw();
  }

  #focusCanvas() {
    if (this.#image) this.#$("canvas").focus({ preventScroll: true });
  }

  /** A tap, or Enter at the keyboard cursor: revise the area under it, or place a new point. @param {Point} at */
  #tapAt(at) {
    const area = this.#fresh ? -1 : this.#areaAt(at);
    if (area >= 0) this.#edit(area);
    else this.#addNote({ x: at.x, y: at.y, text: "" });
  }

  /** The smallest region containing a point, or -1. @param {Point} at */
  #areaAt(at) {
    let found = -1;
    let size = Infinity;
    this.#notes.forEach((note, index) => {
      if (note.w === undefined || note.h === undefined) return;
      const inside = at.x >= note.x && at.x <= note.x + note.w && at.y >= note.y && at.y <= note.y + note.h;
      if (inside && note.w * note.h < size) {
        found = index;
        size = note.w * note.h;
      }
    });
    return found;
  }

  /** @param {Note} note */
  #addNote(note) {
    const input = this.#$("#fb-message");
    if (this.#fresh) {
      this.#notes[this.#editing] = { ...note, text: input.value };
      this.#openEditor(this.#editing, true);
      return;
    }
    if (this.#editing >= 0) {
      this.#status("Save this edit or press Escape before placing another comment.");
      return;
    }
    if (this.#notes.length >= MAX_NOTES) {
      this.#status(`Use up to ${MAX_NOTES} comments.`);
      return;
    }
    // The current whole-screen draft becomes this pin. It must not also be sent as a message.
    this.#wholeMessage = "";
    this.#notes.push({ ...note, text: input.value });
    this.#openEditor(this.#notes.length - 1, true);
  }

  /** @param {number} index */
  #edit(index) {
    if (index === this.#editing) {
      this.#$("#fb-message").focus();
      return;
    }
    // Saving the open comment may drop an empty one and shift the numbers.
    const note = this.#notes[index];
    if (!note || !this.#commitEditor()) return;
    this.#wholeMessage = this.#$("#fb-message").value;
    this.#openEditor(this.#notes.indexOf(note), false);
  }

  /** @param {number} index @param {boolean} fresh */
  #openEditor(index, fresh) {
    if (this.#tool !== "comment") this.#selectTool("comment");
    this.#editing = index;
    this.#fresh = fresh;
    const note = this.#notes[index];
    const editor = this.#$(".composer");
    editor.classList.add("note-editor");
    this.#$(".editor-actions").hidden = false;
    const label = editor.querySelector("label");
    label.classList.remove("visually-hidden");
    label.textContent = `${note.w === undefined ? "Comment" : "Area comment"} ${index + 1}`;
    const input = this.#$("#fb-message");
    input.maxLength = MAX_NOTE_CHARS;
    input.value = note.text;
    input.placeholder = note.w === undefined ? "What about this spot?" : "What about this area?";
    this.#$("dialog").classList.add("editing");
    this.#status("");
    this.#renderNotes();
    this.#redraw();
    input.focus({ preventScroll: true });
    editor.scrollIntoView({ block: "nearest" });
  }

  /** Saves the open comment, or drops it when it's empty. False when it can't be saved. */
  #commitEditor() {
    const index = this.#editing;
    if (index < 0) return true;
    const input = this.#$("#fb-message");
    const text = input.value.trim();
    if (!text) {
      this.#notes.splice(index, 1);
      this.#hideEditor();
      return true;
    }
    const others = this.#notes.reduce((sum, note, i) => sum + (i === index ? 0 : note.text.length), 0);
    if (others + text.length > MAX_NOTE_CHARS) {
      this.#status(`Comments can total ${MAX_NOTE_CHARS.toLocaleString()} characters. Shorten this comment before saving it.`);
      input.focus();
      return false;
    }
    this.#notes[index].text = text;
    this.#hideEditor();
    return true;
  }

  /** Escape: a comment placed just now is discarded; an existing one keeps its saved text. */
  #cancelEditor() {
    const index = this.#editing;
    if (index < 0) return;
    if (this.#fresh || !this.#notes[index].text) this.#notes.splice(index, 1);
    this.#hideEditor();
    this.#focusCanvas();
  }

  #removeEditing() {
    const index = this.#editing;
    if (index < 0) return;
    this.#notes.splice(index, 1);
    this.#hideEditor();
    this.#status(`Comment ${index + 1} removed.`);
    this.#focusCanvas();
  }

  #hideEditor() {
    this.#editing = -1;
    this.#fresh = false;
    const editor = this.#$(".composer");
    editor.classList.remove("note-editor");
    const label = editor.querySelector("label");
    label.classList.add("visually-hidden");
    label.textContent = "Message about the whole screen";
    this.#$(".editor-actions").hidden = true;
    const input = this.#$("#fb-message");
    input.maxLength = 5000;
    input.value = this.#wholeMessage;
    input.placeholder = this.#image ? "Anything about the whole screen?" : "What happened?";
    this.#$("dialog").classList.remove("editing");
    this.#renderNotes();
    this.#redraw();
  }

  /** The numbered dots and regions over the screenshot, and the same comments as a list. */
  #renderNotes() {
    const marks = this.#$(".marks");
    const list = this.#$(".note-list");
    marks.replaceChildren();
    list.replaceChildren();
    list.hidden = this.#notes.length === (this.#fresh ? 1 : 0);
    this.#notes.forEach((note, index) => {
      const number = String(index + 1);
      const area = note.w !== undefined && note.h !== undefined;
      const active = index === this.#editing;
      const kind = area ? "Area comment" : "Comment";
      if (area) {
        const box = document.createElement("div");
        box.className = "region" + (active ? " active" : "");
        Object.assign(box.style, { left: `${note.x * 100}%`, top: `${note.y * 100}%`, width: `${(note.w ?? 0) * 100}%`, height: `${(note.h ?? 0) * 100}%` });
        marks.append(box);
      }
      const mark = document.createElement("button");
      mark.type = "button";
      mark.className = "mark" + (area ? " area" : "") + (active ? " active" : "");
      mark.dataset.note = String(index);
      // The list below is the keyboard path; the marks are for pointers.
      mark.tabIndex = -1;
      mark.setAttribute("aria-label", `${kind} ${number}: ${note.text || "new"}`);
      Object.assign(mark.style, { left: `${note.x * 100}%`, top: `${note.y * 100}%` });
      const dot = document.createElement("span");
      dot.textContent = number;
      mark.appendChild(dot);
      marks.append(mark);

      if (active && this.#fresh) return;
      const item = document.createElement("li");
      item.className = active ? "active" : "";
      const badge = document.createElement("span");
      badge.className = "num" + (area ? " area" : "");
      badge.textContent = number;
      badge.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.className = "note-text";
      text.textContent = note.text;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "q-btn q-btn--outline q-state q-focusable";
      edit.dataset.note = String(index);
      edit.textContent = "Edit";
      edit.setAttribute("aria-label", `Edit ${kind.toLowerCase()} ${number}`);
      for (const child of [badge, text, edit]) item.appendChild(child);
      list.append(item);
    });
  }

  // Shapes are kept in image pixels, so the flattened PNG matches what was drawn at any display size.
  /** @param {PointerEvent} e @returns {Point} */
  #point(e) {
    const canvas = this.#$("canvas");
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x: Math.min(canvas.width, Math.max(0, x)), y: Math.min(canvas.height, Math.max(0, y)) };
  }

  /** @param {PointerEvent} e @returns {Point} */
  #normal(e) {
    const canvas = this.#$("canvas");
    const p = this.#point(e);
    return { x: p.x / canvas.width, y: p.y / canvas.height };
  }

  /** Image pixels per CSS pixel, so marks keep their on-screen size at any zoom. */
  #scale() {
    const canvas = this.#$("canvas");
    const width = canvas.getBoundingClientRect().width;
    return width ? canvas.width / width : 1;
  }

  /** @param {PointerEvent} e */
  #pointerDown(e) {
    if (!this.#image || e.button > 0 || this.#press || this.#draft) return;
    /** @type {HTMLElement} */ (e.target).setPointerCapture(e.pointerId);
    e.preventDefault();
    this.#showCursor = false;
    if (this.#tool === "comment") {
      this.#press = { id: e.pointerId, x: e.clientX, y: e.clientY, at: this.#normal(e), region: null };
      return;
    }
    const p = this.#point(e);
    const tool = this.#tool;
    this.#draft = tool === "pen" ? { tool, points: [p] } : { tool, from: p, to: p };
  }

  /** @param {PointerEvent} e */
  #pointerMove(e) {
    const press = this.#press;
    if (press) {
      if (press.id !== e.pointerId) return;
      if (!press.region && Math.hypot(e.clientX - press.x, e.clientY - press.y) < TAP_SLOP) return;
      const to = this.#normal(e);
      const x = Math.min(press.at.x, to.x);
      const y = Math.min(press.at.y, to.y);
      press.region = { x, y, w: Math.max(press.at.x, to.x) - x, h: Math.max(press.at.y, to.y) - y, text: "" };
      this.#redraw();
      return;
    }
    const draft = this.#draft;
    if (!draft) return;
    const p = this.#point(e);
    if (draft.tool === "pen") draft.points.push(p);
    else draft.to = p;
    this.#redraw();
  }

  /** @param {PointerEvent} e */
  #pointerUp(e) {
    const press = this.#press;
    if (press) {
      if (press.id !== e.pointerId) return;
      this.#press = null;
      const region = press.region;
      const rect = this.#$("canvas").getBoundingClientRect();
      // A sliver too thin to see as an area counts as a tap where the press began.
      const visible = region && (region.w ?? 0) * rect.width >= TAP_SLOP && (region.h ?? 0) * rect.height >= TAP_SLOP;
      if (region && visible) this.#addNote(region);
      else this.#tapAt(press.at);
      this.#redraw();
      return;
    }
    this.#endShape();
  }

  #endShape() {
    const draft = this.#draft;
    if (!draft) return;
    this.#draft = null;
    // A tap with a drawing tool leaves nothing to undo.
    const size = draft.tool === "pen" ? draft.points.length > 1 : draft.from.x !== draft.to.x && draft.from.y !== draft.to.y;
    if (size) {
      this.#shapes.push(draft);
      this.#$('[data-action="undo"]').disabled = false;
    }
    this.#redraw();
  }

  #undo() {
    this.#shapes.pop();
    this.#$('[data-action="undo"]').disabled = this.#shapes.length === 0;
    this.#redraw();
  }

  /** @param {Context2D} [ctx] */
  #redraw(ctx = context2d(this.#$("canvas"))) {
    const image = this.#image;
    if (!image) return;
    ctx.drawImage(image, 0, 0);
    const weight = Math.max(4, Math.round(image.width / 150));
    for (const shape of this.#draft ? [...this.#shapes, this.#draft] : this.#shapes) drawShape(ctx, shape, weight);
    // Comments are review data, drawn over the canvas as elements. Only drawings and redactions belong in the saved pixels.
    if (ctx.canvas !== this.#$("canvas")) return;
    const scale = this.#scale();
    // The canvas can't read a custom property, so the theme's two colours are resolved from the host.
    const theme = getComputedStyle(this);
    const accent = theme.getPropertyValue("--fb-note").trim() || RED;
    const onAccent = theme.getPropertyValue("--fb-note-edge").trim() || NOTE_EDGE;
    const region = this.#press?.region;
    if (region) {
      ctx.save();
      ctx.setLineDash([6 * scale, 4 * scale]);
      ctx.fillStyle = accent;
      const rect = /** @type {const} */ ([region.x * image.width, region.y * image.height, (region.w ?? 0) * image.width, (region.h ?? 0) * image.height]);
      ctx.globalAlpha = 0.15;
      ctx.fillRect(...rect);
      ctx.globalAlpha = 1;
      // A solid on-accent line with the dashed accent line on top.
      ctx.lineWidth = 4 * scale;
      ctx.strokeStyle = onAccent;
      ctx.save();
      ctx.setLineDash([]);
      ctx.strokeRect(...rect);
      ctx.restore();
      ctx.lineWidth = 2 * scale;
      ctx.strokeStyle = accent;
      ctx.strokeRect(...rect);
      ctx.restore();
    }
    if (this.#showCursor && this.#tool === "comment") {
      const x = this.#cursor.x * image.width;
      const y = this.#cursor.y * image.height;
      ctx.save();
      ctx.lineWidth = 2 * scale;
      ctx.strokeStyle = onAccent;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x, y, 14 * scale, 0, 2 * Math.PI);
      ctx.globalAlpha = 0.45;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      // The crosshair: on-accent under accent.
      for (const [width, colour] of /** @type {const} */ ([[4, onAccent], [2, accent]])) {
        ctx.lineWidth = width * scale;
        ctx.strokeStyle = colour;
        ctx.beginPath();
        ctx.moveTo(x - 20 * scale, y);
        ctx.lineTo(x + 20 * scale, y);
        ctx.moveTo(x, y - 20 * scale);
        ctx.lineTo(x, y + 20 * scale);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** The screenshot with its markup, as one image under the relay's 10 MB limit. */
  async #flatten() {
    const image = this.#image;
    if (!image) return null;
    let scale = 1;
    for (let attempt = 0; attempt < 4; attempt++) {
      const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
      const ctx = context2d(canvas);
      ctx.scale(scale, scale);
      this.#redraw(ctx);
      const png = await canvas.convertToBlob({ type: "image/png" });
      if (png.size <= MAX_IMAGE_BYTES) return png;
      const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
      if (jpeg.size <= MAX_IMAGE_BYTES) return jpeg;
      scale *= 0.7;
    }
    return null;
  }

  #defaultMeta() {
    const extra = typeof this.meta === "function" ? this.meta() : this.meta;
    return {
      platform: "web",
      userAgent: navigator.userAgent,
      locale: navigator.language,
      route: location.pathname,
      uptime: Math.round(performance.now() / 1000),
      ...(extra || {}),
    };
  }

  /** @param {boolean} assign Send and assign: the relay assigns the issue to the product's assignee. */
  async #send(assign) {
    if (this.#sending || !this.#relay) return;
    if (assign && !this.#canAssign) return;
    if (!this.#commitEditor()) return;
    const message = this.#$("#fb-message").value.trim();
    const notes = this.#notes;
    // A message alone, comments alone, or both.
    if (!message && !notes.length) {
      this.#status(this.#image ? "Tap the screenshot to comment, or write a message." : "Write a message first.");
      this.#$("#fb-message").focus();
      return;
    }
    this.#sending = true;
    this.#$(".compose .primary").disabled = true;
    this.#status("Sending…");
    try {
      const form = new FormData();
      form.set("product", this.#product);
      form.set("message", message);
      form.set("meta", JSON.stringify(this.#defaultMeta()));
      if (assign) form.set("assign", "1");
      const image = await this.#flatten();
      if (!image && notes.length) {
        this.#status("The page image could not be saved. Retry to keep the comment locations.");
        return;
      }
      if (image && (this.#review || notes.length)) {
        form.set("review", "1");
        form.set("pins", JSON.stringify(notes));
      }
      if (image) form.set("image", image, image.type === "image/png" ? "screenshot.png" : "screenshot.jpg");
      const token = this.#local ? null : storage.get(this.#tokenKey);
      const res = await fetch(`${this.#relay}/v1/reports`, {
        method: "POST",
        body: form,
        headers: token ? { Authorization: `token ${token}` } : {},
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) {
        this.#signOut();
        this.#status("Your GitHub sign-in expired. Sign in again, or send without it.");
        return;
      }
      if (!res.ok) {
        this.#status(body.message || "The feedback wasn't sent. Try again.");
        return;
      }
      this.#showDone(body);
      this.dispatchEvent(new CustomEvent("feedback-sent", { detail: body, bubbles: true }));
    } catch {
      this.#status("The feedback wasn't sent. Check the connection and try again.");
    } finally {
      this.#sending = false;
      this.#$(".compose .primary").disabled = false;
    }
  }

  /** @param {{ issue?: string, number: number, title?: string, as: string, adapter?: string, review?: string, screenshot?: string, assignee?: string, assigned?: boolean }} result */
  #showDone({ issue, number, title, as, adapter, review, screenshot, assignee, assigned }) {
    this.#$("dialog").classList.remove("surface", "editing");
    this.#$("dialog").setAttribute("aria-label", as === "inbox" ? INBOX_COPY.label : "Review saved");
    this.#$(".compose").hidden = true;
    this.#$(".done").hidden = false;
    if (as === "inbox") {
      // Kept by the relay until the team triages it: no issue exists yet, so there is nothing to link.
      this.#$(".done-text").textContent = "Sent. " + INBOX_COPY.sent(number, !adapter && Boolean(storage.get(this.#tokenKey)));
      this.#$(".review-link").hidden = true;
      this.#$(".issue-link").hidden = true;
      this.#$(".done .close").focus();
      return;
    }
    const isLocal = as === "local";
    const receipt = screenshot === "missing" ? " The screenshot could not be saved."
      : screenshot === "attachment" ? " Screenshot attached."
      : screenshot === "branch" ? " Screenshot saved in the repository."
      : screenshot === "none" ? " No screenshot was submitted." : "";
    const sent = isLocal ? "Saved for review."
      : assignee && assigned ? `Sent and assigned to @${assignee}.`
      : assignee ? `Sent. GitHub didn't assign @${assignee}.`
      : "Sent.";
    this.#$(".done-text").textContent = sent + receipt;
    const reviewLink = this.#$(".review-link");
    reviewLink.hidden = !review;
    if (review) {
      reviewLink.href = review;
      reviewLink.textContent = "Open review";
    }
    const link = this.#$(".issue-link");
    // Every filed report links its issue. On a private repo, a sender without read access gets GitHub's 404.
    const filed = !isLocal && Boolean(issue);
    link.hidden = !filed;
    if (filed) {
      link.href = issue;
      // The issue's own title; a relay older than the title field gets the number.
      link.textContent = title || `Issue #${number}`;
    }
    this.#$(".done .close").focus();
  }

  /** @param {string} text */
  #status(text) {
    this.#$(".status").textContent = text;
  }

  #renderSender() {
    const row = this.#$(".sender");
    row.hidden = this.#local || !this.#relay || (!this.#offersSignIn && !storage.get(this.#tokenKey));
    if (row.hidden) return;
    const login = storage.get(this.#loginKey);
    if (storage.get(this.#tokenKey)) {
      row.innerHTML = `<span></span><button type="button" class="q-btn q-btn--outline q-state q-focusable" data-action="sign-out">Sign out</button>`;
      const who = login ? `Sending as @${login}` : "Signed in with GitHub";
      row.querySelector("span").textContent = this.#canAssign ? `${who}. Hold ${this.#sendLabel} to assign it.` : who;
    } else {
      row.innerHTML = `<span></span><button type="button" class="q-btn q-btn--outline q-state q-focusable" data-action="sign-in">Sign in with GitHub</button>`;
      row.querySelector("span").textContent = "Replies reach you through GitHub only when you're signed in.";
    }
  }

  /** Checks the stored token still works and refreshes the login shown in the sheet. */
  async #verifySender() {
    if (this.#local || !this.#relay) return;
    const relay = this.#relay;
    const token = storage.get(this.#tokenKey);
    if (!token) return;
    const product = encodeURIComponent(this.#product);
    const res = await fetch(`${relay}/v1/whoami?product=${product}`, { headers: { Authorization: `token ${token}` } }).catch(() => null);
    if (!res || this.#relay !== relay || token !== storage.get(this.#tokenKey)) return;
    if (res.status === 401) {
      this.#signOut();
      return;
    }
    if (!res.ok) return;
    const { login, canWrite } = await res.json();
    storage.set(this.#loginKey, login);
    this.#canWrite = canWrite === true;
    this.#renderSender();
  }

  /** Opens GitHub sign-in, for a developer menu in a product whose settings leave it out of the sheet. */
  async signIn() {
    if (this.#local || !this.#relay) return;
    if (!this.#product) await this.#loadSettings();
    this.#signIn();
  }

  #signIn() {
    const back = location.origin + location.pathname + location.search;
    session.set(SIGNIN_RELAY, this.#relay);
    const url = `${this.#relay}/v1/auth/start?product=${encodeURIComponent(this.#product)}&return=${encodeURIComponent(back)}`;
    const popup = window.open(url, POPUP_PREFIX + crypto.getRandomValues(new Uint32Array(2)).join("-"), "popup,width=520,height=720");
    if (popup) {
      // A fresh popup inherits this tab's sessionStorage at open time.
      session.set(SIGNIN_RELAY, null);
      return;
    }
    // The frozen frame, its comments and drawings belong together. Keep them when a popup is blocked.
    if (this.#image) {
      session.set(SIGNIN_RELAY, null);
      this.#status("Allow pop-ups to sign in, or save this review without signing in.");
      return;
    }
    // Text-only drafts can resume after signing in in this tab.
    session.set(this.#draftKey, this.#$("#fb-message").value);
    location.assign(url);
  }

  /** The sender's own sign-out ends the sign-in for every product that shares it. */
  #endSignIn() {
    const token = storage.get(this.#tokenKey);
    if (token) fetch(`${this.#relay}/v1/auth/signout`, { method: "POST", headers: { Authorization: "token " + token }, keepalive: true }).catch(() => {});
    this.#signOut();
  }

  #signOut() {
    storage.set(this.#tokenKey, null);
    storage.set(this.#loginKey, null);
    this.#canWrite = false;
    this.#closeMenu();
    this.#renderSender();
  }

  // The popup stores the token; the opener hears about it through the storage event.
  /** @param {StorageEvent} e */
  #onStorage = (e) => {
    if (e.key !== this.#tokenKey) return;
    this.#renderSender();
    this.#verifySender();
  };
}

/** @param {Context2D} ctx @param {Shape} shape @param {number} weight */
function drawShape(ctx, shape, weight) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = weight;
  ctx.strokeStyle = INK;
  if (shape.tool === "pen") {
    ctx.beginPath();
    shape.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  } else {
    const x = Math.min(shape.from.x, shape.to.x);
    const y = Math.min(shape.from.y, shape.to.y);
    const w = Math.abs(shape.to.x - shape.from.x);
    const h = Math.abs(shape.to.y - shape.from.y);
    if (shape.tool === "redact") {
      ctx.fillStyle = "#000";
      ctx.fillRect(x, y, w, h);
    } else {
      ctx.strokeRect(x, y, w, h);
    }
  }
  ctx.restore();
}

/**
 * A 2D context; only fails when the browser is out of canvas memory, which the sheet can't recover from.
 * @overload @param {HTMLCanvasElement} canvas @returns {CanvasRenderingContext2D}
 * @overload @param {OffscreenCanvas} canvas @returns {OffscreenCanvasRenderingContext2D}
 * @param {HTMLCanvasElement | OffscreenCanvas} canvas
 */
function context2d(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas context");
  return ctx;
}

absorbSignIn();
if (!customElements.get("feedback-widget")) customElements.define("feedback-widget", FeedbackWidget);

// A distinct constructor keeps the legacy tag and named export usable.
class ArtifactFeedback extends FeedbackWidget {}
if (!customElements.get("artifact-feedback")) customElements.define("artifact-feedback", ArtifactFeedback);
export { FeedbackWidget, ArtifactFeedback };
