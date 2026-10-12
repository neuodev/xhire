/**
 * The platform's colour theme: the system's (light or dark, following the device), or one
 * fixed. Like the locale, the choice lives in a cookie so the server renders the right theme on
 * the first byte, with no flash before hydration.
 */
export const themes = ["system", "light", "dark"] as const;

export type Theme = (typeof themes)[number];

export const THEME_COOKIE = "theme";

export function isTheme(value: unknown): value is Theme {
	return themes.some((theme) => theme === value);
}

/** The theme a cookie holds, or the system's when it holds none or something else. */
export function toTheme(value: string | undefined): Theme {
	if (isTheme(value)) return value;
	return "system";
}
