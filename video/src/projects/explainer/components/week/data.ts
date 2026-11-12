/**
 * What is on the team's calendars this week: their own work, the hiring events that land on
 * it, and the best five once Xhire has done the rest: a job offer and the shortlist.
 */

import { translated } from "@/projects/explainer/language";

export type Shade = 0 | 1 | 2;

export type Person = { name: string; shade: Shade };

/**
 * The four who stopped their work, first أحمد, in the order the 2 x 2 grid reads (right to
 * left in Arabic, left to right in English).
 */
export const TEAM = translated<Person[]>({
	ar: [
		{ name: "أحمد", shade: 2 },
		{ name: "جلال", shade: 0 },
		{ name: "عمر", shade: 1 },
		{ name: "نادر", shade: 0 },
	],
	en: [
		{ name: "Ahmed", shade: 2 },
		{ name: "Galal", shade: 0 },
		{ name: "Omar", shade: 1 },
		{ name: "Nader", shade: 0 },
	],
});

export type Work = { id: string; day: number; from: number; to: number; title: string };

export type HireTitle = "Interview" | "Screening call";

/**
 * A hiring event. `over` is true when it lands on work (and shares the hour with it, Google
 * Calendar style); false when it fills a free hour on its own.
 */
export type Hire = {
	id: string;
	day: number;
	from: number;
	title: HireTitle;
	over: boolean;
	shade: Shade;
	/** Its place in the order the events land: day by day from Sunday, each day by the hour. */
	order: number;
};

export type Final = { id: string; day: number; from: number; rank: number; shade: Shade };

export type Schedule = { work: Work[]; hires: Hire[] };

type Day = {
	work: { from: number; to: number; title: string }[];
	hires: { from: number; title: HireTitle }[];
};

/** Five kinds of day. Every hire at a work hour lands on it; the others take a free hour. */
const DAYS: Day[] = [
	{
		work: [
			{ from: 9, to: 10, title: "Standup" },
			{ from: 10, to: 12, title: "Sprint" },
			{ from: 13, to: 15, title: "Code review" },
			{ from: 16, to: 17, title: "1:1" },
		],
		hires: [
			{ from: 10, title: "Interview" },
			{ from: 15, title: "Screening call" },
		],
	},
	{
		work: [
			{ from: 9, to: 10, title: "Standup" },
			{ from: 10, to: 13, title: "Auth" },
			{ from: 14, to: 16, title: "Deploy" },
		],
		hires: [
			{ from: 11, title: "Interview" },
			{ from: 16, title: "Interview" },
		],
	},
	{
		work: [
			{ from: 9, to: 10, title: "Standup" },
			{ from: 11, to: 13, title: "Infra" },
			{ from: 14, to: 15, title: "Docs" },
			{ from: 15, to: 17, title: "Bugs" },
		],
		hires: [
			{ from: 11, title: "Interview" },
			{ from: 13, title: "Screening call" },
		],
	},
	{
		work: [
			{ from: 9, to: 10, title: "Standup" },
			{ from: 10, to: 12, title: "Auth" },
			{ from: 13, to: 14, title: "Review" },
			{ from: 15, to: 17, title: "Sprint" },
		],
		hires: [
			{ from: 12, title: "Screening call" },
			{ from: 13, title: "Interview" },
		],
	},
	{
		work: [
			{ from: 9, to: 10, title: "Standup" },
			{ from: 11, to: 13, title: "Release" },
			{ from: 14, to: 16, title: "Retro" },
		],
		hires: [
			{ from: 11, title: "Interview" },
			{ from: 14, title: "Interview" },
		],
	},
];

const SHADES: Shade[] = [0, 1, 2];

/**
 * The kind of day person `person` has on `day`, shifted two kinds per person so the four
 * weeks differ but are just as full: أحمد's Monday is kind 1, جلال's Monday kind 3.
 */
function kindOf({ person, day }: { person: number; day: number }): Day {
	const kind = DAYS.at((day + 2 * person) % DAYS.length);
	if (!kind) throw new Error(`no kind of day for person ${person}, day ${day}`);
	return kind;
}

function covers({ work, hour }: { work: { from: number; to: number }; hour: number }) {
	return work.from <= hour && hour < work.to;
}

/** One person's week, Sunday to Thursday. */
export function scheduleOf(person: number): Schedule {
	const days = Array.from({ length: DAYS.length }, (_, day) => ({
		day,
		kind: kindOf({ person, day }),
	}));
	const work = days.flatMap(({ day, kind }) =>
		kind.work.map((entry) => ({ ...entry, id: `${person}-${day}-${entry.from}`, day })),
	);
	const hires = days
		.flatMap(({ day, kind }) =>
			kind.hires.map((entry) => ({
				...entry,
				day,
				over: kind.work.some((busy) => covers({ work: busy, hour: entry.from })),
			})),
		)
		.map((entry, order) => ({
			...entry,
			id: `${person}-${entry.day}-${entry.from}-hire`,
			order,
			shade: SHADES.at((order + person) % SHADES.length) ?? 0,
		}));
	return { work, hires };
}

/** The hiring event that lands on this work and pushes it aside, if one does. */
export function clashOf({ work, hires }: { work: Work; hires: Hire[] }): Hire | undefined {
	return hires.find(
		(hire) => hire.over && hire.day === work.day && covers({ work, hour: hire.from }),
	);
}

/**
 * The best five on أحمد's week, one a day in a free hour: rank 1's job offer on Sunday, then the
 * four on the shortlist behind them.
 */
export const FINALS: Final[] = [
	{ id: "final-1", day: 0, from: 15, rank: 1, shade: 2 },
	{ id: "final-2", day: 1, from: 13, rank: 2, shade: 1 },
	{ id: "final-3", day: 2, from: 10, rank: 3, shade: 0 },
	{ id: "final-4", day: 3, from: 14, rank: 4, shade: 2 },
	{ id: "final-5", day: 4, from: 16, rank: 5, shade: 1 },
];

/** An hour of the day on a 12-hour clock: 13 is 1, 12 stays 12. */
function twelve(hour: number): number {
	return hour > 12 ? hour - 12 : hour;
}

/** "10 AM", "1 PM": a row's label in the hour gutter. */
export function hourLabel(hour: number): string {
	return `${twelve(hour)} ${hour >= 12 ? "PM" : "AM"}`;
}
