import {
	type Month,
	type Position,
	type Profile,
	type Recommendation,
	toMonth,
} from "@/linkedin/profile";
import type { JobBrief } from "@/screening/job";

/**
 * Builders for the LinkedIn tests: a complete profile, and positions and recommendations, each
 * overridable. Months read as "2024-04".
 */

/** When the tests run: 15 October 2026, UTC. */
export const NOW = Date.UTC(2026, 9, 15);

/** "2024-04" as a Month. */
export function m(label: string): Month {
	const [year, month] = label.split("-").map(Number);
	if (year === undefined || month === undefined) throw new Error(`Not a month: ${label}`);
	return toMonth(year, month);
}

/** A full-time role from `from` to `to` ("present" for a current one). */
export function role(
	company: string,
	from: string,
	to: string,
	overrides: Partial<Position> = {},
): Position {
	return {
		title: "Backend Engineer",
		company,
		type: "full-time",
		description: "Built the payments service.",
		start: m(from),
		end: to === "present" ? null : m(to),
		...overrides,
	};
}

export function recommendation(writer: string): Recommendation {
	return { writer, headline: "Engineering Manager", text: `${writer} recommends the candidate.` };
}

/** A profile complete on all six checks, with a 3-year and a current 4-year role. */
export function profile(overrides: Partial<Profile> = {}): Profile {
	return {
		username: "sara-ahmed",
		headline: "Backend Engineer",
		about: "I build payment systems.",
		photo: "https://media.licdn.com/photo.jpg",
		registeredAt: Date.UTC(2018, 0, 1),
		positions: [role("Fawry", "2019-01", "2021-12"), role("Paymob", "2022-01", "present")],
		schools: [{ name: "Cairo University", degree: "BSc", start: m("2014-09"), end: m("2018-06") }],
		skills: ["Go", "PostgreSQL", "Kafka", "Docker", "AWS"],
		recommendations: [],
		...overrides,
	};
}

export const brief: JobBrief = {
	role: "Senior Backend Engineer",
	description: "Build our payments platform.",
	seniority: "senior",
	skills: ["Go", "PostgreSQL"],
};
