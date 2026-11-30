// Locale names and helpers with no message catalog behind them. Client components and lib/format.ts import from
// here: lib/i18n.ts pulls in both catalogs (121 KB), which every page's client bundle carried although client
// components get their labels as props.

export const locales = ["vi", "en"] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "vi";

export function hasLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/** A value with both languages, e.g. series names defined in config. */
export type Bi = { en: string; vi: string };

export function pick(text: Bi, locale: Locale): string {
  return text[locale];
}

export function intlLocale(locale: Locale): string {
  return locale === "vi" ? "vi-VN" : "en-US";
}
