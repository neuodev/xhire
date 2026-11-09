import { renderInEnglish } from "@test/intl";
import type { StageStates } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import type { Address } from "@/components/applicants/application/address";
import { ApplicationPanel } from "@/components/applicants/application/panel";

/** An applicant analysed, then assigned the assessment with no screening interview. */
const STATES: StageStates = {
	analysis: "analyzed",
	screening: null,
	assessment: "assigned",
	technical: null,
};

/** The panel at an address, as markup. */
function panel(address: Address, states = STATES): string {
	return renderInEnglish(
		<ApplicationPanel
			address={address}
			states={states}
			overview="overview panel"
			analysis={(view) => `${view} findings`}
			screening={(state) => `the interview, ${state}`}
			assessment={(view, state) => `${view} of the submission, ${state}`}
			technical={(state) => `the review, ${state}`}
		/>,
	);
}

describe("ApplicationPanel", () => {
	it("shows the overview on its tab", () => {
		expect(panel({ tab: "overview", view: null })).toBe("overview panel");
	});

	it("shows the interview once the applicant is in the stage", () => {
		expect(panel({ tab: "screening", view: null }, { ...STATES, screening: "completed" })).toBe(
			"the interview, completed",
		);
	});

	it("shows the analysis at its view", () => {
		expect(panel({ tab: "analysis", view: "github" })).toBe("github findings");
	});

	it("shows the assessment at its view and where the applicant stands in it", () => {
		expect(panel({ tab: "assessment", view: "instructions" })).toBe(
			"instructions of the submission, assigned",
		);
	});

	it("shows the technical interview once the applicant is in the stage", () => {
		expect(panel({ tab: "technical", view: null }, { ...STATES, technical: "invited" })).toBe(
			"the review, invited",
		);
	});

	it("shows a stage with no sign of the applicant, with no rail beside it", () => {
		const html = panel({ tab: "screening", view: null });
		expect(html).toContain(">Screening interview</h1>");
		expect(html).toContain("No activity");
		expect(html).not.toContain("<aside");
	});
});
