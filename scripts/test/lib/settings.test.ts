import type { VaultKind, VaultPull } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { findProblems } from "@/lib/settings";

/** A production pull for containers, with the values and kinds given. */
function pulled({
	values,
	kinds,
}: {
	values: VaultPull["values"];
	kinds: VaultPull["kinds"];
}): VaultPull {
	return { env: "production", workspace: "containers", values, kinds };
}

describe("findProblems", () => {
	it("finds none when every declared setting is there, filled, and of its kind", () => {
		const pull = pulled({
			values: { STREAM_SECRET: "9f3a", NEXT_PUBLIC_MIXPANEL_TOKEN: "9c4e" },
			kinds: { STREAM_SECRET: "secret", NEXT_PUBLIC_MIXPANEL_TOKEN: "variable" },
		});
		const kindBySetting: Record<string, VaultKind> = {
			STREAM_SECRET: "secret",
			NEXT_PUBLIC_MIXPANEL_TOKEN: "variable",
		};

		expect(findProblems({ workspace: "containers", kindBySetting, pull })).toEqual([]);
	});

	it("names a setting the vault did not give, with the environment and workspace", () => {
		const pull = pulled({ values: {}, kinds: {} });

		expect(
			findProblems({ workspace: "containers", kindBySetting: { GITHUB_TOKEN: "secret" }, pull }),
		).toEqual(["GITHUB_TOKEN is not in the vault's production settings for containers"]);
	});

	it("names a setting with a value but no kind as not given", () => {
		const pull = pulled({ values: { GITHUB_TOKEN: "ghp_1" }, kinds: {} });

		expect(
			findProblems({ workspace: "containers", kindBySetting: { GITHUB_TOKEN: "secret" }, pull }),
		).toEqual(["GITHUB_TOKEN is not in the vault's production settings for containers"]);
	});

	it("names an empty setting", () => {
		const pull = pulled({ values: { REDIS_PASSWORD: "" }, kinds: { REDIS_PASSWORD: "secret" } });

		expect(
			findProblems({ workspace: "containers", kindBySetting: { REDIS_PASSWORD: "secret" }, pull }),
		).toEqual(["REDIS_PASSWORD is empty in the vault"]);
	});

	it("names a setting filed as the other kind", () => {
		const pull = pulled({ values: { APIFY_TOKEN: "apify_1" }, kinds: { APIFY_TOKEN: "variable" } });

		expect(
			findProblems({ workspace: "containers", kindBySetting: { APIFY_TOKEN: "secret" }, pull }),
		).toEqual(["APIFY_TOKEN must be a secret in the vault, not a variable"]);
	});

	it("names every problem at once, in the declaration's order", () => {
		const pull = pulled({
			values: { REDIS_PASSWORD: "", APIFY_TOKEN: "apify_1", STREAM_SECRET: "9f3a" },
			kinds: { REDIS_PASSWORD: "secret", APIFY_TOKEN: "variable", STREAM_SECRET: "secret" },
		});
		const kindBySetting: Record<string, VaultKind> = {
			REDIS_PASSWORD: "secret",
			APIFY_TOKEN: "secret",
			STREAM_SECRET: "secret",
			GITHUB_TOKEN: "secret",
		};

		expect(findProblems({ workspace: "containers", kindBySetting, pull })).toEqual([
			"REDIS_PASSWORD is empty in the vault",
			"APIFY_TOKEN must be a secret in the vault, not a variable",
			"GITHUB_TOKEN is not in the vault's production settings for containers",
		]);
	});
});
