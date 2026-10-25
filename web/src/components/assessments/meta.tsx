import type { AssessmentSummary } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { labelOf, useLabels } from "@/components/assessments/labels";

/** Marks a custom assessment, the company's own, wherever curated ones are listed beside it. */
export function CompanyTag({ assessment }: { assessment: Pick<AssessmentSummary, "kind"> }) {
	const t = useTranslations("assessment");
	if (assessment.kind === "curated") return null;
	return (
		<span className="shrink-0 rounded-pill bg-hairline-soft px-2 text-body-sm text-body">
			{t("company")}
		</span>
	);
}

/** What a recruiter weighs first: the level an assessment fits and the time it asks for. */
export function Meta({ assessment }: { assessment: AssessmentSummary }) {
	const labels = useLabels();
	return (
		<span className="flex gap-3 text-body-sm text-mute">
			<MetaItem text={labelOf(assessment.difficulty, labels.level)} />
			<MetaItem text={labelOf(assessment.durationMinutes, labels.duration)} />
		</span>
	);
}

/** One of them; none while it is unset. */
function MetaItem({ text }: { text: string | null }) {
	if (text === null) return null;
	return <span>{text}</span>;
}

/** Choosing an assessment failed; the recruiter can try again. */
export function UseFailed({ show }: { show: boolean }) {
	const t = useTranslations("assessment");
	if (!show) return null;
	return (
		<span role="alert" className="text-body-sm text-error">
			{t("useFailed")}
		</span>
	);
}
