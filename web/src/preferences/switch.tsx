"use client";

/**
 * Switching the page's language and theme, wherever it is asked for: the landing page's ar/en
 * button, the command palette and the settings page (PreferencesProvider, usePreferences). Both
 * are kept in cookies by server actions (i18n/actions.ts, theme/actions.ts), whose answer is the
 * page re-rendered, which takes a moment.
 *
 * - The theme shows at once: it is only <html>'s data-theme (globals.css), so it is set there as it
 *   is picked, and its cookie saved after.
 * - The language cannot: its copy comes from the server. Until the page comes back in it, a notice
 *   says so (Switching, DESIGN.md §11's shimmer), wherever it was asked for, the palette closed
 *   by then included.
 *
 *   pick "Dark"    → the page dark at once, the cookie saved behind it
 *   pick "English" → "جارٍ التبديل إلى English…" until the page comes back in English
 */

import { useTranslations } from "next-intl";
import { createContext, type ReactNode, use, useState, useTransition } from "react";

import { Shimmer } from "@/components/common/shimmer";
import { setLocale } from "@/i18n/actions";
import type { Locale } from "@/i18n/config";
import { setTheme } from "@/theme/actions";
import type { Theme } from "@/theme/config";

/** What the page's preferences can be switched with. */
type Preferences = {
	/** Switches the page's language, the notice up until it comes back in it. */
	switchLocale(locale: Locale): void;
	/** Switches the page's theme, at once. */
	switchTheme(theme: Theme): void;
};

/** The page's switches; null outside PreferencesProvider. */
const PreferencesContext = createContext<Preferences | null>(null);

/**
 * The page's switches. Throws outside PreferencesProvider, which the root layout puts around every
 * page (and Storybook's preview around every story).
 */
export function usePreferences(): Preferences {
	const preferences = use(PreferencesContext);
	if (preferences === null) throw new Error("usePreferences() must be inside PreferencesProvider");
	return preferences;
}

/** Gives every page its switches, and the notice while a language switch is under way. */
export function PreferencesProvider({ children }: { children: ReactNode }) {
	const [switching, startSwitching] = useTransition();
	const [target, setTarget] = useState<Locale | null>(null);

	/**
	 * The language switch, in a transition that lasts until the page comes back in the new language:
	 * the server action's answer is that page.
	 */
	function switchLocale(locale: Locale) {
		setTarget(locale);
		startSwitching(() => setLocale(locale));
	}

	/** The theme, on <html> at once, then kept in its cookie. */
	function switchTheme(theme: Theme) {
		document.documentElement.dataset.theme = theme;
		void setTheme(theme);
	}

	return (
		<PreferencesContext value={{ switchLocale, switchTheme }}>
			{children}
			<Switching target={readShown(switching, target)} />
		</PreferencesContext>
	);
}

/** The language the notice names while a switch to it is under way; null otherwise. */
function readShown(switching: boolean, target: Locale | null): Locale | null {
	if (!switching) return null;
	return target;
}

/**
 * That the page is switching to `target`, at the foot of the screen, over everything, its verb
 * shimmering; nothing while no switch is under way. The language is named in itself (English,
 * العربية), as the settings name it.
 */
export function Switching({ target }: { target: Locale | null }) {
	const t = useTranslations("settings");
	if (target === null) return null;
	return (
		<div
			role="status"
			className="pointer-events-none fixed inset-x-0 bottom-6 z-[100] flex justify-center"
		>
			<span className="rounded-pill border border-hairline bg-canvas-elevated px-4 py-2 shadow-float">
				<Shimmer className="text-body-sm">
					{t("switching", { language: t(`locales.${target}`) })}
				</Shimmer>
			</span>
		</div>
	);
}
