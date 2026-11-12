"use client";

/**
 * An applicant's email or phone as a property's value in their page's rail, copied by a click.
 */

import { Copy, CopyCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { useCopy } from "@/hooks/copy";

/**
 * One way to reach the applicant, their email or phone, shown as it is: a click copies it to the
 * clipboard instead of opening a mail or phone app. Drawn as a property's value (Linear's 28px
 * property chip, inset 8px as a select's value, common/document.tsx), cut with an ellipsis when
 * the rail is too narrow, its whole value in its tooltip. It is not underlined, as it is not a
 * link: hovered (or focused), it fills like a ghost button and shows a copy icon after the value,
 * which turns into a copy with a check for a moment once it is copied (useCopy); its tooltip and
 * screen readers say so.
 *   galal@example.com  ⧉  (hovered)  →  galal@example.com  ✓⧉  (copied)
 */
export function CopyContact({ value }: { value: string }) {
	const t = useTranslations("applicants");
	const { copied, copy } = useCopy();

	/** What a click does, or has just done: "Copy", "Copied". */
	const hint = t(copied ? "copied" : "copy");
	return (
		<button
			type="button"
			title={`${value} · ${hint}`}
			aria-label={`${value}, ${hint}`}
			data-track="copy-applicant-contact"
			onClick={() => copy(value)}
			className="group flex h-7 w-fit max-w-full items-center gap-1.5 rounded-pill px-2 text-body-md text-ink transition-colors hover:bg-ghost-hover focus-visible:outline-2 focus-visible:outline-link"
		>
			<bdi className="min-w-0 truncate">{value}</bdi>
			<CopyIcon copied={copied} />
		</button>
	);
}

/**
 * The copy icon after the value: shown while the contact is hovered or focused, and as a
 * copy with a check, whatever the pointer does, for a moment once it is copied.
 */
function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <CopyCheck className="size-3.5 shrink-0 text-mute" aria-hidden />;
	return (
		<Copy
			aria-hidden
			className="size-3.5 shrink-0 text-mute opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
		/>
	);
}
