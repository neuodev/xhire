import type { LinkedinReport } from "@xhire/db/schemas";
import {
	JOB_HOPPING_STINTS,
	JOB_HOPPING_WINDOW_MONTHS,
	MAX_EXPERIENCE_DIFFERENCE_MONTHS,
	MAX_GAP_MONTHS,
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
import type { Seniority } from "@/shared/job";

/**
 * What our own code measures on a profile: no model, so the same profile always gives the
 * same findings. Pure and deterministic, so the workflow computes them itself. Every
 * threshold is in criteria.ts.
 */

export type Flag = LinkedinReport["flags"][number];

/** One stint at an employer: consecutive positions at the same company, merged. */
export type Stint = { company: string | null; start: Month; end: Month; current: boolean };

/** Positions that are no stint, for job hopping and gaps, when the profile labels them so. */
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
 * position runs to `currentMonth`.
 *
 *   Engineer at Acme Jan 2020–Dec 2021, Senior Engineer at Acme Jan 2022–now
 *     → one Acme stint, Jan 2020–now
 *   Intern at Acme 2019 → left out (labelled "internship")
 */
export function stints(positions: readonly Position[], currentMonth: Month): Stint[] {
	const dated = positions
		.flatMap(({ company, type, start, end }): Stint[] => {
			if (start === null) return [];
			if (type !== null && NOT_EMPLOYMENT.has(type)) return [];
			if (end === null) return [{ company, start, end: currentMonth, current: true }];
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
 * Every month any of these ranges covers, each once: overlapping roles and study do not add
 * up. A range still open runs to `currentMonth`.
 */
function covered(
	ranges: readonly { start: Month | null; end: Month | null }[],
	currentMonth: Month,
) {
	const months = new Set<Month>();
	for (const { start, end } of ranges) {
		if (start === null) continue;
		for (let month = start; month <= (end ?? currentMonth); month++) months.add(month);
	}
	return months;
}

/**
 * Every finding our code measures on the profile, each with the details behind it. Clef's answer
 * about the photo is reported as it is; only a missing photo is a finding.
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
		...emptyProfile(profile, posts),
		...noPhoto(profile),
		...experienceMismatch(profile, experienceYears, month),
	];
}

/**
 * Nothing to go on, which stops the candidate moving on: no post in the last year, or neither a
 * position nor a school.
 *   jobs, a post         → not empty
 *   jobs, no post        → empty
 *   no job or school, a post → empty
 */
function emptyProfile(profile: Profile, posts: readonly Post[]): Flag[] {
	const hasBackground = profile.positions.length > 0 || profile.schools.length > 0;
	if (hasBackground && posts.length > 0) return [];
	return [{ flag: "empty-profile", details: {} }];
}

/** No profile photo at all. */
function noPhoto(profile: Profile): Flag[] {
	if (profile.photo !== null) return [];
	return [{ flag: "no-photo", details: {} }];
}

/** An account younger than NEW_PROFILE_MONTHS, for a job at mid-level or above. */
function newProfile(profile: Profile, seniority: Seniority | null, now: number): Flag[] {
	if (profile.registeredAt === null || seniority === null) return [];
	if (seniority === "intern" || seniority === "junior") return [];
	const months = Math.floor((now - profile.registeredAt) / MS_PER_MONTH);
	if (months >= NEW_PROFILE_MONTHS) return [];
	return [{ flag: "new-profile", details: { months } }];
}

/**
 * JOB_HOPPING_STINTS or more finished stints shorter than SHORT_STINT_MONTHS, ending in the
 * last JOB_HOPPING_WINDOW_MONTHS.
 */
function jobHopping(all: readonly Stint[], currentMonth: Month): Flag[] {
	const short = all.filter(
		(stint) =>
			!stint.current &&
			span(stint.start, stint.end) < SHORT_STINT_MONTHS &&
			stint.end >= currentMonth - JOB_HOPPING_WINDOW_MONTHS,
	);
	if (short.length < JOB_HOPPING_STINTS) return [];
	return [{ flag: "job-hopping", details: { stints: short.length } }];
}

/**
 * More than MAX_GAP_MONTHS between two stints that no other role or study covers, each its own
 * flag with its dates: { from: "2021-04", to: "2022-01", months: 10 }.
 */
function gaps(all: readonly Stint[], profile: Profile, currentMonth: Month): Flag[] {
	const busy = covered([...profile.positions, ...profile.schools], currentMonth);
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
		const details = { from: monthLabel(from), to: monthLabel(to), months: idle.length };
		return [{ flag: "gap", details }];
	});
}

/** No posts, no comments in the last year, and no recommendations. */
function silent(profile: Profile, posts: readonly Post[], comments: readonly Comment[]): Flag[] {
	if (posts.length > 0 || comments.length > 0 || profile.recommendations.length > 0) return [];
	return [{ flag: "silent-profile", details: {} }];
}

/**
 * The experience on LinkedIn differs by more than MAX_EXPERIENCE_DIFFERENCE_MONTHS from the
 * years the candidate gave us. Every dated position counts, internships included, each month
 * once: 94 months on LinkedIn against 3 years stated (36 months) is 58 months apart.
 */
function experienceMismatch(profile: Profile, stated: number | null, currentMonth: Month): Flag[] {
	if (stated === null) return [];
	const months = covered(profile.positions, currentMonth).size;
	if (months === 0) return [];
	if (Math.abs(months - stated * MONTHS_PER_YEAR) <= MAX_EXPERIENCE_DIFFERENCE_MONTHS) return [];
	return [
		{ flag: "experience-mismatch", details: { linkedinMonths: months, statedYears: stated } },
	];
}
