/**
 * 圏外でも、アプリを開いて書けるようにする。
 * - 控えるのは画面の部品（HTML・JS・CSS・書体）だけ。文章（/api）には一切触らない
 * - 画面はどれも、中身のない同じ枠（文章はあとから API で読む）なので、控えて使い回せる
 * - つながっていれば、いつもサーバの新しい画面を使う
 */
const CACHE = "shell-v1";
const NAV_WAIT_MS = 2500;
/** いちど返事がなかったら、しばらくはほとんど待たない */
let slowUntil = 0;
const patience = () => (self.navigator.onLine === false || Date.now() < slowUntil ? 400 : NAV_WAIT_MS);
const tooSlow = () => (slowUntil = Date.now() + 30_000);
/** 作品ごと・日ごとの画面は、仮の番号で一つだけ控え、開くときに本当の番号へ置きかえる */
const W = "TPLWORK0";
const D = "TPLDAY0";
const PAGES = ["/", "/works", "/works/new", "/me", "/notices", "/settings", "/discover", "/about", "/help", "/terms", "/privacy", "/contact", `/w/${W}`, `/w/${W}/edit`, `/w/${W}/toc`, `/w/${W}/${D}`];

const assetsOf = (html) => [...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+?\.(?:js|css)/g) ?? [])];

/** 画面を一式そろえて控える。一つでも取れなければ、前の控えのまま */
async function refresh() {
  const cache = await caches.open(CACHE);
  const pages = await Promise.all(
    PAGES.map(async (p) => {
      const r = await fetch(p, { cache: "no-store", credentials: "omit" });
      if (!r.ok || r.redirected) throw new Error(p);
      return [p, await r.text()];
    }),
  );
  const assets = [...new Set(pages.flatMap(([, html]) => assetsOf(html)))];
  await Promise.all(
    assets.map(async (a) => {
      if (await cache.match(a)) return;
      const r = await fetch(a);
      if (!r.ok) throw new Error(a);
      await cache.put(a, r);
    }),
  );
  await Promise.all(pages.map(([p, html]) => cache.put(p, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }))));
  // 使わなくなった部品を片づける（書体は残す）
  const keep = new Set(assets);
  for (const req of await cache.keys()) {
    const { pathname } = new URL(req.url);
    if (/^\/_next\/static\/.*\.(js|css)$/.test(pathname) && !keep.has(pathname)) await cache.delete(req);
  }
}
let refreshing = null;
const refreshOnce = () => (refreshing ??= refresh().catch(() => {}).finally(() => (refreshing = null)));

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(refresh());
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);

/** 控えてある画面。番号の入る画面は、仮の番号を置きかえて返す */
async function keptPage(path) {
  const cache = await caches.open(CACHE);
  const p = path.replace(/(.)\/$/, "$1");
  const plain = await cache.match(p);
  if (plain) return plain;
  const m = /^\/w\/([A-Za-z0-9_-]+)(?:\/(edit|toc|\d+(?:-\d+)?))?$/.exec(p);
  if (!m) return undefined;
  const day = /^\d/.test(m[2] ?? "") ? m[2] : null;
  const tpl = await cache.match(`/w/${W}${m[2] ? `/${day ? D : m[2]}` : ""}`);
  if (!tpl) return undefined;
  let html = (await tpl.text()).replaceAll(W, m[1]);
  if (day) html = html.replaceAll(D, day);
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

const offlinePage = () =>
  new Response(
    `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>つながっていません</title>
<body style="margin:0;display:grid;place-content:center;justify-items:center;gap:1rem;min-height:100vh;background:#f7f2ea;color:#3b2f27;font-family:serif"><p>この画面は、つながっているときに見られます。</p><p><a href="/" style="color:#6d462e">自分の本をひらく</a></p>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

async function navigate(e) {
  const path = new URL(e.request.url).pathname;
  const net = fetch(e.request);
  const slow = new Promise((r) => setTimeout(() => r(null), patience()));
  net.catch(() => {});
  try {
    const first = await Promise.race([net, slow]);
    if (first) slowUntil = 0;
    else tooSlow();
    const r = first ?? (await keptPage(path)) ?? (await net);
    if (r.status >= 500) return (await keptPage(path)) ?? r;
    e.waitUntil(checkNew(net));
    return r;
  } catch {
    return (await keptPage(path)) ?? offlinePage();
  }
}
/** サーバの画面が新しくなっていたら、控えも取り直す */
async function checkNew(net) {
  try {
    if (!(await net).ok) return;
    const cache = await caches.open(CACHE);
    const [now, kept] = await Promise.all([fetch("/", { cache: "no-store", credentials: "omit" }).then((r) => r.text()), cache.match("/").then((r) => r?.text() ?? "")]);
    if (assetsOf(now).sort().join() !== assetsOf(kept).sort().join()) await refreshOnce();
  } catch {}
}

/** 名前に中身の印が入った部品：控えがあればそれを使う */
async function asset(e) {
  const req = e.request;
  // 端末の控えが返事をしないときは、待たずにサーバから取る
  const hit = await Promise.race([caches.open(CACHE).then((c) => c.match(req)), new Promise((r) => setTimeout(r, 1500))]).catch(() => undefined);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) {
    const copy = r.clone();
    e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}));
  }
  return r;
}

const quick = (req) => Promise.race([fetch(req), new Promise((r) => setTimeout(() => (tooSlow(), r(Response.error())), patience()))]).catch(() => Response.error());

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // 画面のあいだの移動で読む部品。返事がなければ早めにあきらめて、控えてある画面で開き直させる
  if (url.searchParams.has("_rsc") && !e.request.headers.has("next-router-prefetch")) return e.respondWith(quick(e.request));
  if (e.request.mode === "navigate") e.respondWith(navigate(e));
  else if (/^\/(_next\/static|fonts)\//.test(url.pathname)) e.respondWith(asset(e));
});
