"use client";

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { TextHistory } from "@/lib/history";
import { countBody, indentParagraphs, insertPageBreak, tidyPaste, wrap, type Edit } from "@/lib/typeset";
import { padFont, setView, useView } from "@/lib/view";
import { PadPanel, SettingsSheet } from "./ViewPanel";

/** キーボードの高さの見込み（変換候補の段まで） */
const KEYBOARD = 336;

export interface EditorHandle {
  /** さわった操作の中で呼ぶ（iOS は操作の外の focus ではキーボードを出さない） */
  focusAt: (offset: number) => void;
}

/**
 * 書く画面。本（読む画面）とは分ける。向きも本とは別に選べて、既定は横書き
 * （カクヨムや Nola と同じく、横書きで書いて、縦書きは本で見る）。
 * 素の textarea を土台にする（日本語入力と iOS での安定のため）。
 * 道具の決まり（字下げ・改ページ・取り消しの単位）は、しおりの執筆画面に合わせている。
 */
export const Editor = forwardRef<
  EditorHandle,
  {
    /** 画面に出す文（字数に使う）。打っているあいだは少し遅れて届く */
    value: string;
    /** いちばん新しい文と、それが外から入れかえられた回数 */
    currentText: () => string;
    epoch: number;
    onChange: (text: string) => void;
    /** 第N日と日付 */
    title: string;
    placeholder: string;
    label: string;
    readOnly: boolean;
    status: string;
    onDone: (offset: number) => void;
  }
>(function Editor({ value, currentText, epoch, onChange, title, placeholder, label, readOnly, status, onDone }, ref) {
  const view = useView();
  const vertical = view.padDirection === "vertical";
  const [settings, setSettings] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const [note, setNote] = useState("");
  const historyRef = useRef<TextHistory | null>(null);
  historyRef.current ??= new TextHistory({ text: value, start: value.length, end: value.length });
  const history = historyRef.current;

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 2500);
    return () => clearTimeout(t);
  }, [note]);

  useImperativeHandle(ref, () => ({
    focusAt: (offset) => {
      const ta = taRef.current;
      if (!ta) return;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(offset, offset);
      reveal(ta, offset, vertical, 0.35);
    },
  }));

  // 外から文が書き換わったとき（別の端末の文を取り込んだときなど）だけ、入力欄と履歴を入れかえる
  useLayoutEffect(() => {
    const ta = taRef.current!;
    const now = currentText();
    if (now === ta.value) return;
    ta.value = now;
    history.reset({ text: now, start: ta.selectionStart, end: ta.selectionEnd });
    syncButtons();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch]);

  /** 戻す・進むが押せるかどうかが変わったときだけ描き直す */
  const [steps, setSteps] = useState("");
  const syncButtons = useCallback(() => setSteps(`${history.canUndo}${history.canRedo}`), [history]);
  void steps;

  /** 道具などで文を書き換える。普通に打つときは通らない */
  const write = useCallback(
    (text: string, start: number, end: number) => {
      const ta = taRef.current!;
      ta.value = text;
      ta.setSelectionRange(start, end);
      reveal(ta, end, vertical);
      syncButtons();
      onChange(text);
    },
    [onChange, syncButtons, vertical],
  );
  const apply = (e: Edit) => {
    const ta = taRef.current!;
    if (readOnly || e.text === ta.value) return;
    history.updateSelection(ta.selectionStart, ta.selectionEnd);
    history.push(e, "edit");
    write(e.text, e.start, e.end);
  };

  /** 貼り付け：メモなどの文を整えて入れる。「戻す」を一度押せば、貼り付けたままの文になる */
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const raw = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
    const tidy = tidyPaste(raw);
    if (readOnly || tidy === raw) return; // 直すところがなければ、端末の貼り付けに任せる
    e.preventDefault();
    const { value: v, selectionStart: a, selectionEnd: b } = e.currentTarget;
    const put = (t: string) => ({ text: v.slice(0, a) + t + v.slice(b), start: a + t.length, end: a + t.length });
    history.updateSelection(a, b);
    history.push(put(raw), "edit");
    const next = put(tidy);
    history.push(next, "edit");
    write(next.text, next.start, next.end);
    setNote("文を整えました");
  };

  const step = useCallback(
    (dir: "undo" | "redo") => {
      const ta = taRef.current;
      if (!ta || composing.current || readOnly) return;
      history.updateSelection(ta.selectionStart, ta.selectionEnd);
      const s = dir === "undo" ? history.undo() : history.redo();
      if (s) write(s.text, s.start, s.end);
    },
    [history, write, readOnly],
  );

  const autoIndent = useRef(view.autoIndent);
  autoIndent.current = view.autoIndent;
  useEffect(() => {
    const ta = taRef.current!;
    const onBefore = (e: InputEvent) => {
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
        e.preventDefault();
        step(e.inputType === "historyUndo" ? "undo" : "redo");
        return;
      }
      // 書き足す直前のカーソルを覚えておく（戻したときに、そこへ帰る）
      if (!e.isComposing) history.updateSelection(ta.selectionStart, ta.selectionEnd);
      // 字下げして書いている段落で改行したら、次の行も字下げする（会話文の次や、空白だけの行ではしない）
      if (!autoIndent.current || e.inputType !== "insertLineBreak" || e.isComposing) return;
      const { value: v, selectionStart: a, selectionEnd: b } = ta;
      const line = v.slice(v.lastIndexOf("\n", a - 1) + 1, a);
      if (a !== b || !line.startsWith("　") || !line.trim()) return;
      e.preventDefault();
      // しおりと同じく、端末の普通の入力として入れる（文を丸ごと書き換えると、カーソルや変換が乱れる）
      if (!document.execCommand("insertText", false, "\n　")) {
        ta.setRangeText("\n　", a, b, "end");
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    ta.addEventListener("beforeinput", onBefore);
    return () => ta.removeEventListener("beforeinput", onBefore);
  }, [step, history]);

  // キーボードに隠れないよう、見えている範囲に合わせる
  useEffect(() => {
    const ta = taRef.current!;
    const vv = window.visualViewport;
    const root = document.documentElement;
    const full = window.innerHeight;
    // ほかのアプリの中に埋め込まれているとき（お試し版など）は、キーボードの高さが伝わってこない。
    // 指で使う端末なら、書いているあいだは下にキーボードがあるものとして空けておく
    const embedded = window.parent !== window && window.matchMedia("(pointer: coarse)").matches;
    const set = () => {
      const seen = Math.min(vv?.height ?? full, window.innerHeight);
      const covered = embedded && document.activeElement === ta && seen > full - 100;
      root.style.setProperty("--vvh", `${covered ? Math.max(210, full - KEYBOARD) : seen}px`);
      root.style.setProperty("--vvtop", `${vv?.offsetTop ?? 0}px`);
    };
    set();
    vv?.addEventListener("resize", set);
    vv?.addEventListener("scroll", set);
    ta.addEventListener("focus", set);
    ta.addEventListener("blur", set);
    return () => {
      vv?.removeEventListener("resize", set);
      vv?.removeEventListener("scroll", set);
      ta.removeEventListener("focus", set);
      ta.removeEventListener("blur", set);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvtop");
    };
  }, []);

  /** 縦書きの末尾を書いているときは、行が増えたら最新の行（左端）へ追従する */
  const width = useRef(0);
  const follow = useRef(0);
  const onInput = (ta: HTMLTextAreaElement) => {
    // 変換の途中は控えを渡すだけ（入力欄には触らない）。履歴には、決まったところでまとめて一つ残す
    onChange(ta.value);
    if (!composing.current) {
      history.push({ text: ta.value, start: ta.selectionStart, end: ta.selectionEnd }, "type");
      syncButtons();
    }
    if (!vertical || follow.current) return;
    follow.current = requestAnimationFrame(() => {
      follow.current = 0;
      const w = ta.scrollWidth;
      if (w === width.current) return;
      width.current = w;
      if (w > ta.clientWidth && ta.selectionEnd >= ta.value.length - 1) ta.scrollLeft = -w;
    });
  };
  useEffect(() => () => cancelAnimationFrame(follow.current), []);

  /** 選んでいる範囲に対する操作 */
  const tool = (f: (text: string, a: number, b: number) => Edit) => () => {
    const ta = taRef.current;
    if (ta && !composing.current) apply(f(ta.value, ta.selectionStart, ta.selectionEnd));
  };
  const alignIndent = () => {
    const ta = taRef.current;
    if (!ta || composing.current) return;
    const r = indentParagraphs(ta.value, ta.selectionStart, ta.selectionEnd);
    setNote(r.count ? `${r.count}段落を字下げしました` : "字下げする段落はありません");
    if (r.count) apply(r);
  };
  /** 向きを変えても、書いていた文字のところを開いておく */
  const turnPaper = () => {
    const ta = taRef.current!;
    const at = ta.selectionEnd;
    flushSync(() => setView({ padDirection: vertical ? "horizontal" : "vertical" }));
    ta.scrollTo(0, 0);
    reveal(ta, at, !vertical, 0.4);
  };
  const tools: { label: string; aria?: string; run: () => void; off?: boolean }[] = [
    { label: "↶", aria: "戻す", run: () => step("undo"), off: !history.canUndo },
    { label: "↷", aria: "進む", run: () => step("redo"), off: !history.canRedo },
    { label: "「」", aria: "かぎ括弧", run: tool((t, a, b) => wrap(t, a, b, "「", "」", 1)) },
    // 選んでいれば《》の中（読み）へ、選んでいなければ親文字から書く
    { label: "ルビ", run: tool((t, a, b) => wrap(t, a, b, "｜", "《》", 1)) },
    { label: "傍点", run: tool((t, a, b) => wrap(t, a, b, "《《", "》》", 2)) },
    { label: "……", aria: "三点リーダー", run: tool((t, _a, b) => wrap(t, b, b, "……", "")) },
    { label: "――", aria: "ダッシュ", run: tool((t, _a, b) => wrap(t, b, b, "――", "")) },
    { label: "字下げ", run: alignIndent },
    { label: "改ページ", run: tool((t, _a, b) => insertPageBreak(t, b)) },
    { label: vertical ? "横書きに" : "縦書きに", run: turnPaper },
    { label: "設定", run: () => setSettings(true) },
  ];

  const lh = Math.round(view.padSize * 1.75);
  return (
    <>
      <header className={`ed__bar ${view.tools ? "" : "no-tools"}`}>
        <span className="ed__title">{title}</span>
        <span className="ed__info">
          <Count text={value} />
          <span className="ed__status" aria-live="polite">
            {note || status}
          </span>
        </span>
        <button type="button" className="btn btn--primary ed__done" onClick={() => onDone(taRef.current?.selectionEnd ?? value.length)}>
          完了
        </button>
        <div className="tools" role="toolbar" aria-label="書くときの道具">
          {(view.tools ? tools : tools.slice(-1)).map((t) => (
            // 押してもキーボードが閉じないように、フォーカスを移さない
            <button key={t.label} type="button" aria-label={t.aria} disabled={t.off || readOnly} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={t.run}>
              {t.label}
            </button>
          ))}
        </div>
      </header>
      <div className="pad">
        <textarea
          ref={taRef}
          className={`pad__ta ${vertical ? "is-v" : ""}`}
          style={{ fontFamily: padFont(view.padFont), fontSize: view.padSize, lineHeight: `${lh}px`, "--plh": `${lh}px` } as CSSProperties}
          // 値は React に持たせない（打つたびに照合と書き戻しが入り、変換中の表示が遅れるため）
          defaultValue={value}
          onInput={(e) => onInput(e.currentTarget)}
          onPaste={onPaste}
          onCompositionStart={(e) => {
            composing.current = true;
            history.updateSelection(e.currentTarget.selectionStart, e.currentTarget.selectionEnd);
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            onInput(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (!(e.metaKey || e.ctrlKey) || e.nativeEvent.isComposing) return;
            const k = e.key.toLowerCase();
            if (k !== "z" && k !== "y") return;
            e.preventDefault();
            step(k === "y" || e.shiftKey ? "redo" : "undo");
          }}
          placeholder={placeholder}
          readOnly={readOnly}
          aria-label={label}
        />
      </div>
      {settings && <SettingsSheet onClose={() => setSettings(false)} tabs={[{ id: "pad", label: "書き方", body: <PadPanel /> }]} />}
    </>
  );
});

/** 字数。長い文では数えるのに時間がかかるので、打つ手が少し止まってから数える */
const Count = memo(function Count({ text }: { text: string }) {
  const [n, setN] = useState(() => countBody(text));
  useEffect(() => {
    const t = setTimeout(() => setN(countBody(text)), 100);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <span className="ed__count">
      {n.toLocaleString()}
      <span className="faint">字</span>
    </span>
  );
});

/** offset の行が見えるところまで送る。見えていれば動かさない（ratio を渡すと、いつもその位置に合わせる） */
function reveal(ta: HTMLTextAreaElement, offset: number, vertical: boolean, ratio?: number) {
  const m = document.createElement("div");
  const cs = getComputedStyle(ta);
  for (const p of ["fontFamily", "fontSize", "lineHeight", "letterSpacing", "writingMode", "padding", "lineBreak", "overflowWrap", "textOrientation"] as const) m.style[p] = cs[p];
  Object.assign(m.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre-wrap", inlineSize: `${vertical ? ta.clientHeight : ta.clientWidth}px`, boxSizing: "border-box" });
  m.textContent = `${ta.value.slice(0, offset)}\u200b`;
  ta.parentElement!.append(m);
  const lh = parseFloat(cs.lineHeight);
  const end = vertical ? m.offsetWidth : m.offsetHeight; // その行の終わりまでの長さ
  m.remove();
  const view = vertical ? ta.clientWidth : ta.clientHeight;
  const now = vertical ? -ta.scrollLeft : ta.scrollTop;
  if (ratio === undefined && end - lh >= now && end <= now + view) return;
  const to = Math.max(0, end - lh - view * (ratio ?? 0.4));
  if (vertical) ta.scrollLeft = -to;
  else ta.scrollTop = to;
}
