/** next/navigation の代わり（お試し版） */
import { match, navigate, replace, usePath } from "./router";

export function usePathname() {
  return usePath();
}
export function useParams<T extends Record<string, string>>(): T {
  return match(usePath()).params as T;
}
export function useRouter() {
  return { push: navigate, replace, back: () => history.back(), refresh: () => {}, prefetch: () => {} };
}
export function useSearchParams() {
  return new URLSearchParams();
}
