"use client";

/** ファイルを渡す。端末によってやり方が違うので、まとめておく */
export type Outcome = "saved" | "cancelled" | "failed";
type Saver = (name: string, blob: Blob) => Promise<Outcome>;

let saver: Saver | null = null;
/** 置かれた場所に決まった渡し方があるとき（お試し版）に差しかえる */
export const setSaver = (f: Saver) => {
  saver = f;
};

/** 押した操作の中で、待たずに呼ぶ（iOS は、間があくと共有の画面を出せない） */
export async function saveFile(name: string, data: string | Uint8Array, type: string): Promise<Outcome> {
  const blob = new Blob([data as BlobPart], { type: typeof data === "string" ? `${type};charset=utf-8` : type });
  if (saver) return saver(name, blob);
  // スマホ・タブレットでは共有の画面から「ファイルに保存」や送り先を選べる
  const file = new File([blob], name, { type });
  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "saved";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return "saved";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.readOnly = true;
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.append(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** ファイル名に使えない文字を除く */
export const fileName = (s: string) => s.replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, "_").slice(0, 60) || "無題";
