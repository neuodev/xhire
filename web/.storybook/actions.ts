import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";

/**
 * Server actions in Storybook, as Next serves them to the browser: a `"use server"` module is never
 * sent there; the browser gets one stub per action, which calls the server. Storybook has no
 * server, and its Vite build would bundle the module itself, with all it imports (D1 through
 * @xhire/db/worker, Clerk, `cloudflare:workers`), which no browser can load. So each such module is
 * loaded as stubs instead, one per action, each rejecting with what it would have asked: a story
 * that needs an answer hands its component one as a prop (call/screening.tsx's `connect`).
 *
 *   src/i18n/actions.ts: "use server"; export async function setLocale(…) { … }
 *   → export async function setLocale() { throw new Error("setLocale runs on the server…") }
 */

/** A module's opening directive, past any comments: "use server" or 'use server'. */
const USE_SERVER = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use server["']/u;

/** Each action a module exports: `export async function name(`, the only form a server module has. */
const ACTION = /^export async function (\w+)\s*[(<]/gmu;

/** Our own TypeScript sources, the only ones that hold server actions. */
const SOURCE = /\/web\/src\/.+\.tsx?$/u;

/**
 * The stubs standing for a server module's actions, one per name, in the module's place:
 *   ["setLocale"] → export async function setLocale() { throw new Error("setLocale runs on …") }
 */
function writeStubs(names: string[]): string {
	return names
		.map(
			(name) =>
				`export async function ${name}() { throw new Error("${name} runs on the server, which Storybook has none of: hand the component its answer as a prop"); }`,
		)
		.join("\n");
}

/** An action's name as ACTION captured it, as a list of none or one: undefined → [], "a" → ["a"]. */
function readName(name: string | undefined): string[] {
	if (name === undefined) return [];
	return [name];
}

/** The Vite plugin that loads every `"use server"` module of ours as its stubs. */
export function serverActions(): Plugin {
	return {
		name: "xhire:server-actions",
		enforce: "pre",
		async load(id) {
			const path = id.split("?").at(0);
			if (path === undefined || !SOURCE.test(path)) return null;
			const code = await readFile(path, "utf8");
			if (!USE_SERVER.test(code)) return null;
			return writeStubs([...code.matchAll(ACTION)].flatMap(([, name]) => readName(name)));
		},
	};
}
