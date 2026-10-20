import { afterEach, describe, expect, it, vi } from "vitest";

import { IO_ATTEMPTS, retryingIo } from "@/retry";

afterEach(() => {
	vi.restoreAllMocks();
});

/** An error as node:sqlite throws it, with SQLite's extended result code. */
function sqliteError(errcode: number, errstr: string): Error {
	return Object.assign(new Error(errstr), { code: "ERR_SQLITE_ERROR", errcode, errstr });
}

/** A failed fsync of the index's file: SQLITE_IOERR_FSYNC. */
const FSYNC = sqliteError(1034, "disk I/O error");

/** A call that throws each of `errors` in turn, then returns "stored". */
function failing(...errors: Error[]) {
	const queue = [...errors];
	return vi.fn(() => {
		const next = queue.shift();
		if (next !== undefined) throw next;
		return "stored";
	});
}

describe("retryingIo", () => {
	it("returns what the call returns", async () => {
		expect(await retryingIo(() => "stored")).toBe("stored");
	});

	it("calls again, after a pause, while SQLite fails to sync its file, and logs each retry", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const call = failing(FSYNC, FSYNC);

		expect(await retryingIo(call)).toBe("stored");
		expect(call).toHaveBeenCalledTimes(3);
		expect(warn).toHaveBeenCalledWith("SQLite disk I/O error, attempt 1 of 3: disk I/O error");
	});

	it("throws the disk I/O error once every attempt failed", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const call = failing(FSYNC, FSYNC, FSYNC);

		await expect(retryingIo(call)).rejects.toBe(FSYNC);
		expect(call).toHaveBeenCalledTimes(IO_ATTEMPTS);
	});

	it("throws any other error at once", async () => {
		const busy = sqliteError(5, "database is locked");
		const broken = new Error("no such table: _mf_objects");

		await expect(retryingIo(failing(busy))).rejects.toBe(busy);
		await expect(retryingIo(failing(broken))).rejects.toBe(broken);
	});
});
