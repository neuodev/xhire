import { describe, expect, it } from "vitest";

import { findLanding, findPageType, findReturn, readBack, routeBack } from "@/auth/back";

/** The page someone comes back to after signing in or up (src/auth/back.ts). */

describe("readBack", () => {
	it.each([
		["/c/jobs/so6qEt0", "/c/jobs/so6qEt0"],
		["/r/jobs?tab=open", "/r/jobs?tab=open"],
		["/c/jobs#apply", "/c/jobs#apply"],
		["/c/../r/jobs", "/r/jobs"],
		["https://evil.com/c/jobs", null],
		["//evil.com", null],
		["/\\evil.com", null],
		["/\\\\evil.com", null],
		["/\t/evil.com", null],
		["/\n/evil.com", null],
		["/\r/evil.com", null],
		["//[", null],
		["c/jobs", null],
		[["/c/jobs", "/r/jobs"], null],
		[undefined, null],
	])("reads %j as %j", (value, back) => {
		expect(readBack(value)).toBe(back);
	});
});

describe("findPageType", () => {
	it.each([
		["/c/jobs/so6qEt0", "candidate"],
		["/r/jobs", "recruiter"],
		["/blog", null],
		[null, null],
	])("finds %j a %j page", (back, type) => {
		expect(findPageType(back)).toBe(type);
	});
});

describe("findReturn", () => {
	it("returns to a page of the account's own side", () => {
		expect(findReturn({ type: "candidate", back: "/c/jobs/so6qEt0" })).toBe("/c/jobs/so6qEt0");
		expect(findReturn({ type: "recruiter", back: "/r/jobs?tab=open" })).toBe("/r/jobs?tab=open");
	});

	it("goes to the account's jobs from the other side's page, or from none", () => {
		expect(findReturn({ type: "candidate", back: "/r/jobs" })).toBe("/c/jobs");
		expect(findReturn({ type: "recruiter", back: "/c/jobs/so6qEt0" })).toBe("/r/jobs");
		expect(findReturn({ type: "recruiter", back: null })).toBe("/r/jobs");
	});
});

describe("findLanding", () => {
	it.each([
		["candidate", "/c/jobs/so6qEt0", "/c/jobs/so6qEt0"],
		["candidate", "/r/jobs", "/c/jobs"],
		["recruiter", "/blog/hiring", "/blog/hiring"],
		["recruiter", null, "/r/jobs"],
		["staff", "/admin/vault", "/admin/vault"],
		["staff", "/c/jobs", "/r/jobs"],
	] as const)("lands a %s from %j on %j", (type, back, landing) => {
		expect(findLanding({ type, back })).toBe(landing);
	});
});

describe("routeBack", () => {
	it("carries the way back in the query, when there is one", () => {
		expect(routeBack("signIn", "/c/jobs")).toBe("/sign-in?redirectUrl=%2Fc%2Fjobs");
		expect(routeBack("signUp", null)).toBe("/sign-up");
	});
});
