import { DirectionProvider } from "@base-ui/react/direction-provider";
import type { Preview } from "@storybook/nextjs-vite";
import { Geist_Mono, Rubik } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { type ReactNode, useEffect } from "react";

import { direction, type Locale, locales, toLocale } from "@/i18n/config";
import { paneSizes } from "@/panes/config";
import { PreferencesProvider } from "@/preferences/switch";
import { type Theme, themes, toTheme } from "@/theme/config";
import ar from "../messages/ar.json";
import en from "../messages/en.json";

import "@/app/globals.css";

/** The app's fonts, as its root layout (app/layout.tsx) loads them. */
const rubik = Rubik({ subsets: ["latin", "arabic"], variable: "--font-rubik" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

/** Each language's copy, by the language. */
const MESSAGES_BY_LOCALE = { ar, en };

/**
 * A cookie's value in this browser, as the root layout reads one on the server; undefined when it
 * has none:
 *   "theme=dark; call-height=300", "call-height" → "300";  "files-width" → undefined
 */
function readCookie(name: string): string | undefined {
	const pair = document.cookie
		.split("; ")
		.map((entry) => entry.split("="))
		.find(([key]) => key === name);
	if (pair === undefined) return undefined;
	const [, value] = pair;
	return value;
}

/**
 * What the root layout gives every page, for a story: its language, direction, theme and fonts
 * on <html>, its copy, and its language and theme switches (preferences/switch.tsx). Language and theme come from the toolbar at the top of Storybook.
 */
function Frame({ locale, theme, children }: { locale: Locale; theme: Theme; children: ReactNode }) {
	const dir = direction(locale);

	/**
	 * Sets on <html> what the app's server renders there, as Storybook owns that page: its language,
	 * direction, theme and fonts, and each resizable pane's size as its CSS variable, from the
	 * cookies its edge keeps as it is dragged (panes/config.ts), so a pane starts at its size and
	 * one dragged stays so on the next story.
	 *   no cookies → --files-width: 320px, --call-height: 224px, …
	 */
	useEffect(() => {
		const html = document.documentElement;
		html.lang = locale;
		html.dir = dir;
		html.dataset.theme = theme;
		html.classList.add(rubik.variable, geistMono.variable);
		const sizes = paneSizes(readCookie);
		for (const [variable, size] of Object.entries(sizes)) html.style.setProperty(variable, size);
	}, [locale, dir, theme]);

	return (
		<DirectionProvider direction={dir}>
			<NextIntlClientProvider
				locale={locale}
				messages={MESSAGES_BY_LOCALE[locale]}
				timeZone="Africa/Cairo"
			>
				<PreferencesProvider>
					<div className="min-h-dvh bg-canvas font-sans text-ink antialiased">{children}</div>
				</PreferencesProvider>
			</NextIntlClientProvider>
		</DirectionProvider>
	);
}

/** Every story in the frame, full width, with the toolbar's language and theme. */
const preview: Preview = {
	parameters: { layout: "fullscreen" },
	initialGlobals: { locale: "ar", theme: "dark" },
	globalTypes: {
		locale: {
			description: "Language",
			toolbar: { title: "Language", icon: "globe", items: [...locales], dynamicTitle: true },
		},
		theme: {
			description: "Theme",
			toolbar: { title: "Theme", icon: "contrast", items: [...themes], dynamicTitle: true },
		},
	},
	decorators: [
		(Story, context) => (
			<Frame
				locale={toLocale(String(context.globals.locale))}
				theme={toTheme(String(context.globals.theme))}
			>
				<Story />
			</Frame>
		),
	],
};

export default preview;
