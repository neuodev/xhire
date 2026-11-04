import { describe, expect, it } from "vitest";

import { revision } from "@/interview/shared";

describe("revision", () => {
	it("lists the rules the last plan broke, with why, and asks for the plan again, fixed", () => {
		const text = revision.render({
			failed: [
				{ key: "grounded", rationale: "The AI question is generic." },
				{ key: "must-minutes", rationale: "Your must questions take 9 minutes, of at most 6." },
			],
		});

		expect(text).toContain("# Your last plan broke these rules");
		expect(text).toContain(
			"- grounded: The AI question is generic.\n- must-minutes: Your must questions take 9 minutes, of at most 6.",
		);
		expect(text).toContain("Write the whole plan again.");
		expect(text).toContain("share the must minutes out again first");
	});
});
