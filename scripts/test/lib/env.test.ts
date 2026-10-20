import { describe, expect, it } from "vitest";

import { readEnv, writeEnv } from "@/lib/env";

describe("readEnv", () => {
	it("reads each setting, skipping comments and blank lines", () => {
		const text = "# Clerk\nCLERK_SECRET_KEY=sk_test_1\n\nEMPTY=\n";
		expect(readEnv(text)).toEqual(
			new Map([
				["CLERK_SECRET_KEY", "sk_test_1"],
				["EMPTY", ""],
			]),
		);
	});

	it("keeps everything after the first = in the value", () => {
		expect(readEnv("URL=https://x.net/?a=b=c").get("URL")).toBe("https://x.net/?a=b=c");
	});

	it("keeps a key's last value", () => {
		expect(readEnv("A=1\nA=2\n").get("A")).toBe("2");
	});

	it("skips lines that set nothing", () => {
		expect(readEnv("export A=1\n=2\n  B=3\n2FA=1\nnot a setting").size).toBe(0);
	});

	it("reads an empty file as no settings", () => {
		expect(readEnv("").size).toBe(0);
	});
});

describe("writeEnv", () => {
	it("changes a key where it stands, and adds the others at the end", () => {
		const text = "A=1\n# B's comment\nB=\n";
		const updates = new Map([
			["B", "2"],
			["C", "3"],
		]);
		expect(writeEnv(text, updates)).toBe("A=1\n# B's comment\nB=2\nC=3\n");
	});

	it("ends the file with one newline, whether it had one or not", () => {
		expect(writeEnv("A=1", new Map([["B", "2"]]))).toBe("A=1\nB=2\n");
		expect(writeEnv("A=1\n", new Map())).toBe("A=1\n");
	});

	it("writes into an empty file, and leaves one empty without updates", () => {
		expect(writeEnv("", new Map([["A", "1"]]))).toBe("A=1\n");
		expect(writeEnv("", new Map())).toBe("");
	});

	it("keeps blank lines and comments where they are", () => {
		const text = "# Clerk\nA=1\n\n# LiveKit\nB=2\n";
		expect(writeEnv(text, new Map([["B", "3"]]))).toBe("# Clerk\nA=1\n\n# LiveKit\nB=3\n");
	});

	it("keeps every = after the first in a value", () => {
		const updates = new Map([["URL", "https://x.net/?a=b"]]);
		expect(writeEnv("URL=\n", updates)).toBe("URL=https://x.net/?a=b\n");
	});
});
