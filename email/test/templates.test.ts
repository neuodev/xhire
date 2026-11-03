import { SAMPLES } from "@test/samples";
import { describe, expect, it } from "vitest";
import type { EmailProps } from "@/templates";

describe("EmailProps", () => {
	it("asks each template for what it needs, and nothing more", () => {
		const { link } = SAMPLES["screening-invitation"];
		const emails: EmailProps[] = [
			// @ts-expect-error an invitation takes no reminder type
			{ ...SAMPLES["assessment-invitation"], type: "start" },
			// @ts-expect-error an interview's invitation needs a link
			{
				template: "screening-invitation",
				locale: "en",
				name: "Galal",
				role: "Backend",
				company: "Xhire",
			},
			// @ts-expect-error a reminder needs a type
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
