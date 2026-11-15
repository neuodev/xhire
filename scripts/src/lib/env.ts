/**
 * Env files as ./start.sh and our workspaces keep them: one setting per line, `KEY=value`, the
 * value unquoted and everything after the first `=`; comments and blank lines between them.
 *
 *   # GitHub (settings → developer settings → fine-grained token)
 *   GITHUB_TOKEN=github_pat_1
 *
 *   APP_URL=http://localhost:3000
 *
 * Reading gives the settings. Writing changes a setting on the line where it stands and adds a
 * new one at the end, so comments, blank lines and the order of the file stay as they were.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { filter, isNonNull, map, pipe } from "remeda";
import { z } from "zod";

import { ROOT } from "@/lib/root";

/** A line that sets something: a key (letters, digits, underscores, not from a digit), `=`, a value. */
const SETTING = /^[A-Za-z_][A-Za-z0-9_]*=/u;

/** The scripts' own env file, which readSettings loads: scripts/.env. */
const SCRIPTS_ENV = path.join(ROOT, "scripts/.env");

/** A setting, as [key, value]: ["APP_URL", "http://localhost:3000"]. */
type Setting = [key: string, value: string];

/**
 * The file's settings, by key, in the file's order. A key set twice keeps its last value, as a
 * shell reading the file would.
 *   "# GitHub\nGITHUB_TOKEN=github_pat_1\n\nEMPTY=\n"
 *   → { GITHUB_TOKEN: "github_pat_1", EMPTY: "" }
 *   "A=1\nA=2\n" → { A: "2" }
 */
export function readEnv(text: string): Map<string, string> {
	return new Map(pipe(splitLines(text), map(parseSetting), filter(isNonNull)));
}

/**
 * The file with the updates made: a key it has takes its new value on its own line, a key it
 * lacks is added at the end, and every other line stays as it is. The file ends with a newline.
 *   "A=1\n# B\nB=\n", { B: "2", C: "3" } → "A=1\n# B\nB=2\nC=3\n"
 *   "A=1" (no final newline), { B: "2" }  → "A=1\nB=2\n"
 *   "", { A: "1" }                        → "A=1\n"
 */
export function writeEnv(text: string, valueByKey: ReadonlyMap<string, string>): string {
	/** The file's lines, each setting the updates change given its new value. */
	const changed = map(splitLines(text), (line) => updateLine(line, valueByKey));

	/** The updates to keys the file lacks, as lines to add at its end. */
	const currentByKey = readEnv(text);
	const added = pipe(
		[...valueByKey],
		filter(([key]) => !currentByKey.has(key)),
		map(formatSetting),
	);
	return joinLines([...changed, ...added]);
}

/**
 * The file's lines, without the empty one its final newline would leave after a split.
 *   "A=1\nB=2\n" → ["A=1", "B=2"]
 *   "A=1\n\nB=2" → ["A=1", "", "B=2"]   (a blank line inside is kept)
 *   ""           → []
 */
function splitLines(text: string): string[] {
	const body = text.endsWith("\n") ? text.slice(0, -1) : text;
	if (body === "") return [];
	return body.split("\n");
}

/**
 * The text of a file made of these lines, ending with a newline; an empty file has none.
 *   ["A=1", "B=2"] → "A=1\nB=2\n";  [] → ""
 */
function joinLines(lines: string[]): string {
	if (lines.length === 0) return "";
	return `${lines.join("\n")}\n`;
}

/**
 * The line's setting; null for a line that sets nothing. The value is everything after the
 * first `=`, so a URL's own `=` stay in it.
 *   "URL=https://x.net/?a=b" → ["URL", "https://x.net/?a=b"]
 *   "EMPTY="                 → ["EMPTY", ""]
 *   "# A comment", "", "export A=1", "2FA=1" → null
 */
function parseSetting(line: string): Setting | null {
	if (!SETTING.test(line)) return null;
	const equals = line.indexOf("=");
	return [line.slice(0, equals), line.slice(equals + 1)];
}

/** A setting as its line: ["APP_URL", "http://localhost:3000"] → "APP_URL=http://localhost:3000". */
function formatSetting([key, value]: Setting): string {
	return `${key}=${value}`;
}

/**
 * The line with its new value, when it sets a key the updates change; any other line as it is.
 *   "B=",   { B: "2" } → "B=2"
 *   "A=1",  { B: "2" } → "A=1"
 *   "# B",  { B: "2" } → "# B"
 */
function updateLine(line: string, valueByKey: ReadonlyMap<string, string>): string {
	const setting = parseSetting(line);
	if (setting === null) return line;
	const [key] = setting;
	const value = valueByKey.get(key);
	if (value === undefined) return line;
	return formatSetting([key, value]);
}

/**
 * Settings from scripts/.env: loads it when it is there, then parses what `read` takes from
 * process.env with the schema. Exits naming what is missing:
 *   CLOUDFLARE_API_TOKEN unset → prints "✖ Invalid input … → at token" and
 *   "fill in scripts/.env (see .env.example)", and exits with 1
 */
export function readSettings<T extends z.ZodType>(schema: T, read: () => unknown): z.output<T> {
	if (existsSync(SCRIPTS_ENV)) process.loadEnvFile(SCRIPTS_ENV);
	const parsed = schema.safeParse(read());
	if (parsed.success) return parsed.data;
	console.error(`${z.prettifyError(parsed.error)}\nfill in scripts/.env (see .env.example)`);
	process.exit(1);
}
