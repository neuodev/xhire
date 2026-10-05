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

	it("renders an empty composition", () => {
		expect(prompt().render()).toBe("");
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
