import { newOrgId } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import { describe, expect, it } from "vitest";

import { Applications } from "@/models/applications";
import { Screenings } from "@/models/screenings";
import {
	type CvReport,
	type LinkedinReport,
	type Screening,
	ScreeningSchema,
} from "@/schemas/screenings";

const applications = new Applications();
const screenings = new Screenings();

/** A LinkedIn read, with one recommendation, a gap our code measured, and Clef's answers. */
const linkedin: LinkedinReport = {
	silence: null,
	flags: [{ flag: "gap", facts: { from: "2021-04", to: "2022-01", months: 9 } }],
	recommendations: [
		{
			writer: "Mona Adel",
			headline: "Engineering Manager at Paymob",
			text: "I managed Sara for two years; she rebuilt our payouts service.",
		},
	],
	answers: {
		"timeline-match": { consistent: 0.9, "minor-differences": 0.1 },
		"relationship-1": { "managed-directly": 1 },
		"quality-1": { specific: 0.6, relevant: 0.4 },
	},
	read: "# Job\n\nFrontend Engineer",
};

/** A CV read, with Clef's answers. */
const cv: CvReport = {
	silence: null,
	answers: { seniority: { senior: 0.8, mid: 0.2 } },
	read: "# Job\n\nFrontend Engineer\n\n# Candidate's CV\n\nSara Ahmed",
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

function linkedinScreening(applicationId: string): Screening {
	return { applicationId, source: "linkedin", version: 2, report: linkedin, createdAt: 1 };
}

describe("Screenings", () => {
	it("saves what screening each source found, and reads it back", async () => {
		const applicationId = await application();
		const read: Screening = { applicationId, source: "cv", version: 1, report: cv, createdAt: 1 };

		await screenings.save(linkedinScreening(applicationId));
		await screenings.save(read);

		expect(await screenings.get(applicationId, "linkedin")).toEqual(
			linkedinScreening(applicationId),
		);
		expect(await screenings.get(applicationId, "cv")).toEqual(read);
	});

	it("replaces an earlier screening of the same source", async () => {
		const applicationId = await application();
		await screenings.save(linkedinScreening(applicationId));

		const again: Screening = {
			applicationId,
			source: "linkedin",
			version: 3,
			report: { ...linkedin, silence: "unreadable", answers: {}, read: "" },
			createdAt: 2,
		};
		await screenings.save(again);

		expect(await screenings.get(applicationId, "linkedin")).toEqual(again);
	});

	it("returns null for a source not screened yet", async () => {
		const applicationId = await application();

		expect(await screenings.get(applicationId, "cv")).toBeNull();
	});

	it("refuses a report in another source's shape", async () => {
		const applicationId = await application();
		const crossed = { ...linkedinScreening(applicationId), source: "cv" };

		expect(ScreeningSchema.safeParse(crossed).success).toBe(false);
	});
});
