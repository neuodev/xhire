import { describe, expect, it } from "vitest";

import { ClefQuestionsSchema, choice, each, questions, when } from "@/clef";
import { prompt, render, section } from "@/prompt";

const options = { unrelated: "Nothing close to the role.", "same-role": "This role." };

describe("choice", () => {
	it("renders a question with no placeholders as it is", () => {
		const relevance = choice({ id: "relevance", instructions: "How close?", options });

		expect(questions(relevance).render()).toEqual({
			relevance: { type: "choice", instructions: "How close?", criteria: options },
		});
	});

	it("fills placeholders in the id and the instructions", () => {
		const quality = choice({
			id: "quality-{n}",
			instructions: "Recommendation {n}: how good is it for {role}?",
			variables: { n: render.number(), role: render.string() },
			options,
		});

		expect(questions(quality).render({ n: 2, role: "Backend Engineer" })).toEqual({
			"quality-2": {
				type: "choice",
				instructions: "Recommendation 2: how good is it for Backend Engineer?",
				criteria: options,
			},
		});
	});

	it("fails on declaration for a placeholder and its renderer that do not match", () => {
		expect(() => choice({ id: "a", instructions: "{role}?", options })).toThrow(
			"Question placeholder {role} has no renderer",
		);
		expect(() =>
			choice({ id: "a", instructions: "Who?", variables: { role: render.string() }, options }),
		).toThrow("Question renderer role has no placeholder");
	});

	it("fails on declaration with fewer than 2 options", () => {
		expect(() => choice({ id: "a", instructions: "?", options: { only: "One." } })).toThrow(
			"Question a needs 2 to 255 options, not 1",
		);
	});

	it("fails on rendering an id Clef does not take", () => {
		const spaced = choice({
			id: "q {name}",
			instructions: "?",
			variables: { name: render.string() },
			options,
		});

		expect(() => questions(spaced).render({ name: "x" })).toThrow(
			"Question id q x is not one Clef takes",
		);
	});

	it("fails on rendering without a value it needs", () => {
		const named = choice({
			id: "q",
			instructions: "{name}?",
			variables: { name: render.string() },
			options,
		});

		// @ts-expect-error: the value is required by the type, too.
		expect(() => questions(named).render({})).toThrow("Question value name is missing");
	});
});

describe("when", () => {
	it("asks the question only when its values call for it", () => {
		const relevance = choice({ id: "relevance", instructions: "How close?", options });
		const asked = questions(when(({ roles }: { roles: number }) => roles > 0, relevance));

		expect(Object.keys(asked.render({ roles: 2 }))).toEqual(["relevance"]);
		expect(asked.render({ roles: 0 })).toEqual({});
	});
});

describe("each", () => {
	it("asks the question once per item, numbered from 1", () => {
		const relationship = choice({
			id: "relationship-{n}",
			instructions: "Recommendation {n}, from {item}: who were they?",
			variables: { n: render.number(), item: render.string() },
			options,
		});
		const asked = questions(each("writers", relationship));

		expect(asked.render({ writers: ["Hesham", "Omar"] })).toEqual({
			"relationship-1": {
				type: "choice",
				instructions: "Recommendation 1, from Hesham: who were they?",
				criteria: options,
			},
			"relationship-2": {
				type: "choice",
				instructions: "Recommendation 2, from Omar: who were they?",
				criteria: options,
			},
		});
		expect(asked.render({ writers: [] })).toEqual({});
		// @ts-expect-error: the items must be what the question renders.
		expect(() => asked.render({ writers: [1] })).toThrow();
	});
});

describe("questions", () => {
	it("composes the questions, typed by every part's values", () => {
		const relevance = choice({ id: "relevance", instructions: "How close?", options });
		const activity = choice({ id: "activity", instructions: "How expert?", options });
		const asked = questions(
			relevance,
			when(({ active }: { active: boolean }) => active, activity),
		);

		expect(Object.keys(asked.render({ active: true }))).toEqual(["relevance", "activity"]);
		// @ts-expect-error: `active` is required by the `when`.
		expect(() => asked.render({})).not.toThrow();
	});

	it("refuses two questions with one id", () => {
		const relevance = choice({ id: "relevance", instructions: "How close?", options });

		expect(() => questions(relevance, relevance).render()).toThrow(
			"Two questions share the id relevance",
		);
	});

	it("refuses more than Clef's 64 questions a request", () => {
		const numbered = choice({
			id: "q-{n}",
			instructions: "?",
			variables: { n: render.number() },
			options,
		});
		const many = questions(each("items", numbered));
		const items = (count: number) => Array.from({ length: count });

		expect(Object.keys(many.render({ items: items(64) }))).toHaveLength(64);
		expect(() => many.render({ items: items(65) })).toThrow(
			"Clef takes 64 questions a request, not 65",
		);
	});
});

describe("about", () => {
	const text = prompt(
		section({ id: "job", title: "Job", body: "Backend Engineer" }),
		section({ id: "their-commits", level: 2, title: "Their commits", body: "" }),
	);
	const relevance = choice({
		id: "relevance-{n}",
		instructions: "Item {n}: how close is it to the job (@job), after @their-commits?",
		variables: { n: render.number() },
		options: { far: "Far.", close: "Close." },
	});

	it("reads each @id as the heading of the prompt's section with that id", () => {
		const asked = questions(each("items", relevance))
			.about(text)
			.render({ items: ["a"] });

		expect(asked["relevance-1"]?.instructions).toBe(
			"Item 1: how close is it to the job (# Job), after ## Their commits?",
		);
	});

	it("reads the references, never a value that looks like one", () => {
		const named = choice({
			id: "named",
			instructions: "Is {who} the one in @job?",
			variables: { who: render.string() },
			options: { no: "No.", yes: "Yes." },
		});

		expect(questions(named).about(text).render({ who: "@galal" }).named?.instructions).toBe(
			"Is @galal the one in # Job?",
		);
	});

	it("refuses, when tied, a reference to an id no section of the prompt has", () => {
		const other = prompt(section({ id: "job", title: "Job", body: "" }));

		expect(() => questions(when(() => true, relevance)).about(other)).toThrow(
			"Questions refer to @their-commits, the id of no section of the prompt",
		);
	});

	it("refuses to render a reference in questions tied to no prompt", () => {
		expect(() => questions(each("items", relevance)).render({ items: ["a"] })).toThrow(
			/Question relevance-\{n\} refers to @job, the id of no section of its prompt/,
		);
	});
});

describe("ClefQuestionsSchema", () => {
	const seniority = choice({
		id: "seniority",
		instructions: "What seniority does the work show?",
		options: { mid: "Mid.", senior: "Senior." },
	});

	it("reads back the questions a questionnaire renders, as JSON keeps them", () => {
		const asked = questions(seniority).render();

		expect(ClefQuestionsSchema.parse(JSON.parse(JSON.stringify(asked)))).toEqual(asked);
	});

	it("refuses a question of a kind Clef does not take", () => {
		const kept = { seniority: { type: "text", instructions: "Why?", criteria: {} } };

		expect(ClefQuestionsSchema.safeParse(kept).success).toBe(false);
	});
});
