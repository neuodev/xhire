import type { ReactNode } from "react";
import { Button as EmailButton, Section } from "react-email";

/** Props of {@link Button}. */
type ButtonProps = { href: string; children: ReactNode };

/**
 * DESIGN.md's large primary pill, in our colors. Emails cannot size a link by its line height, so
 * 8px of padding around the 16px line gives its 32px.
 */
export function Button({ href, children }: ButtonProps) {
	return (
		<Section className="mt-6">
			<EmailButton
				href={href}
				className="rounded-pill bg-primary px-3 py-2 font-sans text-button text-on-primary"
			>
				{children}
			</EmailButton>
		</Section>
	);
}
