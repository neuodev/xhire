import type { LinkedinReport } from "@xhire/db/schemas";

import {
	JOB_HOPPING_STINTS,
	JOB_HOPPING_WINDOW_MONTHS,
	MAX_EXPERIENCE_DIFFERENCE_MONTHS,
	MAX_GAP_MONTHS,
	MIN_CURRENT_STINT_MONTHS,
	MIN_EMPLOYERS,
	MIN_EXPERIENCE_MONTHS,
	MIN_SKILLS,
	NEW_PROFILE_MONTHS,
	SHORT_STINT_MONTHS,
} from "@/linkedin/criteria";
import {
	type Comment,
	type EmploymentType,
	MONTHS_PER_YEAR,
	type Month,
	monthLabel,
	type Position,
	type Post,
	type Profile,
} from "@/linkedin/profile";
import type { Seniority } from "@/screening/job";

/**
 * What our own code measures on a profile (docs/algorithm/linkedin.md, "Three steps"): no
 * model, so the same profile always gives the same facts. Pure and deterministic, so the
 * workflow computes them itself. Every threshold is in criteria.ts.
 */

export type Flag = LinkedinReport["flags"][number];

/** One stint at an employer: consecutive positions at the same company, merged. */
export type Stint = { company: string | null; start: Month; end: Month; current: boolean };

/** Positions not counted for stability, when the profile labels them so. */
const NOT_EMPLOYMENT: ReadonlySet<EmploymentType> = new Set(["internship", "freelance"]);

/**
 * Two positions at one company are one stint when the second starts within this many months
 * of the first ending: a promotion, not a job change.
 */
const SAME_STINT_GAP_MONTHS = 1;

const DAYS_PER_YEAR = 365.25;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_MONTH = (DAYS_PER_YEAR / MONTHS_PER_YEAR) * MS_PER_DAY;

/** The month `now` falls in, in UTC: 1 April 2024 is 2024 × 12 + 3. */
export function monthOf(now: number): Month {
	const date = new Date(now);
	return date.getUTCFullYear() * MONTHS_PER_YEAR + date.getUTCMonth();
}

/** Months from start to end, both included: January to December is 12. */
export function span(start: Month, end: Month): number {
	return end - start + 1;
}

/**
 * The employment positions with a start date, merged into stints, oldest first. A current
 * position runs to `now`.
 *
 *   Engineer at Acme Jan 2020–Dec 2021, Senior Engineer at Acme Jan 2022–now
 *     → one Acme stint, Jan 2020–now
 *   Intern at Acme 2019 → left out (labelled "internship")
 */
export function stints(positions: readonly Position[], now: Month): Stint[] {
	const dated = positions
		.flatMap(({ company, type, start, end }): Stint[] => {
			if (start === null) return [];
			if (type !== null && NOT_EMPLOYMENT.has(type)) return [];
			if (end === null) return [{ company, start, end: now, current: true }];
			return [{ company, start, end, current: false }];
		})
		.sort((a, b) => a.start - b.start);
	// Builds the merged list in place: each position either extends the stint before it or
	// starts a new one.
	return dated.reduce<Stint[]>((merged, next) => {
		const last = merged.at(-1);
		if (
			last === undefined ||
			!sameCompany(last, next) ||
			next.start > last.end + SAME_STINT_GAP_MONTHS
		) {
			merged.push(next);
			return merged;
		}
		merged.splice(-1, 1, {
			company: last.company,
			start: last.start,
			end: Math.max(last.end, next.end),
			current: last.current || next.current,
		});
		return merged;
	}, []);
}

/** An unnamed company is never the same as another. */
function sameCompany(a: Stint, b: Stint): boolean {
	if (a.company === null || b.company === null) return false;
	return a.company.toLowerCase() === b.company.toLowerCase();
}

/**
 * The middle value; the mean of the two middle ones for an even count. Null for none.
 *
 *   [10, 36, 80] → 36     [8, 12] → 10     [] → null
 */
export function median(values: readonly number[]): number | null {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	const upper = sorted.at(middle);
	if (upper === undefined) return null;
	const lower = sorted.at(middle - 1);
	if (sorted.length % 2 === 1 || lower === undefined) return upper;
	return (lower + upper) / 2;
}

/**
 * The median stint in months, for stability; null when skipped: fewer than MIN_EMPLOYERS, or
 * under MIN_EXPERIENCE_MONTHS of experience. A current stint counts only from
 * MIN_CURRENT_STINT_MONTHS, so a new job does not pull the median down.
 *
 *   A 36, B 10, C 80 (current) → median of [10, 36, 80] = 36
 *   A 36, B 3 (current)        → median of [36] = 36
 *   A 12, B 8                  → null: 20 months of experience
 */
export function medianStint(all: readonly Stint[]): number | null {
	const lengths = all.map((stint) => ({
		months: span(stint.start, stint.end),
		current: stint.current,
	}));
	const experience = lengths.reduce((total, { months }) => total + months, 0);
	if (all.length < MIN_EMPLOYERS || experience < MIN_EXPERIENCE_MONTHS) return null;
	const counted = lengths.filter(
		({ months, current }) => !current || months >= MIN_CURRENT_STINT_MONTHS,
	);
	return median(counted.map(({ months }) => months));
}

/** The current position, or the one that started last; positions without a start come last. */
function latest(positions: readonly Position[]): Position | undefined {
	const rank = (position: Position) => {
		if (position.end === null) return Number.POSITIVE_INFINITY;
		if (position.start === null) return Number.NEGATIVE_INFINITY;
		return position.start;
	};
	return [...positions].sort((a, b) => rank(b) - rank(a)).at(0);
}

/**
 * The six things a complete profile has, and how many are there: a photo, a headline, an
 * about section, a description on the current or latest role, education, and MIN_SKILLS
 * skills.
 */
export function completeness(profile: Profile): { present: number; of: number } {
	const checks = [
		profile.photo !== null,
		profile.headline !== null,
		profile.about !== null,
		Boolean(latest(profile.positions)?.description),
		profile.schools.length > 0,
		profile.skills.length >= MIN_SKILLS,
	];
	return { present: checks.filter(Boolean).length, of: checks.length };
}

/**
 * Every month any of these ranges covers, each once: overlapping roles and study do not add
 * up. A range still open runs to `now`.
 */
function covered(ranges: readonly { start: Month | null; end: Month | null }[], now: Month) {
	const months = new Set<Month>();
	for (const { start, end } of ranges) {
		if (start === null) continue;
		for (let month = start; month <= (end ?? now); month++) months.add(month);
	}
	return months;
}

/**
 * Every red flag our code raises (docs/algorithm/linkedin.md, "Red flags"). The low-effort
 * photo needs Clef, so score.ts raises it.
 */
export function flags({
	profile,
	posts,
	comments,
	seniority,
	experienceYears,
	now,
}: {
	profile: Profile;
	posts: readonly Post[];
	comments: readonly Comment[];
	seniority: Seniority | null;
	experienceYears: number | null;
	now: number;
}): Flag[] {
	const month = monthOf(now);
	const all = stints(profile.positions, month);
	return [
		...newProfile(profile, seniority, now),
		...jobHopping(all, month),
		...gaps(all, profile, month),
		...silent(profile, posts, comments),
		...experienceMismatch(profile, experienceYears, month),
	];
}

/** An account younger than NEW_PROFILE_MONTHS, for a job at mid-level or above. */
function newProfile(profile: Profile, seniority: Seniority | null, now: number): Flag[] {
	if (profile.registeredAt === null || seniority === null) return [];
	if (seniority === "intern" || seniority === "junior") return [];
	const months = Math.floor((now - profile.registeredAt) / MS_PER_MONTH);
	if (months >= NEW_PROFILE_MONTHS) return [];
	return [{ flag: "new-profile", facts: { months } }];
}

/**
 * JOB_HOPPING_STINTS or more finished stints shorter than SHORT_STINT_MONTHS, ending in the
 * last JOB_HOPPING_WINDOW_MONTHS.
 */
function jobHopping(all: readonly Stint[], now: Month): Flag[] {
	const short = all.filter(
		(stint) =>
			!stint.current &&
			span(stint.start, stint.end) < SHORT_STINT_MONTHS &&
			stint.end >= now - JOB_HOPPING_WINDOW_MONTHS,
	);
	if (short.length < JOB_HOPPING_STINTS) return [];
	return [{ flag: "job-hopping", facts: { stints: short.length } }];
}

/**
 * More than MAX_GAP_MONTHS between two stints that no other role or study covers, each its own
 * flag with its dates: { from: "2021-04", to: "2022-01", months: 10 }.
 */
function gaps(all: readonly Stint[], profile: Profile, now: Month): Flag[] {
	const busy = covered([...profile.positions, ...profile.schools], now);
	return all.slice(1).flatMap((next, i): Flag[] => {
		const reached = Math.max(...all.slice(0, i + 1).map(({ end }) => end));
		const between = Array.from(
			{ length: Math.max(0, next.start - reached - 1) },
			(_, k) => reached + 1 + k,
		);
		const idle = between.filter((month) => !busy.has(month));
		const from = idle.at(0);
		const to = idle.at(-1);
		if (idle.length <= MAX_GAP_MONTHS || from === undefined || to === undefined) return [];
		const facts = { from: monthLabel(from), to: monthLabel(to), months: idle.length };
		return [{ flag: "gap", facts }];
	});
}

/** No posts, no comments in the last year, and no recommendations. */
function silent(profile: Profile, posts: readonly Post[], comments: readonly Comment[]): Flag[] {
	if (posts.length > 0 || comments.length > 0 || profile.recommendations.length > 0) return [];
	return [{ flag: "silent-profile", facts: {} }];
}

/**
 * The experience on LinkedIn differs by more than MAX_EXPERIENCE_DIFFERENCE_MONTHS from the
 * years the candidate gave us. Every dated position counts, internships included, each month
 * once: 94 months on LinkedIn against 3 years stated (36 months) is 58 months apart.
 */
function experienceMismatch(profile: Profile, stated: number | null, now: Month): Flag[] {
	if (stated === null) return [];
	const months = covered(profile.positions, now).size;
	if (months === 0) return [];
	if (Math.abs(months - stated * MONTHS_PER_YEAR) <= MAX_EXPERIENCE_DIFFERENCE_MONTHS) return [];
	return [{ flag: "experience-mismatch", facts: { linkedinMonths: months, statedYears: stated } }];
}
