/**
 * お試し版の見本データ。ほかの人の一年として、いくつかの頁を入れておく。
 * 日付は「今日」から数えて置くので、いつ開いても最近の頁として読める。
 * 非公開の頁も混ぜてある（公開されていないものは、どの画面にも出ないことを確かめられる）。
 */

type Sample = { daysAgo: number; vis: "public" | "private"; dir: "vertical" | "horizontal"; text: string };
type Person = { id: string; handle: string; name: string; bio: string; entries: Sample[] };

export const PEOPLE: Person[] = [
  {
    id: "seed-haru",
    handle: "haru",
    name: "はる",
    bio: "朝に書くことが多いです。",
    entries: [
      {
        daysAgo: 0,
        vis: "public",
        dir: "vertical",
        text: "朝、窓の結露を指でなぞって、小さな円をいくつも描いた。\n\n湯を沸かしているあいだに、円はゆっくり流れて線になった。冬の朝は、何もしないうちに少しずつ形が変わっていく。",
      },
      {
        daysAgo: 1,
        vis: "public",
        dir: "vertical",
        text: "冬至。一年でいちばん夜が長い日だというので、早めに灯りを落として、柚子を浮かべた湯に浸かった。\n\n湯気の向こうで、柚子がゆっくり回っている。去年の今ごろは何を考えていたのだろう、と思い出そうとしたけれど、うまく思い出せなかった。だから書いておくのだと思う。忘れてしまうことを、忘れないために。\n\n夕方、駅前の八百屋で南瓜を買った。四分の一に切られたものが、ラップに包まれて並んでいた。店のおばあさんが「煮るなら皮を少し剥いて」と教えてくれた。言われたとおりにしたら、角が崩れずにきれいに煮えた。\n\n夜は短い本を一冊読み終えた。最後の頁をめくったあと、しばらく表紙を眺めていた。",
      },
      {
        daysAgo: 3,
        vis: "private",
        dir: "horizontal",
        text: "（これは非公開の頁。ほかの人には見えない）",
      },
      {
        daysAgo: 5,
        vis: "public",
        dir: "horizontal",
        text: "図書館の返却ポストに本を落とす音が、思ったより大きかった。\n\n誰もいない夕方の玄関で、その音だけがしばらく残っていた。",
      },
      {
        daysAgo: 9,
        vis: "public",
        dir: "vertical",
        text: "初めて自分で餅を焼いた。網の上でふくらんで、ぷつりと割れる。その瞬間を見逃さないように、ずっとしゃがんで見ていた。",
      },
      {
        daysAgo: 14,
        vis: "public",
        dir: "horizontal",
        text: "古いノートを整理していたら、三年前の買い物メモが出てきた。牛乳、電池、封筒、それから「勇気」。\n\n何に使うつもりだったのかは、もう覚えていない。",
      },
    ],
  },
  {
    id: "seed-yoimachi",
    handle: "yoimachi",
    name: "宵待",
    bio: "夜に一行だけ。",
    entries: [
      {
        daysAgo: 0,
        vis: "public",
        dir: "horizontal",
        text: "帰り道、商店街の時計がまた五分遅れていた。直されないまま、もう何年もこの町の時間を少しだけ遅らせている。",
      },
      {
        daysAgo: 1,
        vis: "public",
        dir: "horizontal",
        text: "いちばん長い夜なので、いちばん長く起きていようと思ったのに、十一時には眠くなった。長い夜は、眠る人のためにあるのかもしれない。",
      },
      {
        daysAgo: 2,
        vis: "private",
        dir: "vertical",
        text: "（非公開の頁）",
      },
      {
        daysAgo: 6,
        vis: "public",
        dir: "vertical",
        text: "月が細い。爪の先で引っかいたような月だった。",
      },
      {
        daysAgo: 11,
        vis: "public",
        dir: "horizontal",
        text: "銭湯の富士山の絵が描き直されていた。前よりも雪が多い。番台の人に聞いたら、絵師さんが「冬だから」と言っていたそうだ。",
      },
    ],
  },
  {
    id: "seed-kumo",
    handle: "kumo_no_ue",
    name: "くもの上",
    bio: "",
    entries: [
      {
        daysAgo: 1,
        vis: "public",
        dir: "vertical",
        text: "冬至の夕焼けは、ほかの季節より低いところで燃える。\n\n屋上で洗濯物を取りこみながら、隣の家の屋根が橙色から灰色に変わるまでを見ていた。指先が冷たくなって、ようやく部屋に戻った。",
      },
      {
        daysAgo: 4,
        vis: "public",
        dir: "horizontal",
        text: "電車で隣に座った子どもが、窓の外の看板の文字をひとつずつ読み上げていた。「は、み、が、き」。降りる駅まで、知らない町の名前をたくさん教わった。",
      },
      {
        daysAgo: 8,
        vis: "private",
        dir: "horizontal",
        text: "（非公開の頁）",
      },
    ],
  },
];

/** Asia/Tokyo での今日から n 日前の日付 */
export function daysAgo(n: number, tz = "Asia/Tokyo") {
  const now = new Date(Date.now() - n * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
