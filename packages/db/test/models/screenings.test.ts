import { newOrgId } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import { describe, expect, it } from "vitest";

import { Applications } from "@/models/applications";
import { Screenings } from "@/models/screenings";
import type { LinkedinReport, Screening } from "@/schemas/screenings";

const applications = new Applications();
const screenings = new Screenings();

/** A LinkedIn that earned 75: two criteria read, one skipped, and a gap. */
const report: LinkedinReport = {
	silence: null,
	criteria: [
		{ criterion: "experience-relevance", weight: 35, share: 0.8, finding: "same-role" },
		{ criterion: "stability", weight: 15, share: 1, finding: "36-months-or-more" },
		{ criterion: "recommendations", weight: 10, share: null, finding: null },
	],
	flags: [{ flag: "gap", facts: { from: "2021-04", to: "2022-01", months: 9 } }],
	recommendations: [],
	answers: { "experience-relevance": { "same-role": 0.6, adjacent: 0.4 } },
	read: "# Job\n\nFrontend Engineer",
};

/** A fresh application to screen. */
async function application(): Promise<string> {
	const { userId, cv } = await candidate();
	const open = await job(newOrgId());
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
	if (applied === null) throw new Error("the candidate should have applied");
	return applied.id;
}

function screening(applicationId: string): Screening {
	return {
		applicationId,
		source: "linkedin",
		version: 1,
		score: 75,
		report,
		createdAt: 1,
	};
}

describe("Screenings", () => {
	it("saves what screening a source found, and reads it back", async () => {
		const applicationId = await application();

		await screenings.save(screening(applicationId));

		expect(await screenings.get(applicationId, "linkedin")).toEqual(screening(applicationId));
	});

	it("replaces an earlier screening of the same source", async () => {
		const applicationId = await application();
		await screenings.save(screening(applicationId));

		const again: Screening = {
			...screening(applicationId),
			version: 2,
			score: null,
			report: { ...report, silence: "too-little" },
			createdAt: 2,
		};
		await screenings.save(again);

		expect(await screenings.get(applicationId, "linkedin")).toEqual(again);
	});

	it("returns null for a source not screened yet", async () => {
		const applicationId = await application();

		expect(await screenings.get(applicationId, "cv")).toBeNull();
	});

	it("refuses a score outside 0 to 100", async () => {
		const applicationId = await application();

		await expect(screenings.save({ ...screening(applicationId), score: 101 })).rejects.toThrow();
	});
});
