/**
 * 本文の決まり（しおりの組版に合わせたもの）。書いた文はそのまま残し、組むときに解釈する。
 *
 * - 改行一つ＝段落。地の文は一字下げる。「『（ などで始まる行と、すでに字下げした行は下げない
 * - 空行：literal は書いたとおりに空ける。paragraph は一つ目を段落の区切りとみなして空けない
 * - [改ページ]（青空文庫の ［＃改ページ］ も）だけの行で、次の行から新しい頁になる。前後の空行は無視する
 * - ルビ ｜親文字《よみ》・漢字《よみ》、傍点 《《文字》》（青空文庫・カクヨムなどと同じ書き方）
 */
export type BlankLines = "literal" | "paragraph";
export interface Rules {
  indent: boolean;
  blankLines: BlankLines;
}

/** 段落の中の一続き。start は原文での文字位置 */
export interface Seg {
  text: string;
  start: number;
  kind?: "ruby" | "dots" | "tcy";
  ruby?: string;
}
export interface Row {
  start: number;
  /** 空なら空行 */
  segs: Seg[];
  indent: boolean;
  /** この行から新しい頁にする */
  pageBreak: boolean;
}

export const PAGE_BREAK = "[改ページ]";
const pageBreakLine = /^[ \t　]*[[［][＃#]?改ページ[\]］][ \t　]*$/;
/** 字下げしない書き出し：空白（字下げ済み）、会話文や括弧、ダッシュなど */
const noIndentStart = /^[\s　「『（(〈《【〔“"―─…｢]/;

const NOTATION = /《《([^《》\n]+)》》|[|｜]([^|｜《》\n]+)《([^《》\n]+)》|([\p{Script=Han}々〆ヶ]+)《([^《》\n]+)》/gu;
/** 縦書きで横に並べる半角：一〜三桁の数字、!? など。半角の続きをまとめて拾ってから確かめる（後読みは iOS 16.3 以前で使えない） */
const ASCII_RUN = /[0-9A-Za-z.,]+|[!?]+/g;
const TCY = /^([0-9]{1,3}|[!?]{1,2})$/;
/** これより長い親文字は、行で割れるように分けて組む（割れないと一行に収まらず、はみ出す） */
const RUBY_MAX = 6;

function parseLine(line: string, start: number): Seg[] {
  const out: Seg[] = [];
  const plain = (from: number, to: number) => {
    let at = from;
    for (const m of line.slice(from, to).matchAll(ASCII_RUN)) {
      if (!TCY.test(m[0])) continue;
      const i = from + m.index;
      if (i > at) out.push({ text: line.slice(at, i), start: start + at });
      out.push({ text: m[0], start: start + i, kind: "tcy" });
      at = i + m[0].length;
    }
    if (at < to) out.push({ text: line.slice(at, to), start: start + at });
  };
  let at = 0;
  for (const m of line.matchAll(NOTATION)) {
    plain(at, m.index);
    if (m[1]) {
      let p = start + m.index + 2;
      for (const ch of m[1]) {
        out.push({ text: ch, start: p, kind: "dots", ruby: "﹅" });
        p += ch.length;
      }
    } else {
      const base = Array.from(m[2] ?? m[4]!);
      const yomi = Array.from(m[3] ?? m[5]!);
      const n = Math.ceil(base.length / RUBY_MAX);
      let p = start + m.index + (m[2] ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const cut = (a: string[]) => a.slice(Math.round((a.length * i) / n), Math.round((a.length * (i + 1)) / n)).join("");
        out.push({ text: cut(base), start: p, kind: "ruby", ruby: cut(yomi) });
        p += cut(base).length;
      }
    }
    at = m.index + m[0].length;
  }
  plain(at, line.length);
  return out;
}

export function toRows(text: string, rules: Rules): Row[] {
  const rows: Row[] = [];
  let blanks: number[] = [];
  let pageBreak = false;
  let position = 0;
  for (const raw of text.split("\n")) {
    const start = position;
    position += raw.length + 1;
    if (pageBreakLine.test(raw)) {
      blanks = [];
      pageBreak = rows.length > 0;
      continue;
    }
    const line = raw.replace(/\s+$/, "");
    if (!line) {
      if (!pageBreak) blanks.push(start);
      continue;
    }
    for (const b of rules.blankLines === "paragraph" ? blanks.slice(1) : blanks) rows.push({ start: b, segs: [], indent: false, pageBreak: false });
    blanks = [];
    rows.push({ start, segs: parseLine(line, start), indent: rules.indent && !noIndentStart.test(line), pageBreak });
    pageBreak = false;
  }
  return rows;
}

/** 記号を外した文（目次や、開く演出でちらっと見せる文に使う） */
export function plainText(text: string): string {
  return text
    .split("\n")
    .filter((l) => !pageBreakLine.test(l))
    .join("\n")
    .replace(NOTATION, (_, dots, base, _r, kanji) => dots ?? base ?? kanji);
}

/** 頭だけ切り出した文用：途中で切れたルビの記号も落とす */
export const excerptText = (text: string) => plainText(text).replace(/[|｜]([^|｜《》\n]*)(《[^《》\n]*)?$/, "$1");

let segmenter: Intl.Segmenter | null = null;
/** 作品の字数：空白・改行・改ページ・ルビの読み・傍点の記号は数えない（API の countBody と同じ決まり） */
export function countBody(text: string): number {
  segmenter ??= new Intl.Segmenter("ja", { granularity: "grapheme" });
  let n = 0;
  for (const _ of segmenter.segment(plainText(`${text}\n`).replace(/\s+/g, ""))) n++;
  return n;
}

// ------------------------------------------------------------ 書くときの操作
export interface Edit {
  text: string;
  start: number;
  end: number;
}

/** 段落の行頭に全角の空白を入れてそろえる。範囲を選んでいればその行だけ。会話文・字下げ済み・空行は触らない */
export function indentParagraphs(text: string, start: number, end: number): Edit & { count: number } {
  let position = 0;
  let count = 0;
  let caret = start;
  const out = text.split("\n").map((line) => {
    const a = position;
    const b = a + line.length;
    position = b + 1;
    const inRange = start === end || (b >= start && a <= end);
    if (!inRange || !line.trim() || pageBreakLine.test(line) || noIndentStart.test(line)) return line;
    count++;
    if (start > a) caret++;
    return `　${line}`;
  });
  return { text: out.join("\n"), start: caret, end: caret, count };
}

/**
 * メモなどから貼り付けた文を、この本の書き方に整える。
 * - 見えない文字（幅のない空白など）と行末の空白を落とす
 * - 日本語の句読点のあとに紛れた半角の空白を落とす（「。 そして」→「。そして」）
 * - 行頭の半角の空白・タブは、字下げの全角一つにする（会話文などの前なら落とす）
 * - すべての段落のあいだが空行のメモは、空行を一つずつ減らす（しおりの「段落扱い」と同じ）。
 *   改行だけの段落と混ざっているなら、空行は場面の切れ目とみなして残す
 */
export function tidyPaste(raw: string): string {
  const text = raw
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[\u200b\u2060\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/([。、」』）！？]) +(?=[^\x00-\x7f])/g, "$1");
  if (!text.includes("\n")) return text;
  const lines = text.split("\n").map((l, i) => {
    const line = l.replace(/[ \t　]+$/, "");
    // 一行目は、行の途中に貼ることもあるので空白を触らない
    return i === 0 ? line : line.replace(/^[ \t]+/, () => (noIndentStart.test(line.trimStart()) ? "" : "　"));
  });
  const body = lines.join("\n");
  const gaps = body.trim().match(/\n+/g) ?? [];
  return gaps.length >= 2 && gaps.every((g) => g.length >= 2) ? body.replace(/\n\n(?=\n*[^\n])/g, "\n") : body;
}

export function insertPageBreak(text: string, at: number): Edit {
  const before = at > 0 && text[at - 1] !== "\n" ? "\n" : "";
  const after = text[at] === "\n" ? "" : "\n";
  const ins = `${before}${PAGE_BREAK}${after}`;
  const caret = at + ins.length + (after ? 0 : 1);
  return { text: text.slice(0, at) + ins + text.slice(at), start: caret, end: caret };
}

/** 空でない行の数（改ページの行は数えない） */
export const countParagraphs = (text: string) => text.split("\n").filter((l) => l.trim() && !pageBreakLine.test(l)).length;

export interface Found {
  starts: number[];
  length: number;
}
/** 大文字小文字を区別せずに、重ならない一致の位置をすべて探す */
export function findAll(text: string, query: string): Found {
  if (!query) return { starts: [], length: 0 };
  const t = text.toLowerCase();
  const q = query.toLowerCase();
  // 小文字にすると長さが変わる文字があるときは、区別して探す
  const fold = t.length === text.length && q.length === query.length;
  const hay = fold ? t : text;
  const needle = fold ? q : query;
  const starts: number[] = [];
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + needle.length)) starts.push(i);
  return { starts, length: needle.length };
}
/** position 以降で最初の一致の番号（なければ最初） */
export const nearest = (starts: number[], position: number) => Math.max(0, starts.findIndex((s) => s >= position));
