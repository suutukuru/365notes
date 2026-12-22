/**
 * お試し版の見本データ。ほかの人が連載している途中の作品。
 * 始まった日は「今日」から数えて置くので、いつ開いても連載中に見える。
 * 出していない日と非公開の作品も混ぜてある（どの画面にも出ないことを確かめられる）。
 */
export type Sample = {
  title: string;
  synopsis: string;
  dir: "vertical" | "horizontal";
  vis: "public" | "private";
  /** 頁の頭に刷るもの（なければ「第N日」） */
  heading?: "day" | "day_date" | "date" | "none";
  /** 日付と結びつけない作品（第N回）・書き終えた作品 */
  untied?: boolean;
  finished?: boolean;
  /** 何日前に始めたか */
  started: number;
  /** 楽しみにしている見本の人 */
  cheers: string[];
  parts: { day: number; text: string; held?: true }[];
};
export type Person = { id: string; handle: string; name: string; bio: string; works: Sample[] };

export const PEOPLE: Person[] = [
  {
    id: "seed-yoimachi",
    handle: "yoimachi",
    name: "宵町",
    bio: "夜の話を書いています。",
    works: [
      {
        title: "夜の停留所",
        untied: true,
        heading: "none",
        synopsis: "終バスのあとにだけ来るバスがある。乗れるのは、忘れ物をした人だけ。",
        dir: "vertical",
        vis: "public",
        started: 6,
        cheers: ["seed-haru", "seed-kumo"],
        parts: [
          {
            day: 1,
            text: "[見出し：二十五時四十分]\n終バスを逃したのは、その夜がはじめてではなかった。\n時刻表の｜硝子《ガラス》は曇っていて、指でこすると、二十三時十二分の下にもう一行、《《見たことのない》》数字があった。二十五時四十分。\n誰かの落書きだろうと思った。それでも私は、ベンチに腰をおろした。帰っても、することはなかったからだ。",
          },
          {
            day: 2,
            text: "[見出し：見たことのない数字]\n二十五時四十分ちょうどに、バスは来た。\n灯りの色が少しだけ古い。運転手は前を向いたまま「忘れ物ですか」と言った。\n「いえ、終バスを」と言いかけて、私は手袋が片方しかないことに気がついた。",
          },
          {
            day: 3,
            text: "[見出し：忘れ物]\n座席には先客が三人いた。\n傘を持たない老人。鍵の束を握った女の人。それから、名札だけを胸につけた小さな男の子。\n名札には何も書かれていなかった。「なまえを忘れたんだ」と、その子は言った。",
          },
          {
            day: 5,
            text: "[見出し：折り返し]\n最初の停留所は、雨の中にあった。\n老人は立ちあがり、傘立てに一本だけ残っていた黒い傘を抜いた。柄のところを親指でなでて、「これを借りたまま、返す相手が先に逝ってしまってね」と笑った。\n[改ページ]\n扉が閉まると、雨の音もいっしょに閉まった。",
          },
          { day: 6, text: "[見出し：朝]\n（まだ出していない日の下書き。ほかの人には見えない）", held: true },
        ],
      },
    ],
  },
  {
    id: "seed-haru",
    handle: "haru",
    name: "はる",
    bio: "朝に書くことが多いです。",
    works: [
      {
        title: "台所の窓",
        heading: "day_date",
        synopsis: "北向きの台所から見えるものだけで、一年を書いてみるエッセイ。",
        dir: "horizontal",
        vis: "public",
        started: 4,
        cheers: ["seed-kumo"],
        parts: [
          {
            day: 1,
            text: "うちの台所の窓は北を向いている。\n日が差さないかわりに、光がいつも同じ顔をしている。隣の家の壁と、電線が二本と、空が少し。書けることはそれだけしかないので、それだけを書いてみようと思う。",
          },
          {
            day: 2,
            text: "電線に鳥が来た。\n名前を調べようとして、やめた。今日のところは「灰色で、首をかしげるのが上手な鳥」でいい。湯が沸くまでの三分間、鳥は三回首をかしげて、三回とも私のほうを見なかった。",
          },
          {
            day: 4,
            text: "隣の壁に、はしごが立てかけられていた。\n塗り替えるのだという。十年見てきたしみが、来週にはなくなる。犬の横顔に似ていると、ずっと思っていた。誰にも言ったことはなかった。",
          },
        ],
      },
      {
        title: "だれにも見せない話",
        synopsis: "",
        dir: "vertical",
        vis: "private",
        started: 10,
        cheers: [],
        parts: [{ day: 1, text: "（非公開の作品。ほかの人には、あることも分からない）" }],
      },
    ],
  },
  {
    id: "seed-kumo",
    handle: "kumo_no_ue",
    name: "くもの上",
    bio: "",
    works: [
      {
        title: "郵便飛行船ツバメ号",
        untied: true,
        finished: true,
        synopsis: "雲の上の町へ手紙を届ける、見習い配達員ナギの一年。",
        dir: "vertical",
        vis: "public",
        started: 2,
        cheers: [],
        parts: [
          {
            day: 1,
            text: "見習いの朝は、雲を｜掃《は》くことから始まる。\n甲板にたまった夜の雲を、竹ぼうきで空へ返す。強く掃くと雨になるから、そっとやれ、と船長は言った。\nナギは一度だけ強く掃いた。下の町の誰かが、傘をひらくのが見えた。",
          },
          {
            day: 2,
            text: "最初の配達先は、住所のない家だった。\n封筒には「いちばん高い煙突の、となり」とだけある。「煙突のほうが動いたらどうするんです」とナギが聞くと、船長は地図をたたんだ。「だから、毎朝見て行くんだ」",
          },
        ],
      },
    ],
  },
];
