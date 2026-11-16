import type { AssessmentSummary } from "@xhire/db/schemas";
import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import { useLabels } from "@/components/assessments/labels";
import { DifficultyIcon } from "@/components/common/difficulty";
import { MetaItem } from "@/components/common/meta";

/**
 * What a recruiter weighs first, each by its icon: the level an assessment fits and the time it
 * asks for.
 *   ▂▄░ Mid-level   ◷ 5 h
 */
export function Meta({ assessment }: { assessment: AssessmentSummary }) {
	return (
		<span className="flex items-center gap-3 text-meta text-tertiary">
			<Level difficulty={assessment.difficulty} />
			<Duration minutes={assessment.durationMinutes} />
		</span>
	);
}

/** The level an assessment fits, as its bars and its name; none while it is unset. */
function Level({ difficulty }: { difficulty: AssessmentSummary["difficulty"] }) {
	const labels = useLabels();
	if (difficulty === null) return null;
	return (
		<MetaItem icon={<DifficultyIcon difficulty={difficulty} className="size-3.5" />}>
			{labels.level(difficulty)}
		</MetaItem>
	);
}

/** The time an assessment asks for, by a clock; none while it is unset. */
function Duration({ minutes }: { minutes: number | null }) {
	const labels = useLabels();
	if (minutes === null) return null;
	return (
		<MetaItem icon={<Clock className="size-3.5" aria-hidden />}>
			{labels.duration(minutes)}
		</MetaItem>
	);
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
