import { renderInEnglish } from "@test/intl";
import { asUserId, newApplicationId, newJobId, newLocationId } from "@xhire/common";
import type { ApplicantProgress } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { ApplicantList, type ApplicantRow, StagesSkeleton } from "@/components/applicants/list";

/** The job they applied to. */
const JOB_ID = newJobId();

/** An applicant with this name and progress. */
function row(name: string, progress: ApplicantProgress): ApplicantRow {
	return {
		id: newApplicationId(),
		jobId: JOB_ID,
		userId: asUserId("user_2Zgalal"),
		salaryMin: 20000,
		salaryMax: 30000,
		createdAt: Date.UTC(2026, 9, 24),
		experienceYears: 6,
		location: {
			id: newLocationId(),
			name: { ar: "Maadi", en: "Maadi" },
			parent: { name: { ar: "Cairo", en: "Cairo" } },
		},
		progress,
		person: { name, email: "galal@xhire.net", imageUrl: "https://xhire.net/galal.png" },
	};
}

/** The list of these applicants, as markup. */
function listOf(rows: ApplicantRow[]): string {
	return renderInEnglish(<ApplicantList jobId={JOB_ID} rows={rows} sort="newest" link={null} />);
}

describe("ApplicantList", () => {
	it("groups applicants by stage, the latest first, with each stage's count", () => {
		const html = listOf([
			row("Galal Mohamed", { stage: "analysis", state: "analyzed" }),
			row("Ahmed Ali", { stage: "assessment", state: "evaluated" }),
			row("Omar Khaled", { stage: "assessment", state: "dormant" }),
		]);

		expect(html.indexOf("Assessment</span>")).toBeLessThan(html.indexOf("Candidate analysis"));
		expect(html.indexOf("Ahmed Ali")).toBeLessThan(html.indexOf("Galal Mohamed"));
		expect(html).toMatch(/Assessment<\/span>.*?>2</);
		expect(html).toContain("Evaluated");
		expect(html).toContain("Inactive");
	});

	it("tells screen readers why an applicant stopped", () => {
		const html = listOf([row("Omar Khaled", { stage: "assessment", state: "dormant" })]);

		expect(html).toContain('aria-label="No reply to the assessment&#x27;s reminders."');
	});

	it("opens in the order the address asks for, named in its menu", () => {
		const reading = { stage: "analysis", state: "reading" } as const;
		const high = { ...row("Ahmed Ali", reading), salaryMin: 40000, salaryMax: 50000 };
		const html = renderInEnglish(
			<ApplicantList
				jobId={JOB_ID}
				rows={[high, row("Omar Khaled", reading)]}
				sort="salary"
				link={null}
			/>,
		);

		expect(html.indexOf("Omar Khaled")).toBeLessThan(html.indexOf("Ahmed Ali"));
		expect(html).toContain("Lowest salary");
	});

	it("hides a stage no one is at", () => {
		const html = listOf([row("Ahmed Ali", { stage: "screening", state: "invited" })]);

		expect(html).toContain("Screening interview");
		expect(html).not.toContain("Technical interview");
	});

	it("gives where they live and their years, or the place alone", () => {
		const applied = row("Ahmed Ali", { stage: "analysis", state: "reading" });

		expect(listOf([applied])).toContain("Maadi, Cairo, 6 yrs");
		expect(listOf([{ ...applied, experienceYears: null }])).not.toContain("yrs");
	});

	it("says none applied yet with no rows", () => {
		expect(listOf([])).toContain("No applicants yet");
	});
});

describe("StagesSkeleton", () => {
	it("draws two stages of lines, and tells screen readers they are loading", () => {
		const html = renderInEnglish(<StagesSkeleton />);

		expect(html).toContain('role="status"');
		expect(html).toContain("Loading applicants");
		expect(html.match(/<li/g)).toHaveLength(5);
	});
});
