import { type AssessmentSummary, type Job, MINUTES_PER_HOUR } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { usePageTranslations } from "@/i18n/english";

/** How hard an assessment is: easy, medium or hard. */
type Difficulty = NonNullable<AssessmentSummary["difficulty"]>;

/** What an assessment is about: backend, frontend… */
type Category = NonNullable<AssessmentSummary["category"]>;

/** The seniority each difficulty fits, whose label names it: hard reads "Senior". */
const LEVELS: Record<Difficulty, NonNullable<Job["seniority"]>> = {
	easy: "junior",
	medium: "mid",
	hard: "senior",
};

/** An assessment's labels, its level always in the page's language, even in English's box. */
export function useLabels() {
	const t = useTranslations();
	const page = usePageTranslations();
	return {
		/**
		 * A duration, kept in minutes and always whole hours, in hours with Western digits:
		 *   420 → 420 / 60 = 7 → "7 h"
		 */
		duration(minutes: number): string {
			const hours = minutes / MINUTES_PER_HOUR;
			return t("assessment.duration", { count: hours, shown: String(hours) });
		},
		/** The seniority a difficulty fits: hard → "Senior". */
		level: (difficulty: Difficulty) => page(`job.form.seniorities.${LEVELS[difficulty]}`),
		/** A category's name: "ai-engineering" → "AI engineering". */
		category: (category: Category) => t(`assessment.categories.${category}`),
	};
}

/** A value's label, or null when it was never set. */
export function labelOf<T>(value: T | null, label: (value: T) => string): string | null {
	if (value === null) return null;
	return label(value);
}
