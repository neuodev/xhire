import { document } from "@test/cv/fixtures";
import { NOW, profile, recommendation } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { MAX_RECOMMENDATIONS, TIMELINE, TITLES } from "@/linkedin/criteria";
import { linkedinQuestions, QUESTION, readRecommendations } from "@/linkedin/questions";

/** A profile with no CV to compare, no activity, no recommendations, and no photo sent. */
const quiet = { cv: null, posts: [], comments: [], recommendations: [], image: null };

/** A CV with text to compare the profile with. */
const cv = document("Sara Ahmed\nSenior Backend Engineer at Paymob, 2021 to present");

describe("linkedinQuestions", () => {
	it("asks nothing when there is nothing to answer from", () => {
		expect(linkedinQuestions.render(quiet)).toEqual({});
	});

	it("compares the timeline and titles with the CV, when it has text", () => {
		const asked = linkedinQuestions.render({ ...quiet, cv });

		expect(Object.keys(asked)).toEqual([QUESTION.timeline, QUESTION.titles]);
		expect(asked[QUESTION.timeline]?.criteria).toEqual(TIMELINE);
		expect(asked[QUESTION.timeline]?.instructions).toContain("their CV (# Candidate's CV)?");
		expect(asked[QUESTION.titles]?.criteria).toEqual(TITLES);
		expect(linkedinQuestions.render({ ...quiet, cv: document("") })).toEqual({});
	});

	it("asks about activity when there is some, and two questions per recommendation", () => {
		const asked = linkedinQuestions.render({
			...quiet,
			comments: [{ text: "Agreed", postedAt: NOW, post: null }],
			recommendations: [recommendation("Mona"), recommendation("Omar")],
		});

		expect(Object.keys(asked)).toEqual([
			"activity",
			"relationship-1",
			"relationship-2",
			"quality-1",
			"quality-2",
		]);
		expect(asked[QUESTION.relationship(2)]?.instructions).toMatch(/^Recommendation 2: who/);
	});

	it("reads at most MAX_RECOMMENDATIONS, so every question fits in Clef's 64", () => {
		const many = Array.from({ length: 15 }, (_, i) => recommendation(`Writer ${i}`));
		const read = readRecommendations(profile({ recommendations: many }));

		expect(read).toHaveLength(MAX_RECOMMENDATIONS);
		// 2 to compare with the CV and 2 per recommendation: 22; activity and the photo make 24.
		expect(
			Object.keys(linkedinQuestions.render({ ...quiet, cv, recommendations: read })),
		).toHaveLength(22);
	});
});

describe("the photo question", () => {
	it("is asked only when the photo is sent with the text", () => {
		const image = "data:image/jpeg;base64,AAAA";

		expect(linkedinQuestions.render({ ...quiet, image })[QUESTION.photo]?.criteria).toHaveProperty(
			"low-effort",
		);
		expect(linkedinQuestions.render(quiet)).not.toHaveProperty(QUESTION.photo);
	});
});
