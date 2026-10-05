import { describe, expect, it } from "vitest";

import { dedent } from "@/prompt";

describe("dedent", () => {
	it("removes outer blank lines and common static indentation", () => {
		expect(dedent("\n    alpha\n      beta\n    gamma\n")).toBe("alpha\n  beta\ngamma");
	});

	it("normalizes CRLF and preserves intentional blank lines", () => {
		expect(dedent("\r\n  alpha\r\n\r\n  beta\r\n")).toBe("alpha\n\nbeta");
	});

	it("handles blank templates", () => {
		expect(dedent("\n   \n")).toBe("");
	});
});
