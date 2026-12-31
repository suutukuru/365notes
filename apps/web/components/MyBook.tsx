"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNeedsRegistration } from "@/lib/register";
import { flushSync } from "react-dom";
import { api, rulesOf, type Heading, type OwnWork, type Profile, type TocPart } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { addDays, dayLabel, dayNumber, kanjiMonthDay, monthDay, todayIn, weekday } from "@/lib/dates";
import { offlineEnabled } from "@/lib/offline";
import { loadLocal } from "@/lib/draftStore";
import { pendingSaves, savesDone, STATUS_LABEL, usePart, type Seed } from "@/lib/usePart";
import { directionOf, useView } from "@/lib/view";
import { resumeOf, takeAhead, workTitle, type Page, type Spot } from "@/lib/works";
import { BookOpening, shouldPlayOpening } from "./BookOpening";
import { BookPages, type Enter, type Peek } from "./BookPages";
import { Chevron } from "./Chevron";
import { Cover } from "./Cover";
import { Editor, type EditorHandle } from "./Editor";
import { Shell, TabBar } from "./Masthead";
import { ModeSwitch } from "./ModeSwitch";
import { pageHeading } from "./PageHeading";
import { SeekBar } from "./SeekBar";
import { ShareLink } from "./ShareLink";
import { SuspendedNote } from "./SuspendedNote";
import { canHideBars, ShowBars } from "./ShowBars";
import { Choice, SettingsSheet, ViewButton, ViewPanel } from "./ViewPanel";
import { headings } from "./WorkLayout";

/**
 * 書いている作品。開くと、まず今日の分を書く画面（Editor）。右上の「書く｜読む」で本の姿と行き来する。
 * 本は一日が一頁（長い日は数頁）で、頁をめくると前の日・次の日へ。
 * 読者に見せるのは、頁の足もとの「この日を公開する」を押したときだけ。
 *
 * 本の向きは、見え方の設定が先、なければ作品の決まり。縦書きの本は右から左へめくる。
 * 日付と結びつけない作品では、一日のかわりに一回。いまの回を書いてあれば、次の新しい回へ進める。
 * 書かなかった日は飛ばす。白紙で並べるようにもできる（この端末の設定。bookShowsBlank）。
 */

const BLANK_KEY = "365notes:book-blank";
export function bookShowsBlank(): boolean {
  try {
    return localStorage.getItem(BLANK_KEY) === "show";
  } catch {
    return false;
  }
}
export function setBookShowsBlank(show: boolean) {
  try {
    localStorage.setItem(BLANK_KEY, show ? "show" : "hide");
  } catch {}
}

const dateLine = (d: string) => `${monthDay(d)}（${weekday(d)}）`;

type N = { prev: number | null; next: number | null };

export function MyBook({
  userId,
  profile,
  work: initialWork,
  start,
}: {
  userId: string;
  profile: Profile;
  work: OwnWork;
  /** はじめに開くところ。なければ今日（日付と結びつけない作品では、続きを書く回） */
  start?: Spot;
}) {
  const [work, setWork] = useState(initialWork);
  const dayToday = useCallback(() => dayNumber(work.start_date, todayIn(profile.timezone)), [work.start_date, profile.timezone]);
  const [rawToday, setRawToday] = useState(dayToday);
  const dated = !!work.dated;
  const finished = !!work.finished_at;
  /** 日付と結びつけない作品：いま書いている回と、書いてあるいちばん後ろの回 */
  const [head, setHead] = useState(() => Math.max(resumeOf(initialWork), start && !start.read ? Math.min(start.day, initialWork.last + 1) : 1));
  const [last, setLast] = useState(initialWork.last);
  /** 今日の頁（いま書いている回）。書き終えた作品や、365日を過ぎた作品では最後 */
  const today = dated ? (finished ? Math.min(work.days, Math.max(1, last)) : Math.min(rawToday, work.days)) : head;
  /** 開ける、いちばん後ろ。いまの回を書いてあれば、その次の新しい回まで */
  const limit = dated || finished ? today : Math.min(CONFIG.maxParts, Math.max(head, last + 1));
  const [day, setDay] = useState(() => Math.min(start?.day ?? today, limit));
  const go = useCallback(
    (to: number) => {
      setHead((h) => Math.max(h, to));
      setDay(to);
    },
    [],
  );
  /** 開いてから文のあった頁。用意しておいた「前後の頁」は、そのあとに書いた頁を知らないので、これで補う */
  const written = useRef(new Set<number>());
  const onWritten = useCallback((d: number) => {
    written.current.add(d);
    setLast((l) => Math.max(l, d));
  }, []);
  const [isOpening, setIsOpening] = useState(false);
  /** 出ていく先は、いつもこの本の詳細（どこから来ても、同じ道で戻れるように） */
  const back = `/w/${work.id}/toc`;

  // 圏外でも前の日を開けるように、目次と作品まるごとの控えを端末に取っておく（書く手をじゃましないよう、ひと呼吸おいて）
  useEffect(() => {
    if (!offlineEnabled()) return;
    const t = setTimeout(() => {
      for (const u of ["", "/export"]) void api("GET", `/api/me/works/${work.id}${u}`).catch(() => {});
    }, 3000);
    return () => clearTimeout(t);
  }, [work.id]);
  // 開いたまま日付が変わっても「今日」を進める（「今日へ」で新しい頁へ）
  useEffect(() => {
    const tick = () => setRawToday(dayToday());
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [dayToday]);
  const [enter, setEnter] = useState<Enter>(start?.at || "first");
  // 書くためのアプリなので、本をさわったら書く画面。詳細の「読む」や、目次から前の日を選んだときだけ、本で開く
  const [editing, setEditing] = useState(() => !finished && !start?.read && day >= today);
  const [showBlank, setShowBlank] = useState(false);
  useEffect(() => setShowBlank(dated && bookShowsBlank()), [dated]);

  const target = useCallback(
    (delta: 1 | -1, n: N): number | null => {
      if (showBlank) {
        const t = day + delta;
        return t >= 1 && t <= limit ? t : null;
      }
      // 書いたところだけ：今日の頁（新しい回）はいつも開ける
      const near = [...written.current].filter((d) => (delta > 0 ? d > day && d <= limit : d < day));
      if (delta > 0) {
        if (n.next && n.next <= limit) near.push(n.next);
        return near.length ? Math.min(...near) : day < limit ? limit : null;
      }
      if (n.prev) near.push(n.prev);
      return near.length ? Math.max(...near) : null;
    },
    [showBlank, day, limit],
  );

  // ------------------------------------------------------------ めくった先を、先に用意しておく
  const [ahead] = useState(() => new Map<number, Page>(takeAhead(work.id)));
  const pagesReady = useRef(ahead);
  const fetching = useRef(new Map<number, Promise<void>>());
  const opened = useRef(day);
  const [, setReady] = useState(0);
  /** null は、手放した頁：最後に書いた分を送っている途中なので、済んでから読み直す */
  const keep = useCallback((d: number, p: Page | null) => void (p ? pagesReady.current.set(d, p) : pagesReady.current.delete(d)), []);
  const knownOf = useCallback((d: number): Page | null => pagesReady.current.get(d) ?? (d > last && d !== opened.current ? { part: null, prev: last || null, next: null } : null), [last]);
  /** その頁の、いま分かっている中身。分からなければ null */
  const seedOf = useCallback(
    (d: number): Seed | null => {
      const p = knownOf(d);
      const local = loadLocal(userId, `${work.id}:${d}`);
      if (local?.dirty) return { part: p?.part ?? null, prev: p?.prev ?? null, next: p?.next ?? null, text: local.content, baseRevision: local.baseRevision, sent: local.sent ?? [], dirty: true };
      return p && { ...p, text: p.part?.content ?? "", baseRevision: p.part?.revision ?? 0, sent: [], dirty: false };
    },
    [userId, work.id, knownOf],
  );
  const prepare = useCallback(
    (d: number) => {
      if (knownOf(d)) return Promise.resolve();
      let p = fetching.current.get(d);
      if (!p) {
        p = savesDone(userId, work.id, d)
          .then(() => api<Page>("GET", `/api/me/works/${work.id}/parts/${d}`))
          .then((r) => {
            if (!pagesReady.current.has(d)) keep(d, r);
            setReady((n) => n + 1);
          })
          .catch(() => {})
          .finally(() => fetching.current.delete(d));
        fetching.current.set(d, p);
      }
      return p;
    },
    [knownOf, keep, userId, work.id],
  );

  /** 最後に頼まれた行き先だけへ移る */
  const jumps = useRef(0);
  const leave = useCallback(
    async (delta: 1 | -1, n: N) => {
      const t = target(delta, n);
      if (!t) return false;
      const mine = ++jumps.current;
      // まだ用意できていなければ、少しだけ待つ
      if (!seedOf(t)) await Promise.race([prepare(t), new Promise((r) => setTimeout(r, 4000))]);
      if (mine !== jumps.current) return false;
      setEnter(delta > 0 ? "first" : "last");
      setDay(t);
      return true;
    },
    [target, seedOf, prepare],
  );

  // ------------------------------------------------------------ バーで飛ぶ
  const [parts, setParts] = useState<TocPart[] | null>(null);
  useEffect(() => {
    if (editing) return;
    let here = true;
    void (pendingSaves() ?? Promise.resolve())
      .then(() => api<{ parts: TocPart[] }>("GET", `/api/me/works/${work.id}`))
      .then((r) => here && setParts(r.parts))
      .catch(() => here && setParts((p) => p ?? []));
    return () => void (here = false);
  }, [editing, last, work.id]);
  /** 飛ぶ前の頁。一枚めくったら、そこで読みはじめたとみなして忘れる */
  const [origin, setOrigin] = useState<{ day: number; at: number } | null>(null);
  useEffect(() => {
    if (!editing) return;
    setOrigin(null);
    jumps.current++; // 書きはじめたら、読み込み中だった行き先へは移らない
  }, [editing]);
  const jump = useCallback(
    async (to: number, where: Enter) => {
      const mine = ++jumps.current;
      if (!seedOf(to)) await Promise.race([prepare(to), new Promise((r) => setTimeout(r, 4000))]);
      if (mine !== jumps.current) return;
      setEnter(where);
      setDay(to);
    },
    [seedOf, prepare],
  );

  /** 作品の決まり・公開の設定を変える */
  const change = useCallback(
    async (body: Record<string, unknown>) => {
      const r = await api<{ work: OwnWork }>("PATCH", `/api/me/works/${work.id}`, body);
      setWork(r.work);
    },
    [work.id],
  );
  const writeRef = useRef<(() => void) | null>(null);
  /** 本の終わりの白い頁（区切って作ったものではない）で書きはじめたら、いちばん後ろの文のつづきへ */
  const toEnd =
    !dated && !finished && last > 0 && day > head
      ? () => {
          flushSync(() => {
            setEnter("last");
            setDay(head);
            setEditing(true);
          });
          writeRef.current?.();
        }
      : null;
  const [settings, setSettings] = useState(false);
  /** 真ん中をさわると、まわりの帯を隠して本だけにする */
  const [quiet, setQuiet] = useState(false);
  const { paper } = useView();

  // まだ始まっていない作品（来年の1月1日からなど）
  if (dated && rawToday < 1) {
    return (
      <Shell>
        <main className="page fade-in">
          <div className="hero">
            <Cover id={work.id} title={work.title} cover={work.cover} mine />
            <p className="hero__title" style={{ marginTop: "1.6rem" }}>
              {kanjiMonthDay(work.start_date)}に、はじまります
            </p>
            <p className="hero__lead">あと{1 - rawToday}日。その日になったら、第一日のページが開きます。</p>
            <Link href="/works" className="btn btn--ghost">
              ほかの本をひらく
            </Link>
          </div>
        </main>
      </Shell>
    );
  }

  return (
    <div className={`book ${editing ? "is-editing" : quiet ? "is-quiet" : ""}`} data-paper={paper}>
      {!editing && quiet && <ShowBars onClick={() => setQuiet(false)} />}
      {!editing && (
        <header className="book__bar has-mode">
          <Link href={back} className="book__side">
            ‹ 詳細
          </Link>
          <span />
          <span className="book__end">
            <ViewButton onClick={() => setSettings(true)} />
            <ModeSwitch mode="read" onPick={() => writeRef.current?.()} />
          </span>
        </header>
      )}
      <DayLeaf
        key={day}
        userId={userId}
        timezone={profile.timezone}
        author={profile.display_name}
        work={work}
        day={day}
        isNow={(d) => (dated ? d === rawToday : d >= today)}
        enter={enter}
        editing={editing}
        setEditing={setEditing}
        toToday={
          day < today
            ? {
                label: finished || (dated && rawToday > work.days) ? "最後へ" : dated ? "今日へ" : "続きへ",
                run: () => {
                  setEnter("first");
                  setDay(today);
                },
              }
            : null
        }
        // 日付で区切られない作品は、書き手が自分で次の回へ進む
        toNext={
          !dated && !finished && day >= today && day < limit
            ? () => {
                setEnter("first");
                go(day + 1);
              }
            : null
        }
        toEnd={toEnd}
        onWritten={onWritten}
        back={back}
        writeRef={writeRef}
        playOpening={() => shouldPlayOpening(work.id) && setIsOpening(true)}
        setQuiet={setQuiet}
        seedOf={seedOf}
        prepare={prepare}
        keep={keep}
        target={target}
        onEdge={leave}
        parts={parts}
        origin={origin}
        setOrigin={setOrigin}
        jump={jump}
        canGo={(d, n) => target(d, n) !== null}
        change={change}
        settings={settings}
        closeSettings={() => setSettings(false)}
      />
      {/* 読むときは、紙を広く取るためにタブをしまう（ほかの人の本を読むときと同じ） */}
      {editing && <TabBar />}
      {isOpening && <BookOpening work={work} today={today} onOpen={go} onDone={() => setIsOpening(false)} />}
    </div>
  );
}


function DayLeaf({
  userId,
  timezone,
  author,
  work,
  day,
  isNow,
  enter,
  editing,
  setEditing,
  setQuiet,
  seedOf,
  prepare,
  keep,
  target,
  playOpening,
  toToday,
  toNext,
  toEnd,
  onWritten,
  back,
  writeRef,
  onEdge,
  parts,
  origin,
  setOrigin,
  jump,
  canGo,
  change,
  settings,
  closeSettings,
}: {
  userId: string;
  timezone: string;
  author: string;
  work: OwnWork;
  day: number;
  /** 今日の頁（日付と結びつけない作品では、いま書いているところ）か */
  isNow: (day: number) => boolean;
  enter: Enter;
  editing: boolean;
  setEditing: (v: boolean) => void;
  setQuiet: React.Dispatch<React.SetStateAction<boolean>>;
  seedOf: (day: number) => Seed | null;
  prepare: (day: number) => Promise<void>;
  keep: (day: number, p: Page | null) => void;
  target: (delta: 1 | -1, n: N) => number | null;
  playOpening: () => void;
  toToday: { label: string; run: () => void } | null;
  toNext: (() => void) | null;
  toEnd: (() => void) | null;
  onWritten: (day: number) => void;
  back: string;
  /** 上の帯の「書く」から呼ぶ */
  writeRef: React.MutableRefObject<(() => void) | null>;
  onEdge: (delta: 1 | -1, n: N) => Promise<boolean>;
  parts: TocPart[] | null;
  /** バーで飛ぶ前にいた頁 */
  origin: { day: number; at: number } | null;
  setOrigin: (o: { day: number; at: number } | null) => void;
  jump: (day: number, where: Enter) => Promise<void>;
  canGo: (delta: 1 | -1, n: N) => boolean;
  change: (body: Record<string, unknown>) => Promise<void>;
  settings: boolean;
  closeSettings: () => void;
}) {
  const isToday = isNow(day);
  const [seed] = useState(() => seedOf(day));
  const leaf = usePart({ userId, workId: work.id, day, seed });
  const direction = directionOf(useView(), work.writing_direction);
  const vertical = direction === "vertical";
  const padRef = useRef<EditorHandle>(null);
  const endRef = useRef<(() => { end: number; turned: boolean }) | null>(null);
  const turnRef = useRef<((d: 1 | -1) => void) | null>(null);
  const [asking, setAsking] = useState(false);
  /** 公開・やめた直後の知らせ。押した紙の上で、そのまま結果を見せる */
  const [done, setDone] = useState<{ title: string; text: string; live: boolean } | null>(null);
  const closeSheet = () => {
    setAsking(false);
    setDone(null);
    setFailed(null);
  };
  /** 「読む」を押したときに書いていた位置。頁をめくらずに「書く」へ戻ったら、ここから続ける */
  const [wrote, setWrote] = useState<{ at: number; placed: boolean } | null>(null);
  const [spot, setSpot] = useState({ page: 0, pages: 1, at: 0 });
  const onPage = useCallback((page: number, pages: number, at: number) => setSpot({ page, pages, at }), []);
  const seekRef = useRef<((to: number | { at: number }) => void) | null>(null);
  /** バーを動かしはじめたときの頁 */
  const before = useRef({ day, at: 0 });

  const startEditing = (offset: number) => {
    if (toEnd) return toEnd();
    if (!leaf.loaded || leaf.conflict) return;
    // さわった操作の中で textarea を出してすぐ focus する
    flushSync(() => setEditing(true));
    padRef.current?.focusAt(offset);
  };
  useEffect(() => {
    writeRef.current = () => {
      const page = endRef.current?.();
      startEditing(!leaf.text.trim() ? 0 : Math.min(wrote && !page?.turned ? wrote.at : (page?.end ?? leaf.text.length), leaf.text.length));
    };
  });
  /**
   * 本で読む。カーソルを置いた頁を開く。開いてからまだ文にさわっていなければ（カーソルは見えないまま末尾にある）、最初の頁から。
   * はじめて開くとき（アプリを開くたびに一度）は、本が開く演出を見せる
   */
  const finish = (at: number, placed: boolean) => {
    leaf.flush();
    setWrote({ at, placed });
    setEditing(false);
    if (isToday) playOpening();
  };

  const empty = !leaf.text.trim();
  useEffect(() => {
    if (!empty) onWritten(day);
  }, [empty, day, onWritten]);
  // 隠した帯は、書く画面から戻ったときと白い頁では出しておく（白い頁は、さわると書く画面になるので、戻せなくなる）
  useEffect(() => {
    if (editing || empty) setQuiet(false);
  }, [editing, empty, setQuiet]);

  // めくった先を用意しておく。この頁の中身も、戻ってきたときのために渡しておく
  const { loaded, part, neighbors } = leaf;
  useEffect(() => {
    if (!loaded) return;
    keep(day, { part, ...neighbors });
    if (editing) return;
    for (const d of [1, -1] as const) {
      const t = target(d, neighbors);
      if (t) void prepare(t);
    }
  }, [loaded, part, neighbors, day, editing, keep, target, prepare]);
  useEffect(() => () => {
    if (loadLocal(userId, `${work.id}:${day}`)?.dirty) keep(day, null);
  }, [userId, work.id, day, keep]);
  const invitation = (d: number) => (
    <button type="button" className="leaf__blank" onClick={() => startEditing(0)}>
      {d === 1 ? "書きはじめを、ここに。" : isNow(d) ? (work.dated ? "今日の続きを、ここに。" : "続きを、ここに。") : work.dated ? "この日の分を、ここに。" : "ここに、書けます。"}
      <small>さわって書く</small>
    </button>
  );
  const headOf = (d: number, h: Heading | null | undefined) => pageHeading({ heading: h ?? work.heading, day: d, date: work.dated ? addDays(work.start_date, d - 1) : null, direction, dated: work.dated });
  const peek = (delta: 1 | -1): Peek | null => {
    const t = target(delta, neighbors);
    const s = t && seedOf(t);
    return s ? { text: s.text, heading: headOf(t, s.part?.heading), folio: String(t), blank: invitation(t) } : null;
  };
  /** この頁の呼び方。日付と結びつかない作品には、番号を見せない */
  const label = work.dated ? dayLabel(day, work) : "この文";
  const said = work.dated ? "この日" : "この文";
  const heading = headOf(day, leaf.part?.heading);

  // ------------------------------------------------------------ 出す・ひっこめる
  const released = !!leaf.part?.released;
  const changed = !!leaf.part?.changed;
  /** ほかの人がいま読めるか */
  const live = released && work.visibility === "public" && !work.suspended;
  /** 書く画面にも「公開する」を出すか（自分だけの作品では出さない） */
  const canRelease = !released && work.visibility === "public" && !work.suspended;
  /** 日付と結びつけない作品で、公開したあとに書き足した・直した分があるか（続きを出すのと同じことなので、同じように勧める） */
  const more = !work.dated && live && changed && !empty;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const registered = useNeedsRegistration();
  const run = async (f: () => Promise<void>, message: string) => {
    setBusy(true);
    setFailed(null);
    try {
      await f();
    } catch {
      setFailed(message);
    } finally {
      setBusy(false);
    }
  };
  // 先に文を出してから作品を公開する（途中で失敗しても、出していない文が見えることはない）
  const releaseNow = () => {
    leaf.flush();
    if (!registered({ to: `/w/${work.id}/${day}`, why: "公開するには、登録と、書き手の名前が要ります。終わると、この本に戻ります。" })) return;
    return run(async () => {
      if ((!released || changed) && !empty && !(await leaf.setReleased(true))) return;
      if (work.visibility === "private") await change({ visibility: "public" });
      setDone(
        live
          ? work.dated
            ? { title: "入れかえました", text: `${label}は、直した文が読まれるようになりました。`, live: true }
            : { title: "公開しました", text: "書き足したところや直したところも、読まれるようになりました。", live: true }
          : { title: "公開しました", text: `『${workTitle(work)}』${work.dated ? `の${label}` : ""}を、ほかの人が読めるようになりました。みんなの本棚に並びます。`, live: true },
      );
    }, "本を公開できませんでした。もう一度お試しください");
  };
  const withdraw = () => run(async () => {
      if (await leaf.setReleased(false)) setDone({ title: "公開をやめました", text: `${label}は、もうほかの人には見えません。書いた文は、そのまま残っています。`, live: false });
    }, "公開をやめられませんでした");

  const canMove = (d: 1 | -1) => (d > 0 ? spot.page < spot.pages - 1 : spot.page > 0) || canGo(d, leaf.neighbors);
  const arrow = (d: 1 | -1) => (
    <button type="button" className="leaf__arrow" onClick={() => turnRef.current?.(d)} disabled={!canMove(d)} aria-label={d > 0 ? "次のページへ" : "前のページへ"}>
      <Chevron left={d > 0 === vertical} />
    </button>
  );
  const notice = failed ?? leaf.notice;

  /** 公開の確かめと、その結果。書く画面と読む画面の両方で出す */
  const sheets = (
    <>
      {asking && done && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="done-title" onClick={closeSheet}>
          <div className="sheet sheet--done" onClick={(e) => e.stopPropagation()}>
            {done.live && (
              <span className="stamp" aria-hidden>
                公開
              </span>
            )}
            <h2 id="done-title" className="sheet__title" role="status">
              {done.title}
            </h2>
            <p className="muted small">{done.text}</p>
            <div className="sheet__actions">
              <button type="button" className="btn btn--primary btn--block" autoFocus onClick={closeSheet}>
                閉じる
              </button>
              {done.live && (
                <ShareLink work={work} author={author} className="btn btn--ghost btn--block" />
              )}
              {done.live && (
                <Link href={`/read/${work.id}/${day}`} className="btn btn--ghost btn--block">
                  読む人の画面で見る
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
      {asking && !done && !!work.suspended && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="stopped-title" onClick={closeSheet}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="stopped-title" className="sheet__title">
              公開が止められています
            </h2>
            <SuspendedNote />
            <div className="sheet__actions">
              <button type="button" className="btn btn--primary btn--block" onClick={closeSheet}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
      {asking && !done && !work.suspended && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="release-title" onClick={closeSheet}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="release-title" className="sheet__title">
              {released && empty
                ? `${label}の公開をやめますか`
                : !released
                  ? `${label}を公開しますか`
                  : !live
                    ? "自分だけの本です"
                    : more
                      ? "書いた分を公開しますか"
                    : changed
                      ? "直す前の文が公開中です"
                      : `${label}は公開中です`}
            </h2>
            <p className="muted small">
              {released && empty
                ? "手元のページは空ですが、前に公開した文が残っています。読めないようにするには、公開をやめてください。"
                : work.visibility === "private"
                  ? `『${workTitle(work)}』はまだ公開していません。公開すると、みんなの本棚に並び、公開した${work.dated ? "日" : "ところ"}だけが読まれます。`
                  : !released
                    ? `ほかの人が読めるようになります。${work.released ? "" : "本は、みんなの本棚に並びます。"}あとからやめることもできます。`
                    : more
                      ? "公開したあとに書き足したところや直したところは、読む人にはまだ見えていません。公開すると、いまの文が読まれます。"
                    : changed
                      ? "直した文は保存してありますが、読む人にはまだ見えていません。見せるときだけ、入れかえてください。"
                      : "書き直しても、読む人に見えている文は変わりません。"}
            </p>
            {notice && <p className="error" role="alert">{notice}</p>}
            <div className="sheet__actions">
              {/* 直している途中でうっかり公開しないよう、直した日は「このままにする」のほうを目立たせる */}
              {live && changed && !empty && !more && (
                <button type="button" className="btn btn--primary" onClick={closeSheet}>
                  このままにする
                </button>
              )}
              {(!live || changed) && !empty && (
                <button type="button" className={`btn ${live && !more ? "btn--ghost" : "btn--primary"}`} disabled={busy} onClick={releaseNow}>
                  {busy ? "送っています" : more ? "公開する" : live ? "直した文に入れかえる" : work.visibility === "private" ? (released && !changed ? "本を公開する" : `本と${said}を公開する`) : "公開する"}
                </button>
              )}
              {released && (
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={withdraw}>
                  {said}の公開をやめる
                </button>
              )}
              {(more || !(live && changed && !empty)) && (
                <button type="button" className="btn btn--ghost" onClick={closeSheet}>
                  {released && !more ? "閉じる" : "まだ公開しない"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (editing) {
    // 読み込みが済むまでは白い紙だけ（空の入力欄を先に出すと、打った文と読み込んだ文がぶつかる）
    if (!leaf.loaded) return <div />;
    return (
      <>
        <Editor
          ref={padRef}
          value={leaf.text}
          currentText={leaf.currentText}
          epoch={leaf.epoch}
          back={back}
          onChange={leaf.onInput}
          listVersions={leaf.listVersions}
          readVersion={leaf.readVersion}
          dateLine={dateLine(work.dated ? addDays(work.start_date, day - 1) : todayIn(timezone))}
          placeholder={day === 1 ? "ここに書く" : "ここに続きを書く"}
          label={work.dated ? `${label}の文章` : "本文"}
          readOnly={leaf.conflict !== null}
          status={leaf.notice ?? STATUS_LABEL[leaf.status]}
          partSettings={
            <Choice<Heading | "work">
              label={`${said}のはじめに出すもの`}
              value={leaf.part?.heading ?? "work"}
              options={[["work", "本の設定どおり"], ...headings(dayLabel(day, work), work.dated)]}
              onPick={(h) => void leaf.setHeading(h === "work" ? null : h)}
              disabled={!leaf.part}
              hint={leaf.part ? "本の形にしたとき、読む人にも見えます。本ぜんたいの決まりは、本の「詳細」の「表紙と設定」から" : `${work.dated ? "この日の分を" : "何か"}書くと、選べるようになります`}
            />
          }
          onRead={finish}
          // 公開中の日を直しているときは、直しても読む人に見えないことを断っておく
          banner={
            live || toToday || toNext || canRelease
              ? {
                  quiet: !live && !toToday,
                  text: work.dated
                    ? `${toToday ? label : said}${live ? (changed ? "は公開中・直しは未公開" : "は公開中") : `を書いています${work.visibility === "private" ? "（自分だけ）" : ""}`}`
                    : (leaf.part?.char_count ?? 0) > CONFIG.maxEntryChars * 0.9
                      ? `あと少しで上限の${CONFIG.maxEntryChars / 10_000}万字です`
                    : `${toToday ? "前に書いた文・" : ""}${live ? (changed ? "公開中・変更は未公開" : "公開中") : work.visibility === "private" ? "自分だけの本" : "まだ公開していません"}`,
                  actions: [
                    ...(toToday ? [toToday] : []),
                    ...((canRelease || more) && !empty ? [{ label: "公開する", run: () => ((document.activeElement as HTMLElement | null)?.blur(), setAsking(true)) }] : []),
                    ...(!toToday && toNext && !empty ? [{ label: "区切って次を書く", run: () => (leaf.flush(), toNext()) }] : []),
                  ],
                }
              : null
          }
        />
        {sheets}
        {leaf.conflict && <ConflictSheet leaf={leaf} />}
      </>
    );
  }

  return (
    <>
      <main className="book__stage" aria-label={work.dated ? `${label}のページ` : "本文"}>
        {!leaf.loaded ? null : (
          <BookPages
            text={leaf.text}
            direction={direction}
            rules={rulesOf(work)}
            heading={heading}
            title={workTitle(work)}
            folio={String(day)}
            enter={!wrote ? enter : wrote.placed ? Math.max(0, wrote.at - 1) : "first"}
            canEdge={(d) => canGo(d, leaf.neighbors)}
            onEdge={(d) => {
              leaf.flush();
              return onEdge(d, leaf.neighbors);
            }}
            blank={invitation(day)}
            peek={peek}
            onTap={empty ? () => startEditing(0) : () => setQuiet((q) => !q && canHideBars())}
            endRef={endRef}
            onPage={onPage}
            turnRef={turnRef}
            seekRef={seekRef}
            onTurn={() => setOrigin(null)}
          />
        )}
      </main>
      <SeekBar
        parts={parts}
        dated={work.dated}
        day={day}
        page={spot.page}
        pages={spot.pages}
        vertical={vertical}
        onStart={() => (before.current = { day, at: spot.at })}
        onSeek={(p) => seekRef.current?.(p)}
        onEnd={(far) => far && !origin && setOrigin(before.current)}
        onJump={(d, rate) => (leaf.flush(), jump(d, { rate }))}
        onReturn={
          origin &&
          (() => {
            setOrigin(null);
            if (origin.day === day) seekRef.current?.({ at: origin.at });
            else void jump(origin.day, origin.at);
          })
        }
      />

      <footer className="leaf__foot">
        {arrow(vertical ? 1 : -1)}
        <div className="leaf__mid">
          {leaf.loaded && (released || !empty) ? (
            <button type="button" className={`visibility ${live ? "is-public" : ""}`} onClick={() => setAsking(true)}>
              <span className="visibility__dot" aria-hidden />
              {work.suspended ? "公開は停止中" : work.visibility === "private" ? "自分だけの本" : !released ? `${said}を公開する` : changed && !empty ? "公開中・変更あり" : "公開中"}
            </button>
          ) : (
            <span className="leaf__count">
              {work.dated ? `${day} ／ ${work.days}日` : ""}
            </span>
          )}
          {toToday && (
            <button type="button" className="book__today" onClick={toToday.run}>
              {toToday.label}
            </button>
          )}
          {notice && <span className="leaf__notice">{notice}</span>}
        </div>
        {arrow(vertical ? -1 : 1)}
      </footer>

      {settings && (
        <SettingsSheet title="表示設定" onClose={closeSettings}>
          <ViewPanel />
        </SettingsSheet>
      )}

      {sheets}
      {leaf.conflict && <ConflictSheet leaf={leaf} />}
    </>
  );
}

function ConflictSheet({ leaf }: { leaf: ReturnType<typeof usePart> }) {
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
      <div className="sheet fade-in">
        <h2 id="conflict-title" className="sheet__title">
          このページが二つあります
        </h2>
        <p className="muted small">別の端末でも、このページが書かれています。どちらを残しますか。</p>
        <div className="sheet__compare">
          {(["mine", "theirs"] as const).map((k) => {
            const side = leaf.conflict![k];
            return (
              <section key={k}>
                <h3 className="sheet__label">{side.label}</h3>
                <p className="sheet__excerpt">{excerpt(side.text)}</p>
                <button type="button" className="text-btn" onClick={() => leaf.resolve(k)}>
                  こちらを残す
                </button>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function excerpt(s: string) {
  const a = Array.from(s.trim());
  return a.length > 120 ? a.slice(0, 120).join("") + "…" : a.join("") || "（白紙）";
}
