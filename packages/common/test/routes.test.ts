import { describe, expect, it } from "vitest";

import { matchRoute, route } from "@/routes";

describe("route", () => {
	it("builds a path without parameters", () => {
		expect(route("jobs")).toBe("/dash");
		expect(route("home")).toBe("/");
	});

	it("fills and encodes parameters", () => {
		expect(route("job", { id: "a b/c" })).toBe("/dash/jobs/a%20b%2Fc");
	});

	it("adds a query and an origin", () => {
		expect(route("mcp", {}, { query: { a: "1" }, origin: "https://x-hire.ai" })).toBe(
			"https://x-hire.ai/mcp?a=1",
		);
		expect(route("job", { id: "1" }, { query: {} })).toBe("/dash/jobs/1");
	});

	it("throws when a parameter is missing at runtime", () => {
		expect(() => Reflect.apply(route, undefined, ["job", {}])).toThrow("Route job needs :id");
	});
});

describe("matchRoute", () => {
	it("matches a route's paths, with any parameter value and a trailing slash", () => {
		expect(matchRoute("job", "/dash/jobs/123")).toBe(true);
		expect(matchRoute("jobs", "/dash/")).toBe(true);
		expect(matchRoute("home", "/")).toBe(true);
	});

	it("rejects other paths", () => {
		expect(matchRoute("jobs", "/dash/jobs/123")).toBe(false);
		expect(matchRoute("job", "/dash/jobs")).toBe(false);
		expect(matchRoute("home", "/dash")).toBe(false);
	});
});
