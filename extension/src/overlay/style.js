// The overlay's look, taken from client/feedback.js (the web widget's full-screen
// "surface" layout, its colours, pins and regions) so a report looks the same however
// it was made. Changes to the widget's visual language belong there first.

import { OVERLAY, RED, RED_HEX } from "../../../client/quantum.js";

export const INK = "#ff3b30";
// NOTE is for canvases and PDFs; RED is the same red for the page.
export const NOTE = RED_HEX;
export const NOTE_EDGE = "#0b0d12";

export const STYLE = OVERLAY + `
:host { all: initial; position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; display: block !important; --fb-note: ${RED}; --fb-note-edge: ${NOTE_EDGE}; color-scheme: light; }
:host([data-theme="dark"]) { color-scheme: dark; }
:host([data-mode="away"]) { inset: auto 0 16px 0 !important; pointer-events: none; }
:host([data-mode="hidden"]) { display: none !important; }
* { box-sizing: border-box; }
.sheet, .away { --fb-bg: var(--surface-dp01); background: var(--fb-bg); }
.sheet { position: absolute; inset: 0; display: grid; grid-template-columns: minmax(0, 1fr) min(24rem, 40vw); grid-template-rows: auto minmax(0, 1fr); grid-template-areas: "stage header" "stage panel"; }
.sheet > header { grid-area: header; display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); padding: var(--space-12) var(--space-16) var(--space-4); }
.stage { grid-area: stage; position: relative; display: grid; place-items: center; min-height: 0; background: color-mix(in srgb, var(--on-surface) 8%, var(--surface)); container-type: size; overflow: hidden; }
.frame { position: relative; width: min(calc(100cqw - 32px), calc((100cqh - 32px) * var(--frame-ratio, 1.6))); aspect-ratio: var(--frame-ratio, 1.6); box-shadow: var(--shadow-4); }
.frame canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
.panel { grid-area: panel; display: flex; flex-direction: column; gap: var(--space-12); min-width: 0; overflow-y: auto; overscroll-behavior: contain; overflow-wrap: anywhere; padding: var(--space-8) var(--space-16) var(--space-16); }
/* A 36px button or select keeps a 44px target. Rows are 8px apart or more, so two targets never overlap. */
.q-btn { flex: none; overflow: visible; }
.q-btn::after { content: ""; position: absolute; inset: min(0px, (100% - 44px) / 2) 0; }
.select { position: relative; display: inline-flex; min-width: 0; padding-block: var(--space-4); margin-block: calc(-1 * var(--space-4)); }
.select select { appearance: none; width: 100%; padding-inline-end: 40px; text-overflow: ellipsis; }
.select svg { position: absolute; top: 12px; right: 12px; pointer-events: none; }
canvas:focus-visible, input:focus-visible, summary:focus-visible, .thumb:focus-visible, a:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.q-btn[aria-pressed="true"] { background: var(--default-fill); color: var(--on-default-fill); border-color: var(--default-fill); }
.close { margin-right: calc(-1 * var(--space-8)); }
.hint { margin: 0; }
.tools { display: flex; gap: var(--space-8); flex-wrap: wrap; align-items: center; }
.tools .q-btn { min-width: 0; padding-inline: 11px; }
.tools .sep { width: 1px; align-self: stretch; background: var(--divider); }
.q-field { flex: none; width: 100%; }
.q-field__box { height: auto; }
/* Quantum's field is for one line. The message keeps its own height and wraps. */
.q-field .q-field__input { display: block; height: 88px; padding: 10px var(--space-12); line-height: 24px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: break-word; }
.q-field__input::placeholder { color: var(--text-medium); }
.row { display: flex; gap: var(--space-8); align-items: center; }
.row label { color: var(--text-medium); }
.note-editor { display: grid; gap: var(--space-8); padding: var(--space-12); border: 1px solid var(--outline); border-radius: var(--shape-medium); }
.note-editor label { font-weight: 500; }
.note-editor .q-field .q-field__input { height: 64px; }
.note-editor .target { margin: 0; font: 12px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0; color: var(--text-medium); overflow-wrap: anywhere; }
.editor-actions { display: flex; gap: var(--space-8); }
.note-list { display: grid; grid-template-columns: minmax(0, 1fr); margin: 0; padding: 0; list-style: none; }
.note-list li { display: flex; align-items: center; gap: var(--space-8); min-height: 44px; }
.num { flex: none; display: inline-grid; place-items: center; min-width: 24px; height: 24px; border-radius: 12px; border: 1.5px solid var(--fb-note-edge); background: var(--fb-note); color: var(--fb-note-edge); font-weight: 700; font-size: 13px; }
.num.area { border-radius: 3px; }
.note-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.marks { position: absolute; inset: 0; pointer-events: none; }
.pick { position: absolute; border: 2px dashed var(--fb-note-edge); outline: 2px solid var(--fb-note); border-radius: 3px; background: color-mix(in srgb, var(--fb-note) 15%, transparent); pointer-events: none; }
.region { position: absolute; border: 3px solid var(--fb-note); background: color-mix(in srgb, var(--fb-note) 10%, transparent); box-shadow: 0 0 0 1.5px var(--fb-note-edge), inset 0 0 0 1.5px var(--fb-note-edge); }
.region.active { background: color-mix(in srgb, var(--fb-note) 22%, transparent); }
.mark { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0; border: 0; border-radius: 50%; display: grid; place-items: center; pointer-events: auto; background: none; cursor: pointer; }
.mark:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.mark span { display: grid; place-items: center; width: 28px; height: 28px; border: 2px solid var(--fb-note-edge); border-radius: 50%; background: var(--fb-note); color: var(--fb-note-edge); font: 700 14px/1 var(--font-sans); letter-spacing: 0; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.7), 0 1px 4px rgb(0 0 0 / 0.4); }
.mark.area span { border-radius: 3px; }
.mark.active span { box-shadow: 0 0 0 3px var(--fb-note), 0 0 0 5px var(--fb-note-edge), 0 1px 4px 5px rgb(0 0 0 / 0.4); }
.tray { display: flex; gap: var(--space-8); align-items: center; flex-wrap: wrap; }
.thumb { position: relative; width: 64px; height: 44px; padding: 0; overflow: hidden; border: 1px solid var(--divider); border-radius: var(--shape-small); background: none; cursor: pointer; }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.thumb[aria-current="true"] { box-shadow: 0 0 0 2px var(--fb-bg), 0 0 0 4px var(--default-fill); }
.thumb b { position: absolute; left: 3px; top: 3px; min-width: 16px; height: 16px; border-radius: 8px; background: var(--default-fill); color: var(--on-default-fill); font: 500 11px/16px var(--font-sans); text-align: center; }
details { color: var(--text-medium); }
summary { cursor: pointer; }
details ul { margin: var(--space-4) 0 0; padding-left: 18px; overflow-wrap: anywhere; }
.toggle { display: flex; gap: var(--space-8); align-items: flex-start; }
.toggle input { flex: none; width: 18px; height: 18px; margin: 1px 0 0; accent-color: var(--primary); }
.toggle small { display: block; }
.to { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-8); padding-top: var(--space-12); border-top: 1px solid var(--divider); }
.to label:not(.toggle) { flex: none; width: 5em; }
.to .select { flex: 1; }
.exports button { flex: 1; }
.sender { display: grid; gap: var(--space-8); }
.sender div { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); }
/* Send stays in view while the panel scrolls. */
.panel > .primary { flex: none; position: sticky; bottom: 0; z-index: 1; box-shadow: var(--shadow-fill-2), 0 8px 0 8px var(--fb-bg); }
.status { margin: 0; }
.status.error { color: var(--error); }
.status:empty { display: none; }
.done { grid-area: panel; display: flex; flex-direction: column; gap: var(--space-12); padding: var(--space-8) var(--space-16) var(--space-16); }
.done p { margin: 0; }
.results, .result { display: grid; gap: var(--space-8); }
.result + .result { padding-top: var(--space-8); border-top: 1px solid var(--divider); }
.row:empty, .hint:empty { display: none; }
.done a { color: inherit; font-weight: 500; text-underline-offset: 2px; }
.away { pointer-events: auto; margin: 0 auto; width: max-content; max-width: calc(100vw - 32px); display: flex; gap: var(--space-8); align-items: center; padding: var(--space-8) var(--space-8) var(--space-8) var(--space-16); border-radius: var(--shape-medium); background: var(--surface-dp06); box-shadow: 0 0 0 1px var(--divider), var(--shadow-6); }
.away p { margin: 0; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 720px) {
  .sheet { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 50vh minmax(0, 1fr); grid-template-areas: "header" "stage" "panel"; }
}
[hidden] { display: none !important; }
`;
