import type { ReactNode } from "react";
import { Button as EmailButton, Section } from "react-email";

/** Props of {@link Button}. */
type ButtonProps = { href: string; children: ReactNode };

/**
 * DESIGN.md's `button-primary` pill. Emails cannot size a link by its line height, so 12px of
 * padding around the 20px line gives web's 44px.
 */
export function Button({ href, children }: ButtonProps) {
	return (
		<Section className="mt-6">
			<EmailButton
				href={href}
				className="rounded-pill bg-primary px-3.5 py-3 font-sans text-button-lg text-on-primary"
			>
				{children}
			</EmailButton>
		</Section>
	);
}
