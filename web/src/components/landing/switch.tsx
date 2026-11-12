"use client";

import type { FormEvent } from "react";

import { Button } from "@/components/common/button";
import type { Locale } from "@/i18n/config";
import { usePreferences } from "@/preferences/switch";

/**
 * The landing page's ar/en button, switching to `next`: a form posting to `action` (setLocale,
 * bound to `next`), so it works before hydration and without JavaScript; once the page runs, its
 * submit switches as the rest of the app does instead (preferences/switch.tsx), its notice up until
 * the page comes back in `next`. `label` names the switch in full for screen readers.
 *
 *   on the Arabic page → [en], "Switching to English…" until the page is in English
 */
export function LanguageButton({
	next,
	label,
	action,
}: {
	next: Locale;
	label: string;
	action: () => Promise<void>;
}) {
	const { switchLocale } = usePreferences();

	/** Switches in the page, rather than posting the form. */
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		switchLocale(next);
	}

	return (
		<form action={action} onSubmit={submit}>
			<Button
				type="submit"
				variant="ghost"
				track="switch-language"
				aria-label={label}
				className="font-mono"
			>
				{next}
			</Button>
		</form>
	);
}
