import { type Locale, newApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import type { Analysis } from "@/schemas/analyses";
import { readFindings, summariesOf, summaryOf, type WrittenSummary } from "@/schemas/findings";
import type { Summary } from "@/schemas/summaries";

/** A LinkedIn read, finding no photo. */
const LINKEDIN: Analysis = {
	applicationId: newApplicationId(),
	version: 1,
	createdAt: 1_000,
	source: "linkedin",
	report: {
		skipped: null,
		flags: [{ flag: "no-photo", details: {} }],
		recommendations: [],
		answers: {},
		prompt: null,
	},
};

describe("readFindings", () => {
	it("gives each source its analysis, summary and flags", () => {
		const findings = readFindings({
			analyses: [LINKEDIN],
			score: { flags: ["empty-github"] },
			summaries: [{ subject: "linkedin", textByLocale: { en: "Employers agree." } }],
			locale: "en",
		});
		expect(findings.linkedin.found).toEqual(LINKEDIN);
		expect(findings.linkedin.summary).toBe("Employers agree.");
		expect(findings.linkedin.flags.map((flag) => flag.kind)).toEqual(["no-photo"]);
		expect(findings.github.flags.map((flag) => flag.kind)).toEqual(["empty-github"]);
	});

	it("has nothing of a source not read", () => {
		const findings = readFindings({ analyses: [], score: null, summaries: [], locale: "ar" });
		expect(findings.cv).toEqual({ found: null, summary: null });
	});
});

describe("summaryOf", () => {
	/** The CV's summary, written in both languages, and the screening interview's in English only. */
	const SUMMARIES: WrittenSummary[] = [
		{ subject: "cv", textByLocale: { ar: "The CV, in Arabic.", en: "Built two APIs." } },
		{ subject: "screening", textByLocale: { en: "Answered every question." } },
	];

	it.each<[Summary["subject"], Locale, string | null]>([
		["cv", "en", "Built two APIs."],
		["cv", "ar", "The CV, in Arabic."],
		["screening", "en", "Answered every question."],
		["screening", "ar", "Answered every question."],
		["technical", "en", null],
	])("reads the %s summary in %s as %s", (subject, locale, text) => {
		expect(summaryOf(SUMMARIES, subject, locale)).toBe(text);
	});
});

describe("summariesOf", () => {
	it("reads each stage's summary in the language asked, one per source for analysis", () => {
		const summaries: WrittenSummary[] = [
			{ subject: "cv", textByLocale: { en: "Built two APIs." } },
			{ subject: "github", textByLocale: { en: "Weekly commits." } },
			{ subject: "screening", textByLocale: { en: "Answered every question." } },
			{ subject: "assessment", textByLocale: { en: "Covers every check." } },
			{ subject: "technical", textByLocale: { en: "Knows his code." } },
		];
		expect(summariesOf(summaries, "en")).toEqual({
			analysis: { cv: "Built two APIs.", linkedin: null, github: "Weekly commits." },
			screening: "Answered every question.",
			assessment: "Covers every check.",
			technical: "Knows his code.",
		});
	});
});
