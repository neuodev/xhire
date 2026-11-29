import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { ApplicationAnalysisSkeleton } from "@/components/applicants/application/analysis";
import { ApplicationAssessmentSkeleton } from "@/components/applicants/application/assessment";
import { ApplicationScreeningSkeleton } from "@/components/applicants/application/screening";
import { ApplicationPartSkeleton } from "@/components/applicants/application/skeleton";
import { ApplicationTechnicalSkeleton } from "@/components/applicants/application/technical";

describe("ApplicationPartSkeleton", () => {
	it("draws the overview as the document and its rail, telling screen readers it loads", () => {
		const html = renderInEnglish(
			<ApplicationPartSkeleton address={{ tab: "overview", view: null }} />,
		);
		expect(html).toContain('role="status"');
		expect(html).toContain("Loading the applicant");
		for (const label of ["Location", "Email", "Phone", "Skills"]) expect(html).toContain(label);
		expect(html).toContain("size-8 rounded-full");
	});

	it("draws each stage's part in that stage's own shape, at its view", () => {
		expect(
			renderInEnglish(<ApplicationPartSkeleton address={{ tab: "analysis", view: "github" }} />),
		).toBe(renderInEnglish(<ApplicationAnalysisSkeleton />));
		expect(
			renderInEnglish(<ApplicationPartSkeleton address={{ tab: "screening", view: null }} />),
		).toBe(renderInEnglish(<ApplicationScreeningSkeleton />));
		expect(
			renderInEnglish(
				<ApplicationPartSkeleton address={{ tab: "assessment", view: "instructions" }} />,
			),
		).toBe(renderInEnglish(<ApplicationAssessmentSkeleton view="instructions" />));
		expect(
			renderInEnglish(<ApplicationPartSkeleton address={{ tab: "technical", view: null }} />),
		).toBe(renderInEnglish(<ApplicationTechnicalSkeleton />));
	});
});
