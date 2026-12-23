"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import type { Direction } from "./config";

/**
 * 本の見え方と、書くときの設定。この端末に残す（作品の中身や、ほかの人の見え方は変わらない）。
 * 作品ごとの組みの決まり（字下げ・空行・頁の頭）は、書き手が決めて API に持つ。
 */
export const FONTS = {
  standard: { label: "明朝", note: "文庫の本文に近い、端末の明朝体", css: `"Hiragino Mincho ProN", "Yu Mincho", var(--font-noto), "Noto Serif JP", serif` },
  shippori: { label: "しっぽり明朝", note: "昔の活字のような、やわらかい明朝", css: `var(--font-mincho), "Hiragino Mincho ProN", serif` },
  oldmin: { label: "オールド明朝", note: "ふところの狭い、文芸書らしい明朝", css: `var(--font-oldmin), "Hiragino Mincho ProN", serif` },
  klee: { label: "教科書体", note: "鉛筆で書いたような字", css: `var(--font-klee), "Klee", serif` },
  gothic: { label: "ゴシック", note: "線の太さがそろった字", css: `var(--font-gothic), "Hiragino Sans", sans-serif` },
} as const;
export type FontId = keyof typeof FONTS;
/**
 * 書くときは、端末に入っている書体だけを使う。Web フォントは使う字の分だけあとから届くので、
 * 初めての漢字を打つたびに通信を待つことになり、入力が遅れて見える（本に戻れば選んだ書体で組む）
 */
export const writeFontCss = (id: "mincho" | "gothic") =>
  id === "gothic" ? `-apple-system, BlinkMacSystemFont, "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic UI", "Noto Sans JP", "Noto Sans CJK JP", sans-serif` : `"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif`;

export const SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 25] as const;
export const LEADINGS = { tight: 1.55, normal: 1.7, loose: 2 } as const;
export const MARGINS = { narrow: 1, normal: 1.7, wide: 2.6 } as const;

/** 書く画面の文字の大きさ。16px 未満だと iOS が画面を拡大するので、そこを下限にする */
export const WRITE_SIZES = [16, 17, 18, 20, 22, 25] as const;

export interface ViewSettings {
  /** 本を開く向き。work = 作品の決まりどおり。読む人が好きに変えられる */
  direction: "work" | Direction;
  font: FontId;
  /** bunko = 文庫の一頁（38字×16行ほど）を画面に収める / fit = 字の大きさを自分で決める */
  layout: "fit" | "bunko";
  size: number;
  leading: keyof typeof LEADINGS;
  margin: keyof typeof MARGINS;
  turn: "curl" | "slide" | "fade" | "none";
  paper: "kinari" | "white" | "night";
  folio: boolean;
  runningTitle: boolean;
  /** 書く画面（横書き）の文字の大きさと書体 */
  writeSize: number;
  writeFont: "gothic" | "mincho";
  /** 字下げした行で改行したら、次の行も字下げする */
  autoIndent: boolean;
  /** 白紙の日を書きはじめるとき、一行目に日付を入れておく */
  autoDate: boolean;
}

const DEFAULTS: ViewSettings = {
  direction: "work",
  font: "standard",
  layout: "bunko",
  size: 14,
  leading: "normal",
  margin: "normal",
  turn: "curl",
  paper: "kinari",
  folio: true,
  runningTitle: true,
  writeSize: 16,
  writeFont: "gothic",
  autoIndent: true,
  autoDate: false,
};

const KEY = "365notes:view";
const listeners = new Set<() => void>();
let current: ViewSettings | null = null;

const OPTIONS: { [K in keyof ViewSettings]?: readonly unknown[] } = {
  font: Object.keys(FONTS),
  layout: ["fit", "bunko"],
  size: SIZES,
  leading: Object.keys(LEADINGS),
  margin: Object.keys(MARGINS),
  turn: ["curl", "slide", "fade", "none"],
  paper: ["kinari", "white", "night"],
  direction: ["work", "vertical", "horizontal"],
  writeSize: WRITE_SIZES,
  writeFont: ["gothic", "mincho"],
};

function read(): ViewSettings {
  if (current) return current;
  const v: Record<string, unknown> = { ...DEFAULTS };
  try {
    // 変えたところだけを残す。古い版は全部を残していたので、当時の既定（16）のままなら、いまの既定に合わせる
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    if (!saved.v && saved.size === 16) delete saved.size;
    // 2 までの既定は fit。字の大きさや行間を自分で選んでいた人は、そのまま fit で開く
    if (saved.v !== 3 && !saved.layout && (saved.size || saved.leading || saved.margin)) saved.layout = "fit";
    for (const k of Object.keys(DEFAULTS) as (keyof ViewSettings)[]) {
      // 知らない値（古い版・新しい版のもの）は既定に戻す
      const ok = OPTIONS[k] ? OPTIONS[k]!.includes(saved[k]) : typeof saved[k] === "boolean";
      if (ok) v[k] = saved[k];
    }
  } catch {}
  return (current = v as unknown as ViewSettings);
}

export function setView(change: Partial<ViewSettings>) {
  current = { ...read(), ...change };
  try {
    const changed = Object.entries(current).filter(([k, v]) => v !== DEFAULTS[k as keyof ViewSettings]);
    localStorage.setItem(KEY, JSON.stringify({ v: 3, ...Object.fromEntries(changed) }));
  } catch {}
  listeners.forEach((f) => f());
}

export function useView(): ViewSettings {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    read,
    () => DEFAULTS,
  );
}

/** 本を開く向き：見る人の設定が先、なければ作品の決まり */
export const directionOf = (v: ViewSettings, work: Direction): Direction => (v.direction === "work" ? work : v.direction);

export interface Geometry {
  fs: number;
  lh: number;
  /** 一行の字数・一頁の行数 */
  chars: number;
  lines: number;
  paperW: number;
  paperH: number;
  /** 版面のまわりの余白 */
  top: number;
  bottom: number;
  side: number;
}

/** 紙の大きさと設定から、文字の大きさと「何字 × 何行」を決める（字数・行数はいつも整数。半端な余りは余白に回す） */
export function geometry(w: number, h: number, v: ViewSettings, direction: Direction): Geometry | null {
  if (w < 80 || h < 120) return null;
  const vertical = direction === "vertical";
  if (v.layout === "bunko") {
    // 文庫本の一頁（縦書きで38字×16行ほど）が画面に収まる大きさ。画面が縦に長ければ一行を43字まで伸ばす。
    // 小さな画面では、読めなくなるほど字を縮めず、字数のほうを減らす
    const lead = 1.7;
    const [inline, block] = vertical ? [h, w] : [w, h];
    const [chars0, lines0] = vertical ? [38, 16] : [26, 22];
    const [padI, padB] = vertical ? [4.8, 3] : [3, 5.4];
    const fit = Math.floor(Math.min(inline / (chars0 + padI), block / (lines0 * lead + padB)) * 4) / 4;
    const fs = Math.min(22, Math.max(11, fit));
    const small = fit < 11;
    const chars = Math.max(6, Math.min(vertical ? 43 : small ? 36 : 28, Math.floor(inline / fs - padI)));
    const lines = Math.max(3, Math.min(small ? 24 : vertical ? 16 : 28, Math.floor((block / fs - padB) / lead)));
    const lh = fs * lead;
    const [textW, textH] = vertical ? [lines * lh, chars * fs] : [chars * fs, lines * lh];
    const edge = fs * (vertical ? 2.4 : 2.7);
    return { fs, lh, chars, lines, paperW: Math.min(w, textW + fs * 3), paperH: Math.min(h, textH + edge * 2), top: edge, bottom: edge, side: fs * 1.5 };
  }
  const fs = v.size;
  const lh = Math.round(fs * LEADINGS[v.leading]);
  const m = MARGINS[v.margin] * 16;
  const top = Math.max(m, 34);
  const bottom = Math.max(m, 34);
  if (vertical) {
    const paperW = Math.min(w, 24 * lh + m * 2);
    const chars = Math.max(6, Math.min(42, Math.floor((h - top - bottom) / fs)));
    const lines = Math.max(3, Math.floor((paperW - m * 2) / lh));
    return { fs, lh, chars, lines, paperW, paperH: Math.min(h, chars * fs + top + bottom + fs), top, bottom, side: m };
  }
  const paperW = Math.min(w, 36 * fs + m * 2);
  const chars = Math.max(6, Math.floor((paperW - m * 2) / fs));
  const lines = Math.max(3, Math.floor((h - top - bottom) / lh));
  return { fs, lh, chars, lines, paperW, paperH: h, top, bottom, side: m };
}

/** 本文の書体・大きさを CSS 変数で渡す */
export const typeVars = (v: ViewSettings, g: Geometry | null) =>
  ({
    "--bf": FONTS[v.font].css,
    "--fs": `${g?.fs ?? v.size}px`,
    "--lh": `${g?.lh ?? v.size * LEADINGS[v.leading]}px`,
  }) as CSSProperties;
