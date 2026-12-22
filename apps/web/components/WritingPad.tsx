"use client";

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Direction } from "@/lib/config";
import { TextHistory } from "@/lib/history";
import { countBody, indentParagraphs, insertPageBreak, tidyPaste, wrap, type Edit } from "@/lib/typeset";
import { LEADINGS, padFont, setView, useView } from "@/lib/view";

export interface PadHandle {
  /** さわった操作の中で呼ぶ（iOS は操作の外の focus ではキーボードを出さない） */
  focusAt: (offset: number) => void;
}

/**
 * その場で書く紙。素の textarea を土台にする（日本語入力と iOS での安定のため）。
 * 道具の決まり（字下げ・改ページ・取り消しの単位）は、しおりの執筆画面に合わせている。
 */
export const WritingPad = forwardRef<
  PadHandle,
  {
    value: string;
    onChange: (text: string) => void;
    direction: Direction;
    placeholder: string;
    label: string;
    readOnly: boolean;
    status: string;
    pending: boolean;
    onDone: (offset: number) => void;
  }
>(function WritingPad({ value, onChange, direction, placeholder, label, readOnly, status, pending, onDone }, ref) {
  const view = useView();
  const vertical = direction === "vertical" && view.pad === "book";
  const taRef = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const selection = useRef<{ start: number; end: number } | null>(null);
  const [note, setNote] = useState("");
  const [, redraw] = useState(0);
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

  useLayoutEffect(() => {
    const ta = taRef.current!;
    // 外から文が書き換わったとき（別の端末の文を取り込んだときなど）は、履歴を作り直す
    if (!composing.current && value !== history.current.text) {
      history.reset({ text: value, start: ta.selectionStart, end: ta.selectionEnd });
      redraw((n) => n + 1);
    }
    const sel = selection.current;
    if (sel) {
      selection.current = null;
      ta.setSelectionRange(sel.start, sel.end);
      reveal(ta, sel.end, vertical);
    }
  }, [value, history, vertical]);

  const commit = (text: string, start: number, end: number, kind: "type" | "edit") => {
    // 変換の途中は履歴に残さず、決まったところでまとめて一つにする
    if (!composing.current) {
      history.push({ text, start, end }, kind);
      redraw((n) => n + 1);
    }
    onChange(text);
  };
  const apply = (e: Edit) => {
    if (readOnly || e.text === taRef.current?.value) return;
    const ta = taRef.current!;
    history.updateSelection(ta.selectionStart, ta.selectionEnd);
    selection.current = { start: e.start, end: e.end };
    commit(e.text, e.start, e.end, "edit");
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
    selection.current = { start: next.start, end: next.end };
    commit(next.text, next.start, next.end, "edit");
    setNote("貼り付けた文を整えました（戻すと元のまま）");
  };

  const step = useCallback(
    (dir: "undo" | "redo") => {
      const ta = taRef.current;
      if (!ta || composing.current || readOnly) return;
      history.updateSelection(ta.selectionStart, ta.selectionEnd);
      const s = dir === "undo" ? history.undo() : history.redo();
      if (!s) return;
      selection.current = { start: s.start, end: s.end };
      redraw((n) => n + 1);
      onChange(s.text);
    },
    [history, onChange, readOnly],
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

  // キーボードが出ても紙面が隠れないよう、見えている範囲に合わせる
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const set = () => {
      root.style.setProperty("--vvh", `${vv.height}px`);
      root.style.setProperty("--vvtop", `${vv.offsetTop}px`);
    };
    set();
    vv.addEventListener("resize", set);
    vv.addEventListener("scroll", set);
    return () => {
      vv.removeEventListener("resize", set);
      vv.removeEventListener("scroll", set);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvtop");
    };
  }, []);

  const onInput = (ta: HTMLTextAreaElement) => {
    commit(ta.value, ta.selectionStart, ta.selectionEnd, "type");
    // 縦書き：末尾を書いているときは、最新の行（左端）へ追従する
    if (vertical && ta.selectionEnd >= ta.value.length - 1) requestAnimationFrame(() => (ta.scrollLeft = -ta.scrollWidth));
  };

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
  const tools: { label: string; aria?: string; run: () => void; off?: boolean }[] = [
    { label: "↶", aria: "戻す", run: () => step("undo"), off: !history.canUndo },
    { label: "↷", aria: "進む", run: () => step("redo"), off: !history.canRedo },
    { label: "「」", aria: "かぎ括弧", run: tool((t, a, b) => wrap(t, a, b, "「", "」", 1)) },
    { label: "――", aria: "ダッシュ", run: tool((t, _a, b) => wrap(t, b, b, "――", "")) },
    { label: "……", aria: "三点リーダー", run: tool((t, _a, b) => wrap(t, b, b, "……", "")) },
    { label: "字下げ", run: alignIndent },
    { label: "改ページ", run: tool((t, _a, b) => insertPageBreak(t, b)) },
    // 選んでいれば《》の中（読み）へ、選んでいなければ親文字から書く
    { label: "ルビ", run: tool((t, a, b) => wrap(t, a, b, "｜", "《》", 1)) },
    { label: "傍点", run: tool((t, a, b) => wrap(t, a, b, "《《", "》》", 2)) },
  ];

  const size = Math.max(16, view.size); // 16px 未満だと iOS が拡大する
  const lh = Math.round(size * LEADINGS[view.leading]);
  return (
    <>
      <div className="pad">
        <textarea
          ref={taRef}
          className={`pad__ta ${vertical ? "is-v" : ""}`}
          style={{ fontFamily: padFont(view.font), fontSize: size, lineHeight: `${lh}px`, "--plh": `${lh}px` } as CSSProperties}
          value={value}
          onChange={(e) => onInput(e.target)}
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
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          aria-label={label}
        />
      </div>
      <footer className="pad__foot">
        {view.tools && (
          <div className="tools" role="toolbar" aria-label="書くときの道具">
            {tools.map((t) => (
              // 押してもキーボードが閉じないように、フォーカスを移さない
              <button key={t.label} type="button" aria-label={t.aria} disabled={t.off || readOnly} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={t.run}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        <div className="pad__bar">
          <button type="button" className="pad__toggle" aria-expanded={view.tools} aria-label="道具を出す・しまう" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => setView({ tools: !view.tools })}>
            {view.tools ? "﹀" : "︿"}
          </button>
          <Count text={value} />
          <span className={`pad__status ${pending && !note ? "is-pending" : ""}`} aria-live="polite">
            {note || status}
          </span>
          <button type="button" className="btn btn--primary pad__done" onClick={() => onDone(taRef.current?.selectionEnd ?? value.length)}>
            完了
          </button>
        </div>
      </footer>
    </>
  );
});

/** 字数。長い文では数えるのに時間がかかるので、打つ手が少し止まってから数える */
const Count = memo(function Count({ text }: { text: string }) {
  const [n, setN] = useState(() => countBody(text));
  useEffect(() => {
    const t = setTimeout(() => setN(countBody(text)), 250);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <span className="pad__count">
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
