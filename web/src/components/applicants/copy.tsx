"use client";

import { Copy, CopyCheck, Mail, Phone } from "lucide-react";
import { useTranslations } from "next-intl";

import { useCopy } from "@/hooks/copy";

/** What a copied contact is, which picks its icon. */
export type ContactKind = "email" | "phone";

/**
 * One way to reach the applicant, their email or phone, shown as it is, in full: never cut
 * short, a value too long for the card wraps. A click copies it to the clipboard instead of
 * opening a mail or phone app. It is not underlined, as it is not a link: hovered (or focused),
 * it fills like a ghost button and shows a copy icon after the value, which turns into a copy
 * with a check for a moment once it is copied (useCopy); its tooltip and screen readers say so.
 */
export function CopyContact({ kind, value }: { kind: ContactKind; value: string }) {
	const t = useTranslations("applicants");
	const { copied, copy } = useCopy();
	const hint = t(copied ? "copied" : "copy");
	return (
		<li>
			<button
				type="button"
				title={hint}
				aria-label={`${value}, ${hint}`}
				data-track="copy-applicant-contact"
				onClick={() => copy(value)}
				className="group flex max-w-full items-center gap-2 rounded-sm px-2 py-1 text-body-md text-ink transition-colors hover:bg-hairline-soft focus-visible:outline-2 focus-visible:outline-link"
			>
				<ContactIcon kind={kind} />
				<bdi className="min-w-0 break-all text-start">{value}</bdi>
				<CopyIcon copied={copied} />
			</button>
		</li>
	);
}

function ContactIcon({ kind }: { kind: ContactKind }) {
	if (kind === "email") return <Mail className="size-4 shrink-0 text-mute" />;
	return <Phone className="size-4 shrink-0 text-mute" />;
}

/**
 * The copy icon after the value: shown while the contact is hovered or focused, and as a
 * copy with a check, whatever the pointer does, for a moment once it is copied.
 */
function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <CopyCheck className="size-3.5 shrink-0 text-mute" />;
	return (
		<Copy className="size-3.5 shrink-0 text-mute opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
	);
}
