import { describe, expect, it } from "vitest";

import { matchRoute, route } from "@/routes";

describe("route", () => {
	it("builds a path without parameters", () => {
		expect(route("rJobs")).toBe("/r/jobs");
		expect(route("cJobs")).toBe("/c/jobs");
		expect(route("home")).toBe("/");
	});

	it("fills and encodes parameters", () => {
		expect(route("rJob", { id: "a b/c" })).toBe("/r/jobs/a%20b%2Fc");
	});

	it("adds a query and an origin", () => {
		expect(route("mcp", {}, { query: { a: "1" }, origin: "https://xhire.net" })).toBe(
			"https://xhire.net/mcp?a=1",
		);
		expect(route("rJob", { id: "1" }, { query: {} })).toBe("/r/jobs/1");
	});

	it("throws when a parameter is missing at runtime", () => {
		expect(() => Reflect.apply(route, undefined, ["rJob", {}])).toThrow("Route rJob needs :id");
	});
});

describe("matchRoute", () => {
	it("matches a route's paths, with any parameter value and a trailing slash", () => {
		expect(matchRoute("rJob", "/r/jobs/123")).toBe(true);
		expect(matchRoute("rJobs", "/r/jobs/")).toBe(true);
		expect(matchRoute("home", "/")).toBe(true);
	});

	it("rejects other paths", () => {
		expect(matchRoute("rJobs", "/r/jobs/123")).toBe(false);
		expect(matchRoute("rJob", "/r/jobs")).toBe(false);
		expect(matchRoute("cJobs", "/r/jobs")).toBe(false);
		expect(matchRoute("home", "/r/jobs")).toBe(false);
	});
});
