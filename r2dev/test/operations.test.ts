import { chunks } from "@test/state";
import { describe, expect, it } from "vitest";

import { type Call, listingStart, maxKeys, operationOf, partNumber, required } from "@/operations";

/** A call with no body and no headers, from its method and path with its query. */
function call(method: string, target: string, { copies = false } = {}): Call {
	const url = new URL(target, "http://r2dev");
	const key = url.pathname.split("/").slice(2).join("/");
	return { method, key, query: url.searchParams, contentType: null, copies, body: chunks() };
}

describe("operationOf", () => {
	it.each([
		["HEAD", "/xhire", "head-bucket"],
		["GET", "/xhire?list-type=2&prefix=temporal/", "list-objects-v2"],
		["PUT", "/xhire/a.ogg", "put-object"],
		["POST", "/xhire/a.ogg?uploads", "create-multipart-upload"],
		["PUT", "/xhire/a.ogg?partNumber=1&uploadId=u1", "upload-part"],
		["POST", "/xhire/a.ogg?uploadId=u1", "complete-multipart-upload"],
		["DELETE", "/xhire/a.ogg?uploadId=u1", "abort-multipart-upload"],
		["DELETE", "/xhire/a.ogg", "delete-object"],
		["HEAD", "/xhire/a.ogg", "head-object"],
		["GET", "/xhire/a.ogg", "get-object"],
	])("tells %s %s is %s", (method, target, name) => {
		expect(operationOf(call(method, target))?.name).toBe(name);
	});

	it.each([
		["GET", "/xhire"],
		["GET", "/xhire?prefix=temporal/"],
		["POST", "/xhire?delete"],
		["PUT", "/xhire"],
	])("answers no %s %s", (method, target) => {
		expect(operationOf(call(method, target))).toBeUndefined();
	});

	it("answers no copy of another object", () => {
		expect(operationOf(call("PUT", "/xhire/a.ogg", { copies: true }))).toBeUndefined();
	});
});

describe("partNumber", () => {
	it("takes whole numbers from 1 to 10,000", () => {
		expect(partNumber("1")).toBe(1);
		expect(partNumber("10000")).toBe(10_000);
	});

	it.each(["0", "10001", "1.5", "x", null])("refuses %s as InvalidArgument", (value) => {
		expect(() => partNumber(value)).toThrow("is not a whole number from 1 to 10000");
	});
});

describe("required", () => {
	it("gives the parameter, or fails as InvalidRequest without it", () => {
		expect(required(new URLSearchParams("uploadId=u1"), "uploadId")).toBe("u1");
		expect(() => required(new URLSearchParams("uploads"), "uploadId")).toThrow(
			expect.objectContaining({ code: "InvalidRequest", message: "No uploadId given" }),
		);
	});
});

describe("maxKeys", () => {
	it("is 1,000 without a value, and at most 1,000 with one", () => {
		expect(maxKeys(null)).toBe(1_000);
		expect(maxKeys("50")).toBe(50);
		expect(maxKeys("5000")).toBe(1_000);
		expect(maxKeys("0")).toBe(0);
	});

	it.each(["-1", "x", "1.5"])("refuses %s as InvalidArgument", (value) => {
		expect(() => maxKeys(value)).toThrow(
			expect.objectContaining({
				code: "InvalidArgument",
				message: `max-keys ${value} is not a whole number from 0`,
			}),
		);
	});
});

describe("listingStart", () => {
	it("starts after the continuation token's entry, else after start-after, else at the first", () => {
		const both = new URLSearchParams("continuation-token=dGVtcG9yYWwvYQ&start-after=z");

		expect(listingStart(both)).toBe("temporal/a");
		expect(listingStart(new URLSearchParams("start-after=temporal/a"))).toBe("temporal/a");
		expect(listingStart(new URLSearchParams())).toBeNull();
	});
});
