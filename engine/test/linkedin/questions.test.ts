import { NOW, profile, recommendation } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { MAX_RECOMMENDATIONS } from "@/linkedin/criteria";
import { linkedinQuestions, QUESTION, readRecommendations } from "@/linkedin/questions";

/** A profile with no activity, no recommendations, and no photo sent. */
const quiet = { posts: [], comments: [], recommendations: [], image: null };

describe("linkedinQuestions", () => {
	it("asks about experience on a profile with no activity or recommendations", () => {
		expect(Object.keys(linkedinQuestions.render({ ...quiet, profile: profile() }))).toEqual([
			"experience-relevance",
			"accomplishments",
		]);
	});

	it("asks about activity when there is some, and two questions per recommendation", () => {
		const asked = linkedinQuestions.render({
			...quiet,
			profile: profile(),
			comments: [{ text: "Agreed", postedAt: NOW, post: null }],
			recommendations: [recommendation("Mona"), recommendation("Omar")],
		});

		expect(Object.keys(asked)).toEqual([
			"experience-relevance",
			"accomplishments",
			"activity",
			"relationship-1",
			"relationship-2",
			"quality-1",
			"quality-2",
		]);
		expect(asked[QUESTION.relationship(2)]?.instructions).toMatch(/^Recommendation 2: who/);
		expect(asked[QUESTION.quality(1)]).toBeDefined();
	});

	it("asks nothing about experience a profile does not list", () => {
		expect(linkedinQuestions.render({ ...quiet, profile: profile({ positions: [] }) })).toEqual({});
	});

	it("offers Clef the options' descriptions, never their shares", () => {
		const relevance = linkedinQuestions.render({ ...quiet, profile: profile() })[
			QUESTION.relevance
		];

		expect(relevance).toMatchObject({ type: "choice" });
		expect(relevance?.criteria).toMatchObject({
			"same-role": "This role, at the job's seniority or above.",
		});
		expect(JSON.stringify(relevance)).not.toMatch(/share|0\.75/);
	});

	it("reads at most MAX_RECOMMENDATIONS, so every question fits in Clef's 64", () => {
		const many = Array.from({ length: 15 }, (_, i) => recommendation(`Writer ${i}`));
		const read = readRecommendations(profile({ recommendations: many }));

		expect(read).toHaveLength(MAX_RECOMMENDATIONS);
		// 2 about experience and 2 per recommendation: 22, and the photo's makes 23.
		expect(
			Object.keys(
				linkedinQuestions.render({ ...quiet, profile: profile(), recommendations: read }),
			),
		).toHaveLength(22);
	});
});

describe("the photo question", () => {
	it("is asked only when the photo is sent with the text", () => {
		const image = "data:image/jpeg;base64,AAAA";

		expect(
			linkedinQuestions.render({ ...quiet, image, profile: profile() })[QUESTION.photo]?.criteria,
		).toHaveProperty("low-effort");
		expect(linkedinQuestions.render({ ...quiet, profile: profile() })).not.toHaveProperty(
			QUESTION.photo,
		);
	});
});
