import { describe, expect, it } from "vitest";

import { gitBytes } from "@/assessment/git";

/** More than a pipe holds, so writing it outlasts a git that exits at once. */
const LARGE_INPUT = "0".repeat(1024 * 1024);

describe("gitBytes", () => {
	it("fails, rather than crashing on the closed pipe, when git exits before reading its input", async () => {
		const args = ["-C", "/nonexistent", "cat-file", "--batch"];

		await expect(gitBytes({ args, input: LARGE_INPUT })).rejects.toThrow();
	});
});
