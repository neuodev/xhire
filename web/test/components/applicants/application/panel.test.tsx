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
function panel(address: Address): string {
	return renderInEnglish(
		<ApplicationPanel
			address={address}
			states={STATES}
			current="assessment"
			overview="overview panel"
			analysis={(view) => `${view} findings`}
		/>,
	);
}

describe("ApplicationPanel", () => {
	it("shows the overview on its tab", () => {
		expect(panel({ tab: "overview", view: null })).toBe("overview panel");
	});

	it("shows the analysis at its view", () => {
		expect(panel({ tab: "analysis", view: "github" })).toBe("github findings");
	});

	it("shows where the applicant stands on a stage they are in", () => {
		const html = panel({ tab: "assessment", view: "code" });
		expect(html).toContain(">Assessment</h1>");
		expect(html).toContain(">Assigned</p>");
		expect(html).not.toContain("No activity");
	});

	it("shows a stage with no sign of the applicant, beside the stage they are at", () => {
		const html = panel({ tab: "screening", view: null });
		expect(html).toContain(">Screening interview</h1>");
		expect(html).toContain("No activity");
		expect(html).toContain("Assessment");
	});
});
