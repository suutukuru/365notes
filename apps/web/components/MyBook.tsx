"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNeedsRegistration } from "@/lib/register";
import { flushSync } from "react-dom";
import { api, rulesOf, type Heading, type OwnWork, type Profile } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { addDays, dayLabel, dayNumber, kanjiMonthDay, monthDay, todayIn, unitOf, weekday } from "@/lib/dates";
import { offlineEnabled } from "@/lib/offline";
import { STATUS_LABEL, usePart } from "@/lib/usePart";
import { directionOf, useView } from "@/lib/view";
import { rememberWork, resumeOf, workTitle, type Spot } from "@/lib/works";
import { BookOpening, shouldPlayOpening } from "./BookOpening";
import { BookPages } from "./BookPages";
import { Cover } from "./Cover";
import { Editor, ModeSwitch, type EditorHandle } from "./Editor";
import { Shell, TabBar } from "./Masthead";
import { pageHeading } from "./PageHeading";
import { ShareLink } from "./ShareLink";
import { SuspendedNote } from "./SuspendedNote";
import { Choice, SettingsSheet, Toggle, ViewPanel } from "./ViewPanel";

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

type Enter = "first" | "last" | number;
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
  const [head, setHead] = useState(() => resumeOf(initialWork));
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
  const onWritten = useCallback((d: number) => setLast((l) => Math.max(l, d)), []);
  const [isOpening, setIsOpening] = useState(false);
  /** 来たところへ：その本の目次から日を選んで来たなら目次へ、そうでなければ自分の本の一覧へ */
  const back = start ? `/w/${work.id}/toc` : "/works";

  useEffect(() => rememberWork(work.id), [work.id]);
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
  // 書くためのアプリなので、開いたら書く画面。目次から前の日を選んだときだけ、本で開く
  const [editing, setEditing] = useState(() => !finished && !start?.at && day >= today);
  const [showBlank, setShowBlank] = useState(false);
  useEffect(() => setShowBlank(dated && bookShowsBlank()), [dated]);

  const target = useCallback(
    (delta: 1 | -1, n: N): number | null => {
      if (showBlank) {
        const t = day + delta;
        return t >= 1 && t <= limit ? t : null;
      }
      // 書いたところだけ：今日の頁（新しい回）はいつも開ける
      if (delta > 0) return n.next && n.next <= limit ? n.next : day < limit ? limit : null;
      return n.prev;
    },
    [showBlank, day, limit],
  );

  const leave = useCallback(
    (delta: 1 | -1, n: N) => {
      const t = target(delta, n);
      if (!t) return false;
      setEnter(delta > 0 ? "first" : "last");
      go(t);
      return true;
    },
    [target, go],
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
            <Cover id={work.id} title={work.title} />
            <p className="hero__title" style={{ marginTop: "1.6rem" }}>
              {kanjiMonthDay(work.start_date)}に、はじまります
            </p>
            <p className="hero__lead">あと{1 - rawToday}日。その日になったら、第一日の頁が開きます。</p>
            <Link href="/works" className="btn btn--ghost">
              ほかの作品をひらく
            </Link>
          </div>
        </main>
      </Shell>
    );
  }

  return (
    <div className={`book ${editing ? "is-editing" : quiet ? "is-quiet" : ""}`} data-paper={paper}>
      {!editing && (
        <header className="book__bar has-mode">
          <Link href={back} className="book__side">
            ‹ もどる
          </Link>
          <span />
          <span className="book__end">
            <button type="button" className="book__aa" onClick={() => setSettings(true)}>
              表示
            </button>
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
        isToday={dated ? day === rawToday : day >= today}
        enter={enter}
        editing={editing}
        setEditing={setEditing}
        toToday={
          day < today
            ? {
                label: finished || (dated && rawToday > work.days) ? "最後へ" : dated ? "今日へ" : "書いている回へ",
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
        onWritten={onWritten}
        back={back}
        writeRef={writeRef}
        playOpening={() => shouldPlayOpening(work.id) && setIsOpening(true)}
        toggleQuiet={() => setQuiet((q) => !q)}
        onEdge={leave}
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

const headings = (label: string, dated: number): [Heading, string][] => [
  ["day", label],
  ...(dated
    ? ([
        ["day_date", `${label}と日付`],
        ["date", "日付"],
      ] as [Heading, string][])
    : []),
  ["none", "なし"],
];

function DayLeaf({
  userId,
  timezone,
  author,
  work,
  day,
  isToday,
  enter,
  editing,
  setEditing,
  toggleQuiet,
  playOpening,
  toToday,
  toNext,
  onWritten,
  back,
  writeRef,
  onEdge,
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
  isToday: boolean;
  enter: Enter;
  editing: boolean;
  setEditing: (v: boolean) => void;
  toggleQuiet: () => void;
  playOpening: () => void;
  toToday: { label: string; run: () => void } | null;
  toNext: (() => void) | null;
  onWritten: (day: number) => void;
  back: string;
  /** 上の帯の「書く」から呼ぶ */
  writeRef: React.MutableRefObject<(() => void) | null>;
  onEdge: (delta: 1 | -1, n: N) => boolean;
  canGo: (delta: 1 | -1, n: N) => boolean;
  change: (body: Record<string, unknown>) => Promise<void>;
  settings: boolean;
  closeSettings: () => void;
}) {
  const leaf = usePart({ userId, workId: work.id, day });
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
  const [spot, setSpot] = useState({ page: 0, pages: 1 });
  const onPage = useCallback((page: number, pages: number) => setSpot({ page, pages }), []);

  const startEditing = (offset: number) => {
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
  const u = unitOf(work);
  const date = work.dated ? addDays(work.start_date, day - 1) : null;
  const label = dayLabel(day, work);
  const said = `この${u}`;
  const heading = pageHeading({ heading: leaf.part?.heading ?? work.heading, day, date, direction, dated: work.dated });

  // ------------------------------------------------------------ 出す・ひっこめる
  const released = !!leaf.part?.released;
  const changed = !!leaf.part?.changed;
  /** ほかの人がいま読めるか */
  const live = released && work.visibility === "public" && !work.suspended;
  /** 書く画面にも「公開する」を出すか（自分だけの作品では出さない） */
  const canRelease = !released && work.visibility === "public" && !work.suspended;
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
          ? { title: "入れかえました", text: `${label}は、直した文が読まれるようになりました。`, live: true }
          : { title: "公開しました", text: `『${workTitle(work)}』の${label}を、ほかの人が読めるようになりました。みんなの本棚に並びます。`, live: true },
      );
    }, "作品を公開できませんでした。もう一度お試しください");
  };
  const withdraw = () => run(async () => {
      if (await leaf.setReleased(false)) setDone({ title: "公開をやめました", text: `${label}は、もうほかの人には見えません。書いた文は、そのまま残っています。`, live: false });
    }, "公開をやめられませんでした");
  const setRule = (body: Record<string, unknown>) => void run(() => change(body), "設定を変えられませんでした");

  const canMove = (d: 1 | -1) => (d > 0 ? spot.page < spot.pages - 1 : spot.page > 0) || canGo(d, leaf.neighbors);
  const arrow = (d: 1 | -1) => (
    <button type="button" className="leaf__arrow" onClick={() => turnRef.current?.(d)} disabled={!canMove(d)} aria-label={d > 0 ? "次の頁へ" : "前の頁へ"}>
      {d > 0 === vertical ? "‹" : "›"}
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
                    ? "この作品は非公開です"
                    : changed
                      ? "直す前の文が公開中です"
                      : `${label}は公開中です`}
            </h2>
            <p className="muted small">
              {released && empty
                ? "手元の頁は空ですが、前に公開した文が残っています。読めないようにするには、公開をやめてください。"
                : work.visibility === "private"
                  ? `『${workTitle(work)}』はまだ公開していません。公開すると、みんなの本棚に並び、公開した${u}だけが読まれます。`
                  : !released
                    ? `ほかの人が読めるようになります。${work.released ? "" : "作品は、みんなの本棚に並びます。"}あとからやめることもできます。`
                    : changed
                      ? "直した文は保存してありますが、読む人にはまだ見えていません。見せるときだけ、入れかえてください。"
                      : "書き直しても、読む人に見えている文は変わりません。"}
            </p>
            {notice && <p className="error" role="alert">{notice}</p>}
            <div className="sheet__actions">
              {/* 直している途中でうっかり公開しないよう、直した日は「このままにする」のほうを目立たせる */}
              {live && changed && !empty && (
                <button type="button" className="btn btn--primary" onClick={closeSheet}>
                  このままにする
                </button>
              )}
              {(!live || changed) && !empty && (
                <button type="button" className={`btn ${live ? "btn--ghost" : "btn--primary"}`} disabled={busy} onClick={releaseNow}>
                  {busy ? "送っています" : live ? "直した文に入れかえる" : work.visibility === "private" ? (released && !changed ? "作品を公開する" : `作品と${said}を公開する`) : "公開する"}
                </button>
              )}
              {released && (
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={withdraw}>
                  {said}の公開をやめる
                </button>
              )}
              {!(live && changed && !empty) && (
                <button type="button" className="btn btn--ghost" onClick={closeSheet}>
                  {released ? "閉じる" : "まだ公開しない"}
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
          dateLine={dateLine(date ?? todayIn(timezone))}
          placeholder={day === 1 ? "ここに書く" : "ここに続きを書く"}
          label={`${label}の文章`}
          readOnly={leaf.conflict !== null}
          status={leaf.notice ?? STATUS_LABEL[leaf.status]}
          onRead={finish}
          // 公開中の日を直しているときは、直しても読む人に見えないことを断っておく
          banner={
            live || toToday || toNext || canRelease
              ? {
                  quiet: !live && !toToday,
                  text: `${work.dated && !toToday ? said : `第${day}${u}`}${live ? (changed ? "は公開中・直しは未公開" : "は公開中") : `を書いています${work.visibility === "private" ? "（自分だけ）" : ""}`}`,
                  actions: [
                    ...(toToday ? [toToday] : []),
                    ...(canRelease && !empty ? [{ label: "公開する", run: () => ((document.activeElement as HTMLElement | null)?.blur(), setAsking(true)) }] : []),
                    ...(!toToday && toNext && !empty ? [{ label: "次の回を書く", run: () => (leaf.flush(), toNext()) }] : []),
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
      <main className="book__stage" aria-label={`${label}の頁`}>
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
            onTap={empty ? () => startEditing(0) : toggleQuiet}
            endRef={endRef}
            onPage={onPage}
            turnRef={turnRef}
          />
        )}
        {leaf.loaded && empty && (
          <button type="button" className="leaf__blank" onClick={() => startEditing(0)}>
            {day === 1 ? "書き出しを、ここに。" : isToday ? (work.dated ? "今日の続きを、ここに。" : "続きを、ここに。") : `${said}の分を、ここに。`}
            <small>さわって書く</small>
          </button>
        )}
      </main>

      <footer className="leaf__foot">
        {arrow(vertical ? 1 : -1)}
        <div className="leaf__mid">
          {leaf.loaded && (released || !empty) ? (
            <button type="button" className={`visibility ${live ? "is-public" : ""}`} onClick={() => setAsking(true)}>
              <span className="visibility__dot" aria-hidden />
              {work.suspended ? "公開は停止中" : work.visibility === "private" ? "自分だけの作品" : !released ? `${said}を公開する` : changed && !empty ? "公開中・直しあり" : "公開中"}
            </button>
          ) : (
            <span className="leaf__count">
              {work.dated ? `${day} ／ ${work.days}日` : `第${day}回`}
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
        <SettingsSheet
          onClose={closeSettings}
          tabs={[
            { id: "view", label: "自分の表示", body: <ViewPanel /> },
            {
              id: "page",
              label: "作品の体裁",
              body: (
                <>
                  <p className="set__lead">この作品の決まりです。公開すると、読む人にもこの通りに見えます。</p>
                  <Choice
                    label={`どの${u}のはじめにも出すもの`}
                    value={work.heading}
                    options={headings(label, work.dated)}
                    onPick={(h) => setRule({ heading: h })}
                  />
                  <Choice<Heading | "work">
                    label={`この${u}だけ変える`}
                    value={leaf.part?.heading ?? "work"}
                    options={[["work", "変えない"], ...headings(label, work.dated)]}
                    onPick={(h) => void leaf.setHeading(h === "work" ? null : h)}
                    disabled={!leaf.part}
                    hint={leaf.part ? undefined : `${said}の分を書くと、選べるようになります`}
                  />
                  <Toggle
                    label="段落のはじめ"
                    value={!!work.indent}
                    onPick={(indent) => setRule({ indent })}
                    words={[
                      ["on", "一字下げる"],
                      ["off", "書いたまま"],
                    ]}
                    hint={work.indent ? "改行ごとに段落とみなします。「 などで始まる行と、空白を入れた行は下げません" : undefined}
                  />
                  <Choice
                    label="空けた行"
                    value={work.blank_lines}
                    options={[
                      ["paragraph", "詰める"],
                      ["literal", "書いたとおり空ける"],
                    ]}
                    onPick={(blank_lines) => setRule({ blank_lines })}
                    hint={work.blank_lines === "paragraph" ? "空けたいところには [改行] を入れます" : undefined}
                  />
                </>
              ),
            },
          ]}
        />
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
          この頁が二つあります
        </h2>
        <p className="muted small">別の端末でも、この頁が書かれています。どちらを残しますか。</p>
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
