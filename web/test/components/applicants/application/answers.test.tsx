import { renderInEnglish } from "@test/intl";
import { describe, expect, it, vi } from "vitest";

import {
	AnswerGroup,
	Answers,
	AnswersSkeleton,
	FindingsGroup,
	Likeliest,
	Measure,
	Summary,
	SummarySkeleton,
} from "@/components/applicants/application/answers";

/** Base UI draws a tooltip only in a browser: here, its content always shows beside its trigger. */
vi.mock("@base-ui/react/tooltip", () => {
	const Part = ({ children }: { children: unknown }) => children;
	const Trigger = ({ render }: { render: unknown }) => render;
	return { Tooltip: { Root: Part, Trigger, Portal: Part, Positioner: Part, Popup: Part } };
});

/** What Clef answered of a CV: its experience clear, its seniority likelier senior than mid. */
const ANSWERS = {
	experience: { vague: 0.2, concrete: 0.8 },
	seniority: { mid: 0.36, senior: 0.64 },
};

describe("Summary", () => {
	it("leads a tab at reading size by default, in its own language's direction", () => {
		const html = renderInEnglish(<Summary text="Backend engineer at two companies." />);
		expect(html).toContain('dir="auto"');
		expect(html).toContain("text-body-lg text-ink");
		expect(html).toContain("Backend engineer at two companies.");
	});

	it("is quieter at its medium size", () => {
		expect(renderInEnglish(<Summary text="Led the rewrite." size="md" />)).toContain(
			"text-body-md text-body",
		);
	});

	it("shows nothing until it is written", () => {
		expect(renderInEnglish(<Summary text={null} />)).toBe("");
	});
});

describe("SummarySkeleton", () => {
	it("draws a full line and a half one", () => {
		const html = renderInEnglish(<SummarySkeleton />);
		expect(html).toContain("w-full");
		expect(html).toContain("w-1/2");
	});
});

describe("FindingsGroup", () => {
	it("shows its rows under its title", () => {
		const html = renderInEnglish(
			<FindingsGroup count={1}>
				<li>Galal Ahmed</li>
			</FindingsGroup>,
		);
		expect(html).toContain("What we found");
		expect(html).toContain("<li>Galal Ahmed</li>");
	});

	it("shows nothing without any findings", () => {
		expect(
			renderInEnglish(
				<FindingsGroup count={0}>
					<li>Galal Ahmed</li>
				</FindingsGroup>,
			),
		).toBe("");
	});
});

describe("AnswerGroup", () => {
	it("shows the questions answered in the order given, leaving out one not answered", () => {
		const html = renderInEnglish(
			<AnswerGroup questions={["seniority", "gap", "experience"]} answers={ANSWERS} />,
		);
		expect(html).toContain("What we found");
		expect(html.indexOf("Seniority")).toBeLessThan(html.indexOf("Work experience"));
		expect(html).toContain("Senior");
		expect(html).toContain("Clear results");
		expect(html).not.toContain("Employment gap");
	});

	it("shows nothing when none of its questions was answered", () => {
		expect(renderInEnglish(<AnswerGroup questions={["gap"]} answers={ANSWERS} />)).toBe("");
	});
});

describe("Measure", () => {
	it("insets its row by a mark's place, so it lines up with rows that have one", () => {
		const html = renderInEnglish(<Measure name="Commits">412</Measure>);
		expect(html).toMatch(/^<li class="[^"]*ps-10\.5/);
		expect(html).toContain("Commits");
		expect(html).toContain("412");
	});
});

describe("Answers", () => {
	it("draws a row per question answered, and none for one that was not", () => {
		const html = renderInEnglish(
			<ul>
				<Answers questions={["experience", "gap"]} answers={ANSWERS} />
			</ul>,
		);
		expect(html.match(/<li/g)).toHaveLength(1);
		expect(html).toContain("Work experience");
	});
});

describe("Likeliest", () => {
	it("names the likeliest option, every option's chance in Western digits on hover", () => {
		const html = renderInEnglish(<Likeliest question="seniority" answer={ANSWERS.seniority} />);
		expect(html).toContain('<span class="cursor-default">Senior</span>');
		expect(html).toContain("64%");
		expect(html).toContain("36%");
		expect(html.indexOf("64%")).toBeLessThan(html.indexOf("36%"));
	});

	it("draws the likeliest option by `mark` when given one", () => {
		const html = renderInEnglish(
			<Likeliest
				question="seniority"
				answer={ANSWERS.seniority}
				mark={(option, word) => <b data-option={option}>{word}!</b>}
			/>,
		);
		expect(html).toContain('<b data-option="senior">Senior!</b>');
	});

	it("shows nothing without an answer, or with one of no options", () => {
		expect(renderInEnglish(<Likeliest question="seniority" answer={null} />)).toBe("");
		expect(renderInEnglish(<Likeliest question="seniority" answer={undefined} />)).toBe("");
		expect(renderInEnglish(<Likeliest question="seniority" answer={{}} />)).toBe("");
	});
});

describe("AnswersSkeleton", () => {
	it("draws the rows of a group, hidden from screen readers", () => {
		const html = renderInEnglish(<AnswersSkeleton />);
		expect(html).toMatch(/^<div aria-hidden="true"/);
		expect(html).toContain("<section");
	});
});
