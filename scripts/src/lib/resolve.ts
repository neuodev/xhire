/**
 * What a local env file takes from the vault, as ./start.sh fills them (src/vault.ts). The file is
 * its own override: a setting it already holds a value for stays, and only a setting it lacks, or
 * holds empty, takes the vault's. With `replace` (--skip-overrides), every setting the vault has
 * takes its value, whatever the file holds. Either way, a setting the vault does not have is never
 * touched, so nothing set only locally is ever dropped.
 *
 *   example declares: APP_URL, ANTHROPIC_API_KEY, CODEC_SECRET, REDIS_PASSWORD
 *   vault: { APP_URL: "http://localhost:3000", ANTHROPIC_API_KEY: "sk-ant-new", REDIS_PASSWORD: "" }
 *   file: APP_URL=http://localhost:4000, ANTHROPIC_API_KEY=, CODEC_SECRET=9f3a…
 *   → ANTHROPIC_API_KEY and REDIS_PASSWORD from the vault; APP_URL and CODEC_SECRET stay
 *   → with replace, APP_URL too; CODEC_SECRET still stays, as the vault has none
 */
import { flatMap } from "remeda";

/** A setting the file takes, as [name, the vault's value]. */
type Change = [name: string, value: string];

/** The settings the file takes from the vault, by name, each with the vault's value. */
export function resolve({
	names,
	valueByName,
	heldByName,
	replace,
}: {
	/** The settings the file's example declares. */
	names: Iterable<string>;
	/** The vault's values for the file's workspace. */
	valueByName: Readonly<Record<string, string>>;
	/** The file's values as they are. */
	heldByName: ReadonlyMap<string, string>;
	/** Whether the vault's values replace the file's, instead of filling only what it lacks. */
	replace: boolean;
}): Map<string, string> {
	/**
	 * A setting's change: none when the vault lacks it, the file already holds its value, or the
	 * file's own value overrides it (unless replacing).
	 */
	const changeOf = (name: string): Change[] => {
		const pulled = valueByName[name];
		if (pulled === undefined) return [];
		const held = heldByName.get(name);
		if (held === pulled) return [];
		if (!replace && isOverride(held)) return [];
		return [[name, pulled]];
	};
	return new Map(flatMap([...names], changeOf));
}

/**
 * Whether the file's value for a setting is its own, which the vault's does not replace: any
 * value but none or empty.
 *   "http://localhost:4000" → true;  "", undefined → false
 */
function isOverride(held: string | undefined): boolean {
	return held !== undefined && held !== "";
}
