import { MAX_VALUE_LENGTH, VaultNameSchema } from "@xhire/db/schemas";

/**
 * An env file pasted into the vault's import (importer.tsx), read line by line as dotenv and bash
 * read one: the settings it sets, and the problems it has, by line. Plain, not "use client": the
 * editor underlines the problems as it is typed (editor.tsx), and the import's server action reads
 * the paste again before saving anything, so what the form accepts is what is saved.
 *
 *   # Anthropic                 a comment: skipped
 *   export ANTHROPIC_API_KEY=sk  `export ` is dropped
 *   APP_URL="https://x.net"     quotes around the value are dropped
 *   REGION=eu # Frankfurt       an unquoted value ends before " #"
 *   app_url=x                   a problem: "name"
 */

/** What can be wrong with a line, as the key of its message (vault.import.problems.*). */
export const BULK_PROBLEMS = ["format", "name", "tooLong", "twice"] as const;

export type BulkProblem = (typeof BULK_PROBLEMS)[number];

/** The most settings one import takes: each is a few writes, and a Worker's request has a limit. */
export const MAX_BULK_SETTINGS = 100;

/** A setting the paste sets. */
export type BulkSetting = { name: string; value: string };

/** One line, read: the setting it sets, or the problem it has, or neither (a comment, a blank). */
type BulkLine = { setting: BulkSetting | null; problem: BulkProblem | null };

/** The paste, read: the settings in order, and each problem by its line, from 1. */
export type Bulk = {
	settings: BulkSetting[];
	problems: { line: number; problem: BulkProblem }[];
};

/** A line that neither sets anything nor has a problem. */
const NOTHING: BulkLine = { setting: null, problem: null };

/**
 * A line that sets something: optional `export `, the name, `=` with any space before it, and the
 * rest as written, its leading space kept, as a comment needs a space before its `#`.
 *   "export APP_URL = https://x.net" → name "APP_URL", rest " https://x.net"
 *   "A= # none"                      → name "A", rest " # none"
 */
const SETTING_LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/u;

/** The paste, read. A name set twice is a problem on its second line, not a silent overwrite. */
export function readBulk(text: string): Bulk {
	const read = text.split("\n").map((line) => readLine(line.replace(/\r$/u, "")));
	const lines = read.map((line, index) => twice(line, read.slice(0, index)));
	return {
		settings: lines.map((line) => line.setting).filter((setting) => setting !== null),
		problems: lines.flatMap(({ problem }, index) => {
			if (problem === null) return [];
			return [{ line: index + 1, problem }];
		}),
	};
}

/**
 * One line, read.
 *   "", "# GitHub"        → nothing
 *   "APP_URL=https://x"   → { APP_URL: "https://x" }
 *   "REDIS_PASSWORD="     → { REDIS_PASSWORD: "" }   (empty is a value too)
 *   "A= # none"           → { A: "" }
 *   "app_url=x"           → problem "name"
 *   "just words"          → problem "format"
 */
function readLine(line: string): BulkLine {
	const text = line.trim();
	if (text === "" || text.startsWith("#")) return NOTHING;
	const match = line.match(SETTING_LINE);
	if (match === null) return { setting: null, problem: "format" };
	const [, name, rest] = match;
	const value = readValue(rest);
	if (value === null) return { setting: null, problem: "format" };
	return checked({ name, value });
}

/**
 * The value in the rest of a setting's line, everything after `=`; null when a quote is left open
 * or text follows one. A `#` starts a comment only after a space, as in bash.
 *   ` https://x.net`   → "https://x.net"
 *   `eu # Frankfurt`   → "eu"
 *   ` # none`, ``      → ""          (empty, with or without a comment)
 *   `#abc`             → "#abc"      (no space before the #: part of the value)
 *   `"a b # c"`        → "a b # c"   (a quoted value keeps its #)
 *   ` 'it' # note`     → "it"
 *   `"open`, `"a"b`    → null
 */
function readValue(rest: string): string | null {
	const text = rest.trimStart();
	const quote = text.at(0);
	if (quote !== '"' && quote !== "'") return rest.replace(/\s+#.*$/u, "").trim();
	const close = text.indexOf(quote, 1);
	if (close === -1) return null;
	const after = text.slice(close + 1).trim();
	if (after !== "" && !after.startsWith("#")) return null;
	return text.slice(1, close);
}

/** The setting, or what is wrong with it: its name, then its value. */
function checked(setting: BulkSetting): BulkLine {
	if (!VaultNameSchema.safeParse(setting.name).success) return { setting: null, problem: "name" };
	if (setting.value.length > MAX_VALUE_LENGTH) return { setting: null, problem: "tooLong" };
	return { setting, problem: null };
}

/** The line, its setting taken back as a problem when an earlier line set the same name. */
function twice(line: BulkLine, earlier: BulkLine[]): BulkLine {
	const name = line.setting?.name;
	if (name === undefined) return line;
	if (!earlier.some((before) => before.setting?.name === name)) return line;
	return { setting: null, problem: "twice" };
}
