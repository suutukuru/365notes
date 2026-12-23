/**
 * 365notes お試し版の入口。本物の画面（apps/web）と本物の API（apps/api）を、
 * そのまま一枚のページの中で動かす。
 */
import "../../web/app/globals.css";
import "../../web/app/book.css";
import "../../web/app/looks.css";
import "./demo.css";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import NoticesPage from "../../web/app/notices/page";
import AdminPage from "../../web/app/admin/page";
import AboutPage from "../../web/app/about/page";
import HelpPage from "../../web/app/help/page";
import TermsPage from "../../web/app/terms/page";
import PrivacyPage from "../../web/app/privacy/page";
import ContactPage from "../../web/app/contact/page";
import DiscoverPage from "../../web/app/discover/page";
import KeepPage from "../../web/app/keep/page";
import LoginPage from "../../web/app/login/page";
import MePage from "../../web/app/me/page";
import Home from "../../web/app/page";
import ReadDayPage from "../../web/app/read/[id]/[day]/page";
import ReadWorkPage from "../../web/app/read/[id]/page";
import SettingsPage from "../../web/app/settings/page";
import TocPage from "../../web/app/w/[id]/toc/page";
import UserPage from "../../web/app/u/[handle]/page";
import WorkDayPage from "../../web/app/w/[id]/[day]/page";
import EditWorkPage from "../../web/app/w/[id]/edit/page";
import WorkPage from "../../web/app/w/[id]/page";
import NewWorkPage from "../../web/app/works/new/page";
import WorksPage from "../../web/app/works/page";
import { setSaver } from "../../web/lib/files";
import { LookLab } from "../../web/components/LookLab";
import { applyLook, loadLook } from "../../web/lib/look";
import { SessionProvider, useSession } from "../../web/lib/session";
import { boot, flush, installFetch, loadLocal, onSaved, parseSaved, resetAll, restore, type Saved } from "./backend";
import { match, navigate, usePath } from "./shim/router";

const PAGES: Record<string, () => React.ReactNode> = {
  home: Home,
  login: LoginPage,
  keep: KeepPage,
  me: MePage,
  discover: DiscoverPage,
  works: WorksPage,
  newWork: NewWorkPage,
  work: WorkPage,
  workDay: WorkDayPage,
  editWork: EditWorkPage,
  toc: TocPage,
  settings: SettingsPage,
  readWork: ReadWorkPage,
  readDay: ReadDayPage,
  user: UserPage,
  about: AboutPage,
  admin: AdminPage,
  notices: NoticesPage,
  help: HelpPage,
  terms: TermsPage,
  privacy: PrivacyPage,
  contact: ContactPage,
};

let bump: () => void = () => {};

function Notice() {
  const [asking, setAsking] = useState(false);
  return (
    <div className="demo-note">
      <span>お試し版です。書いたものはこの中にだけ保存され、ほかの人には届きません。ほかの人の作品は見本です。</span>
      {asking ? (
        <span className="demo-note__ask">
          自分の作品をすべて消しますか？
          <button type="button" onClick={() => (resetAll(), setAsking(false), bump())}>
            消す
          </button>
          <button type="button" onClick={() => setAsking(false)}>
            やめる
          </button>
        </span>
      ) : (
        <button type="button" className="demo-note__reset" onClick={() => setAsking(true)}>
          はじめからやり直す
        </button>
      )}
    </div>
  );
}

/** ログアウトしたあと：本物のログインはないので、一押しで戻れるようにする */
function Return() {
  const { status, refresh } = useSession();
  if (status !== "anonymous") return null;
  return (
    <div className="demo-note demo-note--out">
      <span>お試し版でログアウトした状態です。続きから試せます。「書いてみる」で、登録せずに書くところも試せます。</span>
      <button
        type="button"
        onClick={async () => {
          await fetch("/api/auth/recovery/sign-in", { method: "POST" });
          await refresh();
          navigate("/");
        }}
      >
        ログイン中に戻る
      </button>
    </div>
  );
}

/** 登録まわりの画面で、本物ではないと断る */
function FakeKey() {
  return (
    <div className="demo-note">
      <span>お試し版では、Face IDや指紋は動きません。押すと、そのまま通ったことになります。復旧コードも本物ではありません。</span>
    </div>
  );
}

function App() {
  const path = usePath();
  const [gen, setGen] = useState(0);
  useEffect(() => {
    bump = () => setGen((g) => g + 1);
  }, []);
  const { page } = match(path);
  const Page = PAGES[page] ?? Home;
  return (
    // 保存場所から新しいデータを読み直したときは、画面ごと作り直す
    <SessionProvider key={gen}>
      <Return />
      {(page === "keep" || page === "login") && <FakeKey />}
      {page === "me" && <Notice />}
      <Page key={path} />
    </SessionProvider>
  );
}

/** ファイルの渡し方：アーティファクトの中では、決まった窓口（downloads）を通す */
async function connectDownloads() {
  const claude = (window as unknown as { claude?: { use(n: string): Promise<any> } }).claude;
  const downloads = await claude?.use?.("downloads");
  if (!downloads) return;
  setSaver(async (filename, data) => {
    try {
      await downloads.save({ filename, data });
      return "saved";
    } catch (e) {
      console.warn("downloads", e);
      return "failed";
    }
  });
}

/** アーティファクトの保存場所（使えるときだけ）。端末を変えても残るようにする */
async function connectStore() {
  const claude = (window as unknown as { claude?: { use(n: string): Promise<any> } }).claude;
  if (!claude?.use) return;
  const [store, user] = await Promise.all([claude.use("db"), claude.use("user")]);
  if (!store || !user) return;
  const id = await user.id();
  if (!id) return;
  // 場所の区切りは偶数でないと文書にならない（奇数だと例外になり、一度も保存されない）
  const doc = store.doc(`data/users/${id}/works`);
  const local = loadLocal();
  try {
    const snap = await doc.get();
    const remote = snap.exists ? (snap.data() as { json?: string }) : null;
    const saved: Saved | null = remote?.json ? parseSaved(remote.json) : null;
    if (saved && (!local || saved.savedAt > local.savedAt)) {
      restore(saved);
      flush();
      bump();
    } else if (!saved && local && !snap.metadata?.fromCache) {
      await doc.set({ json: JSON.stringify(local) });
    }
  } catch (e) {
    console.warn("store", e);
  }
  // この端末で読めなくなって、よけてあった保存も、失くさないように預ける
  try {
    const unreadable = localStorage.getItem("365notes-demo:unreadable");
    if (unreadable) await store.doc(`data/users/${id}/unreadable`).set({ json: unreadable });
  } catch (e) {
    console.warn("store", e);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = "";
  onSaved((s) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const json = JSON.stringify({ ...s, savedAt: s.savedAt });
      if (json === last) return;
      last = json;
      doc.set({ json }).catch((e: unknown) => console.warn("store", e));
    }, 1200);
  });
}

async function main() {
  applyLook(loadLook());
  const root = document.getElementById("root")!;
  try {
    await boot();
  } catch (e) {
    root.innerHTML = '<p class="loading">ひらけませんでした。読み込み直してください。</p>';
    console.error(e);
    return;
  }
  installFetch();
  createRoot(root).render(
    <>
      <App />
      <LookLab />
    </>,
  );
  void connectStore();
  void connectDownloads();
}

void main();
