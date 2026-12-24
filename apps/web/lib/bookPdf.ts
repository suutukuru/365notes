"use client";

import fontkit from "@pdf-lib/fontkit";
import { beginText, endText, PDFDocument, PDFHexString, ReadingDirection, rgb, setFillingColor, setFontAndSize, setTextMatrix, showText, type PDFFont, type PDFImage, type PDFName, type PDFOperator, type PDFPage, type RGB } from "pdf-lib";
import { partHead, type Whole } from "./backup";
import { layBody, lettersOf, setLine, widthOfCells, type Entry, type Frame, type Glyph, type Metrics } from "./bookLayout";
import type { Direction } from "./config";
import { SITE_NAME } from "./site";
import { coverColor, workTitle } from "./works";

/** 書体（しっぽり明朝。ふだん使う字だけにしてある）。中身を変えたら名前の番号も変える */
const FONT = "/fonts/book-1.ttf";
/** 文庫（A6）。105×148ミリ */
const W = 297.64;
const H = 419.53;
const FS = 9.2;
const INK = rgb(0.13, 0.11, 0.1);
const SOFT = rgb(0.42, 0.38, 0.35);

let fontBytes: Promise<ArrayBuffer> | null = null;
const loadFont = () =>
  (fontBytes ??= fetch(FONT)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .catch((e) => {
      fontBytes = null;
      throw e;
    }));

/** 書いたものを、文庫の大きさの PDF にする。表紙・扉・目次・本文・奥付 */
export async function toPdf({ work, parts }: Whole, { author, direction, onProgress }: { author: string; direction: Direction; onProgress?: (done: number) => void }): Promise<Uint8Array> {
  const vertical = direction === "vertical";
  const f: Frame = vertical ? { chars: 38, lines: 16, direction } : { chars: 26, lines: 22, direction };
  const LH = vertical ? 15.6 : 15.8;
  const bytes = await loadFont();
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const flat = await pdf.embedFont(bytes, { subset: true });
  const tall = vertical ? await pdf.embedFont(bytes, { subset: true, features: { vert: true } }) : flat;
  const known = new Set(flat.getCharacterSet());
  const has = (t: string) => [...t].every((c) => known.has(c.codePointAt(0)!));

  const widths = new Map<string, number>();
  const m: Metrics = {
    width: (t) => {
      let w = widths.get(t);
      if (w === undefined) widths.set(t, (w = [...t].reduce((n, c) => n + (known.has(c.codePointAt(0)!) ? flat.widthOfTextAtSize(c, 1) : 1), 0)));
      return w;
    },
  };

  // ------------------------------------------------------------ 描く
  const codes = new Map<PDFFont, Map<string, PDFHexString>>([
    [flat, new Map()],
    [tall, new Map()],
  ]);
  const code = (font: PDFFont, t: string) => {
    const kept = codes.get(font)!;
    let c = kept.get(t);
    if (!c) kept.set(t, (c = font.encodeText(t)));
    return c;
  };
  /** 書体にない字（絵文字など）は、端末の書体で絵にして置く */
  const pictures = new Map<string, PDFImage | null>();
  const picture = async (t: string) => {
    if (!pictures.has(t)) {
      const c = document.createElement("canvas");
      c.width = c.height = 160;
      const x = c.getContext("2d")!;
      x.fillStyle = "#211c1a";
      x.font = "128px serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(t, 80, 86, 156);
      pictures.set(t, await pdf.embedPng(c.toDataURL("image/png")).catch(() => null));
    }
    return pictures.get(t);
  };
  const ops = new Map<PDFPage, { list: PDFOperator[]; names: Map<PDFFont, PDFName> }>();
  const newPage = () => {
    const page = pdf.addPage([W, H]);
    ops.set(page, { list: [], names: new Map() });
    return page;
  };
  /** 行を置く。縦書き：x は行の真ん中、y は行の頭。横書き：x は行の頭、y は文字の上の端 */
  const put = async (page: PDFPage, glyphs: Glyph[], x: number, y: number, em = FS, color: RGB = INK, dir: Direction = direction) => {
    const { list, names } = ops.get(page)!;
    const down = dir === "vertical";
    list.push(beginText(), setFillingColor(color));
    const later: (() => void)[] = [];
    const show = (font: PDFFont, t: string, size: number, a: number, b: number, c: number, d: number, e: number, g: number) => {
      let name = names.get(font);
      if (!name) names.set(font, (name = page.node.newFontDictionary(font.name, font.ref)));
      list.push(setFontAndSize(name, size), setTextMatrix(a, b, c, d, e, g), showText(code(font, t)));
    };
    for (const g of glyphs) {
      const s = g.size * em;
      const at = g.at * em;
      if (!has(g.text)) {
        const img = await picture(g.text);
        const px = down ? (g.aside ? x + em * 0.52 : x - s / 2) : x + at;
        const py = (down ? y - at : g.aside ? y + s : y) - s;
        if (img) later.push(() => page.drawImage(img, { x: px, y: py, width: s, height: s }));
      } else if (!down) {
        const w = g.kind === "full" ? (s - m.width(g.text) * s) / 2 : 0;
        show(flat, g.text, s, 1, 0, 0, 1, x + at + w, (g.aside ? y + s * 0.98 : y) - s * 0.88);
      } else if (g.kind === "run") show(flat, g.text, s, 0, -1, 1, 0, x - s * 0.36, y - at);
      else if (g.kind === "tcy") {
        const t = s * Math.min(1, 0.98 / m.width(g.text));
        show(flat, g.text, t, 1, 0, 0, 1, x - (m.width(g.text) * t) / 2, y - at - s / 2 - t * 0.36);
      } else {
        const left = g.aside ? x + em * 0.52 : x - s / 2;
        show(tall, g.text, s, 1, 0, 0, 1, left + (s - m.width(g.text) * s) / 2, y - at - s * 0.88);
      }
    }
    list.push(endText());
    later.forEach((d) => d());
  };
  const LEN = f.chars * FS;
  const DEPTH = (f.lines - 1) * LH + FS;
  const top = vertical ? H - (H - LEN) / 2 - 1 : H - (H - DEPTH) / 2 - 1;
  const lineAt = (slot: number): [number, number] => (vertical ? [(W + DEPTH) / 2 - FS / 2 - slot * LH, top] : [(W - LEN) / 2, top - slot * LH]);
  /** 頁の上下の、横書きの一行（柱・頁の番号） */
  const across = async (page: PDFPage, text: string, y: number, size: number) => {
    const [line] = setLine(text, m, { direction: "horizontal" }, 1, 30, "center");
    if (line) await put(page, line, W / 2 - 15 * size, y, size, SOFT, "horizontal");
  };

  const title = workTitle(work);
  pdf.setTitle(title, { showInWindowTitleBar: true });
  if (author) pdf.setAuthor(author);
  pdf.setCreator(SITE_NAME);
  pdf.setLanguage("ja");
  if (vertical) pdf.catalog.getOrCreateViewerPreferences().setReadingDirection(ReadingDirection.R2L);

  // ------------------------------------------------------------ 表紙
  /** 長い題は、小さくして何行かに分ける */
  const titleLines = (max: number, sizes: number[], rows: number) => {
    const size = sizes.find((s) => widthOfCells(title, m, direction) * s <= max * (rows - 0.4) || s === sizes.at(-1))!;
    const long = max / size;
    const n = setLine(title, m, f, 1, long).length;
    // 終わりの一文字だけが次の行に残らないよう、行の長さをそろえる。縦書きは頭をそろえる
    const even = n > 1 ? Math.min(long, Math.ceil(widthOfCells(title, m, direction) / n) + 1) : long;
    const lines = setLine(title, m, f, 1, even, vertical ? "start" : "center").slice(0, 6);
    return { size, lines: vertical ? lines : lines.map((l) => l.map((g) => ({ ...g, at: g.at + (long - even) / 2 }))) };
  };
  const cover = newPage();
  const cloth = hexColor(getComputedStyle(document.documentElement).getPropertyValue(coverColor(work.id).slice(4, -1)));
  cover.drawRectangle({ x: -1, y: -1, width: W + 2, height: H + 2, color: cloth });
  // 背のみぞ：縦書きの本は右、横書きの本は左
  const edge = (from: number, width: number) => (vertical ? W - from - width : from);
  cover.drawRectangle({ x: edge(0, 13), y: 0, width: 13, height: H, color: rgb(0, 0, 0), opacity: 0.12 });
  cover.drawRectangle({ x: edge(13, 1.6), y: 0, width: 1.6, height: H, color: rgb(0, 0, 0), opacity: 0.22 });
  cover.drawRectangle({ x: edge(14.6, 1.2), y: 0, width: 1.2, height: H, color: rgb(1, 1, 1), opacity: 0.16 });
  {
    const t = titleLines(vertical ? 200 : 170, [22, 18, 15, 12], 2);
    const deep = t.lines.length * t.size * 1.45;
    const w = vertical ? Math.max(44, deep + 22) : 196;
    const h = vertical ? 232 : Math.max(64, deep + 34);
    const x = vertical ? 34 : (W - w) / 2 + 6;
    const y = vertical ? H - 40 - h : H - 86 - h;
    const paper = rgb(0.985, 0.97, 0.94);
    cover.drawRectangle({ x, y, width: w, height: h, color: paper });
    cover.drawRectangle({ x: x + 3.5, y: y + 3.5, width: w - 7, height: h - 7, borderColor: cloth, borderWidth: 0.7 });
    for (const [i, line] of t.lines.entries()) {
      const mid = (i - (t.lines.length - 1) / 2) * t.size * 1.45;
      await (vertical ? put(cover, line, x + w / 2 - mid, y + h - 16, t.size) : put(cover, line, x + 13, y + h / 2 + t.size / 2 - mid, t.size));
    }
  }
  // ------------------------------------------------------------ 扉
  const door = newPage();
  {
    const t = titleLines(vertical ? 290 : 220, [20, 17, 14, 12], 2);
    const by = author ? setLine(author, m, f, 1, 24, vertical ? "end" : "center").slice(0, 2) : [];
    const gap = t.size * 1.6;
    for (const [i, line] of t.lines.entries()) await (vertical ? put(door, line, W / 2 + 22 + ((t.lines.length - 1) / 2 - i) * gap, H - 65, t.size) : put(door, line, (W - 220) / 2, H - 135 - i * gap, t.size));
    for (const [i, line] of by.entries()) await (vertical ? put(door, line, W / 2 + 22 - (t.lines.length / 2) * gap - 26 - i * 18, 70 + 24 * 11, 11) : put(door, line, W / 2 - 12 * 11, 120 - i * 18, 11));
  }

  // ------------------------------------------------------------ 本文を組む
  const { pages, headlines, heads } = layBody(
    parts.map((p) => ({ day: p.day, head: partHead(work, p, vertical), content: p.content })),
    { indent: !!work.indent, blankLines: work.blank_lines },
    m,
    f,
  );
  const entries: Entry[] = headlines.length ? headlines : heads;
  // ------------------------------------------------------------ 目次
  const per = f.lines - 3;
  for (let i = 0; entries.length > 1 && i < entries.length; i += per) {
    const page = newPage();
    if (i === 0) for (const line of setLine("目次", m, f, 1.3, f.chars)) await put(page, line, ...lineAt(0));
    for (const [k, e] of entries.slice(i, i + per).entries()) {
      const at = lineAt(k + 3);
      const lines = setLine(e.title, m, f, 1, f.chars - 6);
      await put(page, lines.length > 1 ? [...lines[0]!.filter((g) => g.at < f.chars - 8), { text: "…", kind: "full", at: f.chars - 7, size: 1 }] : lines[0]!, ...at);
      const n = String(e.page);
      await put(page, vertical ? [{ text: n, kind: "tcy", at: f.chars - 1.5, size: 1 }] : [{ text: n, kind: "run", at: f.chars - m.width(n), size: 1 }], ...at, FS, SOFT);
    }
  }
  // ------------------------------------------------------------ 本文を描く
  let running = headlines.length && headlines[0]!.page === 1 ? headlines[0]!.title : title;
  let next = 0;
  for (const [i, p] of pages.entries()) {
    while (headlines[next] && headlines[next]!.page <= i + 1) running = headlines[next++]!.title;
    const page = newPage();
    for (const line of p.lines) await put(page, line.glyphs, ...lineAt(line.slot));
    const letters = lettersOf(running);
    await across(page, letters.length > 28 ? `${letters.slice(0, 26).join("")}…` : running, H - 17, 6.4);
    await across(page, String(i + 1), 22, 7);
    if (i % 12 === 11) {
      onProgress?.((i + 1) / pages.length);
      await new Promise((r) => setTimeout(r));
    }
  }
  // ------------------------------------------------------------ 奥付
  const last = newPage();
  {
    const day = (iso: string) => `${Number(iso.slice(0, 4))}年${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;
    const today = new Intl.DateTimeFormat("en-CA").format(new Date());
    const ended = work.finished_at && new Intl.DateTimeFormat("en-CA").format(new Date(work.finished_at));
    const info = [...(author ? [["著者", author]] : []), ["書きはじめ", day(work.start_date)], ...(ended ? [["書き終わり", day(ended)]] : []), ["この本を作った日", day(today)]] as [string, string][];
    const x = 40;
    const wide = W - x * 2;
    const names = setLine(title, m, { direction: "horizontal" }, 1, wide / 12).slice(0, 3);
    let y = 66 + info.length * 16 + names.length * 18;
    for (const l of names) {
      await put(last, l, x, y, 12, INK, "horizontal");
      y -= 18;
    }
    last.drawLine({ start: { x, y: y + 1 }, end: { x: x + wide, y: y + 1 }, thickness: 0.5, color: SOFT });
    y -= 9;
    for (const [k, v] of info) {
      for (const [t, dx] of [[k, 0], [v, 76]] as const) await put(last, setLine(t, m, { direction: "horizontal" }, 1, 20)[0] ?? [], x + dx, y, 8, dx ? INK : SOFT, "horizontal");
      y -= 16;
    }
  }
  for (const [page, { list }] of ops) page.pushOperators(...list);
  return pdf.save({ objectsPerTick: 20 });
}

function hexColor(v: string): RGB {
  const n = /^\s*#([0-9a-f]{6})/i.exec(v);
  if (!n) return rgb(0.2, 0.31, 0.42);
  const i = parseInt(n[1]!, 16);
  return rgb((i >> 16) / 255, ((i >> 8) & 255) / 255, (i & 255) / 255);
}
