/**
 * 本文の決まり（しおりの組版に合わせたもの）。書いた文はそのまま残し、組むときに解釈する。
 *
 * - 改行一つ＝段落。地の文は一字下げる。「『（ などで始まる行と、すでに字下げした行は下げない
 * - 空行：paragraph（新しい作品）は詰める。空けたいところには印を置く。literal は書いたとおりに空ける
 * - 印だけの行（前後の空行は無視する。全角の括弧や、青空文庫の ［＃改ページ］ も同じ）
 *   [改行] 一行空ける／[＊] 場面の切りかえ（真ん中に ＊。上下を一行ずつ空ける）／[改ページ] 次の行から新しい頁
 *   [見出し：雨の街] 見出しとして刷り、目次に載せる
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
  /** 場面の切りかえ */
  scene?: boolean;
  headline?: boolean;
  /** この行から新しい頁にする */
  pageBreak: boolean;
}

export const MARKS = { blank: "[改行]", scene: "[＊]", page: "[改ページ]" } as const;
export const HEADLINE = ["[見出し：", "]"] as const;
type Mark = keyof typeof MARKS | "headline";
// API の lib/text.ts の countBody にも同じ並びがある
const markLine = /^[ \t　]*[[［][＃#]?(?:(改行|空行|一行空き|一行あき)|([＊*]|切り替え|切りかえ|切替|場面転換)|改ページ)[\]］][ \t　]*$/;
const headlineLine = /^[ \t　]*[[［][＃#]?見出し[ 　:：]*([^\]］\n]*)[\]］][ \t　]*$/;
const markOf = (line: string): Mark | null => {
  if (headlineLine.test(line)) return "headline";
  const m = markLine.exec(line);
  return m && (m[1] ? "blank" : m[2] ? "scene" : "page");
};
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
  /** 直前が印の行（続く空行は無視する） */
  let marked = false;
  let position = 0;
  for (const raw of text.split("\n")) {
    const start = position;
    position += raw.length + 1;
    const mark = markOf(raw);
    if (mark) {
      blanks = [];
      marked = true;
      if (mark === "page") pageBreak = rows.length > 0;
      else if (mark === "headline") {
        const name = headlineLine.exec(raw)![1]!.trimEnd();
        if (!name) continue; // 書きかけの見出し
        rows.push({ start, segs: parseLine(name, start + raw.indexOf(name, raw.indexOf("見出し") + 3)), indent: false, headline: true, pageBreak });
        pageBreak = false;
      }
      else {
        rows.push({ start, segs: mark === "scene" ? [{ text: "＊", start }] : [], indent: false, scene: mark === "scene", pageBreak });
        pageBreak = false;
      }
      continue;
    }
    const line = raw.replace(/\s+$/, "");
    if (!line) {
      if (!marked) blanks.push(start);
      continue;
    }
    if (rules.blankLines === "literal") for (const b of blanks) rows.push({ start: b, segs: [], indent: false, pageBreak: false });
    blanks = [];
    marked = false;
    rows.push({ start, segs: parseLine(line, start), indent: rules.indent && !noIndentStart.test(line), pageBreak });
    pageBreak = false;
  }
  return rows;
}

/** 記号を外した文（目次や、開く演出でちらっと見せる文に使う） */
export function plainText(text: string): string {
  return text
    .split("\n")
    .filter((l) => !markLine.test(l))
    .map((l) => headlineLine.exec(l)?.[1]!.trimEnd() ?? l)
    .join("\n")
    .replace(NOTATION, (_, dots, base, _r, kanji) => dots ?? base ?? kanji);
}

/** 頭だけ切り出した文用：途中で切れたルビの記号も落とす */
export const excerptText = (text: string) => plainText(text).replace(/[|｜]([^|｜《》\n]*)(《[^《》\n]*)?$/, "$1");

let segmenter: Intl.Segmenter | null = null;
/** 作品の字数：空白・改行・印の行・ルビの読み・傍点の記号は数えない（API の countBody と同じ決まり） */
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
    if (!inRange || !line.trim() || markOf(line) || noIndentStart.test(line)) return line;
    count++;
    if (start > a) caret++;
    return `　${line}`;
  });
  return { text: out.join("\n"), start: caret, end: caret, count };
}

/** 文の終わりとみなす行末 */
const sentenceEnd = /[。．！？!?」』）)】〕》〉…―─♪♡☆★.]$/;
/** 前の行とつながない書き出し：字下げ、会話文や括弧、箇条書き、URL */
const ownLine = /^([\s　「『（(〈《【〔“"―─…｢・●○■□◆◇▼▽※＊*#＃-]|[0-9０-９]+[.．、)）]|https?:)/;
/** 見出しらしい行：短くて、ひらがなや読点で終わらない（「第一章」「夜明けの街」「12月22日」） */
const headingLike = (l: string) => l.length <= 20 && !sentenceEnd.test(l) && !/[\p{Script=Hiragana}、，,]$/u.test(l);
const openQuotes = (l: string) => (l.match(/[「『]/g)?.length ?? 0) - (l.match(/[」』]/g)?.length ?? 0);

/**
 * 改行だらけの文を、小説の形（改行＝段落の変わり目だけ）に整える。
 * - 文の途中の改行は、つなぐ。「」が閉じるまでの改行もつなぐ
 * - 空行はなくす。ほかより目立って広く空けてあるところだけは、わざと空けたものとみて [改行] を置く
 * - ところどころの空行で段落を分け、その中を一文ごとに改行している文は、段落の中をつなぐ
 * - 会話文・字下げした行・見出しらしい行・印の行は、いつも独立した行のまま
 */
export function novelize(text: string): string {
  const lines: { text: string; gap: number }[] = [];
  let blank = 0;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line) blank++;
    else {
      lines.push({ text: line, gap: lines.length ? blank : 0 });
      blank = 0;
    }
  }
  if (lines.length < 2) return lines[0]?.text ?? "";
  // 印の前後の空行は、数に入れずに詰める
  const beside = (i: number) => markOf(lines[i]!.text) !== null || markOf(lines[i - 1]!.text) !== null;
  const gaps = lines.flatMap((l, i) => (i > 0 && !beside(i) ? [l.gap] : [])).sort((a, b) => a - b);
  const usual = gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.75))] ?? 0;
  const wide = usual * 2 + 1;
  const indented = lines.some((l) => l.text.startsWith("　"));
  const blocks = usual > 0 && gaps[0] === 0 && !indented;
  /** この行から先、空行までのあいだに文の終わりがあるか（なければ詩や一覧とみて、つながない） */
  const ends = (i: number) => {
    for (let j = i; j < lines.length && (j === i || lines[j]!.gap === 0); j++) if (sentenceEnd.test(lines[j]!.text)) return true;
    return false;
  };

  /** 前の行が、見出しの置かれそうなところ（文の頭、空行や印のあと）か。文のすぐあとなら、ごく短い行だけ */
  const headed = (i: number) =>
    i === 1 ||
    lines[i - 1]!.gap > 0 ||
    markOf(lines[i - 2]!.text) !== null ||
    (sentenceEnd.test(lines[i - 2]!.text) && lines[i - 1]!.text.length <= 12 && !/^\p{Script=Hiragana}/u.test(lines[i]!.text));

  const out = [lines[0]!.text];
  let quote = Math.max(0, openQuotes(lines[0]!.text));
  for (let i = 1; i < lines.length; i++) {
    const { text: line, gap } = lines[i]!;
    const prev = lines[i - 1]!.text;
    const apart = beside(i);
    let join = false;
    if (!apart && gap < wide) {
      if (quote > 0) join = gap <= usual && !/^[「『]/.test(line);
      else if (ownLine.test(line)) join = false;
      else if (/[、，]$/.test(prev)) join = true;
      else if (gap > 0) join = false;
      else if (sentenceEnd.test(prev)) join = blocks && !/[」』）)]$/.test(prev) && !/^[「『（(]/.test(prev);
      else join = !(headingLike(prev) && headed(i)) && ends(i);
    }
    if (join) {
      const last = out.length - 1;
      const space = /[!-~]$/.test(prev) && /^[!-~]/.test(line) ? " " : "";
      out[last] += space + line.replace(/^[\s　]+/, "");
      quote = Math.max(0, quote + openQuotes(line));
    } else {
      if (!apart && gap >= wide) out.push(MARKS.blank);
      out.push(line);
      quote = Math.max(0, openQuotes(line));
    }
  }
  return out.join("\n");
}

/** メモなどから貼り付けた文を整える：見えない文字や紛れた空白を落とし、小説の形にする */
export function tidyPaste(raw: string): string {
  const text = raw
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[\u200b\u2060\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/([。、」』）！？]) +(?=[^\x00-\x7f])/g, "$1");
  if (!text.includes("\n")) return text;
  const body = novelize(
    text
      .split("\n")
      // 行頭の半角の空白・タブは、字下げの全角一つにする。一行目は、行の途中に貼ることもあるので触らない
      .map((l, i) => (i === 0 ? l : l.replace(/^[ \t]+/, () => (noIndentStart.test(l.trimStart()) ? "" : "　"))))
      .join("\n"),
  );
  // 前後の改行は、続きを書く場所のしるしなので、一つだけ残す
  return body && `${/^[ \t　]*\n/.test(text) ? "\n" : ""}${body}${/\n[ \t　]*$/.test(text) ? "\n" : ""}`;
}

/** いまある文を整える。範囲を選んでいれば、その行だけ */
export function tidyLines(text: string, start: number, end: number): Edit {
  const whole = start === end;
  const a = whole ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const stop = whole ? -1 : text.indexOf("\n", end);
  const b = stop < 0 ? text.length : stop;
  const body = tidyPaste(text.slice(a, b));
  // カーソルは、空白と改行を除いて同じ文字のところに置く（足した [改行] も飛ばす）
  const src = text.slice(a, Math.max(a, whole ? start : b)).replace(/\s/g, "");
  let seen = 0;
  let i = 0;
  while (i < body.length && seen < src.length) {
    if (body[i] === src[seen]) seen++;
    i++;
  }
  return { text: text.slice(0, a) + body + text.slice(b), start: a + i, end: a + i };
}

/** 印だけの行を、カーソルのところに入れる */
export function insertMark(text: string, at: number, mark: string): Edit {
  const before = at > 0 && text[at - 1] !== "\n" ? "\n" : "";
  const after = text[at] === "\n" ? "" : "\n";
  const ins = `${before}${mark}${after}`;
  const caret = at + ins.length + (after ? 0 : 1);
  return { text: text.slice(0, at) + ins + text.slice(at), start: caret, end: caret };
}

/** 見出しの行を入れて、括弧の中にカーソルを置く。行の中の文字を選んでいれば、その文字を見出しにする */
export function insertHeadline(text: string, a: number, b: number): Edit {
  const picked = text.slice(a, b);
  const name = picked.includes("\n") || /[\]］]/.test(picked) ? "" : picked.trim();
  const at = name ? a : b;
  const rest = text.slice(name ? b : at);
  const before = at > 0 && text[at - 1] !== "\n" ? "\n" : "";
  const head = `${text.slice(0, at)}${before}${HEADLINE[0]}${name}`;
  return { text: `${head}${HEADLINE[1]}${rest && !rest.startsWith("\n") ? "\n" : ""}${rest}`, start: head.length, end: head.length };
}

/** 空でない行の数（印の行は数えない） */
export const countParagraphs = (text: string) => text.split("\n").filter((l) => l.trim() && !markOf(l)).length;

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
