import { newOrgId } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Applications } from "@/models/applications";
import { Summaries } from "@/models/summaries";
import type { Summary } from "@/schemas/summaries";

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
	return applied.id;
}

/** The CV's summary, written in both languages. */
function buildCvSummary(applicationId: ApplicationId): Summary {
	return {
		applicationId,
		subject: "cv",
		version: 1,
		textByLocale: { ar: "The Arabic summary.", en: "The English summary." },
		createdAt: 1,
	};
}

describe("Summaries", () => {
	it("has none for an application not summarised yet", async () => {
		expect(await summaries.ofApplication(await application())).toEqual([]);
	});

	it("saves a summary per subject, and reads them back with their languages", async () => {
		const applicationId = await application();
		const screening: Summary = {
			...buildCvSummary(applicationId),
			subject: "screening",
			textByLocale: { en: "Only in English." },
		};

		await summaries.save(buildCvSummary(applicationId));
		await summaries.save(screening);

		const found = await summaries.ofApplication(applicationId);
		expect(found).toHaveLength(2);
		expect(found).toEqual(expect.arrayContaining([buildCvSummary(applicationId), screening]));
	});

	it("replaces a subject's summary when it is written again", async () => {
		const applicationId = await application();
		const again: Summary = {
			...buildCvSummary(applicationId),
			version: 2,
			textByLocale: { en: "Written again." },
			createdAt: 2,
		};

		await summaries.save(buildCvSummary(applicationId));
		await summaries.save(again);

		expect(await summaries.ofApplication(applicationId)).toEqual([again]);
	});

	it("refuses an empty summary", async () => {
		const applicationId = await application();
		const empty: Summary = { ...buildCvSummary(applicationId), textByLocale: { en: "" } };

		await expect(summaries.save(empty)).rejects.toThrow();
	});
});
