// What a job costs: a price per candidate at each stage, in EGP. The shortlist is free, since it
// is what the three stages produce rather than more work. These are the cost model's prices
// (src/cost), as the pricing simulator at /dev/pricing shows them: screening and assessment
// review at a 70% gross margin, the interview at 56% (220 EGP on a 95.91 EGP cost) to keep
// the dearest stage within reach. Change them together.
export const PRICE = { applied: 8, task: 12, interview: 220 } as const;

// Off the whole bill, for everyone who joins the waitlist before launch.
export const WAITLIST_DISCOUNT = 0.2;
export const DISCOUNT_LABEL = `${WAITLIST_DISCOUNT * 100}%`;

export const STAGES = ["applied", "task", "interview", "shortlist"] as const;
export type Stage = (typeof STAGES)[number];
export type Counts = Record<Stage, number>;

// Where the sliders start (the film's job) and how far they go.
export const START: Counts = { applied: 300, task: 80, interview: 50, shortlist: 5 };
export const MOST_APPLICANTS = 500;
export const MOST_SHORTLISTED = 20;

type Limit = { min: number; max: number; scale: number };

// Each stage takes at most the candidates who got through the one before it (`max`), on a
// scale of its own that never changes, so a slider only moves when its own count does.
export function limits(counts: Counts): Record<Stage, Limit> {
	return {
		applied: { min: 20, max: MOST_APPLICANTS, scale: MOST_APPLICANTS },
		task: { min: 1, max: counts.applied, scale: MOST_APPLICANTS },
		interview: { min: 1, max: counts.task, scale: MOST_APPLICANTS },
		shortlist: {
			min: 1,
			max: Math.min(counts.interview, MOST_SHORTLISTED),
			scale: MOST_SHORTLISTED,
		},
	};
}

// The counts after one changes, with every later stage cut down to fit.
export function settle(counts: Counts): Counts {
	const task = Math.min(counts.task, counts.applied);
	const interview = Math.min(counts.interview, task);
	const shortlist = Math.min(counts.shortlist, interview, MOST_SHORTLISTED);
	return { applied: counts.applied, task, interview, shortlist };
}

export function fullPrice(counts: Counts): number {
	return (
		counts.applied * PRICE.applied + counts.task * PRICE.task + counts.interview * PRICE.interview
	);
}

// Western digits in both languages, as everywhere in the product (VOICE.md).
export const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
