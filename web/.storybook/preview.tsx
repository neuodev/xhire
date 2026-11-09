import { DirectionProvider } from "@base-ui/react/direction-provider";
import type { Preview } from "@storybook/nextjs-vite";
import { Geist_Mono, Rubik } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { type ReactNode, useEffect } from "react";

import { direction, type Locale, locales, toLocale } from "@/i18n/config";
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
 * What the root layout gives every page, for a story: its language, direction, theme and fonts
 * on <html>, and its copy. Language and theme come from the toolbar at the top of Storybook.
 */
function Frame({ locale, theme, children }: { locale: Locale; theme: Theme; children: ReactNode }) {
	const dir = direction(locale);

	/** Sets on <html> what the app's server renders there, as Storybook owns that page. */
	useEffect(() => {
		const html = document.documentElement;
		html.lang = locale;
		html.dir = dir;
		html.dataset.theme = theme;
		html.classList.add(rubik.variable, geistMono.variable);
	}, [locale, dir, theme]);

	return (
		<DirectionProvider direction={dir}>
			<NextIntlClientProvider
				locale={locale}
				messages={MESSAGES_BY_LOCALE[locale]}
				timeZone="Africa/Cairo"
			>
				<div className="min-h-dvh bg-canvas font-sans text-ink antialiased">{children}</div>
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
