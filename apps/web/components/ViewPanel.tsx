"use client";

import { FONTS, PAD_SIZES, setView, SIZES, useView, type FontId, type ViewSettings } from "@/lib/view";
import { useEffect, useState } from "react";

export function Choice<T extends string>({ label, value, options, onPick, hint, disabled }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void; hint?: string; disabled?: boolean }) {
  return (
    <div className="set">
      <span className="set__label">{label}</span>
      <div className="set__opts" role="group" aria-label={label}>
        {options.map(([id, text]) => (
          <button key={id} type="button" className="chip" aria-pressed={value === id} disabled={disabled} onClick={() => onPick(id)}>
            {text}
          </button>
        ))}
      </div>
      {hint && <span className="set__hint">{hint}</span>}
    </div>
  );
}

const onOff: [string, string][] = [
  ["on", "あり"],
  ["off", "なし"],
];
export function Toggle({ label, value, onPick, hint, words = onOff }: { label: string; value: boolean; onPick: (v: boolean) => void; hint?: string; words?: [string, string][] }) {
  return <Choice label={label} value={value ? "on" : "off"} options={words} onPick={(v) => onPick(v === "on")} hint={hint} />;
}

/** 見え方（この端末） */
export function ViewPanel() {
  const v = useView();
  const pick = <K extends keyof ViewSettings>(k: K) => (x: ViewSettings[K]) => setView({ [k]: x });
  return (
    <>
      <Choice
        label="本の向き"
        value={v.direction}
        options={[
          ["work", "作品のまま"],
          ["vertical", "縦書き"],
          ["horizontal", "横書き"],
        ]}
        onPick={pick("direction")}
      />
      <div className="set">
        <span className="set__label">書体</span>
        <div className="set__fonts" role="group" aria-label="書体">
          {(Object.keys(FONTS) as FontId[]).map((id) => (
            <button key={id} type="button" className="fontcard" aria-pressed={v.font === id} onClick={() => setView({ font: id })}>
              <span style={{ fontFamily: FONTS[id].css }} aria-hidden>
                あ永
              </span>
              <small>{FONTS[id].label}</small>
            </button>
          ))}
        </div>
        <span className="set__hint">{FONTS[v.font].note}</span>
      </div>
      <Choice
        label="組み"
        value={v.layout}
        options={[
          ["fit", "字の大きさを決める"],
          ["bunko", "文庫の版面"],
        ]}
        onPick={pick("layout")}
        hint={v.layout === "bunko" ? "縦書きは一頁38字×16行。文庫本と同じ割りつけを画面に収めるので、字は小さくなります" : undefined}
      />
      {v.layout === "fit" && (
        <>
          <SizeStepper sizes={SIZES} value={v.size} onPick={(size) => setView({ size })} />
          <Choice
            label="行間"
            value={v.leading}
            options={[
              ["tight", "つめる"],
              ["normal", "ふつう"],
              ["loose", "ゆったり"],
            ]}
            onPick={pick("leading")}
          />
          <Choice
            label="余白"
            value={v.margin}
            options={[
              ["narrow", "せまく"],
              ["normal", "ふつう"],
              ["wide", "ひろく"],
            ]}
            onPick={pick("margin")}
          />
        </>
      )}
      <Choice
        label="めくり方"
        value={v.turn}
        options={[
          ["curl", "紙をめくる"],
          ["slide", "すべらせる"],
          ["fade", "ふわっと"],
          ["none", "動かさない"],
        ]}
        onPick={pick("turn")}
      />
      <Choice
        label="紙"
        value={v.paper}
        options={[
          ["kinari", "生成り"],
          ["white", "白"],
          ["night", "夜"],
        ]}
        onPick={pick("paper")}
      />
      <Toggle label="頁番号" value={v.folio} onPick={pick("folio")} />
      <Toggle label="頁の上の題" value={v.runningTitle} onPick={pick("runningTitle")} />
    </>
  );
}

/** 書くときの設定（この端末） */
export function PadPanel() {
  const v = useView();
  return (
    <>
      <Choice
        label="書く向き"
        value={v.padDirection}
        options={[
          ["horizontal", "横書き"],
          ["vertical", "縦書き"],
        ]}
        onPick={(padDirection) => setView({ padDirection })}
        hint={
          v.padDirection === "vertical"
            ? "iPhoneでは、縦書きの入力欄は変換中の文字が遅れて出ることがあります。気になるときは横書きに"
            : "本の向きとは別です。横書きで書いても、本は縦書きで開けます"
        }
      />
      <SizeStepper sizes={PAD_SIZES} value={v.padSize} onPick={(padSize) => setView({ padSize })} />
      <Choice
        label="書体"
        value={v.padFont}
        options={[
          ["mincho", "明朝"],
          ["gothic", "ゴシック"],
        ]}
        onPick={(padFont) => setView({ padFont })}
        hint="入力が遅れないよう、端末に入っている書体を使います"
      />
      <Toggle label="字下げを続ける" value={v.autoIndent} onPick={(autoIndent) => setView({ autoIndent })} hint="行頭に全角の空白を入れて書いているとき、改行した次の行にも入れます" />
      <Toggle label="書くときの道具" value={v.tools} onPick={(tools) => setView({ tools })} hint="戻す・ルビ・傍点・字下げ・改ページなど" words={[["on", "出す"], ["off", "しまう"]]} />
    </>
  );
}

function SizeStepper({ sizes, value, onPick }: { sizes: readonly number[]; value: number; onPick: (n: number) => void }) {
  const i = sizes.indexOf(value);
  return (
    <div className="set">
      <span className="set__label">文字の大きさ</span>
      <div className="stepper">
        <button type="button" disabled={i <= 0} onClick={() => onPick(sizes[i - 1]!)} aria-label="小さく">
          <span style={{ fontSize: 13 }}>あ</span>
        </button>
        <span className="stepper__dots" role="img" aria-label={`${sizes.length}段階の${i + 1}`}>
          {sizes.map((s) => (
            <i key={s} className={s === value ? "is-on" : ""} />
          ))}
        </span>
        <button type="button" disabled={i >= sizes.length - 1} onClick={() => onPick(sizes[i + 1]!)} aria-label="大きく">
          <span style={{ fontSize: 21 }}>あ</span>
        </button>
      </div>
    </div>
  );
}

/** 下から出る設定の紙。後ろの本が見えたまま、その場で変わる */
export function SettingsSheet({ tabs, onClose }: { tabs: { id: string; label: string; body: React.ReactNode }[]; onClose: () => void }) {
  const [tab, setTab] = useState(tabs[0]!.id);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-overlay sheet-overlay--clear" role="dialog" aria-modal="true" aria-label="設定" onClick={onClose}>
      <div className="sheet sheet--settings" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__bar">
          {tabs.length > 1 ? (
            <div className="segmented" role="group" aria-label="設定の種類">
              {tabs.map((t) => (
                <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <h2 className="sheet__title">{tabs[0]!.label}</h2>
          )}
          <button type="button" className="text-btn" onClick={onClose}>
            閉じる
          </button>
        </div>
        <div className="sheet__scroll" key={tab}>
          {tabs.find((t) => t.id === tab)?.body}
        </div>
      </div>
    </div>
  );
}
