import { describe, expect, it } from "vitest";

import { prompt, render, section, variant } from "@/prompt";

describe("section", () => {
	it("renders an untitled section as its body alone", () => {
		const compiled = section({ body: "You are a helpful assistant." });

		expect(compiled.render({})).toBe("You are a helpful assistant.");
		expect(compiled.title).toBeNull();
		expect(compiled.variables.size).toBe(0);
	});

	it("renders a titled section under a Markdown heading", () => {
		const compiled = section({ title: "Output rules", body: "Respond in plain text." });

		expect(compiled.render({})).toBe("# Output rules\n\nRespond in plain text.");
	});

	it("renders multiline values without accidental indentation", () => {
		const compiled = section({
			title: "Dialog",
			body: `
				Before
				{dialog}
				After
			`,
			variables: { dialog: render.string() },
		});

		expect(compiled.render({ dialog: "line one\nline two" })).toBe(
			"# Dialog\n\nBefore\nline one\nline two\nAfter",
		);
	});

	it("renders a sub-section under its level's heading, its title filled from its values", () => {
		const compiled = section({
			level: 2,
			title: "Repository {n}: {name}",
			body: "Stars: {stars}",
			variables: { n: render.number(), name: render.string(), stars: render.number() },
		});

		expect(compiled.render({ n: 1, name: "ledger", stars: 12 })).toBe(
			"## Repository 1: ledger\n\nStars: 12",
		);
	});

	it("renders a list of values as sub-sections, a section being a renderer", () => {
		const repository = section({
			level: 2,
			title: "Repository {name}",
			body: "Stars: {stars}",
			variables: { name: render.string(), stars: render.number() },
		});
		const repositories = section({
			title: "Repositories",
			body: "{repositories}",
			variables: { repositories: render.array(repository, "(none)", "\n\n") },
		});

		expect(
			repositories.render({
				repositories: [
					{ name: "ledger", stars: 12 },
					{ name: "dotfiles", stars: 0 },
				],
			}),
		).toBe(
			"# Repositories\n\n## Repository ledger\n\nStars: 12\n\n## Repository dotfiles\n\nStars: 0",
		);
		expect(repositories.render({ repositories: [] })).toBe("# Repositories\n\n(none)");
	});

	it("rejects a heading level Markdown has not, and a title placeholder without a renderer", () => {
		expect(() => section({ level: 0, title: "Top", body: "" })).toThrow(/level 0 is not 1 to 6/);
		expect(() => section({ level: 7, title: "Deep", body: "" })).toThrow(/level 7/);
		expect(() => section({ title: "Repository {n}", body: "" })).toThrow(
			/placeholder \{n\} has no renderer/,
		);
	});

	it("supports repeated placeholders", () => {
		const compiled = section({ body: "{value} / {value}", variables: { value: render.string() } });

		expect(compiled.render({ value: "same" })).toBe("same / same");
	});

	it("rejects undeclared placeholders", () => {
		expect(() => section({ body: "{missing}" })).toThrow(
			"Prompt placeholder {missing} has no renderer",
		);
	});

	it("rejects unused declarations", () => {
		expect(() => section({ body: "plain", variables: { unused: render.string() } })).toThrow(
			"Prompt renderer unused has no placeholder",
		);
	});

	it("rejects invalid titles", () => {
		expect(() => section({ title: "", body: "" })).toThrow("Prompt title  is invalid");
		expect(() => section({ title: "# Nested", body: "" })).toThrow(
			"Prompt title # Nested is invalid",
		);
		expect(() => section({ title: "Two\nlines", body: "" })).toThrow(
			"Prompt title Two\nlines is invalid",
		);
		expect(() => section({ title: " Padded", body: "" })).toThrow(
			"Prompt title  Padded is invalid",
		);
	});

	it("rejects missing inputs", () => {
		const compiled = section({ body: "{value}", variables: { value: render.string() } });

		expect(() => Reflect.apply(compiled.render, undefined, [{}])).toThrow(
			"Prompt value value is missing",
		);
	});
});

describe("prompt", () => {
	it("composes sections in order with intersected inputs", () => {
		const shared = render.string();
		const first = section({ body: "{shared}", variables: { shared } });
		const second = section({
			title: "Second",
			body: "{other} {shared}",
			variables: { other: render.string(), shared },
		});

		expect(prompt(first, second).render({ shared: "A", other: "B" })).toBe("A\n\n# Second\n\nB A");
	});

	it("lists the headings of its sections with an id, for questions to refer to", () => {
		const job = section({ id: "job", title: "Job", body: "Backend Engineer" });
		const commits = section({ id: "commits", level: 2, title: "Their commits", body: "" });
		const notes = section({ title: "Notes", body: "" });

		expect(prompt(job, commits, notes).headings).toEqual(
			new Map([
				["job", "# Job"],
				["commits", "## Their commits"],
			]),
		);
	});

	it("refuses an id that is not kebab-case, without a title, or with a varying title", () => {
		expect(() => section({ id: "Job", title: "Job", body: "" })).toThrow(/not kebab-case/);
		expect(() => section({ id: "identity", body: "You are…" })).toThrow(/has an id but no title/);
		expect(() =>
			section({
				id: "repository",
				title: "Repository {name}",
				body: "",
				variables: { name: render.string() },
			}),
		).toThrow(/its title takes no placeholder/);
	});

	it("refuses two sections of one id", () => {
		const first = section({ id: "job", title: "Job", body: "" });
		const second = section({ id: "job", title: "Role", body: "" });

		expect(() => prompt(first, second)).toThrow("Two prompt sections have the id job");
	});

	it("renders an empty composition", () => {
		expect(prompt().render()).toBe("");
	});

	describe("references", () => {
		const coding = section({ id: "coding", title: "Coding", body: "Brief the question." });

		it("reads each @id in a section's text as its section's heading", () => {
			const flow = section({ title: "Flow", body: "Hold it as @coding says (@coding)." });

			expect(prompt(flow, coding).render()).toBe(
				"# Flow\n\nHold it as # Coding says (# Coding).\n\n# Coding\n\nBrief the question.",
			);
		});

		it("never reads values, nor an address, for references", () => {
			const note = section({
				body: "Write to team@xhire.com about {code}",
				variables: { code: render.string() },
			});

			expect(prompt(note, coding).render({ code: "@coding" })).toContain(
				"Write to team@xhire.com about @coding",
			);
		});

		it("refuses a reference to an id none of its sections has", () => {
			const flow = section({ body: "As @review says." });

			expect(() => prompt(flow, coding)).toThrow(
				"Prompt refers to @review, the id of none of its sections",
			);
		});

		it("reads references in a section left in or out, and in each case of a variant", () => {
			const optional = section.when(
				({ live }: { live: boolean }) => live,
				section({ body: "See @coding." }),
			);
			const chosen = variant({
				variable: "policy",
				discriminator: "mode",
				cases: {
					brief: section({ title: "Policy", body: "Brief as @coding says." }),
					skip: section({ title: "Policy", body: "Skip it." }),
				},
			});
			const compiled = prompt(optional, chosen, coding);

			expect(compiled.render({ live: true, policy: { mode: "brief" } })).toContain(
				"See # Coding.\n\n# Policy\n\nBrief as # Coding says.",
			);
			expect(compiled.render({ live: false, policy: { mode: "skip" } })).toBe(
				"# Policy\n\nSkip it.\n\n# Coding\n\nBrief the question.",
			);
		});
	});

	it("rejects conflicting declarations", () => {
		const first = section({ body: "{value}", variables: { value: render.string() } });
		const second = section({
			body: "{value}",
			variables: { value: render.custom((value: string) => value.toUpperCase()) },
		});

		expect(() => prompt(first, second)).toThrow("Prompt renderer value conflicts across sections");
	});
});

describe("section.when", () => {
	const intro = section({ body: "You are an interviewer." });
	const rules = section({
		title: "Rules",
		body: "Ask {count} questions.",
		variables: { count: render.number() },
	});
	const compiled = prompt(
		intro,
		section.when(({ strict }: { strict: boolean }) => strict, rules),
		section({ body: "Begin." }),
	);

	it("renders the section when its values call for it", () => {
		expect(compiled.render({ strict: true, count: 3 })).toBe(
			"You are an interviewer.\n\n# Rules\n\nAsk 3 questions.\n\nBegin.",
		);
	});

	it("leaves no gap where it left the section out", () => {
		expect(compiled.render({ strict: false, count: 3 })).toBe("You are an interviewer.\n\nBegin.");
	});

	it("keeps what the section declares, for the prompt's own checks", () => {
		const optional = section.when(() => true, rules);

		expect(optional.title).toBe("Rules");
		expect(optional.variables).toBe(rules.variables);
	});
});

describe("variant", () => {
	const generated = section({ title: "Subject", body: "Generate a concise subject." });
	const fixed = section({
		title: "Subject",
		body: "Use {subject} exactly.",
		variables: { subject: render.json<string>() },
	});
	const combined = section({
		title: "Subject",
		body: "Combine these subjects:\n{subjects}",
		variables: { subjects: render.json<readonly string[]>() },
	});
	const compiled = variant({
		variable: "policy",
		discriminator: "mode",
		cases: { generate: generated, fixed, combine: combined },
	});

	it("renders the section selected by a discriminated raw value", () => {
		expect(compiled.render({ policy: { mode: "fixed", subject: "Action required" } })).toBe(
			'# Subject\n\nUse "Action required" exactly.',
		);
		expect(
			compiled.render({ policy: { mode: "combine", subjects: ["First", "Second"] } }),
		).toContain('[\n  "First",\n  "Second"\n]');
	});

	it("rejects a value that is not an object", () => {
		expect(() => Reflect.apply(compiled.render, undefined, [{ policy: "fixed" }])).toThrow(
			"Prompt variant policy requires an object",
		);
	});

	it("rejects missing and unknown discriminator values", () => {
		expect(() => Reflect.apply(compiled.render, undefined, [{ policy: {} }])).toThrow(
			"Prompt variant policy requires string discriminator mode",
		);
		expect(() =>
			Reflect.apply(compiled.render, undefined, [{ policy: { mode: "unknown" } }]),
		).toThrow("Prompt variant policy has no case unknown");
	});

	it("rejects cases with different titles", () => {
		expect(() =>
			variant({
				variable: "policy",
				discriminator: "mode",
				cases: { generate: generated, fixed: section({ title: "Other", body: "Other" }) },
			}),
		).toThrow("Prompt variant cases must use the same title");
	});

	it("rejects a variant without cases", () => {
		expect(() => variant({ variable: "policy", discriminator: "mode", cases: {} })).toThrow(
			"Prompt variant requires a case",
		);
	});
});
