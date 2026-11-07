import { describe, expect, it } from "vitest";

import { REFERENCE_CHARACTERS, readReference } from "@/interview/technical/reference";

/** A solution's Markdown, from its lines. */
function markdown(...lines: string[]): string {
	return lines.join("\n");
}

describe("readReference", () => {
	it("keeps the prose and the code in the candidate's language, and drops the rest", () => {
		const read = readReference({
			solution: markdown(
				"## Approach 1: Hash map",
				"```python",
				"seen = {}",
				"```",
				"```java",
				"Map<Integer, Integer> seen;",
				"```",
				"Time O(n), space O(n).",
			),
			languages: ["python"],
		});

		expect(read).toBe(
			markdown(
				"## Approach 1: Hash map",
				"```python",
				"seen = {}",
				"```",
				"Time O(n), space O(n).",
			),
		);
	});

	it("keeps code in each of the candidate's languages, and blocks that name none", () => {
		const read = readReference({
			solution: markdown("```go", "a", "```", "```cpp", "b", "```", "```", "O(n)", "```"),
			languages: ["go", "cpp"],
		});

		expect(read).toBe(markdown("```go", "a", "```", "```cpp", "b", "```", "```", "O(n)", "```"));
	});

	it("keeps only the prose, and blocks that name no language, with no solution of theirs", () => {
		const read = readReference({
			solution: markdown("Use a hash map.", "```rust", "x", "```", "~~~", "O(n)", "~~~"),
			languages: [],
		});

		expect(read).toBe(markdown("Use a hash map.", "~~~", "O(n)", "~~~"));
	});

	it("closes a block only on the same fence, at least as long, with nothing after it", () => {
		const read = readReference({
			solution: markdown("````java", "```", "~~~~", "```python", "still java", "````", "After."),
			languages: ["python"],
		});

		expect(read).toBe("After.");
	});

	it("cuts a long solution at REFERENCE_CHARACTERS", () => {
		const read = readReference({ solution: "a".repeat(30_000), languages: ["python"] });

		/** 19,999 of its characters and an ellipsis: 20,000. */
		expect(read).toHaveLength(REFERENCE_CHARACTERS);
		expect(read?.endsWith("…")).toBe(true);
	});

	it("has none for a question with no solution", () => {
		expect(readReference({ solution: null, languages: ["python"] })).toBeNull();
	});
});
