import en from "@/messages/en.json";
import viJson from "@/messages/vi.json";
import type { Locale } from "./locale";

// The message catalogs, for server components. Locale names and helpers live in lib/locale.ts (no catalogs, safe
// for the client bundle) and are re-exported here.
export { defaultLocale, hasLocale, intlLocale, locales, pick, type Bi, type Locale } from "./locale";

export type Dict = typeof en;

// Typing vi against en's shape makes a missing key a compile error.
const vi: Dict = viJson;
const dicts: Record<Locale, Dict> = { en, vi };

export function getDict(locale: Locale): Dict {
  return dicts[locale];
}
