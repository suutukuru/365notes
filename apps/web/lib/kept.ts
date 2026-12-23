"use client";

import { useState } from "react";

const PREFIX = "365notes:kept:";

/** 選んだもの・書きかけの入力を、このタブを閉じるまで覚えておく（規約などを見て戻っても、消えないように）。key が null なら覚えない */
export function useKept<T>(key: string | null, init: T, ok: (v: unknown) => boolean = (v) => typeof v === typeof init): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    if (key === null) return init;
    try {
      const v = JSON.parse(sessionStorage.getItem(PREFIX + key) ?? "null");
      return v !== null && ok(v) ? (v as T) : init;
    } catch {
      return init;
    }
  });
  return [
    value,
    (v) => {
      setValue(v);
      if (key === null) return;
      try {
        sessionStorage.setItem(PREFIX + key, JSON.stringify(v));
      } catch {}
    },
  ];
}

/** 使い終わったもの・ログアウトした人のものを消す */
export function forgetKept(group = "") {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX + group)) sessionStorage.removeItem(k);
  } catch {}
}
