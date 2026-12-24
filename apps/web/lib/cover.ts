"use client";

import { useEffect, useSyncExternalStore } from "react";
import { onForget, photos, type Photo } from "./offline";
import { coverColor } from "./works";

/** 表紙の形と色。サーバには「形-色」だけを持つ（API の routes/me.ts の isCover と合わせる） */
export const COVER_STYLES = [
  ["label", "題の札"],
  ["frame", "枠"],
  ["band", "帯"],
] as const;
export const COVER_COLORS = [
  ["ai", "藍"],
  ["enji", "臙脂"],
  ["uguisu", "鶯"],
  ["nibi", "鈍"],
  ["kuchiba", "朽葉"],
  ["sumi", "墨"],
  ["fuji", "藤"],
  ["sakura", "桜"],
] as const;
export type CoverStyle = (typeof COVER_STYLES)[number][0];
export type CoverColor = (typeof COVER_COLORS)[number][0];

export function coverOf(w: { id: string; cover?: string }): { style: CoverStyle; color: CoverColor } {
  const [style, color] = (w.cover || "").split("-");
  return {
    style: COVER_STYLES.find(([v]) => v === style)?.[0] ?? "label",
    color: COVER_COLORS.find(([v]) => v === color)?.[0] ?? (coverColor(w.id).slice("var(--iro-".length, -1) as CoverColor),
  };
}

// ------------------------------------------------------------ 写真（この端末の中だけ）
/** 文庫の形に切り抜いて、この大きさで持つ */
const PHOTO_W = 1050;
const PHOTO_H = 1480;

type Shown = Photo & { url: string };
let shown = new Map<string, Shown>();
let loadedFor: string | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
const show = (p: Photo): Shown => ({ ...p, url: URL.createObjectURL(new Blob([p.bytes], { type: "image/jpeg" })) });
const replace = (next: Map<string, Shown>) => {
  const kept = new Set([...next.values()].map((p) => p.url));
  for (const p of shown.values()) if (!kept.has(p.url)) URL.revokeObjectURL(p.url);
  shown = next;
  tell();
};

onForget.add(() => {
  loadedFor = null;
  replace(new Map());
});

let loading: Promise<void> | null = null;
/** この人の写真をまとめて読む（端末の中なので、すぐ済む） */
function load(): Promise<void> {
  const who = photos.who();
  if (who === loadedFor) return loading ?? Promise.resolve();
  loadedFor = who;
  return (loading = photos
    .all()
    .then((all) => {
      if (loadedFor === who) replace(new Map(all.map(([id, p]) => [id, show(p)])));
    })
    .catch(() => {
      loadedFor = null;
    })
    .finally(() => (loading = null)));
}
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));

/** 自分の本に選んだ写真。なければ null */
export function useCoverPhoto(id: string, mine = true): Shown | null {
  const p = useSyncExternalStore(
    subscribe,
    () => (mine ? (shown.get(id) ?? null) : null),
    () => null,
  );
  useEffect(() => {
    if (mine) void load();
  }, [mine]);
  return p;
}
export async function photoOf(id: string): Promise<Photo | null> {
  await load();
  return shown.get(id) ?? null;
}

/** 選んだ写真を、文庫の形に切り抜いてしまう。描き直すので、撮った場所や日時の情報は残らない */
export async function setCoverPhoto(id: string, file: Blob): Promise<void> {
  await load();
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = PHOTO_W;
    c.height = PHOTO_H;
    const k = Math.max(PHOTO_W / img.naturalWidth, PHOTO_H / img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, PHOTO_W, PHOTO_H);
    x.drawImage(img, (PHOTO_W - w) / 2, (PHOTO_H - h) / 2, w, h);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
    if (!blob) throw new Error("photo");
    await save(id, { bytes: await blob.arrayBuffer(), label: shown.get(id)?.label ?? true });
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function save(id: string, p: Photo) {
  await photos.save(id, p);
  replace(new Map(shown).set(id, show(p)));
}
/** 写真の上に、題の札を貼るか */
export async function setPhotoLabel(id: string, label: boolean) {
  const p = shown.get(id);
  if (p) await save(id, { bytes: p.bytes, label });
}
export async function dropCoverPhoto(id: string) {
  await photos.drop(id);
  const next = new Map(shown);
  next.delete(id);
  replace(next);
}
