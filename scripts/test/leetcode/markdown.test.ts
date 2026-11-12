import { describe, expect, it } from "vitest";

import { convertSolution, convertStatement, nameFence } from "@/leetcode/markdown";

describe("nameFence", () => {
	it("names a language as Markdown does, in lower case", () => {
		expect(nameFence("Python3")).toBe("python");
		expect(nameFence("pythondata")).toBe("python");
		expect(nameFence("golang")).toBe("go");
		expect(nameFence("C")).toBe("c");
	});
});

describe("convertStatement", () => {
	it("writes raised and lowered text in Unicode, an ordinal and what it cannot raise as typed", () => {
		expect(
			convertStatement(
				"<p>10<sup>4<!-- note --></sup>, 2<sup>k+1</sup>, 5<sup>th</sup>, 2<sup>q</sup></p>",
			),
		).toBe("10⁴, 2ᵏ⁺¹, 5th, 2^q");
		expect(convertStatement("<p>nums<sub>i</sub>, x<sub>left</sub></p>")).toBe("numsᵢ, x\\_(left)");
	});

	it("raises a number's caret power, in code too, and leaves a name's", () => {
		expect(convertStatement("<p><code>-10^4 &lt;= x &lt;= 2^31 - 1</code>, 2^n</p>")).toBe(
			"`-10⁴ <= x <= 2³¹ - 1`, 2^n",
		);
	});

	it("drops invisible spaces and comments, and writes non-breaking spaces as plain ones", () => {
		expect(convertStatement("<p>a&#8203;&nbsp;b<!-- note --></p>")).toBe("a b");
	});

	it("moves spaces out of bold, and drops bold holding only them", () => {
		expect(convertStatement("<p><strong>Note: </strong>Can<b> </b>you?</p>")).toBe(
			"**Note:** Can you?",
		);
		expect(convertStatement('<p><b> <img src="a.png"></b></p>')).toBe("**![](a.png)**");
		expect(convertStatement("<p><b><i>a</i> b </b>c</p>")).toBe("***a* b** c");
	});

	it("sets an example's values as code, lists with dashes, and tables", () => {
		expect(
			convertStatement('<p><strong>Input:</strong> <span class="example-io">s = "42"</span></p>'),
		).toBe('**Input:** `s = "42"`');
		expect(convertStatement("<ul><li>a</li></ul>")).toBe("- a");
		expect(convertStatement("<table><tr><th>a</th></tr><tr><td>1</td></tr></table>")).toBe(
			"| a |\n| - |\n| 1 |",
		);
	});
});

describe("convertSolution", () => {
	it("moves headings up under the question's title, none deeper than three", () => {
		expect(convertSolution("### Approach 1\n#### Algorithm\n##### Note")).toBe(
			"## Approach 1\n### Algorithm\n### Note",
		);
	});

	it("drops LeetCode's contents, write-up title, rules and raw HTML, keeping a playground", () => {
		const playground = '<iframe src="https://leetcode.com/playground/abc/shared"></iframe>';
		expect(
			convertSolution(
				`[TOC]\n## Solution Article\n## Approach\n---\n<div class="video-container">\n${playground}`,
			),
		).toBe(`## Approach\n${playground}`);
	});

	it("drops the video's section, up to the next heading as high", () => {
		expect(convertSolution("## Video Solution\nwatch\n### Clip\n## Approach\ntext")).toBe(
			"## Approach\ntext",
		);
	});

	it("names code blocks' languages as we do, and leaves code as written", () => {
		expect(convertSolution("## A\n```Python3\n# not a heading\n---\n```")).toBe(
			"## A\n```python\n# not a heading\n---\n```",
		);
	});

	it("closes a fence only on a run as long, with nothing after it", () => {
		expect(convertSolution("## A\n````md\n```js\n# code\n```\n````\n## B")).toBe(
			"## A\n````md\n```js\n# code\n```\n````\n## B",
		);
	});
});
