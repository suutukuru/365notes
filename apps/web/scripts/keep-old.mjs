/**
 * 前の版の部品（JS・CSS）を、新しい版にも入れておく。
 * 反映してしばらくは、前の版の画面が返ることがあり、開きっぱなしの人もいる。部品だけ先に消えると、
 * 「ひらいています」のまま動かなくなるため。いまのサイトの一覧（parts.json）をたどって取ってくる
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = "_next/static";
const LIST = "_next/static/parts.json";
/** 残しておく日数と数の上限 */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const MAX = 3000;
const OK = /^_next\/static\/[A-Za-z0-9_\-./]+\.(?:js|css)$/;

const get = (url) => fetch(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
const partsIn = (dir) =>
  readdirSync(join(dir, ROOT), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).slice(dir.length).replace(/^\/+/, ""))
    .filter((p) => OK.test(p));

/** はじめて残す版には一覧がないので、いまの画面に書いてある部品を集める */
async function fromPages(site) {
  const pages = ["/", "/works", "/works/new", "/me", "/keep", "/login", "/discover", "/settings", "/notices", "/help", "/w/x", "/w/x/1", "/w/x/toc", "/w/x/edit", "/read/x", "/read/x/1"];
  const html = await Promise.all(pages.map((p) => get(site + p).then((r) => r.text())));
  return [...new Set(html.join().match(/_next\/static\/[A-Za-z0-9_\-./]+?\.(?:js|css)/g) ?? [])].map((path) => ({ path, last: Date.now() }));
}

export async function keepOld(site, assets) {
  const now = Date.now();
  const mine = partsIn(assets);
  const list = mine.map((path) => ({ path, last: now }));
  let kept = 0;
  const r = await get(`${site}/${LIST}`);
  const old = r.ok && /json/.test(r.headers.get("content-type") ?? "") ? await r.json() : await fromPages(site);
  const want = old.filter((o) => typeof o?.path === "string" && OK.test(o.path) && !o.path.includes("..") && now - o.last < KEEP_MS && !existsSync(join(assets, o.path))).sort((a, b) => b.last - a.last);
  for (let i = 0; i < Math.min(want.length, MAX); i += 20)
    await Promise.all(
      want.slice(i, i + 20).map(async (o) => {
        const f = await get(`${site}/${o.path}`);
        if (!f.ok || !/javascript|css/.test(f.headers.get("content-type") ?? "")) return;
        const to = join(assets, o.path);
        mkdirSync(dirname(to), { recursive: true });
        writeFileSync(to, Buffer.from(await f.arrayBuffer()));
        list.push(o);
        kept++;
      }),
    );
  writeFileSync(join(assets, LIST), JSON.stringify(list));
  return { mine: mine.length, kept };
}
