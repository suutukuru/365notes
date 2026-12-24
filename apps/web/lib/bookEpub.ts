"use client";

import { partHead, type Whole } from "./backup";
import type { Direction } from "./config";
import { SITE_NAME } from "./site";
import { toRows, type Row } from "./typeset";
import { coverColor, workTitle } from "./works";

/**
 * 電子書籍（EPUB 3）。めくる向き（縦書きは右開き）を本の側で決められ、文字の大きさは読む人が変えられる。
 * 端末の中だけで作る。書体は入れず、読む端末の明朝で組む
 */
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const css = (vertical: boolean) => {
  const mode = vertical ? "vertical-rl" : "horizontal-tb";
  return `html { -epub-writing-mode: ${mode}; -webkit-writing-mode: ${mode}; writing-mode: ${mode}; }
body { margin: 0; padding: 0; font-family: "Hiragino Mincho ProN", "Yu Mincho", serif; line-height: 1.8; line-break: strict; }
p { margin: 0; }
p.in { text-indent: 1em; }
p.scene { margin-block: 1.8em; text-align: center; }
h1, h2 { font-weight: normal; margin: 0; }
h1 { font-size: 1.6em; line-height: 1.5; }
h2 { font-size: 1.25em; line-height: 1.6; margin-block: 0 2em; padding-inline-start: 2em; break-after: avoid; }
p + h2 { margin-block-start: 2em; }
h2.day { font-size: 1.1em; }
rt { font-size: 0.5em; }
.dots { -epub-text-emphasis-style: filled sesame; -webkit-text-emphasis-style: filled sesame; text-emphasis-style: filled sesame; }
.tcy { -epub-text-combine: horizontal; -webkit-text-combine: horizontal; text-combine-upright: all; }
.door { padding-block-start: 3em; padding-inline-start: 2em; }
.door p { margin-block-start: 2em; }
.end p { margin-block-end: 0.4em; }
nav ol { list-style: none; margin: 0; padding: 0; }
nav a { color: inherit; text-decoration: none; }
`;
};
const page = (title: string, body: string, attrs = "") => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="ja" xml:lang="ja">
<head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="book.css"/></head>
<body${attrs}>
${body}
</body>
</html>
`;

const inside = (r: Row, vertical: boolean) =>
  r.segs
    .map((s) =>
      s.kind === "ruby" ? `<ruby>${esc(s.text)}<rt>${esc(s.ruby!)}</rt></ruby>` : s.kind === "dots" ? `<span class="dots">${esc(s.text)}</span>` : s.kind === "tcy" && vertical ? `<span class="tcy">${esc(s.text)}</span>` : esc(s.text),
    )
    .join("");

export async function toEpub({ work, parts }: Whole, { author, direction }: { author: string; direction: Direction }): Promise<Uint8Array> {
  const vertical = direction === "vertical";
  const title = workTitle(work);
  const rules = { indent: !!work.indent, blankLines: work.blank_lines };
  const headlines: { href: string; title: string }[] = [];
  const heads: { href: string; title: string }[] = [];
  /** 区切ったところと [改ページ] で、ファイルを分ける（どのアプリでも、必ず新しい頁から始まる） */
  const chapters: { name: string; body: string }[] = [];
  for (const p of parts) {
    const rows = toRows(p.content, rules);
    if (!rows.length) continue;
    let body: string[] = [];
    const nameNow = () => `text-${String(chapters.length + 1).padStart(4, "0")}.xhtml`;
    const close = () => {
      if (body.length) chapters.push({ name: nameNow(), body: body.join("\n") });
      body = [];
    };
    const head = partHead(work, p, vertical);
    if (head) {
      heads.push({ href: nameNow(), title: head });
      body.push(`<h2 class="day">${esc(head)}</h2>`);
    }
    for (const r of rows) {
      if (r.pageBreak) close();
      if (r.headline) {
        const id = `h${headlines.length + 1}`;
        headlines.push({ href: `${nameNow()}#${id}`, title: r.segs.map((s) => s.text).join("") });
        body.push(`<h2 id="${id}">${inside(r, vertical)}</h2>`);
      } else if (r.scene) body.push(`<p class="scene">＊</p>`);
      else if (!r.segs.length) body.push(`<p><br/></p>`);
      else body.push(`<p${r.indent ? ` class="in"` : ""}>${inside(r, vertical)}</p>`);
    }
    close();
  }
  const entries = headlines.length ? headlines : heads.length ? heads : [{ href: chapters[0]!.name, title }];
  const now = new Date();
  /** 奥付の日付。縦書きでは、年を漢数字に、月と日は横に並べる */
  const day = (d: string) => {
    const n = (v: string) => (vertical ? `<span class="tcy">${Number(v)}</span>` : String(Number(v)));
    return `${vertical ? d.slice(0, 4).replace(/\d/g, (c) => "〇一二三四五六七八九"[Number(c)]!) : d.slice(0, 4)}年${n(d.slice(5, 7))}月${n(d.slice(8, 10))}日`;
  };
  const local = (d: Date) => new Intl.DateTimeFormat("en-CA").format(d);
  const end = [
    ...(author ? [`著者　${esc(author)}`] : []),
    `書きはじめ　${day(work.start_date)}`,
    ...(work.finished_at ? [`書き終わり　${day(local(new Date(work.finished_at)))}`] : []),
    `この本を作った日　${day(local(now))}`,
  ];
  const item = (id: string, href: string, type = "application/xhtml+xml", props = "") => `<item id="${id}" href="${href}" media-type="${type}"${props && ` properties="${props}"`}/>`;
  // 目次の頁は、二つ以上あるときだけ本の中にも置く
  const spine = ["cover", "door", ...(entries.length > 1 ? ["nav"] : []), ...chapters.map((_, i) => `t${i + 1}`), "end"];
  const uuid = work.id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="ja">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">urn:uuid:${uuid}</dc:identifier>
<dc:title>${esc(title)}</dc:title>
<dc:language>ja</dc:language>
${author ? `<dc:creator>${esc(author)}</dc:creator>\n` : ""}<dc:publisher>${esc(SITE_NAME)}</dc:publisher>
<meta property="dcterms:modified">${now.toISOString().slice(0, 19)}Z</meta>
<meta name="cover" content="cover-image"/>
<meta name="primary-writing-mode" content="${vertical ? "vertical-rl" : "horizontal-lr"}"/>
</metadata>
<manifest>
${[item("css", "book.css", "text/css"), item("cover-image", "cover.png", "image/png", "cover-image"), item("cover", "cover.xhtml"), item("door", "door.xhtml"), item("nav", "nav.xhtml", undefined, "nav"), ...chapters.map((c, i) => item(`t${i + 1}`, c.name)), item("end", "end.xhtml")].join("\n")}
</manifest>
<spine page-progression-direction="${vertical ? "rtl" : "ltr"}">
${spine.map((id) => `<itemref idref="${id}"/>`).join("\n")}
</spine>
</package>
`;
  const text = (s: string) => new TextEncoder().encode(s);
  return zip([
    ["mimetype", text("application/epub+zip")],
    ["META-INF/container.xml", text(`<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n`)],
    ["book/content.opf", text(opf)],
    ["book/book.css", text(css(vertical))],
    ["book/cover.png", await coverPicture(work.id, title, vertical)],
    ["book/cover.xhtml", text(page(title, `<div style="text-align:center"><img src="cover.png" alt="${esc(title)}" style="max-width:100%;max-height:100%"/></div>`))],
    ["book/door.xhtml", text(page(title, `<div class="door"><h1>${esc(title)}</h1>${author ? `<p>${esc(author)}</p>` : ""}</div>`))],
    ["book/nav.xhtml", text(page("目次", `<nav epub:type="toc"><h2>目次</h2><ol>\n${entries.map((e) => `<li><a href="${e.href}">${esc(e.title)}</a></li>`).join("\n")}\n</ol></nav>`))],
    ...chapters.map((c): [string, Uint8Array] => [`book/${c.name}`, text(page(title, c.body))]),
    ["book/end.xhtml", text(page("奥付", `<div class="end"><h2>${esc(title)}</h2>${end.map((l) => `<p>${l}</p>`).join("")}</div>`))],
  ]);
}

/** 表紙の絵。アプリの表紙と同じ色に、題簽を貼る */
async function coverPicture(id: string, title: string, vertical: boolean): Promise<Uint8Array> {
  const W = 1000;
  const H = 1410;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  const root = getComputedStyle(document.documentElement);
  const cloth = root.getPropertyValue(coverColor(id).slice(4, -1)).trim() || "#34506b";
  const box = (color: string, l: number, t: number, w: number, h: number) => {
    x.fillStyle = color;
    x.fillRect(l, t, w, h);
  };
  box(cloth, 0, 0, W, H);
  // 背のみぞ：縦書きの本は右、横書きの本は左
  for (const [color, from, w] of [["rgba(0,0,0,.13)", 0, 44], ["rgba(0,0,0,.22)", 44, 5], ["rgba(255,255,255,.16)", 49, 4]] as const) box(color, vertical ? W - from - w : from, 0, w, H);
  const letters = Array.from(title);
  // 行の長さをそろえて、二行までに収まる大きさにする
  const room = vertical ? 700 : 600;
  const size = [78, 64, 52, 42].find((s) => letters.length * s * 1.08 <= room * 1.9) ?? 34;
  const rows = Math.ceil((letters.length * size * 1.08) / room);
  const per = Math.ceil(letters.length / rows);
  const lines = Array.from({ length: rows }, (_, i) => letters.slice(i * per, (i + 1) * per));
  const deep = rows * size * 1.5;
  const w = vertical ? Math.max(150, deep + 70) : 690;
  const h = vertical ? 800 : Math.max(210, deep + 110);
  const l = vertical ? 115 : (W - w) / 2 + 20;
  const t = vertical ? 135 : 290;
  box("#fbf7f0", l, t, w, h);
  x.strokeStyle = cloth;
  x.lineWidth = 2.5;
  x.strokeRect(l + 12, t + 12, w - 24, h - 24);
  x.fillStyle = "#211c1a";
  const font = `500 ${size}px ${root.getPropertyValue("--font-mincho").trim() || "serif"}, "Hiragino Mincho ProN", serif`;
  x.font = font;
  await document.fonts.load(font, title).catch(() => {});
  x.textAlign = "center";
  x.textBaseline = "middle";
  lines.forEach((line, i) => {
    const mid = (i - (rows - 1) / 2) * size * 1.5;
    line.forEach((ch, k) => {
      if (!vertical) return x.fillText(ch, l + w / 2 + (k - (line.length - 1) / 2) * size * 1.08, t + h / 2 + mid);
      x.save();
      x.translate(l + w / 2 - mid, t + 60 + (k + 0.5) * size * 1.08);
      if (/[ー―—–\-…‥〜～「」『』（）()［］\[\]【】〔〕〈〉《》：:＝=a-z]/.test(ch)) x.rotate(Math.PI / 2);
      else if (/[、。，．]/.test(ch)) x.translate(size * 0.6, -size * 0.6);
      else if (/[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/.test(ch)) x.translate(size * 0.1, -size * 0.1);
      x.fillText(ch, 0, 0);
      x.restore();
    });
  });
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("cover");
  return new Uint8Array(await blob.arrayBuffer());
}

// ------------------------------------------------------------ ひとまとめにする（圧縮しない ZIP）
let table: Uint32Array | null = null;
function crc32(b: Uint8Array) {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  let c = 0xffffffff;
  for (const v of b) c = table[(c ^ v) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zip(files: [string, Uint8Array][]): Uint8Array {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const body: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  /** 数を [値, バイト数] の並びで書く */
  const bytes = (...v: [number, 2 | 4][]) => {
    const d = new DataView(new ArrayBuffer(v.reduce((n, [, s]) => n + s, 0)));
    let p = 0;
    for (const [n, s] of v) {
      if (s === 2) d.setUint16(p, n, true);
      else d.setUint32(p, n, true);
      p += s;
    }
    return new Uint8Array(d.buffer);
  };
  for (const [name, data] of files) {
    const n = new TextEncoder().encode(name);
    const common: [number, 2 | 4][] = [[10, 2], [0, 2], [0, 2], [time, 2], [date, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [n.length, 2], [0, 2]];
    const head = bytes([0x04034b50, 4], ...common);
    body.push(head, n, data);
    list.push(bytes([0x02014b50, 4], [10, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), n);
    at += head.length + n.length + data.length;
  }
  const size = list.reduce((n, b) => n + b.length, 0);
  const all = [...body, ...list, bytes([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2])];
  const out = new Uint8Array(at + size + 22);
  let p = 0;
  for (const b of all) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}
