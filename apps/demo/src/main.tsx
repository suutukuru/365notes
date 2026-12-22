/**
 * 365notes お試し版の入口。本物の画面（apps/web）と本物の API（apps/api）を、
 * そのまま一枚のページの中で動かす。
 */
import "../../web/app/globals.css";
import "./demo.css";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import BookPage from "../../web/app/book/[year]/page";
import DayInBookPage from "../../web/app/d/[date]/page";
import SameDayPage from "../../web/app/day/[date]/page";
import DiscoverPage from "../../web/app/discover/page";
import LoginPage from "../../web/app/login/page";
import MePage from "../../web/app/me/page";
import Home from "../../web/app/page";
import RandomPage from "../../web/app/random/page";
import ReadOwnPage from "../../web/app/read/[date]/page";
import UserEntryPage from "../../web/app/u/[handle]/[date]/page";
import UserPage from "../../web/app/u/[handle]/page";
import UserYearPage from "../../web/app/u/[handle]/year/[year]/page";
import WritePage from "../../web/app/write/[date]/page";
import { SessionProvider } from "../../web/lib/session";
import { boot, flush, installFetch, loadLocal, onSaved, resetAll, restore, type Saved } from "./backend";
import { match, usePath } from "./shim/router";

const PAGES: Record<string, () => React.ReactNode> = {
  home: Home,
  login: LoginPage,
  me: MePage,
  discover: DiscoverPage,
  random: RandomPage,
  book: BookPage,
  dayInBook: DayInBookPage,
  write: WritePage,
  read: ReadOwnPage,
  day: SameDayPage,
  user: UserPage,
  userDate: UserEntryPage,
  userYear: UserYearPage,
};

let bump: () => void = () => {};

function Notice() {
  const [asking, setAsking] = useState(false);
  return (
    <div className="demo-note">
      <span>お試し版です。書いたものはこの中にだけ保存され、ほかの人には届きません。ほかの人の頁は見本です。</span>
      {asking ? (
        <span className="demo-note__ask">
          自分の頁と下書きをすべて消しますか？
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
      {page === "me" && <Notice />}
      <Page key={path} />
    </SessionProvider>
  );
}

/** アーティファクトの保存場所（使えるときだけ）。端末を変えても残るようにする */
async function connectStore() {
  const claude = (window as unknown as { claude?: { use(n: string): Promise<any> } }).claude;
  if (!claude?.use) return;
  const [store, user] = await Promise.all([claude.use("db"), claude.use("user")]);
  if (!store || !user) return;
  const id = await user.id();
  if (!id) return;
  const doc = store.doc(`data/users/${id}/365notes/state`);
  const local = loadLocal();
  try {
    const snap = await doc.get();
    const remote = snap.exists ? (snap.data() as { json?: string }) : null;
    const saved: Saved | null = remote?.json ? JSON.parse(remote.json) : null;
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
  const root = document.getElementById("root")!;
  try {
    await boot();
  } catch (e) {
    root.innerHTML = '<p class="loading">ひらけませんでした。読み込み直してください。</p>';
    console.error(e);
    return;
  }
  installFetch();
  createRoot(root).render(<App />);
  void connectStore();
}

void main();
