import type { Locale, Localized } from "@xhire/common";
import type { ReactNode } from "react";
import { Heading as EmailHeading } from "react-email";

/** DESIGN.md's `heading-md`. */
const HEADING = "mx-0 mt-0 mb-3 font-sans text-heading-md text-ink";

/** Tracked in English only, since tracking pulls Arabic's joined letters apart. */
const CLASSES: Localized<string> = { ar: HEADING, en: `${HEADING} tracking-heading-md` };

/** Props of {@link Heading}. */
type HeadingProps = { locale: Locale; children: ReactNode };

/** An email's title. */
export function Heading({ locale, children }: HeadingProps) {
	return <EmailHeading className={CLASSES[locale]}>{children}</EmailHeading>;
}
