/** お試し版には本物の鍵（Face ID・指紋）がないので、押せばそのまま通ったことにする */
import { api } from "../../../web/lib/api";
import type { KeyResult } from "../../../web/lib/keys";

export type { KeyFailure, KeyResult } from "../../../web/lib/keys";
export const KEY_MESSAGE = {
  cancelled: "取りやめました。",
  unsupported: "使えません。",
  exists: "この端末は、もう登録してあります。",
  unknown: "鍵がありません。",
  stale: "もう一度確かめてください。",
  failed: "うまくいきませんでした。もう一度お試しください。",
};
export const canUseKeys = () => true;
const ask = async (path: string): Promise<KeyResult> => {
  try {
    await api("POST", path, {});
    return "ok";
  } catch {
    return "failed";
  }
};
export const createKey = () => ask("/api/auth/demo/create-key");
export const openWithKey = () => ask("/api/auth/demo/open");
