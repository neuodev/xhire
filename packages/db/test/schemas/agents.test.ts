import { newOrgId } from "@test/fixtures";
import { job } from "@test/seed";
import { describe, expect, it } from "vitest";

import { Budgets } from "@/models/budgets";
import { Jobs } from "@/models/jobs";
import { JobSnapshotSchema, toJobSnapshot } from "@/schemas/agents";
import { NO_CAPS } from "@/schemas/budgets";

const budgets = new Budgets();
const jobs = new Jobs();

describe("toJobSnapshot", () => {
	it("keeps a job's fields, its place and skills in both languages, its caps and its link", async () => {
		const orgId = newOrgId();
		const published = await job(orgId);
		const details = await jobs.readOrgJobDetails(orgId, published.id);
		if (details === null) throw new Error("the job should exist");
		const capByStage = { ...NO_CAPS, analysis: 150 };
		const link = "https://xhire.net/ab12cd";

		const snapshot = toJobSnapshot({ job: details, capByStage, link });

		expect(snapshot).toEqual({
			id: published.id,
			status: "open",
			role: "Frontend Engineer",
			description: "Build our dashboard.",
			seniority: "mid",
			employmentType: "full-time",
			workplace: "hybrid",
			location: {
				id: details.location?.id,
				name: { ar: "القاهرة الجديدة", en: "New Cairo" },
				parent: { name: { ar: "القاهرة", en: "Cairo" } },
			},
			skills: details.skills,
			budget: capByStage,
			link,
		});
		expect(snapshot.skills.map((skill) => skill.name.en)).toEqual(["React"]);
		expect(JobSnapshotSchema.parse(snapshot)).toEqual(snapshot);
	});

	it("leaves a draft's undecided place empty, and its link too", async () => {
		const orgId = newOrgId();
		const draft = await jobs.create(orgId, (await job(orgId)).createdBy);
		const details = await jobs.readOrgJobDetails(orgId, draft.id);
		const budget = await budgets.readOrgJobBudget(orgId, draft.id);
		if (details === null || budget === null) throw new Error("the draft should exist");

		const snapshot = toJobSnapshot({ job: details, capByStage: budget.capByStage, link: null });

		expect(snapshot).toMatchObject({ status: "draft", role: null, location: null, link: null });
		expect(snapshot.skills).toEqual([]);
	});
});
