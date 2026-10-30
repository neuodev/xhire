import { session } from "@test/agent/fixtures";
import { describe, expect, it } from "vitest";

import { getGuide } from "@/agent/tools/guides";

describe("get-guide", () => {
	it("tells the model every topic and when to read it", () => {
		expect(getGuide.description).toContain(
			"job-drafting (creating a job, or filling in a draft, with the recruiter)",
		);
	});

	it("hands over the guide to drafting a job", async () => {
		const guide = await getGuide.run(
			{ session: session(), id: crypto.randomUUID() },
			{ topic: "job-drafting" },
		);

		expect(guide.output).toMatch(/^# Drafting a job\n\nTo create a job, call create-job/u);
		expect(guide.output).toContain("7. Question: the coding question the technical interview asks");
		expect(guide.output).toContain("9. Done: say the job is ready, and offer to publish it.");
	});
});
