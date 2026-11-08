import { renderInEnglish } from "@test/intl";
import { newApplicationId, newJobId, route } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
	ADDRESSES,
	type Address,
	addressKey,
	addressQuery,
} from "@/components/applicants/application/address";
import { ApplicationTabs, ApplicationTabsSkeleton } from "@/components/applicants/application/tabs";

/** The address's query in each test. */
const search = vi.hoisted(() => ({ query: "" }));

vi.mock("next/navigation", () => ({
	useSearchParams: () => new URLSearchParams(search.query),
}));

/** The job the application is to. */
const JOB_ID = newJobId();

/** The application the tabs are of. */
const APPLICATION_ID = newApplicationId();

/** The application's page. */
const PAGE = route("rApplicant", { id: JOB_ID, applicationId: APPLICATION_ID });

/** An applicant analysed, screened, and not at the rest. */
const STATES: StageStates = {
	analysis: "analyzed",
	screening: "expired",
	assessment: null,
	technical: null,
};

/** Each part's panel, named by its tab so a test can tell which shows. */
const PANELS = Object.fromEntries(
	ADDRESSES.map((address) => [addressKey(address), `${address.tab} panel`]),
);

/** The tabs at an address, as markup. */
function tabs(address: Address, readme = true): string {
	search.query = new URLSearchParams(addressQuery(address.tab, address.view)).toString();
	return renderInEnglish(
		<ApplicationTabs
			jobId={JOB_ID}
			applicationId={APPLICATION_ID}
			states={STATES}
			readme={readme}
		/>,
	);
}

/** The anchor tag linking to a query on the application's page. */
function linkTo(html: string, query: string): string {
	const href = `href="${PAGE}${query}"`.replaceAll("&", "&amp;");
	const start = html.indexOf(href);
	expect(start).toBeGreaterThan(-1);
	return html.slice(html.lastIndexOf("<a", start), html.indexOf(">", start));
}

/** The markup of the skeleton at the query in the address. */
function skeleton(query: string): string {
	search.query = query;
	return renderInEnglish(<ApplicationTabsSkeleton panels={PANELS} />);
}

beforeEach(() => {
	search.query = "";
});

describe("ApplicationTabs", () => {
	it("links the overview and each stage, by the stages' names", () => {
		const html = tabs({ tab: "overview", view: null });
		expect(linkTo(html, "")).toContain('aria-current="page"');
		expect(linkTo(html, "?tab=analysis")).toContain('data-track="application-tab"');
		for (const name of [
			"Overview",
			"Candidate analysis",
			"Screening interview",
			"Assessment",
			"Technical interview",
		])
			expect(html).toContain(name);
	});

	it("marks the open tab alone", () => {
		const html = tabs({ tab: "technical", view: null });
		expect(linkTo(html, "?tab=technical")).toContain('aria-current="page"');
		expect(linkTo(html, "")).not.toContain("aria-current");
	});

	it("names each stage's state, and a stage with no activity", () => {
		const html = tabs({ tab: "overview", view: null });
		expect(html).toContain('aria-label="Analysed"');
		expect(html).toContain('aria-label="Expired"');
		expect(html).toContain('aria-label="No activity"');
	});

	it("shows no views on a tab without any", () => {
		expect(tabs({ tab: "screening", view: null })).not.toContain("application-view");
	});

	it("links the open tab's views, its first without one in the address", () => {
		const html = tabs({ tab: "assessment", view: "readme" });
		expect(linkTo(html, "?tab=assessment&view=readme")).toContain('aria-current="page"');
		expect(linkTo(html, "?tab=assessment&view=instructions")).toContain(
			'data-track="application-view"',
		);
		expect(html).toContain(">Code<");
		expect(html).not.toContain(">LinkedIn<");
	});

	it("hides the README's view when there is none", () => {
		const html = tabs({ tab: "assessment", view: "code" }, false);
		expect(html).toContain(">Instructions<");
		expect(html).not.toContain(">README<");
	});
});

describe("ApplicationTabsSkeleton", () => {
	it("draws the panel the address asks for, the tab open and its views", () => {
		const html = skeleton("tab=analysis&view=github");
		expect(html).toContain("analysis panel");
		expect(html).not.toContain("overview panel");
		expect(html).toContain(">GitHub<");
		expect(html).toMatch(/aria-current="true"[^>]*>GitHub</);
	});

	it("opens on the overview, without views", () => {
		const html = skeleton("");
		expect(html).toContain("overview panel");
		expect(html).not.toContain(">CV<");
	});
});
