# 365notes

> 自分の一年を一冊の本にする。そして、誰かの一年を読む。

日々の文章を年ごとの「本」に綴じ、ひらいた（公開した）日だけを誰かが読めるアプリ。
設計は [docs/DESIGN.md](docs/DESIGN.md)。

```
apps/api   Cloudflare Workers (Hono) + D1 + Better Auth — 認可はすべてここで行う
apps/web   Next.js (App Router) — 執筆・読書・暦
```

## 開発

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # BETTER_AUTH_SECRET を設定

npm run dev:api   # http://127.0.0.1:8787（ローカル D1 にマイグレーションを適用して起動）
npm run dev:web   # http://localhost:3000（/api/* は API に中継）
```

## テスト

```bash
npm test   # Workers 実ランタイム上で API の認可・競合・入力検証を検証
```

非公開投稿が他人に見えないこと（本文・存在・件数・前後・年一覧・同じ日・ランダム）を
`apps/api/test/privacy.test.ts` で網羅しています。

## お試し版（apps/demo）

本物の画面（apps/web）と本物の API のルート（apps/api/src/routes）を、ブラウザの中の SQLite（sql.js）の上で動かす一枚のページです。
サーバーなしで触れるので、Claude のアーティファクトとして置いています。

```bash
npm run build:demo   # apps/demo/dist/ に index.html・app.js・app.css ができる
```

- ログインは仮のもの（どんな入力でも「あなた」として入る）
- ほかの人の頁は見本（apps/demo/src/seed.ts）。非公開の見本も混ぜてあり、どの画面にも出ないことを確かめられる
- 自分の頁・下書きはこの端末（使えればアーティファクトの保存場所）にだけ残る
