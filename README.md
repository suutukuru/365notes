# 365日かけて完成させる小説/エッセイ

> 365日かけて、一冊を書く。

小説やエッセイを一日ひとつずつ書きつづけ、文庫本一冊ぶんまで積み上げるアプリ。出した日だけを、ほかの人が読める。
設計は [docs/DESIGN.md](docs/DESIGN.md)。

```
apps/api   Cloudflare Workers (Hono) + D1 + Better Auth — 認可はすべてここで行う
apps/web   Next.js (App Router) — 執筆・目次・本棚・読書
```

## 開発

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # BETTER_AUTH_SECRET を設定

npm run dev:api   # http://127.0.0.1:8787（ローカル D1 にマイグレーションを適用して起動）
npm run dev:web   # http://localhost:3000（/api/* は API に中継）
```

既存のローカル D1 に新しいマイグレーションだけを当てるときは、`apps/api` で `npx wrangler d1 migrations apply DB --local`。

## テスト

```bash
npm test   # Workers 実ランタイム上で API の認可・競合・入力検証を検証
```

出していない日・非公開の作品が他人に見えないこと（本文・存在・件数・字数・前後・本棚・楽しみにしてる）を
`apps/api/test/privacy.test.ts` で網羅しています。

## お試し版（apps/demo）

本物の画面（apps/web）と本物の API のルート（apps/api/src/routes）を、ブラウザの中の SQLite（sql.js）の上で動かす一枚のページです。
サーバーなしで触れるので、Claude のアーティファクトとして置いています。

```bash
npm run build:demo   # apps/demo/dist/ に index.html・app.js・app.css ができる
```

- ログインと鍵は仮のもの（押せばそのまま「あなた」として入る）
- ほかの人の作品は見本（apps/demo/src/seed.ts）。非公開の見本も混ぜてあり、どの画面にも出ないことを確かめられる
- 自分の作品はこの端末（使えればアーティファクトの保存場所）にだけ残る

本番（Cloudflare）へは、`main` に反映すると上がる（`npm run deploy`）。くわしくは docs/DESIGN.md の「Cloudflare」。
