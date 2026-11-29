import { ApplicationIdSchema } from "@xhire/common";
import { findDeploymentByWorkflowId } from "@xhire/workflows";
import { describe, expect, it } from "vitest";

import { summaryWorkflowId } from "@/workflows/application/summary";

/** The application the ids are of. */
const APPLICATION_ID = ApplicationIdSchema.parse("0b6f2c9e-1d3a-4e5b-8c7d-9f0a1b2c3d4e");

describe("summaryWorkflowId", () => {
	it("names one run per application and subject, on its deployment", () => {
		expect(
			summaryWorkflowId({ deployment: "main", applicationId: APPLICATION_ID, subject: "cv" }),
		).toBe("main:summary-0b6f2c9e-1d3a-4e5b-8c7d-9f0a1b2c3d4e-cv");
		expect(
			summaryWorkflowId({
				deployment: "preview",
				applicationId: APPLICATION_ID,
				subject: "screening",
			}),
		).toBe("preview:summary-0b6f2c9e-1d3a-4e5b-8c7d-9f0a1b2c3d4e-screening");
	});

	it("carries its deployment, which its activities read their data's from", () => {
		const id = summaryWorkflowId({
			deployment: "preview",
			applicationId: APPLICATION_ID,
			subject: "technical",
		});

		expect(findDeploymentByWorkflowId(id)).toBe("preview");
	});
});
