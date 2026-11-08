import type { ComponentType } from "react";

import { GitHub, LinkedIn } from "@/components/brands";
import { Property } from "@/components/common/document";

/**
 * A link to where the applicant's work is: its label in the rail, where it goes, what it shows
 * (the handle, or the site's address without its scheme), and its icon (a lucide icon, or a
 * brand's mark for GitHub and LinkedIn).
 */
export type WorkLink = {
	label: string;
	href: string;
	text: string;
	icon: ComponentType<{ className?: string }>;
};

/** A GitHub, from its handle. */
export function githubLink(handle: string): WorkLink {
	return {
		label: "GitHub",
		href: `https://github.com/${handle}`,
		text: handle,
		icon: GitHub,
	};
}

/** A LinkedIn, from its handle. */
export function linkedinLink(handle: string): WorkLink {
	return {
		label: "LinkedIn",
		href: `https://www.linkedin.com/in/${handle}`,
		text: handle,
		icon: GreyLinkedIn,
	};
}

/** LinkedIn's mark in the text colour, greyed like the other links' icons, not in its blue. */
function GreyLinkedIn({ className }: { className?: string }) {
	return <LinkedIn className={className} mono />;
}

/**
 * A link under its label, opening in a new tab: its icon, then its handle or address, filled on
 * hover as a property's value is.
 */
export function LinkProperty({ link }: { link: WorkLink }) {
	const Icon = link.icon;
	return (
		<Property label={link.label}>
			<a
				href={link.href}
				target="_blank"
				rel="noopener"
				title={link.href}
				data-track="contact-applicant"
				className="flex h-7 w-fit max-w-full items-center gap-2 rounded-pill px-2 text-body-md text-ink transition-colors hover:bg-ghost-hover"
			>
				<Icon className="size-3.5 shrink-0 text-mute" />
				<bdi dir="ltr" className="min-w-0 truncate">
					{link.text}
				</bdi>
			</a>
		</Property>
	);
}
