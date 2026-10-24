import type { AssessmentSummary, Job } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

/** How hard an assessment is: easy, medium or hard. */
type Difficulty = NonNullable<AssessmentSummary["difficulty"]>;

/** What an assessment is about: backend, frontend… */
type Category = NonNullable<AssessmentSummary["category"]>;

/** Minutes in an hour, to read a duration in both. */
const MINUTES_PER_HOUR = 60;

/** The seniority each difficulty fits, whose label names it: hard reads "Senior". */
const LEVELS: Record<Difficulty, NonNullable<Job["seniority"]>> = {
	easy: "junior",
	medium: "mid",
	hard: "senior",
};

/** An assessment's labels in the page's language. */
export function useLabels() {
	const t = useTranslations();
	return {
		/**
		 * A duration in minutes, in hours and minutes with Western digits:
		 *   390 → 390 / 60 = 6 h, 390 % 60 = 30 min → "6 h 30 min"
		 *   420 → "7 h";  30 → "30 min"
		 */
		duration(total: number): string {
			const hours = Math.floor(total / MINUTES_PER_HOUR);
			const minutes = total % MINUTES_PER_HOUR;
			const inHours = t("assessment.duration.hours", { count: hours, shown: String(hours) });
			const inMinutes = t("assessment.duration.minutes", { shown: String(minutes) });
			if (hours === 0) return inMinutes;
			if (minutes === 0) return inHours;
			return t("assessment.duration.both", { hours: inHours, minutes: inMinutes });
		},
		/** The seniority a difficulty fits: hard → "Senior". */
		level: (difficulty: Difficulty) => t(`job.form.seniorities.${LEVELS[difficulty]}`),
		/** A category's name: "ai-engineering" → "AI engineering". */
		category: (category: Category) => t(`assessment.categories.${category}`),
	};
}

/** A value's label, or null when it was never set. */
export function labelOf<T>(value: T | null, label: (value: T) => string): string | null {
	if (value === null) return null;
	return label(value);
}
