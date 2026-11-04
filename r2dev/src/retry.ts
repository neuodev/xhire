import { setTimeout as sleep } from "node:timers/promises";
import { safe } from "@xhire/common";
import { z } from "zod";

/**
 * Retrying SQLite's disk I/O errors. The bucket's index lives in web's state folder, which Docker
 * shares from the host into r2dev's container while web's Worker writes it too. There, syncing
 * the file to disk fails now and then (SQLITE_IOERR_FSYNC, 1034) and works a moment later: a
 * PutObject answered 500 that way was stored when the engine sent it again 100 ms after.
 */

/**
 * SQLite's primary result code for a read or a write of the file itself failing (SQLITE_IOERR),
 * the low byte of the extended code node:sqlite reports: 1034 is 10 | 4 << 8, the fsync.
 */
const SQLITE_IOERR = 10;

/** The low byte of an extended result code: its primary code. */
const PRIMARY_CODE_MASK = 0xff;

/** How many times a call is made in all while it fails with a disk I/O error. */
export const IO_ATTEMPTS = 3;

/** The pause before the next attempt, in ms, times the attempts made: 100, then 200. */
const IO_PAUSE_MS = 100;

/** The error node:sqlite throws, as far as telling a disk I/O error goes. */
const SqliteErrorSchema = z.looseObject({
	code: z.literal("ERR_SQLITE_ERROR"),
	errcode: z.number(),
});

/** Whether SQLite failed reading or writing its file: 1034 (the fsync) is, 5 (busy) is not. */
function isIoError(error: Error): boolean {
	const sqlite = SqliteErrorSchema.safeParse(error);
	return sqlite.success && (sqlite.data.errcode & PRIMARY_CODE_MASK) === SQLITE_IOERR;
}

/**
 * Runs `call`, and again after a pause while it fails with a disk I/O error, IO_ATTEMPTS times
 * in all; any other error, or the last attempt's, is thrown. Each retry is logged, so a disk
 * that keeps failing shows in `docker logs`.
 *   attempt 1: disk I/O error → 100 ms → attempt 2: stored
 */
export async function retryingIo<T>(call: () => T): Promise<T> {
	return attemptIo({ call, attempt: 1 });
}

/** One attempt of retryingIo, and the ones after it while a disk I/O error lasts. */
async function attemptIo<T>({
	call,
	attempt,
}: {
	/** What to run. */
	call: () => T;
	/** Which attempt this is, from 1. */
	attempt: number;
}): Promise<T> {
	/** Wrapped in `async`, as `safe` cannot tell from a bare `T` whether a promise comes back. */
	const result = await safe(async () => call());
	if (!result.errored()) return result.unwrap();
	const error = result.error();
	if (!isIoError(error) || attempt >= IO_ATTEMPTS) throw error;
	console.warn(`SQLite disk I/O error, attempt ${attempt} of ${IO_ATTEMPTS}: ${error.message}`);
	await sleep(IO_PAUSE_MS * attempt);
	return attemptIo({ call, attempt: attempt + 1 });
}
