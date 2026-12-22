/**
 * お試し版の道順。アーティファクトの中では URL のパスを使えないので、
 * 画面のパス（/read/作品ID/12 など）を英数字とハイフンだけの #名前 に置き換えて持つ。
 */
import { useSyncExternalStore } from "react";

const enc = (p: string) =>
  p === "/" ? "" : "v" + p.replace(/[^a-zA-Z0-9]/g, (ch) => ({ "/": "-s", "@": "-a", _: "-u", "-": "-h" })[ch] ?? "");
const dec = (h: string) =>
  h.startsWith("v") ? h.slice(1).replace(/-([sauh])/g, (_, k: string) => ({ s: "/", a: "@", u: "_", h: "-" })[k]!) : "/";

let path = typeof location !== "undefined" ? dec(location.hash.slice(1)) || "/" : "/";
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    const p = dec(location.hash.slice(1)) || "/";
    if (p !== path) {
      path = p;
      emit();
      window.scrollTo(0, 0);
    }
  });
}

function go(to: string, replace: boolean) {
  // /u/handle と /@handle は同じ画面
  const p = to.replace(/^\/u\//, "/@") || "/";
  if (p === path) return;
  path = p;
  const h = enc(p);
  try {
    if (replace) history.replaceState(null, "", h ? "#" + h : location.pathname + location.search);
    else if (h) location.hash = h;
    else history.pushState(null, "", location.pathname + location.search);
  } catch {
    /* 履歴を使えなくても画面は切り替える */
  }
  emit();
  window.scrollTo(0, 0);
}

export const navigate = (to: string) => go(to, false);
export const replace = (to: string) => go(to, true);

export function usePath() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => path,
  );
}

type Route = { re: RegExp; keys: string[]; page: string };
const route = (pattern: string, page: string): Route => {
  const keys: string[] = [];
  const re = new RegExp(
    "^" + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "/?$",
  );
  return { re, keys, page };
};
export const ROUTES: Route[] = [
  route("/", "home"),
  route("/login", "login"),
  route("/keep", "keep"),
  route("/me", "me"),
  route("/discover", "discover"),
  route("/works", "works"),
  route("/works/new", "newWork"),
  route("/w/:id", "work"),
  route("/w/:id/edit", "editWork"),
  route("/w/:id/toc", "toc"),
  route("/w/:id/:day", "workDay"),
  route("/settings", "settings"),
  route("/about", "about"),
  route("/admin", "admin"),
  route("/notices", "notices"),
  route("/help", "help"),
  route("/terms", "terms"),
  route("/privacy", "privacy"),
  route("/contact", "contact"),
  route("/read/:id", "readWork"),
  route("/read/:id/:day", "readDay"),
  route("/@:handle", "user"),
];

export function match(p: string): { page: string; params: Record<string, string> } {
  for (const r of ROUTES) {
    const m = r.re.exec(p);
    if (m) return { page: r.page, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)])) };
  }
  return { page: "home", params: {} };
}
