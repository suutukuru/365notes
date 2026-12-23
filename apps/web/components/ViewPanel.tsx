"use client";

import { FONTS, WRITE_SIZES, setView, SIZES, useView, type FontId, type ViewSettings } from "@/lib/view";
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

/** 設定のしるし（つまみ）。書く画面・読む画面で同じ絵を使う */
export const SETTINGS_ICON = "M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5M8 14.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5";

/** 読む画面の右上の「表示設定」 */
export function ViewButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="viewbtn" onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d={SETTINGS_ICON} />
      </svg>
      表示設定
    </button>
  );
}

/** 本の表示（この端末）。よく変えるものだけを先に出し、細かいものは「くわしく」にしまう */
export function ViewPanel() {
  const v = useView();
  const [more, setMore] = useState(false);
  const pick = <K extends keyof ViewSettings>(k: K) => (x: ViewSettings[K]) => setView({ [k]: x });
  return (
    <>
      <p className="set__lead">「読む」で本の形にしたときの見た目です。書く画面や、ほかの人の見え方は変わりません。選ぶと、すぐ保存されます。</p>
      {v.layout === "fit" ? (
        <SizeStepper sizes={SIZES} value={v.size} onPick={(size) => setView({ size })} />
      ) : (
        <div className="set">
          <span className="set__label">文字の大きさ</span>
          <span className="set__hint">「文庫本と同じ」にしているので、画面に合わせて決まります。変えるには、「くわしく」の一頁の字数を「大きさに合わせる」にしてください。</span>
        </div>
      )}
      <Choice
        label="縦書き・横書き"
        value={v.direction}
        options={[
          ["work", "作品に合わせる"],
          ["vertical", "縦書き"],
          ["horizontal", "横書き"],
        ]}
        onPick={pick("direction")}
      />
      <Choice
        label="紙の色"
        value={v.paper}
        options={[
          ["kinari", "生成り"],
          ["white", "白"],
          ["night", "黒（夜向き）"],
        ]}
        onPick={pick("paper")}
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
      </div>
      <button type="button" className="set__more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        {more ? "くわしい設定を閉じる" : "くわしく（行間・余白・めくり方など）"}
      </button>
      {more && (
        <>
          {v.layout === "fit" && (
            <>
              <Choice
                label="行と行のあいだ"
                value={v.leading}
                options={[
                  ["tight", "せまく"],
                  ["normal", "ふつう"],
                  ["loose", "ひろく"],
                ]}
                onPick={pick("leading")}
              />
              <Choice
                label="まわりの余白"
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
            label="頁のめくり方"
            value={v.turn}
            options={[
              ["curl", "紙をめくる"],
              ["slide", "横にすべる"],
              ["fade", "ふわっと変わる"],
              ["none", "動きなし"],
            ]}
            onPick={pick("turn")}
          />
          <Choice
            label="一頁の字数"
            value={v.layout}
            options={[
              ["fit", "大きさに合わせる"],
              ["bunko", "文庫本と同じ"],
            ]}
            onPick={pick("layout")}
            hint={v.layout === "bunko" ? "縦書きは一頁38字×16行です。画面に収めるので、字は小さくなります" : undefined}
          />
          <Toggle label="頁の番号" value={v.folio} onPick={pick("folio")} words={SHOW} />
          <Toggle label="頁の上の作品名" value={v.runningTitle} onPick={pick("runningTitle")} words={SHOW} />
        </>
      )}
    </>
  );
}
const SHOW: [string, string][] = [
  ["on", "出す"],
  ["off", "出さない"],
];

/** 書くときの設定（この端末） */
export function WritePanel() {
  const v = useView();
  return (
    <>
      <p className="set__lead">文章を打つ画面の見た目です。本の形にしたときの見た目は変わりません。選ぶと、すぐ保存されます。</p>
      <SizeStepper sizes={WRITE_SIZES} value={v.writeSize} onPick={(writeSize) => setView({ writeSize })} />
      <Choice
        label="書体"
        value={v.writeFont}
        options={[
          ["gothic", "ゴシック"],
          ["mincho", "明朝"],
        ]}
        onPick={(writeFont) => setView({ writeFont })}
      />
      <Toggle label="はじめに日付を入れる" value={v.autoDate} onPick={(autoDate) => setView({ autoDate })} hint="白紙の日を開くと、一行目に「12月22日（火）」のように入っています。ふつうの文なので、消したり直したりできます" />
      <Toggle label="改行したら、次の行も字下げする" value={v.autoIndent} onPick={(autoIndent) => setView({ autoIndent })} hint="行のはじめに空白を入れて書いているときだけ働きます" />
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
