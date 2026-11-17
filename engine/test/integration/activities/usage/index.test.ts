/** recordUsage against the models on a local SQLite database, as `pnpm engine dev` runs it. */
import { application, memoryDb } from "@test/db";
import { type ApplicationId, type JobId, newUsageId, type OrgId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { ModelUsage } from "@xhire/db/schemas";
import { times } from "remeda";
import { beforeAll, describe, expect, it } from "vitest";

import { loadApplication } from "@/activities/application";
import { recordUsage } from "@/activities/usage";

beforeAll(() => {
	memoryDb();
});

/**
 * Clef reading an application's CV, at `position` in the order it was made: 4,526 input tokens
 * at $0.24 per million → 4,526 / 1,000,000 × 0.24 = $0.00108624.
 */
function cvRequest({
	applicationId,
	orgId,
	jobId,
	position,
}: {
	applicationId: ApplicationId;
	orgId: OrgId;
	jobId: JobId;
	position: number;
}): ModelUsage {
	return {
		id: newUsageId(),
		orgId,
		jobId,
		applicationId,
		sessionId: null,
		phase: "analysis",
		task: "cv",
		provider: "cloudflare",
		model: "clef",
		mode: "direct",
		inputTokens: 4_526,
		outputTokens: 0,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
		audioMs: 0,
		characters: 0,
		inputPrice: 0.24,
		outputPrice: 0,
		cacheWritePrice: 0,
		cacheReadPrice: 0,
		audioPrice: 0,
		characterPrice: 0,
		costUsd: 0.00108624,
		prompt: `prompts/${applicationId}/cv.txt`,
		createdAt: position,
	};
}

describe("recordUsage", () => {
	it("records each request's cost, readable back through the models, once however often", async () => {
		const { applicationId, orgId, jobId } = await loadApplication(
			await application({ linkedin: null }),
		);
		const request = cvRequest({ applicationId, orgId, jobId, position: 1 });

		await recordUsage([request]);
		await recordUsage([request]);

		expect(await models.usage.ofApplication(applicationId)).toEqual([request]);
	});

	/**
	 * The analysis that failed on the preview: 9 requests × 26 columns = 234 parameters, more than
	 * D1 binds to a statement (100). The local SQLite these tests run on binds 32,766, so only the
	 * models' own limit (MAX_PARAMETERS) makes it fail here as it did there.
	 */
	it("records an analysis's 9 requests, more than one statement binds on D1", async () => {
		const { applicationId, orgId, jobId } = await loadApplication(
			await application({ linkedin: null }),
		);
		const requests = times(9, (position) => cvRequest({ applicationId, orgId, jobId, position }));

		await recordUsage(requests);

		expect(await models.usage.ofApplication(applicationId)).toEqual(requests);
	});
});
