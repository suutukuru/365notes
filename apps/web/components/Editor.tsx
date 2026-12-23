"use client";

import Link from "next/link";
import { holdStill } from "@/lib/holdStill";
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TextHistory } from "@/lib/history";
import { shuffled, SPARKS } from "@/lib/sparks";
import { countBody, countParagraphs, findAll, indentParagraphs, insertHeadline, insertMark, MARKS, nearest, tidyLines, tidyPaste, type Edit } from "@/lib/typeset";
import { useView, writeFontCss } from "@/lib/view";
import { VersionSheet, type Version } from "./Versions";
import { SettingsSheet, SETTINGS_ICON, ViewPanel, WritePanel } from "./ViewPanel";

/** キーボードの高さの見込み（変換候補の段まで） */
const KEYBOARD = 336;

export interface EditorHandle {
  /** さわった操作の中で呼ぶ（iOS は操作の外の focus ではキーボードを出さない） */
  focusAt: (offset: number) => void;
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d={d} />
  </svg>
);
const ICONS = {
  undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  redo: "m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13",
  find: "m21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  indent: "m3 8 4 4-4 4M21 12H11M21 6H11M21 18H11",
  versions: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3.5 2",
  settings: SETTINGS_ICON,
  marks: "M4 5h16M4 19h16M9 12h.01M12 12h.01M15 12h.01",
};

/**
 * 書く画面。しおり（siori）の執筆画面に合わせてある：横書きのメモ帳のような文字組みと、
 * 検索（置換）・字下げ・区切り（改行・場面・改ページ）・取り消し・やり直しの道具。縦書きの本は「読む」で見る。
 * 素の textarea を土台にする（日本語入力と iOS での安定のため）。
 */
export const Editor = forwardRef<
  EditorHandle,
  {
    /** 画面に出す文（字数に使う）。打っているあいだは少し遅れて届く */
    value: string;
    /** いちばん新しい文と、それが外から入れかえられた回数 */
    currentText: () => string;
    epoch: number;
    /** 左上から出ていく先（一覧か目次） */
    back: string;
    /** keep：書き直す前の文を、必ず「前の文」に残す */
    onChange: (text: string, keep?: boolean) => void;
    listVersions: () => Promise<Version[] | undefined>;
    readVersion: (revision: number) => Promise<string | undefined>;
    /** その日の日付。「日付を入れて書きはじめる」のとき、白紙の一行目に入れる */
    dateLine: string;
    placeholder: string;
    label: string;
    readOnly: boolean;
    status: string;
    /** 道具の下に出す断り（今日でない日・公開中の日）と、今日へ戻るボタン */
    banner: { quiet?: boolean; text: string; actions: { label: string; run: () => void }[] } | null;
    /** 本で読む。書いていた（見えていた）ところの文字の位置を渡す */
    /** placed：開いてから文にさわって、カーソルを置いたか */
    onRead: (offset: number, placed: boolean) => void;
  }
>(function Editor({ value, currentText, epoch, back, onChange, listVersions, readVersion, dateLine, placeholder, label, readOnly, status, banner, onRead }, ref) {
  const view = useView();
  const rootRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const [note, setNote] = useState("");
  const [versions, setVersions] = useState(false);
  const [marksOpen, setMarksOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const closeSettings = useCallback(() => setSettings(false), []);
  const placed = useRef(false);
  const historyRef = useRef<TextHistory | null>(null);
  historyRef.current ??= new TextHistory({ text: value, start: value.length, end: value.length });
  const history = historyRef.current;

  // ------------------------------------------------------------ 検索と置換
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [cursor, setCursor] = useState(0);
  /** 検索の対象。検索を開いているあいだだけ、入力欄の文に合わせる */
  const [body, setBody] = useState("");
  const finding = useRef(false);
  finding.current = findOpen;
  const found = useMemo(() => findAll(findOpen ? body : "", query), [findOpen, body, query]);
  const count = found.starts.length;
  const at = count ? Math.min(cursor, count - 1) : 0;
  const findRef = useRef<HTMLInputElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);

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
      // 白紙に日付を入れてあれば、その次の行から
      const at = value ? offset : ta.value.length;
      ta.setSelectionRange(at, at);
      reveal(ta, at, 0.3);
    },
  }));

  /** 白い頁かどうかの印。「きっかけ」は、この印があるときだけ見える（打つたびに描き直さないよう、画面に直接付ける） */
  const markBlank = useCallback(
    (ta: HTMLTextAreaElement) => {
      rootRef.current!.toggleAttribute("data-blank", ta.value === "" || ta.value === `${dateLine}\n`);
    },
    [dateLine],
  );

  // 外から文が書き換わったとき（別の端末の文を取り込んだときなど）だけ、入力欄と履歴を入れかえる
  useLayoutEffect(() => {
    const ta = taRef.current!;
    const now = currentText();
    if (now === ta.value) return;
    ta.value = now;
    markBlank(ta);
    history.reset({ text: now, start: ta.selectionStart, end: ta.selectionEnd });
    syncButtons();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch]);

  // 続きから書けるように、文の終わりを出しておく。
  // 指で使う端末では、さわるまでキーボードを出せないので、カーソルを置くだけにする
  useLayoutEffect(() => {
    const ta = taRef.current!;
    // 日付は入力欄に置くだけで、保存はしない（何か打ってはじめて、その日を書いたことになる）
    if (!ta.value && view.autoDate && !readOnly) {
      ta.value = `${dateLine}\n`;
      history.reset({ text: ta.value, start: ta.value.length, end: ta.value.length });
    }
    markBlank(ta);
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.scrollTop = ta.scrollHeight;
    if (!window.matchMedia("(pointer: coarse)").matches) ta.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 白い頁のまま「はじめに日付を入れる」を変えたら、その場で合わせる
  useEffect(() => {
    const ta = taRef.current!;
    const now = view.autoDate ? `${dateLine}\n` : "";
    if (readOnly || !rootRef.current!.hasAttribute("data-blank") || ta.value === now) return;
    ta.value = now;
    ta.setSelectionRange(now.length, now.length);
    history.reset({ text: now, start: now.length, end: now.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.autoDate]);

  /** 取り消し・やり直しが押せるかどうかが変わったときだけ描き直す */
  const [steps, setSteps] = useState("");
  const syncButtons = useCallback(() => setSteps(`${history.canUndo}${history.canRedo}`), [history]);
  void steps;

  /** 道具などで文を書き換える。普通に打つときは通らない */
  const write = useCallback(
    (text: string, start: number, end: number, keep?: boolean) => {
      const ta = taRef.current!;
      ta.value = text;
      markBlank(ta);
      ta.setSelectionRange(start, end);
      reveal(ta, end);
      if (finding.current) setBody(text);
      syncButtons();
      onChange(text, keep);
    },
    [onChange, syncButtons, markBlank],
  );
  const apply = (e: Edit, keep?: boolean) => {
    const ta = taRef.current!;
    if (readOnly || e.text === ta.value) return;
    history.updateSelection(ta.selectionStart, ta.selectionEnd);
    history.push(e, "edit");
    write(e.text, e.start, e.end, keep);
  };

  /** 貼り付け：メモなどの文を整えて入れる。「取り消し」を一度押せば、貼り付けたままの文になる */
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
    setNote("文を整えました（取り消せます）");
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
    const el = rootRef.current!;
    const ta = taRef.current!;
    const vv = window.visualViewport;
    const root = document.documentElement;
    const full = window.innerHeight;
    // ほかのアプリの中に埋め込まれているとき（お試し版など）は、キーボードの出入りも高さも伝わってこない。
    // 画面を縮めると、キーボードだけ閉じたときに空きが残る。画面はそのままにして、
    // 文の下に余白を足し、書いている行がキーボードの上に来るように送る
    const embedded = window.parent !== window && window.matchMedia("(pointer: coarse)").matches;
    const set = () => {
      const seen = Math.min(vv?.height ?? full, window.innerHeight);
      const known = seen <= full - 100; // キーボードの高さが分かっている
      const guess = embedded && !known && (document.activeElement?.matches("textarea, input") ?? false);
      root.style.setProperty("--vvh", `${seen}px`);
      root.style.setProperty("--vvtop", `${vv?.offsetTop ?? 0}px`);
      el.toggleAttribute("data-keyboard", known);
      el.toggleAttribute("data-compact", (guess ? full - KEYBOARD : seen) < 330);
      const cover = guess ? Math.max(0, ta.getBoundingClientRect().bottom - Math.max(210, full - KEYBOARD)) : 0;
      ta.dataset.cover = String(cover);
      ta.style.paddingBottom = cover ? `${cover + 12}px` : "";
    };
    // 入力欄から検索欄へ移るときなど、次のフォーカスが決まってから見る
    const later = () => setTimeout(set);
    set();
    vv?.addEventListener("resize", set);
    vv?.addEventListener("scroll", set);
    el.addEventListener("focusin", set);
    el.addEventListener("focusout", later);
    const release = holdStill(() => el.hasAttribute("data-keyboard"));
    return () => {
      release();
      vv?.removeEventListener("resize", set);
      vv?.removeEventListener("scroll", set);
      el.removeEventListener("focusin", set);
      el.removeEventListener("focusout", later);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvtop");
    };
  }, []);

  /** 下に余白を足してあるとき、書いている行をキーボードの上に出しておく */
  const following = useRef({ frame: 0, timer: 0 });
  const follow = (ta: HTMLTextAreaElement) => {
    const f = following.current;
    if (!Number(ta.dataset.cover)) return;
    if (ta.selectionEnd === ta.value.length) {
      f.frame ||= requestAnimationFrame(() => {
        f.frame = 0;
        const end = ta.scrollHeight - ta.clientHeight;
        if (ta.scrollTop < end) ta.scrollTop = end;
      });
      return;
    }
    // 途中を書いているときは位置を測るのに手間がかかるので、手が止まってから
    clearTimeout(f.timer);
    f.timer = window.setTimeout(() => reveal(ta, ta.selectionEnd), 250);
  };
  useEffect(() => {
    const f = following.current;
    return () => {
      cancelAnimationFrame(f.frame);
      clearTimeout(f.timer);
    };
  }, []);

  const onInput = (ta: HTMLTextAreaElement) => {
    markBlank(ta);
    // 変換の途中は控えを渡すだけ（入力欄には触らない）。履歴には、決まったところでまとめて一つ残す
    onChange(ta.value);
    follow(ta);
    if (composing.current) return;
    history.push({ text: ta.value, start: ta.selectionStart, end: ta.selectionEnd }, "type");
    syncButtons();
    if (finding.current) setBody(ta.value);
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
  const tidyNow = () => {
    const ta = taRef.current;
    if (!ta || composing.current) return;
    const e = tidyLines(ta.value, ta.selectionStart, ta.selectionEnd);
    setNote(e.text === ta.value ? "整えるところはありません" : "文を整えました（取り消せます）");
    apply(e);
  };
  const openFind = () => {
    const ta = taRef.current!;
    const { value: v, selectionStart: a, selectionEnd: b } = ta;
    setBody(v);
    // 選んでいる文字があれば、それを探す
    const picked = v.slice(a, b);
    if (picked && !picked.includes("\n") && picked.length <= 40) {
      setQuery(picked);
      setCursor(nearest(findAll(v, picked).starts, a));
    }
    setFindOpen(true);
  };
  useEffect(() => {
    if (findOpen) findRef.current?.select();
  }, [findOpen]);
  const closeFind = () => {
    setFindOpen(false);
    // 見つけたところから書き続けられるようにする
    const ta = taRef.current!;
    ta.focus({ preventScroll: true });
    if (count) ta.setSelectionRange(found.starts[at]!, found.starts[at]! + found.length);
  };
  const changeQuery = (q: string) => {
    setQuery(q);
    const r = findAll(body, q);
    const i = nearest(r.starts, taRef.current!.selectionStart);
    setCursor(i);
    if (r.starts.length) reveal(taRef.current!, r.starts[i]!);
  };
  const go = (d: 1 | -1) => {
    if (!count) return;
    const i = (at + d + count) % count;
    setCursor(i);
    reveal(taRef.current!, found.starts[i]!);
  };
  const replaceOne = () => {
    if (!count) return;
    const start = found.starts[at]!;
    const text = body.slice(0, start) + replacement + body.slice(start + found.length);
    const after = start + replacement.length;
    apply({ text, start: after, end: after });
    // 置き換えた文字がまた一致しても、そこで止まらず次へ進む
    setCursor(nearest(findAll(text, query).starts, after));
  };
  const replaceAll = () => {
    if (!count) return;
    let text = "";
    let pos = 0;
    for (const s of found.starts) {
      text += body.slice(pos, s) + replacement;
      pos = s + found.length;
    }
    text += body.slice(pos);
    const caret = Math.min(taRef.current!.selectionStart, text.length);
    apply({ text, start: caret, end: caret });
    setCursor(0);
    setNote(`${count}件を置き換えました`);
  };
  const onFindKey = (e: React.KeyboardEvent, enter: () => void) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      enter();
    } else if (e.key === "Escape") closeFind();
  };

  /** 色を付けた文字を、入力欄の文字とぴったり重ねる */
  const syncLayer = useCallback(() => {
    const ta = taRef.current;
    const layer = layerRef.current;
    if (!ta || !layer) return;
    layer.style.width = `${ta.clientWidth}px`;
    layer.style.transform = `translateY(${-ta.scrollTop}px)`;
  }, []);
  useLayoutEffect(syncLayer);

  const tools: ({ label: string; icon: string; run: () => void; off?: boolean; on?: boolean } | null)[] = [
    { label: "検索", icon: ICONS.find, run: () => (findOpen ? closeFind() : openFind()), on: findOpen },
    null,
    { label: "字下げ", icon: ICONS.indent, run: alignIndent },
    { label: "区切り", icon: ICONS.marks, run: () => setMarksOpen((o) => !o), on: marksOpen },
    null,
    // 左上の「‹ 一覧」（画面を出る）と取り違えないよう、離して置き、言葉も分ける
    { label: "取り消し", icon: ICONS.undo, run: () => step("undo"), off: !history.canUndo },
    { label: "やり直し", icon: ICONS.redo, run: () => step("redo"), off: !history.canRedo },
    null,
    { label: "履歴", icon: ICONS.versions, run: () => (taRef.current?.blur(), setVersions(true)) },
    { label: "設定", icon: ICONS.settings, run: () => (taRef.current?.blur(), setSettings(true)) },
  ];
  // 押してもキーボードが閉じないように、フォーカスを移さない
  const keepFocus = (e: React.SyntheticEvent) => {
    if ((e.target as HTMLElement).closest("button")) e.preventDefault();
  };
  const type = { fontFamily: writeFontCss(view.writeFont), fontSize: view.writeSize };

  return (
    <div ref={rootRef} className={`ed ${findOpen ? "is-finding" : ""}`}>
      <header className="book__bar has-mode ed__head">
        <Link href={back} className="book__side">
          ‹ {backName(back)}
        </Link>
        <span className={`ed__info ${note ? "is-note" : ""}`} aria-live="polite">
          {note || (
            <>
              <Count text={value} />
              {status && `・${status}`}
            </>
          )}
        </span>
        <ModeSwitch mode="write" onPick={() => onRead(spotOf(taRef.current!), placed.current)} />
      </header>
      <div className="ed__tools" role="toolbar" aria-label="書くときの道具" onPointerDown={keepFocus} onMouseDown={keepFocus}>
        {tools.map((t, i) =>
          t ? (
            <button key={t.label} type="button" data-tool={t.label} disabled={readOnly || t.off} aria-pressed={t.on} onClick={t.run}>
              <Icon d={t.icon} />
              <span>{t.label}</span>
            </button>
          ) : (
            <i key={i} />
          ),
        )}
      </div>
      {marksOpen && (
        <div className="ed__tools ed__insert" role="toolbar" aria-label="区切りを入れる" onPointerDown={keepFocus} onMouseDown={keepFocus}>
          {(
            [
              ["一行あける", MARKS.blank],
              ["場面転換", MARKS.scene],
              ["改ページ", MARKS.page],
            ] as const
          ).map(([label, mark]) => (
            <button key={mark} type="button" disabled={readOnly} onClick={tool((t, _a, b) => insertMark(t, b, mark))}>
              {label}
              <small>{mark}</small>
            </button>
          ))}
          <button type="button" disabled={readOnly} onClick={tool(insertHeadline)}>
            見出し
            <small>目次に載る</small>
          </button>
          <i />
          <button type="button" disabled={readOnly} onClick={tidyNow}>
            文を整える
            <small>改行を直す</small>
          </button>
        </div>
      )}
      {banner && (
        <p className={`ed__where ${banner.quiet ? "is-quiet" : ""}`}>
          {banner.text}
          {banner.actions.map((a) => (
            <button key={a.label} type="button" onClick={a.run}>
              {a.label}
            </button>
          ))}
        </p>
      )}
      {findOpen && (
        <div className="ed__find" onPointerDown={keepFocus} onMouseDown={keepFocus}>
          <div>
            <input ref={findRef} autoFocus type="search" value={query} onChange={(e) => changeQuery(e.target.value)} onKeyDown={(e) => onFindKey(e, () => go(e.shiftKey ? -1 : 1))} placeholder="検索" aria-label="検索する文字" enterKeyHint="search" />
            <span className="ed__hits" aria-live="polite">
              {query && (count ? `${at + 1}/${count}` : "0件")}
            </span>
            <button type="button" onClick={() => go(-1)} disabled={!count} aria-label="前の一致">
              ︿
            </button>
            <button type="button" onClick={() => go(1)} disabled={!count} aria-label="次の一致">
              ﹀
            </button>
            <button type="button" onClick={closeFind} aria-label="検索を閉じる">
              ✕
            </button>
          </div>
          <div>
            <input value={replacement} onChange={(e) => setReplacement(e.target.value)} onKeyDown={(e) => onFindKey(e, replaceOne)} placeholder="置き換える文字（空なら消す）" aria-label="置き換える文字" enterKeyHint="done" />
            <button type="button" onClick={replaceOne} disabled={!count || readOnly}>
              置換
            </button>
            <button type="button" onClick={replaceAll} disabled={!count || readOnly}>
              すべて
            </button>
          </div>
        </div>
      )}
      <div className="ed__field">
        {findOpen && count > 0 && <Marks ref={layerRef} text={body} starts={found.starts} length={found.length} at={at} style={type} />}
        <textarea
          ref={taRef}
          className="ed__text"
          style={type}
          // 値は React に持たせない（打つたびに照合と書き戻しが入り、変換中の表示が遅れるため）
          defaultValue={value}
          onInput={(e) => onInput(e.currentTarget)}
          onPaste={onPaste}
          onClick={(e) => follow(e.currentTarget)}
          onScroll={syncLayer}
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
            if (k === "f") openFind();
            else if (k === "z" || k === "y") step(k === "y" || e.shiftKey ? "redo" : "undo");
            else return;
            e.preventDefault();
          }}
          placeholder={placeholder}
          onFocus={() => (placed.current = true)}
          readOnly={readOnly}
          aria-label={label}
        />
        {!readOnly && !findOpen && (
          <div className="ed__spark" style={{ top: 14 + view.writeSize * 1.65 * (view.autoDate ? 2 : 1) }} onPointerDown={keepFocus} onMouseDown={keepFocus}>
            <Spark />
          </div>
        )}
      </div>
      {settings && (
        <SettingsSheet
          onClose={closeSettings}
          tabs={[
            { id: "pad", label: "書く画面", body: <WritePanel /> },
            { id: "view", label: "読む画面", body: <ViewPanel /> },
          ]}
        />
      )}
      {versions && (
        <VersionSheet
          list={listVersions}
          read={readVersion}
          onClose={() => setVersions(false)}
          onPick={(text) => {
            setVersions(false);
            apply({ text, start: text.length, end: text.length }, true);
            setNote("前の文に戻しました");
          }}
        />
      )}
    </div>
  );
});

/** 白い頁で手が止まった人だけが引く、書きだしのきっかけ。文には入れず、どこにも残さない */
const Spark = memo(function Spark() {
  const order = useRef<number[]>([]);
  const [text, setText] = useState("");
  const draw = () => {
    if (!order.current.length) order.current = shuffled(SPARKS.length).filter((i) => SPARKS[i] !== text);
    setText(SPARKS[order.current.pop()!]!);
  };
  if (!text)
    return (
      <button type="button" onClick={draw}>
        書きだしのヒントを見る
      </button>
    );
  return (
    <>
      <p aria-live="polite">{text}</p>
      <button type="button" onClick={draw}>
        ほかのヒント
      </button>
      <button type="button" onClick={() => setText("")}>
        閉じる
      </button>
    </>
  );
});

/** 左上に出す、出ていく先の名前 */
export const backName = (back: string) => (back.endsWith("/toc") ? "目次" : "一覧");

/** 書く｜読む。二つの画面で同じ場所に置く */
export function ModeSwitch({ mode, onPick }: { mode: "write" | "read"; onPick: () => void }) {
  return (
    // 押したときに入力欄からフォーカスを奪わない（帯が動いて、押しそこねるため）
    <span className="segmented modeswitch" role="group" aria-label="書く・読むの切り替え" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      <button type="button" aria-pressed={mode === "write"} onClick={mode === "read" ? onPick : undefined}>
        書く
      </button>
      <button type="button" aria-pressed={mode === "read"} onClick={mode === "write" ? onPick : undefined}>
        読む
      </button>
    </span>
  );
}

/** 一致した文字に色を付ける紙。入力欄の裏に敷く（文字そのものは透明） */
const Marks = memo(
  forwardRef<HTMLDivElement, { text: string; starts: number[]; length: number; at: number; style: React.CSSProperties }>(function Marks({ text, starts, length, at, style }, ref) {
    // 一致がとても多いときは、いまの位置の近くだけ
    const from = starts.length > 1000 ? Math.max(0, at - 500) : 0;
    const to = Math.min(starts.length, from + 1000);
    const parts: ReactNode[] = [];
    let pos = 0;
    for (let i = from; i < to; i++) {
      const s = starts[i]!;
      parts.push(
        text.slice(pos, s),
        <mark key={s} className={i === at ? "is-at" : undefined}>
          {text.slice(s, s + length)}
        </mark>,
      );
      pos = s + length;
    }
    parts.push(text.slice(pos));
    return (
      <div ref={ref} className="ed__text ed__marks" style={style} aria-hidden>
        {parts}
      </div>
    );
  }),
);

/** 字数と段落数。長い文では数えるのに時間がかかるので、打つ手が少し止まってから数える */
const Count = memo(function Count({ text }: { text: string }) {
  const count = (t: string) => [`${countBody(t).toLocaleString()}字`, `・${countParagraphs(t)}段落`];
  const [n, setN] = useState(() => count(text));
  useEffect(() => {
    const t = setTimeout(() => setN(count(text)), 100);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <>
      {n[0]}
      <span className="ed__paras">{n[1]}</span>
    </>
  );
});

/** 入力欄と同じ組みの、見えない写し。文字の位置 → その行の下端（入力欄の中での高さ）を測る */
function measurer(ta: HTMLTextAreaElement) {
  const m = document.createElement("div");
  m.className = "ed__text";
  Object.assign(m.style, { position: "absolute", visibility: "hidden", height: "auto", paddingBottom: "0", width: `${ta.clientWidth}px`, fontFamily: ta.style.fontFamily, fontSize: ta.style.fontSize });
  ta.parentElement!.append(m);
  const text = ta.value;
  return {
    bottom: (offset: number) => {
      m.textContent = `${text.slice(0, offset)}\u200b`;
      return m.offsetHeight;
    },
    line: parseFloat(getComputedStyle(ta).lineHeight),
    done: () => m.remove(),
  };
}

/** キーボードに隠れる分を除いた、入力欄の見えている高さ */
const seenHeight = (ta: HTMLTextAreaElement) => ta.clientHeight - Number(ta.dataset.cover ?? 0);

/** offset の行が見えるところまで送る。見えていれば動かさない（ratio を渡すと、いつもその高さに合わせる） */
function reveal(ta: HTMLTextAreaElement, offset: number, ratio?: number) {
  const m = measurer(ta);
  const end = m.bottom(offset);
  m.done();
  const seen = seenHeight(ta);
  if (ratio === undefined && end - m.line >= ta.scrollTop && end <= ta.scrollTop + seen) return;
  ta.scrollTop = Math.max(0, end - m.line - seen * (ratio ?? 0.3));
}

/** いま見ているところの文字の位置：カーソルが見えていればカーソル、なければ画面の上のほうの文 */
function spotOf(ta: HTMLTextAreaElement) {
  const m = measurer(ta);
  const caret = ta.selectionEnd;
  const end = m.bottom(caret);
  let lo = caret;
  // 端末によっては、カーソルの行が端に少し隠れたままになる。一行ぶんまでは見えているとみなす
  if (end < ta.scrollTop || end - m.line * 2 > ta.scrollTop + seenHeight(ta)) {
    const y = ta.scrollTop + seenHeight(ta) * 0.15;
    lo = 0;
    let hi = ta.value.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (m.bottom(mid) > y) hi = mid;
      else lo = mid + 1;
    }
  }
  m.done();
  return lo;
}
