import { describe, expect, it } from "vitest";

import { render } from "@/prompt";

describe("render", () => {
	it("preserves string bytes", () => {
		expect(render.string().render(" <unsafe>\n ")).toBe(" <unsafe>\n ");
	});

	it("renders empty and populated arrays", () => {
		const bullets = render.array((value: string) => `- ${value}`, "(none)");
		expect(bullets.render([])).toBe("(none)");
		expect(bullets.render(["one", "two"])).toBe("- one\n- two");
	});

	it("supports identity arrays and renderer composition", () => {
		expect(render.array<number>().render([1, 2])).toBe("1\n2");
		expect(render.array<number>().render([])).toBe("(none)");
		expect(render.array(render.string()).render(["one", "two"])).toBe("one\ntwo");
	});

	it("supports a custom separator after the empty fallback", () => {
		expect(render.array(String, "empty", ", ").render([1, 2])).toBe("1, 2");
	});

	it("passes each array value index to its projector", () => {
		const numbered = render.array((value: string, index) => `${index + 1}. ${value}`, "none");
		expect(numbered.render(["first", "second"])).toBe("1. first\n2. second");
	});

	it("renders optional strings with an explicit fallback", () => {
		const summary = render.optionalString("not started");
		expect(summary.render(undefined)).toBe("not started");
		expect(summary.render(null)).toBe("not started");
		expect(summary.render("")).toBe("not started");
		expect(summary.render("in progress")).toBe("in progress");
	});

	it("renders numbers and boolean alternatives", () => {
		expect(render.number().render(3)).toBe("3");
		const finality = render.boolean("final", "not final");
		expect(finality.render(true)).toBe("final");
		expect(finality.render(false)).toBe("not final");
	});

	it("retains the requested number of final list values", () => {
		const values = render.pipe(render.last<number>(2), render.array(String, "none", ", "));
		expect(values.render([1, 2, 3])).toBe("2, 3");
	});

	it("serializes a typed custom projection", () => {
		const value = render.pipe(
			render.custom((input: { name: string }) => ({ label: input.name })),
			render.json(),
		);
		expect(value.render({ name: "visit" })).toBe('{\n  "label": "visit"\n}');
	});

	it("serializes arrays and preserves their empty fallback", () => {
		const values = render.pipe(
			render.array((value: number) => ({ value }), "none"),
			render.json(),
		);
		expect(values.render([])).toBe("none");
		expect(values.render([1])).toBe('[\n  {\n    "value": 1\n  }\n]');
	});

	it("serializes empty pipeline values without an upstream fallback", () => {
		const values = render.pipe(
			render.custom((_value: string): string[] => []),
			render.json(),
		);
		expect(values.render("ignored")).toBe("[]");
		expect(values.value("ignored")).toBe("[]");
	});

	it("rejects unsupported runtime values", () => {
		expect(() => Reflect.apply(render.string().render, undefined, [42])).toThrow(
			"Prompt string renderer requires a string",
		);
		expect(() =>
			Reflect.apply(render.array((value: string) => value).render, undefined, ["no"]),
		).toThrow("Prompt array renderer requires an array");
		expect(() => Reflect.apply(render.array().render, undefined, ["no"])).toThrow(
			"Prompt array renderer requires an array",
		);
		expect(() => render.custom(() => ({ value: 1 })).render(undefined)).toThrow(
			"Prompt renderer requires a final string renderer",
		);
		expect(() => render.number().render(Number.NaN)).toThrow(
			"Prompt number renderer requires a finite number",
		);
		expect(() => Reflect.apply(render.boolean("yes", "no").render, undefined, ["yes"])).toThrow(
			"Prompt boolean renderer requires a boolean",
		);
		expect(() => Reflect.apply(render.last(1).value, undefined, ["no"])).toThrow(
			"Prompt last renderer requires an array",
		);
		expect(() => render.json().render(undefined)).toThrow(
			"Prompt JSON renderer cannot serialize this value",
		);
	});
});
