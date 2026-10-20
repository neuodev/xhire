/**
 * What a local env file gets from the vault, and from our overrides, as ./start.sh fills them
 * (src/vault.ts). For each setting the file's example declares, in order:
 *
 *   1. the root .env's value, when it sets one: our override, for this machine only;
 *   2. else the vault's local value;
 *   3. else the file keeps whatever it has.
 *
 * Only a value that differs from the file's is a change. So a setting the file lacks, or holds
 * another value for, takes the vault's, unless the root .env says otherwise:
 *
 *   example: APP_URL, ANTHROPIC_API_KEY, CODEC_SECRET
 *   root .env: APP_URL=http://localhost:4000
 *   vault: { APP_URL: "http://localhost:3000", ANTHROPIC_API_KEY: "sk-ant-new" }
 *   file: APP_URL=http://localhost:3000, ANTHROPIC_API_KEY=sk-ant-old, CODEC_SECRET=9f3a…
 *   → APP_URL from the override, ANTHROPIC_API_KEY from the vault; CODEC_SECRET stays
 */

/** Where a change came from: the root .env, or the vault. */
export type Source = "override" | "vault";

/** A setting's new value, and where it came from. */
export type Change = { value: string; source: Source };

export function resolve({
	keys,
	overrides,
	vault,
	current,
}: {
	/** The settings the file's example declares. */
	keys: Iterable<string>;
	/** The root .env's settings that have a value. */
	overrides: ReadonlyMap<string, string>;
	/** The vault's local settings, by name. */
	vault: Readonly<Record<string, string>>;
	/** The file's settings as they are. */
	current: ReadonlyMap<string, string>;
}): Map<string, Change> {
	return new Map(
		[...keys].flatMap((key) => {
			const change = wanted({ key, overrides, vault });
			if (change === null || current.get(key) === change.value) return [];
			return [[key, change]];
		}),
	);
}

/** The value the setting should have, and from where; null when neither source has one. */
function wanted({
	key,
	overrides,
	vault,
}: {
	key: string;
	overrides: ReadonlyMap<string, string>;
	vault: Readonly<Record<string, string>>;
}): Change | null {
	const override = overrides.get(key);
	if (override !== undefined) return { value: override, source: "override" };
	const pulled = vault[key];
	if (pulled !== undefined) return { value: pulled, source: "vault" };
	return null;
}

/** The settings that have a value: an empty one (`KEY=`) sets nothing. */
export function setOnly(settings: ReadonlyMap<string, string>): Map<string, string> {
	return new Map([...settings].filter(([, value]) => value !== ""));
}
