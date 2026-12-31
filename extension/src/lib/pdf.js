// A report as a PDF: what it is about, the message, and each screenshot with its numbered
// comments under it. The layout is the one of the Mac app's ReportPDF.swift.
//
// A PDF needs embedded fonts to show text, and the browser gives none away. So a page is a
// picture drawn on a canvas, which shows every script the browser can, and the same text
// lies over it invisibly, where it can be selected, searched and copied.

import { NOTE, NOTE_EDGE } from "../overlay/style.js";

/** US Letter, in points. */
const PAGE = { width: 612, height: 792 };
const MARGIN = 40;
const BOTTOM = PAGE.height - MARGIN;
const CONTENT = PAGE.width - MARGIN * 2;
/** Between comments. */
const GAP = 8;
/** Room for a comment's number. */
const INDENT = 28;
/** Pixels for each point of a page's text. */
const SCALE = 3;
const GRAY = "#6e6e73";
const FAMILY = "system-ui, sans-serif";

/** @typedef {{ number: number, x: number, y: number, w?: number, h?: number, text: string }} Comment */
/** A canvas has its drawings and redactions in its pixels. `scale` is its pixels per point. @typedef {{ canvas: OffscreenCanvas, scale: number, comments: Comment[] }} Screenshot */
/** @typedef {{ title: string, details: string[], message: string, screenshots: Screenshot[] }} Report */
/** @typedef {{ text: string, x: number, y: number, size: number }} Line */
/** @typedef {{ canvas: OffscreenCanvas, ctx: OffscreenCanvasRenderingContext2D, lines: Line[], picture?: { canvas: OffscreenCanvas, x: number, y: number, width: number, height: number } }} Page */

/** @param {OffscreenCanvas} canvas */
const context = (canvas) => /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext("2d"));
/** @param {number} size @param {boolean} [bold] */
const font = (size, bold) => `${bold ? 700 : 400} ${size}px ${FAMILY}`;
/** @param {number} size */
const lineHeight = (size) => Math.round(size * 1.4);
/** @param {number} n */
const num = (n) => String(Math.round(n * 1000) / 1000);

/**
 * Text as lines that fit a width. It breaks between words, also in scripts without spaces,
 * and inside a word that is wider than a line.
 * @param {OffscreenCanvasRenderingContext2D} ctx with the font set @param {string} text @param {number} width
 */
export function wrap(ctx, text, width) {
  const words = new Intl.Segmenter(undefined, { granularity: "word" });
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  /** @param {string} s */
  const fits = (s) => ctx.measureText(s.trimEnd()).width <= width;
  /** @type {string[]} */
  const lines = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const { segment } of words.segment(paragraph)) {
      if (fits(line + segment)) { line += segment; continue; }
      if (line) lines.push(line.trimEnd());
      line = "";
      for (const { segment: letter } of letters.segment(segment)) {
        if (line && !fits(line + letter)) { lines.push(line); line = ""; }
        line += letter;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** @param {OffscreenCanvasRenderingContext2D} ctx @param {number} number @param {number} x @param {number} y */
function badge(ctx, number, x, y) {
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, 2 * Math.PI);
  ctx.fillStyle = NOTE;
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = NOTE_EDGE;
  ctx.stroke();
  ctx.fillStyle = NOTE_EDGE;
  ctx.font = font(9, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(String(number), x, y + 3.2);
  ctx.textAlign = "left";
}

/** Writes down the page and starts another when one is full. */
class Pen {
  /** @type {Page[]} */
  pages = [];
  y = MARGIN;

  constructor() { this.newPage(); }

  get page() { return this.pages[this.pages.length - 1]; }

  newPage() {
    const canvas = new OffscreenCanvas(PAGE.width * SCALE, PAGE.height * SCALE);
    const ctx = context(canvas);
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PAGE.width, PAGE.height);
    this.pages.push({ canvas, ctx, lines: [] });
    this.y = MARGIN;
  }

  /** A comment's height. @param {string} text */
  height(text) {
    this.page.ctx.font = font(12);
    return wrap(this.page.ctx, text, CONTENT - INDENT).length * lineHeight(12);
  }

  /** Starts a page when something this high would be split and fits on a page of its own. @param {number} height */
  keepTogether(height) {
    if (this.y + height > BOTTOM && height <= BOTTOM - MARGIN) this.newPage();
  }

  /** Wrapped text. A numbered comment has its badge at the left of the first line. @param {string} text @param {number} size @param {{ bold?: boolean, color?: string, number?: number }} [options] */
  write(text, size, { bold, color = NOTE_EDGE, number } = {}) {
    const indent = number ? INDENT : 0;
    this.page.ctx.font = font(size, bold);
    wrap(this.page.ctx, text, CONTENT - indent).forEach((line, i) => {
      if (this.y + lineHeight(size) > BOTTOM) this.newPage();
      const { ctx, lines } = this.page;
      if (number && !i) badge(ctx, number, MARGIN + 9, this.y + lineHeight(size) / 2);
      ctx.font = font(size, bold);
      ctx.fillStyle = color;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(line, MARGIN + indent, this.y + size * 1.05);
      // The number goes with its comment, so a copy of the text says which is which.
      if (number && !i) lines.push({ text: `${number}.`, x: MARGIN, y: this.y + size * 1.05, size });
      if (line) lines.push({ text: line, x: MARGIN + indent, y: this.y + size * 1.05, size });
      this.y += lineHeight(size);
    });
  }

  /**
   * The screenshot, centred, with its pins and regions, and small enough that its comments
   * fit under it, unless they would take almost half the page.
   * @param {Screenshot} shot
   */
  draw({ canvas, scale, comments }) {
    const natural = { width: canvas.width / Math.max(1, scale), height: canvas.height / Math.max(1, scale) };
    const whole = BOTTOM - MARGIN;
    const reserved = Math.min(comments.reduce((sum, c) => sum + GAP + this.height(c.text), 6), whole * 0.45);
    /** @param {number} room */
    const fit = (room) => Math.min(1, CONTENT / natural.width, Math.max(1, room) / natural.height);
    // A page of its own when what is left of this one would shrink it much.
    if (fit(BOTTOM - this.y - reserved) < fit(whole - reserved) * 0.6) this.newPage();
    const factor = fit(BOTTOM - this.y - reserved);
    const width = natural.width * factor;
    const height = natural.height * factor;
    // Marked at full size, in points of the page.
    const ctx = context(canvas);
    ctx.save();
    ctx.scale(canvas.width / width, canvas.height / height);
    for (const { x, y, w, h } of comments) {
      if (!w || !h) continue;
      for (const [color, line] of /** @type {const} */ ([[NOTE_EDGE, 3], [NOTE, 1.5]])) {
        ctx.strokeStyle = color;
        ctx.lineWidth = line;
        ctx.strokeRect(x * width, y * height, w * width, h * height);
      }
    }
    // Whole badges, also for a comment at the edge.
    for (const { number, x, y } of comments) badge(ctx, number, Math.max(9, Math.min(x * width, width - 9)), Math.max(9, Math.min(y * height, height - 9)));
    ctx.restore();
    const left = (PAGE.width - width) / 2;
    this.page.ctx.strokeStyle = "#ccc";
    this.page.ctx.lineWidth = 1;
    this.page.ctx.strokeRect(left, this.y, width, height);
    this.page.picture = { canvas, x: left, y: this.y, width, height };
    this.y += height + 6;
  }
}

/** @param {Uint8Array<ArrayBuffer>} bytes */
async function deflate(bytes) {
  // "deflate" is the zlib format, which is what FlateDecode reads.
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
}

/** A canvas as RGB rows, each stored as its difference from the row above, which packs flat screenshots well. @param {OffscreenCanvas} canvas */
function rows(canvas) {
  const { width, height } = canvas;
  const { data } = context(canvas).getImageData(0, 0, width, height);
  const out = new Uint8Array((width * 3 + 1) * height);
  let to = 0;
  for (let y = 0; y < height; y++) {
    out[to++] = 2;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) out[to++] = data[from + c] - (y ? data[from + c - width * 4] : 0);
    }
  }
  return out;
}

/** @param {string} text as UTF-16BE in hex */
const utf16 = (text) => Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, "0")).join("");

/** The invisible text's font: a code for each character used, its width, and what it stands for. */
class TextFont {
  /** @type {Map<string, number>} */
  codes = new Map();

  /** @param {string} text */
  encode(text) {
    return Array.from(text, (char) => {
      let code = this.codes.get(char);
      if (!code) this.codes.set(char, (code = this.codes.size + 1));
      return code.toString(16).padStart(4, "0");
    }).join("");
  }

  widths() {
    const ctx = context(new OffscreenCanvas(1, 1));
    ctx.font = font(100);
    return `[1 [${Array.from(this.codes.keys(), (char) => Math.round(ctx.measureText(char).width * 10)).join(" ")}]]`;
  }

  toUnicode() {
    const pairs = Array.from(this.codes, ([char, code]) => `<${code.toString(16).padStart(4, "0")}> <${utf16(char)}>`);
    const blocks = [];
    for (let i = 0; i < pairs.length; i += 100) {
      const block = pairs.slice(i, i + 100);
      blocks.push(`${block.length} beginbfchar\n${block.join("\n")}\nendbfchar`);
    }
    return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
  }
}

/** Numbers a file's objects and joins them. */
class File {
  /** @type {(Uint8Array<ArrayBuffer>[] | null)[]} */
  objects = [];

  /** An object's number, to refer to it before it is written. */
  reserve() { return this.objects.push(null); }

  /** @param {string} body @param {Uint8Array<ArrayBuffer>} [stream] @param {number} [number] */
  add(body, stream, number = this.reserve()) {
    const text = new TextEncoder();
    this.objects[number - 1] = stream
      ? [text.encode(`${number} 0 obj\n<< ${body} /Length ${stream.length} >>\nstream\n`), stream, text.encode("\nendstream\nendobj\n")]
      : [text.encode(`${number} 0 obj\n<< ${body} >>\nendobj\n`)];
    return number;
  }

  /** @param {OffscreenCanvas} canvas */
  async image(canvas) {
    const { width, height } = canvas;
    return this.add(
      `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${width} >>`,
      await deflate(rows(canvas)),
    );
  }

  /** @param {number} catalog @param {number} info */
  blob(catalog, info) {
    const text = new TextEncoder();
    /** @type {Uint8Array<ArrayBuffer>[]} */
    const parts = [text.encode("%PDF-1.7\n"), new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
    let at = parts[0].length + parts[1].length;
    let table = `xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`;
    for (const object of this.objects) {
      table += `${String(at).padStart(10, "0")} 00000 n \n`;
      for (const part of object ?? []) { parts.push(part); at += part.length; }
    }
    parts.push(text.encode(`${table}trailer\n<< /Size ${this.objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${at}\n%%EOF\n`));
    return new Blob(parts, { type: "application/pdf" });
  }
}

/** Draws on the screenshots' canvases. @param {Report} report @returns {Promise<Blob>} */
export async function reportPdf({ title, details, message, screenshots }) {
  const pen = new Pen();
  pen.write(title, 20, { bold: true });
  for (const line of details) pen.write(line, 10, { color: GRAY });
  if (message.trim()) {
    pen.y += 10;
    pen.write(message.trim(), 12);
  }
  screenshots.forEach((shot, i) => {
    if (i) pen.newPage();
    else pen.y += 14;
    pen.draw(shot);
    for (const { number, text } of shot.comments) {
      pen.y += GAP;
      pen.keepTogether(pen.height(text));
      pen.write(text, 12, { number });
    }
  });

  const file = new File();
  const text = new TextFont();
  const catalog = file.reserve();
  const tree = file.reserve();
  const type0 = file.reserve();
  /** @type {number[]} */
  const kids = [];
  for (const { canvas, lines, picture } of pen.pages) {
    const ground = await file.image(canvas);
    const over = picture && await file.image(picture.canvas);
    const content = [
      `q ${PAGE.width} 0 0 ${PAGE.height} 0 0 cm /Page Do Q`,
      picture && `q ${num(picture.width)} 0 0 ${num(picture.height)} ${num(picture.x)} ${num(PAGE.height - picture.y - picture.height)} cm /Shot Do Q`,
      "BT 3 Tr",
      ...lines.map((line) => `/Text ${line.size} Tf 1 0 0 1 ${num(line.x)} ${num(PAGE.height - line.y)} Tm <${text.encode(line.text)}> Tj`),
      "ET",
    ].filter(Boolean).join("\n");
    const stream = file.add("/Filter /FlateDecode", await deflate(new TextEncoder().encode(content)));
    kids.push(file.add(`/Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Contents ${stream} 0 R /Resources << /Font << /Text ${type0} 0 R >> /XObject << /Page ${ground} 0 R${over ? ` /Shot ${over} 0 R` : ""} >> >>`));
  }
  const descriptor = file.add("/Type /FontDescriptor /FontName /Helvetica /Flags 4 /FontBBox [0 -250 1000 1000] /ItalicAngle 0 /Ascent 950 /Descent -250 /CapHeight 700 /StemV 80");
  const cid = file.add(`/Type /Font /Subtype /CIDFontType2 /BaseFont /Helvetica /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /DW 500 /W ${text.widths()} /CIDToGIDMap /Identity`);
  const unicode = file.add("/Filter /FlateDecode", await deflate(new TextEncoder().encode(text.toUnicode())));
  file.add(`/Type /Font /Subtype /Type0 /BaseFont /Helvetica /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${unicode} 0 R`, undefined, type0);
  file.add(`/Type /Pages /Count ${kids.length} /Kids [${kids.map((kid) => `${kid} 0 R`).join(" ")}]`, undefined, tree);
  file.add(`/Type /Catalog /Pages ${tree} 0 R`, undefined, catalog);
  return file.blob(catalog, file.add(`/Title <feff${utf16(title)}> /Creator (Revision)`));
}
