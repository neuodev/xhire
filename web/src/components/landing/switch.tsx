"use client";

import { useFormStatus } from "react-dom";

import { Button } from "@/components/common/button";
import type { Locale } from "@/i18n/config";

/**
 * The landing page's ar/en button, switching to `next`: a form posting to `action` (setLocale,
 * bound to `next`), so it works before hydration and without JavaScript. Once the page runs, the
 * button spins while the switch is under way, until the page is back in `next`. `label` names the
 * switch in full for screen readers.
 *
 *   on the Arabic page → [en], spinning until the page is in English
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
	return (
		<form action={action}>
			<Submit next={next} label={label} />
		</form>
	);
}

/** The form's button, busy while it posts. */
function Submit({ next, label }: { next: Locale; label: string }) {
	const { pending } = useFormStatus();
	return (
		<Button
			type="submit"
			variant="ghost"
			track="switch-language"
			aria-label={label}
			busy={pending}
			className="font-mono"
		>
			{next}
		</Button>
	);
}
