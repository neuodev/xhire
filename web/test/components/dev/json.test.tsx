import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { type Fold, Json } from "@/components/dev/json";

/** A tree open all the way, with no buttons to press. */
const OPEN: Fold = {
	open: Number.POSITIVE_INFINITY,
	drawn: 0,
	expand: () => undefined,
	collapse: () => undefined,
};

/** The tree of this value, as HTML. */
function renderTree(value: unknown): string {
	return renderToStaticMarkup(<Json value={value} fold={OPEN} />);
}

describe("Json", () => {
	it("colours a key as a property, its colon as text", () => {
		const html = renderTree({ type: 1 });

		expect(html).toContain('<span class="text-syntax-property">type</span>');
		expect(html).toContain('<span class="text-body">: </span>');
	});

	it.each([
		["a string, quoted", "choice", '<span class="text-syntax-string">&quot;choice&quot;</span>'],
		["a number", 100, '<span class="text-syntax-number">100</span>'],
		["true", true, '<span class="text-syntax-keyword">true</span>'],
		["false", false, '<span class="text-syntax-keyword">false</span>'],
		["null", null, '<span class="text-syntax-keyword">null</span>'],
	])("colours %s by its JSON type", (_name, value, expected) => {
		expect(renderTree({ value })).toContain(expected);
	});

	it("shows undefined as JSON's null", () => {
		expect(renderTree(undefined)).toContain('<span class="text-syntax-keyword">null</span>');
	});
});
