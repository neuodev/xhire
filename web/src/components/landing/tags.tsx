import { useTranslations } from "next-intl";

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
