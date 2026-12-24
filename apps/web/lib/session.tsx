"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, type Me, type Profile } from "./api";
import { clearAllLocal } from "./draftStore";
import { forgetAll, remember } from "./offline";
import { sendLeftovers } from "./usePart";

interface SessionState {
  status: "loading" | "anonymous" | "authenticated";
  userId: string | null;
  profile: Profile | null;
  /** 登録せずに書いている／復旧コードを控えてある／書き手の名前を決めてある */
  guest: boolean;
  recovery: boolean;
  named: boolean;
  /** 管理の入口を見せるか（できることはサーバが決める） */
  admin: boolean;
  /** まだ読んでいないお知らせと、（管理者なら）確かめていない通報の数 */
  unread: number;
  waiting: number;
  refresh: () => Promise<void>;
  enter: (me: Me, between?: () => Promise<void>) => Promise<void>;
  signOut: () => Promise<void>;
}

const NO_ACCOUNT = { guest: false, recovery: false, named: false };
const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SessionState["status"]>("loading");
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [admin, setAdmin] = useState(false);
  const [account, setAccount] = useState(NO_ACCOUNT);
  const [counts, setCounts] = useState({ unread: 0, waiting: 0 });

  /** はじめの確かめに失敗した回数。増えたら、もう一度確かめる */
  const [tries, setTries] = useState(0);

  /** この人として入る。between は、端末の片づけが済んで、画面が変わる前にすること */
  const enter = useCallback(async (me: Me, between?: () => Promise<void>) => {
    // 別のユーザーでログインし直した場合、前のユーザーの退避原稿を消す
    const last = localStorage.getItem("365notes:last-user");
    if (last && last !== me.user.id) {
      clearAllLocal(last);
      await forgetAll();
    }
    if (between || (last && last !== me.user.id)) await remember("GET", "/api/me", me);
    localStorage.setItem("365notes:last-user", me.user.id);
    await between?.();
    setUserId(me.user.id);
    // 中身が同じなら入れかえない（本棚などが読み直されないように）
    setProfile((p) => (JSON.stringify(p) === JSON.stringify(me.profile) ? p : me.profile));
    setAccount({ guest: me.guest === true, recovery: me.recovery === true, named: me.named === true });
    setAdmin(me.admin === true);
    setCounts({ unread: me.unread ?? 0, waiting: me.waiting ?? 0 });
    setStatus("authenticated");
  }, []);

  const refresh = useCallback(async () => {
    try {
      await enter(await api<Me>("GET", "/api/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await forgetAll(); // ログインが切れた端末で、圏外なら読める、とならないように
        setUserId(null);
        setProfile(null);
        setAccount(NO_ACCOUNT);
        setAdmin(false);
        setCounts({ unread: 0, waiting: 0 });
        setStatus("anonymous");
      } else {
        // つながらないだけのときに「はじめての人」と取り違えない（本を残していない人が、新しく始めてしまわないように）
        if (localStorage.getItem("365notes:last-user")) setTimeout(() => setTries((n) => n + 1), 3000);
        else setStatus((s) => (s === "loading" ? "anonymous" : s));
      }
    }
  }, [enter]);

  const signOut = useCallback(async () => {
    // 圏外では離れられない（サーバ側のログインが残ったままになるため）
    await api("POST", "/api/auth/sign-out", {}).catch((e) => {
      if (!(e instanceof ApiError)) throw e;
    });
    clearAllLocal(userId ?? undefined);
    await forgetAll();
    localStorage.removeItem("365notes:last-user");
    setUserId(null);
    setProfile(null);
    setAccount(NO_ACCOUNT);
    setAdmin(false);
    setCounts({ unread: 0, waiting: 0 });
    setStatus("anonymous");
  }, [userId]);

  useEffect(() => {
    if (tries === 0 || status === "loading") void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, tries]);

  // 開いたままにしていても、アプリに戻ってきたときにお知らせに気づけるように
  useEffect(() => {
    if (!userId) return;
    const look = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [userId, refresh]);

  // 送れないまま残っている文があれば送り直す
  useEffect(() => {
    if (!userId) return;
    const send = () => void sendLeftovers(userId);
    send();
    // iOS は「つながった」を知らせないことがあるので、アプリに戻ったときにも送る
    const back = () => document.visibilityState === "visible" && send();
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("online", send);
      document.removeEventListener("visibilitychange", back);
    };
  }, [userId]);

  return <Ctx.Provider value={{ status, userId, profile, ...account, admin, ...counts, refresh, enter, signOut }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider is missing");
  return v;
}
