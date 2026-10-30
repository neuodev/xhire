import { SAMPLES } from "@test/samples";
import { describe, expect, it } from "vitest";
import type { EmailProps } from "@/templates";

describe("EmailProps", () => {
	it("asks each template for what it needs, and nothing more", () => {
		const { link } = SAMPLES.interview;
		const emails: EmailProps[] = [
			// @ts-expect-error an invitation takes no line
			{ ...SAMPLES["assessment-invitation"], line: "start" },
			// @ts-expect-error interview needs a link
			{ template: "interview", locale: "en", name: "Galal", role: "Backend", company: "Xhire" },
			// @ts-expect-error a reminder needs a line
			{
				template: "assessment-reminder",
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
