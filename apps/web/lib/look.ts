/**
 * 見た目の組み合わせ（色・飾り・文字・見出し・並べ方・下のタブ）。
 * html に data-* を付け、looks.css で変数と部品の形を差し替える。この端末にだけ覚える。
 * 書く欄の書体はここでは変えない（Web フォントにすると入力が遅れるため。lib/view.ts）。
 */

/** 「見た目を試す」を使えるようにするか。false のあいだは、ボタンも、端末に覚えた見た目も効かず、いつも DEFAULT_LOOK */
export const LOOK_LAB: boolean = false;

type Option = { id: string; label: string; note?: string; dots?: readonly string[]; google?: string };

export const LOOKS = {
  palette: {
    label: "色",
    options: [
      { id: "indigo", label: "藍", dots: ["#3b5b92", "#c08a3e", "#f6f7fb"] },
      { id: "forest", label: "森", dots: ["#456a58", "#c18b4f", "#f8f9f6"] },
      { id: "sepia", label: "珈琲", dots: ["#8a5a3c", "#b7883f", "#f7f2ea"] },
      { id: "sakura", label: "桜", dots: ["#b04a63", "#d29a55", "#fdf7f8"] },
      { id: "mint", label: "青磁", dots: ["#1f7770", "#d0954a", "#f4faf9"] },
      { id: "mono", label: "白黒", dots: ["#222222", "#8c8c8c", "#f6f6f5"] },
      { id: "night", label: "夜", dots: ["#7fb59a", "#d3a463", "#121715"] },
      { id: "kinari", label: "生成りと朱", note: "前の色", dots: ["#26231f", "#c0462c", "#f5f1e8"] },
    ],
  },
  style: {
    label: "飾り（ボタン・囲み・線）",
    options: [
      { id: "classic", label: "凝った", note: "金の細い枠" },
      { id: "flat", label: "すっきり", note: "影も枠もなし" },
      { id: "soft", label: "まるっこい", note: "角丸と影" },
      { id: "bold", label: "くっきり", note: "太い線" },
      { id: "sumi", label: "紙と墨", note: "前の形" },
    ],
  },
  font: {
    label: "文字",
    options: [
      { id: "klee", label: "手書き風" },
      { id: "kaku", label: "角ゴシック" },
      { id: "maru", label: "丸ゴシック", google: "Zen+Maru+Gothic:wght@400;700" },
      { id: "mincho", label: "明朝" },
      { id: "dot", label: "ドット", google: "DotGothic16" },
      { id: "system", label: "端末の文字" },
      { id: "mix", label: "ゴシックと明朝", note: "前の文字" },
    ],
  },
  heading: {
    label: "見出しの飾り",
    options: [
      { id: "double", label: "二重線と花" },
      { id: "line", label: "下線" },
      { id: "bar", label: "左に帯" },
      { id: "tag", label: "札" },
      { id: "plain", label: "なし", note: "前の形" },
    ],
  },
  align: {
    label: "見出しの置き場所",
    options: [
      { id: "left", label: "左" },
      { id: "center", label: "まんなか" },
    ],
  },
  shelf: {
    label: "本の並べ方",
    options: [
      { id: "list", label: "一覧" },
      { id: "card", label: "札を並べる" },
      { id: "grid", label: "表紙を並べる" },
      { id: "spine", label: "背表紙の棚" },
    ],
  },
  tabs: {
    label: "下のタブ",
    options: [
      { id: "bar", label: "帯" },
      { id: "float", label: "浮いた帯" },
      { id: "text", label: "文字だけ" },
      { id: "pen", label: "帯と「書く」の丸ボタン" },
    ],
  },
} as const satisfies Record<string, { label: string; options: readonly Option[] }>;

export type LookKey = keyof typeof LOOKS;
export type Look = Record<LookKey, string>;
export const LOOK_KEYS = Object.keys(LOOKS) as LookKey[];

export const DEFAULT_LOOK: Look = { palette: "sepia", style: "classic", font: "mincho", heading: "double", align: "center", shelf: "grid", tabs: "bar" };

export const PRESETS: readonly { label: string; look: Look }[] = [
  { label: "喫茶店（標準）", look: DEFAULT_LOOK },
  { label: "藍", look: { palette: "indigo", style: "classic", font: "klee", heading: "double", align: "left", shelf: "list", tabs: "bar" } },
  { label: "森の図書室", look: { palette: "forest", style: "soft", font: "klee", heading: "bar", align: "left", shelf: "spine", tabs: "float" } },
  { label: "春", look: { palette: "sakura", style: "soft", font: "maru", heading: "tag", align: "left", shelf: "card", tabs: "float" } },
  { label: "夜の書斎", look: { palette: "night", style: "classic", font: "mincho", heading: "double", align: "center", shelf: "spine", tabs: "text" } },
  { label: "原稿用紙", look: { palette: "mint", style: "bold", font: "kaku", heading: "line", align: "left", shelf: "card", tabs: "pen" } },
  { label: "余白", look: { palette: "mono", style: "flat", font: "kaku", heading: "plain", align: "left", shelf: "grid", tabs: "text" } },
  { label: "紙と墨（前の見た目）", look: { palette: "kinari", style: "sumi", font: "mix", heading: "plain", align: "left", shelf: "list", tabs: "bar" } },
];

const KEY = "365notes:look";
const options = (k: LookKey): readonly Option[] => LOOKS[k].options;

export function loadLook(): Look {
  const look = { ...DEFAULT_LOOK };
  if (!LOOK_LAB) return look;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const k of LOOK_KEYS) if (options(k).some((o) => o.id === saved?.[k])) look[k] = saved[k];
  } catch {
    // 読めないときは標準で始める
  }
  return look;
}

export function saveLook(look: Look) {
  try {
    localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    // 残せなくても、試すことはできる
  }
}

export function applyLook(look: Look) {
  const html = document.documentElement;
  for (const k of LOOK_KEYS) html.dataset[k] = look[k];
  loadFont(look.font);
  const paper = getComputedStyle(html).getPropertyValue("--paper").trim();
  if (paper) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", paper);
}

/** 試すためだけの書体は、選ばれたときに読み込む */
function loadFont(id: string) {
  const google = options("font").find((o) => o.id === id)?.google;
  if (!google || document.getElementById(`look-font-${id}`)) return;
  const link = document.createElement("link");
  link.id = `look-font-${id}`;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${google}&display=swap`;
  document.head.appendChild(link);
}

export function randomLook(): Look {
  const look = { ...DEFAULT_LOOK };
  for (const k of LOOK_KEYS) look[k] = options(k)[Math.floor(Math.random() * options(k).length)].id;
  return look;
}

export const sameLook = (a: Look, b: Look) => LOOK_KEYS.every((k) => a[k] === b[k]);
export const lookName = (look: Look) => LOOK_KEYS.map((k) => options(k).find((o) => o.id === look[k])?.label).join(" ／ ");

/** html に最初から付けておく標準 */
export const lookAttributes = (look: Look) => Object.fromEntries(LOOK_KEYS.map((k) => [`data-${k}`, look[k]]));

/** 覚えた見た目を、最初の描画の前に当てる（ちらつき防止） */
export const EARLY_LOOK = `try{var d=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)})||"{}"),h=document.documentElement;${JSON.stringify(LOOK_KEYS)}.forEach(function(k){if(typeof d[k]==="string")h.dataset[k]=d[k]})}catch(e){}`;
