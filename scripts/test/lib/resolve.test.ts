import { describe, expect, it } from "vitest";

import { resolve, setOnly } from "@/lib/resolve";

const keys = ["APP_URL", "ANTHROPIC_API_KEY", "CODEC_SECRET"];

describe("resolve", () => {
	it("takes the override, else the vault's value, and keeps what neither sets", () => {
		const changes = resolve({
			keys,
			overrides: new Map([["APP_URL", "http://localhost:4000"]]),
			vault: { APP_URL: "http://localhost:3000", ANTHROPIC_API_KEY: "sk-ant-new" },
			current: new Map([
				["APP_URL", "http://localhost:3000"],
				["ANTHROPIC_API_KEY", "sk-ant-old"],
				["CODEC_SECRET", "9f3a"],
			]),
		});
		expect(changes).toEqual(
			new Map([
				["APP_URL", { value: "http://localhost:4000", source: "override" }],
				["ANTHROPIC_API_KEY", { value: "sk-ant-new", source: "vault" }],
			]),
		);
	});

	it("adds a setting the file lacks", () => {
		const changes = resolve({
			keys,
			overrides: new Map(),
			vault: { CODEC_SECRET: "9f3a" },
			current: new Map(),
		});
		expect(changes).toEqual(new Map([["CODEC_SECRET", { value: "9f3a", source: "vault" }]]));
	});

	it("changes nothing the file already has", () => {
		const changes = resolve({
			keys,
			overrides: new Map([["APP_URL", "http://localhost:3000"]]),
			vault: { ANTHROPIC_API_KEY: "sk-ant" },
			current: new Map([
				["APP_URL", "http://localhost:3000"],
				["ANTHROPIC_API_KEY", "sk-ant"],
			]),
		});
		expect(changes.size).toBe(0);
	});

	it("leaves out what the example does not declare", () => {
		const changes = resolve({
			keys: ["APP_URL"],
			overrides: new Map([["VAULT_TOKEN", "xv_1"]]),
			vault: { STRIPE_KEY: "sk" },
			current: new Map(),
		});
		expect(changes.size).toBe(0);
	});
});

describe("setOnly", () => {
	it("keeps the settings with a value", () => {
		const settings = new Map([
			["A", "1"],
			["B", ""],
		]);
		expect(setOnly(settings)).toEqual(new Map([["A", "1"]]));
	});
});
