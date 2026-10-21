/**
 * Env files as ./start.sh and our workspaces keep them: one setting per line, `KEY=value`, the
 * value unquoted and everything after the first `=`; comments and blank lines between them.
 *
 *   # Clerk (dashboard → API keys)
 *   CLERK_SECRET_KEY=sk_test_1
 *
 *   APP_URL=http://localhost:3000
 *
 * Reading gives the settings. Writing changes a setting on the line where it stands and adds a
 * new one at the end, so comments, blank lines and the order of the file stay as they were.
 */

import { existsSync } from "node:fs";
import { z } from "zod";

/** A line that sets something: a key (letters, digits, underscores, not from a digit), `=`, a value. */
const SETTING = /^[A-Za-z_][A-Za-z0-9_]*=/u;

/** A setting, as [key, value]. */
type Setting = [key: string, value: string];

/**
 * The file's settings, by key, in the file's order. A key set twice keeps its last value, as a
 * shell reading the file would.
 *   "# Clerk\nCLERK_SECRET_KEY=sk_test_1\n\nEMPTY=\n"
 *   → { CLERK_SECRET_KEY: "sk_test_1", EMPTY: "" }
 *   "A=1\nA=2\n" → { A: "2" }
 */
export function readEnv(text: string): Map<string, string> {
	return new Map(
		linesOf(text)
			.map(settingOf)
			.filter((setting) => setting !== null),
	);
}

/**
 * The file with the updates made: a key it has takes its new value on its own line, a key it
 * lacks is added at the end, and every other line stays as it is. The file ends with a newline.
 *   "A=1\n# B\nB=\n", { B: "2", C: "3" } → "A=1\n# B\nB=2\nC=3\n"
 *   "A=1" (no final newline), { B: "2" }  → "A=1\nB=2\n"
 *   "", { A: "1" }                        → "A=1\n"
 */
export function writeEnv(text: string, updates: ReadonlyMap<string, string>): string {
	const present = readEnv(text);
	const changed = linesOf(text).map((line) => updated(line, updates));
	const added = [...updates].filter(([key]) => !present.has(key)).map(lineOf);
	return fileOf([...changed, ...added]);
}

/**
 * The file's lines, without the empty one its final newline would leave after a split.
 *   "A=1\nB=2\n" → ["A=1", "B=2"]
 *   "A=1\n\nB=2" → ["A=1", "", "B=2"]   (a blank line inside is kept)
 *   ""           → []
 */
function linesOf(text: string): string[] {
	const body = text.endsWith("\n") ? text.slice(0, -1) : text;
	if (body === "") return [];
	return body.split("\n");
}

/**
 * The text of a file made of these lines, ending with a newline; an empty file has none.
 *   ["A=1", "B=2"] → "A=1\nB=2\n";  [] → ""
 */
function fileOf(lines: string[]): string {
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
function settingOf(line: string): Setting | null {
	if (!SETTING.test(line)) return null;
	const equals = line.indexOf("=");
	return [line.slice(0, equals), line.slice(equals + 1)];
}

/** A setting as its line: ["APP_URL", "http://localhost:3000"] → "APP_URL=http://localhost:3000". */
function lineOf([key, value]: Setting): string {
	return `${key}=${value}`;
}

/**
 * The line with its new value, when it sets a key the updates change; any other line as it is.
 *   "B=",   { B: "2" } → "B=2"
 *   "A=1",  { B: "2" } → "A=1"
 *   "# B",  { B: "2" } → "# B"
 */
function updated(line: string, updates: ReadonlyMap<string, string>): string {
	const setting = settingOf(line);
	if (setting === null) return line;
	const [key] = setting;
	const value = updates.get(key);
	if (value === undefined) return line;
	return lineOf([key, value]);
}

/**
 * Settings from scripts/.env: loads it, then parses what `read` takes from process.env with the
 * schema. Exits naming what is missing.
 */
export function settings<T extends z.ZodType>(schema: T, read: () => unknown): z.output<T> {
	const file = new URL("../../.env", import.meta.url);
	if (existsSync(file)) process.loadEnvFile(file);
	const parsed = schema.safeParse(read());
	if (parsed.success) return parsed.data;
	console.error(`${z.prettifyError(parsed.error)}\nfill in scripts/.env (see .env.example)`);
	process.exit(1);
}
