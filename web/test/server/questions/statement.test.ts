import { describe, expect, it } from "vitest";

import { candidateImages, candidateStatement, statementImage } from "@/server/questions/statement";

const ID = "6f1c2a90-3b8e-4d2a-9c41-0e5f7a2b8c13";

/** A statement with two images, one of each source. */
const STATEMENT =
	"Two lists:\n\n![a](/r/questions/leetcode/merge-two-sorted-lists/1a2b.png)\n![b](/r/questions/custom/merge-two-sorted-lists/3c.svg)";

describe("candidateStatement", () => {
	it("points each of the statement's images at the candidate's own route, by file alone", () => {
		expect(candidateStatement(STATEMENT, ID)).toBe(
			`Two lists:\n\n![a](/c/applications/${ID}/question/1a2b.png)\n![b](/c/applications/${ID}/question/3c.svg)`,
		);
	});

	it("leaves a statement with no image, or another link, as it is", () => {
		const statement = "Return `nums` sorted. See [/r/jobs](/r/jobs).";

		expect(candidateStatement(statement, ID)).toBe(statement);
	});
});

describe("candidateImages", () => {
	it("gives each image's link at the candidate's own route, once", () => {
		const twice = `${STATEMENT}\n![a again](/r/questions/leetcode/merge-two-sorted-lists/1a2b.png)`;

		expect(candidateImages(twice, ID)).toEqual([
			`/c/applications/${ID}/question/1a2b.png`,
			`/c/applications/${ID}/question/3c.svg`,
		]);
	});

	it("gives none for a statement with no image", () => {
		expect(candidateImages("Return `nums` sorted.", ID)).toEqual([]);
	});
});

describe("statementImage", () => {
	it("finds the image the statement links under the file's name", () => {
		expect(statementImage(STATEMENT, "3c.svg")).toEqual({
			source: "custom",
			slug: "merge-two-sorted-lists",
			file: "3c.svg",
		});
	});

	it("finds none for a file the statement does not link", () => {
		expect(statementImage(STATEMENT, "ffff.png")).toBeNull();
	});
});
