/**
 * What a local env file takes from the vault, as ./start.sh fills them (src/vault.ts). The file is
 * its own override: a setting it already holds a value for stays, and only a setting it lacks, or
 * holds empty, takes the vault's. With `skipOverrides` (--skip-overrides), every setting the vault
 * has takes its value, whatever the file holds. Either way, a setting the vault does not have is
 * never touched, so nothing set only locally is ever dropped.
 *
 *   example declares: APP_URL, ANTHROPIC_API_KEY, CODEC_SECRET, REDIS_PASSWORD
 *   vault: { APP_URL: "http://localhost:3000", ANTHROPIC_API_KEY: "sk-ant-new", REDIS_PASSWORD: "" }
 *   file: APP_URL=http://localhost:4000, ANTHROPIC_API_KEY=, CODEC_SECRET=9f3a…
 *   → ANTHROPIC_API_KEY and REDIS_PASSWORD from the vault; APP_URL and CODEC_SECRET stay
 *   → with skipOverrides, APP_URL too; CODEC_SECRET still stays, as the vault has none
 */
export function resolve({
	keys,
	vault,
	current,
	skipOverrides,
}: {
	/** The settings the file's example declares. */
	keys: Iterable<string>;
	/** The vault's values for the file's workspace, by name. */
	vault: Readonly<Record<string, string>>;
	/** The file's settings as they are. */
	current: ReadonlyMap<string, string>;
	/** Whether the vault's values replace the file's, instead of filling only what it lacks. */
	skipOverrides: boolean;
}): Map<string, string> {
	return new Map(
		[...keys].flatMap((key) => {
			const pulled = vault[key];
			if (pulled === undefined) return [];
			const held = current.get(key);
			if (held === pulled) return [];
			if (!skipOverrides && overrides(held)) return [];
			return [[key, pulled]];
		}),
	);
}

/**
 * Whether the file's value for a setting is its own, which the vault's does not replace: any
 * value but none or empty.
 *   "http://localhost:4000" → true;  "", undefined → false
 */
function overrides(held: string | undefined): boolean {
	return held !== undefined && held !== "";
}
