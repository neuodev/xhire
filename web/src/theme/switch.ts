import { setTheme } from "@/theme/actions";
import type { Theme } from "@/theme/config";

/**
 * Switches the page's theme where it is asked for (the settings page's select, the command
 * palette): on <html> at once, as the theme is only its data-theme (globals.css), then kept in
 * its cookie by the server action (theme/actions.ts), whose re-rendered page comes back the same.
 * The promise is the save's, for its caller's spinner.
 *   switchTheme("dark") → the page dark now; the cookie saved when it resolves
 */
export function switchTheme(theme: Theme): Promise<void> {
	document.documentElement.dataset.theme = theme;
	return setTheme(theme);
}
