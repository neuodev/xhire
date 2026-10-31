"use client";

import { DirectionProvider } from "@base-ui/react/direction-provider";
import { NextIntlClientProvider, useTimeZone } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

/**
 * Part of a page that is always in English, whatever the page's language: its copy read from
 * en.json, laid out left to right, numbers and dates formatted as English. Wrap it around what
 * should not follow the page, e.g. the development inspector (dev/inspector.tsx):
 *
 *   <English>
 *     <Window />    ← useTranslations reads en.json, in a left-to-right box
 *   </English>
 */

/** The English copy, all of en.json. */
type Messages = Awaited<ReturnType<typeof englishMessages>>;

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
 * layout of its own, `display: contents`). Nothing shows until en.json is there.
 */
export function English({ children }: { children: ReactNode }) {
	const messages = useEnglishMessages();
	const timeZone = useTimeZone();
	if (messages === null) return null;
	return (
		<NextIntlClientProvider locale="en" timeZone={timeZone} messages={messages}>
			<DirectionProvider direction="ltr">
				<div dir="ltr" lang="en" className="contents">
					{children}
				</div>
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
