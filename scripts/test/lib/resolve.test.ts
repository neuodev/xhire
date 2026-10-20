import { describe, expect, it } from "vitest";

import { resolve } from "@/lib/resolve";

const keys = ["APP_URL", "ANTHROPIC_API_KEY", "CODEC_SECRET", "REDIS_PASSWORD"];

const vault = {
	APP_URL: "http://localhost:3000",
	ANTHROPIC_API_KEY: "sk-ant-new",
	REDIS_PASSWORD: "",
};

const current = new Map([
	["APP_URL", "http://localhost:4000"],
	["ANTHROPIC_API_KEY", ""],
	["CODEC_SECRET", "9f3a"],
]);

describe("resolve", () => {
	it("fills only what the file lacks or holds empty, keeping its own values", () => {
		expect(resolve({ keys, vault, current, skipOverrides: false })).toEqual(
			new Map([
				["ANTHROPIC_API_KEY", "sk-ant-new"],
				["REDIS_PASSWORD", ""],
			]),
		);
	});

	it("replaces the file's values with the vault's when skipping overrides", () => {
		expect(resolve({ keys, vault, current, skipOverrides: true })).toEqual(
			new Map([
				["APP_URL", "http://localhost:3000"],
				["ANTHROPIC_API_KEY", "sk-ant-new"],
				["REDIS_PASSWORD", ""],
			]),
		);
	});

	it("never touches a setting the vault does not have, even when skipping overrides", () => {
		const changes = resolve({ keys, vault, current, skipOverrides: true });
		expect(changes.has("CODEC_SECRET")).toBe(false);
	});

	it("changes nothing the file already holds as the vault does", () => {
		const same = new Map([["APP_URL", "http://localhost:3000"]]);
		const changes = resolve({ keys: ["APP_URL"], vault, current: same, skipOverrides: true });
		expect(changes.size).toBe(0);
	});

	it("leaves out what the example does not declare", () => {
		const changes = resolve({
			keys: ["APP_URL"],
			vault: { STRIPE_KEY: "sk" },
			current: new Map(),
			skipOverrides: true,
		});
		expect(changes.size).toBe(0);
	});
});
