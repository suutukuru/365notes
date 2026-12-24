/**
 * 本の形（PDF）にするときの組版。文庫の版面に、文字を一つずつ置いていく（画面の頁とは別に、いつも同じ紙の大きさで組む）。
 * ここでは場所だけを決め、描くのは bookPdf.ts。長さの単位は、本文の文字の大きさ（1＝一文字）
 */
import type { Direction } from "./config";
import { toRows, type Rules, type Seg } from "./typeset";

/** 一つの文字（または横に寝かせる・並べる一続き） */
export interface Glyph {
  text: string;
  /** full：全角一文字ぶんの場所に置く／run：欧文など、続けて流す（縦書きでは寝かせる）／tcy：縦書きの中で横に並べる */
  kind: "full" | "run" | "tcy";
  /** 行の頭からの距離 */
  at: number;
  size: number;
  /** 行のわき（ルビ・傍点） */
  aside?: boolean;
}
export interface Line {
  /** 頁の中の何行目か（見出しなど、行の間に置くときは小数） */
  slot: number;
  glyphs: Glyph[];
}
export interface Page {
  lines: Line[];
}
export interface Metrics {
  /** その文字の幅 */
  width: (text: string) => number;
}
export interface Frame {
  chars: number;
  lines: number;
  direction: Direction;
}
export interface LaidPart {
  day: number;
  head: string;
  content: string;
}

interface Cell {
  glyphs: Glyph[];
  adv: number;
  /** はじめと終わりの文字（禁則を見るため） */
  first: string;
  last: string;
  space?: boolean;
}

const NO_START = new Set("、。，．・：；？！?!,.:;)]}」』）】〕》〉｝］〟ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ々ゝゞヽヾ〜～");
const NO_END = new Set("「『（【〔《〈｛［〝([{");
const HANG = new Set("、。，．");
const TIED = new Set("―—…‥");
const LATIN = /^[\u0020-\u024f‘’–]$/u;
let segmenter: Intl.Segmenter | null = null;
/** 目に見える一文字ずつに分ける（絵文字や濁点の組を割らない） */
export const lettersOf = (text: string) => [...(segmenter ??= new Intl.Segmenter("ja", { granularity: "grapheme" })).segment(text.normalize("NFC"))].map((s) => s.segment);

/** 縦書きのとき、縦の形のない引用符を、縦書きで使うものにする。半角カナは全角に */
const shape = (text: string, vertical: boolean) => {
  const t = text.replace(/[\uff61-\uff9f]+/g, (k) => k.normalize("NFKC")).replace(/\t/g, "　");
  return vertical ? t.replace(/“/g, "〝").replace(/”/g, "〟") : t;
};

function plainCells(text: string, m: Metrics, max: number): Cell[] {
  const out: Cell[] = [];
  let word = "";
  const flush = () => {
    if (!word) return;
    // 一行に入らない長い語（URL など）は、どこででも割る
    for (const t of m.width(word) > max ? [...word] : [word]) out.push({ glyphs: [{ text: t, kind: "run", at: 0, size: 1 }], adv: m.width(t), first: t[0]!, last: t.at(-1)! });
    word = "";
  };
  for (const c of lettersOf(text)) {
    if (c === " ") {
      flush();
      out.push({ glyphs: [], adv: m.width(" "), first: "", last: "", space: true });
    } else if (LATIN.test(c)) word += c;
    else {
      flush();
      out.push({ glyphs: c.trim() ? [{ text: c, kind: "full", at: 0, size: 1 }] : [], adv: 1, first: c, last: c });
    }
  }
  flush();
  return out;
}

function cellsOf(segs: Seg[], m: Metrics, max: number, vertical: boolean): Cell[] {
  return segs.flatMap((s): Cell[] => {
    const text = shape(s.text, vertical);
    if (s.kind === "tcy" && vertical) return [{ glyphs: [{ text, kind: "tcy", at: 0, size: 1 }], adv: 1, first: text[0]!, last: text.at(-1)! }];
    const base = plainCells(text, m, max);
    if (!s.ruby || !base.length) return base;
    // ルビ：親文字と読みの、長いほうに合わせてならす
    const own = base.reduce((n, c) => n + c.adv, 0);
    const ruby = lettersOf(shape(s.ruby, vertical));
    const dots = s.kind === "dots";
    const adv = dots ? own : Math.max(own, ruby.length * 0.5);
    const gap = (adv - own) / base.length;
    const step = adv / ruby.length;
    const glyphs: Glyph[] = [];
    let at = 0;
    for (const c of base) {
      glyphs.push(...c.glyphs.map((g) => ({ ...g, at: at + gap / 2 })));
      at += c.adv + gap;
    }
    ruby.forEach((t, i) => t.trim() && glyphs.push({ text: t, kind: "full", at: step * i + (step - 0.5) / 2, size: 0.5, aside: true }));
    return [{ glyphs, adv, first: base[0]!.first, last: base.at(-1)!.last }];
  });
}

const canBreak = (a: Cell, b: Cell) => !NO_START.has(b.first) && !NO_END.has(a.last) && !(TIED.has(a.last) && a.last === b.first);

/** 段落を行に分ける。行頭・行末に置けない文字は前後へ送り、句読点は版面の外に一字ぶらさげる。すきまは均等にならす */
export function breakLines(cells: Cell[], max: number, indent: number): Glyph[][] {
  const lines: Glyph[][] = [];
  let i = 0;
  while (i < cells.length) {
    const from = lines.length ? 0 : indent;
    if (lines.length) while (cells[i]?.space) i++;
    if (i >= cells.length) break;
    let end = i;
    let used = from;
    while (end < cells.length && used + cells[end]!.adv <= max + 1e-6) used += cells[end++]!.adv;
    if (end === i) used += cells[end++]!.adv; // 一つで行より長いもの
    const full = end;
    if (end < cells.length && HANG.has(cells[end]!.first)) used += cells[end++]!.adv;
    if (end < cells.length && !canBreak(cells[end - 1]!, cells[end]!)) {
      let e = full;
      while (e > i + 1 && !canBreak(cells[e - 1]!, cells[e]!)) e--;
      end = e > i + 1 || canBreak(cells[e - 1]!, cells[e]!) ? e : full;
    }
    const row = cells.slice(i, end);
    const isLast = end >= cells.length;
    while (row.at(-1)?.space) row.pop();
    const hung = HANG.has(row.at(-1)?.first ?? "") && row.reduce((n, c) => n + c.adv, from) > max + 1e-6;
    const body = row.reduce((n, c) => n + c.adv, from) - (hung ? row.at(-1)!.adv : 0);
    const gaps = row.length - 1;
    const slack = isLast && !hung ? 0 : max - body;
    const add = gaps > 0 && slack > 0 && slack <= 4 ? slack / gaps : 0;
    const line: Glyph[] = [];
    let at = from;
    for (const c of row) {
      for (const g of c.glyphs) line.push({ ...g, at: at + g.at });
      at += c.adv + add;
    }
    lines.push(line);
    i = end;
  }
  return lines;
}

const lengthOf = (cells: Cell[]) => cells.reduce((n, c) => n + c.adv, 0);
/** 決まった大きさで、一行に置く（題・目次など）。長すぎれば縮めず、行を分ける */
export function setLine(text: string, m: Metrics, f: Pick<Frame, "direction">, size: number, max: number, align: "start" | "center" | "end" = "start"): Glyph[][] {
  const cells = cellsOf([{ text, start: 0 }], m, max / size, f.direction === "vertical");
  return breakLines(cells, max / size, 0).map((line) => {
    const wide = line.length ? Math.max(...line.map((g) => g.at + (g.kind === "run" ? m.width(g.text) : 1) * g.size)) : 0;
    const shift = align === "start" ? 0 : (max - wide * size) / (align === "center" ? 2 : 1);
    return line.map((g) => ({ ...g, at: g.at * size + shift, size: g.size * size }));
  });
}

export interface Entry {
  title: string;
  /** 本文の何頁目か（1から） */
  page: number;
}
/** 本文を頁に分ける。区切ったところと [改ページ] は、新しい頁から */
export function layBody(parts: LaidPart[], rules: Rules, m: Metrics, f: Frame): { pages: Page[]; headlines: Entry[]; heads: Entry[] } {
  const vertical = f.direction === "vertical";
  const pages: Page[] = [];
  const headlines: Entry[] = [];
  const heads: Entry[] = [];
  let slot = f.lines;
  const fresh = () => {
    pages.push({ lines: [] });
    slot = 0;
  };
  /** 見出し：前後を空けて、少し大きく。次の行と同じ頁に置く */
  const headline = (text: string, size: number) => {
    const rows = setLine(text, m, f, size, f.chars - 3);
    const need = rows.length * 1.6 + 1.4;
    if (slot > 0 && slot + need + 1 > f.lines) fresh();
    const top = slot > 0 ? 1 : 0;
    rows.forEach((glyphs, i) => pages.at(-1)!.lines.push({ slot: slot + top + i * 1.6, glyphs: glyphs.map((g) => ({ ...g, at: g.at + 2 })) }));
    slot = Math.min(f.lines, Math.ceil(slot + top + rows.length * 1.6 + 1));
  };
  for (const p of parts) {
    const rows = toRows(p.content, rules);
    if (!rows.length) continue;
    fresh();
    if (p.head) {
      heads.push({ title: p.head, page: pages.length });
      headline(p.head, 1.1);
    }
    for (const r of rows) {
      if (r.pageBreak && slot > 0) fresh();
      if (r.headline) {
        const title = r.segs.map((s) => s.text).join("");
        headline(title, 1.3);
        headlines.push({ title, page: pages.length });
      } else if (r.scene) {
        if (slot + 3 > f.lines) fresh();
        pages.at(-1)!.lines.push({ slot: slot + (slot > 0 ? 1 : 0), glyphs: [{ text: "＊", kind: "full", at: (f.chars - 1) / 2, size: 1 }] });
        slot += slot > 0 ? 3 : 2;
      } else if (!r.segs.length) {
        if (slot >= f.lines) fresh();
        slot++;
      } else
        for (const glyphs of breakLines(cellsOf(r.segs, m, f.chars, vertical), f.chars, r.indent ? 1 : 0)) {
          if (slot >= f.lines) fresh();
          pages.at(-1)!.lines.push({ slot, glyphs });
          slot++;
        }
    }
  }
  return { pages, headlines, heads };
}

export const widthOfCells = (text: string, m: Metrics, direction: Direction) => lengthOf(cellsOf([{ text, start: 0 }], m, Infinity, direction === "vertical"));
