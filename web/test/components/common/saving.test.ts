import { describe, expect, it } from "vitest";

import { textSide } from "@/components/common/saving";

describe("textSide", () => {
	it("takes the input's own direction when it sets one", () => {
		expect(textSide("ltr", "احمد")).toBe("ltr");
		expect(textSide("rtl", "Ahmed")).toBe("rtl");
	});

	it("goes by the text's first letter", () => {
		expect(textSide(undefined, "احمد غيط")).toBe("rtl");
		expect(textSide(undefined, "Ahmed")).toBe("ltr");
		expect(textSide(undefined, "12 احمد")).toBe("rtl");
	});

	it("runs a number left to right, as the browser lays it out, on any page", () => {
		expect(textSide(undefined, "3")).toBe("ltr");
		expect(textSide(undefined, "20,000")).toBe("ltr");
	});

	it("follows the page with nothing typed", () => {
		expect(textSide(undefined, "")).toBeUndefined();
		expect(textSide(undefined, "   ")).toBeUndefined();
		expect(textSide(undefined, undefined)).toBeUndefined();
	});
});
