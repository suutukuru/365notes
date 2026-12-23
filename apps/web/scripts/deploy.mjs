/**
 * 本番へ上げる（Cloudflare の画面で GitHub とつないだとき、反映のたびに呼ばれる）。
 * 組み立て → 反映 → 秘密の値がなければ作る。データベースの移行は Worker が自分で行う（apps/api/src/lib/migrate.ts）
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { keepOld } from "./keep-old.mjs";

/** いま動いているサイト。正式なドメインが決まったら変える */
const SITE = "https://365notes.tonteki.workers.dev";

const web = fileURLToPath(new URL("..", import.meta.url));
const stop = (why) => {
  console.error(`\n上げるのをやめました：${why}\n`);
  process.exit(1);
};
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: web, encoding: "utf8", stdio: ["ignore", "inherit", "inherit"], ...opts });
const must = (cmd, args, why) => run(cmd, args).status === 0 || stop(why);

if (/"database_id":\s*"0{8}-/.test(readFileSync(`${web}/wrangler.jsonc`, "utf8"))) stop("apps/web/wrangler.jsonc の database_id が仮のままです");
const listed = readFileSync(`${web}/../api/src/lib/migrations.ts`, "utf8");
const missing = readdirSync(`${web}/../api/migrations`).filter((f) => f.endsWith(".sql") && !listed.includes(`name: "${f}"`));
if (missing.length) stop(`apps/api/src/lib/migrations.ts にない移行があります：${missing.join("、")}`);

must("npm", ["run", "build:cf"], "画面を組み立てられませんでした");
try {
  const { mine, kept } = await keepOld(SITE, `${web}/.open-next/assets`);
  console.log(`部品：新しい版 ${mine}、前の版から残したもの ${kept}`);
} catch (e) {
  console.warn("前の版の部品を残せませんでした（反映は続けます）", e); // サイトが落ちているときも、直した版を上げられるように
}
if (process.argv.includes("--check")) {
  must("npx", ["wrangler", "deploy", "--dry-run"], "まとめられませんでした");
  process.exit(0);
}
// 通信の都合で失敗することがあるので、一度だけやり直す（同じものを上げ直しても害はない）
if (run("npx", ["wrangler", "deploy"]).status !== 0) must("npx", ["wrangler", "deploy"], "Cloudflare に上げられませんでした");

// ログインの印に使う秘密の値。変えると全員のログインが切れるので、「ない」と確かめられたときだけ作る。
// サイトが「入っていない人」（401）と答えるなら、もう入っている（なければ 503 を返す。worker.ts）
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const answers = async () => (await fetch(`${SITE}/api/me`, { signal: AbortSignal.timeout(15_000) }).catch(() => null))?.status === 401;
const secretNames = () => {
  const { status, stdout } = run("npx", ["wrangler", "secret", "list", "--format", "json"], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    return status === 0 ? JSON.parse(stdout.slice(stdout.indexOf("["))).map((s) => s.name) : null;
  } catch {
    return null;
  }
};
if (!(await answers())) {
  let names = null;
  for (let i = 0; i < 3 && !names; i++) {
    if (i) await wait(5000);
    names = secretNames();
  }
  if (!names) stop("秘密の値があるかどうかを確かめられませんでした（サイトは上がっています）");
  if (!names.includes("BETTER_AUTH_SECRET")) {
    const put = run("npx", ["wrangler", "secret", "put", "BETTER_AUTH_SECRET"], { input: randomBytes(48).toString("base64"), stdio: ["pipe", "inherit", "inherit"] });
    if (put.status !== 0) stop("秘密の値を入れられませんでした");
  }
}
console.log("\n上がりました\n");
