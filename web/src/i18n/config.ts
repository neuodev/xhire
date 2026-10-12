/** Arabic first: most of our recruiters and candidates are Arabic speakers. */
export const locales = ["ar", "en"] as const;
export const defaultLocale: Locale = "ar";

export type Locale = (typeof locales)[number];

/**
 * URLs carry no locale. The choice lives in this cookie so the server can render the right
 * language (and `dir`) on the first byte; localStorage is invisible to the server and would
 * flash the wrong language before hydration.
 */
export const LOCALE_COOKIE = "locale";

export function isLocale(value: unknown): value is Locale {
	return locales.includes(value as Locale);
}

/**
 * next-intl's locale as ours. It only ever holds one of ours (see request.ts); the default is
 * for the type.
 */
export function toLocale(value: string): Locale {
	return isLocale(value) ? value : defaultLocale;
}

/**
 * Arabic renders right-to-left. Layout must use logical Tailwind utilities (`ms-*`, `me-*`,
 * `ps-*`, `pe-*`, `start-*`, `end-*`) rather than `ml-*`/`mr-*`, so one stylesheet serves both.
 */
export function direction(locale: Locale): "rtl" | "ltr" {
	return locale === "ar" ? "rtl" : "ltr";
}
