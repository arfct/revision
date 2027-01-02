// Takes from Quantum (the vendored @arfct/quantum package) the tokens and component rules each
// surface uses. A surface asks for a component by writing its `q-` class, and for a token by
// writing `var(--token)`. Nothing else of the 74 KB stylesheet is shipped.
//
// Quantum's components are React. These clients are plain HTML, so three things are adapted:
// - `[data-theme]` becomes the surface's own way of telling light from dark.
// - `[data-disabled]` and `[data-highlighted]`, which React sets, become `:disabled` and hover or focus.
// - The Material Symbols web font is left out. The clients make no third-party request and draw icons as SVG.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";

const require = createRequire(import.meta.url);
const file = (/** @type {string} */ name) => readFileSync(require.resolve(`@arfct/quantum/${name}`), "utf8");

/** In a shadow root the tokens sit on the root's children, so the element in the page carries none of them. */
const shadow = (/** @type {string | null} */ darkHost) => ({ root: ":host>*", dark: darkHost && { root: `${darkHost}>*`, prefix: darkHost } });
const MEDIA = { root: ":root", dark: { media: "@media (prefers-color-scheme:dark)", root: ":root", prefix: ":root" } };

/** Every surface that uses Quantum: where its classes and variables are written, and how it tells light from dark. */
export const SURFACES = {
  // The sheet is dark on a light page and light on a dark one.
  sheet: { sources: ["client/feedback.js"], scope: shadow(':host([data-feedback-page-theme="light"])') },
  // The button is disabled only while the sheet loads, and keeps its look.
  button: { sources: ["client/embed.js"], scope: shadow(null), omit: [":disabled"] },
  studio: { sources: ["client/studio/studio.css", "client/studio/studio.html", "client/studio/index.js", "client/studio/surface.js"], scope: shadow(':host(:not([data-site-theme="dark"]))') },
  overlay: { sources: ["extension/src/overlay/style.js", "extension/src/overlay/main.js"], scope: shadow(':host([data-theme="dark"])') },
  inbox: { sources: ["client/inbox.html"], scope: MEDIA },
  review: { sources: ["client/review.html"], scope: MEDIA },
  pages: { sources: ["extension/src/pages.css", "extension/src/options.html", "extension/src/options.js", "extension/src/permit.html", "extension/src/notice.html"], scope: MEDIA },
};

/** @typedef {{ head: string, body?: string, rules?: Rule[] }} Rule */

/** Splits a stylesheet into rules. At-rules that hold rules keep them in `rules`. @param {string} css @returns {Rule[]} */
function parse(css) {
  const rules = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@import[^;]*?(?:"[^"]*"|url\([^)]*\))[^;]*;/g, "");
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf("{", at);
    if (open < 0) break;
    let depth = 1;
    let end = open + 1;
    while (depth) {
      if (end >= text.length) throw new Error("Quantum's stylesheet has an unclosed rule.");
      if (text[end] === "{") depth++;
      if (text[end] === "}") depth--;
      end++;
    }
    const head = text.slice(at, open).trim().replace(/\s+/g, " ");
    const body = text.slice(open + 1, end - 1).trim();
    rules.push(/^@(media|supports)/.test(head) ? { head, rules: parse(body) } : { head, body });
    at = end;
  }
  return rules;
}

/** Splits at commas outside brackets. @param {string} selector */
const parts = (selector) => selector.split(/,(?![^([]*[)\]])/).map((part) => part.trim());
const variables = (/** @type {string} */ css) => [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
/** @param {string} body */
const declarations = (body) => new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)].map((match) => [match[1], match[2].trim()]));
const compact = (/** @type {string} */ body) => body.replace(/\s+/g, " ").replace(/;\s*$/, "").replace(/; /g, ";").replace(/^([\w-]+): /, "$1:").replace(/;([\w-]+): /g, ";$1:");

const tokenRules = parse(file("tokens.css"));
const componentRules = parse(file("components.css"));
/** @param {(head: string) => boolean} match */
const tokensOf = (match) => new Map(tokenRules.filter((rule) => match(rule.head)).flatMap((rule) => [...declarations(rule.body ?? "")]));
const light = tokensOf((head) => parts(head).includes(":root"));
const dark = tokensOf((head) => head === '[data-theme="dark"]');
/** The palette has one value in both themes, so a role is written with its colour, not with a second variable. */
const resolve = (/** @type {string} */ value) => value.replace(/var\((--[a-z]+-\d{2,3})\)/g, (whole, name) => (/^--(space|shadow|state)-/.test(name) ? whole : light.get(name) ?? whole));

/** The classes Quantum's stylesheet knows. */
export const CLASSES = new Set([...file("components.css").matchAll(/\.(q-[\w-]+)/g)].map((match) => match[1]));
export const TOKENS = light;
export const classesIn = (/** @type {string} */ source) => new Set(source.match(/\bq-[a-z][\w-]*/g) ?? []);

// States only Base UI's popups, dialogs and loading buttons have.
const REACT_ONLY = /\[(data-popup-open|data-starting-style|data-ending-style|data-nested-dialog-open|aria-busy)\]/;

const LAYER = /color-mix\(in srgb, color-mix\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\) (?:var\([^)]*\)|[\d.]+%), transparent\)/g;
/** The fill shadows repeat two long colours, one per layer. Each is named once in its rule. @param {string} line */
function hoist(line) {
  [...new Set(line.match(LAYER))].forEach((colour, i) => {
    if (line.split(colour).length > 2) line = line.replaceAll(colour, `var(--q-s${i})`).replace("{", `{--q-s${i}:${colour};`);
  });
  return line;
}

const minify = (/** @type {string[]} */ lines) => lines.map((line) => transformSync(hoist(line), { loader: "css", minify: true }).code.trim()).filter(Boolean).join("\n");

/**
 * The CSS one surface needs, one rule to a line.
 * @param {string} source The surface's markup, script and own styles.
 * @param {{ root: string, dark: { root: string, prefix: string, media?: string } | null }} scope
 * @param {string[]} [omit] States the surface styles itself.
 */
export function quantumCss(source, scope, omit = []) {
  const used = classesIn(source);
  /** @param {Rule[]} rules @returns {string[]} */
  const pick = (rules) => rules.flatMap((rule) => {
    if (rule.rules) {
      // The fallbacks without color-mix() are for browsers that can't read the palette's oklch() either.
      if (rule.head.startsWith("@supports not")) return [];
      const inner = pick(rule.rules);
      return inner.length ? [`${rule.head.replace(": ", ":")}{${inner.join("")}}`] : [];
    }
    if (rule.head.startsWith("@")) return [];
    const kept = parts(rule.head).filter((selector) => {
      const positive = selector.replace(/:not\([^)]*\)/g, "");
      const classes = [...positive.matchAll(/\.([a-z][\w-]*)/g)].map((match) => match[1]);
      return classes.length && classes.every((name) => used.has(name)) && !REACT_ONLY.test(positive);
    }).map((selector) => selector.replaceAll("[data-disabled]", ":disabled").replaceAll("[data-highlighted]", ":is(:hover,:focus-visible)"))
      .filter((selector) => !omit.some((state) => selector.replace(/:not\([^)]*\)/g, "").includes(state)));
    const themed = kept.filter((selector) => selector.startsWith('[data-theme="dark"]'));
    const plain = kept.filter((selector) => !themed.includes(selector));
    const body = compact(resolve(rule.body ?? ""));
    const out = plain.length ? [`${plain.join(",")}{${body}}`] : [];
    if (themed.length && scope.dark) {
      const { prefix, media } = scope.dark;
      const ruled = `${themed.map((selector) => selector.replace('[data-theme="dark"]', prefix)).join(",")}{${body}}`;
      out.push(media ? `${media}{${ruled}}` : ruled);
    }
    return out;
  });
  // The fill shadows are tokens too, but Quantum declares them on the filled elements.
  const components = [...pick(tokenRules), ...pick(componentRules)];
  for (const rule of componentRules) {
    const name = /^@keyframes (\S+)/.exec(rule.head)?.[1];
    if (name && components.some((line) => new RegExp(`animation:[^;}]*\\b${name}\\b`).test(line))) components.push(`${rule.head}{${compact(rule.body ?? "")}}`);
  }

  // Every token the surface and its components read, and the tokens those read.
  const wanted = new Set(variables(source + components.join("")));
  for (const name of wanted) for (const value of [light.get(name), scope.dark && dark.get(name)]) if (value) for (const next of variables(resolve(value))) wanted.add(next);
  const block = (/** @type {Map<string, string>} */ from) => [...from].filter(([name]) => wanted.has(name)).map(([name, value]) => `${name}:${resolve(value)}`).join(";");
  // A fill shadow the surface doesn't use is dropped from its rule.
  const trimmed = components.map((line) => line.replace(/(--shadow-fill-\d+):[^;}]*;?/g, (whole, name) => (wanted.has(name) ? whole : "")));
  if (!scope.dark) {
    // One theme gives each token one value, so it is written where it is read. The embed has a size limit.
    const inline = (/** @type {string} */ line) => {
      for (let before = ""; before !== line;) {
        before = line;
        line = line.replace(/var\((--[\w-]+)\)/g, (whole, name) => light.get(name) ?? whole);
      }
      return line;
    };
    return minify(trimmed.map(inline));
  }
  const head = [`${scope.root}{${block(light)}}`];
  const darkBlock = scope.dark && block(dark);
  if (scope.dark && darkBlock) head.push(scope.dark.media ? `${scope.dark.media}{${scope.dark.root}{${darkBlock}}}` : `${scope.dark.root}{${darkBlock}}`);
  return minify([...head, ...trimmed]);
}

/** The accent, Quantum's red-600: as written, and as sRGB for canvases and files that take only hex. */
function accent() {
  const value = light.get("--red-600") ?? "";
  const [l, c, h] = (/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value) ?? []).slice(1).map(Number);
  if (h === undefined) throw new Error("Quantum's red-600 is no longer an oklch() colour.");
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const [x, y, z] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
  const linear = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
  const hex = linear.map((v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))).toString(16).padStart(2, "0"));
  return { value, hex: `#${hex.join("")}` };
}

const read = (/** @type {string} */ path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
export const sourceOf = (/** @type {keyof typeof SURFACES} */ name) => SURFACES[name].sources.map(read).join("\n");
export const surfaceCss = (/** @type {keyof typeof SURFACES} */ name) => quantumCss(sourceOf(name), SURFACES[name].scope, "omit" in SURFACES[name] ? SURFACES[name].omit : []);

const NOTICE = "Written by `npm run build` from the Quantum package in vendor/. Do not edit: see docs/brand.md.";

/**
 * The files the build writes into the source tree, where git keeps them: an app that bundles the widget
 * copies client/quantum.js with it, and the extension builds without this package installed.
 */
export function committedFiles() {
  const { value, hex } = accent();
  const text = (/** @type {string} */ css) => "`\n" + css.replace(/[\\`]|\$\{/g, "\\$&") + "\n`";
  const sheets = /** @type {const} */ ([["SHEET", "sheet"], ["BUTTON", "button"], ["STUDIO", "studio"], ["OVERLAY", "overlay"]]);
  return {
    "client/quantum.js": [
      `// ${NOTICE}`,
      "/** Quantum's red-600, Revision's accent. */",
      `export const RED = ${JSON.stringify(value)};`,
      "/** The same red in sRGB, for a canvas or a file that takes only hex. */",
      `export const RED_HEX = ${JSON.stringify(hex)};`,
      ...sheets.map(([name, surface]) => `export const ${name} = ${text(surfaceCss(surface))};`),
      "",
    ].join("\n"),
    "extension/src/quantum.css": `/* ${NOTICE} */\n${surfaceCss("pages")}\n`,
  };
}

/** A page of the relay with its part of Quantum in place of the marker in its <style>. @param {"inbox" | "review"} name */
export function pageWithQuantum(name) {
  const marker = "/* @quantum */";
  const [before, after, ...more] = read(`client/${name}.html`).split(marker);
  if (after === undefined || more.length) throw new Error(`client/${name}.html needs one ${marker}.`);
  return before + surfaceCss(name) + after;
}
