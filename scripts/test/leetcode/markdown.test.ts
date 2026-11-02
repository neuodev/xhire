import { describe, expect, it } from "vitest";

import { fenceOf, solutionOf, statementOf } from "@/leetcode/markdown";

describe("fenceOf", () => {
	it("names a language as Markdown does, in lower case", () => {
		expect(fenceOf("Python3")).toBe("python");
		expect(fenceOf("pythondata")).toBe("python");
		expect(fenceOf("golang")).toBe("go");
		expect(fenceOf("C")).toBe("c");
	});
});

describe("statementOf", () => {
	it("writes raised and lowered text in Unicode, an ordinal and what it cannot raise as typed", () => {
		expect(
			statementOf(
				"<p>10<sup>4<!-- note --></sup>, 2<sup>k+1</sup>, 5<sup>th</sup>, 2<sup>q</sup></p>",
			),
		).toBe("10⁴, 2ᵏ⁺¹, 5th, 2^q");
		expect(statementOf("<p>nums<sub>i</sub>, x<sub>left</sub></p>")).toBe("numsᵢ, x\\_(left)");
	});

	it("raises a number's caret power, in code too, and leaves a name's", () => {
		expect(statementOf("<p><code>-10^4 &lt;= x &lt;= 2^31 - 1</code>, 2^n</p>")).toBe(
			"`-10⁴ <= x <= 2³¹ - 1`, 2^n",
		);
	});

	it("drops invisible spaces and comments, and writes non-breaking spaces as plain ones", () => {
		expect(statementOf("<p>a&#8203;&nbsp;b<!-- note --></p>")).toBe("a b");
	});

	it("moves spaces out of bold, and drops bold holding only them", () => {
		expect(statementOf("<p><strong>Note: </strong>Can<b> </b>you?</p>")).toBe("**Note:** Can you?");
		expect(statementOf('<p><b> <img src="a.png"></b></p>')).toBe("**![](a.png)**");
		expect(statementOf("<p><b><i>a</i> b </b>c</p>")).toBe("***a* b** c");
	});

	it("sets an example's values as code, lists with dashes, and tables", () => {
		expect(
			statementOf('<p><strong>Input:</strong> <span class="example-io">s = "42"</span></p>'),
		).toBe('**Input:** `s = "42"`');
		expect(statementOf("<ul><li>a</li></ul>")).toBe("- a");
		expect(statementOf("<table><tr><th>a</th></tr><tr><td>1</td></tr></table>")).toBe(
			"| a |\n| - |\n| 1 |",
		);
	});
});

describe("solutionOf", () => {
	it("moves headings up under the question's title, none deeper than three", () => {
		expect(solutionOf("### Approach 1\n#### Algorithm\n##### Note")).toBe(
			"## Approach 1\n### Algorithm\n### Note",
		);
	});

	it("drops LeetCode's contents, write-up title, rules and raw HTML, keeping a playground", () => {
		const playground = '<iframe src="https://leetcode.com/playground/abc/shared"></iframe>';
		expect(
			solutionOf(
				`[TOC]\n## Solution Article\n## Approach\n---\n<div class="video-container">\n${playground}`,
			),
		).toBe(`## Approach\n${playground}`);
	});

	it("drops the video's section, up to the next heading as high", () => {
		expect(solutionOf("## Video Solution\nwatch\n### Clip\n## Approach\ntext")).toBe(
			"## Approach\ntext",
		);
	});

	it("names code blocks' languages as we do, and leaves code as written", () => {
		expect(solutionOf("## A\n```Python3\n# not a heading\n---\n```")).toBe(
			"## A\n```python\n# not a heading\n---\n```",
		);
	});

	it("closes a fence only on a run as long, with nothing after it", () => {
		expect(solutionOf("## A\n````md\n```js\n# code\n```\n````\n## B")).toBe(
			"## A\n````md\n```js\n# code\n```\n````\n## B",
		);
	});
});
