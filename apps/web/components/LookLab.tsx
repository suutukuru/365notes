"use client";

import { useEffect, useState } from "react";
import { applyLook, DEFAULT_LOOK, loadLook, LOOK_KEYS, LOOK_LAB, LOOKS, lookName, PRESETS, randomLook, sameLook, saveLook, type Look } from "@/lib/look";

const OPEN = "look:open";

const Icon = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M12 4a8 8 0 1 0 0 16c1.4 0 1.9-.9 1.6-1.9-.4-1.3.4-2.3 1.7-2.3H17a3 3 0 0 0 3-3C20 7.7 16.4 4 12 4z" />
    <path d="M8 11.5v.01M11 8v.01M15 8.7v.01M8.7 15v.01" strokeWidth="2.6" />
  </svg>
);

/** 上の見出しに置くボタン */
export function LookButton() {
  if (!LOOK_LAB) return null;
  return (
    <button type="button" className="menu-btn look-btn" aria-label="見た目を試す" onClick={() => window.dispatchEvent(new Event(OPEN))}>
      <Icon />
    </button>
  );
}

/**
 * 見た目を試す紙（試しているあいだだけのもの。lib/look.ts の LOOK_LAB で消える）。
 * 後ろの画面を触れるようにしておき、開いたまま画面を行き来して見比べられる。
 */
export function LookLab() {
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [before, setBefore] = useState<Look | null>(null);
  const [open, setOpen] = useState<"no" | "full" | "small">("no");

  useEffect(() => {
    if (!LOOK_LAB) return;
    const saved = loadLook();
    setLook(saved);
    applyLook(saved);
    const show = () => setOpen("full");
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);

  if (!LOOK_LAB) return null;

  const use = (next: Look) => {
    if (sameLook(next, look)) return;
    setBefore(look);
    setLook(next);
    saveLook(next);
    applyLook(next);
  };

  if (open === "no")
    return (
      <button type="button" className="look-tab" aria-label="見た目を試す" onClick={() => setOpen("full")}>
        <Icon />
      </button>
    );

  return (
    <section className={`look ${open === "small" ? "is-small" : ""}`} aria-label="見た目を試す">
      <div className="look__bar">
        <button type="button" onClick={() => use(randomLook())}>
          おまかせ
        </button>
        <button type="button" disabled={!before} onClick={() => before && use(before)}>
          ひとつ前
        </button>
        <button type="button" onClick={() => setOpen(open === "small" ? "full" : "small")} aria-expanded={open === "full"}>
          {open === "small" ? "ひろげる" : "たたむ"}
        </button>
        <button type="button" onClick={() => setOpen("no")}>
          閉じる
        </button>
      </div>
      {open === "full" && (
        <div className="look__body">
          <p className="look__now">いま：{lookName(look)}</p>
          <Group label="おすすめの組み合わせ">
            {PRESETS.map((p) => (
              <button key={p.label} type="button" aria-pressed={sameLook(p.look, look)} onClick={() => use(p.look)}>
                <Dots of={LOOKS.palette.options.find((o) => o.id === p.look.palette)!.dots} />
                {p.label}
              </button>
            ))}
          </Group>
          {LOOK_KEYS.map((k) => (
            <Group key={k} label={LOOKS[k].label}>
              {LOOKS[k].options.map((o) => (
                <button key={o.id} type="button" aria-pressed={look[k] === o.id} onClick={() => use({ ...look, [k]: o.id })}>
                  {"dots" in o && <Dots of={o.dots} />}
                  {o.label}
                  {"note" in o && <small>{o.note}</small>}
                </button>
              ))}
            </Group>
          ))}
          <p className="look__note">この端末にだけ覚えます。書く欄の文字は、入力が遅れないよう変わりません。</p>
        </div>
      )}
    </section>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="look__group" role="group" aria-label={label}>
      <strong>{label}</strong>
      <div>{children}</div>
    </div>
  );
}

function Dots({ of }: { of: readonly string[] }) {
  return (
    <span className="look__dots" aria-hidden>
      {of.map((c) => (
        <i key={c} style={{ background: c }} />
      ))}
    </span>
  );
}
