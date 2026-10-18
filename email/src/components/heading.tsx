import type { Locale, Localized } from "@xhire/common";
import { cva } from "class-variance-authority";
import type { ReactNode } from "react";
import { Heading as EmailHeading } from "react-email";

/**
 * DESIGN.md's `heading-md`, with its tracking per language. Web scopes the tracking with
 * `:lang(en)`, which emails cannot use: React Email inlines every class as a `style`, so the
 * language is picked here instead.
 */
const headingVariants = cva("mx-0 mt-0 mb-3 font-sans text-heading-md text-ink", {
	variants: {
		locale: {
			/** Untracked, since letter-spacing pulls Arabic's joined letters apart. */
			ar: "tracking-normal",
			/** `heading-md`'s -0.4px. */
			en: "tracking-heading-md",
		} satisfies Localized<string>,
	},
});

/** Props of {@link Heading}. */
type HeadingProps = { locale: Locale; children: ReactNode };

/** An email's title. */
export function Heading({ locale, children }: HeadingProps) {
	return <EmailHeading className={headingVariants({ locale })}>{children}</EmailHeading>;
}
