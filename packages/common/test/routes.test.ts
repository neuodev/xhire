import { describe, expect, it } from "vitest";

import { matchRoute, parseRouteParams, route } from "@/routes";

/** An application's id, as its page's URL carries it. */
const APPLICATION_ID = "e05283d7-22ab-4605-b0c6-6ad8e727ff55";

/** A job's id, as its page's URL carries it. */
const JOB_ID = "3f9a2c1e-8b7d-4e6f-9a0b-1c2d3e4f5a6b";

describe("parseRouteParams", () => {
	it("parses each parameter into what it names", () => {
		expect(parseRouteParams("cApplication", { id: APPLICATION_ID })).toEqual({
			id: APPLICATION_ID,
		});
		expect(parseRouteParams("rApplicant", { id: JOB_ID, applicationId: APPLICATION_ID })).toEqual({
			id: JOB_ID,
			applicationId: APPLICATION_ID,
		});
		expect(parseRouteParams("blogPost", { slug: "hiring-in-cairo" })).toEqual({
			slug: "hiring-in-cairo",
		});
	});

	it("gives null for a parameter that names no such thing", () => {
		expect(parseRouteParams("cApplication", { id: "nope" })).toBeNull();
		expect(parseRouteParams("adminCompany", { id: "org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa" })).toBeNull();
	});

	it("gives null for a parameter missing, or one the route does not have", () => {
		expect(parseRouteParams("rApplicant", { id: JOB_ID })).toBeNull();
		expect(parseRouteParams("cApplication", { id: APPLICATION_ID, file: "a.png" })).toBeNull();
	});
});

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
