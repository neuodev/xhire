import { SAMPLES } from "@test/samples";
import { describe, expect, it } from "vitest";
import type { EmailProps } from "@/templates";

describe("EmailProps", () => {
	it("asks each template for what it needs, and nothing more", () => {
		const { link } = SAMPLES.interview;
		const emails: EmailProps[] = [
			// @ts-expect-error assessment takes no line
			{ ...SAMPLES.assessment, line: "start" },
			// @ts-expect-error interview needs a link
			{ template: "interview", locale: "en", name: "Galal", role: "Backend", company: "Xhire" },
			// @ts-expect-error reminder needs a line
			{
				template: "reminder",
				locale: "en",
				name: "Galal",
				role: "Backend",
				company: "Xhire",
				link,
			},
		];
		expect(emails).toHaveLength(3);
	});
});
