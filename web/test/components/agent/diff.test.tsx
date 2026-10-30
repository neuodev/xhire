import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import type { DiffLine } from "@/components/agent/calls";
import { blocksOf, Changes, fencedOf } from "@/components/agent/diff";

/** An unchanged line. */
function same(text: string): DiffLine {
	return { kind: "same", text };
}

describe("fencedOf", () => {
	it("reads fences and the lines between them as code, the rest as Markdown", () => {
		const lines = ["Run it:", "```sh", "pnpm dev", "```", "Done."].map(same);

		expect(fencedOf(lines)).toEqual([false, true, true, true, false]);
	});
});

describe("blocksOf", () => {
	it("joins lines that follow one another and share a kind, and code apart from text", () => {
		const removed = (text: string): DiffLine => ({ kind: "removed", text });
		const lines = [
			same("Intro"),
			removed("## Perks"),
			removed(""),
			removed("- Gym"),
			removed("```"),
			removed("x"),
			removed("```"),
			{ kind: "added", text: "## Benefits" } satisfies DiffLine,
		];

		expect(
			blocksOf(lines).map(({ kind, fenced, lines: joined }) => [kind, fenced, joined.length]),
		).toEqual([
			["same", false, 1],
			["removed", false, 3],
			["removed", true, 3],
			["added", false, 1],
		]);
	});
});

describe("Changes", () => {
	it("sets a block's heading and list as one piece of Markdown, and draws no blank block", () => {
		const added = ["Why join this role", "", "- Remote-first culture", "- Yearly bonuses"].map(
			(text): DiffLine => ({ kind: "added", text }),
		);
		const lines = [same("Mentoring others."), same(""), ...added];

		const html = renderInEnglish(<Changes changes={[{ field: "description", hunks: [lines] }]} />);

		expect(html).toContain('<p dir="auto">Why join this role</p>\n<ul>');
		expect(html.match(/bg-diff-add"/g)).toHaveLength(1);
		expect(html.match(/px-3 py-1\.5/g)).toHaveLength(2);
	});

	it("draws a changed line as Markdown, the words that changed marked in its shade", () => {
		const added: DiffLine = {
			kind: "added",
			text: "around **six years** of",
			parts: [
				{ text: "around **", changed: false },
				{ text: "six", changed: true },
				{ text: " years** of", changed: false },
			],
		};

		const html = renderInEnglish(
			<Changes changes={[{ field: "description", hunks: [[added]] }]} />,
		);

		expect(html).toContain(
			'<strong><mark class="rounded-xs text-inherit bg-diff-add-word">six</mark> years</strong>',
		);
		expect(html).toContain('<span class="sr-only">Added: </span>');
		expect(html).not.toContain("**");
	});

	it("draws a line inside a code fence as written", () => {
		const lines = ["```ts", "const **a** = 1;", "```"].map(same);

		const html = renderInEnglish(<Changes changes={[{ field: "instructions", hunks: [lines] }]} />);

		expect(html).toContain("const **a** = 1;");
	});
});
