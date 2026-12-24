"use client";

import { coverOf, photoOf } from "./cover";
import { workTitle } from "./works";

/** 電子書籍と PDF の表紙の絵。画面の表紙（components/Cover.tsx）と同じ形・色・写真で描く。文庫の比 */
const W = 1000;
const H = 1410;
const SCALE = 1.4;
const PAPER = "#f4ecdd";
const INK = "#211c1a";

export async function coverPicture(work: { id: string; title: string; cover?: string }, vertical: boolean): Promise<{ bytes: Uint8Array; type: "image/png" | "image/jpeg" }> {
  const title = workTitle(work);
  const { style, color } = coverOf(work);
  const photo = await photoOf(work.id).catch(() => null);
  const c = document.createElement("canvas");
  c.width = W * SCALE;
  c.height = H * SCALE;
  const x = c.getContext("2d")!;
  x.scale(SCALE, SCALE);
  const root = getComputedStyle(document.documentElement);
  const cloth = root.getPropertyValue(`--iro-${color}`).trim() || "#34506b";
  const face = `${root.getPropertyValue("--font-mincho").trim() || "serif"}, "Hiragino Mincho ProN", serif`;
  await document.fonts.load(`500 64px ${face}`, title).catch(() => {});
  const box = (fill: string, l: number, t: number, w: number, h: number) => {
    x.fillStyle = fill;
    x.fillRect(l, t, w, h);
  };
  const line = (stroke: string, width: number, l: number, t: number, w: number, h: number) => {
    x.strokeStyle = stroke;
    x.lineWidth = width;
    x.strokeRect(l, t, w, h);
  };

  /** 題を何行かに分ける。行の長さをそろえて、終わりの一文字だけが残らないように */
  const fit = (room: number, sizes: number[]) => {
    const letters = Array.from(title);
    const size = sizes.find((s) => letters.length * s * 1.08 <= room * 1.9) ?? sizes.at(-1)! * 0.8;
    const rows = Math.max(1, Math.ceil((letters.length * size * 1.08) / room));
    const per = Math.ceil(letters.length / rows);
    return { size, rows: Array.from({ length: rows }, (_, i) => letters.slice(i * per, (i + 1) * per)) };
  };
  type Fit = ReturnType<typeof fit>;
  /** 題を書く。縦書きは top から、横書きは cy を真ん中に */
  const write = ({ size, rows }: Fit, ink: string, cx: number, top: number, cy: number) => {
    x.fillStyle = ink;
    x.font = `500 ${size}px ${face}`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    rows.forEach((row, i) => {
      const mid = (i - (rows.length - 1) / 2) * size * 1.5;
      row.forEach((ch, k) => {
        if (!vertical) return x.fillText(ch, cx + (k - (row.length - 1) / 2) * size * 1.08, cy + mid);
        x.save();
        x.translate(cx - mid, top + (k + 0.5) * size * 1.08);
        if (/[ー―—–\-…‥〜～「」『』（）()［］\[\]【】〔〕〈〉《》：:＝=a-z]/.test(ch)) x.rotate(Math.PI / 2);
        else if (/[、。，．]/.test(ch)) x.translate(size * 0.6, -size * 0.6);
        else if (/[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/.test(ch)) x.translate(size * 0.1, -size * 0.1);
        x.fillText(ch, 0, 0);
        x.restore();
      });
    });
  };
  const label = () => {
    const f = fit(vertical ? 700 : 600, [78, 64, 52, 42]);
    const deep = f.rows.length * f.size * 1.5;
    const w = vertical ? Math.max(150, deep + 70) : 690;
    const h = vertical ? 800 : Math.max(210, deep + 110);
    const l = vertical ? 115 : (W - w) / 2 + 20;
    const t = vertical ? 135 : 290;
    box("#fbf7f0", l, t, w, h);
    line(photo ? "#5b514a" : cloth, 2.5, l + 12, t + 12, w - 24, h - 24);
    write(f, INK, l + w / 2, t + 60, t + h / 2);
  };
  /** 背のみぞ：縦書きの本は右、横書きの本は左 */
  const groove = () => {
    for (const [fill, from, w] of [["rgba(0,0,0,.13)", 0, 44], ["rgba(0,0,0,.22)", 44, 5], ["rgba(255,255,255,.16)", 49, 4]] as const) box(fill, vertical ? W - from - w : from, 0, w, H);
  };

  if (photo) {
    const img = await createImageBitmap(new Blob([photo.bytes], { type: "image/jpeg" }));
    x.drawImage(img, 0, 0, W, H);
    img.close();
    if (photo.label) label();
  } else if (style === "band") {
    box(PAPER, 0, 0, W, H);
    box(cloth, 0, 975, W, 8);
    box(cloth, 0, 1000, W, H - 1000);
    groove();
    const f = fit(vertical ? 760 : 720, [92, 78, 64, 52]);
    const long = Math.max(...f.rows.map((r) => r.length)) * f.size * 1.08;
    write(f, INK, W / 2, 490 - long / 2, 480);
  } else if (style === "frame") {
    box(cloth, 0, 0, W, H);
    groove();
    const l = vertical ? 60 : 105;
    line(PAPER, 5, l, 60, W - 165, H - 120);
    line(PAPER, 2, l + 18, 78, W - 201, H - 156);
    const f = fit(vertical ? 860 : 660, [92, 78, 64, 52]);
    const long = Math.max(...f.rows.map((r) => r.length)) * f.size * 1.08;
    write(f, PAPER, l + (W - 165) / 2, 640 - long / 2, 560);
  } else {
    box(cloth, 0, 0, W, H);
    groove();
    label();
  }
  const type = photo ? "image/jpeg" : "image/png";
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.86));
  if (!blob) throw new Error("cover");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type };
}
