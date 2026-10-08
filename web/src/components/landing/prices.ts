// What a job costs on the landing's pricing section: how many candidates reach each stage,
// what each of them costs, and the rules that keep the counts possible.
//
// A job's candidates go through five stages, in this order:
//
//   applied → call → task → interview → shortlist
//
// Each stage holds at most the candidates who got through the one before it: 300 apply,
// 120 of them get the screening call, 80 of those take the technical task, 50 of those are
// interviewed, 5 of those are shortlisted. The company pays per candidate per stage; the
// shortlist is free, since it is what the other stages produce rather than more work.

// The stages in order. Everything below follows this list, so adding a stage means adding
// it here and filling in each record keyed by it.
export const STAGES = ["applied", "call", "task", "interview", "shortlist"] as const;
export type Stage = (typeof STAGES)[number];

// The stages the company pays for: every one but the shortlist.
export const PAID = ["applied", "call", "task", "interview"] as const;
export type PaidStage = (typeof PAID)[number];

// How many candidates reach each stage: { applied: 300, call: 120, … }.
export type Counts = Record<Stage, number>;

// The price per candidate at each paid stage, in EGP. These are the cost model's prices
// (src/cost) as the pricing simulator at /dev/pricing shows them, and the simulator opens on
// them: screening and the technical task at about a 70% gross margin, the screening call and
// the interview lower (60% and 56%) to keep the two calls within reach. Change them here, and
// both the landing and the simulator follow.
export const PRICE: Record<PaidStage, number> = {
	applied: 8,
	call: 60,
	task: 12,
	interview: 220,
};

// Off the whole bill, for everyone who joins the waitlist before launch.
export const WAITLIST_DISCOUNT = 0.2;
export const DISCOUNT_LABEL = `${WAITLIST_DISCOUNT * 100}%`;

// Where the sliders start: the film's job, with the screening call added between applying and
// the task.
export const START: Counts = { applied: 300, call: 120, task: 80, interview: 50, shortlist: 5 };

export const MOST_APPLICANTS = 500;
export const MOST_SHORTLISTED = 20;

// Each stage's fixed bounds, before the stage ahead of it narrows them: the fewest
// candidates it can hold, and the most whatever came before.
const BOUNDS: Record<Stage, { min: number; cap: number }> = {
	applied: { min: 20, cap: MOST_APPLICANTS },
	call: { min: 1, cap: MOST_APPLICANTS },
	task: { min: 1, cap: MOST_APPLICANTS },
	interview: { min: 1, cap: MOST_APPLICANTS },
	shortlist: { min: 1, cap: MOST_SHORTLISTED },
};

type Limit = { min: number; max: number };

// What each stage's slider and stepper allow: at most the count of the stage before it, and
// never past its cap. The applicants have no stage before them.
//
//   limits({ applied: 300, call: 120, task: 80, interview: 50, shortlist: 5 })
//   → applied   { min: 20, max: 500 }
//     call      { min: 1,  max: 300 }   everyone who applied
//     task      { min: 1,  max: 120 }   everyone who was called
//     interview { min: 1,  max: 80 }
//     shortlist { min: 1,  max: 20 }    50 interviewed, but the shortlist stops at 20
export function limits(counts: Counts): Record<Stage, Limit> {
	return recordOf((stage) => {
		const { min, cap } = BOUNDS[stage];
		const before = stageBefore(stage);
		const max = before ? Math.min(cap, counts[before]) : cap;
		return { min, max };
	});
}

// The counts after one of them changed: every stage cut down to fit the ones before it, so a
// drop carries all the way down. A stage can hold no more than any stage up to it, nor any
// of their caps, so its settled count is the smallest of those.
//
//   settle({ applied: 300, call: 40, task: 80, interview: 50, shortlist: 5 })
//   → { applied: 300, call: 40, task: 40, interview: 40, shortlist: 5 }
//     (task: the smallest of 300, 40 and 80 is 40)
//
// Raising a stage never raises the ones after it:
//
//   settle({ applied: 300, call: 200, task: 80, interview: 50, shortlist: 5 })
//   → unchanged
export function settle(counts: Counts): Counts {
	return recordOf((stage) => {
		const upToStage = STAGES.slice(0, STAGES.indexOf(stage) + 1);
		return Math.min(...upToStage.map((each) => Math.min(counts[each], BOUNDS[each].cap)));
	});
}

// The full price of a job, before the waitlist discount: each paid stage's candidates times
// its price, added up.
//
//   fullPrice({ applied: 300, call: 120, task: 80, interview: 50, shortlist: 5 })
//   = 300 × 8 + 120 × 60 + 80 × 12 + 50 × 220
//   = 2,400 + 7,200 + 960 + 11,000
//   = 21,560 EGP
export function fullPrice(counts: Counts): number {
	return PAID.reduce((sum, stage) => sum + counts[stage] * PRICE[stage], 0);
}

// Western digits in both languages, as everywhere in the product (VOICE.md).
export const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

// The stage just before `stage`, or null for the first one.
//
//   stageBefore("task")    → "call"
//   stageBefore("applied") → null
export function stageBefore(stage: Stage): Stage | null {
	const index = STAGES.indexOf(stage);
	// `.at(-1)` would wrap round to the last stage, so the first one is checked first.
	if (index === 0) return null;
	return STAGES.at(index - 1) ?? null;
}

// A record with a value for every stage, in order.
function recordOf<T>(valueFor: (stage: Stage) => T): Record<Stage, T> {
	return {
		applied: valueFor("applied"),
		call: valueFor("call"),
		task: valueFor("task"),
		interview: valueFor("interview"),
		shortlist: valueFor("shortlist"),
	};
}
