import { describe, expect, it } from "vitest";

import { SettingsTabSchema } from "@/components/recruiters/tab";

describe("SettingsTabSchema", () => {
	it("reads each tab from the address", () => {
		expect(SettingsTabSchema.parse("account")).toBe("account");
		expect(SettingsTabSchema.parse("company")).toBe("company");
	});

	it("opens Account for no tab or an unknown one", () => {
		expect(SettingsTabSchema.parse(null)).toBe("account");
		expect(SettingsTabSchema.parse("billing")).toBe("account");
	});
});
