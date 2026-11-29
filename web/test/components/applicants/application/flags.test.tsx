import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import type { Flag } from "@/applications/overview";
import {
	FlagGroup,
	FlagText,
	FoundFlags,
	flagKey,
	RowGroup,
} from "@/components/applicants/application/flags";

/** A gap on LinkedIn: its months by name, its length a number. */
const GAP: Flag = {
	kind: "gap",
	details: { from: "2021-04", to: "2022-01", months: 9 },
	found: { tab: "analysis", view: "linkedin" },
};

/** A secret committed to the submission: a path, which is no month. */
const SECRET: Flag = {
	kind: "committed-secret",
	details: { path: "config/prod.env" },
	found: { tab: "assessment", view: "code" },
};

/** A profile made a month ago, whose message counts the months in the plural. */
const NEW_PROFILE: Flag = {
	kind: "new-profile",
	details: { months: 1 },
	found: { tab: "analysis", view: "linkedin" },
};

describe("RowGroup", () => {
	it("shows its title, its icon and its rows", () => {
		const html = renderInEnglish(
			<RowGroup icon={<i>mark</i>} title="Repositories">
				<li>queue-kit</li>
			</RowGroup>,
		);
		expect(html).toContain("Repositories");
		expect(html).toContain('<span class="me-1 flex"><i>mark</i></span>');
		expect(html).toContain("<li>queue-kit</li>");
	});

	it("shows its count in Western digits when given one", () => {
		const html = renderInEnglish(
			<RowGroup icon={null} title="Commits" count={1240}>
				<li>queue-kit</li>
			</RowGroup>,
		);
		expect(html).toContain("1,240");
	});

	it("shows nothing with a count of none", () => {
		const html = renderInEnglish(
			<RowGroup icon={null} title="Repositories" count={0}>
				<li>queue-kit</li>
			</RowGroup>,
		);
		expect(html).toBe("");
	});
});

describe("FlagGroup", () => {
	it("shows its rows under the flags' title and count", () => {
		const html = renderInEnglish(
			<FlagGroup count={2}>
				<li>Gap</li>
			</FlagGroup>,
		);
		expect(html).toContain("Flags");
		expect(html).toContain(">2<");
	});

	it("shows nothing without any flags", () => {
		expect(
			renderInEnglish(
				<FlagGroup count={0}>
					<li>Gap</li>
				</FlagGroup>,
			),
		).toBe("");
	});
});

describe("FoundFlags", () => {
	it("draws a row per flag, which opens nothing", () => {
		const html = renderInEnglish(<FoundFlags flags={[GAP, SECRET]} />);
		expect(html.match(/<li/g)).toHaveLength(2);
		expect(html).toContain("Gap");
		expect(html).toContain("Committed secret");
		expect(html).not.toContain("<a ");
	});

	it("shows nothing without any flags", () => {
		expect(renderInEnglish(<FoundFlags flags={[]} />)).toBe("");
	});
});

describe("flagKey", () => {
	it("joins what a flag is with the details behind it", () => {
		expect(flagKey(GAP)).toBe("gap:2021-04,2022-01,9");
		expect(flagKey(SECRET)).toBe("committed-secret:config/prod.env");
	});
});

describe("FlagText", () => {
	it("writes a month by its name and a number in Western digits", () => {
		const html = renderInEnglish(<FlagText flag={GAP} />);
		expect(html).toContain("text-warning");
		expect(html).toContain("No role listed, Apr 2021 to Jan 2022, 9 months");
	});

	it("counts a number for its plural", () => {
		expect(renderInEnglish(<FlagText flag={NEW_PROFILE} />)).toContain("Created 1 month ago");
	});

	it("keeps a value that is no month as it is", () => {
		expect(renderInEnglish(<FlagText flag={SECRET} />)).toContain("config/prod.env");
	});
});
