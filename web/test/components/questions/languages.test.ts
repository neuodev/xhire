import { describe, expect, it } from "vitest";

import { inLanguage } from "@/components/questions/languages";

/** Two approaches, each in C++ and Python, the second also in Go. */
const SOLUTION = [
	"## Brute force",
	"```cpp\nint a;\n```",
	"```py\na = 1\n```",
	"Time: $$O(n^2)$$.",
	"## Hash table",
	"```cpp\nint b;\n```",
	"```python\nb = 2\n```",
	"```go\nb := 2\n```",
].join("\n\n");

describe("inLanguage", () => {
	it("shows each approach in the language wanted, and lists every language", () => {
		const { markdown, language, languages } = inLanguage(SOLUTION, "python");

		expect(language).toBe("python");
		expect(languages).toEqual(["cpp", "python", "go"]);
		expect(markdown).toContain("```py\na = 1\n```");
		expect(markdown).toContain("```python\nb = 2\n```");
		expect(markdown).not.toContain("int a;");
		expect(markdown).not.toContain("b := 2");
		expect(markdown).toContain("Time: $$O(n^2)$$.");
	});

	it("shows an approach without the language in its first, and the solution's first when it has none", () => {
		const go = inLanguage(SOLUTION, "go");
		const rust = inLanguage(SOLUTION, "rust");

		expect(go.markdown).toContain("int a;");
		expect(go.markdown).toContain("b := 2");
		expect(rust.language).toBe("cpp");
		expect(rust.markdown).toContain("int b;");
	});

	it("leaves a solution with no approach in several languages as it is", () => {
		const single = "## One\n\n```cpp\nint a;\n```\n\nThen:\n\n```text\ndone\n```";

		expect(inLanguage(single, "python")).toEqual({
			markdown: single,
			language: null,
			languages: [],
		});
	});
});
