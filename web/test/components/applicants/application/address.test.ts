import { describe, expect, it } from "vitest";

import {
	ADDRESSES,
	addressKey,
	addressQuery,
	readAddress,
	viewsOf,
} from "@/components/applicants/application/address";

describe("ADDRESSES", () => {
	it("holds every view of every tab, each under its own key", () => {
		expect(ADDRESSES.map(addressKey)).toEqual([
			"overview/null",
			"analysis/cv",
			"analysis/linkedin",
			"analysis/github",
			"screening/null",
			"assessment/code",
			"assessment/instructions",
			"technical/null",
		]);
	});
});

describe("readAddress", () => {
	it("opens on the overview", () => {
		expect(readAddress({})).toEqual({ tab: "overview", view: null });
	});

	it("falls back to the overview for a tab we do not know, or one given twice", () => {
		expect(readAddress({ tab: "notes" })).toEqual({ tab: "overview", view: null });
		expect(readAddress({ tab: ["analysis", "screening"] })).toEqual({
			tab: "overview",
			view: null,
		});
	});

	it("reads a tab's view", () => {
		expect(readAddress({ tab: "analysis", view: "github" })).toEqual({
			tab: "analysis",
			view: "github",
		});
		expect(readAddress({ tab: "assessment", view: "instructions" })).toEqual({
			tab: "assessment",
			view: "instructions",
		});
	});

	it("opens a tab's first view for none, or another tab's", () => {
		expect(readAddress({ tab: "analysis" })).toEqual({ tab: "analysis", view: "cv" });
		expect(readAddress({ tab: "analysis", view: "instructions" })).toEqual({
			tab: "analysis",
			view: "cv",
		});
		expect(readAddress({ tab: "assessment", view: "cv" })).toEqual({
			tab: "assessment",
			view: "code",
		});
	});

	it("opens the code for an old link to the assessment's README", () => {
		expect(readAddress({ tab: "assessment", view: "readme" })).toEqual({
			tab: "assessment",
			view: "code",
		});
	});

	it("gives a tab without views none", () => {
		expect(readAddress({ tab: "screening", view: "instructions" })).toEqual({
			tab: "screening",
			view: null,
		});
		expect(readAddress({ tab: "technical" })).toEqual({ tab: "technical", view: null });
	});
});

describe("viewsOf", () => {
	it("lists a tab's views in their order", () => {
		expect(viewsOf("analysis")).toEqual(["cv", "linkedin", "github"]);
		expect(viewsOf("assessment")).toEqual(["code", "instructions"]);
	});

	it("lists none for a tab without any", () => {
		expect(viewsOf("overview")).toEqual([]);
		expect(viewsOf("screening")).toEqual([]);
	});
});

describe("addressQuery", () => {
	it("leaves the overview out of the address", () => {
		expect(addressQuery("overview", null)).toEqual({});
	});

	it("leaves a tab's first view out of the address", () => {
		expect(addressQuery("analysis", null)).toEqual({ tab: "analysis" });
		expect(addressQuery("analysis", "cv")).toEqual({ tab: "analysis" });
	});

	it("names any other view", () => {
		expect(addressQuery("assessment", "instructions")).toEqual({
			tab: "assessment",
			view: "instructions",
		});
	});
});
