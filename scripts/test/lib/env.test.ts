import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { readEnv, readSettings, writeEnv } from "@/lib/env";
import { ROOT } from "@/lib/root";

/**
 * Whether scripts/.env is there is faked, so no test reads, or depends on, this machine's own: its
 * other exports run as they are.
 */
vi.mock("node:fs", async (importOriginal) => ({
	...(await importOriginal<typeof import("node:fs")>()),
	existsSync: vi.fn(),
}));

/** What readSettings() parses in the tests below. */
const TokenSchema = z.strictObject({ token: z.string().min(1) });

/** What process.exit throws in place of exiting, so a test sees it was asked to. */
class Exited extends Error {}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("readEnv", () => {
	it("reads each setting, skipping comments and blank lines", () => {
		const text = "# GitHub\nGITHUB_TOKEN=github_pat_1\n\nEMPTY=\n";
		expect(readEnv(text)).toEqual(
			new Map([
				["GITHUB_TOKEN", "github_pat_1"],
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
		const text = "# GitHub\nA=1\n\n# LiveKit\nB=2\n";
		expect(writeEnv(text, new Map([["B", "3"]]))).toBe("# GitHub\nA=1\n\n# LiveKit\nB=3\n");
	});

	it("keeps every = after the first in a value", () => {
		const updates = new Map([["URL", "https://x.net/?a=b"]]);
		expect(writeEnv("URL=\n", updates)).toBe("URL=https://x.net/?a=b\n");
	});
});

describe("readSettings", () => {
	it("loads scripts/.env when it is there, then gives what the schema parses", () => {
		vi.mocked(existsSync).mockReturnValue(true);
		const load = vi.spyOn(process, "loadEnvFile").mockImplementation(() => {});

		expect(readSettings(TokenSchema, () => ({ token: "galal" }))).toEqual({ token: "galal" });
		expect(load).toHaveBeenCalledWith(path.join(ROOT, "scripts/.env"));
	});

	it("loads nothing when there is no scripts/.env", () => {
		vi.mocked(existsSync).mockReturnValue(false);
		const load = vi.spyOn(process, "loadEnvFile").mockImplementation(() => {});

		expect(readSettings(TokenSchema, () => ({ token: "galal" }))).toEqual({ token: "galal" });
		expect(load).not.toHaveBeenCalled();
	});

	it("exits naming what is wrong, and where to fill it in", () => {
		vi.mocked(existsSync).mockReturnValue(false);
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const exit = vi.spyOn(process, "exit").mockImplementation(() => {
			throw new Exited();
		});

		expect(() => readSettings(TokenSchema, () => ({ token: "" }))).toThrow(Exited);
		expect(exit).toHaveBeenCalledWith(1);
		expect(error).toHaveBeenCalledWith(expect.stringContaining("token"));
		expect(error).toHaveBeenCalledWith(
			expect.stringContaining("fill in scripts/.env (see .env.example)"),
		);
	});
});
