import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";

import { DISCOUNT_LABEL } from "@/components/landing/prices";

/** The small blue tags the page repeats, each drawn in one place. */

/** A job that is taking applicants. */
export function Open() {
	const t = useTranslations("journey.job");
	return (
		<span className="rounded-pill bg-link-soft px-2.5 py-0.5 text-body-sm text-link">
			{t("open")}
		</span>
	);
}

/** The waitlist discount, as "-20%": blue on the page, white on a dark button. */
export function Discount({ inverted = false }: { inverted?: boolean }) {
	return (
		<span
			dir="ltr"
			className={cx(
				"rounded-pill px-2 py-0.5 font-mono text-body-sm",
				inverted ? "bg-canvas-elevated text-ink" : "bg-link-soft text-link",
			)}
		>
			-{DISCOUNT_LABEL}
		</span>
	);
}
