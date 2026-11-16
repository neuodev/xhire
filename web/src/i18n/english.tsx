"use client";

import { DirectionProvider } from "@base-ui/react/direction-provider";
import { NextIntlClientProvider, useTimeZone, useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

/**
 * Part of a page that is always in English, whatever the page's language: its copy read from
 * en.json, laid out left to right, numbers and dates formatted as English. Wrap it around what
 * should not follow the page, e.g. the development inspector (dev/inspector.tsx):
 *
 *   <English>
 *     <Window />    ← useTranslations reads en.json, in a left-to-right box
 *   </English>
 *
 * A string that should stay in the page's language inside it reads usePageTranslations instead.
 */

/** The English copy, all of en.json. */
type Messages = Awaited<ReturnType<typeof englishMessages>>;

/** A translator of all the copy. */
type Translator = ReturnType<typeof useTranslations>;

/** The page's translator, inside English; null outside it. */
const PageTranslations = createContext<Translator | null>(null);

/**
 * The page's copy, even inside English, for a string that should not follow it:
 *   Arabic page, inside English: page("job.form.seniorities.mid") → the Arabic for "Mid-level"
 */
export function usePageTranslations(): Translator {
	const current = useTranslations();
	return useContext(PageTranslations) ?? current;
}

/**
 * en.json, imported when it is first needed, so a page that never shows English keeps it out of
 * its bundle; the import is cached, so each later call resolves at once.
 */
async function englishMessages() {
	return (await import("../../messages/en.json")).default;
}

/**
 * Its children in English, left to right: for next-intl (the copy and formats), for Base UI's
 * components (their direction), and for the browser (`dir` and `lang` on a box that adds no
 * layout of its own, `display: contents`). It keeps the page's translator for usePageTranslations.
 * Nothing shows until en.json is there.
 */
export function English({ children }: { children: ReactNode }) {
	const messages = useEnglishMessages();
	const timeZone = useTimeZone();
	const page = usePageTranslations();
	if (messages === null) return null;
	return (
		<NextIntlClientProvider locale="en" timeZone={timeZone} messages={messages}>
			<DirectionProvider direction="ltr">
				<PageTranslations.Provider value={page}>
					<div dir="ltr" lang="en" className="contents">
						{children}
					</div>
				</PageTranslations.Provider>
			</DirectionProvider>
		</NextIntlClientProvider>
	);
}

/** en.json once it is imported, null until then. */
function useEnglishMessages(): Messages | null {
	const [messages, setMessages] = useState<Messages | null>(null);
	useEffect(() => {
		englishMessages().then(setMessages);
	}, []);
	return messages;
}
