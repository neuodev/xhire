import { newOrgId } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Applications } from "@/models/applications";
import { Summaries } from "@/models/summaries";
import { type Summary, SummarySchema } from "@/schemas/summaries";

/** The model under test. */
const summaries = new Summaries();

/** What makes the applications summarised. */
const applications = new Applications();

/** A fresh application to summarise. */
async function application(): Promise<ApplicationId> {
	const { userId, cv } = await candidate();
	const open = await job(newOrgId());
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
	if (applied === null) throw new Error("the candidate should have applied");
	return applied.id;
}

/** The CV's summary of the application. */
function buildCvSummary(applicationId: ApplicationId): Summary {
	return {
		applicationId,
		subject: "cv",
		version: 1,
		text: "Five years building payment services in Go, the last two leading a team of four.",
		createdAt: 1,
	};
}

describe("Summaries", () => {
	it("saves each subject's summary, and reads them back in one go", async () => {
		const applicationId = await application();
		const screening: Summary = {
			applicationId,
			subject: "screening",
			version: 1,
			text: "Explained the ledger's design clearly, but could not say how it handles retries.",
			createdAt: 2,
		};

		await summaries.save(buildCvSummary(applicationId));
		await summaries.save(screening);

		const found = await summaries.ofApplication(applicationId);
		expect(found).toHaveLength(2);
		expect(found).toEqual(expect.arrayContaining([buildCvSummary(applicationId), screening]));
	});

	it("replaces an earlier summary of the same subject", async () => {
		const applicationId = await application();
		await summaries.save(buildCvSummary(applicationId));

		const again: Summary = {
			...buildCvSummary(applicationId),
			version: 2,
			text: "Rewritten.",
			createdAt: 3,
		};
		await summaries.save(again);

		expect(await summaries.ofApplication(applicationId)).toEqual([again]);
	});

	it("finds nothing before a summary is written, nor another application's", async () => {
		const applicationId = await application();
		await summaries.save(buildCvSummary(await application()));

		expect(await summaries.ofApplication(applicationId)).toEqual([]);
	});

	it("refuses an empty summary and a subject it does not know", async () => {
		const applicationId = await application();
		const assessment = { ...buildCvSummary(applicationId), subject: "assessment" };

		await expect(summaries.save({ ...buildCvSummary(applicationId), text: "" })).rejects.toThrow();
		expect(SummarySchema.safeParse(assessment).success).toBe(false);
	});
});
