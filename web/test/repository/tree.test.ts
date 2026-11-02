import { describe, expect, it } from "vitest";

import { buildTree, listParents } from "@/repository/tree";

/** A file of that many bytes. */
function buildFile(path: string, size = 1) {
	return { path, bytes: new Uint8Array(size) };
}

describe("buildTree", () => {
	it("lists folders first, each kind by name ignoring case, and nests by path", () => {
		const tree = buildTree([
			buildFile("zeta.md"),
			buildFile("src/lib/b.ts", 3),
			buildFile("src/a.ts"),
			buildFile("Alpha.md"),
		]);

		expect(tree).toEqual([
			{
				kind: "folder",
				path: "src",
				name: "src",
				children: [
					{
						kind: "folder",
						path: "src/lib",
						name: "lib",
						children: [{ kind: "file", path: "src/lib/b.ts", name: "b.ts", size: 3 }],
					},
					{ kind: "file", path: "src/a.ts", name: "a.ts", size: 1 },
				],
			},
			{ kind: "file", path: "Alpha.md", name: "Alpha.md", size: 1 },
			{ kind: "file", path: "zeta.md", name: "zeta.md", size: 1 },
		]);
	});

	it("is empty for no files", () => {
		expect(buildTree([])).toEqual([]);
	});
});

describe("listParents", () => {
	it("lists the folders above a path, outermost first", () => {
		expect(listParents("src/lib/a.ts")).toEqual(["src", "src/lib"]);
		expect(listParents("README.md")).toEqual([]);
	});
});
