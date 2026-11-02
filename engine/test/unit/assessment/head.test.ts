import { describe, expect, it } from "vitest";

import { chooseFilesToLeaveOut, HEAD_BYTES } from "@/assessment/head";

describe("chooseFilesToLeaveOut", () => {
	it("leaves nothing out of a repository that fits", () => {
		const files = [
			{ path: "README.md", bytes: 10 },
			{ path: "src/index.ts", bytes: HEAD_BYTES - 10 },
		];

		expect(chooseFilesToLeaveOut(files)).toEqual([]);
	});

	it("leaves out the largest files until the rest fits", () => {
		const files = [
			{ path: "src/index.ts", bytes: 10_000_000 },
			{ path: "model.bin", bytes: 80_000_000 },
			{ path: "assets/video.mp4", bytes: 30_000_000 },
		];

		expect(chooseFilesToLeaveOut(files)).toEqual(["model.bin"]);
	});

	it("leaves out every file when none fits", () => {
		const files = [{ path: "model.bin", bytes: HEAD_BYTES + 1 }];

		expect(chooseFilesToLeaveOut(files)).toEqual(["model.bin"]);
	});
});
