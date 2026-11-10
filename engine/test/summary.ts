/** A check that holds. */
const HOLDS = { rationale: "It does.", isSatisfied: true };

/** Haiku's summary of the CV, as its schema reads it, keeping every rule unless `checks` says otherwise. */
export function summary(checks: Partial<Record<string, typeof HOLDS>> = {}) {
	return {
		jobInMyOwnWords: "A senior backend engineer for payments.",
		sourcesInMyOwnWords: "A CV with two backend roles at fintech companies.",
		reportInMyOwnWords: "Senior, same role, with measured results.",
		evidence: [
			{ quote: "Led the payments rewrite", where: "Paymob, 2022 to present", shows: "Ownership." },
		],
		summary: { en: "Backend engineer at two fintechs.", ar: "the same, in Arabic" },
		checks: {
			agrees: HOLDS,
			grounded: HOLDS,
			unmoved: HOLDS,
			hedged: HOLDS,
			matched: HOLDS,
			dated: HOLDS,
			...checks,
		},
	};
}
