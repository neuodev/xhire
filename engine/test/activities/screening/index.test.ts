import { application, memoryDb } from "@test/db";
import { models, type Screening } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { saveScreening } from "@/activities/screening";
import { unscored } from "@/linkedin/score";

beforeAll(() => {
	memoryDb();
});

describe("saveScreening", () => {
	it("saves what screening found, readable back through the models", async () => {
		const applicationId = await application({ linkedin: null });
		const screening: Screening = {
			applicationId,
			source: "linkedin",
			version: 1,
			createdAt: 1,
			...unscored("no-linkedin"),
		};

		await saveScreening(screening);

		expect(await models.screenings.get(applicationId, "linkedin")).toEqual(screening);
	});
});
